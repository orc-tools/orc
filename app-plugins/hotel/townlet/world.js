// Hotel: rooms with a checkered floor, high in the sky, and red carpets in the air
// between them. In the middle the orc bellhop stands at the front desk, and whoever
// merged today has left their luggage there. Guests come and go on flying carpets.
import {
  bellhop, both, bowler, frill, FRONT, guest, GUESTS, ORC, orcArm, orcBody, orcHead, spot, TURN,
} from './cast.js';
import { hall } from './halls.js';
import { balloon, bell, bubble, carpet, desk, flat, key, lamp, luggage, palm, pole, rope, sofa, star, suitcase, trolley, word } from './lobby.js';
import { large, small, terrace } from './wild.js';

/** The carpets between the rooms lie this far below their floors, and the flying ones pass over them. */
const CARPET = -0.85;
const FLIGHT = CARPET + 0.24;
/** From the middle of one room to the middle of the next, and how wide a room and a tile are. */
const [PITCH, ROOM, TILE] = [11.5, 9.6, 1.2];

/** The lights sit in the pale squares, so by day the checker is unbroken. */
const tiles = Array.from({ length: 64 }, (_, i) => [(i % 8 - 3.5) * TILE, ((i >> 3) - 3.5) * TILE]);
const pale = tiles.filter((_, i) => (i + (i >> 3)) % 2 === 0);
const checker = flat(tiles.filter((_, i) => (i + (i >> 3)) % 2).map(([x, z]) => [x, z, TILE, TILE]));
const danceTile = flat([[0, 0, TILE - 0.08, TILE - 0.08]]);
const seams = flat(Array.from({ length: 7 }, (_, i) => (i - 3) * TILE).flatMap(at => [[at, 0, 0.05, ROOM], [0, at, ROOM, 0.05]]));

/** Four strips, meeting without crossing at the corners. */
function border(size, width) {
  const edge = (size - width) / 2;
  return [-edge, edge].flatMap(at => [[at, 0, width, size], [0, at, size - 2 * width, width]]);
}

const corners = (at, size) => [-at, at].flatMap(x => [-at, at].map(z => [x, z, size, size]));
// Each room supplies half a runner and a quarter of the motif at each crossing.
const runner = flat(border(PITCH, 0.62));
const braid = flat([...border(PITCH - 0.84, 0.09), ...corners(PITCH / 2 - 0.11, 0.22)]);
const velvet = flat(border(PITCH, 0.42));
const rim = flat([...border(ROOM, 0.3), ...corners(4.38, 0.72)]);
const fillet = flat([...border(ROOM - 0.2, 0.09), ...corners(4.38, 0.48)]);
const jewels = flat(corners(4.38, 0.26));

// Turn one row of flat panels upright on each visible face of the floor below.
const doors = [-3.7, -2.1, 2.1, 3.7];
const casings = flat(doors.map(x => [x, -0.29, 0.72, 0.58]));
const door = flat([[0, 0, 0.58, 0.49]]);
const transoms = flat(doors.map(x => [x, -0.42, 0.42, 0.14]));

/** Where the beds stand: three along each side that faces the viewer. */
const BEDS = [[3.4, -0.6, TURN], [3.4, 0.6, TURN], [3.4, 1.8, TURN], [1.8, 3.4, 0], [0.6, 3.4, 0], [-0.6, 3.4, 0]];

/**
 * The town turns homes and whatever stands on empty land at random. In a hotel all of it stands
 * along the tiles, so this finds out where the kit is and takes that back.
 * @param {(x: number, z: number) => void} draw is told where on the plot it is
 * @param {[number, number, number]} [to] where on the plot it goes, x and z, and how far it is turned
 */
function straight(kit, draw, to) {
  kit.box('ground', [1, 1, 1]);
  const { matrix } = kit.drawing.pieces.pop();
  const [cos, sin, x, z] = [matrix[0], matrix[2], matrix[12], matrix[14]];
  const [dx, dz] = to ? [to[0] - x, to[1] - z] : [0, 0];
  kit.group({ at: [dx * cos + dz * sin, 0, dz * cos - dx * sin], turn: Math.atan2(sin, cos) + (to?.[2] ?? 0) }, () => draw(x + dx, z + dz));
}

/** How high the crane has to reach at each level. */
const builtTo = [3.5, 4.4, 5.3, 6.2, 7];

function corridors(kit) {
  kit.mesh('door', runner, [0, CARPET, 0]);
  kit.mesh('carpet', velvet, [0, CARPET + 0.01, 0]);
  kit.mesh('inlay', braid, [0, CARPET + 0.02, 0]);
}

function roomFloor(kit, { wild }) {
  kit.box('skirting', [ROOM, 0.7, ROOM], [0, CARPET, 0]);
  kit.box('brass', [ROOM + 0.08, 0.08, ROOM + 0.08], [0, -0.24, 0]);
  kit.box('ground', [ROOM + 0.04, 0.16, ROOM + 0.04], [0, -0.16, 0]);
  kit.mesh('tile', checker, [0, 0.006, 0]);
  kit.mesh('seam', seams, [0, 0.012, 0]);
  // By night some of the tiles light up, because then this is a dance floor.
  for (let i = 0; i < (wild ? 6 : 4); i++) {
    const [x, z] = kit.pick(pale);
    kit.mesh(`disco.${i % 4}`, danceTile, [x, 0.016 + i * 0.002, z]);
  }
  kit.mesh('enamel', rim, [0, 0.03, 0]);
  kit.mesh('inlay', fillet, [0, 0.034, 0]);
  kit.mesh('enamel', jewels, [0, 0.038, 0]);
  // The doors along the corridor.
  for (const turn of [0, TURN]) {
    kit.group({ turn, at: [0, CARPET, 0] }, () => {
      kit.mesh('inlay', casings, [0, 0, ROOM / 2 + 0.01], { tilt: TURN });
      for (const x of doors) kit.mesh(kit.pick(['door', 'blue', 'beam']), door, [x, 0.245, ROOM / 2 + 0.02], { tilt: TURN });
      kit.mesh('shade', transoms, [0, 0, ROOM / 2 + 0.03], { tilt: TURN, lit: !wild && 'glim' });
    });
  }
}

