import { $, announce, esc, relativeStamp } from '/js/core.js';
import { outsideMarkdownHtml } from '/js/user-markdown.js';
import { selectingTextIn } from '/js/chat-card.js';
import { ATTACH_ICON, ATTACH_LABEL } from '/js/prompt-composer.js';
import { attachmentKind } from '/js/chat-timeline.js';
import { fileChipHtml } from '/js/attachment-file.js';
import { glideAll, glideFrom, placesOf } from '/js/motion.js';
import { liveEventsConnected, onLiveEvent } from '/js/live-events.js';
import { hasDesktopWindows, openInNewWindow } from '/js/desktop-windows.js';
import { PHONE_MEDIA } from '/js/layout-media.js';

let launchSetupLabelFn = null;
let vaultPickersLoading = null;
const ensureVaultPickers = () => (vaultPickersLoading ??= Promise.all([
  import('/js/model-picker.js').then(mod => { launchSetupLabelFn = mod.launchSetupLabel; }),
  import('/js/effort-slider.js'),
]).then(() => {
  if (active) render();
}, () => { vaultPickersLoading = null; }));

let qrCodeFn = null;
let qrCodeLoading = null;
const ensureVaultQrCode = () => (qrCodeFn ? Promise.resolve(qrCodeFn) : (qrCodeLoading ??= import('/vendor/orc-qr.min.js').then(mod => {
  qrCodeFn = mod.default || mod;
  if (active) render();
  return qrCodeFn;
}, () => { qrCodeLoading = null; return null; })));
import {
  VAULT_NOTE_LIMIT, VAULT_SOUL_LIMIT, vaultBuildEndedLine, vaultBuildSource, vaultByteLength, vaultCountLabel, vaultHue, vaultLayout,
  vaultKeepDraft, vaultLink, vaultMeterPercent, vaultMode, vaultNotePath, vaultNoteUrl, vaultPageGesture, vaultPageRequest, vaultPageState, vaultPageStore, vaultPageUrl, vaultPermalink, vaultPlaceFromPoint, vaultPlaceNudge, vaultPlural, vaultQueue, vaultReadDraft, VAULT_PLACE_HOMES,
  vaultMoveSlug, vaultSizeLabel, vaultToolLabel, vaultTrustsLink, VAULT_PAGE_TOO_LONG, VAULT_PAGE_WAIT_MS, vaultPageAnswer,
  VAULT_COMPOSE_PRESS, vaultCompose,
} from './vault-helpers.js';

const ICON = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const SIDEBAR_ICON = `<svg ${ICON}><rect x="3.5" y="4" width="17" height="15" rx="2"/><circle cx="12" cy="11.5" r="3.5"/><path d="M12 8v1.2M12 13.8V15M8.5 11.5h1.2M14.3 11.5h1.2M7 19v1.5M17 19v1.5"/></svg>`;
const TRASH_PATH = '~/.orc/vaults/.trash';
const ENTER_MS = 1200;
const FRESH_MS = 2200;
const BUILD_POLL_MS = 1500;
const IDLE_POLL_MS = 15000;
const FRAME_SWAP_MS = 4000;
const ASK_MAX = 8000;
// What one ask carries, and the most a file may hold: a run's own limits
// (ATTACHMENTS_MAX in vault_store.py, the MAX_ sizes in
// ui/staged_images.py). The build reads each where Orc staged it.
const ATTACHMENTS_MAX = 10;
const MAX_MB = { image: 10, audio: 50, file: 50, video: 200 };
const tooBig = file => file.size > MAX_MB[attachmentKind(file.name)] * 1024 * 1024;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const COG_ICON = `<svg ${ICON}><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.2M12 18.800V21M3 12h2.2M18.800 12H21M5.600 5.600l1.600 1.600M16.800 16.800l1.600 1.600M5.600 18.400l1.600-1.600M16.800 7.200l1.600-1.600"/></svg>`;
// What the frame may do: run the page's own script. It opens no window, so a
// link in the page is handed to Orc (see onPageMessage). The routes' own
// policies say the same.
const FRAME_SANDBOX = 'allow-scripts';
const LINK_LABEL_MAX = 80;
// What floats over a vault's page keeps this far from its edges, and a press
// must travel this far to count as a drag. Each vault remembers its layout.
const FLOAT_MARGIN = 12;
const DRAG_PX = 4;
const layoutKey = slug => `orc.vaults.layout:${slug}`;
const CHAT_ICON = `<svg ${ICON}><path d="M5 5.5h14v10H10l-4 3.5v-3.5H5z"/></svg>`;
const GRIP_ICON = `<svg ${ICON}><circle cx="9" cy="6.5" r="1"/><circle cx="15" cy="6.5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="17.5" r="1"/><circle cx="15" cy="17.5" r="1"/></svg>`;
const SHRINK_ICON = `<svg ${ICON}><path d="M6 12h12"/></svg>`;
const BOLTS = Array.from({ length: 8 }, (_, index) => {
  const angle = ((22.5 + index * 45) * Math.PI) / 180;
  return `<circle cx="${(32 + 25 * Math.cos(angle)).toFixed(2)}" cy="${(32 + 25 * Math.sin(angle)).toFixed(2)}" r="1.5"/>`;
}).join('');
const TICKS = Array.from({ length: 24 }, (_, index) => `<path d="M32 12.5v${index % 6 ? 2 : 3.5}" transform="rotate(${index * 15} 32 32)"/>`).join('');
const PANEL_ICONS = {
  proposals: '<path d="M4 13.5 6.5 5h11L20 13.5V19H4z"/><path d="M4 13.5h4.5l1 2.5h5l1-2.5H20"/>',
  soul: '<path d="M12 3.5c.6 4.6 3.9 7.9 8.5 8.5-4.6.6-7.9 3.9-8.5 8.5-.6-4.6-3.9-7.9-8.5-8.5 4.6-.6 7.9-3.9 8.5-8.500z"/>',
  model: '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9.500 9.500h5v5h-5zM9 2.500V5M15 2.500V5M9 19v2.500M15 19v2.500M2.500 9H5M2.500 15H5M19 9h2.500M19 15h2.500"/>',
  automations: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
  tools: '<path d="M14.500 6.500a4 4 0 0 0-5 5l-5.500 5.500 2 2 5.500-5.500a4 4 0 0 0 5-5l-2.500 2.500-2-2z"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.500-5.800M4 5v4h4M12 8v4.500l3 1.500"/>',
  notes: '<path d="M7 3.500h7.500L19 8v12.500H7z"/><path d="M14.5 3.500V8H19M10 12.500h6M10 16h6"/>',
  devices: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
  settings: '<path d="M5 7h9M18 7h1M5 12h1M10 12h9M5 17h7M16 17h3"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="14" cy="17" r="2"/>',
};

// Hidden from assistive tech: the name beside the door says everything it does.
function doorHtml(vault, size = '') {
  const waiting = Number(vault?.pending) > 0;
  const hue = vault ? ` style="--vault-hue:${vaultHue(vault.slug)}"` : '';
  return `<span class="vault-door${size ? ` ${size}` : ''}${waiting ? ' is-waiting' : ''}"${hue} aria-hidden="true"><svg viewBox="0 0 64 64" focusable="false">
    <circle class="vault-door-rim" cx="32" cy="32" r="29.5"/>
    <g class="vault-door-bolts">${BOLTS}</g>
    <circle class="vault-door-face" cx="32" cy="32" r="20.5"/>
    <g class="vault-door-ticks">${TICKS}</g>
    <g class="vault-door-wheel"><path d="M32 20v24M20 32h24M23.5 23.500l17 17M40.5 23.500l-17 17"/><circle cx="32" cy="32" r="8"/><circle class="vault-door-hub" cx="32" cy="32" r="3"/></g>
  </svg></span>`;
}

function panelIcon(name) {
  return `<svg class="vault-panel-icon" ${ICON}>${PANEL_ICONS[name]}</svg>`;
}

function updatedLabel(vault) {
  const when = new Date(vault?.updatedAt || '');
  return Number.isFinite(when.getTime()) ? `Updated ${relativeStamp(when).replace(/^./, first => first.toLowerCase())}` : '';
}

let active = false;
let viewHash = '';
let wired = false;
let pluginSignal = null;
let pluginBase = '';
let listData = null;
// The model the New vault dialog will build with; the slider holds the effort.
let newChoice = {};
let listError = '';
let listRequest = 0;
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
let renameDraft = null;
let newDialogPending = null;
let nameTouched = false;
let lastHtml = null;
let enterTimer = 0;
let freshNote = '';
let freshTimer = 0;
// The box's text, read from this browser's storage when a vault opens and
// kept there as it changes, so leaving the vault does not lose it.
let askDraft = null;
// What a new vault's first build was to carry when it would not start, for its box.
let askRestore = null;
let cogOpen = false;
let pollTimer = 0;
let frameTimer = 0;
let newPromptTouched = false;
// The end time of the build whose reply was put away.
let saidAway = '';
// The link the page last asked Orc to open, waiting for the user's word.
let askedLink = null;
// The Worker already holds a vault of this one's id, which syncing here would join.
let syncJoin = false;
let orcBoxShown = false;
// Over the page: whether the menu is open, the vault's layout (read from
// this Mac's storage once per vault), and a drag in progress.
let dockOpen = false;
let layout = null;
let drag = null;
// A drag ends in a click on what was dragged, which must do nothing.
let dragged = false;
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
  detail = null;
  detailError = '';
  soulEditing = false;
  soulDraft = null;
  soulBase = undefined;
  soulStale = null;
  openNote = null;
  noteDraft = null;
  noteStale = null;
  noteLoading = '';
  noteConfirmDelete = false;
  newNoteDraft = '';
  renameDraft = null;
  askDraft = null;
  askRestore = null;
  cogOpen = false;
  askedLink = null;
  syncJoin = false;
  orcBoxShown = false;
  dockOpen = false;
  layout = null;
  pageToldAs = '';
  live = undefined;
  for (const key of Object.keys(sectionStatus)) delete sectionStatus[key];
}

async function request(url, body) {
  let response = null;
  try {
    response = await fetch(url, body === undefined
      ? { cache: 'no-store', signal: pluginSignal }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: pluginSignal });
  } catch {}
  const data = response ? await response.json().catch(() => ({})) : {};
  return { ok: !!response?.ok, status: response?.status || 0, data: data && typeof data === 'object' ? data : {} };
}

const vaultUrl = slug => `/api/vaults/${encodeURIComponent(slug)}`;

function draftNow() {
  if (askDraft === null) askDraft = detailSlug ? vaultReadDraft(detailSlug) : '';
  return askDraft;
}
function setAskDraft(text, slug = detailSlug) {
  askDraft = text;
  if (slug) vaultKeepDraft(slug, text);
}

async function loadList() {
  const generation = ++listRequest;
  const result = await request('/api/vaults');
  if (generation !== listRequest) return;
  if (result.ok && Array.isArray(result.data.vaults)) {
    listData = result.data;
    listError = '';
  } else {
    listError = result.data.error || 'Could not load your vaults. Try again.';
  }
  if (boardIdle()) render();
  if (newDialogPending && listData) {
    const template = newDialogPending.template;
    newDialogPending = null;
    openNewDialog(template);
  }
  schedulePoll();
}

const isBuilding = () => detail?.build?.state === 'building';
const pageHasBox = () => !!detail?.vault?.page?.ownsBox;
// The cog hides the page, so Orc's box shows while it is open.
const pageOwnsBox = () => pageHasBox() && !orcBoxShown && !cogOpen;
// The page has the whole screen beside the sidebar unless the cog is open.
const fullPage = () => !!detailSlug && !!detail && !cogOpen;

// A page that is building is read again every moment so its frame follows the
// build; an idle one now and then, as an automation can start it. The list is
// read again only while one of its vaults is building.
const LIVE_WIDGET_POLL_MS = 60_000;
function schedulePoll() {
  clearTimeout(pollTimer);
  if (!active || document.hidden) return;
  if (detailSlug) {
    pollTimer = setTimeout(() => {
      loadDetail(detailSlug);
      if (!liveEventsConnected()) readLive();
    }, isBuilding() ? BUILD_POLL_MS : IDLE_POLL_MS);
  }
  else if ((listData?.vaults || []).some(vault => vault.building) || boardOf()?.manager.busy) pollTimer = setTimeout(loadList, BUILD_POLL_MS * 2);
  // Meetings, pull requests and the next 1:1 move with the clock: read them again now and then.
  else if (boardOf()?.widgets.some(widget => widget.kind === 'offered' || widget.kind === 'one-to-one')) pollTimer = setTimeout(loadList, LIVE_WIDGET_POLL_MS);
}

