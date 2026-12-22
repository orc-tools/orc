// A theme shown as a small model of Orc's window, painted with that theme's
// own files (ui/theme-preview.css is the model). Settings → Visuals and the
// theme creator both draw their cards with these.
import { esc } from './core.js';
import { paintBasicsAccent, savedBasicsAccent } from './fun-modes.js';
import { animationsOff } from './motion.js';
import { personaFace } from './persona.js';

// The model page's size; ui/theme-preview.css lays it out to these.
const MINI_WIDTH = 720;
const MINI_HEIGHT = 450;

const MINI_RUNS = [
  ['W', 'web', 'Add rate limiting to the login endpoint', 'working', 'Working', 'now'],
  ['A', 'api', 'Fix the flaky checkout test', 'blocked', 'Needs input', '2m'],
  ['D', 'docs', 'Dark mode for the settings page', 'ready', 'Ready', '6m'],
  ['W', 'web', 'Upgrade the build to Node 24', 'done', 'Done', '1h'],
];

export const isThemePlugin = plugin => Boolean(plugin.contributes?.theme);
// The theme's own name, as the Settings header and the command palette give it.
export const themeName = plugin => plugin.contributes.theme.label || plugin.name;
// A theme the page can paint now. One the CLI turned off counts as not installed.
export const themeReady = plugin => plugin.enabled && plugin.state === 'enabled' && !plugin.error;
// Orc serves its own themes' styles before they are installed; a theme from
// outside Orc keeps its files closed until then.
export const themeShowable = plugin => !plugin.error && (themeReady(plugin) || plugin.bundled);
// The required theme's stylesheet sits under every other theme's.
export const baseTheme = plugins => plugins.find(plugin => isThemePlugin(plugin) && plugin.required && themeReady(plugin));

export const themeFrameHtml = () => `<iframe class="theme-card-frame" data-theme-frame tabindex="-1" aria-hidden="true" sandbox="allow-same-origin" width="${MINI_WIDTH}" height="${MINI_HEIGHT}"></iframe>`;

function miniDocHtml(plugin, basePlugin) {
  const theme = plugin.contributes.theme;
  const sheets = ['/orc-aliases.css', '/theme-preview.css'];
  if (basePlugin && basePlugin.id !== plugin.id) sheets.push(basePlugin.base + basePlugin.contributes.theme.css);
  sheets.push(plugin.base + theme.css);
  const mode = document.documentElement.dataset.theme;
  const face = personaFace('gary', theme.id, [{ ...theme, base: plugin.base }]);
  const runs = MINI_RUNS.map(([initial, project, title, key, label, age], index) => `<div class="run${index ? '' : ' active'}" data-part="run-row">
      <div class="run-project" data-part="run-project"><span class="run-project-icon">${initial}</span><span class="run-project-name">${project}</span></div>
      <a class="run-link"><div class="name" data-part="run-title">${title}</div></a>
      <div class="sub" data-part="run-meta"><span class="state-tag state-${key}" data-part="state-tag" data-state="${key}">${label}</span><span class="run-end">${age}</span></div>
    </div>`).join('');
  return `<!doctype html><html lang="en" data-${esc(theme.id)} data-fun-mode="${esc(theme.id)}"${mode ? ` data-theme="${esc(mode)}"` : ''}><head><meta charset="utf-8">
${sheets.map(href => `<link rel="stylesheet" href="${esc(href)}">`).join('')}</head><body>
<aside id="run-sidebar" data-part="sidebar">
  <div id="sidebar-head" data-part="sidebar-head"><h1><span id="logo"><img id="logo-icon" src="${esc(face)}" alt="" width="26" height="26"><span class="logo-word"><span class="logo-slash">/</span>orc</span></span></h1></div>
  <div id="search-box">Search runs…</div>
  <div id="list" data-part="run-list">${runs}</div>
</aside>
<main>
  <section id="new-view" class="newconv">
    <h2 class="nc-title">What should we build in <span class="nc-project-switch">web</span>?</h2>
    <div class="newconv-prompt">
      <div class="tp-prompt">Add rate limiting to the login endpoint.</div>
      <footer><span class="tp-pick">Claude Code · Opus</span><span class="tp-pick">Medium</span><button type="button" id="nc-send" tabindex="-1">Plan</button></footer>
    </div>
    <div class="nc-tray"><span class="nc-status"><strong>Enter to plan</strong> · Shift+Enter for a new line</span></div>
  </section>
</main></body></html>`;
}

// Runs the models inside `root` until `signal` aborts. Each card is a
// [data-theme-card] holding a [data-theme-screen] with its frame.
export function mountThemePreviews(root, signal) {
  const docs = new WeakMap();
  // A model loads when its card nears the screen, so a long page of themes
  // opens without fetching every theme's files at once.
  const nearScreen = new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      nearScreen.unobserve(target);
      target.srcdoc = docs.get(target);
    }
  }, { rootMargin: '300px' });
  const fit = new ResizeObserver(([entry]) => {
    const width = entry.target.clientWidth;
    if (width) root.style.setProperty('--theme-mini-scale', String(width / MINI_WIDTH));
  });
  const mirror = () => {
    const mode = document.documentElement.dataset.theme;
    for (const frame of root.querySelectorAll('[data-theme-frame]')) {
      const page = frame.contentDocument?.documentElement;
      if (!page) continue;
      if (mode) page.dataset.theme = mode; else delete page.dataset.theme;
      if (page.hasAttribute('data-basics')) paintBasicsAccent(page, savedBasicsAccent());
      if (animationsOff()) page.removeAttribute('data-live');
    }
  };
  const pageWatch = new MutationObserver(mirror);
  pageWatch.observe(document.documentElement, { attributeFilter: ['data-theme', 'data-animations-off', 'data-basics-accent'] });
  signal.addEventListener('abort', () => { nearScreen.disconnect(); fit.disconnect(); pageWatch.disconnect(); });
  // A model that finishes loading after a day or night switch catches up here.
  root.addEventListener('load', event => { if (event.target.matches?.('[data-theme-frame]')) mirror(); }, { capture: true, signal });
  for (const [type, on] of [['pointerover', true], ['pointerout', false], ['focusin', true], ['focusout', false]]) {
    root.addEventListener(type, event => {
      const item = event.target.closest?.('[data-theme-card]');
      if (!item || item.contains(event.relatedTarget)) return;
      item.querySelector('[data-theme-frame]')?.contentDocument?.documentElement?.toggleAttribute('data-live', on && !animationsOff());
    }, { signal });
  }
  return {
    // Gives a card's frame the theme it shows.
    show(card, plugin, basePlugin) {
      const frame = card.querySelector('[data-theme-frame]');
      if (!frame) return;
      docs.set(frame, miniDocHtml(plugin, basePlugin));
      nearScreen.observe(frame);
    },
    // Every card is one size, so the first sets the scale for all of them.
    fit() {
      const screen = root.querySelector('[data-theme-card] [data-theme-screen]');
      fit.disconnect();
      if (screen) fit.observe(screen);
    },
  };
}
