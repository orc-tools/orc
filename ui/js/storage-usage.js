// Settings' "Space Orc uses" list and the notification when Orc's own folder
// (~/.orc) passes the limit set beside it. serve.py measures in the
// background once a day and when Settings opens (ui/orc_storage.py); this
// page only reads what was measured, so nothing here slows a page load.

import { $, afterFirstPaint, esc, toast } from './core.js';
import { revealInFinder } from './finder.js';
import { prefillNewConversation } from './panel-navigation.js';

const DEFAULT_GB = 40;
const LIMIT_CHOICES = [20, 40, 80, 160];
const GB = 1e9;
// The first look waits for the page to settle; then twice an hour, which
// sees a daily measure soon enough.
const FIRST_CHECK_MS = 8000;
const CHECK_EVERY_MS = 30 * 60 * 1000;

// New conversation's project value for "No project": these folders are Orc's
// own, not a repository's.
const NO_PROJECT = '';

const showLabel = () => (window.ORC_INSTANCE?.windows ? 'Show in Explorer' : 'Show in Finder');

// Decimal units, as Finder counts.
export function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes === 0) return '0 B';
  if (bytes >= GB) return `${(bytes / GB).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

const gbLabel = bytes => `${Math.round(bytes / GB)} GB`;

// ui.storageWarnGb: missing means 40, false means never. A hand-edited number
// outside the list keeps its own option, so saving another setting never
// rewrites it.
function limitValue(gb) {
  if (gb === false) return 'never';
  return Number.isInteger(gb) && gb > 0 ? String(gb) : String(DEFAULT_GB);
}

export function storageLimitOptionsHtml(gb) {
  const chosen = limitValue(gb);
  const counts = [...LIMIT_CHOICES];
  if (Number.isInteger(gb) && gb > 0 && !counts.includes(gb)) counts.push(gb);
  const options = [...counts.sort((a, b) => a - b).map(n => [String(n), `${n} GB${n === DEFAULT_GB ? ' (default)' : ''}`]),
    ['never', 'Never warn']];
  return options.map(([value, label]) =>
    `<option value="${value}" ${chosen === value ? 'selected' : ''}>${label}</option>`).join('');
}

// What Settings saves for the select's value.
export function writeStorageLimit(cfg, value) {
  const gb = Number(value);
  if (value === 'never') cfg.ui.storageWarnGb = false;
  else if (Number.isInteger(gb) && gb > 0 && gb !== DEFAULT_GB) cfg.ui.storageWarnGb = gb;
  else delete cfg.ui.storageWarnGb;
}

function limitBytesFromSelect(fallback) {
  const value = $('set-storage-limit')?.value;
  if (value === 'never') return null;
  const gb = Number(value);
  return Number.isInteger(gb) && gb > 0 ? gb * GB : fallback;
}

function totalHtml(usage, limitBytes) {
  if (!Number.isFinite(usage.totalBytes)) return '<span class="storage-usage-total">Measuring…</span>';
  const total = formatSize(usage.totalBytes);
  if (!limitBytes) return `<span class="storage-usage-total">${total}</span>`;
  const over = usage.totalBytes > limitBytes;
  return `<span class="storage-usage-total"${over ? ' data-over' : ''}>${total}, ${over ? 'over' : 'under'} your ${gbLabel(limitBytes)} limit</span>`;
}

function cleanHtml(folder, usage) {
  const old = usage.oldVersions;
  if (folder.id !== 'runtime' || !old?.count || window.ORC_INSTANCE?.windows) return '';
  return `<orc-button variant="ghost" size="compact" data-storage-clean>Clean up ${formatSize(old.bytes)}</orc-button>`;
}

// The folder as the user knows it: ~/.orc/runs rather than the full home path.
// The Everything else row's path is Orc's folder itself.
function shortPath(path, orcHome) {
  const home = String(orcHome || '').replace(/[\\/]\.orc$/, '');
  return home && path.startsWith(home) && path !== home ? `~${path.slice(home.length)}` : path;
}

const OPTIMIZE_TAIL = 'Leave alone anything the running Orc or an open run still needs, and ask me before deleting anything.';

// Optimize's draft for one row of the list: what to look at, how big it is,
// and what to keep. Nothing starts until the user presses Start.
export function optimizePrompt(folder, usage) {
  const folders = usage.folders || [];
  const orcHome = folders.find(row => !row.id)?.path
    || (folders[0]?.path || '').replace(/[\\/][^\\/]+$/, '');
  const where = shortPath(folder.path, orcHome);
  const size = formatSize(folder.bytes);
  const ask = {
    runs: `Clean up my Orc runs folder (${where}, ${size}). Find which runs and files take the most space and suggest what to archive or delete.`,
    runtime: `Clean up old Orc versions in ${where} (${size}). Keep the version running now and what it links to, find which older versions take the most space, and suggest what to delete.`,
    devd: `Clean up Orc's dev server logs in ${where} (${size}). Find which projects' logs take the most space and suggest what to trim or delete. Keep the certificates.`,
    voice: `Clean up Orc's dictation models in ${where} (${size}). Keep the model dictation uses now, and suggest which others to delete.`,
  }[folder.id];
  if (ask) return `${ask} ${OPTIMIZE_TAIL}`;
  if (!folder.id) {
    const listed = folders.filter(row => row.id).map(row => shortPath(row.path, orcHome));
    const outside = listed.length ? ` (${listed.join(', ')})` : '';
    return `Find what in ${where}, outside the folders Orc's Settings lists${outside}, takes ${size}, and suggest what to archive or delete. ${OPTIMIZE_TAIL}`;
  }
  return `Clean up ${folder.label} in ${where} (${size}). Find what takes the most space there and suggest what to archive or delete. ${OPTIMIZE_TAIL}`;
}

