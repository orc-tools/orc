import { FRONT as turn, TAU as tau, clamp, ease, line, spot as ring, star, wires } from '../amp/craft.js';
import { keeper } from './apron.js';
import { model, stream, souvenirs } from './cargo.js';
import { react } from './sheila.js';

const gold = '#ffc14b',
  amber = '#f68627',
  pearl = '#fff3b6';
const FLIGHT = 5.4,
  CELEBRATE = 1.55;
const pot = ring(turn, 2.55, 5.55);

/** One clock for the parcel, the expression and the splash. The queue belongs
 * to this window, not the renderer: resizing an island doesn't replay a merge. */
export function forge(kit, roads, deliveries) {
  for (const road of roads) {
    const id = road.land.world.id;
    road.theme = Object.hasOwn(souvenirs, id) ? id : 'fallback';
  }
  const trip = { roads, themes: new Set(roads.map((road) => road.theme)) };
  // Townlet visits movers in drawing order. Advance the clock before the
  // parts that read it, even while the camera is looking at another plot.
  kit.moving(
    {},
    () => {},
    (_, now) => {
      trip.time = now;
      let job = deliveries[0];
      if (job && now >= job.arrival + CELEBRATE) {
        deliveries.shift();
        job = deliveries[0];
      }
      if (job) {
        job.arrival ??= now + FLIGHT;
        const road = roads.find((r) => r.land.owner === job.owner);
        if (road) {
          job.gift = souvenirs[road.theme][0];
          job.from = road.land.computer;
          job.arrived = now >= job.arrival;
          trip.road = road;
          react(trip, now - job.arrival, road.theme, road.sign);
          return;
        }
        deliveries.shift();
      }
      if (!trip.idle || trip.road) {
        trip.idle = true;
        trip.road = null;
        react(trip, -4, '', 0);
      }
      trip.blink = Math.max(0, 1 - Math.abs((now % 4.73) - 3.82) / 0.115);
    },
  );
  for (const road of roads) flight(kit, road, trip);
  splash(kit, trip);
  hearth(kit, trip);
  for (const [i, mover] of kit.drawing.movers.entries()) {
    mover.key = `forge:${i}`;
    mover.phase = 0;
  }
}

// Each miniature rises from the end of its own bridge. Pause beside the
// lantern, then swing across the rim and shrink below the surface.
function flight(kit, road, trip) {
  const { theme, x, y, z, sign } = road;
  const beat = { s: 0, sign };
  const gx = 0.2 + 5.72 * sign,
    gz = 0.2 - 5.72 * sign;
  kit.moving(
    {},
    (k) => model(k, theme, beat),
    (cargo) => {
      cargo.visible = trip.road === road && trip.phase < 0;
      if (!cargo.visible) return;
      const s = (beat.s = trip.phase + FLIGHT);
      const fly = ease(0, 4.03, s),
        dive = clamp(1 + trip.phase / 1.18),
        drop = ease(0, 1, dive);
      const wave = Math.sin(Math.PI * fly),
        arch = Math.sin(Math.PI * dive);
      const bounce =
        theme === 'bricks'
          ? 0.99 * Math.abs(Math.sin(s * 4.1))
          : theme === 'alpenglow'
            ? 0.111 * Math.sin(s * 12)
            : theme === 'jellyfish'
              ? 0.66 * Math.sin(s * 5 - 1.2)
              : 0.37 * Math.sin(s * 4);
      const peak = theme === 'amp' ? 6.3 : theme === 'alpenglow' ? 1.97 : 3.9;
      beat.x = (x + (gx - x) * fly + wave * sign * 1.03) * (1 - drop) + pot[0] * drop + arch * 1.13;
      beat.z = (z + (gz - z) * fly - wave * sign * 1.03) * (1 - drop) + pot[2] * drop + arch * 1.13;
      beat.y = (y + (11.56 - y) * fly + peak * wave + bounce) * (1 - dive * dive) + 5.27 * dive * dive + arch * 0.41;
      cargo.position.set(beat.x, beat.y, beat.z);
      const rock = theme === 'alpenglow' ? -0.066 * sign : theme === 'bricks' ? 0.325 * sign : 0;
      const flip = theme === 'headliner' || theme === 'amp' || theme === 'fallback' ? s * sign * 1.44 : 0;
      const spin = theme === 'bricks' || theme === 'dino' || theme === 'hotel' ? tau * ease(0.45, 3.18, s) : 0;
      cargo.rotation.set(
        souvenirs[theme][3] + 0.096 * Math.sin(s * 3.46) + 0.5 * drop,
        turn + 0.273 * sign + spin + 0.17 * Math.sin(s * 2.11),
        rock + flip + 0.123 * Math.sin(s * 2.66) + sign * 0.56 * drop,
        'YXZ',
      );
      cargo.scale.setScalar(ease(0, 0.44, s) * (1.51 + 0.15 * wave - 0.47 * drop) * ease(1, 0.59, dive));
    },
  );
  kit.moving(
    {},
    (k) => stream(k, theme),
    (trail) => {
      const s = beat.s;
      trail.visible = trip.road === road && trip.phase < 0 && s < 4.71 && s > 0.04;
      if (!trail.visible) return;
      trail.position.set(beat.x, beat.y, beat.z);
      trail.rotation.set(-0.149, Math.atan2(gx - x, gz - z), 0.07 * Math.sin(5 * s), 'YXZ');
      trail.scale.setScalar(1.24 * ease(0, 1.2, s) * ease(4.71, 3.49, s));
    },
  );
}

