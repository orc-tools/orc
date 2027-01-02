// Only d3-zoom's transforms. Its default listeners would also take the
// double-click, long press and single-finger gestures away from the viewer.
import { Transform, identity } from '../vendor/orc-zoom.min.js';
export { Transform, identity };

// Keep the same world point under the pointer, even as a pinch centre moves.
export function zoomAround(view, scale, x, y, dx = 0, dy = 0) {
  const [u, v] = view.invert([x, y]);
  return new Transform(scale, x + dx, y + dy).translate(-u, -v);
}

const wheelFactor = dy => Math.exp(-Math.max(-50, Math.min(50, dy)) * .01);

// Each surface owns its scale (fit, linked views and resizes can all change
// it), pointer capture and what counts as a press. Feed accepted presses to
// down/move/up. A move returns the previous pointer for a single-finger drag.
export function bindZoom(stage, { scale, zoomBy, scroll, meta = false, factor = wheelFactor, signal }) {
  const pointers = new Map();
  let gesture, pinch;
  stage.addEventListener('wheel', event => {
    if (gesture != null || pointers.size > 1) return event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : 1;
    const dx = event.deltaX * (event.deltaMode === 2 ? stage.clientWidth : unit);
    const dy = event.deltaY * (event.deltaMode === 2 ? stage.clientHeight : unit);
    if (event.ctrlKey || (meta && event.metaKey)) {
      event.preventDefault();
      zoomBy(factor(dy, event), event);
    } else if (scroll && scroll(event, dx, dy) !== false) event.preventDefault();
  }, { signal, passive: false });

  // WebKit reports trackpad pinches as a cumulative scale. On touch screens
  // pointer events already handle the pinch, so don't apply it a second time.
  stage.addEventListener('gesturestart', event => {
    event.preventDefault();
    gesture = pointers.size ? null : scale();
  }, { signal });
  stage.addEventListener('gesturechange', event => {
    event.preventDefault();
    if (gesture != null && !pointers.size && event.scale > 0) zoomBy(gesture * event.scale / scale(), event);
  }, { signal });
  stage.addEventListener('gestureend', event => { event.preventDefault(); gesture = null; }, { signal });

  function pair() {
    const [a, b] = pointers.values();
    return { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2,
      distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) };
  }
  function startPinch() {
    const at = pair();
    // Pointer capture targets the stage, even when pinching one of two panes.
    at.target = document.elementFromPoint(at.clientX, at.clientY);
    pinch = { at, ratio: scale() / at.distance };
  }
  return {
    get count() { return pointers.size; },
    down(event) {
      pointers.set(event.pointerId, event);
      if (pointers.size === 2) startPinch();
    },
    move(event, slack = 0) {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      if (slack && pointers.size === 1 && Math.hypot(event.clientX - last.clientX, event.clientY - last.clientY) <= slack) return;
      pointers.set(event.pointerId, event);
      if (pointers.size === 1) return last;
      if (pointers.size === 2) {
        const next = pair(), { at, ratio } = pinch;
        zoomBy(next.distance * ratio / scale(), at, next.clientX - at.clientX, next.clientY - at.clientY);
        pinch.at = { ...next, target: at.target };
      }
    },
    up(event) {
      if (!pointers.delete(event.pointerId)) return false;
      if (pointers.size === 2) startPinch();
      else pinch = null;
      return true;
    },
  };
}
