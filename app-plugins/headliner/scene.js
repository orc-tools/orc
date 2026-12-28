import { createFactory } from '/theme-kit/4/factory.js';
import { back, mix, pulse, range, smooth } from '/theme-kit/4/stage.js';
import { band } from './band.js';
import studio from './factory.js';

const ink = '#1c0920', gold = '#ffdb24', blue = '#1ee6e7', pink = '#ff1874', cream = '#fff2cf';
const tau = 2 * Math.PI;

// A close-up of the soloist pulls back to reveal the other player. All the
// joints take their cue from the host's clock, including on a backwards seek.
function play(ctx, sheet, musician, x, floor, width, beat, jump) {
  const scale = width / musician.width;
  const left = (.5 + .5 * Math.cos(beat)) ** 4, right = (.5 - .5 * Math.cos(beat)) ** 4;
  const swing = {
    'left-arm': -37 * left, 'left-stick': 132 * left, 'right-arm': 37 * right, 'right-stick': -132 * right,
    mohawk: 7 * Math.cos(2 * beat), pick: 11 * Math.sin(3 * beat), fringe: 6 * Math.sin(2 * beat),
    plait: 13 * Math.sin(2 * beat - 1.5), braid: 10 * Math.sin(2 * beat - 1),
  };
  ctx.save();
  ctx.translate(x, floor - width * .24 * jump);
  ctx.scale(scale, scale);
  if (musician === band.sheila) ctx.rotate(.06 * Math.sin(beat) + .19 * jump);
  ctx.translate(-musician.width / 2, -musician.height);
  function draw({ name, at: [x, y], cell: [u, v, w, h], pin, hand }) {
    ctx.save();
    if (pin) {
      ctx.translate(...pin);
      if (name === 'kick') ctx.scale(1 + .08 * left, 1 + .08 * left);
      else ctx.rotate(swing[name] * tau / 360);
      ctx.translate(-pin[0], -pin[1]);
    }
    ctx.drawImage(sheet, u * .75, v * .75, w * .75, h * .75, x, y, w, h);
    if (hand) draw(hand);
    ctx.restore();
  }
  for (const part of musician.parts) draw(part);
  ctx.restore();
}

// Opening a PR: Sheila tosses a fresh pressing into the lights. The label
// spins down to the last quarter turn as it catches the caption.
function single(ctx, w, h, t) {
  const fly = range(t, 1.23, 3.05), exit = range(t, 4, 4.5);
  const radius = Math.min(w, h) * .258 * (back(fly) - exit);
  if (radius <= 0) return;
  ctx.save();
  ctx.translate(w * mix(.73, .5, smooth(fly)), h * (.75 - .45 * fly - .19 * Math.sin(fly * Math.PI) - exit));
  ctx.scale(radius, radius * (1 - .7 * Math.sin(fly * tau) ** 2));
  ctx.rotate(tau * (1 - fly) ** 2 * 2 + t * .55);
  for (const [r, colour] of [[1, cream], [.98, ink], [.45, pink], [.38, gold], [.06, ink]]) {
    ctx.beginPath(); ctx.arc(0, 0, r, 0, tau); ctx.fillStyle = colour; ctx.fill();
  }
  for (let r = .5; r < .97; r += .06) {
    ctx.beginPath(); ctx.arc(0, 0, r, 0, tau); ctx.strokeStyle = '#78477c'; ctx.lineWidth = .012; ctx.stroke();
    for (const a of [0, Math.PI]) {
      ctx.beginPath(); ctx.arc(0, 0, r, a, a + .65); ctx.strokeStyle = blue; ctx.stroke();
    }
  }
  ctx.restore();
}

// Merging: the drum roll and the guitar riff meet in a fork of lightning.
function chord(ctx, w, h, t) {
  const grow = range(t, 1.78, 3.32);
  if (!grow || t > 3.58) return;
  ctx.save();
  ctx.globalAlpha = 1 - range(t, 3.32, 3.58);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const u = i * grow / 16;
      const zig = i % 2 * .056 * Math.sin(9 * t + i * 4) * grow;
      ctx.lineTo(w * (.5 + side * (.26 * (1 - u) + zig)), h * (.72 - .42 * u));
    }
    for (const [color, weight] of [[ink, .046], [side < 0 ? pink : blue, .032], [cream, .009]]) {
      ctx.strokeStyle = color; ctx.lineWidth = h * weight; ctx.stroke();
    }
  }
  ctx.restore();
}

