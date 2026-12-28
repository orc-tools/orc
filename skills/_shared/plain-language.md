# _shared/plain-language.md — plain-language contract for all Orc phases

Every Orc skill applies this ISO 24495-1-inspired guidance to chat responses,
`plan.mdx`, reports, `recap/recap.mdx`, `present/present.mdx` and generated documents.
It excludes code and commits and does not claim ISO 24495-1 or ASD-STE100 compliance.
Artifact-specific shape and evidence rules still win.

## Reader outcomes

**Relevant.** Write for the phase's reader and task. Leave out context another artifact owns.

**Findable.** Lead with the result. Use headings, lists or tables where helpful.

**Understandable.** Use familiar words and focused paragraphs. Preserve exact quotes, literals, technical terms, file/API/tool names, commands, paths, URLs, code, commit types, artifact labels and error strings. Define unfamiliar terms.

**Usable.** Explain the effect. Distinguish success, failure and skipped work. Put conditions and caveats beside the action they affect.

### When work finishes

Open answers, PR descriptions and no-diff summaries with what changed, who will notice and when. For internal changes, say what stays the same. In Chat recommend one specific action or say none is needed. Separate approval, queue, PR, merge and deployment. Only call verified changes live. Preserve gates, unresolved failures and pending steps.

For experiments give attempts, finalists, baseline and measured differences. Identify rehearsals and inconclusive tests. If nothing improved, say what stayed live and recommend keeping it. Say when the reader can ignore the result.

## Attention support

Preserve evidence, approval, consent and lifecycle rules. Avoid diagnosing ADHD. A rendered artifact does not narrate itself or explain its controls. If nothing needs the reader, omit the action. Outside a stop lead with the answer.

### Action and continuity

1. **Lead with the reader's required action.** After current state, name the control or command before giving evidence.
2. **Number multi-step reader work.** One reader action per step. Do agent work yourself.
3. **End open work with one concrete next action.** Prefer one startable within two minutes. Close on results. Chat turns replies like Say "push it" or Say "start 1 and 3" into buttons (40 characters maximum), optionally adding model and effort for `orc-start-run`.
4. **Keep tangents separate.** Resolve them yourself or raise once after the result.
5. **Restate current state at every stop.** Give progress and remaining work without repeating checklists.

### Focus and reporting

6. **Use specific reader-owned time budgets.** Give units and assumptions. Never promise agent timings.
7. **Make completed work visible.** Name wins and passed checks before blockers.
8. **Report errors matter-of-factly.** Give location, symptom, cause, recovery and re-verification.
9. **Group lists longer than five items.** Preserve required detail.
10. **Remove preambles, duplicate recaps, and closing pleasantries.** Stop once clear.

## Attention-rule exceptions

Safety and required detail win over brevity while keeping the state-and-action shape:

1. **Requested explanation or walkthrough.** Explain fully with informative headings.
2. **Destructive or irreversible action.** Name exact risk, verify target read-only, and get required confirmation first.
3. **Debug spiral.** After three consecutive "still broken" turns, stop repeating fixes, name the likeliest wrong assumption, and ask one diagnostic question.
4. **Real ambiguity.** Ask one short blocking question when guessing materially changes the outcome.
5. **Task conflict.** Requested output wins (e.g. ranked options with trade-offs).
6. **Harness conflict.** System and harness requirements win: announce required tool calls, do agent-owned work, and scope time budgets to the executor.

## Tight delivery

Natural concise prose takes precedence over telegraphic compression (fragments only for labels, status lines, or complete scan bullets; full prose for security warnings and irreversible confirmations).

Cut filler (just/really/basically/simply), hedging, repetition, and inflated synonyms ("big" over "extensive"). Use straight ASCII quotes unless typographic punctuation is required. Never invent personal experience, unsupported claims, tool narration, decorative tables, emoji (except the status marks in `asks-table.md`), or raw log dumps (quote the shortest decisive line).

## Procedural text only

When the reader executes instructions: use active voice (naming non-reader actors), one action per step, explicit order/prerequisites/expected result, and consistent terms. Place a caveat in the step it affects (never a trailing residuals/"not proven" dump). There is no approved-word dictionary and no rigid sentence-length limit.

## Artifact summaries

Reports open with `TL;DR:` (verdict + finding count; one per axis on split verdicts), one line per item (`issue | element | severity | fix` table only when helpful), and full finding context in `question-form.md` options rather than report prose. `plan.mdx` puts one-sentence `TL;DR:` right after h1; Present uses its own headline card.

Offline candidate scoring: [references/attention-eval.md](references/attention-eval.md).
