// One library across projects. Paste into All saves to collect, or straight
// into a board to append frames without losing the originals.
import { $, announce, esc, toast } from '/js/core.js';
import { failureText } from '/js/dom-text.js';
import { compactAge } from '/js/filters.js';
import { SHEET_MEDIA } from '/js/layout-media.js';
import { bindReorder } from '/js/reorder.js';
import { SHORTCUT_IS_MAC } from '/js/shortcuts.js';
import { hiddenNavIds, pluginButtonId, setPluginPinned, showNavItem } from '/js/sidebar-nav-prefs.js';
import { ATTACH_ICON } from '/js/prompt-composer.js';
import { API, brief, card, icons, isPost } from './cards.js';
import { bindCapture, captureFile } from './capture.js';
import { editItem, editStory, present, storyForm, writeNote } from './dialogs.js';
import { editor } from './editor.js';
import { openFolder } from './folder.js';
import { cloud, syncControls, syncName } from './sync.js';

const HASH = 'link-arcade';
const CHAT = 'link-arcade:chat';
const shortcut = `<kbd>${SHORTCUT_IS_MAC ? '⌘ V' : 'Ctrl V'}</kbd>`;
const action = (key, label, icon = '', name = '') => `<button type="button" class="la-text" data-la="${key}" aria-label="${name || label}"${name ? ` title="${name}"` : ''}>${icon}<span>${label}</span></button>`;
const primary = (key, label, disabled = false) => `<orc-button size="compact" variant="primary" data-la="${key}"${disabled ? ' disabled' : ''}>${label}</orc-button>`;
const address = key => `#${HASH}${key ? '/' + key : ''}`;
const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function empty(board, picking, filtered, hasSaves) {
  if (filtered) return `<h2>No matching saves</h2>${action('reset', 'Clear filters')}`;
  if (picking) return '<h2>Everything’s on this board</h2><p>Paste something new or return to the board.</p>';
  return `<div aria-hidden="true" class="la-samples">${icons.note}${icons.image}${icons.video}</div>
    <h2>${board ? esc(board.name) : 'Paste your first reference'}</h2>
    <p>${shortcut} or drop a link, picture, video, Markdown or any other file here.</p>
    <p>${board ? 'Anything you add here also appears in All saves.' : 'Create a board to group saves by project or idea.'}</p>
    <div>${board && hasSaves ? action('library', 'Choose from library', icons.arcade) : action('note', 'Write a note', icons.note)}${primary('files', 'Choose files')}</div>`;
}

// Link Arcade brought its own sidebar button before it was pinned like a vault.
// Whoever used that one keeps it, in its place, as a pin.
function keepButton() {
  const OLD = 'link-arcade-btn', ORDER = 'orcSidebarFooterOrder', OPENED = 'orcViewGroupTab:link-arcade';
  try {
    const order = localStorage.getItem(ORDER) || '';
    if (!localStorage.getItem(OPENED) && !order.includes(`"${OLD}"`)) return;
    localStorage.removeItem(OPENED);
    if (order) localStorage.setItem(ORDER, order.replace(`"${OLD}"`, `"${pluginButtonId(HASH)}"`));
    if (hiddenNavIds().includes(OLD)) showNavItem(OLD);
    else setPluginPinned(HASH, true);
  } catch {}
}

