// Present media comparisons in the reading copy. The editor, clipboard,
// mixed-content tables and the Markdown that goes to GitHub keep the original.
import { esc, toast } from './core.js';
import { PHONE_MEDIA } from './layout-media.js';
import { comparisonKey as pathOf, comparisonMedia, videoLink } from './changes-media.js';
import { videoComparison } from './changes-video.js';
import { foldPictures, isPictureHeading, openRowOf } from './changes-sections.js';
import { longPage, openPairs, pairsChanged, tableScreens, WIDE_RATIO } from './picture-pairs.js';
import { openQaWindow, reserveQaWindow } from './qa-launch.js';
import { runTitle } from './ship-offer.js';

function comparisons(table) {
  const heads = Array.from(table.rows[0]?.cells || [], cell => cell.textContent.trim());
  if (!heads.some(head => /^after\b/i.test(head))) return [];
  const rows = [...table.rows].slice(1);
  if (!rows.length || table.querySelector('code, button')) return [];
  for (const row of rows) {
    if (row.cells.length !== heads.length) return [];
    for (const [index, cell] of [...row.cells].entries()) {
      const link = cell.querySelector('a');
      if (link && (!videoLink(link.href) || cell.querySelectorAll('a').length !== 1
        || link.textContent.trim() !== cell.textContent.trim() || link.querySelectorAll('img').length > 1)) return [];
      const images = cell.querySelectorAll('img:not(a img), a').length;
      const words = link ? '' : cell.textContent.trim();
      if (/^after\b/i.test(heads[index])) {
        if (images !== 1 || words) return [];
      } else if (/^before\b/i.test(heads[index])) {
        if (images > 1 || !/^(?:new(?: screen)?|n\/a|[-—])?$/i.test(words)) return [];
      } else if (index || images) return [];
    }
  }
  return tableScreens(table, null, { videoLinks: true }).screens;
}

function tryBoth(section, runId, token) {
  const button = document.createElement('button');
  button.type = 'button';
  button.tabIndex = 0;
  button.innerHTML = `Try both<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>`;
  section.querySelector('.changes-head').append(button);
  button.addEventListener('click', async event => {
    event.stopPropagation();
    if (button.hasAttribute('aria-busy')) return;
    button.focus({ preventScroll: true });
    const reserved = reserveQaWindow();
    button.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch('/runs/' + encodeURIComponent(runId) + '/qa', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open-takeover', id: token }),
      });
      const result = await response.json();
      if (!response.ok || !result.runId || result.id !== token) throw new Error();
      if (!section.isConnected) return reserved?.close();
      await openQaWindow(result.runId, reserved, token, 'takeover');
    } catch {
      reserved?.close();
      toast('Couldn’t open this recording. Compare again in QA.');
    } finally {
      button.removeAttribute('aria-busy');
    }
  });
}

export const pictureCaption = (screen, side) => {
  const alt = screen[side + 'Alt']?.trim();
  if (!alt || [screen.name, side, `${screen.name} ${side}`].some(label => label.toLowerCase() === alt.toLowerCase())) return '';
  // Only shorten "<screen> with …" in the reading view. The original
  // description still belongs to the image and the full-screen viewer.
  if (alt.toLowerCase().startsWith(screen.name.toLowerCase())) {
    const rest = /^ with (?:an? |the )?(.+)$/i.exec(alt.slice(screen.name.length))?.[1];
    if (rest) return rest[0].toUpperCase() + rest.slice(1);
  }
  return alt;
};

function picture(screen, side, collapse = true, eager = false) {
  const before = side === 'before';
  const label = before ? 'Before' : screen.singleLabel || (screen.isNew ? 'New screen' : 'After');
  const words = pictureCaption(screen, side);
  const text = words ? ` <span>${esc(words)}</span>` : '';
  const image = `<button type="button" data-picture="${side}" aria-label="Open ${esc(screen.name)}, ${label}">
    <img ${screen.defer ? 'data-src' : 'src'}="${esc(screen[side])}" alt="${esc(screen[side + 'Alt'] || screen.name)}" decoding="async"${screen.readme ? '' : ` loading="${eager ? 'eager' : 'lazy'}"`}></button>`;
  const contents = `<figure><figcaption><strong>${label}</strong>${text}</figcaption>${image}</figure>`;
  return before && collapse ? `<details><summary>Before${words ? ' · ' + esc(words) : ''}</summary>${contents}</details>` : contents;
}

