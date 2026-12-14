"""Host-only issue intake. Only trusted vocabulary and fixed notices leave this module."""
import base64
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.parse import urlsplit

from review_context import github_origin

MAX_REPORT = 128 * 1024
MAX_IMAGE = 4 * 1024 * 1024
MAX_IMAGES = 3
UNREADABLE = "Orc couldn't read a screenshot safely. Its contents weren't used."
PARTIAL = "Some comments were unavailable. Orc checked the evidence it could read."
ISSUE = re.compile(r'\b([A-Z][A-Z0-9]{0,15}-[1-9]\d{0,11})\b')
GITHUB = re.compile(r'(?:https://github\.com/|\b)([a-z0-9-]+/[a-z0-9_.-]+)(?:/issues/|#)([1-9]\d{0,11})\b', re.I)
SENTRY = re.compile(r'https://(?:([a-z0-9-]+)\.)?sentry\.io/(?:organizations/([a-z0-9-]+)/)?issues/(\d{1,20})\b', re.I)
SHORT = re.compile(r'\bsentry(?:\s+(?:issue|error|event))?[:#\s]+([a-z][\w-]*-[a-z0-9]+|\d{1,20}|[a-f0-9]{32})\b', re.I)
IMAGE = re.compile(r'!\[[^\]]*\]\((https://[^\s)]+)|<img\b[^>]*?\bsrc=["\'](https://[^"\']+)', re.I)


def reference(text, project):
    match = SENTRY.search(text)
    if match:
        return "Sentry", match[2] or match[1], match[3]
    match = SHORT.search(text)
    if match:
        return "Sentry", None, match[1]
    if re.fullmatch(r'[0-9a-fA-F]{32}|\d{6,20}', text.strip()):
        return "Sentry", None, text.strip()
    match = GITHUB.search(text)
    if match and '..' not in match[1] and not match[1].endswith('/.'):
        return "GitHub", match[1], match[2]
    match = re.search(r'(?:^|\s)#([1-9]\d{0,11})\b', text)
    if match:
        return "GitHub", github_origin(project), match[1]
    match = ISSUE.search(text)
    if match:
        return "Linear", None, match[1]
    return "Copied report", None, None


def request(host, path, auth=None, body=None, *, image=False):
    # No redirects, arbitrary tracker domains, response logs, or on-disk HTTP cache.
    headers = {"User-Agent": "Orc-QA", "Accept": "image/*" if image else "application/json"}
    if auth:
        headers["Authorization"] = auth
    if body:
        headers["Content-Type"] = "application/json"
    connection = http.client.HTTPSConnection(host, timeout=8)
    try:
        connection.request("POST" if body else "GET", path, json.dumps(body) if body else None, headers)
        response = connection.getresponse()
        if response.status != 200:
            raise ValueError
        data = response.read(MAX_IMAGE + 1)
        if len(data) > MAX_IMAGE:
            raise ValueError
        return data if image else json.loads(data)
    finally:
        connection.close()


def github(path):
    from github_provider import enabled
    if not enabled():
        raise ValueError("Enable the GitHub plugin to read GitHub issues.")
    if not shutil.which("gh"):
        return request("api.github.com", path)
    response = subprocess.run(["gh", "api", "--hostname", "github.com", path],
                              capture_output=True, timeout=12, check=True)
    return json.loads(response.stdout)


