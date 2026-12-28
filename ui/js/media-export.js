import { downloadFile, toast } from './core.js';

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  downloadFile(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function canShareFile(type, name) {
  try { return navigator.share && navigator.canShare?.({ files: [new File([''], name, { type })] }); }
  catch { return false; }
}

export async function shareFile(file) {
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    if (error.name === 'AbortError') return;
    toast('Could not share this file', { tone: 'error', actions: [
      { label: 'Download', onClick: () => downloadBlob(file, file.name) },
    ] });
  }
}

// The gallery, Year in review and picture pairs use the same Orc encoder.
export async function encodeFrames(title, format, deliver, shot) {
  const response = await fetch('/api/gallery-gif', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, format, deliver, ...shot }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || `${format.toUpperCase()} export failed`), { status: response.status });
  return body;
}
