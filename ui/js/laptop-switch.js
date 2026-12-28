// orc-ui: the crossing between linked laptops. An awake Separate switch
// uses the cover only while the other page starts. Sleeping laptops and
// older switches zoom out to the drawn laptop and back into its screen.

import { $, announce, holdInert, showToast } from './core.js';
import { reducedMotion } from './motion.js';

// TESTABLE: laptop switch
// Counted from the end of the page's own boot, which can take seconds alone.
const LAPTOP_ARRIVAL_CAP_MS = 8000;
// From the click, so a laptop that answers at once still shows its name.
const LAPTOP_COVER_MIN_MS = 320;
const DIVE_STEPS = 16;
// The share of the dive the page takes to fade up on the drawn screen.
const DIVE_LIT_BY = 0.15;
// Past this share the drawn laptop is a few blurred bars at the window's
// edge, so it dissolves into the cover's colour instead of lingering there.
const DIVE_DISSOLVE_FROM = 0.55;

export function laptopSwitchUrl(href, ticket) {
  const url = new URL(href);
  url.searchParams.set('orc-switch', JSON.stringify(ticket));
  return url.href;
}

// The cover grows until its drawn screen covers the window, and the page,
// which starts fitted inside that screen, grows with it about the same point.
// Both scale evenly, so a tall window on a laptop-shaped screen shows
// upright, with screen either side of it, rather than squashed. The scale
// steps geometrically: a straight tween between the end scales would let the
// page slide off the screen it is meant to be showing on.
export function laptopDive(screen, windowSize) {
  const scale = Math.max(windowSize.width / screen.width, windowSize.height / screen.height);
  const vanishing = (centre, middle) => (scale > 1.001 ? (scale * centre - middle) / (scale - 1) : middle);
  const x = vanishing(screen.left + screen.width / 2, windowSize.width / 2);
  const y = vanishing(screen.top + screen.height / 2, windowSize.height / 2);
  const cover = [];
  const page = [];
  for (let step = 0; step <= DIVE_STEPS; step++) {
    const along = step / DIVE_STEPS;
    cover.push({
      transform: `scale(${scale ** along})`,
      opacity: Math.min(1, (1 - along) / (1 - DIVE_DISSOLVE_FROM)),
    });
    page.push({
      transform: `scale(${scale ** (along - 1)})`,
      opacity: Math.min(1, along / DIVE_LIT_BY),
    });
  }
  const px = value => `${Math.round(value * 100) / 100}px`;
  return { origin: `${px(x)} ${px(y)}`, cover, page };
}

export function laptopArrivalSettled({ ready, quick, fontsLoaded, imagesLoaded, coverMs, waitedMs }) {
  if (waitedMs >= LAPTOP_ARRIVAL_CAP_MS) return true;
  return ready && (quick || (fontsLoaded && imagesLoaded && coverMs >= LAPTOP_COVER_MIN_MS));
}

// A computed colour as the #rrggbb a ticket carries, or null for a form the
// arriving page could not check. Tokens mixed with color-mix() compute to
// color(srgb …) rather than rgb().
export function laptopLookColour(computed) {
  const mixed = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)/.exec(computed);
  const plain = /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/.exec(computed);
  const parts = mixed ? mixed.slice(1).map(part => Number(part) * 255) : plain?.slice(1).map(Number);
  if (!parts || parts.some(Number.isNaN)) return null;
  return `#${parts.map(part => Math.round(Math.min(255, Math.max(0, part))).toString(16).padStart(2, '0')).join('')}`;
}
// END TESTABLE: laptop switch

const PULL_MS = 220;
const PULL_EASE = 'cubic-bezier(.45, 0, .15, 1)';
// A navigation can end without replacing this page, which would leave the
// cover up for good.
const LEAVE_GIVE_UP_MS = 15000;
// A retained page takes no navigation. Only a slow first visit needs a cover.
const NATIVE_COVER_DELAY_MS = 500;
const DIVE_MS = 320;
const DIVE_EASE = 'cubic-bezier(.65, 0, .2, 1)';
const POWER_ON_MS = 70;
const FADE_MS = 140;
const SETTLE_CHECK_MS = 25;

