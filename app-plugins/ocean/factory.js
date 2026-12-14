// Ocean's Factory floor (ui/yeet/factory.js): a beach at low tide. The main
// agent's crab keeps a wrecked boat with its treasure, every station is a
// sandbank with shells and a crab or an octopus on it, and the paths are
// dotted lines of sea glass. The boat shows the main agent's own work: its
// wheel spins while it runs commands, a chart's trail lights up while it
// reads, a saw cuts a plank on the cabin roof while it edits and a gull
// hangs on the breeze over it while it thinks. Gold bars of finished work stack up on a
// sail spread on the sand. app-plugins/README.md documents the parts.

const CRAB = p => `<path d="M-4 -4v-6M4 -4v-6" stroke="${p.crabLeg}" stroke-width="1.6"/>`
  + `<circle cx="-12" cy="-3" r="3.6" fill="${p.crab}"/><circle cx="12" cy="-3" r="3.6" fill="${p.crab}"/>`
  + `<ellipse cy="1" rx="10.5" ry="7" fill="${p.crab}"/><ellipse cy="3.5" rx="6" ry="2.6" fill="${p.crabBelly}"/>`
  + '<circle cx="-4" cy="-10.5" r="2.4" fill="#fff"/><circle cx="4" cy="-10.5" r="2.4" fill="#fff"/>'
  + `<circle cx="-4" cy="-10.5" r="1.1" fill="${p.pupil}"/><circle cx="4" cy="-10.5" r="1.1" fill="${p.pupil}"/>`;

const OCTOPUS = p => `<path d="M-8 2C-12 6 -12 9 -9 9M-3 4C-5 8 -4 10 -1 10M3 4C5 8 4 10 1 10M8 2C12 6 12 9 9 9" stroke="${p.octopus}" stroke-width="3" fill="none" stroke-linecap="round"/>`
  + `<ellipse cy="-5" rx="9.5" ry="10" fill="${p.octopus}"/><ellipse cx="-3" cy="-9" rx="3" ry="2" fill="${p.octopusShine}" opacity=".6"/>`
  + '<circle cx="-3.6" cy="-3" r="2.3" fill="#fff"/><circle cx="3.6" cy="-3" r="2.3" fill="#fff"/>'
  + `<circle cx="-3.6" cy="-2.8" r="1.1" fill="${p.pupil}"/><circle cx="3.6" cy="-2.8" r="1.1" fill="${p.pupil}"/>`;

