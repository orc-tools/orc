// What each subscription has left. The rows at the foot of the sidebar are
// drawn here; Settings → Account draws each login's card (account-logins.js)
// from the pieces this file exports.
import { prepareCreditSetup } from './secrets.js';
import { newRequestId } from './request-id.js';
import { GEAR_ICON, afterFirstPaint, esc, isOrcApp, isOtherComputerWindow } from './core.js';
import { compactAge } from './filters.js';
import { showToast } from './toast.js';
import { harnessFor } from './harnesses.js';
import { loadStyle } from './lazy-css.js';
import { laptopLabel, laptops, readLinkedUsage, sidebarLaptop, sidebarLaptops } from './linked-runs.js';
import { bindManualResets, manualExpiryText, manualResets, manualResetsClick, manualResetsHtml, manualResetsInput, manualResetsKey, manualResetsRevision, setRemindersOn } from './manual-resets.js';
import { observeUsageForEarlyReset, startEarlyResetWatcher } from './early-reset-celebration.js';

const NUMBER_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const CORE_PROVIDERS = new Set(['claude', 'codex', 'agy']);

// A row an enabled plugin adds through its backend's usage(refresh) hook. It
// names itself, counts credits in whole numbers, and reports when they refill,
// so it has no renewal day to set.
function isPluginRow(provider) {
  return !CORE_PROVIDERS.has(provider.provider);
}

// Extra Claude logins are named by their config folder: ~/.claude-two reads
// as "Claude 2". A name given in Settings → Account wins.
function providerName(provider) {
  if (typeof provider.name === 'string' && provider.name) return provider.name;
  if (typeof provider.account === 'string' && provider.account) {
    const base = provider.provider === 'codex' ? 'Codex' : 'Claude';
    const suffix = provider.account.replace(/^\.(?:claude|codex)-/, '');
    return `${base} ${NUMBER_WORDS[suffix.toLowerCase()] ?? suffix}`;
  }
  if (isPluginRow(provider)) return provider.label;
  return { claude: 'Claude', agy: 'Gemini' }[provider.provider] || 'Codex';
}

// "Thu Nov 12th": the locale's own format with a short weekday, the comma after
// the weekday dropped, and an ordinal day in English. withMonth false gives
// "Thu 12th"; the month is cut from the full format because en-US orders a
// weekday-and-day-only format as "12 Thu".
function weekdayDate(value, options = {}, withMonth = true) {
  const format = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...options });
  const english = format.resolvedOptions().locale.startsWith('en');
  const ordinal = new Intl.PluralRules('en', { type: 'ordinal' });
  const suffixes = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
  let parts = format.formatToParts(new Date(value));
  if (!withMonth) {
    const month = parts.findIndex(part => part.type === 'month');
    const literal = parts[month + 1]?.type === 'literal' ? month + 1 : parts[month - 1]?.type === 'literal' ? month - 1 : -1;
    parts = parts.filter((_, index) => index !== month && index !== literal);
  }
  return parts.map((part, index) => {
    if (part.type === 'day' && english) return part.value + suffixes[ordinal.select(Number(part.value))];
    if (part.type === 'literal' && parts[index - 1]?.type === 'weekday') return part.value.replace(',', '');
    return part.value;
  }).join('');
}

function dateText(value) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return null;
  return weekdayDate(value, { hour: 'numeric', minute: '2-digit' });
}

function resetText(value) {
  const at = new Date(value).getTime();
  if (!value || !Number.isFinite(at)) return 'reset time not reported';
  const minutes = Math.ceil((at - Date.now()) / 60000);
  if (minutes <= 0) return 'reset passed; awaiting next check';
  if (minutes >= 24 * 60) return `resets ${dateText(value)}`;
  const hours = Math.floor(minutes / 60);
  return `resets in ${hours ? `${hours}h ` : ''}${minutes % 60}m`;
}

function isWeekly(window) {
  return typeof window?.label === 'string' &&
    (window.label === 'Weekly' || window.label.startsWith('Weekly · ') || window.label.endsWith(' · Weekly'));
}

// The window the sidebar bar shows: a weekly allowance for the agent
// subscriptions, a plugin's first window.
function isHeadline(provider, window) {
  return isPluginRow(provider) ? window === provider.windows?.[0] : isWeekly(window);
}

// A model-specific weekly window, such as "Weekly · Fable", can run out while
// the account's own weekly allowance has plenty left. It can be left out of
// the headline; it still shows in the tooltip and the login's card. The host
// keeps that choice, so every device that opens it shows the same bar.
let excludedWindows = new Set();
// Choices still saving, so a usage read sent before the save cannot undo them.
const savingWindows = new Map();
// Before the host kept these choices, each browser kept its own here.
const LEGACY_EXCLUDED_KEY = 'orc-usage-excluded-windows';
let legacyMoved = false;

function windowKey(provider, window) {
  return `${accountKey(provider)}|${window.label}`;
}

function excludable(window) {
  return isWeekly(window) && window.label !== 'Weekly';
}

function excluded(provider, window) {
  return excludable(window) && (provider.excludedThere || excludedWindows).has(windowKey(provider, window));
}

// A reply without the list, such as from an Orc older than this package,
// leaves the choices as they are.
function applyExcluded(saved) {
  if (!Array.isArray(saved)) return;
  const set = new Set(saved.filter(item => typeof item === 'string'));
  savingWindows.forEach((value, key) => { if (value) set.add(key); else set.delete(key); });
  excludedWindows = set;
}

async function saveExcluded(key, value) {
  const split = key.indexOf('|');
  savingWindows.set(key, value);
  let outcome = 'failed';
  try {
    const response = await fetch('/api/provider-usage/excluded-window', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: key.slice(0, split), label: key.slice(split + 1), excluded: value }),
    });
    const data = await response.json().catch(() => null);
    if (response.ok) {
      if (savingWindows.get(key) === value) savingWindows.delete(key);
      applyExcluded(data?.excludedWindows);
      return 'saved';
    }
    if (response.status < 500) outcome = 'rejected';
  } catch { /* offline: the switch goes back */ }
  if (savingWindows.get(key) === value) {
    savingWindows.delete(key);
    if (value) excludedWindows.delete(key);
    else excludedWindows.add(key);
  }
  return outcome;
}

async function setExcluded(key, value) {
  if (value) excludedWindows.add(key);
  else excludedWindows.delete(key);
  renderUsage();
  await saveExcluded(key, value);
  renderUsage();
}

// Hands the choices this browser saved for itself to the host, but only while
// the host has none of its own (null), so a browser opened weeks later cannot
// undo a newer choice. The local copy goes unless the host was unreachable.
async function moveLegacyExcluded(hostChoices) {
  if (legacyMoved) return;
  legacyMoved = true;
  let saved;
  try { saved = JSON.parse(localStorage.getItem(LEGACY_EXCLUDED_KEY) || 'null'); } catch { return; }
  const keys = hostChoices === null && Array.isArray(saved)
    ? saved.filter(key => typeof key === 'string' && key.includes('|')) : [];
  const outcomes = await Promise.all(keys.map(key => saveExcluded(key, true)));
  if (outcomes.includes('failed')) {
    legacyMoved = false;
  } else if (saved !== null) {
    try { localStorage.removeItem(LEGACY_EXCLUDED_KEY); } catch { /* private mode: nothing to remove */ }
  }
  if (keys.length) renderUsage();
}

// Plugins whose sidebar row Settings → Account switches off (`ui.hiddenUsage`),
// by provider id. Their figures stay in Settings.
let hiddenUsage = new Set();
// Switches whose save has not landed yet, so nothing older undoes them.
const savingHidden = new Map();
let hiddenRevision = 0;

export const usageHidden = provider => hiddenUsage.has(provider.provider);

function applyHidden(saved) {
  if (!Array.isArray(saved)) return;
  hiddenUsage = new Set(saved);
  savingHidden.forEach((hidden, id) => { if (hidden) hiddenUsage.add(id); else hiddenUsage.delete(id); });
}

export function hideUsage(id, hidden) {
  savingHidden.set(id, hidden);
  hiddenRevision++;
  applyHidden([...hiddenUsage]);
  renderUsage();
}

// A usage reply asked for before this save still holds the old list, so
// refreshUsage drops the list of any reply that spans a revision.
function applySavedConfig(config) {
  const list = Array.isArray(config?.ui?.hiddenUsage) ? config.ui.hiddenUsage : [];
  savingHidden.forEach((hidden, id) => { if (list.includes(id) === hidden) savingHidden.delete(id); });
  hiddenRevision++;
  applyHidden(list);
  renderUsage();
}

// Settings read the config afresh, dropping any press it had not saved. Its
// switches must show that file's answers, or its next save undoes them.
export function reloadHiddenUsage(config) {
  savingHidden.clear();
  applySavedConfig(config);
}

function reportedWindows(provider) {
  return (Array.isArray(provider.windows) ? provider.windows : []).filter(window => Number.isFinite(window?.remainingPercent));
}

function lowestWindow(provider, include) {
  return reportedWindows(provider).filter(include)
    .reduce((lowest, window) => !lowest || window.remainingPercent < lowest.remainingPercent ? window : lowest, null);
}

function isFableWindow(window) {
  return window.label === 'Weekly · Fable';
}

function headlineWindow(provider, separateFable = false) {
  return lowestWindow(provider, window => isHeadline(provider, window) &&
    !(separateFable && isFableWindow(window)) && !excluded(provider, window));
}

// A plugin's second allowance, drawn to the right of its first when the plugin
// marks it `sidebar: true`.
function besideWindow(provider) {
  if (!isPluginRow(provider)) return null;
  return reportedWindows(provider).find(window => window.sidebar === true && !isHeadline(provider, window)) || null;
}

function fiveHourWindow(provider) {
  if (globalThis.ORC_SHOW_FIVE_HOUR_LIMITS === false || isPluginRow(provider)) return null;
  return lowestWindow(provider, window => {
    if (window.label === '5-hour') return true;
    if (typeof window.label !== 'string' || !window.label.endsWith(' · 5-hour')) return false;
    return !excluded(provider, { label: window.label.replace(/5-hour$/, 'Weekly') });
  });
}

