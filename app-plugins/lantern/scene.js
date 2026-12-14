import { createFactory } from '../../ui/yeet/factory.js';
import { CLEAR_LANDS } from '../../ui/yeet/party.js';
import { mix, pulse, range, smooth } from '../../ui/yeet/stage.js';
import market, { banks } from './factory.js';

// Match the host's word cues. Every pose is a function of time, so the
// gallery and exported movies can jump directly to any frame.
const LAND = { yeet: 3.32, pr: 3.05, plan: 2.55, clear: CLEAR_LANDS };
const ink = '#132039', cream = '#fff2cc', gold = '#ffc85b', scarlet = '#df3a23';
const jade = '#a4c764', shadow = '#63803e', rose = '#ff8269';
const tau = Math.PI * 2;
const { sin, cos } = Math;

function path(ctx, d, fill, stroke = null, width = 2) {
  const line = new Path2D(d);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(line);
  }
  if (stroke) {
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke(line);
  }
}

function oval(ctx, x, y, rx, ry, fill, edge, width = 2) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, tau);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function blossom(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < 5; i++) {
    ctx.rotate(tau / 5);
    path(ctx, 'M0 0C-18 -5 -13 -23 -3 -20L0 -17L3 -20C14 -22 17 -5 0 0', rose, scarlet);
  }
  oval(ctx, 0, 0, 7, 7, gold, ink);
  ctx.restore();
}

function face(ctx, sheila, t, turn, cheer) {
  const blink = pulse(t, 1.23, 1.41) + pulse(t, 3.98, 4.13);
  ctx.save();
  ctx.translate(turn * 3, -137);
  ctx.rotate(turn * .13 + .035 * sin(5 * t));
  // Bun, loose hair and warm rim light.
  oval(ctx, 2, -52, 27, 21, ink, gold);
  path(ctx, 'M-9 -71Q27 -84 39 -61Q20 -74 18 -46L-21 -46Q-26 -73 -42 -64Q-34 -82 -9 -71', ink);
  path(ctx, 'M-22 -47Q0 -55 21 -47', null, scarlet, 8);
  oval(ctx, 0, -5, 59, 54, ink, gold);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    path(ctx, 'M42 -10Q64 -19 84 -19Q67 15 42 15', jade, ink, 4);
    path(ctx, 'M51 -4L72 -13L52 7', shadow);
    oval(ctx, 57, 12, 5, 5, gold, ink);
    if (sheila) {
      ctx.translate(57, 16);
      ctx.rotate(.2 * sin(6 * t));
      path(ctx, 'M0 0V14', null, gold, 3);
      oval(ctx, 0, 15, 7, 7, gold, ink);
      oval(ctx, -2, 13, 2, 2, cream);
    }
    ctx.restore();
  }
  path(ctx, 'M-49 -13Q-46 -44 0 -44Q48 -44 49 -10Q64 48 0 49Q-63 48 -49 -13Z', shadow, ink, 4);
  path(ctx, 'M-48 -14Q-45 -43 0 -43Q46 -43 48 -10Q56 37 0 40Q-55 38 -48 -14', jade);
  path(ctx, 'M-53 -4Q-65 -48 -13 -50Q43 -66 55 -17L48 -1L36 -24Q7 -37 -18 -19L-13 -29Q-41 -28 -53 -4', ink);
  path(ctx, 'M-45 -26Q-33 -46 -13 -41M0 -46Q30 -58 44 -33', null, '#3f5062', 4);
  if (sheila) {
    path(ctx, 'M-74 -66L-27 -26', null, gold, 4);
    oval(ctx, -74, -66, 6, 6, gold, ink);
    blossom(ctx, -43, -38);
  } else {
    path(ctx, 'M-54 -17Q0 -43 54 -17', null, cream, 10);
    for (let i = -3; i <= 3; i++) {
      ctx.save();
      ctx.translate(i * 16, -30 + 1.15 * i * i);
      ctx.rotate(-.76 + .13 * i);
      oval(ctx, 0, 0, 8, 4, scarlet);
      ctx.restore();
    }
    path(ctx, 'M-47 -21Q-58 -41 -79 -32L-52 -15L-78 -9Q-56 -3 -47 -21', scarlet, ink);
  }
  ctx.translate(turn * 5, 0);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    oval(ctx, 35, 13, 9, 5, '#e59960');
    path(ctx, sheila ? 'M10 -10Q23 -20 34 -13' : 'M9 -8Q24 -22 37 -15L12 -4Z', ink, ink, 3);
    if (cheer > .65 || blink > .85) {
      path(ctx, 'M11 4Q21 -7 31 3', null, ink, 4);
    } else {
      ctx.translate(21, 2);
      ctx.scale(1, 1 - blink);
      oval(ctx, 0, 0, 10, 9, cream, ink);
      oval(ctx, -3 + turn * side * 3, 0, 6.8, 8, ink);
      oval(ctx, -3, -3, 2.5, 2.5, '#ffffff');
      if (sheila) path(ctx, 'M-10 0Q-5 -11 15 -10L10 -4', ink);
    }
    ctx.restore();
  }
  path(ctx, 'M-7 10Q0 4 7 10', null, shadow, 3);
  path(ctx, `M-24 19Q0 25 24 17Q0 ${39 + 18 * cheer} -24 19`, ink, ink, 3);
  if (cheer > .45) oval(ctx, 0, 31, 9, 3.5, rose);
  path(ctx, 'M-24 24L-21 10L-14 26ZM24 24L21 10L14 26Z', cream, ink, 2);
  ctx.restore();
}

