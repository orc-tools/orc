import {
  stud, depth, stationFrame, roomPhoto, floorPeriod, landmarkCells,
  workRows, walkJobs, jobMeta, landmarkMeta, spriteCrop, orcStands,
} from './model-space.js';
import { span } from './span.js';
import { workshopFloor } from './workshop-floor.js';
import {
  workPlaces, projects, jobs, workRowFor, worldPoint, stationTile, landmarkTile, roomTiles,
} from './workshop-layout.js';
import { pageBlocks, wallRooms } from './workshop-rooms.js';

// Project the ground and its upright figures through the same tabletop lens.
const lens = 72 * stud;
function ground({ x, z }) {
  const y = z * depth * stud;
  const scale = lens / (lens - y);
  return { x: x * stud * scale, y: y * scale, scale };
}

function place(node, point) {
  const p = ground(point);
  node.style.left = (p.x - stationFrame.width * stud / 2) + 'px';
  node.style.top = (p.y - stationFrame.top * stud) + 'px';
  node.style.transform = 'scale(' + (point.left ? -p.scale : p.scale) + ',' + p.scale + ')';
  node.style.zIndex = String(100 + Math.round(point.z * 2));
}

// Each job has its own sheets, so Home only loads the orcs that are in.
function sheetUrl(kind, job) {
  return new URL('./home-' + kind + '-' + job + '.webp', import.meta.url).href;
}

// A window onto one cell of a sheet, where that cell sits in the station.
function spriteWindow(className, parent, [left, top, width, height]) {
  const element = span('bricks-window ' + className, parent);
  Object.assign(element.style, {
    left: left * stud + 'px', top: top * stud + 'px',
    width: width * stud + 'px', height: height * stud + 'px',
  });
  return element;
}

function stripOf(className, parent, kind, job, rows) {
  const strip = span(className, parent);
  strip.style.backgroundImage = 'url("' + sheetUrl(kind, job) + '")';
  strip.style.backgroundSize = '100% ' + rows * 100 + '%';
  return strip;
}

// The sheet row a seat works from, and how far the orc in it stands off its stud.
function workPose(point) {
  const row = workRows[workRowFor(point.jobName, point.facing)];
  const rows = workRows.filter(other => other.job === row.job);
  const [x, z] = orcStands[row.job][row.facing];
  return {
    job: row.job, facing: row.facing, rows: rows.length, row: rows.indexOf(row),
    x: x * stud, y: z * depth * stud,
  };
}

// Eight stop-motion exposures make one stride along the stud grid.
// Arrivals follow an L-shaped Manhattan path: first straight South (+Z) along
// a stud column, then a crisp 90° pivot straight East (+X) or West (-X) to
// the station stud. While a boot bears weight it never slides on the studs.
function arrive(seat) {
  const walker = span('bricks-arrival', seat.node);
  const stand = workPose(seat.point);
  // A bench that faces the viewer stands in front of the orc walking up to it.
  if (stand.facing === 'S') walker.style.zIndex = '-1';
  const strip = stripOf('bricks-walk-strip', spriteWindow('bricks-walk', walker, spriteCrop.walk),
    'walk', stand.job, 2);
  // Since the parent station flips horizontally when facing West, mirror the
  // South walk leg to keep lighting consistent and East leg stays forward.
  const southSign = seat.point.facing === 'W' ? -1 : 1;
  const legStrides = 2, legExposures = legStrides * 8, total = legExposures * 2;
  const stride = 1.0 * stud;
  const startZ = -legStrides * stride * depth;
  const startX = -legStrides * stride;
  const frames = [];
  const stripFrames = [];
  for (let i = 0; i <= total; i++) {
    const firstLeg = i < legExposures;
    const progress = firstLeg ? i / 8 : (i - legExposures) / 8;
    const tx = firstLeg ? startX : startX + progress * stride;
    const tz = firstLeg ? startZ + progress * stride * depth : 0;
    const flip = firstLeg ? southSign : 1;
    frames.push({
      transform: 'translate(' + (stand.x + tx * (seat.point.facing === 'W' ? -1 : 1)) + 'px,'
        + (stand.y + tz) + 'px) scaleX(' + flip + ')',
      easing: 'steps(1, end)',
    });
    const phase = (i % 8) / 8;
    stripFrames.push({
      transform: 'translateX(' + (-phase * 100) + '%)',
      backgroundPositionY: firstLeg ? '100%' : '0%',
      easing: 'steps(1, end)',
    });
  }
  // Ensure the final frame lands cleanly on the orc's working spot.
  frames[total].transform = 'translate(' + stand.x + 'px,' + stand.y + 'px)';
  stripFrames[total].transform = 'translateX(-87.5%)';
  seat.node.classList.add('bricks-arriving');
  const cycle = 640;
  const duration = legStrides * 2 * cycle;
  const feet = strip.animate(stripFrames, { duration });
  const trip = walker.animate(frames, { duration });
  function stop() {
    trip.onfinish = null;
    trip.cancel();
    feet.cancel();
    walker.remove();
    seat.node.classList.remove('bricks-arriving');
    seat.arrival = null;
  }
  trip.onfinish = stop;
  seat.arrival = { clocks: [feet, trip], stop };
}

