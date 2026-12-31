// Hive in a window of its own (page.html): the town and nothing else. With
// ?demo=busy it shows made-up runs, which is how a world is made and checked.
import { applyCostCurrencyConfig } from '/js/currency.js';
import { availableThemes, defaultTheme, followBasicsAccent, followFunMode, paintedFunMode, setThemeLoader } from '/js/fun-modes.js';
import { demo } from './demo.js';
import { mountHive } from './hive.js';

// The combined stylesheet resolves relative font and picture URLs at the
// server root. Keep each stylesheet beside its assets, as the main window does.
const styles = new Map();
function loadStyle(id) {
  const theme = availableThemes().find(theme => theme.id === id);
  if (!theme) return null;
  if (!styles.has(id)) {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: theme.base + theme.css });
    styles.set(id, new Promise(resolve => {
      link.onload = link.onerror = resolve;
      document.head.append(link);
    }));
  }
  return styles.get(id);
}
setThemeLoader(loadStyle);
await Promise.all([loadStyle(defaultTheme()), loadStyle(paintedFunMode())]);

const page = document.documentElement;
const host = document.querySelector('.hive');
const scene = new URLSearchParams(location.search).get('demo');
/** The window looks this often at which theme Orc wears, in milliseconds. Nobody has to click on it first. */
const FOLLOWS = 5000;

const json = async path => (await fetch(path, { cache: 'no-store' })).json();

async function follow() {
  if (!document.hidden) {
    const { theme } = await json('/api/theme').catch(() => ({}));
    if (theme) {
      if (theme.mode === 'light' || theme.mode === 'dark') page.dataset.theme = theme.mode;
      else delete page.dataset.theme;
      if (theme.basicsAccent !== page.dataset.basicsAccent) followBasicsAccent(theme.basicsAccent);
      if (theme.funMode !== page.dataset.funMode) followFunMode(theme.funMode);
    }
  }
  setTimeout(follow, FOLLOWS);
}

/**
 * Made-up runs on a clock of their own that starts at half past two, so a
 * picture taken at night has as many merges as one taken at noon.
 */
function pretend() {
  // Townlet only warns about a part it cannot draw. Whoever makes that part has to see it, and orc-webkit prints errors.
  console.warn = console.error;
  const story = demo(scene);
  const start = new Date().setHours(14, 30, 0, 0) - performance.now();
  let skipped = 0;
  let told = 0;
  const clock = () => start + performance.now() + skipped;
  const hive = mountHive(host, {
    // A picture stops the clock a minute from now, and what changes in that minute still has to play.
    popout: true, clock, name: '', every: 1000, oldAfter: Infinity,
    usageSnapshot: () => ({ providers: [
      { provider: 'claude', status: 'available', windows: [{ label: '5-hour', remainingPercent: 64 }, { label: 'Weekly', remainingPercent: 41 }] },
      { provider: 'codex', status: 'available', windows: [{ label: '5-hour', remainingPercent: 88 }, { label: 'Weekly', remainingPercent: 73 }] },
    ] }),
    read: async () => {
      const now = clock();
      if (told) story.pass((now - told) / 1000);
      told = now;
      return story.read(now);
    },
  });
  /** For pictures and tests: lets this many seconds go by at once, for the runs and for the town. */
  hive.advance = async seconds => {
    for (let second = 0; second < seconds; second++) {
      skipped += 1000;
      await hive.look();
      hive.town.advance(1);
    }
  };
  /** For pictures: brings a point of the picture to its middle and goes this much closer, without the names. `x` and `y` run from 0 to 1, from the top left. */
  hive.close = (x, y, zoom) => {
    const stage = host.querySelector('.townlet').shadowRoot.querySelector('.stage');
    const canvas = stage.querySelector('canvas');
    const drag = (type, across, down) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: across * stage.clientWidth, clientY: down * stage.clientHeight }));
    // A pointer that nobody holds cannot be captured.
    stage.setPointerCapture = () => {};
    stage.querySelector('.labels').hidden = true;
    drag('pointerdown', x, y);
    drag('pointermove', 0.5, 0.5);
    drag('pointerup', 0.5, 0.5);
    // Townlet goes closer by the power of 0.0016 for each step of the wheel.
    canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -Math.log(zoom) / 0.0016 }));
    hive.town.advance(3);
  };
  window.hive = hive;
}

follow();
if (scene) pretend();
else {
  // The town does not wait for the currency, and its next look at Orc shows it.
  json('/api/config').then(data => {
    applyCostCurrencyConfig(data);
    window.ORC_SHOW_FIVE_HOUR_LIMITS = data.config?.ui?.showFiveHourLimits !== false;
  }, () => {});
  mountHive(host, { popout: true });
}
