// Measures the elements a Figma frame's layers were matched to, in the built
// page, for `orc-figma check`. Opens the page at the frame's width in
// Chromium, reads each element's box in CSS pixels, and pictures the frame's
// own element. It compares nothing: orc-figma does that with Figma's numbers.
//
//   node measure.cjs --url <page> --map <map.json> --out <measured.json>
//                    --viewport <width>x<height> [--shot <built.png>] [--wait-for <css>]
//
// The map is {"root": "<layer id>", "layers": {"<layer id>": "<css selector>"}}.
// The output is {"<layer id>": {x, y, width, height} or null}.
'use strict';

const fs = require('fs');

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error(`unexpected argument ${argv[i]}`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  for (const key of ['url', 'map', 'out', 'viewport']) if (!out[key]) throw new Error(`--${key} is required`);
  return out;
}

async function main() {
  const options = args(process.argv.slice(2));
  const map = JSON.parse(fs.readFileSync(options.map, 'utf8'));
  const [width, height] = options.viewport.split('x').map(Number);
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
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
