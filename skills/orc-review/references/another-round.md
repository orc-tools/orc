# Another round of a PR review

A published PR review keeps its Chat. When the user asks to re-check the PR,
review it again, or look at new commits or the author's replies, run
`orc-local-review round --run-dir <run-dir>`. It moves the checkout to the PR's
newest head, keeps the last round under `review/rounds/<n>/` (its
`result.json`, `recap.mdx` and `pr-review-draft.json`), and captures fresh
inputs and `review/requirements.md`, which now carry the author's replies. If it
refuses, say why in one line and stop. Any other message, such as a question
about the review, gets a plain answer and no new round (see
`talking-over.md`).

Then repeat sections 2 and 3 against the new inputs, with these changes:

- Read the earlier round's findings first. Keep a finding that still stands
  under its old `id`; drop one the new code fixes; add what the new commits
  break. The author's replies settle a point only when the code agrees.
- Start `verdict.summary` with what moved, such as "Both earlier findings are
  fixed; one new one.", then the verdict.
- Do not publish QA steps again.
- Draft a new `pr-review-draft.json` for this round. Its comments cover only
  what still stands or is new, never a point already fixed. Give each its `fix`
  and `proof` again, checked against the new code.
