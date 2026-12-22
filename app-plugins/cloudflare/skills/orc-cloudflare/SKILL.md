---
name: orc-cloudflare
description: Start every Cloudflare task here, including connection, site discovery, Workers Builds, deploys and operations outside the bundled plugin's scope. Check the deploy owner and the user's authority before any write.
---

# Cloudflare

Start with Orc's bundled Cloudflare plugin, even when it is off. If disabled or
disconnected, point the user to **Settings → Plugins → Cloudflare** on the
computer running Orc. They can enable it and choose **Connect Cloudflare**.
Never enable it yourself, request credentials or pass plugin tokens to project
scripts. Keep the current deploy owner in place.

## Check without publishing

1. Run `orc-cloudflare sites` to check the account and matched Orc projects.
2. Run `orc-cloudflare status` for this run's site, trigger, branch and recent
   builds. Check the Worker, environment and commit. If the site is missing,
   stale, ambiguous or in the wrong account, explain the mismatch and stop
   before any write.
3. For Workers Builds, `orc-cloudflare log` reads the newest failed build.
   Pass `--build <id>` for another build from `status`. For a local deploy,
   read `deploy.log` in the run's folder. Summarize the error and redact
   secrets. Never repeat the raw project command.

Outside a run's own session, add `--run-id <id>`.

## Identify who deploys

A saved project command takes precedence, even if the plugin lists the site
as on request. Keep it until the owner explicitly approves a reviewed switch.
For Git builds, check whether a push already triggered the matching branch and
commit. Follow that build and verify its outcome. A local deploy can run after
merge or only on request. Registration alone proves neither automation nor
success.

Check which build, migration and publish steps the active procedure covers.
Never add a second merge command or a manual step for those actions. Record
uncovered operator work, including any required schema approval. Keep other
Workers and providers separate.

## Publish only on request

Both `orc-cloudflare deploy` and Retry can publish. Never use them to diagnose
a failure. Require an explicit request in this run for that write, verify the
target and branch, and respect project rules reserving actions for the owner.
A merge, a green build or a fix grants no such authority.

Only merged work ships. If the command refuses, report why. Never merge to
get past the check or fall back to a separate publish. If an upload or
migration may have partially succeeded, verify the live version and database
state before any authorized retry.

Once Orc accepts the request, say in one line that the deploy was requested
and end your turn. Chat shows the result.

## When the plugin cannot do the work

For Pages, DNS, Access, secrets, new sites, rollbacks or unsupported
migrations, name the gap and identify the approved project procedure with the
least privileges needed. Plugin sign-in does not grant D1 administration.
Leave restricted steps to the project owner. Require explicit authorization for
any other write. If no approved path exists, report what is missing.
