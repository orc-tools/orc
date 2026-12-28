// The Ship buttons ask their line for the room they take, and no more, so what
// shares the line is not cut short beside empty space. A long label, such as a
// push naming its branch, takes its whole width.
// The frame cannot size itself: its width is the line's to give.
export function syncDeliveryWidth(delivery) {
  const frame = delivery.firstChild;
  const bar = frame?.contentDocument?.querySelector('#orc-next');
  const row = bar?.querySelector('.orc-next-actions');
  // An open menu has the frame lifted out of the line at a width of its own.
  if (!row || frame.style.position === 'fixed' || !row.offsetWidth) return;
  const hasNotice = bar.classList.contains('orc-has-queue-notice');
  delivery.toggleAttribute('data-queue-notice', hasNotice);
  // A queued conflict is one short line, so it shares the row with the run's clips.
  delivery.toggleAttribute('data-queue-line', hasNotice && !!bar.querySelector('.orc-queue-notice-split'));
  if (hasNotice || delivery.hasAttribute('data-full-row')) {
    delivery.style.width = '';
    bar.style.maxWidth = '';
    return;
  }
  // A scaled shell can shrink WebKit's frame rectangles. Measure in layout
  // pixels like the slot below, allowing for offsetWidth rounding down.
  const padding = bar.offsetWidth - row.offsetWidth;
  const width = row.style.width;
  row.style.width = 'max-content';
  const natural = row.offsetWidth + padding + 1;
  row.style.width = width;
  delivery.style.width = `${natural}px`;
  // WebKit can still align the buttons to the old viewport for one layout
  // after the frame shrinks. Chat can flex wider or narrower, so use the
  // space the row actually gave its frame.
  if (delivery.classList.contains('chat-delivery')) {
    const slot = frame.clientWidth;
    bar.style.maxWidth = slot ? `${slot}px` : '';
  }
}

// The server keeps each ready run's Ship bar built, so the frame draws it at
// once; building one takes a second or two of Git and authority checks. This
// asks for that build and returns its version, or null when the request failed.
async function freshBarVersion(runId) {
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/chat-delivery-version`, { cache: 'no-store' });
    const version = response.ok ? (await response.json()).version : null;
    return typeof version === 'string' ? version : null;
  } catch {
    return null;
  }
}

// Reloads the frame to draw the build it just asked for. `data-built` names
// that build for the one load that follows, so that load is not checked again.
function reloadBar(frame, built) {
  if (built === null) delete frame.dataset.built;
  else frame.dataset.built = built;
  frame.contentWindow?.location.reload();
}

const BAR_IN_USE_POLL_MS = 1000;
const VERSION_RETRY_MS = [500, 1500, 4000];

// A kept bar names its version in `data-prebuilt`. It is clickable as drawn,
// because the server checks every delivery click itself; each load of one is
// checked against a fresh build here and reloaded in place when they differ.
// A bar the reader is using is left alone, since a reload would drop their
// click, open menu, dialog or keyboard focus. A choice such as Merge instead
// of Merge and push stays in use until sent, undone or the run itself changes.
async function checkPrebuiltBar(frame, runId, attempt = 0) {
  const bar = frame.contentDocument;
  const shown = bar?.documentElement.dataset.prebuilt;
  const built = frame.dataset.built;
  delete frame.dataset.built;
  if (shown === undefined || shown === built) return;
  const fresh = await freshBarVersion(runId);
  // A frame that loaded again meanwhile has a check of its own.
  const current = () => frame.isConnected && frame.contentDocument === bar;
  if (!current() || fresh === shown) return;
  if (fresh === null) {
    if (attempt < VERSION_RETRY_MS.length) {
      setTimeout(() => {
        if (current()) checkPrebuiltBar(frame, runId, attempt + 1);
      }, VERSION_RETRY_MS[attempt]);
    }
    return;
  }
  const inUse = () => bar.hasFocus() ||
    bar.querySelector('#orc-next[data-dialog-open], #orc-next .busy, #orc-next [data-picked-action]');
  if (!inUse()) return reloadBar(frame, fresh);
  const waiting = setInterval(() => {
    if (!current()) return clearInterval(waiting);
    if (inUse()) return;
    clearInterval(waiting);
    checkPrebuiltBar(frame, runId);
  }, BAR_IN_USE_POLL_MS);
}

// For a reload that follows a change Chat has seen. The kept bar may predate
// the change, so the build comes first and the reload then draws its result.
export async function rebuildBar(frame, runId) {
  const bar = frame.contentDocument;
  const fresh = await freshBarVersion(runId);
  if (frame.isConnected && frame.contentDocument === bar) reloadBar(frame, fresh);
}

export function watchDeliveryFrame(frame, delivery, runId, sync = syncDeliveryWidth) {
  frame.addEventListener('orc-delivery-ready', () => sync(delivery));
  frame.addEventListener('load', () => {
    sync(delivery);
    checkPrebuiltBar(frame, runId);
    // The buttons and their status change in place, as when a merge starts.
    const bar = frame.contentDocument?.querySelector('#orc-next');
    if (bar) {
      new frame.contentWindow.MutationObserver(() => sync(delivery)).observe(bar,
        { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'aria-disabled', 'label'] });
      // A menu pick changes the label while the menu owns the frame's width.
      // Fit the new action once the frame is back.
      for (const split of bar.querySelectorAll('orc-split-button')) {
        split.addEventListener('close', () => syncDeliveryWidth(delivery));
      }
      // A bar that loads while its slot is hidden measures no width, and
      // WebKit does not lay the frame out at once when the slot shows, so
      // the frame kept its 240px fallback. The row's first real size
      // measures it again.
      const row = bar.querySelector('.orc-next-actions');
      if (row && frame.contentWindow.ResizeObserver) {
        // Fitting wrapped buttons changes the observed row's height. Keep
        // the first fit synchronous, but let a resize finish before refitting.
        let pending = false;
        const observer = new frame.contentWindow.ResizeObserver(() => {
          if (pending) return;
          pending = true;
          requestAnimationFrame(() => {
            pending = false;
            if (frame.contentDocument === bar.ownerDocument) syncDeliveryWidth(delivery);
          });
        });
        observer.observe(row);
        // A capped row cannot report that Chat gave it more space.
        if (delivery.classList.contains('chat-delivery')) observer.observe(bar.ownerDocument.body);
      }
    }
  });
}
