"""How a frame's layers look: their type, colours, corners, padding and gaps.

``get_metadata`` gives each layer a place and a size, and says nothing of what
is inside a component. ``get_design_context`` writes the frame as React with
Tailwind classes, where every layer has its node id and real values, inside
components too. This reads that code into plain CSS for each layer, and never
runs any of it. The Design tab lays the CSS out off screen, so the parts of a
component get a place as well, and reads both sides with one function.

``<run>/figma/<slug>/looks.json`` is ``{"rules", "readAt", "parts"}``. Each part
is one answer, or the piece of it that is in this frame: ``{"id", "nodes"}``,
with ``by: "claude"`` for one the Design tab's button read. Nodes are in the
order they are drawn, each naming the one it is ``in`` by its number:
``{"in", "id", "name", "css"}`` for an element, ``{"in", "text"}`` for words.

Standard library only, as ``figma_design.py``, whose files these sit beside.
"""
from __future__ import annotations

import hashlib
import html
import json
import re

from . import figma_design as design

TOOL = "get_design_context"
FILE = "looks.json"
RULES = 1  # How the code is read. Looks read by older rules are read again.
NODES_MAX = 4000
TEXT_MAX = 400
# Figma answers for a section with an outline alone, so what is in it is read one by one.
OUTLINE_ONLY = ("section", "page")

INLINE = ("span", "a", "b", "i", "u", "em", "strong", "s", "small")
SIDES = {"": ("top", "right", "bottom", "left"), "x": ("left", "right"), "y": ("top", "bottom"),
         "t": ("top",), "r": ("right",), "b": ("bottom",), "l": ("left",), "s": ("left",), "e": ("right",)}
CORNERS = {"": ("top-left", "top-right", "bottom-right", "bottom-left"), "t": ("top-left", "top-right"),
           "r": ("top-right", "bottom-right"), "b": ("bottom-right", "bottom-left"), "l": ("top-left", "bottom-left"),
           "tl": ("top-left",), "tr": ("top-right",), "br": ("bottom-right",), "bl": ("bottom-left",)}
WEIGHTS = {"thin": 100, "extralight": 200, "light": 300, "regular": 400, "normal": 400, "book": 400, "medium": 500,
           "semibold": 600, "demibold": 600, "bold": 700, "extrabold": 800, "black": 900, "heavy": 900}
RADII = {"": "4px", "none": "0px", "xs": "2px", "sm": "4px", "md": "6px", "lg": "8px", "xl": "12px", "2xl": "16px", "3xl": "24px", "full": "9999px"}
TYPE_SIZES = {"xs": (12, 16), "sm": (14, 20), "base": (16, 24), "lg": (18, 28), "xl": (20, 28), "2xl": (24, 32), "3xl": (30, 36), "4xl": (36, 40)}
ALIGN = {"start": "flex-start", "end": "flex-end", "center": "center", "baseline": "baseline", "stretch": "stretch",
         "between": "space-between", "around": "space-around", "evenly": "space-evenly", "normal": "normal"}