function shortResetText(value) {
  const at = new Date(value).getTime();
  if (!value || !Number.isFinite(at)) return '';
  const minutes = Math.ceil((at - Date.now()) / 60000);
  if (minutes >= 24 * 60) return weekdayDate(value, {}, false);
  const hours = Math.floor(minutes / 60);
  return `${hours ? `${hours}h ` : ''}${minutes % 60}m`;
}

function usageLevel(remaining) {
  return remaining > 50 ? 'high' : remaining >= 20 ? 'medium' : 'low';
}

// Where Claude resets can always be used, whatever Orc can do with them.
const CLAUDE_RESET_HINT = 'Run /limit-reset in Claude Code to use one';

// Why a Claude login has no reset count, or '' while Anthropic reports one.
const RESET_CHECK_TEXT = {
  refused: 'Orc can’t check usage resets for this login',
  failed: 'Orc couldn’t check usage resets just now',
};
const resetCheckText = provider => (provider.status === 'available' && RESET_CHECK_TEXT[provider.resetCheck]) || '';

function resetExpiryText(count, nextResetExpiresAt) {
  const expiry = dateText(nextResetExpiresAt);
  return expiry ? `${count === 1 ? 'Expires' : 'Next reset expires'} ${expiry}` : 'Expiry not reported';
}

function roundedCredits(balance) {
  if (typeof balance !== 'string' || !/^[0-9]{1,16}(?:\.[0-9]{1,16})?$/.test(balance)) return null;
  const [whole, fraction = ''] = balance.split('.');
  return (BigInt(whole) + (fraction[0] >= '5' ? 1n : 0n)).toLocaleString();
}

function codexCreditsValue(credits) {
  if (!credits) return null;
  if (credits.unlimited === true) return { text: 'Unlimited', strong: 'Unlimited', rest: '' };
  const rounded = roundedCredits(credits.balance);
  if (rounded !== null) return { text: `${rounded} remaining`, strong: rounded, rest: ' remaining' };
  if (credits.hasCredits === true) return { text: 'Balance not reported' };
  if (credits.hasCredits === false) return { text: 'None available' };
  return null;
}

function pluginCreditsValue(credits) {
  const whole = value => Number.isSafeInteger(value) && value >= 0;
  if (!whole(credits?.remaining) || !whole(credits?.limit)) return null;
  const strong = credits.remaining.toLocaleString();
  const rest = ` of ${credits.limit.toLocaleString()} left`;
  return { text: strong + rest, strong, rest };
}

// Prepaid money a plugin reports as it should read, such as "$25.64".
function balanceValue(provider) {
  const { balance } = provider;
  if (!isPluginRow(provider) || typeof balance !== 'string' || !balance.trim() || balance.length > 24) return null;
  return { text: `${balance} left`, strong: balance, rest: ' left' };
}

function creditsValue(provider) {
  if (provider.provider === 'codex') return codexCreditsValue(provider.usageCredits);
  return isPluginRow(provider) ? pluginCreditsValue(provider.credits) || balanceValue(provider) : null;
}

function planText(provider) {
  return isPluginRow(provider) && typeof provider.plan === 'string' ? provider.plan : '';
}

function emailText(provider) {
  return typeof provider.email === 'string' ? provider.email : '';
}

function accountKey(provider) {
  return provider.account ? `${provider.provider}:${provider.account}` : provider.provider;
}

// The key of a login's card in Settings → Account, which is also the key of
// its sign-in row in /api/agent-accounts: agy is the CLI behind Gemini's row.
// A plugin's allowance has no login, so it is keyed by its usage row.
function usageLoginKey(provider) {
  return provider.provider === 'agy' ? 'gemini:.gemini'
    : isPluginRow(provider) ? summaryAnchor(provider)
      : `${provider.provider}:${provider.account || `.${provider.provider}`}`;
}

function settingsHref(provider) {
  return `#settings/account/${encodeURIComponent(usageLoginKey(provider))}`;
}

function summaryAnchor(provider) {
  return `usage:${accountKey(provider)}`;
}

function validDay(day) {
  return Number.isInteger(day) && day >= 1 && day <= 31;
}

function ordinal(day) {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][day % 10] || 'th';
  return `${day}${suffix}`;
}

// The next local date the plan renews on: this month's day unless it has
// passed, else next month's, each clamped to the month's last day (31 → Nov 30).
function nextRenewal(day, now = new Date()) {
  const on = (year, month) => new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const date = on(now.getFullYear(), now.getMonth());
  return date >= today ? date : on(now.getFullYear(), now.getMonth() + 1);
}

function tooltipRowHtml(key, valueHtml, separator = ': ') {
  return `<span class="usage-tip-row"><span class="usage-tip-key">${esc(key)}${separator ? `<span class="sr-only">${esc(separator)}</span>` : ''}</span><span class="usage-tip-val">${valueHtml}<span class="sr-only">.</span></span></span>`;
}

function tooltipCreditsRowHtml(provider) {
  const label = provider.creditSetup ? 'API key credits' : isPluginRow(provider) ? 'Credits' : 'Usage credits';
  if (provider.provider === 'codex' ? !provider.usageCredits : !isPluginRow(provider) || provider.status !== 'available') return '';
  const value = creditsValue(provider);
  if (!value) return tooltipRowHtml(label, 'Not reported');
  return tooltipRowHtml(label, value.strong ? `<strong>${esc(value.strong)}</strong>${esc(value.rest)}` : esc(value.text));
}

