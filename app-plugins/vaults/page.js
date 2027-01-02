// A vault's own page: the frame it shows in, what its builder says over it, and
// everything the vault keeps for it (notes, proposals, automations, settings).
// screen.js gives each of them its place.
import { $, announce, esc, relativeStamp } from '/js/core.js';
import { outsideMarkdownHtml } from '/js/user-markdown.js';
import { attachmentKind } from '/js/chat-timeline.js';
import { fileChipHtml } from '/js/attachment-file.js';
import { liveEventsConnected, onLiveEvent } from '/js/live-events.js';
import { hasDesktopWindows, openInNewWindow } from '/js/desktop-windows.js';
import { vaultIcon } from './icons.js';
import { icon } from './parts.js';
import {
  VAULT_NOTE_LIMIT, VAULT_SOUL_LIMIT, vaultBuildEndedLine, vaultBuildSource, vaultByteLength, vaultCountLabel,
  vaultLink, vaultMeterPercent, vaultMode, vaultNotePath, vaultNoteUrl, vaultPageGesture, vaultPageRequest, vaultPageState, vaultPageStore, vaultPageUrl, vaultPermalink, vaultQueue,
  vaultSizeLabel, vaultToolLabel, vaultTrustsLink, VAULT_PAGE_TOO_LONG, VAULT_PAGE_WAIT_MS, vaultPageAnswer,
  VAULT_COMPOSE_PRESS, vaultCompose,
} from './vault-helpers.js';

const ICON = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
export const TRASH_PATH = '~/.orc/vaults/.trash';
const FRESH_MS = 2200;
const BUILD_POLL_MS = 1500;
const IDLE_POLL_MS = 15000;
const FRAME_SWAP_MS = 4000;
// What the builder said shows for this long, unless it is put away before.
const SAID_MS = 60 * 60 * 1000;
const SAID_KEY = 'orc.vaults.said';
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
// What the frame may do: run the page's own script. It opens no window, so a
// link in the page is handed to Orc (see onPageMessage). The routes' own
// policies say the same.
const FRAME_SANDBOX = 'allow-scripts';
const LINK_LABEL_MAX = 80;
const PANEL_ICONS = {
  proposals: '<path d="M4 13.5 6.5 5h11L20 13.5V19H4z"/><path d="M4 13.5h4.5l1 2.5h5l1-2.5H20"/>',
  soul: '<path d="M12 3.5c.6 4.6 3.9 7.9 8.5 8.5-4.6.6-7.9 3.9-8.5 8.5-.6-4.6-3.9-7.9-8.5-8.5 4.6-.6 7.9-3.9 8.5-8.5z"/>',
  model: '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9.5 9.5h5v5h-5zM9 2.5V5M15 2.5V5M9 19v2.5M15 19v2.5M2.5 9H5M2.5 15H5M19 9h2.5M19 15h2.5"/>',
  automations: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  tools: '<path d="M14.5 6.5a4 4 0 0 0-5 5l-5.5 5.5 2 2 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2-2z"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 5v4h4M12 8v4.5l3 1.5"/>',
  notes: '<path d="M7 3.5h7.5L19 8v12.5H7z"/><path d="M14.5 3.5V8H19M10 12.5h6M10 16h6"/>',
  devices: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
  settings: '<path d="M5 7h9M18 7h1M5 12h1M10 12h9M5 17h7M16 17h3"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="14" cy="17" r="2"/>',
};
const panelIcon = name => `<svg class="vault-panel-icon" ${ICON}>${PANEL_ICONS[name]}</svg>`;

// Loaded with the first settings that need them.
let qrCodeFn = null, qrCodeLoading = null, pickersLoading = null;
const ensureVaultQrCode = () => (qrCodeLoading ??= import('/vendor/orc-qr.min.js').then(mod => {
  qrCodeFn = mod.default || mod;
  render();
}, () => { qrCodeLoading = null; }));
const ensurePickers = () => (pickersLoading ??= Promise.all([import('/js/model-picker.js'), import('/js/effort-slider.js')]).then(syncControls, () => { pickersLoading = null; }));

// ---------- State ----------

// Where screen.js puts things, and what it does for this file: {stage, notices,
// panels, templates(), draft(text) or null, changed(detail)}.
let spots = null;
let pluginSignal = null;
let active = false;
let tab = '';
let detailSlug = '';
let detail = null;
let detailError = '';
let detailRequest = 0;
let busy = '';
let keepFocus = '';
let soulEditing = false;
let soulDraft = null;
let soulBase;
let soulStale = null;
let openNote = null;
let noteDraft = null;
let noteStale = null;
let noteLoading = '';
let noteConfirmDelete = false;
let newNoteDraft = '';
let freshNote = '';
let freshTimer = 0;
let pollTimer = 0;
let frameTimer = 0;
// The link the page last asked Orc to open, waiting for the user's word.
let askedLink = null;
// The Worker already holds a vault of this one's id, which syncing here would join.
let syncJoin = false;
// The open vault's live data as last read, undefined until it changes.
let live;
let liveRequest = 0;
let composing = false;
// What the page was last told, so a poll that changed nothing tells it nothing.
let pageToldAs = '';
let modeToldAs = '';
// When Orc itself last saw a click or key, and when each page window said it
// had loaded, for vaultPageGesture.
let orcInputAt = -Infinity;
const pageShownAt = new WeakMap();
const sectionStatus = {};

function resetDetailState() {
  detail = openNote = noteDraft = noteStale = soulDraft = soulStale = askedLink = null;
  soulBase = live = undefined;
  detailError = noteLoading = newNoteDraft = pageToldAs = busy = keepFocus = '';
  soulEditing = noteConfirmDelete = syncJoin = false;
  for (const key of Object.keys(sectionStatus)) delete sectionStatus[key];
}

/** Reads `url`, or sends `body` to it. Answers {ok, status, data} and never throws. */
export async function request(url, body) {
  let response = null;
  try {
    response = await fetch(url, body === undefined
      ? { cache: 'no-store', signal: pluginSignal }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: pluginSignal });
  } catch {}
  const data = response ? await response.json().catch(() => ({})) : {};
  return { ok: !!response?.ok, status: response?.status || 0, data: data && typeof data === 'object' ? data : {} };
}

export const vaultUrl = slug => `/api/vaults/${encodeURIComponent(slug)}`;
const isBuilding = () => detail?.build?.state === 'building';

// A page that is building is read again every moment so its frame follows the
// build; an idle one now and then, as an automation can start it.
function schedulePoll() {
  clearTimeout(pollTimer);
  if (!active || document.hidden) return;
  pollTimer = setTimeout(() => {
    loadDetail(detailSlug);
    if (!liveEventsConnected()) readLive();
  }, isBuilding() ? BUILD_POLL_MS : IDLE_POLL_MS);
}

async function loadDetail(slug) {
  const generation = ++detailRequest;
  const result = await request(vaultUrl(slug));
  if (generation !== detailRequest || slug !== detailSlug) return;
  if (!result.ok || !result.data.vault) {
    detailError = result.data.error || (result.status === 404 ? 'That vault does not exist.' : 'Could not load this vault.');
    if (result.status === 404) detail = null;
  } else {
    detailError = '';
    const wasBuilding = isBuilding();
    detail = result.data;
    followOpenNote();
    if (wasBuilding && !isBuilding()) announce(vaultBuildEndedLine(detail.build));
  }
  if (active) render();
  schedulePoll();
}

// An approved entry, or an edit made elsewhere, rewrites the open note. An
// untouched editor takes the new text rather than offering to save over it.
async function followOpenNote() {
  const listed = openNote && noteDraft === null && (detail?.notes || []).find(note => note.path === openNote.path);
  if (!listed || listed.mtime === openNote.mtime) return;
  const slug = detailSlug;
  const path = openNote.path;
  const result = await request(vaultNoteUrl(slug, path));
  if (slug !== detailSlug || openNote?.path !== path || noteDraft !== null || !result.ok || !result.data.note) return;
  openNote = result.data.note;
  if (active) render();
}

function statusHtml(section) {
  const entry = sectionStatus[section] || {};
  const action = entry.reload ? ` <button type="button" class="settings-btn-inline" id="vault-${section}-reload" data-vault-reload="${section}">Reload</button>` : '';
  return `<p id="vault-${section}-status" class="vault-status${entry.tone ? ` is-${entry.tone}` : ''}" role="status" aria-live="polite">${esc(entry.text || '')}${action}</p>`;
}

function setStatus(section, text, tone = '', reload = false) {
  sectionStatus[section] = { text, tone, reload };
  const el = $(`vault-${section}-status`);
  if (el && !reload) {
    el.className = `vault-status${tone ? ` is-${tone}` : ''}`;
    el.textContent = text;
  }
}