WORDS = {
    **{word: {"display": word} for word in ("flex", "inline-flex", "grid", "inline-grid", "block", "inline-block", "inline", "contents")},
    **{word: {"position": word} for word in ("relative", "absolute")},
    **{word: {"text-transform": word} for word in ("uppercase", "lowercase", "capitalize")},
    **{"overflow-" + word: {"overflow": word} for word in ("clip", "hidden", "auto")},
    **{"whitespace-" + word: {"white-space": word} for word in ("nowrap", "pre", "pre-wrap", "normal")},
    **{"text-" + word: {"text-align": word} for word in ("left", "right", "center", "justify")},
    **{"border-" + word: {"border-style": word} for word in ("solid", "dashed", "dotted")},
    "hidden": {"display": "none"}, "text-nowrap": {"white-space": "nowrap"},
    "flex-row": {"flex-direction": "row"}, "flex-col": {"flex-direction": "column"}, "flex-wrap": {"flex-wrap": "wrap"},
    "flex-1": {"flex": "1 1 0%"}, "flex-none": {"flex": "none"}, "flex-auto": {"flex": "1 1 auto"},
    "grow": {"flex-grow": "1"}, "grow-0": {"flex-grow": "0"}, "shrink": {"flex-shrink": "1"}, "shrink-0": {"flex-shrink": "0"},
    "italic": {"font-style": "italic"}, "not-italic": {"font-style": "normal"},
    "underline": {"text-decoration-line": "underline"}, "line-through": {"text-decoration-line": "line-through"},
}
# What each class with a value sets. A colour or a size decides for itself in _set().
LENGTHS = {"w": ("width",), "h": ("height",), "size": ("width", "height"), "min-w": ("min-width",), "max-w": ("max-width",),
           "min-h": ("min-height",), "max-h": ("max-height",), "gap": ("row-gap", "column-gap"), "gap-x": ("column-gap",),
           "gap-y": ("row-gap",), "left": ("left",), "right": ("right",), "top": ("top",), "bottom": ("bottom",),
           "inset": ("top", "right", "bottom", "left"), "inset-x": ("left", "right"), "inset-y": ("top", "bottom"),
           "basis": ("flex-basis",), "tracking": ("letter-spacing",),
           **{"p" + key: tuple("padding-" + side for side in sides) for key, sides in SIDES.items()},
           **{"m" + key: tuple("margin-" + side for side in sides) for key, sides in SIDES.items()}}
PLAIN = {"grid-cols": "grid-template-columns", "grid-rows": "grid-template-rows", "col": "grid-column", "row": "grid-row",
         "aspect": "aspect-ratio", "flex": "flex"}
PLACES = {"items": "align-items", "justify": "justify-content", "content": "align-content", "self": "align-self",
          "place-items": "place-items", "place-content": "place-content"}
COLOR = re.compile(r"#[0-9a-f]{3,8}|(?:rgba?|hsla?|oklch|oklab|color)\(.*\)|white|black|transparent|currentcolor", re.I)
# All a value may call. Nothing here can fetch, so Figma's text cannot reach out through a style.
CALLS = {"calc", "min", "max", "clamp", "rgb", "rgba", "hsl", "hsla", "oklch", "oklab", "color", "minmax", "repeat", "fit-content",
         "linear-gradient", "radial-gradient", "conic-gradient", ""}


def _end(text, at):
    """Just past the bracket that closes the one at ``at``, whatever is quoted between them."""
    depth, quote = 0, None
    while at < len(text):
        char = text[at]
        if quote:
            if char == "\\":
                at += 1
            elif char == quote:
                quote = None
        elif char in "\"'`":
            quote = char
        elif char in "({[":
            depth += 1
        elif char in ")}]":
            depth -= 1
            if not depth:
                return at + 1
        at += 1
    return len(text)


# --------------------------------------------------------------- one class
def _plain(value):
    """A value with each token replaced by what Figma says it is worth, or None
    for a token it gives no value: ``var(--space\\/050,4px)`` is ``4px``."""
    out, at = "", 0
    while True:
        found = value.find("var(", at)
        if found < 0:
            return out + value[at:]
        end = _end(value, found + 3)
        _name, comma, worth = value[found + 4:end - 1].partition(",")
        worth = _plain(worth) if comma else None
        if worth is None:
            return None
        out, at = out + value[at:found] + worth, end


def _value(raw):
    """What is in a class's square brackets, as CSS, or None when it cannot be used."""
    value = _plain(raw)
    if value is None:
        return None
    value = re.sub(r"(?<!\\)_", " ", value).replace("\\", "").strip()
    if not value or re.search(r"[;{}<>@]", value):
        return None
    return value if all(call.lower() in CALLS for call in re.findall(r"([\w-]*)\(", value)) else None