function crew(ctx, sheila, t, reach, cheer, turn) {
  const coat = sheila ? '#b63f32' : '#254d77';
  const bounce = 3 * sin(5 * t) - 12 * cheer;
  ctx.save();
  ctx.translate(sheila ? 115 : -115, bounce);
  const inward = sheila ? -1 : 1;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(31 * side, -73);
    ctx.scale(side, 1);
    const up = side === inward ? reach : cheer;
    ctx.rotate(.85 - 1.95 * up + .12 * sin(8 * t) * up);
    path(ctx, 'M-7 -18L46 -18L50 23L-14 19Z', coat, ink, 4);
    path(ctx, 'M35 -15L38 20', null, cream, 6);
    oval(ctx, 53, 0, 14, 13, jade, ink, 3);
    oval(ctx, 49, -10, 7, 6, jade, ink, 2);
    ctx.restore();
  }
  path(ctx, 'M-44 14L-37 -72Q-34 -105 0 -103Q34 -105 37 -72L44 14Z', coat, ink, 4);
  path(ctx, 'M-27 -91L26 -20M27 -91L-26 -20', null, cream, 9);
  path(ctx, 'M-40 -25H40', null, ink, 16);
  path(ctx, 'M-40 -25H40', null, gold, 6);
  face(ctx, sheila, t, turn, cheer);
  ctx.restore();
}

function light(ctx, x, y, size, sway) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.rotate(sway);
  const glow = ctx.createRadialGradient(0, 2, 12, 0, 2, 106);
  glow.addColorStop(0, '#ffbc45b0');
  glow.addColorStop(1, '#ff762000');
  oval(ctx, 0, 0, 106, 106, glow);
  path(ctx, 'M-24 -52H24V52H-24Z', ink, gold, 2);
  const paper = ctx.createRadialGradient(0, 14, 5, 0, 0, 52);
  paper.addColorStop(0, '#fff5ad');
  paper.addColorStop(.48, '#ff9c28');
  paper.addColorStop(1, scarlet);
  oval(ctx, 0, 0, 43, 47, paper, '#9e291a', 3);
  for (let j = -4; j <= 4; j++) {
    const w = 42 * Math.sqrt(1 - (j / 5) ** 2);
    path(ctx, `M${-w} ${j * 9}q${w} 7 ${2 * w} 0`, null, '#ac3f204d', 2);
  }
  path(ctx, 'M0 54V69M-4 66L-7 84M4 66L7 84M0 66V87', null, scarlet, 5);
  oval(ctx, 0, 62, 5, 5, gold);
  blossom(ctx, 0, 0);
  ctx.restore();
}

function ferry(ctx) {
  path(ctx, 'M-288 -52Q-114 7 288 -52L222 27Q0 61 -221 27Z', '#773329', ink, 6);
  path(ctx, 'M-276 -40Q-83 22 279 -42', null, scarlet, 12);
  path(ctx, 'M-283 -49Q-81 16 284 -49M-235 11Q1 48 235 11', null, gold, 4);
  for (let i = -3; i <= 3; i++) oval(ctx, i * 61, 14 - i * i * 2, 5, 5, gold, ink);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    path(ctx, 'M215 -38V-148Q215 -165 235 -165H277', null, ink, 6);
    light(ctx, 250, -132, .5, side * .12);
    ctx.restore();
  }
}