// ---------- Drawing ----------

const PANELS = {
  notes: () => proposalsHtml() + notesHtml(),
  automations: () => automationsHtml(),
  settings: () => modelHtml() + toolsHtml() + historyHtml() + devicesHtml() + soulHtml() + settingsHtml(),
};

function render() {
  if (!active) return;
  spots.changed(detail);
  syncStage();
  tellPages();
  tellModes();
  place(spots.notices, detail ? noticesHtml() : '');
  const shown = PANELS[tab];
  if (place(spots.panels, !shown ? '' : detail ? `<div class="vault-sections">${shown()}</div>` : waitingHtml())) syncControls();
}

const waitingHtml = () => (detailError
  ? `<p class="pj-empty" role="alert">${esc(detailError)} <button type="button" class="pf-link" data-vault-retry>Try again</button></p>`
  : '<p class="pj-empty is-waiting" role="status">Loading…</p>');

// Draws `html` in `node` when it changed, and keeps the focus, the selection
// and the reader's place through it. Answers whether it drew.
function place(node, html) {
  const held = node.contains(document.activeElement) ? document.activeElement : null;
  const wanted = !busy && keepFocus && html.includes(`id="${keepFocus}"`) ? keepFocus : '';
  if (node.drawn === html && !wanted) return false;
  const id = held?.id || (document.activeElement === document.body ? wanted : '');
  const selection = held && typeof held.selectionStart === 'number' ? [held.selectionStart, held.selectionEnd] : null;
  const textScroll = held?.tagName === 'TEXTAREA' ? held.scrollTop : 0;
  if (node.drawn !== html) {
    node.drawn = html;
    node.innerHTML = html;
  }
  if (wanted) keepFocus = '';
  const el = id && ($(id) || (wanted && $(wanted)));
  if (!el || !node.contains(el)) return true;
  el.focus({ preventScroll: true });
  if (selection && typeof el.setSelectionRange === 'function') { try { el.setSelectionRange(...selection); } catch {} }
  if (textScroll) el.scrollTop = textScroll;
  return true;
}

// The model picker and effort slider are elements with their own state, made
// anew by each drawing.
function syncControls() {
  const picker = $('vault-model'), effort = $('vault-effort'), settings = detail?.settings;
  if (!picker || !settings) return;
  ensurePickers();
  picker.selection = { agent: 'claude', model: settings.model, effort: settings.effort, fast: false };
  effort.value = settings.effort;
}

// ---------- The page's frame ----------

// A vault in a preview of Orc has no chat, and neither has a page on its own.
const hasChat = () => Boolean(spots.draft && detail.work);

function stageEmptyHtml() {
  const starters = hasChat() ? spots.templates().filter(template => template.starter).slice(0, 3) : [];
  return `<div class="vault-stage-empty">${vaultIcon({ ...detail.vault, work: detail.work }, 72)}
    <h2>${esc(detail.vault.name)} has no page yet</h2>
    <p>Say what it should show in the chat, as plainly as you would to a person. You can keep changing it the same way.</p>
    ${starters.length ? `<div class="vault-quick">${starters.map(template => `<button type="button" class="cmp-btn cmp-btn-compact" data-vault-starter="${esc(template.id)}">${esc(template.label)}</button>`).join('')}</div>` : ''}
  </div>`;
}

function syncStage() {
  const { stage } = spots;
  if (tab !== 'overview' || !detail) {
    stage.replaceChildren();
    delete stage.dataset.key;
    if (tab === 'overview') stage.innerHTML = waitingHtml();
    return;
  }
  const { page } = detail.vault;
  const key = page?.exists ? `page:${detailSlug}:${page.version}` : `empty:${detailSlug}:${isBuilding()}`;
  if (stage.dataset.key === key) return;
  const reloading = page?.exists && stage.dataset.key?.startsWith(`page:${detailSlug}:`);
  stage.dataset.key = key;
  if (!page?.exists) {
    // While its first page is built, the trip there fills the screen.
    stage.innerHTML = isBuilding() ? '' : stageEmptyHtml();
    return;
  }
  // Each version loads in a frame of its own: changing one frame's address
  // would add every save of a build to the Back button's history.
  const frame = document.createElement('iframe');
  frame.id = 'vault-frame';
  frame.className = 'vault-frame';
  frame.title = `${detail.vault.name || detailSlug} page`;
  frame.setAttribute('sandbox', FRAME_SANDBOX);
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.src = vaultPageUrl(detailSlug, page.version, orcMode());
  if (!reloading) {
    stage.replaceChildren(frame);
    return;
  }
  // The page on show stays until its next version has loaded over it. A
  // version still loading when a newer one arrives is dropped, so only the
  // newest ever takes the stage.
  const settle = () => {
    clearTimeout(frameTimer);
    for (const old of stage.querySelectorAll('.vault-frame')) if (old !== frame) old.remove();
    frame.classList.remove('is-loading');
  };
  for (const old of stage.querySelectorAll('.vault-frame')) {
    if (old.classList.contains('is-loading')) old.remove();
    else old.removeAttribute('id');
  }
  frame.classList.add('is-loading');
  frame.addEventListener('load', settle, { once: true });
  clearTimeout(frameTimer);
  frameTimer = setTimeout(settle, FRAME_SWAP_MS);
  stage.append(frame);
}

// ---------- What the builder says, over the chat ----------

function readSaid() {
  try { return JSON.parse(localStorage.getItem(SAID_KEY)) || {}; } catch { return {}; }
}
function putAway() {
  try { localStorage.setItem(SAID_KEY, JSON.stringify({ ...readSaid(), [detailSlug]: detail.build.endedAt })); } catch {}
}