async function loadDetail(slug) {
  const generation = ++detailRequest;
  const result = await request(vaultUrl(slug));
  if (generation !== detailRequest || slug !== detailSlug) return;
  if (!result.ok || !result.data.vault) {
    detailError = result.data.error || (result.status === 404 ? 'That vault does not exist.' : 'Could not load this vault. Try again.');
    if (result.status === 404) detail = null;
  } else {
    detailError = '';
    const wasBuilding = isBuilding();
    detail = result.data;
    followOpenNote();
    if (wasBuilding && !isBuilding()) announce(buildEndedLine(detail.build));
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

function render() {
  const view = $('vaults-view');
  if (!view || !active) return;
  if (!$('vaults-body')) {
    // The stage holds the page's frame. It sits outside the body so a
    // re-render never reloads the page.
    view.innerHTML = `<div id="vaults-body" class="vault-wrap"></div><div id="vault-stage" class="vault-wrap vault-stage" hidden></div>${newDialogHtml()}${deleteDialogHtml()}`;
    lastHtml = null;
  }
  const body = $('vaults-body');
  body.classList.toggle('is-page', !!detailSlug);
  body.classList.toggle('is-board', !detailSlug);
  body.classList.toggle('is-arranging', !detailSlug && arranging);
  body.classList.toggle('is-managed', !detailSlug && managerOpen && !!boardOf());
  view.classList.toggle('is-page', !!detailSlug);
  view.classList.toggle('is-page-box', !!detailSlug && pageOwnsBox());
  view.classList.toggle('is-full', fullPage());
  syncStage();
  tellPages();
  tellModes();
  // A refetch that changed nothing leaves the page alone, so its animations
  // and the reader's place in it are not reset.
  const html = detailSlug ? detailHtml() : listHtml();
  if (html === lastHtml && !keepFocus) return;
  lastHtml = html;
  const focused = document.activeElement && view.contains(document.activeElement) ? document.activeElement : null;
  let focusId = focused?.id || '';
  let wanted = '';
  if (!busy && keepFocus) {
    wanted = keepFocus;
    focusId = focusId || keepFocus;
    keepFocus = '';
  }
  const selection = focused && typeof focused.selectionStart === 'number' ? [focused.selectionStart, focused.selectionEnd] : null;
  const textScroll = focused?.tagName === 'TEXTAREA' ? focused.scrollTop : 0;
  const scroll = view.scrollTop;
  const turns = turnsPlace();
  const box = $('vault-ask-text');
  const wrapper = box?.parentElement?.classList.contains('orc-attachment-field') ? box.parentElement : null;
  const trayStatus = wrapper?.nextElementSibling?.classList.contains('orc-attachment-status') ? wrapper.nextElementSibling : null;
  let replaced = null;
  if (detailSlug) {
    body.innerHTML = html;
    forgetRegions();
  } else replaced = patchRegions(body, html);
  keepAskBox(box, wrapper, trayStatus);
  // The manager's conversation opens at its newest turn and follows new ones.
  const log = $('vault-manager-log');
  if (log && replaced?.has('manager')) log.scrollTop = log.scrollHeight;
  if (pointedSlug) {
    const slug = pointedSlug;
    pointedSlug = '';
    pointAt(slug);
  }
  if (askRestore && $('vault-ask-text')) {
    window.orcRestoreAttachments?.($('vault-ask-text'), askRestore);
    askRestore = null;
  }
  view.scrollTop = scroll;
  keepTurnsPlace(turns);
  fitDockStack();
  if (focusId && !view.querySelector('dialog[open]')) {
    // The ask box is not always on show: the chat shrinks, and a page can hold its own.
    const el = $(focusId) || (wanted && $(wanted)) || ([focusId, wanted].includes('vault-ask-text') ? boxOrButton() : null);
    if (el && view.contains(el)) {
      el.focus({ preventScroll: true });
      if (selection && typeof el.setSelectionRange === 'function') { try { el.setSelectionRange(...selection); } catch {} }
      if (textScroll) el.scrollTop = textScroll;
    }
  }
  syncControls();
}

// The model picker and effort slider are elements with their own state, made
// anew by each render.
function syncControls() {
  const settings = detail?.settings;
  const picker = $('vault-model');
  if (picker && settings) picker.selection = { agent: 'claude', model: settings.model, effort: settings.effort, fast: false };
  const effort = $('vault-effort');
  if (effort && settings) effort.value = settings.effort;
  growAsk();
}

function growAsk() {
  const box = $('vault-ask-text');
  if (!box) return;
  box.style.height = 'auto';
  box.style.height = `${Math.min(box.scrollHeight + 2, 220)}px`;
}

// ---------- The page's frame ----------

function stageEmptyHtml(building) {
  const starters = (listData?.templates || []).filter(template => template.starter).slice(0, 3);
  if (building) {
    return `<div class="vault-stage-empty is-building" role="status">${doorHtml(detail.vault, 'is-large')}
      <h3>Building your page…</h3><p class="vault-note">It appears here as soon as its first part is written.</p></div>`;
  }
  return `<div class="vault-stage-empty">${doorHtml(detail.vault, 'is-large')}
    <h3>This vault has no page yet</h3>
    <p class="vault-note">Say what it should be in the chat, as plainly as you would to a person. You can keep changing it the same way.</p>
    ${starters.length ? `<div class="vault-quick">${starters.map(template => `<button type="button" class="settings-btn-inline" id="vault-starter-${esc(template.id)}" data-vault-starter="${esc(template.id)}">${esc(template.label)}</button>`).join('')}</div>` : ''}
  </div>`;
}

function syncStage() {
  const stage = $('vault-stage');
  if (!stage) return;
  const page = detail?.vault?.page;
  const shown = fullPage();
  stage.hidden = !shown;
  if (!shown) {
    if (!detailSlug || !detail) {
      stage.replaceChildren();
      delete stage.dataset.key;
    }
    return;
  }
  const building = isBuilding();
  stage.classList.toggle('is-building', building);
  stage.style.setProperty('--vault-hue', vaultHue(detailSlug));
  const key = page?.exists ? `page:${detailSlug}:${page.version}` : `empty:${detailSlug}:${building}`;
  if (stage.dataset.key === key) return;
  const reloading = page?.exists && stage.dataset.key?.startsWith(`page:${detailSlug}:`);
  stage.dataset.key = key;
  if (!page?.exists) {
    stage.innerHTML = stageEmptyHtml(building);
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

// ---------- Reordering the list ----------

// A card follows the pointer once it has moved a few pixels, or on a touch
// screen once it has been held still a moment, so a swipe still scrolls. The
// others glide aside, and on letting go it glides into its place and the order
// is saved, as Orchestrate's preset tabs reorder. While it moves, the cards
// change places by their CSS order: moving one in the page would reload its
// preview's frame. Only the dropped card is moved in the page, once.
const CARD_HOLD_MS = 400;
let cardDrag = null;
// A drop ends in a click on the card, which must not open it.
let cardDropped = false;

const cardItems = () => [...($('vault-cards')?.children || [])];
const cardOrder = () => cardItems()
  .sort((a, b) => (Number(a.style.order) || 0) - (Number(b.style.order) || 0))
  .map(item => item.dataset.vaultSlug);
const cardAt = (item, x, y) => {
  const box = item.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
};

// Cards gliding aside, which the held card passes over until they settle,
// or one would swap straight back.
const gliding = new Set();

function showCardOrder(order, held = null) {
  const items = cardItems();
  const before = placesOf(items);
  for (const item of items) item.style.order = order.indexOf(item.dataset.vaultSlug);
  for (const [item, glide] of glideAll(before, held)) {
    gliding.add(item);
    glide.finished.catch(() => {}).finally(() => gliding.delete(item));
  }
}

function cardPointerdown(event, card) {
  if (event.button !== 0 || !event.isPrimary || cardDrag) return;
  const item = card.parentElement;
  const start = item.getBoundingClientRect();
  const touch = event.pointerType === 'touch';
  cardDrag = { item, card, slug: item.dataset.vaultSlug, pointer: event.pointerId, touch, lifted: false, x: event.clientX, y: event.clientY,
    grabX: event.clientX - start.left, grabY: event.clientY - start.top, dx: start.left, dy: start.top, order: cardOrder(), hold: 0 };
  for (const [index, slug] of cardDrag.order.entries()) cardItems().find(other => other.dataset.vaultSlug === slug).style.order = index;
  if (touch) cardDrag.hold = setTimeout(liftCard, CARD_HOLD_MS);
}

function liftCard() {
  const held = cardDrag;
  if (!held || held.lifted) return;
  held.lifted = true;
  $('vault-cards')?.classList.add('is-reordering');
  held.item.classList.add('is-held');
  placeCard();
}

// The card sits where the pointer holds it; its place in the list stays
// behind it as an outline.
function placeCard() {
  const held = cardDrag;
  held.card.style.transform = '';
  const at = held.item.getBoundingClientRect();
  held.card.style.transform = `translate(${held.dx - at.left}px, ${held.dy - at.top}px) rotate(-1deg) scale(1.02)`;
}

function cardPointermove(event) {
  const held = cardDrag;
  if (event.pointerId !== held.pointer) return;
  if (!event.buttons) {
    endCardDrag(false);
    return;
  }
  if (!held.lifted) {
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < DRAG_PX) return;
    // A finger that moves before the card lifts is scrolling the page.
    if (held.touch) {
      endCardDrag(false);
      return;
    }
    liftCard();
  }
  event.preventDefault();
  held.dx = event.clientX - held.grabX;
  held.dy = event.clientY - held.grabY;
  const over = cardItems().find(other => other !== held.item && !gliding.has(other) && cardAt(other, event.clientX, event.clientY));
  if (over) {
    const order = cardOrder();
    const next = vaultMoveSlug(order, held.slug, order.indexOf(over.dataset.vaultSlug) - order.indexOf(held.slug));
    if (next) showCardOrder(next, held.item);
  }
  placeCard();
}

function endCardDrag(keep) {
  const held = cardDrag;
  cardDrag = null;
  clearTimeout(held.hold);
  if (!held.lifted) {
    for (const item of cardItems()) item.style.order = '';
    return;
  }
  cardDropped = true;
  // A drop that ends off the card has no click to swallow.
  setTimeout(() => { cardDropped = false; }, 0);
  $('vault-cards')?.classList.remove('is-reordering');
  const from = held.card.getBoundingClientRect();
  held.card.style.transform = '';
  held.item.classList.remove('is-held');
  const order = keep ? cardOrder() : held.order;
  if (!keep) showCardOrder(order);
  settleCards(order);
  glideFrom(held.card, from);
  if (order.join() !== held.order.join()) saveOrder(order, held.slug);
}

// The page takes the order the cards show, moving only the card that moved,
// so the others keep their loaded previews.
function settleCards(order) {
  const list = $('vault-cards');
  if (!list) return;
  for (const [index, slug] of order.entries()) {
    const item = cardItems().find(other => other.dataset.vaultSlug === slug);
    if (item && list.children[index] !== item) {
      const focused = item.contains(document.activeElement);
      (list.moveBefore || list.insertBefore).call(list, item, list.children[index]);
      if (focused) item.firstElementChild.focus({ preventScroll: true });
    }
  }
  for (const item of cardItems()) item.style.order = '';
}

function moveCardBy(item, by) {
  const next = vaultMoveSlug(cardOrder(), item.dataset.vaultSlug, by);
  if (!next) return;
  const before = placesOf(cardItems());
  settleCards(next);
  glideAll(before);
  saveOrder(next, item.dataset.vaultSlug);
}

async function saveOrder(order, moved) {
  const bySlug = new Map((listData?.vaults || []).map(vault => [vault.slug, vault]));
  listData = { ...listData, vaults: order.map(slug => bySlug.get(slug)).filter(Boolean) };
  // The cards already stand in this order, so the next render keeps them.
  lastHtml = listHtml();
  patchRegions($('vaults-body'), lastHtml, false);
  const vault = bySlug.get(moved);
  if (vault) announce(`${vault.name || vault.slug} moved to place ${order.indexOf(moved) + 1} of ${order.length}.`);
  const result = await request('/api/vaults', { order });
  if (result.ok && Array.isArray(result.data.vaults)) {
    listData = { ...listData, vaults: result.data.vaults };
    setStatus('order', '');
  } else {
    setStatus('order', result.data.error || 'Could not save the order. Try again.', 'error');
    loadList();
  }
}

// ---------- The list: a board of widgets over a shelf of pages ----------

// What each vault's build declares as widgets, and what Orc adds to every
// vault, come with the list as its `board`. The owner arranges them by hand
// or by asking the Vault manager.
const LAYOUT_PAGE = 'class="vault-lay-page"';
const LAYOUTS = [
  { id: 'shelf', label: 'Shelf', icon: `<rect x="0" y="0" width="11" height="4" rx="1"/><rect x="12.5" y="0" width="5" height="4" rx="1"/><rect x="19" y="0" width="5" height="4" rx="1"/><g ${LAYOUT_PAGE}><rect x="1" y="6.5" width="4" height="6" rx=".8"/><rect x="7" y="6.5" width="4" height="6" rx=".8"/><rect x="13" y="6.5" width="4" height="6" rx=".8"/><rect x="19" y="6.5" width="4" height="6" rx=".8"/></g><rect x="0" y="12.5" width="24" height="3.5" rx="1"/>` },
  { id: 'grouped', label: 'Grouped', icon: `<g ${LAYOUT_PAGE}><rect x="0" y="0" width="6.5" height="7" rx=".8"/><rect x="8.75" y="0" width="6.5" height="7" rx=".8"/><rect x="17.5" y="0" width="6.5" height="7" rx=".8"/></g><rect x="0" y="8.5" width="6.5" height="3" rx="1"/><rect x="0" y="13" width="6.5" height="3" rx="1"/><rect x="8.75" y="8.5" width="6.5" height="3" rx="1"/><rect x="17.5" y="8.5" width="6.5" height="3" rx="1"/><rect x="17.5" y="13" width="6.5" height="3" rx="1"/>` },
  { id: 'widgets', label: 'Widgets only', icon: '<rect x="0" y="0" width="11" height="4" rx="1"/><rect x="12.5" y="0" width="5" height="4" rx="1"/><rect x="19" y="0" width="5" height="4" rx="1"/><rect x="0" y="6" width="5" height="4" rx="1"/><rect x="6.5" y="6" width="11" height="4" rx="1"/><rect x="19" y="6" width="5" height="4" rx="1"/><rect x="0" y="12" width="5" height="4" rx="1"/><rect x="6.5" y="12" width="5" height="4" rx="1"/><rect x="13" y="12" width="11" height="4" rx="1"/>' },
];
// Every size a widget can take, smallest first, as Alt+Shift and an arrow key steps through them.
const WIDGET_SIZES = ['1x1', '2x1', '2x2', 'full'];
const MANAGER_OPEN_KEY = 'orc.vaults.manager';
const LINE_ICON = 'viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const DOTS_ICON = '<svg class="vault-dots" viewBox="0 0 14 6" width="14" height="6" fill="currentColor" aria-hidden="true"><circle cx="2" cy="1.2" r="1.1"/><circle cx="7" cy="1.2" r="1.1"/><circle cx="12" cy="1.2" r="1.1"/><circle cx="2" cy="4.8" r="1.1"/><circle cx="7" cy="4.8" r="1.1"/><circle cx="12" cy="4.8" r="1.1"/></svg>';
const ARRANGE_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/><circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/><circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/></svg>';
const DONE_ICON = `<svg ${LINE_ICON} stroke-width="1.6"><path d="M3.5 8.5 6.5 11.5 12.5 5"/></svg>`;
const MANAGER_ICON = `<svg ${LINE_ICON} stroke-width="1.5"><path d="M2.5 3h11v7.5H7.6l-3.1 2.7v-2.7h-2z"/></svg>`;
const PLUS_ICON = `<svg ${LINE_ICON} stroke-width="1.6"><path d="M8 3v10M3 8h10"/></svg>`;
const CLOSE_ICON = `<svg ${LINE_ICON} stroke-width="1.6"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;
const UNDO_ICON = `<svg ${LINE_ICON} stroke-width="1.5"><path d="M5.5 3 2.5 6l3 3"/><path d="M2.5 6H10a3.5 3.5 0 0 1 0 7H6.5"/></svg>`;
const SEND_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12.5v-9M4 7.5l4-4 4 4"/></svg>';
const CORNER_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M22.5 6V11A11.5 11.5 0 0 1 11 22.5H6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>';
const CYCLE_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 6.5A5 5 0 0 0 3.8 4.6M3 9.5a5 5 0 0 0 9.2 1.9"/><path d="M3.5 2.5v2.5H6M12.5 13.5V11H10"/></svg>';

let arranging = false;
let managerOpen = (() => { try { return localStorage.getItem(MANAGER_OPEN_KEY) === '1'; } catch { return false; } })();
let managerDraft = '';
// The message the manager is answering, from the moment it is sent.
let managerAsking = '';
let managerUndoing = false;
// Each input widget's typed text, and what each widget last said under its action.
const widgetDrafts = new Map();
const widgetSaid = new Map();
const widgetBusy = new Set();
// The vault whose widget is pointed at steps its page forward on the shelf.
let pointedSlug = '';

// A proposal's one line, without the Markdown its note keeps.
const plainLine = text => String(text || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '');
const possessive = name => `${name}${/s$/i.test(name) ? '’' : '’s'}`;
const widgetSize = widget => (WIDGET_SIZES.includes(widget?.size) ? widget.size : '1x1');
const widgetDomId = key => `vault-w-${String(key).replace(/[^a-z0-9-]/g, '_')}`;
const sizeWords = (size, cols) => (size === 'full' ? `${cols} × 1, full width` : size.replace('x', ' × '));

// The board as the list sent it; an older Orc sends none.
function boardOf() {
  const board = listData?.board;
  if (!board || typeof board !== 'object') return null;
  const slugs = new Set((listData.vaults || []).map(vault => vault.slug));
  const manager = board.manager && typeof board.manager === 'object' ? board.manager : {};
  return {
    layout: LAYOUTS.some(item => item.id === board.layout) ? board.layout : 'shelf',
    // A plugin's widget belongs to no vault; every other widget needs its vault.
    widgets: (Array.isArray(board.widgets) ? board.widgets : [])
      .filter(widget => widget?.key && (widget.kind === 'offered' ? !widget.slug : slugs.has(widget.slug))),
    tray: (Array.isArray(board.tray) ? board.tray : []).filter(item => item && typeof item === 'object' && item.name),
    manager: { history: Array.isArray(manager.history) ? manager.history : [], canUndo: !!manager.canUndo, busy: !!manager.busy },
  };
}

const vaultOf = slug => (listData?.vaults || []).find(vault => vault.slug === slug);
const vaultName = slug => vaultOf(slug)?.name || slug;

function widgetLabel(widget) {
  if (widget.kind === 'offered') return widget.name || 'Widget';
  const name = vaultName(widget.slug);
  if (widget.kind === 'proposals') return `${possessive(name)} proposals`;
  if (widget.kind === 'build') return `${possessive(name)} build`;
  if (widget.kind === 'wins') return `Log a win (${name})`;
  if (widget.kind === 'one-to-one') return `1:1 prep (${name})`;
  return widget.title ? `${name}: ${widget.title}` : name;
}

function waitingTag(pending) {
  return pending ? `<span class="vault-card-fact is-waiting"><span class="vault-pulse" aria-hidden="true"></span>${esc(vaultPlural(pending, 'proposal'))} waiting</span>` : '';
}

// A vault on the shelf: a still of its page standing on the ledge, its name
// and state under it.
function cardLinkHtml(vault) {
  const pending = Number(vault.pending) || 0;
  const updated = updatedLabel(vault);
  // A still of the page: with no script allowed, it is a picture and nothing more.
  const still = vault.page?.exists
    ? `<iframe tabindex="-1" sandbox="" loading="lazy" referrerpolicy="no-referrer" src="${esc(vaultPageUrl(vault.slug, vault.page.version, orcMode()))}"></iframe>`
    : '<span class="vault-card-nopage">No page yet</span>';
  const automations = Number(vault.automations) || 0;
  return `<a class="vault-card${pending ? ' is-waiting' : ''}${vault.building ? ' is-building' : ''}${vault.page?.exists ? ' has-preview' : ''}" id="vault-card-${esc(vault.slug)}" style="--vault-hue:${vaultHue(vault.slug)}" href="#vaults/${encodeURIComponent(vault.slug)}" draggable="false" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight">
    <span class="vault-card-preview" aria-hidden="true">${still}</span><span class="vault-card-grip" aria-hidden="true">${DOTS_ICON}</span>
    <span class="vault-card-text">
      <span class="vault-card-name">${esc(vault.name || vault.slug)}</span>
      ${waitingTag(pending)}${vault.building ? '<span class="vault-card-fact is-building"><span class="status-spinner" aria-hidden="true"></span>Building now</span>' : ''}
      ${updated ? `<span class="vault-card-fact">${esc(updated)}</span>` : ''}
      ${automations ? `<span class="vault-card-fact">${CYCLE_ICON}${esc(vaultPlural(automations, 'automation'))}</span>` : ''}
    </span>
  </a>`;
}

function cardHtml(vault, index) {
  return `<li style="--vault-i:${index}" data-vault-slug="${esc(vault.slug)}">${cardLinkHtml(vault)}</li>`;
}

// ---------- Widgets ----------

function progressHtml(progress) {
  const total = Number(progress?.total);
  const done = Number(progress?.done);
  if (!Number.isInteger(total) || !Number.isInteger(done) || total < 1 || done < 0 || done > total) return { head: '', bar: '' };
  const percent = Math.round((done / total) * 100);
  // A tick for each, while there are few enough to count; past that, a bar.
  const bar = total <= 20
    ? `<span class="vault-w-ticks" style="--vault-ticks:${total}" aria-hidden="true">${Array.from({ length: total }, (_, index) => `<i${index < done ? ' class="is-on"' : ''}></i>`).join('')}</span>`
    : `<span class="vault-w-bar" aria-hidden="true"><i style="width:${percent}%"></i></span>`;
  return { head: `<span class="vault-w-meta">${percent}%<span class="sr-only">, ${done} of ${total} done</span></span>`, bar };
}

// ---------- Widgets from plugins, and the two Orc offers for a vault ----------

const MARK = d => `<svg class="vault-w-mark" ${LINE_ICON} stroke-width="1.5">${d}</svg>`;
const PLUGIN_ICONS = {
  'pull-request': MARK('<circle cx="4" cy="3.5" r="1.7"/><circle cx="4" cy="12.5" r="1.7"/><circle cx="12" cy="12.5" r="1.7"/><path d="M4 5.2v5.6M12 10.8V7a2.5 2.5 0 0 0-2.5-2.5H8"/><path d="M9.6 2.9 8 4.5l1.6 1.6"/>'),
  calendar: MARK('<rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/>'),
  flag: MARK('<path d="M4 14V2.5M4 3h7.5L9.7 5.5 11.5 8H4"/>'),
  people: MARK('<circle cx="5.5" cy="6" r="2.2"/><circle cx="11" cy="6.5" r="1.7"/><path d="M1.8 13c.4-2 1.9-3.2 3.7-3.2S8.8 11 9.2 13M10.6 10c1.8 0 3.1 1.1 3.6 3"/>'),
};
// Whose move a row is: one to give, one gone wrong, one ready, one waiting.
const STATE_ICONS = {
  you: `<svg ${LINE_ICON} stroke-width="1.5"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.8"/></svg>`,
  bad: `<svg ${LINE_ICON} stroke-width="1.5"><circle cx="8" cy="8" r="6"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/></svg>`,
  ready: `<svg ${LINE_ICON} stroke-width="1.5"><circle cx="8" cy="8" r="6"/><path d="M5.3 8.3l1.9 1.9 3.5-4"/></svg>`,
  wait: `<svg ${LINE_ICON} stroke-width="1.5"><circle cx="8" cy="8" r="6"/><path d="M8 4.8V8l2.2 1.4"/></svg>`,
};
const TONES = ['you', 'bad', 'ready', 'wait'];
// Past this many, the bar stops drawing a tick for each one.
const SEG_TICKS = 24;
const dayPercent = (hour, day) => Math.max(0, Math.min(100, ((hour - day.from) / (day.to - day.from)) * 100));
const percentText = value => `${Math.round(value * 10) / 10}%`;
const nameHue = text => [...String(text || '')].reduce((hue, char) => (hue * 31 + char.charCodeAt(0)) % 360, 7);

function faceHtml(face, big = false) {
  const hue = Number.isInteger(face?.hue) ? face.hue : nameHue(face?.initial);
  return `<span class="vault-face${big ? ' is-big' : ''}" style="--h:${hue}" aria-hidden="true">${esc(face?.initial || '?')}</span>`;
}

// One row of a plugin's widget: what it is, whose move, and its one action.
function offeredRowHtml(widget, row, where, done) {
  const tone = TONES.includes(row.mark) ? row.mark : '';
  const lead = row.time ? `<span class="vault-w-time">${esc(row.time)}</span>`
    : tone ? `<span class="vault-w-state is-${tone}">${STATE_ICONS[tone]}</span>`
      : row.face ? faceHtml(row.face) : '';
  const title = row.href
    ? `<a class="vault-w-row-title" href="${esc(row.href)}">${esc(row.title)}</a>`
    : `<span class="vault-w-row-title">${esc(row.title)}</span>`;
  const meta = [row.strong ? `<b>${esc(row.strong)}</b>` : '', row.meta ? esc(row.meta) : ''].filter(Boolean).join(' · ');
  const faces = Array.isArray(row.faces) && row.faces.length ? `<span class="vault-faces">${row.faces.map(face => faceHtml(face)).join('')}</span>` : '';
  const more = row.more ? `<span class="vault-w-row-meta">${esc(row.more)}</span>` : '';
  let action = '';
  const act = row.action;
  if (act?.busy) action = `<span class="vault-w-busy"><span class="status-spinner" aria-hidden="true"></span>${esc(act.busy)}</span>`;
  else if (act?.compose) action = `<button type="button" class="settings-btn-inline" data-vault-w-compose="${esc(widget.key)}" data-at="${esc(where)}" aria-label="${esc(`${act.label}: ${row.title}`)}">${esc(act.label)}</button>`;
  else if (act?.href) action = `<a class="settings-btn-inline${act.primary ? ' vault-primary' : ''}" href="${esc(act.href)}" aria-label="${esc(`${act.label}: ${row.title}`)}">${esc(act.label)}</a>`;
  // A row that is over keeps its length on the right, where an action would be.
  const side = done && meta && !action ? `<span class="vault-w-row-meta">${meta}</span>` : '';
  const who = faces || more || action ? `<span class="vault-w-row-who">${faces}${more}${action}</span>` : side;
  const classes = ['vault-w-row', row.time ? 'has-time' : lead ? 'has-state' : '', row.next ? 'is-next' : ''].filter(Boolean).join(' ');
  return `<li class="${classes}">${lead}<span class="vault-w-row-text">${title}${meta && !side ? `<span class="vault-w-row-meta">${meta}</span>` : ''}</span>${who}</li>`;
}

function offeredBody(widget) {
  const lead = widget.lead || {};
  const count = Number.isInteger(lead.count) ? `<b>${lead.count}</b> ` : '';
  const soon = lead.soon ? ` <span class="is-soon">${esc(lead.soon)}</span>` : '';
  let html = `<p class="vault-w-lead${lead.meta ? ' is-split' : ''}"><span>${count}${esc(lead.text || widget.name)}${soon}</span>${lead.meta ? `<span class="vault-w-meta">${esc(lead.meta)}</span>` : ''}</p>`;
  const bar = (Array.isArray(widget.bar) ? widget.bar : []).filter(part => TONES.includes(part.tone) && part.count > 0);
  if (bar.length) {
    const total = bar.reduce((sum, part) => sum + part.count, 0);
    const ticks = total <= SEG_TICKS
      ? bar.flatMap(part => Array.from({ length: part.count }, () => `<i class="is-${part.tone}"></i>`))
      : bar.map(part => `<i class="is-${part.tone}" style="grid-column:span ${part.count}"></i>`);
    html += `<span class="vault-w-seg"${total > SEG_TICKS ? ` style="grid-template-columns:repeat(${total},minmax(0,1fr))"` : ''} aria-hidden="true">${ticks.join('')}</span>
      <p class="vault-w-key">${bar.map(part => `<span><i class="is-${part.tone}"></i>${esc(part.label || '')}</span>`).join('')}</p>`;
  }
  const day = widget.day;
  if (day && day.to > day.from) {
    const blocks = (day.blocks || []).map(block => {
      const left = dayPercent(block.from, day);
      return `<i class="is-${esc(block.tone)}" style="left:${percentText(left)};width:${percentText(Math.max(0.8, dayPercent(block.to, day) - left))}"></i>`;
    }).join('');
    const now = typeof day.now === 'number' && day.now >= day.from && day.now <= day.to ? `<b style="left:${percentText(dayPercent(day.now, day))}"></b>` : '';
    html += `<div class="vault-w-day" aria-hidden="true">${blocks}${now}</div>${
      day.hours?.length ? `<p class="vault-w-hours" aria-hidden="true">${day.hours.map(hour => `<span>${esc(hour)}</span>`).join('')}</p>` : ''}`;
  }
  const groups = (Array.isArray(widget.groups) ? widget.groups : []).filter(group => Array.isArray(group.rows) && group.rows.length);
  for (const group of groups) {
    html += `${group.title ? `<h3 class="vault-w-sub">${esc(group.title)}</h3>` : ''}<ul class="vault-w-rows${group.done ? ' is-done' : ''}">${
      group.rows.map((row, index) => offeredRowHtml(widget, row, `${widget.groups.indexOf(group)}.${index}`, group.done)).join('')}</ul>`;
  }
  if (!groups.length && widget.empty) html += `<p class="vault-w-body">${esc(widget.empty)}</p>`;
  if (widget.note) html += `<p class="vault-w-meta">${esc(widget.note)}</p>`;
  return html;
}

const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

function winsBody(widget, id, busy) {
  const wins = widget.wins || {};
  const week = Array.isArray(wins.week) ? wins.week : [];
  const recent = Array.isArray(wins.recent) ? wins.recent : [];
  const note = wins.note || 'wins.md';
  const counts = `${plural(Number(wins.weekCount) || 0, 'win')} this week, ${Number(wins.yearCount) || 0} this year.`;
  return `<form class="vault-w-add" data-vault-w-form="${esc(widget.key)}" data-vault-w-write="wins">
      <input class="vault-w-input" id="${id}-input" type="text" maxlength="300" autocomplete="off" placeholder="Log a win…" aria-label="${esc(`Log a win (${vaultName(widget.slug)})`)}" value="${esc(widgetDrafts.get(widget.key) || '')}">
      <button type="submit" class="settings-btn-inline vault-soft" id="${id}-act"${busy ? ' disabled' : ''}>Log</button>
    </form>
    <p class="vault-w-meta">${esc(`${counts} Each is saved to ${note} under today’s date.`)}</p>
    ${week.length === 7 ? `<ul class="vault-w-week" aria-label="Wins this week">${week.map(day => {
      const count = Math.max(0, Number(day.count) || 0);
      const label = `${day.day}${day.today ? ', today' : ''}: ${plural(count, 'win')}`;
      return `<li class="${day.today ? 'is-today' : day.ahead ? 'is-ahead' : ''}" aria-label="${esc(label)}"><span class="vault-w-dots" aria-hidden="true">${'<i></i>'.repeat(Math.min(count, 3))}</span><span aria-hidden="true">${esc(String(day.day || '').slice(0, 3))}</span></li>`;
    }).join('')}</ul>` : ''}
    ${recent.length ? `<ul class="vault-w-rows" aria-label="Latest wins">${recent.map(item => `<li class="vault-w-row has-date"><span class="vault-w-date">${esc(item.when || '')}</span><span class="vault-w-line" title="${esc(item.text || '')}">${esc(item.text || '')}</span></li>`).join('')}</ul>`
      : '<p class="vault-w-body">Nothing logged yet. The first win goes in above.</p>'}`;
}

const shortDate = iso => {
  const day = new Date(`${iso}T12:00:00`);
  return Number.isFinite(day.getTime()) ? day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
};

// When the 1:1 is, as "Today at 14:00, in 15 min" or "Tue at 10:30".
function meetingWhen(start, end, now = new Date()) {
  const at = new Date(start || '');
  if (!Number.isFinite(at.getTime())) return '';
  const time = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86400000);
  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : at.toLocaleDateString('en-GB', { weekday: 'short' });
  const minutes = Math.round((at - now) / 60000);
  const over = new Date(end || '') <= now;
  const soon = minutes > 0 && minutes < 120 ? `, in ${minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`}` : minutes <= 0 && !over ? ', now' : '';
  return `${day} at ${time}${soon}`;
}

function oneToOneBody(widget, id, busy) {
  const data = widget.oneToOne || {};
  const meeting = data.meeting && typeof data.meeting === 'object' ? data.meeting : null;
  const person = meeting?.with || '';
  const last = data.last ? shortDate(data.last) : '';
  const prep = meeting?.prep || {};
  let button = '';
  if (prep.state === 'ready' && prep.runId) button = `<a class="settings-btn-inline vault-primary" id="${id}-act" href="#${encodeURIComponent(prep.runId)}/__chat__">Open card</a>`;
  else if (prep.state === 'working') button = '<span class="vault-w-busy"><span class="status-spinner" aria-hidden="true"></span>Prepping</span>';
  else if (prep.compose) button = `<button type="button" class="settings-btn-inline vault-primary" id="${id}-act" data-vault-w-compose="${esc(widget.key)}" data-at="meeting">Prep this 1:1</button>`;
  const title = meeting ? (person ? `1:1 with ${person}` : meeting.title || '1:1') : 'No 1:1 coming up';
  const meta = meeting ? [meetingWhen(meeting.start, meeting.end), last ? `last one ${last}` : ''].filter(Boolean).join(' · ')
    : 'Calendar finds the next one: a meeting of two, or one titled 1:1.';
  const since = last ? `since ${last}` : 'in two weeks';
  const facts = [
    [Number(data.wins) || 0, plural(Number(data.wins) || 0, 'win').replace(/^\d+ /, ''), since],
    [Number(data.feedback) || 0, Number(data.feedback) === 1 ? 'piece of feedback' : 'pieces of feedback', ''],
    [Number(data.actions) || 0, Number(data.actions) === 1 ? 'action still open' : 'actions still open', ''],
  ];
  const points = Array.isArray(data.points) ? data.points : [];
  const more = (Number(data.pointCount) || 0) - points.length;
  return `<div class="vault-w-who">${faceHtml({ initial: (person || '1:1').trim().slice(0, 1).toUpperCase(), hue: nameHue(person) }, true)}<div><p class="vault-w-lead">${esc(title)}</p><p class="vault-w-meta">${esc(meta)}</p></div>${button}</div>
    <p class="vault-w-facts">${facts.map(([count, words, after]) => `<span class="vault-w-fact"><b>${count}</b> ${esc(words)}${after ? ` ${esc(after)}` : ''}</span>`).join('')}</p>
    <h3 class="vault-w-sub">Your talking points</h3>
    ${points.length ? `<ul class="vault-w-points">${points.map(point => `<li><span class="vault-w-box" aria-hidden="true"></span><span class="vault-w-line" title="${esc(point.text || '')}">${esc(point.text || '')}</span><span class="vault-w-date">${esc(point.added || '')}</span></li>`).join('')}</ul>`
      : '<p class="vault-w-meta">None yet. Add what you want to raise.</p>'}
    ${more > 0 ? `<p class="vault-w-meta">${esc(`and ${more} more in one-to-ones.md`)}</p>` : ''}
    <form class="vault-w-add" data-vault-w-form="${esc(widget.key)}" data-vault-w-write="talking-points">
      <input class="vault-w-input" id="${id}-input" type="text" maxlength="300" autocomplete="off" placeholder="Add a talking point…" aria-label="${esc(`Add a talking point (${vaultName(widget.slug)})`)}" value="${esc(widgetDrafts.get(widget.key) || '')}">
      <button type="submit" class="settings-btn-inline vault-soft" id="${id}-add"${busy ? ' disabled' : ''}>Add</button>
    </form>`;
}

function widgetHtml(widget) {
  const vault = vaultOf(widget.slug);
  const name = vault?.name || widget.slug;
  const id = widgetDomId(widget.key);
  const busy = widgetBusy.has(widget.key);
  const said = widgetSaid.get(widget.key);
  let body = '';
  let action = '';
  let state = '';
  let tag = '';
  if (widget.kind === 'offered') {
    body = offeredBody(widget);
    tag = `<span class="vault-w-tag">${PLUGIN_ICONS[widget.icon] || ''}${esc(widget.source || widget.name)}</span>`;
    if (widget.link) action = `<a class="settings-btn-inline vault-soft" id="${id}-act" href="${esc(widget.link.href)}">${esc(widget.link.label)}</a>`;
  } else if (widget.kind === 'wins') {
    body = winsBody(widget, id, busy);
    action = `<a class="settings-btn-inline vault-soft" id="${id}-open" href="#vaults/${encodeURIComponent(widget.slug)}">Open ${esc(name)}</a>`;
  } else if (widget.kind === 'one-to-one') {
    body = oneToOneBody(widget, id, busy);
    tag = `<a class="vault-w-tag" href="#vaults/${encodeURIComponent(widget.slug)}"><span class="vault-w-chip" aria-hidden="true"></span>${esc(name)} · one-to-ones.md</a>`;
  } else if (widget.kind === 'proposals') {
    const items = Array.isArray(widget.proposals) ? widget.proposals : [];
    const sources = [...new Set(items.map(item => String(item.source || '').trim()).filter(Boolean))]
      .map((source, index) => (index ? source.replace(/^An /, 'an ') : source));
    state = ' is-waiting';
    body = `<h3 class="vault-w-wait"><span class="vault-pulse" aria-hidden="true"></span>${esc(vaultPlural(items.length, 'proposal'))} waiting</h3>
      <ul class="vault-w-props">${items.map(item => `<li class="vault-w-prop">
        <p class="vault-w-prop-text" title="${esc(plainLine(item.text))}">${esc(plainLine(item.text))}</p>
        <span class="vault-w-prop-act">
          <button type="button" class="settings-btn-inline vault-primary" id="vault-w-approve-${esc(item.id)}" data-vault-w-decide="approve" data-slug="${esc(widget.slug)}" data-proposal="${esc(item.id)}" aria-label="${esc(`Approve: ${item.text}`)}"${busy ? ' disabled' : ''}>Approve</button>
          <button type="button" class="settings-btn-inline" id="vault-w-decline-${esc(item.id)}" data-vault-w-decide="dismiss" data-slug="${esc(widget.slug)}" data-proposal="${esc(item.id)}" aria-label="${esc(`Decline: ${item.text}`)}"${busy ? ' disabled' : ''}>Decline</button>
        </span></li>`).join('')}</ul>`;
    action = sources.length ? `<span class="vault-w-src">From ${esc(sources.length > 1 ? `${sources.slice(0, -1).join(', ')} and ${sources[sources.length - 1]}` : sources[0])}</span>` : '';
  } else if (widget.kind === 'build') {
    state = ' is-building';
    body = `<p class="vault-w-lead"><span class="status-spinner" aria-hidden="true"></span>Building now</p>
      <p class="vault-w-body">Rebuild comes back when this build is done.</p>`;
    action = '<button type="button" class="settings-btn-inline" disabled>Rebuild</button>';
  } else if (widget.kind === 'input') {
    const label = widget.title || `Ask ${name}`;
    body = `<form class="vault-w-add" data-vault-w-form="${esc(widget.key)}">
        <input class="vault-w-input" id="${id}-input" type="text" maxlength="500" autocomplete="off" placeholder="${esc(widget.placeholder || label)}" aria-label="${esc(`${label} (${name})`)}" value="${esc(widgetDrafts.get(widget.key) || '')}">
        <button type="submit" class="settings-btn-inline vault-soft" id="${id}-act"${busy ? ' disabled' : ''}>${esc(widget.button || 'Add')}</button>
      </form>${widget.hint ? `<p class="vault-w-meta">${esc(widget.hint)}</p>` : ''}`;
  } else {
    const progress = progressHtml(widget.progress);
    body = `<p class="vault-w-lead${progress.head ? ' is-split' : ''}"><span>${esc(widget.title || name)}</span>${progress.head}</p>${progress.bar}
      ${widget.body ? `<p class="vault-w-body">${esc(widget.body)}</p>` : ''}${widget.hint ? `<p class="vault-w-meta">${esc(widget.hint)}</p>` : ''}`;
    if (widget.open) action = `<a class="settings-btn-inline vault-soft" id="${id}-act" href="#vaults/${encodeURIComponent(widget.slug)}">${esc(widget.button || 'Open')}</a>`;
    else if (typeof widget.ask === 'string' && widget.ask) action = `<button type="button" class="settings-btn-inline vault-soft" id="${id}-act" data-vault-w-ask="${esc(widget.key)}"${busy ? ' disabled' : ''}>${esc(widget.button || 'Ask')}</button>`;
  }
  const own = widget.slug ? ` data-vault-slug="${esc(widget.slug)}" style="--vault-hue:${vaultHue(widget.slug)}"` : '';
  tag ||= `<a class="vault-w-tag" href="#vaults/${encodeURIComponent(widget.slug)}"><span class="vault-w-chip" aria-hidden="true"></span>${esc(name)}</a>`;
  return `<li class="vault-w is-${widgetSize(widget)}${state}" id="${id}" data-key="${esc(widget.key)}"${own}>
    ${body}
    <p class="vault-w-said${said?.tone ? ` is-${said.tone}` : ''}" id="${id}-said" role="status" aria-live="polite">${esc(said?.text || '')}</p>
    <div class="vault-w-foot">${tag}${action}</div>
    <button type="button" class="vault-w-remove" id="${id}-remove" data-vault-w-hide="${esc(widget.key)}" aria-label="${esc(`Take ${widgetLabel(widget)} off the board`)}">${CLOSE_ICON}</button>
    <button type="button" class="vault-w-grip" id="${id}-grip" data-vault-w-grip aria-label="${esc(`Move or resize ${widgetLabel(widget)}, ${widget.size === 'full' ? 'full width' : String(widget.size).replace('x', ' × ')}`)}" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+Shift+ArrowLeft Alt+Shift+ArrowRight">${DOTS_ICON}</button>
    <span class="vault-w-size" aria-hidden="true">${CORNER_ICON}</span>
  </li>`;
}

function bandHtml(widgets) {
  return `<div class="vault-band-wrap"><div class="vault-band-cols" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <ul class="vault-band" id="vault-band" aria-label="Widgets">${widgets.map(widgetHtml).join('')}</ul></div>`;
}

function shelfHtml(vaults) {
  return `<ul class="vault-cards vault-shelf" id="vault-cards" aria-label="Vaults">${vaults.map(cardHtml).join('')}</ul>`;
}

// Each vault a column: its page on top, its widgets under it. A plugin's
// widgets belong to no vault, so they stand in a band above the columns.
function groupedHtml(vaults, widgets) {
  const loose = widgets.filter(widget => !widget.slug);
  return `${loose.length ? bandHtml(loose) : ''}<ul class="vault-cards vault-groups" id="vault-cards" aria-label="Vaults">${vaults.map((vault, index) => {
    const own = widgets.filter(widget => widget.slug === vault.slug);
    return `<li style="--vault-i:${index}" data-vault-slug="${esc(vault.slug)}">${cardLinkHtml(vault)}${
      own.length ? `<div class="vault-band-wrap"><ul class="vault-w-col" aria-label="${esc(`${vault.name || vault.slug} widgets`)}">${own.map(widgetHtml).join('')}</ul></div>` : ''}</li>`;
  }).join('')}</ul>`;
}

// ---------- Not on the board ----------

// The vault each two-vault offer would be added for, as picked in its row.
const trayPicks = new Map();

function trayRowHtml(item) {
  const icon = item.kind === 'wins' ? PLUGIN_ICONS.flag : item.kind === 'one-to-one' ? PLUGIN_ICONS.people
    : item.removed ? `<span class="vault-w-chip"${item.slug ? ` style="--vault-hue:${vaultHue(item.slug)}"` : ''} aria-hidden="true"></span>`
      : PLUGIN_ICONS[item.icon] || PLUGIN_ICONS.flag;
  const choices = Array.isArray(item.choices) ? item.choices : [];
  const rowId = `vault-tray-${String(item.key || item.kind).replace(/[^a-z0-9-]/g, '_')}`;
  let from = esc(`${item.source || ''}${item.needs ? `, needs ${item.needs}` : ''}`);
  let key = item.key || '';
  if (choices.length) {
    const picked = choices.find(choice => choice.key === trayPicks.get(item.kind)) || choices[0];
    key = picked.key;
    // With more than one vault, the row asks which one gets the widget.
    if (choices.length > 1) {
      from = `<orc-select class="vault-tray-pick" id="${rowId}-vault" data-vault-tray-pick="${esc(item.kind)}" aria-label="${esc(`Vault for ${item.name}`)}">${
        choices.map(choice => `<option value="${esc(choice.key)}"${choice.key === picked.key ? ' selected' : ''}>${esc(choice.name)}</option>`).join('')}</orc-select>`;
    } else from = esc(`${picked.name}${item.needs ? `, needs ${item.needs}` : ''}`);
  }
  const label = item.removed ? 'Put back' : 'Add';
  return `<li class="vault-tray-row">${icon}
    <span class="vault-w-row-text"><span class="vault-w-row-title">${esc(item.name)}</span>${item.about ? `<span class="vault-w-row-meta">${esc(item.about)}</span>` : ''}</span>
    <span class="vault-tray-from">${from}</span>
    <button type="button" class="settings-btn-inline${item.removed ? '' : ' vault-soft'}" id="${rowId}-add" data-vault-w-show="${esc(key)}" aria-label="${esc(`${label} ${item.name}`)}">${label}</button></li>`;
}

function trayHtml(tray) {
  return `<section class="vault-tray" aria-labelledby="vault-tray-title"><h3 id="vault-tray-title">Not on the board</h3>
    <ul>${tray.map(trayRowHtml).join('')}</ul></section>`;
}

// ---------- The header ----------

function layoutPickerHtml(current) {
  return `<div class="vault-seg" id="vault-layout" role="radiogroup" aria-label="Layout">${LAYOUTS.map(item => `<button type="button" role="radio" class="vault-seg-btn" id="vault-layout-${item.id}" data-vault-layout="${item.id}" aria-checked="${item.id === current}" tabindex="${item.id === current ? 0 : -1}"><svg viewBox="0 0 24 16" width="24" height="16" fill="currentColor" aria-hidden="true">${item.icon}</svg>${esc(item.label)}</button>`).join('')}</div>`;
}

const phone = matchMedia(PHONE_MEDIA);
const touch = matchMedia('(pointer: coarse)');
let narrowBoard = false;
const EMPTY_IDEAS = [
  'A reading list with book covers, ratings and quick notes',
  'A travel journal of trips taken, favourite cafés and next stops',
  'A personal changelog of projects shipped, links and lessons learned',
  'A home maintenance tracker with seasonal checklists and warranties',
  'A cooking notebook sorted by weeknight meals, sauces and baking',
  'A film and TV shelf with watch status, directors and standout quotes',
];
const EMPTY_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const EMPTY_MEETING_POINTS = [
  'Confirm whether the new dial and diorama shelf work in light mode',
  'Decide if preview widgets should appear before the first vault exists',
  'Review the WebP sizes shipped inside the Vaults plugin',
];
const SHELF_FACTS = {
  'self-celebrations': 'GitHub, Notion & Slack · by month',
  'next-up': '1 next action · rebuilt each weekday',
  prep: 'Torn prep card · 15 min before',
};
const SPIN_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`;
const CHEVRON_RIGHT_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;
const freshEmptyDemo = () => ({
  ideaIndex: 0,
  ideaText: EMPTY_IDEAS[0],
  dialTurns: 0,
  week: [1, 2, 0, 1, 0, 0, 0],
  yearBase: 15,
  winDraft: 'Shipped the new empty state',
  winSaid: null,
  proposal: 'waiting',
  prepOpen: false,
});
let emptyDemo = freshEmptyDemo();

function headHtml(vaults, board) {
  const automations = vaults.reduce((sum, vault) => sum + (Number(vault.automations) || 0), 0);
  const totals = [vaultPlural(vaults.length, 'vault'), automations ? vaultPlural(automations, 'automation') : ''].filter(Boolean).join(' · ');
  const tools = board && vaults.length ? `${layoutPickerHtml(board.layout)}
    <button type="button" class="vault-head-btn" id="vault-arrange" data-vault-arrange aria-pressed="${arranging}"${arranging ? ' aria-label="Done arranging"' : ''}>${arranging ? `${DONE_ICON}Done` : `${ARRANGE_ICON}Arrange`}</button>
    <button type="button" class="vault-head-btn" id="vault-manager-open" data-vault-manager-toggle aria-pressed="${managerOpen}" aria-controls="vault-manager">${MANAGER_ICON}Manager</button>` : '';
  const lead = vaults.length
    ? `<span class="vault-head-totals">${esc(totals)}</span>`
    : listData ? '<span class="vault-head-totals" id="vaults-empty-title">No vaults yet</span>' : '';
  return `<header class="vault-head">
    <h2 id="vaults-title" tabindex="-1">Vaults</h2>${lead}
    <div class="vault-head-tools">${tools}<button type="button" class="vault-head-btn vault-head-new" id="vault-new-open" data-vault-new>${PLUS_ICON}New vault</button></div>
  </header>`;
}

function footHtml(layout, hasWidgets) {
  let text;
  if (arranging && layout === 'grouped') text = 'Arranging: Add brings a widget on to the board, and the cross on a widget sends it back to Not on the board. Drag a grip to move a widget within its vault, or a page to move its column. With a grip focused, Alt and an arrow key move it.';
  else if (arranging) text = 'Arranging: Add brings a widget on to the board, and the cross on a widget sends it back to Not on the board. Drag a grip to move a widget, pull a corner to stretch it. Sizes snap to the columns: 1 × 1, 2 × 1, 2 × 2 or full width. With a grip focused, Alt and an arrow key move it, and Alt, Shift and an arrow key resize it.';
  else if (!hasWidgets) text = 'No widgets on the board yet. Arrange lists the ones you can add, and a vault’s build can declare its own.';
  else if (layout === 'shelf') text = 'Each vault’s build declares its widgets. Point at one and its page steps forward on the shelf. Arrange moves widgets and pages.';
  else text = 'Each vault’s build declares its widgets. Arrange moves them, or ask the Vault manager.';
  return `<p class="vault-foot">${ARRANGE_ICON}${esc(text)}</p>`;
}

// ---------- The Vault manager ----------

function changeLabel(key, board) {
  const [slug, id] = String(key || '').split(':');
  const vault = vaultOf(slug);
  if (!vault) return { label: 'This page', slug: '' };
  const widget = board.widgets.find(item => item.key === key);
  if (id === 'proposals') return { label: `${possessive(vault.name || slug)} proposals`, slug };
  if (id === 'build') return { label: `${possessive(vault.name || slug)} build`, slug };
  const alone = board.widgets.filter(item => item.slug === slug).length < 2;
  return { label: alone || !widget?.title ? vault.name || slug : `${vault.name || slug} · ${widget.title}`, slug };
}

function suggestions(board) {
  const first = board.widgets[0];
  const proposals = board.widgets.find(widget => widget.kind === 'proposals');
  const build = board.widgets.find(widget => widget.kind === 'build');
  const named = widget => (widget.kind === 'proposals' || widget.kind === 'build' ? widgetLabel(widget) : widget.title || vaultName(widget.slug));
  return [
    proposals && proposals !== first ? `Put ${widgetLabel(proposals)} first` : first ? `Make ${named(first)} full width` : 'Show every widget',
    `Switch to ${board.layout === 'grouped' ? 'Shelf' : 'Grouped'}`,
    build ? `Remove ${possessive(vaultName(build.slug))} Building now` : 'Put what needs me first',
  ];
}

function exchangeHtml(exchange, board, undoable) {
  const changes = Array.isArray(exchange.changes) ? exchange.changes : [];
  const when = new Date(exchange.at || '');
  const ago = Number.isFinite(when.getTime()) ? relativeStamp(when).replace(/^./, first => first.toLowerCase()) : '';
  const list = changes.length ? `<div class="vault-mgr-changes${exchange.undone ? ' is-undone' : ''}">
      <ul aria-label="Changes made">${changes.map(change => {
        const { label, slug } = changeLabel(change.key, board);
        return `<li><span class="vault-w-chip"${slug ? ` style="--vault-hue:${vaultHue(slug)}"` : ''} aria-hidden="true"></span><span class="vault-mgr-who">${esc(label)}</span><span class="vault-mgr-delta">${esc(change.what || '')}</span></li>`;
      }).join('')}</ul>
      <div class="vault-mgr-changes-foot"><span>${esc(vaultPlural(changes.length, 'change'))}${ago ? ` · ${esc(ago)}` : ''}</span>${
        undoable ? `<button type="button" class="vault-mgr-undo" id="vault-manager-undo" data-vault-mgr-undo${managerUndoing ? ' disabled' : ''}>${UNDO_ICON}Undo</button>` : exchange.undone ? '<span>Undone</span>' : ''}</div>
    </div>` : '';
  return `<li class="vault-mgr-you">${esc(exchange.asked || '')}</li><li class="vault-mgr-it"><p>${esc(exchange.reply || '')}</p>${list}</li>`;
}

function managerHtml(board) {
  const { history, canUndo } = board.manager;
  const busy = !!managerAsking || board.manager.busy;
  // Undo reaches back to the last turn that changed the page, while it stands.
  let last = history.length - 1;
  while (last >= 0 && !(Array.isArray(history[last].changes) && history[last].changes.length)) last--;
  const undoIndex = canUndo && last >= 0 && !history[last].undone ? last : -1;
  const log = history.map((exchange, index) => exchangeHtml(exchange, board, index === undoIndex)).join('');
  const working = busy ? `${managerAsking ? `<li class="vault-mgr-you">${esc(managerAsking)}</li>` : ''}<li class="vault-mgr-it is-busy" role="status"><span class="status-spinner" aria-hidden="true"></span>Changing the page…</li>` : '';
  const empty = !log && !working ? '<li class="vault-mgr-empty">Ask in plain words: put Wins first, make the goals wider, switch to Grouped. It says what it changed, and you can undo it.</li>' : '';
  return `<header class="vault-mgr-head">
      <div class="vault-mgr-title"><h3 id="vault-manager-title">Vault manager</h3>
        <button type="button" class="vault-mgr-x" id="vault-manager-close" data-vault-manager-close aria-label="Close the manager">${CLOSE_ICON}</button></div>
      <p>A chat with this page. It can move, resize, hide and show widgets, and switch layout.</p>
    </header>
    <ol class="vault-mgr-log" id="vault-manager-log" aria-label="Conversation">${log}${working}${empty}</ol>
    <div class="vault-mgr-sug" role="group" aria-label="Things to ask">${suggestions(board).map(text => `<button type="button" data-vault-mgr-ask="${esc(text)}"${busy ? ' disabled' : ''}>${esc(text)}</button>`).join('')}</div>
    <form class="vault-mgr-box" data-vault-manager-form>
      <textarea id="vault-manager-text" rows="2" maxlength="2000" placeholder="Ask the manager to change this page…" aria-label="Message the Vault manager">${esc(managerDraft)}</textarea>
      <div class="vault-mgr-row"><span class="vault-mgr-hint">It changes this page, never a vault.</span>
        <button type="submit" class="vault-mgr-send" id="vault-manager-send" aria-label="Send"${busy ? ' disabled' : ''}>${SEND_ICON}</button></div>
    </form>
    ${statusHtml('manager')}`;
}

// ---------- The page ----------

// A part the next render may leave as it is, so a change to the widgets does
// not reload every page still on the shelf.
const region = (name, html, tag = 'div', attributes = '') => `<${tag} data-vault-region="${name}"${attributes}>${html}</${tag}>`;

function emptyDemoHtml(templates) {
  const ready = templates.filter(item => item.readyPage);
  const starters = templates.filter(item => !item.readyPage);
  const ideaAttrs = `class="vault-w-input" id="vault-idea-prompt" maxlength="${ASK_MAX}" placeholder="Describe the page you want to build…" aria-label="Describe a vault page"`;
  const idea = narrowBoard || phone.matches
    ? `<textarea ${ideaAttrs} rows="3" enterkeyhint="next">${esc(emptyDemo.ideaText)}</textarea>`
    : `<input type="text" ${ideaAttrs} value="${esc(emptyDemo.ideaText)}">`;
  const weekCount = emptyDemo.week.reduce((sum, count) => sum + count, 0);
  const yearCount = emptyDemo.yearBase + weekCount;
  const dialSrc = `${pluginBase}vault-dial.webp`;
  const dialTransform = `transform: scale(1.13) rotate(${emptyDemo.dialTurns * 144}deg)`;
  const proposalBody = emptyDemo.proposal === 'waiting'
    ? `<h5 class="vault-w-wait"><span class="vault-pulse" aria-hidden="true"></span>1 proposal waiting</h5>
        <div class="vault-w-prop vault-demo-prop">
          <p class="vault-w-prop-text">Prefer short, one-screen plans with a clickable mockup</p>
          <span class="vault-w-prop-act">
            <button type="button" class="settings-btn-inline vault-primary" id="vault-demo-approve" data-vault-demo-proposal="approved">Approve</button>
            <button type="button" class="settings-btn-inline" id="vault-demo-decline" data-vault-demo-proposal="declined">Decline</button>
          </span>
        </div>
        <p class="vault-w-meta">From an Orc run · proposed for preferences.md</p>`
    : emptyDemo.proposal === 'approved'
      ? `<p class="vault-w-lead">Added to preferences.md</p>
        <p class="vault-w-body">Prefer short, one-screen plans with a clickable mockup</p>
        <p class="vault-w-said is-ok" role="status">Sample proposal approved. Agents can suggest updates like this from any run.</p>`
      : `<p class="vault-w-lead">Proposal dismissed</p>
        <p class="vault-w-body">Nothing was written to preferences.md.</p>
        <p class="vault-w-said" role="status">Sample proposal declined. You stay in charge of every note.</p>`;
  const points = emptyDemo.prepOpen
    ? `<ul class="vault-w-points vault-demo-points" aria-label="Sample talking points">${EMPTY_MEETING_POINTS.map(text => `<li><span class="vault-w-box" aria-hidden="true"></span><span class="vault-w-line">${esc(text)}</span><span class="vault-w-date">10:00</span></li>`).join('')}</ul>`
    : '';
  return `<section class="vault-empty" aria-labelledby="vaults-empty-title">
      <div class="vault-dial-bar">
        <button type="button" class="vault-dial-btn" id="vault-empty-dial" data-vault-empty-spin title="Spin for a vault idea" aria-label="Spin the vault dial for a page idea">
          <img src="${esc(dialSrc)}" alt="" style="${dialTransform}">
        </button>
        <div class="vault-dial-main">
          <div class="vault-dial-head">
            <h3>Describe a page, or spin the dial for an idea</h3>
            <span>Vaults live in chat and rebuild on their own</span>
          </div>
          <form class="vault-dial-row" data-vault-empty-build>
            ${idea}
            <button type="button" class="settings-btn-inline vault-dial-btn-act" id="vault-empty-spin" data-vault-empty-spin>${SPIN_ICON}Spin idea</button>
            <button type="submit" class="settings-btn-inline vault-primary vault-dial-btn-act" id="vault-empty-build">Build this</button>
          </form>
          <div class="vault-dial-starters">
            <span>Or start from:</span>
            ${starters.map(template => `<button type="button" class="vault-starter-pill" id="vault-quick-${esc(template.id)}" data-vault-new="${esc(template.id)}">${esc(template.label)}</button>`).join('')}
          </div>
        </div>
      </div>

      <div class="vault-empty-sec">
        <div class="vault-empty-sec-head">
          <div class="vault-empty-sec-title">
            <h4>Try the widgets</h4>
            <span class="vault-demo-tag">Interactive preview</span>
          </div>
          <div class="vault-empty-sec-meta">
            <span>Click around to see how a Vaults board works</span>
            <button type="button" class="vault-demo-reset" id="vault-demo-reset" data-vault-demo-reset>Reset demo</button>
          </div>
        </div>

        <ul class="vault-band vault-demo-band" aria-label="Interactive widget preview">
          <li class="vault-w" style="--vault-hue: 42">
            <form class="vault-w-add" data-vault-demo-win>
              <input class="vault-w-input" id="vault-demo-win-input" type="text" maxlength="300" autocomplete="off" placeholder="Log a sample win…" aria-label="Try logging a sample win" value="${esc(emptyDemo.winDraft)}">
              <button type="submit" class="settings-btn-inline vault-soft" id="vault-demo-win-submit">Log</button>
            </form>
            <p class="vault-w-meta">${esc(`${vaultPlural(weekCount, 'win')} this week, ${yearCount} this year · saved to good-things.md`)}</p>
            <ul class="vault-w-week" aria-label="Sample wins this week">${EMPTY_DAYS.map((day, index) => {
              const count = emptyDemo.week[index] || 0;
              const today = index === 4;
              const ahead = index > 4;
              const label = `${day}${today ? ', today' : ''}: ${vaultPlural(count, 'win')}`;
              return `<li class="${today ? 'is-today' : ahead ? 'is-ahead' : ''}" aria-label="${esc(label)}"><span class="vault-w-dots" aria-hidden="true">${'<i></i>'.repeat(Math.min(count, 3))}</span><span aria-hidden="true">${day}</span></li>`;
            }).join('')}</ul>
            <p class="vault-w-said${emptyDemo.winSaid?.tone ? ` is-${emptyDemo.winSaid.tone}` : ''}" id="vault-demo-win-said" role="status" aria-live="polite">${esc(emptyDemo.winSaid?.text || '')}</p>
            <div class="vault-w-foot">
              <span class="vault-w-tag"><span class="vault-w-chip" aria-hidden="true"></span>Self-celebrations</span>
              <button type="button" class="settings-btn-inline vault-soft" data-vault-new="self-celebrations">Use template</button>
            </div>
          </li>

          <li class="vault-w${emptyDemo.proposal === 'waiting' ? ' is-waiting' : ''}" style="--vault-hue: 278">
            ${proposalBody}
            <div class="vault-w-foot">
              <span class="vault-w-tag"><span class="vault-w-chip" aria-hidden="true"></span>Project notes</span>
              <button type="button" class="settings-btn-inline vault-soft" data-vault-new="project">Use starter</button>
            </div>
          </li>

          <li class="vault-w" style="--vault-hue: 158">
            <p class="vault-w-lead is-split"><span>Today’s meetings</span><span class="is-soon">Next in 15 min</span></p>
            <div class="vault-w-day" aria-hidden="true">
              <i style="left: 4%; width: 10%;"></i>
              <i class="is-next" style="left: 22%; width: 14%;"></i>
              <i class="is-left" style="left: 56%; width: 12%;"></i>
              <i class="is-left" style="left: 76%; width: 10%;"></i>
              <b style="left: 19%;"></b>
            </div>
            <div class="vault-w-hours"><span>09:00</span><span>13:00</span><span>17:00</span></div>
            <div class="vault-demo-meet-row">
              <div class="vault-demo-meet-info">
                <span class="vault-demo-meet-title">10:00 Design review</span>
                <span class="vault-demo-meet-sub">${emptyDemo.prepOpen ? '3 talking points ready below' : '3 talking points · 2 docs linked'}</span>
              </div>
              <button type="button" class="settings-btn-inline vault-soft" id="vault-demo-prep" data-vault-demo-prep aria-expanded="${emptyDemo.prepOpen}">${emptyDemo.prepOpen ? 'Hide' : 'Prep'}</button>
            </div>
            ${points}
            <div class="vault-w-foot">
              <span class="vault-w-tag"><span class="vault-w-chip" aria-hidden="true"></span>Meeting prep</span>
              <button type="button" class="settings-btn-inline vault-soft" data-vault-new="prep">Use template</button>
            </div>
          </li>
        </ul>
      </div>

      <div class="vault-empty-sec">
        <div class="vault-empty-sec-head">
          <h4>Pick a vault off the shelf</h4>
          <span class="vault-empty-sec-meta">Finished fullscreen pages with built-in chat</span>
        </div>
        <ul class="vault-shelf vault-empty-shelf" aria-label="Finished vault templates on the shelf">${ready.map(template => {
          const fact = template.fact || SHELF_FACTS[template.id] || template.purpose;
          const cover = coverUrl(template);
          return `<li>
            <button type="button" class="vault-empty-shelf-btn" id="vault-quick-${esc(template.id)}" data-vault-new="${esc(template.id)}">
              <span class="vault-alcove" aria-hidden="true">${cover ? `<img src="${esc(cover)}" alt="">` : ''}</span>
              <span class="vault-empty-shelf-text">
                <span class="vault-empty-shelf-copy">
                  <span class="vault-empty-shelf-name">${esc(template.label)}</span>
                  <span class="vault-empty-shelf-fact">${esc(fact)}</span>
                </span>
                <span class="vault-empty-shelf-cta">Open${CHEVRON_RIGHT_ICON}</span>
              </span>
            </button>
          </li>`;
        }).join('')}</ul>
      </div>
    </section>`;
}

function listHtml() {
  const vaults = listData?.vaults || [];
  const templates = listData?.templates || [];
  const errors = `${listData && listError ? `<p class="vault-status is-error" role="status">${esc(listError)}</p>` : ''}${statusHtml('list')}`;
  if (!listData || !vaults.length) {
    const body = !listData
      ? `<p class="vault-note${listError ? ' is-error' : ''}" role="status">${esc(listError || 'Loading vaults…')}</p>`
      : emptyDemoHtml(templates);
    return `${headHtml(vaults, null)}${listData ? errors : ''}${body}`;
  }
  const board = boardOf();
  const widgets = board?.widgets || [];
  // A board with no widgets shows the shelf, whatever its layout.
  const layout = widgets.length ? board.layout : 'shelf';
  const main = layout === 'grouped' ? region('groups', groupedHtml(vaults, widgets))
    : `${widgets.length ? region('band', bandHtml(widgets)) : ''}${layout === 'widgets' ? '' : region('shelf', shelfHtml(vaults))}`;
  const tray = arranging && board?.tray.length ? region('tray', trayHtml(board.tray)) : '';
  return `<div class="vault-board-root">
    ${region('head', headHtml(vaults, board))}
    ${region('notes', `${errors}${statusHtml('order')}${statusHtml('board')}`)}
    <div class="vault-bx is-${layout}"><div class="vault-bb">${tray}${main}</div>${
      board ? region('manager', managerOpen ? managerHtml(board) : '', 'aside', ' class="vault-mgr" id="vault-manager" aria-labelledby="vault-manager-title"') : ''}</div>
    ${board ? region('foot', footHtml(layout, widgets.length > 0)) : ''}
  </div>`;
}

let regionSkeleton = null;
let regionParts = new Map();

// Puts `html` in `host`, replacing only the regions that changed when the
// rest is as it was. Returns the names of the regions it replaced. With
// `write` false it only remembers `html` as what the host now shows.
function patchRegions(host, html, write = true) {
  const next = document.createElement('template');
  next.innerHTML = html;
  const parts = new Map();
  for (const el of next.content.querySelectorAll('[data-vault-region]')) {
    parts.set(el.dataset.vaultRegion, el.innerHTML);
    el.replaceChildren();
  }
  const skeleton = next.innerHTML;
  const shown = host.querySelectorAll('[data-vault-region]');
  const replaced = new Set();
  if (!write) {
    // Kept only while the page still has this shape.
    if (skeleton === regionSkeleton) regionParts = parts;
  } else if (skeleton !== regionSkeleton || shown.length !== parts.size) {
    host.innerHTML = html;
    for (const name of parts.keys()) replaced.add(name);
    regionSkeleton = skeleton;
    regionParts = parts;
  } else {
    for (const el of shown) {
      const name = el.dataset.vaultRegion;
      if (regionParts.get(name) === parts.get(name)) continue;
      el.innerHTML = parts.get(name);
      replaced.add(name);
    }
    regionParts = parts;
  }
  return replaced;
}

function forgetRegions() {
  regionSkeleton = null;
  regionParts = new Map();
}

// ---------- Saving the board ----------

// The board as it will be once `body` is saved, so the page answers at once.
function applyBoard(body) {
  const board = listData?.board;
  if (!board) return;
  let widgets = Array.isArray(board.widgets) ? [...board.widgets] : [];
  if (body.order) {
    const rank = new Map(body.order.map((key, index) => [key, index]));
    widgets = [...widgets.filter(widget => rank.has(widget.key)).sort((a, b) => rank.get(a.key) - rank.get(b.key)),
      ...widgets.filter(widget => !rank.has(widget.key))];
  }
  if (body.sizes) widgets = widgets.map(widget => (body.sizes[widget.key] ? { ...widget, size: body.sizes[widget.key] } : widget));
  // A widget taken off leaves at once; one added waits for the server, which knows what it shows.
  if (body.hidden) widgets = widgets.filter(widget => !body.hidden.includes(widget.key));
  listData = { ...listData, board: { ...board, widgets, ...(body.layout ? { layout: body.layout } : {}) } };
}

const boardIdle = () => active && !detailSlug && !cardDrag && !widgetDrag && !widgetResize;

// Board saves go to the server one after another, in the order they were
// made, so the saved board is always the last one shown. Only the newest
// answer redraws the page; when a save fails and nothing newer is on its
// way, the page goes back to the board the server last confirmed.
let boardSaves = Promise.resolve();
let boardSaveCount = 0;
let boardConfirmed = null;

// `settled`: the page already shows the change, moved there by hand.
function saveBoard(body, { settled = false, said = '' } = {}) {
  if (!boardSaveCount) boardConfirmed = listData;
  const count = ++boardSaveCount;
  applyBoard(body);
  if (settled) {
    lastHtml = listHtml();
    patchRegions($('vaults-body'), lastHtml, false);
  } else render();
  if (said) announce(said);
  boardSaves = boardSaves.then(async () => {
    const result = await request('/api/vaults/.board', body);
    const newest = count === boardSaveCount;
    if (result.ok && Array.isArray(result.data.vaults)) {
      boardConfirmed = result.data;
      if (newest) listData = result.data;
      setStatus('board', '');
    } else {
      const message = result.data?.error || 'Could not save the page. Try again.';
      setStatus('board', message, 'error');
      announce(message);
      if (newest && boardConfirmed) listData = boardConfirmed;
      loadList();
    }
    if (newest) boardSaveCount = 0;
    if (newest && boardIdle()) render();
  });
  return boardSaves;
}

function chooseLayout(layout, focus) {
  const board = boardOf();
  if (!board || board.layout === layout) return;
  saveBoard({ layout }, { said: `Layout: ${LAYOUTS.find(item => item.id === layout)?.label || layout}.` });
  if (focus) $(`vault-layout-${layout}`)?.focus();
}

function toggleArrange() {
  arranging = !arranging;
  render();
  $('vault-arrange')?.focus();
  announce(arranging ? 'Arranging. Drag a grip to move a widget, or its corner to stretch it.' : 'Done arranging.');
}

function toggleManager(open) {
  managerOpen = open;
  try { localStorage.setItem(MANAGER_OPEN_KEY, open ? '1' : '0'); } catch {}
  render();
  $(open ? 'vault-manager-text' : 'vault-manager-open')?.focus();
}

// ---------- Widget actions ----------

function sayInWidget(key, text, tone = '') {
  if (text) widgetSaid.set(key, { text, tone });
  else widgetSaid.delete(key);
}

// A card's ask, or an input's with what was typed in place of {text}, goes
// to the vault's own build as its chat would send it.
async function widgetAsk(key, typed = '') {
  const widget = boardOf()?.widgets.find(item => item.key === key);
  if (!widget || widgetBusy.has(key) || typeof widget.ask !== 'string' || !widget.ask) return;
  const name = vaultName(widget.slug);
  let prompt = widget.ask;
  const focusId = `${widgetDomId(key)}-${widget.kind === 'input' ? 'input' : 'act'}`;
  if (widget.kind === 'input') {
    const text = typed.trim();
    if (!text) {
      sayInWidget(key, 'Type something first.', 'error');
      render();
      $(focusId)?.focus();
      return;
    }
    prompt = prompt.split('{text}').join(text);
  }
  widgetBusy.add(key);
  sayInWidget(key, `Asking ${name}…`);
  keepFocus = focusId;
  render();
  const result = await request(`${vaultUrl(widget.slug)}/build`, { prompt });
  widgetBusy.delete(key);
  if (result.ok && result.data.vault) {
    const queued = vaultQueue(result.data).some(item => item.prompt === prompt);
    const said = queued ? `Queued. ${name} builds it after the build running now.` : `Asked. ${name} is building it now.`;
    sayInWidget(key, said, 'ok');
    if (widget.kind === 'input') widgetDrafts.delete(key);
    announce(said);
    loadList();
  } else {
    const message = result.data.error || `Could not ask ${name}. Try again.`;
    sayInWidget(key, message, 'error');
    announce(message);
  }
  keepFocus = focusId;
  if (boardIdle()) render();
}

// The cross sends a widget to Not on the board; Add or Put back brings it on.
function hideWidget(key) {
  const widget = boardOf()?.widgets.find(item => item.key === key);
  if (!widget) return;
  saveBoard({ hidden: [key] }, { said: `${widgetLabel(widget)} is off the board. Not on the board lists it.` });
  $('vault-tray-title')?.focus({ preventScroll: true });
}

async function showWidget(key) {
  const item = boardOf()?.tray.find(entry => entry.key === key || entry.choices?.some(choice => choice.key === key));
  if (!item) return;
  const vault = item.choices?.find(choice => choice.key === key)?.name;
  await saveBoard({ shown: [key] }, { said: `${item.name}${vault ? ` for ${vault}` : ''} is on the board.` });
  $(widgetDomId(key))?.querySelector('a, button, input')?.focus({ preventScroll: true });
}

// Prep: the meeting goes to New conversation as Calendar's own Prep sends it.
function widgetCompose(button) {
  const widget = boardOf()?.widgets.find(item => item.key === button.dataset.vaultWCompose);
  if (!widget) return;
  const at = button.dataset.at || '';
  let meeting = null;
  if (at === 'meeting') meeting = widget.oneToOne?.meeting?.prep?.compose;
  else {
    const [group, row] = at.split('.').map(Number);
    meeting = widget.groups?.[group]?.rows?.[row]?.action?.compose;
  }
  if (!meeting?.key) return;
  if (typeof window.orcComposeMeeting !== 'function') {
    sayInWidget(widget.key, 'Turn on Calendar to prep a meeting.', 'error');
    render();
    return;
  }
  window.orcComposeMeeting(meeting);
}

// Log a win and a talking point write to their vault's notes at once.
async function widgetWrite(form) {
  const key = form.dataset.vaultWForm;
  const widget = boardOf()?.widgets.find(item => item.key === key);
  const route = form.dataset.vaultWWrite;
  if (!widget || widgetBusy.has(key) || !['wins', 'talking-points'].includes(route)) return;
  const input = form.querySelector('.vault-w-input');
  const text = (input?.value || '').trim();
  const focusId = input?.id || '';
  if (!text) {
    sayInWidget(key, route === 'wins' ? 'Type the win first.' : 'Type the talking point first.', 'error');
    keepFocus = focusId;
    render();
    return;
  }
  widgetBusy.add(key);
  sayInWidget(key, '');
  keepFocus = focusId;
  render();
  const result = await request(`${vaultUrl(widget.slug)}/${route}`, { text });
  widgetBusy.delete(key);
  if (result.ok && Array.isArray(result.data.vaults)) {
    listData = result.data;
    widgetDrafts.delete(key);
    const note = route === 'wins' ? widget.wins?.note || 'wins.md' : 'one-to-ones.md';
    const said = route === 'wins' ? `Logged under today in ${note}.` : `Added to ${note}.`;
    sayInWidget(key, said, 'ok');
    announce(said);
  } else {
    const message = result.data?.error || 'Could not save. Try again.';
    sayInWidget(key, message, 'error');
    announce(message);
  }
  keepFocus = focusId;
  if (boardIdle()) render();
}

async function widgetDecide(button) {
  const { slug, proposal } = button.dataset;
  const approve = button.dataset.vaultWDecide === 'approve';
  const key = `${slug}:proposals`;
  if (widgetBusy.has(key)) return;
  widgetBusy.add(key);
  render();
  const result = await request(`${vaultUrl(slug)}/proposals/${encodeURIComponent(proposal)}/${approve ? 'approve' : 'dismiss'}`, {});
  widgetBusy.delete(key);
  if (result.ok) {
    const said = approve ? `Approved. It joins ${possessive(vaultName(slug))} notes and page.` : 'Declined.';
    sayInWidget(key, said, 'ok');
    announce(said);
  } else {
    const message = result.data.error || 'Could not save. Try again.';
    sayInWidget(key, message, 'error');
    announce(message);
  }
  await loadList();
  (document.querySelector('#vaults-body [data-vault-w-decide]') || $('vault-arrange'))?.focus({ preventScroll: true });
}

// ---------- Asking the manager ----------

async function managerSend(text, fromBox = false) {
  const prompt = String(text || '').trim();
  const board = boardOf();
  if (!board || managerAsking || board.manager.busy) return;
  if (!prompt) {
    setStatus('manager', 'Say what to change first.', 'error');
    $('vault-manager-text')?.focus();
    return;
  }
  managerAsking = prompt;
  if (fromBox) managerDraft = '';
  setStatus('manager', '');
  keepFocus = 'vault-manager-text';
  render();
  const result = await request('/api/vaults/.manager', { prompt });
  managerAsking = '';
  if (result.ok && Array.isArray(result.data.vaults)) {
    listData = result.data;
    const history = boardOf()?.manager.history || [];
    announce(history[history.length - 1]?.reply || 'The manager answered.');
  } else {
    const message = result.status === 409 ? 'The manager is still working on the last message.' : result.data.error || 'The manager could not answer. Try again.';
    setStatus('manager', message, 'error');
    announce(message);
    if (fromBox && !managerDraft) managerDraft = prompt;
  }
  keepFocus = 'vault-manager-text';
  if (boardIdle()) render();
  schedulePoll();
}

async function managerUndo() {
  if (managerUndoing) return;
  managerUndoing = true;
  keepFocus = 'vault-manager-text';
  render();
  const result = await request('/api/vaults/.manager/undo', {});
  managerUndoing = false;
  if (result.ok && Array.isArray(result.data.vaults)) {
    listData = result.data;
    setStatus('manager', '');
    announce('Put the page back as it was.');
  } else {
    const message = result.data.error || 'Could not undo. Try again.';
    setStatus('manager', message, 'error');
    announce(message);
  }
  keepFocus = 'vault-manager-text';
  if (boardIdle()) render();
}

// ---------- Arranging by hand ----------

// A widget follows the pointer by its grip, and the others glide aside as
// the shelf's cards do; an outline holds its place. Its corner stretches it,
// and a dashed outline shows the size it will snap to. Both outlines are
// placed from measured rectangles, not anchored.
let widgetDrag = null;
let widgetResize = null;
// A drop ends in a click on what was dropped, which must do nothing.
let widgetDropped = false;

const widgetItems = list => [...(list?.children || [])].filter(item => item.classList.contains('vault-w'));
const widgetKeys = list => widgetItems(list)
  .sort((a, b) => (Number(a.style.order) || 0) - (Number(b.style.order) || 0))
  .map(item => item.dataset.key);

function outlineIn(list, className) {
  const outline = document.createElement('span');
  outline.className = className;
  outline.setAttribute('aria-hidden', 'true');
  list.parentElement.append(outline);
  return outline;
}

function placeOutline(outline, list, box) {
  const room = list.parentElement.getBoundingClientRect();
  outline.style.width = `${box.width}px`;
  outline.style.height = `${box.height}px`;
  outline.style.transform = `translate(${box.left - room.left}px, ${box.top - room.top}px)`;
}

function showWidgetOrder(list, order, held = null) {
  const items = widgetItems(list);
  const before = placesOf(items);
  for (const item of items) item.style.order = order.indexOf(item.dataset.key);
  for (const [item, glide] of glideAll(before, held)) {
    gliding.add(item);
    glide.finished.catch(() => {}).finally(() => gliding.delete(item));
  }
}

function settleWidgets(list, order) {
  for (const [index, key] of order.entries()) {
    const items = widgetItems(list);
    const item = items.find(other => other.dataset.key === key);
    if (item && items[index] !== item) (list.moveBefore || list.insertBefore).call(list, item, items[index]);
  }
  for (const item of widgetItems(list)) item.style.order = '';
}

// A list's new order put back into the whole board's: in Grouped a column
// holds one vault's widgets, which keep the places they had among the others.
function commitWidgetOrder(listOrder, moved) {
  const board = boardOf();
  if (!board) return;
  const all = board.widgets.map(widget => widget.key);
  const inList = new Set(listOrder);
  const places = all.flatMap((key, index) => (inList.has(key) ? [index] : []));
  const order = [...all];
  places.forEach((place, index) => { order[place] = listOrder[index]; });
  const widget = board.widgets.find(item => item.key === moved);
  saveBoard({ order }, { settled: true, said: widget ? `${widgetLabel(widget)} moved to place ${listOrder.indexOf(moved) + 1} of ${listOrder.length}.` : '' });
}

function moveWidgetBy(item, by) {
  const list = item.parentElement;
  const next = vaultMoveSlug(widgetKeys(list), item.dataset.key, by);
  if (!next) return;
  const before = placesOf(widgetItems(list));
  settleWidgets(list, next);
  glideAll(before);
  item.querySelector('[data-vault-w-grip]')?.focus({ preventScroll: true });
  commitWidgetOrder(next, item.dataset.key);
}

function resizeWidgetBy(item, by) {
  const widget = boardOf()?.widgets.find(other => other.key === item.dataset.key);
  if (!widget) return;
  const size = WIDGET_SIZES[WIDGET_SIZES.indexOf(widgetSize(widget)) + by];
  if (!size) return;
  saveBoard({ sizes: { [widget.key]: size } }, { said: `${widgetLabel(widget)}: ${sizeWords(size, bandColumns(item.parentElement))}.` });
  $(`${widgetDomId(widget.key)}-grip`)?.focus({ preventScroll: true });
}

function widgetPointerdown(event, item) {
  if (event.button !== 0 || !event.isPrimary || widgetDrag || widgetResize || cardDrag) return;
  event.preventDefault();
  item.querySelector('[data-vault-w-grip]')?.focus({ preventScroll: true });
  const list = item.parentElement;
  const start = item.getBoundingClientRect();
  widgetDrag = { item, list, key: item.dataset.key, pointer: event.pointerId, lifted: false, x: event.clientX, y: event.clientY,
    grabX: event.clientX - start.left, grabY: event.clientY - start.top, dx: start.left, dy: start.top, order: widgetKeys(list), outline: null };
  for (const [index, key] of widgetDrag.order.entries()) widgetItems(list).find(other => other.dataset.key === key).style.order = index;
}

function placeWidget() {
  const held = widgetDrag;
  held.item.style.transform = '';
  const at = held.item.getBoundingClientRect();
  placeOutline(held.outline, held.list, at);
  held.item.style.transform = `translate(${held.dx - at.left}px, ${held.dy - at.top}px)`;
}

function widgetPointermove(event) {
  const held = widgetDrag;
  if (event.pointerId !== held.pointer) return;
  if (!event.buttons) {
    endWidgetDrag(false);
    return;
  }
  if (!held.lifted) {
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < DRAG_PX) return;
    held.lifted = true;
    held.list.classList.add('is-reordering');
    held.item.classList.add('is-held');
    held.outline = outlineIn(held.list, 'vault-w-slot');
  }
  event.preventDefault();
  held.dx = event.clientX - held.grabX;
  held.dy = event.clientY - held.grabY;
  const over = widgetItems(held.list).find(other => other !== held.item && !gliding.has(other) && cardAt(other, event.clientX, event.clientY));
  if (over) {
    const order = widgetKeys(held.list);
    const next = vaultMoveSlug(order, held.key, order.indexOf(over.dataset.key) - order.indexOf(held.key));
    if (next) showWidgetOrder(held.list, next, held.item);
  }
  placeWidget();
}

