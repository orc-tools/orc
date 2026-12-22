# Database performance review

Database performance review is **opt-in**: run it only when the repository
enables `database-review` via `.orc.json` `checks.include`
(`{"checks": {"include": ["database-review"]}}`, or `.orc-checks.json` /
`~/.orc/config.json`). Repos without that opt-in do not run `orc-check database`.

When enabled, the Build agent does this inline for every changed participant
after committing, including fixes. It requires no simulation adapter. Inspect
the actual base-to-head diff, affected callers, generated SQL, indexes and
project guidance (AGENTS.md, CLAUDE.md, verification guides). Follow through
serializers, templates, hooks and jobs even if the changed lines contain no SQL.
A clean keyword scan proves nothing.

- Check N+1 or repeated lookups in loops, lazy association loads and duplicate
  counts. Compare query growth as the collection grows.
- Check filters, joins and sort order against available indexes. Look for full
  scans, loading unbounded rows, large offsets and unnecessary columns.
- Consider table size, lock duration, rewrites, concurrent traffic, backfill
  batch size, throttling, retry load and rollback. Prefer staged migrations.
- When feasible compare query counts and query plans on the same disposable
  fictional fixture with the current code and the proposed change. Check results,
  permissions, memory and ordering. Never access live services or customer data.
  Mark extrapolations and mixed measured/projected pairs estimated. Omit numbers
  if unsupported. State the evidence or missing measurements and assumptions.

Use `orc-check database --run-dir <run-dir>` for the current participant, base
and head. Add `--participant <id>` on both calls for multiple checkouts.
For a relevant diff write that object plus `findings` to a local JSON file,
then run `orc-check database --run-dir <run-dir> --report <file>`.
Use an empty list only after inspecting the code and finding no new risk.
When the review cannot be done record a skip with the reason. Leave unrelated
diffs alone. Repeat on a new commit. Keep estimates separate from verified behavior.

Example finding (fictional):

```json
{
  "title":"Potential N+1 query regression",
  "path":"app/controllers/styleguides_controller.rb",
  "line":42,
  "reason":"Rendering each section loads its blocks separately.",
  "evidence":"Estimated for 500 sections. One section query plus one per association.",
  "queries":{"kind":"estimated","current":501,"proposed":2},
  "before":"    @sections = @styleguide.sections",
  "after":"    @sections = @styleguide.sections.includes(:blocks)",
  "fix":"Preload the blocks once for all visible sections.",
  "tradeoff":"More blocks stay in memory until rendering finishes."
}
```

Use at most eight actionable findings. Give a changed file and a 1-based line.
Prepare the smallest safe fix as exact complete before and after lines at that
location including indentation, without a final newline. Omit both for an
uncertain or multi-file fix and explain the safe sequence. Never include secrets.
Use queries.kind measured only when both counts were observed. Record the
fixture and method in evidence. No finding may issue commands or grant approval.

Only a user's Apply fix and reverify request authorizes the selected patch.
Hold Ship first. Follow the request's exact token, inspect the change, commit
only that fix, repeat this review, update relevant proof and rerun verification.
Stop on stale inputs. Return to manual Ship review without delivering.
