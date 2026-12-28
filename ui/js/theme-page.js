// The Themes page (#themes, #themes/<theme id>): every theme over the whole
// window, each shown as its prompt screen and a chat side by side.
// Stills and loops come from the theme's pictures folder. Even a theme
// that isn't installed can show its scenery without running its code.
import { canSwitchPlugin, isPrivatePlugin, loadAppTheme, mutateTheme, switchAction } from './app-plugins.js';
import { $, esc, holdInert, repeatPressGuard, setThemeMode } from './core.js';
import { focusModeOn, setFocusMode } from './focus-mode.js';
import { chooseFunMode, defaultTheme, holdFunMode, savedFunMode } from './fun-modes.js';
import { PHONE_MEDIA } from './layout-media.js';
import { onReducedMotionChange, reducedMotion } from './motion.js';
import { cheer, dieHtml, throwDie } from './theme-dice.js';
import {
  baseTheme, isThemePlugin, mountThemePreviews, themeDescription, themeFrameHtml, themeListed, themeName, themePictures, themeReady,
} from './theme-preview.js';

const SCREENS = ['The prompt screen', 'A chat'];
const SEEN_KEY = 'orcThemesSeen';
const NEW_FOR_MS = 31 * 24 * 60 * 60 * 1000;
// Cold pictures get this long to decode before the page moves without them.
const PATIENCE_MS = 80;
// How far a finger slides sideways before the next theme comes.
const SWIPE_PX = 40;
const STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

const icon = (path, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const CLOSE = icon('<path d="M6 6l12 12M18 6 6 18"/>', 14);
const PREV = icon('<path d="m15 5-7 7 7 7"/>', 22);
const NEXT = icon('<path d="m9 5 7 7-7 7"/>', 22);
const TICK = icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 12);
const SUN = icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>', 20);
const MOON = icon('<path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>', 20);
const PLUS = icon('<path d="M12 5v14M5 12h14"/>', 20);
const LOCK = icon('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 12);
const GLOBE = icon('<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/><path d="M12 3a14.5 14.5 0 0 0 0 18 14.5 14.5 0 0 0 0-18Z"/>', 12);

const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });
const whenIdle = run => (globalThis.requestIdleCallback || (later => setTimeout(later, 300)))(run);
const themeOf = plugin => plugin.contributes.theme;

const orcsOwn = () => baseTheme(window.ORC_APP_PLUGINS.plugins);
// Whatever a theme leaves out comes from Orc's own, as it does once used.
const coloursOf = (plugin, mode) => ({ ...orcsOwn()?.look?.colours?.[mode], ...plugin.look?.colours?.[mode] });

// The small icon kept beside the pictures; a theme's own is made for the Dock.
// One with neither gets a dot of its accent.
function iconOf(plugin) {
  const file = plugin.look?.icon ? 'pictures/icon.webp' : themeOf(plugin).icon || plugin.icon;
  if (file) return plugin.base + file;
  const { '--accent-soft': tile, '--accent': dot } = coloursOf(plugin, 'dark');
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="${tile}" d="M0 0h64v64H0z"/><circle cx="32" cy="32" r="16" fill="${dot}"/></svg>`)}`;
}
// One that is on already only has its files to load.
const isOn = plugin => themeReady(plugin) || Boolean(plugin.loadFailed);
const usable = plugin => isOn(plugin) || canSwitchPlugin(plugin, window.ORC_APP_PLUGINS);
// All this page shows of the list. A routine refresh brings the same themes with
// other things about them changed; `base` names a package's version.
const listKey = themes => JSON.stringify(themes.map(plugin => [
  plugin.id, plugin.base, usable(plugin), themeReady(plugin), isPrivatePlugin(plugin), themeName(plugin), themeDescription(plugin), themeOf(plugin).added,
]));

// Yours first, then the newest, with Basics beside Swamp.
function listedThemes() {
  const themes = (window.ORC_APP_PLUGINS?.plugins || [])
    .filter(themeListed)
    .sort((a, b) => Number(isPrivatePlugin(b)) - Number(isPrivatePlugin(a))
      || String(themeOf(b).added || '').localeCompare(String(themeOf(a).added || ''))
      || themeName(a).localeCompare(themeName(b)));
  const basics = themes.find(plugin => plugin.id === 'basics');
  const swamp = themes.find(plugin => plugin.id === 'swamp');
  if (basics && swamp) {
    themes.splice(themes.indexOf(basics), 1);
    themes.splice(themes.indexOf(swamp) + 1, 0, basics);
  }
  return themes;
}

