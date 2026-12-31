// Folder suggestions under an Add project path field. Tab adds a trailing
// slash, as a shell does, so the next level lists. Escape stops at the list so
// it never also closes the Add project dialog. With a `repos` source the same
// list also answers a bare name: folders by that name where the user keeps
// projects come first, then GitHub repos, which `repos.search` finds and
// `repos.pick` takes. The folders are this computer's, so `enabled` turns the
// list off while the field names one on another.
import { nativeInput } from './core.js';

let listCount = 0;

export function attachPathComplete(orcInput, { after = orcInput, repos = null, onPath = null, enabled = () => true } = {}) {
  const field = orcInput?.input;
  if (!field) return;
  const list = document.createElement('ul');
  list.id = `path-suggestions-${++listCount}`;
  list.className = 'path-suggestions';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', repos ? 'Matching folders and repos' : 'Matching folders');
  list.hidden = true;
  after.after(list);
  nativeInput(orcInput, { role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false' });
  // The field sits in orc-input's shadow root, so an id reference cannot reach
  // the list; element reflection can, where the engine supports it.
  if ('ariaControlsElements' in field) field.ariaControlsElements = [list];

  // Each entry is { path } or { repo }.
  let items = [];
  let active = -1;
  let request = 0;
  let timer = 0;
  let finishOutsidePress;
  let pendingUpdate;

  const updateList = update => {
    if (finishOutsidePress) pendingUpdate = update;
    else update();
  };

  const options = () => [...list.children];
  const setActive = index => {
    active = index;
    options().forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
    const option = options()[index] || null;
    if ('ariaActiveDescendantElement' in field) field.ariaActiveDescendantElement = option;
    option?.scrollIntoView({ block: 'nearest' });
  };
  const close = () => {
    request++;
    clearTimeout(timer);
    updateList(() => {
      items = [];
      // WebKit remembers the scroll position across hiding and replacing the list.
      if (!list.hidden) list.scrollTop = 0;
      list.replaceChildren();
      list.hidden = true;
      setActive(-1);
      field.setAttribute('aria-expanded', 'false');
    });
  };
  const render = nextItems => updateList(() => {
    // GitHub becoming available can refresh the folders as well as append
    // repos. Keep the selected folder, even if its position changed.
    const selected = items[active]?.path;
    items = nextItems;
    list.replaceChildren(...items.map(({ path, repo }, i) => {
      const option = document.createElement('li');
      option.id = `${list.id}-${i}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      if (repo) {
        const detail = [repo.project ? `Already at ${repo.project}` : '', repo.private ? 'Private' : '', repo.description]
          .filter(Boolean).join(' · ');
        option.append(repo.name);
        if (detail) {
          const note = document.createElement('span');
          note.className = 'path-suggestion-detail';
          note.textContent = detail;
          option.append(note);
        }
      } else option.textContent = path;
      return option;
    }));
    list.hidden = !items.length;
    field.setAttribute('aria-expanded', String(Boolean(items.length)));
    setActive(selected ? items.findIndex(item => item.path === selected) : -1);
  });
  const fill = ({ path, repo }, { descend = false } = {}) => {
    if (repo) {
      close();
      return repos.pick(repo);
    }
    orcInput.value = descend ? `${path}/` : path;
    onPath?.();
    if (descend) suggest();
    else close();
  };
  const isPath = text => /^~?\//.test(text);
  const folders = async prefix => {
    try {
      const res = await fetch('/api/path-complete?prefix=' + encodeURIComponent(prefix));
      if (res.ok) return (await res.json()).paths || [];
    } catch {}
    return [];
  };
  const suggest = async () => {
    clearTimeout(timer);
    const prefix = orcInput.value;
    const mine = ++request;
    if (!field.matches(':focus') || !enabled()) return close();
    if (!isPath(prefix)) {
      const name = prefix.trim();
      // "~" is the start of a path, and one letter matches too many repos.
      if (!repos || name.length < 2 || name.startsWith('~')) return close();
      // Folders show as soon as they arrive; GitHub can take far longer.
      const searching = repos.search(name);
      const paths = (await folders(name)).map(path => ({ path }));
      if (mine !== request) return;
      if (paths.length) render(paths);
      const found = await searching;
      if (mine !== request) return;
      if (!found.length) {
        if (!paths.length) repos.empty?.(name);
        return;
      }
      render([...paths, ...found.map(repo => ({ repo }))]);
      return;
    }
    const found = await folders(prefix);
    if (mine !== request) return;
    // A list holding only what is already typed has nothing left to offer.
    const paths = found.length === 1 && found[0] === prefix.replace(/\/+$/, '') ? [] : found;
    render(paths.map(path => ({ path })));
  };

  field.addEventListener('input', () => {
    close();
    timer = setTimeout(suggest, 120);
  });
  // The list is in flow. Keep its layout stable until an outside press has
  // resolved into a click, even if blur or a search response arrives first.
  const onPointerDown = event => {
    if (!field.matches(':focus')) {
      window.removeEventListener('pointerdown', onPointerDown, true);
      return;
    }
    if (!event.isPrimary || event.button !== 0) return;
    const path = event.composedPath();
    if (path.includes(orcInput) || path.includes(list)) return;
    finishOutsidePress?.();
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    let fallback;
    const finish = () => {
      clearTimeout(fallback);
      controller.abort();
      finishOutsidePress = null;
      const update = pendingUpdate;
      pendingUpdate = null;
      update?.();
    };
    finishOutsidePress = finish;
    window.addEventListener('click', click => {
      if (click.detail) finish();
    }, options);
    const endPointer = end => {
      if (end.pointerId !== event.pointerId) return;
      // iOS can run a timer before the tap's mouse events blur the field
      // and click. Allow for the double-tap delay in the no-click fallback.
      if (end.type === 'pointerup') fallback = setTimeout(finish, end.pointerType === 'touch' ? 400 : 0);
      else finish();
    };
    window.addEventListener('pointerup', endPointer, options);
    window.addEventListener('pointercancel', endPointer, options);
    window.addEventListener('blur', finish, { signal: controller.signal });
  };
  field.addEventListener('focus', () => window.addEventListener('pointerdown', onPointerDown, true));
  field.addEventListener('blur', () => {
    window.removeEventListener('pointerdown', onPointerDown, true);
    close();
  });
  field.addEventListener('keydown', e => {
    if (list.hidden) return;
    const count = items.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive(active < 0 ? (step > 0 ? 0 : count - 1) : (active + step + count) % count);
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
      fill(items[active]);
    } else if (e.key === 'Tab' && !e.shiftKey && (active >= 0 || count === 1)) {
      e.preventDefault();
      fill(items[Math.max(active, 0)], { descend: true });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });
  // iOS still sends mousedown after a cancelled pointerdown. Stop the blur
  // there so a tap reaches click and a swipe can scroll the list normally.
  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('click', e => {
    const option = e.target.closest('[role="option"]');
    if (!option) return;
    field.focus();
    fill(items[options().indexOf(option)]);
  });
  return { close, suggest };
}
