# Engineering workflows within Orc

Use this guidance inside the route that already owns the work. Control stays
inline on the minimal-shell route.

The original request, frozen source or Plan, and any admitted Ship feedback
remain the authority. Supporting analysis cannot expand scope, replace the
original source in a freeze payload, or rewrite `inputs/build-spec/`.
Reuse settled answers. Route a genuine unresolved user-owned choice through
the existing control contract; workers return the missing context to control.

## Source synthesis

Before implementation, when requirements are scattered, the request contains
several behaviors or material trade-offs, or the outcome needs a concrete
acceptance contract, synthesize the supplied source and repository evidence
into the intended outcome, scope, constraints, and observable acceptance. A
clear, bounded edit needs no separate notes.

On minimal-shell, control may retain useful supporting notes at
`$RUN_DIR/inputs/work-spec.md`. Create none for trivial work. Supporting notes
are optional inputs, never `plan.mdx`, approval artifacts, or replacements for
the frozen request. New evidence can refine these notes while the frozen source
remains unchanged.

## Follow a bug to its other callers and implementations

Apply this to each bug in scope, including projects that ship by PR.
Keep diagnostic changes within the assigned worktree and scope.

1. Reproduce the report before editing. Record the trigger, expected behaviour
   and actual result. Trace the failing operation back to the assumption it
   breaks. Test competing causes by varying one condition. Keep a working
   case as a control. If blocked, state what the trace establishes and what
   remains unverified.
2. Search the checkout by cause. Follow the shared owner through callers,
   wrappers, readers and writers. Also look for copies and independent paths
   under other names. Run `orc-related --via 'symbolOrKey' --near 'operation' 'condition'`
   with literals from the failing path. Repeat either flag for alternatives.
   It lists tracked text locations for each literal after `--via` or a pair
   within 20 lines. Follow `nextOffset` with `--offset`. Refine broad terms
   and use references or local search for gaps, including untracked work.
   Use `--include-generated` if generated files matter.
   For clipping, check positioning and overflow across dropdowns, popovers,
   tooltips and other floating controls. For lost drafts, trace who owns,
   saves, restores and clears state across navigation and late responses.
3. Account for every plausible path. Group identical routes to one operation,
   split different guards or lifetimes, and replay the trigger on each
   distinct path. A match alone proves nothing. Record each as reproduced,
   unaffected (why), or unverified (what blocked it) in the existing notes.
   Leave unverified or unrelated candidates unchanged.
   Stop after a focused search for an isolated cause. Widen only along
   evidence of the same failure, especially for data loss.
4. Fix the report and all confirmed equivalents within scope. Prefer one
   repair at the shared boundary when the contracts agree. Keep unrelated
   cleanup out. Respect narrower user limits and worker file ownership.
   Rerun the failing cases and the control, covering the common rule and
   distinct paths with targeted regression tests where useful.
5. Workers return evidence to control. In `pr-body.md`, control groups fixes
   by cause. Separate the report from each
   additional affected action, its before/after evidence and any gaps.
   Count a failing action once, even with many matches. For an isolated
   fix, one line on what else was checked is enough.

## During implementation

Keep Orc's test exclusions. Do not add tests for reversible, low-impact edits
or tests that mirror implementation. When no meaningful test seam exists,
record the limitation and use the relevant existing checks or hands-on proof.
Always run required verification. Preserve the active route's targeted-check
policy, changed-UI capture, final-head validation, and delivery rules; do not
broaden Build into a full-suite pass.

Retain exact diagnostic and test commands, exit codes, and observed results in
the existing proof notes or bounded worker return. Standalone Build uses its
`build-progress.md` ledger; minimal-shell keeps these in its step-3 command
notes for the PR body. Final required checks must pass at the returned head.
Only passing final-head commands enter published `buildProof`; expected failing
repros stay as development evidence and never become successful delivery proof.

## Delegation

When the owning run has Orchestrate enabled, use only the scoped Orc service
under [handoff](handoff.md). With it off, perform the same work inline. Either
way, its read-only helpers may do cheap-to-check reading. Include the relevant skill paths and applicable discipline in each bounded
brief. Supply the needed spec or slice excerpt, source provenance, owned
files, blockers, acceptance evidence, and targeted check commands. Carry
settled diagnosis and test observations forward so a child can continue
without repeating investigation. Pin supplied inputs where the worker
contract requires it.

Workers apply the guidance relevant to their assignment. They consume the
supplied brief, write only declared outputs, and return evidence to the parent.
They never take lifecycle control, change frozen source,
ask a new approval question, or create or update tracker issues. Control owns
integration, final-head proof, metadata, gates, and delivery. A spec or ticket
does not itself authorize repository changes or external writes.