def _length(value):
    """Tailwind's own steps as CSS: ``4`` is 16px, ``1/2`` is half and ``full`` is all of it."""
    named = {"px": "1px", "full": "100%", "auto": "auto", "fit": "fit-content", "min": "min-content", "max": "max-content", "none": "none"}
    if value in named:
        return named[value]
    if re.fullmatch(r"\d+/\d+", value):
        part, whole = value.split("/")
        return "%g%%" % (100 * int(part) / int(whole)) if int(whole) else None
    return "%gpx" % (float(value) * 4) if re.fullmatch(r"\d+(?:\.\d+)?", value) else None


def _minus(value):
    return None if value is None else value[1:] if value.startswith("-") else "-" + value if re.match(r"[\d.]", value) else "calc(-1 * %s)" % value


def _font(value, css):
    """``'DM_Sans:Semi_Bold',sans-serif`` is a family and its style."""
    value = re.sub(r"^(?:family-name|weight|number):", "", value)
    if re.fullmatch(r"\d{2,4}", value):
        css["font-weight"] = value
        return
    family, _, style = value.split(",")[0].strip().strip("'\"").partition(":")
    if family:
        css["font-family"] = "'%s'" % re.sub(r"[^\w .+-]", "", family)
    weight = WEIGHTS.get(re.sub(r"[^a-z]|italic|oblique", "", style.lower()))
    if weight:
        # A weight of its own, such as font-medium, says more than the style's name.
        css.setdefault("font-weight", str(weight))
    if re.search(r"italic|oblique", style, re.I):
        css.setdefault("font-style", "italic")


def _shadow(value):
    """A drop shadow as the box shadow that looks the same, whose blur is twice as wide."""
    half = re.search(r"calc\((.+?)\s*/\s*2\)", value)
    if half:
        return value.replace(half.group(0), half.group(1))
    numbers = list(re.finditer(r"(?<![\w.#(])-?[\d.]+(?:px)?(?![\w.%])", value))
    if len(numbers) < 3:
        return value
    blur = numbers[2]
    return "%s%gpx%s" % (value[:blur.start()], 2 * float(blur.group(0).replace("px", "")), value[blur.end():])


def _set(css, name, value, given):
    """One class that has a value. ``given`` is whether Figma wrote the value out in
    square brackets; otherwise it is one of Tailwind's own words or steps."""
    if name.startswith("border") and name[6:].lstrip("-") in SIDES:
        sides = SIDES[name[6:].lstrip("-")]
        kind, _, rest = value.partition(":")
        if kind in ("color", "length", "width") and rest:
            value = rest
        if COLOR.fullmatch(value):
            css.update({"border-%s-color" % side: value for side in sides})
        else:
            css.update({"border-%s-width" % side: value if given else "%spx" % value for side in sides
                        if given or value.isdigit()})
    elif name.startswith("rounded") and name[7:].lstrip("-") in CORNERS:
        radius = value if given else RADII.get(value)
        css.update({"border-%s-radius" % corner: radius for corner in CORNERS[name[7:].lstrip("-")] if radius})
    elif name == "bg":
        if COLOR.fullmatch(value):
            css["background-color"] = value
        elif "gradient(" in value:
            css["background-image"] = value
    elif name == "text":
        kind, _, rest = value.partition(":")
        if kind in ("color", "length") and rest:
            value = rest
        if COLOR.fullmatch(value):
            css["color"] = value
        elif given:
            css["font-size"] = value
        elif value in TYPE_SIZES:
            css["font-size"], css["line-height"] = ("%dpx" % size for size in TYPE_SIZES[value])
    elif name == "font":
        if given:
            _font(value, css)
        elif value in WEIGHTS:
            css["font-weight"] = str(WEIGHTS[value])
    elif name == "leading":
        # Figma leaves a line height with no unit only at 0, on a box round the real lines.
        css["line-height"] = value if given else {"none": "1"}.get(value) or _length(value) or "normal"
    elif name in ("shadow", "drop-shadow"):
        if given:
            css["box-shadow"] = ", ".join(filter(None, [css.get("box-shadow"), value if name == "shadow" else _shadow(value)]))
    elif name == "opacity":
        css["opacity"] = value if given else "%g" % (float(value) / 100) if value.isdigit() else "1"
    elif name == "rotate":
        css["rotate"] = value if given else "%sdeg" % value
    elif name in ("translate-x", "translate-y"):
        now = css.get("translate", "0px 0px").split(" ") if "calc" not in css.get("translate", "") else ["0px", "0px"]
        now[name == "translate-y"] = (value if given else _length(value) or "0px").replace(" ", "")
        css["translate"] = " ".join(now)
    elif name in PLACES:
        css[PLACES[name]] = ALIGN.get(value, value)
    elif name in PLAIN:
        css[PLAIN[name]] = re.sub(r"(?<=\d )0$", "0px", value) if name == "flex" else value
    elif name in LENGTHS:
        length = value if given else _length(value)
        if length and name == "inset" and " " in length and "(" not in length:
            parts = length.split(" ")
            css.update(zip(LENGTHS[name], (parts[0], parts[1], parts[2 if len(parts) > 2 else 0], parts[-1 if len(parts) > 3 else 1])))
        elif length:
            css.update(dict.fromkeys(LENGTHS[name], length))


