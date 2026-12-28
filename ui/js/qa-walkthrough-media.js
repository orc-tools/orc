import { imagePoint, paintMarkup } from './markup-canvas.js';

const sourceKey = media => media.tagName === 'VIDEO' ? `${media.src}@${media.currentTime}` : media.src;
const ready = media => media.naturalWidth || media.readyState >= 2;

function bitmap(media) {
  const canvas = document.createElement('canvas');
  const w = media.naturalWidth || media.videoWidth, h = media.naturalHeight || media.videoHeight;
  const scale = Math.min(1, 1600 / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  return canvas;
}

// A tap points at an exact pixel without covering it. Drag to enclose a region.
function drawOn(canvas, media, marks, commit) {
  const context = canvas.getContext('2d');
  const render = mark => paintMarkup(context, media, mark ? [...marks, mark] : marks);
  render();
  canvas.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const a = imagePoint(canvas, event);
    if (!a.x || !a.y || a.x === canvas.width || a.y === canvas.height) return;
    const size = Math.max(canvas.width, canvas.height) / 36;
    const shape = e => {
      const b = imagePoint(canvas, e);
      if (Math.hypot(b.x - a.x, b.y - a.y) > size * .5) return { kind: 'box', a, b, size, text: '' };
      const tail = (n, limit) => n + size * (n < limit / 2 ? 2 : -2);
      return { kind: 'arrow', a: { x: tail(a.x, canvas.width), y: tail(a.y, canvas.height) }, b: a, size, text: '' };
    };
    canvas.setPointerCapture(event.pointerId);
    canvas.onpointermove = e => { if (e.pointerId === event.pointerId) render(shape(e)); };
    canvas.onpointerup = canvas.onpointercancel = e => {
      if (e.pointerId !== event.pointerId) return;
      canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
      if (e.type === 'pointerup') commit({ source: sourceKey(media), ...shape(e) });
      else render();
    };
  };
}

export function showMarks(proof, marks, pointing, commit) {
  proof.classList.toggle('pointing', pointing);
  for (const media of proof.querySelectorAll('img,video')) {
    if (pointing && media.tagName === 'VIDEO') {
      media.pause();
      if (!ready(media)) media.preload = 'auto';
    }
    const selected = marks.filter(mark => mark.source === sourceKey(media));
    let canvas = media.nextElementSibling;
    if (media.closest('[hidden]') || !ready(media) || media.paused === false || (!pointing && !selected.length)) {
      canvas?.remove();
      continue;
    }
    if (!canvas) {
      canvas = bitmap(media);
      canvas.setAttribute('aria-hidden', 'true');
      media.parentElement.classList.add('tour-frame');
      media.after(canvas);
    }
    drawOn(canvas, media, selected, commit);
  }
}

// Capture the frame and marks before awaiting uploads: the reader can already
// be on another step by the time they finish. Reuse unchanged copies on follow-ups.
export async function stepPictures(proof, draft) {
  const sources = [...proof.querySelectorAll('img,video')].map(media => ({
    media, marks: draft.marks.filter(mark => mark.source === sourceKey(media)),
  }));
  // A mark still belongs to the question after switching from Before to After.
  if (draft.marks.some(mark => !sources.some(item => item.marks.includes(mark)))) {
    throw new Error('The marked capture changed. Undo the mark and point again.');
  }
  const selected = sources.filter(item => item.marks.length);
  if (selected.length > 2) throw new Error('Mark up to two pictures at a time. Undo a mark to continue.');
  const pair = selected[0]?.media.closest('.pairing');
  const chosen = !selected.length ? sources.filter(item => item.media.getClientRects().length).slice(0, 2)
    : selected.length === 1 && pair ? sources.filter(item => pair.contains(item.media)) : selected;
  return Promise.all(chosen.filter(({ media }) => media.tagName === 'IMG' || ready(media)).map(async ({ media, marks }) => {
    if (!ready(media)) await media.decode();
    const time = media.tagName === 'VIDEO' ? ` at ${media.currentTime.toFixed(1)}s` : '';
    const caption = media.alt || media.closest('figure').querySelector('figcaption').textContent;
    const label = caption.slice(0, 150) + time + (marks.length ? ` (${marks.length} ${marks.length === 1 ? 'mark' : 'marks'})` : '');
    const key = JSON.stringify([sourceKey(media), marks]);
    if (!draft.copies.has(key)) {
      const canvas = bitmap(media);
      paintMarkup(canvas.getContext('2d'), media, marks);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .94));
      if (!blob) throw new Error('Could not capture this picture. Try again.');
      const { reference } = await window.orcUploadAttachment(blob, blob.type, 'walkthrough.jpg');
      draft.copies.set(key, reference);
    }
    return { label, path: draft.copies.get(key) };
  }));
}
