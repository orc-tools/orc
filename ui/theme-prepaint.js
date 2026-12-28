// A window beside the main one, such as QA's, wears the theme and mode the main
// one wears: the host's choice when there is one, else this browser's own. It
// blocks, so nothing is painted in the wrong colours first, and it goes after
// /app-plugin-state.js and the line that sets ORC_HOST_THEME.
(() => {
  const stored = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const host = window.ORC_HOST_THEME;
  const accent = document.documentElement.dataset.basicsAccent = (host ? host.basicsAccent : stored('orcBasicsAccent')) || 'green';
  if (/^#[0-9a-f]{6}$/.test(accent)) document.documentElement.style.setProperty('--basics-custom', accent);
  const mode = host ? host.mode : stored('orcTheme');
  if (mode === 'light' || mode === 'dark') document.documentElement.dataset.theme = mode;
  const themes = (window.ORC_APP_PLUGINS?.plugins || [])
    .filter(plugin => plugin.enabled && !plugin.error && plugin.contributes?.theme)
    .map(plugin => ({ id: plugin.contributes.theme.id, required: plugin.required }));
  const aliases = { hawkins: 'upside-down', leonida: 'grand-theft-orc', ocean: 'jellyfish' };
  const rawSaved = host ? host.funMode : stored('orcFunMode');
  const saved = aliases[rawSaved] || rawSaved;
  const theme = themes.find(entry => entry.id === saved) || themes.find(entry => entry.required);
  if (theme) {
    document.documentElement.setAttribute('data-' + theme.id, '');
    document.documentElement.dataset.funMode = theme.id;
  }
  if (stored('orcAnimationsOff') === '1') document.documentElement.setAttribute('data-animations-off', '');
})();
