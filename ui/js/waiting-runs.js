// The runs that wait on you, with what each asks for and since when. Waiting on
// you (ready-page.js) lists them all; Calendar's Day offers the longest wait.
import { runs } from './core.js';
import { isSettledByHand } from './filters.js';
import { runsWaitingOnYou } from './next-for-you.js';
import { promptsFor } from './review-prompts.js';
import { nextAction, openQuestions } from './run-next-action.js';
import { agentWorking, attentionDeferred, isMergeQueued, isOrchestrationWorker, prRepliesPending, shownManualSteps } from './run-presentation.js';
import { gateOf } from './run-prompts.js';
import { runTitle } from './ship-offer.js';

// A read PR can still need a reply or a push. Use the pop-ups' choices before
// the browser removes dismissed ones, alongside the next-run shortcut's list.
export function waitingRows() {
  const waiting = new Set(runsWaitingOnYou());
  const rows = new Map();
  for (const run of runs) {
    const { id, meta } = run;
    if (!meta || isSettledByHand(id) || isOrchestrationWorker(meta) || attentionDeferred(meta)) continue;
    // Inline requests can be answered while the agent keeps working.
    const questions = openQuestions(meta);
    if (meta.pendingQuestion?.questions?.length && !questions.length && !meta.secretRequests) continue;
    const asked = waiting.has(run) || questions?.length || meta.secretRequests;
    if (!asked && (isMergeQueued(meta) || agentWorking(meta) || !(meta.prReview || meta.prFeedback || meta.manualSteps))) continue;
    const prompts = promptsFor(run);
    if (!asked && !prompts.some(prompt => !prompt.gate) && !prRepliesPending(meta)
      && meta.prFeedback?.state !== 'awaiting-answers' && !shownManualSteps(meta, run.files)) continue;
    const build = gateOf(run).find(prompt => prompt.gate === 'ship');
    const action = nextAction(run, prompts, questions);
    const since = Date.parse(action?.since || (build && meta.shipReadyAt)) || (run.mtime || 0) * 1000;
    rows.set(id, { id, title: runTitle(run), prompts, action, since, version: build?.version });
  }
  return rows;
}
