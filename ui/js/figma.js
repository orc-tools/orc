// Figma in a run's Chat and Pull request panel.
//
// Above the chat box: the frames the run's agent read from Figma, with their
// picture and open comments, or, while Figma has signed the agent out, a card
// that connects its login. Beside Chat and QA: the Design tab, which loads
// design-tab.js when it is opened. Under Checks: a Figma check's
// differences, the frame beside the built page, and each comment's answer.
// Orc reads none of it from Figma: the agent keeps it with `orc-figma`, and
// /api/figma/runs/<id> (backend.py) reads the run's files.
import { fileUrl, relativeStamp } from './core.js';
import { extendChatBanners } from './chat.js';
import { CARD_CHEVRON } from './chat-card.js';
import { loadStyle } from './lazy-css.js';
import { registerMainTab } from './plugin-main-tabs.js';
import { signInWords } from './figma-sign-in.js';
import { ANSWERS, askRun, componentHint, postFigma, safe } from './figma-actions.js';

const FRESH_MS = 4000;
const SIGN_IN_MS = 3000;
const ICON = (body, size = 16) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const RING = '<circle cx="8" cy="8" r="6.5"/>';
const MARKS = {
  done: ICON(`${RING}<path d="M5.2 8.3l1.9 1.9 3.7-4"/>`),
  'not-met': ICON(`${RING}<path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/>`),
  'needs-you': ICON(`${RING}<path d="M8 4.8v3.7M8 11v.1"/>`),
};

const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

// --------------------------------------------------------------- Chat cards
function frameMeta(frame) {
  const size = frame.width && frame.height ? `${Math.round(frame.width)} × ${Math.round(frame.height)}` : '';
  const read = frame.readAt ? `read ${relativeStamp(new Date(frame.readAt)).replace(/^Just now$/, 'just now')}` : '';
  return [frame.fileName, size, read].filter(Boolean).map(safe).join(' · ');
}

function pictureHtml(frame) {
  if (!frame.image) return '';
  const pins = frame.comments.map((comment, index) => (comment.pin
    ? `<span class="figma-pin" style="left: ${(comment.pin.x * 100).toFixed(2)}%; top: ${(comment.pin.y * 100).toFixed(2)}%" aria-hidden="true">${index + 1}</span>` : '')).join('');
  return `<div class="figma-frame"><img src="${safe(fileUrl(frame.runId, frame.image))}" alt="${safe(frame.name || 'The Figma frame')}, from Figma" loading="lazy">${pins}</div>`;
}

function commentsHtml({ comments, commentsIssue }) {
  const warning = commentsIssue ? `<p class="figma-meta">${safe(commentsIssue)}. Read the frame again to check every thread.</p>` : '';
  if (!comments.length) return warning || '<p class="figma-meta">No open comments.</p>';
  return `${warning}<ol class="figma-comments">${comments.map((comment, index) => `<li>
      <span class="figma-pin" aria-hidden="true">${index + 1}</span>
      <span><b>${safe(comment.author)}</b> ${safe(comment.message)}</span>
    </li>`).join('')}</ol>`;
}

function frameHtml(frame) {
  const name = frame.url
    ? `<a href="${safe(frame.url)}" target="_blank" rel="noopener">${safe(frame.name || 'Figma frame')}</a>` : safe(frame.name || 'Figma frame');
  return `<div class="figma-body${frame.image ? '' : ' is-text'}">
      ${pictureHtml(frame)}
      <div class="figma-info">
        <p class="figma-name">${name}</p>
        <p class="figma-meta">${frameMeta(frame)}${frame.url ? ` · <button type="button" class="chat-checks-link figma-reread" data-figma="read" data-url="${safe(frame.url)}">Read again</button>` : ''}</p>
        ${commentsHtml(frame)}
      </div>
    </div>`;
}

function linkHtml(link) {
  const label = link.nodeId ? `${link.fileName || 'Figma file'}, frame ${link.nodeId}` : `${link.fileName || 'Figma file'}, the whole file`;
  return `<div class="figma-body is-text"><div class="figma-info">
      <p class="figma-name"><a href="${safe(link.url)}" target="_blank" rel="noopener">${safe(label)}</a></p>
      <p class="figma-meta">Not read yet</p>
    </div></div>`;
}