def tracker_text(source, owner, key, notices):
    if source == "Linear":
        query = """query($id: String!) {
          issue(id: $id) { title description comments(first: 100) {
            nodes { body } pageInfo { hasNextPage }
          } }
        }"""
        result = request("api.linear.app", "/graphql", os.environ["LINEAR_API_KEY"],
                         {"query": query, "variables": {"id": key}})
        issue = result["data"]["issue"]
        yield issue["title"]
        yield issue.get("description")
        if issue["comments"]["pageInfo"]["hasNextPage"]:
            notices.add(PARTIAL)
        for comment in issue["comments"]["nodes"]:
            yield comment["body"]
        return

    if source == "GitHub":
        if not owner or not re.fullmatch(r'[a-z0-9-]+/[a-z0-9_.-]+', owner, re.I):
            raise ValueError
        path = f"/repos/{owner}/issues/{key}"
        issue = github(path)
        if "pull_request" in issue:
            raise ValueError
        yield issue["title"]
        yield issue.get("body")
        if issue.get("comments"):
            rows = github(path + "/comments?per_page=100")
            if len(rows) < issue["comments"]:
                notices.add(PARTIAL)
            for comment in rows:
                yield comment["body"]
        return

    org = owner or os.environ["SENTRY_ORG"]
    if not re.fullmatch(r'[a-z0-9-]+', org, re.I):
        raise ValueError
    auth = "Bearer " + os.environ["SENTRY_AUTH_TOKEN"]
    base = f"/api/0/organizations/{org}/"
    if not key.isdigit():
        kind = "shortids" if "-" in key else "eventids"
        key = str(request("sentry.io", f"{base}{kind}/{key}/", auth)["groupId"])
    if not re.fullmatch(r'\d{1,20}', key):
        raise ValueError
    path = f"{base}issues/{key}/"
    issue = request("sentry.io", path, auth)
    yield issue["title"]
    yield issue.get("culprit")
    yield issue.get("metadata", {}).get("value")
    comments = request("sentry.io", path + "notes/", auth)
    if len(comments) < issue.get("numComments", 0):
        notices.add(PARTIAL)
    for comment in comments:
        yield comment.get("data", {}).get("text") or comment.get("text")


def screenshot(url):
    parsed = urlsplit(url)
    if parsed.netloc == "uploads.linear.app" and parsed.path.startswith("/"):
        auth = os.environ["LINEAR_API_KEY"]
    elif parsed.netloc == "user-images.githubusercontent.com":
        auth = None
    else:
        raise ValueError
    path = parsed.path + ("?" + parsed.query if parsed.query else "")
    return request(parsed.netloc, path, auth, image=True)


def read_image(data):
    if len(data) > MAX_IMAGE or not data.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")):
        raise ValueError
    if sys.platform == "darwin" and shutil.which("swift"):
        cmd = ["swift", str(Path(__file__).with_name("qa_ocr.swift"))]
    else:
        cmd = ["tesseract", "stdin", "stdout"]
    return subprocess.run(cmd, input=data, capture_output=True, timeout=15, check=True).stdout.decode()


def evidence(project, report, images, vocabulary):
    """Project free text onto a finite set of plugin terms, never onto recipe values."""
    source, owner, key = reference(report, project)
    notices, facts, links = set(), set(), []
    terms = {term: re.compile(r'(?<!\w)' + re.escape(term) + r'(?!\w)', re.I) for term in vocabulary}

    def extract(text):
        if not isinstance(text, str):
            return
        if len(text) > MAX_REPORT:
            notices.add("Part of a long report was skipped.")
        text = text[:MAX_REPORT]
        links.extend(match[1] or match[2] for match in IMAGE.finditer(text))
        text = re.sub(r'https?://\S+|(?<!\S)\S+@\S+|\x60\x60\x60[\s\S]*?\x60\x60\x60', ' ', text)
        facts.update(term for term, pattern in terms.items() if pattern.search(text))

    extract(report)
    if key:
        received = False
        try:
            for item in tracker_text(source, owner, key, notices):
                extract(item)
                received = True
        except (OSError, http.client.HTTPException, LookupError, TypeError, ValueError, AttributeError, subprocess.SubprocessError):
            notices.add(PARTIAL if received else f"Orc couldn't read the {source} issue. Paste the description and comments to include them.")
    if len(images) + len(links) > MAX_IMAGES:
        notices.add("Only the first three screenshots were checked.")
    for index in range(min(MAX_IMAGES, len(images) + len(links))):
        try:
            data = (base64.b64decode(images[index], validate=True) if index < len(images)
                    else screenshot(links[index - len(images)]))
            words = read_image(data)
            if not words.strip():
                raise ValueError
            extract(words)
        except (OSError, http.client.HTTPException, LookupError, TypeError, ValueError, subprocess.SubprocessError):
            notices.add(UNREADABLE)
    return source, facts, sorted(notices)
