// Measures the elements a Figma frame's layers were matched to, in the built
// page, for `orc-figma check`. Opens the page at the frame's width in
// Chromium, reads each element's box in CSS pixels, and pictures the frame's
// own element. With --boxes it also lists every visible element inside that one,
// for measuring between any two in the Design tab. It compares nothing:
// orc-figma does that with Figma's numbers.
//
//   node measure.cjs --url <page> --map <map.json> --out <measured.json>
//                    --viewport <width>x<height> [--shot <built.png>] [--boxes <boxes.json>]
//                    [--wait-for <css>] [--storage-state <playwright state>]
//
// The map is {"root": "<layer id>", "layers": {"<layer id>": "<css selector>"}}.
// The output is {"<layer id>": {x, y, width, height} or null}. The boxes are
// {"elements": [{x, y, width, height, tag, text, selector, layer}]}, from the
// root's corner, each after the one it sits in; `layer` names a mapped one.
'use strict';

const fs = require('fs');

const BOXES_MAX = 1500;

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error(`unexpected argument ${argv[i]}`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  for (const key of ['url', 'map', 'out', 'viewport']) if (!out[key]) throw new Error(`--${key} is required`);
  return out;
}

// Runs in the page. Breadth first, so a page with too many elements loses its
// deepest ones and never a whole part of the screen.
function visibleBoxes({ layers, root, max }) {
  const top = document.querySelector(layers[root]);
  const origin = top.getBoundingClientRect();
  const mapped = new Map();
  for (const [id, selector] of Object.entries(layers)) {
    let element = null;
    try { element = document.querySelector(selector); } catch { element = null; }
    if (element && !mapped.has(element)) mapped.set(element, id);
  }
  const px = value => Math.round(value * 10) / 10;
  const path = element => {
    const parts = [];
    for (let at = element; at && at !== top; at = at.parentElement) {
      const same = [...at.parentElement.children].filter(child => child.localName === at.localName);
      parts.unshift(at.localName + (same.length > 1 ? `:nth-of-type(${same.indexOf(at) + 1})` : ''));
    }
    return [layers[root], ...parts].join(' > ');
  };
  const found = [];
  const queue = [top];
  while (queue.length && found.length < max) {
    const element = queue.shift();
    const style = getComputedStyle(element);
    if (style.display === 'none') continue;
    if (element.localName !== 'svg') queue.push(...element.children);
    const box = element.getBoundingClientRect();
    if (style.visibility === 'hidden' || Number(style.opacity) === 0 || box.width < 1 || box.height < 1) continue;
    const text = element.children.length ? '' : (element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    found.push({ x: px(box.left - origin.left), y: px(box.top - origin.top), width: px(box.width), height: px(box.height),
      tag: element.localName, text, selector: mapped.has(element) ? layers[mapped.get(element)] : path(element),
      ...(mapped.has(element) && { layer: mapped.get(element) }) });
  }
  return found;
}

async function main() {
  const options = args(process.argv.slice(2));
  const map = JSON.parse(fs.readFileSync(options.map, 'utf8'));
  const [width, height] = options.viewport.split('x').map(Number);
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2,
      ...(options['storage-state'] && { storageState: options['storage-state'] }) });
    await page.goto(options.url, { waitUntil: 'load', timeout: 30000 });
    if (options['wait-for']) await page.waitForSelector(options['wait-for'], { timeout: 15000 });
    await page.evaluate(() => document.fonts?.ready);
    await page.waitForTimeout(300);
    const measured = await page.evaluate(layers => {
      const out = {};
      for (const [id, selector] of Object.entries(layers)) {
        let element = null;
        try { element = document.querySelector(selector); } catch { element = null; }
        if (!element) { out[id] = null; continue; }
        const box = element.getBoundingClientRect();
        out[id] = { x: box.left + scrollX, y: box.top + scrollY, width: box.width, height: box.height };
      }
      return out;
    }, map.layers || {});
    fs.writeFileSync(options.out, `${JSON.stringify(measured, null, 2)}\n`);
    const rootSelector = map.layers?.[map.root];
    if (options.boxes && rootSelector && measured[map.root]) {
      const elements = await page.evaluate(visibleBoxes, { layers: map.layers, root: map.root, max: BOXES_MAX });
      fs.writeFileSync(options.boxes, `${JSON.stringify({ elements })}\n`);
    }
    if (options.shot && rootSelector && measured[map.root]) {
      await page.locator(rootSelector).first().screenshot({ path: options.shot, animations: 'disabled' });
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  process.stderr.write(`measure: ${error.message}\n`);
  process.exit(1);
});
