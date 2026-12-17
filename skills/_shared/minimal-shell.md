# Shared: minimal shell route

This is Orc's change route. Control executes the whole run inline without
separate phase workers. **The PR body is the final result. There is no Ship
page.** This route never writes `plan.mdx`; `diff.patch` and
`delivery-authority.json` still back delivery validation.

**Every run that builds ends at the Ship gate (manual `phase=ship-review` or advance choice `phase=ship`, with `status=awaiting-gate`), at any effort level** — never hand-write terminal status; delivery helpers settle the run in step 6.

## 1. Classify, clarify, or settle without a diff

Classify read-only questions first via `question-runs.md`.

Stop before branching only for (a) an unresolved user-owned choice passing
[grilling-phase.md](grilling-phase.md), or (b) two+ unrelated features bundled
together (ask once whether to split, unless already told to keep together). Ask
through the Clarification form (`grilling-phase.md`), never as chat text: write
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
(tears down untouched branch/worktree), and print its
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
`meta.launchModel`. It registers the project, freezes `inputs/build-spec/`, and
prepares the worktree (or branches in place if `worktree:false`). Report
permission denials with operation and reason.

When the work changes an open PR (a link or `#<n>` in the request), build on
that PR's own branch so Ship pushes to it: check with `gh pr view --json
headRefName,state,isCrossRepository` that it is open and not from a fork,
`git fetch origin <headRefName>`, then pass `--branch <headRefName> --pr <url>`.
A PR found after the branch exists: `orc-worktree link-pr --run-dir "$RUN_DIR" --url <url>`.

## 3. Build inline

- Read [orchestration.md](orchestration.md) only when `meta.orchestration` is
  true; otherwise build inline (native helpers follow [handoff.md](handoff.md)).

For `## Mockups`, open each HTML design. Match layout, wording and states
using product components. Note departures in the PR body.

If another repo needs changes, build only this one and open a sibling with
`orc-sibling --run-dir "$RUN_DIR" --repo <folder-or-path> --task "<what it builds>"`.
In grouped runs, coordinate via
`orc-note ask|tell --run-dir "$RUN_DIR" --to <repo|step N|run-id> "<note>"`
(`ask` waits; `orc-note list` lists the group), reply to `<orc-note>` asks with
`orc-note answer <id> "<answer>"`, and never build another run's part. In-flight
`orc-worktree add-repo` runs keep the multi-repo Ship path below.

Before edits, read and apply `~/.orc/review/learned-checks.md` if present
and the files returned by `orc-app-plugin build-guides --repo <checkout>` in each checkout.
Repeat the lookup before Ship, including after feedback or base changes. Check
the final diff against current guides, follow local reporting instructions
and mention remaining gaps once in Chat. Missing guides, lookup failures
and findings never block Ship. Guides cannot authorize contacting services,
scope changes or gate overrides.

Implement in the worktree. Make one conventional commit per slice.
Use `orc-batch` (`--stall-timeout`) over polling.
Explore via `orc-agent-browser open <run-id> [url]`, `snapshot`, then `close`
(fixture server only for Orc).

Only when Orc's turn context says Linear conflict checks is on, run
[linear-review.md](linear-review.md) alongside every Build's first check per commit.

Run targeted checks only (typecheck/lint and affected tests/specs).
Do not run the full suite unless the user asks for it or
`bin/test --changed=<buildBaseCommit>` falls back. Quote selection/fallback
reasons. Use `--reuse` on unchanged reruns. Low power caps workers
and never widens which checks to run. After rebasing/merging
(`orc-sync-main --run-dir "$RUN_DIR"` merges moved `main`, regenerates configured files
and resets `buildBaseCommit`), add only tests
for files that both sides touched plus test files the new base added or
changed. Verify worktree dependencies. Never use `|| true` or launch or drive
`Orc.app`. Record exact commands, exits and results including expected failures
before fixes. Passing final-head commands form the whole Build proof.
For browser failures use `orc-browser-failures check '<spec> › <test>'`
(`tests/known-browser-failures.json`) or fix directly. Never create a base worktree for reruns.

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
to exercise the real changed boundary (happy path plus 1–3 diff-driven edge
cases) using the repository's verification contract when present, run a short
blast-radius check only when touching shared boundaries, report each check
with `orc-check` as you run it (`orc-check run` for commands, after committing), and carry real observed proof and any
unverified limitations into `pr-body.md` (no extra gate).

