// The send-offs: silent full-screen scenes played when you choose a merge or PR
// action on Ship. Off by default in each browser (Settings → Appearance, under
// Reduce animations); when off, Ship actions return an already-ended
// scene immediately. Reduce animations, or the system's reduced motion, holds
// them off whatever the switch says, even for previews. The theme's scene
// module draws the cast; Basics, which has none, draws its word and accent.
import { PHONE_MEDIA } from './layout-media.js';
import { onReducedMotionChange, reducedMotion } from './motion.js';
import { claimScene, playingScene, releaseScene, restoreScroll, sceneLeft, staticBodyChild, stillCopies } from './page-scene.js';
import { SCENES, sceneSpec, seamOutline, sendOffWord } from './scene-poses.js';
import { preloadScenes } from './theme-scenes.js';
import { SEND_OFFS_ENABLED_KEY, onSendOffsChange, sendOffsEnabled, setSendOffsDisabledHook, setSendOffsEnabled } from './send-offs-state.js';
export { SEND_OFFS_ENABLED_KEY, onSendOffsChange, sendOffsEnabled, setSendOffsEnabled };

const SUPPORTED = new Set(['yeet', 'pr']);
const ended = () => ({ shown: Promise.resolve(), finished: Promise.resolve(), cancel() {} });

let activeSendOff = null;

setSendOffsDisabledHook(() => activeSendOff?.cancel());

const canPlay = force => !reducedMotion() && (force || sendOffsEnabled());
export const hasSendOffs = () => canPlay();

onReducedMotionChange(() => { if (reducedMotion()) activeSendOff?.cancel(); });

// Warms the theme's scenes before a button that plays one.
export function preloadSendOffs(theme, { force = false } = {}) {
  if (!canPlay(force)) return Promise.resolve(null);
  return preloadScenes(theme).catch(() => null);
}

