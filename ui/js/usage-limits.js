// The sidebar and Hive's standalone window read the same allowances. Keep
// this independent of the sidebar's DOM, polling and account controls.
import { esc } from './dom-text.js';

const NUMBER_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
export const CORE_PROVIDERS = new Set(['claude', 'codex', 'agy']);

export function isPluginRow(provider) {
  return !CORE_PROVIDERS.has(provider.provider);
}

// Extra Claude logins are named by their config folder: ~/.claude-two reads
// as "Claude 2". A name given in Settings → Account wins.
export function providerName(provider) {
  if (typeof provider.name === 'string' && provider.name) return provider.name;
  if (typeof provider.account === 'string' && provider.account) {
    const base = provider.provider === 'codex' ? 'Codex' : 'Claude';
    const suffix = provider.account.replace(/^\.(?:claude|codex)-/, '');
    return `${base} ${NUMBER_WORDS[suffix.toLowerCase()] ?? suffix}`;
  }
  if (isPluginRow(provider)) return provider.label;
  return { claude: 'Claude', agy: 'Gemini' }[provider.provider] || 'Codex';
}

export function accountKey(provider) {
  return provider.account ? `${provider.provider}:${provider.account}` : provider.provider;
}

function isWeekly(window) {
  return typeof window?.label === 'string' &&
    (window.label === 'Weekly' || window.label.startsWith('Weekly · ') || window.label.endsWith(' · Weekly'));
}

// The window the sidebar bar shows: a weekly allowance for the agent
// subscriptions, a plugin's first window.
export function isHeadline(provider, window) {
  return isPluginRow(provider) ? window === provider.windows?.[0] : isWeekly(window);
}

export function windowKey(provider, window) {
  return `${accountKey(provider)}|${window.label}`;
}

export function excludable(window) {
  return isWeekly(window) && window.label !== 'Weekly';
}

export function excluded(provider, window, excludedWindows) {
  return excludable(window) && (provider.excludedThere || excludedWindows).has(windowKey(provider, window));
}

export function reportedWindows(provider) {
  return (Array.isArray(provider.windows) ? provider.windows : []).filter(window => Number.isFinite(window?.remainingPercent));
}

function lowestWindow(provider, include) {
  return reportedWindows(provider).filter(include)
    .reduce((lowest, window) => !lowest || window.remainingPercent < lowest.remainingPercent ? window : lowest, null);
}

function isFableWindow(window) {
  return window.label === 'Weekly · Fable';
}

export function headlineWindow(provider, excludedWindows, separateFable = false) {
  return lowestWindow(provider, window => isHeadline(provider, window) &&
    !(separateFable && isFableWindow(window)) && !excluded(provider, window, excludedWindows));
}

// A plugin's second allowance, drawn to the right of its first when the plugin
// marks it `sidebar: true`.
export function besideWindow(provider) {
  if (!isPluginRow(provider)) return null;
  return reportedWindows(provider).find(window => window.sidebar === true && !isHeadline(provider, window)) || null;
}

function fiveHourWindow(provider, excludedWindows) {
  if (globalThis.ORC_SHOW_FIVE_HOUR_LIMITS === false || isPluginRow(provider)) return null;
  return lowestWindow(provider, window => {
    if (window.label === '5-hour') return true;
    if (typeof window.label !== 'string' || !window.label.endsWith(' · 5-hour')) return false;
    return !excluded(provider, { label: window.label.replace(/5-hour$/, 'Weekly') }, excludedWindows);
  });
}

export function usageLimits(provider, excludedWindows, dense = false) {
  const available = provider.status === 'available';
  const separateFable = dense && available && provider.provider === 'claude';
  return {
    provider,
    headline: available && headlineWindow(provider, excludedWindows, separateFable),
    fable: separateFable && lowestWindow(provider, window => isFableWindow(window) && !excluded(provider, window, excludedWindows)),
    short: available && fiveHourWindow(provider, excludedWindows),
    beside: available && besideWindow(provider),
  };
}

// Headings and cells use the same order, including blanks for missing limits.
export function usageColumns(rows) {
  return [['fable', 'Fable'], ['short', '5h'], ['headline', 'Weekly']]
    .filter(([key]) => rows.some(row => !isPluginRow(row.provider) && row[key]));
}

export function windowState(window, maximumFractionDigits = 1) {
  const remaining = Math.max(0, Math.min(100, window.remainingPercent));
  const elapsed = Boolean(window.resetsAt) && new Date(window.resetsAt).getTime() <= Date.now();
  const level = remaining > 50 ? 'high' : remaining >= 20 ? 'medium' : 'low';
  return {
    remaining, elapsed,
    percent: new Intl.NumberFormat(undefined, { maximumFractionDigits }).format(remaining),
    level: elapsed ? '' : ` usage-level-${level}${remaining === 0 ? ' usage-exhausted' : ''}`,
  };
}

// WebKit can drop author styles from a meter's track and paint its grey
// default, so the wrapper draws the battery and a meter inside it stays for
// assistive tech.
export function batteryHtml(remaining, inside = '') {
  return `<span class="usage-battery" style="--usage-fill: ${remaining}%"${inside ? '' : ' aria-hidden="true"'}>${inside}</span>`;
}

const WEEK_LABEL = '<span class="usage-week">Weekly</span><span class="usage-week-short">Wk</span>';

function sidebarLimit(name, window, label = '') {
  const { remaining, elapsed, level, percent } = windowState(window, 0);
  const value = elapsed ? '<span class="usage-row-unavailable">Reset<span class="usage-passed"> passed</span></span>'
    : batteryHtml(remaining, `<meter min="0" max="100" value="${remaining}" aria-label="${esc(name + ' allowance remaining, ' + window.label)}" aria-valuetext="${esc(percent)}% left"></meter><span class="usage-row-percent" aria-hidden="true">${esc(percent)}</span>`);
  return `<span class="usage-limit${level}${elapsed ? ' usage-limit-passed' : ''}">${label ? `<span class="usage-period">${label}</span>` : ''}${value}</span>`;
}

// Each battery in a row, left to right: a plugin's own one or two, a cell
// under every heading, or in a short list the limits with their names.
export function rowLimits({ provider, headline, fable, short, beside }, dense, columns) {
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
