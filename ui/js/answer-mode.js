import { reflectRunChange, refresh, showSendingAnswers } from './panel-navigation.js';
import { $, announce, esc, holdInert, runs, showToast, touchKeyboard } from './core.js';
import { CARD_CHEVRON, cardPreference, flipCardPreference, slide, slideAttrs, wireCardHead } from './chat-card.js';
import { ASSET_ICONS, clipUrl, clockTime } from './assets-state.js';
import { clipError, clipPlayback, onClipChange, onClipTime, playClips, setClipsPaused, stopClips } from './clip-player.js';
import { attachmentKind, attachmentLine, attachmentUrl } from './chat-timeline.js';
import { fileChipHtml } from './attachment-file.js';
import { ensureLaunchControls } from './secondary-screens.js';
import { ncAgents } from './launch-options.js';
import { agentName } from './harnesses.js';
import { ATTACH_ICON, ATTACH_LABEL, autoGrow, limitTrayImages, trayImages } from './prompt-composer.js';
import { prRoundCardPending, syncPrRoundCard } from './pr-round-card.js';
import { loadPrReview, prDraftFile, prReviewCardPending, prReviewState, reloadPrReview, syncPrReviewCard } from './pr-review-card.js';
import { fillPrAbout, prAboutHtml } from './pr-about.js';
import { commentBodyHtml, commentHunkHtml, commentWhyHtml, outsideReplyHtml, plainParagraphsHtml } from './review-comment.js';
import {
  amAskHolds, amAskHoldsByRun, amQuestionsKey, holdSentAnswers, markSentQuestions,
  pendingQuestionKey, questionsPending, registerAnswerModeHooks, releaseSentQuestions,
  settleSentQuestions,
} from './answer-mode-state.js';
export {
  amAskHolds, holdSentAnswers, markSentQuestions, pendingQuestionKey,
  questionsPending, releaseSentQuestions, settleSentQuestions,
};

// Answer mode: the questions a run waits on (Clarification, a planning
// round, or a PR feedback round's review comments), one step at a time over everything but the run list. The chat
// carries a card that leads into it; the side panel no longer asks anything.
// The server reads the gate's own questions file and sends through the gate,
// so an answer from here is the answer the gate page would have sent.

const AM_DRAFTS = 'orc-answer-mode:';
const AM_ASK = /^About question (\d+)(?: \(([^)]*)\))?:\s*([\s\S]*)$/;
const AM_ASK_POLL_MS = 2500;
// The agent's turn can run on a little after its reply reaches the chat.
const AM_REPLY_SETTLE_MS = 30000;
const AM_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
const AM_LINK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>';
const AM_LETTERS = 'abcdefghi';
const DRAFT_KEEP = 'Keep it in the review';
// Images one box takes: ANSWER_IMAGES_MAX in ui/serve.py.
const AM_IMAGES_MAX = 4;
// What an answer made only of attachments reads as: IMAGES_ONLY and
// ATTACHMENTS_ONLY in ui/question_sets.py.
const amWordless = paths => (paths.every(path => attachmentKind(path) === 'image') ? '(an image, no words)' : '(an attachment, no words)');
const amImagesLabel = count => `${count} image${count === 1 ? '' : 's'}`;

