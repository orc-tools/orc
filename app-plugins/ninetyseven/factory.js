// Orcsoft 97's Factory floor (ui/yeet/factory.js): a 1990s desktop seen from
// above, icons scattered over the teal. The main agent's paperclip minds a
// beige PC, its monitor showing a desktop of its own, on the biggest window.
// Every station is a bevelled grey window lying on the desktop: workers get a
// workstation with a program on its screen (a paint program, a mine game, a
// defragmenter), subagents a desk thing (a printer, a notepad, a disk drive,
// a recycle bin), kept by a paperclip, a mouse or a pencil. The paths are
// progress bars and a finished job waits as a floppy disk.
// app-plugins/README.md documents the parts.

// A raised 90s panel: a face with a light edge above and to the left and a
// dark one below and to the right.
function bevel(p, x, y, width, height, { face = p.face, light = p.faceLight, shade = p.faceShade, line = 1.5 } = {}) {
  const inset = line / 2;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${face}"/>`
    + `<path d="M${x + inset} ${y + height - inset}V${y + inset}H${x + width - inset}" fill="none" stroke="${light}" stroke-width="${line}"/>`
    + `<path d="M${x + width - inset} ${y + inset}V${y + height - inset}H${x + inset}" fill="none" stroke="${shade}" stroke-width="${line}"/>`;
}

// A window lying on the desktop, `w` and `h` from its middle to its edges:
// its title bar along the back, a short side along the front and a hard
// shadow.
function win(kit, { w = 34, h = 17, side = 8, bar = 6, title = 'title', face = 'face', rim = null, rimWidth = 2, dash = null, buttons = true, raised = true, shadow = true } = {}) {
  const p = kit.palette;
  const top = raised ? bevel(p, -w, -h, w * 2, h * 2, { face: kit.color(face) }) : `<rect x="${-w}" y="${-h}" width="${w * 2}" height="${h * 2}" fill="${kit.color(face)}"/>`;
  return (shadow ? `<rect x="${-w + 5}" y="${-h + side + 5}" width="${w * 2}" height="${h * 2}" fill="${p.shadow}"/>` : '')
    + `<rect x="${-w}" y="${-h + side}" width="${w * 2}" height="${h * 2}" fill="${raised ? p.faceDark : kit.color(face)}"/>` + top
    + (title ? `<rect x="${-w + 2.5}" y="${-h + 2.5}" width="${w * 2 - 5}" height="${bar}" fill="${kit.color(title)}"/>` : '')
    + (title && buttons ? [0, 1].map(index => `<rect x="${w - 3.5 - (index + 1) * (bar - 1)}" y="${-h + 3.5}" width="${bar - 2}" height="${bar - 2}" fill="${p.face}"/>`).join('') : '')
    + (rim ? `<rect x="${-w}" y="${-h}" width="${w * 2}" height="${h * 2}" fill="none" stroke="${kit.color(rim)}" stroke-width="${rimWidth}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>` : '');
}

const eyes = (p, x, y, gap) => [x, x + gap].map(cx => `<ellipse cx="${cx}" cy="${y}" rx="2.4" ry="2.8" fill="#fff" stroke="${p.ink}" stroke-width=".7"/><circle cx="${cx + 0.4}" cy="${y + 0.5}" r="1.1" fill="${p.ink}"/>`).join('');

// The paperclip: a loop of wire with eyes and eyebrows, on a sheet of paper.
const CLIP = (p, wire) => `<polygon points="-9,7 3,3 10,7 -2,11" fill="${p.note}"/>`
  + `<path d="M-4.5 9V-8.5a4.5 4.5 0 0 1 9 0V5a3 3 0 0 1 -6 0V-6" fill="none" stroke="${wire}" stroke-width="2.2" stroke-linecap="round"/>`
  + eyes(p, -3.2, -8.4, 6.2)
  + `<path d="M-5.6 -13.2l4 -1.2M1.8 -14.4l4 1.2" stroke="${p.ink}" stroke-width="1.4" stroke-linecap="round"/>`;

// A two-button mouse on its cord.
const MOUSE = p => `<path d="M0 -9c0 -5 7 -3 8 -8" fill="none" stroke="${p.cord}" stroke-width="1.4" stroke-linecap="round"/>`
  + `<path d="M-8 8V-1.5a8 8 0 0 1 16 0V8a2.5 2.5 0 0 1 -2.5 2.5h-11a2.5 2.5 0 0 1 -2.5 -2.5Z" fill="${p.beige}" stroke="${p.beigeDark}" stroke-width="1"/>`
  + `<path d="M-8 -1.5h16M0 -9.5v8" stroke="${p.beigeDark}" stroke-width="1"/>`
  + eyes(p, -3.2, 3.6, 6.4);

