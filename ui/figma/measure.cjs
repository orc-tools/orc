// Measures the elements a Figma frame's layers were matched to, in the built
// page, for `orc-figma check`. Opens the page at the frame's width in
// Chromium, reads each element's box in CSS pixels, and pictures the frame's
// own element. With --boxes it also lists every visible element inside that one
// and how it looks, for the Design tab to match with Figma's layers. It compares
// nothing: orc-figma and the tab do that with Figma's numbers.
//
//   node measure.cjs --url <page> --map <map.json> --out <measured.json>
//                    --viewport <width>x<height> [--shot <built.png>] [--boxes <boxes.json>]
//                    [--wait-for <css>] [--storage-state <playwright state>]
//
// The map is {"root": "<layer id>", "layers": {"<layer id>": "<css selector>"}}.
// The output is {"<layer id>": {x, y, width, height} or null}. The boxes are
// {"elements": [{x, y, width, height, tag, text, selector, layer, in, name, look}]},
// from the root's corner, each after the one it sits `in`, which is that one's
// place in the list; `layer` names a mapped one and `look` is from lookOf(). The
// words in a box, such as a button's label, follow it as a `#text` of their own.
'use strict';

const fs = require('fs');
const path = require('path');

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

// What js/element-facts.js knows, put in the page with the function that uses it.
// As one expression, so a page that allows no inline script is still measured.
const FACTS = fs.readFileSync(path.join(__dirname, '../js/element-facts.js'), 'utf8').replace(/^export /gm, '');
const inPage = (page, use, given) => page.evaluate(`(() => { ${FACTS}\nreturn (${use})(${JSON.stringify(given)}); })()`);

/* global boxOf, drawnFont, lookOf, shortName, wordsBoxOf */
function mappedBoxes(layers) {
  const out = {};
  for (const [id, selector] of Object.entries(layers)) {
    let element = null;
    try { element = document.querySelector(selector); } catch { element = null; }
    if (!element) { out[id] = null; continue; }
    const box = boxOf(element);
    out[id] = { ...box, x: box.x + scrollX, y: box.y + scrollY };
  }
  return out;
}

// Breadth first, so a page with too many elements loses its deepest ones and
// never a whole part of the screen.
function visibleBoxes({ layers, root, max }) {
  const top = document.querySelector(layers[root]);
  const origin = top.getBoundingClientRect();
  const fonts = new Map();
  const fontOf = families => {
    if (!fonts.has(families)) fonts.set(families, drawnFont(families));
    return fonts.get(families);
  };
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
  const queue = [[top, -1]];
  while (queue.length && found.length < max) {
    const [element, around] = queue.shift();
    const style = getComputedStyle(element);
    if (style.display === 'none') continue;
    const box = boxOf(element);
    const seen = style.visibility !== 'hidden' && Number(style.opacity) !== 0 && box.width >= 1 && box.height >= 1;
    // One that draws nothing of its own can still hold what does.
    if (element.localName !== 'svg') queue.push(...Array.from(element.children, child => [child, seen ? found.length : around]));
    if (!seen) continue;
    const typed = /^(input|textarea)$/.test(element.localName) && (element.type !== 'password' && element.value || element.placeholder);
    const says = Array.from(element.childNodes).some(node => node.nodeType === 3 && node.textContent.trim());
    const text = (typed || (says && element.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const place = at => ({ x: px(at.x - origin.left), y: px(at.y - origin.top), width: px(at.width), height: px(at.height) });
    const selector = mapped.has(element) ? layers[mapped.get(element)] : path(element);
    const look = lookOf(element, fontOf), words = wordsBoxOf(element), number = found.length;
    found.push({ ...place(box), tag: element.localName, text, selector, in: around, name: shortName(element), look,
      ...(mapped.has(element) && { layer: mapped.get(element) }) });
    if (words) found.push({ ...place(words), tag: '#text', text, selector, in: number, name: shortName(element), look: { ...look, type: look.type || null } });
  }
  return found;
}

// Every element the page draws inside the map's root, as the Design tab reads them.
const elementsIn = (page, { layers, root }) => inPage(page, visibleBoxes, { layers, root, max: BOXES_MAX });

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
    const measured = await inPage(page, mappedBoxes, map.layers || {});
    fs.writeFileSync(options.out, `${JSON.stringify(measured, null, 2)}\n`);
    const rootSelector = map.layers?.[map.root];
    if (options.boxes && rootSelector && measured[map.root]) {
      const elements = await elementsIn(page, map);
      fs.writeFileSync(options.boxes, `${JSON.stringify({ elements })}\n`);
    }
    if (options.shot && rootSelector && measured[map.root]) {
      await page.locator(rootSelector).first().screenshot({ path: options.shot, animations: 'disabled' });
    }
  } finally {
    await browser.close();
  }
}

// The showcase's runs hold what this reads from their pages (docs/showcase/views-figma.js).
module.exports = { elementsIn };

if (require.main === module) {
  main().catch(error => {
    process.stderr.write(`measure: ${error.message}\n`);
    process.exit(1);
  });
}