// New is under a month old, or added since this page was last open and not
// looked at yet. The first visit has nothing to compare with, so it only
// remembers what was there, the themes switched off in Settings too.
function readNew(themes) {
  let seen = null;
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY)); } catch {}
  const known = new Set(Array.isArray(seen) ? seen : window.ORC_APP_PLUGINS.plugins.filter(isThemePlugin).map(({ id }) => id));
  const save = () => { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...known])); } catch {} };
  save();
  // A theme stays New for the rest of the visit in which you look at it.
  const fresh = new Set();
  const check = listed => {
    for (const plugin of listed) {
      const added = Date.parse(themeOf(plugin).added || '');
      if (!known.has(plugin.id) || (added && Date.now() - added < NEW_FOR_MS)) fresh.add(plugin.id);
    }
  };
  check(themes);
  return { check, has: id => fresh.has(id), look(id) { if (!known.has(id)) { known.add(id); save(); } } };
}

// Orc.app's title bar and a phone's status bar take their colour from here.
const tintWindow = colour => { const bar = $('pwa-theme-color'); if (bar && colour) bar.content = colour; };

const viewHtml = () => `<header class="tp-top">
    <h1>Themes</h1>
    <button type="button" class="tp-quiet" data-tp-close title="Esc">${CLOSE}Close</button>
  </header>
  <div class="tp-stage">
    <button type="button" class="tp-step" data-tp-by="-1" aria-label="Previous theme" title="Left arrow">${PREV}</button>
    <div class="tp-show" data-tp-show><span class="tp-new" data-tp-new hidden>New</span></div>
    <button type="button" class="tp-step" data-tp-by="1" aria-label="Next theme" title="Right arrow">${NEXT}</button>
  </div>
  <div class="tp-info">
    <div class="tp-words" aria-live="polite"><div class="tp-name-row"><h2 id="theme-page-name" data-tp-name></h2><span class="tp-scope-chip" data-tp-scope hidden></span></div><p data-tp-desc></p></div>
    <div class="tp-actions"><button type="button" class="tp-button tp-random" data-tp-random title="R"><span class="tp-die" aria-hidden="true">${dieHtml()}</span>Random</button>
      <button type="button" class="tp-button tp-use" data-tp-use title="Enter"></button>
      <button type="button" class="tp-button tp-mode" data-tp-mode></button></div>
    <p class="tp-status" role="status" data-tp-status></p>
  </div>
  <div class="tp-dock" data-tp-dock><div class="tp-row" role="radiogroup" aria-label="Themes" data-tp-row></div>
    <button type="button" class="tp-item tp-make" data-tp-make><span class="tp-face">${PLUS}</span><span>Make your own</span></button></div>`;

let session = null;

