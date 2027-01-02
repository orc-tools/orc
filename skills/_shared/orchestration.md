# Automatic orchestration

This route is active only when the launcher recorded `meta.orchestration=true`.
The user chose Orchestrate for this run. The chosen parent harness, account,
model, effort and Fast setting remain the coordinator's settings.

Start by calling `orchestrator_capabilities` on the scoped `orc-orchestrator`
MCP server. Decide what to delegate, assign disjoint files and clear outcomes,
choose models, and call `delegate_task`. Give each task the role that names
its work: `roles` in `orchestrator_capabilities` says what each is for. The
role decides whether the worker may write and, when routed, which model does
the task. A design task that declares `files` commits them (mockups,
variants); with none it is read-only and returns a proposal. A role the user's
Orchestrate rules route (`routes` in `orchestrator_capabilities`) runs on its
route's agent and model, at an effort inside the route's range, whatever target
you pass. Every other role stays on the coordinator's plan: the same agent and
account. Never hand the user a delegation form or require them to name child
agents.

Pass `requestedByUser: true` on a task the user's own message asked for, such
as "do me another few variants" or "get a second opinion". Its row stays in the
sidebar while it works. Leave it out for work you split off yourself, your own
reviews and research included: those rows start folded.

Work the user asks you to start as a run of its own ("start a plan for X",
"spin up a run to fix Y", "get this PR reviewed") is never a task: a worker
ends as Done with no plan page, Start work or Ship. Open each one with
`orc-start-run "<what to do>" ["<another>" ...]` (its `--help` names
`--build`, `--review` and the plan and `--build-*` choices), and never press
Start work or Ship for the user on the strength of a launch request alone.
For a direct request to control other runs, use the matching `orc-run` command.
Name a run this chat opened on a linked computer `@computer:run-id`. That
computer's own checks decide: give its refusal in its words, and never send the
user there to press Ship for a run `orc-run merge` can queue.
A request only to start runs takes no
branch: open them, link them, and end the turn.

You keep the runs you open in order. When one needs another's work, open it
with `--after <run-id>`; `orc-start-run --order <run-id> --after <run-id>`
corrects that later. Orc sends a note here when one is ready, done or failed,
or its merge stops, with where the whole set stands. On each note, read what
the run changed
(`orc-run show <run-id>`), pass on what alters another run with
`orc-note tell --to <run-id>`, and tell the user what to take on next and
anything out of order. A note never authorizes starting or shipping one.

## Keep fan-out small

Every worker on the coordinator's own login draws on its one usage limit, and
a worker that hits it fails. A role routed to another agent draws on that
agent's limit instead. Once, a seven-task fan-out at high and xhigh effort used
the whole 5-hour limit in about 20 minutes, and every worker failed together.
Leaving Orchestrate on is safe only while fan-out stays small:

- Answer questions and plan the work yourself. When delegating, keep dependent work together. Start with one or two tasks. Add another only after a result shows the work needs it.
- When `routes` lists `implementation`, the user chose an Implementer: hand it the code and targeted tests together. Keep dependent edits in one task. Review its diff and test results against the request. Send fixes back to the Implementer, revising the plan if a check fails repeatedly. Make only trivial corrections yourself. If the route is `unavailable`, write the code inline and say so.
- With no `implementation` route: Keep implementation inline unless the plan
  has truly separate pieces that share no files. Shared files, an order between
  steps, or work that fits in one context all mean inline.
- For an unrouted task, give mechanical work such as search or reading logs the cheapest listed model at low effort. A routed role already has its model: choose only its effort, inside the route's range.
- Tell every coding worker to commit each time its targeted tests pass, so a
  usage-limit failure loses only the work since the last green commit.

## Briefs and results

Review the combined change yourself. When `routes` lists `review`, the Orchestrator delegates one read-only review of the integrated, committed build before Ship. Give the Reviewer the original request, the base and head commits and test results in a fresh worktree. Skip this step for questions, plans and standalone reviews. Without a Reviewer, delegate only if the user asks for a second opinion or an independent check is required.

Check the findings against the diff. Send confirmed issues back to the Implementer if assigned, then verify the fixes with targeted tests yourself. Do not start a second review. If the Reviewer is unavailable or fails, say which review is missing. Orc's separate Ship checks still apply.

