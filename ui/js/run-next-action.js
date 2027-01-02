// What a run that waits on you asks for, in a sentence, with the button and the
// page that answer it. Waiting on you (waiting-runs.js) and the runs a
// conversation opened (opened-runs.js) both say it from here.
import { questionsPending } from './answer-mode-state.js';
import { CHAT_KEY, CLARIFICATION_PAGE } from './core.js';
import { PR_COMMENTS_TAB, REVIEW_KEY } from './pr-review-state.js';
import { reviewTitle } from './review-prompts.js';
import { isDesignRun, isPlanReady, isShipReady, prPushPending, prRepliesPending, runState } from './run-presentation.js';

// The questions still open in Chat. A reply already on its way waits on the
// agent, not the person.
export const openQuestions = meta => meta.pendingQuestion?.questions?.filter(question => question.replyState !== 'sending');

// `prompts` is promptsFor(run). Null for a build at Ship, whose offer says it.
export function nextAction(run, prompts, questions) {
  const { meta, files } = run;
  const state = runState(meta, files);
  const count = questions?.length ?? meta.questionCount;
  const question = questions?.[0];
  if (question?.replyState === 'unconfirmed') return { why: 'Reply not confirmed', label: 'Check reply', page: CHAT_KEY };
  if (meta.prFeedback?.state === 'awaiting-answers') return { why: 'PR feedback needs your answers', label: 'Answer questions', page: PR_COMMENTS_TAB };
  if (count || state.want === 'answer questions') {
    const answerMode = meta.phase === 'clarification' || (files && questionsPending(run));
    return { why: question?.question || (count > 1 ? `${count} questions need answers` : 'Orc needs your answer'),
      label: count > 1 ? 'Answer questions' : 'Answer', page: answerMode ? CLARIFICATION_PAGE : CHAT_KEY, since: meta.escalation?.escalatedAt };
  }
  if (meta.secretRequests) return { why: 'Orc needs a secret to continue', label: 'Add secret', page: CHAT_KEY };
  if (state.want === 'retry deploy') return { why: 'Deploy failed after merge', label: 'Review deploy', page: CHAT_KEY, since: meta.deploy.finishedAt };
  if (isPlanReady(meta)) return isDesignRun(meta) ? { why: 'Design ready', label: 'Review design' }
    : { why: 'Plan ready to start', label: 'Read plan', page: files?.some(item => item.path === 'plan.html') ? 'plan.html' : '' };
  const { review, next, gate } = prompts[0] || {};
  if (gate === 'verdict') return { why: 'Your review is ready', label: 'Read review', page: REVIEW_KEY };
  if (review) {
    const reviews = prompts.map(prompt => prompt.review).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    return { why: reviews.map(reviewTitle).join(' · '), label: 'Read feedback', page: CHAT_KEY, since: reviews[0].at };
  }
  if (prPushPending(meta)) return { why: 'PR fixes ready to push', label: 'See fixes', page: PR_COMMENTS_TAB };
  if (prRepliesPending(meta)) return { why: 'PR replies ready to post', label: 'Read replies', page: PR_COMMENTS_TAB };
  if (next) {
    const what = { ask: 'is ready for review', nudge: 'still needs a reviewer', merge: 'has been approved' };
    const steps = prompts.map(prompt => prompt.next).sort((a, b) => Date.parse(a.foundAt) - Date.parse(b.foundAt));
    return { why: steps.map(step => `PR #${step.number} ${what[step.kind]}`).join(' · '),
      label: steps.length > 1 ? 'Review PRs' : 'Review PR', page: CHAT_KEY, since: steps[0].foundAt };
  }
  if (meta.prReview?.attention) return { why: 'New pull request activity', label: 'Read update', page: CHAT_KEY, since: meta.prReview.attentionAt };
  if (gate === 'ship') return null;
  if (isShipReady(meta)) return { why: 'Ready to ship', label: 'Open run' };
  if (state.countsSteps) return { why: state.detail, label: 'See steps', page: CHAT_KEY };
  if (meta.status === 'escalated' || meta.waitingOnYou) return { why: meta.escalation?.reason || (meta.mergeConflict ? 'Merge conflict' : 'Orc needs a reply'),
    label: meta.mergeConflict ? 'Review conflict' : 'Reply', page: CHAT_KEY, since: meta.escalation?.escalatedAt };
  return { why: state.detail || state.label, label: 'Open run' };
}
