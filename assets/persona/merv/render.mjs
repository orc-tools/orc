#!/usr/bin/env node
// Draws Merv's poses to assets/persona/merv/<pose>.webp:
//   node assets/persona/merv/render.mjs [--out <folder>] [pose …]
// Needs the repository's node_modules (three, esbuild, playwright) and cwebp.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// A worktree has no node_modules of its own; the main checkout's serve it.
const main = path.dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: here, encoding: 'utf8' }).trim());
const modules = path.join(main, 'node_modules');
const require = createRequire(path.join(main, 'package.json'));
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt < 0 ? here : path.resolve(args.splice(outAt, 2)[1]);
const poses = args.length ? args : ['idle', 'casting', 'asking', 'done'];
mkdirSync(out, { recursive: true });

const { outputFiles: [bundle] } = await esbuild.build({
  entryPoints: [path.join(here, 'scene.js')], bundle: true, format: 'iife', globalName: 'merv',
  write: false, nodePaths: [modules],
});
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', error => { throw error; });
  await page.setContent('<!doctype html>');
  await page.addScriptTag({ content: bundle.text });
  for (const pose of poses) {
    const data = await page.evaluate(name => window.merv?.draw(name, 960) ?? merv.draw(name, 960), pose);
    const png = path.join(out, `${pose}.png`);
    writeFileSync(png, Buffer.from(data.split(',')[1], 'base64'));
    execFileSync('cwebp', ['-quiet', '-q', '88', '-alpha_q', '95', '-resize', '480', '480', png, '-o', path.join(out, `${pose}.webp`)]);
    rmSync(png);
  }
} finally {
  await browser.close();
}
console.log(`Drew ${poses.join(', ')} in ${out}`);
