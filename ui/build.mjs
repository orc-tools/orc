#!/usr/bin/env node
// Bundles and minifies Orc UI's core CSS and ES modules into ui/dist/.
// Run through `pnpm run build:ui` (or `node ui/build.mjs`).

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const distDir = path.join(here, 'dist');
const jsDir = path.join(here, 'js');

function loadEsbuild() {
  try {
    return require('esbuild');
  } catch {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    const fallback = path.join(common, 'orc-lint', 'npm', 'node_modules', 'esbuild', 'lib', 'main.js');
    if (existsSync(fallback)) return require(fallback);
    throw new Error('Could not locate esbuild (install dependencies or run bin/orc-test-lint --install)');
  }
}

const esbuild = loadEsbuild();

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function collectExports(source) {
  const names = new Set();
  for (const m of source.matchAll(/^\s*export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([\w$]+)/gm)) {
    names.add(m[1]);
  }
  for (const m of source.matchAll(/^\s*export\s*\{([^}]+)\}(?:\s*from\s*['"][^'"]+['"])?\s*;?/gm)) {
    for (const raw of m[1].split(',')) {
      const item = raw.trim();
      if (!item) continue;
      const parts = item.split(/\s+as\s+/);
      names.add((parts[1] || parts[0]).trim());
    }
  }
  return [...names].sort();
}

// Clean previous build artifacts so stale hashed chunks do not accumulate.
mkdirSync(distDir, { recursive: true });
for (const name of readdirSync(distDir)) {
  if (name.endsWith('.js') || name.endsWith('.css') || name === 'manifest.json') {
    unlinkSync(path.join(distDir, name));
  }
}

// 1. Bundle the 31 core CSS files referenced by ui/index.html in exact cascade order.
const indexHtml = readFileSync(path.join(here, 'index.html'), 'utf8');
const headHtml = indexHtml.split('</head>', 1)[0];
const cssSources = [...headHtml.matchAll(/<link rel="stylesheet" href="(\/[\w-]+\.css)">/g)].map(m => m[1]);
if (cssSources.length < 30) {
  throw new Error(`Expected >=30 core stylesheets in ui/index.html, found ${cssSources.length}`);
}

const cssResult = await esbuild.build({
  stdin: {
    contents: cssSources.map(url => `@import ".${url}";`).join('\n'),
    resolveDir: here,
    loader: 'css',
  },
  bundle: true,
  minify: true,
  external: ['/fonts/*'],
  outfile: path.join(distDir, 'core.css'),
  logLevel: 'silent',
});
if (cssResult.errors.length) {
  throw new Error(`CSS bundle failed: ${cssResult.errors.map(e => e.text).join('; ')}`);
}
const coreCssBytes = readFileSync(path.join(distDir, 'core.css'));
if (!coreCssBytes.length) throw new Error('ui/dist/core.css is empty');

// 2. Bundle and code-split ui/js/main.js with lazy chunks for secondary views.
const dsBundlePath = path.join(here, 'vendor', 'orc-ds.min.js');
const dsHash = sha256Hex(readFileSync(dsBundlePath)).slice(0, 8);

const externalsPlugin = {
  name: 'orc-ui-externals',
  setup(build) {
    build.onResolve({ filter: /^(?:\.\.\/|\/)?vendor\// }, args => {
      const normalized = args.path.startsWith('../') ? '/' + args.path.slice(3) : args.path;
      if (normalized === '/vendor/orc-ds.min.js') {
        return { path: `/vendor/orc-ds.min.js?v=${dsHash}`, external: true };
      }
      return { path: normalized, external: true };
    });
    build.onResolve({ filter: /^\/(?:theme-kit|app-plugin-assets)\// }, args => ({
      path: args.path,
      external: true,
    }));
  },
};

const pass1 = await esbuild.build({
  entryPoints: { main: path.join(jsDir, 'main.js') },
  bundle: true,
  format: 'esm',
  minify: true,
  splitting: true,
  write: false,
  metafile: true,
  outdir: distDir,
  entryNames: '[name]',
  chunkNames: '[name]-[hash]',
  plugins: [externalsPlugin],
  logLevel: 'silent',
});

const relOutputKey = rel => path.posix.join('ui', 'dist', rel);
const mainKey = relOutputKey('main.js');
const mainOut1 = pass1.metafile.outputs[mainKey];
if (!mainOut1) throw new Error('Pass 1 did not emit ui/dist/main.js');

function collectStaticInputs(metafile, entryKey) {
  const visitedOutputs = new Set();
  const stack = [entryKey];
  while (stack.length) {
    const outKey = stack.pop();
    if (visitedOutputs.has(outKey)) continue;
    visitedOutputs.add(outKey);
    const output = metafile.outputs[outKey];
    if (!output) continue;
    for (const imp of output.imports || []) {
      if (imp.kind === 'import-statement' && !imp.external) stack.push(imp.path);
    }
  }
  const inputs = new Set();
  for (const outKey of visitedOutputs) {
    for (const inp of Object.keys(metafile.outputs[outKey]?.inputs || {})) {
      if (inp.startsWith('ui/js/') && inp !== 'ui/js/main.js') inputs.add(inp);
    }
  }
  return { visitedOutputs, inputs: [...inputs].sort() };
}

const boot1 = collectStaticInputs(pass1.metafile, mainKey);
const coreModules = boot1.inputs;

