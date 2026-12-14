// Where the Factory floor puts each agent, and what changed between two
// snapshots of a run's crew. Nothing here touches the DOM, so node tests it
// directly (tests/test-factory-layout.js).

// The floor is drawn flat and tipped back a little: a spot `d` deep on the
// ground shows `d * TILT` down the screen, so a round platform shows as an
// ellipse with a short side below it. Units are CSS pixels at the floor's own
// scale, with y down the screen. The hall stands at the origin and the
// stations stand in rings round it, the sides and the front first, so a small
// crew stays close to the hall and the back fills last.
export const TILT = 0.5;
const RINGS = [
  [350, [168, 12, 122, 58, 322]],
  [580, [140, 40, 100, 80, 190, 350, 228]],
  [810, [160, 20, 113, 67, 90, 200, 340]],
  [1060, [130, 50, 175, 5, 250]],
];
const SLOTS = RINGS.flatMap(([radius, angles], ring) => angles.map(degrees => {
  const angle = degrees * Math.PI / 180;
  const x = Math.round(Math.cos(angle) * radius);
  return { x, y: Math.round(Math.sin(angle) * radius * TILT), ring, side: x < 0 ? -1 : 1 };
}));
export const CAPACITY = SLOTS.length;
// Where station `slot` stands: `x` and `y` on the tipped floor, which `ring`
// round the hall it is on, and which `side` of it.
export const slotPosition = slot => ({ ...SLOTS[slot] });

// An evals judge's candidates stand round its hall as islands: each
// candidate's own town, hall and stations, drawn at ISLAND_SCALE. They stand
// on a ring of their own past the judge's first ring of stations, the first
// behind on the right and the rest spaced evenly round, so three show as the
// mockup has them: two behind and one in front. A judge with a crew of its
// own pushes them further out, clear of its stations. An island shows at
// most ISLAND_STATIONS stations, on its own first ring.
export const ISLAND_SCALE = 0.5;
export const ISLAND_STATIONS = 5;
const ISLAND_RADIUS = 600;
const ISLAND_RADIUS_CROWDED = 900;
export function islandSpots(count, { crowded = false } = {}) {
  const radius = crowded ? ISLAND_RADIUS_CROWDED : ISLAND_RADIUS;
  return Array.from({ length: Math.max(0, count) }, (_, index) => {
    const angle = (-90 + 360 * (index + 0.5) / count) * Math.PI / 180;
    return { x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius * TILT) };
  });
}

// The advisor reads on its own platform beside the hall, behind it on the left.
export const ADVISOR = { x: -205, y: -96 };
// The platforms' sizes on the floor, as the ellipses their tops show.
export const HALL_RIM = { rx: 92, ry: 44 };
export const STATION_RIM = { rx: 34, ry: 18 };
// The main agent's pile stands behind the hall on the right, between the
// paths to the second station and the fifth, where no path of the first ten
// stations or the advisor's crosses it. Its ground reaches PILE_GROUND either
// way from its spot, and whatever stands on it, a stack in rows of 8 down to
// 4 pieces 11 across, reaches `pileReach(rise)` either way `rise` above it,
// up to PILE_HEIGHT.
export const PILE_GROUND = { rx: 52, ry: 18 };
export const PILE_HEIGHT = 52;
export const PILE_CLEAR = 10;
export const pileReach = rise => (rise > PILE_HEIGHT ? 0 : rise <= 0 ? PILE_GROUND.rx : 49.5 - 22 * rise / PILE_HEIGHT);
export const pileSpot = (hall = HALL_RIM) => ({ x: hall.rx + 112, y: -22 });

export const LIVE = new Set(['queued', 'running']);
export const FINISHED = new Set(['done', 'failed', 'stopped']);
// Closed for good with nothing left to collect: these stations are
// decommissioned and stand empty on the floor. A failed one stays lit to be
// seen, and a `ready` one still holds the result its parent has not taken.
export const CLOSED = new Set(['done', 'stopped']);

// How weathered a station decommissioned `minutes` ago looks, from 0 as it
// closes to 1 a day on: quick at first, then slower.
export function weathering(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.min(1, Math.log1p(minutes / 2) / Math.log1p(720));
}

