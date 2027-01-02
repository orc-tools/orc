// Figma in a run's Chat and Pull request panel.
//
// Beside Chat and QA: the Design tab, which loads design-tab.js when it is
// opened, over the whole window, and carries the number of open comments. Above
// the chat box, only while Figma has signed the run's agent out: one line that
// connects its login, because the run is waiting. Under Checks: a Figma check's
// differences, the frame beside the built page, and each comment's answer.
// Orc reads none of it from Figma: the agent keeps it with `orc-figma`, and
// /api/figma/runs/<id> (backend.py) reads the run's files.
import { fileUrl } from './core.js';
import { extendChatBanners } from './chat.js';
import { loadStyle, loadStyles } from './lazy-css.js';
import { mainTabsChanged, registerMainTab } from './plugin-main-tabs.js';
import './design-window.js';
import { signInWords } from './figma-sign-in.js';
import { ANSWERS, askRun, componentHint, postFigma, safe } from './figma-actions.js';

const FRESH_MS = 4000;
const ICON = (body, size = 16) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const RING = '<circle cx="8" cy="8" r="6.5"/>';
const MARKS = {
  done: ICON(`${RING}<path d="M5.2 8.3l1.9 1.9 3.7-4"/>`),
  'not-met': ICON(`${RING}<path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/>`),
  'needs-you': ICON(`${RING}<path d="M8 4.8v3.7M8 11v.1"/>`),
};

const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

// ------------------------------------------------ Chat's sign-in line
function signInHtml({ signIn, links, frames }) {
  const link = links[0] || frames[0] || {};
  const file = link.url ? `<a href="${safe(link.url)}" target="_blank" rel="noopener">${safe(link.fileName || 'the design')}</a>` : 'the design';
  const words = signInWords(signIn);
  const pending = signIn.state === 'waiting' || signIn.state === 'terminal';
  const note = signIn.canConnect === false ? 'Add Figma to this agent and sign in, then carry on.'
    : pending ? words.note
    : signIn.state === 'connected' ? 'Figma is connected. Carry on when you are ready.'
    : `${safe(signIn.login)} can’t read ${file} until then.`;
  const [action, label] = signIn.canConnect === false || signIn.state === 'terminal' || signIn.state === 'connected'
    ? ['connected', 'Signed in, carry on']
    : signIn.state === 'waiting' ? ['cancel', 'Cancel'] : ['connect', 'Connect Figma'];
  return `<section class="chat-follow-row figma-sign-in" aria-label="Figma needs a sign-in">
      <p class="chat-follow-row-copy">
        <span class="chat-follow-row-say">Figma needs a sign-in</span>
        <span class="chat-follow-row-meta">${note}</span>
        <span class="figma-error" role="alert"${words.error ? '' : ' hidden'}>${safe(words.error || '')}</span>
      </p>
      <span class="figma-sign-in-actions">
        <button type="button" class="chat-checks-link" data-figma="carry-on">Carry on without it</button>
        <orc-button variant="ghost" size="compact" data-figma="${action}">${label}</orc-button>
      </span>
    </section>`;
}

// A run has the tab once its request, ticket or pull request links a frame.
// The server lists the links it found in figma/links.json.
const linksDesign = run => (run.files || []).some(({ path }) => path === 'figma/links.json' || /^figma\/[^/]+\/frame\.json$/.test(path));

// The number on the Design tab: the comments nobody has settled yet.
export const commentsBadge = data => (data?.openComments
  ? { count: data.openComments, says: plural(data.openComments, 'open comment') } : null);

export function startFigma() {
  const cache = new Map();
  let current = null;

  // The answer stays for a few seconds. A run that changes inside them is read
  // once more when they are over, so the last change is never missed.
  const read = runId => {
    const entry = cache.get(runId) || { data: null, at: 0 };
    cache.set(runId, entry);
    if (entry.loading || entry.later) return;
    const wait = entry.at + FRESH_MS - Date.now();
    if (wait <= 0) load(runId, entry);
    else entry.later = setTimeout(() => { entry.later = null; load(runId, entry); }, wait);
  };

  const load = async (runId, entry) => {
    entry.loading = true;
    let data = entry.data;
    try {
      const response = await fetch(`/api/figma/runs/${encodeURIComponent(runId)}`, { cache: 'no-store' });
      if (response.ok) {
        data = await response.json();
        if (data.signIn || data.openComments) await loadStyle('/figma.css');
      } else if (response.status === 404) data = null;
    } catch { /* keep what was shown */ }
    entry.at = Date.now();
    entry.loading = false;
    // Pressing a button here has put a newer answer in its place, or holds this one.
    if (cache.get(runId) !== entry || entry.unsent) return;
    const changed = JSON.stringify(data) !== JSON.stringify(entry.data);
    entry.data = data;
    if (changed) mainTabsChanged();
    if (current?.runId !== runId || !current.slot.isConnected) return;
    const waited = Boolean(entry.shownWaiting);
    entry.shownWaiting = show(current, entry.data);
    if (entry.shownWaiting !== waited) current.onSettled();
    if (entry.data?.signIn?.state === 'waiting') read(runId);
  };

  const show = (context, data) => {
    let host = context.slot.querySelector(':scope > .figma-banner');
    if (!host) {
      host = document.createElement('div');
      host.className = 'figma-banner';
      context.slot.append(host);
    }
    const html = data?.signIn ? signInHtml(data) : '';
    if (host.dataset.html !== html) {
      host.dataset.html = html;
      host.innerHTML = html;
    }
    host.hidden = !html;
    context.slot.hidden = [...context.slot.children].every(child => child.hidden);
    return Boolean(html);
  };

  const act = async (button, action) => {
    const context = current;
    if (!context) return;
    const error = button.closest('.figma-sign-in').querySelector('.figma-error');
    button.setAttribute('aria-disabled', 'true');
    try {
      const data = await postFigma(`/api/figma/runs/${encodeURIComponent(context.runId)}`, { action });
      if (action === 'connected' || action === 'carry-on') {
        // The server has stopped waiting, but the run has not heard. The line
        // stays until it has, or nothing would be left to press.
        const entry = cache.get(context.runId);
        entry.unsent = true;
        await askRun(context.runId, action);
      }
      cache.set(context.runId, { data, at: 0 });
      context.onSettled();
    } catch (failure) {
      if (failure.name === 'AbortError') return;
      error.textContent = failure.message;
      error.hidden = false;
      button.removeAttribute('aria-disabled');
    }
  };

  document.addEventListener('click', event => {
    const button = event.target.closest?.('.figma-banner [data-figma]');
    if (button && button.getAttribute('aria-disabled') !== 'true') act(button, button.dataset.figma);
  });

  registerMainTab('figma', {
    id: 'design', label: 'Design', when: linksDesign,
    badge(run) {
      read(run.id);
      return commentsBadge(cache.get(run.id).data);
    },
    async mount(context) {
      const [{ mountDesignTab }] = await Promise.all([import('./design-tab.js'), loadStyles(['/qa-window.css', '/design-tab.css'])]);
      return context.signal.aborted ? null : mountDesignTab(context);
    },
  });

  extendChatBanners(context => {
    current = context;
    read(context.runId);
    const entry = cache.get(context.runId);
    entry.shownWaiting = show(context, entry.data);
    return entry.shownWaiting ? { waitingOnYou: true } : undefined;
  });
}