function scroll(ctx, title, u) {
  ctx.save();
  ctx.translate(0, -55 - 10 * u);
  const half = 8 + u * 183;
  ctx.fillStyle = cream;
  ctx.fillRect(-half, -25, half * 2, 50);
  for (const x of [-half, half]) {
    path(ctx, `M${x} -31V31`, null, ink, 12);
    path(ctx, `M${x} -25V25`, null, gold, 9);
  }
  if (u > .75) {
    ctx.globalAlpha = (u - .75) * 4;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 21px Inter, system-ui, sans-serif';
    ctx.fillStyle = ink;
    ctx.fillText(title, 0, 0, 335);
  }
  ctx.restore();
}

// Nose and tail follow the same parabola a fraction of a second apart.
// Turn each section into the tangent of its flight, with a travelling
// wave strongest at the tail. Clip the dive at the surface of the river.
function leap(ctx, age) {
  const u = 1 + age / 1.55;
  if (u < -.08 || u > 1.38) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-600, -800, 1200, 865);
  ctx.clip();
  for (let i = 20; i >= 0; i--) {
    const v = u - .012 * i;
    const r = 12 + 27 * sin(Math.PI * (.34 + i / 31));
    ctx.save();
    ctx.translate(310 - 620 * v, 65 - 1600 * v * (1 - v) + i * .6 * sin(10 * u - i / 3));
    ctx.rotate(Math.atan2(1600 * (1 - 2 * v), 620));
    if (i === 20) {
      ctx.rotate(.33 * sin(12 * u));
      path(ctx, 'M-10 0Q19 -48 84 -58Q35 -20 33 0Q43 30 82 48Q36 51 -10 0', cream, gold, 3);
      path(ctx, 'M0 0Q26 -32 61 -46M0 0Q22 26 58 39M0 0Q30 3 48 24', null, scarlet, 3);
    }
    const stripe = (i > 4 && i < 10) || (i > 14 && i < 18);
    oval(ctx, 0, 0, i ? 22 : 43, r, stripe ? scarlet : cream, gold, 1.25);
    if (i === 9) {
      path(ctx, 'M0 -30Q28 -78 91 -65Q45 -56 38 -23', cream, gold, 3);
      path(ctx, 'M0 -31L59 -61', null, scarlet, 3);
    }
    if (i === 0) {
      oval(ctx, -8, -17, 26, 16, scarlet);
      oval(ctx, -19, -3, 10, 10, ink, gold, 3);
      oval(ctx, -22, -6, 3, 3, cream);
      path(ctx, 'M-40 7Q-61 22 -47 45T-36 82M-40 10Q-12 34 -24 54', null, gold, 3);
      ctx.rotate(.28 * sin(17 * u));
      path(ctx, 'M14 14Q20 68 77 68Q69 58 46 17Z', cream, gold, 3);
      path(ctx, 'M24 24Q33 47 67 63M33 23L53 46', null, scarlet, 2);
    }
    ctx.restore();
  }
  ctx.restore();
}