function comparison(screen, eager, phone) {
  const section = document.createElement('section');
  section.className = 'changes-screen';
  const missing = screen.missing || (!screen.before && !screen.isNew ? 'No before picture was taken.' : '');
  section.innerHTML = `<div class="changes-head"><h3>${esc(screen.name)}</h3></div><div class="changes-sides">
    ${picture(screen, 'after', true, eager)}${screen.before ? picture(screen, 'before', true, eager && !phone) : ''}
    </div>${missing ? `<p class="changes-missing">${esc(missing)}</p>` : ''}`;
  let narrowest = Infinity;
  // Reuse the original image on retry so its sizing and error handlers
  // keep updating the visible comparison.
  for (const img of section.querySelectorAll('img')) {
    const button = img.closest('button');
    const size = () => {
      const ratio = img.naturalWidth / img.naturalHeight;
      // At equal widths the narrower aspect ratio needs more height.
      narrowest = Math.min(narrowest, ratio);
      section.style.setProperty('--picture-ratio', narrowest);
      img.removeAttribute('data-sizing');
      if (!screen.before && ratio > WIDE_RATIO) section.classList.add('changes-wide');
      // A whole scrolling page fitted into a preview would be a thin strip.
      if (longPage(img.naturalWidth, img.naturalHeight)) {
        img.classList.add('changes-long');
        img.after('Open full image');
      }
    };
    // Cached pictures can paint before their load event. Size them now,
    // and keep a new picture's place until its proportions are known.
    if (img.naturalWidth) size();
    else {
      if (screen.before) img.setAttribute('data-sizing', '');
      img.addEventListener('load', size, { once: true });
    }
    img.addEventListener('error', () => {
      const label = button.getAttribute('aria-label');
      button.textContent = screen.readme
        ? 'Preview unavailable. Pages over 512 KiB or 30,000 px tall exceed the limit. Try again'
        : 'Picture couldn’t load. Try again';
      button.removeAttribute('aria-label');
      button.classList.add('changes-failed');
      button.addEventListener('click', event => {
        event.stopPropagation();
        button.classList.remove('changes-failed');
        button.setAttribute('aria-label', label);
        button.replaceChildren(img);
        img.src = screen[button.dataset.picture];
      }, { once: true });
    });
  }
  return section;
}

