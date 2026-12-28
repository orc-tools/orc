import { defineFunMode } from '/js/fun-modes.js';
import { reducedMotion } from '/js/motion.js';
import { OPEN_GROUND } from '/theme-kit/4/world.js';
import { band } from './band.js';

const percent = (n, total) => 100 * n / total + '%';

function musician(piece, name) {
  const { width, height, parts } = band[name];
  const player = piece('headliner-player', { 'aspect-ratio': `${width} / ${height}` });
  function cutout({ name, cell: [u, v, w, h], at: [x, y], pin, hand }, parent, left, top, pw, ph) {
    const part = piece('headliner-cut headliner-' + name, {
      left: percent(x - left, pw), top: percent(y - top, ph), width: percent(w, pw), height: percent(h, ph),
      'background-position': `${percent(u, 2408 - w)} ${percent(v, 2100 - h)}`,
      'background-size': `${percent(2408, w)} ${percent(2100, h)}`,
    });
    if (pin) part.style.transformOrigin = `${percent(pin[0] - x, w)} ${percent(pin[1] - y, h)}`;
    if (hand) cutout(hand, part, x, y, w, h);
    parent.append(part);
  }
  for (const part of parts) cutout(part, player, 0, 0, width, height);
  const wing = piece('headliner-wing headliner-' + name);
  wing.append(piece('headliner-blast'), piece('headliner-bill', name), player,
    piece('headliner-solo', name === 'gary' ? 'Ba-dum!' : 'Krrang!'));
  return wing;
}

const lights = [];
// Only the trusses are mirrored. The light pools fall behind the performers,
// the front row stands in front of them, and the paper sits above it all.
function concert(piece) {
  const stage = piece('headliner-stage');
  stage.setAttribute('aria-hidden', 'true');
  for (const side of ['left', 'right']) {
    const rig = piece('headliner-rig headliner-' + side);
    for (const [i, colour] of ['gold', 'pink', 'blue'].entries()) {
      const light = piece('headliner-light', {
        left: 9.35 + i * 2.1 + '%', top: 11.2 + i * 2 + '%', color: `var(--headliner-${colour})`,
        '--headliner-aim': -5 - 11 * i + 'deg', '--headliner-phase': -i * 1.5 + 's',
      });
      const ray = piece('headliner-ray');
      lights.push({ light, ray, mirrored: side === 'right' });
      light.append(ray);
      rig.append(light);
    }
    stage.append(rig);
  }
  stage.append(musician(piece, 'gary'), musician(piece, 'sheila'), piece('headliner-pit'), piece('headliner-paper'));
  return stage;
}

// Three successive eases smooth the start, travel and stop of a turn.
// Keep their momentum across edits, including a jump to the next line.
function glide(value) {
  let lead = value, middle = value;
  return (target, blend) => {
    lead += (target - lead) * blend;
    middle += (lead - middle) * blend;
    value += (middle - value) * blend;
    return value;
  };
}

let tracking, lastFrame, lastEdit;
function stopTracking() {
  cancelAnimationFrame(tracking);
  tracking = null;
  for (const lamp of lights) {
    lamp.release?.cancel();
    lamp.ray.style.removeProperty('transform');
  }
}

function steer(now) {
  if (reducedMotion()) return stopTracking();
  const blend = 1 - Math.exp(-(now - lastFrame) / 90);
  lastFrame = now;
  const release = now - lastEdit >= 1170;
  for (const lamp of lights) {
    const angle = lamp.turn(lamp.angle, blend);
    const reach = lamp.extend(lamp.reach, blend);
    const transform = `rotate(${angle}rad) scaleY(${reach})`;
    // Override the idle sweep without resetting its clock. After the last
    // edit, let the compositor blend back into that moving sweep.
    if (release) {
      lamp.ray.style.removeProperty('transform');
      lamp.release = lamp.ray.animate([{ transform, offset: 0 }], { duration: 900, easing: 'ease-in-out' });
    } else {
      lamp.ray.style.setProperty('transform', transform, 'important');
    }
  }
  tracking = release ? null : requestAnimationFrame(steer);
}

