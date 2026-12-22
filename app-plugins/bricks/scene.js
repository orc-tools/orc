import { createFactory } from '../../ui/yeet/factory.js';
import workshop from './factory.js';

const fps = 12;
const poses = { typing: 1, working: 2, flag: 3, jump: 5 };

function load(file) {
  const image = new Image();
  image.src = new URL(file, import.meta.url).href;
  return image;
}

// Each column is a separately posed model. Repeated exposures hold a pose,
// especially the wind-up, the instant of contact and the top of the jump.
function act(before, after, frame) {
  if (after === poses.jump && frame >= -3) {
    const i = Math.min(frame + 3, 12);
    const cell = [1, 2, 2, 3, 4, 5, 0, 0, 5, 4, 6, 6, 7][i];
    const lift = [0, 0, 0, 0, 24, 44, 54, 54, 42, 23, 0, 0, 0][i];
    return { row: poses.jump, cell, lift, x: -58 * Math.max(0, Math.min(1, (6 - i) / 3)) };
  }
  if (frame >= 0) {
    const wave = [7, 6, 5, 4, 3, 3, 4, 5, 6, 7, 7, 6, 4, 2, 1, 0];
    return { row: after, cell: wave[Math.min(frame, wave.length - 1)] };
  }
  if (before === poses.working && frame >= -12) {
    return { row: before, cell: [0, 1, 2, 3, 3, 4, 5, 6, 7][frame + 12] };
  }
  const cycle = {
    [poses.working]: [0, 0, 0, 1, 2, 3, 3, 2, 0, 0, 0, 0],
    [poses.typing]: [0, 1, 2, 3, 2, 4, 5, 5, 6, 7],
  }[before];
  return { row: before, cell: cycle.at(frame % cycle.length) };
}

function shadow(ctx, x, y, radius, opacity) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius, radius * .24);
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shade.addColorStop(0, `rgba(0,0,0,${opacity})`);
  shade.addColorStop(1, 'transparent');
  ctx.fillStyle = shade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function builder(ctx, sheet, { row, cell, lift = 0, x = 0 }) {
  ctx.save();
  ctx.translate(x, 0);
  const tile = sheet.naturalWidth / 8;
  const foot = [0, -47, -64, 27, -38, 0][row];
  shadow(ctx, foot, 0, 99 - lift * .4, .85 - lift * .009);
  if (row === poses.working || row === poses.typing) shadow(ctx, row === poses.typing ? 76 : 103, -5, 96, .95);
  ctx.drawImage(sheet, cell * tile, row * tile, tile, tile,
    -220, -(row === poses.typing ? 415 : 406) - lift, 440, 440);
  ctx.restore();
}

// Compute each flight from the exposure number so recording, seeking and
// replay all put the same bricks on the same studs.
function burst(ctx, pieces, frame, count, foreground) {
  const tile = pieces.naturalWidth / 16;
  const gravity = 1120;
  for (let n = 0; n < count; n++) {
    const depth = (n * 47 % 113) - 32;
    if ((depth > 0) !== foreground) continue;
    const t = (frame - n % 4) / fps;
    if (t < 0) continue;
    const size = 51 + (n * 11 % 17) + depth * .18;
    const speed = 82 + n * 139 % 299;
    const up = 192 + n * 191 % 527;
    const height = 117 + n * 29 % 83 + depth;
    const impact = Math.sqrt(up * up + 2 * gravity * height);
    const flight = (up + impact) / gravity;
    const bounce = Math.max(0, t - flight);
    const roll = Math.min(bounce, 2 * impact * .27 / gravity);
    const x = (n % 2 ? 1 : -1) * (78 + n * 37 % 53 + speed * (Math.min(t, flight) + roll * .38));
    const y = bounce ? roll * (impact * .27 - gravity * roll / 2) : height + t * (up - gravity * t / 2);
    const turn = bounce > roll ? 0 : (n * 3 + Math.floor(t * (9 + n % 15))) % 16;
    const row = (n + Math.floor(n / 8)) % 8;
    if (y < 90) shadow(ctx, x, depth, size * .56, .65 * (1 - y / 90));
    ctx.drawImage(pieces, turn * tile, row * tile, tile, tile,
      x - size / 2, depth - y - size * (row > 5 ? .72 : .78), size, size);
  }
}

function buildScene(before, after, lands) {
  return container => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    const ctx = canvas.getContext('2d');
    const dark = getComputedStyle(container).colorScheme === 'dark';
    const room = load(dark ? './workshop-night.webp' : './workshop-day.webp');
    const sheet = load('./builder.webp');
    const pieces = load('./pieces.webp');
    let disposed = false, lastFrame;
    const ready = Promise.all([room.decode(), sheet.decode(), pieces.decode()]).then(() => {
      if (!disposed) container.append(canvas);
    });
    function render(time) {
      const width = container.clientWidth, height = container.clientHeight;
      if (disposed || !width || !height || !canvas.parentNode) return;
      const frame = Math.floor((time - lands) * fps + 1e-6);
      const ratio = Math.min(1.5, window.devicePixelRatio || 1);
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (lastFrame === frame && canvas.width === w && canvas.height === h) return;
      lastFrame = frame;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      // Leave the upper third clear for the host caption, even at the hat's apex.
      const scale = Math.min(w / 590, h / 778);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const backdrop = Math.max(w, h * 1.1);
      ctx.drawImage(room, (w - backdrop) / 2, 0, backdrop, h);
      ctx.translate(w / 2, h * .87);
      ctx.scale(scale, scale);
      const count = after === poses.jump ? 34 : 22;
      burst(ctx, pieces, frame, count, false);
      builder(ctx, sheet, act(before, after, frame));
      burst(ctx, pieces, frame, count, true);
    }
    return { canvas, ready, render, dispose() { disposed = true; canvas.remove(); } };
  };
}

export default {
  look: {
    words: { yeet: 'SNAP!', pr: 'PR OPENED.' },
    ink: 'light-dark(#17253a, #ffda4d)',
    glow: '0 4px 0 light-dark(#fff, #17253a)',
    flash: '#ffcc24', flashGlow: '#ffcc2477',
  },
  yeet: buildScene(poses.working, poses.jump, 3.32),
  pr: buildScene(poses.typing, poses.flag, 3.05),
  factory: (container, options) => createFactory(container, workshop, options),
};
