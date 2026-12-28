"""Find UI code and reproduction tests from what is visible on screen."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from math import log
from pathlib import Path
import re

from collision_radar import run_git
from safe_files import read_bytes
from ui_files import TEST_NAME, TEMPLATE_SUFFIXES, UI_SUFFIXES

STYLES = {".css", ".scss", ".less", ".sass"}
EXTENSIONS = UI_SUFFIXES | TEMPLATE_SUFFIXES | {".swift", ".kt", ".dart", ".xml", ".php", ".cshtml"}
IGNORE = {"vendor", "node_modules", "dist", "build", "coverage", "fixtures", "snapshots", "__snapshots__"}
STOP = set("""the and that this here there those these look looks like about what why when with from have
still fix please shit just again should really need want were are for can now only one does not out how
you your was all its them too they thing wrong broken where make feels""".split())
WORD = re.compile(r"[^\W\d_]{3,}", re.UNICODE)
# A label often lives in the renderer, its dimensions in a stylesheet and
# the steps that reveal it in a test. Follow the same DOM hook between them.
HOOK = re.compile(r"""(?:[.#]|(?:class(?:Name)?|id)\s*=\s*["']|\(["'])([a-z][\w-]+-[\w-]+)|\b(data-[a-z][\w-]+)""", re.I)


def terms(text):
    return set(WORD.findall(text.casefold())) - STOP


def kind(path):
    p = Path(path)
    if (p.suffix.lower() not in EXTENSIONS or IGNORE.intersection(p.parts)
            or ".min." in p.name or any(part.startswith(".") for part in p.parts)):
        return None
    if TEST_NAME.search(p.name) or {"test", "tests", "e2e", "__tests__", "spec"}.intersection(p.parts):
        return "tests"
    if {"docs", "examples", "demo"}.intersection(p.parts):
        return None
    return "styles" if p.suffix.lower() in STYLES else "components"


@dataclass
class Source:
    path: str
    text: str

    def __post_init__(self):
        self.group = kind(self.path)
        self.name = terms(re.sub(r"([a-z])([A-Z])", r"\1 \2", Path(self.path).stem))
        self.text = self.text.casefold()
        self.words = terms(self.text)
        self.hooks = _hooks(self.text)


def git(repo, *args):
    result = run_git(repo, "-c", "core.fsmonitor=false", *args, readonly=True, timeout=4)
    return result.stdout if result and result.returncode == 0 else ""


def recent_changes(repo, revision="HEAD"):
    changes = {}
    history = git(repo, "log", "-12", "--no-merges", "--no-renames", "--format=%x00%h",
                  "--name-only", revision, "--")
    for block in history.split("\0")[1:]:
        commit, _, paths = block.partition("\n")
        for path in paths.splitlines():
            if path:
                changes.setdefault(path, commit)
    return changes


def checkout(repo, base=None):
    recent = recent_changes(repo)
    changed = git(repo, "diff", "--no-ext-diff", "--no-renames", "--name-only", "-z", "HEAD", "--")
    if isinstance(base, str) and re.fullmatch(r"[a-f0-9]{40,64}", base):
        for path in git(repo, "diff", "--no-ext-diff", "--no-renames", "--name-only", "-z",
                        base, "HEAD", "--").split("\0"):
            recent[path] = "branch"
    recent.update(dict.fromkeys(changed.split("\0"), "working tree"))
    paths = git(repo, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0")
    paths = sorted({p for p in paths if kind(p)}, key=lambda p: (p not in recent, p))
    sources, budget = [], 32 * 1024 * 1024
    for path in paths[:4000]:
        if budget <= 0:
            break
        data = read_bytes(repo, path, min(budget, 512 * 1024))
        if data and b"\0" not in data:
            budget -= len(data)
            sources.append(Source(path, data.decode("utf8", "replace")))
    return sources, recent


def recognized_labels(sources, text):
    """Keep short phrases that both local OCR and a UI string literal contain."""
    phrases = set()
    for line in text[:6000].casefold().splitlines():
        words = re.findall(r"[^\W\d_]+", line)
        for start in range(len(words)):
            for count in range(1, min(6, len(words) - start) + 1):
                phrase = " ".join(words[start:start + count])
                if len(phrase) >= 4 and terms(phrase):
                    phrases.add(phrase)
    literals = re.compile(r"""[>"'\x60]([^\W\d_]+(?: [^\W\d_]+){0,5})[.…]*[<"'\x60]""")
    matches = Counter()
    for doc in sources:
        if doc.group == "components":
            matches.update(phrases.intersection(literals.findall(doc.text)))
    selected = []
    for phrase in sorted(matches, key=lambda s: (matches[s], -len(s), s)):
        if not any(phrase in longer for longer in selected):
            selected.append(phrase)
            if len(selected) == 8:
                break
    return selected


def _hooks(text):
    return {a or b for a, b in HOOK.findall(text) if len(a or b) <= 80}


def _viewport_line(doc, width):
    """Use the recorded CSS width. A crop or a high-DPI image can have very different pixel dimensions."""
    if doc.group == "styles":
        media = r"@media\b[^{};]*?\(\s*(min|max)-width\s*:\s*(\d{1,5})px\s*\)"
        nearby = []
        for rule in re.finditer(media, doc.text):
            gap = int(rule[2]) - width
            if 0 <= (gap if rule[1] == "max" else -gap) <= width / 4:
                nearby.append((abs(gap), rule.start()))
        if nearby:
            return doc.text.count("\n", 0, min(nearby)[1]) + 1
    if doc.group == "tests":
        size = r"\b(?:setviewportsize\s*\(|viewport\s*:)\s*\{[^{}]*?\bwidth\s*:\s*"
        match = re.search(size + str(width) + r"\b", doc.text)
        if match:
            return doc.text.count("\n", 0, match.start()) + 1
    return None


def rank(sources, *, labels=(), area="", prompt="", previous="", screen="", recent=None, link=True,
         viewport=None):
    """Rank independent clues. Recency can break a tie but never nominate a target."""
    recent = recent or {}
    labels = list(dict.fromkeys(s.strip().casefold()[:100] for s in labels if len(s.strip()) >= 2))[:8]
    direct = terms(area + " " + prompt + " " + " ".join(labels))
    context = terms(previous + " " + screen) - direct
    query = direct | context
    frequencies = Counter(word for doc in sources for word in query & doc.words)
    matches = {doc.path: [s for s in labels if s in doc.text] for doc in sources}
    copies = Counter(s for matched in matches.values() for s in matched)

    def weight(count):
        return log((len(sources) + 1) / (count + 1))

    # Whole labels in a string or tag beat incidental occurrences such as
    # "export function" or the CSS pseudo-element ::before.
    literals = {s: re.compile(r"""[>'"\x60]\s*""" + re.escape(s) + r"""\s*[<'"\x60]""") for s in labels}
    pairs = set()
    for text in (area, previous):
        tokens = WORD.findall(text.casefold())
        pairs.update(a + " " + b for a, b in zip(tokens, tokens[1:]) if a in query and b in query)
    values = {word: weight(n) * (1 if word in direct else .55) for word, n in frequencies.items()}
    entries = []
    for doc in sources:
        words = query & doc.words
        named = query & doc.name
        phrases = matches[doc.path]
        if not (words or named or phrases) and (not link or doc.group == "components"):
            continue
        score = sum(values[w] for w in sorted(words)) + sum(1.5 * values.get(w, 1) for w in sorted(named))
        cues = {}
        for s in phrases:
            literal = literals[s].search(doc.text)
            value = weight(copies[s]) * (3 if " " in s else .65)
            if literal:
                value += 6
            score += value
            cues[literal.start() + 1 if literal else doc.text.index(s)] = value
        for pair in sorted(pairs):
            if pair in doc.text:
                score += 5
                cues[doc.text.index(pair)] = 5
        if doc.path in recent:
            score *= 1.25 if recent[doc.path] in ("working tree", "branch") else 1.1
        offset = (max(cues, key=cues.get) if cues else doc.text.index(
            max(sorted(words), key=values.get, default="")))
        entries.append((score, doc, offset))

    def ordered(items):
        return sorted(items, key=lambda item: (-item[0], item[1].path))

    # Weight DOM hooks near the observed label most. Hooks found throughout
    # a large renderer can still lead to the right stylesheet or test.
    hooks = Counter()
    if link:
        for i, (_, doc, pos) in enumerate(ordered(e for e in entries if e[1].group == "components")[:3]):
            if matches[doc.path] or len(direct & doc.words) >= 2:
                hooks.update({hook: 1 / (i + 1) for hook in doc.hooks})
                hooks.update({hook: 3 / (i + 1) for hook in _hooks(doc.text[max(0, pos - 500):pos + 500])})
    usage = Counter(h for doc in sources for h in doc.hooks.intersection(hooks))
    for h in hooks:
        hooks[h] *= weight(usage[h]) / 4
    groups = {"components": [], "styles": [], "tests": []}
    for score, doc, pos in entries:
        shared = []
        if hooks and doc.group != "components":
            shared = sorted(doc.hooks.intersection(hooks), key=lambda h: (-hooks[h], h))
            score += sum(hooks[h] for h in shared[:10]) * (2 if doc.group == "styles" else 1.2)
        if score < 4 and not shared:
            continue
        if shared and (doc.group == "styles" or not matches[doc.path]):
            pos = doc.text.index(shared[0])
        hit = {"file": doc.path, "line": doc.text.count("\n", 0, pos) + 1,
               "matches": matches[doc.path][:4]}
        if shared:
            hit["selector"] = shared[0]
        if doc.path in recent:
            hit["changed"] = recent[doc.path]
        groups[doc.group].append((score, doc, hit))
    result = {}
    for group, rows in groups.items():
        result[group] = []
        for _, doc, hit in ordered(rows)[:3]:
            if viewport and viewport[0] > 0:
                line = _viewport_line(doc, viewport[0])
                if line:
                    hit["viewportLine"] = line
            result[group].append(hit)
    # Signal repeated controls that differ only in recency. A marked crop,
    # neighbouring label or reproduction may still distinguish the two.
    leaders = ordered(groups["components"])[:3]
    if leaders:
        best, component, _ = leaders[0]
        alternatives = [doc.path for score, doc, _ in leaders
                        if score >= best / 1.25 and matches[doc.path] == matches[component.path]]
        if matches[component.path] and len(alternatives) > 1:
            result["alternatives"] = alternatives
    return result