function noticesHtml() {
  const build = detail.build || {}, from = vaultBuildSource(build), { page } = detail.vault;
  // A page with its own box says these itself: vaults.css keeps them off the page.
  const saidByPage = page?.ownsBox ? ' is-said-by-page' : '';
  let body = '';
  if (isBuilding()) {
    // The trip to a first page has a line of its own.
    if (page?.exists) {
      body = `<p class="vault-said-line${saidByPage}" role="status"><span class="status-spinner" aria-hidden="true"></span>
        <span>${from ? `${esc(from)} is changing this page. ` : ''}${esc(build.activity || 'Working')}…</span>
        <button type="button" class="pf-link" id="vault-stop" data-vault-stop ${busy === 'stop' ? 'disabled' : ''}>${busy === 'stop' ? 'Stopping…' : 'Stop'}</button></p>`;
    }
  } else if (build.outcome) {
    const failed = build.outcome !== 'completed';
    const recent = failed || Date.now() - new Date(build.endedAt) < SAID_MS;
    // A page with its own box says the reply itself; what the build did to
    // the page's automations is Orc's to say.
    const reply = failed ? vaultBuildEndedLine(build) : page?.ownsBox ? '' : build.reply;
    if (recent && readSaid()[detailSlug] !== build.endedAt && (reply || build.changes?.length)) {
      body = `<div class="vault-said-line${failed ? ' is-error' : ''}"><div>${reply ? `<p>${from ? `${esc(from)}: ` : ''}${esc(reply)}</p>` : ''}
        ${build.changes?.length ? `<ul>${build.changes.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}</div>
        ${failed && !from && build.prompt ? `<button type="button" class="pf-link" id="vault-again" data-vault-again ${busy ? 'disabled' : ''}>Try again</button>` : ''}
        <button type="button" class="dk-btn" id="vault-said-away" data-vault-said-away aria-label="Put this away" title="Put this away">${icon('close')}</button></div>`;
    }
    body += (build.denied || []).map((tool, index) => `<div class="vault-said-line"><p>This page asked to use <strong>${esc(vaultToolLabel(tool))}</strong>, which it is not allowed.</p>
      <button type="button" class="cmp-btn cmp-btn-compact" id="vault-allow-${index}" data-vault-allow="${esc(tool)}" ${busy ? 'disabled' : ''}>Allow for this page</button></div>`).join('');
  }
  return `${detailError ? `<p class="vault-said-line is-error" role="status">${esc(detailError)}</p>` : ''}${body}${queuedHtml(saidByPage)}${linkAskHtml()}${statusHtml('ask')}`;
}

// What waits until the build ahead of it ends. Edit takes one back into the chat.
function queuedHtml(saidByPage) {
  const held = detail.build?.queueError;
  return vaultQueue(detail).map(item => `<div class="vault-said-line${held ? ' is-error' : saidByPage}"><div><p><strong>${held ? `Not started: ${esc(held)}` : 'Next'}</strong> ${esc(item.prompt)}</p>${turnPicturesHtml(item.attachments)}</div>
    ${hasChat() && !item.attachments?.length ? `<button type="button" class="pf-link" id="vault-queued-edit-${esc(item.id)}" data-vault-queued-edit="${esc(item.id)}" ${busy ? 'disabled' : ''}>Edit</button>` : ''}
    <button type="button" class="pf-link" id="vault-queued-remove-${esc(item.id)}" data-vault-queued-remove="${esc(item.id)}" ${busy ? 'disabled' : ''}>Remove</button></div>`).join('');
}

// A file in Orc's attachments folder by its full path, or, from before, one
// kept beside the page.
function turnPicturesHtml(paths) {
  if (!paths?.length) return '';
  const url = path => (path.startsWith('/') ? `/api/attachments/${encodeURIComponent(path.split('/').pop())}`
    : `${vaultUrl(detailSlug)}/page/${path.split('/').map(encodeURIComponent).join('/')}`);
  return `<span class="vault-said-files">${paths.map(path => (attachmentKind(path) === 'image'
    ? `<img src="${esc(url(path))}" alt="Attached picture" loading="lazy">` : fileChipHtml(path, url(path)))).join('')}</span>`;
}

// A page cannot open a window, so its links wait here for the user's word.
function linkAskHtml() {
  if (!askedLink) return '';
  const label = askedLink.label.length > LINK_LABEL_MAX ? `${askedLink.label.slice(0, LINK_LABEL_MAX - 1)}…` : askedLink.label;
  return `<div class="vault-said-line vault-link-ask" role="group" aria-labelledby="vault-link-text">
    <div><p id="vault-link-text">Open <strong translate="no" title="${esc(askedLink.href)}">${esc(label)}</strong> from this page?</p>
    ${askedLink.own ? '' : `<label><input type="checkbox" id="vault-link-always"> Always open links to <span translate="no">${esc(askedLink.host)}</span></label>`}</div>
    <button type="button" class="cmp-btn cmp-btn-compact" id="vault-link-drop" data-vault-link-drop>Not now</button>
    <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" id="vault-link-open" data-vault-link-open>Open</button>
  </div>`;
}

function settingsHtml() {
  const { path } = detail.vault;
  return `<section class="vault-panel" aria-labelledby="vault-settings-title">
    <div class="vault-panel-head">${panelIcon('settings')}<h3 id="vault-settings-title">This vault</h3>
      ${detail.work ? '<button type="button" class="settings-btn-inline" data-screen-act="look">Name and icon</button>' : ''}</div>
    <p class="vault-note">Its folder: <code translate="no">${esc(path || '')}</code></p>
    <div class="vault-panel-foot">
      <span class="vault-note">Deleting moves the vault, its page and its notes to <code translate="no">${esc(TRASH_PATH)}</code>.</span>
      <button type="button" class="settings-btn-inline vault-danger" id="vault-delete-open" data-screen-act="delete">Delete vault</button>
    </div>
  </section>`;
}

// ---------- Building ----------

// Sends `action` and shows the vault as it is after it. Answers with the
// error, or '' once it is in.
async function buildAction(name, action, body, problem) {
  const slug = detailSlug;
  busy = name;
  delete sectionStatus.ask;
  render();
  const result = await request(`${vaultUrl(slug)}/${action}`, body);
  if (slug === detailSlug) busy = '';
  if (slug !== detailSlug || !active) return { error: 'The vault was closed.' };
  // A poll that left before this did must not put the older answer back.
  detailRequest++;
  const error = result.ok && result.data.vault ? '' : result.data.error || problem;
  if (error) {
    sectionStatus.ask = { text: error, tone: 'error' };
    announce(error);
    loadDetail(slug);
  } else detail = result.data;
  render();
  schedulePoll();
  return { error, unqueued: result.data.unqueued };
}

// Takes a waiting change out of the queue, back into the chat's box to edit.
// Answers with the error, or ''.
async function unqueue(id, edit) {
  if (busy) return '';
  const { error, unqueued } = await buildAction('unqueue', 'unqueue', { id }, 'Could not change the queue. Try again.');
  if (error) return error;
  if (edit && unqueued) spots.draft(unqueued.prompt);
  announce(edit ? 'Moved back to the chat.' : 'Removed from the queue.');
  return '';
}

// Starts a build the page itself asked for, or queues it while one runs.
async function startBuild(prompt, attachments) {
  const waiting = vaultQueue(detail).length;
  const { error } = await buildAction('ask', 'build', { prompt, ...(attachments?.length ? { attachments } : {}) }, 'Could not start the build. Try again.');
  if (!error) announce(vaultQueue(detail).length > waiting ? 'Queued. It builds when this one finishes.' : 'Building the page.');
  return error;
}

// Asks for a build that failed once more, in the same words and with the same files.
function buildAgain() {
  const { prompt } = detail.build, asked = (detail.history || []).findLast(item => item.prompt === prompt);
  return startBuild(prompt, (asked?.attachments || []).filter(path => path.startsWith('/')));
}

async function stopBuild() {
  if (!busy) await buildAction('stop', 'stop', {}, 'Could not stop the build. Try again.');
}

// ---------- What its other tabs show ----------

function markdownHtml(text) {
  return outsideMarkdownHtml(text, { newTab: true }) ?? `<pre>${esc(text)}</pre>`;
}

function formatDate(seconds) {
  const when = new Date(Number(seconds) * 1000);
  if (!Number.isFinite(when.getTime())) return '';
  const sameYear = when.getFullYear() === new Date().getFullYear();
  return when.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

function modelHtml() {
  const settings = detail.settings || {};
  const accounts = Array.isArray(detail.accounts) ? detail.accounts : [];
  const saving = busy === 'model';
  const account = settings.account || accounts[0] || '';
  return `<section class="vault-panel" aria-labelledby="vault-model-title">
    <div class="vault-panel-head">${panelIcon('model')}<h3 id="vault-model-title" tabindex="-1">Model</h3><p>What builds this page, when you ask and when it rebuilds itself.</p></div>
    <div class="vault-model-row">
      <div class="vault-field"><span id="vault-model-label">Model</span><orc-model-picker id="vault-model" floating aria-labelledby="vault-model-label"></orc-model-picker></div>
      <div class="vault-field"><span aria-hidden="true">Effort</span><orc-effort-slider id="vault-effort"></orc-effort-slider></div>
    </div>
    ${accounts.length > 1 ? `<label class="vault-field vault-account">Claude login
      <orc-select id="vault-account" aria-label="Claude login" ${saving ? 'disabled' : ''}>${accounts.map(name => `<option value="${esc(name)}"${name === account ? ' selected' : ''}>${esc(name)}</option>`).join('')}</orc-select></label>
      <p class="vault-note">Connections such as Notion belong to a login, so pick the one that has them.</p>` : ''}
    ${statusHtml('model')}
  </section>`;
}

function automationAlertHtml(item, index, disabled) {
  const { condition, message } = item.alert || {};
  const when = condition || 'When the check succeeds';
  const detail = message ? `${when}, say “${message}”` : when;
  return `<div class="vault-alert">
    <label class="vault-switch"><input type="checkbox" role="switch" id="vault-notify-${index}" data-vault-notify="${esc(item.id)}"
      aria-label="${esc('Notify me about ' + item.title)}" aria-describedby="vault-rule-${index}" ${item.notify ? 'checked' : ''} ${disabled}><span>Notify me</span></label>
    <span id="vault-rule-${index}">${esc(detail)}</span>
  </div>`;
}

function automationsHtml() {
  const settings = detail.settings || {};
  const automations = Array.isArray(settings.automations) ? settings.automations : [];
  const disabled = busy === 'automations' ? 'disabled' : '';
  const row = (item, index) => `<li class="vault-automation${item.enabled ? '' : ' is-off'}">
      <div class="vault-automation-text">
        <span class="vault-automation-title" id="vault-automation-${index}">${esc(item.title)}</span>
        <span class="vault-tag">${esc(item.label)}</span>
        ${$('automations-btn') ? `<a href="#automations/vault:${esc(detailSlug)}:${esc(item.id)}">Edit steps and view history</a>` : ''}
        <p>${esc(item.do)}</p>
        ${item.lastRun ? `<p class="vault-note">Last ran ${esc(relativeStamp(new Date(item.lastRun)).replace(/^./, first => first.toLowerCase()))}</p>` : ''}
        ${automationAlertHtml(item, index, disabled)}
      </div>
      <div class="vault-automation-actions">
        <label class="vault-switch"><input type="checkbox" role="switch" id="vault-automation-on-${index}" data-vault-automation-on="${esc(item.id)}" aria-labelledby="vault-automation-${index}" ${item.enabled ? 'checked' : ''} ${disabled}><span>${item.enabled ? 'On' : 'Off'}</span></label>
        <button type="button" class="settings-btn-inline" id="vault-automation-run-${index}" data-vault-automation-run="${esc(item.id)}" aria-label="${esc(`Run ${item.title} now`)}" ${disabled || isBuilding() ? 'disabled' : ''}>Run now</button>
        <button type="button" class="settings-btn-inline vault-danger" id="vault-automation-delete-${index}" data-vault-automation-delete="${esc(item.id)}" aria-label="${esc(`Delete ${item.title}`)}" ${disabled}>Delete</button>
      </div>
    </li>`;
  return `<section class="vault-panel" aria-labelledby="vault-automations-title">
    <div class="vault-panel-head">${panelIcon('automations')}<h3 id="vault-automations-title" tabindex="-1">Page automations</h3><p>Ask the chat when this page should rebuild itself, and what to say in a notification.</p></div>
    ${automations.length ? `<ul class="vault-automations">${automations.map(row).join('')}</ul>` : '<p class="vault-note">Nothing yet. This page changes only when you ask.</p>'}
    <label class="vault-switch vault-calendar"><input type="checkbox" role="switch" id="vault-calendar" data-vault-calendar ${settings.calendar ? 'checked' : ''} ${disabled}><span>Give each build my next 24 hours of meetings, from Calendar</span></label>
    ${statusHtml('automations')}
  </section>`;
}

function toolsHtml() {
  const tools = Array.isArray(detail.settings?.tools) ? detail.settings.tools : [];
  const links = Array.isArray(detail.settings?.links) ? detail.settings.links : [];
  const disabled = busy === 'tools' ? 'disabled' : '';
  return `<section class="vault-panel" aria-labelledby="vault-tools-title">
    <div class="vault-panel-head">${panelIcon('tools')}<h3 id="vault-tools-title" tabindex="-1">Allowed tools</h3><p>A build may use what your own Claude may use, with your settings. A web or connection tool it is still refused can be allowed here, and then automations may use it too.</p></div>
    ${tools.length ? `<ul class="vault-tools">${tools.map((tool, index) => `<li><span><strong>${esc(vaultToolLabel(tool))}</strong> <code translate="no">${esc(tool)}</code></span>
      <button type="button" class="settings-btn-inline" id="vault-tool-remove-${index}" data-vault-tool-remove="${esc(tool)}" aria-label="${esc(`Stop allowing ${vaultToolLabel(tool)}`)}" ${disabled}>Remove</button></li>`).join('')}</ul>`
    : '<p class="vault-note">Nothing beyond your own Claude\'s permissions. When a build is refused a tool, an Allow button appears over the chat.</p>'}
    ${links.length ? `<h4 class="vault-subhead" id="vault-links-title">Sites its links open without asking</h4>
    <ul class="vault-tools" aria-labelledby="vault-links-title">${links.map((host, index) => `<li><span><strong translate="no">${esc(host)}</strong></span>
      <button type="button" class="settings-btn-inline" id="vault-link-remove-${index}" data-vault-link-remove="${esc(host)}" aria-label="${esc(`Ask before opening links to ${host}`)}" ${disabled}>Remove</button></li>`).join('')}</ul>` : ''}
    ${statusHtml('tools')}
  </section>`;
}

function historyHtml() {
  const history = Array.isArray(detail.history) ? [...detail.history].reverse() : [];
  const snapshots = Number(detail.snapshots) || 0;
  const row = item => {
    const from = vaultBuildSource(item);
    const when = item.at ? relativeStamp(new Date(item.at)) : '';
    return `<li><p class="vault-history-asked">${from ? `<span class="vault-tag">${esc(from)}</span> ` : ''}${esc(item.prompt || '')}</p>
      <p class="vault-history-reply${item.outcome === 'completed' ? '' : ' is-error'}">${esc(item.outcome === 'completed' ? item.reply || 'Done.' : vaultBuildEndedLine(item))}</p>
      ${when ? `<p class="vault-note">${esc(when)}</p>` : ''}</li>`;
  };
  return `<section class="vault-panel" aria-labelledby="vault-history-title">
    <div class="vault-panel-head">${panelIcon('history')}<h3 id="vault-history-title" tabindex="-1">History</h3><p>What this page was asked, newest first.</p>
      <button type="button" class="settings-btn-inline" id="vault-undo" data-vault-undo ${snapshots && busy !== 'history' && !isBuilding() ? '' : 'disabled'}>Undo last change</button></div>
    ${history.length ? `<ul class="vault-history">${history.map(row).join('')}</ul>` : '<p class="vault-note">Nothing asked yet.</p>'}
    ${statusHtml('history')}
  </section>`;
}

function proposalsHtml() {
  const pending = Array.isArray(detail.proposals) ? detail.proposals : [];
  const decided = Array.isArray(detail.decided) ? detail.decided : [];
  if (!pending.length && !decided.length) return '';
  const disabled = busy === 'proposals' ? 'disabled' : '';
  const card = (item, index) => `<li class="vault-proposal" style="--vault-i:${index}" aria-labelledby="vault-proposal-${esc(item.id)}">
      <div class="vault-proposal-head"><span class="vault-tag" id="vault-proposal-${esc(item.id)}">Adds to <span translate="no">${esc(item.file)}</span></span>
        ${item.runId ? `<span class="vault-proposal-source">From run <a href="#${encodeURIComponent(item.runId)}" translate="no">${esc(item.runId)}</a></span>` : ''}</div>
      <div class="md vault-md vault-proposal-text">${markdownHtml(item.text || '')}</div>
      ${item.reason ? `<p class="vault-proposal-reason"><span class="sr-only">Reason: </span>${esc(item.reason)}</p>` : ''}
      <div class="vault-proposal-actions">
        <button type="button" class="settings-btn-inline vault-primary" id="vault-approve-${esc(item.id)}" data-vault-decide="approve" data-proposal="${esc(item.id)}" aria-label="${esc(`Approve entry for ${item.file}`)}" ${disabled}>Approve</button>
        <button type="button" class="settings-btn-inline" id="vault-dismiss-${esc(item.id)}" data-vault-decide="dismiss" data-proposal="${esc(item.id)}" aria-label="${esc(`Dismiss entry for ${item.file}`)}" ${disabled}>Dismiss</button>
      </div>
    </li>`;
  return `<section class="vault-panel vault-proposals${pending.length ? ' has-pending' : ''}" aria-labelledby="vault-proposals-title">
    <div class="vault-panel-head">${panelIcon('proposals')}<h3 id="vault-proposals-title" tabindex="-1">Proposals</h3><p>Entries agents want to add. Nothing changes until you approve one; then it joins the note and the page.</p></div>
    ${pending.length ? `<ul class="vault-proposal-list">${pending.map(card).join('')}</ul>` : '<p class="vault-note">No proposals waiting.</p>'}
    ${decided.length ? `<orc-accordion class="vault-decided" label="Decided (${decided.length})"><ul>${decided.map(item => `<li><span class="vault-tag${item.status === 'approved' ? ' is-ok' : ''}">${item.status === 'approved' ? 'Approved' : 'Dismissed'}</span> <span translate="no">${esc(item.file)}</span>: ${esc(String(item.text || '').slice(0, 140))}</li>`).join('')}</ul></orc-accordion>` : ''}
    ${statusHtml('proposals')}
  </section>`;
}

function soulHtml() {
  const text = soulDraft ?? detail.soul?.text ?? '';
  const saving = busy === 'soul';
  const bytes = vaultByteLength(text);
  const over = bytes > VAULT_SOUL_LIMIT;
  const body = soulEditing
    ? `<textarea id="vault-soul" class="vault-text" rows="14" aria-labelledby="vault-soul-title" aria-describedby="vault-soul-count vault-soul-status" spellcheck="true" ${saving ? 'disabled' : ''}>${esc(text)}</textarea>
      <div class="vault-panel-foot">
        <span id="vault-soul-count" class="vault-count${over ? ' is-over' : ''}" aria-live="off">${esc(vaultCountLabel(bytes, VAULT_SOUL_LIMIT))}</span>
        <button type="button" class="settings-btn-inline vault-primary" id="vault-soul-save" data-vault-save-soul ${saving || over || soulDraft === null ? 'disabled' : ''}>${saving ? 'Saving…' : 'Save soul'}</button>
      </div>`
    : text.trim() ? `<div class="md vault-md vault-soul">${markdownHtml(text)}</div>` : '<p class="vault-note">This vault has no soul yet. Edit it to say what the vault is for.</p>';
  return `<section class="vault-panel vault-soul-panel" aria-labelledby="vault-soul-title">
    <div class="vault-panel-head">${panelIcon('soul')}<h3 id="vault-soul-title">Soul</h3><p>What this vault is for, what belongs in it and how agents use it. Every build reads it, and only you change it.</p>
      <button type="button" class="settings-btn-inline" id="vault-soul-toggle" data-vault-soul-toggle aria-pressed="${soulEditing}" ${saving ? 'disabled' : ''}>${soulEditing ? 'Preview' : 'Edit'}</button></div>
    ${body}
    ${statusHtml('soul')}
  </section>`;
}

function noteEditorHtml() {
  const note = openNote;
  const text = noteDraft ?? note.text ?? '';
  const saving = busy === 'note';
  const bytes = vaultByteLength(text);
  const over = bytes > VAULT_NOTE_LIMIT;
  const disabled = saving ? 'disabled' : '';
  const actions = noteConfirmDelete
    ? `<span class="vault-confirm" role="group" aria-labelledby="vault-note-confirm-text"><span id="vault-note-confirm-text">Move ${esc(note.path)} to the vault's trash?</span>
        <button type="button" class="settings-btn-inline" id="vault-note-keep" data-vault-note-keep ${disabled}>Keep</button>
        <button type="button" class="settings-btn-inline vault-danger" id="vault-note-delete-confirm" data-vault-note-delete-confirm ${disabled}>Delete note</button></span>`
    : `<span class="vault-editor-buttons">
        <button type="button" class="settings-btn-inline" id="vault-note-close" data-vault-note-close ${disabled}>Close</button>
        <button type="button" class="settings-btn-inline" id="vault-note-delete" data-vault-note-delete ${disabled}>Delete</button>
        <button type="button" class="settings-btn-inline vault-primary" id="vault-note-save" data-vault-note-save ${saving || over || noteDraft === null ? 'disabled' : ''}>${saving ? 'Saving…' : 'Save'}</button></span>`;
  return `<div class="vault-editor" id="vault-note-editor">
    <textarea id="vault-note-text" class="vault-text" rows="14" aria-label="${esc(`Text of ${note.path}`)}" aria-describedby="vault-note-count vault-note-status" spellcheck="true" ${disabled}>${esc(text)}</textarea>
    <div class="vault-panel-foot">
      <span id="vault-note-count" class="vault-count${over ? ' is-over' : ''}" aria-live="off">${esc(vaultCountLabel(bytes, VAULT_NOTE_LIMIT))}</span>
      ${actions}
    </div>
    ${statusHtml('note')}
  </div>`;
}

function notesHtml() {
  const notes = Array.isArray(detail.notes) ? detail.notes : [];
  const creating = busy === 'new-note';
  const shownOpen = openNote && notes.some(note => note.path === openNote.path);
  const largest = Math.max(0, ...notes.map(note => Number(note.size) || 0));
  const row = (note, index) => {
    const isOpen = openNote?.path === note.path;
    return `<li class="vault-note-row${isOpen ? ' is-open' : ''}${freshNote === note.path ? ' is-fresh' : ''}">
      <button type="button" class="vault-note-open" id="vault-note-${index}" data-vault-note="${esc(note.path)}" aria-expanded="${isOpen}"${isOpen ? ' aria-controls="vault-note-editor"' : ''}>
        <span class="vault-note-path" translate="no">${esc(note.path)}</span>
        <span class="vault-note-meter" aria-hidden="true"><span style="width:${vaultMeterPercent(note.size, largest)}%"></span></span>
        <span class="vault-note-facts">${esc(vaultSizeLabel(note.size))} · ${esc(formatDate(note.mtime))}</span>
      </button>
      ${noteLoading === note.path ? '<p class="vault-note is-waiting" role="status">Opening…</p>' : ''}
      ${isOpen ? noteEditorHtml() : ''}
    </li>`;
  };
  return `<section class="vault-panel" aria-labelledby="vault-notes-title">
    <div class="vault-panel-head">${panelIcon('notes')}<h3 id="vault-notes-title" tabindex="-1">Notes</h3><p>The page's content as plain text, newest first. Agents read them from the end, where new entries land.</p></div>
    ${notes.length ? `<ul class="vault-notes">${notes.map(row).join('')}</ul>` : '<p class="vault-note">No notes yet.</p>'}
    ${openNote && !shownOpen ? `<div class="vault-note-row is-open"><p class="vault-note-path" translate="no">${esc(openNote.path)}</p>${noteEditorHtml()}</div>` : ''}
    <form class="vault-new-note" data-vault-new-note>
      <label class="vault-field" for="vault-new-note-path">New note</label>
      <div class="vault-inline">
        <input id="vault-new-note-path" name="path" type="text" maxlength="240" autocomplete="off" spellcheck="false" placeholder="ideas.md" value="${esc(newNoteDraft)}" aria-describedby="vault-new-note-status" ${creating ? 'disabled' : ''}>
        <button type="submit" class="settings-btn-inline" id="vault-new-note-create" ${creating ? 'disabled' : ''}>${creating ? 'Creating…' : 'Create'}</button>
      </div>
    </form>
    ${statusHtml('new-note')}
  </section>`;
}

// A QR code of the vault's phone address, or '' while the QR helper loads.
function qrDataUrl(text) {
  if (!qrCodeFn) {
    ensureVaultQrCode();
    return '';
  }
  try {
    const code = qrCodeFn(0, 'M');
    code.addData(text);
    code.make();
    return code.createDataURL(5, 16);
  } catch {
    return '';
  }
}

// The vault's own app on a phone: Orc's Orc Connect address for it, which a
// phone adds to its home screen.
function devicesHtml() {
  const link = vaultPermalink(detail.phoneUrl, detailSlug);
  const qr = link ? qrDataUrl(link) : '';
  return `<section class="vault-panel" aria-labelledby="vault-devices-title">
    <div class="vault-panel-head">${panelIcon('devices')}<h3 id="vault-devices-title">Other devices</h3></div>
    ${link ? `<div class="vault-phone">
      ${qr ? `<img class="vault-phone-qr" id="vault-phone-qr" src="${esc(qr)}" alt="Scan to open this vault on your phone">` : ''}
      <div class="vault-phone-text">
        <p class="vault-note">Open this address on your phone after signing in to Orc Connect, then add it to the home screen. It opens this vault on its own, and what you add there is on this computer at once.</p>
        <p class="vault-phone-link"><a href="${esc(link)}" id="vault-phone-link" target="_blank" rel="noopener" translate="no">${esc(link)}</a><orc-copy-button variant="ghost" size="compact" value="${esc(link)}">Copy</orc-copy-button></p>
        <p class="vault-note">This computer has to be awake, online and connected to Orc Connect for the phone to reach it.</p>
      </div>
    </div>` : `<p class="vault-note" id="vault-phone-off">To open this vault on your phone, turn on <strong>remote access</strong> in Settings › Account & devices. This vault then gets an address of its own here.</p>`}
    ${syncHtml()}
  </section>`;
}

function syncLine(sync) {
  if (sync.error) return { text: sync.redeploy ? sync.error : `The last sync failed: ${sync.error}`, tone: 'error' };
  if (!sync.lastSync) return { text: 'Syncs within a minute.', tone: '' };
  const when = new Date(sync.lastSync);
  return { text: Number.isNaN(when.getTime()) ? 'Synced.' : `Synced ${relativeStamp(when)}.`, tone: '' };
}

// A vault syncs through one service only.
function syncHtml() {
  const sync = detail.sync || {};
  if (sync.connect) {
    return `<h4 class="vault-subhead">Orc Connect</h4><p class="vault-note">${sync.paused
      ? 'Sync paused. Check your original account, Settings sync and encryption key in <a href="#settings/account/connect">Account &amp; devices</a>.'
      : 'Orc encrypts notes and page files before syncing them. Files over 340 KB, boards and automations stay here. Deleting this vault deletes it on your other synced computers.'}</p>`;
  }
  if (!sync.canChoose && !sync.enabled) return '';
  const disabled = busy ? 'disabled' : '';
  if (!sync.available) {
    if (!sync.canChoose) return '<p class="vault-note">Cloudflare sync is paused.</p>';
    return `<h4 class="vault-subhead" id="vault-sync-title">Cloudflare sync</h4>
      <p class="vault-note" id="vault-sync-off"><a href="#vaults/.new/cloudflare">Set up Cloudflare storage</a> on this computer, then come back here to sync this vault.</p>`;
  }
  const line = sync.enabled ? syncLine(sync) : null;
  const large = sync.enabled ? sync.tooLarge || [] : [];
  return `<h4 class="vault-subhead" id="vault-sync-title">Cloudflare sync</h4>
    <label class="vault-switch"><input type="checkbox" role="switch" id="vault-sync" data-vault-sync aria-describedby="vault-sync-about" ${sync.enabled ? 'checked' : ''} ${disabled}><span>Sync this vault across my computers</span></label>
    <p class="vault-note" id="vault-sync-about">${sync.d1 ? 'Anyone with access to your orc-vaults database can read this vault.' : 'This uses your Cloudflare Worker.'} The soul, page brief, notes and page files sync. Boards, automations, allowed tools and pending entries stay here. Deleting a synced vault deletes it on every synced computer.</p>
    ${line ? `<p class="vault-note${line.tone ? ' is-error' : ''}" id="vault-sync-line">${esc(line.text)}</p>` : ''}
    ${large.length ? `<p class="vault-note" id="vault-sync-large">These files exceed 1 MB or have unsupported names and stay on this computer: ${large.map(path => `<code translate="no">${esc(path)}</code>`).join(', ')}.</p>` : ''}
    ${!sync.enabled && (sync.remote || syncJoin) ? `<div class="vault-inline vault-sync-join">
      <span class="vault-note">A vault called <code translate="no">${esc(detailSlug)}</code> already syncs from another computer. Joining merges the two, note by note.</span>
      <button type="button" class="settings-btn-inline" id="vault-sync-join" data-vault-sync-join ${disabled}>Join it</button>
    </div>` : ''}
    ${statusHtml('sync')}`;
}

function setSync(enabled, join = false) {
  return mutate('sync', `${vaultUrl(detailSlug)}/sync`, { enabled, join }, {
    saved: enabled ? (join ? 'Joined. The two merge within a minute.' : 'This vault now syncs.') : 'This vault no longer syncs. Every copy stays where it is.',
    apply: (result, failed) => {
      if (failed) {
        syncJoin = result.data.code === 'remote_exists';
        return false;
      }
      syncJoin = false;
      return taken(result, failed);
    },
  });
}

// ---------- Changes ----------

// Focus stays on the control that started the change through the re-render.
async function mutate(section, url, body, { saved, apply }) {
  if (busy || !detailSlug) return null;
  const slug = detailSlug;
  keepFocus = document.activeElement?.id || '';
  busy = section;
  setStatus(section, 'Saving…');
  render();
  const result = await request(url, body);
  busy = '';
  if (slug !== detailSlug || !active) return null;
  // A poll that left before this did must not put the older answer back,
  // and the next one is timed by what this answer says.
  detailRequest++;
  if (!result.ok) {
    const handled = apply?.(result, true);
    if (!handled) {
      const message = result.data.error || 'Could not save. Try again.';
      setStatus(section, message, 'error');
      announce(message);
    }
    render();
    schedulePoll();
    return null;
  }
  const refetch = apply?.(result, false) === 'refetch';
  setStatus(section, saved, 'ok');
  announce(saved);
  render();
  if (refetch) loadDetail(slug);
  else schedulePoll();
  return result.data;
}

function taken(result, failed) {
  if (failed) return false;
  detail = result.data;
  return null;
}

function saveSettings(data, section, saved) {
  return mutate(section, `${vaultUrl(detailSlug)}/settings`, data, { saved, apply: taken });
}

function chooseModel(picker) {
  const choice = picker.choice;
  if ((choice.agent || 'claude') !== 'claude') {
    setStatus('model', "A vault's page builds with a Claude model.", 'error');
    syncControls();
    return;
  }
  const model = choice.model || picker.value;
  if (!model || model === detail?.settings?.model) return;
  const effort = EFFORTS.includes(choice.effort) ? { effort: choice.effort } : {};
  saveSettings({ model, ...effort }, 'model', 'Model saved.');
}

function allowTool(tool, allowed) {
  const label = vaultToolLabel(tool);
  // Allow shows over the chat, and Remove in Settings.
  return mutate(allowed ? 'ask' : 'tools', `${vaultUrl(detailSlug)}/tools`, { tool, allowed }, {
    saved: allowed ? `Allowed ${label}. Ask again and the page can use it.` : `Stopped allowing ${label}.`, apply: taken,
  });
}

// ---------- What the page says to Orc, and hears back ----------

const trustsLink = host => vaultTrustsLink(host, detail?.settings?.links);

function openLink(link) {
  window.open(link.href, '_blank', 'noopener,noreferrer');
}

// The page's own script could send this without a click, so a link opens at
// once only for a site the user chose and while a click is fresh; any other
// waits over the chat for Open.
function onPageMessage(event) {
  if (!active || !detailSlug || !detail) return;
  const fromPage = pageWindows().includes(event.source);
  if (!fromPage) return;
  const kept = vaultPageStore(event.data);
  if (kept) {
    request(`${vaultUrl(detailSlug)}/page-state`, { changes: kept });
    return;
  }
  const asked = vaultPageRequest(event.data);
  if (asked) {
    answerPage(asked, event.source);
    return;
  }
  const link = vaultLink(event.data?.orcVaultLink, location.origin);
  if (!link) return;
  if (trustsLink(link.host) && navigator.userActivation?.isActive) {
    openLink(link);
    return;
  }
  askedLink = link;
  render();
  announce(`This page asks to open ${link.label}. Press Open to follow it.`);
}

// The page's own window, one frame inside each of the stage's frames.
function pageWindows() {
  return [...spots.stage.querySelectorAll('.vault-frame')].map(frame => {
    try { return frame.contentWindow?.[0] || null; } catch { return null; }
  }).filter(Boolean);
}

// Orc's mode, light or dark. The shell always sets data-theme to it.
function orcMode() {
  return vaultMode(document.documentElement.dataset.theme, null, matchMedia('(prefers-color-scheme: dark)').matches);
}

// A page paints in the mode its frame's address names; a switch since is sent.
function tellMode(target, mode = orcMode()) {
  try { target.postMessage({ orcVaultMode: mode }, '*'); } catch {}
}

function tellModes() {
  const mode = orcMode();
  if (mode === modeToldAs) return;
  modeToldAs = mode;
  for (const target of pageWindows()) tellMode(target, mode);
}

// How many pixels of the page's foot the chat lies over.
let coveredBy = 0;
function tellCovered(target) {
  try { target.postMessage({ orcVaultCovered: coveredBy }, '*'); } catch {}
}

function tellPage(target, error = '') {
  try { target.postMessage({ orcVaultState: vaultPageState(detail, error) }, '*'); } catch {}
}

function tellPages() {
  if (!detailSlug || !detail?.vault?.page?.exists) {
    pageToldAs = '';
    return;
  }
  const told = JSON.stringify(vaultPageState(detail));
  if (told === pageToldAs) return;
  pageToldAs = told;
  for (const target of pageWindows()) tellPage(target);
}

// The live data Orc keeps for this page (page-script.js's orcVault.live). The
// page opened with it, so it is read again only when Orc says it changed.
async function readLive() {
  const slug = detailSlug;
  const turn = ++liveRequest;
  const result = await request(`${vaultUrl(slug)}/live`);
  if (turn !== liveRequest || slug !== detailSlug || !active || !result.ok) return;
  live = result.data.live ?? null;
  for (const target of pageWindows()) tellLive(target);
}

function tellLive(target) {
  if (live !== undefined) try { target.postMessage({ orcVaultLive: live }, '*'); } catch {}
}

// A page's live item opens New conversation, on the same fresh press an ask needs.
async function composeFromPage(asked, source, pressed) {
  const reply = error => { try { source.postMessage(vaultPageAnswer(asked.id, error), '*'); } catch {} };
  if (!pressed) {
    reply(VAULT_COMPOSE_PRESS);
    return;
  }
  // One press opens one window, however often the page asks.
  if (composing) {
    reply('Orc is still opening the last one. Try again in a moment.');
    return;
  }
  composing = true;
  const { error, blocked } = await vaultCompose(asked.compose, {
    post: id => request(`${vaultUrl(detailSlug)}/compose`, { id }),
    openNative: hasDesktopWindows() ? openInNewWindow : null,
  });
  setTimeout(() => { composing = false; }, 1000);
  if (blocked && active) {
    askedLink = { href: new URL(blocked, location.origin).href, label: 'New run', own: true };
    render();
    announce('Your browser stopped the new window. Press Open to go to New run.');
  }
  reply(error);
}

// A page's own box builds as Orc's does. Its script could send an ask with
// nobody there, so one goes through only while a click or key of the
// user's is fresh, and Orc names what is building above the page. Every ask
// is answered, so the page can keep what was typed when one is turned down.
async function answerPage(asked, source) {
  const now = performance.now();
  if (asked.ready) {
    pageShownAt.set(source, now);
    tellMode(source);
    tellCovered(source);
    tellPage(source);
    tellLive(source);
    return;
  }
  // The page may hold the only Stop on show, and each save of a build loads it
  // afresh, so Stop does not wait for the page to have been up a while.
  if (asked.stop) {
    if (navigator.userActivation?.isActive && isBuilding()) stopBuild();
    return;
  }
  const pressed = vaultPageGesture({ active: navigator.userActivation?.isActive, sinceOrcInput: now - orcInputAt, sinceShown: now - (pageShownAt.get(source) ?? now) });
  if (asked.compose !== undefined) {
    composeFromPage(asked, source, pressed);
    return;
  }
  const reply = (error = '') => {
    if (error) tellPage(source, error);
    if (asked.id !== undefined) try { source.postMessage(vaultPageAnswer(asked.id, error), '*'); } catch {}
  };
  if (!pressed) {
    reply('Orc builds what this page sends only straight after you press a button or a key in it. Try it again.');
    return;
  }
  if (asked.tooLong) {
    reply(VAULT_PAGE_TOO_LONG);
    return;
  }
  // Sent while Orc still takes the last one, it waits its turn rather than
  // being turned down: the vault queues it behind any build.
  const slug = detailSlug;
  const until = now + VAULT_PAGE_WAIT_MS;
  while (busy && performance.now() < until) await new Promise(done => setTimeout(done, 100));
  if (slug !== detailSlug || !active) {
    reply('The vault was closed before Orc could take this. Send it again.');
    return;
  }
  if (busy) {
    reply('Orc is still taking your last message. Send this again in a moment.');
    return;
  }
  if (asked.unqueue !== undefined) {
    reply(await unqueue(asked.unqueue, false));
    return;
  }
  const failed = await startBuild(asked.ask);
  render();
  reply(failed);
  if (!failed) schedulePoll();
}

function changeAutomation(id, body, saved) {
  return mutate('automations', `${vaultUrl(detailSlug)}/automations/${encodeURIComponent(id)}`, body, { saved, apply: taken });
}

// ---------- The soul, the notes and what agents propose ----------

async function saveSoul() {
  const text = soulDraft ?? '';
  if (vaultByteLength(text) > VAULT_SOUL_LIMIT) {
    setStatus('soul', `The soul is limited to ${VAULT_SOUL_LIMIT.toLocaleString('en-US')} bytes.`, 'error');
    return;
  }
  const baseMtime = soulBase !== undefined ? soulBase : detail?.soul?.mtime ?? null;
  const done = await mutate('soul', `${vaultUrl(detailSlug)}/soul`, { text, baseMtime }, {
    saved: 'Soul saved.',
    apply: (result, failed) => {
      if (failed) {
        if (result.data.code !== 'stale') return false;
        soulStale = result.data.current || null;
        setStatus('soul', 'The soul changed since you opened it.', 'error', true);
        announce('The soul changed since you opened it.');
        return true;
      }
      detail = result.data;
      soulDraft = null;
      soulBase = undefined;
      soulStale = null;
      soulEditing = false;
      return null;
    },
  });
  if (done) $('vault-soul-toggle')?.focus();
}

function reloadSoul() {
  if (!detail || !soulStale) return;
  detail = { ...detail, soul: { text: soulStale.text ?? '', mtime: soulStale.mtime ?? null } };
  soulDraft = null;
  soulBase = undefined;
  soulStale = null;
  setStatus('soul', 'Loaded the latest soul.', 'ok');
  announce('Loaded the latest soul.');
  render();
  (soulEditing ? $('vault-soul') : $('vault-soul-toggle'))?.focus();
}

async function openNoteAt(path) {
  if (openNote?.path === path) {
    closeNote();
    return;
  }
  if (noteDraft !== null && openNote && !confirm(`Discard your changes to ${openNote.path}?`)) return;
  const slug = detailSlug;
  noteLoading = path;
  render();
  const result = await request(vaultNoteUrl(slug, path));
  if (slug !== detailSlug || noteLoading !== path) return;
  noteLoading = '';
  if (!result.ok || !result.data.note) {
    const message = result.data.error || `Could not open ${path}. Try again.`;
    setStatus('new-note', message, 'error');
    announce(message);
    render();
    return;
  }
  showNote(result.data.note);
  $('vault-note-text')?.focus();
}

function showNote(note) {
  openNote = note;
  noteDraft = null;
  noteStale = null;
  noteConfirmDelete = false;
  delete sectionStatus.note;
  render();
}

function closeNote() {
  if (noteDraft !== null && openNote && !confirm(`Discard your changes to ${openNote.path}?`)) return;
  const path = openNote?.path;
  openNote = null;
  noteDraft = null;
  noteStale = null;
  noteConfirmDelete = false;
  delete sectionStatus.note;
  render();
  const button = [...document.querySelectorAll('#vaults-view [data-vault-note]')].find(el => el.dataset.vaultNote === path);
  (button || $('vault-notes-title'))?.focus();
}

async function saveNote() {
  if (!openNote) return;
  const text = noteDraft ?? '';
  if (vaultByteLength(text) > VAULT_NOTE_LIMIT) {
    setStatus('note', `A note is limited to ${VAULT_NOTE_LIMIT.toLocaleString('en-US')} bytes.`, 'error');
    return;
  }
  const path = openNote.path;
  await mutate('note', vaultNoteUrl(detailSlug, path), { text, baseMtime: openNote.mtime }, {
    saved: `Saved ${path}.`,
    apply: (result, failed) => {
      if (failed) {
        if (result.data.code !== 'stale') return false;
        noteStale = result.data.current || null;
        const message = `${path} changed since you opened it.`;
        setStatus('note', message, 'error', true);
        announce(message);
        return true;
      }
      openNote = result.data.note || openNote;
      noteDraft = null;
      noteStale = null;
      // Save stays disabled until the next edit, so focus returns to the text.
      keepFocus = 'vault-note-text';
      return 'refetch';
    },
  });
}

function reloadNote() {
  if (!openNote || !noteStale) return;
  const path = openNote.path;
  showNote(noteStale);
  setStatus('note', `Loaded the latest ${path}.`, 'ok');
  announce(`Loaded the latest ${path}.`);
  render();
  $('vault-note-text')?.focus();
}

async function deleteNote() {
  if (!openNote) return;
  const path = openNote.path;
  const done = await mutate('note', `${vaultNoteUrl(detailSlug, path)}/delete`, {}, {
    saved: `Moved ${path} to the vault's trash.`,
    apply: (result, failed) => {
      if (failed) return false;
      detail = result.data;
      openNote = null;
      noteDraft = null;
      noteConfirmDelete = false;
      return null;
    },
  });
  if (done) {
    sectionStatus['new-note'] = { ...sectionStatus.note };
    delete sectionStatus.note;
    render();
    const heading = $('vault-notes-title');
    heading?.focus();
  }
}