def css_of(classes):
    """Tailwind classes, as Figma writes them, as CSS properties. One this does not
    know, or that is for another state or width, is left out."""
    css = {}
    for token in classes.split():
        if token in WORDS:
            css.update(WORDS[token])
            continue
        if token in ("border", "rounded"):
            token += "-1" if token == "border" else "-sm"
        elif re.fullmatch(r"border-[xytrbl]", token):
            token += "-1"
        bracket = token.find("-[")
        if bracket > 0 and token.endswith("]"):
            name, value, given = token[:bracket], _value(token[bracket + 2:-1]), True
        else:
            name, _, value = token.rpartition("-")
            given = False
        if ":" in name or not name.strip("-") or not value:
            continue
        minus = name.startswith("-")
        if minus:
            value = _minus(value if given else _length(value) if name[1:] in LENGTHS or name.startswith("-translate") else value + "deg")
            given = True
        if value:
            _set(css, name.lstrip("-"), value, given)
    return css


# ---------------------------------------------------------------- the code
def _attributes(text, at):
    """A tag's attributes from just after its name, where the tag ends, and
    whether it closes itself. A value is a string, or the code in its braces."""
    found = {}
    while at < len(text):
        while at < len(text) and text[at].isspace():
            at += 1
        if text.startswith("/>", at):
            return found, at + 2, True
        if text[at:at + 1] == ">":
            return found, at + 1, False
        name = re.compile(r"[\w:.-]+").match(text, at)
        if not name:
            at = _end(text, at) if text[at:at + 1] == "{" else at + 1
            continue
        at, value = name.end(), ""
        if text[at:at + 1] == "=":
            at += 1
            if text[at:at + 1] == "{":
                end = _end(text, at)
                value, at = text[at + 1:end - 1].strip(), end
            else:
                quote = text[at:at + 1]
                end = text.find(quote, at + 1) if quote in ("'", '"') else -1
                if end < 0:
                    return found, len(text), True
                value, at = html.unescape(text[at + 1:end]), end + 1
        found[name.group(0)] = value
    return found, len(text), True


def _literal(code):
    """The words in ``{"…"}`` or ``{`…`}``, or None for code that works them out."""
    quote = code[:1]
    if len(code) < 2 or quote not in "\"'`" or code[-1] != quote or "${" in code:
        return None
    return re.sub(r"\\(.)", lambda found: {"n": "\n", "t": "\t"}.get(found.group(1), found.group(1)), code[1:-1])