// The pencil that helps with the notes.
const PENCIL = p => `<rect x="-4" y="-9" width="8" height="15" fill="${p.pencil}"/><path d="M-1.4 -9v15M1.4 -9v15" stroke="${p.pencilShade}" stroke-width=".8"/>`
  + `<rect x="-4" y="-12" width="8" height="3" fill="${p.faceShade}"/><rect x="-4" y="-16" width="8" height="4" rx="1.4" fill="${p.eraser}"/>`
  + `<polygon points="-4,6 4,6 0,12" fill="${p.wood}"/><polygon points="-1.4,10 1.4,10 0,12" fill="${p.ink}"/>`
  + eyes(p, -2, -3.6, 4);

// A small monitor at the back of a workstation, `screen` drawn on it.
function monitor(p, screen) {
  return bevel(p, -27, -10, 14, 3, { face: p.beigeShade, light: p.beige, shade: p.beigeDark, line: 1 })
    + `<rect x="-23" y="-13" width="6" height="3" fill="${p.beigeDark}"/>`
    + bevel(p, -31, -32, 22, 19, { face: p.beige, light: p.beigeLight, shade: p.beigeDark })
    + `<rect x="-28.5" y="-29.5" width="17" height="13" fill="${p.ink}"/>${screen}`;
}

const SCREENS = {
  // The paint program: a canvas with a squiggle and its colours.
  paint: p => `<rect x="-28" y="-29" width="16" height="12" fill="#fff"/>`
    + `<path d="M-25.5 -20c2 -5 4 3 6 -2s3 -3 5 -1" fill="none" stroke="${p.title}" stroke-width="1.3" stroke-linecap="round"/>`
    + `<rect x="-28" y="-29" width="2.6" height="2.6" fill="#c8479a"/><rect x="-28" y="-26.4" width="2.6" height="2.6" fill="#3a8fd8"/><rect x="-28" y="-23.8" width="2.6" height="2.6" fill="#22a59a"/>`,
  // The mine game: a grid with one square dug to a mine.
  mines: p => `<rect x="-28" y="-29" width="16" height="12" fill="${p.face}"/>`
    + `<path d="M-24 -29v12M-20 -29v12M-16 -29v12M-28 -25h16M-28 -21h16" stroke="${p.faceShade}" stroke-width=".8"/>`
    + `<rect x="-20" y="-25" width="4" height="4" fill="#fff"/><circle cx="-18" cy="-23" r="1.3" fill="${p.ink}"/>`
    + `<path d="M-26.6 -17.8v-2.6l2 1Z" fill="#c8479a"/>`,
  // The defragmenter: rows of blocks, the one being moved blinking.
  defrag: p => `<rect x="-28" y="-29" width="16" height="12" fill="${p.screenDark}"/>`
    + [[-27, -28, '#fff'], [-24, -28, '#6fd0e0'], [-21, -28, '#6fd0e0'], [-15, -28, '#fff'], [-27, -25, '#6fd0e0'], [-24, -25, '#6fd0e0'], [-18, -25, '#fff'],
      [-27, -22, '#fff'], [-21, -22, '#6fd0e0'], [-18, -22, '#6fd0e0'], [-15, -22, '#6fd0e0']].map(([x, y, fill]) => `<rect x="${x}" y="${y}" width="2.2" height="2.2" fill="${fill}"/>`).join('')
    + `<rect class="ff-pulse" x="-18" y="-28" width="2.2" height="2.2" fill="#ffd866"/>`,
};

