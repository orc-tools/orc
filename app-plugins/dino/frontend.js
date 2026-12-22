// Project Home owns the backdrop. Pointer feedback lives above the page.
import { extendProjectComposer } from '/js/activity.js';
import { defineFunMode } from '/js/fun-modes.js';
import { createWorld } from '/theme-kit/3/world.js';

const DINO_HOME_ID = 'dino-jungle';
const DINO_PEBBLE_COUNT = 5;
const DINO_TINTS = ['var(--muted)', 'var(--dino-lava)', 'var(--border)', 'var(--dino-ember)', 'var(--accent)'];
const DINO_WORDS = ['RAWR!', 'stomp', 'rawr~', 'CHOMP', 'thud', 'RAWR~'];
// A burst is the track, a ring of dust, the pebbles and a word. Each piece
// removes itself when its animation ends, which never happens while
// animations are suppressed (forced colours, print), so cap the pile. A
// steady held trail stays under it: see whileFunPress in fun-modes.js.
const DINO_BURST_SIZE = DINO_PEBBLE_COUNT + 3;
const DINO_BURST_CAP = DINO_BURST_SIZE * 6;
const DINO_ROARS = ['RAWR!', 'so fast!', 'RAWR~', 'stomp stomp!'];
// The orc looking out of a tyrannosaur's open jaws, back plates on its crown.
const DINO_FAVICON = 'data:image/svg+xml,' + encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>"
  + "<path d='M17 14 21 3l6 9zM29 11l4-9 5 9zM41 13l6-9 2 11z' fill='#f0803c' stroke='#23160f' stroke-width='2.4' stroke-linejoin='round'/>"
  + "<path d='M32 9C15 9 4 21 4 37c0 14 12 24 28 24s28-10 28-24C60 21 49 9 32 9z' fill='#534c5c' stroke='#23160f' stroke-width='3' stroke-linejoin='round'/>"
  + "<circle cx='17' cy='21' r='3.4' fill='#fffbea' stroke='#23160f' stroke-width='1.8'/><circle cx='47' cy='21' r='3.4' fill='#fffbea' stroke='#23160f' stroke-width='1.8'/>"
  + "<circle cx='17.6' cy='21.4' r='1.4' fill='#23160f'/><circle cx='46.4' cy='21.4' r='1.4' fill='#23160f'/>"
  + "<circle cx='32' cy='41' r='17' fill='#23160f'/>"
  + "<path d='M17.5 33l3.5 6 3.2-7.6 3.6 6.4 4.2-7 4.2 7 3.6-6.4 3.2 7.6 3.5-6' fill='#fffbea' stroke='#23160f' stroke-width='1.4' stroke-linejoin='round'/>"
  + "<circle cx='32' cy='44' r='11.5' fill='#f7a855' stroke='#271c25' stroke-width='2'/>"
  + "<circle cx='27.6' cy='42' r='1.8' fill='#271c25'/><circle cx='36.4' cy='42' r='1.8' fill='#271c25'/>"
  + "<path d='M27.6 50l1.4-4 1.4 4zM33.6 50l1.4-4 1.4 4z' fill='#fff8ec' stroke='#271c25' stroke-width='1'/>"
  + '</svg>',
);
let dinoWordTurn = 0;
let dinoStepTurn = 0;
// Where the last track of a held press went, and which way it pointed.
let dinoLastStep = null;

// A press that strokes the rex or pours lava leaves no footprints.
let dinoHandBusy = false;
// One volcano for every computer's runs. The key also keeps its seen merges separate
// from old project paths, including the empty path for No project.
let dinoWorld = null, dinoSessions = null, leaveDinoComposer = null;

function followDinoComposer(composer) {
  const total = document.createElement('span');
  total.className = 'dino-total';
  const number = document.createTextNode('');
  const scope = document.createElement('span');
  total.append(number, scope);
  composer.tray.closest('.nc-scroll').append(total);
  const life = new AbortController();
  function refresh() {
    dinoSessions = composer.allSessions();
    total.hidden = !dinoSessions;
    if (!dinoSessions) return;
    const count = dinoSessions.filter(({ state }) => state === 'working' || state === 'waiting').length;
    number.data = count + (count === 1 ? ' active run' : ' active runs');
    const computers = composer.countedComputers();
    scope.textContent = computers.length === 1 && computers[0].current ? ' on this computer'
      : ' on ' + computers.length + (computers.length === 1 ? ' computer' : ' computers');
  }
  // Supply the same snapshot to the world's listeners, whichever mounted first.
  for (const type of ['orc:runs', 'orc:settled-changed', 'orc:linked-runs']) {
    document.addEventListener(type, refresh, { capture: true, signal: life.signal });
  }
  refresh();
  return {
    dispose() {
      life.abort();
      total.remove();
      dinoSessions = null;
    },
  };
}

