// Dino's living Home. It is the painted Home with the rex on its ledge, and
// what this computer does is added to that: each live run is a river of lava, one
// that needs its reader burns a signal fire, and a merge sets off the volcano
// and raises a stone by the ledge. caldera-engine.js draws what this decides.
import { clamp, mix, smooth } from '../../ui/yeet/stage.js';
import { createMergeGroup, createTags, growth, STANDING } from '../../ui/yeet/world.js';
import { standRex } from './caldera.js';
import { createEngine, cut, FURTHEST, MIDDLE } from './caldera-engine.js';
import { CRATER, FOOT, TALL } from './caldera-paint.wgsl.js';
import { chart, crowd, move, pick, PLACES, reachOf, SLOPES, spent } from './caldera-rivers.js';
import { createSparks } from './caldera-sparks.js';
import { createStones } from './caldera-stones.js';
import { PARTS } from './caldera-streams.js';

// How long the volcano goes on for, and its ash hangs in the air after that.
const ERUPTION_S = 11, ASH_S = 17;
// An ember with no run behind it by now leads nowhere.
const PENDING_S = 40;
const TAGS = 4, FIRES = 24;
// How much bigger than painted a volcano can grow.
const GROWS = .25;
// The rex's canvas is this much of the painting, from the bottom up.
const STAGE = .56;