def _written(raw):
    """Words between tags as JSX reads them: a line break and the indent round it do not count."""
    lines = raw.split("\n")
    lines = [line if not number else line.lstrip() for number, line in enumerate(lines)]
    lines = [line if number == len(lines) - 1 else line.rstrip() for number, line in enumerate(lines)]
    return html.unescape(" ".join(line for line in lines if line))


def read_code(text):
    """The elements Figma's code draws, in order, or an empty list when the
    answer holds no code: a section gets an outline alone."""
    text = str(text or "")
    component = re.search(r"export default function\b", text)
    drawn = re.compile(r"return\s*\(?\s*(?=<)").search(text, component.end()) if component else None
    if not drawn:
        return []
    nodes, inside, at = [], [], drawn.end()

    def add(node):
        nodes.append({"in": inside[-1] if inside else -1, **node})
        return len(nodes) - 1

    def say(words):
        if words and inside:
            add({"text": words[:TEXT_MAX]})

    while at < len(text) and len(nodes) < NODES_MAX:
        if text[at] == "{":
            end = _end(text, at)
            say(_literal(text[at + 1:end - 1].strip()))
            at = end
            continue
        if text[at] != "<":
            end = min(place for place in (text.find("<", at), text.find("{", at), len(text)) if place >= 0)
            say(_written(text[at:end]))
            at = end
            continue
        if text.startswith("</", at):
            at = text.find(">", at) + 1 or len(text)
            if inside:
                inside.pop()
            if not inside:
                break
            continue
        name = re.compile(r"[\w.]*").match(text, at + 1)
        given, at, alone = _attributes(text, name.end())
        tag = name.group(0)
        if tag == "br":
            say("\n")
            continue
        if tag == "img":
            # A picture fills the layer it is in, and is not a layer itself.
            if inside:
                nodes[inside[-1]]["picture"] = True
            continue
        classes = given.get("className", "")
        css = css_of(_literal(classes) or "" if classes[:1] == "`" else classes)
        if tag in INLINE:
            css.setdefault("display", "inline")
        background = re.search(r"backgroundImage:\s*(\"[^\"]*\"|'[^']*')", given.get("style", ""))
        gradient = _value(_literal(background.group(1)).replace("_", "\\_")) if background else None
        if gradient:
            css["background-image"] = gradient
        node = {"id": design.node_id(given.get("data-node-id")), "css": css,
                "name": " ".join((given.get("data-name") or (tag if tag[:1].isupper() else "")).split())[:60]}
        number = add({key: value for key, value in node.items() if value})
        if not alone:
            inside.append(number)
        elif not inside:
            break
    return nodes


def _part(nodes, top):
    """One element and all that is in it, numbered from it."""
    numbers, kept = {top: 0}, [{**nodes[top], "in": -1}]
    for number in range(top + 1, len(nodes)):
        around = numbers.get(nodes[number]["in"])
        if around is not None:
            numbers[number] = len(kept)
            kept.append({**nodes[number], "in": around})
    return {"id": nodes[top]["id"], "nodes": kept}


def parts_in(nodes, layers):
    """The pieces of one answer that are in this frame: its outermost elements
    whose node is one of ``layers``. An agent may have read one component of the
    frame, or the whole section the frame is in."""
    parts, taken = [], set()
    for number, node in enumerate(nodes):
        if node["in"] in taken:
            taken.add(number)
        elif node.get("id") in layers:
            taken.add(number)
            parts.append(_part(nodes, number))
    return parts


# --------------------------------------------------------------- the frame
def _shape(layer):
    """What a layer and everything in it measure, as one word, to tell whether it changed."""
    boxes = [[item["id"], item["x"], item["y"], item["width"], item["height"]] for item, _parent, _at in design._walk(layer)]
    return hashlib.sha256(json.dumps(boxes).encode()).hexdigest()[:12]


def _layers(frame):
    return {layer["id"]: layer for layer, _parent, _at in design._walk(frame["layers"])}