function splash(kit, trip) {
  for (let n = 0; n < 2; n++)
    kit.moving(
      {},
      (spray) => {
        for (let j = 0; j < 13; j++) {
          const size = 0.12 + 0.14 * (j % 3);
          spray.ball(j % 3 ? gold : pearl, [0.65 * size, size, 0.69 * size], ring((j * tau) / 13 + n, 0.8 + (j % 5) * 0.84, 1.1 * Math.sin(j * 4)), {
            detail: 0,
            glow: 1,
          });
        }
        if (!n) spray.ring(pearl, [2.4, 0.13], [0, -1, 0], { sides: 18, glow: 1 });
      },
      (burst) => {
        const s = (trip.phase - 0.17 * n) / 1.02;
        burst.visible = s >= 0 && s < 1;
        if (!burst.visible) return;
        burst.position.set(pot[0], pot[1] + Math.sin(Math.PI * s) * (n ? 3.3 : 2.4), pot[2]);
        burst.scale.setScalar((0.22 + 1.16 * Math.sin(s * Math.PI * 0.65)) * ease(1, 0.63, s));
        burst.rotation.y = s * 0.52;
      },
    );
}

// The hub is a lamp-lit timber quay set on a tiny rocky outcrop. Its brass
// rim, the hanging lamps and the pot all use the same six-sided honey cell.
function hearth(k, trip) {
  const bronze = '#af5d31',
    dark = '#392438',
    timber = '#835039',
    moss = '#629940';
  k.post('#384057', [8.4, 1.95, 8.8], [0, -1.8, 0], { sides: 24 });
  k.post('#596e3d', [8.8, 0.55, 8.6], [0, -0.28, 0], { sides: 24 });
  k.post(dark, [7.6, 0.74], [0, -0.12, 0], { sides: 18 });
  k.post(bronze, [7.66, 0.19], [0, 0.45, 0], { sides: 18, glow: 0.1 });
  k.post(timber, [7.35, 0.34], [0, 0.58, 0], { sides: 18 });
  k.ring(gold, [7.18, 0.09], [0, 0.94, 0], { sides: 18, glow: 0.55 });
  for (let i = 0; i < 36; i++) {
    const a = (tau * i) / 36,
      n = k.random(0.7, 1.3),
      at = ring(a, 8.34, -0.45);
    if (trip.roads.some((r) => Math.cos(a - r.angle) > 0.95)) continue;
    k.ball(i % 2 ? '#4c4a65' : '#737283', [1.2 * n, 0.98 * n, 1.27 * n], at, { turn: a, detail: 0 });
    k.ball(i % 2 ? moss : '#80b647', [1.24 * n, 0.6 * n, 1.28 * n], ring(a, 8.08, 0.06), { turn: a, detail: 0, glow: 0.12 });
    if (i % 2)
      for (let j = -1; j < 2; j++) {
        const b = a + 0.065 * j,
          h = 0.65 + k.random(0, 0.65);
        k.bar(moss, ring(b, 8.33, 0.2), ring(b, 8.58, h), 0.08);
        k.ball(j ? pearl : '#ff8748', j ? 0.13 : 0.21, ring(b, 8.58, h), { glow: 0.65, detail: 0 });
      }
  }
  for (const { angle } of trip.roads)
    k.group({ turn: angle }, () => {
      k.box(dark, [2.68, 0.47, 2.9], [0, 0, 8]);
      for (let i = 0; i < 5; i++) k.box(timber, [2.78, 0.25, 0.46], [0, 0.5 - i * 0.16, 7 + i * 0.46], { shade: 1 + 0.13 * (i % 2) });
    });
  k.group({ turn }, () => {
    for (let i = -8; i <= 8; i++) k.box('#57323a', [2 * Math.sqrt(7 ** 2 - (i * 0.8) ** 2), 0.022, 0.052], [0, 0.92, 0.8 * i]);
    for (const sign of [-1, 1]) {
      k.bar(dark, [sign * 6, 0.85, -0.8], [sign * 6, 6.4, -0.8], 0.44, { sides: 7 });
      for (const y of [1.2, 4.9, 5.96]) k.post(gold, [0.29, 0.22], [sign * 6, y, -0.8], { sides: 8, glow: 0.3 });
      k.bar(bronze, [sign * 6, 4.8, -0.8], [sign * 7, 5.7, -0.8], 0.19);
      k.bar(dark, [sign * 5.5, 5.72, -0.8], [sign * 7.7, 5.72, -0.8], 0.23);
      k.bar(gold, [sign * 7.42, 5.7, -0.8], [sign * 7.42, 5, -0.8], 0.08);
      k.post(amber, [0.54, 1.25], [sign * 7.42, 3.85, -0.8], { sides: 6, glow: 0.9 });
      k.post(pearl, [0.56, 0.84], [sign * 7.42, 4.05, -0.8], { sides: 6, glow: 1 });
      k.cone(bronze, [0.81, 0.55], [sign * 7.42, 4.98, -0.8], { sides: 6 });
      k.post(bronze, [0.64, 0.22], [sign * 7.42, 3.74, -0.8], { sides: 6 });
      k.light(gold, 5.6, [sign * 7.42, 4.38, -0.8], { halo: 2.5, strength: 0.86, flicker: 0.07 });
      // Barrels of honey by the quayside.
      for (const [x, z, s] of [
        [4.9, 1.3, 0.92],
        [4.22, 3.26, 0.69],
      ])
        k.group({ at: [x * sign, 0.95, z], scale: s }, () => {
          k.spun(
            '#ad633e',
            [
              [0.82, 0],
              [0.96, 0.94],
              [0.82, 1.8],
              [0, 1.8],
            ],
            [0, 0, 0],
            { sides: 10 },
          );
          for (const y of [0.28, 1.45]) k.post(dark, [0.94, 0.18], [0, y, 0], { sides: 10 });
          k.post(gold, [0.68, 0.06], [0, 1.8, 0], { sides: 10, glow: 0.75 });
          k.ring(bronze, [0.79, 0.1], [0, 1.83, 0], { sides: 10 });
        });
    }
    keeper(k, trip);
    k.group({ at: [0, 1, 2.55] }, () => {
      for (let i = 0; i < 6; i++) k.bar('#5b3433', ring((i * tau) / 6, 3.4, 0.29), ring((i * tau) / 6 + 2.75, 1.45, 1.06), 0.69, { sides: 6 });
      k.ball('#ff7825', [2.41, 0.71, 2.41], [0, 0.76, 0], { glow: 0.97 });
      k.light('#ff6638', 6.1, [0, 1, 2.3], { day: 0.24, flicker: 0.24, halo: 2.9 });
      const first = k.drawing.pieces.length;
      k.spun(
        '#303452',
        [
          [1.49, 0.8],
          [2.96, 1.38],
          [3.53, 2.34],
          [3.56, 3.42],
          [3.12, 4.15],
          [3.18, 4.49],
          [0, 4.49],
        ],
        [0, 0, 0],
        { sides: 28 },
      );
      k.post('#a75429', [3.62, 0.51], [0, 3.94, 0], { sides: 32 });
      for (const [r, y, b] of [
        [3.5, 4.5, 0.155],
        [3.61, 3.96, 0.105],
        [3.45, 2.15, 0.117],
      ])
        k.ring('#e59137', [r, b], [0, y, 0], { sides: 32 });
      for (let j = 0; j < 20; j++) k.ball('#ffd375', 0.134, ring((j * tau) / 20, 3.6, 4.22), { smooth: true });
      for (const s of [-1, 1]) k.ring(bronze, [0.83, 0.214], [s * 3.71, 3.35, 0], { tilt: 0.43, lean: 0.16 * s, sides: 14 });
      k.post('#b97432', [0.833, 0.41], [0, 2.91, 3.34], { sides: 6, tilt: Math.PI / 2 });
      k.mesh(gold, star(4, 0.66, 0.32, 0.24), [0, 2.96, 3.79], { glow: 0.64 });
      for (const p of k.drawing.pieces.slice(first)) p.surface = 7;
      k.post('#ff661e', [3.37, 0.065], [0, 4.51, 0], { sides: 36, glow: 0.87 });
      k.post('#ff9824', [2.94, 0.05], [0, 4.58, 0], { sides: 32, glow: 0.82 });
      k.moving(
        { at: [0, 4.642, 0] },
        (v) => {
          for (const n of [0, 1])
            v.mesh(
              '#ffe674',
              wires([line(36, (u) => ring(u * 5.6 + n * Math.PI, 0.11 + u * 2.94))], (t) => 0.25 * Math.sin(Math.PI * t), 5),
              [0, 0, 0],
              { glow: 0.87 },
            );
        },
        (v) => {
          v.rotation.y = -trip.time * 1.35;
        },
      );
      k.light('#ff9c2b', 7, [0, 4.95, 0], { strength: 0.46, halo: 3.8, flicker: 0.07, day: 0.26 });
      for (let j = 0; j < 7; j++)
        k.smoke(j % 2 ? gold : pearl, ring(j * 2.4, 2.2, 4.59), { count: 3, size: 0.142, height: 1.4 + j * 0.25, speed: 0.44, glow: 1 });
    });
    k.light('#ffdfa4', 6.5, [0, 9.7, -1.3], { strength: 0.72, day: 0.24 });
  });
}
