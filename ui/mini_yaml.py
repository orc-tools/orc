"""A small YAML reader for API description files.

This standard-library reader handles the YAML that
OpenAPI tools such as rswag and Swagger write: block mappings and sequences,
plain and quoted scalars, flow collections, block scalars, comments, simple
anchors and aliases, and the first document of a stream. Anything else raises
YamlError with the line it stopped on, so a caller can report the file
instead of guessing at its meaning.
"""

import re

__all__ = ["loads", "YamlError"]


# Each alias is the same object as its anchor, and writing the result out
# copies it every time: aliases of aliases make a small file into gigabytes.
# A document is refused when written out it would hold more values than this.
MAX_EXPANDED_VALUES = 1_000_000


def _expanded_size(value, sizes):
    """How many values ``value`` holds once every alias is copied out,
    counting each shared object once (``sizes`` keeps them by id)."""
    known = sizes.get(id(value))
    if known is not None:
        return known
    if isinstance(value, dict):
        size = 1 + sum(_expanded_size(item, sizes) for item in value.values())
    elif isinstance(value, list):
        size = 1 + sum(_expanded_size(item, sizes) for item in value)
    else:
        return 1
    sizes[id(value)] = size
    return size


class YamlError(ValueError):
    """The text is not YAML this reader understands."""

    def __init__(self, message, line=None):
        self.line = line
        super().__init__(f"line {line}: {message}" if line else message)


_INT = re.compile(r"[-+]?(0|[1-9][0-9_]*)$")
_OCT_HEX = re.compile(r"0o[0-7]+$|0x[0-9a-fA-F]+$")
_FLOAT = re.compile(r"[-+]?(\d[\d_]*\.\d*|\.\d+|\d[\d_]*)([eE][-+]?\d+)?$")
_BLOCK_HEADER = re.compile(r"([|>])([-+]?)([1-9]?)([-+]?)$")
_ANCHOR = re.compile(r"&([^\s,\[\]{}]+)\s*")
_ALIAS = re.compile(r"\*([^\s,\[\]{}]+)$")
_TAG = re.compile(r"(!!?[A-Za-z0-9_:./-]*)\s*")

_ESCAPES = {
    "0": "\0", "a": "\a", "b": "\b", "t": "\t", "\t": "\t", "n": "\n",
    "v": "\v", "f": "\f", "r": "\r", "e": "\x1b", " ": " ", '"': '"',
    "/": "/", "\\": "\\", "N": "\x85", "_": "\xa0", "L": " ",
    "P": " ",
}


def loads(text):
    """Parse the first YAML document in ``text`` into Python values."""
    if not isinstance(text, str):
        raise YamlError("expected text")
    parser = _Parser(text)
    try:
        value = parser.parse()
        if parser.anchors and _expanded_size(value, {}) > MAX_EXPANDED_VALUES:
            raise YamlError("its aliases expand to more than %d values" % MAX_EXPANDED_VALUES)
        return value
    except YamlError:
        raise
    except RecursionError:
        raise YamlError("nested too deeply", parser.current_line()) from None
    except (IndexError, KeyError, TypeError, AttributeError, ValueError) as exc:
        # A gap in this reader, not a crash for the caller.
        raise YamlError(f"cannot read this YAML ({type(exc).__name__})", parser.current_line()) from None


def _properties(text, pos=0):
    """An anchor and a tag may precede a value in either order."""
    anchor = tag = None
    while pos < len(text) and text[pos] in "&!":
        if text[pos] == "&" and anchor is None:
            match = _ANCHOR.match(text, pos)
            if not match:
                break
            anchor = match.group(1)
        elif text[pos] == "!" and tag is None:
            match = _TAG.match(text, pos)
            tag = match.group(1)
        else:
            break
        pos = match.end()
    return anchor, tag, pos


def _scalar(text, tag=None):
    """Type one plain scalar: booleans, nulls, ints and floats, else a string."""
    if tag == "!!str":
        return text
    if text in ("", "~", "null", "Null", "NULL"):
        return None
    if text in ("true", "True", "TRUE"):
        return True
    if text in ("false", "False", "FALSE"):
        return False
    if re.match(r"[-+]?0\d+$", text):
        return text  # Leading zeros (an id or zip code) stay as written.
    if _INT.match(text):
        return int(text.replace("_", ""))
    if _OCT_HEX.match(text):
        return int(text, 0)
    if _FLOAT.match(text) and any(c.isdigit() for c in text):
        return float(text.replace("_", ""))
    if text in (".inf", ".Inf", "+.inf"):
        return float("inf")
    if text in ("-.inf", "-.Inf"):
        return float("-inf")
    if text in (".nan", ".NaN"):
        return float("nan")
    return text