function footHtml(frames) {
  const checked = frames.filter(frame => frame.check.status !== 'running');
  const say = checked.length
    ? frames.map(frame => `${frames.length > 1 ? `${frame.name}: ` : 'Checked: '}${frame.check.detail}`).join('. ')
    : 'Before Ship, Orc measures the built screen against this frame and answers each open comment.';
  return `<footer class="chat-checks-foot figma-foot"><p class="chat-checks-note">${safe(say)}</p></footer>`;
}

const folded = new Set();

function designCardHtml(runId, data) {
  const frames = data.frames.map(frame => ({ ...frame, runId }));
  const comments = frames.reduce((sum, frame) => sum + frame.comments.length, 0);
  const count = [plural(frames.length + data.links.length, 'frame'), frames.some(frame => frame.commentsIssue)
    ? 'Comments unchecked' : frames.length ? plural(comments, 'open comment') : '']
    .filter(Boolean).join(' · ');
  const open = !folded.has(runId);
  return `<section class="chat-card figma-card" data-tone="design" aria-label="Design from Figma"${open ? '' : ' data-folded'}>
      <header class="chat-card-head">
        <span class="chat-card-dot" aria-hidden="true"></span>
        <h2>Design from Figma</h2>
        <span class="chat-card-count">${safe(count)}</span>
        <button type="button" class="chat-card-toggle chat-card-fold figma-fold" aria-expanded="${open}" aria-label="${open ? 'Fold' : 'Open'} the Figma design">${CARD_CHEVRON}</button>
      </header>
      <div class="figma-frames"${open ? '' : ' hidden'}>
        ${frames.map(frameHtml).join('')}${data.links.map(linkHtml).join('')}
        ${frames.length ? footHtml(frames) : ''}
      </div>
    </section>`;
}

function signInHtml(data) {
  const signIn = data.signIn;
  const link = data.links[0] || data.frames[0] || {};
  const file = link.fileName ? ` in <a href="${safe(link.url)}" target="_blank" rel="noopener">${safe(link.fileName)}</a>` : '';
  const words = signInWords(signIn);
  const pending = signIn.state === 'waiting' || signIn.state === 'terminal';
  const note = signIn.canConnect === false
    ? 'Add Figma to this agent and sign in, then carry on. The run waits here.'
    : pending ? `${words.note} The run waits here.`
    : signIn.state === 'connected' ? 'Figma is connected. Carry on when you are ready.'
    : 'Opens your browser to approve. The run waits here.';
  const press = signIn.canConnect === false || signIn.state === 'terminal' || signIn.state === 'connected'
    ? '<orc-button variant="ghost" size="compact" data-figma="connected">Signed in, carry on</orc-button>'
    : signIn.state === 'waiting' ? '<orc-button variant="ghost" size="compact" data-figma="cancel">Cancel</orc-button>'
    : '<orc-button variant="ghost" size="compact" data-figma="connect">Connect Figma</orc-button>';
  return `<section class="chat-card figma-card" data-tone="sign-in" aria-label="Figma needs a sign-in">
      <header class="chat-card-head">
        <span class="chat-card-dot" aria-hidden="true"></span>
        <h2>Figma needs a sign-in</h2>
      </header>
      <p class="figma-why">The run links a Figma frame${file}. ${safe(signIn.login)} is not signed in to Figma, so this run cannot read the design or its comments yet.</p>
      <footer class="chat-checks-foot">
        <p class="chat-checks-note">${note}</p>
        <div class="chat-checks-actions">
          <button type="button" class="chat-checks-link" data-figma="carry-on">Carry on without it</button>
          ${press}
        </div>
        <p class="figma-error" role="alert"${words.error ? '' : ' hidden'}>${safe(words.error || '')}</p>
      </footer>
    </section>`;
}

// A run has the tab once its request, ticket or pull request links a frame.
// The server lists the links it found in figma/links.json.
const linksDesign = run => (run.files || []).some(({ path }) => path === 'figma/links.json' || /^figma\/[^/]+\/frame\.json$/.test(path));

