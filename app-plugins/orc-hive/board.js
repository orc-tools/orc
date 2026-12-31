// The numbers under the town. No DOM, so tests load it as it is.
import { esc } from '/js/dom-text.js';
import { modelLabel } from '/js/run-presentation.js';
import { isPluginRow, providerName, rowLimits, usageColumns, usageLimits } from '/js/usage-limits.js';
import { costTokens } from '/js/waterfall-model.js';

const HOURS = 6;
const POINT = 300;
const clock = seconds => new Date(seconds * 1000).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
/** What stands for a number nobody has counted yet. */
const UNKNOWN = '–';

// Allowances belong to accounts, not runs. Never add them together or draw
// them as shares of a total like Townlet's model chart.
export function usageHtml(data, computer, ampOnly) {
  if (!Array.isArray(data?.providers)) return '';
  const excluded = new Set(data?.excludedWindows);
  const providers = data.providers.filter(row => row?.status === 'available' && !row.signedOut && !row.missing && providerName(row)
    && !data.hiddenUsage?.includes(row.provider) && (!ampOnly || row.provider === 'amp'));
  const rows = providers.map(provider => usageLimits(provider, excluded, providers.length >= 4));
  const columns = usageColumns(rows);
  const body = rows.map(row => {
    const { provider, headline, beside } = row;
    const plugin = isPluginRow(provider);
    const balance = plugin && !headline && typeof provider.balance === 'string' && provider.balance;
    const limits = rowLimits(row, true, columns).join('');
    if (!limits && !balance) return '';
    const holds = plugin ? [headline?.label, beside?.label].filter(Boolean).join(' · ') : '';
    const name = esc(providerName(provider));
    return `<div class="usage-row">
      <span class="usage-row-name"><span class="usage-row-label">${name}</span>${holds ? `<span class="usage-row-holds">${esc(holds)}</span>` : ''}${provider.stale ? '<span class="usage-credit-status">Stale</span>' : ''}</span>
      ${balance ? `<span class="usage-row-balance">${esc(balance)}</span>` : `<span class="usage-limits usage-joined">${limits}</span>`}
    </div>`;
  }).join('');
  if (!body) return '';
  const label = `Usage left${computer ? ` · ${esc(computer)}` : ''}`;
  return `<div class="usage-row"><h3>${label}</h3><div class="usage-headings" aria-hidden="true">${columns.map(([, title]) => `<span>${title}</span>`).join('')}</div></div>${body}`;
}

/**
 * What the board shows, as Townlet's stats.
 * @param {any[]} places from districts()
 * @param {any} usage the feed's `usage`, or null before the first sample
 * @param {{ at: number }[]} merged from mergedToday()
 * @param {{ now?: number, money: (dollars: number) => string, rate?: number }} options `money` writes dollars the way Orc does, and `rate` is what one of them is in the currency it uses
 */
export function stats(places, usage, merged, { now = Date.now(), money, rate = 1 }) {
  const seconds = now / 1000;
  const since = usage && !usage.whole ? `since ${clock(usage.since)}` : 'today';
  const long = usage && usage.from <= seconds - HOURS * 3600 + POINT;
  const start = usage?.from ?? seconds;
  const marks = Array.from({ length: Math.floor(seconds / POINT) - Math.floor(start / POINT) + 1 }, (_, i) => (Math.floor(start / POINT) + i + 1) * POINT);
  const models = {};
  for (const [model, tokens] of Object.entries(usage?.models ?? {})) {
    const name = modelLabel(model) || model;
    models[name] = (models[name] ?? 0) + tokens;
  }
  return [
    // An empty history keeps Townlet from drawing a line through whatever it saw last.
    { id: 'agents', label: 'Agents working', value: places.reduce((sum, { crew }) => sum + crew.filter(({ state }) => state === 'working').length, 0), history: [] },
    { id: 'tokens', label: `Tokens a minute, ${long ? `last ${HOURS} hours` : `since ${clock(start)}`}`, value: usage?.rate ?? UNKNOWN, format: 'compact', history: usage?.rates ?? [] },
    { id: 'cost', label: `Cost ${since}`, value: usage ? money(usage.cost) : UNKNOWN, format: 'compact', history: (usage?.costs ?? []).map(cost => cost * rate) },
    { id: 'merged', label: 'Merged today', value: merged.length, history: merged.length ? marks.map(mark => merged.filter(({ at }) => at < mark).length) : [] },
    ...(Object.keys(models).length ? [{ id: 'models', label: `Models by tokens, ${since}`, value: models }] : []),
  ];
}

/**
 * The run that used the most since the last count, as a line for the ticker.
 * @param {any[]} places @param {Record<string, { tokens: number }>} before the feed's `used` a minute ago @param {Record<string, { tokens: number }>} used
 * @returns {{ text: string, place: string, state: string } | null}
 */
export function busiest(places, before, used) {
  let best = null;
  for (const place of places) {
    const more = before[place.id] && used[place.id] ? used[place.id].tokens - before[place.id].tokens : 0;
    if (more > (best?.more ?? 0)) best = { place, more };
  }
  return best && { text: `▲ ${costTokens(best.more)} tokens in a minute`, place: best.place.id, state: best.place.state };
}
