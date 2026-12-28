# Shared informational question runs

Classify before setup, dispatch or writes.

## Classification

Only classify as informational when read-only evidence answers the entire request.

Any requested repository, configuration, branch, run-state, document, ticket,
comment, message, deployment, or other external mutation selects the change
pipeline. A mixed information-and-change request also selects the pipeline.
Exception: an Orc setting the request asks to save with `orc-setting`
(such as `orc-setting dev-server` or `orc-setting deploy-command`) stays informational. Save it before
publishing and say what was saved; if it refuses because one is saved, say
what you would change and ask.
Use Clarification for uncertain intent. Source resolution may read
Linear, Sentry, Notion, Git, and repository evidence; defer every side effect
until classification finishes and preserve entry mode for provenance.

Trace line origins with `orc-why FILE:LINE --json`.

## Publication

Publish through `orc-publish-question --run-dir <run-dir> --answer-file
<markdown-file> [--title "<title>"]` (`-` for stdin). That helper is the only sanctioned writer of
terminal question metadata: it writes a complete non-empty `answer.md` via
atomic replace, records `--title` (when given) and the stub's canonical configured launch project in
external relationship authority, strips repository, Build, lifecycle,
relationship, and delivery fields, then atomically sets exactly
`outcome: "question"`, `phase: "done"`, and `status: "complete"`. Never
hand-write those fields into `meta.json`; repair a hand-written run with
`orc-publish-question --run-dir <run-dir> --repair`. Both initial publication
and repair refuse any run carrying lifecycle artifacts.

Publication is idempotent: an interrupted one resumes. Fail closed on
terminal metadata without a valid answer. Unconfigured
launches publish under Other projects.

Pictures and sketches go in the answer per [question-media.md](question-media.md),
never on claude.ai.

When the question asks whether a run, ticket, or plan is done, shape the answer
as the asks table in [asks-table.md](asks-table.md).

When recommending one change you can perform, state its scope and effect, then offer these replies, even alongside manual instructions and in follow-ups. Chat turns each quoted reply into a button. Skip completed work, unresolved choices and dedicated approval gates.

- When asked for one idea: `Say "Do it for me" or "Suggest another idea".` Each request for another idea gets a different one under the same constraints, with both replies again and no changes.
- Otherwise: `Say "Do it for me".`

The terminal stop gives the whole answer in the reply itself: the same content
as `answer.md`, not a summary of it. Do not link `answer.md` or print its
filesystem path. For comparisons or evidence exploration where local UI helps,
pass `--ui-file <spec.json>` per [interactive-answers.md](interactive-answers.md)
and optionally append
`[Open the interactive view](http://127.0.0.1:4173/#<run-id>/answer.md)` after
the full reply.

Do not create project config, branches, worktrees, Plan/Build/Verify/Ship
artifacts, dispatches, gates, delivery state, or external writes beyond the
ownership record above. Separate verified facts from inference and state
evidence limits.

## Terminal invariants

Question runs contain `answer.md`, optional `answer.ui.json` (`--ui-file`),
optional `diagram.md` (`orc-publish-diagram`), optional `media/` (`--media`),
and source/title/session/model
metadata only — never `lifecycleVersion`, repository/branch/worktree fields,
Plan/Build/Verify/Ship artifacts, `phaseDispatch`, `decisions.*`, or delivery
state. A hook-created empty legacy `grilling.mdx` stub may remain; non-empty
bytes make the run invalid. Context-child lineage lives only in external
relationship authority beneath `~/.orc`. When `outcome` is present, it must be
`"question"`; readers validate invariants without normalizing corrupt state.

For `--answer-follow-up` turns on an answered or merged run, or `--update`
corrections to a saved answer, read [question-follow-up.md](question-follow-up.md).
