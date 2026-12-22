import { reflectRunChange } from './panel-navigation.js';
import { CLARIFICATION_PAGE, runs, setRuns } from './core.js';
import { prDraftFile, prReviewState } from './pr-review-state.js';
import { isPlanningComplete, isPlanTabHidden } from './run-presentation.js';

export const PLANNING_QUESTIONS = 'planning-questions.json';
// skills/orc-pr's feedback round asks about each new review comment here
// before it changes anything. The run is done, so the round's own state, not
// its phase, says the questions are open (serve.py pr_answers_pending).
export const PR_QUESTIONS = 'pr-review-questions.json';
export const AM_SENT_HOLD_MS = 30000;

let hooks = {
  onCardClear: () => {},
  onAskRunning: () => {},
  onAskSettled: () => {},
};
export function registerAnswerModeHooks(next) {
  hooks = { ...hooks, ...next };
}

// A planning session whose Planning tab is still hidden asks its rounds here,
// the same way Clarification does.
export function amPlanningRound(run) {
  return !!run && isPlanTabHidden(run.meta) && !isPlanningComplete(run.meta)
    && run.files.some(file => file.path === PLANNING_QUESTIONS);
}

export function amPrReviewRound(run) {
  return !!run && run.meta.prFeedback?.state === 'awaiting-answers'
    && run.files.some(file => file.path === PR_QUESTIONS);
}

// Orc's drafted review of someone else's PR waits on Answer mode while its
// card model says "drafting" (and until that model has loaded).
export function questionsPending(run) {
  if (run?.meta.route === 'external') return run.meta.status === 'running' && run.meta.externalRun?.status === 'needs-you';
  if (prDraftFile(run)) return run.meta.status === 'awaiting-gate' && ['unknown', 'drafting'].includes(prReviewState(run));
  if (amPrReviewRound(run)) return run.meta.status === 'awaiting-gate';
  if (amPlanningRound(run)) return run.meta.phase === 'planning' && run.meta.status === 'awaiting-gate';
  return !!run?.files.some(file => file.path === CLARIFICATION_PAGE && file.size > 0)
    && run.meta.phase === 'clarification' && run.meta.status === 'awaiting-gate';
}

export function amQuestionsKey(run) {
  if (run.meta.route === 'external') return JSON.stringify([run.id, 'external', run.meta.externalRun?.generation]);
  // The draft file changes under an Ask that redrafts a comment; the walk
  // stays open through that.
  if (prDraftFile(run)) return JSON.stringify([run.id, 'pr-draft']);
  const paths = [CLARIFICATION_PAGE, 'clarification-questions.json',
    'clarification/clarification-questions.json', PLANNING_QUESTIONS, PR_QUESTIONS];
  return JSON.stringify([run.id, run.meta.planning?.round ?? null, run.meta.prFeedback?.round ?? null, paths.map(path =>
    run.files.find(file => file.path === path)?.size ?? null)]);
}

// Sending closes the gate or answers the open question on the server, but the
// run list only says so after the agent processes the message and the next scan
// lands. Until a list agrees, the run reads here as it will there: working,
// nothing to answer.
export const amSent = new Map();

export function pendingQuestionKey(run) {
  const meta = run?.meta;
  // Codex questions stay on their card until Codex acknowledges the answer.
  if (!meta?.pendingQuestion || meta.harness === 'codex') return null;
  return JSON.stringify(meta.pendingQuestion);
}

function amSentRow(run, sent) {
  const meta = { ...run.meta, sessionActivity: 'running' };
  if (meta.route === 'external') meta.externalRun = { ...meta.externalRun, status: 'working' };
  if (sent.gateKey) meta.status = 'running';
  if (sent.pendingKey) {
    delete meta.pendingQuestion;
    delete meta.questionCount;
    if (!meta.secretRequests) delete meta.waitingOnYou;
  }
  return { ...run, meta };
}

