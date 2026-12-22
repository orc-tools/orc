import { defineFunMode } from '/js/fun-modes.js';
import { reducedMotion } from '/js/motion.js';

let stopHome, stopChat;

function bubbles(count, piece, offset = 0) {
  const field = piece('sporelight-bubbles');
  field.setAttribute('aria-hidden', 'true');
  for (let i = offset; i < count+offset; i++) {
    field.append(piece('sporelight-bubble', {
      left: (i*37+12)%93 + '%',
      top: 25 + (i*23)%72 + '%',
      '--sporelight-size': 4 + (i*7)%15 + 'px',
      'animation-delay': -(i*1.79)%9 + 's',
      'animation-duration': 6 + i%6 + 's',
    }));
  }
  return field;
}

function lights(layer, piece, positions, delay) {
  for (const [i, [x, height]] of positions.entries()) {
    const thread = piece('sporelight-thread', {
      left: x+'%', height: height+'%', 'animation-delay': -i*delay+'s',
    });
    thread.setAttribute('aria-hidden', 'true');
    layer.append(thread);
  }
}

function watchLake(lake, create, onFrame = () => {}) {
  const controller = new AbortController();
  const { signal } = controller;
  let pool, frame, settleTimer, last = 0, time = 1.8, revision = 0;
  const visible = () => lake.isConnected && !document.hidden && lake.clientHeight > 0 && lake.clientWidth > 0;
  function boop() {
    if (!pool) return;
    pool.boop();
    clearTimeout(settleTimer);
    if (reducedMotion()) {
      pool.render(time + .09);
      onFrame(pool);
      settleTimer = setTimeout(() => {
        if (!signal.aborted && pool) {
          pool.render(time);
          onFrame(pool);
        }
      }, 320);
      return;
    }
    time += .03;
    last = performance.now();
    pool.render(time);
    onFrame(pool);
  }
  function tick(now) {
    const step = pool?.booping?.() ? 32 : 50;
    if (now-last >= step) {
      time += Math.min(.1, (now-last)/1000);
      last = now;
      pool.render(time);
      onFrame(pool);
    }
    frame = requestAnimationFrame(tick);
  }

  async function sync() {
    const request = ++revision;
    cancelAnimationFrame(frame);
    if (!visible()) {
      pool?.dispose();
      pool = null;
      return;
    }
    try {
      if (!pool) {
        const scenes = await import('./scene.bundle.js');
        if (request !== revision || signal.aborted || !visible()) return;
        pool = create(scenes, lake);
      }
      await pool.ready;
    } catch {
      // The CSS artwork remains if WebGL or the texture is unavailable.
      if (request === revision) {
        pool?.dispose();
        pool = null;
      }
      onFrame(pool);
      return;
    }
    if (request !== revision || signal.aborted || !visible()) return;
    pool.resize();
    pool.render(time);
    onFrame(pool);
    if (!reducedMotion()) frame = requestAnimationFrame(tick);
  }

  const size = new ResizeObserver(sync);
  size.observe(lake);
  document.addEventListener('visibilitychange', sync, { signal });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', sync, { signal });
  const motion = new MutationObserver(sync);
  motion.observe(document.documentElement, { attributes: true, attributeFilter: ['data-animations-off'] });
  function stop() {
    controller.abort();
    clearTimeout(settleTimer);
    motion.disconnect();
    size.disconnect();
    cancelAnimationFrame(frame);
    pool?.dispose();
    pool = null;
  }
  return { stop, boop, signal, refresh: () => onFrame(pool) };
}

function chatScenery(active, piece) {
  if (!active) {
    stopChat?.();
    stopChat = null;
    return;
  }
  const content = document.getElementById('content');
  if (stopChat || !content) return;
  const layer = piece('sporelight-chat');
  layer.setAttribute('aria-hidden', 'true');
  const shore = piece('sporelight-shore');
  const water = piece('sporelight-water');
  shore.append(water, piece('sporelight-crystals'), piece('sporelight-crystals'),
    piece('sporelight-mushrooms'));
  layer.append(shore);
  lights(layer, piece, [[3,6],[5,14],[8,10],[9,19],[13,15],[16,22],
    [88,12],[86.5,19],[90,8],[92,15],[95,21],[98,11]], 1.77);
  for (const side of ['left', 'right']) {
    const field = bubbles(5, piece, side === 'left' ? 0 : 5);
    field.style[side] = '0';
    layer.append(field);
  }
  // Follow tab changes without observing the stream of transcript edits.
  function mount() {
    const chat = content.querySelector(':scope > .chat');
    if (chat) chat.append(layer);
    else layer.remove();
  }
  mount();
  const watcher = new MutationObserver(mount);
  watcher.observe(content, { childList: true });
  const lake = watchLake(water, (scenes, node) => scenes.lake(node, 'chat'));
  stopChat = () => {
    watcher.disconnect();
    lake.stop();
    layer.remove();
  };
}