async function amFetchQuestionSet(runId, answerId = null) {
  const query = answerId ? `?answer=${encodeURIComponent(answerId)}` : '';
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/question-set${query}`, { cache: 'no-store' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not load the questions.');
  return body;
}

registerAnswerModeHooks({
  onCardClear: runId => amCards.delete(runId),
  onAskRunning: runId => {
    if (am?.runId === runId && !am.askTimer) am.askTimer = setTimeout(amLoadThreads, 0);
  },
  onAskSettled: runId => {
    if (am?.runId === runId) {
      clearTimeout(am.askTimer);
      am.askTimer = setTimeout(amLoadThreads, 0);
    }
  },
});

// ---------- the chat card ----------

const amCards = new Map();
let amCardRunId = null;

const amSingleSet = set => set.questions.length === 1;

const amDraftSet = set => set.kind === 'pr-draft';

const amReviewSet = set => set.kind === 'pr-review' || amDraftSet(set);

// A review comment's step leads with what the reviewer said, not a question.
const amCommentText = question => question.comment ? question.comment.body : `${question.prompt}?`;

// The file a drafted comment sits on, by name and line; the full path is on
// hover.
function amDraftWhere(comment) {
  if (!comment?.path) return '';
  const name = comment.path.split('/').pop();
  return `<span class="am-invite-where"><code title="${esc(comment.path)}">${esc(name)}</code>${comment.line ? ` · line ${esc(String(comment.line))}` : ''}</span>`;
}

// A drafted comment leads with why Orc raises it, or with the words it would
// post, quoted, when the draft does not say. Long quotes are cut short here;
// the walk shows all of it.
function amDraftFirstHtml(question, title) {
  const why = commentWhyHtml(question.comment?.body, question.comment || {});
  if (why) return `<p class="am-invite-title">${title}</p>${amDraftWhere(question.comment)}${why}`;
  const body = question.draft?.body || question.comment?.body || '';
  return `<p class="am-invite-title">${title}</p>${amDraftWhere(question.comment)}${body ? `<blockquote class="am-invite-quote">${commentBodyHtml(body)}</blockquote>` : ''}`;
}

// A lone choice question is answered on the card itself. A written answer, a
// take to listen to, or a set that can only be copied still opens Answer mode.
function amInlineSet(set) {
  const question = set.questions[0];
  return !set.design && amSingleSet(set) && !amReviewSet(set) && set.sendable && !set.readOnly
    && question.type !== 'text' && question.options.length > 0 && !(question.clips || []).length;
}

// The card folds to its heading. The fold is kept with the questions it was
// made on, so a new round opens again.
const amFoldKey = entry => `orc-answer-card:${entry.key}`;
const amCardOpen = entry => !cardPreference(amFoldKey(entry)).minimized;
const amFoldLabel = open => (open ? 'Minimize this card' : 'Show this card');

function amInviteHtml(label, title, badge, body, open) {
  return `<div class="am-invite${open ? '' : ' is-minimized'}" role="region" aria-label="${label}">
    <div class="am-invite-head"><span class="am-invite-dot" aria-hidden="true"></span><strong>${title}</strong>${badge}<button type="button" class="chat-card-toggle chat-card-fold" aria-expanded="${open}" aria-label="${amFoldLabel(open)}">${CARD_CHEVRON}</button></div>
    <div class="chat-pr-slide"${slideAttrs(open)}><div class="chat-pr-slide-in">${body}</div></div>
  </div>`;
}

function amWireFold(host, entry) {
  const toggle = host.querySelector('.am-invite-head .chat-card-fold');
  if (!toggle) return;
  toggle.onclick = () => {
    flipCardPreference(amFoldKey(entry), 'minimized');
    const open = amCardOpen(entry);
    host.querySelector('.am-invite').classList.toggle('is-minimized', !open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', amFoldLabel(open));
    slide(host.querySelector('.chat-pr-slide'), open);
  };
  wireCardHead(host.querySelector('.am-invite-head'), toggle);
}

function amInlineCardHtml(run, set, answers, error, sending, open) {
  const agent = agentName(run.meta);
  const question = set.questions[0];
  const picked = answers[question.id]?.picked || [];
  const type = question.type === 'multi' ? 'checkbox' : 'radio';
  const options = question.options.map((option, index) => {
    const key = index < 9 ? String(index + 1) : '';
    const note = amOptionNotes(option)[0];
    return `<label class="am-invite-opt">${key ? `<kbd aria-hidden="true">${key}</kbd>` : '<span></span>'}<input type="${type}" name="am-card-${esc(question.id)}" value="${esc(option.label)}" data-am-card-pick${picked.includes(option.label) ? ' checked' : ''}${key ? ` aria-keyshortcuts="${key}"` : ''}><span class="am-invite-opt-text"><strong>${esc(option.label)}${option.recommended ? '<span class="am-pill">Recommended</span>' : ''}</strong>${note ? `<small>${esc(note)}</small>` : ''}</span><span class="am-invite-tick" aria-hidden="true"></span></label>`;
  }).join('');
  const own = amOwnAnswer(question, answers[question.id]);
  const last = Math.min(question.options.length, 9);
  const keys = last > 1 ? `<span class="am-invite-keys" aria-hidden="true"><kbd>1</kbd> to <kbd>${last}</kbd> pick</span>` : '';
  return amInviteHtml(`Question from ${esc(agent)}`, `${esc(agent)} needs an answer`, '<span>1 question</span>', `
    <div class="am-invite-first">
      <p class="am-invite-q" id="am-card-q">${esc(question.prompt)}?</p>
      <fieldset class="am-invite-opts" data-type="${question.type}" aria-labelledby="am-card-q">${options}</fieldset>
      ${own ? `<p class="am-invite-own">${picked.length ? 'Your own answer goes with it:' : 'Your own answer:'} <q>${esc(own)}</q></p>` : ''}
    </div>
    <p class="am-invite-error" role="alert">${esc(error)}</p>
    <div class="am-invite-actions"><button type="button" class="am-btn primary" data-am-card-send${sending ? ' disabled' : ''}>${sending ? 'Sending…' : 'Send answer'}</button><button type="button" class="am-btn ghost" data-answer-mode-start>${question.other ? 'Something else' : 'More options'}</button>${keys}</div>`, open);
}

// Several steps show as a bar each beside the heading, the first one lit.
function amStepsHtml(steps) {
  if (steps === 1) return '<span>1 step</span>';
  return `<span class="am-invite-steps"><span class="am-invite-bars" aria-hidden="true"><i class="is-now"></i>${'<i></i>'.repeat(Math.min(steps, 6) - 1)}</span>Step 1 of ${steps}</span>`;
}

function amCardHtml(run, set, open) {
  const agent = agentName(run.meta);
  const count = set.questions.length;
  const steps = set.steps.length;
  const first = set.questions[set.steps[0].questions[0]];
  const later = steps - 1;
  const review = amReviewSet(set);
  const draft = amDraftSet(set);
  const badge = review ? `<span>${count === 1 ? '1 comment' : `${count} comments`}</span>`
    : count === 1 ? '<span>1 question</span>' : amStepsHtml(steps);
  const label = count === 1 ? esc(first.header || (review ? 'Review comment' : 'Question')) : `First up${first.header ? ` · ${esc(first.header)}` : ''}`;
  const who = review && first.comment?.author ? `<span class="am-invite-who">${esc(first.comment.author)}${first.comment.path ? ` on <code>${esc(first.comment.path)}</code>` : ''}</span>` : '';
  const pr = draft ? /\/pull\/(\d+)/.exec(set.review?.pr || '')?.[1] : null;
  const ask = draft
    ? `Orc drafted ${count === 1 ? 'a review comment' : `${count} review comments`}${pr ? ` on PR #${pr}` : ''}`
    : review
    ? `${esc(agent)} looked into ${count === 1 ? 'a review comment' : `${count} review comments`}`
    : `${esc(agent)} needs ${count === 1 ? 'an answer' : `${count} answers`}`;
  if (!review) {
    // Questions: the first one sits beside the button that starts on it; the
    // steps after it are the bars in the heading.
    return amInviteHtml(`Questions from ${esc(agent)}`, ask, badge, `
    <div class="am-invite-body"><div class="am-invite-first"><div class="am-invite-label">${label}</div><p class="am-invite-q">${esc(amCommentText(first))}</p></div>
    <button type="button" class="am-btn primary" data-answer-mode-start>Start answering</button></div>`, open);
  }
  const firstHtml = draft ? amDraftFirstHtml(first, label)
    : `<div class="am-invite-title">${label}</div>${who}<blockquote class="am-invite-quote">${commentBodyHtml(amCommentText(first))}</blockquote>`;
  return amInviteHtml(`${draft ? 'Drafted review comments' : 'Review comments'} from ${esc(agent)}`, ask, badge, `
    ${draft ? prAboutHtml(set.review?.purpose) : ''}
    <div class="am-invite-first">${firstHtml}</div>
    ${later ? `<p class="am-invite-later"><i aria-hidden="true"></i><i aria-hidden="true"></i><span>${later === 1 ? '1 more comment' : `${later} more comments`}, hidden until you get there</span></p>` : ''}
    ${draft ? `<p class="am-invite-note">Keep, edit or drop ${count === 1 ? 'it' : 'each one'}, then send the review. Nothing goes to GitHub until you send it.</p>`
      : '<p class="am-invite-note">Nothing changes and nothing goes to GitHub until you answer.</p>'}
    <div class="am-invite-actions">${!draft
      // The PR comments tab lays the same answers out at once, as a plan.
      ? `<a class="am-btn primary" href="#${encodeURIComponent(run.id)}/pr-comments.html">See the plan</a><button type="button" class="am-btn ghost" data-answer-mode-start>One at a time</button>`
      : `<button type="button" class="am-btn primary" data-answer-mode-start>${count === 1 ? 'Check the comment' : 'Go through the comments'}</button>`}</div>`, open);
}

// The run whose Chat shows the card. Another tab, such as Your review, asks
// for no card (syncAnswerCard(null)), so work that finishes after the tab
// changed leaves the card hidden instead of painting it over that tab.
let answerCardWantedFor = null;

export function syncAnswerCard(run) {
  const host = $('answer-card');
  if (!host) return;
  answerCardWantedFor = run?.id ?? null;
  if (run && prDraftFile(run)) {
    loadPrReview(run, () => {
      const current = runs.find(item => item.id === run.id);
      if (current && answerCardWantedFor === run.id) syncAnswerCard(current);
    });
    if (prReviewCardPending(run)) {
      if (host.dataset.card !== 'pr-review') delete host.dataset.signature;
      host.dataset.card = 'pr-review';
      amCardRunId = run.id;
      syncPrReviewCard(host, run, () => amCardRunId === run.id && host.dataset.card === 'pr-review');
      return;
    }
    if (prReviewState(run) === 'unknown') {
      delete host.dataset.card;
      delete host.dataset.signature;
      host.hidden = true;
      host.replaceChildren();
      return;
    }
  }
  const open = !!run && (questionsPending(run) || amAskHolds(run));
  if (run && !open && prRoundCardPending(run)) {
    // The round's questions are answered and acted on; it finishes here.
    if (host.dataset.card !== 'pr-round') delete host.dataset.signature;
    host.dataset.card = 'pr-round';
    amCardRunId = run.id;
    syncPrRoundCard(host, run, () => amCardRunId === run.id && host.dataset.card === 'pr-round');
    return;
  }
  if (host.dataset.card === 'pr-round' || host.dataset.card === 'pr-review') delete host.dataset.signature;
  delete host.dataset.card;
  if (!open) {
    amCardRunId = null;
    host.hidden = true;
    host.replaceChildren();
    return;
  }
  amCardRunId = run.id;
  const key = amQuestionsKey(run);
  let entry = amCards.get(run.id);
  if (!entry || entry.key !== key) {
    entry = { key, set: null, error: '' };
    amCards.set(run.id, entry);
    amFetchQuestionSet(run.id).then(set => { entry.set = set; }, error => { entry.error = error.message; })
      // Sending or switching runs can hide the card before the fetch finishes.
      .then(() => { if (amCardRunId === run.id && amCards.get(run.id) === entry && !host.dataset.card) amPaintCard(host, run, entry); });
  }
  amPaintCard(host, run, entry);
}

function amPaintCard(host, run, entry) {
  const inline = !!entry.set && amInlineSet(entry.set);
  if (inline && !entry.answers) {
    const draft = amReadDraft(run.id, entry.set);
    entry.answers = amMergeAnswers(amBlankAnswers(entry.set), draft?.answers);
    entry.picked = new Set(draft?.picked || []);
    entry.notes = draft?.notes || '';
    entry.notesImages = draft?.notesImages || [];
  }
  const signature = JSON.stringify([run.id, entry.key, !!entry.set, entry.error]);
  if (host.dataset.signature === signature && !host.hidden) return;
  host.dataset.signature = signature;
  // The card lands after the conversation has drawn; a reader at the end of
  // it keeps following down to the card.
  const scroller = host.closest('.chat-scroll');
  const following = scroller && !scroller._chatFollowEnd && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
  host.hidden = !entry.set && !entry.error;
  const open = amCardOpen(entry);
  host.innerHTML = inline ? amInlineCardHtml(run, entry.set, entry.answers, '', false, open)
    : entry.set ? amCardHtml(run, entry.set, open)
    : entry.error ? `<div class="am-invite"><p class="am-invite-error" role="alert">${esc(entry.error)}</p></div>` : '';
  if (scroller?._chatFollowEnd) scroller._chatFollowEnd();
  else if (following) scroller.scrollTop = scroller.scrollHeight;
  amWireFold(host, entry);
  const start = host.querySelector('[data-answer-mode-start]');
  if (start) start.onclick = () => openAnswerMode(run.id, start, null, { other: inline });
  if (entry.set) fillPrAbout(host, run.id, entry.set.review?.pr);
  if (inline) amWireInlineCard(host, run, entry);
  else { host.onchange = host.onclick = null; amCardKeys = null; }
}

function amSaveInlineDraft(runId, entry) {
  try {
    sessionStorage.setItem(amDraftKey(runId, entry.set), JSON.stringify({
      answers: entry.answers, picked: [...entry.picked], step: 0, notes: entry.notes, notesImages: entry.notesImages,
    }));
  } catch {}
}

function amInlineError(host, message) {
  const alert = host.querySelector('.am-invite-error');
  if (alert) alert.textContent = message;
}

// The card's own choices: a pick saves to the same draft Answer mode reads;
// on single-choice, picking here clears Something else.
// The lone question's keys, live while its card shows: 1 to 9 pick from
// anywhere on the page that is not a text box, Enter sends from a choice. A
// minimized card takes none, so nothing is picked out of sight.
let amCardKeys = null;

function amWireInlineCard(host, run, entry) {
  const question = entry.set.questions[0];
  const inputs = () => [...host.querySelectorAll('[data-am-card-pick]')];
  const pick = input => {
    const answer = entry.answers[question.id];
    answer.picked = question.type === 'multi'
      ? inputs().filter(item => item.checked).map(item => item.value)
      : input.checked ? [input.value] : [];
    if (question.type === 'single' && answer.picked.length) {
      answer.otherPicked = false;
      host.querySelector('.am-invite-own')?.remove();
    }
    entry.picked.add(question.id);
    amInlineError(host, '');
    amSaveInlineDraft(run.id, entry);
  };
  const send = () => {
    const answer = entry.answers[question.id];
    if (!(answer.picked || []).length && !amOwnAnswer(question, answer)) {
      amInlineError(host, 'Pick an answer before sending.');
      return;
    }
    const button = host.querySelector('[data-am-card-send]');
    if (button) { button.disabled = true; button.textContent = 'Sending…'; }
    amSendNow(amNewState(run.id, entry.set, { answers: entry.answers, picked: [...entry.picked], notes: entry.notes, notesImages: entry.notesImages },
      host.querySelector('[data-answer-mode-start]')));
  };
  host.onchange = event => {
    const input = event.target.closest?.('[data-am-card-pick]');
    if (!input) return;
    pick(input);
    // WebKit leaves focus where it was when a label is clicked, and Enter
    // sends from the picked choice.
    input.focus({ preventScroll: true });
  };
  host.onclick = event => {
    if (event.target.closest?.('[data-am-card-send]')) send();
  };
  amCardKeys = event => {
    if (!amCardOpen(entry)) return;
    if (event.key === 'Enter' && event.target.matches?.('[data-am-card-pick]')) {
      event.preventDefault();
      if (!event.repeat) send();
      return;
    }
    if (!/^[1-9]$/.test(event.key)) return;
    const input = inputs()[Number(event.key) - 1];
    if (!input) return;
    event.preventDefault();
    input.checked = question.type === 'multi' ? !input.checked : true;
    pick(input);
    input.focus({ preventScroll: true });
  };
}

// ---------- Answer mode ----------

let am = null;
let amOpening = null;

function amDraftKey(runId, set) {
  return `${AM_DRAFTS}${runId}:${set.kind}:${set.generation}`;
}

function amBlankAnswers(set) {
  const answers = {};
  for (const question of set.questions) {
    const recommended = question.type === 'single' ? question.options.find(option => option.recommended) : null;
    answers[question.id] = question.type === 'text' ? { text: '' }
      : { picked: question.type === 'multi'
        ? question.options.filter(option => option.recommended).map(option => option.label)
        : recommended ? [recommended.label] : [], other: '', otherPicked: false };
    if (question.draft) answers[question.id].draft = question.draft.body;
  }
  return answers;
}

function amReadDraft(runId, set) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(amDraftKey(runId, set)) || 'null');
    if (saved && typeof saved === 'object' && saved.answers) return saved;
  } catch {}
  return null;
}

function amMergeAnswers(blank, saved) {
  const merged = { ...blank };
  for (const [id, answer] of Object.entries(saved || {})) merged[id] = { ...blank[id], ...answer };
  return merged;
}

function amSaveDraft() {
  if (!am || am.set.readOnly) return;
  try {
    sessionStorage.setItem(amDraftKey(am.runId, am.set), JSON.stringify({
      designModel: am.designModel, answers: am.answers, picked: [...am.picked], step: am.step, notes: am.notes, notesImages: am.notesImages,
    }));
  } catch {}
}

function amClearDraft(runId, set) {
  try { sessionStorage.removeItem(amDraftKey(runId, set)); } catch {}
}

function amMustAnswer(question) {
  return amReviewSet(am.set) || question.required;
}

function amOtherSelected(question, answer) {
  if (!question?.other || !answer) return false;
  if (typeof answer.otherPicked === 'boolean') return answer.otherPicked;
  const hasOther = !!(answer.other || '').trim();
  return question.type === 'multi' ? hasOther : hasOther && !(answer.picked || []).length;
}

function amActiveOther(question, answer) {
  return amOtherSelected(question, answer) ? (answer?.other || '').trim() : '';
}

// The images that go with a written answer: a choice's only while Something
// else is picked, as its words are.
function amAnswerImages(question, answer) {
  if (!answer || !Array.isArray(answer.images)) return [];
  return question.type === 'text' || amOtherSelected(question, answer) ? answer.images : [];
}

// A written-in answer as the reader sees it: its words, or how many images
// it is when it has none.
function amOwnAnswer(question, answer) {
  const images = amAnswerImages(question, answer).length;
  return amActiveOther(question, answer) || (images ? amImagesLabel(images) : '');
}

function amPayloadAnswers(set, answers) {
  const out = {};
  for (const question of set.questions) {
    const answer = answers[question.id] || {};
    if (question.type === 'text') {
      out[question.id] = { text: answer.text || '' };
    } else {
      out[question.id] = {
        picked: answer.picked || [],
        other: amOtherSelected(question, answer) ? (answer.other || '') : '',
      };
      if (question.draft) out[question.id].draft = answer.draft ?? question.draft.body;
    }
    const images = amAnswerImages(question, answer);
    if (images.length) out[question.id].images = images;
  }
  return out;
}

function amAnswered(question) {
  const answer = am.answers[question.id] || {};
  return question.type === 'text' ? !!(answer.text || '').trim() || !!amAnswerImages(question, answer).length
    : !!(answer.picked || []).length || !!amOwnAnswer(question, answer);
}

function amAnswerText(question, otherSeparator = ' — ', answers = am.answers) {
  const answer = answers[question.id] || {};
  if (question.type === 'text') {
    const images = amAnswerImages(question, answer).length;
    return (answer.text || '').trim() || (images ? amImagesLabel(images) : '');
  }
  const picked = question.options.map(option => option.label).filter(label => (answer.picked || []).includes(label));
  const other = amOwnAnswer(question, answer);
  return picked.join(', ') + (other ? (picked.length ? otherSeparator + other : other) : '');
}

function amSingle() {
  return amSingleSet(am.set);
}

const amNoun = () => (amDraftSet(am.set) ? 'Finding' : amReviewSet(am.set) ? 'Comment' : 'Question');

function amMaxStep(set = am.set) {
  return set.readOnly || amDraftSet(set) ? set.steps.length - 1 : amSingleSet(set) ? 0 : set.steps.length;
}

function amStepQuestions(index) {
  return am.set.steps[index].questions.map(position => am.set.questions[position]);
}

function amMissingSteps() {
  return am.set.steps.map((_step, index) => index).filter(index =>
    amStepQuestions(index).some(question => amMustAnswer(question) && !amAnswered(question)));
}

function amSendLabel() {
  if (amDraftSet(am.set)) return 'Show my review';
  const noun = amSingle() ? 'answer' : 'answers';
  return am.set.sendable ? `Send ${noun} to ${esc(am.agent)}` : `Copy ${noun}`;
}

function amNotesHtml() {
  return am.set.notes ? `<div class="am-notes"><label for="am-notes">Add a note for ${esc(am.agent)} (optional)</label><div class="am-box"${amDropZone()}><textarea id="am-notes" data-am-notes${amImageAttrs('notes')}>${esc(am.notes)}</textarea>${amAttachHtml('notes')}</div></div>` : '';
}

// ---------- images in a box ----------
// The note, a typed answer, Something else and the ask bar take pasted,
// dropped or attached images through the shared image tray (ATTACHMENTS_JS
// in ui/serve.py lists textarea[data-am-images]). A box is drawn anew on each
// change, so its images live here and go back in after every paint. They
// reach the agent as the chat box's [Image attachment: …] lines. A PR review
// round's answers post to GitHub, which cannot take a local file.
const amTakesImages = () => !am.set.readOnly && !amReviewSet(am.set) && am.set.kind !== 'external';

// A box's images by its slot: notes, ask:<id>, or other:<id> and text:<id>,
// which keep theirs with the answer.
function amSlotImages(slot) {
  const [kind, id] = amSlot(slot);
  if (kind === 'notes') return am.notesImages;
  if (kind === 'ask') return am.askImages.get(id) || [];
  return am.answers[id]?.images || [];
}

function amSetSlotImages(slot, images) {
  const [kind, id] = amSlot(slot);
  if (kind === 'notes') am.notesImages = images;
  else if (kind === 'ask') am.askImages.set(id, images);
  else if (am.answers[id]) am.answers[id].images = images;
}

function amSlot(slot) {
  const at = slot.indexOf(':');
  return at < 0 ? [slot, ''] : [slot.slice(0, at), slot.slice(at + 1)];
}

// A one-line box keeps its images beside its words.
function amImageAttrs(slot, { inline = false } = {}) {
  if (!amTakesImages()) return '';
  return ` data-am-images="${esc(slot)}" data-orc-attachment-key="am:${esc(am.runId)}:${esc(slot)}"${inline ? ' data-orc-attachment-inline' : ''}`;
}

// A drop anywhere on the box's row or frame goes into it (data-orc-attach-drop
// in ATTACHMENTS_JS), not to the chat box behind Answer mode.
const amDropZone = () => (amTakesImages() ? ' data-orc-attach-drop' : '');

function amAttachHtml(slot) {
  return amTakesImages() ? `<button type="button" class="am-attach" data-am-attach="${esc(slot)}" aria-label="${ATTACH_LABEL}" title="${ATTACH_LABEL}">${ATTACH_ICON}</button>` : '';
}

// A one-line box. Where it takes images it is a one-row textarea, the only
// box the shared tray takes up, with its paperclip after it.
function amLineHtml(attrs, value, slot) {
  return amTakesImages()
    ? `<textarea rows="1" ${attrs}${amImageAttrs(slot, { inline: true })}>${esc(value)}</textarea>${amAttachHtml(slot)}`
    : `<input type="text" ${attrs} value="${esc(value)}">`;
}

const amImageBox = slot => $('answer-mode').querySelector(`textarea[data-am-images="${CSS.escape(slot)}"]`);

// Puts each box's images back after a paint has drawn it anew.
function amRestoreImages(host) {
  for (const field of host.querySelectorAll('textarea[data-am-images]')) {
    window.orcRestoreAttachments?.(field, amSlotImages(field.dataset.amImages));
  }
}

// An image still uploading has no path yet, and a send now would leave it out.
function amImagesUploading() {
  return [...$('answer-mode').querySelectorAll('textarea[data-am-images]')].some(field => window.orcTextareaUploading?.(field));
}

const amImageLimit = limitTrayImages(document, {
  max: AM_IMAGES_MAX, holder: 'A box',
  fieldFor: event => event.target.closest?.('#answer-mode [data-orc-attach-drop]')?.querySelector('textarea[data-am-images]') || null,
});

function amClearError() {
  if (!am?.error) return;
  am.error = '';
  const alert = $('answer-mode')?.querySelector('.am-error');
  if (alert) alert.textContent = '';
}

function amStepLabel(index) {
  const questions = amStepQuestions(index);
  return questions.length === 1 ? questions[0].header || `${amNoun()} ${questions[0].number}` : questions.map(q => q.header).filter(Boolean).join(' and ') || 'These together';
}

// Answer mode's state for a question set, from a saved draft when there is one.
function amNewState(runId, set, draft, opener, answerId = null) {
  const run = runs.find(item => item.id === runId);
  return {
    runId, set, answerId, key: run ? amQuestionsKey(run) : null, phase: run?.meta?.phase ?? null, opener: opener || document.activeElement,
    title: run?.meta?.title || runId, agent: agentName(run?.meta),
    designModel: set.design ? draft?.designModel || set.design.model : null,
    answers: set.readOnly ? {} : amMergeAnswers(amBlankAnswers(set), draft?.answers),
    picked: new Set(draft?.picked || draft?.touched || []),
    step: Math.min(Math.max(0, draft?.step || 0), amMaxStep(set)),
    notes: draft?.notes || '', notesImages: Array.isArray(draft?.notesImages) ? draft.notesImages : [],
    askDrafts: new Map(), askImages: new Map(), error: '', sending: false, updated: new Set(),
    threads: new Map(), pendingAsks: new Map(), askTimer: null, clip: null, focusOther: false,
  };
}

// `other` selects Something else and puts the cursor in its box: the chat
// card's Something else opens here.
export async function openAnswerMode(runId, opener = null, answerId = null, { other = false } = {}) {
  if (am?.runId === runId && am.answerId === answerId) {
    $('answer-mode').querySelector('.am-card')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (amOpening === runId) return;
  amOpening = runId;
  let set;
  try {
    set = await amFetchQuestionSet(runId, answerId);
  } catch (error) {
    showToast(error.message);
    return;
  } finally {
    if (amOpening === runId) amOpening = null;
  }
  if (decodeURIComponent(location.hash.slice(1).split('/')[0] || '') !== runId) return;
  am = amNewState(runId, set, set.readOnly ? null : amReadDraft(runId, set), opener, answerId);
  const first = set.questions[0];
  if (other && !set.readOnly && first?.other && first.type !== 'text') {
    am.focusOther = true;
    am.answers[first.id].otherPicked = true;
    if (first.type === 'single') am.answers[first.id].picked = [];
    if ((am.answers[first.id].other || '').trim()) amSaveDraft();
  }
  amShow();
}

function amShow() {
  placeAnswerMode();
  $('answer-mode').hidden = false;
  document.body.classList.add('answer-mode-open');
  // The terminal lives in main but maximises over Answer mode, so main's
  // other children go inert rather than main itself.
  const covered = [...(document.querySelector('main')?.children || [])].filter(child => !child.matches('#run-terminal, #run-terminal-scrim'));
  holdInert('answer-mode', [...covered, $('run-diff')]);
  amRender({ focus: true });
  amLoadThreads();
}

// Back from Answer mode, a lone question's card shows what was picked or
// written there, from the draft both of them save to.
function amRefreshInlineCard(runId) {
  const entry = amCards.get(runId);
  const host = $('answer-card');
  if (!entry?.answers || !host || amCardRunId !== runId || host.dataset.card) return;
  entry.answers = null;
  delete host.dataset.signature;
  const run = runs.find(item => item.id === runId);
  if (run) amPaintCard(host, run, entry);
}

export function closeAnswerMode({ restoreFocus = true } = {}) {
  if (!am) return;
  amStopClips();
  const opener = am.opener;
  const runId = am.runId;
  clearTimeout(am.askTimer);
  am = null;
  amRefreshInlineCard(runId);
  const host = $('answer-mode');
  host.hidden = true;
  host.replaceChildren();
  document.body.classList.remove('answer-mode-open');
  holdInert('answer-mode');
  if (restoreFocus && opener?.isConnected) opener.focus({ preventScroll: true });
}

// Live drafts must not remain editable after their gate changes.
export function syncAnswerMode(run) {
  if (!am) return;
  if (!run || run.id !== am.runId || (!am.set.readOnly && !questionsPending(run) && !amAskHolds(run))) {
    closeAnswerMode({ restoreFocus: false });
    return;
  }
  if (!am.set.readOnly && am.key && amQuestionsKey(run) !== am.key) {
    amAskHoldsByRun.delete(run.id);
    closeAnswerMode({ restoreFocus: false });
    announce('The questions changed. Open them again from the chat.');
    return;
  }
  placeAnswerMode();
}

function placeAnswerMode() {
  const sidebar = $('run-sidebar');
  const docked = sidebar && getComputedStyle(sidebar).position !== 'fixed' && !sidebar.hidden;
  $('answer-mode').style.setProperty('--answer-mode-left', `${docked ? Math.round(sidebar.getBoundingClientRect().right) : 0}px`);
}

function amDraftSubtitle() {
  const review = am.set.review || {};
  const number = /\/pull\/(\d+)/.exec(review.pr || '')?.[1];
  return esc([`Review ${number ? `PR #${number}` : 'a PR'}`, String(review.title || '').replace(/^Review PR #\d+:\s*/, ''), review.author && `by ${review.author}`].filter(Boolean).join(' · '));
}

function amTopHtml() {
  const single = amSingle();
  const review = !single && am.step >= am.set.steps.length;
  const trail = single ? '' : `<ol class="am-trail" aria-hidden="true">${am.set.steps.map((_step, index) => {
    const state = index < am.step || review ? 'done' : index === am.step ? 'now' : 'next';
    return `<li data-state="${state}"><span class="am-glyph" aria-hidden="true"></span>${state === 'now' ? `<span class="am-step-label">${esc(amStepLabel(index))}</span>` : ''}</li>`;
  }).join('')}</ol>`;
  const comments = amReviewSet(am.set);
  const noun = amNoun();
  const count = single ? (comments ? `1 ${noun.toLowerCase()}` : '1 question') : review ? 'Review'
    : comments ? `${noun} ${am.step + 1} of ${am.set.steps.length}` : `Step ${am.step + 1} of ${am.set.steps.length}`;
  const sub = amDraftSet(am.set) ? amDraftSubtitle() : `${comments ? 'Review comments on the PR · ' : ''}${esc(am.title)}`;
  return `<header class="am-top">
    <button type="button" class="am-back" data-am="close">${AM_BACK}<span class="am-back-text">Back to chat</span><kbd>Esc</kbd><span class="sr-only">Back to chat</span></button>
    <div class="am-title"><h2 id="answer-mode-title">${am.set.readOnly ? 'Original questions · Read only' : 'Answer mode'}</h2><span>${sub}</span></div>
    <div class="am-progress">${trail}<span class="am-count" role="status">${count}</span></div>
  </header>`;
}

function amKeyFor(position, index) {
  if (position === 0) return index < 9 ? String(index + 1) : '';
  if (position === 1) return AM_LETTERS[index] ? AM_LETTERS[index].toUpperCase() : '';
  return '';
}

function amOptionNotes(option) {
  return [option.description, option.tradeoff && `Trade-off: ${option.tradeoff}`,
    option.buildConsequence && `Build consequence: ${option.buildConsequence}`].filter(Boolean);
}

// The takes a question asks the user to judge, such as a voice audition,
// played from the run folder beside the question rather than from the chat.
function amClipsHtml(question) {
  const clips = question.clips || [];
  if (!clips.length) return '';
  return `<div class="am-clips" role="group" aria-label="Listen before answering">${clips.map(clip =>
    `<button type="button" class="am-clip" data-am-clip="${esc(clip.path)}" title="${esc(clip.path)}"><span class="am-clip-icon" aria-hidden="true">${ASSET_ICONS.play}</span><span class="am-clip-label">${esc(clip.label)}</span><span class="am-clip-time" aria-hidden="true"></span></button>`).join('')}<p class="am-clip-error" role="status"></p></div>`;
}

// The take Answer mode started. The chat's clip button can be playing the
// same files as part of its own playlist, which Answer mode leaves alone.
function amOwnPlayback() {
  const playing = am?.clip && clipPlayback(am.runId, 'answer');
  return playing && playing.path === am.clip.path ? playing : null;
}

const amClipQuestion = button => button.closest('[data-question]')?.dataset.question;

// Repaints the clip buttons in place: the clip's clock ticks several times a
// second, and a full render would retake focus and scroll each time.
function amPaintClips() {
  const host = $('answer-mode');
  if (!am || !host) return;
  const playing = amOwnPlayback();
  for (const button of host.querySelectorAll('[data-am-clip]')) {
    const live = playing && button.dataset.amClip === am.clip.path
      && amClipQuestion(button) === am.clip.question ? playing : null;
    const state = !live ? 'idle' : live.paused ? 'paused' : 'playing';
    if (button.dataset.state !== state) {
      const label = button.querySelector('.am-clip-label').textContent;
      button.dataset.state = state;
      button.setAttribute('aria-pressed', String(state === 'playing'));
      button.setAttribute('aria-label', `${state === 'playing' ? 'Pause' : state === 'paused' ? 'Resume' : 'Play'} ${label}`);
      button.querySelector('.am-clip-icon').innerHTML = state === 'playing' ? ASSET_ICONS.pause : ASSET_ICONS.play;
    }
    button.querySelector('.am-clip-time').textContent = live
      ? `${clockTime(live.time)}${live.duration !== null ? ` / ${clockTime(live.duration)}` : ''}` : '';
    button.style.setProperty('--am-clip-at', live?.duration ? String(Math.min(1, live.time / live.duration)) : '0');
  }
  const error = am.clip && !clipPlayback(am.runId) && clipError(am.runId);
  for (const row of host.querySelectorAll('.am-clips')) {
    const failed = error && amClipQuestion(row) === am.clip.question;
    row.querySelector('.am-clip-error').textContent = failed ? error : '';
  }
}

function amToggleClip(button) {
  const take = { question: amClipQuestion(button), path: button.dataset.amClip };
  const playing = amOwnPlayback();
  if (playing && am.clip.question === take.question && am.clip.path === take.path) { setClipsPaused(!playing.paused); return; }
  am.clip = take;
  playClips(am.runId, [take.path], (runId, clip) => clipUrl(runId, clip, true), { owner: 'answer' });
}

// A take plays only while its question is on screen.
function amStopClips() {
  if (amOwnPlayback()) stopClips();
}

onClipChange(amPaintClips);
onClipTime(amPaintClips);

// Who left the comment, where, and the code it is about: the round's reason
// for asking, shown the way GitHub shows a review thread.
function amCommentHtml(question, id) {
  const comment = question.comment;
  const where = comment.path ? ` <span class="am-comment-on">on</span> <code>${esc(comment.path)}</code>${comment.line ? ` <span class="am-comment-line">line ${comment.line}</span>` : ''}` : '';
  const hunk = commentHunkHtml(comment.diffHunk, 'am-hunk');
  const author = comment.author || 'A reviewer';
  const why = commentWhyHtml(comment.body, comment);
  return `<p class="am-comment-meta"><span class="am-avatar" aria-hidden="true">${esc(author.charAt(0).toUpperCase())}</span><strong>${esc(author)}</strong>${where}${comment.url ? `<a class="am-comment-link" href="${esc(comment.url)}" target="_blank" rel="noopener">View on GitHub</a>` : ''}</p>
    ${why ? `<div id="${id}">${why}</div>` : `<blockquote class="am-comment" id="${id}">${commentBodyHtml(comment.body)}</blockquote>`}${hunk}`;
}

// The comment Orc drafted, in a box to edit before it goes in the review.
function amDraftHtml(question, id) {
  const draft = question.draft;
  const text = am.answers[question.id]?.draft ?? draft.body;
  return `<div class="am-draft"><label class="am-section" for="${id}-draft">${esc(draft.label)}</label>
    <textarea id="${id}-draft" data-am-draft="${esc(question.id)}" rows="4" maxlength="65536" aria-describedby="${id}-hint">${esc(text)}</textarea>
    ${draft.hint ? `<p class="am-draft-hint" id="${id}-hint">${esc(draft.hint)}</p>` : ''}
    ${am.updated.has(question.id) ? '<p class="am-draft-updated" role="status">Comment updated</p>' : ''}</div>`;
}

function designQuestionHeading(question) {
  const title = question.header ? ` · ${esc(question.header)}` : '';
  const picker = am.set.design.canPick && am.set.sendable
    ? '<span class="am-design-picker">Design model <orc-model-picker aria-label="Design model" floating></orc-model-picker></span>' : '';
  return `<div class="am-design-head"><p class="am-eyebrow">Question ${question.number} of ${am.set.questions.length}${title}</p>${picker}</div>`;
}

function bindDesignPicker(host) {
  const picker = host.querySelector('.am-design-picker orc-model-picker');
  if (!picker) return;
  const current = am;
  const agent = am.set.design.agent;
  const sync = () => {
    picker.selection = { agent, model: current.designModel, hidden: ncAgents().filter(id => id !== agent) };
  };
  ensureLaunchControls().then(sync).catch(() => picker.parentElement.hidden = true);
  picker.addEventListener('change', () => {
    if (am !== current || !picker.choice?.model) return;
    current.designModel = picker.choice.model;
    amSaveDraft();
    sync();
  });
}

function amQuestionHtml(question, position, batch) {
  const answer = am.answers[question.id] || {};
  const id = `am-q-${question.number}`;
  const why = [question.context, question.help].filter(Boolean).map(esc).join(' ')
    + (question.recommendation ? ` <strong>Recommendation:</strong> ${esc(question.recommendation)}` : '');
  const facts = question.facts.length
    ? `<ul class="am-facts">${question.facts.map(fact => `<li data-tone="${esc(fact.tone)}"><span class="am-dot" aria-hidden="true"></span><b>${esc(fact.label)}</b>${fact.detail ? `<span>${esc(fact.detail)}</span>` : ''}</li>`).join('')}</ul>` : '';
  const noun = amNoun();
  const heading = question.comment
    ? `<p class="am-eyebrow">${noun} ${question.number}${question.header ? ` · ${esc(question.header)}` : ''}</p>${amCommentHtml(question, id)}`
    : batch
      ? `<p class="am-sub">${noun} ${question.number}</p><h3 class="am-q" id="${id}">${esc(question.prompt)}?</h3>`
      : am.set.design && !am.set.readOnly
      ? `${designQuestionHeading(question)}<h3 class="am-q" id="${id}">${esc(question.prompt)}?</h3>`
      : `<p class="am-eyebrow">${noun} ${question.number}${question.header ? ` · ${esc(question.header)}` : ''}</p><h3 class="am-q" id="${id}">${esc(question.prompt)}?</h3>`;
  let control;
  if (am.set.readOnly) {
    control = `<div class="am-original-options">${question.options.map(option => `<div class="am-original-option"><strong>${esc(option.label)}${option.recommended ? '<span class="am-pill">Recommended</span>' : ''}</strong>${amOptionNotes(option).map(note => `<p>${esc(note)}</p>`).join('')}</div>`).join('')}${question.other ? '<p class="am-why">A custom answer was also available.</p>' : ''}</div><div class="am-submitted-answer"><strong>Your answer</strong><p>${esc(am.set.submittedAnswers[question.id] || '(no answer)')}</p></div>`;
  } else if (question.type === 'text') {
    const slot = `text:${question.id}`;
    control = `<div class="am-box"${amDropZone()}><textarea class="am-text" data-am-text="${esc(question.id)}" aria-labelledby="${id}" placeholder="${esc(question.placeholder ? `${question.placeholder}…` : 'Write your answer…')}"${amImageAttrs(slot)}>${esc(answer.text || '')}</textarea>${amAttachHtml(slot)}</div>`;
  } else {
    const type = question.type === 'multi' ? 'checkbox' : 'radio';
    const options = question.options.map((option, index) => {
      const key = amKeyFor(position, index);
      const checked = (answer.picked || []).includes(option.label);
      const notes = amOptionNotes(option);
      return `<label class="am-opt">${key ? `<kbd aria-hidden="true">${key}</kbd>` : '<span></span>'}<input type="${type}" name="am-${esc(question.id)}" value="${esc(option.label)}" data-am-pick="${esc(question.id)}"${checked ? ' checked' : ''}${key ? ` aria-keyshortcuts="${key}"` : ''}><span><strong>${esc(option.label)}${option.recommended ? '<span class="am-pill">Recommended</span>' : ''}</strong>${notes.map(note => `<small>${esc(note)}</small>`).join('')}</span><span class="am-tick" aria-hidden="true">✓</span></label>`;
    }).join('');
    const otherKey = amKeyFor(position, question.options.length);
    const multi = question.type === 'multi';
    const otherLabel = multi ? 'Something else, or a note' : 'Something else';
    const otherPlaceholder = multi ? 'Something else, or a note…' : 'Something else…';
    const otherChecked = amOtherSelected(question, answer);
    const otherId = `${id}-other`;
    const other = question.other
      ? `<div class="am-opt am-other${amTakesImages() ? ' has-attach' : ''}"${amDropZone()}><label class="am-other-key" for="${otherId}"><input type="${type}" id="${otherId}" name="am-${esc(question.id)}" value="__other__" data-am-other-pick="${esc(question.id)}"${otherChecked ? ' checked' : ''}${otherKey ? ` aria-keyshortcuts="${otherKey}"` : ''} aria-label="${otherLabel}">${otherKey ? `<kbd aria-hidden="true">${otherKey}</kbd>` : ''}</label>${amLineHtml(`class="am-other-input" data-am-other="${esc(question.id)}" placeholder="${otherPlaceholder}" aria-label="${otherLabel}" autocomplete="off"`, answer.other || '', `other:${question.id}`)}<label class="am-tick" for="${otherId}" aria-hidden="true">✓</label></div>` : '';
    control = `<fieldset class="am-options" data-type="${question.type}" aria-labelledby="${id}">${options}${other}</fieldset>`;
  }
  if (question.draft && question.comment) {
    return `<div class="am-question is-comment is-draft" data-question="${esc(question.id)}">${heading}${amDraftHtml(question, id)}<p class="am-section" id="${id}-ask">${esc(question.prompt)}?</p>${control.replace(`aria-labelledby="${id}"`, `aria-labelledby="${id}-ask"`)}</div>`;
  }
  if (question.comment) {
    const found = why ? `<p class="am-section">What Orc found</p><p class="am-why">${why}</p>` : '';
    return `<div class="am-question is-comment" data-question="${esc(question.id)}">${heading}${found}${facts}<p class="am-section" id="${id}-ask">${esc(question.prompt)}?</p>${control.replace(`aria-labelledby="${id}"`, `aria-labelledby="${id}-ask"`)}</div>`;
  }
  const required = !am.set.readOnly && question.required
    ? `<p class="am-sub">${esc(question.requiredReason || 'Orc needs this answer to continue.')}</p>` : '';
  return `<div class="am-question" data-question="${esc(question.id)}">${heading}${required}${why ? `<p class="am-why">${why}</p>` : ''}${facts}${amClipsHtml(question)}${control}</div>`;
}

// The header's Back to chat is the one way out, so the first step's left slot
// holds no second copy of it.
function amBackButton() {
  return am.step > 0
    ? `<button type="button" class="am-btn ghost" data-am="goto" data-step="${am.step - 1}">${am.set.readOnly ? 'Previous question' : 'Back'}</button>`
    : '';
}

// The action row's left side: the previous step and Skip, beside the primary.
const amActionsStart = (...buttons) => `<span class="am-actions-start">${buttons.join('')}</span>`;

function amStepHtml() {
  const step = am.set.steps[am.step];
  const questions = amStepQuestions(am.step);
  const single = amSingle();
  const batch = questions.length > 1;
  const last = am.step === am.set.steps.length - 1;
  const eyebrow = batch ? `<p class="am-eyebrow">Questions ${questions.map(q => q.number).join(' and ')}</p>
    <div class="am-link">${AM_LINK}<span><strong>These ${questions.length === 2 ? 'two' : questions.length} go together.</strong>${step.reason ? ` ${esc(step.reason)}` : ''}</span></div>` : '';
  const body = batch
    ? `<div class="am-batch" style="--am-columns:${Math.min(questions.length, 3)}">${questions.map((q, position) => amQuestionHtml(q, position, true)).join('')}</div>`
    : amQuestionHtml(questions[0], 0, false);
  if (am.set.readOnly) {
    return `<section class="am-card" aria-labelledby="am-q-${questions[0].number}"><p class="am-sub">Read only · Submitted answers</p>${eyebrow}${body}
      ${last && am.set.submittedNotes ? `<div class="am-submitted-answer"><strong>Your notes</strong><p>${esc(am.set.submittedNotes)}</p></div>` : ''}
      <div class="am-actions">${amActionsStart(amBackButton())}${last ? '<button type="button" class="am-btn primary" data-am="close">Back to chat</button>' : '<button type="button" class="am-btn primary" data-am="next">Next question</button>'}</div></section>`;
  }
  const optional = questions.filter(question => !amMustAnswer(question)).length;
  const skipLabel = am.set.design ? 'Skip interview' : single ? 'Skip question' : optional < questions.length ? 'Skip optional questions'
    : optional === 2 ? 'Skip both for now' : 'Skip for now';
  const skip = optional ? `<button type="button" class="am-btn ghost" data-am="skip"${am.sending ? ' disabled' : ''}>${skipLabel}</button>` : '';
  const direct = single || (amDraftSet(am.set) && last);
  const primary = direct
    ? `<button type="button" class="am-btn primary" data-am="send"${am.sending ? ' disabled' : ''}>${am.sending ? (amDraftSet(am.set) ? 'Saving…' : 'Sending…') : amSendLabel()} <kbd>↵</kbd></button>`
    : `<button type="button" class="am-btn primary" data-am="next">${last ? 'Review answers' : `Next ${amNoun().toLowerCase()}`} <kbd>↵</kbd></button>`;
  return `<section class="am-card" aria-labelledby="am-q-${questions[0].number}">${eyebrow}${body}
    ${single ? amNotesHtml() : ''}
    <p class="am-error" role="alert">${esc(am.error)}</p>
    <div class="am-actions">${amActionsStart(amBackButton(), skip)}${primary}</div>
  </section>`;
}

function amThreadMessages(question) {
  const shown = am.threads.get(question.id) || [];
  const waiting = (am.pendingAsks.get(question.id) || []).filter(ask =>
    shown.filter(entry => entry.who === 'you' && entry.text === ask.text).length <= ask.seen);
  return [...shown, ...waiting.map(ask => ({ who: 'you', text: ask.text, images: ask.images, pending: true }))];
}

function amThreadHtml(question) {
  const messages = amThreadMessages(question);
  if (!messages.length) return '';
  const waiting = messages[messages.length - 1].who === 'you';
  return `<aside class="am-thread" aria-label="About ${amNoun().toLowerCase()} ${question.number}">
    <header><h3>About this ${amNoun().toLowerCase()}</h3><p>Stays with ${amNoun().toLowerCase()} ${question.number}. It is in the chat too.</p></header>
    <div class="am-messages" role="log" aria-live="polite">${messages.map(entry => entry.who === 'you'
      ? `<div class="am-msg is-you">${plainParagraphsHtml(entry.text)}${amMessageImagesHtml(entry.images)}</div>`
      : `<div class="am-msg is-agent"><span class="am-msg-who">${esc(am.agent)}</span>${outsideReplyHtml(entry.text)}</div>`).join('')}
      ${waiting ? `<div class="am-msg is-agent is-waiting">${esc(am.agent)} is answering…</div>` : ''}</div>
  </aside>`;
}

// The attachments an ask carried, shown inline in the thread.
function amMessageImagesHtml(images) {
  const shown = (images || []).map(path => [path, attachmentUrl(path)]).filter(([, url]) => url);
  if (!shown.length) return '';
  return `<div class="am-msg-images">${shown.map(([path, url], index) => {
    const name = path.split('/').pop();
    const kind = attachmentKind(name);
    if (kind === 'file') return fileChipHtml(path, url);
    if (kind === 'video') {
      return `<span class="am-msg-video"><video src="${esc(url)}#t=0.1" controls muted playsinline preload="metadata" aria-label="${esc(name)}"></video></span>`;
    }
    if (kind === 'audio') {
      return `<span class="am-msg-audio"><span class="am-msg-audio-name">${esc(name)}</span><audio src="${esc(url)}" controls preload="metadata" aria-label="${esc(name)}"></audio></span>`;
    }
    return `<a href="${esc(url)}" target="_blank" rel="noopener" title="${esc(name)}"><img src="${esc(url)}" alt="Image ${index + 1}" loading="lazy" width="40" height="40"></a>`;
  }).join('')}</div>`;
}

function amAskHtml(question) {
  if (!am.set.askable) return '';
  const slot = `ask:${question.id}`;
  return `<form class="am-ask${amTakesImages() ? ' has-attach' : ''}" data-am-ask="${esc(question.id)}"${amDropZone()}><span class="am-ask-mark" aria-hidden="true">?</span><label class="sr-only" for="am-ask-input">Ask ${esc(am.agent)} about question ${question.number}</label><textarea rows="1" id="am-ask-input" autocomplete="off" maxlength="2000" placeholder="Ask ${esc(am.agent)} about this ${amNoun().toLowerCase()}. You stay on it."${amTakesImages() ? amImageAttrs(slot, { inline: true }) : ''}></textarea>${amAttachHtml(slot)}<button type="submit" class="am-btn ghost">Ask</button></form>`;
}

// The ask box grows with what is typed up to its CSS max-height (six lines),
// then scrolls inside itself; once it holds more than one line the pill opens
// into a card, its ? mark stays on the first line and its buttons sit on the last. The image tray's own
// sizing honours the same max-height.
function amFitAsk(input) {
  if (!input) return;
  const style = getComputedStyle(input);
  const oneLine = parseFloat(style.lineHeight) + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  autoGrow(input, { maxHeight: parseFloat(style.maxHeight) });
  input.closest('.am-ask')?.classList.toggle('is-multiline', input.offsetHeight > oneLine * 1.5);
}

function amKeysHtml(questions, batch) {
  if (am.set.readOnly) return '<p class="am-keys" aria-hidden="true"><span><kbd>Esc</kbd> back to chat</span></p>';
  const single = amSingle();
  const hasChoices = questions.some(question => question.type !== 'text');
  // While the ask box has focus, Enter asks and Shift+Enter starts a line.
  const askKeys = am.set.askable && !batch ? '<span class="am-keys-ask"><kbd>↵</kbd> ask</span><span class="am-keys-ask"><kbd>Shift</kbd>+<kbd>↵</kbd> new line</span>' : '';
  return `<p class="am-keys" aria-hidden="true">${hasChoices ? `<span><kbd>1</kbd>${batch ? ' and <kbd>A</kbd>' : ''} pick</span>` : ''}<span><kbd>↵</kbd> ${single ? 'send' : 'next'}</span>${am.set.askable && !batch ? '<span><kbd>?</kbd> ask about it</span>' : ''}${askKeys}<span><kbd>Esc</kbd> back to chat</span></p>`;
}

function amReviewHtml() {
  const missing = amMissingSteps();
  const rows = am.set.questions.map(question => {
    const index = am.set.steps.findIndex(step => step.questions.includes(am.set.questions.indexOf(question)));
    const text = amAnswerText(question);
    const asked = amThreadMessages(question).filter(entry => entry.who === 'you').length;
    const images = amAnswerImages(question, am.answers[question.id]).length;
    const words = question.type === 'text' ? (am.answers[question.id]?.text || '').trim() : amActiveOther(question, am.answers[question.id]);
    const withImages = images && words ? `<small>With ${amImagesLabel(images)}</small>` : '';
    return `<li class="${text ? '' : 'is-skipped'}"><span class="am-review-mark" aria-hidden="true"></span><span class="am-review-head">${esc(question.header || `${amNoun()} ${question.number}`)}</span><span class="am-review-answer">${esc(text || (amMustAnswer(question) ? 'Needs an answer' : 'Skipped'))}${withImages}${asked ? `<small>With your ${asked === 1 ? 'question' : `${asked} questions`} about it</small>` : ''}</span><button type="button" class="am-change" data-am="goto" data-step="${index}" data-am-change="${esc(question.id)}">Change<span class="sr-only"> ${esc(question.header || `question ${question.number}`)}</span></button></li>`;
  }).join('');
  const all = am.set.questions.every(amAnswered);
  return `<section class="am-card" aria-labelledby="am-review-title">
    <p class="am-eyebrow">${all ? `All ${am.set.questions.length} answered` : `${am.set.questions.filter(amAnswered).length} of ${am.set.questions.length} answered`}</p>
    <h3 class="am-q" id="am-review-title">Ready to send these to ${esc(am.agent)}?</h3>
    <ol class="am-review-list">${rows}</ol>
    ${amNotesHtml()}
    <p class="am-error" role="alert">${esc(am.error || (missing.length ? `Answer ${missing.length === 1 ? 'the question marked Needs an answer' : 'the questions marked Needs an answer'} before sending.` : ''))}</p>
    <div class="am-actions">${amActionsStart(amBackButton())}<button type="button" class="am-btn primary" data-am="send"${missing.length || am.sending ? ' disabled' : ''}>${am.sending ? 'Sending…' : amSendLabel()} <kbd>↵</kbd></button></div>
  </section>`;
}

// Which control has focus, by the data attribute that survives a repaint.
function amFocusedControl(host) {
  const active = document.activeElement;
  if (!active || !host.contains(active)) return null;
  const attribute = ['data-am-other', 'data-am-other-pick', 'data-am-text', 'data-am-draft', 'data-am-notes', 'data-am-pick', 'data-am-clip', 'data-am-change', 'data-am']
    .find(name => active.hasAttribute(name));
  // Two questions on one step can offer the same take.
  const scope = attribute === 'data-am-clip' ? `[data-question="${CSS.escape(amClipQuestion(active) || '')}"] ` : '';
  const selector = active.id === 'am-ask-input' ? '#am-ask-input'
    : attribute ? `${scope}[${attribute}="${CSS.escape(active.getAttribute(attribute))}"]${active.value && attribute === 'data-am-pick' ? `[value="${CSS.escape(active.value)}"]` : ''}` : null;
  return selector && { selector, start: active.selectionStart, end: active.selectionEnd };
}

// Only move the question pane. scrollIntoView can also pan the whole page
// while WebKit is moving the keyboard, leaving the top of the pane behind.
function amReveal(target) {
  const body = target?.closest('.am-body');
  if (!body) return;
  const bounds = body.getBoundingClientRect();
  const row = target.closest('.am-opt, .am-ask, .am-box') || target;
  const box = row.offsetHeight <= bounds.height ? row.getBoundingClientRect() : target.getBoundingClientRect();
  // Keep Next or Send reachable if the whole row fits above the keyboard.
  const actions = touchKeyboard() && target.closest('.am-card')?.querySelector('.am-actions');
  const end = actions && actions.getBoundingClientRect().bottom;
  const bottom = end && end - box.top <= bounds.height ? end : box.bottom;
  const gap = Math.min(8, Math.max(0, (bounds.height - (bottom - box.top)) / 2));
  if (bottom > bounds.bottom - gap) body.scrollTop += bottom - bounds.bottom + gap;
  else if (box.top < bounds.top + gap) body.scrollTop += box.top - bounds.top - gap;
}

// A software keyboard resizes the pane, and a long draft resizes the field.
// Neither should drag someone back while they're scrolling through the options.
const amEditorLayout = new ResizeObserver(() => amReveal(document.activeElement));
document.addEventListener('focusin', event => {
  const field = event.target;
  if (!am || !amTyping(field) || !field.closest('#answer-mode')) return;
  amEditorLayout.observe(field);
  amEditorLayout.observe(field.closest('.am-body'));
});
document.addEventListener('focusout', () => amEditorLayout.disconnect());

function amRender({ focus = false, change } = {}) {
  if (!am) return;
  const host = $('answer-mode');
  const kept = focus ? null : amFocusedControl(host);
  const scroll = focus ? 0 : host.querySelector('.am-body')?.scrollTop;
  const review = !amSingle() && am.step >= am.set.steps.length;
  const questions = review ? [] : amStepQuestions(am.step);
  const batch = questions.length > 1;
  const thread = !review && questions.length === 1 ? amThreadHtml(questions[0]) : '';
  host.innerHTML = `${amTopHtml()}<div class="am-body">
    <div class="am-stage${batch ? ' is-wide' : ''}${thread ? ' has-thread' : ''}">
      <div class="am-card-column">${review ? amReviewHtml() : amStepHtml()}</div>${thread}
    </div>
    ${!review && questions.length === 1 ? amAskHtml(questions[0]) : ''}
    ${review ? '' : amKeysHtml(questions, batch)}
    ${amTakesImages() ? '<p class="am-images-hint">Paste or drop files into any box, or use its paperclip</p>' : ''}
  </div>${amTakesImages() ? `<input type="file" multiple hidden data-am-file>` : ''}`;
  if (!host.querySelector('.am-attach')) host.querySelector('.am-images-hint')?.remove();
  if (am.set.design) bindDesignPicker(host);
  const askInput = host.querySelector('#am-ask-input');
  if (askInput) askInput.value = am.askDrafts.get(questions[0].id) || '';
  amRestoreImages(host);
  amFitAsk(askInput);
  if (scroll) host.querySelector('.am-body').scrollTop = scroll;
  const log = host.querySelector('.am-messages');
  if (log) log.scrollTop = log.scrollHeight;
  if (kept) {
    const control = host.querySelector(kept.selector);
    control?.focus({ preventScroll: true });
    if (control && typeof kept.start === 'number' && control.setSelectionRange) control.setSelectionRange(kept.start, kept.end);
  }
  amPaintClips();
  if (focus) {
    const question = change ? host.querySelector(`[data-question="${CSS.escape(change)}"]`) : host.querySelector('.am-question');
    let target;
    if (review) {
      target = (!touchKeyboard() && host.querySelector('[data-am="send"]:not(:disabled)')) || host.querySelector('#am-review-title');
    } else if (am.focusOther || (change && question.querySelector('[data-am-other-pick]:checked'))) {
      target = question.querySelector('[data-am-other]');
    } else {
      if (am.set.readOnly || (!change && touchKeyboard())) target = question.querySelector('.am-q');
      target ||= question.querySelector('input:checked') || question.querySelector('input, textarea');
    }
    if (target?.matches('.am-q')) target.tabIndex = -1;
    target?.focus({ preventScroll: true });
    if (change || am.focusOther) amReveal(target);
    am.focusOther = false;
  }
  if (am.error) amReveal(host.querySelector('.am-error'));
}

function amGoTo(step, change) {
  const next = Math.max(0, Math.min(step, amMaxStep()));
  if (next !== am.step) amStopClips();
  am.step = next;
  am.error = '';
  amSaveDraft();
  amRender({ focus: true, change });
  amLoadThreads();
}

// A kept comment needs its words; the server refuses an empty one too.
function amDraftProblem(index) {
  const question = amStepQuestions(index).find(item => item.draft && (am.answers[item.id]?.picked || []).includes(DRAFT_KEEP)
    && !(am.answers[item.id].draft || '').trim());
  if (!question) return false;
  am.error = 'Write the comment, or pick Drop it.';
  if (index !== am.step) { amGoTo(index); am.error = 'Write the comment, or pick Drop it.'; }
  amRender();
  return true;
}

function amNext() {
  if (am.set.readOnly) return amGoTo(am.step + 1);
  if (amDraftSet(am.set)) {
    if (amDraftProblem(am.step)) return;
    return am.step >= am.set.steps.length - 1 ? amSend() : amGoTo(am.step + 1);
  }
  if (amSingle() || am.step >= am.set.steps.length) return amSend();
  if (amImagesUploading()) {
    am.error = 'Wait for the image to finish adding.';
    amRender();
    return;
  }
  const missing = amStepQuestions(am.step).filter(question => amMustAnswer(question) && !amAnswered(question));
  if (missing.length) {
    am.error = missing.length === 1 && amStepQuestions(am.step).length === 1
      ? 'Answer this question before continuing.'
      : `Answer question ${missing.map(q => q.number).join(' and ')} before continuing.`;
    amRender();
    return;
  }
  amGoTo(am.step + 1);
}

// Skipping leaves a question unanswered: the recommendation picked for you
// is dropped, while anything you chose or typed yourself stays.
function amSkip() {
  if (am.set.readOnly) return;
  if (am.step >= am.set.steps.length) return;
  const questions = amStepQuestions(am.step);
  if (questions.every(amMustAnswer)) return;
  if (am.set.design) {
    if (amImagesUploading()) return amSend();
    if (am.set.sendable) return amSendNow(am, true);
    return amCopy(true);
  }
  for (const question of questions) {
    if (question.type !== 'text' && !am.picked.has(question.id)) am.answers[question.id].picked = [];
  }
  amSaveDraft();
  if (amSingle()) return amSend();
  amNext();
}

function amPick(questionId, label, on) {
  if (am.set.readOnly) return;
  const question = am.set.questions.find(item => item.id === questionId);
  const answer = am.answers[questionId];
  if (!question || !answer) return;
  am.picked.add(questionId);
  if (question.type === 'single') {
    answer.picked = on ? [label] : [];
    if (on) answer.otherPicked = false;
  } else {
    answer.picked = on ? [...new Set([...answer.picked, label])] : answer.picked.filter(item => item !== label);
  }
  amClearError();
  amSaveDraft();
}

function amPickOther(questionId, on) {
  if (am.set.readOnly) return;
  const question = am.set.questions.find(item => item.id === questionId);
  const answer = am.answers[questionId];
  if (!question || !answer || !question.other) return;
  am.picked.add(questionId);
  answer.otherPicked = !!on;
  if (question.type === 'single' && on) answer.picked = [];
  amClearError();
  amSaveDraft();
}

function amPickByKey(key) {
  const questions = amStepQuestions(am.step);
  const position = /^[1-9]$/.test(key) ? 0 : AM_LETTERS.includes(key) ? 1 : -1;
  const question = questions[position];
  if (!question || question.type === 'text') return false;
  const index = position === 0 ? Number(key) - 1 : AM_LETTERS.indexOf(key);
  const host = $('answer-mode').querySelector(`[data-question="${CSS.escape(question.id)}"]`);
  if (index === question.options.length && question.other) {
    const toggle = host?.querySelector('[data-am-other-pick]');
    const input = host?.querySelector('[data-am-other]');
    if (!toggle) return false;
    const on = question.type === 'multi' ? !toggle.checked : true;
    toggle.checked = on;
    amPickOther(question.id, on);
    (on && input ? input : toggle).focus({ preventScroll: true });
    amReveal(toggle);
    return true;
  }
  const option = question.options[index];
  const input = option && [...(host?.querySelectorAll('[data-am-pick]') || [])].find(item => item.value === option.label);
  if (!input) return false;
  input.checked = question.type === 'multi' ? !input.checked : true;
  amPick(question.id, option.label, input.checked);
  input.focus({ preventScroll: true });
  amReveal(input);
  return true;
}

async function amSubmit(runId, set, answers, notes, notesImages, delivery, submissionId, designModel) {
  const response = await fetch(`/runs/${encodeURIComponent(runId)}/question-set-submit`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: set.kind, generation: set.generation, answers: amPayloadAnswers(set, answers), notes, delivery,
      ...(designModel && designModel !== set.design?.model ? { designModel } : {}),
      ...(set.notes && notesImages?.length ? { notesImages } : {}),
      ...(submissionId ? { chatSubmission: submissionId } : {}) }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || (amSingleSet(set) ? 'Your answer was not sent.' : 'Your answers were not sent.'));
  return body;
}

function amSend() {
  if (!am || am.set.readOnly || am.sending) return;
  if (amDraftSet(am.set)) {
    const bad = am.set.steps.findIndex((_step, index) => amStepQuestions(index).some(item => item.draft
      && (am.answers[item.id]?.picked || []).includes(DRAFT_KEEP) && !(am.answers[item.id].draft || '').trim()));
    if (bad >= 0) { amDraftProblem(bad); return; }
    return amSaveReview();
  }
  if (amImagesUploading()) {
    am.error = 'Wait for the image to finish adding.';
    amRender();
    return;
  }
  const missing = amMissingSteps();
  if (missing.length) {
    if (amSingle()) {
      const question = am.set.questions[0];
      am.error = question.type === 'text'
        ? 'Write an answer before sending.'
        : 'Pick an answer or write your own before sending.';
    } else {
      am.error = `Answer ${missing.length === 1 ? 'the question marked Needs an answer' : 'the questions marked Needs an answer'} before sending.`;
    }
    amRender();
    return;
  }
  return am.set.sendable ? amSendNow() : amCopy();
}

// Your review's answers save straight into the draft: nothing goes to the
// agent, and the Your review card takes over once they land.
async function amSaveReview() {
  const { runId, set } = am;
  am.sending = true;
  am.error = '';
  amRender();
  const answers = {};
  for (const question of set.questions) {
    const answer = am.answers[question.id] || {};
    answers[question.id] = { picked: answer.picked || [], draft: answer.draft ?? question.draft.body };
  }
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/question-set-submit`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: set.kind, generation: set.generation, answers }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Your answers were not saved.');
    await reloadPrReview(runId);
  } catch (error) {
    if (am?.runId !== runId) return;
    am.sending = false;
    am.error = error.message;
    amRender();
    return;
  }
  amClearDraft(runId, set);
  closeAnswerMode();
  announce('Your review is ready to post');
  // Only a Chat that still shows this run takes the card; by now the view may
  // have moved on to the Your review tab.
  const run = runs.find(item => item.id === runId);
  if (run && answerCardWantedFor === runId) syncAnswerCard(run);
  refresh({ force: true });
}