function endWidgetDrag(keep) {
  const held = widgetDrag;
  widgetDrag = null;
  if (!held.lifted) {
    for (const item of widgetItems(held.list)) item.style.order = '';
    return;
  }
  widgetDropped = true;
  setTimeout(() => { widgetDropped = false; }, 0);
  held.outline?.remove();
  held.list.classList.remove('is-reordering');
  const from = held.item.getBoundingClientRect();
  held.item.style.transform = '';
  held.item.classList.remove('is-held');
  const order = keep ? widgetKeys(held.list) : held.order;
  if (!keep) showWidgetOrder(held.list, order);
  settleWidgets(held.list, order);
  glideFrom(held.item, from);
  if (order.join() !== held.order.join()) commitWidgetOrder(order, held.key);
}

function bandColumns(list) {
  return getComputedStyle(list).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
}

// The size a stretch snaps to, from how many columns and rows it now covers.
function snapSize(columns, rows, cols) {
  if (cols >= 3 && columns >= (2 + cols) / 2) return 'full';
  if (columns < 1.5 || cols < 2) return '1x1';
  return rows >= 1.5 ? '2x2' : '2x1';
}

function resizePointerdown(event, item) {
  if (event.button !== 0 || !event.isPrimary || widgetDrag || widgetResize || cardDrag) return;
  event.preventDefault();
  const list = item.parentElement;
  const style = getComputedStyle(list);
  const cols = bandColumns(list);
  const gap = parseFloat(style.columnGap) || 0;
  const rowGap = parseFloat(style.rowGap) || 0;
  const band = list.getBoundingClientRect();
  const rect = item.getBoundingClientRect();
  const from = widgetSize(boardOf()?.widgets.find(widget => widget.key === item.dataset.key));
  const rows = from === '2x2' ? 2 : 1;
  widgetResize = { item, list, key: item.dataset.key, pointer: event.pointerId, x: event.clientX, y: event.clientY, cols, gap, rowGap, band, rect, from, size: from,
    colW: (band.width - gap * (cols - 1)) / cols, rowH: (rect.height - rowGap * (rows - 1)) / rows, moved: false, outline: null };
}

