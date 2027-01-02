// orc-ui: holds renders back while a press is in progress. A render between a
// press and its release replaces the row or link that was pressed, and the
// browser then drops the click.
//
// `released` runs before the click's own handlers, which may render at once
// and focus what they drew. `after` runs once they are done.
export function pressHold({ released, after }) {
  const hold = { held: false };
  hold.press = event => {
    if (event.button !== 0 || event.isPrimary === false || hold.held) return false;
    hold.held = true;
    const ends = new AbortController();
    const release = () => {
      window.removeEventListener('click', release, true);
      if (!hold.held) return;
      hold.held = false;
      released?.();
    };
    const finish = ended => {
      if (ended.type.startsWith('pointer') && ended.pointerId !== event.pointerId) return;
      ends.abort();
      window.addEventListener('click', release, true);
      setTimeout(() => {
        release();
        after();
      }, 0);
    };
    // Not in the capture phase, where a field losing focus would end it too.
    window.addEventListener('blur', finish, { signal: ends.signal });
    // A dragged link can end in dragend with no pointerup.
    for (const type of ['pointerup', 'pointercancel', 'dragend']) {
      window.addEventListener(type, finish, { capture: true, signal: ends.signal });
    }
    return true;
  };
  return hold;
}

// WebKit reads buttons live, so the last queued drag can already show zero.
// Only mousemove's which tells that drag (1) from a hover (0). On pointermove
// both are zero.
export function lostRelease(event) {
  return !event.buttons && !event.which;
}
