// Where Dino's lava can run. Each place has a source and a way down, through
// other streams, to the lava that is in the painting already.
import { clamp } from '../../ui/yeet/stage.js';
import { FURTHEST, MIDDLE } from './caldera-engine.js';
import { ACROSS, CRATER, FOOT, SEGMENTS } from './caldera-paint.wgsl.js';
import { STREAMS } from './caldera-streams.js';

// Painting pixels a second that new lava runs, and that old lava drains.
const PACE = 118, DRAIN = 70;
// The view covers this much of the painting's own width before it goes back.
const EDGE = .03;

// Every stream with its whole way down: [{stream, from, long, start}], where
// `start` is how far from the source each part of it begins.
export const PLACES = STREAMS.map(([, wide, , , points], i) => {
  const way = [];
  let total = 0;
  for (let stream = i, from = 0; stream >= 0; [stream, from] = [STREAMS[stream][2], STREAMS[stream][3]]) {
    way.push({ stream, from, long: STREAMS[stream][0] - from, start: total });
    total += STREAMS[stream][0] - from;
  }
  const [x, y] = points, slope = Math.abs(x - FOOT[0]) < 200 && y < FOOT[1] && y > CRATER[1] - 40;
  return { x, y, points, wide, way, total, slope };
});
// The volcano's own slopes run when it erupts. The rest are for runs, and the
// ones that begin at the very edge of the painting are for neither.
export const SLOPES = PLACES.map((_, i) => i).filter(i => PLACES[i].slope);
export const SPOTS = PLACES.map((_, i) => i).filter(i => !PLACES[i].slope && PLACES[i].y < 925 && PLACES[i].total > 30);

// How far back the picture has to be to show a place: 0 for the painting as it
// always was and 1 for both of its sides.
export function reachOf({ x }) {
  const zoom = ACROSS * (.5 - EDGE) / Math.abs(x - MIDDLE);
  return zoom >= 1 ? 0 : (1 - zoom) / (1 - FURTHEST);
}
// How far back a crowd takes it, so that a hundred rivers are still rivers.
export const crowd = rivers => clamp((rivers - 14) / 66);

// What a place costs, less being better: a step back, being too near another
// river, and being hidden, which `hidden(place, back)` says from 0 to 1. Long, broad
// rivers and ones near the middle are the ones to see first.
export function price(place, others, back, hidden) {
  const more = reachOf(place) - back, step = more > 0 ? .5 + more * 2.2 : 0;
  const near = others.reduce((sum, { x, y }) => sum + Math.max(0, 1 - Math.hypot(x - place.x, (y - place.y) * 1.6) / 150), 0);
  return step + near * .8 + hidden(place, back) * 1.6 - Math.min(1, place.total / 420) * .55 - Math.min(1, place.wide / 14) * .35;
}
// The place that shows best next to the ones in use when there will be `rivers`
// of them, or a shared one once they are all taken.
export function pick(used, rivers, hidden) {
  const free = SPOTS.filter(i => !used.includes(i)), others = used.map(i => PLACES[i]), back = crowd(rivers);
  if (!free.length) return SPOTS[used.length % SPOTS.length];
  const cost = new Map(free.map(i => [i, price(PLACES[i], others, back, hidden)]));
  return free.reduce((best, i) => (cost.get(i) < cost.get(best) ? i : best));
}

// Moves lava down a place's way. `flow` is {spot, reach, drained, open, heat,
// fresh}: how far the lava has got, how far it has run out again behind, whether
// it still comes, and how hot and how solid it is.
export function move(flow, dt) {
  const { total } = PLACES[flow.spot];
  if (flow.open) flow.reach = Math.min(total + 60, flow.reach + dt * PACE);
  else if (flow.reach > 0) {
    flow.drained += dt * DRAIN;
    flow.reach = Math.min(total + 60, flow.reach + dt * PACE * .5 * flow.heat);
  }
  return flow.reach < total + 60 || !flow.open;
}
export const spent = ({ spot, drained, heat }) => drained > PLACES[spot].total + 40 || heat < .01;

// Tells the picture which stretch of every stream has lava in it: for each,
// where it starts and ends, how hot it is and how solid.
export function chart(flows, data) {
  data.fill(0);
  for (let i = 0; i < SEGMENTS; i++) data[i * 4] = 1e4;
  for (const { spot, reach, drained, heat, fresh } of flows) {
    for (const { stream, from, long, start } of PLACES[spot].way) {
      if (reach <= start || drained >= start + long) continue;
      const at = (stream + 1) * 4, to = reach >= start + long ? 1e4 : from + reach - start;
      data[at] = Math.min(data[at], drained > start ? from + drained - start : from ? from - 20 : -60);
      data[at + 1] = Math.max(data[at + 1], to);
      data[at + 2] = Math.max(data[at + 2], heat);
      data[at + 3] = Math.max(data[at + 3], fresh);
    }
  }
}