export default {
  palette: {
    light: {
      ground: '#f3e9c8', shellA: '#f4a58c', shellB: '#f2c94c', shellC: '#9bd2cc', shellD: '#c7b8e6', shellOpacity: '.85', pool: '#d9dfd6',
      pathEdge: '#faf4de', path: '#8fcbc4', shadow: 'rgba(60, 50, 20, 0.2)',
      hull: '#573820', hullSide: '#6f4a2b', deck: '#8a5f3a', mast: '#3d2715', flag: '#ef6f52', roof: '#a87646', porthole: '#f2c94c',
      gold: '#f2c94c', goldSide: '#b8862c', goldShade: '#8f661d',
      sand: '#e6d39b', sandSide: '#bfa565', sandRim: '#cdb679', sandInner: '#f1e3b6',
      crab: '#ef6f52', crabBelly: '#f7a48f', crabLeg: '#c9523a', pupil: '#072b38', octopus: '#8e6bd1', octopusShine: '#c7b8e6',
      post: '#3d2715', crate: '#8a5a34', blip: '#2f9e94', ruin: '#e3ddc9', ruinEdge: '#bdb59b', off: '#e3ddc9',
      wheel: '#3d2715', wheelHub: '#f2c94c', chart: '#fbf1cf', chartEdge: '#c9a86a', trail: '#573820',
      plank: '#e0b27a', plankEnd: '#b98450', saw: '#6f7c84', sawEdge: '#3f4a52', gull: '#3d4a52',
      sail: '#fbf6e6', sailShade: '#e6dcc0', seam: '#c9bb94', mark: '#c4301c', markShade: '#8f2414', markTop: '#e8604a',
    },
    dark: {
      ground: '#0f2433', shellA: '#b86a59', shellB: '#b8963a', shellC: '#4f8f8a', shellD: '#7d6fa3', shellOpacity: '.6', pool: '#0b1c29',
      pathEdge: '#183a4c', path: '#5fc3b8', shadow: 'rgba(0, 0, 0, 0.36)',
      hull: '#3a2414', hullSide: '#4f331d', deck: '#6b4a2c', mast: '#2a190d', flag: '#ef6f52', roof: '#8a6239', porthole: '#ffd27a',
      gold: '#ffd27a', goldSide: '#b8862c', goldShade: '#7d5718',
      sand: '#8e7d55', sandSide: '#5e5238', sandRim: '#776846', sandInner: '#9d8b62',
      crab: '#ef6f52', crabBelly: '#f7a48f', crabLeg: '#c9523a', pupil: '#072b38', octopus: '#a487e8', octopusShine: '#d8c9ff',
      post: '#d8c49a', crate: '#d9a066', blip: '#6df2d0', ruin: '#22333f', ruinEdge: '#3d5262', off: '#22333f',
      wheel: '#d9a066', wheelHub: '#ffd27a', chart: '#e9dcb4', chartEdge: '#a8894f', trail: '#5a3a1e',
      plank: '#c9955a', plankEnd: '#94673a', saw: '#aeb9c0', sawEdge: '#5d6a73', gull: '#e8f1f2',
      sail: '#a9a491', sailShade: '#8c8774', seam: '#6f6a58', mark: '#ff7b72', markShade: '#c4503f', markTop: '#ffa59a',
    },
  },

  // Sand with shells scattered over it and a tide pool now and then.
  ground(kit) {
    const p = kit.palette;
    const shells = [[310, 70, 9, 'shellA'], [700, 80, 11, 'shellB'], [80, 300, 8, 'shellC'], [930, 380, 9, 'shellD'], [60, 570, 10, 'shellA'],
      [590, 570, 8, 'shellB'], [940, 560, 11, 'shellC'], [250, 255, 6, 'shellD'], [470, 430, 7, 'shellA'], [790, 220, 6, 'shellC']];
    return {
      tile: {
        width: 1000, height: 620,
        svg: `<ellipse cx="160" cy="120" rx="60" ry="22" fill="${p.pool}"/><ellipse cx="760" cy="470" rx="48" ry="17" fill="${p.pool}"/>`
          + shells.map(([x, y, r, key]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${kit.n(r * 0.6)}" fill="${p[key]}" opacity="${p.shellOpacity}"/>`).join(''),
      },
    };
  },

  // A wrecked boat beached on the sand, its cabin, mast and flag still up
  // and its treasure on the deck.
  hall(kit) {
    const p = kit.palette;
    const planks = [[-48, 24], [-22, 28.8], [4, 30], [30, 27.8], [56, 21.4]]
      .map(([x, h]) => `<path d="M${x} ${-h}V${h}" stroke="${p.hullSide}" stroke-width="1.5"/>`).join('');
    return {
      svg: `<ellipse cy="17" rx="102" ry="47" fill="${p.shadow}"/>`
        + `<path d="M-108 13Q-52.8 -29 0 -29Q66 -29 94 13Q66 55 0 55Q-52.8 55 -108 13Z" fill="${p.hull}"/>`
        + `<path d="M-108 0Q-52.8 -42 0 -42Q66 -42 94 0Q66 42 0 42Q-52.8 42 -108 0Z" fill="${p.hullSide}"/>`
        + `<path d="M-94 0Q-44.4 -32 0 -32Q55.5 -32 80 0Q55.5 32 0 32Q-44.4 32 -94 0Z" fill="${p.deck}"/>${planks}`
        + `<path d="M-22 -4v-46" stroke="${p.mast}" stroke-width="3.5" stroke-linecap="round"/>`
        + `<polygon class="ff-pulse" points="-20,-50 4,-43 -20,-36" fill="${p.flag}"/>`
        + `<polygon points="4,8 34,23 34,-3 4,-18" fill="${p.hullSide}"/><polygon points="34,23 64,8 64,-18 34,-3" fill="${p.hull}"/>`
        + `<polygon points="4,-18 34,-3 64,-18 34,-33" fill="${p.roof}"/>`
        + `<circle cx="19" cy="-4" r="4.5" fill="${p.porthole}"/><circle cx="49" cy="-4" r="4.5" fill="${p.porthole}" opacity=".7"/>`
        + `<polygon points="-11,26 -2,30.5 -2,21.5 -11,17" fill="${p.goldSide}"/><polygon points="-2,30.5 7,26 7,17 -2,21.5" fill="${p.goldShade}"/>`
        + `<polygon points="-11,17 -2,21.5 7,17 -2,12.5" fill="${p.gold}"/>`,
      creature: [-58, 6], creatureScale: 1.5, lamps: [[80, 8]], label: 64, rim: { rx: 96, ry: 42 },
    };
  },

  // A sandbank with three shells on it.
  station(kit) {
    const p = kit.palette;
    return {
      svg: kit.disc({ top: 'sand', wall: 'sandSide', rim: 'sandRim' })
        + `<ellipse rx="27" ry="13" fill="${p.sandInner}"/>`
        + `<ellipse cx="-25" cy="6" rx="5" ry="3.4" fill="${p.shellA}"/><ellipse cx="12" cy="13" rx="4" ry="2.8" fill="${p.shellC}"/>`
        + `<ellipse cx="-14" cy="-12" rx="3.4" ry="2.3" fill="${p.shellD}"/>`,
      creature: [-3, -7], lamp: [21, -5], job: [-19, 10], label: 44,
    };
  },

  // Crabs mostly, and now and then an octopus.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (spot && (spot.index + (kind === 'worker' ? 1 : 0)) % 3 === 2) return OCTOPUS(p);
    return CRAB(p);
  },

  // A bare sandbank, the tide over it.
  ruin(kit) {
    return { svg: kit.disc({ top: 'ruin', wall: 'ruinEdge', rim: 'ruinEdge', dash: '4 4' }) };
  },

  // A raft of driftwood with a stack of books and an open one.
  advisor(kit) {
    const p = kit.palette;
    return {
      svg: `<ellipse cy="17" rx="48" ry="25" fill="${p.shadow}"/>`
        + `<path d="M-42 0v10a42 22 0 0 0 84 0v-10Z" fill="${p.hull}"/>`
        + `<ellipse rx="42" ry="22" fill="${p.deck}" stroke="${kit.color('ring')}" stroke-width="2"/>`
        + `<ellipse rx="33" ry="16" fill="none" stroke="${p.hullSide}" stroke-width="1.5"/>`
        + kit.books(),
      front: kit.openBook(),
      creature: [-6, -8], creatureScale: 1.35, lamp: [-30, -2], page: [44, 6], label: 50, rim: { rx: 42, ry: 22 },
    };
  },

  // The main agent's work on the boat.
  work(kit, kind) {
    const p = kit.palette;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const delay = seconds => `animation-delay: ${seconds}s`;
    if (kind === 'run') {
      // The ship's wheel spinning on its post before the cabin, the
      // portholes flashing as the engine works.
      const around = (count, r, draw) => Array.from({ length: count }, (_, index) => {
        const angle = index * 2 * Math.PI / count;
        return draw(kit.n(Math.cos(angle) * r), kit.n(Math.sin(angle) * r));
      }).join('');
      const wheel = `<g class="ff-spin" style="animation-duration: 2.4s">`
        + `<path d="${around(4, 12.5, (x, y) => `M${-x} ${-y}L${x} ${y}`)}" stroke="${p.wheel}" stroke-width="2" stroke-linecap="round"/>`
        + `<circle r="8.6" fill="none" stroke="${p.wheel}" stroke-width="3"/>${around(8, 12.5, (x, y) => `<circle cx="${x}" cy="${y}" r="2" fill="${p.wheel}"/>`)}`
        + `<circle r="2.8" fill="${p.wheelHub}"/></g>`;
      return `<path d="M-8 -14V5" stroke="${p.mast}" stroke-width="3.4" stroke-linecap="round"/>` + at(-8, -17, wheel)
        + [[19, -4, 0], [49, -4, -0.45]].map(([x, y, d]) => `<circle class="ff-blink" style="${delay(d)}" cx="${x}" cy="${y}" r="4.5" fill="${p.wheelHub}"/>`).join('');
    }
    if (kind === 'read') {
      // A chart spread on the deck by the crab, its dotted trail lighting up
      // step by step to the X.
      const trail = [[-35, 21], [-31, 18.4], [-27, 19.2], [-23.4, 16.6], [-20.6, 13.4]];
      return `<polygon points="-43,11 -12,5 -9,21 -40,27.5" fill="${p.chart}" stroke="${p.chartEdge}" stroke-width="1.3" stroke-linejoin="round"/>`
        + `<path d="M-38 13.6q4 -2 7 1M-14 19q-3 2 -6 0M-37 24h4" stroke="${p.chartEdge}" stroke-width="1.1" fill="none" stroke-linecap="round"/>`
        + trail.map(([x, y], index) => `<circle class="ff-blink" style="${delay(kit.n(-0.9 + index * 0.18))}" cx="${x}" cy="${y}" r="1.6" fill="${p.trail}"/>`).join('')
        + `<path class="ff-pulse" d="M-19 7.6l4.6 4.6M-14.4 7.6l-4.6 4.6" stroke="${p.mark}" stroke-width="2.3" stroke-linecap="round"/>`;
    }
    if (kind === 'edit') {
      // A fresh plank laid over the cabin roof, a saw working through its
      // end and sawdust falling off the eave.
      const plank = `<polygon points="12,-21 52,-27 54,-22.5 14,-16.5" fill="${p.plank}"/><polygon points="52,-27 54,-22.5 54,-19.5 52,-24" fill="${p.plankEnd}"/>`
        + `<path d="M19 -19.6l14 -2" stroke="${p.plankEnd}" stroke-width=".9"/>`;
      const saw = `<g class="ff-drift" style="animation-duration: .7s"><polygon points="33,-37 54,-30.5 52,-23.5 31,-30" fill="${p.saw}" stroke="${p.sawEdge}" stroke-width="1" stroke-linejoin="round"/>`
        + `<path d="M32 -30.6l20 6.2" stroke="${p.sawEdge}" stroke-width="1.4" stroke-dasharray="1.1 1.1"/>`
        + `<path d="M27.5 -41l7.4 2.4l-2 6l-7.4 -2.4Z" fill="${p.roof}" stroke="${p.mast}" stroke-width="1.1" stroke-linejoin="round"/></g>`;
      return plank + saw + [[62, -12, 0], [67, -5, -0.6], [58, -3, -1.2]]
        .map(([x, y, d]) => at(x, y, `<circle class="ff-fall" style="${delay(d)}" r="2" fill="${p.plank}"/>`)).join('');
    }
    // A gull or two hanging on the breeze over the wreck while the crab
    // thinks, each with its shadow on the deck.
    const gull = (wing, size) => `<path d="M${-wing} 1q${wing / 2} ${-size} ${wing} 0q${wing / 2} ${-size} ${wing} 0" stroke="${p.gull}" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<circle cy="1.2" r="1.6" fill="${p.gull}"/>`;
    return [[44, -46, 9, 6, 0, 30], [-56, -32, 6.5, 4.5, -1.9, 26]].map(([x, y, wing, size, wait, drop]) => at(x, y,
      `<g class="ff-drift" style="animation-duration: 4.4s; ${delay(wait)}"><ellipse cy="${drop}" rx="${kit.n(wing * 0.7)}" ry="1.6" fill="${p.shadow}"/>`
      + `<g class="ff-bob" style="animation-duration: 3.1s; ${delay(wait)}">${gull(wing, size)}</g></g>`)).join('');
  },

  // A sail off the wreck, spread on the sand, where gold bars of finished
  // work stack up.
  pile(kit) {
    const p = kit.palette;
    return {
      svg: kit.shadow(51, 8, 10)
        + `<path d="M-51-8L44-11 50 10 39 9Q21 15 6 12L-44 15Z" fill="${p.sailShade}"/>`
        + `<path d="M-50-8L44-11Q39-2 47 7L-43 13Z" fill="${p.sail}"/>`
        + `<path d="M-42 9L41 4M-29-7l4 17M23-10l4 16" stroke="${p.seam}" stroke-dasharray="2 2" fill="none"/>`
        + `<path d="M-44 13L41 7Q50 7 45 2Q41-1 42 4L49 10" stroke="${p.deck}" stroke-width="1.6" fill="none"/>`
        + `<circle cx="-40" cy="9" r="2" fill="${p.hull}"/><circle cx="-40" cy="9" r=".9" fill="${p.gold}"/>`,
      from: [-2, 12], step: [11.35, 7.35],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    const [front, top, end] = failed ? [p.mark, p.markTop, p.markShade] : [p.goldSide, p.gold, p.goldShade];
    return `<path d="M-5.3-.4l1.1-5.5 1.8-1.6h6.5l1.2 5.3L4 0Z" fill="${end}" stroke="${p.hull}" stroke-width=".7"/>`
      + `<path d="M-5-.5l1-5h7l.9 5Z" fill="${front}"/><path d="M-4-5.5l1.7-1.7H4L3-5.5Z" fill="${top}"/>`
      + (failed ? kit.failureMark({ x: -.6, y: -3.1, fill: null })
        : `<path d="M-4.5-1.5l.8-4H3M-1.9-3h2.5" stroke="${p.gold}" stroke-width="1.1" fill="none"/><path d="M-2.8-6.2h2" stroke="${p.chart}"/>`);
  },

  crate(kit) {
    return kit.cube({ size: 6, height: 7, color: 'crate' });
  },

  blip(kit) {
    return `<circle r="2.8" fill="${kit.palette.blip}"/>`;
  },

  path(kit) {
    const p = kit.palette;
    return [{ color: p.pathEdge, width: 11 }, { color: p.path, width: 5, dash: '.1 11' }];
  },
};
