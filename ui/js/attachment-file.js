import { esc } from './core.js';
import { attachmentKind, attachmentName } from './chat-timeline.js';

// A file a message carried that has no picture to show, by its own name.
// Pressing it opens the shared preview (orcOpenMediaLightbox in ui/serve.py).
export const FILE_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';

export function fileChipHtml(path, url) {
  const name = esc(attachmentName(path));
  return `<button type="button" class="orc-file-chip" data-open-file="${esc(url)}" aria-label="Open ${name}" title="${name}">${FILE_ICON}<span>${name}</span></button>`;
}

document.addEventListener('click', event => {
  const src = event.target.closest?.('[data-open-file]')?.dataset.openFile;
  if (!src) return;
  const label = attachmentName(decodeURIComponent(src));
  window.orcOpenMediaLightbox?.([{ src, label, kind: attachmentKind(src) }], 0);
});