// The desk things a subagent keeps.
const THINGS = {
  // A printer with a sheet coming out.
  printer: p => `<rect x="-27" y="-31" width="14" height="12" fill="#fff" stroke="${p.faceShade}" stroke-width=".8"/><path d="M-24.5 -27.5h9M-24.5 -24.5h9" stroke="${p.faceShade}" stroke-width=".9"/>`
    + bevel(p, -32, -21, 24, 12, { face: p.beige, light: p.beigeLight, shade: p.beigeDark })
    + `<rect x="-28" y="-13.5" width="16" height="2" fill="${p.ink}"/><circle class="ff-pulse" cx="-12" cy="-17.4" r="1.2" fill="${p.led}"/>`,
  // A notepad, spiral bound.
  notepad: p => `<rect x="-30" y="-29" width="19" height="23" fill="#fff" stroke="${p.faceShade}" stroke-width=".8"/>`
    + `<path d="M-27.5 -21h14M-27.5 -17.5h14M-27.5 -14h14M-27.5 -10.5h9" stroke="${p.rule}" stroke-width=".9"/>`
    + `<rect x="-30" y="-29" width="19" height="4" fill="${p.title}"/>`
    + `<path d="M-27 -31v4M-23 -31v4M-19 -31v4M-15 -31v4" stroke="${p.faceShade}" stroke-width="1.2" stroke-linecap="round"/>`,
  // A disk drive with a floppy half in.
  drive: p => `<rect x="-25" y="-25" width="10" height="9" fill="${p.crate}"/><rect x="-23" y="-25" width="5" height="3.4" fill="${p.face}"/>`
    + bevel(p, -32, -19, 24, 12, { face: p.beige, light: p.beigeLight, shade: p.beigeDark })
    + `<rect x="-28" y="-16.5" width="16" height="2" fill="${p.ink}"/><rect x="-16" y="-12.2" width="4" height="2.4" fill="${p.beigeDark}"/>`
    + `<circle class="ff-pulse" cx="-27" cy="-11" r="1.2" fill="${p.led}"/>`,
  // The recycle bin, paper in it.
  bin: p => `<circle cx="-23" cy="-23" r="3.4" fill="#fff" stroke="${p.faceShade}" stroke-width=".8"/><circle cx="-17.5" cy="-24" r="3" fill="#fff" stroke="${p.faceShade}" stroke-width=".8"/>`
    + `<path d="M-28 -22h16l-2 15h-12Z" fill="${p.face}" stroke="${p.faceShade}" stroke-width="1"/>`
    + `<path d="M-24.5 -20l1 11M-20 -20v11M-15.5 -20l-1 11" stroke="${p.faceShade}" stroke-width="1"/>`
    + `<rect x="-29.5" y="-23.5" width="19" height="2.6" fill="${p.faceLight}" stroke="${p.faceShade}" stroke-width=".8"/>`,
};
const SCREEN_ORDER = ['paint', 'mines', 'defrag'];
const THING_ORDER = ['printer', 'notepad', 'drive', 'bin'];

// A desktop icon with the bar of its name under it.
function icon(p, x, y, kind) {
  const art = {
    folder: `<path d="M0 2h6l2 2.4h8V14H0Z" fill="${p.folder}"/><path d="M0 6h16" stroke="${p.folderShade}" stroke-width="1"/>`,
    file: `<path d="M2 0h8l4 4v12H2Z" fill="${p.doc}"/><path d="M10 0v4h4Z" fill="${p.faceShade}"/><path d="M4.5 7h7M4.5 10h7M4.5 13h4" stroke="${p.faceShade}" stroke-width="1"/>`,
    computer: `<rect x="1" y="0" width="14" height="11" fill="${p.doc}"/><rect x="3" y="2" width="10" height="7" fill="${p.title}"/><rect x="-1" y="12" width="18" height="3" fill="${p.doc}"/>`,
  };
  return `<g transform="translate(${x} ${y})">${art[kind]}<rect x="-4" y="19" width="24" height="3.4" fill="${p.name}"/></g>`;
}


