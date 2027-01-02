// Vaults: the page that lists them beside plugins' folders, New vault, and
// each vault's own screen. One reading of /api/vaults feeds them all, with the
// sidebar's pins and the menu beside its Vaults button.
import { $, announce, toast } from '/js/core.js';
import { attachmentKind } from '/js/chat-timeline.js';
import { onLiveEvent } from '/js/live-events.js';
import { PLUGIN_FOLDERS_CHANGED } from '/js/app-plugins.js';
import { IMAGE_ACCEPT } from '/js/prompt-composer.js';
import { canChangeScreen, changeScreen } from '/js/screen-change.js';
import { NAV_PREFS_CHANGED } from '/js/sidebar-nav-prefs.js';
import { openCreate } from './create.js';
import { vaultHref } from './features.js';
import { openLibrary, vaultPreviewHtml } from './library.js';
import { openNav } from './nav.js';
import { request, vaultUrl } from './page.js';
import { openRoom } from './room.js';
import { openScreen } from './screen.js';
import { confirmDelete, openLook } from './settings.js';
import { setPinned, switchVaultPlugin, vaultStatus } from './things.js';

const SIDEBAR_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4" width="17" height="15" rx="2"/><circle cx="12" cy="11.5" r="3.5"/><path d="M12 8v1.2M12 13.8V15M8.5 11.5h1.2M14.3 11.5h1.2M7 19v1.5M17 19v1.5"/></svg>';
const STYLES = ['work.css', 'library.css', 'vaults.css', 'screen.css', 'board.css'];
// New vault's own address. A dot starts no vault's slug.
const NEW = '.new';
const TABS = new Set(['overview', 'board', 'runs', 'notes', 'sprint', 'automations', 'settings', 'diagram']);
const RUNS_MS = 5000, BUILDING_MS = 3000;

