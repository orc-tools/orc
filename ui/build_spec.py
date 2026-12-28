"""Pure-stdlib helpers for freezing and reading lifecycle-v4 Build specs."""

from __future__ import annotations

from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import tempfile
from typing import Any


DIGEST = re.compile(r"^[0-9a-f]{64}$")
MINIMAL_SHELL_ROUTE = "minimal-shell"


def compact_json(value: Any) -> bytes:
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")


def digest(payload: bytes) -> str:
    return sha256(payload).hexdigest()


def read_object(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"cannot read {path}: {exc}") from exc
    if not isinstance(value, dict):
        raise ValueError(f"{path} must contain a JSON object")
    return value


def safe_file(run_dir: Path, raw: str, label: str) -> Path:
    if not isinstance(raw, str) or not raw:
        raise ValueError(f"{label}.path is missing")
    path = (run_dir / raw).resolve()
    try:
        path.relative_to(run_dir.resolve())
    except ValueError as exc:
        raise ValueError(f"{label}.path escapes the run directory") from exc
    if not path.is_file():
        raise ValueError(f"{label}.path is not a file: {raw}")
    return path


def checked_digest(raw: Any, label: str) -> str:
    if not isinstance(raw, str) or not DIGEST.fullmatch(raw):
        raise ValueError(f"{label} is not a sha256 digest")
    return raw


def artifact(run_dir: Path, path: str, label: str, nonempty: bool = False) -> dict:
    target = safe_file(run_dir, path, label)
    payload = target.read_bytes()
    if nonempty and not payload:
        raise ValueError(f"{label} must not be empty")
    return {"path": path, "sha256": digest(payload)}


def atomic_write(path: Path, payload: bytes) -> None:
    descriptor, raw = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    temporary = Path(raw)
    try:
        with os.fdopen(descriptor, "wb") as target:
            target.write(payload)
            target.flush()
            os.fsync(target.fileno())
        os.replace(temporary, path)
    except BaseException:
        temporary.unlink(missing_ok=True)
        raise


def frozen_bindings(run_dir: Path) -> tuple[dict | None, dict]:
    authority = read_object(run_dir / "inputs/build-spec/authority.json")
    if authority.get("schemaVersion") != 1 or authority.get("status") != "frozen":
        raise ValueError("frozen Build authority is invalid")
    source = artifact(run_dir, "inputs/build-spec/source.json", "frozen source")
    if authority.get("route") == "minimal-shell":
        # Minimal shell: the route freezes the request alone and promises
        # the user no Plan, so a plan.mdx is drift, not authority.
        if authority.get("plan") is not None:
            raise ValueError("minimal shell authority must carry no frozen Plan")
        if (run_dir / "plan.mdx").exists():
            raise ValueError("minimal shell run must not carry plan.mdx")
        plan = None
        bindings: tuple[tuple[str, dict], ...] = (("source", source),)
    else:
        plan = artifact(run_dir, "inputs/build-spec/plan.mdx", "frozen plan")
        bindings = (("plan", plan), ("source", source))
    for label, live in bindings:
        record = authority.get(label)
        if not isinstance(record, dict) or record.get("path") != live["path"]:
            raise ValueError(f"frozen authority {label} path is invalid")
        if record.get("sha256") != live["sha256"]:
            raise ValueError(f"frozen authority {label} digest is stale")
    if plan is not None:
        live_plan = artifact(run_dir, "plan.mdx", "live plan")
        if live_plan["sha256"] != plan["sha256"]:
            raise ValueError("live plan.mdx differs from frozen Plan")
    return plan, source


def approval_for(run_dir: Path, meta: dict[str, Any], plan_digest: str) -> dict[str, Any]:
    if meta.get("mode") == "quick":
        return {"kind": "quick", "sourceDigest": plan_digest}
    manifests = sorted((run_dir / "plan-review/manifests").glob("*.json"))
    for path in reversed(manifests):
        try:
            manifest = read_object(path)
        except ValueError:
            continue
        if (
            manifest.get("intent") == "approve"
            and manifest.get("runId") == meta.get("runId")
            and manifest.get("sourceDigest") == plan_digest
        ):
            return {
                "kind": "exact",
                "sourceDigest": plan_digest,
                "manifest": str(path.relative_to(run_dir)),
            }
    raise ValueError("gated build has no exact approval for current plan.mdx")