export default {
  palette: {
    light: {
      ground: '#a9d5d1', name: 'rgba(255, 255, 255, 0.55)', folder: '#ecd68c', folderShade: '#c9b064', doc: '#ffffff', shadow: 'rgba(0, 50, 50, 0.3)',
      face: '#c0c0c0', faceLight: '#ffffff', faceShade: '#808080', faceDark: '#8c8c8c', title: '#000080', titleOff: '#808080', ink: '#101010',
      beige: '#e6dcc2', beigeLight: '#f7f1df', beigeShade: '#c4b896', beigeDark: '#a39878', screen: '#008080', screenDark: '#000080', led: '#22c7b5',
      steel: '#6f86a6', steelB: '#9a78b8', note: '#fff6c8', cord: '#606060', pencil: '#e8c552', pencilShade: '#c9a53a', eraser: '#e58aa0', wood: '#e2bf8a', rule: '#9db8e0',
      track: '#ffffff', trackEdge: '#606060', bar: '#000080',
      post: '#404040', crate: '#2a3f9a', blip: '#ffffff', page: '#ffffff', pageEdge: '#404040',
      ruin: '#b7d4d1', ruinSide: '#9fc3bf', ruinEdge: '#5f8f8b', off: '#c9dedc',
    },
    dark: {
      ground: '#0f3a3b', name: 'rgba(255, 255, 255, 0.2)', folder: '#a8924f', folderShade: '#7d6c38', doc: '#aab4c0', shadow: 'rgba(0, 0, 0, 0.45)',
      face: '#474b54', faceLight: '#6d727d', faceShade: '#1d1f23', faceDark: '#25282d', title: '#2f55a8', titleOff: '#5c616b', ink: '#0a0b0d',
      beige: '#b9b09a', beigeLight: '#d4ccb8', beigeShade: '#8e866f', beigeDark: '#6e6753', screen: '#0c8f8f', screenDark: '#101f6e', led: '#3fe0cc',
      steel: '#a9bcd6', steelB: '#c3a3de', note: '#e9dfae', cord: '#9aa0aa', pencil: '#e8c552', pencilShade: '#c9a53a', eraser: '#e58aa0', wood: '#e2bf8a', rule: '#9db8e0',
      track: '#16181b', trackEdge: '#6d727d', bar: '#8ab4f8',
      post: '#aab0bc', crate: '#5f7fe0', blip: '#ffffff', page: '#e8eaee', pageEdge: '#0a0b0d',
      ruin: '#133436', ruinSide: '#0d2a2b', ruinEdge: '#3a6a6c', off: '#133436',
    },
  },

  // The desktop: a few icons, each with its name under it.
  ground(kit) {
    const p = kit.palette;
    return {
      tile: {
        width: 600, height: 420,
        svg: `<g opacity=".8">${icon(p, 60, 50, 'computer')}${icon(p, 340, 110, 'folder')}${icon(p, 520, 300, 'file')}${icon(p, 180, 330, 'folder')}${icon(p, 430, 20, 'file')}</g>`,
      },
    };
  },

  // The beige PC on the biggest window: a monitor showing its own desktop on
  // top of the case, the keyboard and the mouse in front.
  hall(kit) {
    const p = kit.palette;
    const keys = [20.6, 23.4, 26.2].map(y => `<path d="M-31 ${y}h44" stroke="${p.beigeShade}" stroke-width="1.7" stroke-dasharray="2.4 1.1"/>`).join('');
    return {
      svg: win(kit, { w: 92, h: 44, side: 11, bar: 8 })
        // The keyboard and the mouse.
        + bevel(p, -34, 18, 50, 11, { face: p.beige, light: p.beigeLight, shade: p.beigeDark }) + keys
        + `<path d="M30 18c0 -5 6 -4 8 -8" fill="none" stroke="${p.cord}" stroke-width="1.3"/>`
        + `<rect x="25" y="17" width="10" height="13" rx="5" fill="${p.beige}" stroke="${p.beigeDark}" stroke-width="1"/><path d="M25 22h10M30 17v5" stroke="${p.beigeDark}" stroke-width="1"/>`
        // The case.
        + `<polygon points="36,-8 42,-12 42,6 36,10" fill="${p.beigeDark}"/><polygon points="-36,-8 -30,-12 42,-12 36,-8" fill="${p.beigeLight}"/>`
        + bevel(p, -36, -8, 72, 18, { face: p.beige, light: p.beigeLight, shade: p.beigeShade })
        + `<rect x="6" y="-3.5" width="24" height="2.4" fill="${p.ink}"/><rect x="24" y="1.5" width="6" height="2.6" fill="${p.beigeShade}"/>`
        + `<path d="M-24 2h14M-24 5h14" stroke="${p.beigeShade}" stroke-width="1.2"/><circle class="ff-pulse" cx="-30" cy="3.5" r="1.6" fill="${p.led}"/>`
        // The monitor.
        + `<rect x="-9" y="-15" width="18" height="4" fill="${p.beigeDark}"/>`
        + `<polygon points="28,-56 33,-59 33,-18 28,-15" fill="${p.beigeDark}"/><polygon points="-28,-56 -23,-59 33,-59 28,-56" fill="${p.beigeLight}"/>`
        + bevel(p, -28, -56, 56, 41, { face: p.beige, light: p.beigeLight, shade: p.beigeShade })
        + `<rect x="-23.5" y="-51.5" width="47" height="31" fill="${p.ink}"/><rect x="-22.5" y="-50.5" width="45" height="29" fill="${p.screen}"/>`
        + bevel(p, -16, -46, 24, 16, { line: 1 }) + `<rect x="-15" y="-45" width="22" height="3.4" fill="${p.title}"/><rect x="-14" y="-40" width="20" height="9" fill="#fff"/>`
        + `<rect x="13" y="-47" width="5" height="5" fill="${p.folder}"/><rect x="13" y="-39" width="5" height="5" fill="#fff"/>`
        + `<rect x="-22.5" y="-25" width="45" height="3.5" fill="${p.face}"/><rect x="-21.5" y="-24.4" width="8" height="2.3" fill="${p.faceShade}"/>`
        + `<circle cx="23" cy="-18" r="1.2" fill="${p.beigeDark}"/>`,
      creature: [-62, 14], creatureScale: 1.5, lamps: [[-82, -12], [80, -12]], label: 68, rim: { rx: 94, ry: 46 },
    };
  },

  // A window on the desktop: a workstation with its program for a worker, a
  // desk thing on a greyed window for a subagent.
  station(kit, kind, spot) {
    const p = kit.palette;
    const index = spot?.index || 0;
    const worker = kind === 'worker';
    return {
      svg: win(kit, { title: worker ? 'title' : 'titleOff' })
        + (worker ? monitor(p, SCREENS[SCREEN_ORDER[index % 3]](p)) : THINGS[THING_ORDER[index % 4]](p)),
      creature: [6, -5], lamp: [27, -3], job: [-16, 10], label: 46, rim: { rx: 36, ry: 19 },
    };
  },

  // The paperclip keeps the PC and the pencil reads for it. Workstations get
  // a paperclip or a mouse, desk things a mouse, a pencil or a paperclip.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (kind === 'main') return CLIP(p, p.steel);
    if (kind === 'advisor') return PENCIL(p);
    const index = spot?.index || 0;
    if (kind === 'worker') return [CLIP(p, p.steel), MOUSE(p), CLIP(p, p.steelB)][index % 3];
    return [MOUSE(p), PENCIL(p), CLIP(p, p.steelB)][index % 3];
  },

  // A closed window: only its outline left on the desktop.
  ruin(kit) {
    return { svg: win(kit, { face: 'ruin', title: null, rim: 'ruinEdge', rimWidth: 1.5, dash: '4 4', raised: false, shadow: false, side: 0 }) };
  },

  // A window of its own with a stack of books and an open one.
  advisor(kit) {
    return {
      svg: win(kit, { w: 43, h: 22, side: 9, title: 'ring', rim: 'ring' }) + kit.books({ x: 24, y: 6 }),
      front: kit.openBook(),
      creature: [-6, -7], creatureScale: 1.35, lamp: [-32, 0], page: [46, 6], label: 52, rim: { rx: 45, ry: 24 },
    };
  },

  // A floppy disk.
  crate(kit) {
    const p = kit.palette;
    return `<path d="M-6 -12h10.5l1.5 1.5V0H-6Z" fill="${p.crate}"/><rect x="-3" y="-12" width="6" height="4" fill="${p.face}"/><rect x="0.6" y="-11.2" width="1.6" height="2.6" fill="${p.crate}"/>`
      + '<rect x="-4.4" y="-5.6" width="8.8" height="5.6" fill="#fff"/>';
  },

  // The pointer carries instructions out; results come back as a block of
  // data.
  blip(kit, direction) {
    const p = kit.palette;
    if (direction === 'down') return `<path d="M-3 -5V4.6l2.3 -2.2l1.7 3.6l1.8 -.9l-1.7 -3.5H4.4Z" fill="${p.blip}" stroke="${p.ink}" stroke-width=".9" stroke-linejoin="round"/>`;
    return `<rect x="-2.6" y="-2.6" width="5.2" height="5.2" fill="${p.bar}" stroke="${p.blip}" stroke-width="1"/>`;
  },

  page(kit) {
    const p = kit.palette;
    return `<polygon points="-6,1 2,-4 7,0 -1,5" fill="${p.page}" stroke="${p.pageEdge}" stroke-width="1"/>`;
  },

  // A progress bar: blocks filling a sunken track.
  path(kit) {
    const p = kit.palette;
    return [{ color: p.trackEdge, width: 10 }, { color: p.track, width: 7.5 }, { color: p.bar, width: 4, dash: '3.5 6', cap: 'butt' }];
  },
};