// Descriptions can arrive in any order. Keep each screen object alive while
// the gallery grows so the viewer can follow the reader's selection by identity.
export function changesPictures(run, content, { manifest = true, sessions = new Map() } = {}) {
  const media = comparisonMedia(run, manifest);
  const pending = new WeakMap();
  const seen = new Set();
  const players = new Map();
  const pictures = new Map();
  const phone = matchMedia(PHONE_MEDIA);
  const screens = [];
  let nodes = [];
  let viewing;

  function gallery() {
    const group = document.createElement('div');
    group.className = 'changes-pictures';
    return group;
  }

  // Replace the source markup in an inert template. Only start downloads
  // once we know the final URL, order and whether the section is open.
  function prepare(md) {
    function replace(element, rows) {
      const group = gallery();
      pending.set(group, rows);
      element.replaceWith(group);
    }
    for (const table of md.querySelectorAll('table')) {
      const pairs = comparisons(table);
      if (!pairs.length) continue;
      for (const preview of table.querySelectorAll('a img')) seen.add(pathOf(preview.src));
      replace(table, pairs.map(media.prepare));
    }
    // A single recording can also stand alone. Leave prose and ordinary
    // pictures in their paragraphs.
    for (const paragraph of md.querySelectorAll(':scope > p')) {
      if (paragraph.children.length !== 1) continue;
      const item = paragraph.firstElementChild;
      const link = item.matches('a') && videoLink(item.href);
      if (!link && !item.matches('img')) continue;
      if (paragraph.textContent.trim() !== item.textContent.trim()) continue;
      const src = link ? item.href : item.src;
      const label = (link ? item.querySelector('img')?.alt || item.textContent : item.alt).trim();
      const row = media.extra.find(screen => pathOf(screen.after) === pathOf(src) && screen.tracks.length);
      const screen = row || media.prepare({ name: label || 'Recording', after: src });
      if (screen.tracks.length) replace(paragraph, [screen]);
    }
  }

  function index() {
    nodes = [...content.querySelectorAll('.changes-screen, .changes-video')].filter(node => pictures.has(node));
    screens.splice(0, screens.length, ...nodes.map(node => pictures.get(node).screen));
    if (viewing) pairsChanged(viewing);
  }

  // Desktop needs two direct grid items. Leave the native phone disclosure
  // in place so it remembers whether the reader expanded Before.
  function sync({ details, before }) {
    if (!details) return;
    const focused = details.contains(document.activeElement) || before.contains(document.activeElement);
    details.hidden = !phone.matches;
    const parent = phone.matches ? details : details.parentElement;
    if (parent !== before.parentElement) parent.append(before);
    if (focused) {
      if (phone.matches) details.open = true;
      before.querySelector('[data-picture]').focus({ preventScroll: true });
    }
  }
  const resize = () => pictures.forEach(sync);
  phone.addEventListener('change', resize);

  function register(node, screen) {
    const details = node.querySelector('.changes-sides > details');
    const entry = { screen, details, before: details?.querySelector('figure') };
    pictures.set(node, entry);
    sync(entry);
    node.addEventListener('click', event => {
      const button = event.target.closest('[data-picture]');
      if (!button) return;
      event.stopPropagation();
      const side = screen.before ? button.dataset.picture : 'after';
      button.focus({ preventScroll: true });
      viewing = [{ id: run.id, title: runTitle(run), screens }];
      openPairs({ runs: viewing, run: run.id, screen: nodes.indexOf(node), side,
        focusOnClose: at => {
          if (nodes[at] !== node) return nodes[at]?.querySelector('[data-picture="after"], [data-picture="before"]');
          const disclosure = button.closest('details');
          if (disclosure) disclosure.open = true;
          return button;
        },
        onScreen: (_, at) => {
          openRowOf(nodes[at]);
          nodes[at]?.scrollIntoView({ block: 'nearest' });
        } });
    });
  }

  function add(group, screen) {
    // A closed accordion clips its contents but still lays them out.
    // Chromium otherwise starts nearby lazy images behind the closed row.
    const folded = group.closest('.changes-row:not([open])');
    if (folded && !group.childElementCount) {
      group.hidden = true;
      folded.addEventListener('toggle', () => { group.hidden = false; }, { once: true });
    }
    seen.add(pathOf(screen.after));
    if (screen.tracks.length) {
      for (const track of screen.tracks) seen.add(pathOf(track.url));
      const player = new AbortController();
      const node = videoComparison(run.id, screen, pictureCaption, picture, player.signal, sessions);
      players.set(node, player);
      const still = ['before', 'after'].find(side => screen[side] && !screen.tracks.some(t => t.side === side));
      if (still) register(node, { name: screen.name, after: screen[still], afterAlt: screen[still + 'Alt'],
        label: still === 'before' ? 'Before' : 'After' });
      group.append(node);
    } else {
      const eager = !pictures.size && !folded;
      const node = comparison(screen, eager, phone.matches);
      register(node, screen);
      group.append(node);
    }
  }

  function mount(host) {
    for (const group of host.querySelectorAll('.changes-pictures')) {
      const rows = pending.get(group);
      if (!rows) continue;
      pending.delete(group);
      const heading = group.previousElementSibling;
      if (isPictureHeading(heading)) heading.remove();
      for (const screen of rows) add(group, screen);
    }
    index();
  }

  // Evidence can be the only source of pictures. Put their empty gallery
  // in the right row before add() decides which images to load.
  function insertGallery(opened) {
    const group = gallery();
    const md = content.querySelector('.pr-description .md:not(.pr-body-title)');
    const anchor = md ? md.querySelector(':scope > p') || md.firstElementChild
      : content.querySelector(':scope > .changes-tour') || content.querySelector(':scope > .pr-body-bar');
    if (isPictureHeading(anchor)) anchor.replaceWith(group);
    else if (anchor?.matches('p, h1, h2, .changes-tour, .pr-body-bar')) anchor.after(group);
    else (md || content).prepend(group);
    const host = group.closest('.pr-body-host');
    if (host) foldPictures(host, opened);
    return group;
  }

  function supplement(evidence, opened) {
    // The walkthrough can use these same pictures. It does not replace them.
    for (const img of content.querySelectorAll('.pr-description img[src]')) {
      if (!img.closest('.changes-tour')) seen.add(pathOf(img.src));
    }
    let group = [...content.querySelectorAll('.changes-pictures')].at(-1);
    for (const screen of comparisonMedia(run, manifest, evidence).extra) {
      const after = screen.tracks.find(track => track.side === 'after');
      if (seen.has(pathOf(screen.after)) || (after && seen.has(pathOf(after.url)))) continue;
      group ??= insertGallery(opened);
      add(group, screen);
    }
    // Attach QA actions to the existing Markdown pairs, even when the
    // evidence refers to them with a different cache-busting query.
    const takeovers = evidence?.filter(item => item.takeover && item.before && item.after);
    if (takeovers?.length) {
      for (const [node, entry] of pictures) {
        if (entry.takeover) continue;
        const { screen } = entry;
        const linked = screen.before && takeovers.find(item => item.name === screen.name
          && pathOf(item.after) === pathOf(screen.after) && pathOf(item.before) === pathOf(screen.before));
        if (linked) {
          entry.takeover = linked.takeover;
          tryBoth(node, run.id, entry.takeover);
        }
      }
    }
    index();
  }

  function dispose(host) {
    for (const [node, player] of players) {
      if (host && !host.contains(node)) continue;
      player.abort();
      players.delete(node);
    }
    if (!host) {
      phone.removeEventListener('change', resize);
      return;
    }
    for (const node of pictures.keys()) {
      if (host.contains(node)) pictures.delete(node);
    }
    index();
  }
  return { prepare, mount, supplement, dispose };
}

