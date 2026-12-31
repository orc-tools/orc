import { $, toast } from './core.js';
import { appendVideoFeedback, canAddFeedback, feedbackRunId } from './image-feedback.js';
import { suggestedImageFilename } from './image-menu.js';
import { loadStyle } from './lazy-css.js';
import { SHORTCUT_IS_MAC } from './shortcuts.js';
import { colourAt, colourComparison, commonColours, comparison, distances, draftText, measure, regionPicker, scaled, size } from './calipers-measure.js';
import { drawCrops, drawGuideCrop, drawGuides, drawLoupe, drawMark, sampleAt } from './calipers-picture.js';

const ruler = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="m2 15 13-13 7 7-13 13z M6 11l3 3 M9 8l2 2 M12 5l3 3"/></svg>`;
const pipette = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="m10 6 8 8 M12 8l5-5a2.83 2.83 0 0 1 4 4l-5 5 M11 8 3 16v3l-1 3 3-1h3l8-8"/></svg>`;
const guidesIcon = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M2 4v16 M22 4v16 M6 12h12 M9 9l-3 3 3 3 M15 9l3 3-3 3"/></svg>`;
const alt = SHORTCUT_IS_MAC ? 'Option' : 'Alt';

// A draft stays bound to the conversation that opened the tool. Chat's
// feedback helper can also restore an offscreen Chat, e.g. from Assets.
function destination() {
  const field = $('nc-prompt');
  if (field?.getClientRects().length) {
    return field.dataset.orcAttachments && !field.disabled && !field.readOnly ? field : null;
  }
  const runId = feedbackRunId();
  return canAddFeedback(runId) && !$('chat-prompt')?.hasAttribute('data-private-report') ? runId : null;
}

async function addToDraft(target, localTray, text, file, signal) {
  const changed = 'The conversation or its privacy changed. Reopen Calipers to add the crop.';
  if (destination() !== target) throw new Error(changed);
  if (typeof target === 'string') return appendVideoFeedback(target, text, [file], signal, () => {});
  if (target.hasAttribute('data-private-report') !== Boolean(localTray)) throw new Error(changed);
  // Use orcAttachFiles' synchronous hook alone. The private tray claims the
  // file here; calling the uploader as a fallback would leak a private crop.
  // A text-only agent can also veto the event, without changing the tray.
  const before = localTray?.textContent;
  const allowed = target.dispatchEvent(new CustomEvent('orc:before-attach', { cancelable: true, detail: [file] }));
  if (localTray) {
    if (allowed || localTray.hidden || localTray.textContent === before) {
      throw new Error('The report could not keep the crop locally. Copy the text instead.');
    }
  } else {
    if (!allowed) throw new Error('This draft cannot take pictures. Copy the text instead.');
    const upload = await window.orcUploadAttachment(file, file.type, file.name, signal);
    if (signal.aborted || destination() !== target || target.hasAttribute('data-private-report')) throw new Error(changed);
    window.orcRestoreAttachments(target, [upload.reference]);
  }
  target.value += (target.value && !target.value.endsWith('\n') ? '\n' : '') + text;
  target.dispatchEvent(new Event('input', { bubbles: true }));
  return () => target.focus();
}

