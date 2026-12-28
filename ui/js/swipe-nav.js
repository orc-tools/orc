import { $, finishSettleSwipe, returnSettleSwipe, showSettleSwipe } from './core.js';
import { rowPressed, settleRowAt } from './row-drag.js';

// A two-finger left swipe over a run settles it; row-drag.js does the same for
// a mouse. Elsewhere two fingers go back and forward in Orc.app's history.
//
// WebKit draws this gesture itself, but only when the Mac's "Swipe between
// pages" trackpad setting is on. Orc.app sets window.orcSwipeFallback when
// that setting is off, and this module then reads the horizontal wheel
// events WebKit passes to the page instead. A browser tab never sets it, so
// the browser's own swipe is left alone.

// How far the fingers travel, in wheel pixels, before the swipe navigates or
// settles its run without waiting for them to stop.
export const SWIPE_DISTANCE = 140;
// A pause this long between wheel events ends one swipe, so the momentum
// that follows a navigation can't start a second one.
const SWIPE_GAP_MS = 220;
// Wheel events have no finger-up, so a pause this long lets go of the row. One
// pulled far enough settles. A shorter pull glides back, and stays with its row
// until the gesture ends.
const RELEASE_MS = 90;
// A trackpad's first events move a pixel or two in any direction. Wait for this
// much before deciding whose gesture it is.
const DIRECTION_PX = 8;
const list = $('list');
let returnTimer;
let releaseTimer;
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
  if (indicator) indicator.hidden = true;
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
  swipe = { last: swipe.last, ignored: true, drains: true };
}
const cancelSettleSwipe = () => letGo(0);

export function handleSwipeWheel(event) {
  // Ctrl + wheel is a pinch zoom. Shift + wheel is a mouse scrolling sideways,
  // which macOS sends as horizontal wheel events just like a swipe.
  const inList = event.currentTarget === list;
  if (!inList && event.composedPath().includes(list)) return;
  if (!event.deltaX && !event.deltaY) return;
  if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.deltaMode !== 0 || rowPressed()) {
    cancelSettleSwipe();
    hideIndicator();
    swipe = { last: event.timeStamp, ignored: true };
    return;
  }
  const now = event.timeStamp;
  if (swipe && now - swipe.last > SWIPE_GAP_MS) endSwipe();
  const natural = event.webkitDirectionInvertedFromDevice ?? true;
  const dx = natural ? -event.deltaX : event.deltaX;

  // An unrelated scroll can coast onto a row. Remember where it started even
  // when the browser owns history navigation.
  if (!swipe) swipe = { ignored: !inList && !fallbackOn(), travel: 0, vertical: 0, done: false, row: null };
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
    const row = inList && swipe.travel < 0 && across > 1.5 * down ? settleRowAt(event.target) : null;
    if (across + down < DIRECTION_PX) {
      // Chromium lets a page hold back a scroll only from its first event.
      if (row && event.cancelable) event.preventDefault();
      return;
    }
    if (across <= down || (!row && !fallbackOn()) || scrollerTakes(event.target, event.deltaX)) {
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
  // Fingers moving right go back, as they do in Safari.
  const back = swipe.travel > 0;
  const progress = Math.abs(swipe.travel) / SWIPE_DISTANCE;
  showIndicator(back, progress);
  if (progress < 1) return;

  swipe.done = true;
  hideIndicator();
  if (back) history.back();
  else history.forward();
}

// Only the list needs to be able to cancel WebKit's history gesture.
list.addEventListener('wheel', handleSwipeWheel, { passive: false });
window.addEventListener('wheel', handleSwipeWheel, { passive: true });

// Clicking elsewhere or leaving by keyboard cancels a pending wheel release.
window.addEventListener('pointerdown', cancelSettleSwipe, true);
window.addEventListener('keydown', cancelSettleSwipe, true);
window.addEventListener('blur', cancelSettleSwipe);
