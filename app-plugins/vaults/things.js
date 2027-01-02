// The user's vaults, and the plugins with a screen of their own. Each says one
// thing about itself and can be pinned to the sidebar. The Vaults page and its
// menu list the vaults and the plugins that brought a folder; the sidebar draws
// whichever the user pinned.
import { canOpenPluginSettings, canSwitchPlugin, mutatePlugins, pluginOn, pluginScreens, refreshAppPlugins, switchAction } from '/js/app-plugins.js';
import { stampInSentence } from '/js/core.js';
import { hiddenNavIds, hideNavItem, pinnedPluginIds, pluginButtonId, setPluginPinned, showNavItem } from '/js/sidebar-nav-prefs.js';
import { plural, vaultHref } from './features.js';
import { pluginIcon, pluginMark, vaultIcon, vaultIconHue, vaultMark } from './icons.js';

const DAY_MS = 86_400_000;
const clock = date => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
// Orc keeps some of these times in UTC and others with an offset, so they only
// compare as moments, written one way.
const latest = (...times) => {
  const at = Math.max(...times.map(time => Date.parse(time) || 0));
  return at ? new Date(at).toISOString() : '';
};

export const vaultButtonId = slug => `vault-btn-${slug}`;

/** What a vault says of itself, the most pressing first: {tone, text}. */
export function vaultStatus(vault, now = new Date()) {
  const needs = (Number(vault.pending) || 0) + (vault.work?.needsYou || 0);
  if (needs) return { tone: 'gate', text: plural(needs, 'needs you', 'need you') };
  if (vault.building) return { tone: 'work', text: 'Building' };
  if (vault.work?.working) return { tone: 'work', text: `${vault.work.working} working` };
  const next = new Date(vault.nextAt || '');
  if (next > now && next - now < DAY_MS) return { tone: '', text: `Next at ${clock(next)}` };
  const updated = new Date(latest(vault.updatedAt, vault.work?.updatedAt));
  if (Number.isNaN(updated.getTime())) return { tone: '', text: 'Not updated yet' };
  return { tone: '', text: `Updated ${updated.toDateString() === now.toDateString() ? clock(updated) : stampInSentence(updated, now)}` };
}

// Clear plastic holds this much colour at each hue before a screen clips it.
const CHROMA = [[40, 65, .142], [85, 115, .112], [180, 215, .1]];
const chromaOf = hue => CHROMA.find(([from, to]) => hue >= from && hue < to)?.[2] ?? .118;

function vaultThing(vault, hidden) {
  const repos = vault.work?.repos || [];
  const hue = vaultIconHue(vault);
  return {
    key: vault.slug, kind: 'vault', vault, name: vault.name || vault.slug, href: vaultHref(vault.slug),
    icon: (size, className) => vaultIcon(vault, size, className), mark: () => vaultMark(vault), hue, chroma: chromaOf(hue), tag: repos.length ? plural(repos.length, 'repo') : '',
    words: repos.join(' '), status: vaultStatus(vault), done: Boolean(vault.work?.done),
    updatedAt: latest(vault.updatedAt, vault.work?.updatedAt),
    // A vault without a record (a preview of Orc) has nowhere to keep a pin.
    pinned: vault.work ? Boolean(vault.work.sidebar) && !hidden.has(vaultButtonId(vault.slug)) : null,
  };
}

const folderStatus = folder => (typeof folder?.status === 'function' ? folder.status() : folder?.status);

// A plugin whose manifest says "vault" comes and goes like one: Remove from
// Vaults switches it off, and New vault's templates bring it back.
const vaultPlugins = () => {
  const state = window.ORC_APP_PLUGINS;
  return window.ORC_INSTANCE?.remote ? [] : (state?.plugins || []).filter(plugin => plugin.vault && !plugin.error && canSwitchPlugin(plugin, state));
};
export const removedPlugins = () => vaultPlugins().filter(plugin => !pluginOn(plugin));

/** Switches one of those on or off here. What the user keeps in it stays. Returns where it opens. */
export async function switchVaultPlugin(id, on) {
  const state = await refreshAppPlugins({ force: true });
  const plugin = state.plugins.find(other => other.id === id);
  if (pluginOn(plugin) !== on) await mutatePlugins(state, switchAction(plugin, on), { id });
  return pluginScreens().find(other => other.id === id)?.href || '';
}

function pluginThing(plugin, hidden, pinned) {
  const { folder } = plugin;
  return {
    settings: canOpenPluginSettings(window.ORC_APP_PLUGINS.plugins.find(({ id }) => id === plugin.id)),
    removable: vaultPlugins().some(({ id }) => id === plugin.id),
    key: `plugin:${plugin.id}`, kind: 'plugin', plugin, name: plugin.name, href: plugin.href,
    icon: (size, className) => pluginIcon(plugin, size, className), mark: () => pluginMark(plugin),
    hue: folder?.hue, chroma: folder?.chroma ?? chromaOf(folder?.hue), tag: folder?.count || '', words: 'plugin',
    status: plugin.badge ? { tone: 'gate', text: `${plugin.badge} new` }
      : plugin.updateReady ? { tone: 'work', text: 'Update ready' } : folderStatus(folder) || { tone: '', text: 'Up to date' },
    done: false, updatedAt: latest(folder?.updatedAt),
    pinned: plugin.buttonId ? !hidden.has(plugin.buttonId) : pinned.has(plugin.id) && !hidden.has(pluginButtonId(plugin.id)),
  };
}

/** Everything that can be pinned. `data` is /api/vaults as last read. */
export function things(data) {
  const hidden = new Set(hiddenNavIds()), pinned = new Set(pinnedPluginIds());
  return [...(data?.vaults || []).map(vault => vaultThing(vault, hidden)),
    ...pluginScreens().map(plugin => pluginThing(plugin, hidden, pinned))];
}

/** What the Vaults page and its menu list. */
export const listed = data => things(data).filter(thing => thing.kind === 'vault' || thing.plugin.folder);

/** Puts a thing in the sidebar, or takes it out. `choose(id, body)` keeps a vault's choice. */
export async function setPinned(thing, on, choose) {
  if (thing.kind === 'vault') {
    const id = vaultButtonId(thing.key);
    if (Boolean(thing.vault.work.sidebar) !== on) await choose(thing.vault.work.id, { sidebar: on });
    // Hidden from the sidebar's own menu, it stays hidden until it is pinned again.
    if (on) showNavItem(id);
  } else if (thing.plugin.buttonId) (on ? showNavItem : hideNavItem)(thing.plugin.buttonId);
  else {
    setPluginPinned(thing.plugin.id, on);
    if (on) showNavItem(pluginButtonId(thing.plugin.id));
  }
}
