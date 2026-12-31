// One sea, camera and board. Only the ground, buildings and landmarks belong
// to a particular computer. Run IDs stay exactly as Orc needs them for Open.
import { availableThemes } from '/js/fun-modes.js';
import { themeColor, worldOf } from '/js/townlet-worlds.js';
import { defineWorld } from '/vendor/townlet.js';
import { AMP } from './amp.js';
import { berth } from './worlds/amp/berths.js';
import { STEEP, TAU } from './worlds/amp/craft.js';
import { berths, drawCloud, spread } from './worlds/amp/cumulus.js';
import { rainbow } from './worlds/amp/rainbow.js';
import sky from './worlds/amp/world.js';
import { enamel } from './worlds/forge/enamel.js';
import { forge } from './worlds/forge/forge.js';

export const ownerOf = id => /^(?:merged )?@([0-9a-f]{16}|amp):/.exec(id)?.[1];
/** What stands for a state has the viewer's colour on Amp's island too, so it agrees with the label. */
const STATES = ['planning', 'working', 'reviewing', 'waiting', 'ready', 'done', 'failed', 'clearing', 'crew'];
const signs = colours => Object.fromEntries(STATES.map(name => [name, colours[name]]));

/** Leave some plots wild. Only a change of coast needs a new stage. */
export function coasts(computers = [{}], places) {
  return computers.map(({ owner, computer, appearance }) => {
    const count = places.filter(place => ownerOf(place.id) === owner).length;
    // Every berth on Amp's cloud can have a run, because its heart has a place of its own.
    return { owner, computer, appearance, room: Math.max(6, Math.ceil((count + (owner === AMP ? 0 : 1)) / 6) * 6) };
  });
}

/** A late island's plot numbers belong to its own grid. Keep them through
 * Townlet's first save and setWorld, without taking up plots on this map. */
export function waitingForIslands(world, homes) {
  return { ...world, layout(Layout) {
    const grid = world.layout?.(Layout) ?? new Layout(world.shape);
    const save = grid.save.bind(grid), restore = grid.restore.bind(grid);
    const waiting = {};
    grid.restore = plots => {
      const here = {};
      for (const [id, plot] of Object.entries(plots ?? {})) {
        if (homes.has(id)) here[id] = plot;
        else if (ownerOf(id)) waiting[id] = plot;
      }
      restore(here);
    };
    grid.save = () => ({ ...waiting, ...save() });
    return grid;
  } };
}

/** Only run world modules that are installed and enabled here. An older
 * computer, or one with a theme we don't have, borrows the page's world. */
