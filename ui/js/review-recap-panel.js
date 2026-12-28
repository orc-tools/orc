// ---- side panel: a review's recap ----
// A review of a PR (route local-review) shows its published recap in the
// side panel's Review tab (pr-panel.js), beside the conversation that made it.
// The model comes from /api/runs/<id>/review-recap (local_review.panel_model),
// the same one the old recap page is written from, so both say the same thing.

import { $, CHAT_KEY, esc, fileUrl } from './core.js';
import { closeSidePanelSheet } from './panel-navigation.js';
import { reviewTabAvailable, reviewTabHref } from './pr-review-state.js';
import { askAboutInReview } from './review-chat.js';
import { unreadCount, unreadFilesHtml } from './run-checks.js';

const POSTED = { REQUEST_CHANGES: 'Changes requested', COMMENT: 'Commented', APPROVE: 'Approved' };
const OPEN_STATUSES = ['awaiting-gate', 'running'];

// BEGIN TESTABLE: review recap panel
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// What the verdict card says about your review of the PR, and whether it
// offers Open your review. `draft` is Chat's Your review card model
// (pr_review_draft.card_model), null when the run drafted none.
function yourReviewLine(draft, status) {
  if (draft?.posted) {
    const label = POSTED[draft.posted.event] || 'Posted';
    return { open: false, text: `Your review is on GitHub: ${label}.`, href: draft.posted.url || '' };
  }
  if (!OPEN_STATUSES.includes(status)) return { open: false, text: '' };
  if (!draft) return { open: false, text: 'Nothing to post. Settle this run to close the review.' };
  if (draft.state !== 'ready') return { open: true, text: 'Go through the drafted comments, then post them from Your review.' };
  const kept = (draft.comments || []).filter(comment => comment.kept).length;
  return {
    open: true,
    text: kept ? `${plural(kept, 'comment')} drafted. Post them from Your review.`
      : 'No comments kept. Approve or comment from Your review.',
  };
}

const findingWhere = item => item.file
  ? `${item.file}${item.line ? `:${item.line}` : ''}${item.side === 'old' ? ' (removed)' : ''}` : '';

// A finding, with Ask while Your review's chat box can take it.
function findingHtml(item, askable) {
  const where = item.file ? `<code>${esc(findingWhere(item))}</code>` : '';
  const detail = item.evidence || item.decision || '';
  const ask = askable && item.title
    ? `<button type="button" class="prr-link rr-ask" data-rr-ask="${esc(item.title)}" data-rr-where="${esc(findingWhere(item))}">Ask<span class="sr-only"> Orc about ${esc(item.title)}</span></button>` : '';
  return `<li class="rr-finding"><span class="rr-finding-head"><span class="rr-finding-title">${esc(item.title || '')}</span>${ask}</span>${where}
      ${detail ? `<p>${esc(detail)}</p>` : ''}${item.fix ? `<p class="rr-fix"><span>Suggested fix:</span> ${esc(item.fix)}</p>` : ''}</li>`;
}

function checkHtml(check) {
  const tone = check.status === 'pass' ? 'pass' : check.required ? 'fail' : 'warn';
  const mark = { pass: '✓', fail: '✗', warn: '!' }[tone];
  const label = { pass: 'Passed', fail: 'Failed', warn: 'Failed, not required' }[tone];
  return `<li class="rr-check" data-tone="${tone}"><span class="rr-check-mark" role="img" aria-label="${label}">${mark}</span>
      <span><code>${esc(check.command || '')}</code> ${esc(check.result || '')}</span></li>`;
}

function checksTitle(checks) {
  const passed = checks.filter(check => check.status === 'pass').length;
  if (!checks.length) return 'Checks';
  return passed === checks.length ? `Checks · ${passed} passed` : `Checks · ${passed} of ${checks.length} passed`;
}

