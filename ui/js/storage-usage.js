// The Storage row in Settings, the folders under it and the notification when Orc's own folder
// (~/.orc) passes the limit set beside it. serve.py measures in the
// background once a day and when Settings opens (ui/orc_storage.py); this
// page only reads what was measured, so nothing here slows a page load.

import { $, afterFirstPaint, esc, toast } from './core.js';
import { revealInFinder } from './finder.js';
import { showInFileManagerLabel } from './platform.js';
import { setSettingsFoldValue } from './settings-sections.js';

const DEFAULT_GB = 40;
const LIMIT_CHOICES = [20, 40, 80, 160];
const GB = 1e9;
// The first look waits for the page to settle; then twice an hour, which
// sees a daily measure soon enough.
const FIRST_CHECK_MS = 8000;
const CHECK_EVERY_MS = 30 * 60 * 1000;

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

// What the closed Storage row says: how much, against the limit.
export function storageValueHtml(usage, limitBytes = usage?.limitBytes) {
  if (!Number.isFinite(usage?.totalBytes)) return 'Measuring…';
  const total = formatSize(usage.totalBytes);
  if (!limitBytes) return total;
  return usage.totalBytes > limitBytes
    ? `<span class="storage-over">${total}, over ${gbLabel(limitBytes)}</span>`
    : `${total} of ${gbLabel(limitBytes)}`;
}

function trackHtml(bytes, total) {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(bytes) || bytes < 0) return '';
  return `<span class="storage-usage-track" aria-hidden="true" style="--share: ${Math.min(100, bytes / total * 100)}%"></span>`;
}

// Each folder's name opens it in the file manager; its hint is the tooltip.
// Auto clean sits above the list once there is something measured.
export function storageUsageHtml(usage) {
  const rows = (usage.folders || []).map(folder => `<li>
      <button type="button" class="storage-usage-reveal" data-storage-reveal="${esc(folder.path)}" aria-label="${esc(showInFileManagerLabel().replace(' in ', ` ${folder.label} in `))}"${folder.hint ? ` title="${esc(folder.hint)}"` : ''}>${esc(folder.label)}</button>
      ${trackHtml(folder.bytes, usage.totalBytes)}
      <span class="storage-usage-size">${formatSize(folder.bytes)}</span>
    </li>`).join('');
  return rows ? `<div class="storage-usage-head"><orc-button variant="primary" size="compact" data-storage-clean>Auto clean</orc-button></div>
    <ul class="storage-usage-list" role="list" aria-label="Folders in Orc's storage">${rows}</ul>` : '';
}

let shown = null;
const painted = new WeakMap();
let measuredAt = -Infinity;
const REMEASURE_MS = 10 * 60 * 1000;

function paint(usage) {
  const host = $('storage-usage');
  if (!host || !usage) return;
  shown = usage;
  const html = storageUsageHtml(usage);
  // A fresh measure that says the same leaves the row someone is on alone.
  if (html !== painted.get(host)) {
    painted.set(host, html);
    host.innerHTML = html;
  }
  setSettingsFoldValue('storage-usage', storageValueHtml(usage, limitBytesFromSelect(usage.limitBytes)));
}

export async function postStorage(action, body) {
  const response = await fetch(`/api/storage/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Orc answered ${response.status}`);
  return data;
}

// Only Orc on a Mac can move its files to a Bin; elsewhere an agent looks.
async function autoClean() {
  const { draftDeepClean, openStorageClean } = await import('./storage-clean.js');
  if (window.ORC_INSTANCE?.windows) draftDeepClean(shown);
  else openStorageClean({ usage: () => shown, onCleaned: paint });
}

// The warning's Auto clean, waiting for Settings to open.
let cleanOnMount = false;

// Settings calls this once its General tab is on the page: the saved measure
// straight away, then a fresh one when it lands.
export function mountStorageUsage() {
  const host = $('storage-usage');
  if (!host) return;
  host.addEventListener('click', event => {
    const reveal = event.target.closest('[data-storage-reveal]');
    if (reveal) return revealInFinder(reveal.dataset.storageReveal);
    if (event.target.closest('[data-storage-clean]')) autoClean();
  });
  $('set-storage-limit')?.addEventListener('change', () => paint(shown));
  if (cleanOnMount) {
    cleanOnMount = false;
    autoClean();
  }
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
    actions: [{ label: 'Auto clean', onClick: () => {
      if ($('storage-usage')) return autoClean();
      cleanOnMount = true;
      location.hash = '#settings/general/storage-usage';
    } }, { label: 'See what is using it', onClick: () => { location.hash = '#settings/general/storage-usage'; } }],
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