async function amCopy(skip = false) {
  const runId = am.runId;
  const single = amSingle();
  am.sending = true;
  am.error = '';
  amRender();
  let body;
  try {
    body = await amSubmit(runId, am.set, skip ? {} : am.answers, skip ? '' : am.notes, skip ? [] : am.notesImages, 'copy');
  } catch (error) {
    if (am?.runId !== runId) return;
    am.sending = false;
    am.error = error.message;
    amRender();
    return;
  }
  try { await navigator.clipboard.writeText(body.text || ''); } catch {}
  announce(single ? 'Answer copied. Paste it into the session.' : 'Answers copied. Paste them into the session.');
  if (am?.runId === runId) {
    am.sending = false;
    am.error = single ? 'Copied. Paste the answer into the session.' : 'Copied. Paste the answers into the session.';
    amRender();
  }
}

// The server can hold a send for seconds while the agent's turn settles, so
// nothing here waits for its reply. A refused send reopens the answers.
async function amSendNow(sending = am, skip = false) {
  const { runId, set } = sending;
  const gateAnswers = set.kind === 'clarification' && {
    label: set.label, runId,
    answers: set.questions.map(question => ({
      question: `${question.prompt}?`, answer: amAnswerText(question, ' — other: ', sending.answers) || 'Skipped',
    })),
    notes: set.notes ? sending.notes.trim() || (sending.notesImages.length ? amImagesLabel(sending.notesImages.length) : '') : '',
  };
  closeAnswerMode();
  const pending = gateAnswers ? showSendingAnswers(runId, gateAnswers) : null;
  const sent = markSentQuestions(runId);
  try {
    const receipt = await amSubmit(runId, set, skip ? {} : sending.answers, skip ? '' : sending.notes,
      skip ? [] : sending.notesImages, 'send', pending?.id, sending.designModel);
    pending?.finish(!receipt.idempotent || receipt.chatSubmission === pending.id);
  } catch (error) {
    pending?.finish(false);
    releaseSentQuestions(runId, sent);
    amSendFailed(sending, error.message);
    return;
  }
  amClearDraft(runId, set);
  settleSentQuestions(runId, sent);
  announce(amSingleSet(set) ? 'Answer sent' : 'Answers sent');
  refresh({ force: true });
}