// ------------------------------------------------- Checks rows
function shotHtml(runId, path, label) {
  return `<figure><figcaption>${safe(label)}</figcaption>${path
    ? `<a class="figma-shot" href="${safe(fileUrl(runId, path))}" target="_blank" rel="noopener"><img src="${safe(fileUrl(runId, path))}" alt="${safe(label)}" loading="lazy"></a>`
    : '<p class="figma-shot is-empty">No picture</p>'}</figure>`;
}

export function checkDetailsHtml(runId, details) {
  if (!details) return '';
  const rows = Array.isArray(details.rows) ? details.rows : [];
  const missing = Array.isArray(details.missing) ? details.missing : [];
  const comments = Array.isArray(details.comments) ? details.comments : [];
  const parts = [];
  if (rows.length) {
    parts.push(`<table class="figma-table">
        <thead><tr><th scope="col">Measured (px)</th><th scope="col">Figma</th><th scope="col">Built</th></tr></thead>
        <tbody>${rows.map(row => `<tr><td>${safe(row.label)}${row.places?.length > 1 ? `, in ${row.places.length} places` : ''}${row.component ? `<div class="figma-note">${safe(componentHint(row.component))}</div>` : ''}</td><td>${safe(row.figma)}</td><td class="is-off">${safe(row.built)}</td></tr>`).join('')}</tbody>
      </table>`);
  }
  const notes = [];
  const kept = Array.isArray(details.kept) ? details.kept : [];
  if (typeof details.total === 'number') {
    const matched = details.matched ?? 0;
    notes.push(rows.length || kept.some(line => line.kind === 'size') ? `${matched} ${matched === 1 ? 'other matches' : 'others match'}.`
      : `All ${plural(details.total, 'measurement')} match.`);
  }
  if (missing.length) {
    notes.push(`${plural(missing.length, 'part is', 'parts are')} missing from the page: ${missing.map(layer => layer.name).join(', ')}.`);
  }
  for (const impact of details.impacts || []) parts.push(`<p><b>Shared component:</b> ${safe(impact)}</p>`);
  const judged = Array.isArray(details.judged) ? details.judged : [];
  if (judged.length) notes.push(`Judged by eye: ${judged.join('; ')}.`);
  if (notes.length) parts.push(`<p class="figma-note">${safe(notes.join(' '))}</p>`);
  // What you settled in the Design tab, so the check passes as it is built.
  if (kept.length) {
    parts.push(`<p class="figma-note">Kept as built:</p><ul class="figma-kept">${kept.map(({ label, kind, figma, built, why }) =>
      `<li>${safe(label)}${kind === 'size' ? `, ${safe(built)} instead of ${safe(figma)}` : ''}${why ? `. ${safe(why)}` : ''}</li>`).join('')}</ul>`);
  }
  if (details.figmaImage || details.builtImage) {
    parts.push(`<div class="figma-pair">${shotHtml(runId, details.figmaImage, 'Figma')}${shotHtml(runId, details.builtImage, 'Built')}</div>`);
  }
  if (details.commentsIssue) parts.push(`<p><b>${safe(details.commentsIssue)}.</b> Read the frame again in Design to check every thread.</p>`);
  if (comments.length) {
    parts.push(`<ul class="figma-answers">${comments.map(comment => {
      const state = comment.answer?.state;
      const says = state ? `${ANSWERS[state][1]}: ${comment.answer.note}` : 'Not answered yet';
      return `<li data-state="${safe(state || 'open')}">${MARKS[state] || ICON(RING)}<div><b>${safe(comment.author)}</b> <q>${safe(comment.message)}</q><span>${safe(says)}</span></div></li>`;
    }).join('')}</ul>`);
  }
  return parts.length ? `<div class="figma-diff">${parts.join('')}</div>` : '';
}
