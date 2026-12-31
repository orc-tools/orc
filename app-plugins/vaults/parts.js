// The small parts every Vaults screen is drawn from.
import { LINEAR_MARK_SVG } from '/js/agent-marks.js';
import { esc } from '/js/core.js';

const LINEAR_ICON = LINEAR_MARK_SVG.replace('<svg ', '<svg class="pj-linear-mark" ');

const paths = {
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M8 6h12M8 12h12M8 18h12M3 6h.9M3 12h.9M3 18h.9',
  book: 'M5 20.5V5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0 0 4h12m-1-4v4M9 7h6',
  folder: 'M2.5 6a2 2 0 0 1 2-2h5l3 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2Z',
  right: 'm9 6 6 6-6 6',
  settings: 'M10 3h4l.5 2.3 2 .9 2-1.2 2.5 3-1.4 2 .5 2 2 1-.9 3.6-2.2.1-1.5 1.6.2 2.1-3.5 1.6-1.2-1.9h-2L9.6 22l-3.5-1.6.3-2.2-1.5-1.5-2.2-.1L2 13l2-1 .5-2-1.4-2 2.5-3 2 1.2 2-.9zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  down: 'm6 9 6 6 6-6',
  back: 'M20 12H4m6-6-6 6 6 6',
  up: 'M12 20V4M5 11l7-7 7 7',
  chat: 'M20.5 11.5c0 4.7-3.8 8-8.5 8a10 10 0 0 1-4.3-.9L3 20l1.5-4.4A8 8 0 0 1 3 11.5a8.75 8.25 0 0 1 17.5 0Z',
  file: 'M6 2.5h8l5 5v12A2 2 0 0 1 17 21.5H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM13 3v5h5M8 12h7M8 16h5',
  decisions: 'M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8.5 14l2.2 2.2 5-5',
  diagram: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4m-6 4v-4h12v4',
  merge: 'M8 8v8M5.5 5.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Zm0 13a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0ZM17 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5ZM8 8c0 4 3 4 5 4s4 1 4 3',
  run: 'M12 3a9 9 0 1 0 9 9M16 4l.45.23M19.63 7.25l.2.38M10 8l6 4-6 4Z',
  ship: 'm12 2 10 10-10 10L2 12ZM12 8v5M12 16h.01',
  link: 'm9.5 14.5 5-5M7 11l-1.5 1.5a4.5 4.5 0 1 0 6.4 6.4l1.5-1.5M17 13l1.5-1.5a4.5 4.5 0 1 0-6.4-6.4l-1.5 1.5',
  edit: 'm4 16 13-13 4 4L8 20l-5 1ZM14 6l4 4',
  calendar: 'M3.5 6.5A1.5 1.5 0 0 1 5 5h14a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 21H5a1.5 1.5 0 0 1-1.5-1.5ZM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  minus: 'M5 12h14',
  fit: 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  front: 'M9 9h6v6H9zM5 11H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v1M13 19v1a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1h-1',
  trash: 'M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13',
  open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  grow: 'M12 20V4M6 10l6-6 6 6',
  shrink: 'M12 4v16M6 14l6 6 6-6',
  picture: 'M3.5 5h17v14h-17zM3.5 15l4.5-4.5 4 4 3-3 5.5 5M14.5 9h.01',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM16 16l4.5 4.5',
  pin: 'M8.5 3.5h7M10 3.5v5.2l-3 3.8v1.5h10v-1.5l-3-3.8V3.5M12 14v6.5',
  rocket: 'M14 5c2-1.3 4-1.6 5.6-1.5.1 1.6-.2 3.7-1.5 5.7-1.5 2.2-4 4.2-6.8 5.8l-2.8-2.8C10.1 9.3 11.9 6.5 14 5M9 9.5l-3.7.6L3.5 12.5l4 .7M14.5 15l-.6 3.7-2.4 1.8-.7-4M5.5 16.5 4 20l3.5-1.5',
  hide: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M4 4l16 16',
};

export function icon(name) {
  if (name === 'linear') return LINEAR_ICON;
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}

/** Which of the twelve prints and tones `key` gets, the same wherever it is. */
export function printIndex(key) {
  let seed = 0;
  for (const ch of String(key)) seed = (seed * 33 + ch.charCodeAt(0)) >>> 0;
  return (seed + 5) % 12;
}

/** The lines of a print, drawn around its middle. */
export function motif(index) {
  const repeat = (n, draw) => Array.from({length: n}, (_, i) => draw(i)).join('');
  switch (index) {
    case 0:
      return repeat(64, i => `<ellipse cx="57" rx="72" ry="45" transform="rotate(${i * 5.625 - 28}) translate(${(8 * Math.cos(i * Math.PI / 16)).toFixed(2)} 0) rotate(${(38 + 8 * Math.sin(i * Math.PI / 16)).toFixed(2)})"/>`);
    case 1:
    case 5:
      return repeat(32, i => `<rect x="-50" y="-50" width="100" height="100" rx="9" transform="scale(${(14 + i * 3.25) / 50}) rotate(${i * (index === 1 ? 2.5 : 6)})"/>`);
    case 3:
    case 8:
    case 11:
      return repeat(32, i => `<circle cx="${i * (index - 8) / 9}" r="${12 + i * 3.8}"/>`);
    case 10:
    case 6:
      return repeat(42, i => `<path stroke-width="1.8" d="M${-122 + i * 4} 110 C${-72 + i * 3} 65 ${-90 + i * 3} ${-80 + 3 * i} ${i * 3} ${-78 + i * 3} S135 34 155 -106"/>`);
    default:
      return repeat(40, i => `<ellipse cx="62" rx="65" ry="${18 + index * 3}" transform="rotate(${9 * i})"/>`);
  }
}

export function searchBox(id, label, value = '') {
  return `<label class="cmp-search-box">${icon('search')}<input id="${id}" type="search" value="${esc(value)}"
    placeholder="${label}…" aria-label="${label}"></label>`;
}

export function repoOptions(paths, selected, label) {
  return paths.map(path => `<option value="${esc(path)}"${path === selected ? ' selected' : ''}>${esc(label(path))}</option>`).join('');
}

const MORE_ICON = '<svg slot="trigger" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
/** A menu of [attribute, label, icon] rows, on three dots. */
export const moreMenu = (label, rows, name = 'pf-more') => `<orc-menu class="${name}" size="compact" no-chevron label="${esc(label)}" trigger-label="${esc(label)}">${MORE_ICON}
  ${rows.map(([does, text, mark]) => `<button type="button" role="menuitem" ${does}>${mark ? icon(mark) : ''}${text}</button>`).join('')}</orc-menu>`;