// Plays the selected Ship action's send-off silently over the
// page and returns `{shown, finished, cancel}`.
function send(name, { theme, queued = false, word, title: customTitle, force = false } = {}) {
  if (!SUPPORTED.has(name)) return ended();
  if (document.hidden) {
    playingScene()?.cancel();
    return ended();
  }
  if (!canPlay(force)) return ended();

  // Every choreography of one event runs as long, so the deadline needs no theme.
  let spec = SCENES[name];
  let show, finish;
  const shown = new Promise(resolve => { show = resolve; });
  const finished = new Promise(resolve => { finish = resolve; });
  const listeners = new AbortController();
  let stage, layer, frame, gl = null, endedFlag = false;
  const drawing = [];
  const previousFocus = document.activeElement;
  let deadline = setTimeout(() => handle.cancel(), (spec.length + .85) * 1000);

  const handle = {
    shown,
    finished,
    cancel() {
      if (endedFlag) return;
      endedFlag = true;
      clearTimeout(deadline);
      cancelAnimationFrame(frame);
      listeners.abort();
      if (activeSendOff === handle) activeSendOff = null;
      releaseScene(finished);
      while (drawing.length) gl?.deleteSync(drawing.shift());
      stage?.dispose();
      const restoreFocus = layer?.contains(document.activeElement);
      layer?.remove();
      if (restoreFocus && previousFocus?.isConnected) previousFocus.focus();
      show();
      finish();
    },
  };

  activeSendOff = handle;
  claimScene(handle);

  const options = { signal: listeners.signal };
  document.addEventListener('visibilitychange', () => { if (document.hidden) handle.cancel(); }, options);
  window.addEventListener('pagehide', () => handle.cancel(), options);
  window.addEventListener('hashchange', () => handle.cancel(), options);
  // Phone browsers change the viewport height as their toolbars slide in and
  // out. Only a width change moves the sidebar edge the scene is laid out from.
  const width = innerWidth;
  window.addEventListener('resize', () => { if (innerWidth !== width) handle.cancel(); }, options);
  window.addEventListener('keydown', event => { if (event.key === 'Escape') handle.cancel(); }, options);

  const hash = location.hash;
  preloadScenes(theme).then(async module => {
    if (endedFlag || !module || document.hidden || location.hash !== hash) return handle.cancel();
    const left = sceneLeft();
    const selected = module.selected;
    const look = module.sceneLook(selected);
    spec = sceneSpec(name, look);
    layer = document.createElement('div');
    layer.className = 'orc-yeet-scene';
    layer.style.left = `${left}px`;
    layer.setAttribute('role', 'region');
    const caption = queued ? 'Adding to merge queue' : spec.title;
    layer.setAttribute('aria-label', `${word ?? caption} animation`);
    if (selected) layer.dataset.theme = selected;
    for (const [key, value] of [['bg', look.background], ['ink', look.ink], ['glow', look.glow], ['flash', look.flash], ['flash-glow', look.flashGlow]]) {
      layer.style.setProperty(`--orc-scene-${key}`, value);
    }
    // On tall phones the cast scales with the width. Keep Merging just above
    // it, leaving the original headroom for captions that can wrap.
    const wordTop = name === 'yeet' && !queued && !word && matchMedia(PHONE_MEDIA).matches
      ? 'max(9%, 50% - 55vw)' : '9%';
    layer.innerHTML = `<style>
      body > #run-sidebar { z-index:var(--z-sidebar); }
      .orc-yeet-scene { position:fixed; inset:0; z-index:calc(var(--z-sidebar-backdrop) - 1); overflow:hidden; pointer-events:none;
        isolation:isolate; background:var(--orc-scene-bg); }
      ${stillCopies('.orc-yeet-scene *')}
      .orc-yeet-scene canvas { position:absolute; inset:0; width:100%; height:100%; z-index:3; pointer-events:none; }
      .orc-yeet-paper { position:absolute; inset:0; z-index:2; overflow:hidden; pointer-events:none;
        background:var(--bg,#191d20); transform-origin:50% 50%; will-change:transform,opacity; }
      .orc-yeet-copy { width:100%; height:100%; box-sizing:border-box; }
      .orc-yeet-word { position:absolute; z-index:4; top:${wordTop}; left:0; width:100%; text-align:center;
        color:var(--orc-scene-ink); font:900 clamp(52px,12vw,160px)/.9 ui-rounded,system-ui,sans-serif;
        letter-spacing:-.08em; word-spacing:.22em;
        text-shadow:var(--orc-scene-glow);
        pointer-events:none; opacity:0; }
      .orc-yeet-flash { position:absolute; z-index:4; top:0; bottom:0; left:50%; width:6px; margin-left:-3px;
        background:var(--orc-scene-flash); box-shadow:0 0 28px 10px var(--orc-scene-flash-glow); pointer-events:none; opacity:0; }
    </style><div class="orc-yeet-word" aria-hidden="true"></div><div class="orc-yeet-flash" aria-hidden="true"></div>`;
    const pageCopy = copyPage(left);
    const papers = [-1, 1].map((side, index) => {
      const paper = document.createElement('div');
      paper.className = 'orc-yeet-paper';
      paper.inert = true;
      paper.setAttribute('aria-hidden', 'true');
      paper.style.clipPath = `polygon(${seamOutline(spec.seam, side).map(([x, y]) => `${x}% ${y}%`).join(',')})`;
      paper.append(index === 0 ? pageCopy : pageCopy.cloneNode(true));
      layer.append(paper);
      return paper;
    });
    const said = word ?? sendOffWord(spec, look, force && !queued ? undefined : caption);
    layer.querySelector('.orc-yeet-word').textContent = said;
    document.body.append(layer);
    show();
    restoreScroll(layer);
    const title = customTitle ?? (document.querySelector('#title .run-title-text')?.textContent
      || document.querySelector('h1')?.textContent || 'This run');
    try {
      stage = module.createScene(spec.name, selected, layer, title, said);
      stage.canvas.addEventListener('webglcontextlost', () => handle.cancel(), options);
      await stage.ready;
      if (endedFlag) return;
      stage.render(0);
      const canvas = stage.canvas, wordEl = layer.querySelector('.orc-yeet-word'), flash = layer.querySelector('.orc-yeet-flash');
      const last = {
        papers: papers.map(() => ({ hidden: false, transform: '', opacity: '' })),
        clip: '', zoom: '', wordHidden: true, wordTransform: '', wordOpacity: '0',
        flashOpacity: '0', layerOpacity: '',
      };
      const apply = pose => {
        papers.forEach((paper, index) => {
          const { x, y, rotate, scale, opacity } = pose.papers[index];
          const prev = last.papers[index];
          if (opacity <= 0) {
            if (!prev.hidden) {
              prev.hidden = true;
              prev.opacity = '0';
              paper.style.opacity = '0';
              paper.style.display = 'none';
            }
            return;
          }
          if (prev.hidden) {
            prev.hidden = false;
            paper.style.display = '';
          }
          const transform = `translate(${x}%,${y}%) rotate(${rotate}deg) scale(${scale})`;
          if (prev.transform !== transform) {
            prev.transform = transform;
            paper.style.transform = transform;
          }
          const op = String(opacity);
          if (prev.opacity !== op) {
            prev.opacity = op;
            paper.style.opacity = op;
          }
        });
        // A scene that hides itself behind the page needs no window cut for it.
        const clip = pose.reveal && !stage.masksPage ? `inset(${pose.reveal[0]}% ${pose.reveal[1]}%)` : 'none';
        if (last.clip !== clip) {
          last.clip = clip;
          canvas.style.clipPath = clip;
        }
        const zoom = pose.zoom === 1 ? '' : `scale(${pose.zoom})`;
        if (last.zoom !== zoom) {
          last.zoom = zoom;
          canvas.style.transform = zoom;
        }
        if (pose.word.opacity <= 0) {
          if (!last.wordHidden) {
            last.wordHidden = true;
            last.wordOpacity = '0';
            wordEl.style.opacity = '0';
          }
        } else {
          last.wordHidden = false;
          const wordOp = String(pose.word.opacity);
          if (last.wordOpacity !== wordOp) {
            last.wordOpacity = wordOp;
            wordEl.style.opacity = wordOp;
          }
          const wordTransform = `rotate(${pose.word.rotate}deg) translateY(${pose.word.y}px) scale(${pose.word.scale})`;
          if (last.wordTransform !== wordTransform) {
            last.wordTransform = wordTransform;
            wordEl.style.transform = wordTransform;
          }
        }
        const flashOp = String(pose.flash);
        if (last.flashOpacity !== flashOp) {
          last.flashOpacity = flashOp;
          flash.style.opacity = flashOp;
        }
        const layerOp = String(pose.layer);
        if (last.layerOpacity !== layerOp) {
          last.layerOpacity = layerOp;
          layer.style.opacity = layerOp;
        }
      };
      let start;
      gl = stage.canvas.getContext('webgl2');
      const tick = now => {
        if (endedFlag) return;
        if (start === undefined) {
          start = now;
          clearTimeout(deadline);
          deadline = setTimeout(() => handle.cancel(), (spec.length + .85) * 1000);
        }
        const time = (now - start) / 1000;
        try {
          // With two frames still drawing, skip this one: a slow GPU drops
          // frames instead of queueing seconds of work that stall the page
          // when the scene is disposed.
          while (drawing.length && gl.getSyncParameter(drawing[0], gl.SYNC_STATUS) === gl.SIGNALED) {
            gl.deleteSync(drawing.shift());
          }
          if (drawing.length < 2) {
            stage.render(time);
            if (gl) {
              drawing.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0));
              gl.flush();
            }
          }
          apply(spec.pose(time));
          if (time >= spec.length) return handle.cancel();
          frame = requestAnimationFrame(tick);
        } catch { handle.cancel(); }
      };
      frame = requestAnimationFrame(tick);
    } catch { handle.cancel(); }
  }).catch(() => handle.cancel());
  return handle;
}

