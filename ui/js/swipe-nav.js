import { $, finishSettleSwipe, returnSettleSwipe, showSettleSwipe } from './core.js';
import { rowPressed, settleRowAt } from './row-drag.js';

// A two-finger left swipe over a run settles it; row-drag.js does the same for
// a mouse. Elsewhere two fingers go back and forward in Orc.app's history.
//
// WebKit draws this gesture itself, but only when the Mac's "Swipe between
// pages" trackpad setting is on. Orc.app sets window.orcSwipeFallback when
// that setting is off, and this module then reads the horizontal wheel
// events WebKit passes to the page instead. A browser tab never sets it, so
// the browser's own swipe is left alone. Orc.app also says when fingers land and
// lift (app/swipe-web-view.swift), which wheel events alone never do.

// How far the fingers travel, in wheel pixels, before the swipe navigates or
// settles its run without waiting for them to stop.
export const SWIPE_DISTANCE = 140;
// Without word of the fingers, a pause this long between wheel events ends one
// swipe, so the momentum that follows a navigation can't start a second one.
const SWIPE_GAP_MS = 220;
// With it, only a new touch starts a swipe. A pause this long after the fingers
// lift is some other wheel: momentum is over, even on a page that was busy.
const COAST_GAP_MS = 1000;
// Wheel events have no finger-up, so a pause this long lets go of the row. One
// pulled far enough settles. A shorter pull glides back, and stays with its row
// until the gesture ends.
const RELEASE_MS = 90;
// A trackpad's first events move a pixel or two in any direction. Wait for this
// much before deciding whose gesture it is.
const DIRECTION_PX = 8;
// Momentum never turns round, so this much travel the other way is a new swipe.
// Less can be the hand relaxing.
const REVERSAL_PX = 24;
// Wheel events and touches are timed to the millisecond, each rounded its own way.
const TOUCH_SLOP_MS = 4;
const list = $('list');
let returnTimer;
let releaseTimer;
let arrowTimer;
// The last time fingers landed, as Orc.app told it: when, and whether they are still down.
let touch = null;
let swipe = null;
let indicator = null;

function fallbackOn() {
  return window.orcSwipeFallback === true;
}

// True when the element, or one it sits in, can still scroll sideways in the
// direction the wheel moves it, so the swipe belongs to that scroller.
function scrollerTakes(target, deltaX) {
  for (let el = target instanceof Element ? target : null; el && el !== document.documentElement; el = el.parentElement) {
    if (el.scrollWidth <= el.clientWidth) continue;
    const overflow = getComputedStyle(el).overflowX;
    if (overflow !== 'auto' && overflow !== 'scroll') continue;
    const max = el.scrollWidth - el.clientWidth;
    if (deltaX < 0 ? el.scrollLeft > 0 : el.scrollLeft < max - 1) return true;
  }
  return false;
}

function touchOf(event) {
  return fallbackOn() && touch && event.timeStamp >= touch.start - TOUCH_SLOP_MS ? touch : null;
}

function startsSwipe(event, inList) {
  const landed = touchOf(event);
  // A row keeps its gesture until a pause, so momentum can't reach the next one.
  const rows = swipe.row || (inList && swipe.drains);
  if (landed && landed !== swipe.touch && !rows) return true;
  const byTouch = swipe.touch && !swipe.row && !swipe.drains && (swipe.done || !inList);
  if (byTouch && swipe.touch.down) return false;
  return event.timeStamp - swipe.last > (byTouch ? COAST_GAP_MS : SWIPE_GAP_MS);
}

function showIndicator(back, progress) {
  if (!indicator) {
    indicator = document.createElement('div');
    indicator.className = 'swipe-nav-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    document.body.append(indicator);
  }
  indicator.dataset.side = back ? 'back' : 'forward';
  indicator.textContent = back ? '←' : '→';
  indicator.style.setProperty('--swipe-progress', String(Math.min(progress, 1)));
  indicator.classList.toggle('ready', progress >= 1);
  indicator.hidden = false;
}

function hideIndicator() {
  clearTimeout(arrowTimer);
  if (indicator) indicator.hidden = true;
}

// Takes the arrow away and leaves the rest of the gesture without effect.
function dropHistorySwipe() {
  if (!swipe?.decided || swipe.row || swipe.done) return;
  swipe.done = true;
  hideIndicator();
}

// Fingers can rest mid-swipe. Once they have lifted, or when nobody can say, a
// pause means the swipe was let go early.
function dropWhenQuiet() {
  clearTimeout(arrowTimer);
  if (swipe.touch?.down) return;
  arrowTimer = setTimeout(dropHistorySwipe, swipe.touch ? RELEASE_MS : SWIPE_GAP_MS);
}

function endSwipe() {
  clearTimeout(returnTimer);
  clearTimeout(releaseTimer);
  const current = swipe;
  swipe = null;
  hideIndicator();
  if (current?.row) finishSettleSwipe(current.row, -current.travel, current.glide);
}

function letGo(distance) {
  if (!swipe?.row) return;
  clearTimeout(returnTimer);
  clearTimeout(releaseTimer);
  finishSettleSwipe(swipe.row, distance, swipe.glide);
  // Drain the same gesture until a pause, including momentum over another row.
  swipe = { last: swipe.last, touch: swipe.touch, ignored: true, drains: true };
}
const cancelSettleSwipe = () => letGo(0);
function cancelSwipe() {
  cancelSettleSwipe();
  dropHistorySwipe();
}