function amSendFailed(sending, message) {
  const run = runs.find(item => item.id === sending.runId);
  const here = decodeURIComponent(location.hash.slice(1).split('/')[0] || '') === sending.runId;
  if (am || !here || !run || !questionsPending(run) || amQuestionsKey(run) !== sending.key) {
    const single = amSingleSet(sending.set);
    showToast(`${single ? 'Answer' : 'Answers'} for ${sending.title} ${single ? 'was' : 'were'} not sent: ${message}`);
    return;
  }
  am = sending;
  am.opener = $('answer-card').querySelector('[data-answer-mode-start]');
  am.error = message;
  amShow();
}

// ---------- asking about a question ----------

// A reply changes the thread, not the editor. Replacing the whole pane here
// loses the keyboard and returns the scroller to the first line of the question.
function amPaintThread(question, sent = false) {
  const input = $('am-ask-input');
  if (input?.form.dataset.amAsk !== question.id) return;
  const body = input.closest('.am-body');
  const stage = body.querySelector('.am-stage');
  const previous = stage.querySelector('.am-thread');
  const edge = previous?.getBoundingClientRect().bottom;
  const bounds = body.getBoundingClientRect();
  const following = edge >= bounds.top && edge <= bounds.bottom + 1;
  const thread = amThreadHtml(question);
  stage.classList.toggle('has-thread', !!thread);
  if (previous) previous.outerHTML = thread;
  else stage.insertAdjacentHTML('beforeend', thread);
  const log = stage.querySelector('.am-messages');
  if (log) log.scrollTop = log.scrollHeight;
  if (sent) {
    if (touchKeyboard()) input.blur();
    else input.focus({ preventScroll: true });
  }
  if (sent || following) amReveal(document.activeElement === input ? input : log);
}