def of(run_dir, slug):
    """What is known of how the frame's layers look."""
    kept = design.read_json(design.folder(run_dir, slug) / FILE)
    return kept if isinstance(kept, dict) and kept.get("rules") == RULES and isinstance(kept.get("parts"), list) else None


def keep(run_dir, slug, supplied=()):
    """Bring ``looks.json`` up to date: each answer Figma gave the run's agent,
    newest first, then what the tab's button read, for a part whose outline is
    still the same. ``supplied`` are answers the agent saved itself."""
    base = design.folder(run_dir, slug)
    frame = design.read_json(base / "frame.json", {}) or {}
    if not isinstance(frame.get("layers"), dict):
        return None
    layers = _layers(frame)
    answers = [*supplied, *(design.answer_text(told) for told in design.file_answers(run_dir, TOOL, frame.get("fileKey")))]
    found = [part for answer in answers for part in parts_in(read_code(answer), layers)]
    before = (of(run_dir, slug) or {}).get("parts") or []
    found += [part for part in before if part.get("by") == "claude" and part.get("id") in layers
              and part.get("shape") == _shape(layers[part["id"]])]
    return _save(base, found)


def add(run_dir, slug, layer, answer):
    """Keep what the Design tab's button read of one layer. False when the answer holds no code for it."""
    base = design.folder(run_dir, slug)
    layers = _layers(design.read_json(base / "frame.json", {}))
    found = [{**part, "by": "claude", "shape": _shape(layers[part["id"]])} for part in parts_in(read_code(answer), layers)]
    if not any(part["id"] == layer for part in found):
        return False
    _save(base, [*found, *((of(run_dir, slug) or {}).get("parts") or [])])
    return True


def _save(base, found):
    """The parts, without one that only repeats what those before it say."""
    parts, seen = [], set()
    for part in found:
        ids = {node["id"] for node in part["nodes"] if node.get("id")}
        if ids - seen:
            parts.append(part)
            seen |= ids
    looks = {"rules": RULES, "readAt": design.now(), "parts": parts}
    design.write_json(base / FILE, looks)
    return looks


def layers_of(frame, looks):
    """Each layer by id, from the outline and from the code: its kind, name, words,
    CSS and what it is ``in``. A small component Figma writes without a node id gets
    one from its place in its part, as design-parts.js names it."""
    known = {layer["id"]: {"kind": layer["type"], "name": layer["name"], "text": layer["name"] if layer["type"] == "text" else "",
                           "css": {}, "in": parent and parent["id"]} for layer, parent, _at in design._walk(frame["layers"])}
    told = set()
    for part in (looks or {}).get("parts") or []:
        named, words = [], {}
        for number, node in enumerate(part["nodes"]):
            around = named[node["in"]] if node["in"] >= 0 else None
            own = node.get("id") or ("%s~%d" % (part["id"], number) if node.get("name") else None)
            named.append(own or around)
            if "text" in node:
                words.setdefault(around, []).append(node["text"])
            elif own and own not in told:
                known[own] = {"kind": "frame", "name": node.get("name") or "", "text": "", "in": around, **known.get(own, {}), "css": node.get("css") or {}}
        for own, said in words.items():
            if own and own not in told:
                text = " ".join("".join(said).split())
                known[own].update(text=text, name=known[own]["name"] or text[:40], kind="text" if known[own]["kind"] == "frame" else known[own]["kind"])
        told.update(own for own in named if own)
    return known


def unread(frame, looks):
    """The outermost layers Figma has not given code for, largest first."""
    seen = {node.get("id") for part in (looks or {}).get("parts") or [] for node in part["nodes"]}

    def visit(layer):
        if layer["id"] in seen or layer["type"] in design.LAYER_TAGS_SKIPPED:
            return []
        if layer["type"] in OUTLINE_ONLY:
            return [item for child in layer.get("children") or [] for item in visit(child)]
        return [layer]
    left = visit(frame["layers"])
    return [layer["id"] for layer in sorted(left, key=lambda layer: -(layer["width"] or 0) * (layer["height"] or 0))]
