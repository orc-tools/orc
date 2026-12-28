# The drafted review of someone's PR

`pr-review-draft.json` holds the review the user reads, edits and posts:

```json
{"schemaVersion": 1, "round": 1, "pr": "https://github.com/<owner>/<repo>/pull/<n>",
 "author": "tyrell", "authorName": "Tyrell Wellick", "commit": "<reviewed head sha>",
 "purpose": "Stops a customer converting E Coin more than 30 times an hour.",
 "verdict": "Not safe to merge.", "recommended": "REQUEST_CHANGES | COMMENT | APPROVE",
 "suggestedNote": "Couple of things, see comments",
 "comments": [{"id": "limit-reset", "header": "Limit resets on deploy",
   "finding": "Every deploy wipes the count, so the limit starts again.", "fix": "Keep the count in Redis.",
   "proof": {"kind": "ran", "text": "30 conversions, a restart, then 30 more went through."},
   "path": "app/limits/ecoin.rb", "line": 42, "diffHunk": "...", "url": "https://github.com/...",
   "body": "Resets on every deploy. Redis?", "recommended": "keep | drop"}]}
```

`round` is the run's `review.round`. `header` is a sentence-case title; `finding` is one or
two sentences on what is wrong, never the `id`.

- **Answer what the user would ask.** `purpose` is one plain line on what the PR is for, to
  someone who has not read it. `fix` is the smallest change that solves the finding. `proof`
  is how you know: `ran`, with `text` saying what you ran and what came out, or `read` when
  you only read the code, with `text` naming the lines that settle it. Never write `ran` for
  something you did not run. Only the user sees these three; none is posted.
- **Sound like the user typed it.** `suggestedNote` is one short line the user can take ("Looks
  good 👍"), or empty on a clean approve. Never write `note`: the review posts without one
  unless the user adds it. Each `body` is the problem and fix in a sentence or two. Never
  restate the PR, justify the verdict, cite policy, or explain your reasoning. Bad: "I noticed
  the bucket lives in process memory, which means each deploy resets limits." Good: "Resets on
  every deploy. Redis?" Bad: "Looks good. Both log groups already read `logRetention`, so prod
  gets 180 days." Good: "Looks good 👍".
