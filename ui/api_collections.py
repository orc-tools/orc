"""Find API description files in a checkout and list the requests they hold.

The QA window's API tab lists every HTTP request the app under test answers.
This module walks the folders it is given, reads OpenAPI (3.x and Swagger
2.0), Bruno and Postman files, and turns them into one list of requests
grouped under plain names. One bad file becomes an entry in ``errors`` and
never stops the rest.

Parsed files are cached by (path, mtime, size), so a second ``discover()`` on
an unchanged tree only walks it.
"""

import copy
import hashlib
import json
import os
import re
import textwrap
import urllib.parse

import mini_yaml

__all__ = ["discover"]

MAX_DEPTH = 7
MAX_REF_LOOKUPS = 200_000
MAX_VAR_TEXT = 2000
MAX_SUBSTITUTED_TEXT = 64 * 1024
MAX_FILES = 5000
MAX_BYTES = 5 * 1024 * 1024
SNIFF_BYTES = 4096
SKIP_DIRS = {
    ".git", "node_modules", "vendor", "tmp", "log", "logs", "dist", "build",
    "coverage", ".venv", "venv", "__pycache__", ".next", ".cache",
}
METHODS = ("get", "post", "put", "patch", "delete", "head", "options")
KIND_ORDER = {"openapi": 0, "bruno": 1, "postman": 2}
DESCRIPTION_LIMIT = 300

# (kind, key) -> (file stamps, parsed result). Results are kept free of
# anything that depends on other files, such as secret suggestions.
_CACHE = {}

# One class between the braces, trimmed afterwards: a `\s*` either side of a
# lazy group backtracks cubically on "{{" and a long run of spaces.
_VAR = re.compile(r"\{\{([^{}]{1,200})\}\}")
_ENV_VAR = re.compile(r"\{\{\s*process\.env\.([A-Za-z0-9_.-]+)\s*\}\}")
_PATH_PARAM = re.compile(r"\{([^{}/]+)\}")
_ID_LIKE = re.compile(r"^(\d+|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[0-9a-fA-F]{24,})$")
# Only a top-level key counts, so nested "swagger:" settings are not specs.
_OPENAPI_SNIFF = re.compile(r"""^["']?(openapi|swagger)["']?\s*:""", re.M)
_JSON_SNIFF = re.compile(r'"(openapi|swagger)"\s*:')
_ENV_LINE = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=")
_BRU_BLOCK = re.compile(r"^([A-Za-z][A-Za-z0-9:_-]*)\s*\{\s*$")


# -- small helpers ---------------------------------------------------------


def _text(value):
    """An example or default value as the text a form field would hold."""
    if value is None:
        return None
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (dict, list)):
        return json.dumps(value)
    return str(value)


def _describe(text):
    """The first paragraph of ``text`` as plain text, at most 300 characters."""
    if not isinstance(text, str) or not text.strip():
        return None
    # Cut before the regexes: a long paragraph of "[" makes the link pattern
    # quadratic, and only the first 300 characters are kept anyway.
    first = re.split(r"\n\s*\n", text.strip()[:4 * DESCRIPTION_LIMIT], maxsplit=1)[0]
    first = re.sub(r"<[^>]+>", "", first)
    first = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", first)
    first = re.sub(r"[*_`]{1,3}([^*_`]+)[*_`]{1,3}", r"\1", first)
    first = re.sub(r"^#+\s*", "", first)
    first = " ".join(first.split())
    if len(first) > DESCRIPTION_LIMIT:
        first = first[:DESCRIPTION_LIMIT - 1].rstrip() + "…"
    return first or None


def _humanize(name):
    """``listTokenSets`` or ``token_sets`` -> ``List token sets``."""
    words = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", str(name))
    words = re.sub(r"[_\-.\s]+", " ", words).strip().lower()
    return words[:1].upper() + words[1:] if words else str(name)


def _dedupe_key(method, path):
    return method, _PATH_PARAM.sub("{}", path)


def _request(method, path, name, group, *, description=None, params=None,
             headers=None, body=None):
    return {
        "id": "",
        "method": method.upper(),
        "path": path,
        "name": name or f"{method.upper()} {path}",
        "description": description,
        "group": group,
        "source": "",
        "params": params or [],
        "headers": headers or [],
        "body": body,
    }


def _param(name, where, required=False, description=None, example=None, enum=None):
    return {
        "name": name, "in": where, "required": bool(required),
        "description": _describe(description), "example": _text(example),
        "enum": [_text(v) for v in enum] if isinstance(enum, list) and enum else None,
    }


def _header(name, value=None, secret=None, description=None, required=False):
    return {"name": name, "value": value, "secret": secret,
            "description": _describe(description), "required": bool(required)}


def _finish_params(request):
    """Give every ``{name}`` in the path a required path param, once."""
    seen = {}
    params = []
    for param in request["params"]:
        key = (param["name"], param["in"])
        if key in seen:
            # A later definition (an operation over its path) wins.
            params[seen[key]] = param
            continue
        seen[key] = len(params)
        params.append(param)
    in_path = _PATH_PARAM.findall(request["path"])
    for name in in_path:
        key = (name, "path")
        if key not in seen:
            seen[key] = len(params)
            params.append(_param(name, "path", True))
        params[seen[key]]["required"] = True
    request["params"] = params
    return request