// `touch(canvas, world)` passes on the reader's hand.
export async function growCaldera(gpu, touch) {
  const { canvas, layer } = gpu, root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const daylight = () => ((root.dataset.theme || (dark.matches ? 'dark' : 'light')) === 'light' ? 1 : 0);
  const engine = await createEngine(gpu, daylight());
  const box = document.createElement('div'), stage = document.createElement('div');
  box.className = 'dino-ledge';
  stage.className = 'dino-stage dino-live';
  box.append(stage);
  canvas.after(box);
  const rex = standRex(stage), sparks = createSparks(), stones = createStones(), tags = createTags(layer), glide = createGlide();
  dress();

  // A river is {run, spot, open, over, fire, named, since} and what
  // caldera-rivers.js moves. Its name shows until `named`, and one with no run
  // belongs to the prompt that was just sent.
  let now = 100, rivers = [], slopes = [], due = [], flights = [], flight = null, drops = [], owed = 0;
  let merges = createMergeGroup(), coming = 0, nextRise = 0, risen = null, risenUntil = 0, size = 0;
  let erupted = -Infinity, quake = 0, flash = 0, hands = null, bar = { x: .5, y: 0, w: 0, h: 0 }, notes = [];
  let hand = null, pointer = null, pointed = -Infinity, changing = false;
  const mood = { look: null, awe: 0, hopped: -Infinity };

  const after = (seconds, what) => due.push({ at: now + seconds, what });
  const used = () => rivers.filter(river => !river.over).map(river => river.spot);
  const riverOf = run => rivers.find(river => river.run?.id === run.id && !river.over);
  const name = (river, seconds) => { river.named = now + seconds; };
  const crater = () => CRATER.map((c, i) => FOOT[i] + (c - FOOT[i]) * engine.grown);

  // The page's own colour, which the sky of the painting fades into.
  function dress() {
    box.style.color = 'var(--bg)';
    engine.page = (getComputedStyle(box).color.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(part => part / 255);
    engine.sky = parseFloat(getComputedStyle(root).getPropertyValue('--dino-sky')) / 100 || .34;
  }
  // Follows the page from night to day and back.
  function followLight() {
    if (changing || daylight() === engine.day) return;
    changing = true;
    engine.wear(daylight()).then(() => {
      changing = false;
      dress();
    }, () => {});
  }

  // --- Where things are in the view, as fractions of it.
  // The picture as it is when it has gone `back` this far.
  function place([x, y], back) {
    const zoom = mix(1, FURTHEST, back) / engine.zoom, [px, py] = engine.project([x, y]);
    return [.5 + (px - .5) * zoom, 1 - (1 - py) * zoom];
  }
  function boxOf(x, y, w, h) {
    const [left, top] = engine.project([x - w / 2, y - h]), [right, bottom] = engine.project([x + w / 2, y]);
    return { x: left, y: top, w: right - left, h: bottom - top };
  }
  function stageBox() {
    const tall = engine.scale[1] * TALL / canvas.height * STAGE;
    return { x: .5 - engine.zoom / 2, y: 1 - tall, w: engine.zoom, h: tall };
  }
  function hit() {
    const { x, y, w, h } = stageBox();
    return rex.hit().map(oval => ({ x: x + oval.x * w, y: y + oval.y * h, w: oval.w * w, h: oval.h * h }));
  }
  const inside = (x, y, { x: left, y: top, w, h }, margin = 0) => x > left - margin && x < left + w + margin && y > top - margin && y < top + h + margin;
  // How much of a place a reader misses with the picture gone `back` this far:
  // all of it behind a note or the prompt, half behind the rex.
  function hidden(spot, back = needed()) {
    const far = Math.max(back, Math.min(1, reachOf(spot))), [x, y] = place([spot.x, spot.y - 34], far), [, foot] = place([spot.x, spot.y], far);
    if (y < bar.y + bar.h + .02 && x > bar.x - .02 && x < bar.x + bar.w + .02) return 1;
    if (notes.some(note => inside(x, y, note, .004) || inside(x, foot, note))) return 1;
    return spot.x > 1345 && spot.x < 1795 && spot.y > 440 && spot.y < 825 ? .55 : 0;
  }
  // Reframe when the crowd changes, never when a note moves the
  // outermost river inward. New rivers can also replace others in one read.
  let framed = -1, distance = 0;
  function needed() {
    const spots = used();
    if (spots.length !== framed) {
      framed = spots.length;
      distance = Math.min(1, Math.max(crowd(framed), ...spots.map(spot => reachOf(PLACES[spot]))));
    }
    return distance;
  }

  // --- What happens.
  // `many` is how many rivers there are going to be. One that is there already
  // when the reader arrives is `full`.
  function flow(run, many = used().length + 1, full = false, spot = null) {
    if (spot === null) {
      spot = pick(used(), many, hidden);
      framed = -1;
    }
    const river = { run, spot, open: true, over: false, fire: full && run?.state === 'waiting' ? 1 : 0, named: 0, since: now,
      reach: full ? PLACES[spot].total + 60 : 0, drained: 0, heat: full ? 1 : 0, fresh: full ? 1 : 0 };
    rivers.push(river);
    return river;
  }
  // The ones that need their reader choose their places first.
  const urgent = runs => [...runs].sort((a, b) => (b.state === 'waiting') - (a.state === 'waiting'));
  // A place for each run that has none.
  function settle(runs, full) {
    for (const run of urgent(runs)) if (!riverOf(run)) flow(run, runs.length, full);
  }
  // An ember flies from `from` to where `river` will open.
  function throwEmber(from, river, seconds, high) {
    river.open = false;
    flights.push({ from, to: [PLACES[river.spot].x, PLACES[river.spot].y], river, seconds, high, t: 0 });
  }
  function land({ river, to }) {
    river.open = true;
    quake = Math.max(quake, .3);
    for (let i = 0; i < 26; i++) sparks.throw(to, 130, 1.1, { size: 5 });
    sparks.puff(to, { size: 46, sort: 2 });
    if (river.run) name(river, 5);
  }
  function started(run, many) {
    const sent = rivers.find(river => !river.run && !river.over);
    if (sent) {
      sent.run = run;
      if (sent.open) name(sent, 5);
      return;
    }
    const river = flow(run, many);
    // The volcano throws the first few, and the rest just open.
    if (flights.length < 4) throwEmber(crater(), river, 1.3, 190);
  }
  // Merges close together share one eruption and one name, and each raises a
  // stone of its own.
  function merged(runs) {
    if (merges.join(runs, now)) {
      after(.9, () => {
        erupted = now;
        quake = 1;
      });
      nextRise = now + 2.4;
    }
    const fresh = runs.slice(0, STANDING).reverse(), gap = Math.min(.25, 4 / fresh.length);
    nextRise = Math.max(nextRise, now + .3);
    coming += fresh.length;
    for (const run of fresh) {
      after(nextRise - now, () => {
        coming--;
        // With no stone in sight the name goes to the volcano.
        const [x, y] = crater();
        risen = stones.raise(run, now)?.place || { x, y: y + 4, tall: 0, wide: 40 };
        risenUntil = now + 6.5;
      });
      nextRise += gap;
    }
    after(nextRise - now + 2.2, () => { mood.hopped = now; });
  }
  // A river that nobody can see for a note finds another place, unless every
  // place is hidden.
  function reroute(river) {
    if (!river.open || hidden(PLACES[river.spot]) < 1) return river;
    const occupied = used(), back = needed();
    const cover = place => reachOf(place) > back ? Infinity : hidden(place, back);
    const spot = pick(occupied, occupied.length, cover);
    if (occupied.includes(spot) || cover(PLACES[spot]) >= 1) return river;
    river.over = true;
    return flow(river.run, occupied.length, false, spot);
  }
  const rerouteAll = () => rivers.filter(({ run, over }) => run && !over).forEach(reroute);
  function follow(runs) {
    const live = new Map(runs.map(run => [run.id, run]));
    for (const river of rivers) {
      if (river.over || !river.run) continue;
      river.run = live.get(river.run.id) || river.run;
      river.over = !live.has(river.run.id);
    }
  }

  // --- What the hand is over.
  function pointedAt() {
    if (!pointer) return null;
    const aspect = canvas.width / canvas.height, apart = ([x, y]) => Math.hypot((x - pointer.x) * aspect, y - pointer.y);
    let best = null, least = .042;
    for (const river of rivers) {
      if (!river.run || river.over) continue;
      const { points, x, y } = PLACES[river.spot];
      const near = [[x, y], ...(river.fire > .1 ? [[x, y - 30], [x, y - 62]] : [])];
      for (let i = 2; i < Math.min(points.length, 14); i += 2) near.push([points[i], points[i + 1]]);
      const d = Math.min(...near.map(point => apart(engine.project(point))));
      if (d < least) [best, least] = [{ river }, d];
    }
    for (const { run, stone } of stones.names) {
      const { x, y, wide, tall } = stone.place;
      if (stone.high > .5 && inside(pointer.x, pointer.y, boxOf(x, y, wide, tall))) return { run, stone };
    }
    return best;
  }
  // Lava runs from the hand by whichever way is down.
  function pourFrom(dt) {
    owed = hand ? owed + dt * 60 : 0;
    for (; owed > 1; owed--) {
      const [x, y] = engine.unproject(hand.x, hand.y);
      drops.push({ x: x + (Math.random() - .5) * 12, y: y + (Math.random() - .5) * 6, vx: 0, vy: 20, age: 0, size: 5 + Math.random() ** 2 * 11, quick: .7 + Math.random() * .6, seed: Math.random() * 9 });
      if (Math.random() < .12) sparks.throw([x, y], 90, 1.2, { size: 4, life: 1 });
    }
    drops = drops.filter(drop => {
      const ground = engine.ground(drop.x, drop.y), t = (drop.age += dt) / 6;
      if (t > 1 || !ground) return false;
      // Each finds its own way down, and spreads out as it slows.
      const pace = 128 * drop.quick * (1 - t * .75), ease = 1 - Math.exp(-dt * 7), [dx, dy] = ground.down;
      const stray = (Math.sin(drop.seed * 7 + drop.age * 1.9) + Math.sin(drop.seed * 13 + drop.age * 3.7)) * 15;
      drop.vx += (dx * pace - dy * stray - drop.vx) * ease;
      drop.vy += (dy * pace + dx * stray * .4 - drop.vy) * ease;
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
      // Lava that runs across lies on flat ground, which is seen from the side.
      // It is smaller far off, in the middle and high up.
      const flat = Math.abs(drop.vx) / (Math.abs(drop.vx) + Math.abs(drop.vy) + 1), near = clamp(Math.max((drop.y - 640) / 280, (Math.abs(drop.x - MIDDLE) - 480) / 150));
      const size = drop.size * mix(.55, 1.05, near) * (1 + t * .9) * Math.min(1, (1 - t) * 4);
      engine.add('drops', drop.x, drop.y, size * (1 + flat * .5), size * (1 - flat * .5), 1 - t * .6, 0);
      return true;
    });
    if (hand) engine.add('lamps', ...engine.unproject(hand.x, hand.y), 150, .7, 1, .5, .16, .7);
    return drops.length > 0;
  }

  // --- One moment of it. Says whether anything is on the move.
  function step(dt) {
    now += dt;
    engine.clear();
    const ready = due.filter(({ at }) => at <= now);
    due = due.filter(({ at }) => at > now);
    for (const { what } of ready) what();
    let moving = due.length > 0;
    const go = (from, to, pace) => {
      moving ||= Math.abs(to - from) > .01;
      return from + (to - from) * (1 - Math.exp(-dt * pace));
    };
    followLight();

    // The volcano, as big as the merges have made it.
    engine.grown = 1 + GROWS * size;
    const t = now - erupted, [cx, cy] = crater();
    const e = t < 0 || t > ERUPTION_S ? 0 : smooth(clamp(t / .7)) * (1 - smooth(clamp((t - 4.6) / 5)));
    const hangs = t >= 0 && t < ASH_S;
    engine.ash = hangs ? [820 * (1 - Math.exp(-t / 2)), (t - 5.4) * 90 - 150, smooth(clamp(t / .5)) * (1 - smooth(clamp((t - 9) / 8))), e] : [0, 0, 0, 0];
    // Two soft flashes an eruption, never a strobe.
    flash *= Math.exp(-dt * 4.5);
    for (const [when, much] of [[1.3, .3], [3.1, .2]]) if (t - dt < when && t >= when) flash = much;
    engine.flash = flash;
    quake *= Math.exp(-dt * .75);
    engine.shake = [Math.sin(now * 41) * quake * 2.2, Math.sin(now * 53) * quake * 1.6 - quake * 1.6];
    sparks.plume(now, dt, engine, [cx, cy], 1 - engine.ash[2]);
    if (e > .01) erupt(e, t, dt, [cx, cy]);
    for (const slope of slopes) {
      slope.open = t > slope.after && t < 6.5;
      slope.heat = go(slope.heat, slope.open ? 1 : 0, slope.open ? 2 : .22);
      slope.fresh = go(slope.fresh, slope.open || slope.heat > .12 ? 1 : 0, 1.4);
      move(slope, dt);
    }
    if (t > 6.5) slopes = slopes.filter(slope => slope.fresh > .02);

    // The rivers and their fires.
    const crowded = smooth(clamp((rivers.length - 8) / 30));
    let fires = 0;
    for (const river of rivers) {
      const { run, spot } = river, waiting = run?.state === 'waiting', { x, y } = PLACES[spot];
      if (!run && now - river.since > PENDING_S) river.over = true;
      const runs = river.open && !river.over;
      river.heat = go(river.heat, !runs ? 0 : waiting ? .62 : 1, runs ? 1.6 : .4);
      river.fresh = go(river.fresh, runs || river.heat > .14 ? 1 : 0, 1.8);
      river.fire = go(river.fire, runs && waiting ? 1 : 0, 1.8);
      if (move({ ...river, open: runs }, 0)) moving = true;
      const flowing = { spot, reach: river.reach, drained: river.drained, open: runs, heat: river.heat };
      move(flowing, dt);
      [river.reach, river.drained] = [flowing.reach, flowing.drained];
      if (river.fire > .02 && fires++ < FIRES) burn([x, y], river.fire, mix(1, .62, crowded), spot);
    }
    rivers = rivers.filter(river => !river.over || !(spent(river) || river.fresh < .02) || river.fire > .02);
    chart([...slopes, ...rivers.filter(({ fresh }) => fresh > .004)], engine.streams);
    moving = pourFrom(dt) || moving;

    flight ??= flights.shift() ?? null;
    let ember = null;
    if (flight) {
      const { from, to, seconds, high } = flight, part = Math.min(1, flight.t += dt / seconds), k = part * part * .35 + part * .65;
      ember = [mix(from[0], to[0], k), mix(from[1], to[1], k) - Math.sin(Math.PI * part) * high];
      const strong = Math.min(1, part * 8);
      engine.add('pieces', ...ember, 46, 46, 0, 0, 0, 0, 1, .66, .28, strong, 5, 0, 0, 0);
      engine.add('lamps', ...ember, 210, 1, 1, .5, .16, .9 * strong);
      for (let i = 0; i < 3; i++) sparks.add({ kind: 'spark', x: ember[0], y: ember[1], vx: (Math.random() - .5) * 30, vy: (Math.random() - .5) * 24, life: .5 + Math.random() * .9, size: 4 + Math.random() * 9, fall: 36 });
      if (part === 1) {
        land(flight);
        flight = null;
      }
    }

    // The picture goes back for a crowd and for a river that is off its side.
    moving = glide.move(needed(), dt) || moving;
    engine.zoom = mix(1, FURTHEST, clamp(glide.value));
    box.style.transform = `translate(${(-engine.shake[0] / 16.72).toFixed(3)}%, ${(engine.shake[1] / 9.41).toFixed(3)}%) scale(${engine.zoom.toFixed(5)})`;
    moving = stones.frame(now, dt, engine, ({ place }, pace) => {
      quake = Math.max(quake, .12 * pace);
      if (Math.random() < dt * 16) sparks.puff([place.x + (Math.random() - .5) * place.wide, place.y], { size: 26, life: 1.8, thick: .55, sort: Math.random() < .4 ? 2 : 0 });
      if (Math.random() < dt * 24) sparks.throw([place.x + (Math.random() - .5) * place.wide, place.y - 4], 95, .9, { size: 4, life: 1.1 });
    }) || moving;
    sparks.frame(dt, engine, [cx, cy]);

    const calling = rivers.find(river => river.fire > .3 && river.named > now), stand = stageBox();
    const look = pointer && now - pointed < 4 ? [pointer.x, pointer.y] : ember ? engine.project(ember)
      : e > .05 ? engine.project([cx, cy - 150]) : calling ? engine.project([PLACES[calling.spot].x, PLACES[calling.spot].y - 40]) : null;
    mood.look = look && { x: (look[0] - stand.x) / stand.w, y: (look[1] - stand.y) / stand.h };
    mood.awe = e;
    showNames();
    hands?.tick(performance.now());
    return moving || Boolean(flight || hand || hangs) || quake > .02 || rex.petted() || now - mood.hopped < 1.6;
  }
  function erupt(e, t, dt, [x, y]) {
    const beat = .82 + .18 * Math.sin(now * 13) * Math.sin(now * 7.3);
    PARTS.fountains.forEach((sheet, i) => {
      const tall = (i ? 190 : 215) * e * (beat + .12 * Math.sin(now * 9 + i * 2)) * engine.grown, much = .5 + .5 * Math.sin(now * 5 + i * Math.PI);
      engine.add('pieces', x + 2, y + 10, tall * .5, tall, ...cut(sheet), 1, 1, .9, e * (.35 + .6 * much), 3, 0, 0, 0);
    });
    engine.add('lamps', x, y - 60, 1050, .72, 1, .4, .13, (.95 * beat + flash * 2.4) * e);
    engine.add('lamps', x, y - 20, 260, 1, 1, .55, .2, 1.1 * beat * e);
    for (let owes = dt * 85 * e; Math.random() < owes; owes--) sparks.throw([x + (Math.random() - .5) * 26, y], 260, .5, { size: 6 });
    if (t > .5 && t < 4.4 && Math.random() < dt * 4.5) sparks.throw([x, y], 330, .85, { size: 11, life: 3.6, fall: 125, trail: true });
  }
  function burn([x, y], fire, scale, seed) {
    const stands = y > 745 || (engine.ground(x, y - 24)?.air ?? 0) > .4, tall = 112 * scale * fire, flicker = .85 + .15 * Math.sin(now * 9 + seed) * Math.sin(now * 5.3 + seed * 2);
    engine.add('lamps', x, y - tall * .4, 230 * scale, .8, 1, .48, .15, .85 * fire * flicker);
    if (stands) engine.add('pieces', x, y + 9 * scale, 52 * scale, 37 * scale, ...cut(PARTS.pyre[0]), 1, 1, 1, 0, 1, 0, 0, 0);
    for (let i = 0; i < 2; i++) {
      const sheet = PARTS.flames[(seed + i * 2) % PARTS.flames.length], high = tall * (i ? .82 : 1);
      engine.add('pieces', x + (i ? 5 : -2) * scale, y + (stands ? 0 : 5) * scale, high * .46, high, ...cut(sheet), 1, 1, 1, Math.min(1, fire * 1.2) * (i ? .8 : 1), 2, 0, 0, (seed * .37 + i * .5) % 1);
    }
    if (Math.random() < .06) sparks.ember([x, y - tall * .5], 9, 2.2);
  }
  function showNames() {
    const over = pointedAt(), list = [];
    const put = ([x, y], own, tag) => {
      const [px, py] = engine.project([x, y]);
      list.push({ x: px, y: py, own, ...tag });
    };
    const named = rivers.filter(river => river.run && !river.over && river.named > now).sort((a, b) => b.named - a.named).slice(0, TAGS);
    if (over?.river && !named.includes(over.river)) named.push(over.river);
    for (const { run, spot, fire } of named) {
      const { x, y } = PLACES[spot], waiting = run.state === 'waiting', tall = fire > .1 ? 104 : 16;
      put([x, y - tall / 2], boxOf(x, y + 8, 44, tall), { key: 'run ' + run.id, text: (waiting ? 'Needs you: ' : '') + run.title, kind: waiting ? 'waiting' : '', below: true });
    }
    const fresh = risen && risenUntil > now, place = fresh ? risen : over?.stone?.place;
    if (place) {
      const what = fresh ? merges.name : { text: 'Merged: ' + over.run.title };
      // Under a stone behind the rex, whose name would lie across it.
      put([place.x, place.y - place.tall], boxOf(place.x, place.y, place.wide, place.tall + 6), { key: 'merged', kind: 'merged', below: place.x > 1800, ...what });
    }
    tags.show(list, [bar, ...notes, ...hit().map(({ x, y, w, h }) => ({ x: x - w, y: y - h, w: w * 2, h: h * 2 }))]);
  }

  return {
    // What a test asks about.
    engine, stones, places: PLACES, get rivers() { return rivers; },
    resize: engine.resize,
    room(places) {
      ({ bar, notes } = places);
      // Once a note that is being dragged has come to rest.
      due = due.filter(({ what }) => what !== rerouteAll);
      after(1.5, rerouteAll);
    },
    begin({ runs, ...reading }, kept) {
      hands?.stop();
      hands = null;
      ({ now, rivers } = kept || { now, rivers: [] });
      framed = -1;
      due = [];
      slopes = [];
      flights = [];
      drops = [];
      flight = risen = null;
      sparks.clear();
      merges = createMergeGroup();
      coming = quake = flash = 0;
      erupted = mood.hopped = -Infinity;
      size = growth(reading.merges);
      const live = new Map(runs.map(run => [run.id, run]));
      rivers = rivers.filter(({ run }) => !run || live.has(run.id));
      for (const river of rivers) if (river.run) river.run = live.get(river.run.id);
      settle(runs, true);
      rerouteAll();
      stones.begin(reading, place => !notes.some(note => inside(...engine.project([place.x, place.y - place.tall * .8]), note)), kept?.stones);
      dress();
      glide.jump(needed());
      step(0);
    },
    // One frame of everything, so that nothing is made ready in sight.
    async warm() {
      engine.render(now, 0);
      rex.render(now, mood);
      return true;
    },
    shown() { hands ??= touch?.(canvas, this); },
    news({ runs, events, ...reading }) {
      const told = what => events.filter(({ type }) => type === what);
      follow(runs);
      for (const run of urgent(told('started').map(event => event.run))) started(run, runs.length);
      settle(runs);
      for (const river of told('waiting').map(event => riverOf(event.run)).filter(Boolean)) name(reroute(river), 6);
      for (const event of told('merged')) merged(event.runs);
      stones.catchUp(reading, coming);
      // It grows once the smoke has cleared.
      if (told('merged').length) after(ASH_S, () => { size = growth(reading.merges); });
    },
    launch({ x, y }) {
      if (flight) land(flight);
      flight = null;
      const river = flow(null);
      throwEmber(engine.unproject(x, y), river, 1.7, 60);
      flights.unshift(flights.pop());
    },
    frame(dt) {
      const moving = step(dt);
      engine.render(now, dt);
      rex.render(now, mood);
      return moving;
    },
    async save() {
      const open = rivers.filter(river => !river.over).map(river => ({ ...river, open: true, named: 0 }));
      return { now, rivers: open, stones: stones.save() };
    },
    // The reader's hand, in fractions of the view. null takes it away.
    hit, pet: point => {
      const { x, y, w, h } = stageBox();
      rex.pet(point && { x: (point.x - x) / w, y: (point.y - y) / h });
    }, petted: rex.petted, release: rex.release,
    pour(point) { hand = point; },
    // Whether there is ground under it to pour on.
    pours({ x, y }) {
      const [px, py] = engine.unproject(x, y);
      return py > 300 && (engine.ground(px, py)?.air ?? 1) < .5;
    },
    point(at) {
      pointer = at;
      pointed = now;
    },
    destroy() {
      hands?.stop();
      tags.show([]);
      rex.dispose();
      box.remove();
    },
  };
}

// A number that starts and stops softly on its way to a goal.
function createGlide(value = 0) {
  let lead = value;
  const glide = {
    value,
    jump(to) { glide.value = lead = to; },
    // Whether it is still going.
    move(goal, dt) {
      const ease = 1 - Math.exp(-dt * 2.4);
      lead += (goal - lead) * ease;
      glide.value += (lead - glide.value) * ease;
      return Math.abs(goal - glide.value) > .004;
    },
  };
  return glide;
}
