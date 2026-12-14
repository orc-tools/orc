import { CHAT_KEY, esc } from './core.js';
import { outsideMarkdownHtml } from './user-markdown.js';
import { runRefsHtml } from './run-refs.js';

export const NOTES_ARTIFACT = 'planning/planning.html';
export const NOTES_SOURCE = 'planning/planning.mdx';
// The notes each plan page's pictures carry, for the picture viewer: keyed by
// the page's root element, and gone when the page is.
export const planPictureNotes = new WeakMap();
export const QUOTE_LIMIT = 300;
const CONTEXT = 80;
// Images one note may carry: FEEDBACK_IMAGES_MAX in ui/serve.py.
export const NOTE_IMAGES_MAX = 6;
export const ANSWER_LABELS = {
  applied: 'Changed', answered: 'Answered', declined: 'Not changed',
  'needs-input': 'Needs your answer', 'stale-anchor': 'Could not find this part', failed: 'Failed',
};

export const planNoteQuote = (text, limit = 90) => {
  const plain = String(text || '').replace(/\s+/g, ' ').trim();
  return plain.length > limit ? `${plain.slice(0, limit - 1).replace(/\s+\S*$/, '')}…` : plain;
};

// Where a part sits in the plan's text, with enough either side to find it
// again after the plan changes.
export function planNoteAnchor(fullText, start, text, headingPath = []) {
  const exact = String(text || '').slice(0, QUOTE_LIMIT);
  return {
    exact, start, end: start + exact.length,
    prefix: fullText.slice(Math.max(0, start - CONTEXT), start),
    suffix: fullText.slice(start + exact.length, start + exact.length + CONTEXT),
    headingPath,
  };
}

// The path inside the run folder that a picture's address names, or ''.
export function planNoteImagePath(src, runId) {
  let path = '';
  try { path = new URL(src, 'http://orc.invalid/').pathname; } catch { return ''; }
  const prefix = `/runs/${encodeURIComponent(runId)}/`;
  if (!path.startsWith(prefix)) return '';
  try { return decodeURIComponent(path.slice(prefix.length)); } catch { return ''; }
}

const onPlan = entry => entry?.artifact?.key === NOTES_ARTIFACT;
const isDoneBatch = batch => (batch.state?.status || 'created') === 'complete' || Boolean(batch.manifest);
export const planBatchStamp = value => {
  const parsed = Date.parse(String(value || '').replace(/(\.\d{3})\d+/, '$1'));
  return Number.isFinite(parsed) ? parsed : NaN;
};
const batchCompletedStamp = batch => planBatchStamp(batch.state?.completedAt || batch.manifest?.completedAt);

const batchReplies = state => new Map((state?.events || [])
  .filter(event => event.kind === 'reply' && event.actor === 'agent')
  .map(event => [event.replyTo || event.threadId, event]));

function mapBatchItem(item, replies, extra = {}) {
  const reply = replies.get(item.id) || replies.get(item.threadId);
  return { id: item.id, anchor: item.anchor || {}, page: item.artifact?.label || '', body: item.body || '',
    wholePlan: onPlan(item) && !item.anchor?.exact && !item.anchor?.spot,
    images: noteImages(item), reply: reply?.body || reply?.reply || '', status: reply?.status || '', ...extra };
}

function sentBatch(state, batch, keep = () => true) {
  const replies = batchReplies(state);
  const status = batch.state?.status || 'created';
  const done = isDoneBatch(batch);
  return {
    id: batch.id,
    // Frozen but never handed to the session: the reader can send it again.
    stage: done ? 'answered' : status === 'created' ? 'unsent' : 'revising',
    // When the session took the notes, which the revising timer counts from.
    sentAt: batch.state?.deliveredAt || batch.createdAt || '',
    overallNote: typeof batch.overallNote === 'string' ? batch.overallNote.trim() : '',
    items: (batch.items || []).filter(keep).map(item => mapBatchItem(item, replies)),
  };
}

// The revisions Orc finished, oldest first. A batch sent while the one before
// it was still being worked on belongs to the same revision pass, so its notes
// and answers show together.
function revisionGroups(done) {
  const groups = [];
  for (const batch of done) {
    const group = groups.at(-1);
    const ended = group ? batchCompletedStamp(group.at(-1)) : NaN;
    const started = planBatchStamp(batch.createdAt || batch.state?.deliveredAt);
    if (group && Number.isFinite(ended) && Number.isFinite(started) && started < ended) group.push(batch);
    else groups.push([batch]);
  }
  return groups;
}