def _secret_value(value):
    """Split a header value that holds ``{{process.env.NAME}}``.

    Returns (value, secret): the whole value as a secret gives (None, NAME);
    one embedded in other text keeps that text with ``{{secret}}`` in place.
    """
    if not isinstance(value, str):
        return value, None
    match = _ENV_VAR.search(value)
    if not match:
        return value, None
    if match.group(0) == value.strip():
        return None, match.group(1)
    return value.replace(match.group(0), "{{secret}}", 1), match.group(1)


def _pretty_json(text):
    try:
        return json.dumps(json.loads(text), indent=2, ensure_ascii=False)
    except (TypeError, ValueError):
        return text


def _fields_from_json_text(text):
    try:
        value = json.loads(text)
    except (TypeError, ValueError):
        return []
    if not isinstance(value, dict):
        return []
    fields = []
    for key, item in value.items():
        if isinstance(item, bool):
            kind = "boolean"
        elif isinstance(item, int):
            kind = "integer"
        elif isinstance(item, float):
            kind = "number"
        elif isinstance(item, dict):
            kind = "object"
        elif isinstance(item, list):
            kind = "array"
        else:
            kind = "string"
        fields.append({"name": key, "type": kind, "required": False,
                       "description": None, "example": _text(item)})
    return fields


# What one unreadable file can throw; it becomes an ``errors`` entry.
_PARSE_ERRORS = (OSError, ValueError, TypeError, AttributeError, KeyError,
                 IndexError, RecursionError)


def _error_text(exc):
    if isinstance(exc, ValueError):
        return str(exc)
    return f"{type(exc).__name__}: {exc}"


def _read_text(path):
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        return handle.read()


def _stamp(path):
    try:
        info = os.stat(path)
    except OSError:
        return (path, None, None)
    return (path, info.st_mtime_ns, info.st_size)


# -- walking ---------------------------------------------------------------


def _walk(root):
    """Candidate files under ``root``: (spec files, bruno collection dirs)."""
    specs = []
    bruno = []
    examined = 0
    root = os.path.abspath(root)
    stack = [(root, 0)]
    while stack and examined < MAX_FILES:
        folder, depth = stack.pop()
        try:
            entries = sorted(os.scandir(folder), key=lambda e: e.name)
        except OSError:
            continue
        names = {entry.name for entry in entries}
        if "bruno.json" in names:
            # A Bruno collection is read as a whole, not file by file.
            bruno.append(folder)
            continue
        subdirs = []
        for entry in entries:
            try:
                is_dir = entry.is_dir(follow_symlinks=False)
            except OSError:
                continue
            if is_dir:
                rel = os.path.relpath(entry.path, root).replace(os.sep, "/")
                if entry.name in SKIP_DIRS or rel.endswith("public/packs") or depth >= MAX_DEPTH:
                    continue
                subdirs.append((entry.path, depth + 1))
                continue
            examined += 1
            if examined > MAX_FILES:
                break
            lower = entry.name.lower()
            if lower.endswith((".yaml", ".yml", ".json")):
                specs.append(entry.path)
        stack.extend(reversed(subdirs))
    return specs, bruno


def _display_path(path, roots):
    """A path relative to the root it sits in, else absolute."""
    path = os.path.abspath(path)
    for root in roots:
        root = os.path.abspath(root)
        if path != root and path.startswith(root.rstrip(os.sep) + os.sep):
            return os.path.relpath(path, root)
    return path


def _sniff(path):
    """Which kind of spec ``path`` looks like from its first 4 KB, or None."""
    try:
        if os.path.getsize(path) > MAX_BYTES:
            return None
        with open(path, "rb") as handle:
            head = handle.read(SNIFF_BYTES).decode("utf-8", errors="replace")
    except OSError:
        return None
    lower = path.lower()
    if lower.endswith(".json"):
        if lower.endswith(".postman_collection.json") or "getpostman.com" in head:
            return "postman"
        return "openapi" if _JSON_SNIFF.search(head) else None
    return "openapi" if _OPENAPI_SNIFF.search(head) else None


# -- OpenAPI ---------------------------------------------------------------


class _Refs:
    """Resolves local ``$ref`` pointers, guarding against cycles."""

    def __init__(self, doc):
        self.doc = doc
        # Refs repeat (allOf of the same schema twice, at every level), and
        # following each again doubles the work per level: a file gets this
        # many lookups, then is an error entry.
        self.budget = MAX_REF_LOOKUPS

    def lookup(self, ref):
        if not isinstance(ref, str) or not ref.startswith("#/"):
            return {}
        node = self.doc
        for part in ref[2:].split("/"):
            part = urllib.parse.unquote(part).replace("~1", "/").replace("~0", "~")
            if isinstance(node, dict) and part in node:
                node = node[part]
            elif isinstance(node, list) and part.isdigit() and int(part) < len(node):
                node = node[int(part)]
            else:
                return {}
        return node

    def resolve(self, node, seen=()):
        """Follow ``$ref`` chains on ``node``; returns (node, refs followed)."""
        seen = tuple(seen)
        while isinstance(node, dict) and "$ref" in node:
            ref = node["$ref"]
            if ref in seen:
                return {}, seen
            seen += (ref,)
            self.budget -= 1
            if self.budget < 0:
                raise ValueError("the spec refers to the same schemas too many times to read")
            node = self.lookup(ref)
        return node, seen


