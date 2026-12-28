// The Swarm floor: open water, seen a little from above. The run's own agent
// is the lion's mane in the middle and every other agent a jelly of its own,
// each over a disc of its own light, joined by glowing threads. Orc loads this
// file on its own, so it leans on nothing but its pictures.
const url = name => new URL(`./${name}.webp`, import.meta.url);
const sheets = { jellies: [url('swarm-jellies'), 1504, 784] };

// Each jelly: its rectangle in the sheet, the point that hangs over its spot
// as a share of that rectangle, and its width on the floor.
const JELLIES = {
  mane: [2, 2, 922, 470, .665, .66, 214], nettle: [928, 2, 574, 330, .74, .7, 96], moon: [2, 476, 369, 270, .5, .8, 58],
  day: [665, 476, 369, 270, .5, .8, 58], crown: [375, 476, 286, 300, .56, .58, 60],
};
const n = value => Math.round(value * 10) / 10;
const jelly = (kit, name, size = 1) => {
  const [left, top, w, h, ax, ay, wide] = JELLIES[name === 'moon' && kit.mode === 'light' ? 'day' : name], width = wide * size,
    height = (width * h) / w;
  return `<svg data-ff-sheet="jellies" x="${n(-ax * width)}" y="${n(-ay * height)}" width="${n(width)}" height="${n(height)}" viewBox="${left} ${top} ${w} ${h}" preserveAspectRatio="none" overflow="hidden"></svg>`;
};

const ink = '#06294a', cream = '#fff6ea';
const HUES = { mane: '#ff8f45', nettle: '#ffae78', moon: '#a9a6ff', crown: '#ff5f5a' };
const KINDS = { subagent: ['moon', 'nettle', 'crown'], worker: ['crown', 'moon', 'nettle'] };
const which = (kind, spot) => KINDS[kind === 'worker' ? 'worker' : 'subagent'][(spot?.index || 0) % 3];
const at = (x, y, markup, size = 1) => `<g transform="translate(${n(x)} ${n(y)})${size === 1 ? '' : ` scale(${size})`}">${markup}</g>`;
// Every bell in the pictures leads up to the right; on the right they turn, to lead towards the hall.
const facing = (side, markup) => (side > 0 ? `<g transform="scale(-1 1)">${markup}</g>` : markup);
const oval = (rx, ry, fill, opacity = 1, y = 0) =>
  `<ellipse cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"${opacity === 1 ? '' : ` opacity="${opacity}"`}/>`;