async function createNote(form) {
  const path = vaultNotePath(new FormData(form).get('path'));
  if (!path) {
    setStatus('new-note', 'Name the note first, such as ideas.md.', 'error');
    $('vault-new-note-path')?.focus();
    return;
  }
  if (noteDraft !== null && openNote && !confirm(`Discard your changes to ${openNote.path}?`)) return;
  const done = await mutate('new-note', `${vaultUrl(detailSlug)}/notes`, { path, text: '' }, {
    saved: `Created ${path}.`,
    apply: (result, failed) => {
      if (failed) return false;
      newNoteDraft = '';
      openNote = result.data.note;
      noteDraft = null;
      noteStale = null;
      noteConfirmDelete = false;
      delete sectionStatus.note;
      keepFocus = 'vault-note-text';
      return 'refetch';
    },
  });
  if (done) $('vault-note-text')?.focus();
}

// The note an approved entry landed in glows once. Later renders inside the
// window keep the class, so the timer rather than a render ends it.
function markFresh(path) {
  freshNote = path;
  clearTimeout(freshTimer);
  freshTimer = setTimeout(() => {
    freshNote = '';
    document.querySelector('#vaults-view .vault-note-row.is-fresh')?.classList.remove('is-fresh');
  }, FRESH_MS);
}

