"""Compile a Design round into the same short, buildable document as a plan.

Only the displayed round goes in the document. Earlier options keep stable
names so a note on an image can never drift onto a replacement image.
"""
import hashlib
import json
import os
import re
import tempfile


VARIATIONS = ("subtle", "balanced", "bold", "wild")
MIN_OPTIONS = 2
MAX_OPTIONS = 6
LETTERS = "ABCDEF"


def _file(root, name):
    path = root / name
    if path.resolve() != path or not path.is_file():
        raise ValueError("Expected a file inside this run: " + name)
    return path


def _read(root, name):
    path = _file(root, name)
    if path.stat().st_size > 64000:
        raise ValueError("Keep the design brief under 64 KB")
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError("Expected a design object")
    return value


def _text(field):
    if not isinstance(field, str) or not field.strip() or len(field) > 600 or len(field.splitlines()) != 1:
        raise ValueError("Give each title, caption and decision one short line")
    return field.strip()


def _variation(value):
    if value is None:
        return None
    if not isinstance(value, str) or value not in VARIATIONS:
        raise ValueError("Use one of subtle, balanced, bold or wild for variation")
    return value


def _media(root, asset):
    if not isinstance(asset, str) or not re.fullmatch(r"design-[1-9][0-9]*-[a-f]", asset):
        raise ValueError("Use a numbered design asset such as design-1-a")
    hashes = {}
    for name in ("planning/mockups/%s.html", "shots/after/%s.png"):
        path = _file(root, name % asset)
        with path.open("rb") as stream:
            if path.suffix == ".png" and stream.read(8) != b"\x89PNG\r\n\x1a\n":
                raise ValueError("Capture a PNG for " + asset)
            stream.seek(0)
            digest = hashlib.sha256()
            for block in iter(lambda: stream.read(65536), b""):
                digest.update(block)
        hashes[path.suffix[1:]] = digest.hexdigest()
    return hashes


def _option(root, row, asset):
    if not isinstance(row, dict):
        raise ValueError("Expected a design option")
    decisions = row.get("decisions")
    if not isinstance(decisions, list) or not 1 <= len(decisions) <= 6:
        raise ValueError("Give each option one to six decisions")
    variation = _variation(row.get("variation"))
    model = _text(row["model"]) if row.get("model") is not None else None
    return {
        "asset": asset,
        "title": _text(row.get("title")),
        "caption": _text(row.get("caption")),
        "decisions": [_text(line) for line in decisions],
        **({"variation": variation} if variation else {}),
        **({"model": model} if model else {}),
        "hashes": _media(root, asset),
    }


def _snapshot(number):
    return "planning/mockups/round-%d.json" % number


def _draft_fields(root, planning, stage, design, *, inherit_target=True):
    # A revision may replace the comparison several times before the next pick.
    if not (planning.get("designDraft") or
            (planning.get("designStep") and (root / "planning/plan-draft.mdx").exists())):
        return {}
    if "replaces" in design:
        target = None if design["replaces"] is None else _text(design["replaces"])
    else:
        target = planning.get("designTarget") if inherit_target else None
    return {("includesDraft" if stage == "plan" else "requiresDraft"): True,
            **({"replaces": target} if target else {})}


def remember_draft(planning, record):
    """Keep a draft required across previews, comparisons and selections."""
    if record.get("requiresDraft") or record.get("includesDraft"):
        planning["designDraft"] = True
        if record.get("replaces"):
            planning["designTarget"] = record["replaces"]
        else:
            planning.pop("designTarget", None)


