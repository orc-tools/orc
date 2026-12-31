import { canRefreshPictures, requestPictures } from './chat.js';
import { ControlTooltip } from './control-tooltip.js';
import { runById } from './core.js';
import { outdated } from './qa-launch.js';

export function staleReason(run, pair) {
  if (!pair || !outdated(run, pair)) return '';
  const commits = run.meta.shotsStale?.commits;
  if (!pair.head && commits) return commits === 1
    ? 'One commit changed the interface since this screenshot.'
    : `${commits} commits changed the interface since this screenshot.`;
  return /^[0-9a-f]{7,64}$/i.test(pair.head)
    ? `This screenshot shows commit ${pair.head.slice(0, 7)}. The branch has changed since then.`
    : 'The code has changed since this screenshot was taken.';
}

export const STALE_PICTURES = `<span class="tour-warning" hidden>
  <span class="tour-stale" tabindex="0">Outdated</span>
  <button type="button" class="tour-refresh" aria-label="Refresh screenshots">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>
  </button>
</span>`;

let nextTip = 0;

export function bindStalePictures(root, runId) {
  const group = root.querySelector('.tour-warning');
  const badge = group.querySelector('.tour-stale'), button = group.querySelector('button');
  const notice = document.createElement('span');
  notice.className = 'tour-refresh-note';
  notice.setAttribute('role', 'status');
  group.parentElement.append(notice);
  const id = `tour-tip-${++nextTip}`;
  let tip, reason;
  function sync() {
    button.hidden = !canRefreshPictures(runById(runId));
    tip.set(reason, button.hidden ? '' : 'Refresh asks the agent to retake the affected screenshots.');
  }
  // Touch has no hover. Focus keeps the explanation open until the next tap elsewhere.
  badge.onclick = () => { badge.focus({ preventScroll: true }); tip.show(); };
  button.onclick = async () => {
    if (button.hasAttribute('aria-disabled')) return;
    tip.forget();
    button.setAttribute('aria-disabled', 'true');
    notice.textContent = 'Requesting screenshots…';
    const error = await requestPictures(runById(runId));
    notice.textContent = error || 'Requested fresh screenshots in Chat.';
    button.removeAttribute('aria-disabled');
    button.disabled = !error;
  };
  return {
    show(why) {
      tip?.forget();
      reason = why;
      group.hidden = notice.hidden = !reason;
      if (!reason) return document.removeEventListener('orc:runs', sync);
      if (!tip) {
        tip = new ControlTooltip(group, { hover: group, focus: [badge, button], id, placement: 'above' });
        for (const node of [badge, button]) node.setAttribute('aria-describedby', id);
      }
      sync();
      document.addEventListener('orc:runs', sync);
    },
    destroy() {
      tip?.forget();
      document.removeEventListener('orc:runs', sync);
    },
  };
}
