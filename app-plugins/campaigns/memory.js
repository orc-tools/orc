import { extendProjectComposer } from '/js/activity.js';
import { extendChatIntro } from '/js/chat.js';
import { formatBytes } from '/js/finder.js';
import { esc } from '/js/dom-text.js';

function source(memory, label) {
  const href = '#' + encodeURIComponent(memory.source) + '/__chat__';
  return `<span>${label} <a href="${esc(href)}">${esc(memory.title || memory.source)}</a></span>
    <span class="pm-version">· Version ${memory.version}</span>`;
}

const chevron = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const pinIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15.5 3 5.5 5.5-3.3 1.2-4.2 4.2v3.5l-1.5 1.5L5 12l1.5-1.5H10l4.2-4.2zM8.5 15.5 3 21"/></svg>';

function chatMemories(entries) {
  const pinned = entries.filter(item => item.pinned).length;
  return `<details class="chat-row chat-row-memory" open>
    <summary><span class="chat-work-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/></svg></span>
      ${entries.length} project memor${entries.length === 1 ? 'y' : 'ies'} sent to the agent${pinned ? ` · ${pinned} pinned` : ''}
      ${chevron}</summary>
    <ul role="list">${entries.map(item => `<li><p>${esc(item.text)}</p>
      <div class="pm-source">${item.pinned ? `<span class="pm-pinned-tag">${pinIcon}Pinned</span>` : ''}${source(item, 'From')}</div></li>`).join('')}</ul>
  </details>`;
}

const orc = `<svg class="orc" viewBox="0 0 24 20" shape-rendering="crispEdges" aria-hidden="true" fill="currentColor">
        <path d="M0 5h2v1h2v1h2v6H4v-1H3v-1H2V9H1V7H0zM24 5h-2v1h-2v1h-2v6h2v-1h1v-1h1V9h1V7h1z"/>
        <path class="ears" d="M2 8h2v1h2v3H4v-2H3V9H2zM22 8h-2v1h-2v3h2v-2h1V9h1z"/>
        <path d="M8 2h8v1h2v2h1v2h1v7h-1v2h-2v2H7v-2H5v-2H4V7h1V5h1V3h2z"/>
        <path class="cheeks" d="M4 11h2v3h2v2h8v-2h2v-3h2v3h-1v2h-2v2h-2v1H9v-1H7v-2H5v-2H4z"/>
        <path class="ears" d="M7 5h2v1h1v1H7zM17 5h-2v1h-1v1h3zM11 10h2v1h-2z"/>
        <g class="awake">
          <path class="ink" d="M7 8h2v3H7zM15 8h2v3h-2zM8 12h2v1h4v-1h2v2h-2v1h-4v-1H8z"/>
          <path class="teeth" d="M7 8h1v1H7zM15 8h1v1h-1zM21 0h1v1h1v1h-1v1h-1V2h-1V1h1zM2 2h1v1H2z"/>
        </g>
        <path class="ink paused" d="M6 9h1v1h2V9h1v2H6zM14 9h1v1h2V9h1v2h-4zM11 13h2v2h-2z"/>
        <path class="teeth" d="M7 12h1v1h1v2H7zM17 12h-1v1h-1v2h2z"/>
      </svg>`;

function health({ runs, recall, capacity }, count) {
  const awake = recall && runs > 0;
  const state = !recall ? 'Paused' : awake ? 'Wide awake' : 'Dozing';
  const detail = !recall ? `${runs} ${runs === 1 ? 'run' : 'runs'} received memories in the last 30 days. Orc still saves corrections. The 90-day timer is paused.`
    : !count && !runs ? 'Waiting for your first correction. No memories sent in the last 30 days.'
    : `Your agent received a memory in ${runs} ${runs === 1 ? 'run' : 'runs'} over the last 30 days.`;
  return `<section class="pm-health" data-awake="${awake}" aria-labelledby="pm-health-title">
    ${orc}
    <div><div class="pm-title"><h3 id="pm-health-title">Memory health</h3>
      <strong>${state}</strong></div><p>${detail}</p></div>
    <span class="pm-limit">${count} of ${capacity} active</span>
  </section>`;
}