async function decide(button) {
  const approve = button.dataset.vaultDecide === 'approve';
  const id = button.dataset.proposal;
  const proposal = (detail?.proposals || []).find(item => item.id === id);
  const done = await mutate('proposals', `${vaultUrl(detailSlug)}/proposals/${encodeURIComponent(id)}/${approve ? 'approve' : 'dismiss'}`, {}, {
    saved: approve ? `Added to ${proposal?.file || 'the note'}.` : 'Proposal dismissed.',
    apply: (result, failed) => {
      if (failed) {
        if (result.status === 409 || result.status === 404) loadDetail(detailSlug);
        return false;
      }
      const { proposal: _decided, ...next } = result.data;
      detail = next;
      if (approve && proposal?.file) markFresh(proposal.file);
      followOpenNote();
      return null;
    },
  });
  if (!done) return;
  const next = document.querySelector('#vaults-view [data-vault-decide]');
  (next || $('vault-proposals-title'))?.focus();
}

function updateCount(countId, saveId, text, limit) {
  const bytes = vaultByteLength(text);
  const over = bytes > limit;
  const count = $(countId);
  if (count) {
    count.textContent = vaultCountLabel(bytes, limit);
    count.classList.toggle('is-over', over);
  }
  const save = $(saveId);
  if (save) save.disabled = over || !!busy;
}

