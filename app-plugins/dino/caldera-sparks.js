// Embers over Dino's lava, the plume over its volcano, and what an eruption
// throws.
import { clamp, mix, smooth } from '../../ui/yeet/stage.js';
import { cut } from './caldera-engine.js';
import { PARTS } from './caldera-streams.js';

const MOST = 900;
const between = (a, b) => a + (b - a) * Math.random();
const rising = (from, to, at) => smooth(clamp((at - from) / (to - from)));
// The volcano's plume is the one that the painted Home has: WISPS that linger,
// and every BURST_S the crater flares up, spits and sends FRESH puffs after them.
const BURST_S = 7.8, WISPS = 7, FRESH = 3;
const varied = seed => {
  const s = Math.sin(seed * 91.7 + 3.4) * 4375.735;
  return s - Math.floor(s);
};
// The painted lava that embers rise from: [across, down, how far round]. The
// crater is one more.
const HEARTHS = [[455, 640, 60], [560, 820, 60], [700, 850, 110], [1270, 905, 100], [1720, 770, 60], [1240, 930, 120], [470, 870, 40]];

export function createSparks() {
  let sparks = [], glints = [], waiting = 0;
  function add(spark) {
    if (sparks.length < MOST) sparks.push({ age: 0, vx: 0, vy: 0, fall: 0, drag: 0, turn: 0, size: 2, glow: 1, colour: [1, .5, .14], ...spark });
  }
  const self = {
    add,
    clear() { [sparks, glints] = [[], []]; },
    // One that floats up on warm air.
    ember([x, y], round = 0, strong = 1) {
      add({ kind: 'ember', x: x + between(-round, round), y: y + between(-round, round) * .3, vx: between(-5, 9), vy: between(-14, -34) * strong,
        life: between(2.6, 6), size: between(3.4, 7.5), glow: between(.5, 1), seed: Math.random() * 99 });
    },
    // A drop of lava thrown from a place.
    throw([x, y], speed, spread, { size = between(3, 7), life = between(.9, 2.4), fall = 150, trail = false } = {}) {
      const angle = -Math.PI / 2 + between(-spread, spread), pace = speed * between(.45, 1);
      add({ kind: trail ? 'bomb' : 'spark', x, y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace, life, size, fall, colour: [1, between(.38, .72), .16] });
    },
    // A puff of dust or ash; `sort` picks the painted one.
    puff([x, y], { size = 40, life = 2.4, rise = 14, sort = 0, thick = .5, grow = 1.3, aside = 8 } = {}) {
      add({ kind: 'puff', x, y, vx: between(-aside, aside), vy: -rise * between(.6, 1.2), life: life * between(.8, 1.2), size: size * between(.75, 1.2), grow, sort, thick, drag: .8, turn: between(-3, 3) });
    },
    // The plume as it is at `now`, `much` of it.
    plume(now, dt, engine, [x, y], much) {
      const t = now % BURST_S, { grown, day } = engine, flare = rising(.15, 1.85, t) * (1 - rising(2.85, 4.52, t));
      const [vent] = PARTS.vent;
      engine.add('pieces', x + 9 * grown, y + 8 * grown, vent[2] * grown, vent[3] * grown, ...cut(vent), 1, 1, 1, mix(.27, 1, flare) * much, 4, 0, 0, 0);
      if (flare > .01) engine.add('lamps', x, y - 6, 150, .75, 1, .58, .2, flare * .4 * much);
      for (let id = 0; id < WISPS + FRESH; id++) {
        const fresh = id >= WISPS, age = fresh ? clamp((t - .95 - (id - WISPS) * .32) / 3.2) : (now / 6.3 + id / WISPS) % 1;
        const size = (fresh ? mix(30, 44, varied(id)) : mix(70, 93, varied(id))) * mix(.21, 1.27, age) * grown;
        const aside = (varied(id + 1) - .5) * 13 + (fresh ? 32 : 85) * age * age + Math.sin(age * Math.PI) * (varied(id + 2) - .5) * 11;
        const up = age * (fresh ? 49 : 115 + 13 * varied(id + 3)), sheet = PARTS.puffs[(fresh ? 2 : id % 2) + (day ? 3 : 0)];
        const thick = rising(0, .12, age) * (1 - rising(.52, 1, age)) * (day ? .73 : .83) * much;
        if (thick > .004) engine.add('pieces', x + aside * grown, y + 7 - up * grown, size, size, ...cut(sheet), 1, 1, 1, thick, 4, (varied(id + 4) - .5) * .9 * age, 1, 0);
      }
      if (t > .95 && t < 2.2 && Math.random() < dt * 24 * much) self.throw([x + between(-9, 9), y + 2], 130, .35, { size: between(2.5, 6), life: between(.7, 1.3), fall: 130 });
    },
    // Moves them all and adds them to the picture. Embers rise all the time, and
    // now and then the lava spits.
    frame(dt, engine, crater) {
      const hearths = [...HEARTHS, [...crater, 26]], any = () => hearths[Math.floor(Math.random() * hearths.length)];
      waiting += dt * 8;
      for (; waiting > 1; waiting--) {
        const [x, y, round] = any();
        self.ember([x, y], round);
      }
      if (Math.random() < dt * .22) {
        const [x, y, round] = any(), at = [x + between(-round, round) * .5, y];
        for (let i = between(5, 12); i > 0; i--) self.throw([at[0] + between(-5, 5), y], 135, .5, { size: between(3, 6), life: between(.8, 1.7), fall: 130 });
        self.puff(at, { size: 26, life: 2.2, thick: .3 });
        glints.push({ at, heat: between(.5, 1) });
      }
      glints = glints.filter(glint => {
        glint.heat *= Math.exp(-dt * 1.7);
        engine.add('lamps', glint.at[0], glint.at[1] - 8, 170, .7, 1, .45, .13, glint.heat * .7);
        return glint.heat > .02;
      });
      const day = engine.day ? 3 : 0;
      sparks = sparks.filter(spark => {
        spark.age += dt;
        const t = spark.age / spark.life;
        if (t >= 1) return false;
        spark.vy += spark.fall * dt;
        const slow = Math.exp(-dt * spark.drag);
        spark.vx *= slow;
        spark.vy *= slow;
        if (spark.kind === 'ember') spark.vx += Math.sin(spark.age * 2.3 + spark.seed) * 16 * dt;
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        const seen = Math.min(1, t * 8) * (1 - t) ** .7;
        if (spark.kind === 'puff') {
          const size = spark.size * (1 + t * spark.grow), sheet = PARTS.puffs[spark.sort + day];
          engine.add('pieces', spark.x, spark.y, size, size, ...cut(sheet), 1, 1, 1, spark.thick * Math.min(1, t * 6) * (1 - t), 4, spark.turn + t * .5, 0, 0);
          return true;
        }
        if (spark.kind === 'bomb' && Math.random() < dt * 26) self.puff([spark.x, spark.y], { size: 13, life: 1.5, rise: 3, thick: .4, aside: 3 });
        // The faster it goes the longer it is.
        const pace = Math.hypot(spark.vx, spark.vy), long = 1 + Math.min(2.2, pace / 90);
        engine.add('pieces', spark.x, spark.y, spark.size * long, spark.size, 0, 0, 0, 0, ...spark.colour, seen * spark.glow, 5, Math.atan2(spark.vy, spark.vx), 0, 0);
        return true;
      });
    },
  };
  return self;
}
