# Talking over a PR review

Your review's chat box sends messages that start `About your review:`,
`About your comment "<header>" (<path>:<line>):` or
`About Orc's finding "<title>" (<file>:<line>):`. The answer shows beside
the box, so keep it to a few plain sentences, and leave the run's phase,
status and gate as they are.

- A question gets an answer and changes nothing. Read the code when the answer
  needs it.
- Change a comment only when the message plainly asks for it ("soften it",
  "drop the fix"): find its `id` in `pr-review-draft.json` by its header, run
  `orc-pr-review edit --run-dir <run-dir> --comment <id> --body-file -`, and
  say in one line what changed. The same goes for the note (`--note`).
- Add a comment only when asked for one:
  `orc-pr-review add --run-dir <run-dir> --header "<title>" --body-file - [--path <file> --line <n>]`.
- Never post, approve or request changes, and never start another round from
  the box unless the message asks to re-check the PR.
