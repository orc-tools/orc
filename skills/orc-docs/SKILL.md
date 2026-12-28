---
name: orc-docs
description: >
  Draft pr-body.md (default before PR) or an opt-in private Notion/tech doc,
  including "draft me a
  Notion doc for this" or /orc-docs [pr|notion|both|techdoc].
---

# /orc-docs — PR body and docs writer

Apply `../_shared/plain-language.md`. On `route: "minimal-shell"`, draft
`pr-body.md` from `delivery-authority.json`, `shots/manifest.json`,
`diff.patch`, and `inputs/build-spec/source.json` (otherwise `plan.mdx`,
`build-summary.md`, and reports). Control drafts inline when Orchestrate is off
(or uses a bounded read-only Orc task per `../_shared/handoff.md`); never spawn
a native drafting agent or new phase lease.

## Which outputs to write

PR body generation is mandatory before opening a PR (generation does not authorize opening one). For grouped multi-repo delivery, write one
`delivery/<group-id>/pr-body.md` per group from only that repo's evidence and
template.

- **In-flow (`/orc-docs pr`):** write `pr-body.md` and link screenshots. Never prompt or touch Notion.
- **Standalone (`/orc-docs`):** adopt the run (`phase=docs,status=running` when
  no arg), write `pr-body.md`, and offer Notion only when invoked bare (`Skip
  (Recommended)` default, printing the run link first).
- **Notion / Tech doc (`notion|both|techdoc` or chat request):** A chat request
  authorizes a private draft. On a plan's Share menu, the exporter chooses the audience.
  A run at a gate must never change its `phase` or `status`. Read
  [references/notion-and-techdoc.md](references/notion-and-techdoc.md) (including
  **plan doc** — a completed planning session, never the feature or spike
     shape, plus recorded `docs` worker leases) and follow it.

## Preserve the PR template

Check `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE.md`,
and `.github/PULL_REQUEST_TEMPLATE/` (case-insensitive). Preserve headings,
order, helper links, intro tips and checklist items verbatim. Invent none.
Tick satisfied items and **Claude** under *AI contribution* when present.

## Draft one description for Orc and GitHub

Read each group's instructions using its own body and checkout.

```bash
orc-pr-body-lint <run-dir>/pr-body.md --repo <checkout> --print-instructions
```

Respect saved instructions (Settings → Projects → Delivery) and user edits.
Where possible, explain who benefits, what changed and why in everyday words.
Follow with pictures, `### How to try it` (actions and expected results or the
printed code review line), visible limitations, checks and essential technical
notes. Omit AI footers.

Fix lint errors. Trim warnings unless the user asked for more, then note the
trade-off briefly. Length never blocks Ship.

```bash
orc-pr-body-lint <run-dir>/pr-body.md --repo <checkout>
```

Add `--shots <run-dir>/shots/manifest.json` when captures exist. Never hand-author
`pr-body.md` outside `/orc-docs pr`; drafts go in `scratch/`.

QA opens each step beside its `worktree.relevantLinks` page. Use short, host-free steps from self-verification (`../_shared/self-verification.md`). Include observed outcomes and edge cases without logs. Do not publish typed QA steps (`orc-qa-steps publish`) during default Build runs. Reserve [typed steps](../_shared/qa-steps.md) for PR QA, reviews or explicit requests.

## Review evidence

Never add review status chatter (e.g. `"Self-review complete (inline)"`);
`orc-pr-body-lint` rejects it. Put concrete limitations (an unverified runtime
boundary, skipped live flow, or missing screenshot) beside the affected check
or under `### Limitations` after the steps, alongside any `reviewEvidence.deferred`
entries and high or medium `reviewEvidence.closedByControl` entries with
`status: dismissed` (by id and reason).

## Screenshots

When captures exist, turn `$RUN_DIR/shots/manifest.json` into a **Screenshots** table. Rebuild the manifest only for unindexed `shots/{before,after}/*.{jpg,jpeg,png,gif}`, excluding `test-results/`. Use absolute Markdown paths for `gh pr create --attach`, `—` for `before: null`, `_New_` for `new: true`.

```markdown
| flow | before | after |
|------|--------|-------|
| tab reorder | ![before](/Users/me/.orc/runs/<id>/shots/before/tab-reorder.jpg) | ![after](/Users/me/.orc/runs/<id>/shots/after/tab-reorder.jpg) |
```

Include only `before` and `after`. Never put a mockup in the PR body. Mockups stay in **Assets**. Never use `<img>`, link local recaps or commit media.

Attachment preflight belongs to delivery. `orc-pr` checks the installed `gh` version and omits screenshots on older versions; do not read `../orc-pr/SKILL.md` here.

For Build captures, once `pr-body.md` and pages are final, run `orc-qa-steps list --run-dir "$RUN_DIR"`. Link screenshots to the steps they show using listed values. Never guess from order or shared URLs. Recheck after edits.

```bash
orc-qa-steps link --run-dir "$RUN_DIR" --step <id> --hash <hash> --label '<exact label>'
```

## Preview

Run `orc-ui start` and print `http://127.0.0.1:4173/#<run-id>/pr-body.md`
without auto-opening a browser. When Orchestrate is on, include the repo PR
template and the active writing instructions verbatim in the read-only drafting brief, then run the
finalize pass yourself.
