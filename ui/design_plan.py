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
        return {
            "round": number,
            "stage": "plan",
            "title": _text(prior["title"]),
            "brief": _text(prior["brief"]),
            **({"variation": variation} if variation else {}),
            "options": [selected],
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
    return {
        "round": number,
        "stage": stage,
        "title": _text(raw.get("title")),
        "brief": _text(raw.get("brief")),
        **({"variation": variation} if variation else {}),
        **({"expectedCount": expected} if expected is not None else {}),
        "options": rows,
    }


def _plain(text):
    return re.sub(r"([\\\[\]<>*_~\x60])", r"\\\1", text)


def document(record):
    lines = ["---", "design: " + json.dumps(record, ensure_ascii=False, separators=(",", ":")),
             "---", "# " + _plain(record["title"]), "", _plain(record["brief"]), "",
             "## What will change", ""]
    rows = record["options"]
    if record["stage"] == "plan":
        lines.extend("- " + _plain(line) for line in rows[0]["decisions"])
    else:
        lines.extend("- **%s** %s" % (_plain(row["title"]), _plain(row["caption"])) for row in rows)
    lines.extend(["", "## Mockup", ""])
    for row in rows:
        # The brief extractor reads Markdown link labels up to the first closing bracket.
        label = _plain(row["title"].replace("[", "(").replace("]", ")"))
        asset = row["asset"]
        lines.extend(["![%s](../shots/after/%s.png)" % (label, asset), "",
                      "[Open %s](mockups/%s.html)" % (label, asset), ""])
    lines.extend(["## What Orc assumed", "", "None.", "", "## Left out", "",
                  "None." if record["stage"] == "plan" else "Choose a design before starting work.", ""])
    return "\n".join(lines)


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


def check_current(root, planning, source):
    record = _read(root, _snapshot(planning["designRound"]))
    if (record.get("stage") != planning.get("designStage")
            or record.get("round") != planning["designRound"] or document(record) != source):
        raise ValueError("Review the latest design before starting work.")
    for row in record["options"]:
        if _media(root, row["asset"]) != row["hashes"]:
            raise ValueError("The selected mockup changed. Publish a new round.")
    return record


def check_start(root, planning):
    """Recheck the chosen bytes even for Start from chat or a queued start."""
    if planning.get("designStage") != "plan":
        raise ValueError("Choose a design before starting work.")
    source = _file(root, "planning/planning.mdx").read_text(encoding="utf-8")
    if len(check_current(root, planning, source)["options"]) != 1:
        raise ValueError("Choose exactly one design before starting work.")