function amThreadFrom(items, question) {
  const out = [];
  let open = false;
  for (const item of items) {
    if (item.kind === 'user') {
      const match = AM_ASK.exec((item.text || '').trim());
      open = !!match && Number(match[1]) === question.number
        && (!question.header || !match[2] || match[2] === question.header);
      if (open) out.push({ who: 'you', text: match[3], ...(item.attachments?.length ? { images: item.attachments } : {}) });
    } else if (open && item.kind === 'assistant' && (item.text || '').trim()) {
      out.push({ who: 'agent', text: item.text });
    }
  }
  return out;
}

async function amLoadThreads() {
  if (!am?.set.askable) return;
  const runId = am.runId;
  let items = null;
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/chat`, { cache: 'no-store' });
    if (response.ok) items = (await response.json()).items || [];
  } catch {}
  if (am?.runId !== runId) return;
  if (items !== null) {
    let changed = false;
    for (const question of am.set.questions) {
      const thread = amThreadFrom(items, question);
      const updated = JSON.stringify(thread) !== JSON.stringify(am.threads.get(question.id) || []);
      am.threads.set(question.id, thread);
      const pending = (am.pendingAsks.get(question.id) || []).filter(ask =>
        thread.filter(entry => entry.who === 'you' && entry.text === ask.text).length <= ask.seen);
      am.pendingAsks.set(question.id, pending);
      if (updated) { changed = true; amPaintThread(question); }
    }
    if (changed && amDraftSet(am.set)) amRefreshDrafts();
  }
  const waiting = amAskWaiting();
  const hold = amAskHoldsByRun.get(runId);
  if (hold) {
    if (waiting) {
      hold.waiting = true;
    } else if (hold.waiting) {
      hold.waiting = false;
      hold.settleUntil = Date.now() + AM_REPLY_SETTLE_MS;
    }
  }
  const run = runs.find(item => item.id === runId);
  const stillRunning = !!hold && run?.meta?.status === 'running';
  clearTimeout(am.askTimer);
  am.askTimer = null;
  if (waiting || stillRunning) am.askTimer = setTimeout(amLoadThreads, AM_ASK_POLL_MS);
}

// An Ask can make the agent redraft a comment. A box the user has not touched
// takes the new words; one they edited keeps theirs.
async function amRefreshDrafts() {
  const { runId } = am;
  let set;
  try { set = await amFetchQuestionSet(runId); } catch { return; }
  if (am?.runId !== runId || set.kind !== am.set.kind || set.generation !== am.set.generation) return;
  let changed = false;
  for (const fresh of set.questions) {
    const question = am.set.questions.find(item => item.id === fresh.id);
    const answer = am.answers[fresh.id];
    if (!question?.draft || !fresh.draft || !answer || question.draft.body === fresh.draft.body) continue;
    const edited = answer.draft !== question.draft.body;
    question.draft.body = fresh.draft.body;
    if (!edited) { answer.draft = fresh.draft.body; am.updated.add(fresh.id); changed = true; }
  }
  if (changed) { amSaveDraft(); amRender(); }
}

function amAskWaiting() {
  return am.set.questions.some(question => {
    const messages = amThreadMessages(question);
    return messages.length && messages[messages.length - 1].who === 'you';
  });
}

async function amAsk(questionId, text, images = []) {
  const question = am.set.questions.find(item => item.id === questionId);
  // The chat shows an ask's words without its image lines; one with only
  // images reads as the server's placeholder.
  const trimmed = text.trim() || (images.length ? amWordless(images) : '');
  if (am.set.readOnly || !question || !trimmed) return;
  const runId = am.runId;
  const lines = images.map(path => `\n${attachmentLine(path)}`).join('');
  const message = `About question ${question.number}${question.header ? ` (${question.header})` : ''}: ${trimmed}${lines}`;
  const seen = (am.threads.get(question.id) || []).filter(entry => entry.who === 'you' && entry.text === trimmed).length
    + (am.pendingAsks.get(question.id) || []).filter(ask => ask.text === trimmed).length;
  const pendingEntry = { text: trimmed, seen, ...(images.length ? { images } : {}) };
  am.pendingAsks.set(question.id, [...(am.pendingAsks.get(question.id) || []), pendingEntry]);
  const hold = { phase: am.phase, sawRunning: false, waiting: true, settleUntil: 0 };
  amAskHoldsByRun.set(runId, hold);
  amPaintThread(question, true);
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/chat-send`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Your question was not sent.');
  } catch (error) {
    if (am?.runId === runId) {
      am.pendingAsks.set(question.id, (am.pendingAsks.get(question.id) || []).filter(item => item !== pendingEntry));
      if (!am.askDrafts.get(question.id)) am.askDrafts.set(question.id, text);
      if (images.length && !(am.askImages.get(question.id) || []).length) am.askImages.set(question.id, images);
      if (!amAskWaiting() && amAskHoldsByRun.get(runId) === hold) amAskHoldsByRun.delete(runId);
      am.error = error.message;
      amRender();
    } else if (amAskHoldsByRun.get(runId) === hold) {
      amAskHoldsByRun.delete(runId);
      reflectRunChange(runId);
    }
    return;
  }
  if (am?.runId === runId) {
    clearTimeout(am.askTimer);
    am.askTimer = setTimeout(amLoadThreads, 600);
  }
}

