// What each piece on a project's board shows, and the form that changes it in place.
import { esc } from '/js/core.js';
import { projectIconHtml } from '/js/filters.js';
import { outsideMarkdownHtml } from '/js/user-markdown.js';
import { dayLabel, plural, sameFolder } from './features.js';
import { icon } from './parts.js';

export const KINDS = { note: 'Note', list: 'List', table: 'Table', runs: 'Runs', repos: 'Linked repos', picture: 'Picture', page: 'Page' };
export const COLOURS = ['yellow', 'green', 'blue', 'pink', 'plain'];
// The pieces whose words are the user's to write. The others only take a title.
export const WRITTEN = ['note', 'list', 'table'];
// Runs that are over say when, the rest say where.
const OVER = ['merged', 'done', 'failed'];

const markdown = text => outsideMarkdownHtml(text, { newTab: true, breaks: true }) ?? `<p>${esc(text)}</p>`;
const heading = piece => (piece.title ? `<h3>${esc(piece.title)}</h3>` : '');

const repoOf = (repos, path) => repos.find(repo => sameFolder(repo.path, path) || sameFolder(repo.key, path));

function runCard(run, repos) {
  const repo = repoOf(repos, run.repo), name = repo?.name || run.repo.split('/').at(-1) || '';
  const more = run.pr && run.state !== 'needs-you' ? `PR ${run.pr.number}` : OVER.includes(run.state) ? dayLabel(run.at) : name;
  return `<li><a class="pc-run" href="${esc(run.href)}" draggable="false">${projectIconHtml(repo?.key || run.repo, name)}
    <span class="pc-run-title">${esc(run.title)}</span>
    <span class="pc-run-state is-${run.state}"><i></i><b>${esc(run.label)}</b>${more ? ` · ${esc(more)}` : ''}</span>${icon('right')}</a></li>`;
}

