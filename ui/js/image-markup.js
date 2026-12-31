import { imagePoint, movedMark, paintMarkup, exportPicture } from './markup-canvas.js';
import { reportChunkLoadError } from './chunk-load.js';
import { markupTarget, putInDraft } from './image-feedback.js';
import { gifSource } from './image-menu.js';
import { isStyleLoaded, loadStyle } from './lazy-css.js';

const instructions = {
  arrow: 'Drag towards the problem',
  circle: 'Drag around a region',
  box: 'Drag around a region',
  note: 'Tap a spot or press Enter on the picture',
  pan: 'Zoom in, then drag to move the picture',
};

export function setupMarkup(viewer, image, layer, panBy, close) {
  const find = selector => viewer.querySelector(selector);
  const title = find('#lightbox-title');
  const tools = find('.markup-tools');
  const buttons = tools.querySelectorAll('[data-tool]');
  const measure = find('.calipers-start');
  const save = find('.markup-save');
  const cancel = find('.markup-cancel');
  const undo = find('.markup-undo'), redo = find('.markup-redo');
  const hint = find('.markup-hint'), error = find('.markup-error');
  const input = find('.markup-field'), number = find('.markup-number');
  const remove = find('.markup-delete');
  let target, session, oldTitle;

  function updateTools() {
    for (const button of buttons) {
      button.disabled = !image.complete || !image.naturalWidth || Boolean(session?.saving);
      button.setAttribute('aria-pressed', String(button.dataset.tool === session?.tool));
    }
    measure.disabled = !image.complete || !image.naturalWidth || Boolean(gifSource(image.src));
  }

  function show(item, origin) {
    error.hidden = true;
    target = markupTarget(item, origin);
    tools.hidden = !target || !isStyleLoaded('/image-markup.css');
    if (target && tools.hidden) {
      loadStyle('/image-markup.css').then(() => { tools.hidden = !target; });
    }
    updateTools();
  }
  image.addEventListener('load', updateTools);
  image.addEventListener('error', updateTools);

  function finish() {
    if (!session) return;
    const { opener } = session;
    session.abort.abort();
    session.canvas.width = 0;
    session.canvas.remove();
    session = null;
    viewer.classList.remove('marking', 'markup-pan');
    image.setAttribute('aria-describedby', 'lightbox-image-help');
    title.textContent = oldTitle;
    error.hidden = true;
    updateTools();
    opener.focus({ preventScroll: true });
  }

  function render() {
    const s = session;
    s.hit = paintMarkup(s.ctx, s.original, s.marks);
    const mark = s.marks[s.selected];
    if (input.value !== (mark?.text || '')) input.value = mark?.text || '';
    number.textContent = String(s.selected + 1);
    input.hidden = number.hidden = remove.hidden = !mark;
    hint.hidden = Boolean(mark);
    hint.textContent = instructions[s.tool];
    updateTools();
    viewer.classList.toggle('markup-pan', s.tool === 'pan');
    input.disabled = remove.disabled = s.saving;
    undo.disabled = s.saving || !s.past.length;
    redo.disabled = s.saving || !s.future.length;
    save.disabled = s.saving || (!s.marks.length && !target.marks) || Boolean(s.drag);
    const action = target.reference ? 'Update draft' : 'Add to Chat';
    const reset = target.originalRef ? 'Restore original' : 'Remove copy';
    save.textContent = s.saving ? 'Updating…' : target.marks && !s.marks.length ? reset : action;
  }

  async function begin(opener) {
    if (!target || session || !image.naturalWidth) return;
    const canvas = document.createElement('canvas');
    input.hidden = remove.hidden = number.hidden = true;
    hint.hidden = false;
    hint.textContent = 'Opening picture…';
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    const s = session = { canvas, ctx, original: image, abort: new AbortController(), opener, tool: opener.dataset.tool,
      marks: target.marks || [], past: [], future: [], selected: -1, saving: false };
    oldTitle = title.textContent;
    title.textContent = target.title;
    viewer.classList.add('marking');
    image.setAttribute('aria-describedby', 'markup-help');
    cancel.focus({ preventScroll: true });
    error.hidden = true;
    save.disabled = true;
    try {
      if (!ctx) throw new Error();
      // A revision starts with the untouched source behind its editable marks.
      if (target.marks) {
        const source = new Image();
        source.src = target.original;
        await source.decode();
        if (session !== s) return;
        if (source.naturalWidth !== canvas.width || source.naturalHeight !== canvas.height) throw new Error();
        s.original = source;
      }
      layer.append(canvas);
      render();
      opener.focus({ preventScroll: true });
    } catch {
      if (session !== s) return;
      finish();
      error.textContent = 'Could not open the original picture for markup.';
      error.hidden = false;
    }
  }

  // Each gesture or run of typing is one undo step. A cancelled gesture
  // returns to its exact starting point without consuming a redo.
  function commit(before) {
    const s = session;
    s.past.push(before);
    s.future = [];
    error.hidden = true;
  }
  function historyStep(back) {
    const s = session;
    if (s.saving || s.drag) return;
    const from = back ? s.past : s.future;
    if (!from.length) return;
    (back ? s.future : s.past).push(s.marks);
    s.marks = from.pop();
    s.selected = Math.min(s.selected, s.marks.length - 1);
    s.typing = null;
    render();
  }
  function deleteMark() {
    const s = session;
    if (s.selected < 0 || s.saving || s.drag) return;
    commit(s.marks);
    s.marks = s.marks.filter((_, i) => i !== s.selected);
    s.selected = -1;
    render();
    image.focus({ preventScroll: true });
  }
  function abortDrag() {
    const s = session;
    if (!s?.drag) return;
    s.marks = s.drag.before;
    s.selected = s.drag.selected;
    s.drag = null;
    render();
  }

  function press(e) {
    const s = session;
    if (!s || s.saving || !s.hit || e.button !== 0) return;
    if (!e.isPrimary || s.drag) { abortDrag(); return; }
    if (e.target !== image && s.tool !== 'pan') return;
    e.preventDefault();
    image.focus({ preventScroll: true });
    if (e.isTrusted) image.setPointerCapture(e.pointerId);
    const a = imagePoint(s.canvas, e);
    const hit = s.tool === 'pan' ? -1 : s.hit(a);
    s.drag = { id: e.pointerId, a, hit, before: s.marks, selected: s.selected, x: e.clientX, y: e.clientY };
    s.selected = hit;
    save.disabled = true;
  }
  function markSize(canvas) {
    return Math.min(canvas.width / 5, canvas.height / 4, 16 * canvas.width / canvas.getBoundingClientRect().width);
  }

  function drag(e) {
    const s = session, d = s?.drag;
    if (!d || d.id !== e.pointerId) return;
    if (s.tool === 'pan') {
      panBy(e.clientX - d.x, e.clientY - d.y);
      d.x = e.clientX;
      d.y = e.clientY;
      return;
    }
    const { a, before, hit } = d;
    const b = imagePoint(s.canvas, e);
    const distance = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    const size = markSize(s.canvas);
    if (hit >= 0 && distance >= 3) {
      s.marks = before.slice();
      s.marks[hit] = movedMark(before[hit], b.x - a.x, b.y - a.y, s.canvas);
    } else if (hit < 0 && (s.tool === 'note' || distance >= 4)) {
      s.selected = before.length;
      s.marks = [...before, { kind: s.tool, a, b: s.tool === 'note' ? a : b, size, text: '' }];
    } else {
      s.selected = hit;
      s.marks = before;
    }
    render();
  }
  function release(e) {
    const s = session, d = s?.drag;
    if (!d || d.id !== e.pointerId) return;
    if (e.type !== 'pointerup') { abortDrag(); return; }
    drag(e);
    s.drag = null;
    if (s.marks !== d.before) commit(d.before);
    render();
    if (s.selected >= 0 && (s.tool === 'note' || s.marks === d.before)) {
      input.focus({ preventScroll: true });
      input.select();
    }
  }

  const stage = image.parentElement;
  stage.addEventListener('pointerdown', press);
  stage.addEventListener('pointermove', drag);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, release);
  cancel.addEventListener('click', finish);
  undo.addEventListener('click', () => historyStep(true));
  redo.addEventListener('click', () => historyStep(false));
  remove.addEventListener('click', deleteMark);
  tools.addEventListener('click', e => {
    const button = e.target.closest('[data-tool]');
    if (!button) return;
    if (!session) return begin(button);
    if (!session.hit || session.saving) return;
    abortDrag();
    session.tool = button.dataset.tool;
    session.selected = -1;
    render();
  });
  measure.addEventListener('click', () => {
    import('./calipers.js').then(mod => mod.openCalipers(image))
      .catch(error => reportChunkLoadError(error, { label: 'Calipers' }));
  });
  input.addEventListener('blur', () => { if (session) session.typing = null; });
  input.addEventListener('input', () => {
    const s = session;
    if (!s.typing) {
      s.typing = s.marks;
      commit(s.marks);
    }
    s.marks = s.marks.slice();
    s.marks[s.selected] = { ...s.marks[s.selected], text: input.value };
    render();
  });
  save.addEventListener('click', async () => {
    const s = session;
    if (!s?.hit || s.drag || s.saving || save.disabled) return;
    s.saving = true;
    error.hidden = true;
    render();
    try {
      const blob = s.marks.length ? await exportPicture(s.canvas) : null;
      if (session !== s) return;
      const focus = await putInDraft(target, s.marks, blob, s.abort.signal);
      if (session !== s) return;
      close();
      focus();
    } catch (reason) {
      if (session !== s) return;
      s.saving = false;
      render();
      error.textContent = `Draft unchanged. ${reason.message} Try again or cancel.`;
      error.hidden = false;
    }
  });

  function keydown(e) {
    const s = session;
    if (!s || e.key === 'Tab') return false;
    if (e.isComposing) return true;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (s.drag) abortDrag();
      else if (e.target === input) {
        if (s.typing) { historyStep(true); s.future = []; }
        image.focus({ preventScroll: true });
      } else finish();
      return true;
    }
    const mark = s.marks[s.selected];
    if (mark && e.altKey && e.key.startsWith('Arrow') && !s.drag && !s.saving) {
      e.preventDefault();
      const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      commit(s.marks);
      s.typing = null;
      s.marks = s.marks.slice();
      s.marks[s.selected] = movedMark(mark, dx * s.canvas.width * .02, dy * s.canvas.height * .02, s.canvas);
      render();
      return true;
    }
    if (e.target === input) {
      if (e.key === 'Enter') { e.preventDefault(); image.focus({ preventScroll: true }); }
      return true;
    }
    if (!s.hit || s.saving) return true;
    if (e.target === image && e.key === 'Enter' && !e.repeat && !s.drag) {
      e.preventDefault();
      if (s.selected < 0) {
        const r = stage.getBoundingClientRect();
        const a = imagePoint(s.canvas, { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
        commit(s.marks);
        s.selected = s.marks.length;
        s.marks = [...s.marks, { kind: 'note', a, b: a, size: markSize(s.canvas), text: '' }];
        render();
      }
      input.focus({ preventScroll: true });
      input.select();
      return true;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      historyStep(!e.shiftKey);
      return true;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteMark(); return true; }
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      if (!s.saving && !s.drag && s.marks.length) {
        const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
        if (s.selected < 0) s.selected = step < 0 ? s.marks.length - 1 : 0;
        else s.selected = (s.selected + step + s.marks.length) % s.marks.length;
        render();
      }
      return true;
    }
    return false;
  }

  // Starts marking the picture on show, once it can be.
  const mark = () => Promise.all([loadStyle('/image-markup.css'), image.decode()])
    .then(() => begin(find('[data-tool="arrow"]')), () => {});

  return { show, finish, keydown, mark, get active() { return Boolean(session); } };
}