// Build compact aliased re-exports on ui/dist/main.js for core-bundled modules
// so import('/js/<mod>.js') via the shell's importmap shares the exact live ES module
// bindings without ever pulling lazy chunks into main.js.
let aliasCounter = 0;
const bridgeSpecs = [];
const bridgeExports = [];
for (const relInput of coreModules) {
  const name = path.basename(relInput);
  const exportsList = collectExports(readFileSync(path.join(root, relInput), 'utf8'));
  if (!exportsList.length) {
    bridgeSpecs.push({ url: `/js/${name}`, from: '/dist/main.js', exports: {} });
    continue;
  }
  const map = {};
  const pairs = [];
  for (const sym of exportsList) {
    const alias = `_${(aliasCounter++).toString(36)}`;
    map[sym] = alias;
    pairs.push(`${sym} as ${alias}`);
  }
  bridgeExports.push(`export { ${pairs.join(', ')} } from './${name}';`);
  bridgeSpecs.push({ url: `/js/${name}`, from: '/dist/main.js', exports: map });
}

const virtualEntryPlugin = {
  name: 'orc-ui-virtual-entry',
  setup(build) {
    build.onResolve({ filter: /^orc-virtual-main$/ }, () => ({
      path: path.join(jsDir, 'main.js'),
      namespace: 'orc-main-entry',
    }));
    build.onLoad({ filter: /.*/, namespace: 'orc-main-entry' }, () => ({
      contents: `import './main.js';\n${bridgeExports.join('\n')}\n`,
      resolveDir: jsDir,
      loader: 'js',
    }));
  },
};

const pass2 = await esbuild.build({
  entryPoints: { main: 'orc-virtual-main' },
  bundle: true,
  format: 'esm',
  minify: true,
  splitting: true,
  write: true,
  metafile: true,
  outdir: distDir,
  entryNames: '[name]',
  chunkNames: '[name]-[hash]',
  plugins: [virtualEntryPlugin, externalsPlugin],
  logLevel: 'silent',
});

const mainOut2 = pass2.metafile.outputs[mainKey];
if (!mainOut2) throw new Error('Pass 2 did not emit ui/dist/main.js');
const boot2 = collectStaticInputs(pass2.metafile, mainKey);
const bootInputs2 = new Set(boot2.inputs);

const LAZY_VIEWS = [
  ['settings', 'ui/js/settings-page.js', /^settings-page-[A-Z0-9]+\.js$/],
  ['diff', 'ui/js/diff.js', /^diff-[A-Z0-9]+\.js$/],
  ['terminal', 'ui/js/terminal.js', /^terminal-[A-Z0-9]+\.js$/],
  ['palette', 'ui/js/palette.js', /^palette-[A-Z0-9]+\.js$/],
  ['scenes', 'ui/js/scenes.js', /^scenes-[A-Z0-9]+\.js$/],
  ['activity-page', 'ui/js/activity-page.js', /^activity-page-[A-Z0-9]+\.js$/],
];

const emittedFiles = readdirSync(distDir).filter(n => n.endsWith('.js') || n.endsWith('.css')).sort();
const chunks = {};
for (const [viewName, inputPath, pattern] of LAZY_VIEWS) {
  if (bootInputs2.has(inputPath)) {
    throw new Error(`Lazy view ${inputPath} was pulled into boot bundle`);
  }
  const chunkFile = emittedFiles.find(name => pattern.test(name));
  if (!chunkFile) {
    throw new Error(`Missing lazy chunk matching ${pattern} for ${viewName}`);
  }
  chunks[viewName] = `/dist/${chunkFile}`;
}

// Map dynamic-importable modules (including lazy views and core-bundled modules)
// in the bridge table.
const bridge = {};
for (const entry of bridgeSpecs) {
  bridge[entry.url] = { from: entry.from, exports: entry.exports };
}
for (const outRel of Object.keys(pass2.metafile.outputs).sort()) {
  const fileName = path.posix.basename(outRel);
  if (fileName === 'main.js' || !fileName.endsWith('.js')) continue;
  const meta = pass2.metafile.outputs[outRel];
  const inputs = Object.keys(meta.inputs);
  for (const inp of inputs) {
    if (!inp.startsWith('ui/js/')) continue;
    const base = path.posix.basename(inp, '.js');
    if (fileName.startsWith(`${base}-`) && meta.exports.length) {
      bridge[`/js/${base}.js`] = { direct: `/dist/${fileName}` };
    }
  }
}
// settings.js shares state with settings-state.js (in main.js) and settings-page.js.
if (!bridge['/js/settings.js']) {
  bridge['/js/settings.js'] = { direct: chunks.settings };
}
for (const [key, url] of Object.entries(chunks)) {
  const jsKey = key === 'settings' ? '/js/settings-page.js' : `/js/${key}.js`;
  if (!bridge[jsKey]) bridge[jsKey] = { direct: url };
}

const versionHash = createHash('sha256');
for (const name of emittedFiles) {
  versionHash.update(name);
  versionHash.update(readFileSync(path.join(distDir, name)));
}

const manifest = {
  version: versionHash.digest('hex').slice(0, 12),
  css: '/dist/core.css',
  js: '/dist/main.js',
  cssSources,
  vendorVersions: {
    '/vendor/orc-ds.min.js': dsHash,
  },
  chunks,
  bridge,
};

writeFileSync(path.join(distDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

const mainJsSize = readFileSync(path.join(distDir, 'main.js')).length;
console.log(`Built ui/dist (${emittedFiles.length} assets, core.css=${coreCssBytes.length}B, main.js=${mainJsSize}B, version=${manifest.version})`);
for (const [k, v] of Object.entries(chunks)) {
  console.log(`  chunk ${k}: ${v} (${readFileSync(path.join(here, v.slice(1))).length}B)`);
}