def prepare(root, planning, stage, use=None):
    previous = planning.get("designRound", 0)
    number = previous + 1
    if number > 1000:
        raise ValueError("Design sessions support up to 1000 rounds")
    if use:
        match = re.fullmatch(r"([1-9][0-9]*):([A-F])", use)
        if not match or int(match[1]) > previous:
            raise ValueError("Pick a published option such as 1:A")
        prior = _read(root, _snapshot(int(match[1])))
        idx = LETTERS.index(match[2])
        if prior.get("round") != int(match[1]) or idx >= len(prior["options"]):
            raise ValueError("No such design option")
        selected = prior["options"][idx]
        if not isinstance(selected, dict) or _option(root, selected, selected["asset"]) != selected:
            raise ValueError("The selected mockup changed. Publish a new round.")
        variation = _variation(selected.get("variation") or prior.get("variation"))
        # A custom design has its own asset but no siblings. Reopen the
        # latest comparison when the user selects it from history.
        comparison = {}
        if prior.get("stage") == "compare":
            comparison["comparisonCount"] = len(prior["options"])
        elif prior.get("stage") == "plan":
            for candidate in range(previous, 0, -1):
                snapshot = _read(root, _snapshot(candidate))
                if snapshot.get("stage") == "compare":
                    comparison["comparisonRound"] = candidate
                    comparison["comparisonCount"] = len(snapshot["options"])
                    break
                if snapshot.get("comparisonRound"):
                    comparison["comparisonRound"] = snapshot["comparisonRound"]
                    if snapshot.get("comparisonCount"):
                        comparison["comparisonCount"] = snapshot["comparisonCount"]
                    break
        return {
            **comparison,
            "round": number,
            "stage": "plan",
            "title": _text(prior["title"]),
            "brief": _text(prior["brief"]),
            **({"variation": variation} if variation else {}),
            "options": [selected],
            **_draft_fields(root, planning, "plan", prior, inherit_target=False),
        }
    raw = _read(root, "planning/design.json")
    if raw.get("round") != number:
        raise ValueError("Write design round %d with fresh asset names" % number)
    options = raw.get("options")
    if not isinstance(options, list):
        raise ValueError("Expected a list of design options")
    if stage == "compare":
        if not MIN_OPTIONS <= len(options) <= MAX_OPTIONS:
            raise ValueError("Expected %d to %d options for compare" % (MIN_OPTIONS, MAX_OPTIONS))
    elif stage == "preview":
        if not 1 <= len(options) < MAX_OPTIONS:
            raise ValueError("Expected 1 to %d options for preview" % (MAX_OPTIONS - 1))
    else:
        if len(options) != 1:
            raise ValueError("Expected 1 option for plan")
        if not previous:
            raise ValueError("Compare two or more options before settling a design")
    rows = [_option(root, row, "design-%d-%s" % (number, key))
            for row, key in zip(options, LETTERS.lower())]
    if stage in ("compare", "preview") and len({row["hashes"]["png"] for row in rows}) != len(rows):
        raise ValueError("Each option needs a different picture")
    variation = _variation(raw.get("variation"))
    expected = None
    if stage == "preview" and raw.get("expectedCount") is not None:
        raw_expected = raw.get("expectedCount")
        if (not isinstance(raw_expected, int) or isinstance(raw_expected, bool)
                or not max(MIN_OPTIONS, len(rows) + 1) <= raw_expected <= MAX_OPTIONS):
            raise ValueError("expectedCount must be between %d and %d" % (max(MIN_OPTIONS, len(rows) + 1), MAX_OPTIONS))
        expected = raw_expected
    record = {
        "round": number,
        "stage": stage,
        "title": _text(raw.get("title")),
        "brief": _text(raw.get("brief")),
        **({"variation": variation} if variation else {}),
        **({"expectedCount": expected} if expected is not None else {}),
        "options": rows,
        **_draft_fields(root, planning, stage, raw),
    }
    fields = {"includesDraft": True} if record.get("requiresDraft") else {}
    draft = draft_text(root, fields)
    if draft is not None:
        record["draftSha256"] = hashlib.sha256(draft.encode()).hexdigest()
    if stage == "compare":
        # Captions alone cannot tell us whether every choice will be buildable.
        for row in rows:
            chosen = {**record, **fields, "stage": "plan", "round": number + 1, "options": [row]}
            problems = check_document(root, document(chosen, draft), chosen, draft)
            if problems:
                raise ValueError(" ".join(problems))
    return record


def _plain(text):
    return re.sub(r"([\\\[\]<>*_~\x60])", r"\\\1", text)


def draft_text(root, record):
    if record and record.get("includesDraft"):
        return _file(root, "planning/plan-draft.mdx").read_text(encoding="utf-8")
    return None


def document(record, draft=None):
    header = "---\ndesign: " + json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n---\n"
    rows = record["options"]
    if record["stage"] == "plan":
        changes = ["- " + _plain(line) for line in rows[0]["decisions"]]
    else:
        changes = ["- **%s** %s" % (_plain(row["title"]), _plain(row["caption"])) for row in rows]
    mockup = []
    for row in rows:
        # The brief extractor reads Markdown link labels up to the first closing bracket.
        label = _plain(row["title"].replace("[", "(").replace("]", ")"))
        asset = row["asset"]
        mockup.extend(["![%s](../shots/after/%s.png)" % (label, asset),
                       "[Open %s](mockups/%s.html)" % (label, asset)])
    if record.get("includesDraft"):
        import plan_check

        return header + plan_check.with_design(draft, "\n".join(changes), mockup, record.get("replaces"))
    return header + "\n".join([
        "# " + _plain(record["title"]), "", _plain(record["brief"]), "",
        "## What will change", "", *changes, "", "## Mockup", "", "\n\n".join(mockup), "",
        "## What Orc assumed", "", "None.", "", "## Left out", "",
        "None." if record["stage"] == "plan" else "Choose a design before starting work.", ""])