function resizePointermove(event) {
  const held = widgetResize;
  if (event.pointerId !== held.pointer) return;
  if (!event.buttons) {
    endResize(false);
    return;
  }
  if (!held.moved) {
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < DRAG_PX) return;
    held.moved = true;
    held.item.classList.add('is-lifted');
    held.list.classList.add('is-resizing');
    held.outline = outlineIn(held.list, 'vault-w-snap');
  }
  event.preventDefault();
  const { rect, band, colW, rowH, gap, rowGap, cols } = held;
  const width = Math.min(Math.max(rect.width + event.clientX - held.x, colW * 0.6), band.right - rect.left);
  const height = Math.min(Math.max(rect.height + event.clientY - held.y, rowH * 0.6), rowH * 2 + rowGap + 40);
  held.item.style.width = `${width}px`;
  held.item.style.height = `${height}px`;
  // Past the band's edge the pointer still counts, so the last column can go full width.
  const reach = rect.width + event.clientX - held.x;
  const size = snapSize((reach + gap) / (colW + gap), (height + rowGap) / (rowH + rowGap), cols);
  const span = size === 'full' ? cols : size === '1x1' ? 1 : Math.min(2, cols);
  const tall = size === '2x2' ? 2 : 1;
  const boxWidth = span * colW + (span - 1) * gap;
  placeOutline(held.outline, held.list, { left: size === 'full' ? band.left : Math.min(rect.left, band.right - boxWidth), top: rect.top, width: boxWidth, height: tall * rowH + (tall - 1) * rowGap });
  if (size !== held.size || !held.outline.childElementCount) {
    held.size = size;
    held.outline.innerHTML = `<span class="vault-w-snap-label"><b>${span} × ${tall}</b>${size === 'full' ? 'Full width' : ''}</span>`;
  }
}

