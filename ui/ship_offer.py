"""What the pop-up over another run says about a build waiting at Ship
(ui/js/run-prompts.js): the Ship bar's own first button with the request it
sends, and enough proof to press it without opening the run.

The button and its request come from the config the bar itself is drawn from
(serve.py final_landing_actions_cfg), so the two can never offer different
things. Each request carries the digest of the build that was shown, and the
server refuses it once that build has changed."""
import json
import os
import re
from urllib.parse import unquote

import next_runs

# The fields an action adds to its request, beside its text, name and digest.
# The bar's script reads the same list (serve.py RECAP_ACTIONS_JS).
REQUEST_FIELDS = ("feedbackCommit", "postReplies", "requestReview", "reviewAction", "participantId",
                  "shipAction", "reason", "replyToComments", "pushAfterMerge", "mergeBranch",
                  "closePaneAfterMerge", "skipDeploy")
REQUEST_FIELDS_JS = json.dumps(REQUEST_FIELDS).encode()

# What the first button may do from here. Every other one, such as Re-verify
# or Resolve merge conflicts, is for the run's own page.
SHIPS = ("pr", "pr-push", "enqueue-merge")
# These open a dialog of the bar's own first.
ASKS_FIRST = ("pickBranch", "setupGithub", "openSettings")
MANIFEST = os.path.join("shots", "manifest.json")

_CELL = re.compile(r"(?<!\\)\|")
_RULE = re.compile(r"^:?-+:?$")
_IMAGE = re.compile(r"!\[([^\]]*)\]\(\s*(?:<([^>]+)>|([^\s)]+))[^)]*\)")
_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
_MARKS = re.compile(r"[*`~]|(?<!\w)_|_(?!\w)")


def request(cfg, action):
    """The body the Ship bar posts for `action`."""
    body = {field: action[field] for field in REQUEST_FIELDS if action.get(field) not in (None, "")}
    digest = cfg["authorityDigest"]
    if action.get("text"):
        body["text"] = "%s [authority sha256:%s]" % (action["text"], digest)
    return {**body, "action": action["action"], "authorityDigest": digest}


def button(cfg):
    """The bar's first button and what it sends, or None when shipping needs
    the run open: several repositories, a GitHub sign-in, a branch to pick, a
    session that cannot be reached, or nothing that ships."""
    lead = (cfg.get("actions") or [{}])[0]
    if (cfg.get("deliveryGroups") or cfg.get("deliverySetup") or cfg.get("githubNotice")
            or cfg.get("queueNotice") or not cfg.get("authorityDigest")):
        return None
    if (lead.get("action") not in SHIPS or lead.get("disabled")
            or any(lead.get(key) for key in ASKS_FIRST)):
        return None
    if not lead.get("endpoint") and not cfg.get("canSend"):
        return None
    shown = {"label": lead.get("deployingLabel") or lead["label"], "busy": lead.get("pendingLabel") or "Sending\u2026",
             "endpoint": lead.get("endpoint") or "send-answers", "request": request(cfg, lead)}
    if lead.get("note"):
        shown["note"] = lead["note"]
    return shown


def blocked(cfg):
    """Why the build cannot ship as it stands, or None."""
    notice = cfg.get("queueNotice") or {}
    lead = (cfg.get("actions") or [{}])[0]
    return notice.get("lastFailure") or (lead.get("disabledReason") if lead.get("disabled") else None)


def pictures(run_dir):
    """The first Before and After pair the run captured, or its first picture
    of something new, as paths in the run folder."""
    import run_checks
    alone = None
    for shot in run_checks.manifest_shots(run_dir, MANIFEST) or []:
        after = run_checks.shot_picture(run_dir, MANIFEST, shot.get("after"))
        if not after:
            continue
        before = run_checks.shot_picture(run_dir, MANIFEST, shot.get("before"))
        if before:
            return {"before": before, "after": after}
        alone = alone or {"after": after}
    return alone


def _cells(line):
    """The cells of a table's line, or none for any other line."""
    line = line.strip()
    return [cell.strip() for cell in _CELL.split(line.strip("|"))] if line.startswith("|") else []


def _rows(text):
    """Each row of the body's tables that holds a picture, with its headings."""
    heads, last = None, []
    for line in next_runs.prose_lines(text):
        cells = _cells(line)
        if not cells:
            heads = None
        elif last and heads is None and all(_RULE.match(cell) for cell in cells):
            heads = [_words(cell) for cell in last]
        elif heads and _IMAGE.search(line):
            yield heads, cells
        last = cells


def _words(text):
    """What a cell says, without its Markdown and pictures."""
    text = _LINK.sub(r"\1", _IMAGE.sub("", text))
    return " ".join(_MARKS.sub("", text).replace("\\", "").split())


def _linked(run_dir, body, link):
    """The picture in the run folder that a body links to, or None. Most name
    it by its full path, the rest from the body's own folder or the run's."""
    import run_checks
    path = unquote(link)
    for root in (os.fspath(run_dir), os.path.realpath(run_dir), "/runs/" + os.path.basename(run_dir)):
        if path.startswith(root.rstrip("/") + "/"):
            path = path[len(root.rstrip("/")) + 1:]
            break
    return run_checks.shot_picture(run_dir, os.path.relpath(body, run_dir), os.path.normpath(path))