// Orc.app calls this as fingers land on the trackpad and lift. `at` is that
// moment on the Mac's clock, since a busy page can hear of it before it gets the
// wheel events that led up to it.
window.orcSwipeTouch = (state, at) => {
  if (state === 'down') {
    touch = { start: performance.now() - (Date.now() - at), down: true };
    return;
  }
  if (!touch) return;
  touch.down = false;
  if (swipe?.touch !== touch) return;
  if (state === 'cancelled') dropHistorySwipe();
  else if (swipe.decided && !swipe.row && !swipe.done) dropWhenQuiet();
};

function newSwipe(event, inList, start) {
  return { ignored: !inList && !fallbackOn(), touch: touchOf(event), travel: 0, vertical: 0, done: false, row: null, settles: false, ...start };
}

export function handleSwipeWheel(event) {
  // Ctrl + wheel is a pinch zoom. Shift + wheel is a mouse scrolling sideways,
  // which macOS sends as horizontal wheel events just like a swipe.
  const inList = event.currentTarget === list;
  if (!inList && event.composedPath().includes(list)) return;
  if (!event.deltaX && !event.deltaY) return;
  if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.deltaMode !== 0 || rowPressed()) {
    cancelSettleSwipe();
    hideIndicator();
    swipe = { last: event.timeStamp, touch: touchOf(event), ignored: true };
    return;
  }
  const now = event.timeStamp;
  // A run waits for a pause before it can be settled, however the swipe began.
  const quiet = !swipe || now - swipe.last > SWIPE_GAP_MS;
  if (swipe && startsSwipe(event, inList)) endSwipe();
  const natural = event.webkitDirectionInvertedFromDevice ?? true;
  const dx = natural ? -event.deltaX : event.deltaX;

  // Without word of the fingers, turning round is the only sign of a new swipe.
  if (swipe?.done && !swipe.touch) {
    const back = dx > 0;
    const turned = back !== swipe.travel > 0 && Math.abs(event.deltaX) > Math.abs(event.deltaY);
    swipe.reversal = turned ? (swipe.reversal || 0) + dx : 0;
    if (Math.abs(swipe.reversal) >= REVERSAL_PX) swipe = newSwipe(event, inList, { travel: swipe.reversal - dx });
  }

  // An unrelated scroll can coast onto a row. Remember where it started even
  // when the browser owns history navigation.
  if (!swipe) swipe = newSwipe(event, inList, { settles: quiet });
  swipe.last = now;
  if (swipe.ignored || swipe.done) {
    // WebKit must not turn the rest of a settle swipe into Back or Forward.
    if (swipe.drains && inList && event.cancelable && Math.abs(event.deltaX) > Math.abs(event.deltaY)) event.preventDefault();
    return;
  }

  // With natural scrolling, fingers moving right scroll the page left, so
  // deltaX is negative. Once the row is returning, a pullback still counts
  // but late momentum cannot turn a short pull into a settle.
  swipe.travel += swipe.glide ? Math.max(0, dx) : dx;
  // A stray vertical pixel at the end of a flick is still part of that flick.
  swipe.vertical += event.deltaY;
  const across = Math.abs(swipe.travel);
  const down = Math.abs(swipe.vertical);
  if (!swipe.decided) {
    const row = inList && swipe.settles && swipe.travel < 0 && across > 1.5 * down ? settleRowAt(event.target) : null;
    if (across + down < DIRECTION_PX) {
      // Chromium lets a page hold back a scroll only from its first event.
      if (row && event.cancelable) event.preventDefault();
      return;
    }
    // Too soon after the last gesture to settle this run, and never Forward.
    const early = inList && !swipe.settles && swipe.travel < 0 && settleRowAt(event.target);
    if (across <= down || early || (!row && !fallbackOn()) || scrollerTakes(event.target, event.deltaX)) {
      swipe.ignored = true;
      return;
    }
    Object.assign(swipe, { decided: true, row });
  }
  if (swipe.row) {
    if (-swipe.travel <= down) return cancelSettleSwipe();
    if (inList && event.cancelable) event.preventDefault();
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(endSwipe, SWIPE_GAP_MS);
    if (swipe.glide) return;
    showSettleSwipe(swipe.row, -swipe.travel);
    if (-swipe.travel >= SWIPE_DISTANCE) return letGo(-swipe.travel);
    clearTimeout(returnTimer);
    returnTimer = setTimeout(() => {
      if (swipe.row.dataset.settleSwipe === 'ready') letGo(-swipe.travel);
      else swipe.glide = returnSettleSwipe(swipe.row);
    }, RELEASE_MS);
    return;
  }
  // WebKit took the gesture over, because the Mac's setting was switched on.
  if (!fallbackOn()) return dropHistorySwipe();
  // Fingers moving right go back, as they do in Safari.
  const back = swipe.travel > 0;
  const progress = Math.abs(swipe.travel) / SWIPE_DISTANCE;
  showIndicator(back, progress);
  if (progress < 1) return dropWhenQuiet();

  swipe.done = true;
  hideIndicator();
  if (back) history.back();
  else history.forward();
}

// Only the list needs to be able to cancel WebKit's history gesture.
list.addEventListener('wheel', handleSwipeWheel, { passive: false });
window.addEventListener('wheel', handleSwipeWheel, { passive: true });

// Clicking elsewhere or leaving by keyboard cancels a pending swipe.
window.addEventListener('pointerdown', cancelSwipe, true);
window.addEventListener('keydown', cancelSwipe, true);
window.addEventListener('blur', cancelSwipe);
