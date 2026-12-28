// Only the two original pictures and their captions leave the viewer.
import { downloadFile } from './core.js';
import { downloadBlob, encodeFrames, shareFile } from './media-export.js';
import { sideLabels } from './picture-pairs.js';

async function load(src) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  try { await image.decode(); }
  catch { throw new Error('Orc needs both pictures to make a comparison. Check that each one loads.'); }
  return image;
}

// Keep one scale, including for pictures of different sizes. Bound the whole
// canvas so a pair of Retina screenshots also fits on a phone.
async function drawPair(screen, video) {
  const images = await Promise.all([load(screen.before), load(screen.after)]);
  const labels = sideLabels(screen);
  const width = Math.max(...images.map(img => img.naturalWidth));
  const height = Math.max(...images.map(img => img.naturalHeight));
  const stack = !video && width > height * 1.5;
  const beside = !video && !stack;
  const longest = Math.max(beside ? images[0].naturalWidth + images[1].naturalWidth : width,
    stack ? images[0].naturalHeight + images[1].naturalHeight : height);
  const scale = Math.min(1, (video ? 1160 : 3600) / longest);
  const font = Math.min(36, Math.max(16, Math.round(longest * scale / 50)));
  const gap = font, caption = Math.round(font * 1.6);
  const [a, b] = images.map((image, i) => ({
    image, label: labels[i], w: Math.max(1, Math.round(image.naturalWidth * scale)), h: Math.max(1, Math.round(image.naturalHeight * scale)),
  }));
  const column = picture => Math.max(picture.w, font * 5);
  const canvas = document.createElement('canvas');
  const even = n => n + n % 2;
  canvas.width = even(2 * gap + (beside ? column(a) + gap + column(b) : Math.max(column(a), column(b))));
  canvas.height = even(2 * gap + caption + (stack ? a.h + gap + caption + b.h : Math.max(a.h, b.h)));
  const ctx = canvas.getContext('2d', { alpha: false });
  const theme = getComputedStyle(document.body);
  ctx.font = `600 ${font}px ${theme.fontFamily}`;
  ctx.textBaseline = 'top';
  ctx.imageSmoothingQuality = 'high';
  function clear() {
    ctx.fillStyle = theme.getPropertyValue('--bg');
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  function draw({ label, image, w, h }, x, y) {
    ctx.fillStyle = theme.getPropertyValue('--heading');
    ctx.fillText(label, x, y);
    ctx.drawImage(image, x, y + caption, w, h);
  }
  function side(after) {
    clear();
    draw(after ? b : a, gap, gap);
  }
  side(false);
  if (!video) draw(b, beside ? column(a) + 2 * gap : gap, stack ? a.h + caption + 2 * gap : gap);
  return { canvas, side };
}

// Orc's MP4 encoder accepts up to 512 KiB per frame.
function videoFrame(canvas) {
  for (const quality of [.95, .8, .6, .4]) {
    const jpeg = canvas.toDataURL('image/jpeg', quality);
    if (jpeg.length < 512 * 1024 * 4 / 3) return jpeg;
  }
  throw new Error('These pictures are too large for video. Download the PNG instead.');
}

export async function pairPng(screen) {
  const { canvas } = await drawPair(screen, false);
  const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('Could not make a PNG from these pictures.');
  return png;
}

// On a Mac without ffmpeg, WebKit can still make the movie from the canvas.
// Recording this stream never asks for screen, camera or microphone access.
async function recordCanvas(canvas, side) {
  const stream = canvas.captureStream(10);
  let timer;
  try {
    const recorder = new MediaRecorder(stream, { mimeType: 'video/mp4' });
    const chunks = [];
    const movie = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => reject(new Error('Recording failed. Download the PNG instead.'));
      recorder.onstop = () => chunks.length ? resolve(new Blob(chunks, { type: 'video/mp4' }))
        : reject(new Error('Recording produced no frames. Download the PNG instead.'));
    });
    recorder.start();
    side(false);
    const start = performance.now();
    timer = setInterval(() => {
      const elapsed = performance.now() - start;
      if (elapsed < 4000) side(elapsed >= 2000);
      else if (recorder.state === 'recording') recorder.stop();
    }, 100);
    return await movie;
  } finally {
    clearInterval(timer);
    stream.getTracks().forEach(track => track.stop());
  }
}

async function pairVideo(screen, title, copy) {
  const { canvas, side } = await drawPair(screen, true);
  const before = videoFrame(canvas);
  side(true);
  const after = videoFrame(canvas);
  // Two seconds per side with a cut in place, like the viewer's Space key.
  const shot = { fps: 1, frames: [before, before, after, after] };
  try {
    return await encodeFrames(title, 'mp4', copy ? 'copy' : 'link', shot);
  } catch (error) {
    if (error.status !== 503 || !canvas.captureStream || !window.MediaRecorder?.isTypeSupported('video/mp4')) throw error;
    if (copy) throw new Error('Copying a video needs ffmpeg. Choose Download MP4 instead.');
    return { blob: await recordCanvas(canvas, side) };
  }
}

export async function exportPair(screen, action, note) {
  const title = sideLabels(screen).join('-').toLowerCase();
  const video = action.endsWith('mp4');
  const name = title + (video ? '.mp4' : '.png');
  const share = action.startsWith('share-');
  let blob;
  if (video) {
    const result = await pairVideo(screen, title, action === 'copy-mp4');
    if (result.copied) return note.update({ tone: 'success', title: 'Copied video' });
    if (result.url && !share) {
      downloadFile(result.url, name);
      return note.dismiss();
    }
    blob = result.blob;
    if (result.url) {
      const response = await fetch(result.url);
      if (!response.ok) throw new Error('Could not load the exported video.');
      blob = await response.blob();
    }
    if (!blob) throw new Error('Orc did not return a video.');
  } else blob = await pairPng(screen);
  if (!share) {
    downloadBlob(blob, name);
    return note.dismiss();
  }
  const file = new File([blob], name, { type: video ? 'video/mp4' : 'image/png' });
  // Encoding can outlast the click that allows the system share sheet to open.
  if (navigator.userActivation?.isActive === false) {
    note.update({ title: 'Ready to share', description: name, tone: 'info', duration: Infinity,
      actions: [{ label: 'Share…', onClick: () => shareFile(file) }] });
  } else {
    note.dismiss();
    await shareFile(file);
  }
}
