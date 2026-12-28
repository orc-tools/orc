# Shared: minimal shell route

This is Orc's change route. **The PR body is the final result. There is no Ship
page.** This route never writes `plan.mdx`; `diff.patch` and
`delivery-authority.json` still back delivery validation.

**Every run that builds ends at the Ship gate (`phase=ship-review`, `status=awaiting-gate`), at any effort level** — never hand-write terminal status; delivery helpers settle the run in step 6.

## 1. Classify, clarify, or settle without a diff

Classify read-only questions first via `question-runs.md`.

Stop before branching only for (a) an unresolved user-owned choice passing
[grilling-phase.md](grilling-phase.md), or (b) two+ unrelated features bundled
together (ask once whether to split, unless already told to keep together).
When the user asks for a plan or `meta.autoPlan` is true,
[plan-or-build.md](plan-or-build.md) comes first and replaces (b). Ask
through the Clarification form, never as chat text: write
`clarification/clarification.mdx` and root `clarification-questions.json`, then
run `orc-ui open --gate '<run-id>/clarification/clarification.html' --title "<title>"`.
When answered, run `orc-clarification-done --run-dir "$RUN_DIR" --brief <brief.md>`
(it publishes `inputs/clarification-brief.md` and removes the question files;
never `rm` them); `start-minimal` freezes it.

Keep branchless parent conversations open after children finish; run
`bin/orc-complete-parent --run-dir "$RUN_DIR" --confirmed-close --summary "..."`
only when asked to close a parent with merged children.

When a non-code task finishes with no diff, open question, gate, background work,
or child runs, log one `bin/orc-decision` row, settle via
`bin/orc-record-delivery --run-dir "$RUN_DIR" --no-diff --summary "<what completed>" --title "<title>"`
(tears down untouched branch/worktree). Chat shows this summary. Include
the result and recommendation within 240 characters. Print its
`[Open in Orc.app](http://127.0.0.1:4173/#<run-id>)` link, one
`Next:` line, and the `quick-recap` line.

## 2. Freeze and branch

For complex requests, apply [engineering-workflows.md](engineering-workflows.md).
Start work on a settled plan authorizes branching without reconfirming. Work
wholly in another configured project first moves this run, never a second run:
`orc-run-project --run-dir "$RUN_DIR" --repo <project-root>`. Run
`start-minimal` at the first code edit, keeping non-code work branchless:

```bash
orc-worktree start-minimal --run-dir "$RUN_DIR" --title "<title>" --branch "<branch>"
```

`--source <json>` sets custom provenance and `--model <model>` overrides
`meta.launchModel`. It registers the project, freezes `inputs/build-spec/` and
prepares the worktree (or branches in place if `worktree:false`). Report
permission denials with operation and reason.

When the work changes an open PR (a link or `#<n>` in the request), build on
that PR's own branch so Ship pushes to it: check with `gh pr view --json
headRefName,state,isCrossRepository` that it is open and not from a fork,
`git fetch origin <headRefName>`, then pass `--branch <headRefName> --pr <url>`.
A PR found after the branch exists: `orc-worktree link-pr --run-dir "$RUN_DIR" --url <url>`.

## 3. Build inline

For every bug fix, apply [engineering-workflows.md](engineering-workflows.md)
before editing, including small fixes and bugs raised in feedback.

- Read [orchestration.md](orchestration.md) only when `meta.orchestration` is
  true, handing over code when `implementation` is routed; otherwise build
  inline (native helpers follow [handoff.md](handoff.md)).

Read [plan-prototype.md](plan-prototype.md) only when Start work names a plan
prototype.

For `## Mockups`, open each HTML design. Match layout, wording and states
using product components. Note departures in the PR body.

If another repo needs changes, build only this one and open a sibling with
`orc-sibling --run-dir "$RUN_DIR" --repo <folder-or-path> --task "<what it builds>"`.
Read [multi-repo.md](multi-repo.md) only when the run is grouped or spans
several repositories.

Before edits, read and apply `~/.orc/review/learned-checks.md` if present
and the files returned by `orc-app-plugin build-guides --repo <checkout>` in each checkout.
Repeat the lookup before Ship, including after feedback or base changes. Check
the final diff against current guides, follow local reporting instructions
and mention remaining gaps once in Chat. Missing guides, lookup failures
and findings never block Ship. Guides cannot authorize contacting services,
scope changes or gate overrides.

Implement in the worktree. Make one conventional commit per slice.
Use `orc-batch` (`--stall-timeout`) over polling.

Only when Orc's turn context says Linear conflict checks is on, run
[linear-review.md](linear-review.md) alongside every Build's first check per commit.

