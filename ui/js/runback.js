import { extendProjectComposer } from './activity.js';
import { sentDraftRefs } from './chat-skills-state.js';
import { confirmChange } from './confirm-change.js';
import { $, esc, presentRun, runs, runsLoaded, stateText } from './core.js';
import { runProject, sidebarRunTitle } from './filters.js';
import { loadStyle } from './lazy-css.js';
import { linearBadgesIn } from './linear-issues.js';
import { galleryComputers, gallerySnapshot, launchLaptops, pollLaptop, thisComputer } from './linked-runs.js';
import { threadSources, threadStateLabel } from './plugin-threads.js';
import { AMP, destinations, references } from './runback-references.js';

const back = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3 3 8l5 5M4 8h11a6 6 0 0 1 0 12h-4"/><circle cx="5" cy="20" r="1.5"/></svg>`;

// Fetch identities once per lookup, never the other way round: no part of the
// draft goes to the host, a peer, a search service or a link in the paste.
function watch(field, read, render) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const peers = new Map();
  let query = [], extra, timer, request;
  function draw() {
    clearTimeout(timer);
    if (signal.aborted || !query.length) return;
    const devices = [{ computer: launchLaptops.find(item => item.current), rows: runs }];
    const unavailable = [], checking = [];
    for (const computer of launchLaptops) {
      if (computer.current) continue;
      const state = peers.get(computer.id);
      if (!state || state.asleep || computer.asleep) unavailable.push(computer.name);
      else {
        if (state.busy || state.refreshTimer) checking.push(computer.name);
        else if (!state.read || state.live?.stale || state.settled?.stale ||
          (state.live?.settled && state.live.settled !== state.settled?.etag)) unavailable.push(computer.name);
        devices.push({ computer, rows: gallerySnapshot(computer.id) });
      }
    }
    // Separate sidebars don't emit a change event for off-screen peers.
    if (checking.length) timer = setTimeout(draw, 200);
    if (!runsLoaded) checking.push('runs');
    if (!extra) checking.push('first prompts');
    if (extra?.failed) unavailable.push('first prompts and notes');
    else if (extra?.missingNotes) unavailable.push('some notes');
    const amp = threadSources().find(source => source.agent === 'amp');
    if (query.some(ref => ref.id.startsWith('t-'))) {
      if (amp?.loading) checking.push('Amp');
      else if (amp?.error || amp?.more || !amp) unavailable.push('unlisted Amp threads');
    }
    const matches = destinations(query, devices, amp?.rows || [], extra);
    const missing = query.filter(ref => !matches.some(match => match.keys.has(ref.id)));
    render({ matches, query, missing, checking, unavailable });
  }

  function computers() {
    if (!query.length) return;
    const reachable = galleryComputers().filter(item => !item.current);
    for (const id of peers.keys()) if (!reachable.some(item => item.id === id)) peers.delete(id);
    for (const item of reachable) if (!peers.has(item.id)) peers.set(item.id, pollLaptop(item));
    query = references(read()); // A portable Orc link may now have a local owner.
    draw();
  }

  function update() {
    const next = references(read());
    if (next.length && next.length === query.length && next.every((ref, i) => ref.id === query[i].id)) return;
    query = next;
    if (!query.length) {
      clearTimeout(timer);
      peers.clear();
      request?.abort();
      request = extra = null;
      render({ matches: [], query });
      return;
    }
    if (!request) {
      request = new AbortController();
      const { signal } = request;
      fetch('/api/runback/refs', { signal, cache: 'no-store' }).then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      }).catch(() => ({ failed: true })).then(result => {
        if (!signal.aborted) { extra = result; draw(); }
      });
    }
    computers();
  }
  field.addEventListener('input', update, { signal });
  document.addEventListener('orc:launch-laptops', computers, { signal });
  for (const name of ['orc:runs', 'orc:linked-runs', 'orc:plugin-threads']) document.addEventListener(name, draw, { signal });
  update();
  return () => { lifetime.abort(); request?.abort(); clearTimeout(timer); };
}

function details({ row, computer }) {
  const place = row.thread ? row.thread.place || 'Amp' : (computer || thisComputer()).name;
  const state = row.thread ? threadStateLabel(row.thread.state) : stateText(presentRun(row).state);
  const project = row.thread ? row.meta.projectContext : runProject(row).label;
  return [project, place, state].filter(Boolean).join(' · ');
}