function stopDinoWorld() {
  dinoWorld?.stop();
  dinoWorld = null;
}

// Rebuilding the composer replaces its entire subtree. Retire the previous
// observer and renderer even if its module or painting is still in flight.
function dinoHomeLayer({ piece, zap }) {
  stopDinoWorld();
  const home = document.createElement('div');
  home.id = DINO_HOME_ID;
  home.setAttribute('aria-hidden', 'true');
  const mount = piece('dino-stage');
  home.append(mount);
  if (typeof IntersectionObserver !== 'undefined') {
    dinoWorld = createWorld({
      home,
      projectSessions: () => dinoSessions,
      currentProject: () => 'dino:computers',
      grow: async gpu => (await import('./scene.bundle.js')).growCaldera(gpu, (canvas, world) => petRex(canvas, world, zap)),
      today: () => watchLedge(mount, zap),
    });
  }
  return home;
}

// The scenery and the sticky-note board share the view, and the board lies over
// the rex. Listening on the view leaves notes and buttons their own presses.
const DINO_OPEN_GROUND = '#new-view, .nc-scroll, .nc-notes';
const DINO_HEART_MS = 360;

// Petting, for as long as one live scene stands on the ledge. On the living Home
// a press beside the rex pours lava, and the rex watches the pointer.
function petRex(mount, scene, zap) {
  const view = mount.closest('#new-view');
  const controller = new AbortController();
  const { signal } = controller;
  const hearts = document.createElement('div');
  hearts.className = 'dino-hearts';
  mount.after(hearts);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'dino-pet';
  button.setAttribute('aria-label', 'Pet the dinosaur');
  view.append(button);
  let pointer = null, use = null, lastHeart = -Infinity, turn = 0;

  function place() {
    const [head] = scene.hit();
    const box = mount.getBoundingClientRect(), frame = view.getBoundingClientRect();
    button.style.left = box.left - frame.left + (head.x - head.w) * box.width + 'px';
    button.style.top = box.top - frame.top + (head.y - head.h) * box.height + 'px';
    button.style.width = head.w * 2 * box.width + 'px';
    button.style.height = head.h * 2 * box.height + 'px';
  }
  function handAt(event) {
    const box = mount.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
  }
  const onGround = event => event.target.matches(DINO_OPEN_GROUND);
  function overRex(event) {
    if (!onGround(event)) return false;
    const { x, y } = handAt(event);
    return scene.hit().some(oval => Math.hypot((x - oval.x) / oval.w, (y - oval.y) / oval.h) <= 1);
  }
  // What a press here would do, if anything.
  function useAt(event) {
    if (overRex(event)) return scene.pet;
    return onGround(event) && scene.pours?.(handAt(event)) ? scene.pour : null;
  }
  function letGo() {
    if (pointer === null) return;
    pointer = null;
    dinoHandBusy = false;
    scene.release();
    scene.pour?.(null);
  }
  view.addEventListener('pointerdown', event => {
    if (event.button > 0 || pointer !== null) return;
    use = useAt(event);
    if (!use) return;
    pointer = event.pointerId;
    dinoHandBusy = true;
    use(handAt(event));
  }, { signal });
  // Rubbing must not select the page's text or take the prompt's focus.
  view.addEventListener('mousedown', event => {
    if (event.button === 0 && useAt(event)) event.preventDefault();
  }, { signal });
  view.addEventListener('pointermove', event => {
    if (pointer === null) view.classList.toggle('dino-over-rex', overRex(event));
    scene.point?.(onGround(event) ? handAt(event) : null);
  }, { passive: true, signal });
  view.addEventListener('pointerleave', () => {
    view.classList.remove('dino-over-rex');
    scene.point?.(null);
  }, { signal });
  document.addEventListener('pointermove', event => {
    if (event.pointerId === pointer) use(handAt(event));
  }, { passive: true, signal });
  for (const end of ['pointerup', 'pointercancel']) {
    document.addEventListener(end, event => { if (event.pointerId === pointer) letGo(); }, { signal });
  }
  window.addEventListener('blur', letGo, { signal });
  button.addEventListener('focus', place, { signal });
  button.addEventListener('click', () => {
    scene.pet();
    if (pointer === null) scene.release();
  }, { signal });
  place();

  return {
    // Hearts rise off the head while it is petted, a purr among them.
    tick(now) {
      if (document.activeElement === button) place();
      if (!scene.petted() || now - lastHeart < DINO_HEART_MS) return;
      if (now - lastHeart > DINO_HEART_MS * 4) turn = 0;
      lastHeart = now;
      const [head] = scene.hit();
      const at = (across, up) => ({
        '--x': (head.x + head.w * across) * mount.clientWidth + 'px',
        '--y': mount.offsetTop + (head.y - head.h * up) * mount.clientHeight + 'px',
      });
      if (turn % 5 === 0) hearts.append(zap('dino-purr', 'prrr~', at(-.5, 1)));
      hearts.append(zap('dino-heart', {
        ...at([.55, 0, .8, .2][turn % 4], 1),
        '--dx': [12, -3, 18, 4][turn % 4] + 'px',
        '--size': [16, 13, 12][turn % 3] + 'px',
        '--tint': turn % 2 ? 'var(--dino-lava)' : 'var(--dino-ember)',
      }));
      turn++;
    },
    stop() {
      letGo();
      controller.abort();
      view.classList.remove('dino-over-rex');
      hearts.remove();
      button.remove();
    },
  };
}