// Each room carries a patch of the same terrace, so zooming in on a
// distant agent doesn't take the floor away when reception leaves view.
const paving = PITCH / 8;
const joints = flat(Array.from({ length: 65 }, (_, i) => (i - 32) * paving)
  .flatMap(at => [[at, 0, .065, 8 * PITCH], [0, at, 8 * PITCH, .065]]));
const gleams = [[1.5, 3.5], [5.5, 6.5]].map(([x, z]) => flat(Array.from({ length: 64 }, (_, i) => [
  (i % 8 - 4) * PITCH + x * paving, ((i >> 3) - 4) * PITCH + z * paving, paving - .1, paving - .1,
])));

export const agents = {
  day: { water: '#e4d2a3', grout: '#cab786', gleam: ['#f4eacf', '#eedfb8'] },
  night: { water: '#153951', grout: '#0c2739', gleam: ['#42416b', '#225573'] },
  backdrop: () => 'linear-gradient(var(--hotel-sky-2), transparent 22%)',
  underlay(kit) {
    // Above the water plane and below the red runners.
    kit.mesh('grout', joints, [0, CARPET + .015, 0]);
    gleams.forEach((mesh, i) => kit.mesh(`gleam.${i}`, mesh, [0, CARPET + .015, 0]));
    kit.group({ at: [0, .04, 0] }, () => corridors(kit));
  },
  ground(kit, plot) {
    roomFloor(kit, plot);
    if (!plot.centre) return;
    // Two palms frame the marquee. Keep the four landings clear.
    both(side => {
      kit.group({ at: [side * 3.54, 0, -side * 3.54] }, () => palm(kit, 1.86));
      kit.group({ at: [side * 2.32, 0, -side * 2.32] }, () => lamp(kit, 1.82));
    });
    kit.group({ at: [3.6, 0, -1.85], turn: -.15 }, () => {
      trolley(kit);
      kit.group({ at: [0, .41, -.36] }, () => luggage(kit, 3));
      kit.group({ at: [0, .41, .34], turn: TURN }, () => suitcase(kit, 1));
    });
    kit.group({ at: [-1.98, 0, 3.64] }, () => {
      sofa(kit, 1.72);
      kit.group({ at: [.32, .23, .18], turn: .55 }, () => guest(kit, GUESTS[3], 'left'));
    });
  },
  edge(kit) {
    const draw = kit.pick(terrace);
    straight(kit, () => kit.group({ at: [0, CARPET + .03, 0], scale: 1.27 }, draw), [0, 0, 0]);
  },
  hall: (kit, place) => hall(kit, place, true),
  scale: 1.16,
  monument: 1.05,
  verge(kit) {
    kit.group({ at: [-3.77, 0, .62] }, () => palm(kit, 1.43));
    kit.group({ at: [3.78, 0, -.9] }, () => lamp(kit, 2.25));
    kit.group({ at: [3.75, 0, .58], turn: .6 }, () => suitcase(kit, 1));
  },
};