export function showThemePage({ themeId = '', cameFrom }) {
  if (session) { session.open(themeId); return; }
  const view = $('theme-page-view');
  const controller = new AbortController();
  const { signal } = controller;
  view.innerHTML = viewHtml();
  view.hidden = false;
  document.body.classList.add('theme-page-open');
  holdInert('theme-page', [document.querySelector('main'), $('run-diff'), $('run-sidebar')]);

  const q = selector => view.querySelector(selector);
  const [show, dock, row, use, scope] = ['show', 'dock', 'row', 'use', 'scope'].map(name => q(`[data-tp-${name}]`));
  const die = q('.tp-random .tp-die');
  let themes = listedThemes();
  let listed = listKey(themes);
  const news = readNew(themes);
  const indexOf = id => themes.findIndex(plugin => themeOf(plugin).id === id);
  const appMode = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  let startMode = appMode();
  let mode = startMode;
  const otherMode = () => mode === 'dark' ? 'light' : 'dark';
  let at = indexOf(themeId);
  if (at < 0) at = Math.max(0, indexOf(savedFunMode()));
  let turn = 0;
  let shown = null;
  let spin = 0;
  let busy = false;
  let dwell = 0;

  // The theme you use rests while this page covers it: its scenes stop, and
  // its styles stay out of a page that wears another theme's colours.
  holdFunMode('themes', defaultTheme());

  // One layer of two pictures for each theme and mode, made once. The address
  // names the package's version, so an edited theme gets new ones.
  const layers = new Map();
  const previews = mountThemePreviews(show, signal);
  function layerFor(plugin) {
    const key = `${plugin.base} ${mode}`;
    if (layers.has(key)) return layers.get(key);
    const el = document.createElement('div');
    el.className = 'tp-pair';
    const layer = { el, base: plugin.base, images: [], loops: themePictures(plugin, mode, true), ready: false };
    for (const [index, src] of themePictures(plugin, mode).entries()) {
      const image = new Image(1800, 1350);
      image.decoding = 'sync';
      image.alt = `${SCREENS[index]} in ${themeName(plugin)}`;
      image.src = src;
      el.append(image);
      layer.images.push(image);
    }
    show.append(el);
    if (!layer.images.length) {
      // A theme from outside Orc without pictures shows its live model.
      el.classList.add('tp-model');
      Object.assign(el.dataset, { themeCard: plugin.id, themeMode: mode });
      el.innerHTML = `<span class="theme-card-screen" data-theme-screen>${themeFrameHtml()}</span>`;
      previews.show(el, plugin, orcsOwn());
      previews.fit();
    }
    layers.set(key, layer);
    return layer;
  }
  const decode = layer => (layer.decoding ??= Promise.all(layer.images.map(image => image.decode().catch(() => {})))
    .then(() => { layer.ready = true; }));
  const near = by => layerFor(themes[(at + by + themes.length) % themes.length]);
  const warmNeighbours = () => { for (const by of [1, -1, 2, -2]) decode(near(by)); };
  // Every other picture of this mode downloads while nothing else is going on.
  // A phone fetches only the ones beside the theme on screen.
  const preload = () => whenIdle(() => {
    if (signal.aborted || matchMedia(PHONE_MEDIA).matches) return;
    for (const plugin of themes) if (themePictures(plugin, mode).length) layerFor(plugin);
  });
  // Unpacked, one theme's pictures take about 19 MB, so only the themes either
  // side stay ready. The rest go, and come back from the browser's cache.
  let pinned = [];
  function dropFar() {
    const keep = new Set([shown, ...pinned, ...[-2, -1, 0, 1, 2].map(near)]);
    const current = new Set(themes.map(plugin => plugin.base));
    for (const [key, layer] of layers) {
      if (keep.has(layer) || layer.el.classList.contains('is-on')) continue;
      if (current.has(layer.base) && !(layer.decoding && layer.images.length)) continue;
      layer.el.remove();
      layers.delete(key);
    }
  }

  // Only the settled pair plays. Keep its stills decoded for an immediate
  // return when leaving, hiding the window or switching off motion.
  let resting = null;
  let playing = null;
  function restoreStills() {
    if (!playing) return;
    const { layer, images } = playing;
    playing = null;
    layer.el.replaceChildren(...layer.images);
    for (const image of images) image.removeAttribute('src');
  }
  function syncMotion() {
    restoreStills();
    const layer = resting;
    if (!layer?.loops.length || !layer.images.length || document.hidden || reducedMotion()) return;
    const images = layer.images.map((still, index) => {
      const image = still.cloneNode();
      image.src = layer.loops[index];
      return image;
    });
    playing = { layer, images };
    // Both must be ready. A late decode can never replace a newer visit.
    Promise.all(images.map(image => image.decode())).then(() => {
      if (playing?.images === images) layer.el.replaceChildren(...images);
    }, () => {
      if (playing?.images === images) restoreStills();
    });
  }
  onReducedMotionChange(syncMotion, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) settleFlick();
    syncMotion();
  }, { signal });
  function stopMotion() {
    clearTimeout(dwell);
    resting = null;
    restoreStills();
  }
  signal.addEventListener('abort', stopMotion);

  // A ring or a button label the theme leaves out is worked out here, or the
  // page would take the painted theme's.
  function wear(plugin) {
    const own = plugin.look?.colours?.[mode] || {}, colours = coloursOf(plugin, mode);
    const worn = { ...colours, '--focus': own['--focus'] || colours['--accent'], '--orc-button-text': own['--orc-button-text'] || colours['--bg'] };
    view.style.cssText = Object.entries(worn).filter(([, value]) => value).map(([name, value]) => `${name}:${value}`).join(';') + `;color-scheme:${mode}`;
    tintWindow(worn['--bg']);
  }

  // What is said under the buttons is about one theme, and goes with it.
  let saidOf = '';
  const say = (text = '', failed = false) => {
    saidOf = themes[at].id;
    q('[data-tp-status]').textContent = text;
    q('[data-tp-status]').classList.toggle('error', failed);
  };

  const useLabel = plugin => {
    const same = themeOf(plugin).id === savedFunMode();
    const suffix = mode === startMode ? '' : ` in ${mode}`;
    return `${same && !suffix ? 'Keep' : 'Use'} ${themeName(plugin)}${suffix}`;
  };

  function words(plugin) {
    const hasPrivate = themes.some(isPrivatePlugin);
    q('[data-tp-name]').textContent = themeName(plugin);
    scope.hidden = !hasPrivate;
    if (hasPrivate) {
      const priv = isPrivatePlugin(plugin);
      scope.dataset.tpScope = priv ? 'private' : 'public';
      scope.innerHTML = `${priv ? LOCK : GLOBE}<span>${priv ? 'Private' : 'Public'}</span>`;
    } else {
      scope.dataset.tpScope = '';
      scope.replaceChildren();
    }
    q('[data-tp-desc]').textContent = themeDescription(plugin);
    q('[data-tp-new]').hidden = !news.has(plugin.id);
    use.textContent = useLabel(plugin);
    // Pressed during a throw, Use means the theme the die lands on.
    use.disabled = busy || (!usable(plugin) && !thrown);
    if (!busy && use.disabled) say('Install it on the computer that runs Orc.');
    else if (saidOf !== plugin.id) say();
    const toggle = q('[data-tp-mode]');
    const nextMode = otherMode();
    toggle.title = `Preview ${nextMode} mode`;
    toggle.setAttribute('aria-label', toggle.title);
    toggle.innerHTML = nextMode === 'light' ? SUN : MOON;
    const focused = row.contains(document.activeElement);
    for (const item of items) {
      const on = item.dataset.tpId === plugin.id;
      item.setAttribute('aria-checked', String(on));
      item.tabIndex = on ? 0 : -1;
    }
    if (focused) items[at]?.focus({ preventScroll: true });
    settleStrip();
  }

  // Keeps the theme on screen in the middle of a strip that scrolls, and says
  // which ends hold more, so they fade (theme-page.css).
  const restFor = item => item.offsetLeft - (dock.clientWidth - item.offsetWidth) / 2;
  function settleStrip() {
    const item = items[at];
    if (item && dock.scrollWidth > dock.clientWidth) dock.scrollLeft = restFor(item);
    markEnds();
  }
  function markEnds() {
    const left = dock.scrollLeft, right = dock.scrollWidth - dock.clientWidth - left;
    const more = [left > 1 && 'left', right > 1 && 'right'].filter(Boolean).join(' ');
    if (view.dataset.tpMore !== more) view.dataset.tpMore = more;
  }
  dock.addEventListener('scroll', markEnds, { passive: true, signal });
  const stripSize = new ResizeObserver(settleStrip);
  stripSize.observe(dock);
  signal.addEventListener('abort', () => stripSize.disconnect());

  const itemHtml = plugin => {
    const isNew = news.has(plugin.id), used = themeOf(plugin).id === savedFunMode();
    return `<button type="button" class="tp-item" role="radio" aria-checked="false" tabindex="-1" data-tp-id="${esc(plugin.id)}"
      aria-label="${esc(themeName(plugin))}${isNew ? ', new' : ''}${used ? ', in use' : ''}">
      <span class="tp-face"><img src="${esc(iconOf(plugin))}" alt="" width="52" height="52" draggable="false">${isNew ? '<span class="tp-flag">New</span>' : ''}${used ? `<span class="tp-used">${TICK}</span>` : ''}</span>
      <span>${esc(themeName(plugin))}</span></button>`;
  };
  const groupHtml = (kind, label, glyph, list) => `<div class="tp-group tp-group-${kind}${list.length === 1 ? ' is-single' : ''}" role="group" aria-label="${label} themes" data-tp-group="${kind}">
      <div class="tp-group-head">${glyph}<span>${label}</span><span class="tp-group-count" data-tp-count="${kind}">${list.length}</span></div>
      <div class="tp-group-items">${list.map(itemHtml).join('')}</div>
    </div>`;
  // Drawn again only when the list, its New marks or the theme in use change.
  let items = [];
  let stripDrawn = '';
  function drawStrip() {
    const privateThemes = themes.filter(isPrivatePlugin);
    const publicThemes = themes.filter(plugin => !isPrivatePlugin(plugin));
    const hasPrivate = privateThemes.length > 0;
    const html = hasPrivate
      ? [
        groupHtml('private', 'Private', LOCK, privateThemes),
        publicThemes.length ? '<span class="tp-group-divider" aria-hidden="true"></span>' : '',
        publicThemes.length ? groupHtml('public', 'Public', GLOBE, publicThemes) : '',
      ].join('')
      : themes.map(itemHtml).join('');
    if (html === stripDrawn) return;
    stripDrawn = html;
    const focused = row.contains(document.activeElement);
    view.classList.toggle('has-groups', hasPrivate);
    dock.classList.toggle('is-grouped', hasPrivate);
    dock.style.setProperty('--tp-count', themes.length + 1);
    row.innerHTML = html;
    items = [...row.querySelectorAll('.tp-item[data-tp-id]')];
    if (busy) setBusy(true);
    if (focused) items[at]?.focus({ preventScroll: true });
  }

  // Lay out the first theme with its real name and action before the first
  // paint. Only a switch has an old picture to keep while the next decodes.
  async function go(index, { quick = false } = {}) {
    at = (index + themes.length) % themes.length;
    const plugin = themes[at];
    const mine = ++turn;
    stopMotion();
    const layer = layerFor(plugin);
    const decoded = decode(layer);
    if (shown && !layer.ready) await Promise.race([decoded, wait(PATIENCE_MS)]);
    if (mine !== turn || signal.aborted) return;
    wear(plugin);
    words(plugin);
    if (layer !== shown) {
      const before = shown;
      shown = layer;
      layer.el.getAnimations?.().forEach(animation => animation.cancel());
      show.append(layer.el);
      show.classList.toggle('has-model', !layer.images.length);
      layer.el.classList.add('is-on');
      if (before) {
        // The old pictures wait under the new ones until those have faded in.
        const drop = () => { if (shown !== before) before.el.classList.remove('is-on'); dropFar(); };
        if (quick || reducedMotion() || !layer.el.animate) drop();
        else layer.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(drop, drop);
      }
    }
    view.dispatchEvent(new CustomEvent('orc-theme-shown', { detail: plugin.id }));
    if (quick) return;
    news.look(plugin.id);
    warmNeighbours();
    dwell = setTimeout(() => {
      resting = layer;
      syncMotion();
      if (themeReady(plugin)) loadAppTheme(themeOf(plugin).id).catch(() => {});
    }, 600);
  }

  // Random throws the die from its button. Themes flick past while it is in the
  // air, one more shows as it bounces, and the picked one as it lands.
  let thrown = null;
  let useLanded = false;
  // The names flicking past are not read out, only the one it lands on.
  const quiet = on => q('.tp-words').setAttribute('aria-busy', String(on));
  function newDie() {
    thrown = null;
    pinned = [];
    die.classList.remove('is-out');
    die.innerHTML = dieHtml();
    quiet(false);
  }
  // Anything else asked for ends a throw at once.
  function still() {
    spin++;
    useLanded = false;
    if (!thrown) return;
    thrown.drop();
    newDie();
  }
  // Where a theme's icon rests once the strip has scrolled to it, even while it
  // is still hopping from the last landing.
  function iconAt(index) {
    const item = items[index], face = item.firstElementChild;
    const scrolled = Math.min(dock.scrollWidth - dock.clientWidth, Math.max(0, restFor(item)));
    return { x: item.offsetLeft - scrolled + item.offsetWidth / 2, y: item.offsetTop + face.offsetTop + face.offsetHeight / 2, size: face.offsetWidth };
  }
  async function random() {
    // A die in the air can't be thrown, so a double click is one throw.
    if (thrown) return;
    still();
    const mine = spin;
    const [landing, ...others] = themes.map((_, index) => index).filter(index => index !== at)
      .map(index => [Math.random(), index]).sort((a, b) => a[0] - b[0]).map(pair => pair[1]);
    if (landing === undefined) return;
    if (reducedMotion()) { newDie(); go(landing); return; }
    const hand = die.getBoundingClientRect(), land = iconAt(landing);
    const from = { x: hand.left + hand.width / 2, y: hand.top + hand.height / 2, size: hand.width };
    // It bounces off an icon two or three short of the one it lands on.
    const short = landing + (from.x < land.x ? -1 : 1) * (Math.random() < .5 ? 2 : 3);
    const bounce = themes[short] ? short : at;
    // Seven changes in all: more than three flashes a second can harm.
    const path = others.filter(index => index !== bounce).slice(0, 5);
    pinned = [...path, bounce, landing].map(index => layerFor(themes[index]));
    for (const layer of pinned) decode(layer);
    const box = show.getBoundingClientRect();
    thrown = throwDie(view, { from, land, bounce: iconAt(bounce), peak: box.top + box.height * .42, icon: iconOf(themes[landing]) });
    die.classList.add('is-out');
    quiet(true);
    const { touch, end } = thrown;
    const start = performance.now();
    const until = ms => wait(Math.max(0, start + ms - performance.now()));
    const flicks = path.map((index, step) => [index, touch * (step / path.length) ** 1.3]);
    for (const [index, ms] of [...flicks, [bounce, touch]]) {
      await until(ms);
      if (mine !== spin || signal.aborted) return;
      await go(index, { quick: true });
    }
    // Painting the landing takes a frame or two, so it starts that much early.
    await until(end - 24);
    if (mine !== spin || signal.aborted) return;
    thrown.remove();
    newDie();
    die.animate([{ transform: 'scale(0) rotate(-140deg)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3, 1.5, .5, 1)' });
    cheer(view, [...row.querySelectorAll('.tp-face')], landing, land);
    await go(landing);
    if (useLanded) useTheme();
  }

  const close = () => { location.hash = cameFrom || 'new'; };
  // Use confirms a theme and its light/dark choice together. A second
  // preview while the files load must not change half of that choice.
  function setBusy(value) {
    busy = value;
    for (const button of view.querySelectorAll('button:not([data-tp-close])')) button.disabled = value;
  }

  async function useTheme() {
    // Pressed during a throw, it means the theme the die lands on, not the one
    // passing by.
    if (thrown) { useLanded = true; return; }
    const plugin = themes[at];
    if (busy || !usable(plugin)) return;
    setBusy(true);
    still();
    try {
      if (!isOn(plugin)) {
        say(`Adding ${themeName(plugin)}…`);
        await mutateTheme(window.ORC_APP_PLUGINS, switchAction(plugin, true), plugin.id);
      } else say(`Applying ${themeName(plugin)}…`);
      // Its files come first, so one that cannot load changes nothing. Leaving
      // meanwhile leaves the theme in use alone.
      if (!signal.aborted) await loadAppTheme(themeOf(plugin).id);
      if (signal.aborted) return;
      const now = window.ORC_APP_PLUGINS.plugins.find(({ id }) => id === plugin.id);
      if (!now || !themeReady(now)) throw new Error(now?.error || `${themeName(plugin)} could not be used.`);
      if (mode !== startMode) setThemeMode(mode);
      // Saved while the default is still held, so it paints once: on release.
      chooseFunMode(themeOf(plugin).id, savedFunMode());
      if (focusModeOn()) setFocusMode(false);
      await holdFunMode('themes', null);
      if (!signal.aborted) close();
    } catch (error) {
      if (signal.aborted) return;
      setBusy(false);
      words(themes[at]);
      say(error.message, true);
    }
  }

  // A theme was added, removed, switched or edited while this page is open. The
  // one on screen stays, unless it is the one that went.
  window.addEventListener('orc-plugins-changed', () => {
    const { id } = themes[at];
    themes = listedThemes();
    const before = listed;
    listed = listKey(themes);
    if (listed === before) return;
    still();
    news.check(themes);
    const now = themes.findIndex(plugin => plugin.id === id);
    at = now < 0 ? Math.min(at, themes.length - 1) : now;
    drawStrip();
    go(at).then(dropFar);
    preload();
  }, { signal });
  // Another window, or the command palette over this one, can change the theme
  // in use. It is saved just after it is painted.
  const followUse = () => queueMicrotask(() => { if (!busy && !signal.aborted) { drawStrip(); words(themes[at]); } });
  window.addEventListener('orc-theme-painted', followUse, { signal });
  window.addEventListener('storage', followUse, { signal });
  // Orc itself going light or dark takes the page with it, unless it was
  // showing the other one.
  window.addEventListener('orc:theme-mode', () => {
    if (busy) return;
    const following = mode === startMode;
    startMode = appMode();
    if (following) mode = startMode;
    go(at);
  }, { signal });

  const repeatedPick = repeatPressGuard(dock, signal);
  view.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.matches('[data-tp-close]')) close();
    else if (target.matches('[data-tp-random]')) random();
    else if (target.matches('[data-tp-use]')) useTheme();
    else if (target.matches('[data-tp-mode]')) { still(); mode = otherMode(); go(at); preload(); }
    else if (target.dataset.tpBy) { still(); go(at + Number(target.dataset.tpBy)); }
    // Centring an icon can put another theme or Make your own under the
    // second press. Keep the first choice and hand focus back to it below.
    else if (dock.contains(target) && !repeatedPick(event)) {
      if (target.matches('[data-tp-make]')) location.hash = 'new-theme';
      else { still(); go(themes.findIndex(plugin => plugin.id === target.dataset.tpId)); }
    }
    // A mouse press hands the keys back to the strip, so Enter still means Use.
    if (event.detail && !view.hidden) row.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true });
  }, { signal });
  // A finger sliding sideways over the pictures moves on, as in a photo album.
  let touch = null;
  show.addEventListener('pointerdown', event => { touch = event.pointerType === 'touch' && event.isPrimary ? event : null; }, { signal });
  show.addEventListener('pointercancel', () => { touch = null; }, { signal });
  show.addEventListener('pointerup', event => {
    if (!touch || event.pointerId !== touch.pointerId) return;
    const across = event.clientX - touch.clientX, down = event.clientY - touch.clientY;
    touch = null;
    if (busy || Math.abs(across) < SWIPE_PX || Math.abs(across) < 2 * Math.abs(down)) return;
    still();
    go(at - Math.sign(across));
  }, { signal });

  // A held arrow flicks through the themes, and stops on one when it is let go.
  let flicking = false;
  // A key released in another window never sends its keyup here.
  function settleFlick() {
    if (!flicking) return;
    flicking = false;
    go(at);
  }
  window.addEventListener('blur', settleFlick, { signal });
  document.addEventListener('keyup', event => {
    if (STEPS[event.key]) settleFlick();
  }, { signal });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return;
    if (busy && event.key !== 'Escape') return;
    const by = STEPS[event.key];
    if (by) {
      event.preventDefault();
      still();
      flicking = event.repeat;
      go(at + by, { quick: flicking });
      return;
    }
    // On any button but a theme's icon, Enter presses that button.
    if (event.key === 'Enter' && event.target.closest?.('button:not([data-tp-id]), a')) {
      if (event.repeat && event.target.matches('[data-tp-mode]')) event.preventDefault();
      return;
    }
    const act = { escape: close, enter: useTheme, r: random }[event.key.toLowerCase()];
    if (!act) return;
    event.preventDefault();
    // One still held down from the screen before, such as Enter in the command
    // palette, asks for nothing here.
    if (!event.repeat) act();
  }, { signal });

  drawStrip();
  go(at).then(() => {
    items[at]?.focus({ preventScroll: true });
    preload();
  });

  session = {
    open(id) { const index = indexOf(id); if (index >= 0) { still(); go(index); } },
    end() {
      controller.abort();
      holdFunMode('themes', null);
      tintWindow(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    },
  };
}

export function hideThemePage() {
  if (!session) return;
  session.end();
  session = null;
  const view = $('theme-page-view');
  view.hidden = true;
  view.replaceChildren();
  view.classList.remove('has-groups');
  view.removeAttribute('style');
  document.body.classList.remove('theme-page-open');
  holdInert('theme-page');
}
