// Pictures a page a candidate built from a design, and says how closely it
// matches the design's picture.
//
//   node look.cjs --root <candidate's folder> --page <web/order.html in it>
//                 --design <order.png> --words <the design's own page>
//                 --out <folder>
//   node look.cjs --draw <the design's own page> --design <order.png to write>
//
// Writes built.png and difference.png to the folder and prints
// {"match", "detail", "layout", "words": {"right", "of", "missing"}}. `match`
// is 0 to 100, half detail and half layout. Both pictures are cut into
// windows, once at full size for the detail and once at a quarter for the
// layout. A window counts by how much it shows, and scores
// by its colour times how well its shapes line up, give or take two pixels.
// Empty background counts for nothing, so a blank page scores near 0.
'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const MEASURE = {
  scales: [1, 4],
  window: 8,
  slack: 2,        // pixels a window may be out of place, at its own scale
  colourWrong: 60, // of 441: how far apart two colours are when wrong altogether
  flat: 3,         // of 128: less spread of light than this is a plain fill
  busy: 12,        // and this much counts in full
  plainWeight: 0.15,
  marked: 0.5,     // windows scoring under this are red in the difference
};

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error(`unexpected argument ${argv[i]}`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  for (const key of out.draw ? ['design'] : ['root', 'page', 'design', 'words', 'out']) {
    if (!out[key]) throw new Error(`--${key} is required`);
  }
  return out;
}

// Runs in a blank page. Returns the match, and the built picture with every
// window that differs marked in red.
async function compare({ design, built, measure }) {
  const load = source => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('a picture could not be read'));
    image.src = source;
  });
  const [target, made] = await Promise.all([load(design), load(built)]);
  const { width, height } = target;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const read = image => {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, width, height).data;
  };
  // Red, green, blue and light for each pixel, `scale` pixels averaged into one.
  const shrink = (data, scale) => {
    const [across, down] = [Math.floor(width / scale), Math.floor(height / scale)];
    const out = new Float32Array(across * down * 4);
    for (let y = 0; y < down; y += 1) {
      for (let x = 0; x < across; x += 1) {
        const to = (y * across + x) * 4;
        for (let j = 0; j < scale; j += 1) {
          for (let i = 0; i < scale; i += 1) {
            const from = ((y * scale + j) * width + x * scale + i) * 4;
            for (let channel = 0; channel < 3; channel += 1) out[to + channel] += data[from + channel] / (scale * scale);
          }
        }
        out[to + 3] = out[to] * 0.299 + out[to + 1] * 0.587 + out[to + 2] * 0.114;
      }
    }
    return { across, down, data: out };
  };
  const size = measure.window;
  const area = size * size;
  const look = (picture, left, top) => {
    const sums = [0, 0, 0, 0];
    let square = 0;
    for (let y = top; y < top + size; y += 1) {
      for (let x = left; x < left + size; x += 1) {
        const at = (y * picture.across + x) * 4;
        for (let channel = 0; channel < 4; channel += 1) sums[channel] += picture.data[at + channel];
        square += picture.data[at + 3] ** 2;
      }
    }
    const mean = sums.map(sum => sum / area);
    return { left, top, mean, spread: Math.sqrt(Math.max(0, square / area - mean[3] ** 2)) };
  };
  const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const shape = (a, one, b, other) => {
    if (one.spread < measure.flat || other.spread < measure.flat) {
      return Math.max(0, 1 - Math.abs(one.spread - other.spread) / measure.busy);
    }
    let shared = 0;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        shared += (a.data[((one.top + y) * a.across + one.left + x) * 4 + 3] - one.mean[3])
          * (b.data[((other.top + y) * b.across + other.left + x) * 4 + 3] - other.mean[3]);
      }
    }
    const alike = Math.max(0, shared / area / (one.spread * other.spread));
    return alike * (2 * one.spread * other.spread) / (one.spread ** 2 + other.spread ** 2);
  };
  const pictures = [read(target), read(made)];
  const wrong = [];
  const scored = measure.scales.map(scale => {
    const [a, b] = pictures.map(data => shrink(data, scale));
    const windows = [];
    for (let top = 0; top + size <= a.down; top += size) {
      for (let left = 0; left + size <= a.across; left += size) windows.push(look(a, left, top));
    }
    const tally = new Map();
    for (const { mean } of windows) {
      const key = mean.slice(0, 3).map(Math.round).join();
      tally.set(key, (tally.get(key) || 0) + 1);
    }
    const ground = [...tally].sort((x, y) => y[1] - x[1])[0][0].split(',').map(Number);
    const shows = item => apart(item.mean, ground) > 6 || item.spread > measure.flat;
    let [sum, weights] = [0, 0];
    for (const one of windows) {
      const here = look(b, one.left, one.top);
      if (!shows(one) && !shows(here)) continue;
      let best = 0;
      for (let y = -measure.slack; y <= measure.slack && best < 0.995; y += 1) {
        for (let x = -measure.slack; x <= measure.slack && best < 0.995; x += 1) {
          const [left, top] = [one.left + x, one.top + y];
          if (left < 0 || top < 0 || left + size > b.across || top + size > b.down) continue;
          const other = x || y ? look(b, left, top) : here;
          const colour = 1 - Math.min(1, apart(one.mean, other.mean) / measure.colourWrong);
          if (colour > best) best = Math.max(best, colour * shape(a, one, b, other));
        }
      }
      const detail = Math.min(1, Math.max(one.spread, here.spread) / measure.busy);
      const weight = measure.plainWeight + (1 - measure.plainWeight) * detail;
      sum += best * weight;
      weights += weight;
      if (scale === 1 && best < measure.marked) wrong.push(one);
    }
    return sum / Math.max(weights, 1);
  });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.globalAlpha = 0.45;
  context.drawImage(made, 0, 0);
  context.globalAlpha = 0.6;
  context.fillStyle = '#e5484d';
  for (const { left, top } of wrong) context.fillRect(left, top, size, size);
  const [detail, layout] = scored.map(value => Math.round(value * 100));
  return { match: Math.round((scored[0] + scored[1]) * 50), detail, layout, difference: canvas.toDataURL('image/png') };
}