const pageRoot = document.documentElement;
const afterMs = ms => new Promise(resolve => setTimeout(resolve, ms));
const withoutMotion = () => document.hidden || typeof document.startViewTransition !== 'function'
  || reducedMotion();

function drawnScreen() {
  const screen = $('laptop-switch').querySelector('.laptop-switch-screen');
  const box = screen.getBoundingClientRect();
  return { left: box.left + screen.clientLeft, top: box.top + screen.clientTop, width: screen.clientWidth, height: screen.clientHeight };
}

// A ticket carries resolved colours, because a token on this laptop can be a
// color-mix() of tokens the other laptop's theme defines differently.
function coverLook() {
  const coverStyle = getComputedStyle($('laptop-switch'));
  const look = {
    bg: laptopLookColour(coverStyle.backgroundColor),
    text: laptopLookColour(coverStyle.color),
    muted: laptopLookColour(getComputedStyle($('laptop-switch-note')).color),
    accent: laptopLookColour(coverStyle.accentColor),
    font: coverStyle.fontFamily,
  };
  return Object.fromEntries(Object.entries(look).filter(([, value]) => value));
}

function playDive(dive, { backwards, duration, easing }) {
  const order = layerFrames => (backwards ? [...layerFrames].reverse() : layerFrames);
  const [coverLayer, pageLayer] = backwards ? ['new', 'old'] : ['old', 'new'];
  pageRoot.style.setProperty('--laptop-switch-origin', dive.origin);
  const timing = { duration, easing, fill: 'both' };
  pageRoot.animate(order(dive.cover), { ...timing, pseudoElement: `::view-transition-${coverLayer}(root)` });
  pageRoot.animate(order(dive.page), { ...timing, pseudoElement: `::view-transition-${pageLayer}(root)` });
}

async function transitionOver(transition, animateLayers) {
  try {
    await transition.ready;
    animateLayers();
  } catch {
    // A skipped transition has already swapped the page; nothing to animate.
  }
  await transition.finished.catch(() => {});
  pageRoot.style.removeProperty('--laptop-switch-origin');
}

let departure = null;