export async function activate({ base, signal, commands, view: registerView, folder }) {
  if (window.ORC_INSTANCE?.remote) return;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'arcade.css';
  await new Promise(resolve => {
    style.onload = style.onerror = resolve;
    document.head.append(style);
  });
  if (signal.aborted) return style.remove();
  const view = document.createElement('section');
  view.id = 'link-arcade-view';
  view.hidden = true;
  view.setAttribute('aria-label', 'Link Arcade');
  view.innerHTML = `<div class="la-work">
    <header class="la-header">
      <div class="la-head"><h1 tabindex="-1">Link Arcade</h1><span class="la-hint">${shortcut} Paste anywhere</span>
        <div class="la-actions">${action('sync', 'Sync', cloud, syncName)}${action('note', 'New note', icons.note)}${action('files', 'Add files', ATTACH_ICON)}${action('chat', 'Chat', icons.chat)}</div>
        <input type="file" multiple hidden>
      </div>
      ${action('new', 'New board', icons.newBoard)}
      <nav class="la-nav" aria-label="Boards"></nav>
    </header>
    <div class="la-tools" hidden><div class="la-filters">
      <label class="la-search">${icons.search}<input type="search" aria-label="Search saves" placeholder="Search saves"></label>
      <orc-select aria-label="Filter by type" size="compact"><option value="all">All types</option><option value="link">Links</option>
        <option value="image">Images</option><option value="video">Videos</option><option value="audio">Audio</option>
        <option value="note">Notes</option><option value="markdown">Markdown</option><option value="file">Other files</option></orc-select>
    </div><div class="la-controls"></div></div>
    <div class="la-notice" role="status"></div>
    <div class="la-scroll"><div class="la-empty"><p class="is-waiting">Opening the library…</p></div>
      <div class="la-wall" hidden></div><div class="la-more" hidden>${action('more', 'Show more saves')}</div></div>
    </div><aside class="la-chat" aria-label="Board chat" hidden></aside>`;
  $('settings-view').after(view);
  const el = selector => view.querySelector(selector);
  const work = el('.la-work'), nav = el('.la-nav'), tools = el('.la-tools'), controls = el('.la-controls');
  const search = el('.la-search input'), filter = el('orc-select'), scroll = el('.la-scroll'), wall = el('.la-wall');
  const aside = el('aside'), toggle = el('.la-head [data-la=chat]'), notice = el('.la-notice');
  const narrow = window.matchMedia(SHEET_MEDIA);
  let state, board, items, chatOptions, scope = '', pending = {}, poll, timer, pageSize = 72;
  let picking = false, selected = [], chatOpen = false;
  let sync, sequence = 0, accepted = 0, deferred = false, syncing = 0;
  let lookups = false, catching = false, openedAt = 0, looking;
  const lookedUp = new Set(), drawn = new WeakMap();
  const syncButton = el('[data-la=sync]');
  syncButton.disabled = true;
  const syncPanel = syncControls(syncButton, async (route, data) => {
    // A lookup that landed after a review began would make that review stale.
    await looking?.catch(() => {});
    const rev = state.rev;
    // A poll started during Pause or Stop could return the previous status
    // with the same library revision. Wait for the command to settle first.
    syncing++;
    try {
      const result = await request(route, data);
      if (rev !== state.rev) draw();
      return result;
    } catch (error) {
      // Confirmation can reach the server even if its reply is lost.
      if (route === 'sync-confirm') {
        await request('state').catch(() => {});
        if (rev !== state.rev) draw();
      }
      throw error;
    } finally {
      syncing--;
      schedule();
    }
  });
  const showEditor = editor(aside, data => change('chat', data), signal);
  const arranging = () => board && !picking;
  const resize = new ResizeObserver(entries => {
    // Keep chronological DOM and keyboard order across the wall, even with
    // portrait stills beside short quotes. Each grid track is two pixels, and
    // eleven of them part one save from the next.
    for (const { target, borderBoxSize } of entries) {
      const height = borderBoxSize?.[0]?.blockSize || target.offsetHeight;
      if (height) target.style.gridRowEnd = `span ${Math.ceil(height / 2) + 11}`;
    }
  });

  function say(text) {
    clearTimeout(timer);
    notice.textContent = text;
    timer = setTimeout(() => { notice.textContent = ''; }, 3500);
  }

  function problem(error) {
    if (!signal.aborted) toast(failureText(error.message), { tone: 'error' });
  }

  function chat() {
    aside.hidden = !chatOpen;
    toggle.hidden = chatOpen;
    work.hidden = chatOpen && narrow.matches;
    if (state) showEditor(board || state, items, selected, pending[scope], chatOptions);
  }

  function toolbar() {
    const count = selected.length;
    tools.hidden = !board && !state.items.length;
    el('.la-filters').hidden = !!arranging();
    if (picking || count) {
      controls.innerHTML = `<span>${count} selected</span>${action('cancel', picking ? 'Cancel' : 'Clear')}
        ${primary('add', 'Add to board', !count)}`;
    } else if (board) {
      controls.innerHTML = `<span>${plural(board.frames.length, 'save')}</span>${action('rename', 'Edit board', icons.note)}
        ${board.frames.length ? action('library', 'From library', icons.add) : ''}${board.undo ? action('undo', 'Undo sequence') : ''}
        ${board.frames.length ? action('copy', 'Copy brief', icons.copy) + primary('present', 'Present') : ''}`;
    } else {
      controls.innerHTML = '<span class="la-tip">Use + to pick saves in order.</span>';
    }
  }

  function gallery() {
    if (!state) return;
    const active = document.activeElement?.closest('.la-card');
    const focused = document.activeElement?.dataset.la;
    const find = search.value.trim().toLowerCase();
    const type = filter.value || 'all';
    let rows = state.items;
    if (arranging()) rows = board.frames.map(row => items.get(row.id));
    else if (picking || find || type !== 'all') {
      const inBoard = new Set(board?.frames.map(row => row.id));
      rows = rows.filter(item => (!picking || !inBoard.has(item.id)) && (type === 'all' || type === item.kind)
        && (!find || [item.title, item.name, item.url, item.excerpt, item.note].some(text => text?.toLowerCase().includes(find))));
    }
    const shown = arranging() ? rows : rows.slice(0, pageSize);
    wall.classList.toggle('la-sequence', !!arranging());
    wall.hidden = !shown.length;
    el('.la-more').hidden = shown.length === rows.length;
    el('.la-empty').hidden = !!shown.length;
    if (!shown.length) el('.la-empty').innerHTML = empty(board, picking, find || type !== 'all', items.size);
    // Even detaching and reinserting the same card can reload its lazy images.
    const before = new Map([...wall.children].map(entry => [entry.dataset.id, entry]));
    const next = document.createElement('template');
    const entries = shown.map((item, i) => {
      let entry = before.get(item.id);
      const last = drawn.get(entry);
      const frame = arranging() && board.frames[i];
      const caption = frame ? frame.caption : null;
      const html = last?.item === item && last.caption === caption ? last.html : card(item, frame);
      if (last?.html === html) before.delete(item.id);
      else {
        next.innerHTML = html;
        entry = next.content.firstElementChild;
        if (!frame) resize.observe(entry);
      }
      drawn.set(entry, { html, item, caption });
      // Time and position can change even when the save hasn't.
      if (frame) {
        const number = String(i + 1).padStart(2, '0');
        const index = entry.querySelector('.la-index');
        if (index.textContent !== number) index.textContent = number;
        entry.querySelector('[data-la=earlier]').disabled = i === 0;
        entry.querySelector('[data-la=later]').disabled = i === rows.length - 1;
      } else {
        const age = entry.querySelector('.la-age');
        const text = compactAge(new Date(item.added * 1000));
        if (age && age.textContent !== text) age.textContent = text;
      }
      return entry;
    });
    for (const entry of before.values()) {
      resize.unobserve(entry);
      entry.remove();
    }
    let cursor = wall.firstElementChild;
    for (const entry of entries) {
      if (entry === cursor) cursor = cursor.nextElementSibling;
      else wall.insertBefore(entry, cursor);
    }
    if (!arranging()) updatePicks();
    if (active && focused) {
      const entry = el(`[data-id="${active.dataset.id}"]`);
      const next = entry?.querySelector(`[data-la="${focused}"]`);
      (next?.disabled ? entry.querySelector('.la-icon:enabled') : next)?.focus({ preventScroll: true });
    }
  }

  function draw() {
    if (!state || view.hidden) return;
    board = state.boards.find(row => row.id === scope);
    if (scope && !board) {
      scope = '';
      picking = false;
      location.replace(address(''));
    }
    selected = selected.filter(key => items.has(key));
    const tab = (id, name, count) => narrow.matches
      ? `<option value="${id}"${scope === id ? ' selected' : ''}>${esc(name)} (${count})</option>`
      : `<a href="${address(id)}"${scope === id ? ' aria-current="page"' : ''}>${id ? icons.board : icons.arcade}<span>${esc(name)}</span><small>${count}</small></a>`;
    const tabs = tab('', 'All saves', items.size) + state.boards.map(row => tab(row.id, row.name, row.frames.length)).join('');
    nav.innerHTML = narrow.matches ? `<orc-select aria-label="Open board or library" size="compact">${tabs}</orc-select>` : tabs;
    nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    toolbar();
    gallery();
    chat();
  }

  function reset() {
    search.value = '';
    filter.value = 'all';
    pageSize = 72;
    scroll.scrollTop = 0;
  }

  function schedule() {
    clearTimeout(poll);
    if (!view.hidden && !signal.aborted && !syncing && (sync?.enabled || Object.keys(pending).length)) poll = setTimeout(load, 2500);
  }

  const occupied = () => view.dataset.moving || document.querySelector('.la-dialog:not(.la-sync)[open]');

  async function request(route, data) {
    const serial = ++sequence;
    const base = state;
    const headers = data ? { 'Content-Type': 'application/json' } : {};
    if (base) headers['X-Link-Arcade-Rev'] = String(base.rev);
    const response = await fetch(API + route, { signal, headers, cache: 'no-store', redirect: 'error', ...(data && {
      method: 'POST', body: JSON.stringify(data),
    }) });
    const answer = await response.json().catch(() => ({}));
    // A second paste or a poll may have landed while this one was in flight.
    // Only the original snapshot is a valid base for this reply.
    if (answer.delta && base) {
      const { rev, added, item, board } = answer.delta;
      answer.state = { ...base, rev };
      if (added?.length) answer.state.items = added.concat(base.items);
      if (item) answer.state.items = base.items.map(row => row.id === item.id ? item : row);
      if (board) answer.state.boards = base.boards.map(row => row.id === board.id ? board : row);
    }
    if (!response.ok || !answer.state) throw new Error(answer.error || 'Could not reach Link Arcade. Try again.');
    if (!state || answer.state.rev > state.rev || (answer.state.rev === state.rev && serial > accepted)) {
      // Hold a background revision until a drag, inspector or presentation
      // finishes. Keep the old board and its items together in the meantime.
      if (route === 'state' && state && occupied()) {
        deferred = true;
        return answer;
      }
      if (state && answer.state.rev !== state.rev) refreshFolder();
      accepted = serial;
      // A picture that lands under an open save is not somebody else's edit,
      // provided this lookup is what moved the library on.
      if (answer.looked && openedAt === state.rev && answer.state.rev === state.rev + 1) openedAt++;
      if (answer.state.items !== state?.items) items = new Map(answer.state.items.map(item => [item.id, item]));
      state = answer.state;
      lookups = !!answer.lookups;
      board = state.boards.find(row => row.id === scope);
      sync = answer.sync;
      syncPanel.update(sync);
      pending = answer.pending || {};
      chatOptions = answer.chat;
      schedule();
    }
    return answer;
  }

  async function load() {
    if (syncing) return;
    const rev = state?.rev;
    const waiting = pending[scope];
    try {
      await request('state');
      if (state.rev !== rev) draw();
      else if (!view.hidden && waiting !== pending[scope]) chat();
      catchUp();
    } catch (error) {
      if (state) problem(error);
      else el('.la-empty').innerHTML = `<p role="alert">${esc(failureText(error.message))}</p>${action('retry', 'Try again')}`;
    } finally { schedule(); }
  }

  function resumeRefresh() {
    if (deferred && !view.hidden) {
      deferred = false;
      load();
    } else catchUp();
  }
  document.addEventListener('close', event => {
    if (event.target.matches?.('.la-dialog')) resumeRefresh();
  }, { signal, capture: true });

  async function change(route, data) {
    const origin = scope;
    const result = await request(route, data);
    if (result.open !== undefined && origin === scope && !view.hidden) {
      if (narrow.matches) chatOpen = false;
      picking = false;
      selected = [];
      reset();
      if (result.open !== scope) {
        location.hash = address(result.open);
        return result;
      }
    }
    if (route === 'chat') chat();
    else draw();
    return result;
  }

  async function preview(ids) {
    for (const item of ids) {
      if (signal.aborted) return;
      lookedUp.add(item);
      const rev = state.rev;
      // Failure to unfurl is ordinary: the address is already safely on the wall.
      try { await (looking = request('preview', { item }).finally(() => { looking = null; })); } catch { continue; }
      if (state.rev !== rev && !view.hidden && !view.dataset.moving) gallery();
    }
  }

  // Older saves without previews. One at a time, once a visit, and
  // never while a dialog is open or a frame is moving.
  async function catchUp() {
    if (catching || !lookups) return;
    catching = true;
    try {
      while (!signal.aborted && !view.hidden && !view.dataset.moving && !document.querySelector('.la-dialog[open]')) {
        const item = state.items.find(row => !lookedUp.has(row.id) && (row.needsVideoPreview || (isPost(row) && !row.post)));
        if (!item) return;
        await preview([item.id]);
      }
    } finally { catching = false; }
  }

  async function capture(data, destination) {
    const result = await request('capture', { ...data, board: destination });
    if (destination === scope && !view.hidden) {
      if (picking || search.value || filter.value !== 'all') reset();
      if (picking) { picking = false; selected = []; }
      draw();
      const first = el(`[data-id="${result.saved[0]}"]`);
      first?.scrollIntoView({ block: 'nearest' });
      first?.classList.add('la-fresh');
      say(result.count ? `Saved ${plural(result.count, 'reference')}` : 'Already saved');
    } else draw();
    preview(result.previews);
  }

  bindCapture(view, signal, async entries => {
    const destination = scope;
    for (const entry of entries) {
      if (signal.aborted) return;
      try {
        if (typeof entry === 'string') await capture({ text: entry }, destination);
        else {
          say(`Saving ${entry.name || 'picture'}…`);
          await captureFile(entry, data => capture(data, destination), signal);
        }
      } catch (error) {
        say('');
        problem(error);
      }
    }
  });

  function updatePicks() {
    for (const pick of wall.querySelectorAll('.la-pick')) {
      const entry = pick.closest('article');
      const index = selected.indexOf(entry.dataset.id) + 1;
      if (index ? pick.textContent === String(index) : pick.getAttribute('aria-pressed') === 'false') continue;
      pick.setAttribute('aria-pressed', String(!!index));
      pick.title = index ? 'Deselect' : 'Select for a board or chat';
      pick.innerHTML = index || icons.add;
    }
  }

  function choose(id) {
    selected = selected.includes(id) ? selected.filter(key => key !== id) : [...selected, id];
    updatePicks();
    announce(`${selected.length} selected`);
    toolbar();
    chat();
  }

  async function move(item, target) {
    if (!target || item === target) return;
    const origin = scope;
    await change('move', { board: origin, item, target });
    if (origin !== scope || view.hidden) return;
    const entry = el(`[data-id="${item}"]`);
    entry?.scrollIntoView({ block: 'nearest' });
    announce(`Moved to frame ${board.frames.findIndex(row => row.id === item) + 1}`);
  }

  function endDrag() {
    delete view.dataset.moving;
    resumeRefresh();
  }
  // Never capture a drag of our own image or source link as a new save.
  wall.addEventListener('dragstart', event => {
    if (!event.target.matches('.la-sequence > .la-card')) event.preventDefault();
  });
  bindReorder(view, {
    list: '.la-sequence', item: '.la-card', handle: '.la-open', touch: '.la-index', signal,
    start(row) { view.dataset.moving = row.dataset.id; },
    drop({ row, from, to }) {
      if (arranging() && board.frames[from]?.id === row.dataset.id) {
        move(row.dataset.id, board.frames[to]?.id).catch(problem);
      }
    },
    finish: endDrag,
  });

  async function press(button) {
    const act = button.dataset.la, id = button.closest('article')?.dataset.id;
    if (act === 'retry') return load();
    if (act === 'files') return el('[type=file]').click();
    if (act === 'note') return writeNote(data => capture(data, scope));
    if (act === 'new') return storyForm([], selected, change);
    if (!state) return;
    if (act === 'sync') return syncPanel.show();
    if (act === 'chat') {
      chatOpen = !chatOpen;
      if (!narrow.matches) localStorage.setItem(CHAT, chatOpen ? 'open' : 'closed');
      chat();
      (chatOpen ? aside.querySelector('textarea') : toggle).focus();
      return;
    }
    if (act === 'pick' || (act === 'open' && picking)) return choose(id);
    openedAt = state.rev;
    const save = sync?.enabled ? (route, data) => change(route, { ...data, baseRev: openedAt }) : change;
    if (act === 'open' || act === 'edit') return editItem(items.get(id), board, act === 'edit', save, sync?.enabled);
    if (act === 'rename') return editStory(board, save, sync?.enabled);
    if (act === 'add') return picking ? change('story', { board: scope, items: selected }) : storyForm(state.boards, selected, change);
    if (act === 'apply') return change('apply', { board: scope, proposal: (board || state).proposal.id });
    if (act === 'undo') return change('undo', { board: scope });
    if (act === 'present') return present(board, items);
    if (act === 'copy') {
      await navigator.clipboard.writeText(brief(board, items));
      return say('Copied the board as Markdown');
    }
    if (act === 'earlier' || act === 'later') {
      const to = board.frames.findIndex(row => row.id === id) + (act === 'earlier' ? -1 : 1);
      return move(id, board.frames[to]?.id);
    }
    if (act === 'more') { pageSize += 72; return gallery(); }
    if (act === 'reset') { reset(); return gallery(); }
    if (act === 'cancel' || act === 'library') {
      picking = act === 'library';
      selected = [];
      reset();
      draw();
    }
  }

  view.addEventListener('click', event => {
    const button = event.target.closest('[data-la]');
    if (button && !button.disabled) press(button).catch(problem);
  });
  for (const [input, name] of [[search, 'input'], [filter, 'change']]) input.addEventListener(name, () => {
    pageSize = 72;
    scroll.scrollTop = 0;
    gallery();
  });
  nav.addEventListener('change', event => { location.hash = address(event.target.value); });
  narrow.addEventListener('change', () => {
    chatOpen = !narrow.matches && localStorage.getItem(CHAT) !== 'closed';
    draw();
  }, { signal });
  window.addEventListener('focus', () => { if (!view.hidden) load(); }, { signal });

  function show(hash) {
    if (view.hidden) {
      chatOpen = !narrow.matches && localStorage.getItem(CHAT) !== 'closed';
      lookedUp.clear();
    }
    scope = hash.slice(HASH.length + 1);
    view.hidden = false;
    selected = [];
    picking = false;
    reset();
    draw();
    load();
  }
  function hide() {
    view.hidden = true;
    clearTimeout(poll);
    clearTimeout(timer);
    notice.textContent = '';
    endDrag();
    delete view.dataset.dropping;
    for (const dialog of document.querySelectorAll('orc-dialog.la-dialog')) dialog.close();
  }
  registerView({ hash: HASH, wide: true, subroutes: true, show, hide });
  keepButton();
  const refreshFolder = openFolder({ signal, folder });
  commands(() => [{ label: 'Open Link Arcade', sub: 'Saves and boards', keywords: ['inspiration', 'paste', 'links', 'moodboard', 'storyboard'],
    action: () => { location.hash = HASH; } }]);
  return () => {
    hide();
    resize.disconnect();
    view.remove();
    style.remove();
    if (location.hash === address('') || location.hash.startsWith(`#${HASH}/`)) location.hash = 'new';
  };
}