def _schema_type(schema):
    kind = schema.get("type")
    if isinstance(kind, list):
        kind = next((k for k in kind if k != "null"), "string")
    fmt = schema.get("format")
    if not kind:
        if "properties" in schema or "additionalProperties" in schema:
            kind = "object"
        elif "items" in schema:
            kind = "array"
        else:
            kind = "string"
    if kind == "string" and fmt:
        return str(fmt)
    return str(kind)


def _flatten_schema(refs, schema, seen=()):
    """Resolve refs and fold ``allOf`` / the first ``oneOf``/``anyOf`` option."""
    schema, seen = refs.resolve(schema, seen)
    if not isinstance(schema, dict):
        return {}, seen
    if "allOf" in schema and isinstance(schema["allOf"], list):
        merged = {k: v for k, v in schema.items() if k != "allOf"}
        properties = dict(merged.get("properties") or {})
        required = list(merged.get("required") or [])
        for part in schema["allOf"]:
            part, _ = _flatten_schema(refs, part, seen)
            properties.update(part.get("properties") or {})
            required.extend(part.get("required") or [])
            for key in ("type", "example"):
                if key in part and key not in merged:
                    merged[key] = part[key]
        merged["properties"] = properties
        merged["required"] = required
        return merged, seen
    for key in ("oneOf", "anyOf"):
        if isinstance(schema.get(key), list) and schema[key] and "properties" not in schema:
            return _flatten_schema(refs, schema[key][0], seen)
    return schema, seen


def _example_from_schema(refs, schema, seen=(), depth=0):
    """Build an example value from examples, defaults, enums or types."""
    # Shares the file's lookup budget: a schema with many properties at every
    # level would otherwise build k^7 example values.
    refs.budget -= 1
    if refs.budget < 0:
        raise ValueError("the spec's schemas are too large to build examples from")
    schema, seen = _flatten_schema(refs, schema, seen)
    if depth > 6 or not schema:
        return None
    for key in ("example", "default"):
        if key in schema:
            return schema[key]
    if isinstance(schema.get("examples"), list) and schema["examples"]:
        return schema["examples"][0]
    if isinstance(schema.get("enum"), list) and schema["enum"]:
        return schema["enum"][0]
    kind = _schema_type(schema)
    if kind == "object" or "properties" in schema:
        return {
            name: _example_from_schema(refs, prop, seen, depth + 1)
            for name, prop in (schema.get("properties") or {}).items()
        }
    if kind == "array":
        item = _example_from_schema(refs, schema.get("items") or {}, seen, depth + 1)
        return [item] if item is not None else []
    if kind in ("integer", "number", "int32", "int64", "float", "double"):
        return 0
    if kind == "boolean":
        return False
    return ""


def _fields_from_schema(refs, schema):
    schema, _ = _flatten_schema(refs, schema)
    if not isinstance(schema, dict):
        return []
    required = set(schema.get("required") or [])
    fields = []
    for name, prop in (schema.get("properties") or {}).items():
        # A field's own type is one ref away, even when it points back at
        # the schema being read.
        prop, _ = _flatten_schema(refs, prop)
        if not isinstance(prop, dict):
            prop = {}
        example = prop.get("example", prop.get("default"))
        if example is None and isinstance(prop.get("enum"), list) and prop["enum"]:
            example = prop["enum"][0]
        fields.append({
            "name": str(name), "type": _schema_type(prop), "required": name in required,
            "description": _describe(prop.get("description")), "example": _text(example),
        })
    return fields


def _body_from_schema(refs, content_type, schema, example=None):
    if example is None:
        example = _example_from_schema(refs, schema or {})
    if isinstance(example, (dict, list)):
        example_text = json.dumps(example, indent=2, ensure_ascii=False)
    else:
        example_text = _text(example) if example not in ("", None) else None
    if "json" not in content_type and isinstance(example, dict):
        example_text = None  # Form bodies are filled from their fields.
    return {"contentType": content_type,
            "fields": _fields_from_schema(refs, schema or {}),
            "example": example_text}


def _openapi_base_path(doc):
    if "swagger" in doc:
        base = doc.get("basePath") or ""
    else:
        servers = doc.get("servers") or []
        server = servers[0] if isinstance(servers, list) and servers and isinstance(servers[0], dict) else {}
        url = str(server.get("url") or "")
        variables = server.get("variables") or {}

        def fill(match):
            var = variables.get(match.group(1)) if isinstance(variables, dict) else None
            return str(var.get("default", "")) if isinstance(var, dict) else ""

        url = re.sub(r"\{([^{}]+)\}", fill, url)
        base = urllib.parse.urlsplit(url).path if "://" in url else url
    base = "/" + str(base).strip("/") if str(base).strip("/") else ""
    return base