export async function islands(coasts, here, tall, homes, deliveries) {
  const themes = availableThemes();
  const lands = await Promise.all(coasts.map(async ({ owner, computer, appearance, room }, i) => {
    const theme = themes.find(theme => theme.id === appearance?.theme);
    const land = { owner, computer, room };
    if (owner === AMP) {
      const world = defineWorld({ id: AMP, ...sky, day: { ...signs(here.day), ...sky.day }, night: { ...signs(here.night), ...sky.night } });
      return { ...land, world, prefix: `${i}:`, day: world.day, night: world.night, floats: true };
    }
    if (!theme) return { ...land, world: here, label: appearance?.theme ? 'Theme unavailable' : '', prefix: '' };
    const dark = appearance.mode === 'dark' || (appearance.mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    const plugin = window.ORC_APP_PLUGINS.plugins.find(plugin => plugin.contributes?.theme?.id === theme.id);
    const colours = plugin.look?.colours?.[dark ? 'dark' : 'light'];
    const draw = await worldOf(theme.id);
    const world = draw(name => colours?.[name] ?? themeColor(name));
    const paint = dark ? world.night : world.day;
    return { ...land, world, prefix: `${i}:`, day: paint, night: paint };
  }));

  // A named colour such as 'roof.2' must still pick from its own world's
  // list. A peer's paint stays in its own mode as the shared light changes.
  const day = { ...here.day }, night = { ...here.night };
  for (const land of lands) {
    if (!land.prefix) continue;
    for (const [key, value] of Object.entries(land.day)) day[land.prefix + key] = value;
    for (const [key, value] of Object.entries(land.night)) night[land.prefix + key] = value;
  }
  const world = {
    ...here, day, night, around: 'water', travel: { wagon: 'air', roamer: 'air' },
    surfaceLight: enamel,
    layout: Layout => map(Layout, lands, world, tall, homes, deliveries),
  };
  return world;
}

/** How high the plots of a cloud are above those of an island. */
const HEIGHT = 9;
/** Up there and as much nearer to the viewer, so on the screen everything stays where Townlet has its labels, its crew and its view. */
const ALOFT = [HEIGHT / Math.tan(STEEP) / Math.SQRT2, HEIGHT, HEIGHT / Math.tan(STEEP) / Math.SQRT2];
/** The outline of a plot without a shore: a speck too far away for the sea to know. */
const NOWHERE = [[1e4, 1e4], [1e4 + 1, 1e4], [1e4, 1e4 + 1]];

// Across the screen and towards the camera, in Townlet's ground coordinates.
const spot = (across, near) => ({ x: (across + near) / Math.SQRT2, z: (near - across) / Math.SQRT2 });
const across = ({ x, z }) => (x - z) / Math.SQRT2;
const near = ({ x, z }) => (x + z) / Math.SQRT2;

/** Keep the quay at the origin. Leave a clear lane to each coast, even
 * when a fifth machine joins or a busy computer grows another ring. */
function positions(islands, tall) {
  const count = islands.length;
  const sizes = islands.map(({ cells, reach }) => reach || [across, near].map(way => Math.max(...cells.map(cell => Math.abs(way(cell)))) + 6));
  const wide = Math.max(...sizes.map(size => size[0])), deep = Math.max(...sizes.map(size => size[1]));
  return sizes.map(([w, d], i) => {
    const side = i % 2 ? 1 : -1;
    if (count === 1) return tall ? [-5, -d - 33] : [-w - 21, -5];
    if (tall && count <= 4) {
      const row = i - Math.ceil(count / 2);
      // Stagger the shores either side of the bridge to the far one. Keep
      // the first name clear of the picker, and the next one above Sheila.
      const front = row < 0 ? -deep - 40 + (row + 1) * (2 * deep + 9) : deep + 24 + row * (2 * deep + 9);
      return [-side * 21, front];
    }
    if (count === 2) return [side * (w + 19), side * 5];
    if (count === 3 && i === 2) return [0, d + 32];
    if (count <= 4) return [side * (w + 20), (i < 2 ? -1 : 1) * (d + 12)];
    const angle = (i + .5) * TAU / count - Math.PI;
    const chord = Math.sin(Math.PI / count);
    return [Math.cos(angle) * (wide + 4) / chord, Math.sin(angle) * (deep + 6) / chord];
  });
}

function map(Layout, lands, world, tall, homes, deliveries) {
  const islands = lands.map(land => {
    const grid = new Layout(land.world.shape);
    // The plots of a cloud lie in rows of their own. Its grid only remembers who has which.
    const cells = land.floats ? berths(land.room).map(({ across, near }, i) => ({ ...grid.cell(i), ...spot(across, near) }))
      : Array.from({ length: land.room + 1 }, (_, i) => grid.cell(i)).filter(Boolean);
    return { ...land, grid, cells, reach: land.floats && spread(berths(land.room)) };
  });
  const solo = islands.length === 1 && !islands[0].computer;
  const titles = new Map();
  /** Spots that have to stay in the picture although nobody lives there. */
  const room = [spot(-7, 0), spot(7, 0), spot(0, -30), spot(0, 8)];
  const bridges = new Map();
  const land = [];
  const middles = positions(islands, tall);
  for (const [i, island] of islands.entries()) {
    const [side, front] = middles[i];
    const middle = spot(side, front);
    const { cells, grid, computer, label, reach, world: { around, travel } } = island;
    island.title = `island:${reach ? AMP : i}`;
    titles.set(island.title, {
      name: computer, state: label ?? '',
      // Behind a cloud it stands between the highest tower and the moon.
      ...spot(side - (reach ? 2.4 : 0), front + (reach ? -reach[1] - 10 - island.room / 6 : Math.min(...cells.map(near)) - 13)),
    });
    // The view strolls, and the edge of a cloud should not leave it.
    if (reach) room.push(spot(side - reach[0] - 3, front), spot(side + reach[0] + 3, front), spot(side, front + reach[1]));
    if (tall && i === islands.length - 1) room.push(spot(side, front + Math.max(...cells.map(near)) + 18));
    // Keep the plot numbers we remember local to a computer. Only the stage
    // needs a single sequence, with a separate plot zero on every island.
    island.start = land.length;
    // Streets fill the strip between two plots, so there the sea starts behind them.
    const shore = around !== 'water' && travel.roamer === 'road' ? 1.1 : 1;
    const outline = grid.shape.outline.map(([x, z]) => [x * shore, z * shore]);
    island.plots = cells.map(cell => ({
      ...cell, island, local: cell.index, index: island.start + cell.index,
      outline: island.floats ? NOWHERE : outline,
      x: cell.x + middle.x, z: cell.z + middle.z,
    }));
    land.push(...island.plots);
    if (!island.floats) for (const cell of cells.slice(1)) bridges.set(island.start + cell.index, island.plots[grid.towardsMiddle(cell).index]);
  }

  // The forge is scenery, never a plot to reserve or a second Old Town.
  const outline = Array.from({ length: 24 }, (_, i) => [8.8 * Math.cos(TAU * i / 24), 8.8 * Math.sin(TAU * i / 24)]);
  const hub = { x: 0, z: 0, index: land.length, outline, crossings: [], climbs: [] };
  land.push(hub);
  const distance = plot => Math.hypot(plot.x, plot.z);
  const roads = islands.map(land => {
    const plot = land.plots.reduce((closest, next) => distance(next) < distance(closest) ? next : closest);
    (land.floats ? hub.climbs : hub.crossings).push(plot);
    const [dx, dy, dz] = land.floats ? ALOFT : [0, 0, 0];
    return { land, angle: Math.atan2(plot.x, plot.z), sign: plot.x > plot.z ? 1 : -1, x: plot.x + dx, y: dy + 2.6, z: plot.z + dz };
  });
  const home = id => islands.find(island => island.owner === ownerOf(id));
  for (const island of islands) {
    const { x, z } = land[island.start];
    // Townlet's storm stands on the sea, inside a cloud. Without a reach there
    // is only its sign, and the wrecks up there have storms of their own.
    island.part = { id: island.title, x, z, reach: island.floats ? 0 : Math.max(...island.cells.map(cell => Math.hypot(cell.x, cell.z))) + 6 };
  }
  const onMap = (island, index) => island?.plots[index]?.index;
  // Leave the camera room to drift without cutting off the outermost corners.
  const sides = land.map(across);
  const used = [...land, ...room, ...titles.values(), spot(Math.min(...sides) - 4, 0), spot(Math.max(...sides) + 4, 0)];
  return {
    shape: islands[0].grid.shape, titles: solo ? undefined : titles, centers: islands.map(island => island.start),
    used, land: () => land, bridges: () => bridges,
    partOf: solo ? undefined : id => home(id)?.part,
    frontOf: cell => cell.island.grid.frontOf(cell),
    take(id) {
      // setWorld first replays the old list, including runs that have left.
      if (!homes.has(id)) return;
      const island = home(id);
      const index = island?.grid.take(id);
      // Several runs can arrive while the clearing crew is still on the
      // old plots. Rebuild on the next look rather than lose an arrival.
      if (index !== undefined && index >= island.plots.length) world.crowded = true;
      return onMap(island, index);
    },
    plotOf(id) {
      const island = home(id);
      return onMap(island, island?.grid.plotOf(id));
    },
    release: id => home(id)?.grid.release(id),
    save: () => Object.assign({}, ...islands.map(({ grid }) => grid.save())),
    restore(plots) {
      for (const island of islands) {
        const own = Object.entries(plots ?? {}).filter(([id, index]) => homes.has(id) && home(id) === island && index < island.plots.length);
        island.grid.restore(Object.fromEntries(own));
        // setWorld replays only the previous list before it forgets unclaimed
        // plots. We already know who is coming with the new list.
        for (const [id] of own) island.grid.take(id);
      }
    },
    forget: () => islands.forEach(({ grid }) => grid.forget()),
    architect(Architect, palette) {
      const shared = new Architect(world, palette);
      for (const island of islands) {
        const { prefix } = island;
        island.builder = new Architect(island.world, {
          slot: (name, choose) => palette.slot(name.startsWith('#') ? name : prefix + name, (_, count) => choose(name, count)),
        });
        if (island.floats) {
          const draw = island.builder.draw.bind(island.builder);
          island.builder.draw = (name, info, { place: { at = [0, 0, 0], ...place } = {}, ...where } = {}) => (
            draw(name, info, { ...where, place: { ...place, at: at.map((v, axis) => v + ALOFT[axis]) } }));
        }
      }
      shared.plot = (cell, what) => {
        if (cell === hub) {
          const drawing = shared.sketch(kit => {
            forge(kit, roads, deliveries);
            for (const to of hub.crossings) crossing(kit, to.x, to.z);
          });
          for (const to of hub.climbs) {
            const [x, z] = [to.x + ALOFT[0], to.z + ALOFT[2]];
            const start = 9.2 / distance(to), end = 1 - 8.4 / Math.hypot(x, z);
            const way = to.island.builder.sketch(kit => rainbow(kit, [to.x * start, 0, to.z * start], [x * end, HEIGHT - .8, z * end]));
            for (const part of ['pieces', 'lamps', 'movers']) drawing[part].push(...way[part]);
          }
          // The far ends stay in view even when the quay is off screen.
          drawing.reach = Math.max(...roads.map(road => Math.hypot(road.x, road.y, road.z)));
          return drawing;
        }
        const { island, local } = cell;
        if (!local) {
          const keepsakes = what.keepsakes.filter(({ id }) => home(id) === island);
          what = { ...what, keepsakes, done: keepsakes.length };
        }
        const drawing = island.builder.plot({ ...cell, index: local }, what);
        if (island.floats) {
          const more = local ? what.place && island.builder.sketch(kit => kit.group({ at: ALOFT }, () => berth(kit, { ...what.place, busy: what.place.crew.some(({ awake }) => awake) })))
            : island.builder.sketch(kit => kit.group({ at: ALOFT }, () => drawCloud(kit, berths(island.room), HEIGHT)));
          if (more) for (const part of ['pieces', 'lamps', 'movers']) drawing[part].push(...more[part]);
          drawing.reach = local ? 30 : 60;
        }
        return drawing;
      };
      return shared;
    },
  };
}

/** A timber deck, two pairs of piers and a sagging string of lights. */
function crossing(kit, x, z) {
  const distance = Math.hypot(x, z), length = distance - 12.5;
  kit.group({ at: [4.5 * x / distance, 0, 4.5 * z / distance], turn: Math.atan2(x, z) }, bridge => {
    bridge.box('beam', [2.1, 0.48, length], [0, -0.55, 4 + length / 2]);
    const planks = Math.ceil(length / 0.65);
    for (let i = 0; i < planks; i++) {
      bridge.box('wood', [2.25, 0.19, length / planks - 0.04], [0, -0.08, 4 + (i + 0.5) * length / planks], { shade: i % 2 ? 1 : 1.12 });
    }
    for (const side of [-1, 1]) {
      const at = t => [side, 1 + 8 * (t - 0.5) ** 2, 5 + t * (length - 2)];
      for (const t of [0, 1]) {
        const top = at(t);
        bridge.bar('beam', [side, -1.25, top[2]], top, 0.4);
        if (length > 60 && t === 0) {
          bridge.box('light', [.34, .34, .34], top, { glow: .49 });
          continue;
        }
        bridge.box('light', [0.55, 0.55, 0.55], top, { glow: true });
        bridge.light('light', 3, top, { halo: 1.6 });
      }
      for (let i = 1; i <= 10; i++) {
        const end = at(i / 10);
        bridge.bar('beam', at((i - 1) / 10), end, 0.12);
        if (i % 2) {
          bridge.box('light', [0.3, 0.3, 0.3], end, { glow: true });
          bridge.light('light', 2.8, end, { halo: 0.65, strength: 0.65 });
        }
      }
    }
  });
}