export function playYeet(options) { return send('yeet', options); }

export function playPrOpened(options) { return send('pr', options); }

// Ends the send-off playing, if any: Escape pressed inside a framed page
// never reaches this window's own listener.
export function cancelSendOff() { activeSendOff?.cancel(); }

// The gallery's cards: a scene mounted in `container` without the page, and
// one recorded frame by frame over screenshots.
export async function mountScene(name, container, title, theme) {
  if (!SUPPORTED.has(name)) throw new Error(`Unsupported send-off scene: ${name}`);
  const module = await preloadScenes(theme);
  const selected = module.selected;
  const look = module.sceneLook(selected);
  const spec = sceneSpec(name, look);
  const stage = module.createScene(spec.name, selected, container, title, sendOffWord(spec, look));
  try {
    await stage.ready;
  } catch (error) {
    stage.dispose();
    throw error;
  }
  return { ...stage, length: spec.length, lands: spec.lands, theme: selected };
}

export async function recordScene(name, options) {
  if (!SUPPORTED.has(name)) throw new Error(`Unsupported send-off scene: ${name}`);
  const recorder = await import('./send-off-record.js');
  return recorder.recordScene(name, options);
}

// cloneNode keeps no scroll offsets, and a cloned frame would load its page
// again. The copy keeps the window's layout and shifts left past the sidebar.
function copyPage(left) {
  const copy = document.createElement('div');
  copy.className = 'orc-yeet-copy';
  const page = getComputedStyle(document.body);
  if (left) {
    copy.style.width = `${innerWidth}px`;
    copy.style.marginLeft = `${-left}px`;
  }
  copy.style.display = page.display;
  copy.style.flexDirection = page.flexDirection;
  copy.style.padding = page.padding;
  copy.style.marginTop = `${-scrollY}px`;
  const view = { left, top: 0, right: innerWidth, bottom: innerHeight };
  for (const node of document.body.children) {
    if (node.matches('script, style, template, iframe, .orc-yeet-scene, .orc-settle-scene, [role="menu"]')) continue;
    const child = staticBodyChild(node, view);
    if (child) copy.append(child);
  }
  return copy;
}