def _security_headers(doc, operation):
    """Header rows for the API keys and bearer tokens an operation needs.

    Rows carry ``secret: None`` and a private ``_suggest`` flag; the secret
    name is filled in by ``discover()`` once every Bruno file has been read.
    """
    requirements = operation.get("security", doc.get("security")) or []
    if not isinstance(requirements, list):
        return []
    if "swagger" in doc:
        schemes = doc.get("securityDefinitions") or {}
    else:
        schemes = (doc.get("components") or {}).get("securitySchemes") or {}
    rows = {}
    for requirement in requirements:
        if not isinstance(requirement, dict):
            continue
        for scheme_name in requirement:
            scheme = schemes.get(scheme_name) if isinstance(schemes, dict) else None
            if not isinstance(scheme, dict):
                continue
            if scheme.get("type") == "apiKey" and scheme.get("in") == "header" and scheme.get("name"):
                row = _header(str(scheme["name"]), None, None, scheme.get("description"), True)
            elif scheme.get("type") == "http" and str(scheme.get("scheme", "")).lower() == "bearer":
                row = _header("Authorization", "Bearer {{secret}}", None, scheme.get("description"), True)
            else:
                continue
            row["_suggest"] = True
            rows.setdefault(row["name"].lower(), row)
    return list(rows.values())


def _parse_openapi(path):
    text = _read_text(path)
    if path.lower().endswith(".json"):
        doc = json.loads(text)
    else:
        doc = mini_yaml.loads(text)
    if not isinstance(doc, dict) or not ("openapi" in doc or "swagger" in doc):
        return None  # Not a spec after all.
    refs = _Refs(doc)
    base = _openapi_base_path(doc)
    swagger2 = "swagger" in doc
    tag_order = [t.get("name") for t in doc.get("tags") or [] if isinstance(t, dict) and t.get("name")]
    requests = []
    paths = doc.get("paths") or {}
    if not isinstance(paths, dict):
        raise ValueError("'paths' is not a mapping")
    for raw_path, item in paths.items():
        item, _ = refs.resolve(item)
        if not isinstance(item, dict):
            continue
        shared = item.get("parameters") or []
        for method in METHODS:
            operation = item.get(method)
            if not isinstance(operation, dict):
                continue
            full = (base + "/" + str(raw_path).lstrip("/")) if base else "/" + str(raw_path).lstrip("/")
            full = full.rstrip("/") or "/"
            requests.append(_openapi_operation(
                doc, refs, swagger2, method, full, str(raw_path), operation, shared))
    # Requests follow the spec's own tag order when it lists one.
    rank = {name: index for index, name in enumerate(tag_order)}
    first_seen = {}
    for request in requests:
        first_seen.setdefault(request["group"], len(first_seen))
    requests.sort(key=lambda r: (rank.get(r["group"], len(rank) + first_seen[r["group"]])))
    return requests


def _openapi_operation(doc, refs, swagger2, method, full, raw_path, operation, shared):
    tags = operation.get("tags") or []
    if isinstance(tags, list) and tags and tags[0]:
        group = str(tags[0])
    else:
        segment = next((s for s in raw_path.split("/") if s and not s.startswith("{")), "")
        group = _humanize(segment) if segment else "API"
    name = operation.get("summary")
    if not name and operation.get("operationId"):
        name = _humanize(operation["operationId"])
    name = " ".join(str(name).split()) if name else f"{method.upper()} {full}"
    # Summaries are often written lower case ("gets all token sets"); the
    # list reads them as names.
    name = name[:1].upper() + name[1:]
    description = operation.get("description")

    # Operation parameters override path-level ones with the same name/in.
    merged = {}
    for raw in list(shared if isinstance(shared, list) else []) + list(operation.get("parameters") or []):
        param, _ = refs.resolve(raw)
        if isinstance(param, dict) and param.get("name"):
            merged[(param["name"], param.get("in"))] = param
    params = []
    headers = []
    body = None
    form_fields = []
    for param in merged.values():
        where = param.get("in")
        schema, _ = _flatten_schema(refs, param.get("schema") or {})
        if not isinstance(schema, dict):
            schema = {}
        source = schema if not swagger2 else param
        example = param.get("example", source.get("example", source.get("default")))
        if example is None and isinstance(param.get("examples"), dict):
            first = next(iter(param["examples"].values()), None)
            first, _ = refs.resolve(first)
            if isinstance(first, dict):
                example = first.get("value")
        enum = source.get("enum")
        if enum is None and isinstance(source.get("items"), dict):
            enum = source["items"].get("enum")
        if where in ("query", "path"):
            params.append(_param(str(param["name"]), where, param.get("required") or where == "path",
                                 param.get("description"), example, enum))
        elif where == "header":
            headers.append(_header(str(param["name"]), _text(example), None,
                                   param.get("description"), param.get("required")))
        elif where == "body" and swagger2:
            consumes = operation.get("consumes") or doc.get("consumes") or ["application/json"]
            body = _body_from_schema(refs, str(consumes[0]), param.get("schema") or {})
        elif where == "formData" and swagger2:
            form_fields.append({
                "name": str(param["name"]),
                "type": "file" if param.get("type") == "file" else _schema_type(param),
                "required": bool(param.get("required")),
                "description": _describe(param.get("description")),
                "example": _text(example),
            })
    if form_fields:
        consumes = operation.get("consumes") or doc.get("consumes") or []
        multipart = any(f["type"] == "file" for f in form_fields) or "multipart/form-data" in consumes
        body = {"contentType": "multipart/form-data" if multipart else "application/x-www-form-urlencoded",
                "fields": form_fields, "example": None}
    if not swagger2 and operation.get("requestBody"):
        request_body, _ = refs.resolve(operation["requestBody"])
        content = request_body.get("content") if isinstance(request_body, dict) else None
        if isinstance(content, dict) and content:
            content_type = "application/json" if "application/json" in content else next(iter(content))
            media = content[content_type] if isinstance(content[content_type], dict) else {}
            example = media.get("example")
            if example is None and isinstance(media.get("examples"), dict) and media["examples"]:
                first, _ = refs.resolve(next(iter(media["examples"].values())))
                if isinstance(first, dict):
                    example = first.get("value")
            body = _body_from_schema(refs, str(content_type), media.get("schema") or {}, example)

    security = _security_headers(doc, operation)
    secured = {row["name"].lower() for row in security}
    headers = security + [h for h in headers if h["name"].lower() not in secured]
    return _finish_params(_request(
        method, full, name, group, description=_describe(description),
        params=params, headers=headers, body=body))


