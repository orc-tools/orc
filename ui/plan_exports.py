"""Export one plan as a Claude artifact on Orc's host."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from uuid import UUID

import headless_session
import quick_claude
from app_plugins import atomic_json
from keyed_locks import KeyedLocks
from plan_source import read_markdown

LOCK = KeyedLocks()
ARTIFACT_LINK = re.compile(r"https://claude\.ai/code/artifact/[a-zA-Z0-9_-]+")


class ExportError(ValueError):
    def __init__(self, message, status=400, *, uncertain=False):
        super().__init__(message)
        self.status = status
        self.uncertain = uncertain


def identifier(value):
    if isinstance(value, str):
        try:
            return str(UUID(value))
        except ValueError:
            pass
    raise ExportError("Choose a valid export.")


def artifact_link(output):
    calls = set()
    for line in output.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        for block in event.get("message", {}).get("content", []) if isinstance(event, dict) else ():
            if not isinstance(block, dict):
                continue
            if event.get("type") == "assistant" and block.get("type") == "tool_use" and block.get("name") == "Artifact":
                calls.add(block["id"])
            if (event.get("type") == "user" and block.get("type") == "tool_result"
                    and block.get("tool_use_id") in calls and not block.get("is_error")):
                match = ARTIFACT_LINK.search(json.dumps(block.get("content", "")))
                if match:
                    return match.group()
    return None


def make_artifact(markdown):
    cli = quick_claude.binary()
    if not shutil.which(cli):
        raise ExportError("Claude Code is unavailable on this host.", 503)
    with tempfile.TemporaryDirectory(prefix="orc-plan-artifact-") as folder:
        Path(folder, "plan.md").write_text(markdown, encoding="utf-8")
        argv = [cli, "-p", "--tools", "Artifact", "--allowedTools", "Artifact",
                "--permission-mode", "dontAsk", "--strict-mcp-config", "--setting-sources", "user",
                "--no-session-persistence", "--output-format", "stream-json", "--verbose"]
        try:
            result = subprocess.run(argv, cwd=folder, text=True, capture_output=True, timeout=100,
                                    env=headless_session.standalone_env(extra={"CLAUDE_CODE_ARTIFACT_AUTO_OPEN": "0"}),
                                    input="Publish the existing plan.md unchanged as a private Claude artifact.")
        except (OSError, subprocess.TimeoutExpired):
            raise ExportError("Claude Code did not confirm creation. Check your artifacts in Claude before trying again.",
                              502, uncertain=True) from None
    url = artifact_link(result.stdout or "")
    if not url:
        raise ExportError("Claude Code did not return an artifact link. You can finish in Claude.", 502)
    return {"url": url}


def export_plan(run_dir, receipts, data, title=""):
    action = data.get("action")
    if action != "artifact":
        raise ExportError("Unknown plan export.")
    request_id = identifier(data.get("requestId"))
    receipt = Path(receipts, run_dir.name, request_id + ".json")
    with LOCK(str(receipt)):
        prior = json.loads(receipt.read_text()) if receipt.exists() else None
        if prior:
            if (action, data.get("sourceDigest")) != (prior.get("action"), prior.get("sourceDigest")):
                raise ExportError("This export already has a different plan version.", 409)
            if prior.get("result"):
                return prior["result"]
            raise ExportError("The last export may have finished. Check the destination before starting a new export.",
                              409, uncertain=True)

        _, markdown = read_markdown(run_dir)
        if not markdown.strip():
            raise ExportError("The plan has no content to export.")
        expected = data.get("sourceDigest")
        if expected != hashlib.sha256(markdown.encode()).hexdigest():
            raise ExportError("The plan changed. Reopen Share to export the latest version.", 409)
        record = {"action": action, "sourceDigest": expected}
        receipt.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        atomic_json(receipt, record)
        try:
            result = make_artifact(markdown)
        except ExportError as exc:
            if not exc.uncertain:
                receipt.unlink(missing_ok=True)
            raise
        atomic_json(receipt, {**record, "result": result})
        return result
