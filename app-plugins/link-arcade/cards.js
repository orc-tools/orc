import { esc, linkHtml } from '/js/core.js';
import { ASSET_ICONS } from '/js/assets-state.js';
import { formatBytes } from '/js/download-notice.js';
import { outsideMarkdownHtml } from '/js/user-markdown.js';

export const API = '/api/link-arcade/';
const icon = path => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const folder = 'M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z';
export const icons = {
  ...ASSET_ICONS,
  arcade: icon('M3 15V5a2 2 0 0 1 2-2h12M7 9a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM7 18l5-5 3 3 2-2 4 4M17 10.5v.2'),
  board: icon(folder),
  newBoard: icon(folder + 'M12 10v7m-3.5-3.5h7'),
  file: icon('M14 3H5v18h14V8zM14 3v5h5M9 12h6m-6 4h4'),
  markdown: icon('M2 5h20v14H2zM6 15V9l3 3 3-3v6M17 9v6m-2-2 2 2 2-2'),
  note: icon('M14 5H4v15h15V10M10 14l1-4 8-8 3 3-8 8z'),
  link: icon('M9 15l6-6M9 8l3-3a5 5 0 1 1 7 7l-3 3M8 9l-3 3a5 5 0 1 0 7 7l3-3'),
  x: icon('M4 3h5l11 18h-5zM4 21l6.8-7.8M13.5 10 20 3'),
  go: icon('M5 19 19 5M7 5h12v12'),
  add: icon('M12 5v14M5 12h14'),
  chat: icon('M21 14a3 3 0 0 1-3 3H9l-6 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3zM8 8h8m-8 4h5'),
  close: icon('M6 6l12 12M18 6 6 18'),
  left: icon('M15 5l-7 7 7 7'),
  right: icon('M9 5l7 7-7 7'),
  copy: icon('M9 9h12v12H9zM5 15H3V3h12v2'),
  search: icon('M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 16l5 5'),
  send: icon('M12 20V4m-7 7 7-7 7 7'),
};

export const markdown = text => outsideMarkdownHtml(text, { breaks: true, newTab: true, refs: false }) ?? esc(text);
const types = { image: 'Image', video: 'Video', audio: 'Audio', file: 'File', note: 'Note', markdown: 'Markdown' };
function domain(item) {
  try { return new URL(item.url).hostname.replace(/^(?:www|mobile)\./, ''); }
  catch { return 'Link'; }
}
const sourceIcon = item => item.url && ['x.com', 'twitter.com'].includes(domain(item)) ? icons.x : icons[item.kind];
// Sync can replace a picture under the same save ID. Version only that file.
function media(item, kind = 'media') {
  const rev = item.mediaRev?.[kind === 'media' ? 'bin' : kind];
  return API + kind + '/' + item.id + (rev ? '?rev=' + encodeURIComponent(rev) : '');
}
const picture = item => item.cover ? media(item, 'cover') : item.kind === 'image' ? media(item) : '';
// A post without a picture of its own still has its author's banner.
const backdrop = item => picture(item) || (item.banner ? media(item, 'banner') : '');
export const isPost = item => sourceIcon(item) === icons.x;
const img = (url, name = '') => `<img${name ? ` class="${name}"` : ''} src="${url}" alt="" draggable="false" loading="lazy">`;
const label = item => item.url ? domain(item) : types[item.kind];

export function thumb(item) {
  const url = backdrop(item);
  return url ? img(url) : sourceIcon(item);
}

