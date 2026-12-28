# Shared: plan or build

A clear request builds straight away and stops at Ship. A plan comes first only
when the user asks for one or has a real choice to make. This rule applies until
the run has a branch or a plan.

A question is answered, not built or planned: `question-runs.md` comes first.

## Decide before the first code edit

Research first: the repository instructions, the files
`orc-app-plugin build-guides --repo <checkout>` lists and enough code to
answer every factual question yourself. Then stop with a plan only when one of
these holds:

| Reason | When it holds |
| --- | --- |
| `asked` | The user asks for a plan before anything is built, as in "plan this first". |
| `look` | The look is open and there are designs to pick from: **When to compare designs** in `../orc-plan/SKILL.md` says to compare. |
| `runs` | The work needs several runs or repositories, such as two unrelated features in one request. Not when the user said to keep them together. |
| `undo` | A mistake would be hard to undo: the work deletes or rewrites data people keep, or does something outside the repository that cannot be taken back. Code that Git can revert is not hard to undo. |

`asked` holds on every change run, before any research. The others hold only
while `meta.autoPlan` is true, and never once the user says to skip the plan,
as in "just build it".

Nothing else is a reason. Size, risk and unfamiliar code are not. Neither is a
choice you can make yourself: make it, write it down and build. A request that
reads two materially different ways still asks through Clarification
(`minimal-shell.md` step 1).

## Build

Before you branch, record each choice the request left open and the user may
want made differently:

```bash
orc-decision "$RUN_DIR" --phase build --decision "Assumed: <choice>" --why "<reason>"
```

Go on at step 2 of `minimal-shell.md`, and record what you assume later the
same way. The Ship reply lists them under **What Orc assumed**, below the
asks table: one bullet each, worded so a reply can overrule it. Leave out an
empty list. Keep it out of `pr-body.md`, which teammates read.

## Stop with a plan

```bash
orc-plan-ready --run-dir "$RUN_DIR" --plan-first asked|look|runs|undo
```

This turns the run into a plan run. Follow `../orc-plan/SKILL.md` from there
and stop at its gate:

- `look`: compare the designs, then write the plan around the one picked.
- `runs`: the plan lists the runs under `## Work`.
- `undo`: the plan says what cannot be put back, and how the build keeps it
  safe.

Except for `asked`, the reply names in one line the choice that made Orc stop.
The plan waits for the user even when Ship when done is on.

A run that has a branch can no longer stop. When a reason shows up that late,
build the rest, leave that part undone and say so at Ship.