export function startFigma() {
  const cache = new Map();
  let current = null;
  let waitTimer = null;
  registerMainTab('figma', {
    id: 'design', label: 'Design', when: linksDesign,
    async mount(context) {
      const [{ mountDesignTab }] = await Promise.all([import('./design-tab.js'), loadStyle('/design-tab.css')]);
      return context.signal.aborted ? null : mountDesignTab(context);
    },
  });

  const show = (context, entry) => {
    let host = context.slot.querySelector(':scope > .figma-banner');
    if (!host) {
      host = document.createElement('div');
      host.className = 'figma-banner';
      context.slot.append(host);
    }
    const data = entry?.data;
    const html = !data ? '' : data.signIn ? signInHtml(data)
      // A link with no Figma connected changes nothing in Chat: the tab offers it.
      : data.frames.length || (data.links.length && data.connected) ? designCardHtml(context.runId, data) : '';
    if (host.dataset.html !== html) {
      host.dataset.html = html;
      host.innerHTML = html;
    }
    host.dataset.run = context.runId;
    host.hidden = !html;
    context.slot.hidden = ![...context.slot.children].some(child => !child.hidden);
    return Boolean(data?.signIn);
  };

  const load = async context => {
    const entry = cache.get(context.runId) || {};
    if (entry.loading) return;
    entry.loading = true;
    cache.set(context.runId, entry);
    try {
      const response = await fetch(`/api/figma/runs/${encodeURIComponent(context.runId)}`, { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json();
        if (data.signIn || data.frames.length || data.links.length) await loadStyle('/figma.css');
        entry.data = data;
      } else if (response.status === 404) entry.data = null;
    } catch { /* keep what was shown */ }
    entry.at = Date.now();
    entry.loading = false;
    if (current?.runId === context.runId && context.slot.isConnected) {
      const waited = Boolean(cache.get(context.runId)?.shownWaiting);
      const waiting = show(context, entry);
      entry.shownWaiting = waiting;
      if (waiting !== waited) context.onSettled();
      clearTimeout(waitTimer);
      if (entry.data?.signIn?.state === 'waiting') waitTimer = setTimeout(() => load(context), SIGN_IN_MS);
    }
  };

  const act = async (button, action) => {
    const context = current;
    if (!context) return;
    const card = button.closest('.figma-card');
    const error = card?.querySelector('.figma-error');
    button.setAttribute('aria-disabled', 'true');
    try {
      if (action !== 'read') {
        const body = await postFigma(`/api/figma/runs/${encodeURIComponent(context.runId)}`, { action });
        cache.set(context.runId, { data: body, at: 0 });
      }
      if (action === 'read' || action === 'connected' || action === 'carry-on') {
        await askRun(context.runId, action, button.dataset.url);
        cache.delete(context.runId);
      }
      context.onSettled();
    } catch (failure) {
      if (failure.name === 'AbortError') return;
      if (error) { error.textContent = failure.message; error.hidden = false; }
      button.removeAttribute('aria-disabled');
    }
  };

  const onClick = event => {
    const head = event.target.closest?.('.figma-banner .figma-card[data-tone="design"] .chat-card-head');
    const fold = event.target.closest?.('.figma-fold') || head?.querySelector('.figma-fold');
    if (fold && current) {
      const open = fold.getAttribute('aria-expanded') !== 'true';
      if (open) folded.delete(current.runId); else folded.add(current.runId);
      fold.setAttribute('aria-expanded', String(open));
      fold.setAttribute('aria-label', `${open ? 'Fold' : 'Open'} the Figma design`);
      const card = fold.closest('.figma-card');
      card.toggleAttribute('data-folded', !open);
      card.querySelector('.figma-frames').hidden = !open;
      const host = fold.closest('.figma-banner');
      if (host) host.dataset.html = host.innerHTML;
      return;
    }
    const button = event.target.closest?.('.figma-banner [data-figma]');
    if (button && button.getAttribute('aria-disabled') !== 'true') act(button, button.dataset.figma);
  };
  document.addEventListener('click', onClick);

  extendChatBanners(context => {
    current = context;
    const entry = cache.get(context.runId);
    const waiting = show(context, entry);
    if (entry) entry.shownWaiting = waiting;
    if (!entry || Date.now() - (entry.at || 0) > FRESH_MS) load(context);
    return waiting ? { waitingOnYou: true } : undefined;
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
        <tbody>${rows.map(row => `<tr><td>${safe(row.label)}${row.component ? `<div class="figma-note">${safe(componentHint(row.component))}</div>` : ''}</td><td>${safe(row.figma)}</td><td class="is-off">${safe(row.built)}</td></tr>`).join('')}</tbody>
      </table>`);
  }
  const notes = [];
  const kept = Array.isArray(details.kept) ? details.kept : [];
  if (typeof details.total === 'number') {
    const matched = details.matched ?? 0;
    notes.push(rows.length || kept.some(line => line.kind === 'size') ? `${matched} ${matched === 1 ? 'other matches' : 'others match'}.`
      : `All ${plural(details.total, 'measurement')} match within 1px.`);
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