function endResize(keep) {
  const held = widgetResize;
  widgetResize = null;
  held.outline?.remove();
  held.item.classList.remove('is-lifted');
  held.list.classList.remove('is-resizing');
  held.item.style.width = '';
  held.item.style.height = '';
  if (!held.moved) return;
  widgetDropped = true;
  setTimeout(() => { widgetDropped = false; }, 0);
  const widget = boardOf()?.widgets.find(item => item.key === held.key);
  if (keep && widget && held.size !== held.from) saveBoard({ sizes: { [held.key]: held.size } }, { said: `${widgetLabel(widget)}: ${sizeWords(held.size, held.cols)}.` });
}

// The page of the vault whose widget is pointed at, or focused, steps forward.
function pointAt(slug) {
  if (slug === pointedSlug) return;
  pointedSlug = slug;
  for (const item of document.querySelectorAll('#vaults-body .vault-shelf > li')) item.classList.toggle('is-pointed', item.dataset.vaultSlug === slug);
}

function onPointerover(event) {
  if (!detailSlug && !widgetDrag && !widgetResize) pointAt(event.target.closest?.('.vault-w')?.dataset.vaultSlug || '');
}

// A finished template's picture, from the plugin that brings the template.
function coverUrl({ id, plugin, cover }) {
  const base = plugin ? globalThis.ORC_APP_PLUGINS?.plugins?.find(row => row.id === plugin)?.base : pluginBase;
  const file = plugin ? cover : `cover-${id}.webp`;
  return base && file ? base + encodeURIComponent(file) : '';
}

function readyTemplateHtml(template) {
  const cover = coverUrl(template);
  return `<span class="vault-cover"${cover ? ` style="background-image: url('${esc(cover)}')"` : ''} aria-hidden="true"></span>
    <span class="vault-template-text"><span class="vault-template-label">${esc(template.label)}</span>
      <span class="vault-template-about">${esc(template.purpose)}</span></span>`;
}

function templatesHtml(templates, picked) {
  const radio = item => `<input type="radio" name="template" value="${esc(item.id)}" id="vault-template-${esc(item.id)}"${item.id === picked ? ' checked' : ''}>`;
  const pages = templates.filter(item => item.readyPage);
  const prompts = templates.filter(item => !item.readyPage);
  return `<legend>Start from</legend>
    <div class="vault-template-gallery">${pages.map(item => `<label class="vault-template-card">${radio(item)}${readyTemplateHtml(item)}</label>`).join('')}</div>
    <div class="vault-template-prompts">${prompts.map(item => `<label class="vault-template" title="${esc(item.purpose)}">
      ${radio(item)}<span class="vault-template-label">${esc(item.label)}</span></label>`).join('')}</div>`;
}

function newDialogHtml() {
  return `<dialog id="vault-new-dialog" class="vault-dialog" aria-labelledby="vault-new-title">
    <form method="dialog" data-vault-create data-orc-attach-drop>
      <div class="vault-new-fields">
        <h3 id="vault-new-title">New vault</h3>
        <p class="vault-note">Templates open with a finished page and built-in chat. You can change them as you go.</p>
        <label class="vault-field">Name<input id="vault-new-name" name="name" type="text" maxlength="60" autocomplete="off" required></label>
        <fieldset class="vault-templates" id="vault-new-templates"><legend>Start from</legend></fieldset>
        <label class="vault-field"><span id="vault-prompt-label">What should this page be?</span><textarea id="vault-new-prompt" name="prompt" rows="4" maxlength="${ASK_MAX}" placeholder="Leave empty to make the vault and build its page later."></textarea></label>
        <div class="vault-new-attach">${attachButtonHtml('vault-new-prompt')}<span class="vault-note">Paste, drop or attach files for its first build.</span></div>
        <div class="vault-new-builds" id="vault-new-builds"></div>
      </div>
      <p id="vault-new-status" class="vault-status" role="status" aria-live="polite"></p>
      <div class="vault-dialog-actions">
        <button type="button" class="settings-btn-inline" data-vault-new-cancel>Cancel</button>
        <button type="submit" class="settings-btn-inline vault-primary" id="vault-new-submit">Create vault</button>
      </div>
    </form>
  </dialog>`;
}

// What builds the new vault's page, set before its first build starts.
function newBuildsHtml() {
  const accounts = Array.isArray(listData?.accounts) ? listData.accounts : [];
  return `<div class="vault-model-row">
      <div class="vault-field"><span id="vault-new-model-label">Model</span><orc-model-picker id="vault-new-model" floating aria-labelledby="vault-new-model-label"></orc-model-picker></div>
      <div class="vault-field"><span aria-hidden="true">Effort</span><orc-effort-slider id="vault-new-effort"></orc-effort-slider></div>
    </div>
    ${accounts.length > 1 ? `<label class="vault-field vault-account">Claude login
      <orc-select id="vault-new-account" name="account" aria-label="Claude login">${accounts.map((name, index) => `<option value="${esc(name)}"${index ? '' : ' selected'}>${esc(name)}</option>`).join('')}</orc-select></label>` : ''}
    <p class="vault-note">Used for this page’s first build and every build after. Change it later in the vault’s settings.</p>`;
}

function newDefaults() {
  return { model: listData?.defaults?.model, effort: listData?.defaults?.effort || 'medium' };
}

function syncNewBuilds(choice = newDefaults()) {
  const picker = $('vault-new-model');
  if (picker) picker.selection = { agent: 'claude', model: choice.model, effort: choice.effort, fast: false };
  const effort = $('vault-new-effort');
  if (effort) effort.value = choice.effort;
}

function pickNewModel(picker) {
  const choice = picker.choice;
  const status = $('vault-new-status');
  if ((choice.agent || 'claude') !== 'claude') {
    status.textContent = "A vault's page builds with a Claude model.";
    status.className = 'vault-status is-error';
    syncNewBuilds({ model: newChoice.model, effort: $('vault-new-effort')?.value || newDefaults().effort });
    return;
  }
  status.textContent = '';
  status.className = 'vault-status';
  newChoice.model = choice.model || picker.value || newChoice.model;
  if (EFFORTS.includes(choice.effort) && $('vault-new-effort')) $('vault-new-effort').value = choice.effort;
}

function syncNewSubmit() {
  const submit = $('vault-new-submit');
  if (submit) submit.textContent = $('vault-new-prompt')?.value.trim() ? 'Create and build' : 'Create vault';
}

function deleteDialogHtml() {
  return `<dialog id="vault-delete-dialog" class="vault-dialog" aria-labelledby="vault-delete-title" aria-describedby="vault-delete-text">
    <form method="dialog" data-vault-delete>
      <h3 id="vault-delete-title">Delete this vault?</h3>
      <p class="vault-note" id="vault-delete-text"></p>
      <p id="vault-delete-status" class="vault-status" role="status" aria-live="polite"></p>
      <div class="vault-dialog-actions">
        <button type="button" class="settings-btn-inline" data-vault-delete-cancel>Cancel</button>
        <button type="submit" class="settings-btn-inline vault-danger" id="vault-delete-confirm">Delete vault</button>
      </div>
    </form>
  </dialog>`;
}

function pickTemplate(id) {
  const templates = listData?.templates || [];
  const template = templates.find(item => item.id === id) || templates[0];
  if (!template) return;
  const radio = $(`vault-template-${template.id}`);
  if (radio) radio.checked = true;
  const prompt = $('vault-new-prompt');
  if (prompt) {
    $('vault-prompt-label').textContent = template.readyPage ? 'First change (optional)' : 'What should this page be?';
    prompt.placeholder = template.readyPage ? 'Leave empty to open the finished template.' : 'Leave empty to build the page later.';
    if (!newPromptTouched) prompt.value = template.starter || '';
  }
  syncNewSubmit();
  const name = $('vault-new-name');
  if (name && !nameTouched) name.value = template.name || '';
}

// The phone shell already follows the keyboard. On a tablet the shell stays
// put, so fit just the modal to the part of the screen above the keyboard.
function fitNewDialog() {
  const dialog = $('vault-new-dialog');
  const viewport = window.visualViewport;
  if (!dialog?.open || !viewport || phone.matches || !touch.matches || Math.abs(viewport.scale - 1) >= 0.01) return;
  dialog.style.setProperty('--vault-top', `${viewport.offsetTop}px`);
  dialog.style.setProperty('--vault-height', `${viewport.height}px`);
}

function openNewDialog(templateId, starterPrompt = '') {
  const dialog = $('vault-new-dialog');
  if (!dialog) return;
  if (!listData) {
    newDialogPending = { template: templateId };
    return;
  }
  const templates = listData.templates || [];
  const picked = templates.some(item => item.id === templateId) ? templateId : templates[0]?.id;
  dialog.querySelector('form').reset();
  clearAttached($('vault-new-prompt'));
  nameTouched = false;
  newPromptTouched = false;
  const status = $('vault-new-status');
  status.textContent = '';
  status.className = 'vault-status';
  $('vault-new-templates').innerHTML = templatesHtml(templates, picked);
  $('vault-new-builds').innerHTML = newBuildsHtml();
  newChoice = newDefaults();
  syncNewBuilds();
  $('vault-new-submit').disabled = false;
  pickTemplate(picked);
  const custom = String(starterPrompt || '').trim();
  if (custom) {
    const prompt = $('vault-new-prompt');
    if (prompt) {
      prompt.value = custom;
      newPromptTouched = true;
      syncNewSubmit();
    }
  }
  if (!dialog.open) dialog.showModal();
  fitNewDialog();
  dialog.querySelector('.vault-new-fields').scrollTop = 0;
  const name = $('vault-new-name');
  name?.focus();
  name?.select();
}

