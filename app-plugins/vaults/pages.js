// The pages on a project's board, each in a frame of its own: one the project's
// chat made, or a vault's, which the Vaults plugin goes on building and feeding.
import { esc, toast } from '/js/core.js';
import { onLiveEvent } from '/js/live-events.js';
import { pageBridge } from './page-bridge.js';

const IDLE_POLL_MS = 12000;
const BUSY_POLL_MS = 1500;
// A page that never says it has loaded still takes its place.
const FRAME_SWAP_MS = 4000;

export const orcMode = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

async function askVault(slug, action = '', body = null) {
  const response = await fetch(`/api/vaults/${encodeURIComponent(slug)}${action && '/' + action}`, {
    cache: 'no-store', ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Orc could not read this vault.'), { status: response.status });
  return data;
}

/**
 * `save(pageId, changes)` keeps what a page saved about itself, `undoOwn(pageId)`
 * puts back one of the project's own as it was, `draft(text)` puts words in the project's chat for the user to send, `compose(project, text)`
 * opens New conversation, and `changed(pieceId)` hears that a vault's page
 * started or stopped building.
 */
export function openPages({ signal, save, undoOwn, draft, compose, changed }) {
  const shown = new Map(); // piece id -> { slot, piece, facts, version, detail, live, timer }
  const frames = () => [...shown.values()].flatMap(entry => [...entry.slot.querySelectorAll('iframe')]);
  const entryOf = frame => [...shown.values()].find(entry => entry.slot.contains(frame));
  const bridge = pageBridge({ signal, frames, owner: frame => entryOf(frame)?.page, mode: orcMode });
  const tell = (entry, what) => entry.slot.querySelectorAll('iframe').forEach(frame => bridge.tell(frame, what));

  // Each version loads in a frame of its own over the one on show, which stays
  // until the new one has loaded: changing one frame's address would add every
  // save to the Back button's history.
  function load(entry, version, src) {
    if (entry.version === version) return;
    entry.version = version;
    const old = [...entry.slot.children];
    const frame = document.createElement('iframe');
    Object.assign(frame, { className: 'pc-frame', title: `${entry.piece.title || 'Page'}, a page`, src: `${src}?v=${encodeURIComponent(version)}&mode=${orcMode()}` });
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    const settle = () => {
      clearTimeout(entry.swapping);
      frame.classList.remove('is-loading');
      old.forEach(each => each.remove());
    };
    if (old.some(each => each.localName === 'iframe')) {
      frame.classList.add('is-loading');
      frame.addEventListener('load', settle, { once: true });
      clearTimeout(entry.swapping);
      entry.swapping = setTimeout(settle, FRAME_SWAP_MS);
    } else settle();
    entry.slot.append(frame);
  }
  function say(entry, html) {
    entry.version = '';
    entry.slot.innerHTML = `<p class="pc-empty">${html}</p>`;
  }

  // ---- A page of the project's own ----

  function showOwn(entry) {
    const { id, version, live } = entry.facts;
    entry.page ||= {
      name: 'orcProject', live: () => entry.facts.live,
      sites: () => {
        const { runs = [], sprint } = entry.facts.live || {};
        const issues = [...(sprint?.next || []), ...(sprint?.columns || []).flatMap(column => column.issues)];
        return [...runs.map(run => run.pr?.url), ...issues.map(issue => issue.url)].filter(Boolean);
      },
      compose: async text => draft(text),
      ask: async text => draft(`Change the page “${entry.piece.title || 'Page'}”: ${text}`),
      save: changes => save(entry.facts.id, changes),
    };
    if (!version) return say(entry, 'Nothing here yet. Ask for it in the chat and it fills in.');
    load(entry, version, `/api/campaigns/projects/${id}/frame`);
    const told = JSON.stringify(live);
    if (entry.told !== told) tell(entry, 'Live');
    entry.told = told;
  }

  // ---- A vault's page ----

  async function readVault(entry) {
    clearTimeout(entry.timer);
    const { vault } = entry.piece;
    const turn = entry.turn = (entry.turn || 0) + 1;
    try {
      const [detail, helpers] = await Promise.all([askVault(vault), import('/vault-app/vault-helpers.js')]);
      if (shown.get(entry.piece.id) !== entry || turn !== entry.turn) return;
      const was = entry.detail?.build?.state;
      entry.detail = detail;
      entry.page ||= vaultPage(entry, helpers);
      const { exists, version } = detail.vault.page;
      if (exists) load(entry, version, `/api/vaults/${encodeURIComponent(vault)}/frame`);
      else say(entry, 'This vault has no page yet. Ask for one in the chat.');
      if (entry.live === undefined) readVaultLive(entry);
      const told = JSON.stringify(entry.page.state());
      if (entry.told !== told) tell(entry, 'State');
      entry.told = told;
      if (was !== detail.build?.state) changed(entry.piece.id);
    } catch (error) {
      if (shown.get(entry.piece.id) !== entry || turn !== entry.turn) return;
      if (!entry.version) {
        say(entry, error.status === 404 ? 'The vault this page comes from is gone.' : esc(error.message));
      }
    }
    if (!document.hidden) entry.timer = setTimeout(() => readVault(entry), building(entry.piece.id) ? BUSY_POLL_MS : IDLE_POLL_MS);
  }
  async function readVaultLive(entry) {
    const { live = null } = await askVault(entry.piece.vault, 'live').catch(() => ({}));
    if (shown.get(entry.piece.id) !== entry) return;
    entry.live = live;
    tell(entry, 'Live');
  }
  function vaultPage(entry, { vaultPageState }) {
    const { vault } = entry.piece;
    const post = async (action, body) => {
      try {
        const reply = await askVault(vault, action, body);
        if (action !== 'compose') readVault(entry);
        return reply;
      } catch (error) { return { error: error.message }; }
    };
    return {
      name: 'orcVault', asksAtOnce: true,
      live: () => entry.live, state: () => vaultPageState(entry.detail),
      sites: () => [],
      ask: async prompt => (await post('build', { prompt })).error || '',
      compose: async id => {
        const { project, prompt, error } = await post('compose', { id });
        return error || compose(project, prompt);
      },
      stop: () => post('stop', {}),
      save: changes => askVault(vault, 'page-state', { changes }).catch(() => {}),
    };
  }

  const building = id => shown.get(id)?.detail?.build?.state === 'building';
  const vaults = () => [...shown.values()].filter(entry => entry.piece.vault);

  const unhear = [
    onLiveEvent('vault-live', event => vaults().filter(entry => entry.piece.vault === event.slug).forEach(readVaultLive)),
    onLiveEvent('state', ({ reopened }) => { if (reopened) vaults().forEach(readVaultLive); }),
  ];
  document.addEventListener('visibilitychange', () => {
    for (const entry of vaults()) document.hidden ? clearTimeout(entry.timer) : readVault(entry);
  }, { signal });
  const themed = new MutationObserver(bridge.tellMode);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  function drop(id) {
    const entry = shown.get(id);
    clearTimeout(entry?.timer);
    clearTimeout(entry?.swapping);
    shown.delete(id);
  }
  signal.addEventListener('abort', () => {
    [...shown.keys()].forEach(drop);
    unhear.forEach(stop => stop());
    themed.disconnect();
  }, { once: true });

  return {
    /** Shows a page piece's page in `slot`. `facts` is what the board says of one of the project's own. */
    show(piece, slot, facts) {
      const known = shown.get(piece.id);
      const entry = known || { slot };
      Object.assign(entry, { piece, facts });
      shown.set(piece.id, entry);
      if (!piece.vault) showOwn(entry);
      else if (!known) {
        slot.innerHTML = '<p class="pc-empty is-waiting" role="status">Opening the page…</p>';
        readVault(entry);
      }
    },
    drop,
    building,
    canUndo: piece => {
      const { facts, detail } = shown.get(piece.id) || {};
      return piece.vault ? detail?.snapshots > 0 && !building(piece.id) : Boolean(facts?.canUndo);
    },
    /** Puts a page back as it was before its last change. */
    async undo(piece) {
      const entry = shown.get(piece.id);
      try {
        if (!piece.vault) return await undoOwn(entry.facts.id);
        await askVault(piece.vault, 'undo', {});
        readVault(entry);
      } catch (error) { toast(error.message, { tone: 'error' }); }
      return undefined;
    },
  };
}