async function answerLink(open) {
  const link = askedLink;
  const always = $('vault-link-always')?.checked;
  askedLink = null;
  if (!link) return;
  if (open) openLink(link);
  render();
  if (open && always) {
    await mutate('ask', `${vaultUrl(detailSlug)}/links`, { host: link.host, allowed: true }, {
      saved: `Links to ${link.host} open from this page without asking.`, apply: taken });
  }
}

const undo = () => mutate('history', `${vaultUrl(detailSlug)}/undo`, {}, { saved: 'Put the page back as it was.', apply: taken });

// ---------- Events ----------

function onClick(event) {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  const { dataset } = target;
  if (target.matches('[data-vault-retry]')) loadDetail(detailSlug);
  else if (target.matches('[data-vault-stop]')) stopBuild();
  else if (target.matches('[data-vault-again]')) buildAgain();
  else if (dataset.vaultQueuedEdit) unqueue(dataset.vaultQueuedEdit, true);
  else if (dataset.vaultQueuedRemove) unqueue(dataset.vaultQueuedRemove, false);
  else if (target.matches('[data-vault-sync-join]')) setSync(true, true);
  else if (target.matches('[data-vault-said-away]')) {
    putAway();
    render();
  } else if (dataset.vaultAllow) allowTool(dataset.vaultAllow, true);
  else if (dataset.vaultToolRemove) allowTool(dataset.vaultToolRemove, false);
  else if (target.matches('[data-vault-link-open]')) answerLink(true);
  else if (target.matches('[data-vault-link-drop]')) answerLink(false);
  else if (dataset.vaultLinkRemove) {
    const host = dataset.vaultLinkRemove;
    mutate('tools', `${vaultUrl(detailSlug)}/links`, { host, allowed: false }, { saved: `Links to ${host} ask first again.`, apply: taken });
  } else if (dataset.vaultAutomationRun) changeAutomation(dataset.vaultAutomationRun, { run: true }, 'Started. Its page shows how it goes.');
  else if (dataset.vaultAutomationDelete) changeAutomation(dataset.vaultAutomationDelete, { delete: true }, 'Automation deleted.');
  else if (target.matches('[data-vault-undo]')) undo();
  else if (dataset.vaultStarter) spots.draft(spots.templates().find(template => template.id === dataset.vaultStarter).starter);
  else if (target.matches('[data-vault-soul-toggle]')) {
    soulEditing = !soulEditing;
    render();
    (soulEditing ? $('vault-soul') : $('vault-soul-toggle'))?.focus();
  } else if (target.matches('[data-vault-save-soul]')) saveSoul();
  else if (dataset.vaultReload === 'soul') reloadSoul();
  else if (dataset.vaultReload === 'note') reloadNote();
  else if (dataset.vaultNote !== undefined) openNoteAt(dataset.vaultNote);
  else if (target.matches('[data-vault-note-close]')) closeNote();
  else if (target.matches('[data-vault-note-save]')) saveNote();
  else if (target.matches('[data-vault-note-delete]')) {
    noteConfirmDelete = true;
    render();
    $('vault-note-keep')?.focus();
  } else if (target.matches('[data-vault-note-keep]')) {
    noteConfirmDelete = false;
    render();
    $('vault-note-delete')?.focus();
  } else if (target.matches('[data-vault-note-delete-confirm]')) deleteNote();
  else if (dataset.vaultDecide) decide(target);
}

