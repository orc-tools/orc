import { openImageMenu } from './image-menu.js';
import { comparePictures } from './picture-changes.js';
import { longPage, WIDE_RATIO } from './picture-pairs.js';
import { reducedMotion } from './motion.js';

function restingPoint(before, after) {
  const { areas } = comparePictures(before, after);
  if (!areas?.length) return 50;
  const left = Math.min(...areas.map(area => area.left));
  const right = Math.max(...areas.map(area => area.right));
  return Math.max(15, Math.min(85, 50 * (left + right)));
}

function sweep(t, rest) {
  const ease = x => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, x)))) / 2;
  return t < .55 ? 100 * (1 - ease((t - .12) / .43)) : rest * ease((t - .64) / .36);
}

// Side by side means side by side, unless each picture would be a thin strip.
const NARROW = 600;
const stacks = (width, height, room, narrow) => width > WIDE_RATIO * height || (room < narrow && width > height);

// Slider starts on. One choice applies across runs and in full screen.
const SLIDER_KEY = 'orc-picture-slider';
let slider = null;
export function sliderChosen() {
  if (slider === null) {
    try { slider = localStorage.getItem(SLIDER_KEY) !== 'off'; } catch { slider = true; }
  }
  return slider;
}
export function chooseSlider(on) {
  slider = on;
  try { localStorage.setItem(SLIDER_KEY, on ? 'on' : 'off'); } catch { /* Kept until Orc reloads. */ }
}

export const SLIDER_BUTTON = `<button type="button" class="slide-compare" aria-pressed="false" hidden
  title="Drag a line between Before and After.">Slider</button>`;

// A mouse drags the small copies along. Touch and trackpads scroll them already.
// Only a press on a copy counts, so the scrollbar keeps its own drag.
function dragToScroll(nav) {
  let drag = null;
  nav.addEventListener('pointerdown', event => {
    drag = null;
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.ctrlKey || !event.target.closest('button')) return;
    drag = { x: event.clientX, left: nav.scrollLeft, moved: false };
  });
  nav.addEventListener('pointermove', event => {
    if (!drag || !(event.buttons & 1)) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) <= 4 || nav.scrollWidth <= nav.clientWidth) return;
      drag.moved = true;
      nav.setPointerCapture(event.pointerId);
      nav.dataset.dragging = '';
    }
    nav.scrollLeft = drag.left - dx;
  });
  nav.addEventListener('lostpointercapture', () => { delete nav.dataset.dragging; });
  // The click that ends a drag picks nothing. One from the keyboard has no detail.
  nav.addEventListener('click', event => {
    if (drag?.moved && event.detail) event.stopPropagation();
    drag = null;
  }, true);
}