function bindPictures(run, screens, nodes, signal) {
  if (!nodes.length) return;
  const phone = matchMedia(PHONE_MEDIA);
  // Keep two direct grid items on desktop. The native disclosure can then
  // remember its phone state without relying on ::details-content support.
  const disclosures = nodes.flatMap(node => Array.from(node.querySelectorAll('.changes-sides > details'),
    details => ({ details, before: details.closest('.changes-sides').querySelector('[data-picture=before]').closest('figure') })));
  const sync = () => {
    for (const { details, before } of disclosures) {
      const focused = details.contains(document.activeElement) || before.contains(document.activeElement);
      details.hidden = !phone.matches;
      const parent = phone.matches ? details : details.parentElement;
      if (parent !== before.parentElement) parent.append(before);
      if (focused && (!phone.matches || !details.querySelector('summary:focus'))) {
        if (phone.matches) details.open = true;
        before.querySelector('[data-picture]').focus({ preventScroll: true });
      }
    }
  };
  sync();
  phone.addEventListener('change', sync, { signal });
  nodes.forEach((node, index) => {
    node.addEventListener('click', event => {
      const button = event.target.closest('[data-picture]');
      if (!button) return;
      event.stopPropagation();
      // A retry can restore either side. Check failures when opening so
      // the viewer immediately includes a recovered picture.
      const available = [];
      const targets = [];
      screens.forEach((screen, i) => {
        let target = nodes[i].querySelector('[data-picture="after"], [data-picture="before"]');
        if (screen.readme) {
          const after = nodes[i].querySelector('[data-picture=after]:not(.changes-failed)');
          const before = nodes[i].querySelector('[data-picture=before]:not(.changes-failed)');
          target = after || before;
          if (!target) return;
          if (screen.before && (!before || !after)) {
            screen = { ...screen, before: null, after: after ? screen.after : screen.before, label: after ? 'After' : 'Before' };
          }
        }
        available.push(screen);
        targets.push({ node: nodes[i], target });
      });
      const selected = targets.findIndex(item => item.node === node);
      if (selected < 0) return;
      const side = available[selected].before ? button.dataset.picture : 'after';
      button.focus({ preventScroll: true });
      // Local README images can outlive their build during a refresh.
      // Only PR pictures may ask the viewer for the current Ship offer.
      const offer = available[selected].readme ? null : undefined;
      openPairs({ runs: [{ id: run.id, title: runTitle(run), screens: available, offer }], run: run.id, screen: selected, side,
        focusOnClose: at => {
          if (at !== selected) {
            const target = targets[at]?.target;
            const folded = target?.closest('details');
            if (folded) folded.open = true;
            return target;
          }
          const disclosure = button.closest('details');
          if (disclosure) disclosure.open = true;
          return button;
        },
        onScreen: (_, at) => {
          targets[at]?.node.scrollIntoView({ block: 'nearest' });
        } });
    }, { signal });
  });
}

