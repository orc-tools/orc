import { shortcutTypingTarget } from '/js/shortcuts.js';

// A bounded still for the wall and the editor. Never wait on a missing codec
// before saving the original, which can always be downloaded.
export function thumbnail(file, type = file.type) {
  const video = type.startsWith('video/');
  if (!video && !type.startsWith('image/')) return '';
  return new Promise(resolve => {
    const media = document.createElement(video ? 'video' : 'img');
    const url = URL.createObjectURL(file);
    const timer = setTimeout(() => finish(''), 2500);
    function finish(data) {
      clearTimeout(timer);
      media.onerror = media.onload = media.onloadedmetadata = media.onseeked = null;
      media.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(data);
    }
    function draw() {
      const width = media.videoWidth || media.naturalWidth, height = media.videoHeight || media.naturalHeight;
      if (!width || !height) return finish('');
      const size = Math.min(1, 896 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * size));
      canvas.height = Math.max(1, Math.round(height * size));
      const ink = canvas.getContext('2d');
      if (!ink) return finish('');
      ink.drawImage(media, 0, 0, canvas.width, canvas.height);
      finish(canvas.toDataURL('image/jpeg', .82).split(',')[1]);
    }
    media.onerror = () => finish('');
    if (video) {
      media.muted = media.playsInline = true;
      media.preload = 'auto';
      media.onloadedmetadata = () => { media.currentTime = Math.min(.5, media.duration / 3) || 0; };
      media.onseeked = draw;
    } else media.onload = draw;
    media.src = url;
  });
}

export async function captureFile(file, save, signal) {
  const name = file.name || 'Clipboard image';
  const upload = await window.orcUploadAttachment(file, file.type || 'application/octet-stream', name, signal);
  try {
    const cover = await thumbnail(file, upload.type);
    return await save({ name, reference: upload.reference, cover });
  } finally {
    // The library keeps its own copy, outside the composer's staging area.
    fetch(upload.url, { method: 'DELETE' }).catch(() => {});
  }
}

export function pastedFiles(source) {
  if (source.files.length) return [...source.files];
  return [...source.items || []].filter(item => item.kind === 'file').map(item => item.getAsFile()).filter(Boolean);
}

export function bindCapture(view, signal, take) {
  const picker = view.querySelector('[type=file]');
  picker.addEventListener('change', () => {
    if (picker.files.length) take([...picker.files]);
    picker.value = '';
  });
  function receive(event) {
    if (view.hidden || event.defaultPrevented || shortcutTypingTarget(event) || document.querySelector('dialog[open], orc-dialog[open]')) return;
    const drop = event.dataTransfer;
    if (drop && (!view.contains(event.target) || view.dataset.moving)) return;
    const source = drop || event.clipboardData;
    if (!source) return;
    const files = pastedFiles(source);
    const text = source.getData('text/plain') || source.getData('text/uri-list').split(/\r?\n/).filter(line => !line.startsWith('#')).join('\n');
    if (!files.length && !text.trim()) return;
    event.preventDefault();
    delete view.dataset.dropping;
    take(files.length ? files : [text]);
  }
  // Capture before Orc's document-level ZIP installer, only over this page.
  window.addEventListener('drop', receive, { capture: true, signal });
  window.addEventListener('paste', receive, { capture: true, signal });
  view.addEventListener('dragover', event => {
    if (view.dataset.moving || shortcutTypingTarget(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    view.dataset.dropping = 'yes';
  });
  view.addEventListener('dragleave', event => {
    if (!view.contains(event.relatedTarget)) delete view.dataset.dropping;
  });
  view.addEventListener('drop', () => { delete view.dataset.dropping; });
}