function onInput({ target }) {
  if (target.id === 'vault-soul') {
    if (soulDraft === null) soulBase = detail?.soul?.mtime ?? null;
    soulDraft = target.value;
    updateCount('vault-soul-count', 'vault-soul-save', target.value, VAULT_SOUL_LIMIT);
  } else if (target.id === 'vault-note-text') {
    noteDraft = target.value;
    updateCount('vault-note-count', 'vault-note-save', target.value, VAULT_NOTE_LIMIT);
  } else if (target.id === 'vault-new-note-path') newNoteDraft = target.value;
}

function onChange({ target }) {
  if (target.id === 'vault-model') chooseModel(target);
  else if (target.id === 'vault-effort') saveSettings({ effort: target.value }, 'model', 'Effort saved.');
  else if (target.id === 'vault-account') saveSettings({ account: target.value }, 'model', 'Login saved.');
  else if (target.dataset?.vaultNotify) changeAutomation(target.dataset.vaultNotify, { notify: target.checked }, target.checked ? 'Notifications on.' : 'Notifications off.');
  else if (target.dataset?.vaultAutomationOn) changeAutomation(target.dataset.vaultAutomationOn, { enabled: target.checked }, target.checked ? 'Automation on.' : 'Automation off.');
  else if (target.matches?.('[data-vault-sync]')) setSync(target.checked);
  else if (target.matches?.('[data-vault-calendar]')) saveSettings({ calendar: target.checked }, 'automations', target.checked ? 'Builds now get your meetings.' : 'Builds no longer get your meetings.');
}