// Keep generated pictures outside the editable Markdown and its note anchors.
// Retain the same elements across panel repaints and replace both sides together.
export function showReadmes(run, signal) {
  const gallery = document.createElement('div');
  gallery.className = 'changes-readmes';
  const widths = new Map();
  let shown, bindings;
  let comparisons = new Map();
  const pending = new WeakMap();
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) pending.get(target)?.();
    }
  }, { rootMargin: '240px' });
  signal.addEventListener('abort', () => {
    observer.disconnect();
    bindings?.abort();
  }, { once: true });

  function draw(doc, defer) {
    const width = widths.get(doc.name) || 1280;
    const url = side => `/runs/${encodeURIComponent(run.id)}/readme-previews/${doc.id}/${width}/${side}.png`;
    const singleLabel = doc.isNew ? 'New README' : !doc.after ? 'Before' : 'After';
    const missing = !doc.after ? 'After is unavailable.' : !doc.before && !doc.isNew ? 'Before is unavailable.' : '';
    const screen = { name: doc.name, readme: true, defer, singleLabel, label: doc.before && doc.after ? '' : singleLabel, missing, isNew: doc.isNew,
      after: url(doc.after ? 'after' : 'before'), before: doc.before && doc.after ? url('before') : null };
    const node = comparison(screen);
    node.classList.add('changes-readme');
    node.dataset.width = width;
    const row = node.querySelector('.changes-head');
    row.classList.add('changes-readme-head');
    const group = document.createElement('div');
    group.className = 'diff-tool-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', doc.name + ' preview width');
    row.append(group);
    for (const [size, name] of [[1280, 'Desktop'], [375, 'Phone']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'diff-tool';
      button.textContent = name;
      button.setAttribute('aria-pressed', size === width);
      button.onclick = () => {
        if (size === width) return;
        widths.set(doc.name, size);
        replace(shown, node);
      };
      group.append(button);
    }
    const sides = node.querySelector('.changes-sides');
    const status = document.createElement('p');
    status.className = 'changes-missing';
    status.setAttribute('role', 'status');
    status.textContent = 'Rendering README…';
    sides.before(status);
    sides.hidden = true;
    const images = [...sides.querySelectorAll('img')];
    const reveal = () => {
      observer.unobserve(node);
      pending.delete(node);
      for (const image of images) {
        if (image.dataset.src) image.src = image.dataset.src;
      }
      Promise.allSettled(images.map(image => image.decode())).then(() => {
        status.remove();
        sides.hidden = false;
        node.style.minHeight = '';
        node.dispatchEvent(new Event('readme-ready'));
      });
    };
    if (defer) {
      pending.set(node, reveal);
      observer.observe(node);
    } else reveal();
    return { screen, node };
  }

  function replace(docs, changed) {
    const previous = [...gallery.children];
    const index = previous.findIndex(node => node.contains(document.activeElement) || node === changed);
    const focused = document.activeElement;
    const focusName = previous[index]?.dataset.readme;
    const expanded = new Set(previous.flatMap(node =>
      node.querySelector('details[open]') ? [node.dataset.readme] : []));
    const side = document.activeElement?.dataset.picture;
    const rows = [], screens = [], nodes = [];
    const next = new Map();
    const heights = new Map(previous.map(node => [node.dataset.readme, node.offsetHeight]));
    if (docs[0]?.stale || docs[0]?.updating) {
      const notice = document.createElement('p');
      notice.className = 'changes-missing';
      notice.setAttribute('role', 'status');
      notice.textContent = docs[0].updating ? 'Updating README previews…'
        : 'Showing the last README preview. Orc couldn’t refresh it.';
      rows.push(notice);
    }
    for (const doc of docs) {
      if (!doc.before && !doc.after) {
        const note = document.createElement('p');
        note.className = 'changes-missing';
        note.textContent = doc.unavailable ? doc.name + ' are temporarily unavailable.'
          : doc.name + ' preview unavailable. Neither revision could be read.';
        rows.push(note);
        continue;
      }
      const prior = comparisons.get(doc.id);
      const pair = prior && prior.node !== changed ? prior : draw(doc, nodes.length >= 2 && !prior);
      next.set(doc.id, pair);
      const { node, screen } = pair;
      // A commit changes the tree IDs even when the visible page has
      // the same size. Hold its place until both new images have decoded.
      if (node !== prior?.node && heights.get(doc.name)) node.style.minHeight = heights.get(doc.name) + 'px';
      node.dataset.readme = doc.name;
      if (expanded.has(doc.name)) node.querySelector('details')?.setAttribute('open', '');
      rows.push(node);
      screens.push(screen);
      nodes.push(node);
    }
    bindings?.abort();
    comparisons = next;
    // Leave unchanged rows mounted. Removing a tall image higher in the
    // gallery can clamp the scroller while the next width is decoding.
    rows.forEach((row, i) => {
      if (gallery.children[i] !== row) gallery.insertBefore(row, gallery.children[i] || null);
    });
    for (const old of previous) {
      if (rows.includes(old)) continue;
      observer.unobserve(old);
      pending.delete(old);
      old.remove();
    }
    bindings = new AbortController();
    bindPictures(run, screens, nodes, bindings.signal);
    const current = nodes.find(node => node.dataset.readme === focusName);
    if (current && (!current.contains(focused) || document.activeElement !== focused)) {
      const restore = !changed && (focused.matches('summary') ? current.querySelector('summary')
        : side ? current.querySelector(`[data-picture="${side}"]`)
          : [...current.querySelectorAll('.diff-tool')].find(el => el.textContent === focused.textContent));
      const button = current.querySelector('[aria-pressed=true]');
      if (restore && restore.closest('[hidden]')) {
        button.focus({ preventScroll: true });
        current.addEventListener('readme-ready', () => {
          if (current.isConnected && document.activeElement === button) restore.focus({ preventScroll: true });
        }, { once: true });
      } else (restore || button).focus({ preventScroll: true });
    }
    shown = docs;
  }

  return {
    remove: () => gallery.remove(),
    update(anchor, docs) {
      if (docs !== shown) replace(docs);
      if (!docs.length) gallery.remove();
      // Folding a description can move Checks into its Markdown. Keep
      // generated previews outside that content across later refreshes.
      else if (!gallery.isConnected) {
        const description = anchor.closest('.pr-description');
        if (description) description.after(gallery);
        else anchor.before(gallery);
      }
    },
  };
}
