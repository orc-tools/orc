// Orc.app's downloads. The app saves each download into the Downloads folder
// of the Mac in front of you (even when Orc runs on another Mac), then fires
// `orc-download` on the page that asked and on the main window. The notice
// says where the file went; Show in Finder asks the app to reveal it there.
// The QA window imports this too, so it leans on toast.js alone.

import { toast } from './toast.js';

export function formatBytes(size) {
  if (!Number.isFinite(size)) return '';
  return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export const downloadByline = size => ['Saved to Downloads', size > 0 ? formatBytes(size) : ''].filter(Boolean).join(' · ');

export function validDownload(detail) {
  if (typeof detail?.name !== 'string' || !detail.name) return false;
  if (detail.state === 'failed') return true;
  return detail.state === 'saved' && typeof detail.path === 'string' && detail.path.startsWith('/');
}

export function revealDownload(path) {
  window.webkit?.messageHandlers?.orcDownloads?.postMessage({ action: 'reveal', path });
}

export function showDownloadToast(detail) {
  if (detail.state === 'saved') {
    return toast(`Saved ${detail.name}`, {
      tone: 'success', description: [detail.size > 0 ? formatBytes(detail.size) : '', 'Downloads'].filter(Boolean).join(' · '),
      actions: [{ label: 'Show in Finder', onClick: () => revealDownload(detail.path) }],
    });
  }
  return toast(`${detail.name} did not download`, { tone: 'error', description: detail.message || '' });
}

export function onDownload(handler, target = window) {
  target.addEventListener('orc-download', event => {
    if (validDownload(event.detail)) handler(event.detail);
  });
}
