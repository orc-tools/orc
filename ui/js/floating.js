import { computePosition, flip, offset, shift, size } from '../vendor/orc-ds.min.js';

// Floating UI accounts for the visual viewport. Orc's body padding adds the
// phone's safe area, including the extra space below Safari's status bar.
export function safePadding(edge) {
  const body = getComputedStyle(document.body);
  return {
    top: edge + parseFloat(body.paddingTop), bottom: edge + parseFloat(body.paddingBottom),
    left: edge + parseFloat(body.paddingLeft), right: edge + parseFloat(body.paddingRight),
  };
}

// A second placement (a new label, anchor or selection) can finish before the
// first one if only the first needs a flip. Only the latest may move the box.
const pending = new WeakMap();
export async function placeFixed(reference, box, { placement = 'bottom-start', padding, middleware = [], apply }) {
  const request = computePosition(reference, box, {
    strategy: 'fixed', placement,
    middleware: [...middleware, shift({ padding, crossAxis: true }), apply && size({ padding, apply })],
  });
  pending.set(box, request);
  const result = await request;
  if (pending.get(box) !== request || !box.isConnected || box.hidden) return;
  pending.delete(box);
  box.style.left = `${Math.round(result.x)}px`;
  box.style.top = `${Math.round(result.y)}px`;
  return result;
}

// Both arrows are CSS pseudo-elements. Point them back at the control after
// shifting, leaving room for the rounded corners.
export async function placeTip(anchor, tip, placement, gap) {
  const padding = safePadding(8);
  const result = await placeFixed(anchor, tip, {
    placement, padding,
    middleware: [
      offset(gap),
      placement !== 'bottom-end' && flip({ padding, crossAxis: false,
        fallbackPlacements: [placement === 'right' ? 'top-end' : 'bottom'] }),
    ],
  });
  if (!result) return;
  const beside = result.placement === 'right';
  const at = anchor.getBoundingClientRect(), box = tip.getBoundingClientRect();
  const center = beside ? at.top + at.height / 2 - box.top : at.left + at.width / 2 - box.left;
  const extent = beside ? box.height : box.width;
  tip.style.setProperty('--arrow-at', `${Math.max(14, Math.min(center, extent - 14))}px`);
  if (placement === 'right') tip.dataset.placement = beside ? 'right' : 'above';
  else tip.dataset.side = result.placement.split('-')[0];
}