function ago(seconds) {
  const days = Math.max(0, Math.floor((Date.now() / 1000 - seconds) / 86400));
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago';
}

function usage(m, recall) {
  if (m.archived) {
    return (m.archived === 'capacity' ? 'Made room at 100 memories' : 'Unused for 90 days') + ' · Archived ' + ago(m.archivedAt);
  }
  const last = m.lastSent ? ' · Last sent ' + ago(m.lastSent) : '';
  const used = m.uses ? `Sent in ${m.uses} ${m.uses === 1 ? 'run' : 'runs'}${last}` : 'Never sent';
  if (m.pinned) return used + (recall ? ' · Always applies · Never expires' : ' · Paused · Never expires');
  if (!recall) return used + ' · ' + m.daysLeft + (m.daysLeft === 1 ? ' day left' : ' days left');
  if (m.daysLeft === 1) return used + ' · Archives tomorrow';
  return used + ' · Archives in ' + m.daysLeft + ' days';
}

function memoryRow(memory, recall, { atPinLimit = false, pinLimit = 5 } = {}) {
  const action = memory.archived ? 'Restore' : 'Undo';
  const pinDisabled = !memory.pinned && atPinLimit;
  const pinTitle = memory.pinned
    ? 'Always sent on every run. Click to unpin.'
    : pinDisabled
      ? `Up to ${pinLimit} memories can be pinned per repository. Unpin one first.`
      : 'Always send on every run and never expire.';
  const pinControl = memory.archived ? '' : `<button type="button" class="pm-pin"
      data-action="${memory.pinned ? 'unpin' : 'pin'}" data-topic="${esc(memory.topic)}"
      data-version="${memory.version}" aria-pressed="${Boolean(memory.pinned)}"
      aria-label="Pin ${esc(memory.text)}" title="${esc(pinTitle)}"${pinDisabled ? ' disabled' : ''}>
      ${pinIcon}<span>${memory.pinned ? 'Pinned' : 'Pin'}</span></button>`;
  return `<div class="pm-note"${memory.pinned ? ' data-pinned="true"' : ''}><div><p>${esc(memory.text)}</p>
    <div class="pm-source">${source(memory, memory.updated ? 'Updated from' : 'Saved from')}
      <span class="pm-when">${usage(memory, recall)}</span></div></div>
    <div class="pm-note-actions">${pinControl}<button type="button" data-action="${action.toLowerCase()}" data-topic="${esc(memory.topic)}"
      data-version="${memory.version}" aria-label="${action} ${esc(memory.text)}">${action}</button></div></div>`;
}

