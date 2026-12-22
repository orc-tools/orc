# Shared: grouped and multi-repository runs

Read this only when the run is grouped (siblings, plan steps) or spans several
repositories.

## Coordinate a group

In grouped runs, coordinate via
`orc-note ask|tell --run-dir "$RUN_DIR" --to <repo|step N|run-id> "<note>"`
(`ask` waits; `orc-note list` lists the group), reply to `<orc-note>` asks with
`orc-note answer <id> "<answer>"`, and never build another run's part. In-flight
`orc-worktree add-repo` runs keep the multi-repo Ship path below.

## Ship a multi-repo run

In place of the single-repository template and review in `minimal-shell.md`
step 5: write non-empty root `diff.patch`, run
`bin/orc-delivery-authority publish --run-dir "$RUN_DIR" --input <json>`,
`bin/orc-delivery-authority validate --run-dir "$RUN_DIR"`, and
`bin/orc-split-children --run-dir "$RUN_DIR"`, then draft `pr-body.md` and
open the Ship gate per child.
