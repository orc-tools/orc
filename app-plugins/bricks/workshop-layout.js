// Grid-locked Habbo-style LEGO campus on one continuous baseplate.
// Every station and landmark uses exact integer stud coordinates (x, z) and
// cardinal facing ('E', 'W', 'S'). Two-leg minifigures straddle adjacent studs:
//   E/W facing → boots at (x, z) and (x, z + 1)
//   S facing   → boots at (x, z) and (x + 1, z)
import { workRows } from './model-space.js';

export const jobs = ['hammer', 'desk', 'press', 'sort', 'draft', 'brew'];

const workRowIndex = new Map(workRows.map((row, i) => [row.job + ':' + row.facing, i]));
export function workRowFor(job, facing) {
  const key = job + ':' + (facing === 'W' ? 'E' : facing);
  if (workRowIndex.has(key)) return workRowIndex.get(key);
  return workRowIndex.get(job + ':E') ?? workRowIndex.get(job + ':S') ?? 0;
}

export function worldPoint(point) {
  if (point.facing === 'S') return { x: point.x + .5, z: point.z, left: false };
  if (point.facing === 'W') return { x: point.x, z: point.z + .5, left: true };
  if (point.facing === 'E') return { x: point.x, z: point.z + .5, left: false };
  return { x: point.x, z: point.z, left: false };
}

export function stationTile(point) {
  if (point.facing === 'W') return { x: point.x - 2, z: point.z - 1, w: 3, d: 4 };
  if (point.facing === 'S') return { x: point.x - 1, z: point.z, w: 4, d: 3 };
  return { x: point.x, z: point.z - 1, w: 3, d: 4 };
}

export const landmarkFootprints = {
  bricks: { x: -2, z: -1, w: 4, d: 3 },
  rover:  { x: -2, z: -1, w: 5, d: 3 },
  plane:  { x: -3, z: -3, w: 6, d: 6 },
  arch:   { x: -3, z: -1, w: 6, d: 2 },
  rack:   { x: -2, z: -1, w: 4, d: 2 },
  cart:   { x: -2, z: -1, w: 4, d: 2 },
  kiosk:  { x: -2, z: -1, w: 4, d: 2 },
  lamp:   { x: -1, z: -1, w: 2, d: 2 },
  wall:   { x: -2, z: 0,  w: 4, d: 1 },
  crates: { x: -2, z: -1, w: 4, d: 2 },
};

export function landmarkTile(build) {
  const fp = landmarkFootprints[build.kind] || { x: -1, z: -1, w: 2, d: 2 };
  return { x: build.x + fp.x, z: build.z + fp.z, w: fp.w, d: fp.d };
}

