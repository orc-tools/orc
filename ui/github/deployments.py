"""GitHub deployment and delivery status reads."""
import json

import integrations
from github_provider import component


def read(repo, endpoint, run):
    integrations.note("run-prs")
    result = run(["gh", "api", endpoint], repo)
    if result is None:
        return None
    if result.returncode != 0:
        integrations.github_refused(result.stderr or result.stdout)
        return None
    try:
        return json.loads(result.stdout)
    except ValueError:
        return None


def _repositories(queries):
    """Keep successful aliases when another repository is unavailable."""
    manager = component("pr_manager")
    keys = list(queries)
    for start in range(0, len(keys), manager.LINKED_BATCH):
        if integrations.github_paused_until():
            break
        batch = keys[start:start + manager.LINKED_BATCH]
        fields = []
        for i, key in enumerate(batch):
            slug, selection = queries[key]
            owner, name = slug.split("/")
            fields.append(f"r{i}: repository(owner:{json.dumps(owner)}, name:{json.dumps(name)}) {{ {selection} }}")
        try:
            data, errors = manager.graphql("query { " + " ".join(fields) + " }", {}, job="run-prs")
        except manager.SourceError:
            continue
        failed = {(error.get("path") or [None])[0] for error in errors}
        for i, key in enumerate(batch):
            alias = f"r{i}"
            repo = data.get(alias)
            if None not in failed and alias not in failed and isinstance(repo, dict):
                yield key, repo


def pull_requests(urls, authored=None, light_rows=None, fresh=()):
    """An open PR from the alert scan, or from the Pull requests list's light
    rows (by PR key), can wait. Absence never proves a merge. A PR in
    ``fresh`` (by PR key), which a relay just said changed, is always asked
    about: both of those lists can still call a PR open that merged a moment
    ago."""
    manager = component("pr_manager")
    opened = {row["url"] for row in authored[1] if row.get("state") == "OPEN"} if authored else set()
    opened |= {key for key, row in (light_rows or {}).items() if row.get("state") == "OPEN"}
    results, queries = {}, {}
    for url in urls:
        match = manager.PR_LINK_RE.fullmatch(url)
        if not match:
            continue
        key = manager.key_for_url(url)
        if key not in fresh and (url in opened or key in opened):
            results[url] = {"state": "OPEN"}
            continue
        slug = f"{match[1]}/{match[2]}"
        queries[url] = (slug, f"pullRequest(number:{match[3]}) {{ state baseRefName mergeCommit {{ oid }} }}")
    for url, repo in _repositories(queries):
        pull = repo.get("pullRequest")
        if pull and pull.get("state") in ("OPEN", "MERGED", "CLOSED"):
            results[url] = dict(pull, slug=queries[url][0])
    return results


def commit_checks(keys, recent):
    """Fetch both kinds of status once per uncached repository and commit."""
    alerts = component("personal_alerts")
    results = {key: recent[key] for key in keys if key in recent}
    queries = {}
    for slug, sha in keys:
        if (slug, sha) not in results:
            queries[slug, sha] = (slug, """object(oid:%s) { ... on Commit {
              oid statusCheckRollup { id contexts(first:100) {
                pageInfo { hasNextPage endCursor } nodes { %s }
              } }
            } }""" % (json.dumps(sha), alerts.CHECK_FIELDS))
    for key, repo in _repositories(queries):
        commit = repo.get("object") or {}
        if commit.get("oid") != key[1]:
            continue
        rollup = commit.get("statusCheckRollup") or {}
        try:
            results[key] = alerts.check_contexts(rollup, "run-prs")
        except ValueError:
            # A missing page may contain another project from the same provider.
            continue
    return results