# -- Bruno -----------------------------------------------------------------


def _parse_bru(text):
    """Split a ``.bru`` file into its blocks.

    Returns {block name: body lines}. A block ends at a line that is exactly
    ``}``, so braces inside scripts and JSON bodies never end it early.
    """
    blocks = {}
    current = None
    lines = []
    for raw in text.replace("\r\n", "\n").split("\n"):
        if current is None:
            match = _BRU_BLOCK.match(raw.strip())
            if match:
                current, lines = match.group(1), []
            continue
        if raw.rstrip() == "}":
            blocks[current] = lines
            current = None
            continue
        lines.append(raw)
    if current is not None:
        raise ValueError(f"block '{current}' is never closed")
    return blocks


def _bru_pairs(lines):
    """``key: value`` lines as [(key, value, enabled)]."""
    pairs = []
    for raw in lines or []:
        line = raw.strip()
        if not line or ":" not in line:
            continue
        enabled = not line.startswith("~")
        if not enabled:
            line = line[1:]
        key, _, value = line.partition(":")
        pairs.append((key.strip(), value.strip(), enabled))
    return pairs


def _bru_text(lines):
    return textwrap.dedent("\n".join(lines or [])).strip("\n")


def _bru_seq(blocks):
    for key, value, _ in _bru_pairs(blocks.get("meta")):
        if key == "seq":
            try:
                return float(value)
            except ValueError:
                return 0.0
    return 0.0


def _bru_meta(blocks, key):
    for k, value, _ in _bru_pairs(blocks.get("meta")):
        if k == key:
            return value
    return None


def _bru_inherited(blocks):
    """Enabled headers and vars a collection.bru or folder.bru passes down."""
    headers = {k.lower(): (k, v) for k, v, on in _bru_pairs(blocks.get("headers")) if on}
    vars_ = {k: v for k, v, on in _bru_pairs(blocks.get("vars:pre-request")) if on}
    return headers, vars_


def _substitute(text, known, keep=()):
    """Replace ``{{var}}`` with known values. One pass only: a var whose value
    names itself would otherwise grow the text by its own length each pass."""
    def one(match):
        name = match.group(1).strip()
        if name in known and name not in keep:
            return str(known[name])[:MAX_VAR_TEXT]
        return match.group(0)
    return _VAR.sub(one, text)[:MAX_SUBSTITUTED_TEXT]


def _url_parts(url, known, defaults):
    """Split a Bruno or Postman URL into (path, [query params]).

    Known vars are substituted, except a var in the path with an id-like
    value (digits or a uuid): that stays a ``{Var}`` path param with its
    value as the example, so ``/reports/{{ReportId}}`` lines up with an
    OpenAPI ``/reports/{id}``. The scheme and host are dropped.
    """
    url = url.strip()
    id_vars = {name for name, value in known.items() if _ID_LIKE.match(str(value).strip())}
    head, _, query = url.partition("?")
    head = _substitute(head, known, keep=id_vars)
    host = re.match(r"^[A-Za-z][A-Za-z0-9+.-]*://[^/]*", head)
    if host:
        head = head[host.end():]
    else:
        # An unresolved leading {{baseUrl}} stands for the scheme and host.
        leading = re.match(r"^\{\{[^{}]+\}\}", head)
        if leading:
            head = head[leading.end():]
    examples = {}
    segments = []
    for segment in head.split("/"):
        if segment.startswith(":") and len(segment) > 1:
            segments.append("{" + segment[1:] + "}")
            continue
        for match in _VAR.finditer(segment):
            var = match.group(1).strip()
            examples.setdefault(var, known.get(var, defaults.get(var)))
        segments.append(_VAR.sub(lambda m: "{" + m.group(1).strip() + "}", segment))
    path = "/" + "/".join(s for s in segments if s != "")
    query_params = []
    for pair in filter(None, query.split("&")):
        name, _, value = pair.partition("=")
        query_params.append((urllib.parse.unquote_plus(name),
                             _substitute(urllib.parse.unquote_plus(value), known)))
    return path, query_params, examples