const dataUrl = file => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
const plain = text => text.replace(/\s+/g, ' ').trim();

// A page is drawn from its own folder alone, with no script and no network.
async function open(browser, root, file, viewport) {
  const context = await browser.newContext({ viewport, javaScriptEnabled: false });
  const inside = pathToFileURL(`${root}${path.sep}`).href;
  await context.route('**/*', route => (route.request().url().startsWith(inside) ? route.continue() : route.abort()));
  const page = await context.newPage();
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 20000 });
  await page.evaluate(() => document.fonts?.ready.then(() => true));
  return page;
}

// Each separate piece of text a page shows.
const pieces = page => page.evaluate(() => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const found = [];
  while (walker.nextNode()) if (walker.currentNode.textContent.trim()) found.push(walker.currentNode.textContent);
  return found;
});

const sizeOf = file => {
  const head = fs.readFileSync(file).subarray(0, 24);
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
};

async function main() {
  const options = args(process.argv.slice(2));
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch();
  try {
    if (options.draw) {
      const file = path.resolve(options.draw);
      const page = await open(browser, path.dirname(path.dirname(file)), file, { width: 1280, height: 800 });
      await page.screenshot({ path: options.design });
      return;
    }
    const root = fs.realpathSync(options.root);
    const file = fs.realpathSync(path.join(root, options.page));
    if (!file.startsWith(root + path.sep)) throw new Error('the page is outside its folder');
    const viewport = sizeOf(options.design);
    const wordsFile = path.resolve(options.words);
    const wanted = [...new Set((await pieces(await open(browser, path.dirname(path.dirname(wordsFile)), wordsFile, viewport))).map(plain))];
    const page = await open(browser, root, file, viewport);
    const built = path.join(options.out, 'built.png');
    await page.screenshot({ path: built });
    const shown = plain((await pieces(page)).join(' ')).toLowerCase();
    const missing = wanted.filter(text => !shown.includes(text.toLowerCase()));
    const blank = await browser.newPage();
    const { difference, ...found } = await blank.evaluate(compare,
      { design: dataUrl(options.design), built: dataUrl(built), measure: MEASURE });
    fs.writeFileSync(path.join(options.out, 'difference.png'), Buffer.from(difference.split(',')[1], 'base64'));
    process.stdout.write(JSON.stringify({ ...found, words: { right: wanted.length - missing.length, of: wanted.length, missing } }));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  process.stderr.write(`look: ${error.message}\n`);
  process.exit(1);
});