function content(name, data, expanded, heading, modal, notice = '') {
  const { enabled, recall, memories = [], error, off } = data;
  const title = (enabled && !off) || error ? 'Project memory' : 'Project memory is off';
  const disable = '<button type="button" data-action="disable">Turn off for this repository</button>';
  const header = `<header><div class="pm-title"><h2 id="${heading}">${title}</h2><span>${esc(name)}</span></div>
    <div class="pm-actions">${enabled && !off && !modal ? disable : ''}
      <button type="button" data-action="close">Close</button></div></header>`;
  if (error) return header + `<p role="alert">Unavailable. ${esc(error)}</p>
    <button type="button" data-action="view">Try again</button>`;
  if (off) return header + `<p>Project memory is turned off for every project. Orc keeps what it saved and neither saves nor sends anything until you turn it back on.</p>
    <div class="pm-actions"><button type="button" data-action="all-on">Turn on for every project</button>
      <button type="button" data-action="close">Keep off</button></div>`;
  if (!enabled) return header + `<p>Orc can remember project preferences from your corrections in chat. It saves them on this computer and sends pinned preferences plus up to three relevant ones to your agent when a run starts.</p>
    <div class="pm-actions"><button type="button" data-action="enable">Turn on for this repository</button>
      <button type="button" data-action="close">Keep off</button></div>`;
  const active = memories.filter(m => !m.archived);
  const archived = memories.filter(m => m.archived);
  const pinLimit = data.pinLimit ?? 5;
  const pinnedCount = active.filter(m => m.pinned).length;
  const pinState = { atPinLimit: pinnedCount >= pinLimit, pinLimit };
  const info = modal
    ? `<p>Saved on this computer. Projects using this repository share these preferences. Runnable commands stay in AGENTS.md.</p>
       <p>${recall ? 'Pinned preferences always go to the agent, plus up to three relevant ones when a run starts.' : 'Paused for new runs. Orc still saves corrections.'}</p>`
    : health(data, active.length);
  return header + info + `<div class="pm-bar"><div class="pm-title"><h3>Remembered from chat</h3>
      ${active.length ? `<span class="pm-limit">${pinnedCount} of ${pinLimit} pinned</span>` : ''}</div>
    <orc-switch label="Use in new runs" ${recall ? 'checked' : ''}></orc-switch></div>
    ${notice ? `<p class="pm-notice" role="alert">${esc(notice)}</p>` : ''}
    ${active.map(m => memoryRow(m, recall, pinState)).join('') || '<p>No active memories yet.</p>'}
    ${archived.length ? `<details ${expanded ? 'open' : ''}>
      <summary>${chevron}Archived (${archived.length})</summary>
      <p>Orc archives an unpinned memory after 90 days without sending it. Pinned memories are always sent and never expire. At 100 active memories, Orc archives the unpinned one sent in the fewest runs. The longest idle goes first in a tie.</p>
      ${archived.map(m => memoryRow(m, recall)).join('')}</details>` : ''}
    ${modal ? `<p>${disable}</p>` : `<p class="pm-all">Memory is on for every project. <a href="#settings/plugin/project-memory">Turn it off for all of them in Settings</a>.</p>`}`;
}

const ALL_CHANGED = 'orc:project-memory-all';
const isOn = data => Boolean(data.enabled && !data.off);

export async function readMemory(project, signal, action = 'view', item) {
  try {
    const response = await fetch('/api/project-memory', {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project, action, topic: item?.topic, version: item && Number(item.version) }),
    });
    const data = await response.json();
    return response.ok ? data : { error: data.error || 'Could not load memories.' };
  } catch {
    return { error: 'Could not reach Orc.' };
  }
}