def _bru_body(blocks, mode, known):
    mode = (mode or "none").lower()
    if mode == "json" and "body:json" in blocks:
        raw = _substitute(_bru_text(blocks["body:json"]), known)
        return {"contentType": "application/json", "fields": _fields_from_json_text(raw),
                "example": _pretty_json(raw)}
    if mode in ("formurlencoded", "form-urlencoded") and "body:form-urlencoded" in blocks:
        return {"contentType": "application/x-www-form-urlencoded", "example": None,
                "fields": [{"name": k, "type": "string", "required": on, "description": None,
                            "example": _substitute(v, known)}
                           for k, v, on in _bru_pairs(blocks["body:form-urlencoded"])]}
    if mode in ("multipartform", "multipart-form") and "body:multipart-form" in blocks:
        fields = []
        for k, v, on in _bru_pairs(blocks["body:multipart-form"]):
            is_file = v.startswith("@file(")
            fields.append({"name": k, "type": "file" if is_file else "string", "required": on,
                           "description": None, "example": None if is_file else _substitute(v, known)})
        return {"contentType": "multipart/form-data", "fields": fields, "example": None}
    for kind, content_type in (("text", "text/plain"), ("xml", "application/xml")):
        if mode == kind and f"body:{kind}" in blocks:
            return {"contentType": content_type, "fields": [],
                    "example": _substitute(_bru_text(blocks[f"body:{kind}"]), known)}
    return None


def _bru_request(blocks, group, inherited_headers, inherited_vars, inherited_defaults):
    method = next((m for m in METHODS if m in blocks), None)
    if method is None:
        return None
    request_pairs = _bru_pairs(blocks.get(method))
    settings = {k: v for k, v, _ in request_pairs}
    known = dict(inherited_vars)
    defaults = dict(inherited_defaults)
    for key, value, on in _bru_pairs(blocks.get("vars:pre-request")):
        if on:
            known[key] = value
        else:
            defaults[key] = value
    path, url_query, examples = _url_parts(settings.get("url", ""), known, defaults)

    params = []
    query_rows = {}
    for name, value in url_query:
        query_rows[name] = _param(name, "query", True, None, value or None)
    for name, value, on in _bru_pairs(blocks.get("params:query")):
        # Disabled query params stay, as optional ones.
        query_rows[name] = _param(name, "query", on, None, _substitute(value, known) or None)
    path_values = {k: _substitute(v, known) for k, v, _ in _bru_pairs(blocks.get("params:path"))}
    for name in _PATH_PARAM.findall(path):
        example = path_values.get(name, examples.get(name))
        params.append(_param(name, "path", True, None, example or None))
    params.extend(query_rows.values())

    headers = dict(inherited_headers)
    for key, value, on in _bru_pairs(blocks.get("headers")):
        if on:
            headers[key.lower()] = (key, value)
    header_rows = []
    for name, value in headers.values():
        value, secret = _secret_value(value)
        if isinstance(value, str):
            value = _substitute(value, known)
        header_rows.append(_header(name, value, secret, None, True))

    return _finish_params(_request(
        method, path, _bru_meta(blocks, "name"), group,
        description=_describe(_bru_text(blocks.get("docs"))),
        params=params, headers=header_rows,
        body=_bru_body(blocks, settings.get("body"), known)))


def _bruno_files(collection):
    """Every file a Bruno collection's parse depends on, sorted."""
    files = []
    for folder, dirs, names in os.walk(collection):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and d != "environments")
        for name in names:
            if name.endswith(".bru") or (folder == collection and name in ("bruno.json", ".env", ".env.example")):
                files.append(os.path.join(folder, name))
    return sorted(files)


