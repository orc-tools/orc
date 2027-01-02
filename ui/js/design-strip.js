// The strip under the two designs (design-bench.js): the part you point at, with
// what Figma has over what was built and a tick or a cross on each thing that can
// be compared (design-facts.js), or how the two canvases work while you point at
// nothing. Its height never changes, so nothing above it moves.
import { safe } from './figma-actions.js';

const icon = path => `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
export const TICK = icon('M3.5 8.5l3 3 6-7');
const CROSS = icon('M4.5 4.5l7 7M11.5 4.5l-7 7');

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const isOff = row => row.same === false;
// What is not the same, in a few characters: what it is, or how many things.
export const offName = rows => (rows.length > 1 ? `${rows.length} differ` : rows[0]?.name || '');

const swatch = color => (color ? `<i class="fd-swatch" style="background:rgba(${color.map(Number).join(', ')})"></i>` : '');
const headHtml = ({ name, same }) => `<th scope="col">${same == null ? '' : `<span class="${same ? 'yes' : 'no'}">${same ? TICK : CROSS}<span class="sr-only">${same ? 'The same' : 'Different'}: </span></span>`}${safe(name)}</th>`;
const rowHtml = (name, side, rows) => `<tr><th scope="row">${name}</th>${rows.map(row => `<td${side === 'built' && isOff(row) ? ' class="no"' : ''}>${swatch(row.colors?.[side === 'built' ? 1 : 0])}${safe(row[side])}</td>`).join('')}</tr>`;

const tableHtml = (rows, sides) => (rows.length ? `<div class="fd-facts-scroll"><table class="fd-compare"><thead><tr><td></td>${rows.map(headHtml).join('')}</tr></thead>
    <tbody>${sides.includes('figma') ? rowHtml('Figma', 'figma', rows) : ''}${sides.includes('built') ? rowHtml('Built', 'built', rows) : ''}</tbody></table></div>` : '');

/**
 * What the strip says. `code` is the page's element for the part, as {name,
 * selector}, `rows` are compareParts()'s, `sides` the ones that have the part,
 * `alone` what to say when only one has, `note` a quiet line under the verdict and
 * `action` a link to press, as {act, text}.
 */
export function stripHtml({ name, code = null, rows = [], sides = ['figma', 'built'], alone = '', note = '', action = null }) {
  const off = rows.filter(isOff).length, judged = rows.some(row => row.same != null);
  const verdict = alone ? `<span class="${alone.tone || 'fd-quiet'}">${safe(alone.says)}</span>`
    : off ? `<span class="no">${CROSS}${plural(off, 'thing differs', 'things differ')}</span>`
      : judged ? `<span class="yes">${TICK}The same</span>` : '';
  return `<div class="fd-about"><p><b>${safe(name)}</b>${code ? `<code title="${safe(code.selector)}">${safe(code.name)}</code>` : ''}</p>${verdict ? `<p>${verdict}</p>` : ''}${note ? `<p class="fd-quiet" title="${safe(note)}">${safe(note)}</p>` : ''}
      ${action ? `<button type="button" class="fd-link" data-strip="${safe(action.act)}">${safe(action.text)}</button>` : ''}</div>${tableHtml(alone ? rows.map(row => ({ ...row, same: null })) : rows, sides)}`;
}

export const hintHtml = text => `<p class="fd-hint">${safe(text)}</p>`;

// A part in a few characters, for the label on its outline: its type for words,
// its size for anything else.
export function shortFacts(rows, side) {
  const say = key => rows.find(row => row.key === key)?.[side];
  if (say('type')) return `${say('font')} ${say('type')}${say('leading') ? `/${say('leading')}` : ''}`;
  return say('size') || '';
}