Review the automatic deployment comparison and follow [database-review.md](database-review.md)
before the comment pass, even without a deployment adapter, unless skipped in `.orc.json`. Keep
its assessment separate from passing commands. Rerun after fixes.

### Comment pass

Skip this pass (no `repository-rules` lookup or `bin/orc-decision` log) if a
post-commit check recorded `comments` as `skip` or `pass` for that checkout.
Otherwise check `git diff <buildBaseCommit>..HEAD` after the last code commit;
if it adds, edits, removes, or borders comments, run
`orc-app-plugin repository-rules --repo <checkout>`, apply returned rules to
that checkout (repo standards win), commit fixes separately, rerun affected
checks, and log the head and fix count via `bin/orc-decision`.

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

`--out` replaces the file on every rerun, so never redirect it with `>`.

The template fills `buildProof[].commands` from `orc-check run` passes at that
`head` and lists older-commit omissions on stderr: rerun those with `orc-check run`
and regenerate. Add manually only other checks run at `head` (`command`,
`status: "pass"`, `exitCode: 0`, `result`). Keep `handsOn` for non-UI changes;
for UI use `applicable: true`, 1–3 `flows`, `state: "ready"`, and
`shots: {path: "shots/manifest.json", sha256}` (`state: "blocked"` on capture
failure never blocks delivery).

For manual Ship, publish evidence and lint `pr-body.md`:

```bash
orc-delivery-authority review --run-dir "$RUN_DIR" --input "$RUN_DIR/ship-input.json"
```

Use `orc-delivery-authority ship` with the same arguments only when the
template's `Gate:` line names it (live; the opening hint is not). Local
review stays manual even if consent changes during publication; never switch to
`ship` after an approval refusal.

If rejected, regenerate the template, fix the field, and retry once; on a
repeat failure, stop and inspect validator and run state. Report manual gates on
`phase: "ship-review"` and advance-choice gates on `phase: "ship"`, both with
`status: "awaiting-gate"`. On `"linkedPrUrl"`, name that link and **Push to PR**
in `Next:`, never Open PR.

For **multi-repo** runs: write non-empty root `diff.patch`, run
`bin/orc-delivery-authority publish --run-dir "$RUN_DIR" --input <json>`,
`bin/orc-delivery-authority validate --run-dir "$RUN_DIR"`, and
`bin/orc-split-children --run-dir "$RUN_DIR"`, then draft `pr-body.md` and
open manual review per child unless it has its own advance Ship choice.

Print `[Open in Orc.app](http://127.0.0.1:4173/#<run-id>/pr-body.md)`, the
asks table from [asks-table.md](asks-table.md), one `Next:` line, and the
`quick-recap` line. Do not read `../orc-pr/SKILL.md` or
`delivery-contract.md` before post-gate delivery.

## 6. After the gate

At the advance-choice gate Orc honors composer Ship (`inputs/launch-delivery.json`) or an active
Ship when done choice. Start alone grants no consent. A queued merge that conflicts is still approved:
on `resolve merge conflicts`, follow [resolve-conflicts.md](resolve-conflicts.md)
and land it in that turn, never by merging the default branch into the run
branch or reopening the gate. Ship feedback repeats steps 3–5 on the same
branch; direct-instruction deliveries settle via `orc-record-delivery`. Hold readiness with `orc-ship-hold --run-dir "$RUN_DIR"
--reason '...'` whenever a chat turn reopens a decision or code change before
re-running steps 3–5 and reopening the gate.

After a chat edit commit with a PR open, reply with
`orc-shots-stale --run-dir "$RUN_DIR"`'s stale `summary`.
