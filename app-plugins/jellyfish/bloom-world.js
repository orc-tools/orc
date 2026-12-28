// The Bloom: every run is a jellyfish. It hatches at the prompt, swims while its
// run works, runs a light round its bell when the run needs someone, and rises
// to the surface when the run merges, where it leaves a young one behind.
import { daylight, growth } from '../../ui/yeet/world.js';
import { lot, pickRuns } from '../../ui/yeet/world-scene.js';
import { createEngine, CROWD, JELLIES, KINDS, LAMPS, MOTES, STARS } from './bloom-engine.js';
import { RINGS, SPLATS } from './bloom-shaders.wgsl.js';

const TAU = Math.PI * 2, GROW_S = 4.2, CALM = 1 / 24;
const SPOTS = [
  [.75, .26],
  [.19, .34],
  [.47, .52],
  [.9, .72],
  [.3, .84],
  [.66, .84],
  [.07, .74],
];
const clamp = (value, least = 0, most = 1) => Math.min(most, Math.max(least, value));
const smooth = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const contraction = phase => (phase < .58 ? Math.sin((Math.PI * phase) / .58) ** 2 : 0);
const halton = (i, base) => {
  let f = 1, r = 0;
  for (; i > 0; i = Math.floor(i / base)) {
    f /= base;
    r += f * (i % base);
  }
  return r;
};