// Both rigs aim down their local Y axis. Only the right rig flips X.
function followSpot(x, y) {
  const length = lights[0]?.ray.offsetHeight;
  if (!length) return; // No stage, or Chat is too narrow to show it.
  for (const lamp of lights) {
    const { light, ray, mirrored } = lamp;
    const { left, top } = light.getBoundingClientRect();
    const dx = mirrored ? left - x : x - left;
    const dy = y - top;
    lamp.angle = Math.atan2(-dx, dy);
    lamp.reach = Math.hypot(dx, dy) / length;
    if (!tracking) {
      const pose = new DOMMatrix(getComputedStyle(ray).transform);
      lamp.turn = glide(Math.atan2(pose.b, pose.a));
      lamp.extend = glide(Math.hypot(pose.c, pose.d));
    }
  }
  lastEdit = document.timeline.currentTime;
  if (tracking) return;
  lastFrame = lastEdit;
  for (const lamp of lights) lamp.release?.cancel();
  steer(lastFrame);
}

// Orc rebuilds Home and replaces Chat when changing runs. Move the same set
// between the two, and unmount it completely on every other screen.
let strike;
function tour(active, _boot, { piece }) {
  if (!active) {
    strike?.();
    strike = null;
    return;
  }
  const home = document.getElementById('new-view');
  const content = document.getElementById('content');
  if (!home || !content || strike) return;
  const stage = concert(piece);

  // A ticket can be anywhere. Fit a matching pair of posters in the lower
  // corners, either beside each ticket or below it, whichever gives more room.
  // Sheila with her name above the guitar is just under 1.5 times as tall as wide.
  let frame;
  const fit = () => {
    if (home.hidden || frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (stage.parentNode !== home) return;
      const box = stage.getBoundingClientRect();
      const floor = stage.querySelector('.headliner-wing').getBoundingClientRect().bottom;
      let room = box.width;
      for (const note of home.querySelectorAll('.nc-note')) {
        const r = note.getBoundingClientRect();
        if (!r.width || r.top >= box.bottom) continue;
        const beside = Math.min(r.left - box.left, box.right - r.right) - 8;
        room = Math.min(room, Math.max(beside, (floor - r.bottom - 12) / 1.5));
      }
      // Without Recently merged, the observed start bar still has to clear
      // both names, even when the prompt grows or suggested actions wrap.
      const media = home.querySelector('.home-media')?.getBoundingClientRect();
      const gallery = media?.width > 0 && media.top < box.bottom;
      const controls = gallery ? media : home.querySelector('.nc-startbar')?.getBoundingClientRect();
      let sides = false;
      if (controls?.width) {
        const beside = gallery ? Math.min(media.left - box.left, box.right - media.right) / 1.75 : 0;
        const below = (floor - controls.bottom - 12) / 1.6;
        sides = gallery && beside > below && room > below;
        room = Math.min(room, Math.max(beside, below));
      }
      stage.classList.toggle('headliner-gallery', gallery);
      stage.classList.toggle('headliner-sides', sides);
      stage.style.setProperty('--headliner-room', Math.floor(room) + 'px');
      stage.classList.toggle('headliner-cramped', room < 96);
    });
  };
  const resize = new ResizeObserver(fit);
  const notes = new MutationObserver(changes => {
    if (changes.some(({ target }) => target.matches('.nc-note, .nc-notes'))) fit();
  });
  const mount = () => {
    const venue = home.hidden ? !content.hidden && content.querySelector(':scope > .chat') : home;
    if (stage.parentNode === venue) return;
    stopTracking();
    resize.disconnect();
    notes.disconnect();
    if (!venue) return stage.remove();
    venue.prepend(stage);
    if (venue !== home) return;
    resize.observe(home);
    const bar = home.querySelector('.nc-startbar');
    if (bar) resize.observe(bar);
    notes.observe(home, { childList: true, subtree: true, attributeFilter: ['style'] });
  };
  const watcher = new MutationObserver(mount);
  for (const venue of [home, content]) watcher.observe(venue, { childList: true, attributeFilter: ['hidden'] });
  home.addEventListener('scroll', fit, true);
  mount();
  strike = () => {
    watcher.disconnect(); resize.disconnect(); notes.disconnect(); cancelAnimationFrame(frame);
    home.removeEventListener('scroll', fit, true);
    stopTracking();
    stage.remove(); lights.length = 0;
  };
}