function finale(ctx, word, w, h, elapsed, merge) {
  if (elapsed <= 0) return;
  const size = Math.min(w, h), hit = back(range(elapsed, 0, .24));
  ctx.save();
  ctx.translate(w / 2, .3 * h);
  for (let i = 0; i < 110; i++) {
    const a = 2.4 * i, fly = range(elapsed, 0, 1.1 + .14 * (i % 5));
    const d = size * (.6 + .09 * (i % 7)) * (1 - (1 - fly) ** 3);
    ctx.save();
    ctx.translate(d * Math.cos(a), d * Math.sin(a) + h * fly ** 2 * .94);
    ctx.rotate(a + fly * 9);
    ctx.fillStyle = [gold, blue, cream, pink][i % 4];
    const r = size * (.005 + i % 4 * .002) * (1 - fly);
    ctx.fillRect(-r, -2 * r, 2 * r, 4 * r);
    ctx.restore();
  }
  ctx.scale(hit, hit);
  ctx.rotate(-.095);
  if (merge) {
    ctx.beginPath();
    for (let i = 0; i < 38; i++) {
      const a = i * tau / 38, r = i % 2 ? .48 : .94 + .1 * Math.sin(i * 3);
      ctx.lineTo(Math.cos(a) * r * w * .39, Math.sin(a) * r * h * .29);
    }
    ctx.closePath(); ctx.fillStyle = gold; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = size * .009; ctx.stroke();
  }
  const font = Math.min(size * .2, w * .175);
  ctx.font = `${font}px HeadlinerStage, Impact, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.strokeStyle = ink; ctx.lineWidth = font * .11;
  for (const [offset, colour] of [[.09, pink], [0, cream]]) {
    ctx.strokeText(word, 0, font * offset, w * .77);
    ctx.fillStyle = colour; ctx.fillText(word, 0, font * offset, w * .77);
  }
  ctx.restore();
}

function show(merge) {
  return (container, _title, word) => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    container.append(canvas);
    const ctx = canvas.getContext('2d');
    const file = name => new URL(name, import.meta.url).href;
    const print = getComputedStyle(canvas).colorScheme === 'dark' ? 'night' : 'day';
    const [stage, sheet, fans] = [print, 'band', 'pit'].map(name => {
      const image = new Image();
      image.src = file(`${name}.webp`);
      return image;
    });
    // The gallery can play a show without ever loading our stylesheet.
    const font = new FontFace('HeadlinerStage', `url("${file('bangers-latin-400-normal.woff2')}")`);
    document.fonts.add(font);
    return {
      canvas, ready: Promise.all([stage.decode(), sheet.decode(), fans.decode(), font.load()]),
      render(t) {
        const scale = Math.min(1.5, window.devicePixelRatio);
        const w = Math.ceil(container.clientWidth * scale), h = Math.ceil(container.clientHeight * scale);
        if (!w || !h || !canvas.parentNode) return;
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        ctx.drawImage(stage, 0, 0, w, h);
        ctx.lineJoin = 'round';
        const lands = merge ? 3.32 : 3.05;
        const beat = (t - lands) * tau * (merge ? 1.9 : 1.35);
        for (const side of [-1, 1]) {
          for (const [i, tint] of [pink, blue, gold].entries()) {
            const x = w * (.5 + side * (.4065 - .021 * i)), y = h * (.112 + .02 * i);
            const aim = w * (.5 + side * (.3 * Math.sin(t * 2.2 + .93 * i) + .09 * i));
            const beam = ctx.createLinearGradient(x, y, aim, h);
            beam.addColorStop(0, tint + 'aa'); beam.addColorStop(1, tint + '00');
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(aim - .12 * w, h); ctx.lineTo(aim + .12 * w, h);
            ctx.fillStyle = beam; ctx.fill();
          }
        }
        const duet = smooth(range(t, .82, 1.88));
        const width = Math.min(.49 * w, .55 * h), solo = Math.min(.79 * w, .86 * h);
        for (const [who, side] of [[band.gary, -1], [band.sheila, 1]]) {
          const lead = (side < 0) === merge;
          const centre = w * (.5 + side * mix(lead ? 0 : .8, .26, duet));
          play(ctx, sheet, who, centre, .95 * h, mix(lead ? solo : width, width, duet), beat,
            merge ? pulse(t, 2.82, 3.32) : pulse(t, 1.04, 1.53));
        }
        if (merge) chord(ctx, w, h, t);
        else single(ctx, w, h, t);
        const pit = Math.max(w, 1.35 * h);
        ctx.drawImage(fans, (w - pit) / 2, h - .137 * pit + .007 * pit * (1 + Math.sin(beat)), pit, .14 * pit);
        finale(ctx, word, w, h, t - lands, merge);
      },
      dispose() { document.fonts.delete(font); canvas.remove(); canvas.width = canvas.height = 0; },
    };
  };
}

export default {
  factory: (container, options) => createFactory(container, studio, options),
  yeet: show(true), pr: show(false),
  look: {
    words: { yeet: 'Merged!', pr: 'PR opened!' }, previewWords: { yeet: true, pr: true }, drawsWord: true,
    background: 'light-dark(#fff2cf,#1c0920)', ink: cream, glow: '0 3px 0 #1c0920',
    flash: cream, flashGlow: pink,
  },
};
