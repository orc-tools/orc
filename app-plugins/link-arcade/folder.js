// Link Arcade's folder on the Vaults page: a wall of the newest saves, with
// the newest words among them.
import { esc, stampInSentence } from '/js/core.js';
import { API, shot, words } from './cards.js';

const COLUMNS = 4;
const QUOTE_LENGTH = 64;

function when(seconds) {
  const saved = new Date(seconds * 1000), now = new Date();
  if (saved.toDateString() !== now.toDateString()) return stampInSentence(saved, now);
  return `${String(saved.getHours()).padStart(2, '0')}:${String(saved.getMinutes()).padStart(2, '0')}`;
}
function quote(item) {
  const text = words(item).replace(/\s+/g, ' ').trim() || item.title;
  if (text.length <= QUOTE_LENGTH) return text;
  return `${text.slice(0, QUOTE_LENGTH).replace(/\s+\S*$/, '')}…`;
}
function wallHtml({ items, note }) {
  const pieces = items.map(item => shot(item));
  // Second in its column, where the pocket never covers it.
  if (note) pieces.splice(Math.min(COLUMNS + 1, pieces.length), 0, `<p>${esc(quote(note))}</p>`);
  if (!pieces.length) return '';
  const columns = Array.from({ length: COLUMNS }, (_, column) => pieces.filter((_, index) => index % COLUMNS === column));
  return `<div class="la-folder">${columns.map(column => `<div>${column.join('')}</div>`).join('')}</div>`;
}

/** Shows the folder and returns what reads the library again for it. */
export function openFolder({ signal, folder: register }) {
  let host = null, saves = null, turn = 0;
  const folder = register({ hue: 285, chroma: .125, draw(element, { signal: drawing }) {
    host = element;
    drawing.addEventListener('abort', () => { if (host === element) host = null; }, { once: true });
    if (saves) paint();
    else return read();
  } });
  function paint() {
    if (!host) return;
    const html = wallHtml(saves);
    if (host.drawn === html) return;
    host.drawn = html;
    host.innerHTML = html;
  }
  async function read() {
    const mine = ++turn;
    let next;
    try {
      const response = await fetch(`${API}folder`, { signal, cache: 'no-store', redirect: 'error' });
      if (!response.ok) throw new Error(`Request failed (${response.status}).`);
      next = await response.json();
    } catch {
      // What was last read stays. With nothing read yet, the folder says so.
      if (mine === turn && !saves && !signal.aborted) folder.update({ status: { tone: '', text: 'Could not read your saves' } });
      return;
    }
    if (mine !== turn) return;
    saves = next;
    const { count, savedAt } = saves;
    folder.update({ count: count ? `${count} save${count === 1 ? '' : 's'}` : '', updatedAt: count ? new Date(savedAt * 1000).toISOString() : '',
      status: () => ({ tone: '', text: count ? `Saved ${when(savedAt)}` : 'Nothing saved yet' }) });
    paint();
  }
  read();
  return read;
}
