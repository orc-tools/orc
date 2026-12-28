# Plan page: Start choices

Read from `../planning-session.md` only when you need to explain or act on
what the plan page offers. The skill itself never presses these buttons.

The plan page shows the document beside the steps of `## Work`. When the
steps name their repositories, its one Start button (**Start N runs · N PRs**,
or **Queue N runs · N PRs** in Queue mode) opens one run per step at once,
each in its repository with its own PR, and holds a step that waits on
another until that run reaches Ship. Those runs list together under the plan
in the sidebar when they span repositories, and can send each other notes.
Otherwise, until any
step has a run, a plan of several steps asks **One PR** or **Split**, with
One PR picked on every plan it opens, and draws each as the PRs you will
get. **One PR** draws nothing extra: **Start run** (**Queue run** in Queue
mode) builds the whole plan in one run, every step shows that run, and no
step offers Start while it stands. **Split** draws a PR on each step, a step
that waits naming the PR it stacks on: **Start N runs · N PRs** opens one run
per step at once in the plan's project, and holds a step that waits on
another until that run reaches Ship, while each step's own small **Start**,
after its PR, starts just that step's run and PR, built from main and
waiting on no step. A plan of one step offers **Start run**
alone. The arrow on Start opens a menu: **Queue run** waits for the project's
builds, and in Queue mode **Start now** skips the queue. A pick renames the
button, which goes on the next press. Each button says what it opens, with no line under it. That waiting
step then **stacks**: its run
starts from the branch of the step it waits on (from the later step's
branch, with the other's merged in, when it waits on two), brings that
step's new commits in whenever it stops in Build, and brings main in once
that step merges. Its PR targets that step's branch; once that step merges,
the PR's card offers **Point at main**. Cancelling a step stops the step stacked on
it, which then offers Start again, from main. A step still waiting on the
cancelled one holds until that step is restored, started again or skipped.
**Skip** on a waiting step, or on a cancelled one that others wait on, means
no run opens for it: the steps behind it wait on, and build on, what it
waited on instead. **Undo** sits in its place until one of those opens. From
chat, `orc-run skip-step <plan-run-id> --step N` and `unskip-step` do the same. Each step's run at Ship
shows **Merge** on the plan page, held for a stacked step until the step
below it merges. In Queue mode the button reads **Queue run**; under One PR,
and on a plan of one step, a secondary **Start now** beside it starts the
same build at once, beside the queue. Split's runs still queue. Once a step
has a run of its own, a step with no run offers:

- **Start step N** when the plan has several steps — Orc UI forks a child change run through the existing context-fork route
  with `planning/planning.mdx` captured as context. Its prompt names the
  step, and the run builds only that step. The child treats the artifact as
  settled direction and never reopens its decisions. The parent stays open. A
  step with a run shows that run and its state in place of Start, and offers
  Start again only when the run was cancelled. The sidebar lists each change
  run as its own top-level run, not nested under the plan, with its split
  children beneath it. Each change run and its children get a Plan tab in the
  side panel, with the same steps and document, where the next step can
  start. Child planning sessions stay nested and take no step.

Notes the reader left on the plan and never sent go with Start: the
run's prompt lists each one under the plan it builds, after the plan's own
direction, and a note that changes something the plan settled wins. Every
step's run gets the same notes. Sending them first instead has the plan run
revise the plan before anything starts.

The **Builds with** row, between the steps and Start with no label of its
own, chooses what every run Start launches builds on: model, effort, Fast,
permissions, account and Orchestrate. It opens on the plan run's own settings.
