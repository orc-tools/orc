// What a vault wears in the sidebar, on its folder and in its bar: the picture
// the user gave it, or a drawing on a coloured tile. The sidebar's menus copy
// an icon's <svg> and nothing else, so every icon here is one <svg>.
import { esc } from '/js/core.js';
import { projectMonogram } from '/js/filters.js';
import { vaultHue } from './vault-helpers.js';

// [the words in a vault's name that pick it, what it is called, the hue of its tile, its lines]
const GLYPHS = {
  target: ['goal goals target okr objective aim quarter', 'Target', 320, 'M20 12a8 8 0 1 1-8-8M16 12a4 4 0 1 1-4-4M12 12l7-7M16.5 4.5V7.5H19.5'],
  check: ['audit review check quality test qa checklist', 'Check', 150, 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M8.2 12.3l2.7 2.7 5-5.5'],
  key: ['key keys security auth password login access secret', 'Key', 85, 'M12.5 11.5 20 4M17 7l2.5 2.5M8.5 11a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9'],
  calendar: ['day daily planner plan calendar week weekly schedule agenda standup meeting meetings prep', 'Calendar', 165, 'M4.5 6.5h15v13h-15zM8.5 4v4M15.5 4v4M4.5 11h15'],
  chat: ['catchup catch up chat 1:1 1:1s one talk squad sync', 'Conversation', 235, 'M4 5.5h16v11h-9L6.5 20v-3.5H4zM8 9.5h8M8 12.7h5'],
  buoy: ['support help desk care rota oncall on-call', 'Support', 50, 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M6 6l3.5 3.5M18 6l-3.5 3.5M6 18l3.5-3.5M18 18l-3.5-3.5'],
  trophy: ['win wins celebration celebrations brag award kudos praise', 'Trophy', 75, 'M8 4.5h8v5a4 4 0 0 1-8 0zM8 6H4.5c0 3 1.2 4.5 3.7 4.7M16 6h3.5c0 3-1.2 4.5-3.7 4.7M12 13.5V17M8.5 19.5h7M9.5 17h5'],
  chart: ['growth metric metrics stats report numbers revenue sales checkin check-in', 'Chart', 200, 'M4 19.5h16M6.5 16v-4M11 16V8.5M15.5 16v-6M20 16V5'],
  rocket: ['launch release ship rollout rocket start', 'Rocket', 30, 'M14 5c2-1.3 4-1.6 5.6-1.5.1 1.6-.2 3.7-1.5 5.7-1.5 2.2-4 4.2-6.8 5.8l-2.8-2.8C10.1 9.3 11.9 6.5 14 5M9 9.5l-3.7.6L3.5 12.5l4 .7M14.5 15l-.6 3.7-2.4 1.8-.7-4M5.5 16.5 4 20l3.5-1.5'],
  book: ['book books read reading learn learning study docs wiki guide', 'Book', 265, 'M12 6.5C10 5 7.5 4.5 4 4.5v13.5c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .5-8 2zM12 6.5V20'],
  bulb: ['idea ideas brainstorm think research spike', 'Bulb', 95, 'M9 17.5h6M10 20.5h4M8.7 14.5a6 6 0 1 1 6.6 0c-.5.5-.8 1.2-.8 3h-5c0-1.8-.3-2.5-.8-3'],
  heart: ['health fitness wellbeing love family personal', 'Heart', 10, 'M12 19.5S4 14.8 4 9.3A4.2 4.2 0 0 1 12 7.5a4.2 4.2 0 0 1 8 1.8c0 5.5-8 10.2-8 10.2'],
  house: ['house home move moving flat garden', 'House', 130, 'M4 11.5 12 4.5l8 7M6.5 9.5V19.5h11V9.5M10 19.5v-5h4v5'],
  money: ['money budget finance finances expense expenses invoice tax', 'Money', 145, 'M4 6.5h16v11H4zM12 9.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4M7 9.5v.01M17 14.5v.01'],
  plane: ['travel trip holiday vacation flight', 'Plane', 220, 'M20.5 3.5 3.5 10.5l6.5 3.5 3.5 6.5zM10 14l4-4'],
  bug: ['bug bugs incident incidents fix triage error', 'Bug', 25, 'M8 9.5a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM8 12H4M16 12h4M8.5 8 5.5 5.5M15.5 8l3-2.5M8.5 16l-3 2.5M15.5 16l3 2.5M12 9v9'],
  code: ['code repo api engineering tech platform migration', 'Code', 280, 'M8.5 7.5 4 12l4.5 4.5M15.5 7.5 20 12l-4.5 4.5M13.5 5l-3 14'],
  palette: ['design styleguide style brand theme colour color ui', 'Palette', 345, 'M12 4a8 8 0 1 0 0 16c1.5 0 2-1 1.5-2.2-.6-1.5.3-2.8 2-2.8H18c1.3 0 2-1 2-3 0-4.5-3.6-8-8-8M8 11v.01M11 7.8v.01M15 8.5v.01'],
  people: ['team teams people hiring interview interviews onboarding manager', 'People', 250, 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M3.5 19c0-3.3 2.2-5.5 5.5-5.5s5.5 2.2 5.5 5.5M16 5.5a2.7 2.7 0 0 1 0 5.2M17 13.8c2.2.5 3.5 2.4 3.5 5.2'],
  music: ['music radio song songs playlist guitar', 'Music', 305, 'M9 17.5V6l10-2v11.5M6.5 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M16.5 13a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5'],
  camera: ['photo photos camera picture pictures video gallery', 'Camera', 210, 'M4 7.5h4l1.5-2h5L16 7.5h4v11.5H4zM12 9.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4'],
  food: ['food recipe recipes cook cooking meal meals dinner', 'Food', 60, 'M7 4v5.5M4.8 4v4A2.2 2.2 0 0 0 9.2 8V4M7 10.5V20M17 13V4c-2.3 1-3.5 3.5-3.5 7.5 0 1 .8 1.5 1.8 1.5zM17 13v7'],
  flag: ['milestone roadmap sprint race flag', 'Flag', 0, 'M6 20.5V4.5M6 5h11.5l-2.5 4 2.5 4H6'],
  star: ['favourite favorite feedback star', 'Star', 90, 'm12 4 2.4 5 5.6.7-4.1 3.8 1.1 5.5L12 16.3 7 19l1.1-5.5L4 9.7 9.6 9z'],
};

const glyphHue = (glyph, key) => GLYPHS[glyph]?.[2] ?? vaultHue(key);

export const logoUrl = work => `/api/campaigns/${work.id}/logo?v=${work.logo}`;

/** The glyph `name` asks for by its words, or ''. */
function guessed(name) {
  const words = new Set(String(name || '').toLowerCase().split(/[^a-z0-9:-]+/).filter(Boolean));
  return Object.keys(GLYPHS).find(id => GLYPHS[id][0].split(' ').some(word => words.has(word))) || '';
}
/** The glyph a vault wears: the one chosen for it, else the one its name suggests. '' is its initials. */
export const glyphOf = vault => {
  const chosen = vault.work?.icon;
  if (chosen === 'letters') return '';
  return GLYPHS[chosen] ? chosen : guessed(vault.name);
};

/** Every glyph, as {id, label}, to pick from. */
export const glyphs = () => Object.entries(GLYPHS).map(([id, [, label]]) => ({ id, label }));

const open = (size, className) => `<svg class="vault-tile${className ? ` ${className}` : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"`;
const PIECE = 'fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"';

/** A tile with `glyph` on it, or with `letters` on the hue of `key`. */
export function tileHtml({ key, glyph = '', letters = '', size = 18, className = '' }) {
  const inside = GLYPHS[glyph]
    ? `<path ${PIECE} stroke-width="2.2" transform="translate(12 12) scale(.62) translate(-12 -12)" d="${GLYPHS[glyph][3]}"/>`
    : `<text x="12" y="16" text-anchor="middle" fill="#fff" style="font:700 11px var(--orc-font-sans, Inter, sans-serif)">${esc(letters)}</text>`;
  return `${open(size, className)} style="--vault-hue:${glyphHue(glyph, key)}"><rect class="vault-tile-back" width="24" height="24" rx="6.5"/>${inside}</svg>`;
}

/** A picture cut to the shape of a tile. */
export const pictureHtml = (src, size = 18, className = '') => `${open(size, `is-picture ${className}`.trim())}><image href="${esc(src)}" width="24" height="24" preserveAspectRatio="xMidYMid slice"/></svg>`;

/** A vault's icon. `vault` is a row of /api/vaults. */
export function vaultIcon(vault, size = 18, className = '') {
  if (vault.work?.logo) return pictureHtml(logoUrl(vault.work), size, className);
  return tileHtml({ key: vault.slug || vault.name, glyph: glyphOf(vault), letters: projectMonogram(vault.name), size, className });
}

/** The hue of a vault's folder: its picture's, or its tile's. A grey picture leaves it the one its name would get. */
export const vaultIconHue = vault => (vault.work?.logo ? vault.work.hue : null) ?? glyphHue(glyphOf(vault), vault.slug || vault.name);

// The icon as a folder's pocket wears it: its lines on the plastic, with no
// tile of its own.
function pocketHtml(glyph, letters) {
  const inside = GLYPHS[glyph]
    ? `<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" transform="translate(8.5 8.5) scale(.875)" d="${GLYPHS[glyph][3]}"/>`
    : `<text x="19" y="24.5" text-anchor="middle" fill="currentColor" style="font:600 15px var(--orc-font-sans, Inter, sans-serif)">${esc(letters)}</text>`;
  return `<svg class="vf-mark" width="38" height="38" viewBox="0 0 38 38" aria-hidden="true"><rect width="38" height="38" rx="10" fill="currentColor" fill-opacity=".17"/>${inside}</svg>`;
}
export const vaultMark = vault => (vault.work?.logo ? pictureHtml(logoUrl(vault.work), 38, 'vf-mark is-app') : pocketHtml(glyphOf(vault), projectMonogram(vault.name)));
export const pluginMark = plugin => (plugin.icon ? pictureHtml(plugin.icon, 38, 'vf-mark') : pocketHtml('', projectMonogram(plugin.name)));

/** A plugin's icon: its own picture, else the drawing on its sidebar button. */
export function pluginIcon(plugin, size = 18, className = '') {
  if (plugin.icon) return pictureHtml(plugin.icon, size, className);
  return tileHtml({ key: plugin.id, letters: projectMonogram(plugin.name), size, className });
}