const line = (d, stroke, width, opacity = 1) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${opacity === 1 ? '' : ` opacity="${opacity}"`}/>`;
const wait = seconds => ` style="animation-delay:${seconds}s"`;
// A light with no edge, from discs laid on each other.
const SOFT = [1, .92, .84, .76, .68, .6, .52, .44, .36, .28, .2, .12];
const glow = (rx, ry, strength, y = 0) =>
  SOFT.map(k => `<ellipse cy="${n(y)}" rx="${n(rx * k)}" ry="${n(ry * k)}" opacity="${strength}"/>`).join('');

// A disc of light in the shape of a bell from above: a scalloped edge, the
// canals that run out to it, and the threads that hang from its near side.
function medusa(p, rx, ry, hue, lobes, quiet = false) {
  const round = (a, k = 1, out = 0) => [n(Math.cos(a) * (rx * k + out)), n(Math.sin(a) * (ry * k + out * .5))],
    step = (Math.PI * 2) / lobes;
  let edge = `M${round(0).join(' ')}`, canals = '', threads = '', beads = '';
  for (let i = 0; i < lobes; i += 1) {
    const a = i * step, mid = a + step / 2;
    edge += `Q${round(mid, 1.045, rx * .035).join(' ')} ${round(a + step).join(' ')}`;
    canals += `M${round(mid, i % 2 ? .56 : .32).join(' ')}L${round(mid, .92).join(' ')}`;
    beads += `M${round(a, .985).join(' ')}h.1`;
    for (const [b, k] of [
      [a, 1],
      [mid, .62],
    ])
      if (Math.sin(b) > .1) {
        const [x, y] = round(b), long = ((9 + ((i * 7) % 11)) * k * Math.sin(b) * rx) / 40, sway = Math.cos(b * 5) * 3.4;
        threads += `M${x} ${y}q${n(sway)} ${n(long * .3)} ${n(sway * .2)} ${n(long * .56)}t${n(-sway * .5)} ${n(long * .44)}`;
      }
  }
  edge += 'Z';
  if (quiet) return line(edge, p.dim, 1.1, .7) + line(canals, p.dim, .7, .35);
  // The light is in the rim and the canals; the bell between them is glass.
  return (
    `<g fill="${hue}">${glow(rx * 1.55, ry * 1.6, p.haze)}</g>` +
    line(threads, hue, 1.1, .6) +
    `<g fill="${hue}">${glow(rx, ry, p.disc)}</g>` +
    oval(rx * .3, ry * .3, p.vein, .16) +
    line(canals, hue, 2.4, .22) +
    line(canals, p.vein, .8, .62) +
    `<ellipse rx="${n(rx * .3)}" ry="${n(ry * .3)}" fill="none" stroke="${p.vein}" stroke-width="1" opacity=".7"/>` +
    line(edge, hue, 7, .14) +
    line(edge, hue, 3.6, .34) +
    line(edge, p.vein, 1.3, .95) +
    line(beads, p.vein, 2.6, .9)
  );
}

const spark = (x, y, r, fill, delay, seconds = 1.1) =>
  at(
    x, y,
    `<path class="ff-flick" d="M0 ${-r}Q${n(r * .16)} ${n(-r * .16)} ${r} 0Q${n(r * .16)} ${n(r * .16)} 0 ${r}Q${n(-r * .16)} ${n(r * .16)} ${-r} 0Q${n(-r * .16)} ${n(-r * .16)} 0 ${-r}Z" fill="${fill}" style="animation-delay:${delay}s;animation-duration:${seconds}s"/>`,
  );
const bubble = (r, more = '') =>
  `<g${more}><circle r="${r}" fill="${cream}" fill-opacity=".2" stroke="${cream}" stroke-width="${n(Math.max(.8, r * .2))}"/><path d="M${n(-r * .5)} ${n(-r * .15)}Q${n(-r * .45)} ${n(-r * .55)} 0 ${n(-r * .58)}" fill="none" stroke="#fff" stroke-width="${n(Math.max(.7, r * .22))}" stroke-linecap="round"/></g>`;
// A diatom: the plankton that carries orders and gets eaten.
const plankton = (p, size = 1) =>
  `<g transform="scale(${size})"><path d="M0 -6.4L6 0L0 6.4L-6 0Z" fill="${p.plankton}" stroke="${ink}" stroke-width="1" stroke-linejoin="round"/><path d="M-3.4 0H3.4M0 -3.8V3.8" stroke="${ink}" stroke-width=".8" opacity=".6"/><circle r="1.6" fill="#fff"/></g>`;
// A note in a bottle.
const bottle = `<g transform="rotate(24)"><path d="M-3.8 -3Q-3.8 -5.4 -1.8 -6.2V-9.4H1.8V-6.2Q3.8 -5.4 3.8 -3V6.4Q3.8 8 2.2 8H-2.2Q-3.8 8 -3.8 6.4Z" fill="#c9f3ee" fill-opacity=".86" stroke="${ink}" stroke-width="1.1" stroke-linejoin="round"/><path d="M-1.9 -11.4h3.8v2.4h-3.8Z" fill="#c98b52" stroke="${ink}" stroke-width=".9"/><path d="M-1.9 -3.2h3.8V5.4h-3.8Z" fill="${cream}" stroke="#c9a06a" stroke-width=".7"/><path d="M-.9 -1h1.8M-.9 1h1.8M-.9 3h1.2" stroke="#b5733c" stroke-width=".7"/></g>`;

const work = {
  // Mulling it over: slow rings leave the bell.
  think: () =>
    [0, 1, 2]
      .map(i =>
        at(
          24, -40,
          `<g class="ff-puff" style="animation-delay:${n(-i * 1.3)}s;animation-duration:3.9s"><ellipse rx="56" ry="22" fill="none" stroke="${cream}" stroke-width="4" opacity=".22"/><ellipse rx="56" ry="22" fill="none" stroke="${cream}" stroke-width="1.5"/></g>`,
        ),
      )
      .join(''),
  // Taking it in: plankton drifts down to the arms.
  read: p =>
    [
      [-54, 2, 1.1],
      [-26, 12, .9],
      [-78, 16, .8],
      [-40, 26, 1],
      [2, 22, .75],
    ]
      .map(([x, y, k], i) =>
        at(x, y, `<g class="ff-fall" style="animation-delay:${n(-i * .47)}s;animation-duration:2.6s">${plankton(p, k)}</g>`),
      )
      .join(''),
  // Changing it: every stinging thread fires.
  edit: p =>
    line('M-30 6Q-54 8 -66 24M-20 12Q-36 22 -40 38M-40 0Q-72 0 -92 14', p.plankton, 1.3, .8) +
    [
      [-66, 24, 8, 0],
      [-40, 38, 9, -.27],
      [-92, 14, 7, -.55],
      [-52, 12, 5, -.8],
      [-24, 26, 6, -.42],
    ]
      .map(([x, y, r, delay]) => spark(x, y, r, '#eaffff', delay))
      .join(''),
  // Running it: the whole swarm of bubbles goes up.
  run: () =>
    [
      [-58, 18, 4.4],
      [-36, 26, 3],
      [50, 14, 4.2],
      [66, 2, 2.8],
      [30, 28, 3.6],
      [-78, 4, 2.6],
      [74, 20, 3.6],
      [-20, 34, 2.4],
      [-66, -18, 3.2],
      [60, -30, 2.4],
      [-48, -36, 2.2],
    ]
      .map(([x, y, r], i) =>
        at(
          x, y,
          bubble(
            r,
            ` class="${i % 3 ? 'ff-rise' : 'ff-puff'}" style="animation-delay:${n(-i * .31)}s;animation-duration:${n(1.5 + (i % 4) * .28)}s"`,
          ),
        ),
      )
      .join(''),
};

export default {
  sheets, articulated: true,
  palette: {
    light: {
      ground: '#2a93d3', vein: '#ffffff', dim: '#0a4f84', thread: '#fff1de', plankton: '#d8fff4', shadow: '#04264647', post: ink,
      haze: '.026', disc: '.055',
    },
    dark: {
      ground: '#03101f', vein: '#ffe9d6', dim: '#6f93b3', thread: '#ffc79c', plankton: '#8af2e6', shadow: '#00040a80', post: '#cfe0ee',
      haze: '.026', disc: '.046',
    },
  },

  backdrop({ mode }) {
    const day = mode === 'light', deep = day ? '16, 92, 176' : '2, 10, 21';
    return `linear-gradient(rgba(${deep}, 0) 46%, rgba(${deep}, .42)), url("${url(day ? 'water-day' : 'water-night').href}") 50% 0 / cover no-repeat rgb(${deep})`;
  },

  // Marine snow, sinking past.
  ground({ palette: p }) {
    const flecks = [
      [31, 62, 1.5],
      [118, 24, .9],
      [207, 96, 1.2],
      [322, 41, 1.8],
      [441, 118, .9],
      [530, 52, 1.3],
      [72, 188, 1],
      [168, 232, 1.7],
      [286, 201, .8],
      [398, 262, 1.3],
      [507, 214, 1.8],
      [36, 321, 1.2],
      [139, 369, .9],
      [251, 330, 1.5],
      [352, 382, 1],
      [468, 344, 1.4],
      [556, 396, .8],
    ];
    return {
      tile: {
        width: 590, height: 430,
        svg: `<g fill="${p.vein}" opacity=".34">${flecks.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`,
      },
    };
  },

  hall(kit) {
    const p = kit.palette;
    return {
      svg: medusa(p, 92, 44, HUES.mane, 28), creature: [-3, 2], creatureScale: 1,
      lamps: [
        [-88, -7],
        [88, -7],
      ],
      scales: [58, 14],
      label: 100,
      labelClear: [-8, 34, 186, 124],
      rim: { rx: 92, ry: 44 },
    };
  },

  // A polyp on its stalk, lit in the colour of what its agent is doing.
  lamp({ palette: p, mode }) {
    return `${line('M0 1Q-3.4 -8 0 -17', ink, 4.4)}${line('M0 1Q-3.4 -8 0 -17', p.post === ink ? '#d6eefc' : p.post, 2.4)}
      <g class="ff-glow">${glow(21, 21, mode === 'light' ? .045 : .055, -22)}</g>
      <path d="M-5.4 -24Q-9.6 -29 -7.4 -34.6Q-6 -30 -2.6 -27ZM5.4 -24Q9.6 -29 7.4 -34.6Q6 -30 2.6 -27ZM-2.2 -26Q-3.6 -32 0 -36.6Q3.6 -32 2.2 -26Z" stroke="${ink}" stroke-width=".9" stroke-linejoin="round"/>
      <circle cy="-22" r="6.4" stroke="${ink}" stroke-width="1.3"/><path d="M-3.4 -22.6Q-3 -26 .4 -26.2" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".85"/>`;
  },

  station(kit, kind, spot) {
    const hue = HUES[which(kind, spot)], worker = kind === 'worker', rim = worker ? { rx: 45, ry: 21 } : { rx: 40, ry: 19 };
    return {
      svg: medusa(kit.palette, rim.rx, rim.ry, hue, worker ? 16 : 14), creature: [0, -7], lamp: [spot.side * (rim.rx - 4), -4],
      job: [spot.side * (rim.rx - 16), 13], label: 58, labelClear: [0, 8, 62, 54], rim,
    };
  },

  creature(kit, kind, spot) {
    const name = kind === 'main' ? 'mane' : kind === 'advisor' ? 'moon' : which(kind, spot), size = kind === 'advisor' ? 1.15 : 1;
    const pace = { mane: 'jellyfish-mane', nettle: 'jellyfish-nettle', moon: 'jellyfish-moon', crown: 'jellyfish-crown' }[name];
    return facing(spot?.side, `<g class="jellyfish-swim ${pace}">${jelly(kit, name, size)}</g>`);
  },

  // Gone: the light is out, and only young polyps are left on the disc.
  ruin(kit, kind, { side }) {
    const p = kit.palette, wide = kind === 'worker' ? [45, 21] : [40, 19],
      polyp = (x, y, k) =>
        at(
          x, y,
          `${line('M0 0Q-1.6 -5 0 -10', p.dim, 2.4)}<path d="M-4.6 -15Q0 -18 4.6 -15L2.4 -9.4H-2.4Z" fill="${p.dim}"/>${line('M-4 -15.4L-6 -19.6M0 -16.4V-21M4 -15.4L6 -19.6', p.dim, 1.2)}`,
          k,
        );
    return {
      svg:
        medusa(p, ...wide, p.dim, kind === 'worker' ? 16 : 14, true) +
        `<g opacity=".8">${polyp(-10 * side, 9, 1) + polyp(1 * side, 3, .8) + polyp(9 * side, 11, .9)}</g>`,
      lamp: [side * (wide[0] - 4), -4],
    };
  },

  advisor(kit) {
    return {
      svg: medusa(kit.palette, 49, 23, HUES.moon, 18) + at(-27, 7, bottle, .9) + at(-17, 12, bottle, 1.05), creature: [6, -8],
      creatureScale: 1, lamp: [-44, -4],
      front: at(
        28, 11,
        `<path d="M-13 -4Q-6 -8 0 -4Q6 -8 13 -4V5Q6 1 0 5Q-6 1 -13 5Z" fill="${cream}" stroke="${ink}" stroke-width="1.1" stroke-linejoin="round"/>${line('M0 -4V5M-10 -2.4Q-6 -4.4 -3 -2.8M-10 .6Q-6 -1.4 -3 .2M3 -2.8Q6 -4.4 10 -2.4M3 .2Q6 -1.4 10 .6', '#b5733c', .8)}`,
      ),
      page: [28, 8],
      label: 62,
      rim: { rx: 49, ry: 23 },
    };
  },

  work: (kit, kind) => work[kind](kit.palette),

  // A scallop shell, filling with pearls.
  pile({ palette: p }) {
    const ribs = Array.from({ length: 11 }, (_, i) => {
      const t = (i - 5) / 5;
      return `M${n(t * 13)} 15.4Q${n(t * 33)} 11 ${n(t * 46.5)} ${n(-1.5 + 4 * (1 - t * t))}`;
    }).join('');
    let edge = 'M-49 -3';
    for (let i = 0; i < 12; i += 1) {
      const t = -1 + (i + 1) / 6, m = -1 + (i + .5) / 6;
      edge += `Q${n(m * 49)} ${n(6.4 * (1 - m * m) + .8)} ${n(t * 49)} ${n(-3 + 5 * (1 - t * t))}`;
    }
    return {
      svg: `<g fill="${HUES.nettle}">${glow(51, 16, p.haze, 2)}</g><path d="${edge}Q44 14 13 17H-13Q-44 14 -49 -3Z" fill="#ffd9c2" stroke="${ink}" stroke-width="1.3" stroke-linejoin="round"/>${line(ribs, '#d98d6d', 1.3, .85)}<path d="M-13 17Q-17 13 -11 12.4H11Q17 13 13 17Z" fill="#f3b596" stroke="${ink}" stroke-width="1.1" stroke-linejoin="round"/>`,
      from: [26, -52], step: [11.4, 8.8],
    };
  },
  piece(kit, failed) {
    return `<circle cy="-5.8" r="5.7" fill="${failed ? '#ff8d86' : '#fff3e6'}" stroke="${ink}" stroke-width=".9"/><path d="M4.6 -7.4A5 5 0 0 1 -3.6 -2.2Q1.8 -2.4 4.6 -7.4Z" fill="${failed ? '#b9322f' : '#e4b9c9'}" opacity=".85"/><path d="M-3 -6.6Q-2.8 -9 -.4 -9.4" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>${failed ? kit.failureMark({ y: -5.8 }) : ''}`;
  },

  // What an agent hands in: a young jelly, eight arms wide.
  crate: () =>
    `<g transform="translate(0 -8)"><path d="${Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4, c = (k, r) => `${n(Math.cos(a + k) * r)} ${n(Math.sin(a + k) * r * .8)}`;
      return `${i ? 'L' : 'M'}${c(-.27, 4.6)}Q${c(-.24, 8)} ${c(-.2, 9.8)}Q${c(0, 7.6)} ${c(.2, 9.8)}Q${c(.24, 8)} ${c(.27, 4.6)}`;
    }).join(
      '',
    )}Z" fill="#ffbf93" stroke="${ink}" stroke-width="1.1" stroke-linejoin="round"/><ellipse rx="4.6" ry="3.7" fill="#fff0e0" stroke="#e08a58" stroke-width=".9"/><circle r="1.5" fill="#e5653b"/></g>`,
  // Orders go out as plankton, results come home as bubbles.
  blip: (kit, direction) => (direction === 'up' ? bubble(4.6) : plankton(kit.palette, .95)),
  page: () => bottle,

  // The threads between them, beaded with light.
  path({ palette: p }) {
    return [
      { color: p.thread, width: 15, opacity: .07 },
      { color: p.thread, width: 8, opacity: .12 },
      { color: p.thread, width: 1.7, opacity: .9 },
      { color: p.thread, width: 4.6, opacity: .95, dash: '.1 21' },
      { color: p.thread, width: 3, opacity: .8, dash: '.1 7 .1 13.9' },
    ];
  },
};
