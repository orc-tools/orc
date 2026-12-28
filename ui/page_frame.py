"""A page a model wrote, shown inside Orc where it can reach nothing else.

Vaults and Projects both show one. The page rides inside a frame Orc writes,
in a sandbox with an origin of its own, with no network. It talks to Orc only
through the bridge in page-script.js. ``base`` is always the address of the
files beside the page, such as ``/api/vaults/goals/page/``."""
import html
import json
import re
from pathlib import Path

HOST = re.compile(r"[A-Za-z0-9.\-\[\]:]{1,255}\Z")
HEAD = re.compile(r"<head(?:\s[^>]*)?>", re.I)
DOCTYPE = re.compile(r"\A\s*<!doctype[^>]*>", re.I)
HTML_TAG = re.compile(r"<html(?=[\s>])", re.I)
HTML_OPEN = re.compile(r"<html(?:\s[^>]*)?>", re.I)
# Orc's mode, which the page is told as data-orc-mode on its <html>.
MODES = ("light", "dark")
# What a page's frames may do: run their own script, and nothing that opens a
# window, submits a form or touches the window above them.
SANDBOX = "allow-scripts"
SCRIPT = (Path(__file__).resolve().parent / "page-script.js").read_text(encoding="utf-8").strip()
# The page rides inside the frame's own document rather than at an address
# of its own: one request shows it, so it loads wherever Orc does, a paired
# phone included, whose sign-in does not follow a request a sandboxed frame makes.
WRAPPER = """<!doctype html><html lang="en"><head><meta charset="utf-8"><title>%(title)s</title>
<style>html,body{margin:0;height:100%%}iframe{display:block;width:100%%;height:100%%;border:0}%(scheme)s</style></head>
<body><iframe sandbox="%(sandbox)s" referrerpolicy="no-referrer" title="%(title)s" srcdoc="%(page)s"></iframe></body></html>"""


def _tag(name):
    """orcVault as the id of its data tags starts: orc-vault."""
    return re.sub(r"[A-Z]", lambda letter: "-" + letter[0].lower(), name)


def bridge(name):
    """What Orc puts at the top of a page: its links handed to Orc, and the
    ``window.<name>`` it talks to Orc through."""
    return "<script>%s</script>" % SCRIPT.replace("orcPage", name).replace("orc-page", _tag(name))


def _own(host, base):
    """The files beside the page as a CSP source, or '' for a Host no browser sends."""
    if not isinstance(host, str) or not HOST.fullmatch(host):
        return ""
    return " http://%s%s https://%s%s" % (host, base, host, base)


def page_policy(host, base):
    """The Content-Security-Policy a page lives under.

    A model wrote the page, from text that can include documents other people
    wrote, and it holds the user's own notes. So it runs in a sandbox with an
    origin of its own, where it cannot read Orc or call its routes, and it may
    load nothing from the network. Pictures beside the page are the one thing
    it loads from this server.

    A policy cannot stop a document sending itself to another address,
    taking what it holds with it in that address. The document that frames
    it can, so the page is framed by one Orc writes, and ``frame-src 'none'``
    there keeps the page's frame from ever going anywhere. The page inherits
    the rest of this policy from that frame."""
    own = _own(host, base)
    return ("sandbox %s; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
            "img-src data: blob:%s; media-src data: blob:%s; font-src data:; form-action 'none'; base-uri%s; "
            "frame-src 'none'; frame-ancestors 'self'; webrtc 'block'" % (SANDBOX, own, own, own or " 'none'"))


def headers(host, base):
    """The response headers of a page's frame and of each file beside it."""
    return {"Cache-Control": "no-store", "Content-Security-Policy": page_policy(host, base),
            "X-Frame-Options": "SAMEORIGIN", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"}


def with_mode(text, mode):
    """The page with Orc's mode, light or dark, as data-orc-mode on its
    <html>, so it paints in that mode with no script (the Vaults list's still
    runs none). The first of two same-named attributes wins, so it goes
    straight after the tag's name; a page with no <html> tag gets one."""
    if mode not in MODES:
        return text
    attribute = ' data-orc-mode="%s"' % mode
    match = HTML_TAG.search(text)
    if match:
        return text[:match.end()] + attribute + text[match.end():]
    doctype = DOCTYPE.search(text)
    at = doctype.end() if doctype else 0
    return text[:at] + "<html%s>" % attribute + text[at:]


def data_tag(identifier, value):
    """``value`` for page-script.js to read as the page opens. ``<`` is
    escaped so nothing in it can close the tag."""
    text = json.dumps(value, ensure_ascii=False).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    return '<script type="application/json" id="%s">%s</script>' % (identifier, text)


def framed(body, base, name, lead, mode=None, state=None, live=None):
    """A page's HTML as the frame holds it: Orc's mode, files beside it found
    by their names, the ``name`` bridge (``lead``), what the page saved about
    itself (its localStorage) and the live data Orc keeps for it."""
    head = '<base href="%s">%s%s%s' % (base, data_tag(_tag(name) + "-state", state or {}), data_tag(_tag(name) + "-live", live), lead)
    text = with_mode(body.decode("utf-8", "replace"), mode)
    for pattern in (HEAD, HTML_OPEN, DOCTYPE):
        match = pattern.search(text)
        if match:
            return text[:match.end()] + head + text[match.end():]
    return head + text


def frame(title, page, mode=None):
    """The document Orc writes around a page from ``framed``. It wears Orc's
    mode as its colour scheme, so it shows no white behind a dark page and a
    page that asks prefers-color-scheme hears it."""
    scheme = ":root{color-scheme:%s}" % mode if mode in MODES else ""
    return (WRAPPER % {"title": html.escape(title, quote=True), "sandbox": SANDBOX, "scheme": scheme,
                       "page": html.escape(page, quote=True)}).encode("utf-8")