// The path from the hall at `from` to the station at `to`: a gentle curve
// from under the hall's rim to under the station's, every one bowed the same
// way round, as a quadratic curve { start, control, end }. `hall` and
// `station` are the two platforms' rims ({ rx, ry }).
export function floorPath(to, { from = { x: 0, y: 0 }, hall = HALL_RIM, station = STATION_RIM } = {}) {
  // The way across the ground, untipped, sets where each rim is crossed.
  const groundX = to.x - from.x;
  const groundY = (to.y - from.y) / TILT;
  const length = Math.hypot(groundX, groundY) || 1;
  const ux = groundX / length;
  const uy = groundY / length;
  const start = { x: from.x + ux * hall.rx * 0.72, y: from.y + uy * hall.ry * 0.72 };
  const end = { x: to.x - ux * station.rx * 0.9, y: to.y - uy * station.ry * 0.9 };
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const span = Math.hypot(dx, dy) || 1;
  const bow = span * 0.13;
  const control = { x: (start.x + end.x) / 2 + dy / span * bow, y: (start.y + end.y) / 2 - dx / span * bow };
  return { start, control, end };
}

// The point `t` (0 to 1) of the way along `path`, and the angle it heads at
// in radians, clockwise from the right.
export function pathPoint({ start, control, end }, t) {
  const u = Math.max(0, Math.min(1, t));
  const v = 1 - u;
  const x = v * v * start.x + 2 * v * u * control.x + u * u * end.x;
  const y = v * v * start.y + 2 * v * u * control.y + u * u * end.y;
  const dx = 2 * v * (control.x - start.x) + 2 * u * (end.x - control.x);
  const dy = 2 * v * (control.y - start.y) + 2 * u * (end.y - control.y);
  return { x, y, angle: Math.atan2(dy, dx) };
}

// The SVG path data for `path`.
export const pathData = ({ start, control, end }) => {
  const n = value => Math.round(value * 10) / 10;
  return `M${n(start.x)} ${n(start.y)}Q${n(control.x)} ${n(control.y)} ${n(end.x)} ${n(end.y)}`;
};

// How long `path` is, near enough to time a trip along it.
export function pathLength(path) {
  let length = 0;
  let last = path.start;
  for (let step = 1; step <= 16; step += 1) {
    const point = pathPoint(path, step / 16);
    length += Math.hypot(point.x - last.x, point.y - last.y);
    last = point;
  }
  return length;
}

// The view that shows all of `box` ({ left, top, right, bottom } on the
// floor) in a pane `width` by `height`, `pad` ({ top, right, bottom, left }
// CSS pixels) kept clear at the edges: the floor point at its middle and its
// scale, held between `least` and `most`.
export function fitView(box, width, height, { pad = { top: 0, right: 0, bottom: 0, left: 0 }, least = 0.2, most = 1.4 } = {}) {
  const roomX = Math.max(1, width - pad.left - pad.right);
  const roomY = Math.max(1, height - pad.top - pad.bottom);
  const scale = Math.max(least, Math.min(most, roomX / Math.max(1, box.right - box.left), roomY / Math.max(1, box.bottom - box.top)));
  // The box's middle sits in the middle of the padded room.
  return {
    x: (box.left + box.right) / 2 - (pad.left - pad.right) / 2 / scale,
    y: (box.top + box.bottom) / 2 - (pad.top - pad.bottom) / 2 / scale,
    scale,
  };
}

// A trip to another run's town takes `TRIP_TIME` seconds.
export const TRIP_TIME = 1.6;

// Where the town being left stands, measured from the one ahead, which lies
// towards `direction` ({ x, z } on the map, of any length; east when it has
// none), `distance` floor units away.
export function tripShift(direction, distance) {
  const length = Math.hypot(Number(direction?.x) || 0, Number(direction?.z) || 0);
  const unit = length ? { x: direction.x / length, y: direction.z / length } : { x: 1, y: 0 };
  return { x: -unit.x * distance, y: -unit.y * distance };
}

// The share of a trip still ahead `elapsed` seconds in: 1 on leaving, 0 on
// arrival, and slow at both ends.
export function tripLeft(elapsed) {
  const t = Math.max(0, Math.min(1, elapsed / TRIP_TIME));
  return 1 - t * t * (3 - 2 * t);
}