def _strip_comment(text):
    """Drop a trailing ``# comment`` that sits outside quotes."""
    if "#" not in text:
        return text.rstrip()
    quote = None
    i = 0
    while i < len(text):
        c = text[i]
        if quote == '"':
            if c == "\\":
                i += 1
            elif c == '"':
                quote = None
        elif quote == "'":
            if c == "'" and text[i + 1:i + 2] == "'":
                i += 1
            elif c == "'":
                quote = None
        elif c in "\"'" and (i == 0 or text[i - 1] in " \t[{,:"):
            quote = c
        elif c == "#" and (i == 0 or text[i - 1] in " \t"):
            return text[:i].rstrip()
        i += 1
    return text.rstrip()


def _find_key_colon(text):
    """Index of the ``:`` that ends a mapping key on this line, or -1.

    A key ends at a colon followed by a space or the end of the line, outside
    quotes and flow brackets, so ``activity:read`` and URLs stay scalars.
    """
    start = 0
    if text.startswith(("!", "&")):
        _, _, start = _properties(text)
    if text.startswith(("\"", "'"), start):
        end = _quoted_end(text, start)
        if end < 0:
            return -1
        rest = text[end + 1:]
        stripped = rest.lstrip()
        if stripped.startswith(":") and (len(stripped) == 1 or stripped[1] in " \t"):
            return end + 1 + (len(rest) - len(stripped))
        return -1
    if text.startswith(("[", "{"), start):
        return -1
    for i, c in enumerate(text):
        if c == ":" and (i + 1 == len(text) or text[i + 1] in " \t"):
            return i
        if c == "#" and i and text[i - 1] in " \t":
            return -1
    return -1


def _quoted_end(text, start):
    """Index of the quote closing the quoted scalar opened at ``start``."""
    quote = text[start]
    i = start + 1
    while i < len(text):
        c = text[i]
        if quote == '"' and c == "\\":
            i += 2
            continue
        if c == quote:
            if quote == "'" and i + 1 < len(text) and text[i + 1] == "'":
                i += 2
                continue
            return i
        i += 1
    return -1


def _unquote(raw, line):
    """Turn the full text of a quoted scalar (quotes included) into a string."""
    quote, body = raw[0], raw[1:-1]
    # A quoted scalar that spans lines folds each line break into a space,
    # and an empty line into a newline.
    if "\n" in body:
        parts = body.split("\n")
        out = parts[0].rstrip(" \t")
        blank = 0
        last = len(parts) - 2
        for index, part in enumerate(parts[1:]):
            # Spaces around a line break fold away, but those before the
            # closing quote are content.
            part = part.lstrip(" \t") if index == last else part.strip(" \t")
            if not part:
                blank += 1
                continue
            if quote == '"' and out.endswith("\\") and not out.endswith("\\\\"):
                out = out[:-1] + ("\n" * blank) + part
            else:
                out += ("\n" * blank if blank else " ") + part
            blank = 0
        out += "\n" * blank
        body = out
    if quote == "'":
        return body.replace("''", "'")
    out = []
    i = 0
    while i < len(body):
        c = body[i]
        if c != "\\":
            out.append(c)
            i += 1
            continue
        nxt = body[i + 1:i + 2]
        if nxt in _ESCAPES:
            out.append(_ESCAPES[nxt])
            i += 2
        elif nxt in ("x", "u", "U"):
            size = {"x": 2, "u": 4, "U": 8}[nxt]
            digits = body[i + 2:i + 2 + size]
            try:
                out.append(chr(int(digits, 16)))
            except ValueError:
                raise YamlError(f"bad escape \\{nxt}{digits}", line) from None
            i += 2 + size
        else:
            raise YamlError(f"unknown escape \\{nxt}", line)
    return "".join(out)