// A drum fill on a question mark, a power chord on an exclamation mark.
// The same accents can be played directly through the gaps in the board.
function solo(wing) {
  if (!wing) return;
  wing.querySelector('.headliner-player').animate([
    { transform: 'scale(1.04,.94)' }, { transform: 'translateY(-8%) rotate(-5deg)' },
    { transform: 'scale(1.02,.98)' }, { transform: 'none' },
  ], { duration: 460, easing: 'ease-out' });
  wing.querySelector('.headliner-bill').animate({ opacity: [0, 0, 0, 1] }, 760);
  wing.querySelector('.headliner-solo').animate([
    { opacity: 0, transform: 'scale(.28)' },
    { opacity: 1, transform: 'scale(1.09) rotate(-13deg)', offset: .17 },
    { opacity: 1, transform: 'rotate(-7deg)', offset: .7 },
    { opacity: 0, transform: 'translateY(-35%) rotate(-10deg)' },
  ], 720);
}

function sparks(x, y, { zap, layerWithRoom }, count) {
  const layer = layerWithRoom(count);
  if (!layer || reducedMotion()) return;
  if (count > 1 && document.elementFromPoint(x, y)?.matches(OPEN_GROUND + ', .chat')) {
    for (const wing of document.querySelectorAll('.headliner-wing')) {
      const box = wing.getBoundingClientRect();
      if (x > box.left && x < box.right && y > box.top && y < box.bottom) solo(wing);
    }
  }
  for (let i = 0; i < count; i++) {
    const angle = (i + .4) * 2 * Math.PI / count;
    const radius = count === 1 ? 10 : 22 + i * 3;
    layer.append(zap('headliner-spark', {
      left: x + 'px', top: y + 'px', '--headliner-dx': Math.cos(angle) * radius + 'px',
      '--headliner-dy': Math.sin(angle) * radius + 'px', width: count === 1 ? '6px' : '11px',
    }));
  }
}

export const { activate } = defineFunMode({
  id: 'headliner',
  onPaint: tour,
  layerId: 'headliner-effects', zapSelector: '.headliner-spark',
  buildLayer({ piece }) {
    const layer = piece('headliner-effects');
    layer.id = 'headliner-effects';
    layer.setAttribute('aria-hidden', 'true');
    return layer;
  },
  burst: (x, y, helpers) => sparks(x, y, helpers, 5),
  trail: (x, y, helpers) => sparks(x, y, helpers, 1),
  typing(at) {
    const { kind, data, spawn, streak } = at;
    if (document.activeElement?.matches('#chat-prompt, #nc-prompt')) followSpot(at.x, at.y);
    if (kind === 'char' && (data === '!' || data === '?')) {
      solo(document.querySelector(data === '?' ? '.headliner-gary' : '.headliner-sheila'));
    }
    for (let i = 0; i < (kind === 'paste' ? 5 : 1); i++) {
      spawn('headliner-note', kind === 'delete' ? '×' : kind === 'space' ? '♫' : '♪', {
        '--headliner-dx': ((streak + i) % 5 - 2) * 12 + 'px',
        'animation-delay': i * 36 + 'ms',
      });
    }
  },
});
