// A run's pictures one at a time, with a Before and After slider, the others below as
// small copies. In Pull request, Enlarge grows the panel over Chat, and with no
// picture to show the card is one line. Under Chat's last reply (run-done.js)
// the card says what changed first, and a press on a picture opens full screen.
import { esc, versionedFileUrl } from './core.js';
import { runShotManifest } from './assets-state.js';
import { pictureCaption } from './changes-pictures.js';
import { mediaKind } from './chat-timeline.js';
import { SLIDER_BUTTON, chooseSlider, mountSlide, sliderChosen, slideSteps } from './picture-slide.js';
import { enlargeSidePanel } from './panel-navigation.js';
import { prPanelSheet } from './pr-panel-state.js';
import { bindStalePictures, STALE_PICTURES, staleReason } from './walkthrough-stale.js';
import { mediaSource, slidePicture, walkthroughCount, walkthroughSlides } from './qa-launch.js';

// The tallest picture beside Chat, and the least one enlarged gets.
const TALLEST = 340, LEAST = 240;
// Under this width, a phone's, landscape pictures stack.
const NARROW = 400;
const PLAY = '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M2.5 1.4v9.2a.6.6 0 0 0 .9.5l7.6-4.6a.6.6 0 0 0 0-1L3.4.9a.6.6 0 0 0-.9.5z"/></svg>';
const FULL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg>';
const GROW = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>';
const RETRY = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 2v5h5M2.4 7a6 6 0 1 1 .8 4"/></svg>';

const says = (name, pair) => ['before', 'after'].map(side =>
  pictureCaption({ name, beforeAlt: pair?.beforeCaption, afterAlt: pair?.afterCaption }, side));

// The pictures full screen shows, in its order. Recordings play only there.
export function walkthroughPictures(run, data) {
  return walkthroughSlides(data).filter(slidePicture).map(slide => {
    const { title, pair, file } = slide;
    return {
      label: slidePicture(slide), title, name: pair?.new ? 'New' : pair ? 'After' : slide.label,
      before: pair?.before ? mediaSource(run, pair.before) : null, after: mediaSource(run, pair ? pair.after : file),
      says: says(title, pair), stale: staleReason(run, pair),
    };
  });
}

// The pictures the run already lists, for while its summary is read or when
// that fails. Null when it lists none.
function savedPictures(run, failed) {
  const { key, shots, promise } = runShotManifest(run);
  const saved = run.files.filter(({ path }) => path.startsWith('shots/after/') && mediaKind(path) === 'image').map(({ path }) => path);
  if (!key || !saved.length) return null;
  const picture = (title, after, before) => ({ label: after, title, name: 'After', says: [], stale: '',
    before: before ? versionedFileUrl(run.id, before) : null, after: versionedFileUrl(run.id, after) });
  if (shots.length) {
    return shots.filter(shot => saved.includes(shot.afterPath))
      .map(shot => ({ ...picture(shot.flow, shot.afterPath, shot.beforePath),
        says: says(shot.flow, shot), ...(shot.new && { name: 'New' }) }));
  }
  // Don't flash the file list's alphabetical order before the real one.
  return failed && !promise ? saved.map(path => picture(path.split('/').pop().replace(/\.[^.]+$/, ''), path)) : [];
}

// What the panel shows, or null for no panel. The same view needs no new card.
export function walkthroughView(run, { slides, pictures, failed }, compact) {
  const ready = slides !== undefined;
  const found = ready ? pictures : savedPictures(run, failed);
  if (ready ? !slides.length : !found) return null;
  const shown = compact ? [] : found;
  return { compact, pictures: shown, countText: shown.length ? null : ready ? walkthroughCount(slides) : null, state: ready ? 'ready' : failed ? 'failed' : 'waiting' };
}

const shows = node => node?.getClientRects().length > 0;
// "The list shows its dates." from a title written without its full stop.
const sentence = title => /[.!?…:]$/.test(title) ? title : `${title}.`;

