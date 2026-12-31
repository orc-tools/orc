import { esc, relativeStamp } from '/js/core.js';
import { icons, original, preview } from './cards.js';
import { pastedFiles, thumbnail } from './capture.js';

export function open(heading, body, style = '') {
  const dialog = document.createElement('orc-dialog');
  dialog.className = `la-dialog ${style}`;
  dialog.setAttribute('heading', heading);
  dialog.innerHTML = body;
  dialog.addEventListener('close', event => {
    if (event.target !== dialog) return;
    dialog.querySelectorAll('video, audio').forEach(media => media.pause());
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.show();
  return dialog;
}

function form(heading, fields, label, save, { style, focus, remove } = {}) {
  const dialog = open(heading, `<form class="la-form">${fields}<p role="alert" class="la-error" hidden></p></form>
    <div slot="footer" class="la-footer">
      ${remove ? `<button type="button" class="la-text la-danger" data-remove>${remove.label}</button>` : ''}
      <orc-button size="compact" variant="ghost" data-cancel>Cancel</orc-button>
      <orc-button size="compact" variant="primary" data-save>${label}</orc-button>
    </div>`, style);
  dialog.setAttribute('no-light-dismiss', '');
  const body = dialog.querySelector('form'), error = dialog.querySelector('.la-error');
  const submit = dialog.querySelector('[data-save]');
  const discard = dialog.querySelector('[data-remove]');
  async function finish(action) {
    if (body.inert) return;
    const values = Object.fromEntries(new FormData(body));
    body.inert = true;
    dialog.querySelector('.la-footer').inert = true;
    try {
      await action(values);
      dialog.close();
    } catch (problem) {
      body.inert = false;
      dialog.querySelector('.la-footer').inert = false;
      error.textContent = problem.message;
      error.hidden = false;
    }
  }
  discard?.addEventListener('click', () => {
    if (discard.dataset.confirm) return finish(remove.run);
    error.textContent = remove.warning;
    error.hidden = false;
    discard.textContent = 'Confirm removal';
    discard.dataset.confirm = 'yes';
  });
  dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
  submit.addEventListener('click', () => body.requestSubmit());
  body.addEventListener('submit', event => {
    event.preventDefault();
    finish(save);
  });
  body.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      body.requestSubmit();
    }
  });
  if (focus) body.querySelector(focus)?.focus();
  return dialog;
}

export function writeNote(save) {
  form('Save a link or note', `<label>Links or text<textarea name="text" required rows="7" maxlength="64000"
    placeholder="One link per line, or write a note in Markdown"></textarea></label>`, 'Save', save, { focus: 'textarea' });
}

export function storyForm(boards, selected, change) {
  const choose = selected.length && boards.length;
  const description = selected.length > 1 ? `${selected.length} saves in the order you picked them.`
    : selected.length ? '1 save selected.' : 'Group saves by topic. Each board has its own chat.';
  const dialog = form(choose ? 'Add to board' : 'New board', `
    <p>${description}</p>
    ${choose ? `<orc-select label="Board" name="board"><option value="">New board</option>
      ${boards.map(board => `<option value="${board.id}">${esc(board.name)}</option>`).join('')}</orc-select>` : ''}
    <label>Board name<input name="name" required maxlength="80" placeholder="e.g. Motion ideas"></label>`, 'Create board',
  values => change('story', { ...values, items: selected }), { focus: choose ? 'orc-select' : 'input' });
  const select = dialog.querySelector('orc-select');
  select?.addEventListener('change', () => {
    const field = dialog.querySelector('input');
    field.disabled = field.parentElement.hidden = !!select.value;
    dialog.querySelector('[data-save]').textContent = select.value ? 'Add to board' : 'Create board';
  });
}

const recovery = 'Restore it from Recently deleted in Sync for 30 days. After that, sync can permanently delete its files.';

export function editStory(board, change, syncing) {
  form('Edit board', `<label>Board name<input name="name" required maxlength="80" value="${esc(board.name)}"></label>`, 'Save',
    values => change('story', { board: board.id, ...values }), {
      focus: 'input', remove: { label: 'Delete board', warning: syncing
        ? 'This deletes the board and its captions on every synced computer. All saves stay in the library. You can restore the board from Recently deleted in Sync for 30 days.'
        : 'This deletes the board, its captions and chat. All saves stay in the library.',
        run: () => change('delete-story', { board: board.id }) },
    });
}