function destination({ href, row, computer }) {
  return `href="${esc(href)}"` + (row.owner ? ` data-switch="${esc(computer.name)}"` : '');
}

// A linked chat replaces the entire page. Never take a private draft along,
// and let Escape return to the same handoff, including any local attachments.
async function follow(event) {
  const link = event.target.closest('a');
  if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!link.dataset.switch) return link.closest('orc-dialog')?.close();
  event.preventDefault();
  const from = location.hash;
  const confirmed = await confirmChange({ heading: `Open on ${link.dataset.switch}?`,
    text: 'Switching computers leaves this page. Unsaved drafts and local attachments won’t go with you.', ok: 'Switch and open' });
  if (confirmed && link.isConnected && location.hash === from) location.hash = link.hash;
}

function result({ href, row, refs, computer }) {
  const linked = refs.filter(ref => !ref.mention).map(ref => ref.label);
  const mentioned = refs.filter(ref => ref.mention).map(ref => ref.label);
  return `<a ${destination({ href, row, computer })} class="rb-result" data-track="Open chat">
    <span class="rb-title">${esc(sidebarRunTitle(row))}</span>
    <span class="rb-context">${esc(details({ row, computer }))}</span>
    ${linked.length ? `<span class="rb-refs">${esc(linked.join(' · '))}</span>` : ''}
    ${mentioned.length ? `<span class="rb-context">In first prompt: ${esc(mentioned.join(' · '))}</span>` : ''}
    <span class="rb-action">Open chat <span aria-hidden="true">→</span></span>
  </a>`;
}

export async function openRunback(initial = '') {
  const from = location.hash;
  await loadStyle('/runback.css');
  if (location.hash !== from || $('runback-dialog')) return;
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'runback-dialog';
  dialog.dataset.trackArea = 'Runback';
  dialog.setAttribute('heading', 'Find existing work');
  dialog.innerHTML = `<orc-textarea label="Paste a handoff or work link" rows="3" data-track="Find work"
    placeholder="A Slack message, ENG-42, owner/repo#123, an Amp thread…"></orc-textarea>
    <div class="rb-summary" role="status"></div><div class="rb-results"></div>`;
  document.body.append(dialog);
  const input = dialog.querySelector('orc-textarea');
  const summary = dialog.querySelector('.rb-summary'), list = dialog.querySelector('.rb-results');
  input.value = initial;
  let previous = '';
  const stop = watch(input, () => input.value, ({ matches, query, missing, checking, unavailable }) => {
    const lines = [];
    if (!query.length) {
      lines.push(input.value.trim() ? 'No work references found. Try a Linear, GitHub, Slack, Amp or Orc link.'
        : 'Looks through runs on this computer, linked computers and listed Amp threads. Nothing is sent or started.');
    } else {
      const shared = query.filter(ref => matches.filter(match => match.keys.has(ref.id)).length > 1);
      if (matches.length) lines.push(`${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`
        + (shared.length ? ` · Multiple matches for ${shared.map(ref => ref.label).join(', ')}` : ''));
      if (checking.length) lines.push(`Checking ${checking.join(', ')}…`);
      else if (missing.length) lines.push(`No match for ${missing.map(ref => ref.label).join(', ')}`);
      if (unavailable.length) lines.push(`Couldn’t fully check ${unavailable.join(', ')}.`);
    }
    summary.textContent = lines.join('\n');
    const html = matches.map(result).join('');
    if (html !== previous) {
      previous = html;
      const focused = list.contains(document.activeElement) && document.activeElement.href;
      list.innerHTML = html;
      if (focused) ([...list.children].find(item => item.href === focused) || input).focus();
    }
  });
  dialog.addEventListener('keydown', event => {
    if (event.isComposing || event.shiftKey || event.metaKey || event.altKey || event.ctrlKey) return;
    const row = event.target.closest('.rb-result');
    const target = event.key === 'ArrowDown' ? row ? row.nextElementSibling : list.firstElementChild
      : event.key === 'ArrowUp' && row ? row.previousElementSibling || input : null;
    if (target) { event.preventDefault(); target.focus(); }
  });
  list.addEventListener('click', follow);
  dialog.addEventListener('close', () => { stop(); dialog.remove(); });
  dialog.show();
  input.focus();
}

