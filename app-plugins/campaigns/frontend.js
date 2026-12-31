// Projects are vaults now (app-plugins/vaults). An address from when they had a
// screen of their own opens the vault that has what it named.

// What a project's tabs are on a vault.
const TABS = { overview: 'board', context: 'notes' };

export function activate({ signal, view }) {
  async function show(hash) {
    const [, project = '', tab = 'board'] = hash.split('/');
    const response = await fetch('/api/vaults', { signal, cache: 'no-store' }).catch(() => null);
    const { vaults = [] } = response?.ok ? await response.json() : {};
    // Left, or sent on already, while the vaults were read.
    if (location.hash !== `#${hash}`) return;
    const vault = vaults.find(each => each.work?.id === project);
    location.replace(vault ? `#vaults/${encodeURIComponent(vault.slug)}/${encodeURIComponent(TABS[tab] || tab)}` : '#vaults');
  }
  view({ hash: 'campaigns', subroutes: true, wide: true, show, hide() {} });
}