function parse(hash) {
  const [, name = '', tab = ''] = String(hash).replace(/^#/, '').split('/');
  let slug = name;
  try { slug = decodeURIComponent(name); } catch {}
  // A proposal's alert links to it, and proposals wait on Notes.
  const wanted = tab === 'proposals' ? 'notes' : tab;
  return { slug, tab: TABS.has(wanted) ? wanted : 'overview' };
}

// Only a deliberate paste can contact the image host. Never fetch links from
// saved messages, and give the tray its own copy so Remove leaves the source alone.
async function imageFiles(url, name) {
  const response = await fetch(url, { credentials: 'same-origin', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
  const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (!response.ok || !IMAGE_ACCEPT.split(',').includes(type)) return null;
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 10 * 1024 * 1024) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return [new File(chunks, name, { type })];
}

async function pasteImage(event) {
  const box = event.target, data = event.clipboardData;
  if (event.defaultPrevented || !data || !window.orcAttachFiles || box.readOnly
      || !box.matches('#project-chat-prompt, #chat-prompt, #vault-new-prompt')) return;
  // The shared tray already took any file in items. WebKit can expose it only in files.
  if (data.files.length) {
    event.preventDefault();
    return window.orcAttachFiles(box, [...data.files]);
  }
  const text = (data.getData('text/plain') || data.getData('text/uri-list')).trim();
  if (!/^(?:https?:\/\/|\/api\/|\/runs\/)\S+$/i.test(text)) return;
  let url;
  try { url = new URL(text, location.origin); } catch { return; }
  if (url.username || url.password || (url.origin !== location.origin && url.protocol !== 'https:')) return;
  const runImage = url.origin === location.origin && /^\/api\/runs\/[^/]+\/(chat-image|media)$/.test(url.pathname);
  const name = (runImage ? url.searchParams.get('path') || 'image.png' : url.pathname).split('/').pop();
  if (attachmentKind(name) !== 'image') return;
  event.preventDefault();
  const before = box.value, start = box.selectionStart, end = box.selectionEnd;
  if (await window.orcAttachFiles(box, imageFiles(url, name)) !== false || !box.isConnected) return;
  // A slow download must never replace words typed in the meantime.
  if (box.value === before) {
    box.setRangeText(text, start, end, 'end');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
  toast('Could not attach that image. Try copying the image itself.', { tone: 'error' });
}

export async function activate({ signal, base, commands, view: registerView }) {
  const styles = STYLES.map(name => Object.assign(document.createElement('link'), { rel: 'stylesheet', href: base + name }));
  await Promise.all(styles.map(style => new Promise(resolve => {
    for (const event of ['load', 'error']) style.addEventListener(event, resolve, { once: true });
    signal.addEventListener('abort', resolve, { once: true });
    document.head.append(style);
  })));
  if (signal.aborted) {
    styles.forEach(style => style.remove());
    return () => {};
  }

  const section = document.createElement('section');
  section.id = 'vaults-view';
  section.setAttribute('aria-labelledby', 'vaults-title');
  section.addEventListener('paste', pasteImage, { signal });
  section.hidden = true;
  if ($('servers-view')) $('servers-view').after(section);
  else $('settings-view').before(section);

  const button = document.createElement('orc-icon-button');
  button.id = 'vaults-btn';
  for (const [name, value] of [['href', '#vaults'], ['label', 'Vaults'], ['size', 'compact']]) button.setAttribute(name, value);
  button.innerHTML = SIDEBAR_ICON;
  const anchor = $('calendar-btn') || $('evals-btn') || $('stats-btn');
  if (anchor) anchor.after(button);
  else $('sidebar-footer')?.append(button);

  // ---- The vaults ----

  let data = null, problem = '', reading = 0, readAt = 0, again = 0;
  let active = false, route = { slug: '', tab: 'overview' }, screenShows = '', fresh = null;
  const find = slug => data?.vaults.find(vault => vault.slug === slug);

  async function read(pressed = false) {
    const turn = ++reading;
    readAt = Date.now();
    if (pressed) {
      problem = '';
      draw();
    }
    const { ok, data: next } = await request('/api/vaults');
    // Try again shows that it tried, however fast it fails.
    if (pressed && !ok) await new Promise(resolve => setTimeout(resolve, Math.max(0, readAt + 500 - Date.now())));
    if (turn !== reading || signal.aborted) return;
    if (ok && Array.isArray(next.vaults)) [data, problem] = [next, ''];
    else problem = next.error || 'Could not load your vaults.';
    draw();
    clearTimeout(again);
    if (data?.vaults.some(vault => vault.building)) again = setTimeout(read, BUILDING_MS);
  }
  function draw() {
    nav.draw();
    if (!active) return;
    if (!route.slug) library.show(data, problem);
    else if (screenShows === NEW) create.refresh();
    else if (screenShows && find(screenShows)) screen.refresh(find(screenShows));
    else show(location.hash);
  }
  // Something the list is made of changed. Several at once are one reading.
  let soon = 0;
  function stale(wait = 0) {
    clearTimeout(soon);
    soon = setTimeout(read, wait);
  }

  /** Talks to the records' addresses, which hold what a vault links and runs. */
  async function ask(path = '', body = null) {
    const response = await fetch(`/api/campaigns${path && `/${path}`}`, { signal, cache: 'no-store',
      ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    const reply = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(reply.error || `Request failed (${response.status}).`), { code: reply.code });
    return reply;
  }
  async function send(path, body) {
    const { ok, data: reply } = await request(path, body);
    if (!ok) throw new Error(reply.error || 'Could not save. Try again.');
    return reply;
  }

  const does = {
    new: () => { location.hash = vaultHref(NEW); },
    retry: () => read(true),
    async pin(thing) {
      const on = !thing.pinned;
      await setPinned(thing, on, (id, body) => ask(`${id}/choose`, body));
      announce(on ? `${thing.name} is in the sidebar.` : `${thing.name} is out of the sidebar.`);
      if (thing.kind === 'vault') await read();
    },
    look: ({ slug }) => openLook({ find: () => find(slug),
      choose: async body => {
        await ask(`${find(slug).work.id}/choose`, body);
        await read();
      },
      rename: async name => {
        await send(vaultUrl(slug), { name });
        await read();
      } }),
    async done({ work, name }) {
      await ask(`${work.id}/done`, { done: !work.done });
      announce(work.done ? `${name} is back.` : `${name} is marked done.`);
      await read();
    },
    settings: ({ slug }) => { location.hash = vaultHref(slug, 'settings'); },
    async remove({ name, plugin: { id } }) {
      await switchVaultPlugin(id, false);
      toast(`Removed ${name} from Vaults`, { tone: 'success', description: 'What you saved stays on this computer. Bring it back from New vault’s templates.',
        actions: [{ label: 'Undo', onClick: () => act('restore', id) }] });
    },
    restore: id => switchVaultPlugin(id, true),
    delete: ({ slug, name }) => confirmDelete(name, async () => {
      await send(`${vaultUrl(slug)}/delete`, { confirm: true });
      data = { ...data, vaults: data.vaults.filter(vault => vault.slug !== slug) };
      if (route.slug === slug) location.hash = 'vaults';
      await read();
    }),
  };
  const act = (name, vault) => Promise.resolve().then(() => does[name](vault)).catch(error => { if (error.name !== 'AbortError') toast(error.message, { tone: 'error' }); });
  // A row of the page or the menu, which may be a plugin's.
  const actOn = (name, thing) => {
    if (thing?.kind === 'plugin' && name === 'settings') location.hash = `settings/plugin/${encodeURIComponent(thing.plugin.id)}`;
    else act(name, name === 'pin' || name === 'remove' ? thing : thing?.vault);
  };

  // ---- Where the user is ----

  const room = openRoom();
  const nav = openNav({ button, signal, data: () => data, read, act: actOn });
  const library = openLibrary({ host: section, signal, act: actOn });
  const screen = openScreen({ section, signal, room, ask, data: () => data, act, changed: () => stale() });
  const create = openCreate({ host: section, room, data: () => data, send: request, made: detail => {
    fresh = detail;
    data = { ...data, vaults: [...data.vaults.filter(vault => vault.slug !== detail.vault.slug), { ...detail.vault, work: detail.work, building: detail.build?.state === 'building' }] };
    location.replace(vaultHref(detail.vault.slug));
    stale();
  } });
  const missing = document.createElement('div');
  missing.className = 'pj-scroll';

  // Opening a folder grows its page into the vault's.
  const GROWS = 'vault-page';
  let shows = 0;
  function show(hash) {
    const turn = ++shows, { slug, tab } = parse(hash);
    const sheet = active && tab === 'overview' && find(slug) && canChangeScreen() ? library.sheet(slug) : null;
    if (!sheet) {
      swap(hash);
      return;
    }
    const box = sheet.getBoundingClientRect();
    let page = null;
    sheet.style.setProperty('view-transition-name', GROWS);
    changeScreen(GROWS, () => {
      sheet.style.removeProperty('view-transition-name');
      // The user may have gone elsewhere while the page was being pictured.
      if (turn !== shows) return;
      swap(hash);
      page = section.querySelector('.pp-stage');
      page?.style.setProperty('view-transition-name', GROWS);
    }, { x: box.left + box.width / 2, y: box.top + box.height / 2 }).then(() => page?.style.removeProperty('view-transition-name'));
  }
  function swap(hash) {
    const arriving = !active || parse(hash).slug !== route.slug;
    route = parse(hash);
    active = true;
    section.hidden = false;
    const { slug, tab } = route, vault = find(slug);
    if (slug) library.hide();
    if (slug !== NEW) create.hide();
    missing.remove();
    // The room New vault was made in goes on to that vault while its page is built.
    const goesOn = fresh?.vault.slug === slug && fresh.build?.state === 'building';
    if (slug !== NEW && !goesOn && (screenShows === NEW || fresh?.vault.slug === slug || !vault)) room.leave();
    screenShows = vault || (slug === NEW && data) ? slug : '';
    if (!vault) screen.hide();
    if (!slug) {
      room.leave();
      library.show(data, problem);
    } else if (screenShows === NEW) create.show(hash.endsWith('/cloudflare'));
    else if (vault) {
      screen.show(vault, tab, fresh?.vault.slug === slug ? fresh : null);
      if (fresh?.buildError) toast(fresh.buildError, { tone: 'error' });
      if (fresh?.syncError) toast(fresh.syncError, { tone: 'error' });
      fresh = null;
    } else {
      missing.innerHTML = data ? '<p class="pj-empty" role="status">That vault is not here any more. <a href="#vaults">All vaults</a></p>'
        : problem ? '<p class="pj-empty" role="alert"><span></span> <button type="button" class="pf-link">Try again</button></p>'
          : '<p class="pj-empty is-waiting" role="status">Loading…</p>';
      if (!data && problem) {
        missing.querySelector('span').textContent = problem;
        missing.querySelector('button').onclick = () => read(true);
      }
      section.append(missing);
    }
    if (!arriving) return;
    if (screenShows !== NEW) $('vaults-title')?.focus({ preventScroll: true });
    if (Date.now() - readAt > RUNS_MS) read();
  }
  function hide() {
    shows += 1;
    active = false;
    screenShows = '';
    section.hidden = true;
    screen.hide();
    create.hide();
    library.hide();
    missing.remove();
    room.leave();
  }

  commands(() => [
    ...(data?.vaults || []).map(vault => ({
      label: `Vault: ${vault.name}`, searchOnly: true, sub: 'Open its page',
      hint: vault.page?.exists || vault.building ? vaultStatus(vault).text : 'No page yet',
      previewList: () => vaultPreviewHtml(vault),
      actionLabel: 'Open vault', action: () => { location.hash = vaultHref(vault.slug); },
    })),
    { label: 'Open Vaults', sub: 'Your vaults, and the plugins that keep a folder there', action: () => { location.hash = 'vaults'; } },
    { label: 'New vault', sub: 'A page of your own, with a chat that builds it and starts runs', action: does.new },
  ]);
  registerView({ hash: 'vaults', subroutes: true, wide: true, show, hide });

  // ---- What changes the list from outside ----

  // Something changed in a vault: here, in another window or through its chat.
  for (const kind of ['project-page', 'vault-page']) signal.addEventListener('abort', onLiveEvent(kind, () => stale(200)), { once: true });
  document.addEventListener('orc:runs', () => { if (Date.now() - readAt > RUNS_MS) read(); }, { signal });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - readAt > RUNS_MS) read(); }, { signal });
  for (const event of ['orc-model-places-updated', 'orc:projects-hidden', 'orc:project-renamed']) window.addEventListener(event, () => stale(), { signal });
  // A plugin, or what the sidebar shows, changed: the vaults themselves did not.
  const redraw = () => {
    nav.draw();
    library.refresh();
    create.refresh();
  };
  for (const event of ['orc-plugins-changed', PLUGIN_FOLDERS_CHANGED, NAV_PREFS_CHANGED]) window.addEventListener(event, redraw, { signal });
  const modeWatch = new MutationObserver(() => library.refresh());
  modeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.addEventListener('pageshow', event => { if (event.persisted && active) show(location.hash); }, { signal });
  read();

  return () => {
    hide();
    clearTimeout(again);
    clearTimeout(soon);
    modeWatch.disconnect();
    section.remove();
    button.remove();
    styles.forEach(style => style.remove());
    if (location.hash === '#vaults' || location.hash.startsWith('#vaults/')) location.hash = 'new';
  };
}