function mount() {
  const prompt = $('nc-prompt');
  const hint = document.createElement('div');
  hint.id = 'runback-hint';
  hint.setAttribute('aria-live', 'polite');
  hint.addEventListener('click', follow);
  prompt.closest('.newconv-prompt').querySelector('footer').before(hint);
  // Orc's badge store keeps just the last URL for each key. Remember the
  // targets in badge order while editing, without saving the pasted text.
  let targets = [];
  function remember(event) {
    const text = event.clipboardData?.getData('text/plain');
    if (!text || text.includes('`')) return;
    const links = [...text.matchAll(/(?<![\w/]|\]\()https:\/\/linear\.app\/[\w-]+\/issue\/([a-z][a-z0-9]*-\d+)(?:\/[\w%-]*)?(?:#[\w-]*)?/gi)];
    if (!links.length) return;
    const badges = linearBadgesIn(prompt.value);
    const old = badges.map((badge, index) => targets[index]?.text === badge.text ? targets[index] : { ...badge.issue });
    targets = [
      ...old.filter((_, i) => badges[i].index < prompt.selectionStart),
      ...links.map(([url, ref]) => ({ url, ref: ref.toUpperCase() })),
      ...old.filter((_, i) => badges[i].index >= prompt.selectionEnd),
    ];
  }
  prompt.addEventListener('paste', remember, true);
  function read() {
    const text = prompt.value;
    const at = text.lastIndexOf('@');
    hint.toggleAttribute('data-amp-mention', at >= 0 && AMP.test(text.slice(at + 1)));
    if (!targets.length) return sentDraftRefs(text);
    const badges = linearBadgesIn(text);
    const intact = badges.length === targets.length && badges.every((badge, i) => badge.ref === targets[i].ref
      && (!targets[i].text || targets[i].text === badge.text));
    let raw = '', end = 0;
    for (const [i, badge] of badges.entries()) {
      if (intact) targets[i].text = badge.text;
      // After a deletion, identical badges can be indistinguishable. Ask for
      // the key across workspaces instead of assuming the last URL wins.
      const possible = intact ? [targets[i]] : targets.filter(target => target.text === badge.text);
      raw += text.slice(end, badge.index) + (possible.length === 1 && possible[0].url || badge.ref);
      end = badge.index + badge.text.length;
    }
    return sentDraftRefs(raw + text.slice(end));
  }
  let previous = '';
  const stop = watch(prompt, read, ({ matches, query, missing, checking, unavailable }) => {
    if (!matches.length) { previous = ''; hint.replaceChildren(); return; }
    const only = matches.length === 1 && !checking.length && !missing.length && !unavailable.length;
    const first = matches[0];
    const title = matches.length === 1 ? sidebarRunTitle(first.row) : `${matches.length} matching chats`;
    const context = matches.length === 1 ? `${first.direct ? 'Already in Orc' : 'In first prompt'} · ${details(first)}`
      : query.length === 1 ? `Multiple matches for ${query[0].label}` : `${query.length - missing.length} of ${query.length} references found`;
    const body = `${back}<span class="rb-copy"><span class="rb-title">${esc(title)}</span>
      <span class="rb-context">${esc(context)}</span></span>
      <span class="rb-action">${only ? 'Open chat' : 'See matches'} <span aria-hidden="true">→</span></span>`;
    const html = only ? `<a class="rb-hint" ${destination(first)} data-track="Open existing chat">${body}</a>`
      : `<button class="rb-hint" type="button" data-track="See matches">${body}</button>`;
    if (previous === html) return;
    previous = html;
    const focused = hint.contains(document.activeElement);
    hint.innerHTML = html;
    if (!only) hint.firstElementChild.onclick = () => openRunback(read());
    if (focused) hint.firstElementChild.focus();
  });
  return { dispose() { stop(); prompt.removeEventListener('paste', remember, true); hint.remove(); } };
}

/** Offers existing work under the New conversation prompt. */
export function startRunback() {
  loadStyle('/runback.css').then(() => extendProjectComposer(mount));
  window.addEventListener('hashchange', () => $('runback-dialog')?.close());
}