// How far a trip has crossed from the departing town's mood to the arriving
// town's: stays 0 while the departing town is still in view, eases across the
// empty ground between them, and reaches 1 before the arriving town comes in.
export function tripMood(left) {
  const t = Math.max(0, Math.min(1, (0.7 - left) / 0.4));
  return t * t * (3 - 2 * t);
}

// How many blips stand for a hand-off of `bytes`: one for a line or two, six
// for anything past a few kilobytes. A hand-off of unknown size is one blip.
export function packetBlips(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return 1;
  return Math.max(1, Math.min(6, Math.ceil(Math.log2(bytes / 128 + 1))));
}

// A floor opening on `agents` (oldest first) shows the ones that closed
// before `recent` (milliseconds since the epoch) already decommissioned. It
// stands as many as there is room for beside everyone else, the newest: they
// are `stale`. The older ones are `gone` from the start rather than built and
// cleared away again.
export function openingFloor(agents, recent) {
  const closed = agents.filter(agent => CLOSED.has(agent.state) && !(agent.endedAt > recent));
  const room = Math.max(0, CAPACITY - (agents.length - closed.length));
  const cut = Math.max(0, closed.length - room);
  return {
    stale: new Set(closed.slice(cut).map(agent => agent.id)),
    gone: new Set(closed.slice(0, cut).map(agent => agent.id)),
  };
}

// Takes out of `retired` and `gone` the agents a new snapshot no longer holds
// there, and returns the ids of those working again, whose stations come back.
// An agent that made way stays gone while it is finished, failed included,
// or two finished agents would take each other's slot on every snapshot.
export function reopened(retired, gone, agents) {
  const byId = new Map(agents.map(agent => [agent.id, agent]));
  const working = [];
  for (const id of retired) {
    const agent = byId.get(id);
    if (agent && CLOSED.has(agent.state)) continue;
    retired.delete(id);
    if (agent) working.push(id);
  }
  for (const id of gone) {
    if (!FINISHED.has(byId.get(id)?.state)) gone.delete(id);
  }
  return working;
}

// `previous` maps agent id to { slot, state, order } from the last plan; it is
// empty for the first snapshot. `agents` is the new snapshot, oldest first.
// A station keeps its slot for as long as its agent is listed, decommissioned
// or not. When the floor is full the oldest decommissioned station (one in
// `retired`) makes way, or failing that the oldest finished one; when every
// station is still working the newcomer waits for a later snapshot. An agent
// in `gone` already made way and gets no station back. Events say what moved.
export function planFloor(previous, agents, gone = new Set(), retired = new Set()) {
  const floor = new Map();
  const events = [];
  const listed = new Set(agents.map(agent => agent.id));
  let order = 0;
  for (const [id, spot] of previous) {
    order = Math.max(order, spot.order + 1);
    if (listed.has(id)) floor.set(id, { ...spot });
    else events.push({ type: 'remove', id, slot: spot.slot });
  }
  const taken = new Set([...floor.values()].map(spot => spot.slot));
  let waiting = 0;
  for (const agent of agents) {
    const spot = floor.get(agent.id);
    if (spot) {
      if (spot.state !== agent.state) {
        events.push({ type: 'state', id: agent.id, slot: spot.slot, from: spot.state, to: agent.state });
        spot.state = agent.state;
      }
      continue;
    }
    if (gone.has(agent.id)) continue;
    let slot = Array.from({ length: CAPACITY }, (_, candidate) => candidate).find(candidate => !taken.has(candidate)) ?? -1;
    if (slot === -1) {
      const kept = id => (retired.has(id) ? 0 : 1);
      const oldest = [...floor].filter(([, other]) => FINISHED.has(other.state))
        .sort((a, b) => kept(a[0]) - kept(b[0]) || a[1].order - b[1].order)[0];
      if (oldest) {
        floor.delete(oldest[0]);
        events.push({ type: 'retire', id: oldest[0], slot: oldest[1].slot });
        slot = oldest[1].slot;
      }
    }
    if (slot === -1) {
      waiting += 1;
      continue;
    }
    taken.add(slot);
    floor.set(agent.id, { slot, state: agent.state, order: order++ });
    events.push({ type: 'spawn', id: agent.id, slot, state: agent.state });
  }
  return { floor, events, waiting };
}
