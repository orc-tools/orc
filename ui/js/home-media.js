import { esc } from './core.js';
import { IMAGE_ACCEPT, trayImages } from './prompt-composer.js';
import { clockTime, onRunDiffFiles, runShotManifest } from './assets-state.js';
import { sidebarRunTitle } from './filters.js';
import { isMerged } from './run-presentation.js';
import { galleryIcon, homeIcon, isMovie, pictureCover, pictureId as idFor, playIcon as play, previewPictures, readStars, runPictures, starIcon as star, starredRuns, writeStars } from './run-pictures.js';

// Every merged run of this project with a picture or a clip, newest first.
function mergedRuns(rows) {
  const byTime = row => Date.parse(row.meta.mergedAt) || (row.merged || row.mtime || 0) * 1000;
  return rows.filter(row => isMerged(row.meta) && row.files?.some(file =>
      file.path === 'shots/manifest.json' || isMovie(file.path)))
    .sort((a, b) => byTime(b) - byTime(a));
}

// Carry the source and reference permissions of linked runs into Home.
const runOutputs = (run, manifests) => runPictures(run, manifests)
  .map(asset => {
    const item = { ...asset, source: run.source, viewOnly: run.viewOnly };
    if (run.owner && !asset.video) {
      const [mtime, size] = asset.version;
      const query = new URLSearchParams({ checkout: run.checkout, run: run.originalId, path: asset.path, mtime, size });
      item.copyUrl = '/api/link/sidebar/' + encodeURIComponent(run.owner) + '/home-image?' + query;
    }
    return item;
  });

// Only visit recent manifests, plus any older run the user starred. Do not
// fetch a diff or a movie while looking through the run list.
function mergeOutputs(candidates, stars, manifests, selection, unavailable) {
  const groups = new Map();
  const assets = new Map(), failed = new Map();
  const interested = new Set();
  for (const [i, run] of candidates.entries()) {
    if (i >= 16 && !run.files.some(file => {
      const key = idFor({ runId: run.id, path: file.path });
      return stars.has(key) || selection?.has(key);
    })) continue;
    interested.add(run.id);
    const items = runOutputs(run, manifests).filter(asset => {
      const key = idFor(asset);
      if (unavailable.get(key) === asset.url) {
        failed.set(key, asset.url);
        return false;
      }
      assets.set(key, asset);
      return true;
    });
    if (!items.length) continue;
    groups.set(run.id, { title: sidebarRunTitle(run), items });
  }
  return { assets, groups, interested, failed };
}

// WebKit resets a seek made at loadedmetadata when it paints the first
// frame. Repeat it at loadeddata.
function showFrame(video) {
  video.onloadedmetadata = video.onloadeddata = () => {
    if (Number.isFinite(video.duration)) video.currentTime = Math.min(1, video.duration / 4);
  };
}

// A still of a clip or a shot, resolved once it can be painted.
async function stillOf(asset) {
  const clip = asset.video && !asset.poster;
  const media = document.createElement(clip ? 'video' : 'img');
  const ready = new Promise((resolve, reject) => {
    media.addEventListener(clip ? 'loadedmetadata' : 'load', resolve, { once: true });
    media.addEventListener('error', reject, { once: true });
  });
  if (clip) {
    media.muted = media.playsInline = true;
    media.preload = 'metadata';
    showFrame(media);
  } else media.alt = '';
  media.src = asset.poster || asset.url;
  await ready;
  return media;
}

const STAR = 'm12 2 3.1 6.4 7 1-5.1 5 1.2 7L12 18l-6.2 3.4 1.2-7-5.1-5 7-1Z';
const check = homeIcon('m5 12 4 4L19 6', 14);
const plus = homeIcon('M5 12h14m-7-7v14');

export const HOME_REF_MIME = 'application/x-orc-home-ref';

