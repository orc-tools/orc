// Hive in Orc: a button in the sidebar opens a town of everything that is under
// way (#orc-hive), and one on the town gives it a window of its own.
import { $ } from '/js/core.js';
import { openPluginWindow } from '/js/desktop-windows.js';

const HASH = 'orc-hive';
const PAGE = '/api/orc-hive/page';

/** Gives the town a borderless window that can move to another screen. */
const split = () => openPluginWindow({ id: HASH, page: PAGE });

export async function activate({ base, commands, view: registerView, viewGroup }) {
  // Paired phones cannot access Hive, while linked-computer views operate the host's Orc.
  if (window.ORC_INSTANCE?.remote) return undefined;
  const style = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${base}hive.css` });
  await new Promise(resolve => {
    style.onload = style.onerror = resolve;
    document.head.append(style);
  });
  const view = Object.assign(document.createElement('section'), { id: 'orc-hive-view', className: 'hive', hidden: true });
  view.setAttribute('aria-label', 'Hive');
  view.innerHTML = '<div class="hive-tools"><orc-button class="hive-split" variant="ghost" size="compact">Open in its own window</orc-button></div>';
  view.querySelector('.hive-split').addEventListener('click', split);
  // A link to a run opens a new page from the town's own window. Here it is this one.
  view.addEventListener('click', event => {
    const link = event.composedPath().find(node => node.localName === 'a');
    if (!link) return;
    event.preventDefault();
    location.hash = link.hash;
  });
  $('settings-view').after(view);

  let hive;
  const problem = Object.assign(document.createElement('p'), {
    className: 'hive-notice', textContent: 'Could not load Hive. Reload Orc to try again.',
  });
  const hide = () => {
    view.hidden = true;
    problem.remove();
    hive?.destroy();
    hive = null;
  };
  registerView({
    hash: HASH, wide: true, hide,
    async show() {
      if (!view.hidden) return;
      view.hidden = false;
      // Leave Townlet and the island models out of Chat's startup. The user
      // may already have left Hive by the time the first import finishes.
      try {
        const [{ mountHive }, { usageSnapshot }] = await Promise.all([import('./hive.js'), import('/js/provider-usage.js')]);
        if (!view.hidden) hive ??= mountHive(view, { usageSnapshot });
      } catch (error) {
        console.warn('Hive could not open the map.', error);
        if (!view.hidden) view.querySelector('.hive-tools').append(problem);
      }
    },
  });
  viewGroup({ id: HASH, buttonId: 'orc-hive-btn', caption: 'Hive', tab: { id: 'town', label: 'Hive', hash: HASH, sectionId: view.id } });
  commands(() => [
    { label: 'Hive', sub: 'A living town of everything Orc is doing', keywords: ['city', 'town', 'board', 'second monitor'], action: () => { location.hash = HASH; } },
    { label: 'Hive: open in its own window', searchOnly: true, keywords: ['city', 'second monitor', 'split'], action: split },
  ]);
  return () => {
    hide();
    view.remove();
    style.remove();
    if (location.hash === `#${HASH}`) location.hash = 'settings';
  };
}