function hop(node) {
  node.classList.remove('bricks-hop');
  void node.offsetWidth;
  node.classList.add('bricks-hop');
  clearTimeout(node._hopTimer);
  node._hopTimer = setTimeout(() => node.classList.remove('bricks-hop'), 360);
}

export function buildWorkshop({ panels, projectSessions }) {
  const stage = document.createElement('div');
  stage.id = 'bricks-workshop';
  stage.className = 'bricks-workshop';
  stage.setAttribute('aria-hidden', 'true');
  panels.before(stage);
  const yard = span('bricks-yard', stage);
  yard.style.setProperty('--brick-width', stationFrame.width * stud + 'px');
  yard.style.setProperty('--brick-height', (stationFrame.top + stationFrame.bottom) * stud + 'px');
  yard.style.setProperty('--bricks-contact', stationFrame.top * stud + 'px');
  yard.style.setProperty('--bricks-landmark-size', landmarkCells.length * 100 + '%');
  const bubble = span('bricks-bubble', stage);
  bubble.hidden = true;
  const bubbleTitle = span('bricks-bubble-title', bubble);
  const bubbleMeta = span('bricks-bubble-meta', bubble);

  const view = stage.closest('#new-view');
  const scroller = view.querySelector('.nc-scroll');
  const backdrop = span('bricks-backdrop', view);
  backdrop.setAttribute('aria-hidden', 'true');
  const room = span('bricks-room', backdrop);
  const roomCamera = span('bricks-room-camera', room);
  const horizon = span('bricks-horizon', roomCamera);
  span('bricks-wall', horizon);
  const nooks = wallRooms(horizon);
  const floor = workshopFloor(horizon);
  const fittings = span('bricks-fittings', horizon);
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  const controller = new AbortController();
  const { signal } = controller;
  const seats = new Map(), scenery = new Map();
  let project, newest = 0, primed = false, inView = false, moving = false;
  let walkingSheets;
  let primary, reaction;
  let hovered = null;
  let lastFrame = null;
  const quipIndex = new Map();
  const runTitles = new Map();
  const landmarkQuips = [
    null,
    'Snap! Stud alignment checked.',
    'All locked on the baseplate.',
    'Clutch power: 100%.',
  ];

  function titleForRun(id) {
    const fromSession = runTitles.get(id);
    if (fromSession && fromSession !== id) return fromSession;
    const row = typeof CSS !== 'undefined'
      ? document.querySelector('.run[data-id="' + CSS.escape(id) + '"] .name')
      : null;
    return row?.textContent?.trim() || fromSession || id;
  }

  function showBubble(node, title, meta) {
    if (!node || !stage.clientWidth) {
      bubble.hidden = true;
      return;
    }
    const sRect = stage.getBoundingClientRect();
    const nRect = node.getBoundingClientRect();
    const cx = Math.max(96, Math.min(sRect.width - 96, nRect.left - sRect.left + nRect.width / 2));
    const headY = nRect.top - sRect.top + nRect.height * .16;
    const below = headY < 66;
    const top = below
      ? Math.min(sRect.height - 44, nRect.bottom - sRect.top - nRect.height * .16)
      : Math.max(54, headY);
    bubbleTitle.textContent = title;
    bubbleMeta.textContent = meta;
    bubble.classList.toggle('bricks-bubble-below', below);
    bubble.style.left = cx + 'px';
    bubble.style.top = top + 'px';
    bubble.hidden = false;
  }

  function updateHover(next) {
    hovered = next;
    if (!next) {
      bubble.hidden = true;
    } else {
      showBubble(next.node, next.title, next.meta);
    }
    if (lastFrame) {
      floor.frame({ ...lastFrame, hoverTile: next?.tile || null });
    }
  }

  function burstStuds(node) {
    if (!moving) return;
    const sRect = stage.getBoundingClientRect();
    const nRect = node.getBoundingClientRect();
    const cx = nRect.left - sRect.left + nRect.width / 2;
    const cy = nRect.top - sRect.top + nRect.height * .36;
    for (let i = 0; i < 4; i++) {
      const pop = span('bricks-pop-stud', stage);
      pop.style.left = cx + 'px';
      pop.style.top = cy + 'px';
      pop.style.setProperty('--bricks-piece', ((i * 2) % 8) * 100 / 7 + '%');
      pop.style.setProperty('--bricks-dx', ((i % 2 ? 1 : -1) * (16 + i * 7)) + 'px');
      pop.style.setProperty('--bricks-dy', (-24 - i * 4) + 'px');
      setTimeout(() => pop.remove(), 520);
    }
  }

  function station(id, slot) {
    const point = workPlaces[slot];
    const seat = span('bricks-station', yard);
    seat.dataset.run = id;
    seat.dataset.job = jobs[point.job] || point.jobName;
    seat.dataset.facing = point.facing;
    seat.style.setProperty('--work-time', [1.85, 1.21, 2.24, 2.01, 2.15, 2.40][point.job] + 's');
    seat.style.setProperty('--work-offset', -((slot * .417) % 2) + 's');
    place(seat, worldPoint(point));
    const pose = workPose(point);
    const strip = stripOf('bricks-work-strip', spriteWindow('bricks-work', seat, spriteCrop.work),
      'work', pose.job, pose.rows);
    strip.style.backgroundPositionY = pose.row * 100 / Math.max(1, pose.rows - 1) + '%';

    const hit = span('bricks-hit', seat);
    hit.addEventListener('mouseenter', () => {
      const meta = jobMeta[point.jobName] || { label: point.jobName, line: '' };
      updateHover({
        node: seat,
        tile: stationTile(point),
        title: titleForRun(id),
        meta: meta.label + ' · Click to open',
      });
    }, { signal });
    hit.addEventListener('mouseleave', () => {
      if (hovered?.node === seat) updateHover(null);
    }, { signal });
    hit.addEventListener('click', ev => {
      ev.stopPropagation();
      hop(seat);
      burstStuds(seat);
      location.hash = encodeURIComponent(id);
    }, { signal });
    return { node: seat, slot, point };
  }

  function makeLandmark(build, key) {
    const node = span('bricks-landmark', yard);
    node.dataset.build = build.kind;
    node.style.backgroundPositionX = landmarkCells.indexOf(build.kind) * 100 / (landmarkCells.length - 1) + '%';
    place(node, { x: build.x, z: build.z, left: false });
    const hit = span('bricks-hit bricks-landmark-hit', node);
    const info = landmarkMeta[build.kind] || { label: build.kind, line: 'Snapped onto the grid.' };
    hit.addEventListener('mouseenter', () => {
      const idx = quipIndex.get(key) || 0;
      const line = landmarkQuips[idx] || info.line;
      updateHover({ node, tile: landmarkTile(build), title: info.label, meta: line });
    }, { signal });
    hit.addEventListener('mouseleave', () => {
      if (hovered?.node === node) updateHover(null);
    }, { signal });
    hit.addEventListener('click', ev => {
      ev.stopPropagation();
      hop(node);
      burstStuds(node);
      const nextIdx = ((quipIndex.get(key) || 0) + 1) % landmarkQuips.length;
      quipIndex.set(key, nextIdx);
      updateHover({
        node,
        tile: landmarkTile(build),
        title: info.label,
        meta: landmarkQuips[nextIdx] || info.line,
      });
    }, { signal });
    return node;
  }

  function fit() {
    if (!stage.clientWidth || !stage.clientHeight) return;
    const crew = [...seats.values()].map(seat => worldPoint(seat.point));
    const builds = [...scenery.values()].map(entry => entry.build);
    // Keep the room framed around the first bench even when nobody is working.
    const points = !crew.length ? [worldPoint(workPlaces[0])] : crew.length === 1 ? crew : crew.concat(builds);
    const spots = points.map(ground);
    const topClearance = builds.some(b => b.kind !== 'bricks') ? 4.85 : 4.2;
    const left = Math.min(...spots.map(p => p.x - 4.75 * stud * p.scale));
    const right = Math.max(...spots.map(p => p.x + 4.75 * stud * p.scale));
    const top = Math.min(...spots.map(p => p.y - topClearance * stud * p.scale));
    const bottom = Math.max(...spots.map(p => p.y + 2.15 * stud * p.scale));
    const headroom = Math.min(38, stage.clientHeight * .12);
    const floorHeight = stage.clientHeight - headroom;
    const zoom = Math.min(seats.size <= 1 ? 1.66 : 1.48, (stage.clientWidth - 12) / (right - left),
      (floorHeight - 8) / (bottom - top));
    const x = (stage.clientWidth - (left + right) * zoom) / 2;
    const y = headroom + (floorHeight - (top + bottom) * zoom) / 2;
    const camera = 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')';
    yard.style.transform = roomCamera.style.transform = camera;
    const reach = Math.max(view.clientWidth, view.clientHeight + stage.clientHeight) / zoom
      + Math.max(Math.abs(left), Math.abs(right), Math.abs(top), Math.abs(bottom));
    room.style.setProperty('--room-reach', Math.ceil(reach / (stud * 4) + 2) * stud * 4 + 'px');
    // Stand the wall between two rows of studs behind the farthest figure, so
    // the back row is whole.
    const backZ = Math.floor(Math.min(...points.map(p => p.z)) - 7) - .5;
    const back = ground({ x: 0, z: backZ });
    horizon.style.transform = 'translateY(' + back.y + 'px)';
    const tile = floorPeriod * stud * back.scale;
    horizon.style.setProperty('--bricks-floor-size', tile + 'px ' + tile * depth * back.scale + 'px');

    const activeRooms = new Set([...seats.values()].map(seat => seat.point.room));
    const tiles = seats.size ? roomTiles(activeRooms, seats.size) : [];

    // The original photo crops the workbench and shelves at its left and
    // right edges. Keep those cuts at the edges of the pane at every zoom.
    const print = Math.min(.42 + zoom * .34, view.clientWidth * .35 / roomPhoto.wingWidth) / zoom;
    horizon.style.setProperty('--bricks-wall-size', roomPhoto.wallWidth * print + 'px ' + roomPhoto.wallHeight * print + 'px');
    const stageBox = stage.getBoundingClientRect(), pane = view.getBoundingClientRect();
    const roomLeft = (pane.left - stageBox.left - x) / zoom;
    const bleed = 72 / zoom;
    lastFrame = {
      left: roomLeft - bleed,
      width: view.clientWidth / zoom + 2 * bleed,
      height: (view.clientHeight + stage.clientHeight - y) / zoom - back.y + bleed,
      zoom,
      back: back.scale,
      backY: back.y,
      distance: lens * back.scale,
      lens,
      tiles,
    };
    floor.frame({ ...lastFrame, hoverTile: hovered?.tile || null });
    fittings.style.left = roomLeft + 'px';
    fittings.style.width = view.clientWidth / zoom + 'px';
    fittings.style.height = (roomPhoto.bottom - roomPhoto.top) * print + 'px';
    fittings.style.bottom = -(roomPhoto.bottom - roomPhoto.horizon) * print + 'px';
    fittings.style.setProperty('--bricks-wing', roomPhoto.wingWidth * print + 'px');
    alignRoom();
    // Measure from the top of the page, so scrolling never moves a room.
    const floorY = stageBox.top - pane.top + scroller.scrollTop + y + zoom * back.y;
    nooks.frame({
      pane: { w: view.clientWidth, h: view.clientHeight },
      floorY,
      course: roomPhoto.wallHeight / roomPhoto.wallCourses * print * zoom,
      blocks: pageBlocks(view, pane, scroller.scrollTop, floorY),
      print: print * zoom,
      left: roomLeft,
      zoom,
    }, seats.size, primed && moving && !root.hasAttribute('data-orc-shot'));
    if (hovered) showBubble(hovered.node, hovered.title, hovered.meta);
  }

  function alignRoom() {
    const box = stage.getBoundingClientRect(), frame = view.getBoundingClientRect();
    const top = Math.max(-box.height, box.top - frame.top);
    room.style.transform = 'translate(' + (box.left - frame.left) + 'px,' + top + 'px)';
  }

  function populate() {
    if (project === undefined || !inView || view.hidden || document.hidden) return;
    const sessions = projectSessions(project, { workingOnly: true });
    const crew = sessions ? sessions.slice(0, workPlaces.length).reverse() : [];
    const ids = crew.map(run => run.id);
    runTitles.clear();
    for (const run of crew) runTitles.set(run.id, run.title || run.meta?.title || run.id);
    const previousNewest = newest;
    if (crew.length) newest = Math.max(newest, crew.at(-1).startedAt);
    const wanted = new Set(ids);
    if (seats.size === wanted.size && ids.every(id => seats.has(id))) {
      primed = sessions !== null;
      return;
    }
    const occupied = new Set();
    for (const [id, seat] of seats) {
      if (wanted.has(id)) occupied.add(seat.slot);
      else {
        if (hovered?.node === seat.node) updateHover(null);
        seat.arrival?.stop();
        seat.node.remove();
        seats.delete(id);
      }
    }
    let slot = 0;
    // A batch received while Home was closed takes its places together.
    // Leave the last arrivals room to walk down their aisles.
    const entrants = new Set(crew.filter(run => !seats.has(run.id) && run.startedAt >= previousNewest)
      .slice(-4).map(run => run.id));
    for (const id of ids) {
      if (seats.has(id)) continue;
      while (occupied.has(slot)) slot++;
      const seat = station(id, slot++);
      seats.set(id, seat);
      if (moving && primed && entrants.has(id) && ids.length > 1) arrive(seat);
    }
    const first = seats.size ? [...seats.values()].reduce((a, b) => a.slot < b.slot ? a : b).node : null;
    if (first !== primary) {
      primary?.classList.remove('bricks-primary');
      primary?.querySelector('.bricks-work')?.classList.remove('bricks-builder');
      reaction?.remove();
      primary = first;
      primary?.classList.add('bricks-primary');
      primary?.querySelector('.bricks-work').classList.add('bricks-builder');
      reaction = primary && span('bricks-reaction', primary);
    }
    const rooms = new Set([...seats.values()].map(seat => projects[seat.point.room]));
    const wantedBuilds = new Map();
    for (const proj of rooms) {
      wantedBuilds.set(proj.kind + ':' + proj.x + ',' + proj.z, proj);
      if (seats.size >= 2 && proj.extras) {
        for (const extra of proj.extras) {
          wantedBuilds.set(extra.kind + ':' + extra.x + ',' + extra.z, extra);
        }
      }
    }
    for (const [key, entry] of scenery) {
      if (!wantedBuilds.has(key)) {
        if (hovered?.node === entry.node) updateHover(null);
        entry.node.remove();
        scenery.delete(key);
      }
    }
    for (const [key, build] of wantedBuilds) {
      if (!scenery.has(key)) {
        scenery.set(key, { node: makeLandmark(build, key), build });
      }
    }
    stage.toggleAttribute('data-bricks-reframe', primed && moving);
    backdrop.toggleAttribute('data-bricks-reframe', primed && moving);
    fit();
    primed = sessions !== null;
  }

  function motion() {
    const enabled = !still.matches && !root.hasAttribute('data-animations-off');
    moving = enabled && inView && !document.hidden && !view.hidden && !view.matches('[data-design], [data-evals]');
    stage.toggleAttribute('data-bricks-moving', moving);
    backdrop.toggleAttribute('data-bricks-moving', moving);
    nooks.motion(moving);
    if (moving) {
      walkingSheets ||= walkJobs.map(job => Object.assign(new Image(), { src: sheetUrl('walk', job) }));
    }
    if (!moving) {
      stage.removeAttribute('data-bricks-reframe');
      backdrop.removeAttribute('data-bricks-reframe');
    }
    for (const { arrival } of seats.values()) {
      if (!arrival) continue;
      if (!enabled) arrival.stop();
      else for (const clock of arrival.clocks) {
        if (!moving) clock.pause();
        else if (clock.playState === 'paused') clock.play();
      }
    }
    if (!view.hidden) populate();
  }
  const visibility = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    motion();
  });
  visibility.observe(stage);
  const size = new ResizeObserver(fit);
  size.observe(stage);
  size.observe(view);
  size.observe(view.querySelector('.nc-startbar'));
  scroller.addEventListener('scroll', alignRoom, { passive: true, signal });
  const changes = new MutationObserver(motion);
  changes.observe(root, { attributeFilter: ['data-animations-off'] });
  changes.observe(view, { attributeFilter: ['hidden', 'data-evals', 'data-design'] });
  document.addEventListener('orc:runs', populate, { signal });
  document.addEventListener('orc:settled-changed', populate, { signal });
  document.addEventListener('visibilitychange', motion, { signal });
  still.addEventListener('change', motion);

  return {
    update(path) {
      if (project === path) {
        populate();
        return;
      }
      project = path;
      primed = false;
      newest = 0;
      nooks.project(path);
      updateHover(null);
      for (const seat of seats.values()) {
        seat.arrival?.stop();
        seat.node.remove();
      }
      seats.clear();
      primary = reaction = null;
      for (const entry of scenery.values()) entry.node.remove();
      scenery.clear();
      populate();
      if (!seats.size) fit();
    },
    dispose() {
      controller.abort();
      still.removeEventListener('change', motion);
      floor.dispose();
      size.disconnect();
      changes.disconnect();
      visibility.disconnect();
      for (const seat of seats.values()) seat.arrival?.stop();
      backdrop.remove();
      stage.remove();
    },
  };
}