/** Opens Calipers on `image`, or on a paste, drop or chosen file without one. */
export async function openCalipers(image) {
  const from = location.hash;
  await loadStyle('/calipers.css');
  if (location.hash !== from || $('calipers')) return;
  const target = destination();
  const privateReport = target?.hasAttribute?.('data-private-report');
  const localTray = privateReport && target.closest('.newconv-prompt')?.querySelector('.private-report-files');
  const abort = new AbortController();
  const dialog = document.createElement('dialog');
  dialog.id = 'calipers';
  dialog.setAttribute('aria-label', 'Calipers');
  dialog.innerHTML = `
    <header>${ruler}<strong>Calipers</strong><span class="cal-name"></span>
      <div class="cal-group cal-zoom" role="group" aria-label="Picture zoom" hidden>
        <button aria-label="Zoom out">−</button><button title="Fit picture (0)">Fit</button><button aria-label="Zoom in">+</button>
      </div>
      <button class="cal-close">${image ? 'Back' : 'Close'}</button>
    </header>
    <div class="cal-empty">
      <h2>Paste or drop a screenshot</h2>
      <p>Compare gaps or sample colours. The original stays on this device.</p>
      <button class="cal-choose">Choose picture</button><input type="file" accept="image/png,image/jpeg,image/webp" hidden>
    </div>
    <section class="cal-work" hidden>
      <div class="calipers-stage">
        <div class="calipers-scroll"><canvas tabindex="0" role="application" aria-label="Screenshot. I picks colours, M measures gaps, G shows distance guides. Arrows move one pixel, Enter pins, C copies hex. Plus and minus zoom, zero fits."></canvas></div>
        <canvas class="cal-ink" aria-hidden="true"></canvas>
        <div class="cal-tip" hidden aria-hidden="true">
          <canvas width="270" height="190"></canvas>
          <div><i></i><span></span><span></span></div>
        </div>
        <span class="cal-copied" aria-live="polite" hidden></span>
      </div>
      <div class="calipers-tools"><div class="cal-group" role="group" aria-label="Tool">
        <button aria-pressed="true" title="Measure spacing (M)" aria-keyshortcuts="M">${ruler}Spacing</button>
        <button aria-pressed="false" title="Pick a colour (I)" aria-keyshortcuts="I">${pipette}Colour</button>
        <button aria-pressed="false" title="Distance guides (G)" aria-keyshortcuts="G">${guidesIcon}Guides</button>
      </div></div>
      <div class="calipers-panel">
        <div class="cal-options">
          <div class="cal-row cal-axis">Measure<div class="cal-group" role="group" aria-label="Direction">
            <button data-axis="auto" aria-pressed="true" title="Use the shorter span at A for both measurements">Auto</button>
            <button data-axis="width" aria-pressed="false">Width</button><button data-axis="height" aria-pressed="false">Height</button>
          </div></div>
          <div class="cal-row cal-between" hidden>Measure between<div class="cal-group" role="group" aria-label="Measure between">
            <button data-guide="edges" aria-pressed="true" title="Find the bounds of each connected colour">Edges</button>
            <button data-guide="points" aria-pressed="false" title="Measure between the exact pixels you pick">Points</button>
          </div></div>
          <div class="cal-row">Capture scale<div class="cal-group" role="group" aria-label="Image pixels per CSS pixel">
            <button data-scale="1" aria-pressed="true">1×</button><button data-scale="2" aria-pressed="false">2×</button><button data-scale="3" aria-pressed="false">3×</button>
          </div></div>
          <label><input type="checkbox"> Allow slight colour noise (±6)</label>
        </div>
        <div class="cal-sample">
          <canvas width="270" height="190" aria-hidden="true"></canvas>
          <div><span class="cal-xy"></span><span class="cal-color"></span><span class="cal-live"></span></div>
        </div>
        <div class="cal-results">
          <div class="cal-row"><strong role="status"></strong><button class="cal-undo" hidden>Undo</button></div>
          <div class="cal-distances" aria-live="polite" aria-atomic="true" hidden></div>
          <p class="cal-hint"></p>
          <div class="cal-picks" hidden></div>
          <label hidden><input type="checkbox"><span></span></label>
          <canvas class="cal-crops" role="img" aria-label="Marked crops for the draft" hidden></canvas>
          <p class="cal-raw"></p>
        </div>
        <div class="cal-palette" hidden>
          <div class="cal-row"><strong>Common colours</strong><button>Copy all</button></div>
          <div class="cal-fills"></div>
        </div>
        <footer><p class="cal-notice" hidden></p><p class="cal-notice cal-whole" hidden>The preview includes the whole picture.</p>
          <button class="cal-copy">Copy text</button><button class="cal-add">Add to draft</button></footer>
      </div>
      <div class="cal-keys">M Spacing · I Colour · G Guides · Hold ${alt} for distances · <span></span>+ / − Zoom · Arrows move 1 px · Enter pins</div>
    </section>
    <p role="alert" hidden></p>`;
  const find = selector => dialog.querySelector(selector);
  const work = find('.cal-work'), scroll = find('.calipers-scroll'), source = scroll.firstElementChild;
  const ink = find('.cal-ink'), crops = find('.cal-crops'), error = find('[role=alert]');
  const [minus, fit, plus] = find('.cal-zoom').children;
  const undo = find('.cal-undo'), add = find('.cal-add'), copy = find('.cal-copy');
  const [spacing, pickerTool, guideTool] = find('.calipers-tools .cal-group').children;
  const tip = find('.cal-tip'), lens = tip.firstElementChild, picks = find('.cal-picks');
  const [swatch, code, detail] = tip.lastElementChild.children;
  const palette = find('.cal-palette');
  const match = find('.cal-results input');
  const status = find('[role=status]'), dimensions = find('.cal-distances');
  const gaps = [], colours = [], guides = [], matched = new Set();
  let points = gaps, marks = [], fills, pickRegion, peek, exactPoints = false;
  let pixels, cursor, hover, drag, copiedTimer, zoom = 0, axis = 'auto', scale = 1, tolerance = 0;
  const fail = message => { error.textContent = message; error.hidden = false; };
  const text = () => draftText(source, marks, scale, tolerance, match.checked);

  function close() {
    // The native close event runs in a later task, possibly after an upload.
    abort.abort();
    dialog.close();
  }

  function box(point) {
    if (points === guides && exactPoints) {
      const x = point.x + .5, y = point.y + .5;
      return { left: x, top: y, right: x, bottom: y };
    }
    pickRegion ||= regionPicker(pixels);
    return pickRegion(point);
  }

  function showGuides(boxes, preview) {
    const reading = distances(boxes);
    const title = (preview ? 'Preview: ' : '') + (reading?.title || (boxes.length ? 'Pick B' : 'Pick A'));
    if (status.textContent !== title) status.textContent = title;
    dimensions.hidden = !reading;
    const hint = preview ? `Release ${alt} to return to your pins.` : [
      exactPoints ? 'Pick two pixels to measure between their centres.' : 'Pick a solid fill, then move over another. Use Points for gradients or text.',
      exactPoints ? 'Move to the second pixel and click to pin B.' : 'Hover another fill to see the gap, or a surrounding fill for insets. Click to pin B.',
      'Pick another spot to move B.'
    ][marks.length];
    if (find('.cal-hint').textContent !== hint) find('.cal-hint').textContent = hint;
    if (!reading) return;
    const values = reading.lines.map(({ name, start, end }) => {
      const raw = scale === 1 ? '' : `${end - start} image px`;
      return `<span>${name}</span><b>${size(end - start, scale)}</b><span>${raw}</span>`;
    }).join('');
    if (dimensions.innerHTML !== values) dimensions.innerHTML = values;
  }

  function paint() {
    if (!pixels || !dialog.open) return;
    const ctx = ink.getContext('2d');
    const view = ink.getBoundingClientRect(), r = source.getBoundingClientRect();
    const rect = { left: r.left - view.left, top: r.top - view.top, sx: r.width / source.width, sy: r.height / source.height };
    ctx.setTransform(ink.width / view.width, 0, 0, ink.height / view.height, 0, 0);
    ctx.clearRect(0, 0, view.width, view.height);
    if (hover) cursor = sampleAt(source, hover.clientX, hover.clientY);
    const point = cursor || points.at(-1) || { x: Math.floor(source.width / 2), y: Math.floor(source.height / 2) };
    const { x, y } = point;
    const colour = colourAt(pixels, point);
    const picking = points === colours, guiding = points === guides;
    const sample = picking || guiding ? colour : measure(pixels, point, marks[0]?.axis || axis, tolerance);
    if (!picking) {
      drawLoupe(find('.cal-sample canvas'), source, point);
      find('.cal-xy').textContent = `x ${x}  y ${y}`;
      find('.cal-color').textContent = colour.hex;
      find('.cal-live').textContent = guiding ? '' : `${size(sample.length, scale)} ${sample.axis === 'height' ? 'high' : 'wide'}`;
    }
    if (guiding || (peek && cursor)) {
      tip.hidden = true;
      const preview = Boolean(peek && cursor);
      const anchor = preview ? peek : marks[0];
      const area = cursor && !drag?.moved ? box(cursor) : null;
      const boxes = preview ? [anchor] : marks.slice();
      if (area && boxes.length < 2 && (!anchor || distances([anchor, area]))) boxes.push(area);
      drawGuides(ctx, boxes, rect, view.width, view.height, scale, Boolean(anchor));
      if (guiding) {
        showGuides(anchor ? boxes : [], preview);
        copy.disabled = add.disabled = crops.hidden = preview || marks.length !== 2;
        if (!preview && cursor && !hover && marks.length === 2) drawMark(ctx, colour, rect, view.width, view.height, scale);
        const fill = area || boxes.at(-1);
        if (!exactPoints && fill) {
          find('.cal-live').textContent = `${scaled(fill.right - fill.left, scale)} × ${size(fill.bottom - fill.top, scale)}`;
        }
      }
      return;
    }
    for (const mark of marks) drawMark(ctx, mark, rect, view.width, view.height, scale, marks);
    const cx = rect.left + (x + .5) * rect.sx, cy = rect.top + (y + .5) * rect.sy;
    tip.hidden = !cursor || drag?.moved || cx < 0 || cx > view.width || cy < 0 || cy > view.height;
    if (tip.hidden) return;
    if (!points.some(p => p.x === x && p.y === y)) drawMark(ctx, sample, rect, view.width, view.height, scale);
    lens.hidden = !picking || view.height < 300;
    if (!lens.hidden) drawLoupe(lens, source, point);
    swatch.style.backgroundColor = colour.hex;
    code.textContent = colour.hex;
    const ratio = picking && colours.length && colourComparison([colours[0], colour]).value;
    detail.textContent = picking ? (ratio ? `${ratio} vs A` : `x ${x} y ${y}`) : size(sample.length, scale);
    // Leave room for the A label when sampling adjacent text and fill.
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const clearance = points.length ? 44 : 20;
    tip.style.left = `${Math.max(0, Math.min(cx - w / 2, view.width - w))}px`;
    const top = cy > h + clearance ? cy - h - clearance : cy + clearance;
    tip.style.top = `${Math.max(0, Math.min(top, view.height - h))}px`;
  }

  function update(switching = false) {
    const picking = points === colours, guiding = points === guides;
    peek = null;
    marks = [];
    for (const point of points) marks.push(picking ? point : guiding ? box(point) : measure(pixels, point, marks[0]?.axis || axis, tolerance));
    if (guiding && marks.length === 2 && !distances(marks)) marks.pop();
    if (!switching) cursor = hover = null;
    error.hidden = true;
    copy.textContent = 'Copy text';
    find('.cal-keys span').textContent = picking ? 'C Copy hex · Shift+C Copy RGB · ' : '';
    undo.hidden = !points.length;
    copy.disabled = add.disabled = crops.hidden = guiding ? marks.length !== 2 : !points.length;
    dimensions.hidden = true;
    match.parentElement.hidden = true;
    if (!switching) match.checked = false;
    if (!guiding) {
      const { result, request, hint } = picking ? colourComparison(colours) : comparison(marks, scale);
      status.textContent = result;
      match.parentElement.hidden = !request;
      if (request) match.nextElementSibling.textContent = `Include “${request}”`;
      find('.cal-hint').textContent = hint || ['Pick a solid colour inside a gap. Calipers finds both edges.',
        'Pick a second spot to compare along the same axis.', 'Click another spot to move B.'][points.length];
    }
    picks.hidden = !picking || !points.length;
    picks.replaceChildren();
    if (!picks.hidden) {
      for (const [i, { hex, rgb }] of colours.entries()) {
        const row = document.createElement('div');
        const name = i ? 'B' : 'A';
        row.innerHTML = `${name}<i></i><button></button><button></button>`;
        row.firstElementChild.style.backgroundColor = hex;
        for (const [index, button] of row.querySelectorAll('button').entries()) {
          const value = index ? rgb : hex;
          button.title = `Copy ${name} as ${index ? 'RGB' : 'hex'}`;
          button.textContent = value;
          button.onclick = () => copyValue(value);
        }
        picks.append(row);
      }
    }
    const raw = find('.cal-raw');
    raw.textContent = points === gaps ? marks.map((s, i) => `${i ? 'B' : 'A'}: ${s.length} image px`).join('  ·  ') : '';
    if (!guiding && !crops.hidden) drawCrops(crops, source, marks, scale);
    const whole = guiding && !crops.hidden && drawGuideCrop(crops, source, marks, scale);
    find('.cal-whole').hidden = !whole || add.hidden;
    paint();
  }

  function select(next) {
    if (next !== points) {
      if (match.checked) matched.add(points);
      else matched.delete(points);
      points = next;
      match.checked = matched.has(points);
      spacing.setAttribute('aria-pressed', String(points === gaps));
      pickerTool.setAttribute('aria-pressed', String(points === colours));
      guideTool.setAttribute('aria-pressed', String(points === guides));
      find('.cal-options').hidden = find('.cal-sample').hidden = points === colours;
      find('.cal-axis').hidden = find('.cal-options label').hidden = points !== gaps;
      find('.cal-between').hidden = points !== guides;
      if (points === colours && !fills) {
        fills = commonColours(pixels);
        const all = palette.querySelector('button');
        all.hidden = fills.length < 2;
        all.onclick = () => copyValue(fills.join('\n'), `${fills.length} colours`);
        for (const hex of fills) {
          const button = document.createElement('button');
          button.setAttribute('aria-label', `Copy ${hex}`);
          button.innerHTML = `<i></i>${hex}`;
          button.firstElementChild.style.backgroundColor = hex;
          button.onclick = () => copyValue(hex);
          find('.cal-fills').append(button);
        }
      }
      palette.hidden = points !== colours || !fills.length;
      find('.calipers-panel').scrollTop = 0;
      update(true);
    }
    source.focus({ preventScroll: true });
  }
  spacing.onclick = () => select(gaps);
  pickerTool.onclick = () => select(colours);
  guideTool.onclick = () => select(guides);

  const fitScale = () => Math.min(scroll.clientWidth / source.width, scroll.clientHeight / source.height, 1);
  function resize() {
    if (!pixels || !dialog.open) return;
    const factor = zoom || fitScale();
    source.style.width = `${source.width * factor}px`;
    source.style.height = `${source.height * factor}px`;
    source.style.imageRendering = factor > 1 ? 'pixelated' : 'auto';
    ink.width = Math.round(ink.clientWidth * Math.min(2, devicePixelRatio));
    ink.height = Math.round(ink.clientHeight * Math.min(2, devicePixelRatio));
    fit.textContent = zoom ? `${Math.round(zoom * 100)}%` : 'Fit';
    minus.disabled = factor <= fitScale();
    plus.disabled = factor >= 32;
    paint();
  }

  function zoomBy(factor, pointer) {
    const r = scroll.getBoundingClientRect();
    const x = pointer ? pointer.clientX - r.left : r.width / 2;
    const y = pointer ? pointer.clientY - r.top : r.height / 2;
    const point = pointer ? sampleAt(source, pointer.clientX, pointer.clientY)
      : cursor || points.at(-1) || sampleAt(source, r.left + x, r.top + y);
    const next = (zoom || fitScale()) * factor;
    zoom = next <= fitScale() ? 0 : Math.min(32, next);
    resize();
    if (point) {
      scroll.scrollLeft = (point.x + .5) * zoom - x;
      scroll.scrollTop = (point.y + .5) * zoom - y;
    }
    if (pointer) cursor = sampleAt(source, pointer.clientX, pointer.clientY);
    paint();
  }
  minus.onclick = () => zoomBy(.5);
  fit.onclick = () => zoomBy(0);
  plus.onclick = () => zoomBy(2);
  scroll.onscroll = paint;
  scroll.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * .01), e);
  }, { passive: false });
  const observer = new ResizeObserver(resize);
  observer.observe(scroll);

  function pin(point) {
    if (!point || peek) return;
    if (points === guides && marks.length && !distances([marks[0], box(point)])) return;
    points[Math.min(1, points.length)] = points === colours ? colourAt(pixels, point) : point;
    update();
    if (points !== gaps) find('.calipers-panel').scrollTop = 0;
  }
  source.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    source.focus({ preventScroll: true });
    source.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, left: scroll.scrollLeft, top: scroll.scrollTop };
  };
  source.onpointermove = e => {
    if (!e.isPrimary) return;
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      if (drag.moved) {
        scroll.scrollLeft = drag.left - dx;
        scroll.scrollTop = drag.top - dy;
        source.classList.add('dragging');
      }
    }
    hover = e;
    paint();
  };
  source.onpointerup = e => {
    if (e.isPrimary && drag && !drag.moved) pin(sampleAt(source, e.clientX, e.clientY));
  };
  source.onlostpointercapture = () => { drag = null; source.classList.remove('dragging'); };
  source.onpointerleave = () => { cursor = hover = null; paint(); };
  undo.onclick = () => { points.pop(); update(); source.focus({ preventScroll: true }); };
  find('.cal-options').onclick = e => {
    const button = e.target.closest('button');
    if (!button) return;
    for (const sibling of button.parentElement.children) sibling.setAttribute('aria-pressed', String(sibling === button));
    if (button.dataset.axis) axis = button.dataset.axis;
    else if (button.dataset.guide) exactPoints = button.dataset.guide === 'points';
    else scale = Number(button.dataset.scale);
    update();
  };
  find('.cal-options input').onchange = e => { tolerance = e.target.checked ? 6 : 0; update(); };
  match.onchange = () => { copy.textContent = 'Copy text'; };
  function endPeek() {
    if (peek) { peek = null; paint(); }
  }
  window.addEventListener('blur', endPeek, { signal: abort.signal });
  window.addEventListener('hashchange', close, { signal: abort.signal });
  dialog.onkeyup = e => { if (e.key === 'Alt') endPeek(); };
  dialog.onkeydown = e => {
    // The lightbox beneath us owns the very same arrows, zoom keys and Escape.
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (!pixels || work.inert || e.metaKey || e.ctrlKey) return;
    if (e.key === 'Alt' && !e.repeat && (points.length || cursor)) {
      e.preventDefault();
      peek = box(points[0] || cursor);
      paint();
    }
    if (e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'i' || key === 'm' || key === 'g') {
      e.preventDefault();
      select(key === 'i' ? colours : key === 'g' ? guides : gaps);
    } else if (key === 'c' && (cursor || points.length)) {
      e.preventDefault();
      const colour = colourAt(pixels, cursor || points.at(-1));
      if (!e.repeat) copyValue(e.shiftKey ? colour.rgb : colour.hex);
    } else if (['+', '=', '-', '0'].includes(e.key)) {
      e.preventDefault();
      zoomBy(e.key === '0' ? 0 : e.key === '-' ? .5 : 2, hover);
    } else if (e.key === 'Backspace' && points.length) {
      e.preventDefault(); undo.click();
    } else if (e.target === source) {
      const point = cursor || points.at(-1) || { x: Math.floor(source.width / 2), y: Math.floor(source.height / 2) };
      if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) pin(point); return; }
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
      const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
      hover = null;
      cursor = { x: Math.max(0, Math.min(source.width - 1, point.x + dx)), y: Math.max(0, Math.min(source.height - 1, point.y + dy)) };
      paint();
    }
  };

  async function copyValue(value, label = value) {
    error.hidden = true;
    try {
      await navigator.clipboard.writeText(value);
      if (!dialog.open) return;
      if (!label) { copy.textContent = 'Copied'; return; }
      const copied = find('.cal-copied');
      copied.textContent = `Copied ${label}`;
      copied.hidden = false;
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => { copied.hidden = true; }, 1600);
    } catch { fail('Could not copy. Allow clipboard access and try again.'); }
  }
  copy.onclick = () => copyValue(text(), null);
  add.hidden = !target || (privateReport && !localTray);
  const notice = find('.cal-notice');
  if (localTray) notice.textContent = 'Private report. The crop stays in memory until you submit. Reloading discards it.';
  else if (privateReport || (!target && $('chat-prompt')?.hasAttribute('data-private-report'))) {
    notice.textContent = 'This private draft can’t take a local crop here. Copy the measurements instead.';
  } else if (!target) notice.textContent = 'Open a writable conversation to add the crop to a draft.';
  else if (!image) notice.textContent = 'Add to draft uploads the marked crop to Orc.';
  notice.hidden = !notice.textContent;
  add.onclick = async () => {
    if (work.inert || add.hidden) return;
    work.inert = true;
    add.textContent = 'Adding…';
    try {
      const blob = await new Promise(done => crops.toBlob(done));
      if (!blob) throw new Error('Could not make the crop. Copy the text instead.');
      if (!dialog.open) return;
      const focus = await addToDraft(target, localTray, text(), new File([blob], 'measurements.png', { type: 'image/png' }), abort.signal);
      if (!dialog.open || !focus) return;
      close();
      if (image) $('lightbox-close').click();
      focus();
    } catch (e) {
      work.inert = false;
      add.textContent = 'Add to draft';
      if (target?.hasAttribute?.('data-private-report') !== privateReport || target !== destination()) {
        add.hidden = notice.hidden = find('.cal-whole').hidden = true;
      }
      fail(e.message || 'Could not add the crop. Try again.');
    }
  };

  function show(img, title) {
    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h || w * h > 16777216 || Math.max(w, h) > 16384) {
      fail('Use a smaller crop, up to 16 megapixels and 16,384 pixels on either side.');
      return;
    }
    source.width = w;
    source.height = h;
    const ctx = source.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    pixels = ctx.getImageData(0, 0, w, h);
    // A filename containing a ticket key would turn an ordinary draft into
    // a private report after upload. Keep it in the viewer, out of the text.
    const name = title.replace(/-[a-f0-9]{16}-[a-f0-9]{10}(?=\.[^.]+$)/, '').replace(/\s+/g, ' ').slice(0, 120) || 'Screenshot';
    find('.cal-name').textContent = `${name} · ${w} × ${h}`;
    find('.cal-empty').hidden = true;
    work.hidden = find('.cal-zoom').hidden = false;
    resize();
    update();
    source.focus({ preventScroll: true });
  }
  const picker = find('input[type=file]');
  async function load(file) {
    if (pixels || picker.disabled) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file?.type)) return fail('Choose a PNG, JPEG or WebP screenshot.');
    const img = new Image();
    img.src = URL.createObjectURL(file);
    picker.disabled = true;
    try {
      await img.decode();
      if (dialog.open) show(img, file.name);
    } catch { fail('Could not read the picture. Try a different screenshot.'); }
    finally { URL.revokeObjectURL(img.src); picker.disabled = false; }
  }
  find('.cal-choose').onclick = () => picker.click();
  picker.onchange = () => { if (picker.files.length) load(picker.files[0]); picker.value = ''; };
  dialog.onpaste = e => { e.preventDefault(); e.stopPropagation(); load(e.clipboardData.files[0]); };
  dialog.ondragover = e => e.preventDefault();
  dialog.ondrop = e => { e.preventDefault(); e.stopPropagation(); load(e.dataTransfer.files[0]); };
  find('.cal-close').onclick = close;
  dialog.oncancel = close;
  dialog.onclose = () => {
    observer.disconnect();
    clearTimeout(copiedTimer);
    source.width = ink.width = crops.width = 0;
    dialog.remove();
  };
  document.body.append(dialog);
  dialog.showModal();
  if (image) {
    try { show(image, image.alt || suggestedImageFilename(new URL(image.src))); }
    catch { close(); toast('Could not read this picture. Paste a screenshot into Calipers instead.', { tone: 'error' }); }
  }
}