function home({ piece }) {
  stopHome?.();
  const layer = document.createElement('div');
  layer.id = 'sporelight-home';
  const lake = piece('sporelight-lake');
  lake.setAttribute('aria-hidden', 'true');
  const boopBtn = document.createElement('button');
  boopBtn.type = 'button';
  boopBtn.className = 'sporelight-boop';
  boopBtn.setAttribute('aria-label', 'Boop the axolotl');
  layer.append(lake, bubbles(18, piece));
  lights(layer, piece, [3,5,7,8,12,16,82,86,88,90,92,99].map((x, i) => [x, 3+(i*5)%13]), .87);
  const view = document.getElementById('new-view');
  if (view) view.append(boopBtn);
  else layer.append(boopBtn);

  let pops = 0;
  function placeBoop(pool) {
    const box = pool?.hit?.();
    const lw = lake.clientWidth, lh = lake.clientHeight;
    if (!box || !lw || !lh) {
      for (const el of [layer, boopBtn]) {
        el.style.removeProperty('--boop-x');
        el.style.removeProperty('--boop-y');
        el.style.removeProperty('--boop-w');
        el.style.removeProperty('--boop-h');
      }
      return;
    }
    const top = lake.offsetTop;
    for (const el of [layer, boopBtn]) {
      el.style.setProperty('--boop-x', Math.round(box.x * lw) + 'px');
      el.style.setProperty('--boop-y', Math.round(top + box.y * lh) + 'px');
      el.style.setProperty('--boop-w', Math.round(box.w * lw) + 'px');
      el.style.setProperty('--boop-h', Math.round(box.h * lh) + 'px');
    }
  }
  function spawnBoopPop() {
    if (reducedMotion() || pops >= 4) return;
    pops++;
    const pop = piece('sporelight-boop-pop');
    pop.setAttribute('aria-hidden', 'true');
    const word = piece('sporelight-boop-word');
    word.textContent = 'boop!';
    pop.append(word);
    for (let i = 0; i < 6; i++) {
      const angle = (-155 + i * 26) * Math.PI / 180;
      const reach = 34 + (i % 2) * 18;
      pop.append(piece('sporelight-boop-drop', {
        '--dx': Math.round(Math.cos(angle) * reach) + 'px',
        '--dy': Math.round(Math.sin(angle) * reach - 44) + 'px',
        '--drop-size': 4 + (i % 3) * 2 + 'px',
        'animation-delay': (i * 22) + 'ms',
      }));
    }
    layer.append(pop);
    setTimeout(() => {
      pop.remove();
      pops = Math.max(0, pops - 1);
    }, 980);
  }
  const animation = watchLake(lake, (scenes, node) => scenes.peeking(node), placeBoop);
  boopBtn.addEventListener('click', () => {
    spawnBoopPop();
    animation.boop();
  }, { signal: animation.signal });

  const bar = document.querySelector('#new-view .nc-startbar');
  const bounds = new ResizeObserver(() => {
    const top = bar ? Math.max(0, bar.getBoundingClientRect().bottom-layer.getBoundingClientRect().top) : 0;
    layer.style.setProperty('--sporelight-start', top+'px');
    layer.style.setProperty('--sporelight-room', Math.max(0,layer.clientHeight-top)+'px');
    animation.refresh();
  });
  if (bar) bounds.observe(bar);
  bounds.observe(layer);
  stopHome = () => {
    animation.stop();
    bounds.disconnect();
    boopBtn.remove();
  };
  return layer;
}

export const { activate } = defineFunMode({
  id: 'sporelight', homeLayerId: 'sporelight-home', buildHomeLayer: home,
  onPaint(active, animate, { piece }) {
    chatScenery(active, piece);
    if (!active) {
      stopHome?.();
      stopHome = null;
    }
  },
});