function tooltipRenewalRowHtml(provider) {
  if (isPluginRow(provider)) {
    return planText(provider) ? tooltipRowHtml('Plan', esc(planText(provider))) : '';
  }
  const renewal = provider.renewal;
  if (provider.readOnly && !validDay(renewal?.day)) return '';
  if (!validDay(renewal?.day)) return tooltipRowHtml('Plan renewal', 'Unknown · set in Settings');
  const date = nextRenewal(renewal.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return tooltipRowHtml('Plan renews', `<strong>${esc(date)}</strong> · the ${esc(ordinal(renewal.day))} of each month`, ' ');
}

function tooltipResetsHtml(provider) {
  const count = Number.isSafeInteger(provider.availableResets) && provider.availableResets >= 0 ? provider.availableResets : null;
  const available = count !== null && count > 0;
  if (provider.readOnly) {
    return { row: available ? tooltipRowHtml('Usage resets', `<strong>${count}</strong> · ${esc(resetExpiryText(count, provider.nextResetExpiresAt))}`)
      : count === 0 ? tooltipRowHtml('Usage resets', 'None available') : '', card: '' };
  }
  const key = accountKey(provider);
  const codex = provider.provider === 'codex';
  const claude = provider.provider === 'claude';
  const controls = codex || (claude && resetControlsAvailable(provider));
  const auto = (codex || claude) ? autoResetFor(provider) : null;
  const retry = controls && pendingResetKey(key, provider.provider);
  const resetMsg = resetMessages[key] || '';
  const active = codex
    ? (auto || retry || redeemingKey === key || resetMsg)
    : claude && (auto?.enabled || auto?.outcome || auto?.unsupported || retry || redeemingKey === key || resetMsg);
  if (!available && !active) {
    const own = resetCheckText(provider) ? manualResets(key, provider) : null;
    const ownText = own?.count ? [`<strong>${own.count}</strong>`, esc(manualExpiryText(own, weekdayDate))].filter(Boolean).join(' · ') : '';
    if (ownText) return { row: tooltipRowHtml('Your usage resets', ownText), card: '' };
    return { row: count === 0 ? tooltipRowHtml('Usage resets', 'None available') : '', card: '' };
  }
  const countHtml = available
    ? `<strong>${count} ${count === 1 ? 'reset' : 'resets'}</strong> available`
    : count === 0 ? 'No usage resets available' : 'Usage reset';
  const expiryHtml = available
    ? `<span class="usage-tip-reset-expiry">${esc(resetExpiryText(count, provider.nextResetExpiresAt))}<span class="sr-only">. </span></span>`
    : '';
  const fallback = claude && !controls;
  const hintText = auto?.unsupported
    ? `Automatic reset is unavailable here. ${CLAUDE_RESET_HINT}.`
    : CLAUDE_RESET_HINT;
  const hintHtml = fallback ? `<span class="usage-tip-reset-hint">${esc(hintText)}</span>` : '';
  return {
    row: '',
    card: `<div class="usage-tip-reset-card">
      <div class="usage-tip-reset-head"><span class="usage-tip-reset-text"><span class="usage-tip-reset-count">${countHtml}<span class="sr-only">. </span></span>${expiryHtml}${hintHtml}</span>${controls ? redeemButtonHtml(available, retry, provider) : ''}</div>${controls ? autoResetControlHtml(provider) : ''}${controls ? `<span class="settings-note usage-tip-reset-status" role="status" data-usage-reset-status>${esc(resetMsg)}</span>` : ''}</div>`,
  };
}

// Within a week the weekday alone names the day, so the month is left out.
function tooltipResetText(value) {
  const at = new Date(value).getTime();
  if (!value || !Number.isFinite(at)) return 'no reset time';
  const minutes = Math.ceil((at - Date.now()) / 60000);
  if (minutes < 24 * 60) return `in ${shortResetText(value)}`;
  return minutes < 7 * 24 * 60 ? weekdayDate(value, { hour: 'numeric', minute: '2-digit' }, false) : dateText(value);
}

function windowToggleHtml(provider, window, label = window.label.replace(/^Weekly · | · Weekly$/g, '')) {
  if (!excludable(window)) return '';
  const on = !excluded(provider, window);
  return `<button type="button" class="usage-tip-toggle" role="switch" aria-checked="${on}" data-usage-window-toggle="${esc(windowKey(provider, window))}"
    data-track="Count usage window in sidebar" aria-label="${esc(`Count ${window.label} in the ${providerName(provider)} sidebar bar`)}"
    title="${esc(`Count ${window.label} in the sidebar bar`)}"><span class="usage-switch" aria-hidden="true"></span>${esc(label)}</button>`;
}

// WebKit can drop author styles from a meter's track and paint its grey
// default, so the wrapper draws the battery and a meter inside it stays for
// assistive tech.
function batteryHtml(remaining, inside = '') {
  return `<span class="usage-battery" style="--usage-fill: ${remaining}%"${inside ? '' : ' aria-hidden="true"'}>${inside}</span>`;
}

function tooltipWindowHtml(provider, window, primary) {
  const { remaining, elapsed: passed, percent: left, level } = windowState(window);
  const comma = '<span class="sr-only">, </span>';
  const state = level + (excluded(provider, window) ? ' usage-tip-excluded' : '');
  return `<span class="usage-tip-window${primary ? ' usage-tip-primary' : ''}${state}"><span class="usage-tip-label">${esc(window.label)}</span>${passed
    ? `<span class="usage-tip-passed">${comma}reset passed; awaiting next check</span>`
    : `${batteryHtml(remaining)}<span class="usage-tip-percent">${comma}${esc(left)}%<span class="sr-only"> left</span></span><span class="usage-tip-reset">${comma}${esc(tooltipResetText(window.resetsAt))}</span>`}</span>`;
}

function mcpText(provider) {
  const when = dateText(provider.mcpVerifiedAt);
  return when ? 'MCP verified ' + when : '';
}

function creditActionHtml(provider) {
  if (!provider.creditSetup || provider.readOnly) return '';
  const action = provider.creditAction;
  const verified = provider.mcpVerifiedAt ? 'MCP verified' : '';
  const label = action === 'retry' ? 'Credits unavailable' : verified;
  const link = action === 'retry'
    ? '<button type="button" class="usage-credit-action" data-credit-retry>Retry</button>'
    : action === 'connect' || action === 'fix'
      ? `<a href="#settings/account/secrets" class="usage-credit-action" data-usage-settings data-credit-setup="${esc(provider.provider)}">${action === 'fix' ? 'Fix credits' : 'Connect credits'}</a>`
      : '';
  return link ? `<span class="usage-credit-state">${esc(label)}${link}</span>` : '';
}

function tooltipHtml(provider, id, headline) {
  const name = providerName(provider);
  const windows = reportedWindows(provider);
  const usage = provider.status === 'available' && windows.length
    ? `<span class="usage-tip-windows">${windows.map(window => tooltipWindowHtml(provider, window, window === headline)).join('')}</span>`
    : provider.status === 'available' && balanceValue(provider) ? ''
    : `<span class="usage-tip-message">${esc(provider.message || 'Weekly usage is not reported. Try refreshing usage in Settings.')}</span>`;
  const toggles = provider.status === 'available' && !provider.readOnly ? windows.map(window => windowToggleHtml(provider, window)).join('') : '';
  const resets = tooltipResetsHtml(provider);
  const rows = [tooltipCreditsRowHtml(provider), resets.row, tooltipRenewalRowHtml(provider)].filter(Boolean).join('');
  const checked = dateText(provider.checkedAt);
  const staleText = provider.computer?.asleep ? `; ${provider.computer.name} is asleep`
    : provider.updating ? ' · Checking for updates…'
    : provider.rateLimited && provider.message ? `. ${provider.message}` : '; the latest check failed';
  const checkedHtml = checked
    ? `<span class="usage-tip-checked${provider.stale ? ' usage-tip-stale' : ''}">${esc(`${provider.stale ? 'Last checked' : 'Checked'} ${checked}${provider.stale ? staleText : ''}`)}<span class="sr-only">.</span></span>`
    : '';
  const settings = provider.readOnly ? '' : `<a class="usage-tip-settings" href="${esc(settingsHref(provider))}" data-usage-settings data-track="Open account settings"
    aria-label="${esc(`${name} account settings`)}" title="Account settings">${GEAR_ICON}</a>`;
  return `<div class="usage-tooltip" id="${id}" role="tooltip"><span class="usage-tip-corner">${toggles ? `<span class="usage-tip-toggles">${toggles}</span>` : ''}${settings}</span><strong>${esc(titleWithComputer(provider))}</strong>${emailText(provider) ? `<span class="usage-tooltip-email">${esc(emailText(provider))}</span>` : ''}
    ${mcpText(provider) ? `<span class="usage-tooltip-email">${esc(mcpText(provider))}</span>` : ''}
    ${usage}<div class="usage-tip-meta">${rows ? `<div class="usage-tip-rows">${rows}</div>` : ''}${resets.card}${checkedHtml}</div></div>`;
}

const editingRenewals = new Set();
const renewalDrafts = new Map();
const renewalMessages = new Map();
const renewalSaving = new Set();

function renewalSettingHtml(provider) {
  if (isPluginRow(provider)) return '';
  const key = accountKey(provider);
  const name = providerName(provider);
  const renewal = provider.renewal;
  const known = validDay(renewal?.day);
  const message = renewalMessages.get(key);
  const status = `<span class="settings-note${message?.error ? ' error' : message ? ' ok' : ''}" role="status" data-renewal-status>${esc(message?.text || '')}</span>`;
  if (!editingRenewals.has(key)) {
    const summary = known ? `Plan renews on the ${ordinal(renewal.day)}` : 'Plan renewal day not set';
    return `<div class="usage-renewal" role="group" aria-label="${esc(name)} plan renewal" data-renewal-form data-account="${esc(key)}">
      <span class="usage-renewal-summary"${known ? ' title="Each month"' : ''}>${esc(summary)}</span>
      <button type="button" class="login-link" data-renewal-edit data-track="${known ? 'Change' : 'Set'} plan renewal day" aria-label="${esc(`${known ? 'Change' : 'Set'} ${name} renewal day`)}">${known ? 'Change' : 'Set day'}</button>${status}</div>`;
  }
  const id = `usage-renewal-${key.replace(/[^\w-]/g, '')}`;
  const value = renewalDrafts.has(key) ? renewalDrafts.get(key) : known ? String(renewal.day) : '';
  const saving = renewalSaving.has(key);
  return `<div class="usage-renewal is-editing" role="group" aria-label="${esc(name)} plan renewal" data-renewal-form data-account="${esc(key)}">
    <div class="usage-renewal-controls">
      <label for="${id}">Renewal day</label>
      <input id="${id}" type="number" min="1" max="31" step="1" inputmode="numeric" value="${esc(value)}"
        aria-label="${esc(name)} plan renewal day of the month" aria-describedby="${id}-note"${message?.error ? ' aria-invalid="true"' : ''} data-renewal-input>
      <button type="button" class="settings-btn-inline usage-btn-compact" data-renewal-save ${saving ? 'disabled' : ''} aria-label="${esc(`Save ${name} renewal day`)}">Save</button>
      ${known ? `<button type="button" class="settings-btn-inline usage-btn-compact" data-renewal-clear ${saving ? 'disabled' : ''}
        aria-label="${esc(`Clear ${name} renewal day`)}">Clear</button>` : ''}
      <button type="button" class="settings-btn-inline usage-btn-compact" data-renewal-cancel ${saving ? 'disabled' : ''} aria-label="${esc(`Cancel ${name} renewal day edit`)}">Cancel</button>
    </div>${status}
    <span class="settings-note" id="${id}-note">Enter the day your plan payment goes out.</span></div>`;
}

async function saveRenewalDay(key, day) {
  if (renewalSaving.has(key)) return;
  renewalSaving.add(key);
  renewalMessages.set(key, { text: 'Saving…' });
  renderUsage();
  try {
    const response = await fetch('/api/provider-usage/renewal-day', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: key, day }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Could not save the renewal day.');
    const provider = providers?.find(item => accountKey(item) === key);
    if (provider) provider.renewal = data?.renewal ?? null;
    editingRenewals.delete(key);
    renewalDrafts.delete(key);
    renewalMessages.set(key, { text: day === null ? 'Cleared. Renewal day unknown.' : `Saved. Renews on the ${ordinal(day)}.` });
  } catch (error) {
    renewalMessages.set(key, { text: error.message || 'Could not save the renewal day.', error: true });
  } finally {
    renewalSaving.delete(key);
    renderUsage();
  }
}

function submitRenewal(form) {
  const key = form.dataset.account;
  const raw = form.querySelector('[data-renewal-input]').value.trim();
  const day = Number(raw);
  if (!/^\d{1,2}$/.test(raw) || !validDay(day)) {
    renewalMessages.set(key, { text: 'Enter a day of the month from 1 to 31.', error: true });
    renderUsage();
    return;
  }
  saveRenewalDay(key, day);
}

const RESET_ATTEMPT_KEY = 'orc-codex-reset-attempt';
const CLAUDE_RESET_ATTEMPT_KEY = 'orc-claude-reset-attempt';
let redeemingKey = null;
const resetMessages = {};
let codexAutoReset = null;
let codexAutoResets = {};
let claudeAutoResets = {};
let autoResetSaving = false;
const autoResetErrors = {};
let autoResetRevision = 0;

const resetProviderLabel = provider => (provider === 'claude' ? 'Claude' : 'Codex');

function autoResetFor(provider) {
  const key = accountKey(provider);
  if (provider.provider === 'claude') return claudeAutoResets[key] || null;
  return codexAutoResets[key] || (key === 'codex' ? codexAutoReset : null);
}

function resetControlsAvailable(provider) {
  if (provider.provider === 'codex') return true;
  if (provider.provider !== 'claude') return false;
  const status = autoResetFor(provider);
  return Boolean(status) && status.unsupported !== true;
}

function autoResetControlHtml(provider) {
  const status = autoResetFor(provider);
  if (!status || status.unsupported === true) return '';
  const key = accountKey(provider);
  const name = resetProviderLabel(provider.provider);
  const messages = {
    pending: 'Automatic reset could not be confirmed.',
    reset: 'Usage reset redeemed automatically.',
    alreadyRedeemed: 'Usage reset redeemed automatically.',
    nothingToReset: `${name} reported no eligible limits to reset.`,
    noCredit: 'No usage limit resets remain.',
    notNextGrant: `${name} requires claiming your next reset grant first.`,
    rejected: `${name} rejected the reset request. ${CLAUDE_RESET_HINT}.`,
  };
  const refused = status.enabled && provider.resetCheck === 'refused' ? 'Can’t work on this login: Claude doesn’t let Orc use its resets.' : '';
  const message = autoResetErrors[status.account] || refused || (status.enabled && messages[status.outcome]) || '';
  return `<div class="usage-auto-reset">
    <button type="button" class="usage-tip-toggle" role="switch" aria-checked="${status.enabled}"
      aria-disabled="${autoResetSaving}" ${status.enabled ? '' : 'aria-haspopup="dialog"'} data-usage-auto-reset="${esc(status.account)}" data-usage-key="${esc(key)}" data-usage-provider="${esc(provider.provider)}" data-track="Toggle ${name} auto-reset">
      <span class="usage-switch" aria-hidden="true"></span>Auto-reset at 0%
    </button><span class="settings-note" role="status">${esc(message)}</span></div>`;
}

function applyAutoReset(status, statuses = null, claudeStatuses = undefined) {
  const valid = item => typeof item?.account === 'string' && typeof item.enabled === 'boolean';
  const next = valid(status) ? status : null;
  if (next?.account !== codexAutoReset?.account) delete autoResetErrors[codexAutoReset?.account];
  codexAutoReset = next;
  if (statuses && typeof statuses === 'object') {
    codexAutoResets = Object.fromEntries(Object.entries(statuses).filter(([, v]) => valid(v)));
  } else if (next) {
    codexAutoResets = { ...codexAutoResets, ...(codexAutoResets.codex?.account === next.account || !Object.keys(codexAutoResets).length ? { codex: next } : {}) };
  }
  if (claudeStatuses !== undefined) {
    claudeAutoResets = claudeStatuses && typeof claudeStatuses === 'object'
      ? Object.fromEntries(Object.entries(claudeStatuses).filter(([, v]) => valid(v)))
      : {};
  }
}

async function saveAutoReset(account, enabled, provider = 'codex') {
  if (autoResetSaving) return;
  const label = resetProviderLabel(provider);
  const field = provider === 'claude' ? 'claudeAutoReset' : 'codexAutoReset';
  autoResetSaving = true;
  delete autoResetErrors[account];
  renderUsage();
  try {
    const body = provider === 'claude' ? { provider, account, enabled } : { account, enabled };
    const response = await fetch('/api/provider-usage/auto-reset', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) {
      autoResetErrors[account] = data?.error || `Could not save ${label} auto-reset.`;
      return;
    }
    const saved = data?.[field];
    if (saved?.account !== account || saved.enabled !== enabled) {
      throw new Error(`Could not confirm ${label} auto-reset.`);
    }
    autoResetRevision++;
    if (provider === 'claude') {
      for (const [key, item] of Object.entries(claudeAutoResets)) {
        if (item.account === account) claudeAutoResets[key] = saved;
      }
    } else {
      if (codexAutoReset?.account === account) codexAutoReset = saved;
      for (const [key, item] of Object.entries(codexAutoResets)) {
        if (item.account === account) codexAutoResets[key] = saved;
      }
    }
  } catch {
    if (!autoResetErrors[account]) autoResetErrors[account] = `Could not save ${label} auto-reset.`;
  } finally {
    autoResetSaving = false;
    renderUsage();
  }
}

const resetStorageKey = (key, provider = 'codex') => {
  if (provider === 'claude') return key === 'claude' ? CLAUDE_RESET_ATTEMPT_KEY : `${CLAUDE_RESET_ATTEMPT_KEY}:${key}`;
  return key === 'codex' ? RESET_ATTEMPT_KEY : `${RESET_ATTEMPT_KEY}:${key}`;
};

function pendingResetKey(key = 'codex', provider = 'codex') {
  return sessionStorage.getItem(resetStorageKey(key, provider));
}

function redeemButtonHtml(available, retry, provider) {
  const key = accountKey(provider);
  const busy = redeemingKey === key;
  if (!available && !retry && !busy) return '';
  return `<button type="button" class="settings-btn-inline" data-usage-redeem="${esc(provider?.account || '')}" data-usage-key="${esc(key)}" data-usage-provider="${esc(provider?.provider || 'codex')}" aria-haspopup="dialog"
    ${redeemingKey ? 'disabled' : ''}>${busy ? 'Redeeming…' : retry ? 'Retry usage reset' : 'Redeem usage reset'}</button>`;
}

// The line under a login's row for what its plan holds beyond the windows:
// Codex's usage credits, the resets a plan was granted, and controls for
// spending one when available. Falls back to /limit-reset on Claude otherwise.
function usageStripHtml(provider) {
  const codex = provider.provider === 'codex';
  const claude = provider.provider === 'claude';
  const controls = codex || (claude && resetControlsAvailable(provider));
  const auto = (codex || claude) ? autoResetFor(provider) : null;
  const key = accountKey(provider);
  const facts = [];
  const credits = codex && codexCreditsValue(provider.usageCredits);
  if (credits) {
    facts.push(credits.strong ? `<strong>${esc(credits.strong)}</strong> usage credits`
      : `Usage credits: ${esc(credits.text.toLowerCase())}`);
  }
  const count = Number.isSafeInteger(provider.availableResets) && provider.availableResets >= 0 ? provider.availableResets : null;
  if (count) {
    const expiry = dateText(provider.nextResetExpiresAt);
    facts.push(`<strong>${count}</strong> usage ${count === 1 ? 'reset' : 'resets'}, ${expiry ? `${count === 1 ? 'expires' : 'next expires'} ${esc(expiry)}` : 'expiry not reported'}`);
    if (claude && !controls) {
      facts.push(esc(auto?.unsupported ? `Automatic reset is unavailable here. ${CLAUDE_RESET_HINT}` : CLAUDE_RESET_HINT));
    }
  } else if (count === 0 && codex) {
    facts.push('No usage resets');
  }
  const unchecked = resetCheckText(provider);
  if (unchecked) facts.push(esc(unchecked));
  const retry = controls && pendingResetKey(key, provider.provider);
  const resetMsg = resetMessages[key] || '';
  const showActions = codex || (claude && controls && (count > 0 || auto?.enabled || auto?.outcome || retry || redeemingKey === key));
  const actions = showActions ? `${autoResetControlHtml(provider)}${redeemButtonHtml(count > 0, retry, provider)}` : '';
  const status = controls && (showActions || resetMsg)
    ? `<span class="settings-note" role="status" data-usage-reset-status>${esc(resetMsg)}</span>` : '';
  if (!facts.length && !actions && !status) return '';
  const own = unchecked ? manualResetsHtml(key, provider, providerName(provider), weekdayDate) : '';
  return `<div class="login-strip"><p class="login-strip-facts"><span class="login-dots">${facts.map(fact => `<span>${fact}</span>`).join(' ')}</span></p>
    ${actions || status ? `<div class="login-strip-actions">${actions}${status}</div>` : ''}${own}</div>`;
}

function showResetConfirmation(autoTarget = null, resetTarget = null) {
  if (autoTarget ? autoResetSaving : Boolean(redeemingKey)) return;
  const provider = (autoTarget || resetTarget)?.provider === 'claude' ? 'claude' : 'codex';
  const name = resetProviderLabel(provider);
  const autoAccount = typeof autoTarget === 'string' ? autoTarget : autoTarget?.account || null;
  let dialog = document.getElementById('usage-reset-dialog');
  if (!dialog) {
    dialog = document.createElement('orc-dialog');
    dialog.id = 'usage-reset-dialog';
  }
  dialog.setAttribute('heading', autoAccount ? `Enable ${name} auto-reset?` : `Redeem a ${name} usage reset?`);
  const description = autoAccount
    ? `<p>When a ${name} allowance reaches 0%, Orc will spend one available reset on this account. Orc checks while the host is running, even when the window is closed.</p>`
    : `<p>This spends one available reset on your signed-in ${name} account and resets eligible usage limits. It cannot be undone.</p><p>Retrying an unconfirmed attempt will not spend a second reset.</p>`;
  dialog.innerHTML = `${description}
    <div slot="footer"><button type="button" class="settings-btn-inline" data-reset-cancel autofocus>Cancel</button>
    <button type="button" class="settings-btn-inline" data-reset-confirm>${autoAccount ? 'Enable auto-reset' : 'Redeem reset'}</button></div>`;
  dialog.querySelector('[data-reset-cancel]').onclick = () => dialog.close();
  dialog.querySelector('[data-reset-confirm]').onclick = () => {
    dialog.close();
    if (autoAccount) saveAutoReset(autoAccount, true, provider);
    else redeemReset(resetTarget);
  };
  if (!dialog.isConnected) document.body.append(dialog);
  dialog.show();
}

async function redeemReset({ account = '', usageKey = 'codex', provider = 'codex' } = {}) {
  if (redeemingKey) return;
  const name = resetProviderLabel(provider);
  const storageKey = resetStorageKey(usageKey, provider);
  const key = pendingResetKey(usageKey, provider) || newRequestId();
  sessionStorage.setItem(storageKey, key);
  redeemingKey = usageKey;
  resetMessages[usageKey] = 'Redeeming usage reset…';
  renderUsage();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const body = {
      confirmed: true,
      idempotencyKey: key,
      ...(account ? { account } : {}),
      ...(provider === 'claude' ? { provider } : {}),
    };
    const response = await fetch('/api/provider-usage/redeem-reset', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await response.json();
    const fallbackHint = provider === 'claude' ? ` ${CLAUDE_RESET_HINT}.` : '';
    const messages = {
      reset: 'Usage reset redeemed.',
      alreadyRedeemed: 'This usage reset was already redeemed.',
      nothingToReset: 'No usage limits currently need resetting.',
      noCredit: 'No usage limit resets remain.',
      notNextGrant: `${name} requires claiming your next reset grant first.${fallbackHint}`,
      unsupported: `Automatic redemption is unavailable for this account.${fallbackHint}`,
      rejected: `${name} rejected the reset request.${fallbackHint}`,
    };
    if (!response.ok && typeof data?.error === 'string') {
      resetMessages[usageKey] = data.error;
      return;
    }
    if (!response.ok || !Object.hasOwn(messages, data?.outcome)) throw new Error('Reset not confirmed');
    resetMessages[usageKey] = messages[data.outcome];
    sessionStorage.removeItem(storageKey);
  } catch (_) {
    resetMessages[usageKey] = provider === 'claude'
      ? `Could not confirm the reset. Check usage, then retry this attempt. ${CLAUDE_RESET_HINT}.`
      : 'Could not confirm the reset. Check usage, then retry this attempt. You may need to update Codex or sign in again.';
  } finally {
    clearTimeout(timeout);
    redeemingKey = null;
    const pending = request;
    request = null;
    pending?.abort();
    await refreshUsage(true);
  }
}

const WEEK_LABEL = '<span class="usage-week">Weekly</span><span class="usage-week-short">Wk</span>';

function sidebarLimit(name, window, label = '') {
  const { remaining, elapsed, level, percent } = windowState(window, 0);
  const value = elapsed ? '<span class="usage-row-unavailable">Reset<span class="usage-passed"> passed</span></span>'
    : batteryHtml(remaining, `<meter min="0" max="100" value="${remaining}" aria-label="${esc(name + ' allowance remaining, ' + window.label)}" aria-valuetext="${esc(percent)}% left"></meter><span class="usage-row-percent" aria-hidden="true">${esc(percent)}</span>`);
  return `<span class="usage-limit${level}${elapsed ? ' usage-limit-passed' : ''}">${label ? `<span class="usage-period">${label}</span>` : ''}${value}</span>`;
}

function sidebarReset(window) {
  if (windowState(window).elapsed) return '';
  const reset = shortResetText(window.resetsAt);
  return `<span class="usage-row-reset">${reset ? `<span class="sr-only">resets ${/m$/.test(reset) ? 'in ' : ''}</span>${esc(reset)}` : 'Reset unknown'}</span>`;
}

// Headings and cells use the same order, including blanks for missing limits.
const SIDEBAR_COLUMNS = [
  ['fable', 'Fable'],
  ['short', '5h'],
  ['headline', 'Weekly'],
];

// Cached figures and other computers' figures are for display only. Only a
// live reply from this computer can populate Settings or enable resets.
let preview = null;
const linkedUsage = new Map();
let linkedComputers = '[]';

const listed = value => new Set(Array.isArray(value) ? value : []);

function readOnlyRows(usage, { computer, updating, unreachable }) {
  const excludedThere = listed(usage.excludedWindows);
  const hidden = computer ? listed(usage.hiddenUsage) : preview.hidden;
  const logins = { ...usage.codexAutoResets, ...usage.claudeAutoResets };
  return usage.providers
    .filter(row => {
      if (!computer) return visibleInSidebar(row) && !hidden.has(row.provider);
      if (!row || row.signedOut || usageHidden(row) || preview?.hidden.has(row.provider)) return false;
      return CORE_PROVIDERS.has(row.provider) || (typeof row.provider === 'string' && typeof row.label === 'string' && row.label);
    })
    .map(row => ({ ...row, readOnly: true, computer, updating, excludedThere, hiddenThere: hidden.has(row.provider),
      signIn: logins[accountKey(row)], stale: Boolean(row.stale || updating || unreachable || computer?.asleep) }));
}

function linkedRows(item) {
  const state = linkedUsage.get(item.id);
  if (!state?.usage) return [];
  const computer = { id: item.id, name: item.name, asleep: Boolean(item.asleep || state.asleep) };
  return readOnlyRows(state.usage, { computer, updating: state.stale && state.busy, unreachable: state.failed });
}

// Whether two partly used allowances reset at one moment. An unused one may
// count from whenever it was read, so it never matches.
function resetTogether(a, b, within) {
  const [first, second] = [a, b].map(row => reportedWindows(row).find(window => isHeadline(row, window)));
  return Boolean(first && second) && first.label === second.label
    && first.remainingPercent < 100 && second.remainingPercent < 100
    && Math.abs(new Date(first.resetsAt || NaN) - new Date(second.resetsAt || NaN)) < within;
}

// Whether two computers report one allowance. The auto-reset status holds
// hashes of the login, which tell two workspaces on one address apart. Codex's
// `account` hash also changes with the way someone signed in, so `login`
// decides when both have it. An older Orc sends none: there, one address whose
// limits reset at the same second is one login. Gemini and ElevenLabs name no
// login at all, so resetting together has to do.
function sameAllowance(a, b) {
  if (a.provider !== b.provider) return false;
  const [first, second] = [a, b].map(row => row.readOnly ? row.signIn : autoResetFor(row));
  if (first?.login && second?.login) return first.login === second.login;
  const emails = [a, b].map(row => emailText(row).toLowerCase());
  if (first?.account && second?.account) {
    return first.account === second.account
      || (a.provider === 'codex' && Boolean(emails[0]) && emails[0] === emails[1] && resetTogether(a, b, 2000));
  }
  if (emails[0] || emails[1]) return emails[0] === emails[1];
  return resetTogether(a, b, 60000);
}

// The sidebar's rows, each allowance once. With linked computers a row carries
// the computers it is on, and `repeated` when its name is several allowances.
function usageRows() {
  if (!laptops.length && sidebarLaptop) {
    const state = linkedUsage.get(sidebarLaptop.id);
    if (!state?.usage && !state?.failed) return null;
    return linkedRows(sidebarLaptop).filter(row => !row.hiddenThere);
  }
  const own = preview ? readOnlyRows(preview, { updating: Boolean(request), unreachable: failed }) : providers?.filter(visibleInSidebar);
  const shown = laptops.filter(item => !item.hidden);
  if (!shown.some(item => !item.current && linkedUsage.get(item.id)?.usage)) {
    if (laptops.length && !shown.some(item => item.current)) {
      return shown.some(item => linkedUsage.get(item.id)?.busy) ? null : [];
    }
    return own || null;
  }
  const allowances = [];
  for (const item of shown) {
    for (const row of item.current ? own || [] : linkedRows(item)) {
      const match = allowances.find(entry => !entry.on.includes(item) && entry.copies.some(copy => sameAllowance(copy, row)));
      if (match) {
        match.on.push(item);
        match.copies.push(row);
      } else allowances.push({ on: [item], copies: [row] });
    }
  }
  // This computer's copy keeps its controls, unless another has a newer answer.
  const rank = row => (row.status !== 'available' ? 0 : row.stale ? 2 : 4) + (row.computer ? 0 : 1);
  const answered = shown.filter(item => item.current ? own : linkedUsage.get(item.id)?.usage);
  const names = new Map();
  for (const { on, copies } of allowances) {
    if (copies.every(copy => copy.hiddenThere)) continue;
    const best = copies.reduce((best, copy) => rank(copy) > rank(best) ? copy : best);
    const place = {
      // One that has not answered must not put a name on every shared row.
      everywhere: on.length === shown.length || (on.length > 1 && on.length === answered.length),
      computer: on.length === 1 ? on[0]
        : { name: on.length < shown.length ? on.map(item => item.name).join(' · ') : on.length === 2 ? 'Both computers' : 'All computers' },
    };
    const key = `${best.provider} ${providerName(best)}`;
    if (!names.has(key)) names.set(key, []);
    // A shared row can change name and owner twice as the two checks finish.
    // Keep focus on it whichever computer answered first.
    names.get(key).push({ ...best, place, usageSources: copies.map(usageTooltipId).join(' ') });
  }
  const order = [...new Set([...CORE_PROVIDERS, ...allowances.map(({ copies }) => copies[0].provider)])];
  return [...names.values()]
    .sort(([a], [b]) => order.indexOf(a.provider) - order.indexOf(b.provider))
    .flatMap(rows => rows.map(row => ({ ...row, repeated: rows.length > 1 })));
}

async function refreshLinked() {
  const others = sidebarLaptops().filter(item => !item.current && !item.hidden && item.href);
  for (const id of linkedUsage.keys()) if (!others.some(item => item.id === id)) linkedUsage.delete(id);
  if (suspended) return;
  await Promise.all(others.map(async ({ id }) => {
    const state = linkedUsage.get(id) || {};
    if (state.busy) return;
    linkedUsage.set(id, state);
    state.busy = true;
    try {
      const first = await readLinkedUsage(id, !state.usage);
      Object.assign(state, first, { failed: false });
      if (first.stale && !first.asleep && !suspended && linkedUsage.get(id) === state) {
        renderUsage();
        Object.assign(state, await readLinkedUsage(id));
      }
    } catch {
      state.failed = true;
    } finally {
      state.busy = false;
      if (linkedUsage.get(id) === state) renderUsage();
    }
  }));
}

// Run lists announce every change to a linked run; only a change to the
// computers themselves matters here.
function syncLinked() {
  const key = JSON.stringify(sidebarLaptops().map(({ id, name, current, hidden, asleep }) => [id, name, current, hidden, asleep]));
  if (key === linkedComputers) return;
  linkedComputers = key;
  refreshLinked();
  renderUsage();
}

function sidebarSummaryHtml(rows, dense, floating = false) {
  const drawn = rows.map(provider => {
    const available = provider.status === 'available';
    const separateFable = dense && available && provider.provider === 'claude';
    return {
      provider,
      headline: available && headlineWindow(provider, separateFable),
      fable: separateFable && lowestWindow(provider, window => isFableWindow(window) && !excluded(provider, window)),
      short: available && fiveHourWindow(provider),
      beside: available && besideWindow(provider),
    };
  });
  const columns = dense ? SIDEBAR_COLUMNS.filter(([key]) =>
    drawn.some(row => !isPluginRow(row.provider) && row[key])) : [];
  const headings = columns.length ? `<div class="usage-headings" aria-hidden="true">${columns.map(([, label]) =>
    `<span>${label}</span>`).join('')}</div>` : '';
  let above = '';
  return headings + drawn.map(row => {
    // A name on several rows stands once above them; each row says it in full
    // to assistive tech.
    const name = row.provider.repeated ? providerName(row.provider) : '';
    const plugin = isPluginRow(row.provider);
    const heading = name && name !== above
      ? `<div class="usage-name${plugin ? ' usage-plugin' : ''}" aria-hidden="true"><span class="usage-row-label">${esc(name)}</span></div>` : '';
    above = name;
    return heading + providerRowHtml(row, dense, columns, floating);
  }).join('');
}

// Each battery in a row, left to right: a plugin's own one or two, a cell
// under every heading, or in a short list the limits with their names.
function rowLimits({ provider, headline, fable, short, beside }, dense, columns) {
  const name = providerName(provider);
  if (isPluginRow(provider)) return headline ? [headline, beside].filter(Boolean).map(window => sidebarLimit(name, window)) : [];
  if (dense) {
    const row = { headline, fable, short };
    return headline || fable || short
      ? columns.map(([key]) => row[key] ? sidebarLimit(name, row[key]) : '<span aria-hidden="true"></span>') : [];
  }
  if (short) return [sidebarLimit(name, short, '5h'), headline ? sidebarLimit(name, headline, WEEK_LABEL) : ''];
  return headline ? [sidebarLimit(name, headline)] : [];
}

// A login's name, and its computer when it is not on all of them.
function titleWithComputer(provider) {
  const computer = provider.place ? !provider.place.everywhere && provider.place.computer : provider.computer;
  return providerName(provider) + (computer ? ` on ${computer.name}` : '');
}

function usageTooltipId(provider) {
  return `usage-tooltip-${provider.provider}${provider.account ? `-${provider.account.replace(/[^\w-]/g, '')}` : ''}${provider.computer ? `-on-${provider.computer.id}` : ''}`;
}

function providerRowHtml(row, dense, columns, floating) {
  const { provider, headline, short, beside } = row;
  const name = providerName(provider);
  const title = titleWithComputer(provider);
  const plugin = isPluginRow(provider);
  const id = usageTooltipId(provider);
  const sources = provider.usageSources || id;
  const label = `${title} subscription usage`;
  const balance = !headline && provider.status === 'available' ? balanceValue(provider) : null;
  const stale = plugin && (headline || balance) && provider.stale;
  const age = stale && Number.isFinite(Date.parse(provider.checkedAt)) && compactAge(new Date(provider.checkedAt));
  const staleLabel = provider.updating ? 'Updating…' : age && age !== 'now' ? `Stale · ${age} ago` : 'Stale';
  let identity = provider.repeated ? '' : `<span class="usage-row-label">${esc(name)}</span>`;
  if (plugin) {
    // No heading names a plugin's batteries, so its own row does.
    const holds = headline ? [headline, beside].filter(Boolean).map(window => window.label).join(' · ') : '';
    const verified = headline && provider.creditSetup && provider.mcpVerifiedAt;
    identity = `<span class="usage-row-identity">${identity}${holds ? `<span class="usage-row-holds">${esc(holds)}</span>` : ''}${
      verified ? '<span class="usage-credit-status">MCP verified</span>' : ''}</span>`;
  }
  const place = provider.place;
  const computer = place && (provider.repeated || !place.everywhere) ? laptopLabel(place.computer, false) : '';
  identity = provider.repeated ? computer + identity : identity + computer;
  const limits = rowLimits(row, dense, columns).join('');
  let left = '<span class="usage-row-unavailable">Unavailable</span>';
  if (balance) left = `<span class="usage-row-balance">${esc(balance.text)}</span>`;
  else if (limits) left = `<span class="usage-limits${dense || plugin ? ' usage-joined' : ''}">${limits}</span>${!dense && headline && !short ? sidebarReset(headline) : ''}`;
  // The floating monitor has room for a native tooltip. Account controls and
  // reset confirmations belong in the full window, once docked again.
  const detail = floating ? [title, ...reportedWindows(provider).map(w =>
    `${w.label}: ${w.remainingPercent}% left, ${resetText(w.resetsAt)}`), provider.message].filter(Boolean).join('\n') : '';
  return `<div class="usage-row${plugin ? ' usage-plugin' : ''}${provider.repeated ? ' usage-child' : ''}" role="group" aria-label="${esc(label)}" ${floating ? `title="${esc(detail)}"` : `tabindex="0" aria-describedby="${id}" data-usage-sources="${esc(sources)}"`}>
    <div class="usage-row-name">${identity}${stale ? `<span class="usage-credit-status">${staleLabel}</span>` : ''}${floating ? '' : tooltipHtml(provider, id, headline)}</div>
    ${(!floating && creditActionHtml(provider)) || left}
    </div>`;
}

function hasHeadlineWindows(provider) {
  return Array.isArray(provider.windows) &&
    provider.windows.some(window => isHeadline(provider, window) && typeof window.remainingPercent === 'number' && Number.isFinite(window.remainingPercent));
}

function windowState(window, maximumFractionDigits = 1) {
  const remaining = Math.max(0, Math.min(100, window.remainingPercent));
  const elapsed = Boolean(window.resetsAt) && new Date(window.resetsAt).getTime() <= Date.now();
  return {
    remaining, elapsed,
    percent: new Intl.NumberFormat(undefined, { maximumFractionDigits }).format(remaining),
    level: elapsed ? '' : ` usage-level-${usageLevel(remaining)}${remaining === 0 ? ' usage-exhausted' : ''}`,
  };
}

const sentence = text => text.charAt(0).toUpperCase() + text.slice(1);

// WebKit, which Orc.app renders in, paints a <meter> its own green whatever
// the stylesheet says. So the wrapper draws the bar in the level's colour and
// the meter stays for assistive tech, as in the sidebar's battery.
function usageBarHtml(remaining, percent, label) {
  return `<span class="login-bar" style="--usage-fill: ${remaining}%"><meter min="0" max="100" value="${remaining}" aria-label="${esc(label)}" aria-valuetext="${esc(percent)}% left"></meter></span>`;
}

// A login with nothing left in the window its bar shows needs the user: to
// wait, switch login or spend a reset.
function usageExhausted(provider) {
  const headline = provider?.status === 'available' ? headlineWindow(provider) : null;
  return Boolean(headline) && headline.remainingPercent <= 0 && !windowState(headline).elapsed;
}

// The middle of a login's card: the window its sidebar bar shows, when that
// resets and when the plan renews.
function usageMeterHtml(provider) {
  const name = providerName(provider);
  const headline = provider.status === 'available' ? headlineWindow(provider) : null;
  const renewal = renewalSettingHtml(provider);
  if (!headline) {
    const note = provider.status === 'available' && hasHeadlineWindows(provider)
      ? 'All weekly windows are turned off. Open this login to count one in the bar.'
      : `Unavailable. ${provider.message || 'Weekly usage is not reported.'}`;
    return `<div class="login-meter"><p class="login-meter-note">${esc(note)}</p>${renewal ? `<div class="login-meter-foot"><div class="login-dots">${renewal}</div></div>` : ''}</div>`;
  }
  const { remaining, percent, elapsed, level } = windowState(headline);
  const foot = [`<span>${elapsed ? 'Awaiting next check' : esc(sentence(resetText(headline.resetsAt)))}</span>`,
    provider.stale ? `<span>${esc(`Showing the check from ${dateText(provider.checkedAt) || 'earlier'}. ${provider.message || ''}`.trim())}</span>` : '',
    renewal].filter(Boolean).join(' ');
  return `<div class="login-meter${level}">
    <div class="login-meter-top"><span>${esc(headline.label)}</span>${elapsed ? '<span class="login-meter-passed">Reset passed</span>' : `<strong>${esc(percent)}% left</strong>`}</div>
    ${elapsed ? '' : usageBarHtml(remaining, percent, `${name} allowance remaining, ${headline.label}`)}
    <div class="login-meter-foot"><div class="login-dots">${foot}</div></div></div>`;
}

// Every window a login reports, inside its opened card. A model's own weekly
// window carries the switch that counts it in the bar.
function usageWindowsHtml(provider) {
  const windows = provider.status === 'available' && Array.isArray(provider.windows)
    ? provider.windows.filter(window => typeof window?.remainingPercent === 'number' && Number.isFinite(window.remainingPercent)) : [];
  if (!windows.length) return '';
  // A plain agy weekly allowance is already in the summary. Model limits
  // still need their switches, even if there is only one.
  const headline = provider.provider === 'agy' ? headlineWindow(provider) : null;
  const details = windows.filter(window => window !== headline || excludable(window));
  if (!details.length) return '';
  const name = providerName(provider);
  return `<div class="login-windows" role="group" aria-label="${esc(name)} usage windows">${details.map(window => {
    const { remaining, percent, elapsed, level } = windowState(window);
    const when = elapsed ? 'reset passed; check again' : resetText(window.resetsAt);
    const toggle = windowToggleHtml(provider, window, 'Counts in headline');
    return `<div class="login-window${level}${excluded(provider, window) ? ' usage-window-excluded' : ''}">
      <span class="login-window-label">${esc(window.label)}</span>
      ${usageBarHtml(remaining, percent, `${name} ${window.label} allowance remaining`)}
      <strong${toggle ? ` title="${esc(sentence(when))}"` : ''}>${esc(percent)}% left${toggle ? `<span class="sr-only">, ${esc(when)}</span>` : ''}</strong>
      <span class="login-window-when">${toggle || esc(when)}</span></div>`;
  }).join('')}</div>`;
}

function allowanceFootHtml(facts) {
  const shown = facts.filter(Boolean);
  return shown.length ? `<div class="login-meter-foot"><div class="login-dots">${shown.map(fact => `<span>${esc(fact)}</span>`).join(' ')}</div></div>` : '';
}

// One allowance: what it is and what is left, a bar, then when it refills.
function allowanceWindowHtml(provider, window, { title = window.label, left = '', facts = [] } = {}) {
  const { remaining, percent, elapsed, level } = windowState(window);
  const refills = elapsed ? 'Awaiting next check' : sentence(resetText(window.resetsAt).replace(/^resets/, 'refills'));
  return `<div class="login-meter${level}">
    <div class="login-meter-top"><span>${esc(title)}</span>${elapsed ? '<span class="login-meter-passed">Reset passed</span>' : left || `<strong>${esc(percent)}% left</strong>`}</div>
    ${elapsed ? '' : usageBarHtml(remaining, percent, `${providerName(provider)} allowance remaining, ${window.label}`)}
    ${allowanceFootHtml([refills, ...facts])}</div>`;
}

// A plugin's allowance: no login to manage, so it
// sits in the Other allowances card.
function allowanceHtml(provider) {
  const available = provider.status === 'available';
  const headline = available ? headlineWindow(provider) : null;
  const beside = headline && besideWindow(provider);
  const balance = available ? balanceValue(provider) : null;
  const plan = planText(provider) ? `<span class="agent-account-plan" translate="no">${esc(planText(provider))}</span>` : '';
  const stale = provider.stale ? `Showing the check from ${dateText(provider.checkedAt) || 'earlier'}. ${provider.message || ''}`.trim() : '';
  let body;
  if (headline) {
    const credits = pluginCreditsValue(provider.credits);
    // What is true of the whole check goes under its first allowance.
    body = allowanceWindowHtml(provider, headline, {
      title: headline.label + (provider.creditSetup ? ' API key credits' : ''),
      left: credits ? `<strong title="${esc(credits.text)}">${esc(credits.strong)} credits left</strong>` : '',
      facts: [balance && `${balance.strong} credits left`, stale],
    }) + (beside ? allowanceWindowHtml(provider, beside) : '');
  } else if (balance) {
    body = `<div class="login-meter"><div class="login-meter-top"><span>Credits</span><strong>${esc(balance.text)}</strong></div>${allowanceFootHtml([stale])}</div>`;
  } else {
    body = `<p class="login-meter-note">Unavailable. ${esc(provider.message || 'Its allowance is not reported.')}</p>${creditActionHtml(provider)}`;
  }
  return `<div class="login-allowance" data-settings-anchor="${esc(summaryAnchor(provider))}">
    <div class="login-allowance-who"><span class="login-allowance-name">${esc(providerName(provider))}</span>${plan}</div>${body}</div>`;
}

const REFRESH_MS = 60000;
const RECONNECT_GRACE_MS = 2000;
let providers = null;
let failed = false;
let checkedAt = null;
let request = null;
let requestedAt = 0;
let timer = null;
// Held until startProviderUsage: Settings can draw the Accounts card before
// plugins have started, when a first check would not yet know their rows.
let suspended = true;
let geminiEnabled = false;

function syncGemini() {
  const enabled = Boolean(harnessFor('gemini'));
  if (enabled === geminiEnabled) return;
  geminiEnabled = enabled;
  if (!enabled) {
    editingRenewals.delete('agy');
    renewalDrafts.delete('agy');
    renewalMessages.delete('agy');
    if (providers?.some(provider => provider.provider === 'agy')) {
      providers = providers.filter(provider => provider.provider !== 'agy');
      renderUsage();
    }
    return;
  }
  checkedAt = null;
  if (request && !redeemingKey) stopRequest();
  refreshUsage();
}

// An agent that is not installed, and a signed-out Codex, stay out of the
// sidebar list, freeing a row slot; Settings → Account keeps their cards. So
// does a plugin switched off there.
function visibleInSidebar(provider) {
  if (isPluginRow(provider)) return !usageHidden(provider);
  return provider.missing !== true && !(provider.provider === 'codex' && provider.signedOut === true);
}

// The original page owns the one-minute poll, including linked computers.
// Move the summary only after the other window says it can display it.
let usageWindow = null;
function bindUsageWindow(panel) {
  const native = window.webkit?.messageHandlers?.orcFloatingPanel;
  if (native ? isOtherComputerWindow() : isOrcApp() && !window.orcNativeWindow?.usagePopup) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'usage-pop-out';
  button.title = 'Pop out usage';
  button.setAttribute('aria-label', button.title);
  button.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M14 3h7v7M21 3 10 14"/></svg>';
  panel.prepend(button);
  const id = 'orc-usage';
  let popup, timeout, closed;
  function dock(focus = false) {
    clearTimeout(timeout);
    clearInterval(closed);
    if (native && button.disabled) native.postMessage({ action: 'close', id });
    popup?.close();
    popup = usageWindow = null;
    button.disabled = false;
    panel.classList.remove('usage-detached');
    if (focus) button.focus({ preventScroll: true });
  }
  function receive(type) {
    if (!button.disabled) return;
    if (type === 'dock') return dock(true);
    if (type !== 'ready') return;
    if (panel.hidden) return dock();
    clearTimeout(timeout);
    usageWindow = { dock, draw(rows, dense) {
      const html = rows && sidebarSummaryHtml(rows, dense, true);
      if (!html) return dock();
      const payload = { type: 'usage', html, dense };
      if (native) native.postMessage({ action: 'send', id, payload });
      else popup.postMessage(payload, location.origin);
    } };
    panel.classList.add('usage-detached');
    renderUsage();
  }
  if (native) window.addEventListener('orc-floating-panel', ({ detail }) => {
    if (detail?.id === id) receive(detail.type);
  });
  else window.addEventListener('message', event => {
    if (popup && event.source === popup && event.origin === location.origin) receive(event.data?.type);
  });
  window.addEventListener('pagehide', () => dock());
  button.onclick = () => {
    const height = panel.offsetHeight + (panel.querySelector('[data-usage-summary] > .usage-headings') ? 4 : 26);
    button.disabled = true;
    timeout = setTimeout(() => {
      dock(true);
      showToast('Could not open the usage window.');
    }, 8000);
    if (native) {
      native.postMessage({ action: 'show', id, path: '/usage', width: 320, height });
    } else {
      popup = window.open('/usage', '_blank', `popup,width=320,height=${Math.max(height, 100)}`);
      if (!popup) {
        dock(true);
        showToast('Allow pop-ups for Orc to open usage in a window.');
        return;
      }
      closed = setInterval(() => { if (popup.closed) dock(true); }, 500);
    }
  };
}

function renderUsage() {
  const resetControl = ['[data-usage-redeem]', '[data-usage-auto-reset]']
    .find(selector => document.activeElement?.matches(selector));
  const resetFocusRoot = resetControl && document.activeElement.closest('#sidebar-usage');
  const resetFocusRow = resetFocusRoot && document.activeElement.closest('.usage-row')?.getAttribute('aria-label');
  const resetFocusKey = resetFocusRoot && document.activeElement.dataset.usageKey;
  const panel = document.getElementById('sidebar-usage');
  if (panel) {
    const target = panel.querySelector('[data-usage-summary]');
    if (target) {
      const active = target.contains(document.activeElement) ? document.activeElement : null;
      const focused = active?.closest('.usage-row')?.getAttribute('aria-describedby');
      const toggle = active?.dataset.usageWindowToggle;
      const rows = usageRows();
      const dense = rows?.length >= 4;
      target.classList.toggle('usage-dense', dense);
      target.innerHTML = rows ? sidebarSummaryHtml(rows, dense)
        : `<p class="settings-note">${failed ? 'Usage unavailable. Check everything again in Settings.' : 'Checking usage…'}</p>`;
      usageWindow?.draw(rows, dense);
      const row = focused && target.querySelector(`[data-usage-sources~="${CSS.escape(focused)}"]`);
      const control = toggle && Array.from(row?.querySelectorAll('[data-usage-window-toggle]') || []).find(item => item.dataset.usageWindowToggle === toggle);
      // The tooltip is hidden until its row holds focus, so focus the row first.
      if (row) row.focus();
      control?.focus();
    }
  }
  if (resetFocusRoot) {
    const row = Array.from(resetFocusRoot.querySelectorAll('.usage-row'))
      .find(item => item.getAttribute('aria-label') === (resetFocusRow || 'Codex subscription usage'));
    const selector = resetFocusKey ? `${resetControl}[data-usage-key="${CSS.escape(resetFocusKey)}"]:not(:disabled)` : `${resetControl}:not(:disabled)`;
    const button = (row || resetFocusRoot).querySelector(selector);
    (button || row)?.focus();
  }
  // Settings → Account redraws its login cards, keeping its own focus.
  document.dispatchEvent(new CustomEvent('orc:provider-usage'));
}

function scheduleRefresh(delay = REFRESH_MS) {
  clearTimeout(timer);
  timer = null;
  if (suspended) return;
  timer = setTimeout(() => {
    timer = null;
    refreshUsage(false, { fromTimer: true });
  }, Math.max(1, delay));
}

function usageProviders(data) {
  const list = Array.isArray(data?.providers) ? data.providers : [];
  const claude = list.filter(item => item?.provider === 'claude');
  const codex = list.filter(item => item?.provider === 'codex');
  const agy = list.filter(item => item?.provider === 'agy');
  const plugins = list.filter(item => item && !CORE_PROVIDERS.has(item.provider));
  if (codex.filter(item => !item.account).length !== 1 || agy.length > 1 || claude.filter(item => !item.account).length !== 1 ||
      new Set(plugins.map(item => item.provider)).size !== plugins.length ||
      plugins.some(item => typeof item.provider !== 'string' || typeof item.label !== 'string' || !item.label) ||
      claude.length + codex.length + agy.length + plugins.length !== list.length) throw new Error('Invalid usage response');
  return [...claude, ...codex, ...(geminiEnabled ? agy : []), ...plugins];
}

async function readUsage(force, controller) {
  const url = `/api/provider-usage${force ? '?refresh=1' : ''}`;
  const read = headers => fetch(url, { headers, cache: 'no-store', signal: controller.signal });
  const arrival = !force && !providers && !preview;
  const live = { 'X-Orc-Link-Refresh': '1' };
  const offline = response => response.headers.has('X-Orc-Link-Offline');
  const saved = response => offline(response) || response.headers.get('X-Orc-Link-Stale') === '1';
  let response = await read(arrival ? { 'X-Orc-Link-Arrival': '1' } : live);
  if (arrival && response.ok && saved(response)) {
    try {
      const data = await response.json();
      if (request !== controller) return;
      preview = { ...data, providers: usageProviders(data), hidden: listed(data.hiddenUsage) };
    } catch { /* A broken preview must not suppress the live check. */ }
    if (offline(response)) throw new Error('Laptop offline');
    if (preview) renderUsage();
    response = await read(live);
  }
  if (!response.ok || saved(response)) throw new Error('No live usage');
  return response.json();
}

async function refreshUsage(force = false, { fromTimer = false } = {}) {
  if (request || suspended || redeemingKey) return;
  if (!force && !fromTimer && checkedAt !== null) {
    const elapsed = Date.now() - checkedAt;
    if (elapsed < REFRESH_MS) {
      if (!timer) scheduleRefresh(elapsed < 0 ? REFRESH_MS : REFRESH_MS - elapsed);
      return;
    }
  }
  clearTimeout(timer);
  timer = null;
  const controller = new AbortController();
  request = controller;
  requestedAt = Date.now();
  const autoRevision = autoResetRevision;
  const hiddenAt = hiddenRevision;
  const manualAt = manualResetsRevision();
  const timeout = setTimeout(() => controller.abort(), 25000);
  renderUsage();
  refreshLinked();
  try {
    const data = await readUsage(force, controller);
    if (request !== controller) return;
    const next = usageProviders(data);
    if (manualAt !== manualResetsRevision()) {
      // This check began before a save, so its counts are older than the page's.
      for (const row of next.filter(item => item.provider === 'claude')) {
        const shown = providers?.find(item => accountKey(item) === accountKey(row));
        if (shown) row.manualResets = shown.manualResets;
      }
    }
    setRemindersOn(data.reminders);
    providers = next;
    preview = null;
    applyExcluded(data.excludedWindows);
    if (hiddenAt === hiddenRevision) applyHidden(data.hiddenUsage);
    if (autoRevision === autoResetRevision) applyAutoReset(data.codexAutoReset, data.codexAutoResets, data.claudeAutoResets);
    observeUsageForEarlyReset(next, { excludedKeys: excludedWindows, providerName, signInOf: autoResetFor });
    failed = false;
    if (data.excludedWindows !== undefined) moveLegacyExcluded(data.excludedWindows);
  } catch (_) {
    if (request !== controller) return;
    if (providers?.some(provider => provider.status === 'available' || provider.creditSetup)) {
      providers = providers.map(provider => provider.status !== 'available' || provider.stale ? provider
        : { ...provider, stale: true, message: 'Could not reach Orc to check usage.' });
    } else {
      // agy is left out: its row exists only while agy is signed in.
      providers = [{ provider: 'claude', status: 'unavailable', windows: [] },
        { provider: 'codex', status: 'unavailable', windows: [] }];
      failed = true;
    }
  } finally {
    clearTimeout(timeout);
    if (request !== controller) return;
    request = null;
    checkedAt = Date.now();
    renderUsage();
    scheduleRefresh(REFRESH_MS);
  }
}

function focusRenewal(root, key, selector) {
  const form = Array.from(root.querySelectorAll('[data-renewal-form]')).find(item => item.dataset.account === key);
  const control = form?.querySelector(selector);
  control?.focus();
  return control;
}

function cancelRenewal(root, key) {
  if (renewalSaving.has(key)) return;
  editingRenewals.delete(key);
  renewalDrafts.delete(key);
  renewalMessages.delete(key);
  renderUsage();
  focusRenewal(root, key, '[data-renewal-edit]');
}

// Settings → Account's login cards hold each plan's renewal day. `root` is
// the element they are drawn in.
function mountSettings(root) {
  loadStyle('/provider-usage.css');
  root.onchange = manualResetsInput;
  root.oninput = event => {
    manualResetsInput(event);
    const form = event.target.closest('[data-renewal-form]');
    if (form && event.target.matches('[data-renewal-input]')) renewalDrafts.set(form.dataset.account, event.target.value);
  };
  // Settings is one <form>, and unhandled Escape closes a mobile sidebar (core.js).
  root.onkeydown = event => {
    manualResetsKey(root, event);
    const form = event.target.closest('[data-renewal-form]');
    if (!form || event.isComposing) return;
    if (event.key === 'Enter' && event.target.matches('[data-renewal-input]')) {
      event.preventDefault();
      submitRenewal(form);
    } else if (event.key === 'Escape' && editingRenewals.has(form.dataset.account)) {
      event.preventDefault();
      cancelRenewal(root, form.dataset.account);
    }
  };
  root.onclick = event => {
    manualResetsClick(root, event);
    const form = event.target.closest('[data-renewal-form]');
    if (!form) return;
    const key = form.dataset.account;
    if (event.target.closest('[data-renewal-edit]')) {
      editingRenewals.add(key);
      renewalMessages.delete(key);
      renderUsage();
      focusRenewal(root, key, '[data-renewal-input]')?.select();
    } else if (event.target.closest('[data-renewal-save]')) submitRenewal(form);
    else if (event.target.closest('[data-renewal-clear]')) saveRenewalDay(key, null);
    else if (event.target.closest('[data-renewal-cancel]')) cancelRenewal(root, key);
  };
  renderUsage();
  if (typeof afterFirstPaint === 'function') afterFirstPaint(() => refreshUsage());
  else refreshUsage();
}

function stopRequest() {
  clearTimeout(timer);
  timer = null;
  const pending = request;
  request = null;
  pending?.abort();
}

// The rows sit at the foot of the sidebar unless Settings → Account turns
// Show usage in sidebar off (`ui.showUsage`).
// provider-usage.css loads on demand, so the rows stay hidden until it has.
let usageStyled = false;
function showSidebarUsage(shown, fiveHour = globalThis.ORC_SHOW_FIVE_HOUR_LIMITS) {
  globalThis.ORC_SHOW_USAGE = shown;
  if (fiveHour !== globalThis.ORC_SHOW_FIVE_HOUR_LIMITS) {
    globalThis.ORC_SHOW_FIVE_HOUR_LIMITS = fiveHour;
    renderUsage();
  }
  const panel = document.getElementById('sidebar-usage');
  if (panel) panel.hidden = !shown || !usageStyled;
  if (!shown) usageWindow?.dock();
}

bindManualResets({ find: key => providers?.find(item => accountKey(item) === key), render: renderUsage });

export const mountUsageSettings = mountSettings;
export const refreshProviderUsage = refreshUsage;
export { allowanceHtml, isPluginRow as isPluginUsage, providerName as usageName, showSidebarUsage, usageExhausted, usageLoginKey, usageMeterHtml, usageStripHtml, usageWindowsHtml };

// What the last check found: `providers` is null until the first one ends,
// and `checkedAt` is when it did, by this browser's clock.
export function usageSnapshot() {
  return { providers, failed, checking: Boolean(request), checkedAt };
}

export function startProviderUsage() {
  const panel = document.getElementById('sidebar-usage');
  bindUsageWindow(panel);
  loadStyle('/provider-usage.css').then(() => {
    usageStyled = true;
    showSidebarUsage(window.ORC_SHOW_USAGE !== false);
  });
  suspended = false;
  // focusin has no on* property, so it needs a listener.
  panel.addEventListener('focusin', event => event.target.closest('.usage-row')?.classList.remove('usage-tooltip-dismissed'));
  panel.addEventListener('mouseover', event => {
    const row = event.target.closest('.usage-row');
    if (row && !row.contains(event.relatedTarget)) row.classList.remove('usage-tooltip-dismissed');
  });
  geminiEnabled = Boolean(harnessFor('gemini'));
  document.addEventListener('click', event => {
    const redeem = event.target.closest('[data-usage-redeem]');
    if (redeem) {
      showResetConfirmation(null, {
        account: redeem.dataset.usageRedeem || '',
        usageKey: redeem.dataset.usageKey || 'codex',
        provider: redeem.dataset.usageProvider || 'codex',
      });
    }
    const autoReset = event.target.closest('[data-usage-auto-reset]');
    if (autoReset && !autoResetSaving) {
      const provider = autoReset.dataset.usageProvider || 'codex';
      const key = autoReset.dataset.usageKey || provider;
      const account = autoReset.dataset.usageAutoReset || (provider === 'codex' ? codexAutoReset?.account : null);
      const status = provider === 'claude'
        ? claudeAutoResets[key] || (account && Object.values(claudeAutoResets).find(s => s.account === account))
        : codexAutoResets[key] || (account && Object.values(codexAutoResets).find(s => s.account === account)) || codexAutoReset;
      if (status?.account) {
        autoReset.focus();
        if (status.enabled) saveAutoReset(status.account, false, provider);
        else showResetConfirmation({ account: status.account, provider });
      }
    }
    if (event.target.closest('[data-credit-retry]')) refreshUsage(true);
    const settings = event.target.closest('[data-usage-settings]');
    if (settings) {
      const setup = settings.dataset.creditSetup;
      if (setup && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        const row = providers?.find(item => item.provider === setup);
        if (row) prepareCreditSetup(row);
      }
      // The pointer is still over the tooltip, which would stay open over Settings.
      settings.closest('.usage-row')?.classList.add('usage-tooltip-dismissed');
    }
    const windowToggle = event.target.closest('[data-usage-window-toggle]');
    if (windowToggle) {
      windowToggle.focus();
      setExcluded(windowToggle.dataset.usageWindowToggle, windowToggle.getAttribute('aria-checked') === 'true');
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') document.querySelectorAll('.usage-row').forEach(row => row.classList.add('usage-tooltip-dismissed'));
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshUsage(); });
  window.addEventListener('focus', () => { if (!document.hidden) refreshUsage(); });
  window.addEventListener('orc-config-changed', event => applySavedConfig(event.detail?.config));
  window.addEventListener('orc:account-names', () => {
    checkedAt = null;
    refreshUsage();
  });
  // A new login makes the usage read for the old one wrong, not just old.
  const refreshLoginUsage = () => {
    preview = null;
    if (request && !redeemingKey) stopRequest();
    refreshUsage(true);
  };
  window.addEventListener('orc:account-sign-in', refreshLoginUsage);
  window.addEventListener('orc:secret-changed', refreshLoginUsage);
  // Settings can discover a Codex logout before the next sidebar poll.
  let signedOutCodex = new Set();
  document.addEventListener('orc:agent-accounts', event => {
    const previous = signedOutCodex;
    signedOutCodex = new Set((event.detail?.accounts || [])
      .filter(row => row.provider === 'codex' && (row.state === 'signin' || row.state === 'missing'))
      .map(row => 'codex:' + row.account));
    if ((preview?.providers || providers)?.some(item => item.provider === 'codex' && !item.signedOut
      && signedOutCodex.has(usageLoginKey(item)) && !previous.has(usageLoginKey(item)))) refreshLoginUsage();
  });
  // A check that failed while Orc restarted would show Unavailable until the
  // next one, a minute on, so check again now. One sent to the old server
  // gives way; one sent just now, for the run list's or the event stream's
  // copy of this signal, is kept.
  document.addEventListener('orc-viewer-reconnected', () => {
    if (redeemingKey || (request && Date.now() - requestedAt < RECONNECT_GRACE_MS)) return;
    stopRequest();
    checkedAt = null;
    refreshUsage();
  });
  document.addEventListener('orc:linked-runs', syncLinked);
  syncLinked();
  window.addEventListener('orc-plugins-changed', syncGemini);
  window.addEventListener('pagehide', () => {
    suspended = true;
    stopRequest();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    suspended = false;
    geminiEnabled = Boolean(harnessFor('gemini'));
    checkedAt = null;
    refreshUsage();
  });
  renderUsage();
  startEarlyResetWatcher();
  if (typeof afterFirstPaint === 'function') afterFirstPaint(() => refreshUsage());
  else refreshUsage();
}
