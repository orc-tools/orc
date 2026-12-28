// How a theme is shown before it is used: the photographs its package keeps, or
// a small model of Orc's window painted with its own files (ui/theme-preview.css
// is the model). The theme creator draws every card as a model. The Themes page
// and Settings do so only for a theme without photographs.
import { themeOnlyPlugin } from './app-plugins.js';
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
// A plugin that does more than paint describes itself, so its theme's own line is used.
export const themeDescription = plugin => (!themeOnlyPlugin(plugin) && plugin.contributes.theme.description) || plugin.description || '';
// The prompt screen and a chat, photographed in this theme. Empty when its
// package has no pair for this mode.
export const themePictures = (plugin, mode, motion = false) => (plugin.look?.[motion ? 'motion' : 'pictures']?.includes(mode)
  ? ['home', 'chat'].map(screen => `${plugin.base}pictures/${screen}-${mode}${motion ? '-motion' : ''}.webp`) : []);
// A theme the page can paint now. One the CLI turned off counts as not installed.
export const themeReady = plugin => plugin.enabled && plugin.state === 'enabled' && !plugin.error;
// Orc serves its own themes' styles before they are installed; a theme from
// outside Orc keeps its files closed until then.
export const themeShowable = plugin => !plugin.error && (themeReady(plugin) || plugin.bundled);
// Whether the Themes page lists it. A theme switched off in Settings stays off
// that page; one of Orc's own you never added shows, and Use adds it. One whose
// files did not load shows too, and Use tries them again.
export const themeListed = plugin => isThemePlugin(plugin) && (themeShowable(plugin) || plugin.loadFailed)
  && !(plugin.installed && !plugin.enabled);
// The required theme's stylesheet sits under every other theme's.
export const baseTheme = plugins => plugins.find(plugin => isThemePlugin(plugin) && plugin.required && themeReady(plugin));

export const themeFrameHtml = () => `<iframe class="theme-card-frame" data-theme-frame tabindex="-1" aria-hidden="true" sandbox="allow-same-origin" width="${MINI_WIDTH}" height="${MINI_HEIGHT}"></iframe>`;

// A card can show the mode Orc is not in, through its data-theme-mode.
const modeOf = card => card?.dataset.themeMode || document.documentElement.dataset.theme;

function miniDocHtml(plugin, basePlugin, preview, mode) {
  const theme = plugin.contributes.theme;
  const sheets = ['/orc-aliases.css', '/theme-preview.css'];
  if (basePlugin && basePlugin.id !== plugin.id) sheets.push(basePlugin.base + basePlugin.contributes.theme.css);
  sheets.push(plugin.base + theme.css);
  const face = preview?.icon || personaFace('gary', theme.id, [{ ...theme, base: plugin.base }]);
  const palette = mode => Object.entries(preview?.colours?.[mode] || {})
    .filter(([name, value]) => /^--[a-z-]+$/.test(name) && /^#[a-f0-9]{6}$/i.test(value))
    .map(([name, value]) => name + ':' + value).join(';');
  const colours = preview ? `<style>:root { ${palette('light')} }
    :root[data-theme="dark"] { ${palette('dark')} }
    @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${palette('dark')} } }</style>` : '';
  const runs = MINI_RUNS.map(([initial, project, title, key, label, age], index) => `<div class="run${index ? '' : ' active'}" data-part="run-row">
      <div class="run-project" data-part="run-project"><span class="run-project-icon">${initial}</span><span class="run-project-name">${project}</span></div>
      <a class="run-link"><div class="name" data-part="run-title">${title}</div></a>
      <div class="sub" data-part="run-meta"><span class="state-tag state-${key}" data-part="state-tag" data-state="${key}">${label}</span><span class="run-end">${age}</span></div>
    </div>`).join('');
  return `<!doctype html><html lang="en" data-${esc(theme.id)} data-fun-mode="${esc(theme.id)}"${mode ? ` data-theme="${esc(mode)}"` : ''}><head><meta charset="utf-8">
${sheets.map(href => `<link rel="stylesheet" href="${esc(href)}">`).join('')}${colours}</head><body>
<aside id="run-sidebar" data-part="sidebar">
  <div id="sidebar-head" data-part="sidebar-head"><h1><span id="logo"><img id="logo-icon" src="${esc(face)}" alt="" width="26" height="26"><span class="logo-word"><span class="logo-slash">/</span>orc</span></span></h1><span class="tp-head-tools"><i class="tp-search"></i><i class="tp-filter"></i></span></div>
  <div id="search-bar" data-part="sidebar-search"><b>New run</b></div>
  <div id="list" data-part="run-list">${runs}</div>
</aside>
<main>
  <section id="new-view" class="newconv">
    <h2 class="nc-title">What should we build in <span class="nc-project-switch">web</span>?</h2>
    <div class="newconv-prompt">
      <div class="tp-prompt">Add rate limiting to the login endpoint.</div>
      <footer><span class="tp-pick">Claude Code · Opus</span><span class="tp-pick">Medium</span><button type="button" id="nc-send" tabindex="-1">Build</button></footer>
    </div>
    <div class="nc-tray"><span class="nc-status"><strong>Enter to build</strong> · Shift+Enter for a new line</span></div>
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
    for (const frame of root.querySelectorAll('[data-theme-frame]')) {
      const page = frame.contentDocument?.documentElement;
      if (!page) continue;
      const mode = modeOf(frame.closest('[data-theme-card]'));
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
    // For a zip, plugin is Orc's own base theme. Only colours and the
    // embedded icon come from the zip, never a URL, module or stylesheet.
    show(card, plugin, basePlugin, preview) {
      const frame = card.querySelector('[data-theme-frame]');
      if (!frame) return;
      docs.set(frame, miniDocHtml(plugin, basePlugin, preview, modeOf(card)));
      nearScreen.observe(frame);
    },
    // Every card is one size, so the first sets the scale for all of them.
    fit() {
      const screen = root.querySelector('[data-theme-screen]');
      fit.disconnect();
      if (screen) fit.observe(screen);
    },
  };
}