// A bar for each picture, or a small copy of it when `sources` has them.
// Returns what marks the one on show.
export function slideSteps(nav, titles, sources) {
  nav.classList.add(sources ? 'slide-thumbs' : 'slide-steps');
  nav.replaceChildren(...titles.map((title, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.goto = i;
    button.title = title;
    button.setAttribute('aria-label', `${i + 1} of ${titles.length} · ${title}`);
    if (sources) {
      const image = new Image(), name = document.createElement('span');
      image.alt = '';
      image.draggable = false;
      image.src = sources[i];
      name.textContent = title;
      button.append(image, name);
    }
    return button;
  }));
  if (sources) dragToScroll(nav);
  let current;
  // Move only the strip: scrollIntoView would move the page under the card, or
  // pan it above a phone keyboard.
  function reveal() {
    if (!current || !nav.clientWidth) return;
    const { offsetLeft, offsetWidth } = current;
    if (offsetLeft < nav.scrollLeft) nav.scrollLeft = offsetLeft;
    else if (offsetLeft + offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = offsetLeft + offsetWidth - nav.clientWidth;
  }
  // Rotation can leave the current bar out of sight.
  new ResizeObserver(reveal).observe(nav);
  return index => {
    [...nav.children].forEach((button, i) => {
      button.setAttribute('aria-current', String(i === index));
      button.classList.toggle('past', i < index);
    });
    current = nav.children[index];
    reveal();
  };
}

// Shows a Before and After as one picture split by a line, or, with `compare`
// off, both whole. The labels and the line share the pictures' coordinates.
// `room` gives the tallest a picture may be. Without it the host's height
// decides, and only the pictures scroll when a full-page capture is taller.
// `narrow` is the width under which landscape pictures stack instead of sitting
// side by side. `captions` puts each label in front of its sentence, under the
// picture, instead of in a band on top.
// `ready` resolves once they are drawn, to whether there are two to compare.
export function mountSlide(host, { before, after, label, says = [], rest, animate, room, narrow = NARROW, captions = false, compare = true }) {
  host.innerHTML = `<div class="picture-slide">
    <div class="slide-names"></div><div class="pairing"></div>
    <div class="slide-line" aria-hidden="true"><svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17 15l-7 7 7 7m10-14 7 7-7 7"/></svg></div>
    <input type="range" min="0" max="100" aria-label="Before and after">
  </div><div class="slide-says"></div>`;
  const [frame, words] = host.children;
  const names = frame.querySelector('.slide-names'), pictures = frame.querySelector('.pairing');
  const range = frame.querySelector('input');
  const items = [];
  let stopped = false, destroyed = false, drawn = false, pointing = false, animation, target, position = 50;

  function add(src, text, saying) {
    if (!src) return;
    const name = document.createElement(captions ? 'strong' : 'span'), layer = document.createElement('div');
    const img = new Image();
    if (!captions) name.className = 'slide-name';
    name.textContent = img.alt = text;
    img.draggable = false;
    img.src = src;
    const media = document.createElement('div');
    media.className = 'slide-media';
    media.append(img);
    layer.append(media);
    pictures.append(layer);
    const said = saying || captions ? document.createElement('p') : null;
    if (captions) said.append(name, ' ');
    said?.append(saying || '');
    items.push({ img, name, layer, media, said });
  }
  add(before, 'Before', says[0]);
  add(after, before ? 'After' : label || 'After', says[1]);

  function set(percent) {
    position = Math.min(100, Math.max(0, percent));
    frame.style.setProperty('--at', `${position}%`);
    range.value = Math.round(position);
    range.setAttribute('aria-valuetext', `${range.value}% Before, ${100 - range.value}% After`);
  }
  function stop() {
    stopped = true;
    cancelAnimationFrame(animation);
  }
  function move(event) {
    if (range.disabled || !event.isPrimary) return;
    if (event.pointerType !== 'mouse' && !frame.hasPointerCapture(event.pointerId)) return;
    const rect = frame.getBoundingClientRect();
    if (!rect.width) return;
    // A fast sweep can skip the last pixels. Keep the split on exits above or below.
    if (event.type === 'pointerleave') {
      if (event.clientY < rect.top || event.clientY > rect.bottom) return;
      if (event.clientX > rect.left && event.clientX < rect.right) return;
    }
    stop();
    set(100 * (event.clientX - rect.left) / rect.width);
  }
  frame.onpointerdown = event => {
    if (range.disabled || !event.isPrimary || event.button !== 0) return;
    frame.setPointerCapture(event.pointerId);
    move(event);
  };
  frame.onpointermove = move;
  frame.onpointerleave = move;
  frame.onpointerup = event => {
    if (frame.hasPointerCapture(event.pointerId)) move(event);
  };
  range.onkeydown = event => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) showMenu(event);
  };
  frame.oncontextmenu = showMenu;
  function showMenu(event) {
    if (!drawn || items.length !== 2 || pointing) return;
    const img = event.target === range ? items[1].img : event.target.closest('img');
    if (!img) return;
    openImageMenu(event, img, range.disabled ? null : range, { before, after });
  }
  range.oninput = () => { stop(); set(range.valueAsNumber); };

  function arrange() {
    const pair = items.length === 2, beside = pair && !compare;
    range.disabled = !pair || beside || pointing;
    frame.classList.toggle('split', !range.disabled);
    frame.classList.toggle('beside', beside);
    items.forEach(({ name, layer, said }, i) => {
      name.hidden = layer.hidden = pair && compare && pointing && i === (position > 50 ? 1 : 0);
      // Side by side, each picture carries its own label and sentence.
      if (!captions && beside) layer.prepend(name);
      else if (!captions) names.append(name);
      if (said) (beside ? layer : words).append(said);
      said?.classList.toggle('slide-said-after', pair && i === 1);
    });
    words.classList.toggle('slide-says-pair', pair);
    words.hidden = !words.childElementCount;
    layout();
  }
  function point(active) {
    if (active) stop();
    pointing = active;
    arrange();
  }

  function layout() {
    if (!drawn || !items.length) return;
    const width = Math.max(...items.map(({ img }) => img.naturalWidth));
    const height = Math.max(...items.map(({ img }) => img.naturalHeight));
    const beside = frame.classList.contains('beside'), stacked = beside && stacks(width, height, host.clientWidth, narrow);
    frame.classList.toggle('stacked', stacked);
    const band = captions ? 0 : Math.max(...items.map(({ name }) => name.offsetHeight + parseFloat(getComputedStyle(name).marginBottom)));
    const gap = parseFloat(getComputedStyle(pictures).columnGap) || 0;
    const rows = stacked ? 2 : 1, columns = beside && !stacked ? 2 : 1;
    const tall = room?.() ?? Math.max(1, (host.clientHeight - (rows - 1) * gap) / rows - band);
    const long = longPage(width, height);
    const scale = Math.min(1.5, (host.clientWidth - (columns - 1) * gap) / columns / width, long ? Infinity : tall / height);
    frame.style.width = words.style.width = `${width * scale * columns + (columns - 1) * gap}px`;
    const shown = Math.min(tall, height * scale);
    pictures.style.height = !beside ? `${shown}px` : long && !room ? `${shown + band}px` : '';
    for (const { img, media } of items) {
      media.style.width = `${img.naturalWidth * scale}px`;
      media.style.maxHeight = room ? `${tall}px` : '';
    }
  }
  const resize = new ResizeObserver(layout);
  async function draw() {
    await Promise.all(items.map(async ({ img }) => {
      try {
        await img.decode();
      } catch {
        // Moving a slide through Chat's template can interrupt decoding
        // while the image is still loading. Wait for the actual result.
        if (!img.complete) await new Promise(resolve => { img.onload = img.onerror = resolve; });
      }
    }));
    if (destroyed) return false;
    for (const item of [...items]) {
      if (item.img.naturalWidth) continue;
      for (const node of [item.layer, item.name, item.said]) node?.remove();
      items.splice(items.indexOf(item), 1);
      if (!items.length) {
        host.textContent = 'This capture is unavailable.';
        return false;
      }
      items[0].name.textContent += ` · ${item.img.alt} unavailable`;
    }
    drawn = true;
    arrange();
    resize.observe(host);
    if (items.length !== 2) return false;
    if (stopped) return true;
    target = rest ?? restingPoint(items[0].img, items[1].img);
    if (!animate || !compare || reducedMotion()) {
      set(target);
      return true;
    }
    const start = performance.now();
    function tick(now) {
      const t = (now - start) / 2300;
      if (t >= 1 || reducedMotion()) return set(target);
      set(sweep(t, target));
      animation = requestAnimationFrame(tick);
    }
    tick(start);
    return true;
  }
  arrange();
  set(rest ?? 50);
  return {
    set, stop, point, layout, ready: draw(),
    compare(on) {
      if (target !== undefined && !stopped) {
        stop();
        set(target);
      }
      compare = on;
      arrange();
    },
    destroy() { destroyed = true; stop(); resize.disconnect(); },
  };
}