// ---------- events ----------

function amTyping(target) {
  return target.matches?.('textarea, input[type="text"]');
}

document.addEventListener('click', event => {
  const host = $('answer-mode');
  const clip = event.target.closest?.('#answer-mode [data-am-clip]');
  if (am && clip) { amToggleClip(clip); return; }
  // Opening the picker isn't a choice. amSyncImages selects Something else
  // once a file lands, so cancelling leaves the checked option alone.
  const attach = event.target.closest?.('#answer-mode [data-am-attach]');
  if (am && attach) {
    am.attachSlot = attach.dataset.amAttach;
    host.querySelector('[data-am-file]')?.click();
    return;
  }
  const radio = event.target.closest?.('#answer-mode input[type="radio"][data-am-pick]');
  if (am && radio?.checked && !am.picked.has(radio.dataset.amPick)) {
    amPick(radio.dataset.amPick, radio.value, true);
  }
  const otherToggle = event.target.closest?.('#answer-mode [data-am-other-pick]');
  if (am && otherToggle?.checked) {
    if (!am.picked.has(otherToggle.dataset.amOtherPick)) {
      amPickOther(otherToggle.dataset.amOtherPick, true);
    }
    otherToggle.closest('.am-other')?.querySelector('[data-am-other]')?.focus({ preventScroll: true });
  }
  const otherInput = event.target.closest?.('#answer-mode [data-am-other]');
  if (am && otherInput) {
    const toggle = otherInput.closest('.am-other')?.querySelector('[data-am-other-pick]');
    if (toggle && !toggle.checked) {
      toggle.checked = true;
      amPickOther(otherInput.dataset.amOther, true);
    }
  }
  const otherRow = event.target.closest?.('#answer-mode .am-other');
  if (am && otherRow && !event.target.closest('.am-other-key, .am-tick, [data-am-other-pick], [data-am-other], .orc-attachment')) {
    const toggle = otherRow.querySelector('[data-am-other-pick]');
    const input = otherRow.querySelector('[data-am-other]');
    if (toggle && !toggle.checked) {
      toggle.checked = true;
      amPickOther(toggle.dataset.amOtherPick, true);
    }
    input?.focus({ preventScroll: true });
  }
  const action = event.target.closest?.('#answer-mode [data-am]');
  if (!am || !action || !host.contains(action)) return;
  const name = action.dataset.am;
  if (name === 'close') closeAnswerMode();
  else if (name === 'next') amNext();
  else if (name === 'skip') amSkip();
  else if (name === 'send') amSend();
  else if (name === 'goto') amGoTo(Number(action.dataset.step), action.dataset.amChange);
});