let headingSeq = 0;
function mountProjectMemory({ tray, panels, currentProject: current, projectName, modal, changed }) {
  const controller = new AbortController();
  const { signal } = controller;
  const button = document.createElement('button');
  button.type = 'button';
  if (!modal) button.id = 'nc-memory';
  button.hidden = true;
  button.textContent = 'Project memory';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'nc-memory-panel');
  const panel = document.createElement(modal ? 'dialog' : 'section');
  panel.id = modal ? '' : 'nc-memory-panel';
  panel.classList.add('pm-panel');
  const heading = modal ? 'memory-' + ++headingSeq : 'pm-title';
  panel.hidden = true;
  panel.tabIndex = -1;
  panel.setAttribute('aria-labelledby', heading);
  tray?.append(button);
  panels.append(panel);
  let request = 0;
  let statusRequest = 0;
  let activeProject = '';
  let lastData = null;
  function setState(state) {
    if (state === 'on' || state === 'off') {
      button.dataset.state = state;
      button.textContent = state === 'on' ? 'Project memory: on' : 'Project memory: off';
    } else {
      delete button.dataset.state;
      button.textContent = 'Project memory';
    }
  }
  async function syncStatus(project) {
    const seq = ++statusRequest;
    const data = await readMemory(project, signal, 'status');
    if (seq !== statusRequest || project !== activeProject) return;
    if (typeof data?.enabled !== 'boolean') return;
    setState(isOn(data) ? 'on' : 'off');
  }
  // The choice for every project, made from the panel once it is off.
  async function setAll(action) {
    const project = current();
    const data = await readMemory(project, signal, action);
    if (signal.aborted || data.error) return;
    if (project) {
      statusRequest++;
      syncStatus(project);
    }
    if (!panel.hidden) update('view');
  }
  // Settings holds the same switch: a change there shows on this link too.
  window.addEventListener(ALL_CHANGED, () => {
    const project = current();
    if (!project) return;
    statusRequest++;
    syncStatus(project);
  }, { signal });
  function close() {
    request++;
    lastData = null;
    if (modal && panel.open) panel.close();
    button.setAttribute('aria-expanded', 'false');
    panel.hidden = true;
    panel.removeAttribute('aria-busy');
    panel.replaceChildren();
    delete panel.dataset.project;
  }
  async function update(action, item) {
    if (['all-on', 'all-off'].includes(action)) return setAll(action);
    if (action === 'close') {
      close();
      if (!modal) button.focus();
      return;
    }
    const project = current();
    if (!project || panel.hasAttribute('aria-busy')) return;
    const seq = ++request;
    panel.dataset.project = project;
    panel.setAttribute('aria-busy', 'true');
    const data = await readMemory(project, signal, action, item);
    if (signal.aborted || request !== seq) return;
    if (project !== current()) return close();
    statusRequest++;
    const keepPanel = Boolean(data.error && lastData && ['pin', 'unpin'].includes(action));
    const shown = keepPanel ? lastData : data;
    if (!data.error) lastData = data;
    setState(!shown.error && typeof shown.enabled === 'boolean' ? (isOn(shown) ? 'on' : 'off') : null);
    panel.removeAttribute('aria-busy');
    button.setAttribute('aria-expanded', 'true');
    panel.innerHTML = content(projectName(project), shown, panel.querySelector('details')?.open, heading, modal, keepPanel ? data.error : '');
    panel.hidden = false;
    if (modal && !panel.open) panel.showModal();
    if (!data.error && action !== 'view') changed?.(project, data);
    const focusTarget = ['pause', 'resume'].includes(action)
      ? panel.querySelector('orc-switch')
      : ['pin', 'unpin'].includes(action) && item?.topic
        ? panel.querySelector(`.pm-pin[data-topic="${CSS.escape(item.topic)}"]`)
        : null;
    (focusTarget || panel).focus({ preventScroll: true });
    if (!item && !modal) panel.scrollIntoView({ block: 'nearest' });
  }
  if (modal) panel.addEventListener('cancel', close);
  window.addEventListener('hashchange', close, { signal });
  button.addEventListener('click', () => update(panel.hidden ? 'view' : 'close'));
  panel.addEventListener('click', event => {
    const target = event.target.closest('[data-action]');
    if (target) update(target.dataset.action, target.dataset);
  });
  panel.addEventListener('change', event => {
    if (event.target.matches('orc-switch')) update(event.target.checked ? 'resume' : 'pause');
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      update('close');
    }
  });
  function updateProject(project) {
    const next = project || '';
    button.hidden = !next;
    if (panel.dataset.project && next !== panel.dataset.project) close();
    if (next === activeProject) return;
    activeProject = next;
    statusRequest++;
    setState(null);
    if (next) syncStatus(next);
  }
  return { update: updateProject, open: () => update('view'), close, dispose() {
    controller.abort();
    button.remove();
    panel.remove();
  } };

}

function memoryDialog(showChanges) {
  let repo, label;
  const panel = mountProjectMemory({
    modal: true, panels: document.body, currentProject: () => repo,
    projectName: () => label, changed: showChanges,
  });
  return {
    open(path, name) {
      panel.close();
      repo = path;
      label = name;
      panel.open();
    },
    close: panel.close,
    dispose: panel.dispose,
  };
}