// Active asks from Answer mode: while the agent replies, the run list reads
// the run as working, but the questions stay open in both Answer mode and
// the chat card until the agent finishes (or the questions change / an
// ordinary chat message or answer send replaces them).
export const amAskHoldsByRun = new Map();

export function amHasQuestions(run) {
  return !!run && questionsPending({ ...run, meta: { ...run.meta, status: 'awaiting-gate' } });
}

export function amAskHolds(run) {
  const hold = run && amAskHoldsByRun.get(run.id);
  if (!hold) return false;
  if (run.meta.status !== 'running' || run.meta.phase !== hold.phase || !amHasQuestions(run)) return false;
  return hold.waiting || hold.sawRunning || Date.now() < hold.settleUntil;
}

function amSyncAskHolds(list) {
  if (!amAskHoldsByRun.size) return;
  for (const [runId, hold] of [...amAskHoldsByRun]) {
    const run = list.find(item => item.id === runId);
    if (!run || run.meta.phase !== hold.phase || !amHasQuestions(run)) {
      amAskHoldsByRun.delete(runId);
      continue;
    }
    if (run.meta.status === 'running') {
      const firstRunning = !hold.sawRunning;
      hold.sawRunning = true;
      if (firstRunning) hooks.onAskRunning(runId);
      continue;
    }
    if (hold.sawRunning) {
      amAskHoldsByRun.delete(runId);
      hooks.onAskSettled(runId);
      continue;
    }
    if (!hold.waiting && Date.now() >= hold.settleUntil) {
      amAskHoldsByRun.delete(runId);
    }
  }
}

export function markSentQuestions(runId) {
  const run = runs.find(item => item.id === runId);
  const gate = !!run && (questionsPending(run) || amAskHolds(run));
  amAskHoldsByRun.delete(runId);
  const pendingKey = pendingQuestionKey(run);
  if (!gate && !pendingKey) return null;
  const previous = amSent.get(runId);
  if (previous) clearTimeout(previous.timer);
  const sent = {
    gatePhase: gate ? run.meta.phase : null,
    gateKey: gate ? amQuestionsKey(run) : null,
    pendingKey,
    listed: previous ? previous.listed : run,
    timer: null,
  };
  amSent.set(runId, sent);
  setRuns(runs.map(item => item === run ? amSentRow(run, sent) : item));
  reflectRunChange(runId);
  return sent;
}

export function releaseSentQuestions(runId, sent) {
  // A list that showed the questions gone, or a new round open, dropped the hold.
  if (!sent || amSent.get(runId) !== sent) return;
  clearTimeout(sent.timer);
  amSent.delete(runId);
  setRuns(runs.map(item => item.id === runId ? sent.listed : item));
  reflectRunChange(runId);
}

export function settleSentQuestions(runId, sent) {
  if (!sent || amSent.get(runId) !== sent) return;
  if (sent.gateKey) hooks.onCardClear(runId);
  clearTimeout(sent.timer);
  // An agent can reopen the same questions without a list ever showing them
  // closed, and they must not stay hidden then.
  sent.timer = setTimeout(() => releaseSentQuestions(runId, sent), AM_SENT_HOLD_MS);
}

export function holdSentAnswers(list) {
  amSyncAskHolds(list);
  if (!amSent.size) return list;
  return list.map(run => {
    const sent = amSent.get(run.id);
    if (!sent) return run;
    const gateOpen = !!sent.gateKey && questionsPending(run)
      && run.meta.phase === sent.gatePhase && amQuestionsKey(run) === sent.gateKey;
    const pendingOpen = !!sent.pendingKey && pendingQuestionKey(run) === sent.pendingKey;
    if (gateOpen || pendingOpen) {
      sent.gateKey = gateOpen ? sent.gateKey : null;
      sent.pendingKey = pendingOpen ? sent.pendingKey : null;
      sent.listed = run;
      return amSentRow(run, sent);
    }
    clearTimeout(sent.timer);
    amSent.delete(run.id);
    return run;
  });
}
