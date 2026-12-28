"""What a plan run's plan must hold before the user is asked to read it.

A plan run (skills/orc-plan/SKILL.md) writes a plan that fits on about one
screen: what will change, a mockup when the change is visual, what Orc
assumed, and what it leaves out. Earlier plans ran to thousands of words and
went unread, so `bin/orc-plan-ready` refuses a plan that is missing a part,
runs long, or names a picture that is not in the run folder.

Beside it the plan run writes planning/build-brief.md, the build brief: what
the planner found in the code, for the model that builds the plan. Nobody has to
read it, so it runs longer, and `brief_check` holds it to its parts, its
length and at most three hand-offs to the roles of the user's swarm profile.

When a guess hangs on production data, the plan puts a check under it: a
read-only SQL query for the read replica or an `aws` command in a fenced
block, for the user to run and paste back. Checks do not count toward the
word limit, and this module refuses one that could change data.
"""
import os
import re
import shlex

import orchestrate_rules
import plan_steps

WORD_LIMIT = 300
# A plan that several runs build names each of them under `## Work`.
WORD_LIMIT_WITH_STEPS = 450
# The build brief: the model's reading, not the user's.
BRIEF = "planning/build-brief.md"
BRIEF_WORD_LIMIT = 1500
BRIEF_PARTS = ("Where it lands", "How it works today", "Approach", "Traps", "Proof")
MAX_HANDOFFS = 3
# The roles a brief may hand work to. The code itself is the whole brief's, so
# implementation is no hand-off.
HANDOFF_ROLES = tuple(role for role in orchestrate_rules.TASK_ROLES
                      if role != orchestrate_rules.IMPLEMENTATION)
# A hand-off is a top-level item of a bulleted or numbered list; an item
# indented two spaces or more is part of the one above it.
_LIST_ITEM = re.compile(r"^ ?(?:[-*+]|\d{1,9}[.)])\s+\S")
_THEMATIC_BREAK = re.compile(r"^\s{0,3}([-*_])(?:\s*\1){2,}\s*$")
_HANDOFF_ROLE = re.compile(r"^\s*(?:[-*+]|\d{1,9}[.)])\s+\*\*\s*([A-Za-z]+)")
MAX_PAIRS = 3
MAX_CHECKS = 3
SQL_LANGUAGES = {"sql", "postgres", "postgresql", "psql", "pgsql", "mysql"}
# A statement a check may run on the read replica starts with one of these.
# The words and functions after them change data, take locks or end
# sessions wherever they appear, even inside a WITH or EXPLAIN.
SQL_READ = re.compile(r"(?i)^(select|with|explain|show|describe|desc|values|table)\b")
SQL_WRITE = re.compile(
    r"(?i)\b(insert|update|delete|merge|drop|alter|truncate|create|grant|revoke|call|copy"
    r"|lock|into|nextval|setval|set_config|pg_terminate_backend|pg_cancel_backend"
    r"|pg_advisory_lock|pg_reload_conf|dblink|lo_import|lo_unlink)\b")
# `aws` global options that take a value before the service name.
AWS_VALUE_OPTIONS = {"--profile", "--region", "--output", "--endpoint-url", "--query",
                     "--color", "--ca-bundle", "--cli-read-timeout", "--cli-connect-timeout",
                     "--cli-binary-format"}
AWS_READ = re.compile(r"^(describe|get|list)-")
# The parts in reading order, each with the headings that name it.
PARTS = (
    ("change", ("what will change",)),
    ("mockup", ("mockup", "mockups")),
    ("assumed", ("what orc assumed", "assumptions")),
    ("out", ("left out", "what it leaves out", "out of scope")),
)
REQUIRED = ("change", "assumed", "out")
PART_NAMES = {"change": "What will change", "mockup": "Mockup",
              "assumed": "What Orc assumed", "out": "Left out"}

_FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})")
_HEADING = re.compile(r"^##\s+(.+?)\s*#*\s*$")
_TITLE = re.compile(r"^#\s+\S")
_FRONT_MATTER = re.compile(r"\A---\s*\n.*?\n---\s*(?:\n|\Z)", re.S)
_IMAGE = re.compile(r"!\[([^\]]*)\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
_LINK = re.compile(r"(?<!!)\[([^\]]*)\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
_LINK_WITH_TITLE = re.compile(r"(?<!!)\[([^\]]*)\]\(([^)\s]+)(\s+\"[^\"]*\")?\)")
_WORD = re.compile(r"[^\W_]+(?:['’.-][^\W_]+)*")
_HTML_PAGE = re.compile(r"\.html?$", re.I)
ORC_OWNED_HTML = frozenset({
    "clarification/clarification.html", "plan.html",
    "planning/planning.html", "mvp/mvp.html",
    "review.html", "audit.html", "build-review.html", "qa-review.html",
    "recap/recap.html", "review/recap.html", "present/present.html", "ship/ship.html",
    "pr-comments.html", "notion-comments.html",
})


def _outline(text):
    """(title line or None, intro text, [(part key or None, heading, body)])."""
    title, intro, sections, fence = None, [], [], ""
    rows = intro
    for row in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        mark = _FENCE.match(row)
        if mark and (not fence or fence == mark.group(1)[0]):
            fence = "" if fence else mark.group(1)[0]
        elif not fence:
            if title is None and not sections and _TITLE.match(row) \
                    and not "".join(intro).strip():
                title = row
                continue
            heading = _HEADING.match(row)
            if heading:
                name = heading.group(1).strip()
                key = next((part for part, names in PARTS if name.lower() in names), None)
                rows = []
                sections.append((key, name, rows))
                continue
        rows.append(row)
    return title, "\n".join(intro).strip(), [
        (key, name, "\n".join(body).strip()) for key, name, body in sections]


def _mockup_label(target):
    path = target.split("?")[0].split("#")[0]
    return os.path.splitext(os.path.basename(path))[0]


def _mockup_page(label, pages):
    # A recapture can share the unnumbered page. Generated design pages
    # belong only to their own image, so they never displace a shared page.
    stems = {_mockup_label(item): item for item in reversed(pages)}
    match = stems.get(label) or stems.get(re.sub(r"-\d+$", "", label))
    if match:
        return match
    shared = [page for name, page in stems.items() if not re.fullmatch(r"design-[1-9]\d*-[a-f]", name)]
    return shared[0] if len(shared) == 1 else None


def _replace_mockup(body, mockup, target):
    """Keep unrelated screens paired with their original Today picture and HTML."""
    pictures = [m for m in _IMAGE.finditer(body) if m[2].startswith("../shots/after/")]
    selected = next((m for m in pictures if m[2] == target), None)
    if target and not selected:
        raise ValueError("The screen to replace is missing from the plan draft.")
    if not target and len(pictures) == 1:
        selected = pictures[0]
    if not selected:
        # Older comparisons did not name a target. Keep all existing pairs
        # together rather than attaching the choice to an arbitrary screen.
        return "\n\n".join([*mockup, body])
    pages = [m for m in _LINK.finditer(body)
             if _local(m[2]) and m[2].split("?")[0].split("#")[0].endswith(".html")]
    links = [m[2] for m in pages]

    def page_for(picture):
        return _mockup_page(_mockup_label(picture[2]), links)

    href = page_for(selected)
    page = next((m for m in pages if m[2] == href), None)
    if not page and len(pages) == len(pictures):
        page = pages[pictures.index(selected)]
    # A numbered capture can share the original screen's HTML.
    if page and any(page_for(m) == page[2] for m in pictures if m is not selected):
        page = None
    image, link = mockup
    replacements = [(selected, image)] if page else [(selected, image + "\n\n" + link)]
    if page:
        replacements.append((page, link))
    for match, value in sorted(replacements, key=lambda pair: pair[0].start(), reverse=True):
        body = body[:match.start()] + value + body[match.end():]
    return body


def with_design(draft, decisions, mockup, target):
    """Keep the plan around a design comparison, including its Work list."""
    title, intro, sections = _outline(_FRONT_MATTER.sub("", draft))
    parts = [title or "", intro]
    has_mockup = any(key == "mockup" for key, _, _ in sections)
    if target and not has_mockup:
        raise ValueError("The screen to replace is missing from the plan draft.")
    for key, name, body in sections:
        if key == "mockup":
            body = _replace_mockup(body, mockup, target)
        parts.extend(["## " + name, body])
        if key == "change":
            parts.append(decisions)
            if not has_mockup:
                parts.extend(["## Mockup", "\n\n".join(mockup)])
    return "\n\n".join(parts) + "\n"


def _fences(text):
    """(text without fenced blocks, [(language, code)] for each fenced block).
    A block indented under a list item loses that indent."""
    prose, blocks, fence, indent, lang, code = [], [], "", 0, "", []
    for row in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        mark = _FENCE.match(row)
        if mark and not fence:
            fence, indent = mark.group(1)[0], len(row) - len(row.lstrip(" "))
            info = row.strip()[len(mark.group(1)):].split()
            lang, code = (info[0].lower() if info else ""), []
        elif mark and fence == mark.group(1)[0] and not row.strip().strip(fence):
            blocks.append((lang, "\n".join(code)))
            fence = ""
        elif fence:
            code.append(row[min(indent, len(row) - len(row.lstrip(" "))):])
        else:
            prose.append(row)
    if fence:
        blocks.append((lang, "\n".join(code)))
    return "\n".join(prose), blocks


def _shell_lines(code):
    """Each command line of a shell block, continuations joined, prompts and
    comments dropped."""
    lines = re.sub(r"\\\n", " ", code).split("\n")
    return [re.sub(r"^\$\s+", "", line.strip()) for line in lines
            if line.strip() and not line.strip().startswith("#")]


def _aws_call(command):
    """(service, operation) an `aws` command line runs, or None when the line
    does not run `aws`. Anything piped after it is not read."""
    try:
        lexer = shlex.shlex(command, posix=True, punctuation_chars=True)
        lexer.whitespace_split = True
        tokens = list(lexer)
    except ValueError:
        tokens = command.split()
    if not tokens or tokens[0] != "aws":
        return None
    names, skip = [], False
    for token in tokens[1:]:
        if re.match(r"^[;&|<>()]+$", token):
            break
        if skip:
            skip = False
        elif token.startswith("--"):
            skip = "=" not in token and token in AWS_VALUE_OPTIONS
        elif not token.startswith("-"):
            names.append(token)
            if len(names) == 2:
                break
    return tuple(names + [""] * (2 - len(names)))


def _check_kind(lang, code):
    """"sql" or "aws" when a fenced block is a check against real data."""
    if lang in SQL_LANGUAGES:
        return "sql"
    lines = _shell_lines(code)
    return "aws" if lines and _aws_call(lines[0]) is not None else None


def _check_problem(kind, code):
    """Why a check could change something, or None when it only reads."""
    if kind == "sql":
        text = re.sub(r"/\*.*?\*/|--[^\n]*", " ", code, flags=re.S)
        text = re.sub(r"'(?:[^']|'')*'|\"(?:[^\"]|\"\")*\"", "''", text)
        statements = [part.strip() for part in text.split(";") if part.strip()]
        if not statements:
            return "A SQL check is empty. Write the `SELECT` that answers the guess."
        for statement in statements:
            write = SQL_WRITE.search(statement)
            word = write.group(1) if write else (
                None if SQL_READ.match(statement) else statement.split()[0])
            if word:
                return ("A SQL check only reads: it holds `%s`. Write a `SELECT` for the "
                        "read replica." % word.upper())
        return None
    for command in _shell_lines(code):
        call = _aws_call(command)
        if call is None:
            return "An `aws` check holds only `aws` commands: `%s` is not one." % command
        service, operation = call
        if not (AWS_READ.match(operation) or (service, operation) == ("s3", "ls")):
            return ("An `aws` check only describes, gets or lists: `aws %s %s` does "
                    "more." % (service, operation))
    return None


def words(text):
    """The words a reader reads: a picture adds none, a link adds its text,
    and a fenced query or command adds none."""
    text = _IMAGE.sub(" ", _fences(_FRONT_MATTER.sub("", text))[0])
    text = _LINK.sub(lambda match: match.group(1), text)
    return len(_WORD.findall(text))


def _local(target):
    return not re.match(r"[a-z][a-z0-9+.-]*:|#|/", target, re.I)


def check(text, run_dir=None, *, design_draft=None, decision_words=0):
    """Every reason the plan is not ready to read, in reading order. Empty
    when it is. `run_dir` is where its pictures and mockups must be."""
    text = _FRONT_MATTER.sub("", text)
    title, intro, sections = _outline(text)
    problems = []
    if title is None:
        problems.append("Open the plan with `# <what the user gets>`.")
    elif not intro:
        problems.append("Under the title, say in one or two sentences what changes for the user.")
    found = [key for key, _name, _body in sections if key]
    for key in REQUIRED:
        if key not in found:
            problems.append("Add `## %s`. Write `None.` under it when it has nothing in it."
                            % PART_NAMES[key])
    for key in dict.fromkeys(found):
        if found.count(key) > 1:
            problems.append("`## %s` appears more than once." % PART_NAMES[key])
    order = [key for key, _names in PARTS if key in found]
    if list(dict.fromkeys(found)) != order:
        problems.append("Put the parts in this order: %s."
                        % ", ".join(PART_NAMES[key] for key in order))
    for key, name, body in sections:
        if key in REQUIRED and not body:
            problems.append("`## %s` is empty. Write `None.` when it has nothing in it." % name)
    steps = plan_steps.titles(text)
    if len(steps) == 1:
        problems.append("`## Work` lists one run. Leave it out: a plan with no Work list "
                        "is built by one run.")
    limit = WORD_LIMIT_WITH_STEPS if len(steps) > 1 else WORD_LIMIT
    # A generated selection has its own bounded decisions and picture.
    # The saved plan retains its full word and screen allowance.
    count = words(design_draft) if design_draft is not None else words(text) - decision_words
    if count > limit:
        problems.append("The plan is %d words. A plan fits on one screen: cut it to %d or fewer."
                        % (count, limit))
    checks = 0
    for key, name, body in [(None, None, intro)] + sections:
        for lang, code in _fences(body)[1]:
            kind = _check_kind(lang, code)
            if kind is None:
                continue
            checks += 1
            if key != "assumed":
                problems.append("A check sits under its guess in `## What Orc assumed`, "
                                "not %s." % ("in `## %s`" % name if name else "above the parts"))
            problem = _check_problem(kind, code)
            if problem:
                problems.append(problem)
    if checks > MAX_CHECKS:
        problems.append("The plan has %d checks. Keep at most %d: the guesses whose answer "
                        "would change the plan." % (checks, MAX_CHECKS))
    mockups = [body for key, _name, body in sections if key == "mockup"]
    for body in mockups:
        pictures = _IMAGE.findall(body)
        if not pictures:
            problems.append("`## Mockup` shows no picture. Add the screen today and the "
                            "mockup's picture, or leave the part out.")
        if not any(target.split("?")[0].split("#")[0].endswith(".html")
                   for _text, target in _LINK.findall(body)):
            problems.append("`## Mockup` links to no mockup. Add a link to its "
                            "`mockups/<label>.html` file.")
        if len(pictures) > MAX_PAIRS * 2 + int(design_draft is not None):
            problems.append("`## Mockup` shows %d pictures. Show at most %d pairs: the "
                            "screens that change most." % (len(pictures), MAX_PAIRS))
    if run_dir:
        root = os.path.realpath(run_dir)
        base = os.path.join(root, "planning")
        seen = set()
        for _text, target in _IMAGE.findall(text) + _LINK.findall(text):
            path = target.split("?")[0].split("#")[0]
            if not _local(target) or not path or path in seen:
                continue
            seen.add(path)
            real = os.path.realpath(os.path.join(base, path))
            if not real.startswith(root + os.sep):
                problems.append("`%s` is outside the run folder. Keep pictures and "
                                "mockups in it." % path)
            elif not os.path.isfile(real):
                problems.append("`%s` is not in the run folder." % path)
    return problems


def brief_check(text):
    """Every reason a build brief is not ready to hand to the build, in
    reading order. Empty when it is. A part with nothing in it says `None.`;
    `## Hand-offs` may be left out."""
    title, _intro, sections = _outline(_FRONT_MATTER.sub("", text))
    problems = []
    if title is None:
        problems.append("Open the build brief with `# Build brief: <what the user gets>`.")
    found = [name.lower() for _key, name, _body in sections]
    wanted = [part.lower() for part in BRIEF_PARTS]
    for part in BRIEF_PARTS:
        if part.lower() not in found:
            problems.append("Add `## %s` to the build brief. Write `None.` under it when "
                            "it has nothing in it." % part)
    order = [name for name in found if name in wanted]
    if order != [name for name in wanted if name in order]:
        problems.append("Put the build brief's parts in this order: %s."
                        % ", ".join(BRIEF_PARTS))
    for _key, name, body in sections:
        if name.lower() in wanted and not body:
            problems.append("`## %s` in the build brief is empty. Write `None.` when it has "
                            "nothing in it." % name)
        # `## Handoffs` or `## Hand-offs (optional)` hand work off just the same.
        if not re.sub(r"[^a-z]", "", name.lower()).startswith("handoff"):
            continue
        items = [row for row in _fences(body)[0].split("\n")
                 if _LIST_ITEM.match(row) and not _THEMATIC_BREAK.match(row)]
        if len(items) > MAX_HANDOFFS:
            problems.append("The build brief names %d hand-offs. Keep at most %d: the work a "
                            "role does better than the Implementer." % (len(items), MAX_HANDOFFS))
        for row in items:
            role = _HANDOFF_ROLE.match(row)
            if not role or role.group(1).lower() not in HANDOFF_ROLES:
                problems.append("Start each hand-off with its role in bold, one of %s: `%s`."
                                % (", ".join("**%s**" % name.capitalize()
                                             for name in HANDOFF_ROLES),
                                   row.strip()))
    count = words(text)
    if count > BRIEF_WORD_LIMIT:
        problems.append("The build brief is %d words. Cut it to %d or fewer."
                        % (count, BRIEF_WORD_LIMIT))
    return problems


def _held(root, base, target, *, must_exist=True):
    """Resolve a local link target inside `root` from `base`, or None."""
    path = target.split("?")[0].split("#")[0]
    if not _local(target) or not path:
        return None
    real = os.path.realpath(os.path.join(base, path))
    if not real.startswith(root + os.sep):
        return None
    if must_exist and not os.path.isfile(real):
        return None
    return real


def html_pages(text, run_dir, *, must_exist=True):
    """Local HTML pages linked from a plan's prose, in reading order, as
    paths relative to `run_dir`. Fenced blocks, paths outside `run_dir`,
    Orc's own lifecycle HTML pages, `## Mockup` sections, and pages under
    `planning/mockups/` are excluded."""
    root = os.path.realpath(run_dir)
    base = os.path.join(root, "planning")
    _title, intro, sections = _outline(_FRONT_MATTER.sub("", text))
    chunks = [intro] + [body for key, _name, body in sections if key != "mockup"]
    found, seen = [], set()
    for chunk in chunks:
        if not chunk:
            continue
        prose = _fences(chunk)[0]
        for _label, target in _LINK.findall(prose):
            path = target.split("?")[0].split("#")[0]
            if not _HTML_PAGE.search(path):
                continue
            real = _held(root, base, target, must_exist=must_exist)
            if real is None:
                continue
            rel = os.path.relpath(real, root).replace(os.sep, "/")
            lower = rel.lower()
            if lower in ORC_OWNED_HTML or lower.startswith("planning/mockups/") or rel in seen:
                continue
            seen.add(rel)
            found.append(rel)
    return found


def rewrite_html_page(text, run_dir, old_rel, new_rel):
    """Rewrite prose Markdown links that resolve to `old_rel` inside `run_dir`
    to point at `new_rel`, keeping prefixes, queries, fragments, titles, YAML
    front matter, and fenced code blocks intact."""
    root = os.path.realpath(run_dir)
    base = os.path.join(root, "planning")
    front = _FRONT_MATTER.match(text)
    head = front.group(0) if front else ""
    body = text[len(head):]
    new_name = os.path.basename(new_rel)

    def _replace(match):
        label, target, title_part = match.group(1), match.group(2), match.group(3) or ""
        path_part = target.split("?")[0].split("#")[0]
        suffix = target[len(path_part):]
        real = _held(root, base, target, must_exist=False)
        if real is not None and os.path.relpath(real, root).replace(os.sep, "/") == old_rel:
            if "/" in path_part:
                new_path_part = path_part.rsplit("/", 1)[0] + "/" + new_name
            else:
                new_path_part = new_name
            return f"[{label}]({new_path_part}{suffix}{title_part})"
        return match.group(0)

    fence = ""
    out = []
    for row in body.splitlines(keepends=True):
        stripped = row.rstrip("\r\n")
        mark = _FENCE.match(stripped)
        if mark and not fence:
            fence = mark.group(1)[0]
            out.append(row)
        elif mark and fence == mark.group(1)[0] and not stripped.strip().strip(fence):
            fence = ""
            out.append(row)
        elif fence:
            out.append(row)
        else:
            out.append(_LINK_WITH_TITLE.sub(_replace, row))
    return head + "".join(out)


def mockups(text, run_dir):
    """The mockups a plan shows, for the run that builds it: each one's label,
    the screen today, the mockup's picture and its HTML, as paths in the run
    folder that exist. A plan with no `## Mockup` has none."""
    root = os.path.realpath(run_dir)
    base = os.path.join(root, "planning")

    found = []
    _title, _intro, sections = _outline(_FRONT_MATTER.sub("", text))
    for key, _name, body in sections:
        if key != "mockup":
            continue
        pages = [path for path in (_held(root, base, target) for _text, target in _LINK.findall(body))
                 if path and path.endswith(".html")]
        today = None
        for _alt, target in _IMAGE.findall(body):
            path = _held(root, base, target)
            if path is None:
                continue
            if "/shots/before/" in path.replace(os.sep, "/"):
                today = path
                continue
            label = _mockup_label(path)
            found.append({"label": label, "today": today, "picture": path,
                          "html": _mockup_page(label, pages)})
            today = None
    return found