function watchLedge(mount, zap) {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false, stopped = false, loading = false, failed = false;
  let scene, petting, frame, last = 0, elapsed = 0;
  const active = () => visible && !document.hidden && !stopped && !failed && mount.isConnected
    && !reduced.matches && !root.hasAttribute('data-animations-off');
  function clear() {
    cancelAnimationFrame(frame);
    mount.querySelector('canvas')?.removeEventListener('webglcontextlost', fallback);
    petting?.stop();
    petting = null;
    scene?.dispose();
    scene = null;
    mount.classList.remove('dino-live');
    last = 0;
  }
  function fallback() {
    failed = true;
    clear();
  }
  function draw(now) {
    if (!active()) return clear();
    // A quiet 24 fps idle, without catching up after a tab was hidden. Under a
    // hand every frame is drawn, so the head keeps up with it.
    if (!last || now - last >= 40 || scene.petted()) {
      if (last) elapsed += Math.min((now - last) / 1000, .1);
      last = now;
      scene.render(elapsed);
      if (!mount.classList.contains('dino-live')) mount.classList.add('dino-live');
      petting ||= petRex(mount, scene, zap);
      petting.tick(now);
    }
    frame = requestAnimationFrame(draw);
  }
  async function update() {
    if (!active()) return clear();
    if (loading || scene) return;
    loading = true;
    try {
      const { createCaldera } = await import('./scene.bundle.js');
      if (!active()) return;
      scene = await createCaldera(mount);
      if (!active() || !scene) return clear();
      mount.querySelector('canvas').addEventListener('webglcontextlost', fallback, { once: true });
      draw(performance.now());
    } catch {
      // No WebGL, or a lost context: the prerendered rex stays on its ledge.
      fallback();
    } finally {
      loading = false;
    }
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  observer.observe(mount);
  const motion = new MutationObserver(update);
  motion.observe(root, { attributes: true, attributeFilter: ['data-animations-off'] });
  reduced.addEventListener('change', update);
  document.addEventListener('visibilitychange', update);
  return () => {
    stopped = true;
    observer.disconnect();
    motion.disconnect();
    reduced.removeEventListener('change', update);
    document.removeEventListener('visibilitychange', update);
    clear();
  };
}

function dinoTracksLayer() {
  const tracks = document.createElement('div');
  tracks.id = 'dino-tracks';
  tracks.setAttribute('aria-hidden', 'true');
  return tracks;
}

// A click stamps one track where the pointer landed, in a ring of dust, and
// kicks pebbles out of it.
function dinoBurst(x, y, { zap, layerWithRoom }) {
  if (dinoHandBusy) return;
  dinoLastStep = { x, y, turn: 0 };
  const tracks = layerWithRoom(DINO_BURST_SIZE);
  if (!tracks) return;
  const at = { '--px': x + 'px', '--py': y + 'px' };
  const word = dinoWordTurn++;
  tracks.append(zap('dino-burst dino-puff', at));
  // Left foot, then right: each click's track toes out the other way.
  tracks.append(zap('dino-burst dino-stomp', { ...at, '--turn': (word % 2 ? 16 : -16) + 'deg', '--tint': DINO_TINTS[(word * 2) % DINO_TINTS.length] }));
  for (let i = 0; i < DINO_PEBBLE_COUNT; i++) {
    // Kicked up and out in a fan, then left to drop.
    const angle = (-160 + i * 35) * Math.PI / 180;
    const reach = 38 + (i % 2) * 16;
    tracks.append(zap('dino-burst dino-pebble', {
      ...at,
      '--dx': Math.round(Math.cos(angle) * reach) + 'px',
      '--dy': Math.round(Math.sin(angle) * reach) + 'px',
      '--spin': (i % 2 ? 1 : -1) * (160 + i * 40) + 'deg',
      '--tint': DINO_TINTS[i % DINO_TINTS.length],
    }));
  }
  tracks.append(zap('dino-burst dino-word', DINO_WORDS[word % DINO_WORDS.length], at));
}

// One small track for a held press's trail. Its toes point the way the
// pointer is going and it falls left then right of that line, so a drag
// leaves a walked trail. A press held still treads on the spot, facing the
// way it last went.
function dinoTrailStep(x, y, { zap, layerWithRoom }) {
  if (dinoHandBusy) return;
  const last = dinoLastStep || { x, y, turn: 0 };
  const moved = Math.hypot(x - last.x, y - last.y) >= 1;
  const turn = moved ? Math.round(Math.atan2(x - last.x, last.y - y) * 180 / Math.PI) : last.turn;
  dinoLastStep = { x, y, turn };
  const tracks = layerWithRoom(1);
  if (!tracks) return;
  const step = dinoStepTurn++;
  tracks.append(zap('dino-burst dino-stomp dino-trail', {
    '--px': x + 'px',
    '--py': y + 'px',
    '--turn': turn + 'deg',
    '--side': step % 2 ? '1' : '-1',
    '--tint': DINO_TINTS[(step * 2) % DINO_TINTS.length],
  }));
}

// Use the streak to keep typing effects repeatable.
function dinoTyping({ kind, streak, fieldRect, spawn }) {
  const side = streak % 2 ? 1 : -1;
  if (kind === 'char') {
    spawn('dino-typed dino-typed-chip', '', {
      '--dx': side * (6 + (streak % 4) * 4) + 'px', '--spin': side * (120 + (streak % 3) * 70) + 'deg',
      '--tint': DINO_TINTS[streak % DINO_TINTS.length],
    });
    if (streak % 2 === 0) spawn('dino-typed dino-typed-print', '', { '--tilt': side * 16 + 'deg' });
  } else if (kind === 'space') {
    spawn('dino-typed dino-typed-ember', '', { '--dx': side * 10 + 'px', '--dy': '-28px' });
  } else if (kind === 'delete') {
    spawn('dino-typed dino-typed-bone', '', { '--dx': side * 8 + 'px', '--spin': side * 60 + 'deg' });
  } else if (kind === 'paste') {
    // An eruption: embers thrown up and out over the caret.
    for (let i = 0; i < 6; i++) {
      const angle = (-160 + i * 28) * Math.PI / 180;
      spawn('dino-typed dino-typed-ember', '', {
        '--dx': Math.round(Math.cos(angle) * 50) + 'px', '--dy': Math.round(Math.sin(angle) * 50) + 'px',
        '--tint': i % 2 ? 'var(--dino-lava)' : 'var(--dino-ember)', '--delay': (i * 0.04).toFixed(2) + 's',
      });
    }
  }
  if (streak % 20 === 0) {
    const x = fieldRect.right - 36;
    spawn('dino-typed dino-typed-rex', '', { '--x': x + 'px', '--y': fieldRect.top + 'px' });
    spawn('dino-typed dino-typed-roar', DINO_ROARS[(streak / 20) % DINO_ROARS.length], {
      '--x': x - 22 + 'px', '--y': fieldRect.top - 4 + 'px',
    });
  }
}

const dinoMode = defineFunMode({
  id: 'dino',
  label: 'Dino',
  blurb: 'Dinosaurs and volcanoes, rawr~',
  favicon: DINO_FAVICON,
  announce: { on: 'Dino mode on. Rawr~', off: 'Dino mode off' },
  layerId: 'dino-tracks',
  zapSelector: '.dino-burst',
  zapCap: DINO_BURST_CAP,
  buildLayer: dinoTracksLayer,
  homeLayerId: DINO_HOME_ID,
  buildHomeLayer: dinoHomeLayer,
  onPaint(on) {
    if (on) {
      leaveDinoComposer ??= extendProjectComposer(followDinoComposer);
      return;
    }
    stopDinoWorld();
    leaveDinoComposer?.();
    leaveDinoComposer = null;
  },
  burst: dinoBurst,
  trail: dinoTrailStep,
  typing: dinoTyping,
});

export const DINO_STORAGE_KEY = dinoMode.storageKey;
export const dinoIsOn = dinoMode.isOn;
export const paintDino = dinoMode.paint;
export const setDino = dinoMode.set;
export const toggleDino = dinoMode.toggle;
export const leaveDino = dinoMode.leave;
export function activate(ctx) {
  return dinoMode.activate(ctx);
}
