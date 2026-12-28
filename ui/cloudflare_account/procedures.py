"""Read local evidence for the three reviewed releases. Nothing here runs a project.

The result describes a candidate, never authority to publish. The caller owns
the checkout, account, trigger and approval checks, including digest equality.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
import stat
import tomllib

import cloudflare_builds as builds


class _Refusal(ValueError):
    """Only fixed messages can cross the boundary to the owner command."""


def _exists(path):
    try:
        path.lstat()
        return True
    except FileNotFoundError:
        return False


def _path(root, relative):
    path = root
    for part in Path(relative).parts:
        if part == ".." or Path(part).is_absolute():
            raise _Refusal("The release path leaves the project.")
        path = path / part
        if path.is_symlink():
            raise _Refusal("A release path uses a symbolic link.")
    return path


def _read(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_size > 1024 * 1024:
        raise _Refusal("Expected a small regular release file.")
    return path.read_bytes().decode("utf-8")


def _object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise _Refusal("The release files contain duplicate keys.")
    return result


def worker_config(root, relative, worker, inputs):
    path = _path(root, relative)
    for name in builds.WRANGLER_FILES:
        if name != path.name and _exists(path.with_name(name)):
            raise _Refusal("More than one Wrangler file could control this release.")
    if _exists(_path(path.parent, ".wrangler/deploy/config.json")):
        raise _Refusal("A generated configuration could redirect Wrangler.")
    inputs[relative] = source = _read(path)
    config = (tomllib.loads(source) if path.suffix == ".toml" else
              json.loads(builds.strip_jsonc(source), object_pairs_hook=_object))
    if not isinstance(config, dict) or config.get("name") != worker:
        raise _Refusal("The Wrangler file does not name the reviewed Worker.")
    if config.get("build") or config.get("pages_build_output_dir"):
        raise _Refusal("The Wrangler build differs from the reviewed procedure.")
    return config


def check_ci(root):
    # These are local indicators. Remote Workers Builds are checked separately.
    files = [".gitlab-ci.yml", ".circleci/config.yml", "bitbucket-pipelines.yml", "azure-pipelines.yml"]
    actions = _path(root, ".github/workflows")
    if _exists(actions):
        files.extend(path.relative_to(root) for path in actions.iterdir()
                     if path.suffix.lower() in (".yml", ".yaml"))
    for relative in files:
        path = _path(root, relative)
        if _exists(path) and re.search(
                r"wrangler|cloudflare|\bdeploy\b|db:migrate:remote", _read(path), re.I):
            raise _Refusal("A CI workflow may already publish this Worker.")


def _scripts(root, relative, names, inputs):
    package = json.loads(_read(_path(root, relative)), object_pairs_hook=_object)
    scripts = package.get("scripts") if isinstance(package, dict) else None
    if not isinstance(scripts, dict):
        raise _Refusal("Expected the reviewed package scripts.")
    if relative == "server/package.json" and scripts.keys() & {
            "preinstall", "install", "postinstall", "preprepare", "prepare", "postprepare"}:
        raise _Refusal("The frozen install has additional package hooks.")
    selected = {}
    for name in names:
        line = scripts.get(name)
        if (not isinstance(line, str) or not line.strip()
                or "pre" + name in scripts or "post" + name in scripts):
            raise _Refusal("A reviewed package script is missing or has extra hooks.")
        selected[name] = line
    inputs[relative] = selected
    return selected


def _listening(root, config, inputs):
    scripts = _scripts(root, "package.json", ("db:migrate:remote", "deploy", "build:client"), inputs)
    databases = config.get("d1_databases")
    if (scripts["db:migrate:remote"] != "wrangler d1 migrations apply listening-db --remote"
            or not isinstance(databases, list) or len(databases) != 1
            or not isinstance(databases[0], dict)
            or databases[0].get("database_name") != "listening-db"):
        raise _Refusal("Expected a remote migration for the reviewed D1 database.")
    if scripts["deploy"] != "bun run build:client && wrangler deploy":
        raise _Refusal("Expected the client build followed by Wrangler.")
    if re.sub(r"[ \t]+", " ", scripts["build:client"]) != (
            "bun build src/client/public.ts src/client/admin.ts --outdir public/assets "
            "--target browser --splitting --format esm"):
        raise _Refusal("The client build needs review.")
    return [
        "Apply remote D1 migrations from the project root",
        "Build the public and admin browser assets",
        "Deploy the default Worker with Wrangler",
    ], [
        "Check remote D1 migration state before retrying a failed release",
        "Handle any required data seeding or schema recovery separately",
    ]


def _spymaster(root, config, inputs):
    objects = config.get("durable_objects")
    if (not isinstance(objects, dict) or not isinstance(objects.get("bindings"), list)
            or not any(isinstance(item, dict) and item.get("class_name") for item in objects["bindings"])
            or not isinstance(config.get("migrations"), list)
            or not any(isinstance(item, dict) and item.get("tag") for item in config["migrations"])):
        raise _Refusal("The room Durable Object or its migrations are missing.")
    # The shell script owns the order and exit status. Check its release stages
    # without sourcing it, and bind the full scripts to the owner's approval.
    for relative in ("tools/web/deploy.sh", "tools/build-web.sh", "tools/web/postbuild.mjs"):
        inputs[relative] = _read(_path(root, relative))
    body = inputs["tools/web/deploy.sh"].replace("\\\n", " ")
    lines = [line.strip() for line in body.splitlines() if line.strip() and not line.lstrip().startswith("#")]
    checks = inputs["tools/web/postbuild.mjs"]
    if not all(re.search(token, checks, re.I) for token in ("split", "size|bytes", "headers|cache-control")):
        raise _Refusal("The asset split, size or cache checks are missing.")
    stages = (
        '"$node_bin" "$root/tools/web/postbuild.mjs" --dir "$root/dist/web" --check',
        'cd "$root/server"',
        "bun install --frozen-lockfile",
        "bun run typecheck",
        "bun run test",
        'WRANGLER_SEND_METRICS=false bunx wrangler deploy >|"$log" 2>&1 || status=$?',
        '[ "$status" -eq 0 ] || { echo "deploy: wrangler exited $status" >&2; exit "$status"; }',
    )
    remaining = iter(lines)
    if (not any(re.fullmatch(r"set -\w*e\w*", line) for line in remaining)
            or not any(re.match(r'(?:sh |bash )?(?:"\$root/|\./)?tools/build-web\.sh\b', line)
                       for line in remaining)
            or not all(stage in remaining for stage in stages)
            or any(lines.count(stage) != 1 for stage in stages)):
        raise _Refusal("The Spymaster release stages have changed.")
    if (len(re.findall(r"\bwrangler\s+deploy\b", "\n".join(lines))) != 1
            or any(re.match(r"set \+\w*e|(?:bun|npm|pnpm) run deploy\b", line) for line in lines)
            or not re.search(r"unity", inputs["tools/build-web.sh"], re.I)
            or not re.search(r"success|succeeded", body + inputs["tools/build-web.sh"], re.I)):
        raise _Refusal("Check the Unity and logged Wrangler failure guards.")
    scripts = _scripts(root, "server/package.json", ("typecheck", "test"), inputs)
    if (".." in scripts["typecheck"] or re.search(r"[ =]/", scripts["typecheck"])
            or not re.fullmatch(r"tsc [\w./ =-]+ && tsc [\w./ =-]+", scripts["typecheck"])
            or scripts["test"] != "vitest run"):
        raise _Refusal("Expected both TypeScript checks and Vitest.")
    return [
        "Build with Unity and check success and dist/web",
        "Split assets and check sizes and cache headers",
        "Install frozen Bun dependencies in server",
        "Run both TypeScript checks and Vitest",
        "Deploy with Wrangler metrics off and room Durable Object migrations",
        "Report the deploy log and Wrangler exit status",
    ], [
        "Use the owner’s equipped computer and keep licensed assets local",
        "Check the live version and migrations before retrying an uncertain upload",
    ]


# Review changes to the sole Connect implementation here before admitting them.
# A few matching strings cannot prove a Node helper still enforces its guards.
_CONNECT_SHA256 = "a2e9be94da0ef9b453d618d456a5d1d0aa534fec0749436c76f49b129a1a7396"


def _connect(root, config, inputs):
    helper = "cloud/connect/deploy.mjs"
    inputs[helper] = source = _read(_path(root, helper))
    if hashlib.sha256(source.encode()).hexdigest() != _CONNECT_SHA256:
        raise _Refusal("The Connect release helper needs review.")
    # deploy.mjs also reads the template as text. Its first name match must be
    # the top-level Worker, never a nested binding or a TOML string literal.
    template = inputs["cloud/connect/wrangler.toml"]
    name = re.search(r'^name = "([\w-]+)"', template, re.M)
    modules = re.search(r'type = "ESModule"\s*globs = (\[[^\]]*\])', template)
    if (not name or name[1] != config["name"] or config.get("main") != "index.mjs"
            or not modules or not re.search(r'^ORIGIN = "https:[^"]+"', template, re.M)
            or not all(isinstance(item, str) and re.fullmatch(r"[\w-]+\.mjs", item)
                       for item in json.loads(modules[1]))):
        raise _Refusal("Connect requires the reviewed module and origin layout.")
    databases = config.get("d1_databases")
    if (not isinstance(databases, list) or len(databases) != 1 or not isinstance(databases[0], dict)
            or databases[0].get("binding") != "DB"
            or databases[0].get("database_id") != "REPLACE_WITH_DEDICATED_DATABASE_ID"):
        raise _Refusal("Connect requires its D1 template.")
    return [
        "Read committed Connect files after checking origin/main ancestry",
        "Skip the saved tag or an identical live tag and require a single live version",
        "Add only new tables, plain indexes and views to the live D1, and check them",
        "Stop for operator confirmation if the schema changed in any other way or is unknown",
        "Use the live D1 binding and omit template shutdown flags",
        "Publish the tagged Worker with Wrangler 4.176.0 and --keep-vars",
        "Verify bindings, shutdown flags, tag and health before saving success",
    ], [
        "When required, apply schema.sql then access.sql and explicitly confirm completion",
        "Check the live version and follow the helper’s rollback guidance after a failed upload",
    ]


_PROCEDURES = {
    "listening": ("bun run db:migrate:remote && bun run deploy", "listening", "wrangler.jsonc", _listening),
    "spymaster": ("sh tools/web/deploy.sh", "orc-spymaster", "server/wrangler.jsonc", _spymaster),
    "connect": ("[ ! -f cloud/connect/deploy.mjs ] || node cloud/connect/deploy.mjs",
                "orc-connect", "cloud/connect/wrangler.toml", _connect),
}


def command_for(kind):
    """The original command, including the Connect missing-file guard."""
    if not isinstance(kind, str) or kind not in _PROCEDURES:
        raise _Refusal("Unknown Cloudflare release procedure.")
    return _PROCEDURES[kind][0]


def describe(repo, command):
    """Inspect a candidate release, without evaluating any part of the command."""
    if not isinstance(command, str):
        raise _Refusal("Expected a reviewed Cloudflare release command.")
    for kind, (original, worker, relative, review) in _PROCEDURES.items():
        if command == original:
            break
    else:
        raise _Refusal("Expected a reviewed Cloudflare release command.")
    try:
        root = Path(repo)
        if not root.is_absolute() or root.is_symlink() or not root.is_dir():
            raise _Refusal("Expected a local project directory.")
        check_ci(root)
        inputs = {"command": original}
        config = worker_config(root, relative, worker, inputs)
        steps, manual = review(root, config, inputs)
        digest = hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()
    except _Refusal:
        raise
    except (OSError, ValueError, TypeError, RecursionError):
        raise _Refusal("A required release file is missing, unreadable or invalid.") from None
    return {"kind": kind, "worker": worker, "config": relative,
            "steps": steps, "manual": manual, "digest": digest}