// One finished revision as the notes box shows it: every note in it with
// Orc's answer, opened in Chat at the turn that took its first batch.
function revisionModel(group, replies) {
  const first = group[0];
  const last = group.at(-1);
  return {
    id: last.id,
    chatBatchId: first.id,
    stage: 'answered',
    sentAt: first.state?.deliveredAt || first.createdAt || '',
    doneAt: last.state?.completedAt || last.manifest?.completedAt || '',
    overallNote: typeof last.overallNote === 'string' ? last.overallNote.trim() : '',
    items: group.flatMap(batch => (batch.items || []).filter(onPlan).map(item => mapBatchItem(item, replies))),
  };
}

export function planNotesModel(state, { historyOnly = false } = {}) {
  const drafts = historyOnly ? [] : (state?.drafts || []).filter(onPlan);
  const batches = (state?.batches || []).filter(batch => (batch.items || []).some(onPlan));
  if (!batches.length) return { drafts, sent: null, earlier: [] };
  const replies = batchReplies(state);
  const groups = revisionGroups(batches.filter(isDoneBatch));
  const numbered = list => list.map((group, index) => ({ ...revisionModel(group, replies), n: index + 1 }));
  if (historyOnly) {
    const revisions = numbered(groups).filter(revision => revision.items.some(item => item.reply || item.status));
    return { drafts, sent: revisions.pop() || null, earlier: revisions };
  }
  const active = batches.filter(batch => !isDoneBatch(batch) && (batch.state?.status || 'created') !== 'created');
  if (active.length) {
    // A batch done before a follow-up sent during it is part of the revision
    // still running, so it is not an earlier one yet.
    const started = planBatchStamp(active[0].createdAt || active[0].state?.deliveredAt);
    const ended = groups.length ? batchCompletedStamp(groups.at(-1).at(-1)) : NaN;
    if (Number.isFinite(started) && Number.isFinite(ended) && started < ended) groups.pop();
    const unsent = batches.filter(batch => !isDoneBatch(batch) && (batch.state?.status || 'created') === 'created');
    const retryBatch = unsent.at(-1) || null;
    return {
      drafts,
      earlier: numbered(groups),
      sent: {
        id: active.at(-1).id,
        stage: 'revising',
        // When the revision began, which the revising timer counts from.
        sentAt: active[0].state?.deliveredAt || active[0].createdAt || '',
        items: active.flatMap((batch, batchIndex) => {
          const queued = (batch.state?.status || 'created') === 'delivered'
            && (batchIndex > 0 || batch.state?.queued === true);
          return (batch.items || []).filter(onPlan).map(item => mapBatchItem(item, replies, { queued }));
        }),
        ...(retryBatch ? { retry: { id: retryBatch.id, count: retryBatch.items.filter(onPlan).length } } : {}),
      },
    };
  }
  const last = batches.at(-1);
  if (!isDoneBatch(last)) return { drafts, earlier: numbered(groups), sent: sentBatch(state, last, onPlan) };
  const current = revisionModel(groups.pop(), replies);
  return { drafts, earlier: numbered(groups), sent: current };
}

// One batch of notes as sent, on whichever pages they were left, with Orc's
// answer to each once it has them; null when the server holds no such batch.
// Chat opens these from the turn that handed the batch to the session.
export function feedbackBatchModel(state, batchId) {
  const batch = (state?.batches || []).find(entry => entry?.id === batchId);
  return batch ? sentBatch(state, batch) : null;
}

// First readable line a notes handoff badge previews: the overall message
// when the batch carries one, otherwise the first note with text. Newlines
// and repeated spaces collapse to single spaces; image-only or missing
// batches return ''.
export function feedbackBatchPreview(batch) {
  if (!batch) return '';
  const collapse = text => String(text || '').replace(/\s+/g, ' ').trim();
  const overall = collapse(batch.overallNote);
  if (overall) return overall;
  for (const item of batch.items || []) {
    const body = collapse(item?.body);
    if (body) return body;
  }
  return '';
}

export const planNotesCount = count => `${count} note${count === 1 ? '' : 's'}`;
export const planQueuedSummary = count => `${planNotesCount(count)} queued`;
export const planReviseLabel = count => `Revise plan (${count})`;

function answerLabel(item) {
  if (item.status === 'stale-anchor' && item.wholePlan) {
    return item.reply?.trim() ? 'Answered on an earlier version · Plan unchanged' : 'Earlier version · Plan unchanged';
  }
  return ANSWER_LABELS[item.status] || 'Answered';
}

// The outcomes a batch of answers came to, once each, in the order first met:
// what the folded answers line shows after the count.
export function planNotesOutcomes(items) {
  const seen = new Map();
  for (const item of items || []) {
    const label = answerLabel(item);
    if (!seen.has(label)) seen.set(label, { status: item.status || '', label });
  }
  return [...seen.values()];
}

// Open in Chat: the run's Chat at the turn that handed this batch to the
// session, which names it (ui/artifact_feedback.py delivery_text).
export const planNotesChatHash = (runId, batchId) =>
  `#${encodeURIComponent(runId)}/${CHAT_KEY}?feedback=${encodeURIComponent(batchId)}`;