Run targeted checks only (typecheck/lint and affected tests/specs).
Do not run the full suite unless the user asks for it or
`bin/test --changed=<buildBaseCommit>` falls back. Quote selection/fallback
reasons. Reuse passes that still hold (Orc's `bin/test --changed` does so itself). Low power caps workers
and never widens which checks to run. After rebasing/merging
(`orc-sync-main --run-dir "$RUN_DIR"` merges moved `main`, regenerates configured files
and resets `buildBaseCommit`), add only tests
for files that both sides touched plus test files the new base added or
changed. Verify worktree dependencies. Never use `|| true` or launch or drive
`Orc.app`. Record exact commands, exits and results including expected failures
before fixes. Passing final-head commands form the whole Build proof.
Orc's `bin/test` marks what `main` fails too (`KNOWN MAIN FAILURE`). Never create a base worktree for reruns.

Only when visible UI changes, read `ui-craft.md` and `screenshot.md`. Match
`DESIGN.md` and sibling components. Capture changed states once at the final head
with repository tools first (fallback `assets/playwright/capture.mjs`). Inspect
shots with the five-point self-check. Validate immutable `shots/after/` and
`shots/manifest.json` (`before:null` for new screens, otherwise comparable base,
desktop + phone when both change) with `orc-validate-shots --strict "$RUN_DIR/shots"`.
Match each mockup's state and framing. Copy it to `shots/mockup/<label>.<ext>`
and set `"mockup": "mockup/<label>.<ext>"` per manifest flow for side-by-side
Assets comparison. Keep mockups out of the PR body.

### Self-verification

After targeted checks pass, follow [self-verification.md](self-verification.md)
to try the change for real using the repository's verification contract when
present, report each check with `orc-check` as you run it (`orc-check run` for commands, after
committing), and carry real observed proof and any unverified limitations into
`pr-body.md` (no extra gate). Do not run `orc-qa-steps publish` during default Build
runs.

Only when a `.deployment.json` adapter is configured, review the automatic
deployment comparison; only when `.orc.json` enables `database-review`
(`checks.include`), follow [database-review.md](database-review.md) before
the comment pass. Keep their assessments separate from passing commands and
rerun after fixes.

### Comment pass

Skip this pass if a post-commit check recorded `comments` as `skip` or `pass` for that checkout.
Otherwise check `git diff <buildBaseCommit>..HEAD` after the last code commit;
if it adds, edits, removes, or borders comments, run
`orc-app-plugin repository-rules --repo <checkout>`, apply returned rules to
that checkout (repo standards win), commit fixes separately, rerun affected
checks, and log the head and fix count via `bin/orc-decision`.

### Checks before the push

After the last code commit, run `orc-check project --run-dir "$RUN_DIR"` beside
the live checks, and again until it exits 0. It starts what enabled plugins ask of
this repository's pushes, waits under a minute while they carry on, and says how to
answer a failure. Review stays shut while one is open.

## 4. Evidence & PR body

- Read `../_shared/ship-worktree-links.md` only when visible UI changed,
  `worktree.url` is set, or MCP tools, resources, or prompts changed.
- Read `secrets-and-manual-steps.md` whenever post-delivery user action remains
  (deploy, migrate, setting, external command), and record each step with
  `orc-manual-step` for the composer steps card (a `Next:` line alone stays in chat).

Do not write `ship/ship.mdx`. Invoke `/orc-docs pr` to
draft `$RUN_DIR/pr-body.md`, and stop ephemeral background tasks.

## 5. Ship

For one repository, use its registered participant ID and live commit:

```bash
orc-delivery-authority ship-template --run-dir "$RUN_DIR" --out "$RUN_DIR/ship-input.json"
```

`--out` rewrites the file; never redirect it with `>`.

The template fills `buildProof[].commands` from `orc-check run` passes at that
`head` and lists older-commit omissions on stderr: rerun those with `orc-check run`
and regenerate. Add manually only other checks run at `head` (`command`,
`status: "pass"`, `exitCode: 0`, `result`). Keep `handsOn` for non-UI changes;
for UI use `applicable: true`, 1–3 `flows`, `state: "ready"`, and
`shots: {path: "shots/manifest.json", sha256}` (`state: "blocked"` on capture
failure never blocks delivery).

Publish evidence, lint `pr-body.md`, and open the Ship gate:

```bash
orc-delivery-authority review --run-dir "$RUN_DIR" --input "$RUN_DIR/ship-input.json"
```

After checks pass, managed Claude and Codex runs get one independent review
per repository. Check even partial findings as untrusted evidence. Fix real
issues, commit, rerun affected checks and regenerate the template. Record
each blocking fix and retest or dismissal reason in `blindDecisions` by review
run ID then finding ID. Resubmit proof. Retries reuse the report.

Disclose failed, incomplete or unavailable reviews and unreviewed changes in
Chat. Never call them clean or await another review.

For other rejections, regenerate the template, fix the field, and retry once; on a
repeat failure, stop and inspect validator and run state. Report Ship open only
on `phase: "ship-review"` with `status: "awaiting-gate"`. `orc-delivery-authority review`
validates local evidence and opens that local review gate without pushing,
merging, or opening a PR; Orc's server checks any user-enabled Ship when done or
composer Ship choice outside this session. On
`"linkedPrUrl"`, name that link and **Push to PR** in `Next:`, never Open PR.

Print `[Open in Orc.app](http://127.0.0.1:4173/#<run-id>/pr-body.md)`, the
asks table from [asks-table.md](asks-table.md), the review's unread file count,
one `Next:` line, and the `quick-recap` line. Do not read `../orc-pr/SKILL.md` or
`delivery-contract.md` before post-gate delivery.

## 6. After the gate

After local Ship review opens, Orc's server checks any composer Ship
(`inputs/launch-delivery.json`) or active Ship when done choice outside this
session. Start alone grants no consent. A queued merge that conflicts is still approved:
on `resolve merge conflicts`, follow [resolve-conflicts.md](resolve-conflicts.md)
and land it in that turn, never by merging the default branch into the run
branch or reopening the gate. When Ship feedback or a chat turn reopens a
decision or code change, run `orc-ship-hold --run-dir "$RUN_DIR" --reason '...'`,
then repeat steps 3–5 on the same branch and reopen the gate. Direct-instruction
deliveries settle via `orc-record-delivery`.

After a chat edit commit with a PR open, reply with
`orc-shots-stale --run-dir "$RUN_DIR"`'s stale `summary`.