// An item has no id until Orc has saved it, and cannot be ticked before.
const BODY = {
  note: piece => `${heading(piece)}<div class="pc-text">${piece.text ? markdown(piece.text) : ''}</div>`,
  list: piece => `${heading(piece)}<ul class="pc-list" role="list">${(piece.items || []).map(item => `<li><label>
      <input type="checkbox" data-tick="${esc(item.id || '')}"${item.done ? ' checked' : ''}${item.id ? '' : ' disabled'}><span>${esc(item.text)}</span></label></li>`).join('')}</ul>`,
  table: piece => {
    const [head = [], ...rows] = piece.rows || [];
    return `${heading(piece)}<table class="pc-table">${head.length ? `<thead><tr>${head.map(cell => `<th scope="col">${esc(cell)}</th>`).join('')}</tr></thead>` : ''}
      <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  },
  runs: (piece, { runs, project }) => `${heading(piece)}${runs.length ? `<ul class="pc-runs" role="list">${runs.map(run => runCard(run, project.repos)).join('')}</ul>`
    : '<p class="pc-empty">No runs yet. Ask the chat to start one, or press New run.</p>'}`,
  repos: (piece, { runs, project }) => `${heading(piece)}${project.repos.length ? `<ul class="pc-repos" role="list">${project.repos.map(repo => {
    const count = runs.filter(run => repoOf([repo], run.repo)).length;
    return `<li title="${esc(repo.path)}">${projectIconHtml(repo.key || repo.path, repo.name)}<span>${esc(repo.name)}</span><small>${count ? plural(count, 'run') : ''}</small></li>`;
  }).join('')}</ul>` : '<p class="pc-empty">No repos linked yet. Link one from the bar above.</p>'}`,
  picture: (piece, { project }) => `<img src="/api/campaigns/${project.slug}/pictures/${esc(piece.picture)}" alt="${esc(piece.title || '')}" draggable="false">${piece.title ? `<p class="pc-caption">${esc(piece.title)}</p>` : ''}`,
  page: piece => `<h3>${esc(piece.title || 'Page')}</h3>`,
};

/** The inside of `piece`, drawn from the board's `data`. */
export const pieceHtml = (piece, data) => BODY[piece.type](piece, data);

/** What a screen reader calls a piece. */
export const pieceName = piece => (piece.title ? `${piece.title}, ${KINDS[piece.type].toLowerCase()}` : KINDS[piece.type]);

// ---- Changing one in place ----

function element(html) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return holder.firstElementChild;
}
const titleBox = (piece, placeholder = 'Title') => `<input class="pc-title-box" type="text" maxlength="200" aria-label="Title" placeholder="${placeholder}" value="${esc(piece.title || '')}">`;

function noteEditor(piece) {
  const node = element(`<form class="pc-editor">${titleBox(piece)}<textarea maxlength="20000" aria-label="Note" placeholder="Write something…">${esc(piece.text || '')}</textarea></form>`);
  const [title, text] = node.elements;
  return { node, focus: () => { text.focus(); text.setSelectionRange(text.value.length, text.value.length); },
    read: () => ({ title: title.value.trim(), text: text.value.trimEnd() }) };
}

function listEditor(piece) {
  const row = item => element(`<li data-item="${esc(item.id || '')}"><input type="checkbox" aria-label="Done"${item.done ? ' checked' : ''}>
    <input type="text" maxlength="500" aria-label="Item" placeholder="Next thing" value="${esc(item.text || '')}"></li>`);
  const node = element(`<form class="pc-editor">${titleBox(piece)}<ul class="pc-list" role="list"></ul></form>`);
  const list = node.querySelector('ul'), words = item => item.querySelector('[type="text"]');
  list.append(...[...(piece.items || []), {}].map(row));
  list.addEventListener('keydown', event => {
    const item = event.target.closest('li'), box = words(item);
    if (event.target !== box || event.isComposing) return;
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      const next = row({});
      item.after(next);
      words(next).focus();
    } else if (event.key === 'Backspace' && !box.value && list.children.length > 1) {
      event.preventDefault();
      const next = item.previousElementSibling || item.nextElementSibling;
      item.remove();
      words(next).focus();
    }
  });
  return { node, focus: () => (piece.title || piece.items?.length ? words(list.lastElementChild) : node.elements[0]).focus(),
    read: () => ({ title: node.elements[0].value.trim(),
      items: [...list.children].map(item => ({ ...(item.dataset.item && { id: item.dataset.item }), text: words(item).value.trim(), done: item.querySelector('[type="checkbox"]').checked }))
        .filter(item => item.text) }) };
}

function tableEditor(piece) {
  const cell = (text, head) => `<td><input type="text" maxlength="500" aria-label="${head ? 'Heading' : 'Cell'}" value="${esc(text)}"></td>`;
  const rows = piece.rows?.length ? piece.rows : [['', ''], ['', '']];
  const node = element(`<form class="pc-editor">${titleBox(piece)}<table class="pc-table"><tbody>${rows.map((row, at) => `<tr>${row.map(text => cell(text, !at)).join('')}</tr>`).join('')}</tbody></table>
    <div class="pc-grow"><button type="button" data-grow="row">${icon('plus')}Row</button><button type="button" data-grow="column">${icon('plus')}Column</button></div></form>`);
  const table = node.querySelector('tbody');
  node.addEventListener('click', event => {
    const grow = event.target.closest('[data-grow]')?.dataset.grow;
    if (!grow) return;
    if (grow === 'row') table.append(element(`<table><tbody><tr>${cell('').repeat(table.rows[0].cells.length)}</tr></tbody></table>`).querySelector('tr'));
    else for (const row of table.rows) row.append(element(`<table><tbody><tr>${cell('', row === table.rows[0])}</tr></tbody></table>`).querySelector('td'));
    (grow === 'row' ? table.rows[table.rows.length - 1].cells[0] : table.rows[0].cells[table.rows[0].cells.length - 1]).firstElementChild.focus();
  });
  return { node, focus: () => (piece.rows ? table.rows[0].cells[0].firstElementChild : node.elements[0]).focus(),
    read: () => {
      // Rows and columns left empty at the end were only room to write in.
      const read = [...table.rows].map(row => [...row.cells].map(each => each.firstElementChild.value.trim()));
      while (read.length && !read.at(-1).some(Boolean)) read.pop();
      const width = Math.max(0, ...read.map(row => row.findLastIndex(Boolean) + 1));
      return { title: node.elements[0].value.trim(), rows: read.map(row => row.slice(0, width)) };
    } };
}

function titleEditor(piece) {
  const node = element(`<form class="pc-editor is-title">${titleBox(piece, KINDS[piece.type])}</form>`);
  return { node, focus: () => { node.elements[0].focus(); node.elements[0].select(); }, read: () => ({ title: node.elements[0].value.trim() }) };
}

/** The form that changes `piece`: {node, focus, read}, where `read()` is its fields as written. */
export const pieceEditor = piece => ({ note: noteEditor, list: listEditor, table: tableEditor }[piece.type] || titleEditor)(piece);

/** Whether what was written in a new piece says anything. */
export const saysSomething = ({ title, text, items, rows }) => Boolean(title || text || items?.length || rows?.length);