export function words(item) {
  const text = item.note || item.excerpt || '';
  if (item.kind === 'note' && text.startsWith(item.title)) return text.slice(item.title.length).trim();
  return text.replace(/^#+\s+/gm, '');
}

function still(item) {
  if (!backdrop(item) && item.kind !== 'video') return '';
  return `<span class="la-still">${backdrop(item) ? thumb(item) : icons.video}${plays(item) ? `<span class="la-play">${icons.play}</span>` : ''}</span>`;
}

const plays = item => item.kind === 'video' || (item.post?.seconds && picture(item));
const length = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const source = item => item.url ? linkHtml(item.url, `${sourceIcon(item)}${esc(label(item))}${icons.go}`) : `${sourceIcon(item)}${esc(label(item))}`;

/** A save's picture, marked with what plays, how long it is or how many more there are, else `badge`. */
export function shot(item, badge = '') {
  const shown = picture(item), post = item.post, more = item.second ? post?.photos - 2 : 0;
  return `<span class="la-shot"${item.second ? ' data-pair' : ''}>${shown ? img(shown) : icons.video}${item.second ? img(media(item, 'second')) : ''}
      ${plays(item) ? `<span class="la-play">${icons.play}</span>` : ''}
      ${post?.seconds ? `<span class="la-badge">${length(post.seconds)}</span>` : more > 0 ? `<span class="la-badge">+${more}</span>` : badge}</span>`;
}

// On the wall a picture stands on its own, with who and what underneath. Words
// without a picture get a panel, under the banner of whoever wrote them.
function save(item) {
  const title = esc(item.title), said = words(item), post = item.post, shown = picture(item);
  const pictured = shown || item.kind === 'video';
  const name = `<span class="la-title">${esc(post?.name && item.title === post.name + ' on X' ? post.name : item.title)}</span>`;
  const avatar = item.avatar ? img(media(item, 'avatar'), 'la-avatar') : '';
  const summary = said ? `<span class="la-summary">${esc(said.slice(0, 500))}</span>` : '';
  const site = item.url && !isPost(item) ? domain(item) : post?.site;
  const face = !pictured ? item.banner ? `<span class="la-banner">${img(media(item, 'banner'))}</span>` : ''
    : shot(item, site ? `<span class="la-badge">${icons.link}${esc(site)}</span>` : '');
  const age = `<span class="sr-only">${esc(label(item))}, saved </span><span class="la-age"></span>`;
  const origin = !pictured && !post ? source(item) : item.url ? linkHtml(item.url, sourceIcon(item) + age) : sourceIcon(item) + age;
  const footer = lead => `<footer>${lead}<span class="la-source">${origin}</span>
    <button type="button" data-la="pick" class="la-pick" aria-label="Select ${title}" aria-pressed="false" title="Select for a board or chat">${icons.add}</button></footer>`;
  return `<article class="la-card la-save" data-id="${item.id}" data-kind="${item.kind}"${pictured ? '' : ' data-words'}>
    <button type="button" class="la-open" data-la="open" aria-label="Open ${title}">${face}</button>
    ${pictured ? footer(avatar + name) + summary : post ? avatar + summary + footer(name) : name + summary + footer('')}
  </article>`;
}

export function card(item, frame) {
  if (!frame) return save(item);
  const title = esc(item.title);
  const image = still(item);
  const summary = words(item);
  const move = (step, text, glyph) => `<button type="button" class="la-icon" data-la="${step}" title="${text}" aria-label="${text}">${glyph}</button>`;
  return `<article class="la-card" data-id="${item.id}" data-kind="${item.kind}">
    <button type="button" class="la-open" data-la="open" aria-label="Open ${title}">
      ${image}<span class="la-index" title="Drag to reorder"></span>
      <span class="la-desc"><span class="la-title">${title}</span>
        ${summary && (!image || !picture(item) && item.kind !== 'video') ? `<span class="la-summary">${esc(summary.slice(0, 500))}</span>` : ''}
      </span>
    </button>
    <button type="button" data-la="edit" class="la-caption" aria-label="Edit caption for ${title}">${frame.caption ? esc(frame.caption) : `${icons.note} Add caption`}</button>
    <footer><span class="la-source">${source(item)}</span>
      ${move('earlier', 'Move earlier', icons.left)}${move('later', 'Move later', icons.right)}
    </footer>
  </article>`;
}

export function original(item) {
  if (item.url) return linkHtml(item.url, `Open ${esc(domain(item))} ${icons.go}`);
  if (!item.name) return '';
  return `<a download="${esc(item.name)}" href="${API}download/${item.id}">Download ${esc(formatBytes(item.size))}</a>`;
}

export function preview(item) {
  const alt = esc(item.title);
  if (item.kind === 'video') return `<video controls playsinline preload="metadata" aria-label="${alt}" poster="${picture(item)}" src="${media(item)}"></video>`;
  if (item.kind === 'audio') return `<audio controls preload="metadata" aria-label="${alt}" src="${media(item)}"></audio>`;
  if (item.kind === 'image') return `<img alt="${alt}" src="${media(item)}">`;
  const text = item.kind === 'note' ? item.note : item.excerpt;
  return `<div class="la-document">${item.cover ? `<img alt="" src="${picture(item)}">` : ''}
    ${text ? `<div class="la-prose">${item.kind === 'link' ? esc(text) : markdown(text)}</div>` : ''}
    ${item.truncated ? '<p>Download the file to read the rest.</p>' : ''}
    ${item.url ? `<p>${linkHtml(item.url, esc(item.url))}</p>` : !text ? `<p>${icons.file} ${esc(item.name)}</p>` : ''}</div>`;
}

export function brief(board, items) {
  return ['# ' + board.name, ...board.frames.map(({ id, caption }, i) => {
    const item = items.get(id);
    return [`## ${i + 1}. ${item.title}`, caption, item.note, item.url || item.name].filter(Boolean).join('\n\n');
  })].join('\n\n');
}