async function createVault(form) {
  const data = new FormData(form);
  const name = String(data.get('name') || '').trim();
  const template = String(data.get('template') || 'blank');
  const prompt = String(data.get('prompt') || '').trim();
  const status = $('vault-new-status');
  status.className = 'vault-status';
  const box = $('vault-new-prompt');
  const attachments = attachedTo(box);
  const stop = (text, focus) => {
    status.textContent = text;
    status.classList.add('is-error');
    focus?.focus();
  };
  if (!name) return stop('Name the vault first.', $('vault-new-name'));
  if (attachments.length && !prompt) return stop('Say what to do with what you attached.', box);
  if (window.orcTextareaUploading?.(box)) return stop('Wait for the attachment to finish adding.');
  const submit = $('vault-new-submit');
  submit.disabled = true;
  status.textContent = 'Creating…';
  const effort = $('vault-new-effort')?.value;
  const account = data.get('account');
  const result = await request('/api/vaults', {
    name, template, ...(newChoice.model ? { model: newChoice.model } : {}),
    ...(EFFORTS.includes(effort) ? { effort } : {}), ...(account ? { account } : {}),
  });
  if (!result.ok || !result.data.vault?.slug) {
    submit.disabled = false;
    status.textContent = result.data.error || 'Could not create the vault. Try again.';
    status.classList.add('is-error');
    announce(status.textContent);
    return;
  }
  const vault = result.data.vault;
  // The vault exists either way; a build that will not start is said on its screen.
  const started = prompt
    ? await request(`${vaultUrl(vault.slug)}/build`, { prompt, ...(attachments.length ? { attachments } : {}) }) : null;
  // A build that started reads them where they are; one that did not hands them to the vault's box.
  clearAttached(box, { forget: false });
  submit.disabled = false;
  $('vault-new-dialog')?.close();
  if (listData) listData = { ...listData, vaults: [...(listData.vaults || []).filter(item => item.slug !== vault.slug), vault] };
  resetDetailState();
  detailSlug = vault.slug;
  detail = started?.ok && started.data.vault ? started.data : result.data;
  if (started && !started.ok) {
    setAskDraft(prompt);
    askRestore = attachments;
    sectionStatus.ask = { text: started.data.error || 'Could not start the build. Try again.', tone: 'error' };
  }
  announce(started?.ok ? `Created ${vault.name}. Building its page.` : `Created ${vault.name}.`);
  location.hash = `vaults/${encodeURIComponent(vault.slug)}`;
}

// ---------- One vault ----------

function markdownHtml(text) {
  return outsideMarkdownHtml(text, { newTab: true }) ?? `<pre>${esc(text)}</pre>`;
}

