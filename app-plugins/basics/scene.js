// Basics' send-offs: no cast, only type and line. The page parts onto blank
// paper (the plain choreography in ui/js/scene-poses.js), an accent rule draws
// out from the seam, the run's title and one word land in ink, and a tick
// draws in the accent. It is a 2D canvas, so the gallery's export can copy it
// frame by frame like any other scene. Plan reveal, All settled and the
// Factory floor stay off in Basics, so it names only the two send-offs.
export default {
  yeet: (container, title, word) => createScene(container, title, word ?? 'Merged', 3.32),
  pr: (container, title, word) => createScene(container, title, word ?? 'PR opened', 3.05),
  look: {
    plain: true,
    words: { yeet: 'Merged', pr: 'PR opened' },
    background: 'light-dark(#ffffff,#191919)',
    ink: 'light-dark(#191918,#f2f2f0)',
    glow: '0 0 0 transparent',
    flash: 'transparent',
    flashGlow: 'transparent',
  },
};

// The beats, in seconds after the page starts to part. The word lands on the
// event's `lands` beat in ui/js/scene-poses.js, passed in above.
const RULE = [.35, 1.35];
const TITLE = [1.55, 2.05];
const WORD_BEFORE = .3;
const TICK = [.05, .4];

// Paper, ink and title text match theme.css. The named accents do too, for a
// card or export played while another theme is painted.
const PAPER = ['#ffffff', '#191919'];
const INK = ['#191918', '#f2f2f0'];
const TEXT = ['#37352f', '#d3d3d0'];
const ACCENTS = {
  green: ['#2b7a45', '#7cc48f'],
  blue: ['#1f62d0', '#74a9f7'],
  magenta: ['#a03687', '#ed92d8'],
  teal: ['#13776f', '#65c7c0'],
  amber: ['#8a5a0c', '#e6b865'],
  violet: ['#6a4bc4', '#b39cf2'],
  graphite: ['#4b5563', '#b4bcc8'],
};
const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

const clamp = t => Math.max(0, Math.min(1, t));
const range = (t, [a, b]) => clamp((t - a) / (b - a));
const smooth = t => t * t * (3 - 2 * t);
const out = t => 1 - (1 - t) ** 3;