export function editItem(item, board, caption, change, syncing) {
  const frame = board?.frames.find(row => row.id === item.id);
  const place = { item: item.id, board: board?.id || '' };
  const warning = board ? 'The save stays in the library. Only this frame and its caption will go.'
    : syncing ? 'This deletes the save from every board and every synced computer. ' + recovery
    : 'This deletes the save and its file from this computer’s library and every board.';
  let cover;
  const dialog = form(frame ? `Frame ${board.frames.indexOf(frame) + 1} of ${board.frames.length}` : 'Saved reference', `
    <div class="la-detail"><div class="la-media">${preview(item)}</div>
      <div class="la-fields">
        <div class="la-origin">${original(item)}<span>${esc(relativeStamp(new Date(item.added * 1000)))}</span></div>
        ${item.url ? `<div class="la-origin"><orc-button variant="ghost" size="compact" data-cover>Choose cover</orc-button>
          <input type="file" hidden accept="image/*"><span>or paste a screenshot</span></div>` : ''}
        ${frame ? `<label>Frame caption<textarea name="caption" rows="4" maxlength="2000" placeholder="What happens here?">${esc(frame.caption)}</textarea></label>` : ''}
        <label>Title<input name="title" required maxlength="512" value="${esc(item.title)}"></label>
        <label>${item.kind === 'note' ? 'Note' : 'Why keep this?'}<textarea name="note" rows="${frame ? 3 : 6}" maxlength="64000"
          placeholder="What caught your eye?">${esc(item.note)}</textarea></label>
        ${frame ? '<p>The title and note travel with this save. The caption belongs to this board.</p>' : ''}
      </div></div>`, 'Save changes', async ({ title, ...values }) => change('edit', {
    // A title left alone may since have been filled in from the page.
    ...place, ...values, ...(title !== item.title && { title }), cover: await cover }), {
    style: 'la-wide', focus: caption ? '[name=caption]' : '',
    remove: { label: board ? 'Remove frame' : 'Delete save', warning, run: () => change('remove', place) },
  });
  if (!item.url) return;
  // Many posts provide only text. A screenshot gives the board and
  // Claude a still without loading a site embed or losing the original URL.
  const picker = dialog.querySelector('[type=file]');
  async function choose(file) {
    if (!file) return;
    const pending = thumbnail(file);
    cover = pending;
    const data = await pending;
    if (pending !== cover) return;
    const error = dialog.querySelector('.la-error');
    error.hidden = !!data;
    if (!data) {
      error.textContent = 'Could not read the cover. Try a PNG or JPEG.';
      return;
    }
    const doc = dialog.querySelector('.la-document');
    const img = doc.querySelector('img') || new Image();
    img.alt = 'Cover preview';
    img.src = 'data:image/jpeg;base64,' + data;
    doc.prepend(img);
    doc.scrollTop = 0;
  }
  dialog.querySelector('[data-cover]').addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => choose(picker.files[0]));
  dialog.addEventListener('paste', event => {
    if (!event.clipboardData || event.clipboardData.getData('text/plain')) return;
    const photo = pastedFiles(event.clipboardData).find(file => file.type.startsWith('image/'));
    if (!photo) return;
    event.preventDefault();
    choose(photo);
  });
}

export function present(board, items) {
  const dialog = open(board.name, `<div class="la-slide" aria-live="polite"></div>
    <div class="la-footer" slot="footer"><span class="la-position"></span>
      <button class="la-icon" aria-label="Previous frame">${icons.left}</button>
      <button class="la-icon" aria-label="Next frame">${icons.right}</button></div>`, 'la-wide');
  const slide = dialog.querySelector('.la-slide');
  const [back, next] = dialog.querySelectorAll('button');
  let at = 0;
  function show(index) {
    if (!board.frames[index]) return;
    at = index;
    const frame = board.frames[index], item = items.get(frame.id);
    slide.querySelector('video, audio')?.pause();
    slide.innerHTML = `<div class="la-media">${preview(item)}</div><h3>${esc(item.title)}</h3>
      ${frame.caption ? `<p>${esc(frame.caption)}</p>` : ''}${original(item)}`;
    dialog.querySelector('.la-position').textContent = `${index + 1} / ${board.frames.length}`;
    back.disabled = index === 0;
    next.disabled = index === board.frames.length - 1;
  }
  back.addEventListener('click', () => show(at - 1));
  next.addEventListener('click', () => show(at + 1));
  dialog.addEventListener('keydown', event => {
    if (event.target.matches('audio,video') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    show(at + (event.key === 'ArrowLeft' ? -1 : 1));
  });
  show(0);
}