/**
 * Follows the vault that is open. `spots` says where its parts go: `stage` for
 * the page, `notices` for what its builder says and `panels` for what it keeps.
 */
export function openPage({ signal, ...given }) {
  spots = given;
  pluginSignal = signal;
  for (const node of [spots.stage, spots.notices, spots.panels]) {
    node.addEventListener('click', onClick);
    node.addEventListener('input', onInput);
    node.addEventListener('change', onChange);
  }
  spots.panels.addEventListener('submit', event => {
    if (!event.target.matches('[data-vault-new-note]')) return;
    event.preventDefault();
    createNote(event.target);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(pollTimer);
    else if (active) loadDetail(detailSlug);
  }, { signal });
  window.addEventListener('message', onPageMessage, { signal });
  const stopLive = [
    onLiveEvent('vault-live', event => { if (active && event.slug === detailSlug) readLive(); }),
    // The vault's chat, or an automation, asked for a change.
    onLiveEvent('vault-page', event => { if (active && event.slug === detailSlug) loadDetail(detailSlug); }),
    // What was sent while the stream was down is gone, so ask once it is back.
    onLiveEvent('state', ({ reopened }) => { if (reopened && active) readLive(); }),
  ];
  window.addEventListener('orc-model-places-updated', () => { if (active) loadDetail(detailSlug); }, { signal });
  const orcInput = () => { orcInputAt = performance.now(); };
  document.addEventListener('pointerdown', orcInput, { capture: true, signal });
  document.addEventListener('keydown', orcInput, { capture: true, signal });
  // Orc's mode switching, by choice or with the system's: the page on show is told.
  const modeWatch = new MutationObserver(tellModes);
  modeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  function hide() {
    active = false;
    detailRequest++;
    clearTimeout(pollTimer);
    clearTimeout(frameTimer);
    // A hidden page would go on running its scripts.
    spots.stage.replaceChildren();
    delete spots.stage.dataset.key;
    for (const node of [spots.notices, spots.panels]) {
      node.replaceChildren();
      node.drawn = '';
    }
  }
  signal.addEventListener('abort', () => {
    hide();
    clearTimeout(freshTimer);
    stopLive.forEach(off => off());
    modeWatch.disconnect();
    detailSlug = freshNote = '';
    resetDetailState();
    spots = pluginSignal = null;
  }, { once: true });

  return {
    /** Shows the vault `slug` on `name`, one of its tabs; `known` is its detail when just made. */
    show(slug, name, known = null) {
      if (slug !== detailSlug) {
        resetDetailState();
        detailSlug = slug;
      }
      if (known) detail = known;
      [active, tab] = [true, name];
      render();
      loadDetail(slug);
    },
    hide,
    waitingHtml,
    retry: () => loadDetail(detailSlug),
    /** The chat now lies over the last `pixels` of the page. */
    cover(pixels) {
      if (coveredBy === pixels) return;
      coveredBy = pixels;
      for (const target of pageWindows()) tellCovered(target);
    },
    undo,
    canUndo: () => Boolean(Number(detail?.snapshots) && !isBuilding()),
    stop: stopBuild,
  };
}
