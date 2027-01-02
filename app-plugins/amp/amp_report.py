"""What Orc asks a thread it sends to hand back, and reading that report."""
import json
import re

import merge_target

HANDBACK = """<orc-handback>
If this request changes the repository, finish it so Orc can write the pull request:
1. Commit the work on a new branch named amp/<short-slug>, never on the default branch. Do not push, open a pull request or merge: Orc does that after a review.
2. Run the checks that prove the change, and leave no uncommitted files.
3. End every reply that finishes work, later fixes included, with this block filled in. List only checks that passed at `head`. When one fails, say so and leave the block out.
```orc-amp-report
{"branch": "amp/<short-slug>", "head": "<full SHA of the last commit>", "commits": <commits on the branch>, "tests": <tests that passed>, "commands": [{"command": "<exact command>", "exitCode": 0, "result": "<one line>"}]}
```
</orc-handback>"""
_ASKED = re.compile(r"\s*<orc-handback>.*?</orc-handback>\s*\Z", re.S)
_BLOCK = re.compile(r"\n*^```orc-amp-report[ \t]*\n(.*?)^```[ \t]*$", re.S | re.M)
MAX_COMMANDS = 40


class ReportError(ValueError):
    """Why a finished reply cannot become a PR yet. Safe to show."""


def ask(text):
    return text + "\n\n" + HANDBACK


def shown(role, text):
    """A message as a person wrote it: without Orc's request or Amp's block."""
    if role == "user":
        return (_ASKED.sub("", text) if "<orc-handback>" in text else text).strip()
    return (_BLOCK.sub("", text) if "```orc-amp-report" in text else text).strip()


def _count(value):
    return value if type(value) is int and value > 0 else None


def read(text):
    """The only report in one reply, or None when it has none."""
    found = _BLOCK.findall(text)
    if not found:
        return None
    if len(found) != 1:
        raise ReportError("Conflicting Amp reports. Ask Amp for one final report.")
    try:
        data = json.loads(found[-1])
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ReportError("Orc could not read Amp's report. Ask Amp to finish again.")
    branch, head, commands = (data.get(key) for key in ("branch", "head", "commands"))
    if (not isinstance(branch, str) or not branch or merge_target.clean_branch(branch) != branch
            or not isinstance(head, str) or not re.fullmatch("[0-9a-f]{40}|[0-9a-f]{64}", head)):
        raise ReportError("Amp's report names no branch and commit. Ask Amp to commit its work and finish again.")
    if not isinstance(commands, list) or not commands or not all(
            isinstance(item, dict) and isinstance(item.get("command"), str) and item["command"].strip()
            and type(item.get("exitCode")) is int for item in commands):
        raise ReportError("Amp's report lists no checks. Ask Amp to test the change and finish again.")
    if any(item["exitCode"] for item in commands):
        raise ReportError("A check failed in Amp. Ask Amp to fix it and finish again.")
    return {"branch": branch, "head": head, "commits": _count(data.get("commits")), "tests": _count(data.get("tests")),
            "commands": [{"command": item["command"].strip()[:1000],
                          "result": " ".join(str(item.get("result") or "passed").split())[:300]}
                         for item in commands[:MAX_COMMANDS]]}


def work(messages):
    """Where a sent thread stands, read from its raw export: ``working`` until
    Amp ends a turn, then ``ready`` when that reply reports its work."""
    last = messages[-1] if messages and isinstance(messages[-1], dict) else {}
    content = last.get("content") if isinstance(last.get("content"), list) else []
    blocks = [block for block in content if isinstance(block, dict)]
    state = last.get("state") if isinstance(last.get("state"), dict) else {}
    if (last.get("role") != "assistant" or any(block.get("type") == "tool_use" for block in blocks)
            or state.get("type") not in (None, "complete")):
        return {"state": "working"}
    text = "\n\n".join(block["text"] for block in blocks
                       if block.get("type") == "text" and isinstance(block.get("text"), str))
    try:
        report = read(text)
    except ReportError as error:
        return {"state": "replied", "problem": str(error)}
    return {"state": "ready", "report": report} if report else {"state": "replied"}
