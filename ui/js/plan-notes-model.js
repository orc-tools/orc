import { CHAT_KEY, esc } from './core.js';
import { attachmentKind, attachmentName } from './chat-timeline.js';
import { FILE_ICON } from './attachment-file.js';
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

// A step's run, its Start and its state sit inside the plan's document, in
// elements marked `data-plan-live`. They come and go as runs move, so they are
// never part of the text a note is anchored in.
const PLAN_LIVE = '[data-plan-live]';
export function planPlainText(node) {
  if (node.nodeType === 3) return node.nodeValue;
  if (node.matches?.(PLAN_LIVE)) return '';
  if (!node.querySelector?.(PLAN_LIVE)) return node.textContent;
  return [...node.childNodes].map(planPlainText).join('');
}

// What the plan's one text box does now. `launch` is what the plan page can
// start or follow: `go` when it has a button to show, `starting` from Start
// until the run is listed, `builds` when the build's model can be picked, and
// `build` for the run now building the plan, with `takes` when that run can be
// messaged, and `failed` when the last message to it did not surely arrive.
// `editable` is whether the plan takes notes, `typed` whether the box
// holds words or attachments, and `sending` lasts until a revision is recorded.
//
// `to` is who a message goes to and `send` its button; `go` is '' when Start
// (or Open Chat) is away, 'quiet' beside Revise plan, else 'plain'.
export function planBoxAction({ launch, editable = false, revising = false, typed = false, saved = 0, sending = false }) {
  const { go = false, starting = false, builds = false, build = null, failed = false } = launch;
  const to = build ? (build.takes ? 'build' : '') : editable ? 'plan' : '';
  const base = { to, field: Boolean(to), state: Boolean(build), pill: '', ship: false, go: '', send: '', inert: false };
  const shown = result => ({ ...result, shown: Boolean(result.field || result.go || result.state) });
  const resting = { ...base, pill: builds ? 'build' : '', ship: true, go: go ? 'plain' : '' };
  if (starting) return shown({ ...resting, inert: true });
  if (to === 'build') return shown(typed ? { ...base, ship: true, go: failed && go ? 'plain' : '', send: 'Send to Chat' } : resting);
  if (to === 'plan') {
    const send = revising ? 'Send follow-up' : 'Revise plan';
    if (typed || sending) return shown({ ...base, pill: 'session', send });
    if (saved && !revising) return shown({ ...resting, go: go ? 'quiet' : '', send });
  }
  return shown(resting);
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
export const planSavedNotes = state => (state?.drafts || []).filter(onPlan);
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
  return { id: item.id, anchor: item.anchor || {}, page: item.artifact?.component === 'Changes' ? 'Changes' : item.artifact?.label || '', body: item.body || '',
    ...(item.artifact?.component === 'Changes' ? { artifactKey: item.artifact.key } : {}),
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
function revisionModel(group, replies, keep) {
  const first = group[0];
  const last = group.at(-1);
  return {
    id: last.id,
    chatBatchId: first.id,
    stage: 'answered',
    sentAt: first.state?.deliveredAt || first.createdAt || '',
    doneAt: last.state?.completedAt || last.manifest?.completedAt || '',
    overallNote: typeof last.overallNote === 'string' ? last.overallNote.trim() : '',
    items: group.flatMap(batch => (batch.items || []).filter(keep).map(item => mapBatchItem(item, replies))),
  };
}

export function planNotesModel(state, { historyOnly = false, keep = onPlan } = {}) {
  const drafts = historyOnly ? [] : (state?.drafts || []).filter(keep);
  const batches = (state?.batches || []).filter(batch => (batch.items || []).some(keep));
  if (!batches.length) return { drafts, sent: null, earlier: [] };
  const replies = batchReplies(state);
  const groups = revisionGroups(batches.filter(isDoneBatch));
  const numbered = list => list.map((group, index) => ({ ...revisionModel(group, replies, keep), n: index + 1 }));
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
          return (batch.items || []).filter(keep).map(item => mapBatchItem(item, replies, { queued }));
        }),
        ...(retryBatch ? { retry: { id: retryBatch.id, count: retryBatch.items.filter(keep).length } } : {}),
      },
    };
  }
  const last = batches.at(-1);
  if (!isDoneBatch(last)) return { drafts, earlier: numbered(groups), sent: sentBatch(state, last, keep) };
  const current = revisionModel(groups.pop(), replies, keep);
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
export const planSavedSummary = count => `${count} saved note${count === 1 ? '' : 's'}`;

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

export function planNoteAttachmentsLabel(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return '';
  const kinds = new Set(list.map(attachmentKind));
  if (kinds.size > 1) return `${list.length} attachments`;
  const [kind] = kinds;
  if (kind === 'video') return `${list.length} video${list.length === 1 ? '' : 's'}`;
  if (kind === 'file') return list.length === 1 ? attachmentName(list[0]) : `${list.length} files`;
  if (kind === 'audio') return `${list.length} audio clip${list.length === 1 ? '' : 's'}`;
  return planNoteImagesCount(list.length);
}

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

// A small thumbnail for a note's first attachment and how many it has; a click
// opens them in the picture viewer (or the shared dialog for anything else).
function imagesHtml(runId, id, images) {
  if (!images.length) return '';
  const firstKind = attachmentKind(images[0]);
  const hasMedia = images.some(item => attachmentKind(item) !== 'image');
  const label = planNoteAttachmentsLabel(images);
  const thumb = firstKind === 'video'
    ? '<span class="plan-notes-thumb-video" aria-hidden="true"><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M9 6.5v11l9-5.5z"/></svg></span>'
    : firstKind === 'audio'
      ? '<span class="plan-notes-thumb-audio" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2.5 6.5v3M6 3.5v9M9.5 5v6M13 7v2"/></svg></span>'
      : firstKind === 'file' ? `<span class="plan-notes-thumb-file" aria-hidden="true">${FILE_ICON}</span>`
      : `<img src="${esc(planNoteImageUrl(runId, images[0]))}" alt="" loading="lazy" width="32" height="20">`;
  return `<button type="button" class="plan-notes-images"${hasMedia ? ' data-has-media="1"' : ''} data-plan-note-images="${esc(id)}"
      aria-label="Open ${esc(label)}">
    ${thumb}
    <span>${esc(label)}</span></button>`;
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
    const whole = pages ? item.page || 'The whole page' : item.page === 'Changes' ? 'All changes' : undefined;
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

// A note's attachments in the picture viewer (ui/js/palette.js), or the
// shared dialog when any attachment is something else.
export function openNoteImages(runId, note) {
  const items = noteImages(note).map((image, index, all) => {
    const kind = attachmentKind(image);
    const name = image.split('/').pop();
    const label = kind === 'image' ? `Note image ${index + 1} of ${all.length}: ${name}` : name;
    return { src: planNoteImageUrl(runId, image), alt: label, label, kind };
  });
  if (!items.length) return;
  if (items.some(item => item.kind !== 'image') && window.orcOpenMediaLightbox) {
    window.orcOpenMediaLightbox(items, 0);
    return;
  }
  window.postMessage({ type: 'orc-lightbox', items, i: 0 }, location.origin);
}
