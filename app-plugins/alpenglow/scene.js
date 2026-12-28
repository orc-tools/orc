import { createFactory } from '/theme-kit/4/factory.js';
import terminus from './factory.js';

// Both the live scene and the movie exporter can visit the frames out of
// order. The train, the cable car and even the sparks run on the host clock.
const phase = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const ink = '#102737', gold = '#ffc363', cream = '#fff2ce', red = '#cc2e24';

function express(ctx, art, t, w, h) {
  const span = .22 * h * 180 / 106;
  for (let i = 0; i * span < w; i++) {
    ctx.drawImage(art.bridge, i * span, .78 * h, span + 1, .22 * h);
  }
  const length = Math.min(.57 * w, h);
  const lap = phase(t, .1, 3.32);
  const nose = w * (.82 - .99 * (1 - lap) ** 2 + .4 * phase(t, 3.45, 5) ** 2);
  ctx.save();
  ctx.translate(nose, .78 * h + 1);
  ctx.scale(length / 900, length / 900);
  for (let i = 0; i < 18; i++) {
    const age = (i / 18 + t * .64) % 1;
    const x = -195 - age * 520, y = -230 - 145 * Math.sin(age * 2) + 14 * Math.sin(age * 14 - t * 3);
    const radius = 24 + age * 118;
    const steam = ctx.createRadialGradient(x, y, 0, x, y, radius);
    steam.addColorStop(0, `rgba(255,248,227,${.86 * (1 - age) ** 2})`);
    steam.addColorStop(1, '#fff8e300');
    ctx.fillStyle = steam;
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }
  ctx.drawImage(art.engine, -900, -236, 900, 236);
  for (let i = 2; i <= w / length + 2; i++) ctx.drawImage(art.coach, -i * 900, -203, 900, 203);
  // Sixteen frames of the driver waving from the cab window, four to a row.
  // docs/alpenglow-art/driver.py says where on the engine the picture sits.
  const wave = Math.floor(t * 20) % 16;
  const fw = art.driver.width / 4, fh = art.driver.height / 4;
  ctx.drawImage(art.driver, wave % 4 * fw, Math.floor(wave / 4) * fh, fw, fh, -892, -227.8, 140, 118);
  const light = ctx.createRadialGradient(-43, -153, 0, -43, -153, 90);
  light.addColorStop(0, cream); light.addColorStop(1, '#ffbf4000');
  ctx.fillStyle = light;
  ctx.fillRect(-133, -243, 180, 180);
  ctx.restore();
}

function cableCar(ctx, art, t, w, h) {
  const size = Math.min(w, h);
  const progress = phase(t, .15, 4.7);
  const x = w * (.14 + .82 * progress);
  ctx.lineWidth = size * .011;
  ctx.strokeStyle = ink;
  ctx.beginPath(); ctx.moveTo(0, .56 * h); ctx.lineTo(w, .075 * h); ctx.stroke();
  ctx.lineWidth = size * .003;
  ctx.strokeStyle = gold;
  ctx.stroke();
  ctx.save();
  ctx.translate(x, (.56 - .485 * x / w) * h);
  ctx.rotate(.07 * Math.sin(4 * t));
  ctx.scale(size / 780, size / 780);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, 2 * Math.PI); ctx.fill();
  ctx.fillRect(-5, 0, 10, 63);
  ctx.fillStyle = red;
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.roundRect(-121, 56, 242, 182, 35); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ink;
  ctx.beginPath(); ctx.roundRect(-110, 67, 220, 113, 26); ctx.fill();
  ctx.fillStyle = '#386476'; ctx.fillRect(-106, 94, 42, 78); ctx.fillRect(64, 94, 42, 78);
  ctx.drawImage(art.sheila, -69, 49, 138, 138);
  ctx.fillStyle = gold;
  ctx.fillRect(-120, 182, 240, 5);
  ctx.drawImage(art.crest, -76, 192, 152, 34);
  ctx.restore();
}

function scene(merge) {
  return container => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    container.append(canvas);
    const ctx = canvas.getContext('2d');
    const night = getComputedStyle(canvas).colorScheme === 'dark';
    const files = {
      print: night ? 'night.webp' : 'day.webp', disc: night ? 'moon.webp' : 'sun.webp',
      ...merge ? { engine: 'engine.webp', coach: 'coach.webp', bridge: 'viaduct.svg', driver: 'driver.webp' }
        : { sheila: 'sheila.png', crest: 'crest.svg' },
    };
    const art = {};
    const ready = Promise.all(Object.entries(files).map(([key, name]) => {
      const image = art[key] = new Image();
      image.src = new URL(name, import.meta.url).href;
      return image.decode();
    }));
    return {
      canvas, ready,
      render(t) {
        const scale = Math.min(globalThis.devicePixelRatio || 1, 1.5);
        const w = Math.ceil(container.clientWidth * scale), h = Math.ceil(container.clientHeight * scale);
        if (!w || !h || !canvas.parentNode) return;
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        ctx.drawImage(art.print, 0, 0, w, h);
        const size = Math.min(w, h);
        const sun = size * .148;
        ctx.drawImage(art.disc, (merge ? .85 : .61) * w - sun / 2, h * (merge ? .12 : .075), sun, sun);
        if (merge) express(ctx, art, t, w, h);
        else cableCar(ctx, art, t, w, h);
        const burst = phase(t - (merge ? 3.32 : 3.05), -.12, 1.26);
        for (let i = 0; i < 56; i++) {
          const angle = 2.4 * i;
          const r = size * (.25 + (i % 7) * .065) * Math.sqrt(burst);
          const s = size * (.004 + (i % 3) * .002) * Math.sin(Math.PI * burst);
          ctx.save();
          ctx.translate(w / 2 + r * Math.cos(angle), h / 2 + r * Math.sin(angle) + size * burst * burst * .14);
          ctx.rotate(angle + 3 * burst);
          ctx.fillStyle = [gold, cream, red][i % 3];
          ctx.fillRect(-s / 2, -s, s, s * 2);
          ctx.restore();
        }
      },
      dispose() { canvas.remove(); canvas.width = canvas.height = 0; },
    };
  };
}

export default {
  factory: (container, options) => createFactory(container, terminus, options),
  yeet: scene(true), pr: scene(false),
  look: {
    words: { yeet: 'Merged!', pr: 'PR opened' },
    background: 'light-dark(#f4ecdc,#0b202f)', ink: cream,
    glow: '0 3px 0 #8b2818, 0 4px 16px #041829, 0 0 5px #041829',
    flash: '#ffe4a8', flashGlow: '#ff984a99',
  },
};
