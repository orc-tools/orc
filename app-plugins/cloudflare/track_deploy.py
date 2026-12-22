"""One site's deploy, run by Orc's deploy runner (ui/deploys.py).

A site Cloudflare builds from GitHub is only followed: the push started its
build. Asked for by the user (Chat, or Retry deploy), a new build is started
unless one is already going. Any other site is deployed with the project's own
Wrangler, from the checkout Orc just brought level with origin. What this
prints is the deploy's log, so nothing here prints a token.
"""
from __future__ import annotations

import sys

if __name__ == "__main__":
    sys.dont_write_bytecode = True

import argparse
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import time
import urllib.request

PLUGIN_DIR = Path(__file__).resolve().parent
ORC_UI_DIR = PLUGIN_DIR.parent.parent / "ui"


def _find_orc():
    """Orc's own modules, beside this package or in the installed runtime."""
    installed = Path(os.environ.get("ORC_HOME", "~/.orc")).expanduser() / "runtime" / "current" / "ui"
    return ORC_UI_DIR if (ORC_UI_DIR / "deploys.py").is_file() else installed


if __name__ == "__main__":
    sys.path[:0] = [str(PLUGIN_DIR), str(_find_orc())]

import cloudflare_builds as builds
import command_suggestions
import deploys
import live_check

if __package__:
    from . import cloudflare_link, cloudflare_sites, handover
else:
    import cloudflare_link
    import cloudflare_sites
    import handover

# Another Cloudflare credential in the environment would win over Orc's.
OTHER_CREDENTIALS = ("CF_API_TOKEN", "CLOUDFLARE_API_KEY", "CF_API_KEY", "CLOUDFLARE_EMAIL", "CF_EMAIL", "CF_ACCOUNT_ID")
INSTALLS = {"npm": ("ci",), "pnpm": ("install", "--frozen-lockfile"), "yarn": ("install", "--frozen-lockfile"),
            "bun": ("install", "--frozen-lockfile")}
# Wrangler keeps one token for the whole deploy, so it gets one with this long left.
WRANGLER_TOKEN_SECONDS = 15 * 60
# What each package manager rewrites in node_modules when it installs.
INSTALL_MARKERS = (".package-lock.json", ".modules.yaml", ".yarn-integrity", ".yarn-state.yml")


def _git(repo, *args):
    result = subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, timeout=10,
                            env=builds.clean_env())
    if result.returncode or not result.stdout.strip():
        raise RuntimeError("git %s failed in %s" % (" ".join(args), repo))
    return result.stdout.strip()


def login_path(env):
    """The PATH the user's own shell has: Orc.app's has no Node on it."""
    try:
        result = subprocess.run([deploys.login_shell(env), "-lc", "printf '\\n%s\\n' \"$PATH\""],
                                capture_output=True, text=True, timeout=20, env=env, stdin=subprocess.DEVNULL)
        lines = [line for line in result.stdout.splitlines() if line.strip()]
    except (OSError, subprocess.SubprocessError):
        lines = []
    return lines[-1] if lines and "/" in lines[-1] else env.get("PATH", os.defpath)


def follow_build(record, repo, token, *, asked, opener, out, sleep, clock):
    """Wait for Cloudflare's own build of the merged commit."""
    site = record["cloudflare"]
    sha = _git(repo, "rev-parse", "HEAD")
    branch = _git(repo, "symbolic-ref", "--quiet", "--short", "HEAD")
    earlier = frozenset()
    if asked:
        rows = [row for row in builds.cloudflare_builds(site["accountId"], site.get("scriptId") or site["scriptName"],
                                                        token, opener, strict=True)
                if isinstance(row, dict) and builds.match_sha(
                    (row.get("build_trigger_metadata") or {}).get("commit_hash") or row.get("commit_hash"), sha)]
        if all(row.get("status") == "stopped" for row in rows):
            earlier = frozenset(filter(None, map(builds.build_identity, rows)))
            print("Asking Cloudflare to build %s at %s" % (branch, sha[:7]), file=out, flush=True)
            builds.start_cloudflare_build(site, record["slug"], branch, sha, token, opener=opener)
    return builds.wait_cloudflare(site, sha, token, branch=branch, skip=earlier, opener=opener,
                                  sleep=sleep, clock=clock, out=out)


def _run(argv, cwd, env, out, hide=""):
    """Run one step with its output in the log, less the token."""
    print("$ " + shlex.join(argv), file=out, flush=True)
    child = subprocess.Popen(argv, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, text=True, errors="replace")
    for line in child.stdout:
        out.write(line.replace(hide, "[token]") if hide else line)
        out.flush()
    return child.wait()


def _needs_install(folders, lock_folder, locks):
    """Whether packages are missing, or older than the lock file a merge brought."""
    if not any(os.path.isdir(os.path.join(path, "node_modules")) for path in folders):
        return True
    modules = os.path.join(lock_folder, "node_modules")
    if not locks or not os.path.isdir(modules):
        return False
    marks = [path for name in INSTALL_MARKERS if os.path.isfile(path := os.path.join(modules, name))] or [modules]
    # An install writes the lock file and its marker moments apart.
    return max(map(os.path.getmtime, locks)) > max(map(os.path.getmtime, marks)) + 10


