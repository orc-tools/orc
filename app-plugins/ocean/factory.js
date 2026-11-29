// Ocean's Factory floor (ui/yeet/factory.js): a beach at low tide. The main
// agent's crab keeps a wrecked boat with its treasure, every station is a
// sandbank with shells and a crab or an octopus on it, and the paths are
// dotted lines of sea glass. app-plugins/README.md documents the parts.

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
    },
    dark: {
      ground: '#0f2433', shellA: '#b86a59', shellB: '#b8963a', shellC: '#4f8f8a', shellD: '#7d6fa3', shellOpacity: '.6', pool: '#0b1c29',
      pathEdge: '#183a4c', path: '#5fc3b8', shadow: 'rgba(0, 0, 0, 0.36)',
      hull: '#3a2414', hullSide: '#4f331d', deck: '#6b4a2c', mast: '#2a190d', flag: '#ef6f52', roof: '#8a6239', porthole: '#ffd27a',
      gold: '#ffd27a', goldSide: '#b8862c', goldShade: '#7d5718',
      sand: '#8e7d55', sandSide: '#5e5238', sandRim: '#776846', sandInner: '#9d8b62',
      crab: '#ef6f52', crabBelly: '#f7a48f', crabLeg: '#c9523a', pupil: '#072b38', octopus: '#a487e8', octopusShine: '#d8c9ff',
      post: '#d8c49a', crate: '#d9a066', blip: '#6df2d0', ruin: '#22333f', ruinEdge: '#3d5262', off: '#22333f',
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