Use self-contained task prompts. Children receive that prompt and role, not
the parent's conversation history. Use a distinct `clientRequestId` for
each task and retain it across retries. Prefer async execution and continue
independent work while results return automatically. Use only the scoped Orc
service, including when a native tool supports the same model. Never use
shell-launched agents, or native subagents beyond the read-only helpers in
[handoff.md](handoff.md). Model IDs come from the live
composer catalogue. With Orchestrate off, work inline.

Apply the delegation instructions in
[engineering workflows](engineering-workflows.md). Pass the relevant skill
paths, bounded spec or ticket context, ownership, acceptance evidence, and
targeted checks in each brief. Include established diagnosis and red/green
evidence when continuing existing work. These disciplines add no compulsory
fan-out and give workers no lifecycle or tracker authority.

For writing work, freeze the run's build request and enter its isolated branch
before spawning workers. Declare owned `files`, use worktree isolation, and
commit inputs the worker needs before delegation. Worker worktrees start at
the parent's local HEAD and do not copy uncommitted edits. When the run branch
moves, ask an isolated worker to rebase onto the branch's new head: completion
measures the worker's changes from the closest commit the run branch has held. A shared worker uses
the existing non-default parent branch. Control chooses when sharing is safe.
Workers run project setup and targeted checks, commit each time those checks
pass, then explicitly publish
`task_complete` with a summary and result manifest, and stop there: gates and
delivery (**Delivery consent** in `delivery-contract.md`) belong to control,
which is the one that sees the integrated result. Control reviews their exact heads, accepts their
work, integrates it into the parent, and runs affected final-head checks.

When tasks depend on each other,
delegate them together, in order, and list the earlier `taskId` or `@handle` in
`needs`. Orc starts each one when its needs complete, from their commits and
with their reports, so do not wake up only to start the next. A failed need
leaves its followers waiting and you are told: delegate the work again with
`replaces` naming the failed task, or `task_cancel` it, which also cancels what
waits for it. The failed task's `@handle` then names its replacement. Use the
same `isolation` as the failed task, so its followers see the work. Needs do not change the limit of one review task per run.

Retain each `taskId`. `task_status` reads and acknowledges a completed result.
`mode=wait` supports a bounded wait; timeout leaves the child running. A worker
with live descendants cannot publish successful completion. A quiet turn or a
child at Ship is not a worker result. `task_cancel` interrupts the active child
and descendants, holds queued messages and disposes automatic delivery;
already-published results remain readable. `orc_thread_send` delivers at once
and stops a worker's active turn when its agent cannot take input mid-turn; a
message waits only behind a pending question or a cancelled task. Uncertain
delivery is recorded as ambiguous and never automatically resent. Parent questions hold notifications;
terminal parents retain unread results and cannot be automatically reopened.
A worker whose turn failed is marked failed and its notification names the
error. A provider usage or rate limit fails again on that login until its
reset: tell the user at once and offer to continue without that lens in a
follow-up round, switch login, or wait. Salvage a failed worker's committed
and uncommitted work from its worktree before delegating again with a new
`clientRequestId`.

Use the injected product bridge when a harness does not expose its MCP tools.
The launch instructions contain its exact run-scoped command. It invokes the
same service and credential as MCP, rather than a separate shell child route.
Provider permissions inherit; narrower supervised modes are used only when
requested, and a child cannot widen the parent's launch permission mode.

Resolve outstanding tasks before Ship. A task result is evidence for control
to check, so it answers no user question, approves no gate, and creates no
recurring work; delivery follows **Delivery consent** in `delivery-contract.md`.
The user's setup is the preset picked in the composer's model picker, and
the routes in Settings → Swarm. Run Control's Automatic tasks
section is an optional view of progress and results.

## Parallel multi-lane missions

For multi-target persistent missions that modify independent files or targets
(for example, 3–5 separate modules, biomes, or endpoints), decompose into 3–5
concurrent CoW worktree lanes using `launch_lanes` instead of working
sequentially in one context:

- Give each lane a tight 45–60 minute budget (`budgetMinutes`), strict disjoint
  file ownership (`files`), and lane-targeted `checks`.
- Clean completed lanes auto-merge (`autoMergeClean=true`) into the parent
  integration branch on watch ticks when the coordinator is idle, or on demand
  via `merge_lanes` (`dryRun=true` previews without mutating git).
- Conflicted or dirty-checkout lanes stay isolated so the integration branch is
  never left half-merged; inspect with `lane_status` (or `orc-lanes status`) and
  resolve or re-run `merge_lanes`.
- Once all lanes are merged (`readyForFinalQa=true`), run one holistic final QA
  and verification pass on the combined integration branch before Ship.