class _Flow:
    """Reads one flow collection or scalar, such as ``[a, {b: 1}]``."""

    def __init__(self, text, line, anchors):
        self.text = text
        self.pos = 0
        self.line = line
        self.anchors = anchors

    def error(self, message):
        raise YamlError(message, self.line)

    def skip(self):
        while self.pos < len(self.text) and self.text[self.pos] in " \t\n":
            self.pos += 1

    def value(self):
        self.skip()
        anchor, tag, self.pos = _properties(self.text, self.pos)
        c = self.text[self.pos:self.pos + 1]
        if tag == "!!str" and c in ("[", "{", "*"):
            self.error("!!str needs a scalar")
        if c == "[":
            result = self.sequence()
        elif c == "{":
            result = self.mapping()
        elif c in ("'", '"'):
            end = _quoted_end(self.text, self.pos)
            if end < 0:
                self.error("unterminated quoted scalar")
            result = _unquote(self.text[self.pos:end + 1], self.line)
            self.pos = end + 1
        elif c == "*":
            match = re.compile(r"\*([^\s,\[\]{}]+)").match(self.text, self.pos)
            if not match:
                self.error("an alias needs a name")
            name = match.group(1)
            if name not in self.anchors:
                self.error(f"unknown alias *{name}")
            self.pos = match.end()
            result = self.anchors[name]
        else:
            result = _scalar(self.plain(), tag)
        if anchor:
            self.anchors[anchor] = result
        return result

    def plain(self):
        start = self.pos
        while self.pos < len(self.text):
            c = self.text[self.pos]
            if c in ",]}":
                break
            if c == ":" and self.text[self.pos + 1:self.pos + 2] in ("", " ", "\n", ",", "]", "}"):
                break
            if c == "#" and self.text[self.pos - 1:self.pos] in (" ", "\n"):
                self.error("comment inside a flow collection")
            self.pos += 1
        return " ".join(self.text[start:self.pos].split())

    def expect_separator(self, closer):
        self.skip()
        c = self.text[self.pos:self.pos + 1]
        if c == ",":
            self.pos += 1
            return False
        if c == closer:
            self.pos += 1
            return True
        self.error(f"expected ',' or '{closer}' in flow collection")

    def sequence(self):
        self.pos += 1
        items = []
        while True:
            self.skip()
            if self.text[self.pos:self.pos + 1] == "]":
                self.pos += 1
                return items
            if self.pos >= len(self.text):
                self.error("unterminated flow sequence")
            items.append(self.value())
            if self.expect_separator("]"):
                return items

    def mapping(self):
        self.pos += 1
        result = {}
        while True:
            self.skip()
            if self.text[self.pos:self.pos + 1] == "}":
                self.pos += 1
                return result
            if self.pos >= len(self.text):
                self.error("unterminated flow mapping")
            key = self.value()
            self.skip()
            value = None
            if self.text[self.pos:self.pos + 1] == ":":
                self.pos += 1
                self.skip()
                if self.text[self.pos:self.pos + 1] not in (",", "}"):
                    value = self.value()
            result[_key(key, self.line)] = value
            if self.expect_separator("}"):
                return result


def _key(key, line):
    if isinstance(key, (dict, list)):
        raise YamlError("a mapping key must be a scalar", line)
    return key


def _flow_balanced(text):
    """True when every bracket opened outside quotes in ``text`` is closed."""
    depth = 0
    i = 0
    while i < len(text):
        c = text[i]
        if c in "\"'":
            end = _quoted_end(text, i)
            if end < 0:
                return False
            i = end
        elif c in "[{":
            depth += 1
        elif c in "]}":
            depth -= 1
        i += 1
    return depth <= 0