// The scene's colours in the container's own colour scheme, which the
// gallery's export sets on its off-screen host. While Basics is painted the
// page's accent is used as is, so a custom hex matches the rest of the page.
function palette(container) {
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;color:light-dark(rgb(0, 0, 0), rgb(255, 255, 255))';
  container.append(probe);
  const read = value => {
    probe.style.color = value;
    return getComputedStyle(probe).color;
  };
  const dark = read('light-dark(rgb(0, 0, 0), rgb(255, 255, 255))') === 'rgb(255, 255, 255)';
  const pick = ([light, night]) => (dark ? night : light);
  const root = document.documentElement;
  const accent = root.dataset.basicsAccent;
  let line;
  if (root.dataset.funMode === 'basics' && root.hasAttribute('data-basics')) line = read('var(--accent)');
  else if (ACCENTS[accent]) line = pick(ACCENTS[accent]);
  // theme.css lifts a custom colour towards white in dark mode, to stay readable.
  else if (/^#[0-9a-f]{6}$/.test(accent ?? '')) line = read(dark ? `color-mix(in srgb, ${accent} 55%, white)` : accent);
  probe.remove();
  return { paper: pick(PAPER), ink: pick(INK), text: pick(TEXT), accent: line || pick(ACCENTS.green) };
}

function ellipsize(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

export function createScene(container, title, word, lands) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  container.append(canvas);
  const width = container.clientWidth || innerWidth, height = container.clientHeight || innerHeight;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  const colours = palette(container);
  // The settings preview says the same thing twice; it shows only the word.
  const heading = String(title ?? '').trim();
  const above = heading && heading !== word ? heading : '';
  let layout;

  // Measured once the fonts are in. The word is a tenth of the width at most
  // and shrinks until it and its tick fit, with a margin, on any card or window.
  function measure() {
    const room = width * .84;
    let size = Math.max(28, Math.min(140, width * .1, height * .2));
    const tickOf = em => em * .62 + em * .18;
    ctx.font = `800 ${size}px ${FONT}`;
    while (size > 12 && ctx.measureText(word).width + tickOf(size) > room) {
      size *= .92;
      ctx.font = `800 ${size}px ${FONT}`;
    }
    const wordWidth = ctx.measureText(word).width;
    const titleSize = Math.max(11, size * .175);
    ctx.font = `500 ${titleSize}px ${FONT}`;
    const line = above ? ellipsize(ctx, above, room) : '';
    const titleWidth = line ? ctx.measureText(line).width : 0;
    const lockup = Math.max(wordWidth + tickOf(size), titleWidth);
    const rule = size / 12;
    const titleGap = line ? titleSize * 1.5 + titleSize * .5 : 0;
    const block = titleGap + size + size * .183 + rule;
    const top = (height - block) / 2;
    return {
      size, wordWidth, titleSize, line, rule,
      left: (width - lockup) / 2, lockup,
      titleBase: top + titleSize * 1.15,
      wordBase: top + titleGap + size * .86,
      ruleTop: top + titleGap + size + size * .183,
    };
  }

  function render(t) {
    layout ??= measure();
    const { size, wordWidth, titleSize, line, rule, left, lockup, titleBase, wordBase, ruleTop } = layout;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = colours.paper;
    ctx.fillRect(0, 0, width, height);

    // The rule grows out from the seam to the lockup's width.
    const grown = out(range(t, RULE));
    if (grown > 0) {
      const ruleWidth = lockup * grown;
      ctx.fillStyle = colours.accent;
      ctx.fillRect(left + (lockup - ruleWidth) / 2, ruleTop, ruleWidth, rule);
    }

    const titleIn = smooth(range(t, TITLE));
    if (line && titleIn > 0) {
      ctx.globalAlpha = titleIn;
      ctx.fillStyle = colours.text;
      ctx.font = `500 ${titleSize}px ${FONT}`;
      ctx.fillText(line, left, titleBase + (1 - titleIn) * titleSize * .5);
    }

    const wordIn = out(range(t, [lands - WORD_BEFORE, lands]));
    if (wordIn > 0) {
      ctx.globalAlpha = wordIn;
      ctx.fillStyle = colours.ink;
      ctx.font = `800 ${size}px ${FONT}`;
      ctx.fillText(word, left, wordBase + (1 - wordIn) * size * .15);
    }

    const drawn = out(range(t, [lands + TICK[0], lands + TICK[1]]));
    if (drawn > 0) {
      // The tick is the mockup's 24-unit path, sat on the baseline after the word.
      const box = size * .62, unit = box / 24;
      const x = left + wordWidth + size * .18, y = wordBase - box;
      const points = [[3, 13.5], [9, 19.5], [21, 5.5]].map(([px, py]) => [x + px * unit, y + py * unit]);
      const lengths = points.slice(1).map((point, i) => Math.hypot(point[0] - points[i][0], point[1] - points[i][1]));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colours.accent;
      ctx.lineWidth = 3.4 * unit;
      ctx.lineCap = 'square';
      ctx.lineJoin = 'miter';
      ctx.setLineDash([lengths[0] + lengths[1]]);
      ctx.lineDashOffset = (lengths[0] + lengths[1]) * (1 - drawn);
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      ctx.lineTo(...points[1]);
      ctx.lineTo(...points[2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
  }

  // The scene waits for Inter, so the first frame is measured in it.
  const fonts = document.fonts;
  const ready = Promise.race([
    Promise.all([`800 ${100}px ${FONT}`, `500 ${20}px ${FONT}`].map(font => fonts?.load(font).catch(() => null))),
    new Promise(resolve => setTimeout(resolve, 600)),
  ]).then(() => { layout = null; });

  return {
    ready,
    canvas,
    render,
    dispose() { canvas.remove(); },
  };
}