def screens(run_dir):
    """Every screen the build shows, in the order its pull request does: its
    name, its Before and After as paths in the run folder, what the body says
    each one shows, and whether it is new. A picture in any other column is a
    screen of its own, under that column's heading. Pictures the bodies leave
    out follow, as the manifest lists them."""
    import run_checks
    shots = {}
    for shot in run_checks.manifest_shots(run_dir, MANIFEST) or []:
        after = run_checks.shot_picture(run_dir, MANIFEST, shot.get("after"))
        if after:
            shots.setdefault(after, {
                "name": next((" ".join(shot[key].split()) for key in ("flow", "label")
                              if isinstance(shot.get(key), str) and shot[key].strip()), ""),
                "before": run_checks.shot_picture(run_dir, MANIFEST, shot.get("before")), "isNew": shot.get("new") is True})
    found, drawn = [], set()

    def add(name, before, after, **more):
        if (before, after) in drawn or (not before and after in drawn):
            return
        drawn.update({(before, after), after})
        shot = shots.get(after, {})
        found.append({"name": name or shot.get("name") or os.path.splitext(os.path.basename(after))[0].replace("-", " "),
                      "before": before, "after": after, "isNew": not before and bool(shot.get("isNew")), **more})

    for path in next_runs.bodies(run_dir):
        with open(path, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
        for heads, cells in _rows(text):
            side_of = [next((side for side in ("before", "after") if head.lower().startswith(side)), None) for head in heads]
            name = "" if side_of[0] or _IMAGE.search(cells[0]) else _words(cells[0])
            sides, others, says, alts = {}, [], "", {}
            for head, side, cell in zip(heads, side_of, cells):
                if side == "before":
                    says = _words(cell)
                for alt, quoted, bare in _IMAGE.findall(cell):
                    picture = _linked(run_dir, path, quoted or bare)
                    if picture and side and side not in sides:
                        sides[side] = picture
                        if _words(alt):
                            alts[side + "Alt"] = _words(alt)
                    elif picture:
                        others.append((picture, head, alt))
            if "after" in sides:
                new = {"isNew": True} if "before" not in sides and re.match(r"new\b", says, re.I) else {}
                add(name, sides.get("before"), sides["after"], **new, **alts)
            elif "before" in sides:
                others.insert(0, (sides["before"], "Before", ""))
            for picture, head, alt in others:
                add(name or alt, None, picture, isNew=False, label=head)
    for after, shot in shots.items():
        if after not in drawn:
            add("", shot["before"], after)
    return found[:run_checks.PICTURES_MAX]


def summary(run_dir):
    """The first paragraph of the pull request's body, as Markdown."""
    for path in next_runs.bodies(run_dir):
        with open(path, encoding="utf-8", errors="replace") as handle:
            blocks = re.split(r"\n\s*\n", handle.read(8000).strip())
        for block in blocks:
            text = " ".join(line for line in block.splitlines() if not line.startswith("#")).strip()
            if text and not text.startswith(("|", "![", "<!--", "```")):
                return text
    return ""


_LIMITS = re.compile(r"#{1,6}\s*(known )?limitations\s*:?\s*#*", re.I)
_ITEM = re.compile(r"^([-*+]|\d+[.)])\s+")
_NOTHING = re.compile(r"(none|nothing|n/?a|no)( (known|new))?( limitations)?\W*", re.I)


def limitation(run_dir):
    """The first sentence of the bodies' Limitations, as plain text."""
    for path in next_runs.bodies(run_dir):
        with open(path, encoding="utf-8", errors="replace") as handle:
            lines = [line.strip() for line in next_runs.prose_lines(handle.read())]
        start = next((at + 1 for at, line in enumerate(lines) if _LIMITS.fullmatch(line)), len(lines))
        said = []
        for line in lines[start:]:
            if line.startswith("#") or (said and (not line or _ITEM.match(line))):
                break
            if line:
                said.append(_ITEM.sub("", line))
        words = _words(" ".join(said))
        if words and not _NOTHING.fullmatch(words):
            return re.match(r".+?(?=[.!?](\s|$)|$)", words).group()
    return ""


def evidence(run_dir):
    """What the build proved and how big it is."""
    import run_checks
    import run_diff
    rows = [row for row in run_checks.panel(run_dir)["checks"] if not row.get("deploymentOnly")]
    found = {"checks": run_checks.summary(rows) if rows else "", "pictures": pictures(run_dir),
             "screens": screens(run_dir), "summary": summary(run_dir), "limitation": limitation(run_dir)}
    patch = run_diff.patch_summary(run_dir)
    if patch:
        files = patch[0]
        found.update(files=len(files), additions=sum(file.get("additions") or 0 for file in files),
                     deletions=sum(file.get("deletions") or 0 for file in files))
    return found