def freeze_source_payload(run_dir: Path, meta: dict[str, Any], source: str | None = None) -> bytes:
    if source:
        raw = Path(source).expanduser()
        # Before Python 3.14, Path.is_file raises on JSON text too long for a file name.
        if os.path.isfile(raw):
            try:
                value = json.loads(raw.resolve().read_text(encoding="utf-8"))
            except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise ValueError(f"cannot read {raw}: {exc}") from exc
        else:
            try:
                value = json.loads(source)
            except json.JSONDecodeError as exc:
                raise ValueError(
                    f"JSON argument is neither a readable file nor valid JSON: {exc}"
                ) from exc
        return compact_json(value)
    if meta.get("source") not in {"prompt", "fork"}:
        raise ValueError("refreshable build source requires --source")
    try:
        brief = (run_dir / "inputs/grilling-brief.md").read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ValueError(f"cannot freeze immutable brief: {exc}") from exc
    return compact_json({
        "brief": brief,
        "source": meta.get("source"),
        "sourceRef": meta.get("sourceRef"),
    })


def freeze_build_spec(
    run_dir: Path,
    *,
    source: str | None = None,
    evaluated_at: str | None = None,
) -> None:
    meta = read_object(run_dir / "meta.json")
    if meta.get("mode") == "review" or meta.get("source") == "pr":
        raise ValueError("foreign review has no Build spec to freeze")
    if meta.get("lifecycleVersion") not in (3, 4):
        raise ValueError("Build authority requires lifecycleVersion 3 or 4; start a fresh run")
    plan_less = meta.get("route") == MINIMAL_SHELL_ROUTE
    frozen_source = freeze_source_payload(run_dir, meta, source)
    frozen = run_dir / "inputs/build-spec"
    members = {frozen / "source.json": frozen_source}
    if plan_less:
        if (run_dir / "plan.mdx").exists():
            raise ValueError("minimal shell run must not carry plan.mdx")
        plan_record = None
        approval = {"kind": MINIMAL_SHELL_ROUTE, "sourceDigest": digest(frozen_source)}
    else:
        plan_payload = (run_dir / "plan.mdx").read_bytes()
        plan_payload.decode("utf-8")
        plan_digest = digest(plan_payload)
        approval = approval_for(run_dir, meta, plan_digest)
        members[frozen / "plan.mdx"] = plan_payload
        plan_record = {
            "path": "inputs/build-spec/plan.mdx",
            "sha256": plan_digest,
        }
    authority_path = frozen / "authority.json"
    existing = [path.exists() for path in (*members, authority_path)]
    if any(existing):
        if not all(existing):
            raise ValueError("frozen build spec is partial and cannot be replaced")
        frozen_bindings(run_dir)
        authority = read_object(authority_path)
        if any(path.read_bytes() != payload for path, payload in members.items()):
            raise ValueError("frozen build spec differs from requested bytes")
        if authority.get("approval") != approval:
            raise ValueError("frozen build authority differs from requested approval")
        return
    frozen.mkdir(parents=True, exist_ok=True)
    authority = {
        "schemaVersion": 1,
        "status": "frozen",
        "frozenAt": evaluated_at or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "mode": meta.get("mode"),
        "sourceKind": meta.get("source"),
        "refreshable": meta.get("source") in {"linear", "sentry", "notion"},
        "plan": plan_record,
        "source": {
            "path": "inputs/build-spec/source.json",
            "sha256": digest(frozen_source),
        },
        "approval": approval,
    }
    if plan_less:
        authority["route"] = MINIMAL_SHELL_ROUTE
    for path, payload in members.items():
        atomic_write(path, payload)
    atomic_write(authority_path, compact_json(authority))