def _parse_bruno(collection):
    """Read a Bruno collection: (requests, env files, errors)."""
    with open(os.path.join(collection, "bruno.json"), encoding="utf-8") as handle:
        config = json.load(handle)
    collection_name = str(config.get("name") or os.path.basename(collection))
    errors = []

    def load(path):
        try:
            return _parse_bru(_read_text(path))
        except (OSError, ValueError) as exc:
            errors.append((path, str(exc)))
            return None

    root_blocks = load(os.path.join(collection, "collection.bru")) if os.path.exists(
        os.path.join(collection, "collection.bru")) else {}
    root_headers, root_vars = _bru_inherited(root_blocks or {})
    requests = []

    def visit(folder, labels, headers, vars_, defaults, depth):
        entries = []
        try:
            names = os.listdir(folder)
        except OSError:
            return
        for name in names:
            full = os.path.join(folder, name)
            if os.path.islink(full):
                continue  # A link back up the tree would be walked again and again.
            if os.path.isdir(full):
                if name in SKIP_DIRS or name == "environments" or (depth == 0 and name.startswith(".")):
                    continue
                folder_blocks = load(os.path.join(full, "folder.bru")) if os.path.exists(
                    os.path.join(full, "folder.bru")) else {}
                entries.append((_bru_seq(folder_blocks or {}), 0, name, full, folder_blocks or {}))
            elif name.endswith(".bru") and name not in ("folder.bru", "collection.bru"):
                blocks = load(full)
                if blocks is not None:
                    entries.append((_bru_seq(blocks), 1, name, full, blocks))
        # Bruno shows items by their seq, so follow that, then by name.
        for _, is_file, name, full, blocks in sorted(entries, key=lambda e: (e[0], e[1], e[2].lower())):
            if is_file:
                group = " · ".join(labels) if labels else collection_name
                try:
                    request = _bru_request(blocks, group, headers, vars_, defaults)
                except _PARSE_ERRORS as exc:
                    errors.append((full, _error_text(exc)))
                    continue
                if request is not None:
                    requests.append(request)
            else:
                folder_headers, folder_vars = _bru_inherited(blocks)
                folder_defaults = {k: v for k, v, on in _bru_pairs(blocks.get("vars:pre-request")) if not on}
                label = _bru_meta(blocks, "name") or name
                if depth < MAX_DEPTH:
                    visit(full, labels + [label], {**headers, **folder_headers},
                          {**vars_, **folder_vars}, {**defaults, **folder_defaults}, depth + 1)

    visit(collection, [], root_headers, root_vars, {}, 0)

    env_files = []
    for name in (".env", ".env.example"):
        path = os.path.join(collection, name)
        if os.path.isfile(path) and not os.path.islink(path):
            names = []
            for line in _read_text(path).splitlines():
                match = _ENV_LINE.match(line)
                if match and match.group(1) not in names:
                    names.append(match.group(1))
            env_files.append({"path": path, "names": names})
    return requests, env_files, errors


# -- Postman ---------------------------------------------------------------


def _postman_text(value):
    if isinstance(value, dict):
        return value.get("content")
    return value if isinstance(value, str) else None


def _postman_request(item, group, known):
    request = item.get("request")
    if isinstance(request, str):
        request = {"method": "GET", "url": request}
    if not isinstance(request, dict):
        return None
    method = str(request.get("method") or "GET").lower()
    if method not in METHODS:
        return None
    url = request.get("url") or ""
    url_vars = {}
    query = []
    if isinstance(url, dict):
        for var in url.get("variable") or []:
            if isinstance(var, dict) and var.get("key"):
                url_vars[var["key"]] = var
        for row in url.get("query") or []:
            if isinstance(row, dict) and row.get("key"):
                query.append(row)
        if url.get("raw"):
            # The raw URL keeps the base path a host variable may carry,
            # such as {{baseUrl}} = https://allsafe.test/soc_api.
            raw = str(url["raw"])
        else:
            host = url.get("host") or ""
            host = ".".join(str(h) for h in host) if isinstance(host, list) else str(host)
            segments = url.get("path") or []
            segments = segments if isinstance(segments, list) else str(segments).split("/")
            raw = host + "/" + "/".join(
                str(s.get("value", "")) if isinstance(s, dict) else str(s) for s in segments)
        if not url.get("query"):
            query = None
    else:
        raw = str(url)
        query = None
    path, url_query, examples = _url_parts(raw, known, {})
    if query is None:
        query = [{"key": k, "value": v} for k, v in url_query]

    params = []
    for name in _PATH_PARAM.findall(path):
        var = url_vars.get(name) or {}
        params.append(_param(name, "path", True, _postman_text(var.get("description")),
                             var.get("value") if var.get("value") not in ("", None) else examples.get(name)))
    for row in query:
        params.append(_param(str(row["key"]), "query", not row.get("disabled"),
                             _postman_text(row.get("description")),
                             _substitute(str(row.get("value") or ""), known) or None))

    headers = []
    for row in request.get("header") or []:
        if not isinstance(row, dict) or not row.get("key") or row.get("disabled"):
            continue
        value = str(row.get("value") or "")
        secret = None
        whole = re.fullmatch(r"\{\{\s*([^{}]+?)\s*\}\}", value.strip())
        if whole and whole.group(1) not in known:
            # An unknown {{var}} filling the whole value is a secret to fill.
            value, secret = None, whole.group(1)
        else:
            value = _substitute(value, known)
        headers.append(_header(str(row["key"]), value, secret, _postman_text(row.get("description")), True))

    body = None
    raw_body = request.get("body") if isinstance(request.get("body"), dict) else {}
    mode = raw_body.get("mode")
    if mode == "raw" and raw_body.get("raw"):
        text = _substitute(str(raw_body["raw"]), known)
        language = ((raw_body.get("options") or {}).get("raw") or {}).get("language")
        is_json = language == "json" or _fields_from_json_text(text) or text.strip()[:1] in "[{"
        body = {"contentType": "application/json" if is_json else "text/plain",
                "fields": _fields_from_json_text(text) if is_json else [],
                "example": _pretty_json(text) if is_json else text}
    elif mode in ("urlencoded", "formdata"):
        fields = []
        for row in raw_body.get(mode) or []:
            if not isinstance(row, dict) or not row.get("key"):
                continue
            is_file = row.get("type") == "file"
            fields.append({"name": str(row["key"]), "type": "file" if is_file else "string",
                           "required": not row.get("disabled"),
                           "description": _postman_text(row.get("description")),
                           "example": None if is_file else _substitute(str(row.get("value") or ""), known) or None})
        body = {"contentType": "application/x-www-form-urlencoded" if mode == "urlencoded" else "multipart/form-data",
                "fields": fields, "example": None}

    return _finish_params(_request(
        method, path, item.get("name"), group,
        description=_describe(_postman_text(request.get("description")) or _postman_text(item.get("description"))),
        params=params, headers=headers, body=body))