document.addEventListener('change', event => {
  const picker = event.target.closest?.('#answer-mode [data-am-file]');
  if (am && picker) {
    const field = am.attachSlot && amImageBox(am.attachSlot);
    if (field && picker.files.length) {
      amImageLimit.attach(field, picker.files);
      field.focus({ preventScroll: true });
    }
    picker.value = '';
    return;
  }
  const input = event.target.closest?.('#answer-mode [data-am-pick]');
  if (am && input) { amPick(input.dataset.amPick, input.value, input.checked); return; }
  const other = event.target.closest?.('#answer-mode [data-am-other-pick]');
  if (am && other) amPickOther(other.dataset.amOtherPick, other.checked);
});

// What a box held before this input event, by the answer it writes to.
function amTypedValue(field) {
  if (field.dataset.amOther) return am.answers[field.dataset.amOther]?.other || '';
  if (field.dataset.amText) return am.answers[field.dataset.amText]?.text || '';
  if ('amNotes' in field.dataset) return am.notes;
  return null;
}

// The shared tray says an image came or went with an input event on its box.
// Only a box it has taken up holds its images; one drawn a moment ago has not
// been given them back yet.
function amSyncImages(field) {
  if (!('orcAttachments' in field.dataset)) return;
  const slot = field.dataset.amImages;
  const images = trayImages(field);
  if (JSON.stringify(images) === JSON.stringify(amSlotImages(slot))) return;
  amSetSlotImages(slot, images);
  const [kind, id] = amSlot(slot);
  // An image in Something else answers with it, as typing there does.
  const toggle = kind === 'other' && images.length ? field.closest('.am-other')?.querySelector('[data-am-other-pick]') : null;
  if (toggle && !toggle.checked) {
    toggle.checked = true;
    amPickOther(id, true);
  } else if (kind !== 'ask') {
    amClearError();
    amSaveDraft();
  }
}

