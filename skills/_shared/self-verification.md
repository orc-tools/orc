# Shared: runtime self-verification

Only when Orc's turn context says Linear conflict checks is on, run [linear-review.md](linear-review.md) alongside the first Build check per commit. After targeted tests pass, prove the change against the real runnable boundary before Ship. Keep Linear findings out of PR text and proof.

## 1. Follow the repository's verification contract first

Before inventing a harness, check for a repo verification contract in
`AGENTS.md`, `CLAUDE.md`, repo docs, or enabled plugin guides via
`orc-app-plugin verification-guides --repo <checkout>`.
Follow how it says to start or reach the app, run its health check before
driving flows, sign in or seed state, drive flows (`orc-agent-browser`, CLI,
HTTP, or MCP), capture proof, and clean up.

Never drive a live service or shared instance: use a disposable fixture.

## 2. Try the change for real

Try the change for real, and say what could not be checked. Use the running
checkout: the browser through `orc-agent-browser`, or the CLI command, HTTP
request or MCP call it changes. For a visible UI change, look at the pictures
you capture (`screenshot.md`) and record `past-corrections` (`ui-craft.md`,
section 6). Then close `orc-agent-browser close <run-id>`
and stop only the fixture or dev processes this run started, keeping saved
proof on disk.

When Orc's Figma hook asks for verification, follow [the Figma check](../orc-figma/SKILL.md) on the final build. Refresh each linked frame and its comments, measure the page, check other uses of changed components and account for every open thread.

Only when `.orc.json` enables `database-review` (`checks.include`), follow
[database-review.md](database-review.md); only when a `.deployment.json`
adapter is configured, inspect its simulation in `orc-check list` (and rerun
`orc-check deployment` after fixture edits). Skip both on unconfigured repos.

## 3. Report each check as you run it

Report every check with `orc-check`; the user watches the list in Chat and
beside the PR at Ship. Commit first, then run each command check through
`orc-check run`, which records pass or fail from its exit code:

```bash
orc-check run tests --run-dir "$RUN_DIR" --label "Targeted tests" -- bin/test --changed --reuse
orc-check start live-flow --run-dir "$RUN_DIR" --label "Sign-in from a new device"
orc-check pass live-flow --run-dir "$RUN_DIR" --detail "Stops at the security-key step"
```

- **What to report:** the checks you ran, up to 20: tests, builds, type checks,
  linters, live flows, and screenshots/WebKit captures
  (`--artifact shots/after/<label>.jpg`). Label split parts "Targeted tests
  2/5" and give WebKit captures `webkit-` ids: each set shows as one row. No
  row for the split command.
- **How:** `run` each command (`--cwd <dir>` elsewhere) as its final pass, never
  raw first and then again, with the repo's reuse flag (`bin/test --reuse`). Do
  a hand check with `start`, then `pass` or `fail`. A lane that does not apply
  gets one line in `pr-body.md`, never a skipped row.
- **Stay honest:** report only what you ran, and a failure as `fail`. No check
  holds Ship. `skip` a check that applies but could not run, with why.
- **Fix what you broke before Ship:** fix any failure your change caused, then
  report the same id again. If a failure is unrelated to your diff or already
  known to fail on main (Orc's `bin/test` says so with `KNOWN MAIN FAILURE`),
  mark it with `orc-check fail <id> --on-main` — do not swap files back to
  `buildBaseCommit` to re-prove unrelated or known failures. Name a test that
  passed on retry (`FLAKY`) in `pr-body.md`; never rerun it.

## 4. Keep proof lightweight in `pr-body.md`

The reported checks are a view, not an attestation: Ship neither reads nor
requires them, and there is **no extra gate**; `ship-template` only pre-fills
`buildProof` from the `orc-check run` checks that passed at the final head.
Carry self-verification results directly into `pr-body.md` via `/orc-docs pr`:

- Turn the flows you tried into short, host-free QA steps in `pr-body.md`. Default Build reads that list and links captures locally via `/orc-docs pr`. Do not publish typed QA steps with `orc-qa-steps publish` during default Build runs.
- Include screenshots or GIFs (`screenshot.md`) for visible UI changes, and
  brief observed outcomes when helpful — never raw log dumps, local worktree
  hosts, or review-status chatter.
- Put any unverified boundary, skipped live flow, or missing capture under
  `### Limitations` after QA with the concrete reason.