class _Parser:
    def __init__(self, text):
        self.anchors = {}
        # Each line is [indent, text, line number]. Sequence items rewrite
        # their own line in place to a deeper "virtual" line, so "- a: 1"
        # reads as a mapping indented past the dash.
        self.lines = []
        started = False
        for number, raw in enumerate(text.replace("\r\n", "\n").split("\n"), 1):
            if number == 1:
                raw = raw.lstrip("﻿")
            if not started:
                if raw.startswith("%"):
                    continue
                if raw.rstrip() == "---" or raw.startswith("--- "):
                    started = True
                    rest = raw[4:].strip()
                    if rest and not rest.startswith("#"):
                        self.lines.append([0, rest, number])
                    continue
                if raw.strip() and not raw.lstrip().startswith("#"):
                    started = True
            elif raw.rstrip() in ("---", "...") or raw.startswith("--- "):
                break  # Only the first document.
            body = raw.lstrip(" ")
            if body.startswith("\t") and body.strip():
                raise YamlError("tab used for indentation", number)
            self.lines.append([len(raw) - len(body), body.rstrip("\n"), number])
        self.i = 0

    # -- line helpers -----------------------------------------------------

    def current_line(self):
        if self.i < len(self.lines):
            return self.lines[self.i][2]
        return self.lines[-1][2] if self.lines else None

    def peek(self):
        """The next line holding content, skipping blanks and comments."""
        while self.i < len(self.lines):
            indent, text, number = self.lines[self.i]
            if text.strip() and not text.lstrip().startswith("#"):
                return self.lines[self.i]
            self.i += 1
        return None

    def parse(self):
        if self.peek() is None:
            return None
        value = self.node(-1)
        rest = self.peek()
        if rest is not None:
            raise YamlError("unexpected content", rest[2])
        return value

    @staticmethod
    def is_seq_item(text):
        return text == "-" or text.startswith("- ") or text.startswith("-\t")

    # -- block nodes ------------------------------------------------------

    def node(self, parent_indent):
        """Read the block node that starts on the next content line."""
        line = self.peek()
        if line is None or line[0] <= parent_indent:
            return None
        indent, text, number = line
        if self.is_seq_item(text):
            return self.sequence(indent)
        content = _strip_comment(text)
        if _find_key_colon(content) >= 0 or content.startswith("? "):
            return self.mapping(indent)
        # A lone scalar, flow collection, alias or block scalar.
        self.i += 1
        return self.value(content, parent_indent, number)

    def sequence(self, indent):
        items = []
        while True:
            line = self.peek()
            if line is None or line[0] != indent or not self.is_seq_item(line[1]):
                if line is not None and line[0] > indent:
                    raise YamlError("bad indentation in a sequence", line[2])
                return items
            text = line[1]
            rest = text[1:].lstrip(" \t")
            if not _strip_comment(rest):
                self.i += 1
                items.append(self.node(indent))
                continue
            # "- key: value" or "- - x": treat what follows the dash as a
            # line of its own at the column it starts in.
            line[0] = indent + (len(text) - len(rest))
            line[1] = rest
            items.append(self.node(indent))

    def mapping(self, indent):
        result = {}
        merges = []
        while True:
            line = self.peek()
            if line is None or line[0] < indent:
                break
            if line[0] > indent:
                raise YamlError("bad indentation in a mapping", line[2])
            text, number = line[1], line[2]
            if self.is_seq_item(text):
                break  # A sibling sequence item ends this mapping.
            content = _strip_comment(text)
            colon = _find_key_colon(content)
            if colon < 0:
                raise YamlError(f"expected 'key: value', found {content!r}", number)
            raw_key = content[:colon].strip()
            match = _TAG.match(raw_key)
            tagged = match and match.group(1) == "!!str"
            key_text = raw_key[match.end():] if tagged else raw_key
            if key_text.startswith(("\"", "'")):
                key = _unquote(key_text, number)
            else:
                key = key_text if tagged else _scalar(key_text)
            rest = content[colon + 1:].strip()
            self.i += 1
            if key == "<<" and raw_key == "<<":
                merges.append((self.value(rest, indent, number, after_key=True), number))
                continue
            if key in result:
                raise YamlError(f"duplicate key {key!r}", number)
            result[_key(key, number)] = self.value(rest, indent, number, after_key=True)
        # Merge keys ("<<: *defaults") fill in keys the mapping did not set.
        for merged, number in merges:
            sources = merged if isinstance(merged, list) else [merged]
            for source in sources:
                if not isinstance(source, dict):
                    raise YamlError("a merge key needs a mapping", number)
                for k, v in source.items():
                    result.setdefault(k, v)
        return result

    def value(self, text, parent_indent, number, *, after_key=False):
        """Read a scalar, collection or alias, including a value below its key."""
        anchor, tag, start = _properties(text)
        text = text[start:]
        if tag == "!!str" and not text:
            line = self.peek()
            if line is not None and line[0] > parent_indent:
                text, number = _strip_comment(line[1]), line[2]
                self.i += 1
                if self.is_seq_item(text) or _find_key_colon(text) >= 0:
                    raise YamlError("!!str needs a scalar", number)
        if tag == "!!str" and text.startswith(("[", "{", "*")):
            raise YamlError("!!str needs a scalar", number)
        if not text and tag == "!!str":
            value = ""
        elif not text:
            line = self.peek()
            if after_key and line is not None and line[0] == parent_indent and self.is_seq_item(line[1]):
                # A sequence may sit at the same indent as its parent key.
                value = self.sequence(parent_indent)
            else:
                value = self.node(parent_indent)
        elif _ALIAS.match(text):
            name = text[1:]
            if name not in self.anchors:
                raise YamlError(f"unknown alias *{name}", number)
            value = self.anchors[name]
        elif _BLOCK_HEADER.match(text):
            value = self.block_scalar(text, parent_indent, number)
        elif text[:1] in "[{":
            value = self.flow(text, number)
        elif text[:1] in "\"'":
            value = self.quoted(text, parent_indent, number)
        else:
            value = _scalar(self.plain(text, parent_indent), tag)
        if anchor:
            self.anchors[anchor] = value
        return value

    def plain(self, text, parent_indent):
        """A plain scalar, folding deeper-indented continuation lines into it."""
        parts = [text]
        blank = 0
        while self.i < len(self.lines):
            indent, raw, _ = self.lines[self.i]
            if not raw.strip():
                blank += 1
                self.i += 1
                continue
            if indent <= parent_indent or raw.lstrip().startswith("#"):
                break
            content = _strip_comment(raw)
            if _find_key_colon(content.strip()) >= 0:
                # YAML forbids "key: value" inside a plain scalar, so this is
                # a mapping indented too deep.
                raise YamlError("bad indentation of a mapping entry", self.lines[self.i][2])
            parts.append(("\n" * blank if blank else " ") + content.strip())
            blank = 0
            self.i += 1
        # Blank lines after the scalar belong to whatever comes next.
        self.i -= blank
        return "".join(parts).strip()

    def quoted(self, text, parent_indent, number):
        """A quoted scalar, which may run over several lines."""
        joined = text
        while True:
            end = _quoted_end(joined, 0)
            if end >= 0:
                tail = _strip_comment(joined[end + 1:]).strip()
                if tail:
                    raise YamlError(f"unexpected text after a quoted scalar: {tail!r}", number)
                return _unquote(joined[:end + 1], number)
            if self.i >= len(self.lines):
                raise YamlError("unterminated quoted scalar", number)
            joined += "\n" + self.lines[self.i][1]
            self.i += 1

    def flow(self, text, number):
        """A flow collection, gathering lines until its brackets balance."""
        joined = text
        while not _flow_balanced(joined):
            if self.i >= len(self.lines):
                raise YamlError("unterminated flow collection", number)
            joined += "\n" + _strip_comment(self.lines[self.i][1])
            self.i += 1
        reader = _Flow(joined, number, self.anchors)
        value = reader.value()
        reader.skip()
        if reader.pos != len(joined):
            raise YamlError("unexpected text after a flow collection", number)
        return value

    def block_scalar(self, header, parent_indent, number):
        """A ``|`` (literal) or ``>`` (folded) block scalar."""
        match = _BLOCK_HEADER.match(header)
        style = match.group(1)
        chomp = match.group(2) or match.group(4)
        explicit = match.group(3)
        # Raw source lines are needed here, since comments and spacing inside
        # a block scalar are content.
        raw_lines = []
        while self.i < len(self.lines):
            indent, text, _ = self.lines[self.i]
            if text.strip() and indent <= parent_indent:
                break
            raw_lines.append((indent, text))
            self.i += 1
        content_indent = None
        if explicit:
            content_indent = max(parent_indent, 0) + int(explicit)
        else:
            for indent, text in raw_lines:
                if text.strip():
                    content_indent = indent
                    break
        trailing = 0
        while raw_lines and not raw_lines[-1][1].strip():
            raw_lines.pop()
            trailing += 1
        if content_indent is None:
            body_lines = []
        else:
            body_lines = []
            for indent, text in raw_lines:
                if not text.strip():
                    body_lines.append("")
                elif indent < content_indent:
                    raise YamlError("block scalar line is less indented than its first line", number)
                else:
                    body_lines.append(" " * (indent - content_indent) + text)
        if style == "|":
            body = "\n".join(body_lines)
        else:
            body = _fold(body_lines)
        if not body_lines:
            return "" if chomp != "+" else "\n" * trailing
        if chomp == "-":
            return body
        if chomp == "+":
            return body + "\n" + "\n" * trailing
        return body + "\n"


def _fold(lines):
    """Fold ``>`` block lines: single breaks become spaces, blank lines breaks.

    The break after a line of text is folded away when blank lines follow,
    and breaks around more-indented lines are kept as they are.
    """
    out = ""
    previous = None
    for line in lines:
        if previous is None:
            out = line
        else:
            prev_text = previous != "" and not previous.startswith((" ", "\t"))
            cur_text = line != "" and not line.startswith((" ", "\t"))
            if prev_text and cur_text:
                out += " "
            elif not (prev_text and line == ""):
                out += "\n"
            out += line
        previous = line
    return out