// Tuple: [x, z, job, facing]
const groups = [
  // Room 0: Main Workshop Studio (center diorama, always seen first!)
  {
    name: 'Main Workshop',
    build: 'bricks',
    at: [-6, 1],
    extras: [{ kind: 'lamp', x: 3, z: -6 }, { kind: 'wall', x: -1, z: -7 }],
    tiles: [
      { kind: 'deck', x: -4, z: -2, w: 9, d: 6 },
      { kind: 'walk', x: -10, z: 4, w: 22, d: 2, minRuns: 3 },
      { kind: 'blueprint', x: -9, z: -6, w: 6, d: 4, minRuns: 3 },
      { kind: 'cafe', x: 4, z: -7, w: 6, d: 4, minRuns: 4 },
    ],
    spots: [
      [-2, 0, 'hammer', 'E'],
      [5, -1, 'desk', 'S'],
      [-8, -5, 'draft', 'E'],
      [6, -6, 'brew', 'S'],
      [10, 1, 'press', 'W'],
      [-9, 6, 'sort', 'E'],
      [1, 7, 'hammer', 'S'],
      [12, -5, 'desk', 'W'],
    ],
  },
  // Room 1: Rover Bay (west)
  {
    name: 'Rover Bay',
    build: 'rover',
    at: [-20, 0],
    tiles: [
      { kind: 'deck', x: -26, z: -4, w: 12, d: 10 },
      { kind: 'hazard', x: -26, z: 5, w: 12, d: 1 },
      { kind: 'walk', x: -14, z: 4, w: 6, d: 2 },
    ],
    spots: [
      [-15, -3, 'hammer', 'W'],
      [-25, -5, 'desk', 'E'],
      [-21, -10, 'draft', 'S'],
      [-15, -11, 'sort', 'W'],
      [-29, 0, 'press', 'E'],
      [-25, 7, 'hammer', 'E'],
      [-17, 9, 'brew', 'S'],
      [-12, 12, 'desk', 'W'],
      [-28, 12, 'sort', 'E'],
      [-31, -8, 'hammer', 'E'],
    ],
  },
  // Room 2: Hangar Pad (east)
  {
    name: 'Hangar Pad',
    build: 'plane',
    at: [22, -7],
    tiles: [
      { kind: 'runway', x: 16, z: -10, w: 14, d: 7 },
      { kind: 'walk', x: 10, z: -4, w: 6, d: 2 },
    ],
    spots: [
      [16, -15, 'draft', 'S'],
      [25, -16, 'sort', 'W'],
      [31, -11, 'press', 'W'],
      [30, -3, 'desk', 'W'],
      [20, -1, 'hammer', 'S'],
      [16, 6, 'desk', 'E'],
      [25, 7, 'sort', 'W'],
      [34, 3, 'hammer', 'W'],
      [37, -5, 'desk', 'W'],
      [12, -19, 'brew', 'S'],
    ],
  },
  // Room 3: Archway Plaza (north center)
  {
    name: 'Archway Plaza',
    build: 'arch',
    at: [0, -16],
    extras: [{ kind: 'lamp', x: -7, z: -16 }, { kind: 'lamp', x: 7, z: -16 }],
    tiles: [
      { kind: 'plaza', x: -8, z: -22, w: 16, d: 10 },
      { kind: 'walk', x: -1, z: -12, w: 2, d: 10 },
    ],
    spots: [
      [-11, -19, 'hammer', 'E'],
      [0, -24, 'sort', 'S'],
      [9, -20, 'desk', 'W'],
      [-5, -13, 'draft', 'E'],
      [-18, -19, 'sort', 'E'],
      [-19, -27, 'hammer', 'E'],
      [-11, -30, 'desk', 'S'],
      [-3, -33, 'brew', 'S'],
      [5, -31, 'press', 'W'],
      [14, -27, 'hammer', 'W'],
    ],
  },
  // Room 4: Storage Depot (south-east)
  {
    name: 'Storage Depot',
    build: 'rack',
    at: [18, 16],
    tiles: [
      { kind: 'deck', x: 12, z: 12, w: 12, d: 10 },
      { kind: 'walk', x: 10, z: 4, w: 2, d: 12 },
    ],
    spots: [
      [12, 13, 'hammer', 'E'],
      [23, 14, 'sort', 'W'],
      [28, 18, 'desk', 'W'],
      [23, 23, 'press', 'W'],
      [14, 24, 'sort', 'E'],
      [7, 21, 'hammer', 'E'],
      [0, 17, 'draft', 'S'],
      [1, 27, 'desk', 'E'],
      [10, 31, 'brew', 'S'],
      [21, 30, 'hammer', 'W'],
    ],
  },
  // Room 5: Loading Dock (south-west)
  {
    name: 'Loading Dock',
    build: 'cart',
    at: [-18, 19],
    tiles: [
      { kind: 'deck', x: -24, z: 15, w: 12, d: 9 },
      { kind: 'hazard', x: -24, z: 23, w: 12, d: 1 },
      { kind: 'walk', x: -12, z: 18, w: 12, d: 2 },
    ],
    spots: [
      [-23, 16, 'sort', 'E'],
      [-14, 17, 'press', 'W'],
      [-9, 23, 'hammer', 'W'],
      [-15, 27, 'desk', 'S'],
      [-24, 25, 'hammer', 'E'],
      [-31, 18, 'desk', 'E'],
      [-35, 25, 'sort', 'E'],
      [-29, 32, 'hammer', 'E'],
      [-20, 34, 'desk', 'S'],
      [-8, 32, 'brew', 'S'],
    ],
  },
  // Room 6: West Parts Warehouse
  {
    name: 'Parts Warehouse',
    build: 'rack',
    at: [-36, -18],
    tiles: [
      { kind: 'deck', x: -42, z: -22, w: 12, d: 9 },
      { kind: 'walk', x: -30, z: -18, w: 12, d: 2 },
    ],
    spots: [
      [-43, -20, 'sort', 'E'],
      [-31, -23, 'press', 'W'],
      [-25, -17, 'hammer', 'W'],
      [-30, -13, 'desk', 'S'],
      [-41, -11, 'hammer', 'E'],
      [-48, -14, 'draft', 'E'],
      [-49, -23, 'desk', 'E'],
      [-40, -29, 'sort', 'S'],
      [-28, -32, 'brew', 'S'],
      [-21, -25, 'hammer', 'W'],
    ],
  },
  // Room 7: North-East Dispatch
  {
    name: 'Dispatch Bay',
    build: 'crates',
    at: [32, -25],
    tiles: [
      { kind: 'deck', x: 26, z: -29, w: 12, d: 9 },
      { kind: 'hazard', x: 26, z: -21, w: 12, d: 1 },
    ],
    spots: [
      [25, -24, 'sort', 'E'],
      [21, -30, 'hammer', 'E'],
      [30, -32, 'desk', 'S'],
      [38, -28, 'hammer', 'W'],
      [41, -21, 'desk', 'W'],
      [34, -18, 'press', 'W'],
      [47, -15, 'sort', 'W'],
      [48, -27, 'hammer', 'W'],
      [35, -37, 'draft', 'S'],
      [18, -21, 'sort', 'E'],
    ],
  },
  // Room 8: West Breakyard & Coffee Kiosk
  {
    name: 'Coffee Breakyard',
    build: 'kiosk',
    at: [-42, 8],
    extras: [{ kind: 'lamp', x: -37, z: 6 }],
    tiles: [
      { kind: 'cafe', x: -46, z: 5, w: 10, d: 8 },
      { kind: 'walk', x: -36, z: 8, w: 10, d: 2 },
    ],
    spots: [
      [-37, 2, 'hammer', 'W'],
      [-44, -2, 'desk', 'S'],
      [-51, -6, 'brew', 'S'],
      [-53, 3, 'sort', 'E'],
      [-50, 12, 'hammer', 'E'],
      [-43, 16, 'sort', 'S'],
      [-35, 14, 'press', 'W'],
      [-40, 22, 'desk', 'W'],
      [-47, 27, 'sort', 'E'],
      [-47, 34, 'draft', 'S'],
    ],
  },
  // Room 9: East Rover Annex
  {
    name: 'Rover Annex',
    build: 'rover',
    at: [43, 14],
    tiles: [
      { kind: 'runway', x: 37, z: 10, w: 12, d: 8 },
      { kind: 'walk', x: 24, z: 14, w: 13, d: 2 },
    ],
    spots: [
      [37, 11, 'hammer', 'E'],
      [44, 4, 'desk', 'S'],
      [50, -1, 'sort', 'W'],
      [54, 9, 'press', 'W'],
      [51, 18, 'hammer', 'W'],
      [43, 24, 'desk', 'S'],
      [35, 20, 'sort', 'E'],
      [31, 27, 'hammer', 'E'],
      [36, 35, 'brew', 'S'],
      [49, 32, 'sort', 'W'],
      [52, -9, 'hammer', 'W'],
      [57, -18, 'desk', 'W'],
    ],
  },
];

const places = groups.flatMap((group, room) => group.spots.map(([x, z, job, facing]) => ({
  x, z, room, job: jobs.indexOf(job), jobName: job, facing,
})));
// Start at the hero workbench, then the South-facing terminal, then expand outwards.
const [hammer, terminal, draft, brew, ...rest] = places;
const distance = p => Math.hypot(p.x, p.z * .83);
export const workPlaces = [hammer, terminal, draft, brew, ...rest.sort((a, b) => distance(a) - distance(b))];
export const projects = groups.map(({ name, build, at: [x, z], extras = [], tiles = [] }, room) => ({
  room, name, kind: build, x, z, extras, tiles,
}));
export const roomTiles = (activeRooms, runCount) => {
  const list = [];
  for (const proj of projects) {
    if (!activeRooms.has(proj.room)) continue;
    for (const tile of proj.tiles) {
      if (tile.minRuns && runCount < tile.minRuns) continue;
      list.push(tile);
    }
  }
  return list;
};