// The recap's sections, each drawn by pr-panel.js's collapsible section so the
// panel keeps one look. Returns { card, sections: [{ id, title, html }] }.
export function reviewRecapParts(runId, model, { draft = null, status = '' } = {}) {
  const line = yourReviewLine(draft, status);
  const askable = line.open && draft?.state === 'ready';
  const tone = model.verdict === 'ship' ? 'ship' : 'hold';
  const button = line.open
    ? '<orc-button class="rr-open-review" variant="primary" size="compact" data-open-your-review>Open your review</orc-button>' : '';
  const hint = !line.text ? ''
    : line.href ? `<p class="rr-hint">${esc(line.text)} <a href="${esc(line.href)}" target="_blank" rel="noopener">See it on GitHub</a></p>`
      : `<p class="rr-hint">${esc(line.text)}</p>`;
  const card = `<section class="rr-verdict" data-verdict="${tone}" aria-label="Verdict">
      <div class="rr-verdict-row"><h3><span class="rr-dot" aria-hidden="true"></span>${esc(model.verdictLabel)}</h3>${button}</div>
      ${model.headChanged ? `<p class="rr-head-changed" role="status">${esc(model.headChanged)}</p>` : ''}
      <p>${esc(model.summary)}</p>
      <p>${esc(model.guidance)}</p>
      ${hint}
    </section>`;
  const sections = (model.groups || []).map(group => ({
    id: `review-${group.id}`, title: `${group.heading} · ${group.items.length}`,
    html: `<ul class="rr-findings" data-group="${esc(group.id)}">${group.items.map(item => findingHtml(item, askable)).join('')}</ul>`,
  }));
  const checks = model.checks || [];
  if (checks.length || model.checksNotApplicable) {
    sections.push({
      id: 'review-checks', title: checksTitle(checks),
      html: checks.length ? `<ul class="rr-checks">${checks.map(checkHtml).join('')}</ul>`
        : `<p class="pr-none">Checks not applicable. ${esc(model.checksNotApplicable)}</p>`,
    });
  }
  if (model.unread?.length) {
    sections.push({ id: 'review-unread', title: `Not read in full · ${unreadCount(model.unread)}`, html: unreadFilesHtml('review', model.unread) });
  }
  const evidence = (model.evidence || []).map(item =>
    `<a href="${esc(fileUrl(runId, item.path))}" target="_blank" rel="noopener">${esc(item.label)}</a>`).join('');
  if (evidence) sections.push({ id: 'review-evidence', title: 'Evidence', html: `<p class="rr-evidence">${evidence}</p>` });
  return { card, sections };
}
// END TESTABLE: review recap panel

const recaps = new Map();

// The recap for this version of the review: loads once per published result,
// and again when the run settles, since a closed review stops reading the head.
export function loadReviewRecap(run, onLoad) {
  const key = JSON.stringify([run.meta?.review?.resultDigest || null, run.meta?.status]);
  let entry = recaps.get(run.id);
  if (entry?.key === key) return entry;
  entry = { key, model: entry?.model ?? null, error: '', loading: true };
  recaps.set(run.id, entry);
  if (recaps.size > 24) recaps.delete(recaps.keys().next().value);
  fetch(`/api/runs/${encodeURIComponent(run.id)}/review-recap`, { cache: 'no-store' })
    .then(async response => {
      const body = await response.json().catch(() => ({}));
      if (response.ok) { entry.model = body; entry.error = ''; }
      else if (response.status === 404) entry.model = null;
      else entry.error = body.error || 'Could not load the review.';
    }, () => { entry.error = 'Could not load the review.'; })
    .finally(() => { entry.loading = false; if (recaps.get(run.id) === entry) onLoad(); });
  return entry;
}

// Ask on a finding: Your review opens with the finding in its chat box.
export function askAboutFinding(run, button) {
  askAboutInReview(run.id, { kind: 'finding', title: button.dataset.rrAsk, where: button.dataset.rrWhere || '' });
  openYourReview(run);
}

// Open your review: the run's Your review tab (pr-review-tab.js), where the
// drafted comments are kept, dropped and posted. While Answer mode still walks
// the draft the tab is not there yet, so Chat's card, which starts that walk,
// stands in. On a phone the panel is a sheet over both, so it shuts first.
export function openYourReview(run) {
  closeSidePanelSheet();
  if (reviewTabAvailable(run)) {
    location.hash = reviewTabHref(run.id);
    return;
  }
  const hash = `#${encodeURIComponent(run.id)}/${CHAT_KEY}`;
  let tries = 0;
  const reveal = () => {
    const card = $('answer-card');
    const shown = card && card.closest('.chat-scroll') && card.firstElementChild && !card.hidden;
    if (!shown) {
      if (++tries < 40) setTimeout(reveal, 50);
      return;
    }
    card.scrollIntoView({ block: 'nearest' });
    // The card itself takes focus, so a screen reader starts at its heading
    // rather than on one of its buttons.
    if (!card.hasAttribute('tabindex')) card.setAttribute('tabindex', '-1');
    card.focus({ preventScroll: true });
  };
  // Opening the run puts focus back where it was when the route ran, so the
  // card takes focus only after the route has painted.
  const settle = () => requestAnimationFrame(() => requestAnimationFrame(reveal));
  if (location.hash !== hash) {
    addEventListener('hashchange', settle, { once: true });
    location.hash = hash;
  } else {
    settle();
  }
}