document.addEventListener('input', event => {
  if (!am) return;
  const target = event.target;
  // A one-line box stays one line: pasted line breaks become spaces.
  if (target.matches?.('#answer-mode .am-other-input') && /[\r\n]/.test(target.value)) {
    const caret = target.selectionStart;
    target.value = target.value.replace(/\r?\n|\r/g, ' ');
    target.setSelectionRange(caret, caret);
  }
  if (target.id === 'am-ask-input') {
    am.askDrafts.set(target.form.dataset.amAsk, target.value);
    amFitAsk(target);
  }
  if (target.matches?.('#answer-mode textarea[data-am-images]')) {
    amSyncImages(target);
    // The tray also says a box changed when it gives a redrawn box its images
    // back or an upload starts; the words are the same, so nothing was typed.
    if (target.value === amTypedValue(target)) return;
  }
  if (target.matches?.('#answer-mode [data-am-other]')) {
    const id = target.dataset.amOther;
    am.answers[id].other = target.value;
    const toggle = target.closest('.am-other')?.querySelector('[data-am-other-pick]');
    if (target.value && toggle && !toggle.checked) {
      toggle.checked = true;
      amPickOther(id, true);
    } else {
      amClearError();
      amSaveDraft();
    }
  } else if (target.matches?.('#answer-mode [data-am-text]')) {
    am.answers[target.dataset.amText].text = target.value;
    amClearError();
    amSaveDraft();
  } else if (target.matches?.('#answer-mode [data-am-draft]')) {
    const id = target.dataset.amDraft;
    am.answers[id].draft = target.value;
    am.updated.delete(id);
    target.closest('.am-draft')?.querySelector('.am-draft-updated')?.remove();
    amClearError();
    amSaveDraft();
  } else if (target.matches?.('#answer-mode [data-am-notes]')) {
    am.notes = target.value;
    amSaveDraft();
  }
});

document.addEventListener('submit', event => {
  const form = event.target.closest?.('#answer-mode [data-am-ask]');
  if (!am || !form) return;
  event.preventDefault();
  const input = form.querySelector('#am-ask-input');
  if (window.orcTextareaUploading?.(input)) {
    am.error = 'Wait for the image to finish adding.';
    amRender();
    return;
  }
  const text = input.value;
  const images = am.askImages.get(form.dataset.amAsk) || [];
  if (!text.trim() && !images.length) return;
  input.value = '';
  amFitAsk(input);
  am.askDrafts.delete(form.dataset.amAsk);
  am.askImages.delete(form.dataset.amAsk);
  window.orcClearAttachments?.(input);
  amAsk(form.dataset.amAsk, text, images);
});

document.addEventListener('keydown', event => {
  if (!am || event.defaultPrevented || event.isComposing) return;
  const host = $('answer-mode');
  if (!host.contains(event.target) && event.target !== document.body) return;
  if (event.target.closest?.('.am-design-picker')) return;
  const review = !amSingle() && am.step >= am.set.steps.length;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeAnswerMode();
    return;
  }
  if (am.set.readOnly) return;
  if (event.key === 'Enter') {
    const chord = event.metaKey || event.ctrlKey;
    const target = event.target;
    if (!chord && target.matches('textarea:not([data-am-other])') && touchKeyboard()) return;
    // A one-line box takes no line break.
    if (!chord && (event.shiftKey || event.altKey) && target.matches('[data-am-other]')) { event.preventDefault(); return; }
    // Option+Enter starts a line in the ask box too; Chromium types nothing for it.
    if (!chord && event.altKey && !event.shiftKey && target.id === 'am-ask-input') {
      event.preventDefault();
      if (!document.execCommand('insertText', false, '\n')) {
        target.setRangeText('\n', target.selectionStart, target.selectionEnd, 'end');
        target.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    if (!chord && (event.shiftKey || event.altKey || target.closest('button'))) return;
    if (!chord && amTyping(target) && !target.matches('[data-am-other], [data-am-text], [data-am-notes], #am-ask-input')) return;
    event.preventDefault();
    if (event.repeat) return;
    if (target.id === 'am-ask-input') target.form?.requestSubmit();
    else amNext();
    return;
  }
  if (amTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === '?' && !review) {
    const input = host.querySelector('#am-ask-input');
    if (input) { event.preventDefault(); input.focus(); }
  } else if (!review && event.key.length === 1 && amPickByKey(event.key.toLowerCase())) {
    event.preventDefault();
  }
});

document.addEventListener('keydown', event => {
  const host = $('answer-card');
  if (!amCardKeys || am || !host || host.hidden || event.defaultPrevented || event.isComposing
    || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.target === document.body || host.contains(event.target)) amCardKeys(event);
});

window.addEventListener('resize', () => { if (am) placeAnswerMode(); });
window.addEventListener('hashchange', () => {
  if (am && decodeURIComponent(location.hash.slice(1).split('/')[0] || '') !== am.runId) closeAnswerMode({ restoreFocus: false });
});