function formatDate(seconds) {
  const when = new Date(Number(seconds) * 1000);
  if (!Number.isFinite(when.getTime())) return '';
  const sameYear = when.getFullYear() === new Date().getFullYear();
  return when.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

function modelLabel(settings) {
  return (launchSetupLabelFn ? launchSetupLabelFn({ agent: 'claude', model: settings?.model, effort: settings?.effort, fast: false }) : '') || settings?.model || '';
}

const buildEndedLine = vaultBuildEndedLine;

// The paperclip and its file picker for the box `box`. The shared tray
// (ATTACHMENTS_JS in ui/serve.py, which lists both vault boxes) takes the
// files from there, as it takes a paste or a drop.
function attachButtonHtml(box, disabled = false) {
  return `<button type="button" class="vault-chat-tool vault-attach" data-vault-attach="${box}" aria-label="${ATTACH_LABEL}" title="${ATTACH_LABEL}" ${disabled ? 'disabled' : ''}>${ATTACH_ICON}</button>
    <input type="file" multiple hidden data-vault-file="${box}">`;
}

const attachedTo = box => (box && window.orcTextareaAttachments?.(box)) || [];

// Hands `files` to the box's tray, leaving out any a vault cannot keep and
// saying why.
function attachTo(box, files) {
  const room = ATTACHMENTS_MAX - attachedTo(box).length;
  const big = files.filter(tooBig);
  const fits = files.filter(file => !tooBig(file)).slice(0, Math.max(0, room));
  const limits = 'Pictures take up to 10 MB, videos up to 200 MB and other files up to 50 MB.';
  const why = big.length
    ? `${big.length === 1 ? big[0].name || 'That file' : `${big.length} files`} ${big.length === 1 ? 'is' : 'are'} too large. ${limits}`
    : fits.length < files.length ? `One ask carries at most ${ATTACHMENTS_MAX} files.` : '';
  if (why) {
    if (box.id === 'vault-new-prompt') {
      const status = $('vault-new-status');
      status.textContent = why;
      status.className = 'vault-status is-error';
    } else setStatus('ask', why, 'error');
    announce(why);
  }
  if (fits.length) window.orcAttachFiles?.(box, fits);
}

// A paste into a vault's box, or a drop anywhere on the card around it,
// before the shared tray takes it all: files over the limit or past the
// count are held back here.
const BOXES = '#vault-ask-text, #vault-new-prompt';
function onAttachCapture(event) {
  const box = event.target.closest?.(BOXES)
    || (event.type === 'drop' ? event.target.closest?.('[data-orc-attach-drop]')?.querySelector(BOXES) : null);
  const files = [...(event.clipboardData?.files || event.dataTransfer?.files || [])];
  if (!box || box.disabled || !files.length) return;
  if (!files.some(tooBig) && attachedTo(box).length + files.length <= ATTACHMENTS_MAX) return;
  event.target.closest?.('[data-orc-attach-drop]')?.classList.remove('orc-attachment-drop');
  event.preventDefault();
  event.stopPropagation();
  attachTo(box, files);
}

// Staged uploads a box let go of before any build read them are not needed again.
function forgetStaged(references) {
  for (const reference of references) {
    fetch(`/api/attachments/${encodeURIComponent(reference.split('/').pop())}`, { method: 'DELETE' }).catch(() => {});
  }
}

function clearAttached(box, { forget = true } = {}) {
  if (!box) return;
  if (forget) forgetStaged(attachedTo(box));
  window.orcClearAttachments?.(box);
}

// A render writes the ask box anew, and the shared tray keeps its pictures on
// the box it wrapped. So the box, with its tray, stays across renders of the
// same vault and takes the new one's settings.
function keepAskBox(old, wrapper, status) {
  const fresh = $('vault-ask-text');
  if (!old || !fresh || old === fresh || old.dataset.vaultSlug !== fresh.dataset.vaultSlug) return;
  for (const name of ['placeholder', 'aria-describedby', 'maxlength']) old.setAttribute(name, fresh.getAttribute(name) || '');
  old.disabled = fresh.disabled;
  if (old.value !== fresh.value) old.value = fresh.value;
  const kept = wrapper || old;
  fresh.replaceWith(kept);
  if (status) kept.after(status);
}

// What one turn of the conversation carried: a file in Orc's attachments
// folder by its full path, or, from before, one kept beside the page.
function turnPicturesHtml(paths) {
  if (!paths?.length) return '';
  const url = path => (path.startsWith('/')
    ? `/api/attachments/${encodeURIComponent(path.split('/').pop())}`
    : `/api/vaults/${encodeURIComponent(detailSlug)}/page/${path.split('/').map(encodeURIComponent).join('/')}`);
  return `<span class="vault-chat-pics">${paths.map(path => ({
    video: () => `<video src="${esc(url(path))}" controls preload="metadata" aria-label="Attached video"></video>`,
    image: () => `<button type="button" class="vault-chat-pic" data-vault-picture="${esc(url(path))}" aria-label="Open the attached picture"><img src="${esc(url(path))}" alt="" loading="lazy"></button>`,
  }[attachmentKind(path)] || (() => fileChipHtml(path, url(path))))()).join('')}</span>`;
}

function openPicture(src) {
  window.postMessage({ type: 'orc-lightbox', items: [{ src, alt: 'Attached picture', label: 'Attachment' }], i: 0 }, location.origin);
}

// What the user sent while the page built, waiting above the box until
// the build ahead of it ends. Edit takes one back into the box.
function queuedHtml() {
  const queue = vaultQueue(detail);
  if (!queue.length) return '';
  const held = detail.build?.queueError;
  const label = held ? `Not started · ${held}` : isBuilding() ? 'Queued · builds when this one finishes' : 'Queued · starting…';
  return `<ol class="vault-queue" aria-label="Waiting to build">${queue.map(item => `<li class="vault-queued${held ? ' is-error' : ''}">
      <span class="vault-queued-label">${esc(label)}</span>
      <p class="vault-queued-text">${esc(item.prompt)}</p>${turnPicturesHtml(item.attachments)}
      <span class="vault-queued-actions">
        <button type="button" class="vault-queued-action" id="vault-queued-edit-${esc(item.id)}" data-vault-queued-edit="${esc(item.id)}" ${busy ? 'disabled' : ''}>Edit</button>
        <button type="button" class="vault-queued-action" id="vault-queued-remove-${esc(item.id)}" data-vault-queued-remove="${esc(item.id)}" ${busy ? 'disabled' : ''}>Remove from queue</button>
      </span>
    </li>`).join('')}</ol>`;
}

function askHtml() {
  const building = isBuilding();
  const sending = busy === 'ask';
  const settings = detail.settings || {};
  const exists = detail.vault?.page?.exists;
  return `${queuedHtml()}<form class="vault-ask${building ? ' is-building' : ''}" data-vault-ask aria-labelledby="vault-ask-label">
    <label id="vault-ask-label" class="sr-only" for="vault-ask-text">${exists ? 'What should change on this page?' : 'What should this page be?'}</label>
    <textarea id="vault-ask-text" data-vault-slug="${esc(detailSlug)}" rows="1" maxlength="${ASK_MAX}" aria-describedby="vault-said" placeholder="${exists ? 'Change this page: add a win, move a section, restyle it…' : 'Describe the page you want…'}" ${sending ? 'disabled' : ''}>${esc(draftNow())}</textarea>
    <div class="vault-ask-foot">
      <button type="button" class="vault-ask-model" id="vault-ask-model" data-vault-cog="model" title="Change the model this page builds with"><span class="sr-only">Model: </span>${esc(modelLabel(settings))}</button>
      ${attachButtonHtml('vault-ask-text', sending)}
      <span class="vault-ask-hint" aria-hidden="true">⏎ ${building ? 'queues' : 'builds'} · ⇧⏎ new line</span>
      ${building ? `<button type="button" class="settings-btn-inline vault-danger" id="vault-stop" data-vault-stop ${busy === 'stop' ? 'disabled' : ''}>${busy === 'stop' ? 'Stopping…' : 'Stop'}</button>` : ''}
      <button type="submit" class="settings-btn-inline vault-primary" id="vault-build" title="${building ? 'Builds as soon as this build ends' : 'Build the page'}" ${sending ? 'disabled' : ''}>${sending ? (building ? 'Queueing…' : 'Starting…') : building ? 'Queue' : 'Build'}</button>
    </div>
  </form>`;
}

// By the box: what the build is doing, or how the last one ended. The last
// build's lines can be put away; a tool it was refused stays until decided.
// `where` is the chat, the cog's screen, or beside the menu button when the
// chat is shrunk or the page holds its own box.
function saidHtml(where) {
  const build = detail.build || {};
  const from = vaultBuildSource(build);
  // Where the conversation is on show, Orc does not repeat the reply.
  const owned = pageOwnsBox() || (where === 'chat' && layoutNow().history);
  let body = '';
  if (build.state === 'building' && where === 'dock') {
    // With no box of Orc's in sight, Orc names what is being built, since
    // the page's script may have sent it, and keeps Stop.
    body = `<p class="vault-said-line is-building" role="status"><span class="vault-pulse" aria-hidden="true"></span><strong>${from ? `${esc(from)} is building this page` : 'Building'}</strong>${build.prompt && !from ? `<span class="vault-said-asked">“${esc(build.prompt)}”</span>` : `<span>${esc(build.activity || 'Working')}…</span>`}
      <button type="button" class="settings-btn-inline vault-danger" id="vault-stop" data-vault-stop ${busy === 'stop' ? 'disabled' : ''}>${busy === 'stop' ? 'Stopping…' : 'Stop'}</button></p>`;
  } else if (build.state === 'building') {
    body = `<p class="vault-said-line is-building" role="status"><span class="vault-pulse" aria-hidden="true"></span><strong>${from ? `${esc(from)} is building this page` : 'Building'}</strong><span>${esc(build.activity || 'Working')}…</span></p>`;
  } else if (build.outcome) {
    const failed = build.outcome !== 'completed';
    // A page with its own box shows the reply itself; what the build did to
    // the page's automations is Orc's to say.
    if (owned && !failed) {
      if (build.changes?.length && saidAway !== build.endedAt) {
        body = `<div class="vault-said-card">
          <div class="vault-said-text"><ul class="vault-said-changes">${build.changes.map(line => `<li>${esc(line)}</li>`).join('')}</ul></div>
          <button type="button" class="vault-said-away" id="vault-said-away" data-vault-said-away aria-label="Put this away" title="Put this away">×</button>
        </div>`;
      }
    } else if (saidAway !== build.endedAt) {
      body = `<div class="vault-said-card${failed ? ' is-error' : ''}">
        <div class="vault-said-text"><p>${from ? `<span class="vault-tag">${esc(from)}</span> ` : ''}${esc(failed ? buildEndedLine(build) : build.reply || 'Done.')}</p>
        ${build.changes?.length ? `<ul class="vault-said-changes">${build.changes.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}</div>
        <button type="button" class="vault-said-away" id="vault-said-away" data-vault-said-away aria-label="Put this away" title="Put this away">×</button>
      </div>`;
    }
    if (build.denied?.length) {
      body += `<ul class="vault-said-denied" aria-label="Tools this page asked for">${build.denied.map((tool, index) => `<li>
        <span>This page asked to use <strong>${esc(vaultToolLabel(tool))}</strong>, which it is not allowed.</span>
        <button type="button" class="settings-btn-inline" id="vault-allow-${index}" data-vault-allow="${esc(tool)}" ${busy ? 'disabled' : ''}>Allow for this page</button></li>`).join('')}</ul>`;
    }
  }
  return `<div id="vault-said" class="vault-said">${body}${linkAskHtml()}${statusHtml('ask')}</div>`;
}

// A page cannot open a window, so its links wait here for the user's word.
function linkAskHtml() {
  if (!askedLink) return '';
  const label = askedLink.label.length > LINK_LABEL_MAX ? `${askedLink.label.slice(0, LINK_LABEL_MAX - 1)}…` : askedLink.label;
  return `<div class="vault-link-ask" role="group" aria-labelledby="vault-link-text">
    <span id="vault-link-text">Open <strong translate="no" title="${esc(askedLink.href)}">${esc(label)}</strong> from this page?</span>
    ${askedLink.own ? '' : `<label class="vault-link-always"><input type="checkbox" id="vault-link-always"> Always open links to <span translate="no">${esc(askedLink.host)}</span></label>`}
    <span class="vault-link-buttons">
      <button type="button" class="settings-btn-inline" id="vault-link-drop" data-vault-link-drop>Not now</button>
      <button type="button" class="settings-btn-inline vault-primary" id="vault-link-open" data-vault-link-open>Open</button>
    </span>
  </div>`;
}

function layoutNow() {
  if (!layout) {
    let stored = null;
    try { stored = localStorage.getItem(layoutKey(detailSlug)); } catch {}
    layout = vaultLayout(stored);
  }
  return layout;
}

// A drag changes the layout as it goes and stores it once it ends.
function saveLayout(change, store = true) {
  layout = vaultLayout({ ...layoutNow(), ...change });
  if (!store) return;
  try { localStorage.setItem(layoutKey(detailSlug), JSON.stringify(layout)); } catch {}
}

const floatId = what => (what === 'dock' ? 'vault-dock' : 'vault-chat');

// Moves what floats without a render, as a drag goes.
function placeFloat(what, at) {
  const el = $(floatId(what));
  if (!el) return;
  el.style.setProperty('--x', at.x);
  el.style.setProperty('--y', at.y);
  if (what === 'dock') {
    el.classList.toggle('is-left', at.x < 0.5);
    el.classList.toggle('is-up', at.y > 0.5);
  }
}

// What the header held, behind one button that floats over the page: the
// way back to the list, the vault's name, proposals waiting, Orc's chat and
// the cog. It opens toward whichever side has room.
function dockHtml() {
  const vault = detail.vault || {};
  const name = vault.name || vault.slug || detailSlug;
  const pending = Array.isArray(detail.proposals) ? detail.proposals.length : 0;
  const at = layoutNow().dock;
  const building = isBuilding();
  const label = `${name} menu${pending ? `, ${vaultPlural(pending, 'proposal')} waiting` : ''}${building ? ', building' : ''}`;
  const menu = dockOpen ? `<div class="vault-dock-menu" id="vault-dock-menu" role="group" aria-labelledby="vault-dock-name">
      <nav class="vault-crumb" aria-label="Breadcrumb"><a href="#vaults">Vaults</a></nav>
      <div class="vault-dock-head">
        ${doorHtml({ ...vault, pending })}
        <div class="vault-dock-text"><p class="vault-dock-name" id="vault-dock-name">${esc(name)}</p>
          <p class="vault-about${vault.about ? '' : ' is-empty'}">${esc(vault.about || 'No description yet')}</p></div>
      </div>
      <div class="vault-dock-actions">
        ${pending ? `<button type="button" class="vault-tag is-gate vault-waiting-open" id="vault-waiting-open" data-vault-cog="proposals"><span class="vault-pulse" aria-hidden="true"></span>${esc(vaultPlural(pending, 'proposal'))} waiting</button>` : ''}
        ${pageHasBox() ? `<button type="button" class="settings-btn-inline" id="vault-orc-box" data-vault-orc-box aria-pressed="${orcBoxShown}" title="This page has its own box. Orc's chat is here should you need it.">${orcBoxShown ? "Hide Orc's chat" : "Orc's chat"}</button>` : ''}
        <button type="button" class="settings-btn-inline vault-cog" id="vault-cog" data-vault-cog aria-expanded="false" aria-controls="vault-settings-panel">${panelIcon('settings')}<span>Settings</span></button>
      </div>
    </div>` : '';
  return `<div class="vault-float vault-dock${at.x < 0.5 ? ' is-left' : ''}${at.y > 0.5 ? ' is-up' : ''}" id="vault-dock" style="--vault-hue:${vaultHue(vault.slug)};--x:${at.x};--y:${at.y}">
    <button type="button" class="vault-dock-btn${building ? ' is-building' : ''}" id="vault-dock-btn" data-vault-dock data-vault-grip="dock" aria-expanded="${dockOpen}" aria-controls="vault-dock-menu" aria-label="${esc(label)}" title="Vault menu. Drag it, or press the arrow keys, to move it.">${COG_ICON}${pending
    ? `<span class="vault-dock-count" aria-hidden="true">${pending}</span>`
    : building ? '<span class="vault-pulse vault-dock-pulse" aria-hidden="true"></span>' : ''}</button>
    <div class="vault-dock-stack">${menu}${chatShown() ? '' : noticesHtml('dock')}</div>
  </div>`;
}

// Orc's chat floats over every vault's page, so a new vault has one from the
// start: the box, and the conversation when asked for. It moves by its
// handle and shrinks to a button, by that button or a click anywhere on its
// header, as the plan's cards fold, and each vault remembers both. A page that
// holds its own box has it put away until the menu brings it back.
const chatOpen = () => !pageOwnsBox();
const chatShown = () => chatOpen() && !layoutNow().small;

function chatHtml() {
  const { chat, history, small } = layoutNow();
  const building = isBuilding();
  const style = `--x:${chat.x};--y:${chat.y}`;
  if (small) {
    return `<div class="vault-float vault-chat is-small" id="vault-chat" style="${style}">
      <button type="button" class="vault-chat-pill${building ? ' is-building' : ''}" id="vault-chat-grow" data-vault-chat-small="false">${CHAT_ICON}<span>${building ? 'Building…' : 'Chat'}</span>${building ? '<span class="vault-pulse" aria-hidden="true"></span>' : ''}</button>
    </div>`;
  }
  const state = vaultPageState(detail, '', { inOrc: true });
  const turns = history ? `<ol class="vault-chat-turns" id="vault-chat-turns" aria-label="The conversation so far">${state.turns.length
    ? state.turns.map(turn => `<li class="vault-chat-turn">
        <p class="vault-chat-asked">${turn.from ? `<span class="vault-tag">${esc(turn.from)}</span> ` : ''}${esc(turn.asked)}${turnPicturesHtml(turn.attachments)}</p>
        <p class="vault-chat-reply${turn.failed ? ' is-error' : ''}${turn.pending ? ' is-pending' : ''}">${esc(turn.pending ? `${state.activity}…` : turn.reply)}</p>
      </li>`).join('')
    : '<li class="vault-note">Nothing asked yet. What you ask, and what it answers, shows here.</li>'}</ol>` : '';
  return `<section class="vault-float vault-chat${history ? ' has-history' : ''}" id="vault-chat" style="${style}" aria-labelledby="vault-chat-title" data-orc-attach-drop>
    <div class="vault-chat-head">
      <button type="button" class="vault-chat-tool vault-chat-grip" id="vault-chat-grip" data-vault-grip="chat" aria-label="Move the chat" title="Drag, or press the arrow keys, to move the chat">${GRIP_ICON}</button>
      <h3 class="vault-chat-title" id="vault-chat-title">Chat</h3>
      <button type="button" class="vault-chat-tool vault-chat-history" id="vault-chat-history" data-vault-chat-history aria-expanded="${history}">${history ? 'Hide conversation' : 'Show conversation'}</button>
      <button type="button" class="vault-chat-tool" id="vault-chat-shrink" data-vault-chat-small="true" aria-label="Shrink the chat" title="Shrink the chat">${SHRINK_ICON}</button>
    </div>
    ${turns}
    ${noticesHtml('chat')}
    ${askHtml()}
  </section>`;
}

function noticesHtml(where) {
  return `${detailError ? `<p class="vault-status is-error" role="status">${esc(detailError)}</p>` : ''}${saidHtml(where)}${statusHtml('page')}`;
}

function detailHtml() {
  const crumb = '<nav class="vault-crumb" aria-label="Breadcrumb"><a href="#vaults">Vaults</a></nav>';
  if (!detail) {
    const fallback = (listData?.vaults || []).find(item => item.slug === detailSlug);
    return `${crumb}<header class="vault-header"><div><h2 id="vaults-title" tabindex="-1">${esc(fallback?.name || detailSlug)}</h2></div></header>
      <p class="vault-note${detailError ? ' is-error' : ''}" role="status">${esc(detailError || 'Loading vault…')}</p>`;
  }
  const vault = detail.vault || {};
  if (fullPage()) {
    return `<h2 id="vaults-title" class="sr-only" tabindex="-1">${esc(vault.name || vault.slug)}</h2>
      ${dockHtml()}
      ${chatOpen() ? chatHtml() : ''}`;
  }
  const pending = Array.isArray(detail.proposals) ? detail.proposals.length : 0;
  return `${crumb}
    <header class="vault-bar" style="--vault-hue:${vaultHue(vault.slug)}">
      ${doorHtml({ ...vault, pending })}
      <div class="vault-bar-text">
        <h2 id="vaults-title" tabindex="-1">${esc(vault.name || vault.slug)}</h2>
        <p class="vault-about${vault.about ? '' : ' is-empty'}">${esc(vault.about || 'No description yet')}</p>
      </div>
      <div class="vault-bar-actions">
        ${pending ? `<button type="button" class="vault-tag is-gate vault-waiting-open" id="vault-waiting-open" data-vault-cog="proposals"><span class="vault-pulse" aria-hidden="true"></span>${esc(vaultPlural(pending, 'proposal'))} waiting</button>` : ''}
        <button type="button" class="settings-btn-inline vault-cog" id="vault-cog" data-vault-cog aria-expanded="true" aria-controls="vault-settings-panel">${COG_ICON}<span>Back to the page</span></button>
      </div>
    </header>
    ${askHtml()}
    ${noticesHtml('cog')}
    <div class="vault-sections" id="vault-settings-panel">
      ${modelHtml()}
      ${automationsHtml()}
      ${toolsHtml()}
      ${historyHtml()}
      ${devicesHtml()}
      ${proposalsHtml()}
      ${soulHtml()}
      ${notesHtml()}
      ${settingsHtml()}
    </div>`;
}

// ---------- The cog ----------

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
    <div class="vault-panel-head">${panelIcon('automations')}<h3 id="vault-automations-title" tabindex="-1">Automations</h3><p>Ask the page when to run and what to say in a notification.</p></div>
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
    : '<p class="vault-note">Nothing beyond your own Claude\'s permissions. When a build is refused a tool, an Allow button appears under the box.</p>'}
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
      <p class="vault-history-reply${item.outcome === 'completed' ? '' : ' is-error'}">${esc(item.outcome === 'completed' ? item.reply || 'Done.' : buildEndedLine(item))}</p>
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
  return `<section class="vault-panel vault-proposals${pending.length ? ' is-waiting' : ''}" aria-labelledby="vault-proposals-title">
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
      ${noteLoading === note.path ? '<p class="vault-note" role="status">Opening…</p>' : ''}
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

// Keeping the vault the same on the user's other Macs, through their own
// Cloudflare Worker. Its page reaches them too; its automations do not.
function syncHtml() {
  const sync = detail.sync || {};
  const disabled = busy ? 'disabled' : '';
  if (!sync.available) {
    return `<h4 class="vault-subhead" id="vault-sync-title">Your other Macs</h4>
      <p class="vault-note" id="vault-sync-off">To keep this vault the same on your other Macs, set up your Cloudflare Worker first: sign this device in with GitHub in Settings › Account, or connect your own Worker in the same settings.</p>`;
  }
  const line = sync.enabled ? syncLine(sync) : null;
  const large = sync.enabled ? sync.tooLarge || [] : [];
  return `<h4 class="vault-subhead" id="vault-sync-title">Your other Macs</h4>
    <label class="vault-switch"><input type="checkbox" role="switch" id="vault-sync" data-vault-sync aria-describedby="vault-sync-about" ${sync.enabled ? 'checked' : ''} ${disabled}><span>Keep this vault the same on my other Macs</span></label>
    <p class="vault-note" id="vault-sync-about">Through your Cloudflare Worker. Its soul, page brief, notes and page sync, and a Mac signed in to the same Worker gets the vault by itself. Automations, allowed tools and entries waiting stay on each Mac, and deleting the vault here deletes it on all of them.</p>
    ${line ? `<p class="vault-note${line.tone ? ' is-error' : ''}" id="vault-sync-line">${esc(line.text)}</p>` : ''}
    ${large.length ? `<p class="vault-note" id="vault-sync-large">Kept on this device only, as too large to sync or named in a way the Worker refuses: ${large.map(path => `<code translate="no">${esc(path)}</code>`).join(', ')}.</p>` : ''}
    ${!sync.enabled && (sync.remote || syncJoin) ? `<div class="vault-inline vault-sync-join">
      <span class="vault-note">A vault called <code translate="no">${esc(detailSlug)}</code> already syncs from another Mac. Joining merges the two, note by note.</span>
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

function settingsHtml() {
  const vault = detail.vault || {};
  const saving = busy === 'settings';
  return `<section class="vault-panel" aria-labelledby="vault-settings-title">
    <div class="vault-panel-head">${panelIcon('settings')}<h3 id="vault-settings-title">Settings</h3></div>
    <form class="vault-settings" data-vault-rename>
      <label class="vault-field" for="vault-rename">Name</label>
      <div class="vault-inline">
        <input id="vault-rename" name="name" type="text" maxlength="60" autocomplete="off" value="${esc(renameDraft ?? vault.name ?? '')}" required ${saving ? 'disabled' : ''}>
        <button type="submit" class="settings-btn-inline vault-primary" id="vault-rename-save" ${saving ? 'disabled' : ''}>${saving ? 'Saving…' : 'Save name'}</button>
      </div>
    </form>
    <p class="vault-note">Its folder: <code translate="no">${esc(vault.path || '')}</code></p>
    <div class="vault-panel-foot vault-delete-row">
      <span class="vault-note">Deleting moves the vault, its page and its notes to <code translate="no">${esc(TRASH_PATH)}</code>.</span>
      <button type="button" class="settings-btn-inline vault-danger" id="vault-delete-open" data-vault-delete-open ${saving ? 'disabled' : ''}>Delete vault</button>
    </div>
    ${statusHtml('settings')}
  </section>`;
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

// ---------- Building ----------

// Takes a waiting message out of the queue; Edit puts its words back in the
// box, ahead of anything typed there since, and its pictures in the tray.
async function unqueue(id, edit) {
  if (busy || !detailSlug) return;
  const slug = detailSlug;
  busy = 'unqueue';
  render();
  const result = await request(`${vaultUrl(slug)}/unqueue`, { id });
  busy = '';
  if (slug !== detailSlug || !active) return;
  detailRequest++;
  if (result.ok && result.data.vault) {
    const { unqueued, ...next } = result.data;
    detail = next;
    if (edit && unqueued) {
      const typed = draftNow().trim();
      setAskDraft(typed ? `${unqueued.prompt}\n\n${typed}` : unqueued.prompt);
      if (unqueued.attachments?.length) askRestore = unqueued.attachments;
    } else if (unqueued?.attachments?.length) forgetStaged(unqueued.attachments);
    announce(edit ? 'Moved back to the box.' : 'Removed from the queue.');
  } else {
    sectionStatus.ask = { text: result.data.error || 'Could not change the queue. Try again.', tone: 'error' };
    loadDetail(slug);
  }
  keepFocus = 'vault-ask-text';
  render();
  schedulePoll();
}

// Starts a build of `prompt`, from Orc's box or the page's own, or queues it
// while one runs. Returns the error to show, or '' once it is in.
async function startBuild(prompt, attachments = []) {
  const slug = detailSlug;
  busy = 'ask';
  delete sectionStatus.ask;
  render();
  const result = await request(`${vaultUrl(slug)}/build`, { prompt, ...(attachments.length ? { attachments } : {}) });
  busy = '';
  if (slug !== detailSlug || !active) return 'The vault was closed.';
  // A poll that left before this did must not put the older answer back.
  detailRequest++;
  if (result.ok && result.data.vault) {
    const waiting = vaultQueue(detail).length;
    detail = result.data;
    cogOpen = false;
    announce(vaultQueue(detail).length > waiting ? 'Queued. It builds when this one finishes.' : 'Building the page.');
    return '';
  }
  const message = result.data.error || 'Could not start the build. Try again.';
  sectionStatus.ask = { text: message, tone: 'error' };
  announce(message);
  loadDetail(slug);
  return message;
}

async function ask() {
  if (busy || !detailSlug) return;
  const prompt = draftNow().trim();
  const box = $('vault-ask-text');
  if (!prompt) {
    setStatus('ask', attachedTo(box).length ? 'Say what to do with what you attached.' : 'Say what to build first.', 'error');
    boxOrButton()?.focus();
    return;
  }
  // A file still uploading has no reference yet, and would be left behind.
  if (box && window.orcTextareaUploading?.(box)) {
    setStatus('ask', 'Wait for the attachment to finish adding.', 'error');
    return;
  }
  const attachments = attachedTo(box);
  keepFocus = 'vault-ask-text';
  const failed = await startBuild(prompt, attachments);
  if (!failed) {
    setAskDraft('');
    // The build reads them where Orc staged them, so they stay there.
    if (box?.isConnected) clearAttached(box, { forget: false });
  }
  keepFocus = 'vault-ask-text';
  render();
  if (!failed) schedulePoll();
}

async function stopBuild() {
  if (busy || !detailSlug) return;
  const slug = detailSlug;
  busy = 'stop';
  render();
  const result = await request(`${vaultUrl(slug)}/stop`, {});
  busy = '';
  if (slug !== detailSlug || !active) return;
  detailRequest++;
  if (result.ok && result.data.vault) detail = result.data;
  else sectionStatus.ask = { text: result.data.error || 'Could not stop the build. Try again.', tone: 'error' };
  keepFocus = 'vault-ask-text';
  render();
  schedulePoll();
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
  // Allow sits under the box; Remove sits in the cog.
  return mutate(allowed ? 'ask' : 'tools', `${vaultUrl(detailSlug)}/tools`, { tool, allowed }, {
    saved: allowed ? `Allowed ${label}. Ask again and the page can use it.` : `Stopped allowing ${label}.`, apply: taken,
  });
}

const trustsLink = host => vaultTrustsLink(host, detail?.settings?.links);

function openLink(link) {
  window.open(link.href, '_blank', 'noopener,noreferrer');
}

// The page's own script could send this without a click, so a link opens at
// once only for a site the user chose and while a click is fresh; any other
// waits under the box for Open.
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
  announce(`This page asks to open ${link.label}. Press Open under the box to follow it.`);
}

// The page's own window, one frame inside each of the stage's frames.
function pageWindows() {
  return [...document.querySelectorAll('#vault-stage .vault-frame')].map(frame => {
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
    askedLink = { href: new URL(blocked, location.origin).href, label: 'New conversation', own: true };
    render();
    announce('Your browser stopped the new window. Press Open to go to New conversation.');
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
    tellPage(source);
    tellLive(source);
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
  if (asked.stop) {
    if (isBuilding()) stopBuild();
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
  const failed = await startBuild(asked.ask);
  render();
  reply(failed);
  if (!failed) schedulePoll();
}

async function answerLink(open) {
  const link = askedLink;
  const always = $('vault-link-always')?.checked;
  askedLink = null;
  if (!link) return;
  if (open) openLink(link);
  render();
  boxOrButton()?.focus();
  if (open && always) {
    await mutate('ask', `${vaultUrl(detailSlug)}/links`, { host: link.host, allowed: true }, {
      saved: `Links to ${link.host} open from this page without asking.`, apply: taken });
  }
}

function changeAutomation(id, body, saved) {
  return mutate('automations', `${vaultUrl(detailSlug)}/automations/${encodeURIComponent(id)}`, body, { saved, apply: taken });
}

async function runAutomation(id) {
  const done = await changeAutomation(id, { run: true }, 'Started.');
  if (!done) return;
  cogOpen = false;
  render();
  schedulePoll();
  boxOrButton()?.focus();
}

async function undo() {
  const done = await mutate('history', `${vaultUrl(detailSlug)}/undo`, {}, { saved: 'Put the page back as it was.', apply: taken });
  if (done) $('vault-history-title')?.focus();
}

function openCog(section) {
  cogOpen = section ? true : !cogOpen;
  dockOpen = false;
  render();
  if (cogOpen && section) $(`vault-${section}-title`)?.focus();
  else ($('vault-cog') || $('vault-dock-btn'))?.focus();
  if (cogOpen) $('vaults-view').scrollTop = 0;
}

function useStarter(id) {
  const template = (listData?.templates || []).find(item => item.id === id);
  if (!template?.starter) return;
  setAskDraft(template.starter);
  keepFocus = 'vault-ask-text';
  render();
  const box = $('vault-ask-text');
  box?.focus();
  box?.setSelectionRange(box.value.length, box.value.length);
}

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

async function rename(form) {
  const name = String(new FormData(form).get('name') || '').trim();
  if (!name) {
    setStatus('settings', 'A vault needs a name.', 'error');
    return;
  }
  await mutate('settings', vaultUrl(detailSlug), { name }, {
    saved: 'Name saved.',
    apply: (result, failed) => {
      if (failed) return false;
      detail = result.data;
      renameDraft = null;
      if (listData) listData = { ...listData, vaults: (listData.vaults || []).map(item => (item.slug === detail.vault.slug ? detail.vault : item)) };
      return null;
    },
  });
}

function openDeleteDialog() {
  const dialog = $('vault-delete-dialog');
  if (!dialog || !detail) return;
  const name = detail.vault?.name || detailSlug;
  $('vault-delete-title').textContent = `Delete ${name}?`;
  $('vault-delete-text').innerHTML = `${esc(name)}, its page and its notes move to <code translate="no">${esc(TRASH_PATH)}</code>, where you can fetch them back. Its automations stop, and agents stop reading it.`;
  const status = $('vault-delete-status');
  status.textContent = '';
  status.className = 'vault-status';
  $('vault-delete-confirm').disabled = false;
  dialog.showModal();
  dialog.querySelector('[data-vault-delete-cancel]')?.focus();
}

async function deleteVault() {
  const slug = detailSlug;
  const name = detail?.vault?.name || slug;
  const status = $('vault-delete-status');
  const submit = $('vault-delete-confirm');
  submit.disabled = true;
  status.className = 'vault-status';
  status.textContent = 'Deleting…';
  const result = await request(`${vaultUrl(slug)}/delete`, { confirm: true });
  submit.disabled = false;
  if (!result.ok) {
    status.textContent = result.data.error || 'Could not delete the vault. Try again.';
    status.classList.add('is-error');
    announce(status.textContent);
    return;
  }
  $('vault-delete-dialog')?.close();
  if (listData && Array.isArray(result.data.vaults)) listData = { ...listData, vaults: result.data.vaults };
  sectionStatus.list = { text: `Moved ${name} to ${TRASH_PATH}.`, tone: 'ok' };
  announce(`Moved ${name} to the trash.`);
  location.hash = 'vaults';
}

// ---------- Events ----------

// The pressed control goes with the render, so focus moves on by hand.
function setChatSmall(small) {
  saveLayout({ small });
  render();
  $(small ? 'vault-chat-grow' : 'vault-ask-text')?.focus();
}

function boardClick(target) {
  if (!target || target.disabled || detailSlug) return false;
  if (target.dataset.vaultLayout) chooseLayout(target.dataset.vaultLayout);
  else if (target.matches('[data-vault-arrange]')) toggleArrange();
  else if (target.matches('[data-vault-manager-toggle]')) toggleManager(!managerOpen);
  else if (target.matches('[data-vault-manager-close]')) toggleManager(false);
  else if (target.dataset.vaultWAsk) widgetAsk(target.dataset.vaultWAsk);
  else if (target.dataset.vaultWDecide) widgetDecide(target);
  else if (target.dataset.vaultWHide) hideWidget(target.dataset.vaultWHide);
  else if (target.dataset.vaultWShow) showWidget(target.dataset.vaultWShow);
  else if (target.dataset.vaultWCompose) widgetCompose(target);
  else if (target.dataset.vaultMgrAsk) managerSend(target.dataset.vaultMgrAsk);
  else if (target.matches('[data-vault-mgr-undo]')) managerUndo();
  else return target.matches('[data-vault-w-grip]');
  return true;
}

function onClick(event) {
  if (cardDropped && event.target.closest('.vault-cards')) {
    event.preventDefault();
    cardDropped = false;
    return;
  }
  if (widgetDropped && event.target.closest('.vault-w')) {
    event.preventDefault();
    widgetDropped = false;
    return;
  }
  if (boardClick(event.target.closest('button'))) return;
  const head = event.target.closest('.vault-chat-head');
  if (head && !dragged && !event.target.closest('button, a') && !selectingTextIn(head)) {
    setChatSmall(true);
    return;
  }
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  if (target.dataset.vaultNew !== undefined) openNewDialog(target.dataset.vaultNew || undefined);
  else if (target.matches('[data-vault-empty-spin]')) {
    emptyDemo.dialTurns += 1;
    emptyDemo.ideaIndex = (emptyDemo.ideaIndex + 1) % EMPTY_IDEAS.length;
    emptyDemo.ideaText = EMPTY_IDEAS[emptyDemo.ideaIndex];
    const dialImg = document.querySelector('#vault-empty-dial img');
    if (dialImg) dialImg.style.transform = `scale(1.13) rotate(${emptyDemo.dialTurns * 144}deg)`;
    const ideaInput = $('vault-idea-prompt');
    if (ideaInput) ideaInput.value = emptyDemo.ideaText;
    lastHtml = listHtml();
    patchRegions($('vaults-body'), lastHtml, false);
    announce(`Idea: ${emptyDemo.ideaText}`);
  } else if (target.matches('[data-vault-demo-proposal]')) {
    emptyDemo.proposal = target.dataset.vaultDemoProposal;
    keepFocus = 'vault-demo-reset';
    announce(emptyDemo.proposal === 'approved' ? 'Sample proposal approved.' : 'Sample proposal declined.');
    render();
  } else if (target.matches('[data-vault-demo-prep]')) {
    emptyDemo.prepOpen = !emptyDemo.prepOpen;
    keepFocus = 'vault-demo-prep';
    announce(emptyDemo.prepOpen ? 'Showing sample talking points.' : 'Sample talking points hidden.');
    render();
  } else if (target.matches('[data-vault-demo-reset]')) {
    emptyDemo = freshEmptyDemo();
    keepFocus = 'vault-demo-reset';
    announce('Demo reset.');
    render();
  }
  else if (target.dataset.vaultAttach) target.parentElement.querySelector(`[data-vault-file="${target.dataset.vaultAttach}"]`)?.click();
  else if (target.dataset.vaultPicture) openPicture(target.dataset.vaultPicture);
  else if (target.dataset.vaultCog !== undefined) openCog(target.dataset.vaultCog);
  else if (dragged && target.dataset.vaultGrip) dragged = false;
  else if (target.matches('[data-vault-dock]')) {
    dockOpen = !dockOpen;
    keepFocus = 'vault-dock-btn';
    render();
  } else if (target.matches('[data-vault-chat-history]')) {
    saveLayout({ history: !layoutNow().history });
    keepFocus = 'vault-chat-history';
    render();
  } else if (target.dataset.vaultChatSmall) setChatSmall(target.dataset.vaultChatSmall === 'true');
  else if (target.matches('[data-vault-stop]')) stopBuild();
  else if (target.dataset.vaultQueuedEdit) unqueue(target.dataset.vaultQueuedEdit, true);
  else if (target.dataset.vaultQueuedRemove) unqueue(target.dataset.vaultQueuedRemove, false);
  else if (target.matches('[data-vault-sync-join]')) setSync(true, true);
  else if (target.matches('[data-vault-orc-box]')) {
    orcBoxShown = !orcBoxShown;
    dockOpen = false;
    if (orcBoxShown) saveLayout({ small: false });
    render();
    $(orcBoxShown ? 'vault-ask-text' : 'vault-dock-btn')?.focus();
  }
  else if (target.matches('[data-vault-said-away]')) {
    saidAway = detail?.build?.endedAt || '';
    render();
    boxOrButton()?.focus();
  }
  else if (target.dataset.vaultAllow) allowTool(target.dataset.vaultAllow, true);
  else if (target.dataset.vaultToolRemove) allowTool(target.dataset.vaultToolRemove, false);
  else if (target.matches('[data-vault-link-open]')) answerLink(true);
  else if (target.matches('[data-vault-link-drop]')) answerLink(false);
  else if (target.dataset.vaultLinkRemove) {
    const host = target.dataset.vaultLinkRemove;
    mutate('tools', `${vaultUrl(detailSlug)}/links`, { host, allowed: false }, { saved: `Links to ${host} ask first again.`, apply: taken });
  }
  else if (target.dataset.vaultAutomationRun) runAutomation(target.dataset.vaultAutomationRun);
  else if (target.dataset.vaultAutomationDelete) changeAutomation(target.dataset.vaultAutomationDelete, { delete: true }, 'Automation deleted.');
  else if (target.matches('[data-vault-undo]')) undo();
  else if (target.dataset.vaultStarter) useStarter(target.dataset.vaultStarter);
  else if (target.matches('[data-vault-new-cancel]')) {
    $('vault-new-dialog')?.close();
    $('vault-new-open')?.focus();
  } else if (target.matches('[data-vault-soul-toggle]')) {
    soulEditing = !soulEditing;
    render();
    (soulEditing ? $('vault-soul') : $('vault-soul-toggle'))?.focus();
  } else if (target.matches('[data-vault-save-soul]')) saveSoul();
  else if (target.dataset.vaultReload === 'soul') reloadSoul();
  else if (target.dataset.vaultReload === 'note') reloadNote();
  else if (target.dataset.vaultNote !== undefined) openNoteAt(target.dataset.vaultNote);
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
  else if (target.dataset.vaultDecide) decide(target);
  else if (target.matches('[data-vault-delete-open]')) openDeleteDialog();
  else if (target.matches('[data-vault-delete-cancel]')) {
    $('vault-delete-dialog')?.close();
    $('vault-delete-open')?.focus();
  }
}

function onInput(event) {
  const target = event.target;
  if (target.id === 'vault-ask-text') {
    setAskDraft(target.value);
    growAsk();
  } else if (target.id === 'vault-manager-text') {
    managerDraft = target.value;
  } else if (target.id === 'vault-idea-prompt') {
    emptyDemo.ideaText = target.value;
  } else if (target.id === 'vault-demo-win-input') {
    emptyDemo.winDraft = target.value;
  } else if (target.classList?.contains('vault-w-input')) {
    const key = target.closest('[data-vault-w-form]')?.dataset.vaultWForm;
    if (key) widgetDrafts.set(key, target.value);
  } else if (target.id === 'vault-new-prompt') {
    newPromptTouched = target.value.trim() !== '';
    syncNewSubmit();
  } else if (target.id === 'vault-soul') {
    if (soulDraft === null) soulBase = detail?.soul?.mtime ?? null;
    soulDraft = target.value;
    updateCount('vault-soul-count', 'vault-soul-save', target.value, VAULT_SOUL_LIMIT);
  } else if (target.id === 'vault-note-text') {
    noteDraft = target.value;
    updateCount('vault-note-count', 'vault-note-save', target.value, VAULT_NOTE_LIMIT);
  } else if (target.id === 'vault-new-note-path') {
    newNoteDraft = target.value;
  } else if (target.id === 'vault-rename') {
    renameDraft = target.value;
  } else if (target.id === 'vault-new-name') {
    nameTouched = target.value.trim() !== '';
  }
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

function onChange(event) {
  const target = event.target;
  if (target.dataset?.vaultFile) {
    const box = $(target.dataset.vaultFile);
    const files = [...(target.files || [])];
    target.value = '';
    if (box && files.length) attachTo(box, files);
    box?.focus({ preventScroll: true });
  } else if (target.dataset?.vaultTrayPick) {
    trayPicks.set(target.dataset.vaultTrayPick, target.value);
    keepFocus = target.id;
    render();
  } else if (target.name === 'template' && target.closest('#vault-new-dialog')) pickTemplate(target.value);
  else if (target.id === 'vault-model') chooseModel(target);
  else if (target.id === 'vault-new-model') pickNewModel(target);
  else if (target.id === 'vault-effort') saveSettings({ effort: target.value }, 'model', 'Effort saved.');
  else if (target.id === 'vault-account') saveSettings({ account: target.value }, 'model', 'Login saved.');
  else if (target.dataset?.vaultNotify) changeAutomation(target.dataset.vaultNotify, { notify: target.checked }, target.checked ? 'Notifications on.' : 'Notifications off.');
  else if (target.dataset?.vaultAutomationOn) changeAutomation(target.dataset.vaultAutomationOn, { enabled: target.checked }, target.checked ? 'Automation on.' : 'Automation off.');
  else if (target.matches?.('[data-vault-sync]')) setSync(target.checked);
  else if (target.matches?.('[data-vault-calendar]')) saveSettings({ calendar: target.checked }, 'automations', target.checked ? 'Builds now get your meetings.' : 'Builds no longer get your meetings.');
}

// On the board: arrow keys pick a layout; on a focused grip Alt and an arrow
// moves a widget and Alt, Shift and an arrow resizes it; Return sends to the
// manager. Returns whether the key was the board's.
// Lets go of whatever is held mid-drag, putting it back where it was.
function dropHolds() {
  if (widgetDrag) endWidgetDrag(false);
  if (widgetResize) endResize(false);
  if (cardDrag) endCardDrag(false);
}

function boardKeydown(event) {
  const target = event.target;
  if (detailSlug || !target?.matches) return false;
  // Escape lets go of a drag first, then ends Arrange.
  if (event.key === 'Escape' && (widgetDrag || widgetResize || cardDrag)) {
    event.preventDefault();
    dropHolds();
    return true;
  }
  if (event.key === 'Escape' && arranging && !target.matches('input, textarea')) {
    event.preventDefault();
    toggleArrange();
    return true;
  }
  if (target.matches('[data-vault-layout]') && !event.altKey && !event.metaKey && !event.ctrlKey) {
    const index = LAYOUTS.findIndex(item => item.id === target.dataset.vaultLayout);
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? LAYOUTS.length - 1 : step ? (index + step + LAYOUTS.length) % LAYOUTS.length : -1;
    if (next < 0) return false;
    event.preventDefault();
    chooseLayout(LAYOUTS[next].id, true);
    return true;
  }
  if (target.matches('[data-vault-w-grip]') && event.altKey && !event.metaKey && !event.ctrlKey) {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!by) return false;
    event.preventDefault();
    const item = target.closest('.vault-w');
    if (event.shiftKey) {
      if (!item.closest('.vault-w-col')) resizeWidgetBy(item, by);
    } else moveWidgetBy(item, by);
    return true;
  }
  if (target.matches('textarea#vault-idea-prompt') && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    target.form.requestSubmit();
    return true;
  }
  if (target.id === 'vault-manager-text' && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    managerSend(managerDraft, true);
    return true;
  }
  return false;
}

// Return builds, as in a chat box; Shift+Return adds a line. Escape shuts
// the menu, and the arrow keys move the menu button or the chat by its handle.
function onKeydown(event) {
  if (event.key === 'Escape' && dockOpen) {
    event.preventDefault();
    closeDock(true);
    return;
  }
  if (boardKeydown(event)) return;
  if (event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey && event.target.matches?.('.vault-cards .vault-card')) {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    moveCardBy(event.target.parentElement, by);
    return;
  }
  const what = event.target.dataset?.vaultGrip;
  if (what && !event.altKey && !event.metaKey && !event.ctrlKey) {
    const next = vaultPlaceNudge(layoutNow()[what], event.key, VAULT_PLACE_HOMES[what]);
    if (!next) return;
    event.preventDefault();
    saveLayout({ [what]: next });
    render();
    return;
  }
  if (event.target.id !== 'vault-ask-text' || event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  ask();
}

function onSubmit(event) {
  const form = event.target;
  if (form.matches('[data-vault-create]')) {
    event.preventDefault();
    createVault(form);
  } else if (form.matches('[data-vault-empty-build]')) {
    event.preventDefault();
    const text = String($('vault-idea-prompt')?.value ?? emptyDemo.ideaText ?? '').trim();
    emptyDemo.ideaText = text;
    openNewDialog('blank', text);
  } else if (form.matches('[data-vault-demo-win]')) {
    event.preventDefault();
    const text = String($('vault-demo-win-input')?.value ?? emptyDemo.winDraft ?? '').trim();
    if (!text) {
      emptyDemo.winSaid = { text: 'Type a win to try logging it.', tone: 'error' };
      keepFocus = 'vault-demo-win-input';
      render();
      return;
    }
    emptyDemo.week[4] = (emptyDemo.week[4] || 0) + 1;
    emptyDemo.winDraft = '';
    emptyDemo.winSaid = { text: `Logged “${text}” to sample good-things.md.`, tone: 'ok' };
    keepFocus = 'vault-demo-win-input';
    announce(emptyDemo.winSaid.text);
    render();
  } else if (form.matches('[data-vault-w-write]')) {
    event.preventDefault();
    widgetWrite(form);
  } else if (form.matches('[data-vault-w-form]')) {
    event.preventDefault();
    widgetAsk(form.dataset.vaultWForm, form.querySelector('.vault-w-input')?.value || '');
  } else if (form.matches('[data-vault-manager-form]')) {
    event.preventDefault();
    managerSend(managerDraft, true);
  } else if (form.matches('[data-vault-ask]')) {
    event.preventDefault();
    ask();
  } else if (form.matches('[data-vault-delete]')) {
    event.preventDefault();
    deleteVault();
  } else if (form.matches('[data-vault-new-note]')) {
    event.preventDefault();
    createNote(form);
  } else if (form.matches('[data-vault-rename]')) {
    event.preventDefault();
    rename(form);
  }
}

// Shut without a render: a click outside the menu shuts it as it presses, and
// a render then would replace what is being pressed, losing the click.
function closeDock(focus) {
  if (!dockOpen) return;
  dockOpen = false;
  $('vault-dock-menu')?.remove();
  $('vault-dock-btn')?.setAttribute('aria-expanded', 'false');
  fitDockStack();
  if (focus) $('vault-dock-btn')?.focus();
}

// Where the ask box is, or the button nearest to it when it is put away.
function boxOrButton() {
  return $('vault-ask-text') || $('vault-chat-grow') || $('vault-dock-btn');
}

// A render replaces the conversation. It opens at its newest turn and follows
// new ones, but a reader scrolled back keeps their place while a build polls.
function turnsPlace() {
  const list = $('vault-chat-turns');
  if (!list) return null;
  return { top: list.scrollTop, count: list.children.length, atEnd: list.scrollHeight - list.scrollTop - list.clientHeight < 8 };
}

function keepTurnsPlace(was) {
  const list = $('vault-chat-turns');
  if (!list) return;
  list.scrollTop = !was || was.atEnd || was.count !== list.children.length ? list.scrollHeight : was.top;
}

// The menu and what Orc says beside the button open toward the side with more
// room, but a button partway across a narrow screen leaves too little either
// way, so they slide back inside it.
function fitDockStack() {
  const stack = document.querySelector('#vault-dock .vault-dock-stack');
  const room = $('vaults-body')?.getBoundingClientRect();
  if (!stack || !room) return;
  stack.style.translate = '';
  const box = stack.getBoundingClientRect();
  if (!box.width) return;
  const shift = box.left < room.left + FLOAT_MARGIN ? room.left + FLOAT_MARGIN - box.left
    : box.right > room.right - FLOAT_MARGIN ? room.right - FLOAT_MARGIN - box.right : 0;
  if (shift) stack.style.translate = `${Math.round(shift)}px 0`;
}

// The menu button, or the chat by its handle, follows the pointer once it
// has moved a few pixels; until then the press is a click. The page's frame
// would swallow the pointer, so it is switched off while either is held.
function onPointerdown(event) {
  const handle = arranging && !detailSlug && event.target.closest?.('[data-vault-w-grip], .vault-w-size');
  if (handle) {
    const item = handle.closest('.vault-w');
    if (handle.matches('[data-vault-w-grip]')) widgetPointerdown(event, item);
    else if (!item.closest('.vault-w-col')) resizePointerdown(event, item);
    return;
  }
  const card = event.target.closest?.('.vault-cards .vault-card');
  if (card) {
    cardPointerdown(event, card);
    return;
  }
  const grip = event.target.closest?.('[data-vault-grip]');
  const el = grip && $(floatId(grip.dataset.vaultGrip));
  if (!el || event.button !== 0) return;
  const rect = el.getBoundingClientRect();
  drag = { what: grip.dataset.vaultGrip, x: event.clientX, y: event.clientY, moved: false,
    box: { width: rect.width, height: rect.height, grabX: event.clientX - rect.left, grabY: event.clientY - rect.top } };
  $('vaults-view')?.classList.add('is-float-held');
  try { grip.setPointerCapture(event.pointerId); } catch {}
}

function onPointermove(event) {
  if (cardDrag) cardPointermove(event);
  if (widgetDrag) widgetPointermove(event);
  if (widgetResize) resizePointermove(event);
  if (!drag) return;
  // Released outside the window, the press sent no pointerup.
  if (!event.buttons) {
    onPointerup();
    return;
  }
  if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_PX) return;
  const room = $('vaults-body')?.getBoundingClientRect();
  if (!room) return;
  if (!drag.moved) {
    drag.moved = true;
    $('vaults-view')?.classList.add('is-float-dragging');
  }
  event.preventDefault();
  const at = vaultPlaceFromPoint(event, room, drag.box, FLOAT_MARGIN, VAULT_PLACE_HOMES[drag.what]);
  saveLayout({ [drag.what]: at }, false);
  placeFloat(drag.what, at);
  if (drag.what === 'dock') fitDockStack();
}

function onPointerup(event) {
  if (cardDrag && event?.pointerId === cardDrag.pointer) endCardDrag(event.type === 'pointerup');
  if (widgetDrag && event?.pointerId === widgetDrag.pointer) endWidgetDrag(event.type === 'pointerup');
  if (widgetResize && event?.pointerId === widgetResize.pointer) endResize(event.type === 'pointerup');
  const ended = drag;
  drag = null;
  $('vaults-view')?.classList.remove('is-float-held', 'is-float-dragging');
  if (!ended?.moved) return;
  dragged = true;
  // A drag that ends off what was dragged has no click to swallow.
  setTimeout(() => { dragged = false; }, 0);
  saveLayout({});
  render();
}

// A click outside the menu, or into the page's frame, shuts it.
function onOutside(event) {
  if (dockOpen && !$('vault-dock')?.contains(event.target)) closeDock(false);
}

function wire(view) {
  if (wired) return;
  wired = true;
  view.addEventListener('click', onClick);
  view.addEventListener('input', onInput);
  view.addEventListener('change', onChange);
  view.addEventListener('submit', onSubmit);
  view.addEventListener('keydown', onKeydown);
  view.addEventListener('pointerdown', onPointerdown);
  view.addEventListener('pointerover', onPointerover);
  view.addEventListener('focusin', onPointerover);
  view.addEventListener('paste', onAttachCapture, true);
  view.addEventListener('drop', onAttachCapture, true);
  // A Prep sent from a widget starts its run: the list then shows it working.
  window.addEventListener('orc:meeting-prep', ({ detail }) => { if (active && detail?.runId) loadList(); });
}

export function showVaults(hash = '#vaults') {
  ensureVaultPickers();
  let path = String(hash || 'vaults').replace(/^#/, '') || 'vaults';
  // A proposal alert links to #vaults/<slug>/proposals: open its Settings there.
  const proposals = /^vaults\/[^/]+\/proposals$/.test(path);
  if (proposals) {
    path = path.slice(0, -'/proposals'.length);
    history.replaceState(history.state, '', '#' + path);
  }
  const view = $('vaults-view');
  if (!view) return;
  wire(view);
  view.hidden = false;
  const changed = viewHash !== path;
  active = true;
  viewHash = path;
  let slug = '';
  if (path.startsWith('vaults/')) {
    try { slug = decodeURIComponent(path.slice('vaults/'.length)); } catch { slug = path.slice('vaults/'.length); }
  }
  if (slug !== detailSlug) {
    const kept = detail?.vault?.slug === slug ? detail : null;
    resetDetailState();
    detailSlug = slug;
    detail = kept;
  }
  if (proposals) cogOpen = true;
  if (changed) lastHtml = null;
  render();
  if (changed) {
    // Arriving plays the entrance once; saves and refetches after it do not.
    const body = $('vaults-body');
    body?.classList.add('vault-entering');
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => body?.classList.remove('vault-entering'), ENTER_MS);
    $('vaults-title')?.focus({ preventScroll: true });
  }
  if (slug) loadDetail(slug);
  loadList();
  if (newDialogPending && listData && !slug) {
    const template = newDialogPending.template;
    newDialogPending = null;
    openNewDialog(template);
  }
}

export function hideVaults() {
  dropHolds();
  active = false;
  arranging = false;
  viewHash = '';
  listRequest++;
  detailRequest++;
  clearTimeout(pollTimer);
  clearTimeout(frameTimer);
  // A hidden page would go on running its scripts.
  const stage = $('vault-stage');
  if (stage) {
    stage.replaceChildren();
    delete stage.dataset.key;
  }
  $('vault-new-dialog')?.close?.();
  $('vault-delete-dialog')?.close?.();
  const view = $('vaults-view');
  if (view) view.hidden = true;
}

const isVaultHash = hash => hash === '#vaults' || hash.startsWith('#vaults/');

export async function activate({ signal, base, commands, view: registerView }) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'vaults.css';
  style.dataset.vaultsStyle = '';
  await new Promise(resolve => {
    style.addEventListener('load', resolve, { once: true });
    style.addEventListener('error', resolve, { once: true });
    signal.addEventListener('abort', resolve, { once: true });
    document.head.append(style);
  });
  if (signal.aborted) {
    style.remove();
    return () => {};
  }
  pluginSignal = signal;
  pluginBase = base;

  const section = document.createElement('section');
  section.id = 'vaults-view';
  section.setAttribute('aria-labelledby', 'vaults-title');
  section.hidden = true;
  if ($('servers-view')) $('servers-view').after(section);
  else $('settings-view').before(section);

  const button = document.createElement('orc-icon-button');
  button.id = 'vaults-btn';
  button.setAttribute('href', '#vaults');
  button.setAttribute('label', 'Vaults');
  button.setAttribute('size', 'compact');
  button.innerHTML = SIDEBAR_ICON;
  const anchor = $('calendar-btn') || $('evals-btn') || $('stats-btn');
  if (anchor) anchor.after(button);
  else $('sidebar-footer')?.append(button);

  commands(() => [
    { label: 'Open vaults', sub: 'Pages you build by describing them', action: () => { location.hash = 'vaults'; } },
    {
      label: 'New vault',
      sub: 'Build a page for your goals, your wins, your next meeting or anything else',
      action: () => {
        if (active && !detailSlug) {
          openNewDialog();
          return;
        }
        newDialogPending = { template: undefined };
        location.hash = 'vaults';
      },
    },
  ]);

  registerView({ hash: 'vaults', subroutes: true, show: showVaults, hide: hideVaults });

  // Runs can take space from the idea without resizing the window. Leave
  // 370px for the dial, buttons and padding, plus the longest idea at 16px
  // on touch screens or 13.5px with a mouse.
  const boardSize = new ResizeObserver(([{ contentRect }]) => {
    if (!contentRect.width) return;
    const narrow = contentRect.width < (touch.matches ? 920 : 840);
    if (narrow === narrowBoard) return;
    narrowBoard = narrow;
    if ($('vault-idea-prompt')) render();
  });
  boardSize.observe(section);
  signal.addEventListener('abort', () => boardSize.disconnect(), { once: true });
  window.visualViewport?.addEventListener('resize', fitNewDialog, { signal });
  window.visualViewport?.addEventListener('scroll', fitNewDialog, { signal });
  // Focus can arrive before the keyboard shrinks the view. Scroll the board
  // or the form locally, without panning the whole document in WebKit.
  const revealField = new ResizeObserver(() => {
    const field = document.activeElement;
    if (!section.contains(field)) return;
    const scroller = field.closest('.vault-new-fields, #vaults-view');
    const room = scroller.getBoundingClientRect();
    const row = field.closest('.vault-dial-row, .vault-field').getBoundingClientRect();
    const box = row.height + 16 <= room.height ? row : field.getBoundingClientRect();
    if (box.top < room.top + 8) scroller.scrollTop += box.top - room.top - 8;
    else if (box.bottom > room.bottom - 8) scroller.scrollTop += box.bottom - room.bottom + 8;
  });
  section.addEventListener('focusin', ({ target }) => {
    if (!(phone.matches || touch.matches) || !target.matches('#vault-idea-prompt, #vault-new-name, #vault-new-prompt')) return;
    revealField.observe(target.closest('.vault-new-fields, #vaults-view'));
    revealField.observe(target);
  });
  section.addEventListener('focusout', () => revealField.disconnect());
  signal.addEventListener('abort', () => revealField.disconnect(), { once: true });
  document.addEventListener('visibilitychange', () => {
    if (!active || document.hidden) return;
    if (detailSlug) loadDetail(detailSlug);
    else loadList();
  }, { signal });
  window.addEventListener('message', onPageMessage, { signal });
  const stopLive = [
    onLiveEvent('vault-live', event => { if (active && detailSlug && event.slug === detailSlug) readLive(); }),
    // What was sent while the stream was down is gone, so ask once it is back.
    onLiveEvent('state', ({ reopened }) => { if (reopened && active && detailSlug) readLive(); }),
  ];
  signal.addEventListener('abort', () => stopLive.forEach(off => off()), { once: true });
  window.addEventListener('orc-model-places-updated', () => { if (active) (detailSlug ? loadDetail(detailSlug) : loadList()); }, { signal });
  window.addEventListener('pointermove', onPointermove, { signal });
  window.addEventListener('pointerup', onPointerup, { signal });
  window.addEventListener('pointercancel', onPointerup, { signal });
  // Once a held card is lifted on a touch screen, the finger moves it, not the page.
  window.addEventListener('touchmove', event => { if (cardDrag?.lifted || widgetDrag?.lifted || widgetResize?.moved) event.preventDefault(); }, { passive: false, signal });
  window.addEventListener('contextmenu', event => { if (cardDrag?.touch) event.preventDefault(); }, { signal });
  document.addEventListener('pointerdown', onOutside, { capture: true, signal });
  window.addEventListener('blur', () => {
    dropHolds();
    if (document.activeElement?.classList?.contains('vault-frame')) closeDock(false);
  }, { signal });
  const orcInput = () => { orcInputAt = performance.now(); };
  document.addEventListener('pointerdown', orcInput, { capture: true, signal });
  document.addEventListener('keydown', orcInput, { capture: true, signal });
  window.addEventListener('pagehide', hideVaults, { signal });
  window.addEventListener('pageshow', event => {
    if (event.persisted && isVaultHash(location.hash)) showVaults(location.hash);
  }, { signal });
  // Orc's mode switching, by choice or with the system's: the page on show is
  // told, and the list's stills load again in the new mode.
  const modeWatch = new MutationObserver(() => { if (active) render(); });
  modeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  signal.addEventListener('abort', () => modeWatch.disconnect(), { once: true });

  return () => {
    hideVaults();
    section.remove();
    button.remove();
    style.remove();
    wired = false;
    pluginSignal = null;
    listData = null;
    listError = '';
    detailSlug = '';
    busy = '';
    keepFocus = '';
    newDialogPending = null;
    lastHtml = null;
    clearTimeout(enterTimer);
    clearTimeout(freshTimer);
    clearTimeout(pollTimer);
    clearTimeout(frameTimer);
    freshNote = '';
    forgetRegions();
    managerAsking = '';
    widgetDrafts.clear();
    widgetSaid.clear();
    widgetBusy.clear();
    resetDetailState();
    if (isVaultHash(location.hash)) location.hash = 'new';
  };
}