def check_document(root, text, record, draft):
    import plan_check

    # A pick reuses up to six validated decisions. The original comparison
    # counted its captions instead, so a long choice must not need a rewrite.
    extra = 0
    if record and record["stage"] == "plan" and draft is None:
        option = record["options"][0]
        if int(option["asset"].split("-")[1]) < record["round"]:
            extra = sum(plan_check.words(_plain(line)) for line in option["decisions"])
    return plan_check.check(text, root, design_draft=draft, decision_words=extra)


def publish(root, record, text):
    if record["stage"] != "preview":
        path = root / _snapshot(record["round"])
        if path.exists():
            if _read(root, _snapshot(record["round"])) != record:
                raise ValueError("That round was already published")
        else:
            with path.open("x", encoding="utf-8") as stream:
                json.dump(record, stream, ensure_ascii=False)
    folder = root / "planning"
    with tempfile.NamedTemporaryFile(mode="w", dir=folder, encoding="utf-8", delete=False) as stream:
        stream.write(text)
    os.replace(stream.name, folder / "planning.mdx")


def pick(root, planning, number, letter, save):
    """Publish one existing option, keeping the comparison available in history."""
    source = _file(root, "planning/planning.mdx").read_text(encoding="utf-8")
    current = check_current(root, planning, source)
    if current["stage"] not in ("compare", "plan") or not 1 <= number <= current["round"]:
        raise ValueError("Choose a published design.")
    record = prepare(root, planning, "plan", f"{number}:{letter}")
    draft = draft_text(root, record)
    # Compare the exact draft used to build the selection, before publishing
    # anything. A lost draft must never turn a multi-step plan into a design.
    if current.get("draftSha256") and (
            draft is None or hashlib.sha256(draft.encode()).hexdigest() != current["draftSha256"]):
        raise ValueError("The plan draft changed or is missing. Publish the comparison again.")
    text = document(record, draft)
    problems = check_document(root, text, record, draft)
    if problems:
        raise ValueError(" ".join(problems))
    updated = {**planning, "designStage": "plan", "designRound": record["round"]}
    # The selection finishes an ordinary plan's comparison too. Later comments
    # now revise the selected visual plan.
    updated.pop("designStep", None)
    remember_draft(updated, record)
    snapshot = root / _snapshot(record["round"])
    existed = snapshot.exists()
    # Reserve the previous file before publishing. Even a full disk must not
    # require a second document write to get back to the last usable round.
    path = root / "planning/planning.mdx"
    with tempfile.TemporaryDirectory(dir=path.parent) as folder:
        backup = os.path.join(folder, path.name)
        os.link(path, backup)
        try:
            publish(root, record, text)
            save(updated)
        except (OSError, ValueError):
            try:
                os.replace(backup, path)
            finally:
                if not existed:
                    snapshot.unlink(missing_ok=True)
            raise
    return text


def check_current(root, planning, source):
    record = _read(root, _snapshot(planning["designRound"]))
    if (record.get("stage") != planning.get("designStage")
            or record.get("round") != planning["designRound"]
            or document(record, draft_text(root, record)) != source):
        raise ValueError("Review the latest design before starting work.")
    for row in record["options"]:
        if _media(root, row["asset"]) != row["hashes"]:
            raise ValueError("The selected mockup changed. Publish a new round.")
    return record


def settle(root, planning, source):
    """Check the ordinary plan that ends a comparison a plan started, and return
    the last design round it uses. It shows one design: a published one with its
    bytes unchanged, or one drawn after the comparison from the user's notes."""
    latest, stage = planning.get("designRound", 0), planning.get("designStage")
    if stage is None:
        return latest
    if stage != "compare":
        raise ValueError("Publish the designs with --design compare before writing the plan.")
    shown = set(re.findall(r"\]\(\.\./shots/after/(design-[1-9][0-9]*-[a-f])\.png\)", source))
    if len(shown) != 1:
        raise ValueError("Show the one design the user picked under ## Mockup.")
    asset, = shown
    number = int(asset.split("-")[1])
    if number > latest + 1:
        raise ValueError("Name the new design design-%d-a" % (latest + 1))
    hashes = _media(root, asset)
    if number <= latest and hashes not in [
            row["hashes"] for row in _read(root, _snapshot(number))["options"] if row["asset"] == asset]:
        raise ValueError("The selected mockup changed. Publish a new round.")
    return max(latest, number)


def is_round(source):
    """Whether a plan document is a compiled Design round."""
    return source.startswith("---\ndesign: ")


def check_start(root, planning):
    """Recheck the chosen bytes even for Start from chat or a queued start."""
    if planning.get("designStage") != "plan":
        raise ValueError("Choose a design before starting work.")
    source = _file(root, "planning/planning.mdx").read_text(encoding="utf-8")
    if len(check_current(root, planning, source)["options"]) != 1:
        raise ValueError("Choose exactly one design before starting work.")
