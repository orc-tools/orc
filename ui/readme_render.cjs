// One pinned tree per process. Only the PNG goes to stdout.
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { devNull } = require('node:os');
const path = require('node:path');

const MiB = 1024 * 1024;
const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const imageTypes = new Map([
  // For extensionless blobs let Chromium's image decoder inspect the
  // bytes in the same isolated image context. Invalid data falls back to alt.
  ['', 'application/octet-stream'],
  ['.ico', 'image/x-icon'], ['.jfif', 'image/jpeg'], ['.jpe', 'image/jpeg'],
  ['.pjpeg', 'image/jpeg'], ['.pjp', 'image/jpeg'],
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'], ['.webp', 'image/webp'], ['.avif', 'image/avif'],
  ['.svg', 'image/svg+xml'], ['.bmp', 'image/bmp'], ['.apng', 'image/apng'],
]);

function treeReader(repo, tree, objects) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  Object.assign(env, { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' });
  if (objects) env.GIT_OBJECT_DIRECTORY = objects;
  function git(args, maxBuffer = 16384) {
    return execFileSync('git', ['--literal-pathspecs', '-c', 'core.fsmonitor=false',
      '-c', 'core.hooksPath=' + devNull, ...args], {
      cwd: repo, env, maxBuffer, timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'],
    });
  }
  // A 40-digit SHA-1 could also be an abbreviated SHA-256. Require the
  // repository's full tree ID, excluding commits and tags that peel to it.
  if (git(['rev-parse', '--verify', tree + '^{tree}']).toString().trim() !== tree) {
    throw Error('Expected a full tree ID');
  }
  return (file, limit) => {
    // Check mode and size before reading. Never follow symlinks, run filters,
    // look up a moving ref, or open a path in the working copy.
    const entry = git(['ls-tree', '--full-tree', '-lz', tree, '--', file]).toString();
    const match = /^100(?:644|755) blob ([a-f0-9]+) +(\d+)\t([^\0]+)\0$/.exec(entry);
    if (!match || match[3] !== file || !oid.test(match[1]) || +match[2] > limit) return null;
    return git(['cat-file', 'blob', match[1]], limit);
  };
}

function imagePath(readme, src) {
  let name;
  try {
    name = decodeURIComponent(src.trim().split(/[?#]/, 1)[0].replace(/%(?![0-9a-f]{2})/ig, '%25'));
  } catch {
    return null;
  }
  if (!name || name.length > 4096 || /^(?:\/\/|[a-z][\w+.-]*:)|[\\\x00-\x1f]/i.test(name)) return null;
  const file = name.startsWith('/') ? path.posix.normalize(name.slice(1))
    : path.posix.join(path.posix.dirname(readme), name);
  return file.startsWith('../') ? null : file;
}

function imagesFor(read, readme, sources) {
  let remaining = 24 * MiB;
  const images = [];
  const index = new Map();
  const refs = sources.map(src => {
    const file = imagePath(readme, src);
    const type = file && imageTypes.get(path.posix.extname(file).toLowerCase());
    if (!type) return null;
    if (!index.has(file)) {
      if (index.size >= 128 || images.length >= 48) return null;
      index.set(file, null);
      if (!remaining) return null;
      let bytes;
      try {
        bytes = read(file, Math.min(remaining, 8 * MiB));
      } catch {
        return null; // A partial clone may lack the blob. Do not fetch it.
      }
      if (bytes?.length) {
        remaining -= bytes.length;
        index.set(file, images.length);
        images.push({ type, data: bytes.toString('base64') });
      }
    }
    return index.get(file);
  });
  return { images, refs };
}

// Runs in Chromium. The template stays inert until even the attributes
// allowed in Orc's interactive Markdown viewer have been narrowed for print.
function prepare(markdown) {
  const template = document.createElement('template');
  template.innerHTML = window.orcSafeHtml(window.marked.parse(markdown, { gfm: true }));
  const content = template.content;
  content.querySelectorAll('video, source, svg').forEach(node => node.remove());
  const elements = content.querySelectorAll('*');
  if (elements.length > 20000) throw Error('README too complex');
  const sources = [];
  for (const node of elements) {
    const image = node.tagName === 'IMG';
    if (image) {
      const src = node.getAttribute('src') || '';
      if (src.length > 4096 || !src || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(src.trim())) {
        node.replaceWith(node.alt);
        continue;
      }
      sources.push(src);
      // CSP blocks inline style application. Parse only the sanitizer's size
      // declarations on a detached element and keep bounded HTML dimensions.
      const style = document.createElement('span').style;
      style.cssText = node.getAttribute('style') || '';
      for (const dim of ['width', 'height']) {
        const value = style[dim] || node.getAttribute(dim) || '';
        const size = value.match(/^([1-9]\d{0,3})(px|%)?$/);
        if (size && size[2] === '%' && dim === 'width' && +size[1] <= 100) {
          node.setAttribute(dim, value);
        } else if (size && size[2] !== '%' && +size[1] <= 4096) {
          node.setAttribute(dim, size[1]);
        } else node.removeAttribute(dim);
      }
    }
    for (const attr of node.getAttributeNames()) {
      if (image && ['alt', 'width', 'height'].includes(attr)) continue;
      if (node.tagName === 'INPUT' && ['disabled', 'checked', 'type'].includes(attr)) continue;
      if (['open', 'start', 'align'].includes(attr)) continue;
      if (['colspan', 'rowspan'].includes(attr) && /^[1-9]\d?$/.test(node.getAttribute(attr))) continue;
      node.removeAttribute(attr);
    }
  }
  document.querySelector('article').append(content);
  return sources;
}

async function paint({ images, refs }) {
  const urls = images.map(({ type, data }) => {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type }));
  });
  let pixels = 48_000_000;
  const nodes = Array.from(document.images);
  for (const [i, node] of nodes.entries()) {
    const url = urls[refs[i]];
    if (!url) {
      node.replaceWith(node.alt);
      continue;
    }
    // Read the intrinsic size off-page before requesting a full decode.
    const probe = new Image();
    await new Promise(resolve => {
      probe.onload = probe.onerror = resolve;
      probe.src = url;
    });
    const { naturalWidth: w, naturalHeight: h } = probe;
    if (!w || !h || w > 8192 || h > 8192 || w * h > Math.min(pixels, 16_000_000)) {
      node.replaceWith(node.alt);
      continue;
    }
    pixels -= w * h;
    node.src = url;
    await node.decode().catch(() => node.replaceWith(node.alt));
  }
  document.querySelector('article').normalize();
  await document.fonts.ready;
  // A PNG has no horizontal scroll. Fit even very wide tables inside the page.
  for (const table of document.querySelectorAll('table')) {
    const parent = table.parentElement;
    const style = getComputedStyle(parent);
    const available = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (available > 0 && table.offsetWidth > available) {
      table.style.zoom = available / table.offsetWidth;
    }
  }
  return Math.ceil(document.querySelector('article').getBoundingClientRect().height);
}

async function render({ repo, objects, tree, path: file, width }) {
  if (!path.isAbsolute(repo) || typeof tree !== 'string' || !oid.test(tree) ||
      ![375, 1280].includes(width) || typeof file !== 'string' || file.length > 4096 ||
      /[\\\x00-\x1f]/.test(file) || file.split('/').some(part => !part || part === '.' || part === '..')) {
    throw Error('Invalid README request');
  }
  const read = treeReader(repo, tree, objects);
  const bytes = read(file, MiB / 2);
  if (!bytes || bytes.includes(0)) throw Error('README unavailable');
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch({
    chromiumSandbox: true,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  try {
    const page = await browser.newPage({ viewport: { width, height: 600 },
      offline: true, serviceWorkers: 'block', acceptDownloads: false });
    await page.route('**/*', route => route.abort());
    const local = file => readFileSync(path.join(__dirname, file), 'utf8');
    // DOMPurify needs JavaScript for its Trusted Types callbacks. Install the
    // stylesheet first, then block all page scripts and styles before parsing.
    const policy = "default-src 'none'; img-src blob:; base-uri 'none'; form-action 'none'";
    await page.setContent(`<!doctype html><style>${local('readme_render.css')}</style>
      <meta http-equiv="Content-Security-Policy" content="${policy}"><article></article>`);
    await page.evaluate(local('marked.min.js'));
    await page.evaluate(local('vendor/orc-safe-html.min.js'));
    const sources = await page.evaluate(prepare, bytes.toString('utf8'));
    const height = await page.evaluate(paint, imagesFor(read, file, sources));
    if (height < 1 || height > 30000) throw Error('README too tall');
    await page.setViewportSize({ width, height });
    return await page.screenshot({ type: 'png', animations: 'disabled' });
  } finally {
    await browser.close();
  }
}

async function main() {
  let input = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) {
    input += chunk;
    if (input.length > 32768) throw Error('Request too large');
  }
  process.stdout.write(await render(JSON.parse(input)));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