function optimize(index) {
  const folder = shown?.folders?.[index];
  if (!folder) return;
  prefillNewConversation(optimizePrompt(folder, shown), null, null, NO_PROJECT);
  location.hash = 'new';
}

function folderSizeHtml(bytes, total) {
  const size = `<span class="storage-usage-size">${formatSize(bytes)}</span>`;
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(bytes) || bytes < 0) return size;
  const share = Math.min(100, bytes / total * 100);
  const percent = share > 0 && share < 1 ? '&lt;1%' : `${Math.round(share)}%`;
  return `<span class="storage-usage-share">${percent}</span>
      ${size}
      <span class="storage-usage-track" aria-hidden="true" style="--share: ${share}%"></span>`;
}

export function storageUsageHtml(usage, limitBytes = usage.limitBytes) {
  const rows = (usage.folders || []).map((folder, index) => `<li>
      <span class="storage-usage-name">${esc(folder.label)}</span>
      ${folderSizeHtml(folder.bytes, usage.totalBytes)}
      ${folder.hint ? `<small>${esc(folder.hint)}</small>` : ''}
      <span class="storage-usage-actions"><button type="button" class="storage-usage-reveal" data-storage-reveal="${esc(folder.path)}">${showLabel()}</button><button type="button" class="storage-usage-reveal" data-storage-optimize="${index}" aria-label="Optimize ${esc(folder.label)}">Optimize</button>${cleanHtml(folder, usage)}</span>
    </li>`).join('');
  return `<div class="storage-usage-head"><p class="settings-subblock-title">Space Orc uses</p>${totalHtml(usage, limitBytes)}</div>
    ${rows ? `<ul class="storage-usage-list" role="list" aria-label="Folders and their share of Orc's storage">${rows}</ul>` : ''}`;
}

let shown = null;
let measuredAt = -Infinity;
const REMEASURE_MS = 10 * 60 * 1000;

function paint(usage) {
  const host = $('storage-usage');
  if (!host || !usage) return;
  shown = usage;
  host.innerHTML = storageUsageHtml(usage, limitBytesFromSelect(usage.limitBytes));
}

async function postStorage(action, body) {
  const response = await fetch(`/api/storage/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Orc answered ${response.status}`);
  return data;
}

async function clean(button) {
  const before = shown;
  button.setAttribute('disabled', '');
  button.textContent = 'Cleaning up…';
  try {
    const after = await postStorage('clean');
    paint(after);
    const runtime = usage => usage?.folders?.find(folder => folder.id === 'runtime')?.bytes ?? 0;
    const moved = Math.max(0, runtime(before) - runtime(after));
    if (after.error) toast('Some old Orc versions could not move to the Bin', { tone: 'error', description: after.error });
    else toast('Moved old Orc versions to the Bin', { tone: 'success', description: moved ? `${formatSize(moved)} smaller. Empty the Bin to free the space.` : 'Empty the Bin to free the space.' });
  } catch (error) {
    toast('Could not clean up old Orc versions', { tone: 'error', description: error.message });
    paint(shown);
  }
}

// Settings calls this once its General tab is on the page: the saved measure
// straight away, then a fresh one when it lands.
export function mountStorageUsage() {
  const host = $('storage-usage');
  if (!host) return;
  host.addEventListener('click', event => {
    const reveal = event.target.closest('[data-storage-reveal]');
    if (reveal) return revealInFinder(reveal.dataset.storageReveal);
    const optimizeButton = event.target.closest('[data-storage-optimize]');
    if (optimizeButton) return optimize(Number(optimizeButton.dataset.storageOptimize));
    const button = event.target.closest('[data-storage-clean]');
    if (button && !button.hasAttribute('disabled')) clean(button);
  });
  $('set-storage-limit')?.addEventListener('change', () => paint(shown));
  // Settings repaints itself after each save and refresh; one measure
  // covers a visit.
  if (shown) paint(shown);
  if (Date.now() - measuredAt < REMEASURE_MS) return;
  measuredAt = Date.now();
  let measured = false;
  fetch('/api/storage', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null))
    .then(usage => { if (!measured) paint(usage); }).catch(() => {});
  // A failed measure tries again on the next visit, not ten minutes on.
  postStorage('measure').then(usage => { measured = true; paint(usage); }).catch(() => { measuredAt = -Infinity; });
}

function warn(warning) {
  const largest = warning.largest ? ` · ${warning.largest.label} ${formatSize(warning.largest.bytes)}` : '';
  toast(`Orc's files have passed ${gbLabel(warning.limitBytes)}`, {
    tone: 'error',
    duration: Infinity,
    description: `${formatSize(warning.totalBytes)}${largest}`,
    actions: [{ label: 'See what is using it', onClick: () => { location.hash = '#settings/general/storage-usage'; } }],
  });
}

let warnedId = null;

async function checkWarning() {
  try {
    const response = await fetch('/api/storage', { cache: 'no-store' });
    const warning = response.ok ? (await response.json()).warning : null;
    if (!warning?.id || warning.id === warnedId) return;
    warnedId = warning.id;
    warn(warning);
    postStorage('ack', { id: warning.id }).catch(() => {});
  } catch { /* the next check tries again */ }
}

export function startStorageWarning() {
  const schedule = () => {
    setTimeout(() => {
      checkWarning();
      setInterval(checkWarning, CHECK_EVERY_MS);
    }, FIRST_CHECK_MS);
  };
  if (typeof afterFirstPaint === 'function') afterFirstPaint(schedule);
  else schedule();
}