// The id of that turn among a Chat's loaded messages, or null.
export function planNotesTurn(batchId, ...parts) {
  const named = `batch \`${batchId}\``;
  for (const items of parts) {
    for (const item of items?.values?.() || []) {
      if (item?.kind === 'user' && String(item.text || '').includes(named)) return item.id;
    }
  }
  return null;
}
export const planNoteImagesCount = count => `${count} image${count === 1 ? '' : 's'}`;

// A note's images, as the server keeps them: `attachments/<name>` in the run.
export const noteImages = note => (Array.isArray(note?.images) ? note.images : [])
  .filter(image => typeof image === 'string' && /^attachments\/[^/]+$/.test(image));

export const planNoteImageUrl = (runId, image) =>
  `/runs/${encodeURIComponent(runId)}/attachments/${encodeURIComponent(image.slice('attachments/'.length))}`;

// How long Orc has been revising, as a clock reads it: 0:42, 12:05, 1:02:09.
export function planNotesElapsed(since, now = Date.now()) {
  // The server writes microseconds, which not every engine parses.
  const from = Date.parse(String(since || '').replace(/(\.\d{3})\d+/, '$1'));
  if (!Number.isFinite(from)) return '';
  const total = Math.max(0, Math.floor((now - from) / 1000));
  const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  const pad = value => String(value).padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${Math.floor(total / 60)}:${pad(seconds)}`;
}

// When a revision ended, in the reader's own clock as Chat writes it
// (ui/js/chat.js TIME): the time today, else the day and time.
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const DAY_CLOCK = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export function planRevisionTime(at, now = Date.now()) {
  const stamp = planBatchStamp(at);
  if (!Number.isFinite(stamp)) return '';
  const day = date => new Date(date).toDateString();
  return (day(stamp) === day(now) ? CLOCK : DAY_CLOCK).format(stamp);
}

export const planNoteLabel = (anchor, whole = 'The whole plan') => (anchor?.spot ? `Picture: ${anchor.exact || anchor.spot.image}` : anchor?.exact || whole);

// A small picture of a note's first image and how many it has; a click
// opens them all in the picture viewer.
function imagesHtml(runId, id, images) {
  if (!images.length) return '';
  return `<button type="button" class="plan-notes-images" data-plan-note-images="${esc(id)}"
      aria-label="Open ${planNoteImagesCount(images.length)}">
    <img src="${esc(planNoteImageUrl(runId, images[0]))}" alt="" loading="lazy" width="32" height="20">
    <span>${planNoteImagesCount(images.length)}</span></button>`;
}

// What a note says: its words, when it has any, and its pictures. A run id
// in it reads as the run's badge, as in Chat.
export const planNoteBodyHtml = (runId, note) => `${note.body ? `<p class="plan-notes-body">${runRefsHtml(esc(note.body))}</p>` : ''}${imagesHtml(runId, note.id, noteImages(note))}`;

export const planStateHtml = (status, label) =>
  `<span class="plan-notes-state" data-state="${esc(status)}">${esc(label)}</span>`;

function planReplyHtml(reply) {
  const text = String(reply ?? '');
  const html = outsideMarkdownHtml(text, { planReply: true, breaks: true, tableClass: 'plan-reply-table' });
  return html?.trim() || runRefsHtml(esc(text)).replace(/\r?\n/g, '<br>');
}

// The notes of a sent batch, each under the part it was left on, with Orc's
// answer once it has one. Chat names the page each note was on, since a batch
// there can come from any page; a note on no part names just the page.
export function sentNotesHtml(runId, items, { pages = false } = {}) {
  return `<ol class="plan-notes-answers">${items.map(item => {
    const whole = pages ? item.page || 'The whole page' : undefined;
    const asked = planNoteQuote(planNoteLabel(item.anchor, whole), 60);
    const page = pages && item.page && item.anchor?.exact ? `${item.page} · ` : '';
    const answered = item.reply || item.status;
    return `<li>
      <p class="plan-notes-asked">${esc(page + asked)}</p>
      ${planNoteBodyHtml(runId, item)}
      ${answered ? `<div class="plan-notes-reply">${planStateHtml(item.status, answerLabel(item))} ${planReplyHtml(item.reply)}</div>` : ''}
    </li>`;
  }).join('')}</ol>`;
}

// A note's pictures in the picture viewer (ui/js/palette.js).
export function openNoteImages(runId, note) {
  const items = noteImages(note).map((image, index, all) => ({
    src: planNoteImageUrl(runId, image), alt: `Note image ${index + 1} of ${all.length}: ${image.split('/').pop()}` }));
  if (items.length) window.postMessage({ type: 'orc-lightbox', items, i: 0 }, location.origin);
}
