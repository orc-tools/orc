// Ambient bubbles sit behind project home. Pointer bubbles rise on a
// separate layer above the page, clear of the text being composed.

import { defineFunMode } from '/js/fun-modes.js';

const OCEAN_DEEP_ID = 'ocean-deep';
const OCEAN_VENTS = ['6%', '94%', '46%'];
const OCEAN_VENT_BUBBLES = 4;
const OCEAN_BUBBLE_SIZES = [14, 9, 11, 7, 12, 8];
const OCEAN_BUBBLE_CAP = 48;
// The orc at a brass porthole, the surface rolling behind him.
const OCEAN_FAVICON = 'data:image/svg+xml,' + encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>"
  + "<circle cx='32' cy='32' r='30' fill='#e3a94b' stroke='#3a2710' stroke-width='3'/>"
  + "<circle cx='32' cy='32' r='22' fill='#0c4a5e' stroke='#3a2710' stroke-width='3'/>"
  + "<path d='M13.5 26a19.5 19.5 0 0 1 37 0q-4.6 3-9.2 0t-9.3 0-9.2 0-9.3 0z' fill='#3fc3d6'/>"
  + "<circle cx='32' cy='37' r='13' fill='#83c851' stroke='#182f10' stroke-width='2'/>"
  + "<circle cx='27' cy='35' r='2' fill='#182f10'/><circle cx='37' cy='35' r='2' fill='#182f10'/>"
  + "<path d='M27 44l1.5-4.5 1.5 4.5zM34 44l1.5-4.5 1.5 4.5z' fill='#fff8ec' stroke='#182f10' stroke-width='1'/>"
  + "<circle cx='45' cy='21' r='2.6' fill='none' stroke='#dff8ff' stroke-width='1.6'/><circle cx='39.5' cy='15.5' r='1.6' fill='#dff8ff'/>"
  + "<g fill='#3a2710'><circle cx='32' cy='5.6' r='1.7'/><circle cx='32' cy='58.4' r='1.7'/><circle cx='5.6' cy='32' r='1.7'/><circle cx='58.4' cy='32' r='1.7'/></g>"
  + '</svg>',
);
let oceanTrailTurn = 0;

function oceanDeepLayer({ piece }) {
  const deep = document.createElement('div');
  deep.id = OCEAN_DEEP_ID;
  deep.setAttribute('aria-hidden', 'true');
  OCEAN_VENTS.forEach((x, vent) => {
    for (let i = 0; i < OCEAN_VENT_BUBBLES; i++) {
      const turn = vent * OCEAN_VENT_BUBBLES + i;
      deep.append(piece('ocean-fizz', {
        '--x': x,
        '--size': 5 + (turn * 5) % 7 + 'px',
        '--dur': 9 + (turn * 3) % 5 + 's',
        '--delay': '-' + ((0.7 + turn * 2.9) % 13).toFixed(1) + 's',
        '--sway': 5 + (turn * 3) % 8 + 'px',
      }));
    }
  });
  return deep;
}

function oceanSeaLayer() {
  const sea = document.createElement('div');
  sea.id = 'ocean-sea';
  sea.setAttribute('aria-hidden', 'true');
  return sea;
}

function oceanBubbles(x, y, { zap, layerWithRoom }) {
  const sea = layerWithRoom(OCEAN_BUBBLE_SIZES.length);
  if (!sea) return;
  OCEAN_BUBBLE_SIZES.forEach((size, i) => sea.append(zap('ocean-bubble', {
    '--px': x + 'px',
    '--py': y + 'px',
    '--size': size + 'px',
    '--dx': (i * 2 - 5) * 6 + 'px',
    '--dy': -(80 + (i * 37) % 60) + 'px',
    '--delay': ((i + 1) * 0.04).toFixed(2) + 's',
  })));
}

function oceanTrailBubble(x, y, { zap, layerWithRoom }) {
  const sea = layerWithRoom(1);
  if (!sea) return;
  const turn = oceanTrailTurn++;
  sea.append(zap('ocean-bubble ocean-trail', {
    '--px': x + 'px',
    '--py': y + 'px',
    '--dx': ((turn * 3) % 7 - 3) * 4 + 'px',
    '--dy': -(34 + (turn * 11) % 30) + 'px',
  }));
}