// `putBadgeBack` redraws the badge if the switch is called off.
export async function leaveForLaptop({ id, from, name, href, run, signal, markLeaving, putBadgeBack, seamless = false, quick = false }) {
  if (departure || pageRoot.dataset.laptopSwitch) return;
  // Window-only drafts live in this WebView's session storage. Keep using
  // that same view for the trip back, even after visiting a third computer.
  const bridge = window.webkit?.messageHandlers?.orcComputer;
  const keepSession = bridge && window.orcUnsentText?.();
  if (keepSession) bridge.postMessage({ keepSession: true });
  if (seamless) {
    if (run && bridge && !keepSession) {
      // Older apps decline run tickets. Only a refusal before taking the
      // ticket can fall back to navigation. A cancelled ticket is spent.
      const cancel = () => bridge.postMessage({ cancel: true });
      signal?.addEventListener('abort', cancel, { once: true });
      try {
        const result = await bridge.postMessage({ from, id, run, url: href });
        if (signal?.aborted || result === true) return;
        if (result !== false) throw new Error('Couldn’t confirm that run. Check both computers are connected and running the latest Orc, then try again.');
      } finally {
        signal?.removeEventListener('abort', cancel);
      }
    }
    signal?.addEventListener('abort', () => window.stop(), { once: true });
    location.href = href;
    return 'navigating';
  }
  const cover = $('laptop-switch');
  // A switched window can run this script from a newer Orc than the laptop
  // that sent its page, and an older page has no cover to raise.
  if (!cover || !window.orcLaptopCover) {
    location.href = href;
    return;
  }
  const cameFrom = document.activeElement;
  const ticket = { from, to: name, quick, at: Date.now() };
  const failure = `Couldn’t open ${name}. Try again.`;
  const timers = [];
  let native = quick && bridge && !keepSession && window.orcLaptopCover.hold && !new URL(href).search;
  const finish = () => {
    departure = null;
    timers.forEach(clearTimeout);
    holdInert('computer-switch');
    window.orcLaptopCover.clear();
    if (cameFrom?.isConnected) cameFrom.focus({ preventScroll: true });
  };
  const cancel = message => {
    if (!departure) return;
    if (native) bridge.postMessage({ cancel: true });
    else {
      window.stop();
      departure.transition?.skipTransition();
      putBadgeBack?.();
    }
    finish();
    if (message) showToast(message);
  };
  const onCancel = () => cancel();
  departure = { cancel };
  const raiseCover = () => {
    window.orcLaptopCover.paint(ticket, { onEscape: onCancel, onCancel, since: ticket.at });
    cover.focus();
  };
  const waiting = () => { pageRoot.dataset.laptopSwitch = 'wait'; };
  timers.push(setTimeout(() => cancel(failure), LEAVE_GIVE_UP_MS));
  if (native) {
    // Keep the old frame until the new one is ready, but never send a click
    // or keystroke to the computer the user just left.
    waiting();
    holdInert('computer-switch', [document.body]);
    window.orcLaptopCover.hold(onCancel);
    const slow = setTimeout(() => {
      holdInert('computer-switch');
      raiseCover();
    }, NATIVE_COVER_DELAY_MS);
    timers.push(slow);
    const switched = await bridge.postMessage({ from, id, url: laptopSwitchUrl(href, ticket) }).catch(() => false);
    if (departure?.cancel !== cancel) return;
    if (switched !== false) {
      finish();
      if (!switched) showToast(failure);
      return;
    }
    // Orc.app declined the switch. Use a regular navigation and its cover.
    clearTimeout(slow);
    holdInert('computer-switch');
    native = false;
  }
  markLeaving?.();
  const look = coverLook();
  const navigate = () => { location.href = laptopSwitchUrl(href, { ...ticket, look }); };
  if (quick || withoutMotion()) {
    raiseCover();
    waiting();
    navigate();
    return;
  }
  pageRoot.dataset.laptopSwitch = 'pull';
  departure.transition = document.startViewTransition(raiseCover);
  // This page stops drawing the moment the other laptop answers, so the
  // navigation waits for the pull-out rather than freezing it part way.
  transitionOver(departure.transition, () => playDive(laptopDive(drawnScreen(), { width: innerWidth, height: innerHeight }),
    { backwards: true, duration: PULL_MS, easing: PULL_EASE })).then(() => {
    if (!departure) return;
    waiting();
    navigate();
  });
}

// Back from the other laptop can restore this page as it was left, covered.
export function resetLaptopSwitch() {
  if (departure) departure.cancel();
}

function imagesOnScreenLoaded() {
  return [...document.images].every(image => image.complete || image.loading === 'lazy' || !image.getClientRects().length);
}

async function diveIn() {
  const cover = $('laptop-switch');
  if (withoutMotion()) {
    if (!document.hidden && typeof requestAnimationFrame === 'function') {
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    cover.classList.add('is-fading');
    await afterMs(FADE_MS);
    return;
  }
  cover.classList.add('is-ready');
  await afterMs(POWER_ON_MS);
  const dive = laptopDive(drawnScreen(), { width: innerWidth, height: innerHeight });
  pageRoot.dataset.laptopSwitch = 'dive';
  const transition = document.startViewTransition(() => { cover.hidden = true; });
  await transitionOver(transition, () => playDive(dive, { duration: DIVE_MS, easing: DIVE_EASE }));
}

// `ready` covers the shell, active theme, live runs, view and link badge.
// Only the zoom needs a snapshot with all the fonts and images in place.
export async function arriveFromLaptop(ready) {
  const arrival = window.orcLaptopArrival;
  if (!arrival) return;
  clearTimeout(arrival.unattended);
  const booted = performance.now();
  await new Promise(resolve => {
    const check = () => {
      const now = performance.now();
      const settled = !window.orcLaptopArrival || laptopArrivalSettled({
        ready: ready(), quick: arrival.quick,
        coverMs: Date.now() - arrival.at, waitedMs: now - booted,
        fontsLoaded: document.fonts.status === 'loaded', imagesLoaded: arrival.quick || imagesOnScreenLoaded(),
      });
      if (settled) resolve();
      else setTimeout(check, SETTLE_CHECK_MS);
    };
    check();
  });
  if (!window.orcLaptopArrival) return;
  if (!arrival.quick) await diveIn();
  arrival.done();
  announce(`Showing ${arrival.to}`);
}