function section(run, html, label = 'Interactive walkthrough') {
  const node = document.createElement('section');
  node.className = 'changes-tour';
  node.dataset.walkthroughRun = run.id;
  node.setAttribute('aria-label', label);
  node.innerHTML = html;
  return node;
}

function walkthroughLine(run, { countText, state }) {
  const [message, action] = {
    ready: [`See what changed in <span class="walkthrough-count">${countText}</span>.`,
      `data-walkthrough="${esc(run.id)}" aria-haspopup="dialog" title="Compare the saved pictures">${PLAY}Start`],
    waiting: ['Getting the walkthrough ready…', `disabled>${PLAY}Start`],
    failed: ['Couldn’t load the walkthrough.', `data-retry-tour>${RETRY}Retry`],
  }[state];
  const node = section(run, `<div class="changes-tour-line"><h3>Interactive walkthrough</h3>
    <p>${message}</p><button type="button" class="changes-tour-start" ${action}</button></div>`);
  return { node, follow() {}, ready: Promise.resolve(), destroy() {},
    takeFocus() { node.querySelector('button:enabled')?.focus({ preventScroll: true }); } };
}

// `last` is the card this one takes over from: it opens on the same picture and
// at the same height. A first card stays out of the page's flow until `ready`,
// so nothing jumps as its pictures load.
export function mountWalkthrough(run, view, last) {
  const { pictures, state, chat } = view;
  if (!pictures.length) return walkthroughLine(run, view);
  // A sheet already covers Chat, so its way to a bigger picture is full screen.
  // That reads the summary too, so it waits for it, or offers it again.
  const more = state === 'failed'
    ? `<button type="button" class="changes-tour-retry" data-retry-tour title="Couldn’t load the walkthrough">${RETRY}Retry</button>`
    : `<button type="button" class="changes-tour-full" ${state === 'ready' ? `data-walkthrough="${esc(run.id)}" aria-haspopup="dialog"` : 'disabled'} aria-label="Full screen">${FULL}<span>Full screen</span></button>`;
  const heading = chat ? '<div class="changes-tour-say" aria-live="polite"><h3></h3> <span></span></div>' : '<h3 aria-live="polite"></h3>';
  const node = section(run, `<header>${heading}${STALE_PICTURES}${SLIDER_BUTTON}${more}
      ${chat ? '' : `<button type="button" class="changes-tour-grow" aria-label="Enlarge" title="Show the pictures over Chat">${GROW}<span>Enlarge</span></button>`}</header>
    <div class="changes-tour-stage"></div>
    <nav aria-label="Pictures"></nav>`, chat ? 'What changed' : undefined);
  const get = selector => node.querySelector(selector);
  const warning = bindStalePictures(node, run.id);
  const stage = get('.changes-tour-stage'), toggle = get('.slide-compare'), nav = get('nav');
  const full = get('.changes-tour-full'), grow = get('.changes-tour-grow');
  const mark = slideSteps(nav, pictures.map(({ title }) => title), pictures.map(({ after }) => after));
  nav.hidden = pictures.length === 1;
  let index = -1, slide, comparing = sliderChosen(), width = 0;
  // A height worth taking over: this card's own once drawn, or the last one's.
  let sized = Boolean(last?.height);

  const enlarged = () => !prPanelSheet?.matches && Boolean(node.closest('[data-enlarged]'));
  // Enlarged, a picture may be as tall as leaves its title, captions and the
  // others in view.
  function room() {
    if (!enlarged()) return TALLEST;
    const around = node.offsetHeight - stage.offsetHeight + 80;
    return Math.max(LEAST, node.closest('#run-pr-body').clientHeight - around);
  }
  function compare(on) {
    comparing = on;
    toggle.setAttribute('aria-pressed', String(on));
    // At the end of Chat a shorter picture would move the button under the pointer.
    if (chat && slide) hold();
    slide?.compare(on);
    if (!chat) stage.style.minHeight = '';
  }
  // The stage only grows while someone steps through, so the small pictures
  // stay put. A card not on the page yet keeps the height it was given.
  const hold = () => { if (node.isConnected) stage.style.minHeight = `${stage.offsetHeight}px`; };

  async function show(at) {
    if (at === index) return;
    index = at;
    const { title, label, name, before, after, says, stale } = pictures[at];
    get('h3').textContent = chat ? sentence(title) : title;
    if (chat) get('.changes-tour-say > span').textContent = says[1] || '';
    warning.show(stale);
    toggle.hidden = !before;
    if (full) full.dataset.walkthroughPicture = label;
    const following = pictures[at + 1];
    mark(at);
    slide?.destroy();
    hold();
    const host = document.createElement('div');
    host.className = 'changes-tour-loading';
    stage.replaceChildren(host);
    const mounted = slide = mountSlide(host, { before, after, label: name, says: chat ? [] : says, room, narrow: NARROW, captions: true, compare: comparing });
    const pair = await mounted.ready;
    if (slide !== mounted) return;
    toggle.hidden = !pair;
    host.className = '';
    sized = true;
    hold();
    if (following?.before) new Image().src = following.before;
  }

  function choose(at) {
    chosen = true;
    show(at);
  }

  node.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button === toggle) {
      chooseSlider(!comparing);
      compare(!comparing);
    } else if (grow && button === grow) enlargeSidePanel(true);
    else if (button?.dataset.goto) choose(Number(button.dataset.goto));
    else if (state === 'ready' && event.target.closest('.picture-slide:not(.split) .slide-media')) {
      if (chat || prPanelSheet?.matches) return full?.click();
      // Back to Chat returns focus to what had it.
      const on = !enlarged();
      if (on) grow.focus({ preventScroll: true });
      enlargeSidePanel(on);
    }
  });
  const fit = () => {
    stage.style.minHeight = '';
    slide?.layout();
  };
  const resize = new ResizeObserver(() => {
    if (width && node.clientWidth && width !== node.clientWidth) fit();
    width = node.clientWidth || width;
  });
  resize.observe(node);
  window.addEventListener('resize', fit);
  compare(comparing);
  if (last?.height) stage.style.minHeight = `${last.height}px`;
  const find = label => pictures.findIndex(picture => picture.label === label);
  // The summary can name a picture differently from the run's own list.
  const same = pictures.findIndex(({ after }) => after === last?.source);
  const kept = find(last?.picture) < 0 ? same : find(last.picture);
  // Whether the reader picked what shows. Chat opens on a comparison, and only
  // a picture they picked keeps one with no Before in its place.
  let chosen = kept >= 0 && Boolean(last.chosen);
  const start = !chat || chosen || pictures[kept]?.before ? kept : pictures.findIndex(({ before }) => before);
  return {
    node,
    get chosen() { return chosen; },
    get picture() { return pictures[index].label; },
    get source() { return pictures[index].after; },
    get height() { return sized ? stage.offsetHeight : 0; },
    // Follow full screen to where it was closed.
    follow(label, on) {
      if (on !== comparing) compare(on);
      const at = find(label);
      if (at >= 0) choose(at);
    },
    ready: show(Math.max(0, start)),
    // `held` had focus in the card this one replaced. Focus goes to the same
    // control here, or to the nearest one that shows.
    takeFocus(held) {
      const part = ['.tour-stale', '.tour-refresh', '.slide-compare', '.changes-tour-grow', '[data-goto]', 'input'].find(selector => held.matches(selector));
      const target = node.contains(held) ? held : part && get(part === '[data-goto]' ? '[data-goto][aria-current="true"]' : part);
      (shows(target) ? target : [grow, full].find(shows))?.focus({ preventScroll: true });
    },
    destroy() {
      warning.destroy();
      slide?.destroy();
      slide = null;
      resize.disconnect();
      window.removeEventListener('resize', fit);
    },
  };
}