export async function growBloom(gpu, handsOn) {
  const { canvas } = gpu;
  const engine = await createEngine(gpu, import.meta.url);
  const jellies = [], babies = new Map(), deep = [], rings = [], splats = [], flares = [];
  let W = 1, H = 1, now = 0, day = daylight(), bar = { x: .5, y: 0, w: 0, h: 0 }, notes = [], grown = 0, size = 0;
  let pointer = null, last = null, speed = [0, 0], over = null, newest = [], coming = [], hands = null;

  // --- Animals ---
  function hatch(run, at = {}) {
    const id = run?.id || 'egg' + now, counts = KINDS.map((_, kind) => jellies.filter(each => each.kind === kind && !each.leaving).length);
    // One of each before a second of any, starting from the sea nettle on the site's cover.
    const kind = at.kind ?? counts.map((count, i) => [count + (i ? lot(id, i) * .6 + i * .02 : 0), i]).sort((a, b) => a[0] - b[0])[0][1];
    const jelly = {
      run, id, kind, seed: lot(id, 9), flip: lot(id, 5) < .34 ? -1 : 1, hue: (lot(id, 7) - .5) * (kind === 1 ? .5 : .34), x: at.x ?? W * .5,
      y: at.y ?? H * .6, vx: at.vx ?? 0, vy: at.vy ?? 0, angle: at.angle ?? 0, spin: 0, radius: at.radius ?? 1, depth: at.depth ?? .5,
      home: null, phase: lot(id, 3), beat: 0, alarm: run?.state === 'waiting' ? 1 : 0, glow: 0, dent: 0, warm: 0, alpha: at.alpha ?? 1,
      grown: at.grown ?? 1, sweep: 0, fright: 0, leaving: null, since: now,
    };
    jellies.push(jelly);
    return jelly;
  }
  const find = id => jellies.find(each => each.run?.id === id && !each.leaving);
  // The mouse's wash carries off whatever it goes by. The one it is on is thrown by a
  // swipe, and stays for a mouse that slows down there: 0 to 1, how much it is thrown.
  const swipe = each => (over === each ? smooth(500, 1500, Math.hypot(...speed)) : 1);

  // The parts of the view an animal may not hide behind, in pixels.
  const blocked = () => [bar, ...notes].filter(({ w, h }) => w && h).map(({ x, y, w, h }) => ({ x: x * W, y: y * H, w: w * W, h: h * H }));
  // Finds everyone water of their own. The ones that need someone come nearest,
  // then the newest; each keeps its place unless a much better one opens.
  function arrange(jump = false) {
    const here = jellies.filter(each => !each.leaving && each.run);
    const n = here.length, room = Math.sqrt(W * H) / 950, boxes = blocked(), placed = [];
    here.sort(
      (a, b) =>
        (b.run.state === 'waiting') - (a.run.state === 'waiting') ||
        (b.run.startedAt || 0) - (a.run.startedAt || 0) ||
        (a.id < b.id ? -1 : 1),
    );
    // Everyone keeps the spot they were given. A new one takes the first that is free.
    const taken = new Set(here.map(({ spot }) => spot));
    for (const jelly of here) {
      if (jelly.spot !== undefined) continue;
      jelly.spot = SPOTS.findIndex((_, i) => !taken.has(i));
      taken.add(jelly.spot);
    }
    const most = 146 * room * Math.max(1, n) ** -.175, top = Math.min(.5, bar.y + bar.h + .02);
    here.forEach((jelly, k) => {
      const share = 1 - .82 * (k / (n + 6)) ** .62, kind = KINDS[jelly.kind];
      let radius = most * share * (kind.disc ? .92 : 1);
      if (jelly.run.state === 'waiting') radius = Math.max(radius, most * .72);
      jelly.size = Math.max(9, radius);
      jelly.far = clamp(1 - jelly.size / (120 * room)) * .92;
      // Its bell and the thick of its arms, as one circle.
      const wide = jelly.size * (kind.disc ? 1.12 : 1.42), down = jelly.size * (kind.disc ? 0 : .62),
        aside = -jelly.flip * jelly.size * (kind.disc ? 0 : .34);
      let best = null;
      const tries = n > 50 ? 70 : 130;
      for (let i = -1; i < tries; i++) {
        const was = i < 0;
        if (was && !jelly.home) continue;
        const spin = Math.floor(jelly.seed * 700);
        const x = was ? jelly.home.x : W * (.04 + .92 * halton(i + 1 + spin, 2)),
          y = was ? jelly.home.y : H * (.1 + .84 * halton(i + 1 + spin, 3));
        const cx = x + aside, cy = y + down;
        let gap = 1.7, cost = 0;
        for (const other of placed)
          gap = Math.min(gap, (Math.hypot(cx - other.x, cy - other.y) - (wide + other.wide) * .92) / ((wide + other.wide) * .5));
        for (const box of boxes) {
          // The bell itself must show. Its arms may trail behind a note.
          const dx = Math.max(box.x - x, 0, x - box.x - box.w), dy = Math.max(box.y - y, 0, y - box.y - box.h),
            clear = Math.hypot(dx, dy) / jelly.size;
          cost += clear < 1.15 ? (1.15 - clear) * 2.6 : 0;
          const ax = Math.max(box.x - cx, 0, cx - box.x - box.w), ay = Math.max(box.y - cy, 0, cy - box.y - box.h);
          cost += Math.hypot(ax, ay) < wide * .8 ? .5 : 0;
        }
        const inset = jelly.size * 1.08;
        cost +=
          ((Math.max(0, inset - x) +
            Math.max(0, x - W + inset) +
            Math.max(0, H * .09 + inset * kind.height - y) +
            Math.max(0, y - H + inset * 1.1)) /
            jelly.size) *
          2.4;
        // The first few are composed, below the prompt; the rest fill in round them.
        if (jelly.spot >= 0) {
          const [sx, sy] = SPOTS[jelly.spot];
          cost += (1.5 - jelly.spot * .16) * (Math.abs(x / W - sx) + .8 * Math.abs(y / H - top - sy * (1 - top)));
        }
        const score = Math.min(gap, 1.4) - cost + (was ? .9 : 0);
        if (!best || score > best.score) best = { x, y, cx, cy, score };
      }
      jelly.home = { x: best.x, y: best.y };
      placed.push({ x: best.cx, y: best.cy, wide });
      if (jump) Object.assign(jelly, { x: best.x, y: best.y, radius: jelly.size, depth: jelly.far });
    });
  }

  // --- The young ones, one for each of the newest merges, and the many behind them ---
  // One whose run is still on its way up is not there yet. `coming` is where those of a burst come from.
  function shoal(jump = false) {
    const risen = newest.filter(run => !jellies.some(({ leaving }) => leaving?.how === 'rise' && leaving.run.id === run.id)),
      wanted = new Set(risen.map(({ id }) => id));
    for (const [id, baby] of babies) if (!wanted.has(id)) baby.leaving = true;
    risen.forEach((run, place) => {
      const baby = babies.get(run.id);
      if (baby) {
        Object.assign(baby, { run, leaving: false });
        return;
      }
      const s = lot(run.id, 21), boxes = blocked(), from = coming.find(each => each.run.id === run.id);
      let home = null;
      for (let k = 0; k < 26 && !home; k++) {
        const spot = {
          x: W * (.03 + .94 * halton(k + 1 + Math.floor(s * 900), 2)), y: H * (.09 + .6 * halton(k + 1 + Math.floor(s * 900), 3) ** 1.25),
        };
        if (!boxes.some(box => spot.x > box.x - 14 && spot.x < box.x + box.w + 14 && spot.y > box.y - 14 && spot.y < box.y + box.h + 14))
          home = spot;
      }
      home ||= { x: W * s, y: H * .07 };
      babies.set(run.id, {
        run, home, seed: s, x: from?.x ?? home.x, y: from?.y ?? home.y, vx: from ? (Math.random() - .5) * 260 : 0,
        vy: from ? 60 + Math.random() * 150 : 0, kind: from?.kind ?? Math.floor(lot(run.id, 27) * 3.6),
        radius: (10 + 8 * lot(run.id, 23) ** 2 + (place < 3 ? 3 : 0)) * clamp(Math.sqrt(W * H) / 950, .8, 1.3),
        depth: .22 + .34 * lot(run.id, 25), angle: (s - .5) * .8, phase: s, flip: s < .4 ? -1 : 1, hue: (lot(run.id, 7) - .5) * .5,
        alpha: jump ? 1 : 0, glow: from ? 1.4 : 0, near: from ? 2 : 1, leaving: false,
      });
    });
    coming.length = 0;
  }
  // Every merge there has ever been is somewhere in the blue. They come in by the log, so a few show at once and thousands still fit.
  function deepen(jump = false) {
    const wanted = Math.round((CROWD - 44) * growth(grown));
    while (deep.length < wanted) {
      const i = deep.length + 1, far = halton(i, 5);
      deep.push({
        kind: Math.floor(halton(i, 7) * 3.7), x: W * halton(i, 2), y: H * (.08 + .92 * halton(i, 3) ** .8),
        radius: (4.5 + 11 * (1 - far) ** 2) * clamp(Math.sqrt(W * H) / 950, .8, 1.4), depth: .74 + .24 * far, phase: halton(i, 11),
        angle: (halton(i, 13) - .5) * .9, seed: halton(i, 3), flip: i % 3 ? 1 : -1, hue: (halton(i, 2) - .5) * .6, alpha: jump ? 1 : 0,
        vx: 0, vy: 0, glow: 0,
      });
    }
  }

  // --- Light and water ---
  const splat = (x, y, r, vx, vy, light) => {
    if (splats.length < SPLATS) splats.push([x, y, r, light, vx, vy]);
  };
  const ring = (x, y, strength) => {
    rings.unshift({ x, y, radius: 4, strength });
    rings.length = Math.min(rings.length, RINGS);
  };
  const flare = (x, y, radius, power, colour, life) => {
    flares.push({ x, y, radius, power, colour, life, age: 0 });
  };

  // --- Telling the story ---
  const story = {
    started(run) {
      if (find(run.id)) return;
      // The first to set out without a run yet gets this one.
      const jelly =
        jellies.find(each => !each.run && !each.leaving) ||
        hatch(run, { x: W * (.2 + .6 * lot(run.id)), y: H * .94, vy: -70, radius: 8, grown: 0, depth: .3 });
      Object.assign(jelly, { run, id: run.id });
    },
    waiting(run) {
      const jelly = find(run.id) || hatch(run);
      ring(jelly.x, jelly.y, .8);
    },
    ended(run) {
      const jelly = find(run.id);
      if (jelly) jelly.leaving = { how: 'sink', at: now };
    },
    merged(runs) {
      const unseen = [];
      for (const run of runs.slice(0, 6)) {
        const jelly = find(run.id);
        // It comes forward and swims to clear water, so the whole of its rise is seen.
        if (jelly)
          Object.assign(jelly, {
            leaving: { how: 'rise', at: now, run, x: channel(jelly) }, size: Math.max(jelly.size || 0, (92 * Math.sqrt(W * H)) / 950),
            far: 0,
          });
        else unseen.push(run);
      }
      if (unseen.length) burst(W * .64, H * .05, unseen);
    },
  };
  // The way up for a merged one: the nearest column clear of the prompt and the notes.
  function channel({ x, size }) {
    const wide = Math.max(size, 60) * 1.15, boxes = blocked();
    let best = x, least = Infinity;
    for (let i = 0; i < 25; i++) {
      const at = W * (.06 + (.88 * i) / 24),
        over =
          boxes.reduce((sum, box) => sum + Math.max(0, Math.min(at + wide, box.x + box.w) - Math.max(at - wide, box.x)) * box.h, 0) /
          (wide * H);
      const cost = over * 3 + Math.abs(at - x) / W + ((Math.max(0, wide - at) + Math.max(0, at - W + wide)) / wide) * .4;
      if (cost < least) {
        least = cost;
        best = at;
      }
    }
    return best;
  }
  // A bell breaks up into light at the surface, and the young come out of it.
  function burst(x, y, runs, kind) {
    ring(x, y, 1.6);
    flare(x, y, 340, .42, [1, .8, .52], 3);
    flare(x, y, 110, .55, [1, .93, .8], 1.6);
    for (let i = 0; i < 7; i++)
      splat(x + (Math.random() - .5) * 50, y + Math.random() * 30, 46, (Math.random() - .5) * 620, 120 + Math.random() * 320, .9);
    coming.push(...runs.map(run => ({ run, x, y, kind })));
  }

  // --- One step ---
  function steer(jelly, dt) {
    const kind = KINDS[jelly.kind], state = jelly.run?.state || 'working', leaving = jelly.leaving, r = jelly.radius;
    jelly.grown = Math.min(1, jelly.grown + dt / GROW_S);
    const full = smooth(.25, 1, jelly.grown);
    const slow = 1 - Math.exp(-dt * 1.5);
    jelly.radius += ((jelly.size || 60) * (.16 + .84 * full) - jelly.radius) * (jelly.grown < 1 ? 1 - Math.exp(-dt * 4) : slow);
    jelly.depth += ((jelly.far ?? .4) - jelly.depth) * slow;
    jelly.alarm += ((state === 'waiting' && !leaving ? 1 : 0) - jelly.alarm) * (1 - Math.exp(-dt * 2.2));
    jelly.glow += ((over === jelly ? 1 : 0) - jelly.glow) * (1 - Math.exp(-dt * 9));
    jelly.fright = Math.max(0, jelly.fright - dt * .9);
    jelly.sweep += (dt * TAU) / 2.6;
    let rate = state === 'working' ? 1 : state === 'waiting' ? .85 : .5;
    rate *= 1 + jelly.fright * 1.6 + (1 - full) * .9 + (leaving?.how === 'rise' ? 1.1 : 0);
    const before = contraction(jelly.phase);
    jelly.phase = (jelly.phase + (dt / kind.period) * rate) % 1;
    const pulse = contraction(jelly.phase), closing = Math.max(0, pulse - before) / Math.max(dt, .001);
    jelly.pulse = pulse * (1 + jelly.fright * .35);
    jelly.beat = jelly.phase * TAU;

    // Where it wants to be: home, on a slow loop of its own.
    const home = jelly.home || { x: W / 2, y: H / 2 }, s = jelly.seed * 40;
    let tx = home.x + Math.sin(now * .21 + s) * r * .34, ty = home.y + Math.sin(now * .17 + s * 1.7) * r * .26, push = 1;
    if (leaving?.how === 'rise') {
      tx = leaving.x;
      ty = Math.abs(tx - jelly.x) > r * 1.2 && now - leaving.at < 4 ? jelly.y - r * .5 : -r * .2;
      push = 2.7;
    }
    if (leaving?.how === 'sink') {
      ty = H + r * 3;
      push = 0;
    }
    const dx = tx - jelly.x, dy = ty - jelly.y;
    // It steers by leaning, thrusts as the bell closes and sinks as it glides.
    const lean = clamp(dx / (r * 2.6 + 60), -1, 1) * .62 + .05 * Math.sin(now * .52 + s),
      want = lean + (kind.disc ? (jelly.kind === 3 ? -.3 : .06) * jelly.flip : .12 * jelly.flip);
    jelly.spin += ((want - jelly.angle) * 1.5 - jelly.spin * 1.7) * dt;
    jelly.angle += jelly.spin * dt;
    const drive = clamp(1 - dy / (r * 1.1 + 24), 0, 3.4) * push, thrust = ((closing * r * .3 * kind.period) / rate) * drive;
    const course = kind.disc ? lean : jelly.angle;
    jelly.vx += Math.sin(course) * thrust * 1.15 * dt;
    jelly.vy -= Math.cos(course) * thrust * dt;
    jelly.vy += r * (.3 + (leaving?.how === 'sink' ? .5 : 0)) * dt;
    jelly.vx += clamp(dx, -160, 160) * (leaving?.how === 'rise' ? 1.5 : .16) * dt;
    jelly.vy += clamp(dy, -160, 160) * (leaving ? .1 : .2) * dt;
    const thrown = swipe(jelly);
    if (pointer && !leaving) {
      const ax = jelly.x - pointer.x, ay = jelly.y - pointer.y, d = Math.hypot(ax, ay), hold = Math.exp(-((d / (r * 1.5 + 40)) ** 2)) * thrown;
      jelly.vx += (speed[0] * .8 + (ax / (d + 1)) * 5) * hold * dt * (1.4 - jelly.depth);
      jelly.vy += (speed[1] * .8 + (ay / (d + 1)) * 5) * hold * dt * (1.4 - jelly.depth);
      const touch = d < r * 1.35 ? clamp(Math.hypot(...speed) / 900) : 0;
      if (touch > .16 && jelly.fright < .25) {
        jelly.fright = Math.min(1, .45 + touch);
        jelly.phase = .04;
      }
      jelly.dent += ((d < r * 1.6 ? 1 : 0) - jelly.dent) * (1 - Math.exp(-dt * 7));
    } else jelly.dent *= Math.exp(-dt * 5);
    const drag = Math.exp(-dt * (1.35 + (1 - thrown) * 5));
    jelly.vx *= drag;
    jelly.vy *= drag;
    jelly.x += jelly.vx * dt;
    jelly.y += jelly.vy * dt;
    wake(jelly, r, course, closing, dt);
    if (leaving) {
      const age = now - leaving.at;
      if (leaving.how === 'sink') jelly.alpha = 1 - smooth(1.2, 5, age);
      else {
        jelly.warm = smooth(.2, 2.6, age);
        const near = smooth(H * .2, H * .02, jelly.y);
        jelly.alpha = 1 - near;
        if ((near > .75 || age > 9) && !leaving.gone) {
          leaving.gone = now;
          burst(jelly.x, Math.max(18, jelly.y), [leaving.run], jelly.kind);
        }
      }
      if (jelly.alpha <= .01 || leaving.gone) jelly.dead = true;
    }
  }

  // Each stroke throws water out of the bell.
  function wake(jelly, r, course, closing, dt) {
    if (closing > .4 && r > 24 && splats.length < SPLATS - 4) {
      const k = closing * r * dt * 1.5;
      splat(
        jelly.x - Math.sin(course) * r * .7, jelly.y + Math.cos(course) * r * .75, r * .62, -Math.sin(course) * k, Math.cos(course) * k,
        day ? 0 : .01 * jelly.alarm + .0016,
      );
    }
  }

  // Two long strokes bring the bell under the page, then two quicker ones take it to the surface.
  // The next stroke starts while the last is still carrying it forward.
  function surface(jelly, t, dt) {
    const before = jelly.pulse ?? 0, sway = act.u * .055;
    jelly.x = jelly.home.x;
    jelly.y = jelly.home.y;
    jelly.vx = jelly.vy = jelly.pulse = jelly.beat = 0;
    function stroke(start, duration, across, up, strength = 1) {
      const phase = clamp((t - start) / duration), remaining = 1 - phase;
      // Speed peaks just after the bell closes. Its integral places the bell on the same path at any frame rate.
      const speed = 60 * phase ** 2 * remaining ** 3 / duration;
      const travel = 1 - remaining ** 4 * (1 + 4 * phase + 10 * phase ** 2);
      jelly.x += across * travel;
      jelly.y -= up * travel;
      jelly.vx += across * speed;
      jelly.vy -= up * speed;
      jelly.pulse += strength * contraction(phase);
      jelly.beat += TAU * travel;
    }
    stroke(.22, 1.56, -sway, H * .54);
    stroke(1.17, 1.56, sway, H * .46);
    stroke(2.38, .82, -W * .086, H * .245, 1.4);
    stroke(2.88, .84, -W * .044, H * .275, 1.3);
    const lean = Math.min(.6, Math.atan2(W * .13, H * .52));
    jelly.angle = .12 * smooth(1, 1.65, t) - (.22 + lean) * smooth(2, 2.66, t) + lean * .65 * smooth(2.8, 3.35, t);
    jelly.warm = smooth(2.35, 3.1, t);
    jelly.alpha = 1 - smooth(3.2, 3.4, t);
    wake(jelly, jelly.radius, jelly.angle, (jelly.pulse - before) / dt, dt);
  }

  function drift(baby, dt) {
    baby.phase = (baby.phase + dt / (1.7 + baby.seed)) % 1;
    const beat = contraction(baby.phase), s = baby.seed * 60;
    const tx = baby.home.x + Math.sin(now * .13 + s) * 26, ty = baby.home.y + Math.cos(now * .11 + s * 1.3) * 16;
    baby.vx += (clamp(tx - baby.x, -120, 120) * .5 + Math.sin(baby.angle) * beat * 40) * dt;
    baby.vy += (clamp(ty - baby.y, -120, 120) * .5 - Math.cos(baby.angle) * beat * 40 + 14) * dt;
    const thrown = swipe(baby);
    if (pointer) {
      const ax = baby.x - pointer.x, ay = baby.y - pointer.y, hold = Math.exp(-(ax * ax + ay * ay) / 5200) * thrown;
      baby.vx += (speed[0] * 1.5 + ax * .8) * hold * dt;
      baby.vy += (speed[1] * 1.5 + ay * .8) * hold * dt;
      baby.glow = Math.max(baby.glow, hold * clamp(Math.hypot(...speed) / 500) * 1.4);
    }
    const drag = Math.exp(-dt * (1.3 + (1 - thrown) * 5));
    baby.vx *= drag;
    baby.vy *= drag;
    baby.x += baby.vx * dt;
    baby.y += baby.vy * dt;
    baby.angle += (clamp(baby.vx * .012, -.7, .7) + .22 * Math.sin(now * .4 + s) - baby.angle) * (1 - Math.exp(-dt * 1.2));
    baby.glow += ((over === baby ? 1.5 : 0) - baby.glow) * (1 - Math.exp(-dt * 1.4));
    baby.near += (1 - baby.near) * (1 - Math.exp(-dt * .7));
    baby.alpha += ((baby.leaving ? 0 : 1) - baby.alpha) * (1 - Math.exp(-dt * 1.6));
  }

  // The far ones go by on the current, up a little with each beat.
  function wander(each, dt) {
    each.phase = (each.phase + dt / (2.2 + each.seed * 2)) % 1;
    each.alpha += (1 - each.alpha) * (1 - Math.exp(-dt * .6));
    const beat = contraction(each.phase), pace = 1.35 - each.depth;
    each.x += (Math.sin(each.angle) * beat * 16 - 3.4 * pace) * dt;
    each.y += (7.2 - Math.cos(each.angle) * beat * 17) * pace * dt;
    if (pointer) {
      const ax = each.x - pointer.x, ay = each.y - pointer.y, hold = Math.exp(-(ax * ax + ay * ay) / 9000) * pace;
      each.x += speed[0] * hold * dt * .5;
      each.y += speed[1] * hold * dt * .5;
    }
    if (each.x < -30) each.x = W + 28;
    if (each.x > W + 30) each.x = -28;
    if (each.y > H + 40) each.y = H * .1;
    if (each.y < H * .06) each.y = H + 38;
  }

  // --- What the pointer is on ---
  function under({ x, y }) {
    let best = null, least = Infinity;
    for (const jelly of jellies) {
      if (jelly.leaving || !jelly.run || jelly.alpha < .5) continue;
      const kind = KINDS[jelly.kind], r = jelly.radius, c = Math.cos(jelly.angle), s = Math.sin(jelly.angle);
      const dx = x - jelly.x, dy = y - jelly.y, across = (dx * c + dy * s) * jelly.flip, up = dx * s - dy * c;
      const bell = Math.hypot(across, up / kind.height) / Math.max(r, 20),
        arms = !kind.disc && up < 0 && up > -r * 1.7 && Math.abs(across - up * .56) < r * .72;
      if (bell > 1.12 && !arms) continue;
      const score = jelly.depth + (arms ? .5 : bell * .2);
      if (score < least) {
        least = score;
        best = jelly;
      }
    }
    for (const baby of babies.values()) {
      const d = Math.hypot(x - baby.x, y - baby.y);
      if (d < baby.radius + 9 && 2 + d < least) {
        least = 2 + d;
        best = baby;
      }
    }
    return best;
  }

  // --- Handing it all to the chip ---
  function write(order) {
    const { sea, jellies: out, lamps, stars, FLOATS } = engine;
    sea.set([W, H, canvas.width / W, now % 4000, day, frameTime, growth(grown), splats.length], 0);
    sea.set([pointer?.x ?? -999, pointer?.y ?? -999, Math.hypot(...speed), pointer ? 1 : 0, speed[0], speed[1], 0, 0], 8);
    for (let i = 0; i < RINGS; i++) {
      const at = rings[i];
      sea.set(at ? [at.x, at.y, at.radius, at.strength] : [0, 0, 0, 0], 16 + i * 4);
    }
    sea.set([bar.x * W, bar.y * H, bar.w * W, bar.h * H], 16 + RINGS * 4);
    splats.forEach(([x, y, r, light, vx, vy], i) => sea.set([x, y, r, light, vx, vy, 0, 0], 20 + RINGS * 4 + i * 8));
    order.forEach((jelly, slot) => {
      const kind = KINDS[jelly.kind], s = jelly.seed * 40;
      jelly.hairs = jelly.radius > 58 ? kind.strands : jelly.radius > 26 ? Math.ceil(kind.strands * .62) : jelly.radius > 12 ? 6 : 0;
      out.set(
        [
          jelly.x, jelly.y, jelly.radius, jelly.angle, .2 * Math.sin(now * .43 + s) + clamp(jelly.vx / 300, -.35, .35),
          .1 * Math.sin(now * .67 + s), jelly.pulse, jelly.beat, jelly.depth, jelly.alpha, jelly.alarm, jelly.glow, jelly.vx, jelly.vy,
          jelly.spin, jelly.grown, jelly.hue, jelly.flip, jelly.seed, jelly.sweep % TAU, jelly.kind, kind.disc, kind.height, kind.cover,
          jelly.hairs, kind.reach, jelly.dent, jelly.warm,
        ],
        slot * FLOATS,
      );
    });
    let lampCount = 0;
    const lamp = (x, y, radius, power, [r, g, b], cover = 0) => {
      if (lampCount < LAMPS) lamps.set([x, y, radius, power, r, g, b, cover], lampCount++ * 8);
    };
    for (const { x, y, radius, power, colour, age, life } of flares)
      lamp(x, y, radius * (.6 + .4 * smooth(0, .5, age)), power * smooth(0, .18, age) * (1 - smooth(life * .25, life, age)), colour);
    for (const jelly of order.slice(-26)) {
      const r = jelly.radius, full = smooth(.3, 1, jelly.grown) * jelly.alpha * (1 - jelly.depth * .7);
      const warm = jelly.alarm * (.26 + .06 * Math.sin(now * 2.4 + jelly.seed * 9));
      if (warm > .02) lamp(jelly.x, jelly.y, r * 3.1, warm * full * (day ? .8 : 1), [1, .55, .22]);
      const own = [
        [.52, .26, .12],
        [.22, .34, .52],
        [.55, .14, .1],
        [.5, .1, .16],
      ][jelly.kind];
      if (r > 34)
        lamp(jelly.x, jelly.y, r * 2.4, (.16 + .1 * jelly.pulse + .25 * jelly.glow + jelly.warm * .35) * full * (day ? .3 : 1), own);
    }
    // The crowd, a kind at a time so that each kind is one draw.
    let slot = order.length;
    const muster = list =>
      KINDS.map((shape, kind) => {
        const first = slot;
        for (const each of list) {
          if (each.kind !== kind || slot >= JELLIES + CROWD) continue;
          const pulse = contraction(each.phase);
          out.set(
            [
              each.x, each.y, each.radius * (each.near ?? 1), each.angle, .3 * Math.sin(now * .3 + each.seed * 50), 0, pulse,
              each.phase * TAU, each.depth, each.alpha, 0, each.glow, each.vx, each.vy, 0, 1, each.hue, each.flip, each.seed, 0, kind,
              shape.disc, shape.height, shape.cover, 0, 0, 0, each.glow * .35,
            ],
            slot++ * FLOATS,
          );
        }
        return { kind, first, count: slot - first };
      });
    const far = muster(deep), young = muster(babies.values().toArray?.() ?? [...babies.values()]);
    // A hatchling is a star until it is big enough to be a jellyfish.
    let starCount = 0;
    for (const jelly of order) {
      const star = 1 - smooth(.3, .62, jelly.grown);
      if (star > .01 && starCount < STARS)
        stars.set(
          [
            jelly.x, jelly.y, Math.max(17, jelly.radius * 1.05), jelly.angle + now * .4, jelly.phase * TAU, star * jelly.alpha, 1.3,
            jelly.kind === 1 ? .9 : .1,
          ],
          starCount++ * 8,
        );
    }
    return { lampCount, starCount, deep: far, young, count: slot };
  }

  let frameTime = 1 / 60, owed = 0, resized = false, act = null;
  function step(dt, time = 0) {
    now += dt;
    frameTime = dt;
    day += (daylight() - day) * (1 - Math.exp(-dt * 2.4));
    if (pointer) {
      const vx = last ? (pointer.x - last.x) / dt : 0, vy = last ? (pointer.y - last.y) / dt : 0, ease = 1 - Math.exp(-dt * 22);
      speed[0] += (clamp(vx, -2600, 2600) - speed[0]) * ease;
      speed[1] += (clamp(vy, -2600, 2600) - speed[1]) * ease;
      const fast = Math.hypot(...speed);
      if (fast > 6)
        splat(
          pointer.x, pointer.y, 30 + Math.min(26, fast * .012), speed[0] * dt * 9, speed[1] * dt * 9, clamp((fast - 60) / 1100) * dt * 22,
        );
      last = { ...pointer };
      over = under(pointer);
    } else {
      speed[0] = speed[1] = 0;
      last = over = null;
    }
    for (const at of rings) {
      at.radius += dt * 430;
      at.strength *= Math.exp(-dt * 1.55);
    }
    while (rings.length && rings.at(-1).strength < .01) rings.pop();
    for (const each of flares) each.age += dt;
    for (let i = flares.length - 1; i >= 0; i--) if (flares[i].age > flares[i].life) flares.splice(i, 1);
    // One that set out for a run that never started goes back to the deep.
    for (const jelly of jellies) if (!jelly.run && !jelly.leaving && now - jelly.since > 30) jelly.leaving = { how: 'sink', at: now };
    for (const jelly of jellies) {
      if (act?.kind === 'yeet' && jelly === act.lead) surface(jelly, time, dt);
      else steer(jelly, dt);
    }
    for (let i = jellies.length - 1; i >= 0; i--) if (jellies[i].dead) jellies.splice(i, 1);
    if (coming.length) shoal();
    for (const [id, baby] of babies) {
      drift(baby, dt);
      if (baby.leaving && baby.alpha < .02) babies.delete(id);
    }
    for (const each of deep) wander(each, dt);
  }
  function draw() {
    // When many go as many come, make room for the newcomers first.
    while (jellies.length > JELLIES) {
      const sinking = jellies.findIndex(jelly => jelly.leaving?.how === 'sink');
      if (sinking < 0) break;
      jellies.splice(sinking, 1);
    }
    const order = jellies
      .filter(({ alpha }) => alpha > .003)
      .slice(0, JELLIES)
      .sort((a, b) => b.depth - a.depth || a.radius - b.radius);
    const counts = write(order), motes = Math.round(MOTES * clamp((.42 + .58 * growth(grown)) * clamp((W * H) / 1_100_000, .5, 1)));
    const near = order.findIndex(({ depth }) => depth < .35);
    engine.render(order, { ...counts, youngAfter: near < 0 ? order.length : near, motes });
    resized = false;
    // Those of the next picture gather from here on, whether a step throws them or a start or a merge between two.
    splats.length = 0;
  }

  const world = {
    begin(reading, kept) {
      jellies.length = 0;
      owed = 0;
      babies.clear();
      over = null;
      measure();
      grown = reading.merges;
      now = kept?.now ?? 40;
      // The oldest first, so each keeps its kind as others come and go.
      for (const run of pickRuns(reading.runs)) hatch(run, { kind: kept?.kinds?.[run.id] });
      arrange(true);
      ({ newest } = reading);
      shoal(true);
      deep.length = 0;
      deepen(true);
      settled = true;
    },
    async warm() {
      // The strands hang from this pose immediately, including in a send-off.
      step(CALM);
      draw();
      await gpu.device.queue.onSubmittedWorkDone();
      return true;
    },
    shown() {
      hands ??= handsOn?.(canvas, world);
    },
    news(reading) {
      grown = reading.merges;
      const here = new Map(pickRuns(reading.runs).map(run => [run.id, run]));
      for (const event of reading.events) event.type === 'merged' ? story.merged(event.runs) : story[event.type]?.(event.run);
      for (const jelly of jellies) if (here.has(jelly.run?.id)) jelly.run = here.get(jelly.run.id);
      for (const run of here.values()) if (!find(run.id)) hatch(run, { x: W * lot(run.id), y: H + 60, radius: 20 });
      for (const jelly of jellies) if (jelly.run && !jelly.leaving && !here.has(jelly.run.id)) jelly.leaving = { how: 'sink', at: now };
      ({ newest } = reading);
      shoal();
      deepen();
      arrange();
    },
    launch({ x, y }) {
      const px = x * W, py = y * H + 6;
      const jelly = hatch(null, { x: px, y: py, vy: 150, vx: 30, radius: 12, grown: 0, depth: 0 });
      Object.assign(jelly, { home: { x: px + 40, y: Math.min(H * .72, py + 190) }, size: 80, far: 0 });
      ring(px, py, 1.2);
      flare(px, py + 10, 220, .9, [1, .74, .5], 1.6);
      for (let i = 0; i < 6; i++) splat(px + (i - 2.5) * 26, py + 8, 38, (i - 2.5) * 60, 330, .55);
    },
    resize(w, h) {
      engine.resize(w, h);
      resized = true;
      const from = [W, H];
      if (!settled || !measure()) return;
      // Everyone stays where they were in the picture.
      for (const each of [...jellies, ...babies.values(), ...deep])
        for (const at of [each, each.home])
          if (at) {
            at.x *= W / from[0];
            at.y *= H / from[1];
          }
      arrange(true);
    },
    room(places) {
      ({ bar, notes } = places);
      if (settled) arrange();
    },
    frame(by) {
      // A parked pointer should cost as little as one outside the water.
      owed += by;
      const moving = pointer && (pointer.x !== last?.x || pointer.y !== last?.y || Math.hypot(...speed) > 6);
      const calm =
        !moving &&
        !rings.length &&
        !flares.length &&
        !jellies.some(({ run, grown, leaving }) => !run || grown < 1 || leaving);
      if (calm && !resized && owed < CALM) return false;
      step(owed);
      owed = 0;
      draw();
      hands?.draw(performance.now());
      return !calm;
    },
    async save() {
      return { now, kinds: Object.fromEntries(jellies.filter(({ run }) => run).map(({ run, kind }) => [run.id, kind])) };
    },
    // The send-offs borrow the water for five seconds: one jelly, some company and a script.
    cast(kind, title) {
      world.begin({ runs: [], merges: 900, newest: [], events: [] }, null);
      const u = Math.min(W, H), merge = kind === 'yeet',
        swim = (id, kind, x, y, size, from = {}) => {
          const jelly = hatch({ id, title, state: 'working' }, { kind, x: W * x, y: H * y, radius: u * size, depth: 0, ...from });
          return Object.assign(jelly, {
            size: u * size, far: clamp(.62 - size * 4), home: { x: W * x, y: H * y }, flip: x > .5 ? 1 : -1,
          });
        };
      act = {
        kind, done: 0, u, lead: merge ? swim('lead', 0, .67, 1.5, .165) : swim('lead', 3, .5, 1.3, .15, { grown: 0 }), young: [],
      };
      if (merge) {
        swim('a', 1, .2, .6, .1);
        swim('b', 2, .38, .24, .062);
        swim('c', 3, .88, .82, .058);
      } else
        for (let i = 0; i < 8; i++) {
          const a = ((i + .5) / 8) * Math.PI, far = i % 2;
          act.young.push(
            Object.assign(
              swim(
                'y' + i,
                [1, 0, 2][i % 3],
                .5 - Math.cos(a) * (.4 - far * .09),
                .8 - Math.sin(a) * (.52 - far * .13),
                .075 - far * .018,
                { grown: 0, x: W * .5, y: H * 1.25 },
              ),
              { born: .35 + ((i * 5) % 8) * .13 },
            ),
          );
        }
    },
    play(t, by) {
      const { lead, kind, u, young } = act,
        at = (when, what) => {
          if (t >= when && act.done < when) {
            act.done = when;
            what();
          }
        };
      const put = (jelly, x, y) => {
        jelly.vx = (x - jelly.x) / by;
        jelly.vy = (y - jelly.y) / by;
        jelly.x = x;
        jelly.y = y;
      };
      if (kind === 'yeet') {
        step(by, t);
        at(2.4, () => flare(lead.x, lead.y, u * .42, .8, [1, .74, .5], 1.5));
        at(3.3, () => {
          burst(lead.x, H * .13, []);
          flare(lead.x, H * .1, u * .62, day ? .1 : .3, [.62, .84, 1], 2);
          newest = Array.from({ length: 34 }, (_, i) => ({ id: 'young ' + i, title: '' }));
          coming = newest.map(run => ({ run, x: lead.x, y: H * .13, kind: 0 }));
          shoal();
          for (const each of babies.values()) {
            each.vx *= 2.6;
            each.vy *= 1.5;
          }
        });
      } else {
        // Stars let go of the sea bed, open into jellyfish, and all beat together as the word lands.
        for (const jelly of young) jelly.grown = smooth(jelly.born, jelly.born + 2.1, t);
        lead.grown = smooth(.3, 2.4, t);
        at(3.05, () => {
          for (const jelly of [lead, ...young]) {
            jelly.phase = .02;
            jelly.fright = .9;
          }
          ring(W / 2, H * .5, 1.7);
          flare(W / 2, H * .52, u * .74, day ? .2 : .42, [.42, .78, 1], 1.8);
        });
        at(3.3, () => ring(W / 2, H * .5, 1.1));
        step(by);
        put(lead, W * .5 + Math.sin(t * 1.3) * u * .01, H * (1.12 - .6 * smooth(.3, 2.7, t)));
        for (const jelly of young) {
          const k = smooth(jelly.born, jelly.born + 2.2, t);
          put(jelly, W * .5 + (jelly.home.x - W * .5) * k, H * 1.06 + (jelly.home.y - H * 1.06) * k);
        }
      }
      draw();
    },
    // The reader's hand, in fractions of the view; null when it leaves the water.
    point(at) {
      pointer = at && { x: at.x * W, y: at.y * H };
      over = pointer && under(pointer);
    },
    nudge(run) {
      const jelly = find(run.id) || babies.get(run.id);
      if (!jelly || jelly.leaving) return;
      jelly.glow = 2;
      jelly.vy = Math.min(jelly.vy, -Math.min(90, 45 + jelly.radius * .4));
      ring(jelly.x, jelly.y, .45);
    },
    press(at) {
      const x = at.x * W, y = at.y * H;
      ring(x, y, 1.15);
      flare(x, y, 150, day ? .3 : .55, [.3, .72, 1], 1.1);
      for (const jelly of jellies)
        if (Math.hypot(jelly.x - x, jelly.y - y) < 260 + jelly.radius) jelly.fright = Math.max(jelly.fright, .8);
    },
    engine,
    get over() {
      return over?.run || null;
    },
    get merged() {
      return [...babies.values()].filter(({ leaving }) => !leaving).map(({ run, x, y }) => ({ id: run.id, x: x / W, y: y / H }));
    },
    get size() {
      return { w: W, h: H };
    },
    get jellies() {
      return jellies;
    },
    destroy() {
      hands?.stop();
    },
  };
  let settled = false;
  function measure() {
    const { w, h } = engine.size(), changed = Math.abs(w - W) > 1 || Math.abs(h - H) > 1;
    [W, H] = [w || 1, h || 1];
    return changed;
  }
  return world;
}