function oceanTyping({ kind, streak, fieldRect, spawn }) {
  const side = streak % 2 ? 1 : -1;
  const drop = (dx, up, delay, place = {}) => spawn('ocean-typed ocean-typed-drop', '', {
    '--dx': dx + 'px', '--up': -up + 'px', '--delay': delay + 's', ...place,
  });
  if (kind === 'char') {
    spawn('ocean-typed ocean-typed-ripple', '');
    const drops = streak > 12 ? 2 : 1;
    for (let i = 0; i < drops; i++) drop(side * (8 + i * 11 + (streak * 7) % 9), 16 + (streak * 5 + i * 9) % 18, i * 0.04);
  } else if (kind === 'space') {
    spawn('ocean-typed ocean-typed-bubble', '', { '--sway': side * 7 + 'px', '--size': 9 + (streak % 3) * 3 + 'px' });
  } else if (kind === 'delete') {
    spawn('ocean-typed ocean-typed-pop', '');
    spawn('ocean-typed ocean-typed-plip', 'plip');
  } else if (kind === 'paste') {
    spawn('ocean-typed ocean-typed-fish', '', {
      '--x': fieldRect.left + 'px', '--y': fieldRect.top + 'px', '--w': fieldRect.width + 'px',
    });
  }
  if (streak % 20 === 0) {
    const blowhole = { '--x': fieldRect.right - 36 + 'px', '--y': fieldRect.top - 30 + 'px' };
    spawn('ocean-typed ocean-typed-whale', '', { '--x': fieldRect.right - 36 + 'px', '--y': fieldRect.top + 'px' });
    for (let i = 0; i < 3; i++) drop((i - 1) * 12, 34 + (i % 2) * 10, 0.45, blowhole);
  }
}

// The diff renderer supplies colours on individual spans inside each file's
// shadow root. Keep their hues, limiting lightness against Ocean's tinted
// rows. Share one sheet across virtualized files without visiting each line.
let stopDiffInk;
function oceanDiffInk(active) {
  if (!active) {
    stopDiffInk?.();
    stopDiffInk = null;
    return;
  }
  const panel = document.getElementById('run-diff');
  if (!panel || stopDiffInk || !globalThis.CSSStyleSheet?.prototype.replaceSync) return;
  const ink = new CSSStyleSheet();
  ink.replaceSync(`
    :host {
      --diffs-light-bg: var(--panel);
      --diffs-dark-bg: var(--code);
      --diffs-addition-color-override: var(--ready-text);
      --diffs-deletion-color-override: var(--red-text);
      --diffs-fg-number-override: var(--ocean-ink);
      --diffs-fg-number-addition-override: var(--ready-text);
      --diffs-fg-number-deletion-override: var(--red-text);
      --diffs-bg-addition-override: color-mix(in srgb, var(--green) 15%, var(--panel));
      --diffs-bg-deletion-override: color-mix(in srgb, var(--red) 13%, var(--panel));
      --diffs-bg-addition-emphasis-override: color-mix(in srgb, var(--green) 23%, var(--panel));
      --diffs-bg-deletion-emphasis-override: color-mix(in srgb, var(--red) 23%, var(--panel));
    }
    [data-line] span {
      color: light-dark(
        oklch(from var(--diffs-token-light, var(--diffs-light, var(--text))) min(l, .445) c h),
        oklch(from var(--diffs-token-dark, var(--diffs-dark, var(--text))) max(l, .8) c h)
      );
    }
  `);
  function apply(host) {
    const tree = host.shadowRoot;
    if (tree && !tree.adoptedStyleSheets.includes(ink)) tree.adoptedStyleSheets.push(ink);
  }
  panel.querySelectorAll('diffs-container[data-painted]').forEach(apply);
  const changes = new MutationObserver(records => {
    for (const { target } of records) {
      if (target.matches('diffs-container[data-painted]')) apply(target);
    }
  });
  changes.observe(panel, { subtree: true, attributeFilter: ['data-painted'] });
  stopDiffInk = () => {
    changes.disconnect();
    for (const host of panel.querySelectorAll('diffs-container')) {
      const tree = host.shadowRoot;
      if (tree) tree.adoptedStyleSheets = tree.adoptedStyleSheets.filter(sheet => sheet !== ink);
    }
  };
}

const oceanMode = defineFunMode({
  id: 'ocean',
  label: 'Ocean',
  blurb: 'Fish and bubbles, blub~',
  favicon: OCEAN_FAVICON,
  announce: { on: 'Ocean mode on. Blub blub~', off: 'Ocean mode off' },
  layerId: 'ocean-sea',
  zapSelector: '.ocean-bubble',
  zapCap: OCEAN_BUBBLE_CAP,
  buildLayer: oceanSeaLayer,
  homeLayerId: OCEAN_DEEP_ID,
  buildHomeLayer: oceanDeepLayer,
  onPaint: oceanDiffInk,
  burst: oceanBubbles,
  trail: oceanTrailBubble,
  typing: oceanTyping,
});

export const OCEAN_STORAGE_KEY = oceanMode.storageKey;
export const oceanIsOn = oceanMode.isOn;
export const paintOcean = oceanMode.paint;
export const setOcean = oceanMode.set;
export const toggleOcean = oceanMode.toggle;
export const leaveOcean = oceanMode.leave;
export function activate(ctx) {
  return oceanMode.activate(ctx);
}