// Each spray falls under gravity, with slower particles close to the launch.
function burst(ctx, age, x, y, color, water = false) {
  if (age < 0 || age > 1.25) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 1 - range(age, .55, 1.25);
  if (water) oval(ctx, 0, 0, 145 * age, 23 * age, null, cream, 4);
  for (let i = 0; i < 42; i++) {
    const a = i * 2.4;
    const speed = 90 + (i * 37) % 145;
    const d = speed * (1 - Math.exp(-2.1 * age));
    const dx = d * cos(a) * (water ? .58 : 1);
    const dy = water ? -Math.abs(sin(a)) * speed * age * 2.5 + 660 * age * age
      : d * sin(a) + 70 * age * age;
    if (water && dy > 0) continue;
    const fill = i % 3 === 0 ? cream : color;
    if (!water) {
      ctx.beginPath();
      ctx.moveTo(dx * .84, dy * .84 - age * 16);
      ctx.lineTo(dx, dy);
      ctx.strokeStyle = fill;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    oval(ctx, dx, dy, 2.8, water ? 6 : 2.8, fill);
  }
  ctx.restore();
}

function drawRiver(ctx, name, title, t, width, height) {
  const scale = Math.min(width / 710, height / 610);
  const age = t - LAND[name];
  const release = smooth(range(age, -.65, .18));
  const cheer = pulse(age, -.1, 1.1) + (name === 'clear' ? pulse(age, 1.45, 2.5) : 0);
  ctx.save();
  ctx.translate(width / 2, height * .77);
  ctx.scale(scale, scale);

  for (let i = 0; i < 11; i++) {
    const x = ((i * 167) % 810) - 406 + 13 * sin(t + i);
    const y = -90 - (i * 57) % 270 - t * (14 + i * 2);
    light(ctx, x, y, .08 + .04 * (i % 4), .13 * sin(t * 3 + i));
  }
  if (name === 'clear') {
    burst(ctx, age, -225, -272, gold);
    burst(ctx, age - .36, 220, -310, rose);
    burst(ctx, age - 1.18, 0, -330, '#9ef6eb');
    burst(ctx, age - 1.8, -285, -245, rose);
    burst(ctx, age - 2.14, 248, -281, gold);
  }
  const glide = smooth(range(t, 0, LAND[name] - .5));
  const exit = name === 'yeet' ? smooth(range(age, .35, 2)) : 0;
  const x = mix(-64, 0, glide) + 380 * exit;
  const rock = .018 * sin(3.5 * t) + .065 * pulse(age, 0, .55);
  ctx.save();
  ctx.translate(x, 4 * sin(t * 4));
  oval(ctx, 0, 36, 248, 25, '#06152c80');
  for (let j = 0; j < 5; j++) {
    const phase = (j * .2 + t * .6) % 1;
    oval(ctx, -22 * phase, 34, 226 + 96 * phase, 12 + phase * 28, null, '#f9dfa973', 2);
  }
  ctx.rotate(rock);
  const reach = name === 'clear' ? cheer : pulse(age, -1.5, .5);
  const gaze = name === 'yeet' ? 1 - 2 * smooth(range(age, -1.42, -.12)) : .8 - release;
  crew(ctx, false, t, reach, cheer, gaze);
  crew(ctx, true, t + .22, reach, cheer, name === 'yeet' ? gaze : -gaze);
  if (name === 'plan') scroll(ctx, title, smooth(range(age, -1.26, 0)));
  else {
    const fly = name === 'pr' ? smooth(range(age, -.9, 1.9)) : 0;
    light(ctx, 28 * sin(t * 2) * fly, -75 - 54 * reach - 515 * fly, 1.02 - .65 * fly, .09 * sin(t * 3));
  }
  ferry(ctx);
  ctx.restore();

  if (name === 'yeet') {
    leap(ctx, age);
    burst(ctx, age + 1.55, 310, 65, '#99e5d4', true);
    burst(ctx, age, -310, 65, '#99e5d4', true);
  } else if (name === 'pr') {
    burst(ctx, age, 0, -250, gold);
  }
  ctx.restore();
}

function scene(name) {
  return (container, title) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, { width: '100%', height: '100%', display: 'block' });
    container.append(canvas);
    const night = getComputedStyle(canvas).colorScheme === 'dark';
    const river = new Image();
    river.src = night ? banks.dark : banks.light;
    const caption = Array.from(title?.trim().replace(/\s+/g, ' ') || 'Plan').slice(0, 36).join('');
    let disposed = false;
    return {
      canvas,
      ready: river.decode(),
      render(time) {
        if (disposed) return;
        const width = container.clientWidth, height = container.clientHeight;
        if (!width || !height) return;
        const ratio = Math.min(globalThis.devicePixelRatio || 1, 1.5);
        const w = Math.ceil(width * ratio), h = Math.ceil(height * ratio);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          ctx.lineJoin = ctx.lineCap = 'round';
        }
        ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
        const scale = Math.max(width / river.width, height / river.height);
        const rw = river.width * scale, rh = river.height * scale;
        ctx.drawImage(river, (width - rw) / 2, (height - rh) / 2, rw, rh);
        drawRiver(ctx, name, caption, time, width, height);
      },
      dispose() {
        disposed = true;
        canvas.remove();
        canvas.width = canvas.height = 0;
      },
    };
  };
}

export default {
  factory: (container, options) => createFactory(container, market, options),
  yeet: scene('yeet'), pr: scene('pr'), plan: scene('plan'), clear: scene('clear'),
  look: {
    words: { yeet: 'Merged!', pr: 'PR opened', plan: 'Plan ready', clear: 'All settled' },
    background: 'light-dark(#f8ecd6,#101f34)',
    ink: 'light-dark(#142d41,#fff1d1)',
    glow: '0 3px 0 light-dark(#ffbf63,#bf3729), 0 0 18px light-dark(#ffedc4,#06162d)',
    flash: '#ffcc72', flashGlow: '#ff983980',
  },
};