export default {
  shape: 'square',
  around: 'space',
  air: { day: 'dust', night: 'none' },
  travel: 'road',
  look: { pixel: 1, edges: { color: 'outline', width: 1, strength: 0.6 }, haze: 0.5 },
  day: {
    ground: '#fbf0d2', water: '#e6f1f8', shallow: '#cfe4f0', deep: '#afe4fa', foam: '#f4fafd', haze: '#dcebf4',
    wall: ['#f9f0da', '#f6cccb', '#c6e8da', '#c4e1f3', '#fae5ab'], roof: ['#2478ab', '#c8283c', '#2f8a6a', '#6b46b8'], accent: '#ffcc33',
    path: '#f3e4bd', leaf: ['#3c8c2a', '#4fa83a', '#2f7020'], trunk: '#8a5a2b', crop: '#f2c94c',
    beam: '#7a4a2c', wood: '#a8683a', stone: '#ddd3c0', door: '#8f1c2b', glass: '#7fb0c9', metal: '#9fb2bf',
    crew: ['#d22f43', '#28a4dc', '#f5b800', '#7c5cf0', '#e0489e', '#1f9f78'],
    light: '#ffd45e', glim: '#ffd98a', smoke: '#ffffff', sun: '#fff8ea', sky: '#e4edf5',
    // The accent of the theme is nearly the colour of a review, and its yellow by day nearly the
    // orange of a run that needs you. So work is a deeper blue and a plan a clearer yellow, by night too.
    working: '#62a2ff', planning: '#ffcf0a',
    // Of its own
    outline: '#10202b', tile: '#eedfb8', seam: '#d6c390', carpet: '#c8283c', skirting: '#2b4a7a', brass: '#ffcc33',
    enamel: '#17628f', inlay: '#ffc045',
    paper: '#fffaf0', suit: '#33404d', livery: '#c8283c', orc: '#83c851', blue: '#2478ab', azure: '#3ba6dc', pink: '#e0489e', gold: '#f5b800', violet: '#6b46b8',
    denim: '#2b4a7a', clay: '#c0603a', brown: '#8a4b2a', shade: '#ffe08a', neon: '#ff7fba', sign: '#fff3bf', pool: '#5cc4ea',
    rug: ['#2478ab', '#c8283c', '#6b46b8'], cover: ['#c8283c', '#2478ab', '#2f8a6a'],
    hair: ['#3b2416', '#f2c94c', '#262626', '#b3542e'], skin: ['#f0c8a0', '#f6d7b8', '#b9805a', '#e9b48c'],
    papers: ['#f3a9bd', '#a9dcc6', '#a8d3ee', '#f8dc8e', '#cdbcf2'], lamps: ['#ff9dbb', '#9fe8c8', '#8fd0ff', '#ffd45e', '#c4a8ff'],
    // Tiles of a dance floor, which nobody can see by day
    disco: ['#fbf0d2', '#fbf0d2', '#fbf0d2', '#fbf0d2'],
  },
  night: {
    glim: '#d9ab58',
    ground: '#24597a', tile: '#1c4b69', seam: '#103248', carpet: '#ac2547', skirting: '#132b4b', enamel: '#10202b', inlay: '#d9ab58',
    water: '#222c59', shallow: '#12304a', deep: '#0b1a27', foam: '#ffcc33', haze: '#0c1a26', neon: '#ff5fa8', sign: '#ffe9a8', pool: '#4fd0ff',
    sky: '#a9c4dc', sun: '#c6dcf4', orc: '#74b548', disco: ['#a8508f', '#2f93bb', '#a89038', '#6a5ec4'], working: '#62a2ff', planning: '#ffcf0a',
  },
  parts: {
    ground(kit, plot) {
      corridors(kit);
      roomFloor(kit, plot);
    },

    // A landing across the corridor, with a rope on both sides.
    bridge(kit, { length }) {
      const [from, to] = [-0.55, length + 0.55];
      kit.box('beam', [1.5, 0.16, to - from], [0, -0.12, length / 2]);
      kit.box('carpet', [1.16, 0.05, to - from + 0.1], [0, 0.03, length / 2], { shade: 1.08 });
      both(side => {
        kit.box('brass', [0.1, 0.07, to - from], [side * 0.63, 0.03, length / 2]);
        for (const z of [from + 0.12, to - 0.12]) pole(kit, [side * 0.72, 0.02, z], 0.62);
        rope(kit, 'livery', [side * 0.72, 0.62, from + 0.12], [side * 0.72, 0.62, to - 0.12], 0.09, 0.2);
      });
    },

    wild(kit, { room }) {
      const draw = kit.pick(room > 1.6 ? large : small);
      straight(kit, (x, z) => {
        // The bell and the lift of a run need these two corners.
        if (Math.hypot(x + 2.3, z - 2.6) > 2.4 && Math.hypot(x - 2.5, z + 2.5) > 1.7) draw(kit);
      });
    },

    // The front desk.
    landmark(kit) {
      kit.group({ turn: FRONT }, () => {
        kit.post('brass', [2.82, 0.08], [0, 0, 0], { sides: 24 });
        kit.post('door', [2.74, 0.04], [0, 0.08, 0], { sides: 24 });
        kit.post('carpet', [2.46, 0.02], [0, 0.12, 0], { sides: 24 });
        const stud = flat([[0, 0, 0.14, 0.14]]);
        for (let i = 0; i < 24; i++) {
          const angle = i * Math.PI / 12;
          kit.mesh('brass', stud, spot(angle, 2.6, 0.126), { turn: FRONT - angle });
        }
        // The rack for the keys. A lit hole has nobody's key in it.
        kit.group({ at: [0, 0.14, -1.5] }, () => {
          kit.box('beam', [4, 3.1, 0.46]);
          kit.box('brass', [4.84, 0.12, 0.68], [0, 3.1, 0]);
          both(side => {
            kit.box('enamel', [0.38, 3.1, 0.62], [side * 2.12, 0, 0]);
            kit.box('brass', [0.12, 3.1, 0.66], [side * 2.12, 0, 0]);
            kit.box('shade', [0.22, 1.1, 0.18], [side * 2.12, 1.46, 0.4], { lit: 'glim' });
          });
          for (let i = 0; i < 28; i++) {
            const at = [(i % 7 - 3) * 0.54, 0.86 + (i / 7 | 0) * 0.55, 0.23];
            const here = kit.chance(0.6);
            kit.box('brown', [0.44, 0.44, 0.04], at, { shade: 0.6, lit: !here && 'light' });
            if (!here) continue;
            kit.box('brass', [0.09, 0.26, 0.06], [at[0] - 0.06, at[1] + 0.12, at[2] + 0.03]);
            kit.box(`roof.${i % 4}`, [0.13, 0.17, 0.06], [at[0] + 0.07, at[1] + 0.08, at[2] + 0.03]);
          }
          // A stepped marquee, tipped up so the bellhop's cap clears the lettering.
          kit.group({ at: [0, 3.22, 0], tilt: -0.2 }, () => {
            kit.box('brass', [4.84, 1.66, 0.34]);
            kit.box('outline', [4.62, 1.54, 0.12], [0, 0, 0.18]);
            kit.box('brass', [2.86, 1.32, 0.34], [0, 1.66, 0]);
            kit.box('outline', [2.64, 1.2, 0.12], [0, 1.66, 0.18]);
            const bulbs = Array.from({ length: 15 }, (_, i) => [(i - 7) * 0.3, -0.16, 0.12, 0.12]);
            kit.mesh('shade', flat(bulbs), [0, 0, 0.25], { tilt: TURN, lit: 'glim' });
            kit.group({ at: [0, 0.4, 0.3] }, () => word(kit, 'HOTEL', 'sign', 0.14, { lit: 'sign', shade: 1.4 }));
            kit.group({ at: [0, 1.8, 0.3] }, () => word(kit, 'ORC', 'neon', 0.13, { lit: 'neon', shade: 1.35 }));
            both(side => {
              star(kit, 'brass', 0.84, [side * 1.92, 1.74, 0.14], { lit: 'light', lean: 0 });
              for (let i = 0; i < 3; i++) {
                const x = side * (2.5 + i * 0.18);
                kit.box('enamel', [0.18, 1.46 - i * 0.28, 0.28], [x, 0.1, 0]);
                kit.box('brass', [0.1, 1.5 - i * 0.28, 0.12], [x, 0.1, 0.14]);
              }
            });
          });
          kit.light('neon', 4, [0, 5.2, -1.2], { strength: 0.48, halo: 2.8, day: 0 });
        });
        // The desk.
        both(side => {
          kit.box('beam', [0.62, 0.96, 1.5], [side * 1.62, 0.14, 0.1]);
          kit.box('paper', [0.74, 0.1, 1.62], [side * 1.62, 1.1, 0.12]);
        });
        kit.group({ at: [0, 0.14, 0.84] }, () => desk(kit, 3.86, 0.62));
        kit.group({ at: [-1.5, 1.2, 0.7], scale: 0.62 }, () => lamp(kit, 1.2));
        kit.box('blue', [0.5, 0.08, 0.36], [-0.72, 1.2, 0.86], { turn: 0.2 });
        kit.group({ at: [1.5, 1.2, 0.5], scale: 0.5 }, () => palm(kit, 1));
        kit.light('light', 6, [0, 1.2, 1.7], { strength: 0.95, day: 0 });

        // The bellhop. He looks up at whoever looks down at him, waves, and has a key for everybody.
        kit.box('wood', [1.44, 0.5, 1.2], [0, 0.14, -0.4]);
        kit.group({ at: [0, 0.64, -0.4], scale: 3.1 / ORC }, () => {
          orcBody(kit);
          kit.group({ at: [7.4, 13.4, 0], tilt: -1.2, lean: 0.25 }, () => {
            orcArm(kit);
            kit.group({ at: [0, -9.6, 1.4], tilt: 1.2, scale: 7.6 }, () => key(kit, 'pink'));
          });
          kit.moving({ at: [0, 14, 0] }, head => orcHead(head), (head, t) => {
            head.rotation.set(-0.4 + Math.sin(t * 0.5) * 0.04, Math.sin(t * 0.23) * 0.36, Math.sin(t * 0.37) * 0.05);
          });
          kit.box('livery', [6, 2.8, 4.4], [-9.4, 10.4, 0]);
          kit.moving({ at: [-13, 11.4, 0] }, hand => {
            hand.box('livery', [2.8, 5.6, 4.4], [0, -1, 0]);
            hand.box('orc', [2.8, 3, 4.4], [0, 4.6, 0]);
          }, (hand, t) => {
            hand.rotation.z = 0.1 + Math.sin(t * 5) * 0.32 * Math.max(0, Math.sin(t * 0.4)) ** 3;
          });
        });
        kit.moving({ at: [0.62, 1.2, 0.9], scale: 0.56 }, ding => bell(ding), (ding, t) => {
          const ring = Math.max(0, Math.sin(t * 0.52)) ** 24;
          ding.position.y = Math.abs(Math.sin(t * 9)) * ring * 0.12;
        });
        // Somebody checks in.
        kit.group({ at: [-0.75, 0.14, 1.75], turn: Math.PI - 0.3 }, () => guest(kit, GUESTS[1]));
        kit.group({ at: [-1.3, 0.14, 1.72], turn: 0.4 }, () => suitcase(kit));
      });
    },

    // Whoever checked out has left something behind.
    keepsake(kit, { index }) {
      if (index % 4 === 0) luggage(kit, 3);
      else if (index % 4 === 1) {
        kit.box('paper', [0.62, 0.34, 0.62]);
        kit.box('carpet', [0.54, 0.1, 0.54], [0, 0.34, 0]);
        kit.group({ at: [0.04, 0.42, 0] }, () => key(kit, 'done'));
      } else if (index % 4 === 2) {
        kit.box('blue', [0.8, 0.46, 0.5]);
        both(side => kit.box('brass', [0.1, 0.48, 0.52], [side * 0.26, 0, 0]));
        kit.group({ at: [0.02, 0.46, 0] }, () => {
          kit.post('pink', [0.26, 0.3], [0, 0, 0], { sides: 10 });
          kit.post('paper', [0.29, 0.1], [0, 0.26, 0], { sides: 10 });
          kit.box('paper', [0.1, 0.12, 0.56], [0, 0.32, 0]);
        });
      } else {
        kit.box('paper', [0.6, 0.3, 0.6]);
        kit.box('brass', [0.66, 0.07, 0.66], [0, 0.3, 0]);
        star(kit, 'brass', 0.76, [0, 0.36, 0], { lit: 'light' });
      }
      kit.light('light', 1.4, [0, 0.5, 0.4], { strength: 0.6, day: 0 });
    },

    // Reserved: a floor plan, and a rope around it.
    site(kit) {
      kit.box('blue', [3.7, 0.05, 3.7], [0, 0.01, 0], { shade: 0.9 });
      const wall = (x, z, w, d) => kit.box('planning', [w, 0.05, d], [x, 0.05, z], { glow: 0.6 });
      for (const [x, z, w, d] of [
        [0, -1.6, 3.3, 0.1], [-1.6, 0, 0.1, 3.3], [1.6, -0.5, 0.1, 2.3], [-0.6, 1.6, 2.1, 0.1], [1.2, 1.6, 0.9, 0.1], [1.6, 1.4, 0.1, 0.5],
        [0, -0.95, 0.1, 1.2], [-1.05, 0.1, 1, 0.1], [0.9, 0.1, 1.4, 0.1], [0, 0.85, 0.1, 0.6],
      ]) wall(x, z, w, d);
      const corners = [[-2, 2], [0, 2], [2, 2], [2, 0], [2, -2], [-2, -2]];
      corners.forEach(([x, z], i) => {
        pole(kit, [x, 0, z], 0.86, 0.11);
        const next = corners[(i + 1) % 6];
        rope(kit, 'livery', [x, 0.84, z], [next[0], 0.84, next[1]], 0.1, 0.3);
      });
      // The plan on its easel.
      kit.group({ at: [2.75, 0, 2.75], turn: FRONT, tilt: -0.22 }, () => {
        both(side => kit.bar('wood', [side * 0.5, 0, 0], [side * 0.3, 1.6, 0], 0.08));
        kit.box('blue', [1.24, 0.92, 0.08], [0, 0.56, 0.08]);
        for (const [x, y, w, h] of [[0, 1.3, 0.96, 0.07], [0, 0.68, 0.96, 0.07], [-0.45, 0.68, 0.07, 0.66], [0.45, 0.68, 0.07, 0.66], [0.1, 0.72, 0.07, 0.34]]) kit.box('planning', [w, h, 0.04], [x, y, 0.13], { glow: 0.7 });
      });
      kit.light('planning', 3.6, [1.4, 0.8, 1.6], { strength: 0.7, day: 0 });
    },

    hall,

    // The furniture comes in through the roof.
    works(kit, { level }) {
      const top = builtTo[level - 1];
      kit.box('stone', [1.1, 0.2, 1.1], [2.5, 0, -2.1]);
      for (let i = 0; i * 0.5 < top; i++) kit.box(i % 2 ? 'paper' : 'working', [0.34, 0.5, 0.34], [2.5, 0.2 + i * 0.5, -2.1]);
      kit.moving({ at: [2.5, top + 0.5, -2.1] }, jib => {
        jib.box('working', [0.7, 0.6, 0.7]);
        jib.box('glass', [0.5, 0.34, 0.06], [0, 0.16, 0.36], { lit: 'light' });
        for (let i = 0; i < 8; i++) jib.box(i % 2 ? 'paper' : 'working', [0.24, 0.24, 0.52], [0, 0.6, -0.52 + i * 0.52]);
        jib.box('suit', [0.56, 0.6, 0.5], [0, 0.36, -0.94]);
        jib.bar('suit', [0, 0.84, 0], [0, 1.3, 0], 0.12);
        jib.bar('suit', [0, 1.3, 0], [0, 0.84, 3], 0.05);
        jib.bar('suit', [0, 1.3, 0], [0, 0.9, -0.94], 0.05);
        jib.ball('failed', 0.11, [0, 1.38, 0], { detail: 0, glow: 0.8 });
        jib.moving({ at: [0, 0.6, 2.9] }, load => {
          load.bar('suit', [0, 0, 0], [0, -0.8, 0], 0.06);
          both(side => load.bar('suit', [0, -0.8, 0], [side * 0.6, -1.3, 0], 0.05));
          load.group({ at: [0, -1.98, 0], turn: FRONT }, () => load.pick([
            () => sofa(load, 1.5),
            // Nobody asked for a piano on the top floor.
            () => {
              load.box('suit', [1.3, 0.72, 0.5]);
              load.box('suit', [1.3, 0.12, 0.32], [0, 0.3, 0.38]);
              load.box('paper', [1.16, 0.05, 0.22], [0, 0.42, 0.4]);
            },
            () => {
              load.box('paper', [1.4, 0.44, 0.66], [0, 0.1, 0]);
              load.box('azure', [1.22, 0.03, 0.5], [0, 0.53, 0]);
              both(side => load.box('brass', [0.14, 0.12, 0.5], [side * 0.5, 0, 0]));
            },
          ])());
        }, (load, t) => {
          load.rotation.set(Math.sin(t * 0.8) * 0.05, Math.sin(t * 0.3) * 0.5, Math.sin(t * 0.63) * 0.05);
          load.position.y = Math.cos(t * 0.21) * 0.25;
        });
      }, (jib, t) => {
        jib.rotation.y = -0.55 + Math.sin(t * 0.17) * 0.6;
      });
      // What still has to go up.
      kit.group({ at: [2.35, 0, 2.2] }, () => {
        kit.box('crop', [0.7, 0.5, 0.6], [0, 0, 0], { shade: 0.86 });
        kit.box('crop', [0.5, 0.36, 0.44], [0.04, 0.5, 0], { shade: 0.94, turn: 0.3 });
        kit.post('carpet', [0.15, 1.3], [-0.55, 0.15, 0.62], { tilt: -TURN, turn: TURN, sides: 8 });
      });
    },

    // The lift of the inspectors. It stops at every floor and shines in.
    tower(kit) {
      const high = 5.5;
      kit.shade([2.6, 2.6], [0, 0.05, 0], 0.4);
      kit.box('stone', [1.7, 0.18, 1.7]);
      for (const x of [-0.62, 0.62]) for (const z of [-0.62, 0.62]) kit.box('brass', [0.13, high, 0.13], [x, 0.18, z]);
      for (let i = 1; i < 5; i++) {
        for (const at of [-0.62, 0.62]) {
          kit.box('brass', [1.2, 0.08, 0.08], [0, 0.18 + i * 1.1, at]);
          kit.box('brass', [0.08, 0.08, 1.2], [at, 0.18 + i * 1.1, 0]);
        }
      }
      kit.box('suit', [1.5, 0.3, 1.5], [0, high + 0.26, 0]);
      kit.box('reviewing', [1.6, 0.14, 1.6], [0, high + 0.14, 0], { glow: 0.8 });
      kit.post('brass', [0.34, 0.2], [0, high + 0.95, -0.1], { tilt: TURN, sides: 10 });
      kit.light('reviewing', 3, [0, 1.6, 0], { strength: 0.6, day: 0.1 });
      kit.moving({ at: [0, 0.2, 0] }, car => {
        car.box('reviewing', [1.04, 0.1, 1.04], [0, 0, 0], { glow: 0.9 });
        car.box('reviewing', [1.04, 0.14, 1.04], [0, 1.1, 0], { glow: 0.9 });
        car.box('reviewing', [1, 1, 0.08], [0, 0.1, -0.46], { glow: 0.55 });
        car.box('reviewing', [0.08, 1, 1], [-0.46, 0.1, 0], { glow: 0.55 });
        car.group({ at: [0.04, 0.1, 0.04], turn: 0.3, scale: 0.94 }, () => bellhop(car, { suit: 'suit', cap: bowler }));
        car.ray('reviewing', [6.4, 3], [-0.2, 0.75, 0.2], { turn: -1.05, tilt: 0.2, strength: 2.2, day: 0.8 });
      }, (car, t) => {
        car.position.y = (0.5 - 0.5 * Math.cos(t * 0.33)) * 4.1;
      });
    },

    // Ring for service. It stands on a desk of its own, so the name of the run behind it hides nothing.
    signal(kit) {
      kit.pulse('waiting', 3.4, [0, 0.12, 0]);
      kit.group({ turn: FRONT }, () => {
        desk(kit, 2.34, 1.84);
        kit.group({ at: [0, 1.06, 0], scale: 1.64 }, () => bell(kit, 'waiting', { glow: 0.8 }));
      });
      kit.moving({ at: [0.1, 2.56, -0.1], turn: FRONT, scale: 1.75 }, talk => {
        bubble(talk, 'waiting', { glow: 0.95 });
        for (let i = 0; i < 3; i++) talk.box('outline', [0.2, 0.2, 0.06], [-0.2 + i * 0.4, 0.66, 0.12]);
      }, (talk, t) => {
        talk.position.y = Math.abs(Math.sin(t * 1.3)) * 0.14;
      });
      kit.light('waiting', 9, [0.4, 0.6, 0.6], { strength: 1, day: 0.3 });
    },

    // Packed and ready to leave, with balloons on the trolley and lamps along the way out.
    bunting(kit) {
      kit.group({ turn: FRONT }, () => {
        kit.box('carpet', [1.3, 0.05, 5], [0, 0.03, 4.7]);
        both(side => {
          kit.box('brass', [0.08, 0.06, 5], [side * 0.66, 0.03, 4.7]);
          for (let i = 0; i < 4; i++) {
            pole(kit, [side * 0.92, 0, 3.4 + i * 1.18], 0.5, 0.1);
            kit.ball('ready', 0.17, [side * 0.92, 0.74, 3.4 + i * 1.18], { detail: 1, glow: 0.95 });
          }
        });
        kit.group({ at: [0, 0.05, 2.95] }, () => {
          trolley(kit);
          kit.group({ at: [0, 0.4, -0.3], turn: TURN }, () => luggage(kit, 3));
          kit.group({ at: [0, 0.4, 0.45], turn: TURN }, () => luggage(kit, 2));
        });
        kit.group({ at: [0, 1.95, 2.95], sway: 0.05 }, () => {
          for (const at of [[0, 2.35, -0.1], [-0.92, 1.95, 0], [0.92, 2, 0], [-0.48, 1.2, 0.3], [0.5, 1.25, 0.3]]) balloon(kit, 'ready', at, { glow: 0.42 });
          balloon(kit, 'paper', [0, 1.62, 0.1]);
        });
      });
      // Weaker than the light of the bell, because a run that needs you comes first.
      kit.light('ready', 5.4, [2.6, 1.2, 2.6], { strength: 0.55, halo: 2, day: 0.1 });
    },

    flag(kit) {
      kit.group({ at: [2.2, 0, 2.2], turn: FRONT }, () => {
        kit.post('brass', [0.74, 0.1], [0, 0, 0], { sides: 12 });
        kit.post('carpet', [0.66, 0.2], [0, 0, 0], { sides: 12 });
        kit.post('brass', [0.07, 4.5], [0, 0.2, 0], { sides: 6 });
        star(kit, 'done', 0.8, [0, 4.62, 0], { glow: 0.7 });
        kit.flag('done', [1.7, 1.3], [0.07, 3.1, 0]);
        kit.light('done', 3.4, [0, 2, 0.6], { strength: 0.6, day: 0 });
      });
    },

    // Out of order.
    ruin(kit, { level, state }) {
      kit.shade([4.8, 4.8], [0.1, 0.05, 0.1], 0.5);
      kit.box('stone', [3.6, 0.12, 3.6], [0, 0, 0], { shade: 0.85 });
      const rise = 0.7 + level * 0.1;
      [2.3, 2.7, 1.9, 2.1, 1.2, 0.6].forEach((tall, i) => {
        const at = -1.42 + i * 0.58;
        kit.box('wall', [0.58, tall * rise, 0.2], [at, 0.12, -1.6]);
        kit.box('papers.0', [0.58, tall * rise - 0.24, 0.06], [at, 0.12, -1.48]);
        if (i) kit.box('wall', [0.2, (tall - 0.5) * rise, 0.58], [-1.6, 0.12, at]);
        if (i) kit.box('papers.2', [0.06, Math.max(0.1, (tall - 0.5) * rise - 0.24), 0.58], [-1.48, 0.12, at]);
      });
      // The bath from the floor above, and the water that it left behind.
      kit.group({ at: [-0.6, 0.55, -0.55], lean: 0.35, tilt: 0.25, turn: 0.4 }, () => {
        kit.box('paper', [1.3, 0.46, 0.66]);
        kit.box('suit', [1.12, 0.03, 0.48], [0, 0.45, 0], { shade: 0.8 });
      });
      kit.box('azure', [1.7, 0.03, 1.3], [0.55, 0.12, 0.6]);
      kit.box('azure', [0.9, 0.03, 0.8], [1.2, 0.121, 1.1]);
      kit.bar('metal', [-1.2, 0.12, -1.2], [-1.2, 1.5, -1.2], 0.12);
      kit.smoke('azure', [-1.2, 1.45, -1.2], { size: 0.13, height: 1.1, count: 7, speed: 0.4 });
      kit.smoke('smoke', [0.2, 0.6, -0.4], { size: 0.32, height: 2.6, count: 4, speed: 0.08 });
      for (let i = 0; i < 9; i++) {
        const size = kit.random(0.2, 0.44);
        const [x, , z] = spot(kit.random(-0.5, 2.1), kit.random(0.5, 1.9));
        kit.box(kit.pick(['wall', 'stone', 'papers.0', 'roof']), [size, size * 0.7, size * 0.9], [x, 0.1, z], { turn: kit.random(0, 1.5), lean: kit.random(-0.3, 0.3) });
      }
      // The sign came down as well.
      kit.group({ at: [0.55, 0.3, 1.2], turn: 0.5, tilt: -0.9, lean: 0.12 }, () => {
        kit.box('suit', [2.1, 0.7, 0.1], [0, -0.1, -0.08]);
        word(kit, 'HOTEL', 'sign', 0.066);
      });
      if (state !== 'failed') return;
      // Mind the wet floor.
      for (const [x, z, turn] of [[2.55, 0.9, FRONT + 0.3], [0.9, 2.7, FRONT - 0.3]]) {
        kit.group({ at: [x, 0, z], turn }, () => {
          kit.box('failed', [0.86, 1.3, 0.09], [0, 0, 0.3], { tilt: -0.24, glow: 0.85 });
          kit.box('failed', [0.86, 1.3, 0.09], [0, 0, -0.3], { tilt: 0.24, shade: 0.8 });
          kit.group({ at: [0, 0, 0.36], tilt: -0.24 }, () => {
            kit.box('outline', [0.17, 0.5, 0.05], [0, 0.58, 0]);
            kit.box('outline', [0.17, 0.17, 0.05], [0, 0.3, 0]);
          });
        });
      }
      kit.light('failed', 3.4, [2, 0.8, 2], { strength: 0.7, day: 0.05 });
    },

    // A bed for everyone. Whoever rests is in it, and whoever works has thrown back the blanket.
    home(kit, { index, awake }) {
      straight(kit, () => {
        kit.box('wood', [0.98, 0.24, 1.4], [0, 0.04, 0]);
        kit.box('paper', [0.92, 0.16, 1.3], [0, 0.26, 0]);
        kit.box('wood', [1.04, 0.92, 0.12], [0, 0, -0.7]);
        kit.box('crew', [0.8, 0.36, 0.06], [0, 0.5, -0.63]);
        kit.box('wood', [1.04, 0.44, 0.1], [0, 0, 0.7]);
        kit.box('paper', [0.7, 0.14, 0.32], [0, 0.42, -0.42]);
        if (awake) {
          kit.box('crew', [1, 0.1, 0.62], [0, 0.38, 0.3]);
          kit.box('crew', [0.94, 0.16, 0.22], [0, 0.42, 0.02], { shade: 1.14 });
        } else {
          kit.box('crew', [1, 0.12, 0.92], [0, 0.38, 0.16]);
          kit.box('crew', [0.52, 0.16, 0.8], [0, 0.48, 0.14], { shade: 1.06 });
          kit.box('orc', [0.4, 0.26, 0.32], [0, 0.52, -0.4]);
          kit.box('crew', [0.42, 0.14, 0.24], [0, 0.66, -0.5], { shade: 0.9 });
        }
        // The agent itself has the best bed of the house.
        if (!index) {
          both(side => kit.box('brass', [0.09, 1.7, 0.09], [side * 0.5, 0, -0.68]));
          kit.box('crew', [1.16, 0.14, 0.62], [0, 1.62, -0.46]);
          kit.box('brass', [1.2, 0.06, 0.66], [0, 1.58, -0.46]);
          kit.box('crew', [0.98, 1.1, 0.05], [0, 0.6, -0.72], { shade: 0.86 });
        }
        kit.box('shade', [0.26, 0.2, 0.2], [0.34, 0.92, -0.68], { lit: awake && 'light' });
        if (awake) kit.light('light', 1.8, [0, 0.8, 0.2], { strength: 0.5, halo: 0.4, day: 0 });
      }, BEDS[index]);
    },

    worker(kit, { role, index }) {
      if (role === 'clearer') {
        bellhop(kit, { suit: 'suit', cap: frill, arms: [0.3, 1.2] });
        kit.box('paper', [0.24, 0.24, 0.05], [0, 0.1, 0.12]);
        // A feather duster.
        kit.bar('wood', [0.2, 0.34, 0.26], [0.2, 0.66, 0.44], 0.05);
        kit.box('pink', [0.18, 0.24, 0.18], [0.2, 0.64, 0.46], { tilt: 0.5 });
      } else if (role === 'reviewer') {
        bellhop(kit, { suit: 'suit', cap: bowler, arms: [1.1, 1.3] });
        kit.box('crew', [0.1, 0.1, 0.03], [0, 0.27, 0.12]);
        // A magnifying glass, and a list.
        kit.ring('brass', [0.11, 0.06], [0.2, 0.52, 0.32], { tilt: TURN, sides: 8 });
        kit.box('reviewing', [0.15, 0.15, 0.03], [0.2, 0.445, 0.32]);
        kit.bar('brass', [0.2, 0.3, 0.3], [0.2, 0.42, 0.32], 0.04);
        kit.box('paper', [0.17, 0.22, 0.03], [-0.2, 0.3, 0.3], { tilt: -0.4 });
      } else bellhop(kit, { suit: 'crew', arms: [[0, 0], [0, 0.5], [0.4, 0]][index] });
    },

    // The trolley comes for whatever has to go.
    wagon(kit, { cargo }) {
      kit.group({ at: [0, FLIGHT, 0] }, () => carpet(kit, 1.5, 3));
      kit.group({ at: [0, FLIGHT, 0.45] }, () => {
        trolley(kit);
        if (cargo === 'keepsake') kit.group({ at: [0, 0.42, 0.1], scale: 1.05 }, () => kit.part('keepsake', { index: 0 }));
        else if (cargo === 'rubble') {
          for (const [x, y, z, color] of [[-0.2, 0.42, -0.4, 'paper'], [0.22, 0.42, 0.1, 'wall'], [-0.14, 0.42, 0.5, 'papers.0'], [0.05, 0.78, -0.12, 'paper']]) kit.box(color, [0.52, 0.42, 0.5], [x, y, z], { turn: x * 2 });
        } else {
          kit.box('azure', [0.4, 0.36, 0.4], [-0.2, 0.42, 0.3]);
          kit.bar('wood', [-0.2, 0.6, 0.3], [0.1, 1.6, -0.1], 0.06);
          for (let i = 0; i < 3; i++) kit.box(i % 2 ? 'azure' : 'paper', [0.5, 0.13, 0.4], [0.16, 0.42 + i * 0.13, -0.42]);
        }
      });
      kit.group({ at: [0, FLIGHT, -0.85], scale: 1.15 }, () => bellhop(kit, { arms: [1.3, 1.3] }));
      kit.light('light', 2.6, [0, 0, 1], { strength: 0.7, day: 0 });
    },

    // Guests on their way to their room, and dinner on its way to theirs.
    roamer(kit, { index }) {
      kit.group({ at: [0, FLIGHT, 0] }, () => {
        carpet(kit, 1.2, 1.5);
        if (index % 3 === 1) {
          kit.group({ at: [0, 0, -0.62] }, () => bellhop(kit, { arms: [1.3, 1.3] }));
          kit.box('paper', [0.62, 0.06, 0.8], [0, 0.5, 0.1]);
          kit.box('paper', [0.56, 0.3, 0.7], [0, 0.2, 0.1], { shade: 0.94 });
          both(side => kit.post('suit', [0.09, 0.62], [-0.31, 0.09, 0.1 + side * 0.26], { lean: -TURN, sides: 8 }));
          kit.dome('metal', [0.22, 0.2], [0, 0.56, 0.18], { sides: 10, shade: 1.2 });
          kit.ball('brass', 0.05, [0, 0.79, 0.18], { detail: 0 });
          kit.box('livery', [0.09, 0.3, 0.09], [0.18, 0.56, -0.16]);
        } else {
          guest(kit, GUESTS[index % 4]);
          kit.group({ at: [0.34, 0.06, -0.42], turn: 0.1 }, () => {
            suitcase(kit, index);
            kit.bar('metal', [0, 0.42, 0], [-0.08, 0.62, 0.3], 0.04);
          });
          if (index % 3 === 2) kit.group({ at: [-0.42, 0, 0.1], scale: 0.66 }, () => guest(kit, GUESTS[(index + 1) % 4], 'left'));
        }
      });
      kit.light('light', 1.8, [0, 0, 0.3], { strength: 0.5, day: 0 });
    },
  },
};
