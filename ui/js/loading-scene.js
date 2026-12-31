import { esc } from './dom-text.js';
import { loadStyle } from './lazy-css.js';

// The small animation a big screen shows while it reads what it holds
// (ui/loading-scenes.css). A screen with no drawing here gets the spinner and
// its words. A wait of one line inside a screen takes the `is-waiting` class.

const times = (values, html) => values.map((value, index) => html(value, index)).join('');

const PLUG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3v4M15 3v4M6 7h12v4a6 6 0 0 1-6 6 6 6 0 0 1-6-6V7Z"/><path d="M12 17v4"/></svg>';
const TILES = 7;

// The plugins that are on, whose icons Orc serves before the hub has its list.
function pluginTiles() {
  const icons = (globalThis.ORC_APP_PLUGINS?.plugins || [])
    .filter(plugin => plugin.installed && plugin.enabled && plugin.base && plugin.icon && !plugin.hidden)
    .slice(0, TILES).map(plugin => `<img src="${esc(plugin.base + plugin.icon)}" alt="">`);
  while (icons.length < TILES) icons.push(PLUG);
  // Two copies, so only opacity has to move between grey and colour.
  return `<span class="ls-tiles">${times(icons, (icon, i) => `<span style="--i:${i}"><i>${icon}</i><i>${icon}</i></span>`)}</span>`;
}

const STEP_ICONS = [
  '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  '<path d="M13 3 5 13.5h6L10 21l9-11h-6.5Z"/>',
  '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
];

const SCENES = {
  plugins: pluginTiles,
  // A working week: each day's meetings drop in.
  calendar: () => `<span class="ls-days">${times(['M14', 'T22', 'W10', 'T26', 'F16'], (day, i) =>
    `<span data-day="${day[0]}" style="--i:${i};--h:${day.slice(1)}px"><i></i></span>`)}</span>`,
  // A branch grows out of main, takes a commit and merges back.
  'pull-requests': () => `<span class="ls-tree"><svg viewBox="0 0 210 58"><path d="M8 46H202"/><circle cx="44" cy="46" r="5"/><circle cx="166" cy="46" r="5"/></svg>
    <span class="ls-branch"><svg viewBox="0 0 210 58"><path d="M49 45C62 42 60 14 78 14H132C150 14 148 42 161 45"/><circle cx="105" cy="14" r="5"/></svg></span></span>`,
  // A time comes, the work runs, it is done.
  automations: () => `<span class="ls-steps">${times(STEP_ICONS, (icon, i) =>
    `<span style="--i:${i}"><i></i><svg viewBox="0 0 24 24">${icon}</svg></span>`)}</span>`,
  // A safe's dial finds its numbers.
  vaults: () => `<svg class="ls-dial" viewBox="0 0 72 72"><circle cx="36" cy="36" r="33"/><g>${times([...Array(12)], (_, i) =>
    `<path d="M36 9v${i % 3 ? 4 : 8}" transform="rotate(${i * 30} 36 36)"/>`)}<circle cx="36" cy="36" r="11"/><path class="ls-hand" d="M36 29V18"/></g></svg>`,
  activity: () => `<span class="ls-bars">${times([18, 30, 24, 42, 34, 50, 40], (height, i) => `<i style="--i:${i};--h:${height}px"></i>`)}</span>`,
  plan: () => `<span class="ls-lines">${times([92, 124, 76], (width, i) =>
    `<span style="--i:${i};--w:${width}px"><svg viewBox="0 0 16 16"><rect x="1" y="1" width="14" height="14" rx="4"/><path d="m4.5 8.3 2.4 2.4 4.8-5.2"/></svg><i></i></span>`)}</span>`,
  // Chat: an ask, then the agent's replies.
  run: () => `<span class="ls-chat">${times([84, 128, 104], (width, i) => `<i style="--i:${i};--w:${width}px"></i>`)}</span>`,
};

export function loadingSceneHtml(scene, text) {
  const draw = Object.hasOwn(SCENES, scene) && SCENES[scene];
  if (!draw) return `<p class="is-waiting loading-line" role="status">${esc(text)}</p>`;
  loadStyle('/loading-scenes.css');
  return `<div class="loading-scene" data-scene="${scene}"><span class="ls-art" aria-hidden="true">${draw()}</span><p role="status">${esc(text)}</p></div>`;
}