def _wrangler(folders, env):
    """The project's own Wrangler, one on the user's PATH, or a fetched one."""
    for folder in folders:
        local = Path(folder) / "node_modules" / ".bin" / "wrangler"
        if local.is_file():
            return [str(local)]
    found = shutil.which("wrangler", path=env["PATH"])
    return [found] if found else ["npx", "--yes", "wrangler@latest"]


def deploy_with_wrangler(record, repo, token, *, title, opener, out, sleep, clock, env=None):
    """Build the site when the project has a build, and deploy it. Only the
    deploy itself gets the token, and only in its environment."""
    site, folder = record["cloudflare"], record["wranglerDir"]
    env = dict(deploys.deploy_env() if env is None else env)
    for name in (*OTHER_CREDENTIALS, "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"):
        env.pop(name, None)
    env["PATH"] = login_path(env)
    folders = list(dict.fromkeys((folder, repo)))
    package = next((path for path in folders if os.path.isfile(os.path.join(path, "package.json"))), None)
    if package:
        lock_folder = next((path for path in folders for lock, _name in command_suggestions.RUNNERS
                            if os.path.isfile(os.path.join(path, lock))), package)
        runner = command_suggestions.runner(Path(lock_folder))
        locks = [path for lock, _name in command_suggestions.RUNNERS
                 if os.path.isfile(path := os.path.join(lock_folder, lock))]
        if _needs_install(folders, lock_folder, locks):
            code = _run([runner, *(INSTALLS[runner] if locks else ("install",))], lock_folder, env, out)
            if code:
                return code
        # Wrangler runs a build its own configuration names.
        if "build" in command_suggestions.package_scripts(Path(package)) and not _wrangler_builds(folder):
            code = _run([runner, "run", "build"], package, env, out)
            if code:
                return code
    wrangler = _wrangler(folders, env)
    options = []
    if title:
        shown = subprocess.run([*wrangler, "deploy", "--help"], cwd=folder, env=env, capture_output=True, text=True,
                               timeout=120, stdin=subprocess.DEVNULL)
        if "--message" in shown.stdout + shown.stderr:
            options = ["--message", title]
    secret = token(WRANGLER_TOKEN_SECONDS)
    code = _run([*wrangler, "deploy", *options], folder,
                {**env, "CI": "1", "CLOUDFLARE_API_TOKEN": secret, "CLOUDFLARE_ACCOUNT_ID": site["accountId"]}, out, hide=secret)
    if code:
        return code
    live = site.get("liveUrl")
    if live and not live_check.check_live_url("Deployed", live, opener=opener, sleep=sleep, clock=clock, stream=out):
        return 1
    print("Live %s" % (live or site["scriptName"]), file=out, flush=True)
    return 0


def _wrangler_builds(folder):
    found = builds.find_wrangler(folder)
    return bool(found and found.get("buildCommand"))


def run(repo, config_dir, *, release=None, worker_id=None, via="", title="", link=None, opener=urllib.request.urlopen, out=None,
        sleep=time.sleep, clock=time.monotonic):
    out = out or sys.stdout
    link = link or cloudflare_link.Link(config_dir)
    account = link.account()
    if not account:
        raise cloudflare_link.NotConnected()
    if release:
        return handover.execute(repo, link, release, opener, out)
    if any(path == repo for path, _ in handover.releases(config_dir)):
        raise cloudflare_link.CloudflareError("This site requires its reviewed procedure.")
    # Read again rather than trust the last scan: a site may have started, or
    # stopped, building from GitHub since.
    builds.clear_caches()
    record = cloudflare_sites.discover(repo, account["id"], link.token(), opener=opener, clock=clock)
    if not record:
        print("%s has no site for this project any more." % account["name"], file=out, flush=True)
        return 1
    if worker_id and handover.worker_id(record["cloudflare"]) != worker_id:
        raise cloudflare_link.CloudflareError("The account, Worker or Git trigger changed. Check Cloudflare status.")
    if cloudflare_sites.builds_itself(record):
        return follow_build(record, repo, link.token, asked=via in deploys.ASKED_VIAS, opener=opener, out=out,
                            sleep=sleep, clock=clock)
    # A site that has just stopped building from GitHub is not Orc's to
    # deploy until its switch is on or the user asks.
    if via not in deploys.ASKED_VIAS and not cloudflare_sites.deploys_after_merge(link.state(), repo):
        print("Deploy after merge is off for %s." % record["cloudflare"]["scriptName"], file=out, flush=True)
        return 1
    if not record.get("wranglerDir"):
        print("This project has no Wrangler configuration for %s." % record["cloudflare"]["scriptName"],
              file=out, flush=True)
        return 1
    return deploy_with_wrangler(record, repo, link.token, title=title, opener=opener, out=out, sleep=sleep, clock=clock)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Deploy or follow one Cloudflare site.")
    parser.add_argument("--release")
    parser.add_argument("--worker-id")
    parser.add_argument("--repo", required=True)
    parser.add_argument("--config-dir", required=True)
    args = parser.parse_args(argv)
    try:
        return run(args.repo, args.config_dir, release=args.release, worker_id=args.worker_id,
                   via=os.environ.get("ORC_DEPLOY_VIA", ""),
                   title=os.environ.get("ORC_DEPLOY_TITLE", ""))
    except builds.ApiError as error:
        print(cloudflare_sites.explain(error), flush=True)
    except (cloudflare_link.CloudflareError, RuntimeError, OSError, subprocess.SubprocessError) as error:
        print(str(error), flush=True)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
