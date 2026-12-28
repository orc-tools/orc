"""The single offline file made by a No project eval site run."""

from functools import lru_cache
import hashlib
from html.parser import HTMLParser
from pathlib import Path
import re

DOCUMENT = "media/comparison.html"
POLICY = ('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
          "img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; "
          'base-uri \'none\'; form-action \'none\'">')


def is_file_run(meta):
    site = meta.get("evalSite")
    return meta.get("noProject") is True and isinstance(site, dict) and site.get("format") == "html"


class _OfflinePage(HTMLParser):
    """Catch missing assets at completion, before a reader saves a broken file."""

    in_body = False
    has_content = False
    raw = None

    @staticmethod
    def _css(text):
        # The CSP enforces offline rendering. Report common broken references
        # here too, so a saved file doesn't quietly lose its fonts or pictures.
        if re.search(r"@import\b", text, re.I) or any(
                not ref.lstrip(" \t\r\n'\"").lower().startswith(("#", "data:"))
                for ref in re.findall(r"\burl\s*\(([^)]*)\)", text, re.I)):
            raise ValueError(f"Embed CSS and its assets in {DOCUMENT} so the page works offline.")

    def handle_data(self, data):
        if self.raw == "style":
            self._css(data)
        if self.in_body and not self.raw and data.strip():
            self.has_content = True

    def handle_endtag(self, tag):
        if tag == self.raw:
            self.raw = None
        if tag == "body":
            self.in_body = False

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.raw = tag
        if tag == "body":
            self.in_body = True
        if self.in_body and tag in ("img", "svg", "canvas"):
            self.has_content = True
        if tag in ("base", "iframe", "object", "embed") or (
                tag == "meta" and (dict(attrs).get("http-equiv") or "").lower() == "refresh"):
            raise ValueError("Remove embedded pages and redirects from the offline site.")
        for key, value in attrs:
            if key == "style":
                self._css(value or "")
            if key == "srcset" or (key in ("src", "href", "xlink:href", "poster", "action")
                                   and not (value or "").strip().startswith(("#", "data:"))):
                raise ValueError(f"Embed the {tag} {key} in {DOCUMENT} so the page works offline.")


def digest(run_dir):
    target = Path(run_dir, DOCUMENT)
    if (target.parent.is_symlink() or target.is_symlink() or not target.is_file()
            or target.stat().st_size > 64 * 1024 * 1024):
        raise ValueError(f"Save a single standalone page at {DOCUMENT} under 64 MB.")
    info = target.stat()
    return _checked(target, info.st_ino, info.st_ctime_ns, info.st_size)


@lru_cache(maxsize=128)
def _checked(target, inode, changed, size):
    data = target.read_bytes()
    page = data.decode("utf-8-sig")
    head = re.match(r"\s*(?:<!doctype html>\s*)?(?:<html\b[^>]*>\s*)?<head>\s*", page, re.I)
    if not head or not page.startswith(POLICY, head.end()):
        raise ValueError(f"Start the head of {DOCUMENT} with {POLICY}")
    parser = _OfflinePage()
    parser.feed(page)
    parser.close()
    if not parser.has_content:
        raise ValueError(f"Finish the comparison in the body of {DOCUMENT}.")
    return hashlib.sha256(data).hexdigest()


def documents(run_dir, meta):
    if is_file_run(meta) and meta.get("phase") == "done" and meta.get("status") == "complete":
        try:
            if meta["evalSite"].get("sha256") == digest(run_dir):
                return [DOCUMENT]
        except (OSError, ValueError):
            pass
    return []
