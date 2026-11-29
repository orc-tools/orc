// Swamp's Factory floor (ui/yeet/factory.js): a still pool at dusk. The main
// agent's frog stirs a cauldron on a round boardwalk, every station is a lily
// pad with a frog or a snail on it, and the paths are dotted with fireflies.
// app-plugins/README.md documents the parts.

const FROG = p => `<ellipse cy="1" rx="10" ry="8" fill="${p.frog}"/><ellipse cy="4" rx="6" ry="4" fill="${p.belly}"/>`
  + `<circle cx="-5.5" cy="-6" r="3.8" fill="${p.frog}"/><circle cx="5.5" cy="-6" r="3.8" fill="${p.frog}"/>`
  + `<circle cx="-5.5" cy="-6.5" r="1.6" fill="${p.pupil}"/><circle cx="5.5" cy="-6.5" r="1.6" fill="${p.pupil}"/>`;

const SNAIL = p => `<path d="M-12 7C-12 3 -6 2 0 2H10C12 2 13 4 13 6C13 8 11 9 9 9H-10C-11.5 9 -12 8 -12 7Z" fill="${p.snail}"/>`
  + `<path d="M8 3C9 -2 10 -5 11 -7M11 3C12.5 -1 14 -3 15 -4.5" stroke="${p.snail}" stroke-width="1.6" stroke-linecap="round" fill="none"/>`
  + `<circle cx="11" cy="-7.4" r="1.5" fill="${p.pupil}"/><circle cx="15" cy="-4.9" r="1.4" fill="${p.pupil}"/>`
  + `<circle cx="-2" cy="-3" r="8" fill="${p.shell}"/><path d="M-2 -3m-4.6 0a4.6 4.6 0 1 0 4.6 -4.6a2.6 2.6 0 1 0 2.2 3.4" stroke="${p.shellLine}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;

export default {
  palette: {
    dark: {
      ground: '#11231c', pad: '#17301f', firefly: '#e9dc7a',
      pathEdge: '#1c3a29', path: '#7fae6c', shadow: 'rgba(0, 0, 0, 0.34)',
      wood: '#5a4530', woodSide: '#33261a', plank: '#44331f',
      pot: '#16181b', potRim: '#2c3035', potShine: '#3a3f45', brew: '#a8e25c', bubble: '#d6f59a',
      lily: '#3f8a3c', lilySide: '#1f4722', lilyRim: '#2a5f2c', lilyInner: '#4c9e45', flower: '#f2a7c3', flowerHeart: '#f6e27a',
      frog: '#7fc24f', belly: '#c9e89a', pupil: '#16281c', snail: '#b7a27a', shell: '#9a5a3c', shellLine: '#5e3523',
      post: '#16181b', crate: '#efe6bf', blip: '#e9dc7a', ruin: '#27382d', ruinEdge: '#3d5145', off: '#27382d',
    },
    light: {
      ground: '#cfdcc4', pad: '#bdd0b0', firefly: '#c9a42f',
      pathEdge: '#b4c8a6', path: '#4f7a3c', shadow: 'rgba(40, 60, 30, 0.22)',
      wood: '#8a6a48', woodSide: '#5e4630', plank: '#73583b',
      pot: '#2b2f33', potRim: '#454b51', potShine: '#5b6268', brew: '#8ccf3f', bubble: '#d6f59a',
      lily: '#5fa653', lilySide: '#3a6e35', lilyRim: '#3e7a37', lilyInner: '#6cb35f', flower: '#e889ad', flowerHeart: '#f2d55e',
      frog: '#6fb43f', belly: '#d4edae', pupil: '#16281c', snail: '#a8936a', shell: '#a45f3d', shellLine: '#6a3b26',
      post: '#2b2f33', crate: '#b98a3e', blip: '#8a6a2f', ruin: '#b7c4ae', ruinEdge: '#8e9c88', off: '#c8d3c1',
    },
  },

  // Lily pads and fireflies on still water.
  ground(kit) {
    const p = kit.palette;
    const pads = [[70, 80, 18], [470, 110, 22], [260, 340, 16], [560, 380, 14], [150, 450, 20], [380, 30, 12], [640, 250, 13]];
    const flies = [[120, 180], [430, 90], [600, 210], [350, 300], [250, 410], [520, 470], [30, 300], [680, 60]];
    return {
      tile: {
        width: 720, height: 500,
        svg: pads.map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${kit.n(r * 0.58)}" fill="${p.pad}"/>`).join('')
          + flies.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="${p.firefly}" opacity=".8"/>`).join(''),
      },
    };
  },

  // A round boardwalk with the cauldron on it, a lamp either side.
  hall(kit) {
    const p = kit.palette;
    const planks = [[-71, 28, 142], [-87.2, 14, 174.4], [-92, 0, 184], [-87.2, -14, 174.4], [-71, -28, 142]]
      .map(([x, y, w]) => `<path d="M${x} ${y}h${w}" stroke="${p.plank}" stroke-width="1.5"/>`).join('');
    return {
      svg: `<ellipse cy="17" rx="102" ry="47" fill="${p.shadow}"/>`
        + `<path d="M-92 0v12a92 44 0 0 0 184 0v-12Z" fill="${p.woodSide}"/>`
        + `<ellipse rx="92" ry="44" fill="${p.wood}"/>${planks}`
        + `<ellipse cx="10" cy="11" rx="30" ry="8" fill="${p.woodSide}"/>`
        + `<path d="M-23 -30C-32 -4 -17 12 10 12C37 12 52 -4 43 -30Z" fill="${p.pot}"/>`
        + `<path d="M-20 -12C-14 2 -2 6 6 6" stroke="${p.potShine}" stroke-width="3" fill="none" stroke-linecap="round"/>`
        + `<ellipse cx="10" cy="-30" rx="35" ry="14" fill="${p.potRim}"/>`
        + `<ellipse cx="10" cy="-29" rx="28" ry="10" fill="${p.brew}"/>`
        + `<circle class="ff-rise" cx="0" cy="-31" r="3.5" fill="${p.bubble}"/>`
        + `<circle class="ff-rise" cx="19" cy="-27" r="2.4" fill="${p.bubble}" style="animation-delay: -0.9s"/>`
        + `<circle class="ff-rise" cx="12" cy="-34" r="1.8" fill="${p.bubble}" style="animation-delay: -1.6s"/>`,
      creature: [-48, 6], creatureScale: 1.5, lamps: [[-80, -2], [78, 4]], label: 64, rim: { rx: 92, ry: 44 },
    };
  },

  // A lily pad with its notch and a water lily.
  station(kit) {
    const p = kit.palette;
    return {
      svg: kit.disc({ top: 'lily', wall: 'lilySide', rim: 'lilyRim' })
        + `<ellipse rx="28" ry="14" fill="${p.lilyInner}"/>`
        + `<path d="M0 0L-26 -7M0 0L-24 9M0 0L-2 15" stroke="${p.lilyRim}" stroke-width="1.2"/>`
        + `<path d="M4 2L36 2L30 13Z" fill="${p.ground}"/>`
        + `<circle cx="-24" cy="-4" r="4.5" fill="${p.flower}"/><circle cx="-24" cy="-4" r="1.8" fill="${p.flowerHeart}"/>`,
      creature: [-3, -7], lamp: [21, -5], job: [-19, 10], label: 44,
    };
  },

  // Frogs mostly, and now and then a snail.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (spot && (spot.index + (kind === 'worker' ? 1 : 0)) % 3 === 2) return SNAIL(p);
    return FROG(p);
  },

  // An empty pad, gone dark, its rim broken.
  ruin(kit) {
    return { svg: kit.disc({ top: 'ruin', wall: 'ruinEdge', rim: 'ruinEdge', dash: '4 4' }) };
  },

  // A small boardwalk of its own, a stack of books and an open one.
  advisor(kit) {
    const p = kit.palette;
    return {
      svg: `<ellipse cy="17" rx="48" ry="25" fill="${p.shadow}"/>`
        + `<path d="M-42 0v10a42 22 0 0 0 84 0v-10Z" fill="${p.woodSide}"/>`
        + `<ellipse rx="42" ry="22" fill="${p.wood}" stroke="${kit.color('ring')}" stroke-width="2"/>`
        + `<ellipse rx="33" ry="16" fill="none" stroke="${p.plank}" stroke-width="1.5"/>`
        + kit.books(),
      front: kit.openBook(),
      creature: [-6, -8], creatureScale: 1.35, lamp: [-30, -2], page: [44, 6], label: 50, rim: { rx: 42, ry: 22 },
    };
  },

  crate(kit) {
    return kit.cube({ size: 6, height: 7, color: 'crate' });
  },

  blip(kit) {
    return `<circle r="2.6" fill="${kit.palette.blip}"/><circle r="5" fill="${kit.palette.blip}" opacity=".25"/>`;
  },

  path(kit) {
    const p = kit.palette;
    return [{ color: p.pathEdge, width: 11 }, { color: p.path, width: 5, dash: '.1 11' }];
  },
};