function mountMemoryStorage(slot) {
  const controller = new AbortController();
  const dialog = memoryDialog(() => load());
  const size = bytes => bytes ? formatBytes(bytes) : '0 KB';
  const name = row => row.project?.split(/[\\/]/).pop() || 'Unlisted project ' + row.id.slice(0, 8);
  const clearButton = (target, text, label, disabled = false) =>
    `<button type="button" class="settings-btn-inline" data-clear="${esc(target)}" aria-label="${esc(label)}" ${disabled ? 'disabled' : ''}>${text}</button>`;

  async function load(target) {
    slot.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch('/api/project-memory', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify(target ? { action: 'clear', target, confirmed: true } : { action: 'storage' }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Project memory unavailable.');
      const { projects } = data;
      slot.innerHTML = `<div class="pm-storage">
        <a href="#campaigns">Open Projects →</a>
        <orc-switch class="pm-all-switch" label="Remember preferences in every project" ${data.off ? '' : 'checked'}></orc-switch>
        <p>Memory is on for every project. Turning it off here stops saving and sending memories everywhere without deleting them. To turn it off for one project, open that project's home and choose Project memory.</p>
        <header><div><h3 tabindex="-1">Memories on this computer</h3>
          <p role="status">${size(data.size)} across ${projects.length} repositor${projects.length === 1 ? 'y' : 'ies'}</p></div>
          ${clearButton('all', 'Clear all…', 'Clear all memories', !projects.length)}</header>
        <ul>${projects.map(row => `<li><div title="${esc(row.project || '')}">${row.project
            ? `<button type="button" class="settings-btn-inline" data-manage="${esc(row.id)}">${esc(name(row))}</button>`
            : esc(name(row))}
          <p>${row.active} active${row.pinned ? ` (${row.pinned} pinned)` : ''} · ${row.archived} archived · ${size(row.size)}${row.enabled === false ? " · Off" : row.recall === false ? " · Paused" : ""}</p></div>
          ${clearButton(row.id, 'Clear…', 'Clear memories for ' + name(row))}</li>`).join('')}</ul>
        <p>Clearing removes saved memories and their history. Your settings and chats stay intact.</p></div>`;
      for (const button of slot.querySelectorAll('[data-manage]')) {
        const row = projects.find(item => item.id === button.dataset.manage);
        button.onclick = () => dialog.open(row.project, name(row));
      }
      slot.querySelector('.pm-all-switch').addEventListener('change', async event => {
        const data = await readMemory('', controller.signal, event.target.checked ? 'all-on' : 'all-off');
        if (data.error) event.target.checked = !event.target.checked;
        else window.dispatchEvent(new CustomEvent(ALL_CHANGED));
      });
      if (target) slot.querySelector('h3').focus();
      for (const button of slot.querySelectorAll('[data-clear]')) {
        button.onclick = () => {
          const id = button.dataset.clear;
          const row = projects.find(item => item.id === id);
          const scope = row ? row.project || name(row) : 'all projects';
          if (!slot.hasAttribute('aria-busy') && window.confirm(
            `Permanently clear all active and archived memories and their history for ${scope}? This cannot be undone.`
          )) load(id);
        };
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      slot.innerHTML = `<p role="alert">${esc(error.message)}</p><button type="button" class="settings-btn-inline">Try again</button>`;
      slot.querySelector('button').onclick = () => load();
    } finally {
      slot.removeAttribute('aria-busy');
    }
  }
  load();
  return () => { controller.abort(); dialog.dispose(); };
}

export async function activateMemory({ base, settings }, onChange) {
  const dialog = memoryDialog(onChange);
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = base + 'project-memory.css';
  const loaded = new Promise(resolve => {
    stylesheet.onload = resolve;
    stylesheet.onerror = resolve;
  });
  document.head.append(stylesheet);
  await loaded;
  const disposeComposer = extendProjectComposer(mountProjectMemory);
  const disposeChat = extendChatIntro('campaigns', chatMemories);
  settings(mountMemoryStorage);
  return { ...dialog, dispose() {
    dialog.dispose();
    disposeComposer();
    disposeChat();
    stylesheet.remove();
  } };
}