export function homeMedia(container, { prompt, changed, message, dragEnded }) {
  container.innerHTML = `<div class="home-media-head">
    <strong>${homeIcon('M6 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm12-1a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 8v8m0-8c0 4 4 4 9 4')}Recently merged</strong>
    <div class="home-filters"><button type="button" aria-pressed="false">${star}Favourites</button>
      <button type="button" class="home-add" data-track="Add favourite" aria-label="Add favourite" title="Add favourite" hidden>${plus}</button><a href="#run-gallery" data-track="Open gallery">${galleryIcon}Gallery</a></div>
    <div class="home-paging"><button type="button" data-previous aria-label="Previous merge">${homeIcon('m15 6-6 6 6 6')}</button>
    <button type="button" data-next aria-label="Next merge">${homeIcon('m9 6 6 6-6 6')}</button></div></div>
    <div class="home-strip"></div>
    <div class="home-empty" hidden><div>${homeIcon(STAR, 28)}<strong role="status"></strong>
      <button type="button" data-track="Add favourite">${plus}Add favourite</button></div></div>
    <button type="button" data-retry hidden>Retry unavailable previews</button>`;
  const strip = container.querySelector('.home-strip');
  const filters = container.querySelector('.home-filters');
  const [filter, addMore] = filters.children;
  const preview = (asset, opener) => previewPictures([asset], opener, { fallback: filter });
  const previous = container.querySelector('[data-previous]'), next = container.querySelector('[data-next]');
  const retry = container.querySelector('[data-retry]');
  const empty = container.querySelector('.home-empty');
  const emptyText = empty.querySelector('strong'), addFirst = empty.querySelector('button');
  let storedFor, stars = new Set(), favourites = false, offset = 0, interested = new Set();
  let candidates = [];
  let groups = new Map(), activePreview;
  let assets = new Map(), selection = new Map(), signature, rows, manifestFailed = false;
  let draggingTile = null;
  // The shared Assets cache evicts after 64 runs. Keep just this gallery's
  // manifests while it is open, even with more than 64 older favourites.
  const manifests = new Map(), tiles = new Map();
  let unavailable = new Map();
  // A big picture is painted some frames after it loads, and the dark fade
  // must not get there first.
  const markPictured = async (tile, picture) => {
    await picture?.decode().catch(() => {});
    tile.dataset.state = 'picture';
  };
  const sameFile = (a, b) => a && b && a.version[0] === b.version[0] && a.version[1] === b.version[1];
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      const video = entry.target;
      if (video.dataset.poster) {
        video.poster = video.dataset.poster;
        // A clip never says that its poster has arrived, and WebKit then
        // reads no frame of the clip either.
        const poster = new Image();
        poster.onload = () => markPictured(video.closest('.home-tile'), poster);
        poster.src = video.poster;
      }
      video.src = video.dataset.src;
      observer.unobserve(video);
    }
  });

  // Recently merged pages through runs. Favourites pages through individual files.
  const shownKeys = () => favourites ? [...assets.keys()].filter(key => stars.has(key))
    : [...groups.values()].map(({ items }) => idFor(pictureCover(items)));
  function saveStars() {
    writeStars(storedFor, stars);
  }

  // The palette searches the runs. Favourites are pictures, so a run brings its
  // own: the one already starred, else a still, which a list can load quickly.
  function searchRuns() {
    const covers = new Map(), starred = starredRuns(stars);
    async function cover(run) {
      const entry = run.owner ? {} : runShotManifest(run, covers);
      await entry.promise;
      if (entry.failed) covers.delete(run.id);
      return pictureCover(runOutputs(run, covers), asset => stars.has(idFor(asset)));
    }
    const project = storedFor;
    window.orcOpenFavouritePalette({
      runs: candidates,
      added: run => starred.has(run.id),
      picture: async run => {
        const asset = await cover(run);
        return asset ? stillOf(asset) : null;
      },
      async choose(run) {
        const asset = await cover(run);
        if (!asset) return null;
        return () => { if (storedFor === project) showFavourite(run, asset, covers.get(run.id)); };
      },
    });
  }
  function showFavourite(run, asset, manifest) {
    const key = idFor(asset);
    stars.add(key);
    saveStars();
    unavailable.delete(key);
    if (manifest) manifests.set(run.id, manifest);
    favourites = true;
    signature = null;
    load();
    offset = Math.max(0, shownKeys().indexOf(key));
    render();
    (tiles.get(key)?.querySelector('.home-open') || filter).focus();
  }

  function add(asset) {
    const key = idFor(asset);
    if (asset.viewOnly) return false;
    if (sameFile(selection.get(key), asset)) {
      message('');
      return false;
    }
    if (selection.has(key)) selection.set(key, asset);
    else if (selection.size < 8) selection.set(key, asset);
    else {
      message('Remove a reference before adding more than eight.');
      return false;
    }
    message('');
    render();
    changed();
    return true;
  }

  function toggle(asset) {
    const key = idFor(asset);
    if (!sameFile(selection.get(key), asset)) return add(asset);
    selection.delete(key);
    message('');
    render();
    changed();
    return true;
  }

  function canUse(asset) {
    return !asset.viewOnly || (!asset.video && !prompt.hasAttribute('data-private-report'));
  }

  function startDrag(event, key, tile) {
    const asset = assets.get(key);
    if (!event.dataTransfer || !asset || !canUse(asset)) return event.preventDefault();
    draggingTile = tile;
    tile.setAttribute('data-dragging', '');
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData(HOME_REF_MIME, key);
  }

  function endDrag() {
    draggingTile?.removeAttribute('data-dragging');
    draggingTile = null;
    dragEnded?.();
  }

  function drop() {
    const asset = assets.get(draggingTile.dataset.homeRefKey);
    endDrag();
    if (!asset || !canUse(asset)) return;
    if (!asset.viewOnly) return add(asset);
    if (!attached(asset) && !pendingCopies.has(asset.url)) updateCopy(asset, null, draft.signal);
  }

  function toggleStar(key) {
    if (stars.has(key)) stars.delete(key);
    else stars.add(key);
    saveStars();
    render();
  }

  function failedPreview(asset) {
    const key = idFor(asset);
    if (assets.get(key)?.url !== asset.url) return;
    unavailable.set(key, asset.url);
    load();
  }

  // Run paths are local to their machine. A picture from another checkout
  // travels with the draft as an ordinary attachment, including on Run on.
  const copies = new Map(), pendingCopies = new Map();
  let draft = new AbortController();
  function attached(asset) {
    const ref = copies.get(asset.url);
    return ref && trayImages(prompt).includes(ref) ? ref : null;
  }
  async function copyFiles(asset, signal) {
    const response = await fetch(asset.copyUrl || asset.url, { signal, cache: 'no-store' });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (signal.aborted || !canUse(asset) || !IMAGE_ACCEPT.split(',').includes(blob.type)) return null;
    return [new File([blob], asset.path.split('/').pop(), { type: blob.type })];
  }
  async function updateCopy(asset, selected, signal, dialog) {
    pendingCopies.set(asset.url, selected ? 'Removing…' : 'Adding…');
    activePreview?.refresh();
    const operation = selected ? window.orcRemoveAttachment(prompt, selected)
      : window.orcAttachFiles(prompt, copyFiles(asset, signal), () => !signal.aborted, ref => copies.set(asset.url, ref));
    const ok = await operation;
    pendingCopies.delete(asset.url);
    activePreview?.refresh();
    if (signal.aborted || (dialog && !dialog.open)) return;
    if (ok === false || Boolean(attached(asset)) === Boolean(selected)) {
      message('Could not update the image in Chat. Check the connection and try again.');
      dialog?.close();
      return;
    }
    message('');
  }

  function openGroup(group, cover, opener, single) {
    const actions = document.createElement('div');
    actions.className = 'home-preview-actions';
    actions.innerHTML = `<button type="button" data-track="Favourite merge">${star}Favourite</button>
      <button type="button" data-track="Toggle merge reference"></button>`;
    const [save, use] = actions.children;
    const controller = new AbortController();
    let current, loaded = false;
    function onShow(asset, media) {
      current = asset;
      // Native disabled would drop focus when an arrow key changes the picture.
      loaded = false;
      media.addEventListener(asset.video ? 'loadeddata' : 'load', () => {
        if (!media.isConnected) return;
        loaded = true;
        updateActions(asset);
      }, { once: true });
      updateActions(asset);
    }
    function updateActions(asset) {
      const key = idFor(asset);
      const selected = asset.viewOnly ? attached(asset) : sameFile(selection.get(key), asset);
      const pending = pendingCopies.get(asset.url);
      save.setAttribute('aria-disabled', !loaded);
      use.setAttribute('aria-disabled', !loaded || Boolean(pending));
      save.setAttribute('aria-pressed', stars.has(key));
      use.hidden = !canUse(asset);
      use.setAttribute('aria-pressed', Boolean(selected));
      const label = asset.video ? 'Use as reference' : 'Add to Chat';
      use.innerHTML = pending || (selected ? check + 'Added' : plus + label);
      save.onclick = () => {
        if (!loaded) return;
        toggleStar(key);
        save.setAttribute('aria-pressed', stars.has(key));
      };
      use.onclick = () => {
        if (!loaded || pending) return;
        if (!asset.viewOnly) {
          if (toggle(asset)) updateActions(asset);
          else dialog.close();
          return;
        }
        if (selected !== attached(asset)) return updateActions(asset);
        updateCopy(asset, selected, controller.signal, dialog);
      };
    }
    const items = single ? [cover] : group.items;
    const dialog = previewPictures(items, opener, { at: items.indexOf(cover), fallback: filter, onShow, onError: failedPreview });
    dialog.append(actions);
    activePreview = { dialog, group, runId: cover.runId, refresh: () => updateActions(current) };
    dialog.addEventListener('close', () => {
      controller.abort();
      if (activePreview?.dialog === dialog) activePreview = null;
    });
  }

  function tileFor(asset, key) {
    if (tiles.has(key)) return tiles.get(key);
    const tile = document.createElement('figure');
    tile.className = 'home-tile';
    tile.dataset.homeRefKey = key;
    tile.dataset.state = 'waiting';
    const name = esc(asset.title);
    tile.innerHTML = `<div class="home-picture">
      <button type="button" class="home-open" data-track="Preview merge">
        ${asset.video ? `<video muted playsinline preload="metadata" draggable="false" data-src="${esc(asset.url)}"></video><span>${play}<span></span></span>`
          : `<img loading="lazy" alt="" draggable="false" src="${esc(asset.url)}">`}
        <span class="home-count"></span>
      </button><button type="button" class="home-star" data-track="Favourite merge" aria-label="Favourite ${name}">${star}</button></div>
      <figcaption><strong></strong><button type="button" data-track="Toggle merge reference" aria-label="Use ${name} as a reference"></button></figcaption>`;
    const [open, save, add] = tile.querySelectorAll('button');
    open.draggable = !asset.viewOnly || !asset.video;
    add.hidden = Boolean(asset.viewOnly);
    if (asset.source) open.setAttribute('aria-description', asset.source);
    if (asset.source) {
      const label = document.createElement('small');
      label.translate = false;
      label.textContent = label.title = asset.source;
      tile.append(label);
    }
    open.addEventListener('dragstart', event => startDrag(event, key, tile));
    open.addEventListener('dragend', endDrag);
    open.onclick = () => {
      const group = groups.get(asset.runId);
      openGroup(group, assets.get(key), open, favourites);
    };
    const media = open.firstElementChild;
    media.addEventListener(asset.video ? 'loadeddata' : 'load', () => markPictured(tile, asset.video ? null : media), { once: true });
    media.onerror = () => {
      if (tiles.get(key) === tile) failedPreview(asset);
    };
    if (asset.video) {
      if (asset.poster) media.dataset.poster = asset.poster;
      media.ondurationchange = () => {
        if (Number.isFinite(media.duration)) open.querySelector('span span').textContent = clockTime(media.duration);
      };
      if (!asset.poster) showFrame(media);
      observer.observe(media);
    }
    save.onclick = () => {
      toggleStar(key);
      if (!save.getClientRects().length) filter.focus();
    };
    add.onclick = () => toggle(asset);
    tiles.set(key, tile);
    return tile;
  }

  function render() {
    const keys = shownKeys();
    if (offset >= keys.length) offset = 0;
    const ordered = [...keys.slice(offset), ...keys.slice(0, offset)];
    const shown = ordered.slice(0, 4).map(key => {
      const asset = assets.get(key);
      const tile = tileFor(asset, key);
      const group = groups.get(asset.runId);
      const title = favourites ? asset.title : group.title;
      const caption = tile.querySelector('strong');
      caption.title = caption.textContent = title;
      const open = tile.querySelector('.home-open');
      const count = favourites ? 1 : group.items.length;
      const label = count > 1 ? count + (group.items.some(item => item.video) ? ' items' : ' pictures') : '';
      open.setAttribute('aria-label', 'Preview ' + title + (label ? ', ' + label : ''));
      const badge = open.querySelector('.home-count');
      badge.textContent = label;
      const selected = Boolean(sameFile(selection.get(key), asset));
      const add = tile.querySelector('figcaption button');
      if (add.getAttribute('aria-pressed') !== String(selected)) {
        add.setAttribute('aria-pressed', selected);
        add.innerHTML = selected ? check + 'Added' : plus;
      }
      tile.querySelector('.home-star').setAttribute('aria-pressed', stars.has(key));
      tile.toggleAttribute('data-added', selected);
      return tile;
    });
    previous.disabled = next.disabled = keys.length < 2;
    retry.hidden = !unavailable.size && !manifestFailed;
    container.hidden = !assets.size && retry.hidden;
    filter.setAttribute('aria-pressed', favourites);
    addMore.hidden = !favourites || !keys.length;
    const none = favourites && !keys.length;
    empty.hidden = !none;
    addFirst.hidden = !candidates.length;
    emptyText.textContent = candidates.length ? 'No favourites yet' : 'Merge a run with pictures first';
    if (shown.length !== strip.children.length || shown.some((node, i) => node !== strip.children[i])) {
      const focused = strip.contains(document.activeElement) && document.activeElement;
      strip.replaceChildren(...shown);
      if (focused && document.activeElement !== focused) {
        (focused.isConnected ? focused : filter).focus({ preventScroll: true });
      }
    }
  }

  function reconcile() {
    let refresh = false;
    for (const [key, saved] of selection) {
      const current = assets.get(key);
      if (!current) continue;
      const next = sameFile(saved, current) ? current : { ...saved, url: null, poster: null, replaced: true };
      if (JSON.stringify(saved) === JSON.stringify(next)) continue;
      selection.set(key, next);
      if (next.replaced) message('A selected reference changed. Remove it or add the new version.');
      refresh = true;
    }
    if (refresh) changed();
  }
  function load() {
    candidates = mergedRuns(rows);
    const result = mergeOutputs(candidates, stars, manifests, selection, unavailable);
    interested = result.interested;
    for (const id of manifests.keys()) if (!interested.has(id)) manifests.delete(id);
    assets = result.assets;
    groups = result.groups;
    unavailable = result.failed;
    manifestFailed = [...manifests.values()].some(entry => entry.failed);
    const nextSignature = JSON.stringify([manifestFailed, !candidates.length, ...groups.values()]);
    if (signature === nextSignature) return;
    signature = nextSignature;
    if (activePreview && JSON.stringify(groups.get(activePreview.runId)) !== JSON.stringify(activePreview.group)) {
      activePreview.dialog.close();
    }
    reconcile();
    for (const [key, tile] of tiles) {
      const asset = assets.get(key);
      if (asset && tile.querySelector('small')?.textContent === (asset.source || undefined)
          && tile.querySelector('figcaption button').hidden === Boolean(asset.viewOnly)
          && tile.querySelector('video')?.dataset.poster === asset.poster
          && tile.querySelector('.home-star').getAttribute('aria-label') === 'Favourite ' + asset.title
          && tile.querySelector('img,video').getAttribute(asset.video ? 'data-src' : 'src') === asset.url) continue;
      const video = tile.querySelector('video');
      if (video) observer.unobserve(video);
      tiles.delete(key);
    }
    render();
  }
  retry.onclick = () => {
    for (const [id, entry] of manifests) if (entry.failed) manifests.delete(id);
    unavailable.clear();
    signature = null;
    load();
  };
  onRunDiffFiles(id => { if (interested.has(id)) load(); });
  const move = by => {
    const count = shownKeys().length;
    if (count) offset = (offset + by + count) % count;
    render();
  };
  previous.onclick = () => move(-1);
  next.onclick = () => move(1);
  addMore.onclick = addFirst.onclick = searchRuns;
  filter.onclick = () => {
    favourites = !favourites;
    offset = 0;
    render();
  };

  return {
    update(project, runs) {
      // The gallery stars the same pictures, so read them again each time.
      const saved = readStars(project);
      if (JSON.stringify([...saved]) !== JSON.stringify([...stars])) signature = null;
      stars = saved;
      if (project !== storedFor) {
        activePreview?.dialog.close();
        storedFor = project;
        favourites = false;
        offset = 0;
        signature = null;
        manifests.clear();
        tiles.clear();
        unavailable.clear();
        observer.disconnect();
        endDrag();
      }
      rows = runs;
      load();
    },
    get selected() { return [...selection.values()]; },
    restore(items = []) {
      draft.abort();
      draft = new AbortController();
      selection = new Map(items.map(asset => [idFor(asset), asset]));
      reconcile();
      render();
    },
    get dragging() { return draggingTile?.isConnected; },
    drop,
    endDrag,
    remove: toggle,
    preview,
  };
}