def _parse_postman(path):
    doc = json.loads(_read_text(path))
    info = doc.get("info") if isinstance(doc, dict) else None
    if not isinstance(info, dict):
        return None
    if not (path.lower().endswith(".postman_collection.json") or "getpostman.com" in str(info.get("schema", ""))):
        return None
    collection_name = str(info.get("name") or os.path.basename(path))
    known = {}
    for var in doc.get("variable") or []:
        if isinstance(var, dict) and var.get("key") and not var.get("disabled") and var.get("value") not in (None, ""):
            known[str(var["key"])] = str(var["value"])
    requests = []

    def visit(items, labels):
        for item in items or []:
            if not isinstance(item, dict):
                continue
            if isinstance(item.get("item"), list):
                visit(item["item"], labels + [str(item.get("name") or "Folder")])
            elif "request" in item:
                request = _postman_request(item, " · ".join(labels) if labels else collection_name, known)
                if request is not None:
                    requests.append(request)

    visit(doc.get("item"), [])
    return requests


# -- discover --------------------------------------------------------------


def _cached(kind, key, stamps, parse):
    entry = _CACHE.get((kind, key))
    if entry is not None and entry[0] == stamps:
        return entry[1]
    result = parse()
    _CACHE[(kind, key)] = (stamps, result)
    return result


def _sniff_cached(path):
    stamp = _stamp(path)
    return _cached("sniff", path, stamp, lambda: _sniff(path))


def _parse_file(kind, path):
    """(requests or None, error message or None) for one spec file."""
    try:
        if os.path.getsize(path) > MAX_BYTES:
            return None, None
        if kind == "openapi":
            return _parse_openapi(path), None
        return _parse_postman(path), None
    except _PARSE_ERRORS as exc:
        return None, _error_text(exc)


def discover(roots):
    """Find and read the API descriptions under ``roots``; see module docs."""
    roots = [os.path.abspath(r) for r in roots if r and os.path.isdir(r)]
    found = []  # (kind, root index, display path, parsed requests)
    env_files = []
    errors = []
    seen_paths = set()
    for index, root in enumerate(roots):
        specs, collections = _walk(root)
        for path in specs:
            if path in seen_paths:
                continue
            seen_paths.add(path)
            kind = _sniff_cached(path)
            if kind is None:
                continue
            display = _display_path(path, roots)
            requests, error = _cached(kind, path, _stamp(path), lambda: _parse_file(kind, path))
            if error:
                errors.append({"path": display, "message": error})
            elif requests is not None:
                found.append((kind, index, display, requests))
        for collection in collections:
            if collection in seen_paths:
                continue
            seen_paths.add(collection)
            display = _display_path(collection, roots)
            stamps = tuple(_stamp(p) for p in _bruno_files(collection))

            def parse(collection=collection):
                try:
                    return _parse_bruno(collection)
                except _PARSE_ERRORS as exc:
                    return None, [], [(os.path.join(collection, "bruno.json"), _error_text(exc))]

            requests, envs, bru_errors = _cached("bruno", collection, stamps, parse)
            for path, message in bru_errors:
                errors.append({"path": _display_path(path, roots), "message": message})
            env_files.extend(copy.deepcopy(envs))
            if requests is not None:
                found.append(("bruno", index, display, requests))

    # OpenAPI first, then Bruno, then Postman; within a kind by root, then path.
    found.sort(key=lambda f: (KIND_ORDER[f[0]], f[1], f[2]))

    # Bruno requests name the env secret they send for each header; OpenAPI
    # security headers borrow those names.
    secret_names = {}
    for kind, _, _, requests in found:
        if kind == "bruno":
            for request in requests:
                for header in request["headers"]:
                    if header["secret"]:
                        secret_names.setdefault(header["name"].lower(), header["secret"])

    sources = []
    groups = {}
    taken = set()
    for kind, _, display, parsed in found:
        kept = 0
        source_keys = set()
        for original in parsed:
            key = _dedupe_key(original["method"], original["path"])
            if key in taken:
                continue  # An earlier source already lists this request.
            source_keys.add(key)
            request = copy.deepcopy(original)
            request["source"] = display
            request["id"] = hashlib.sha1(
                f"{display}|{request['method']}|{request['path']}|{request['name']}".encode("utf-8", "surrogatepass")
            ).hexdigest()[:12]
            for header in request["headers"]:
                if header.pop("_suggest", False):
                    header["secret"] = secret_names.get(header["name"].lower(), header["name"])
            groups.setdefault(request["group"], []).append(request)
            kept += 1
        taken |= source_keys
        sources.append({"path": display, "kind": kind, "requests": kept})

    return {
        "sources": sources,
        "groups": [{"name": name, "requests": requests} for name, requests in groups.items()],
        "envFiles": env_files,
        "errors": errors,
    }
