#!/usr/bin/env node
// Bundles and minifies Orc UI's core CSS and ES modules into ui/dist/.
// Run through `pnpm run build:ui` (or `node ui/build.mjs`).

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = realpathSync(path.dirname(fileURLToPath(import.meta.url)));
const root = path.dirname(here);
const jsDir = path.join(here, 'js');

// Older installs and runs already know this merge command. No compiler is
// needed to retire their tracked output and combine the reviewed inventories.
if (process.argv.includes('--sync-public-files')) {
  syncPublicFilesInventory();
  process.exit(0);
}

function loadEsbuild() {
  // Releases build in a clean export/archive. Only the compiler comes from
  // the development checkout, never the files being bundled.
  const tools = process.argv[2] === '--tools' ? path.resolve(process.argv[3]) : root;
  const require = createRequire(path.join(tools, 'package.json'));
  try {
    return require('esbuild');
  } catch {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: tools,
      encoding: 'utf8',
      env: cleanGitEnv(),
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

// Everything the page is built from, and the files beside it that it could be.
function sourcesDigest() {
  const hash = createHash('sha256').update(`${process.version} ${esbuild.version}`);
  const files = readdirSync(here, { recursive: true }).map(file => file.split(path.sep).join('/'))
    .filter(file => /\.(?:m?js|css|html|json)$/.test(file) && !/^(?:dist|\.dist-[^/]*)\//.test(file));
  for (const file of files.sort()) hash.update(`\0${file}\0${sha256Hex(readFileSync(path.join(here, file)))}`);
  return hash.digest('hex');
}

const filesAndSizes = dir => readdirSync(dir).map(file => `${file} ${statSync(path.join(dir, file)).size}`);

// bin/test asks before every run, and most runs find the page the last one built.
// Leaving a branch that tracks ui/dist can have taken some of its files away.
const sources = process.argv.includes('--if-changed') && sourcesDigest();
const builtFrom = path.join(here, 'dist', '.built-from');
if (sources && existsSync(builtFrom)) {
  const [from, ...files] = readFileSync(builtFrom, 'utf8').split('\n');
  const left = new Set(filesAndSizes(path.dirname(builtFrom)));
  if (from === sources && files.every(file => left.has(file))) {
    console.log('ui/dist is up to date');
    process.exit(0);
  }
}

// Keep the previous page intact through every compiler pass and check.
const distDir = mkdtempSync(path.join(here, '.dist-'));
process.on('exit', () => rmSync(distDir, { recursive: true, force: true }));

// 1. Bundle the core CSS files referenced by ui/index.html in exact cascade order,
// and emit hashed minified files for secondary screens/panels loaded on demand.
const LAZY_CSS = new Set([
  '/settings.css',
  '/control.css',
  '/image-markup.css',
  '/calipers.css',
  '/pair-viewer.css',
  '/figma.css',
  '/design-tab.css',
  '/ready-page.css',
  '/run-gallery.css',
  '/diff-panel.css',
  '/answer-mode.css',
  '/plan-page.css',
  '/home-prompt.css',
  '/home-action-editor.css',
  '/mobile-assistant.css',
  '/model-upgrades.css',
  '/chat-pr-merge.css',
  '/chat-side.css',
  '/chat-deploy-dialogs.css',
  '/chat-offers.css',
  '/run-banner.css',
  '/opened-runs.css',
  '/laid-out-notice.css',
  '/connect-pairing.css',
  '/factory.css',
  '/skills.css',
  '/dev-servers.css',
  '/orchestrate.css',
  '/mcp-tab.css',
  '/qa-tab.css',
  '/qa-window.css',
  '/qa-director.css',
  '/qa-inspector.css',
  '/qa-page.css',
  '/activity.css',
  '/waterfall.css',
  '/run-terminal.css',
  '/design-step.css',
  '/markdown-editor.css',
  '/files-browser.css',
  '/animations-gallery.css',
  '/theme-creator.css',
  '/theme-page.css',
  '/command-palette.css',
  '/provider-usage.css',
  '/welcome.css',
  '/world.css',
  '/plugin-threads.css',
  '/sidebar-batches.css',
  '/search-filter-picker.css',
  '/project-order.css',
  '/notification-inbox.css',
  '/run-prompts.css',
  '/feedback-point.css',
  '/runback.css',
  '/evals-panel.css',
  '/evals-site.css',
  '/rail-about.css',
  '/loading-scenes.css',
]);

const indexHtml = readFileSync(path.join(here, 'index.html'), 'utf8');
const headHtml = indexHtml.split('</head>', 1)[0];
const cssSources = [...headHtml.matchAll(/<link rel="stylesheet" href="(\/[\w-]+\.css)">/g)].map(m => m[1]);
if (cssSources.length < 30) {
  throw new Error(`Expected >=30 core stylesheets in ui/index.html, found ${cssSources.length}`);
}
const coreCssSources = cssSources.filter(url => !LAZY_CSS.has(url));
const lazyCssSources = cssSources.filter(url => LAZY_CSS.has(url));
if (lazyCssSources.length !== LAZY_CSS.size) {
  throw new Error(`Expected ${LAZY_CSS.size} lazy stylesheets in ui/index.html, found ${lazyCssSources.length}`);
}

const cssResult = await esbuild.build({
  absWorkingDir: root,
  stdin: {
    contents: coreCssSources.map(url => `@import ".${url}";`).join('\n'),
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

const lazyCss = {};
for (const url of lazyCssSources) {
  const result = await esbuild.build({
    absWorkingDir: root,
    entryPoints: [path.join(here, url.slice(1))],
    bundle: true,
    minify: true,
    external: ['/fonts/*'],
    write: false,
    logLevel: 'silent',
  });
  if (result.errors.length || !result.outputFiles?.[0]) {
    throw new Error(`Lazy CSS build failed for ${url}: ${result.errors.map(e => e.text).join('; ')}`);
  }
  const bytes = result.outputFiles[0].contents;
  const hash = sha256Hex(bytes).slice(0, 8).toUpperCase();
  const stem = path.posix.basename(url, '.css');
  const outName = `${stem}-${hash}.css`;
  writeFileSync(path.join(distDir, outName), bytes);
  lazyCss[url] = `/dist/${outName}`;
}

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
  absWorkingDir: root,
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

const relOutputKey = rel => path.posix.join('ui', path.basename(distDir), rel);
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

const LAZY_VIEWS = [
  ['settings', 'ui/js/settings-page.js', /^settings-page-[A-Z0-9]+\.js$/],
  ['diff', 'ui/js/diff.js', /^diff-[A-Z0-9]+\.js$/],
  ['terminal', 'ui/js/terminal.js', /^terminal-[A-Z0-9]+\.js$/],
  ['palette', 'ui/js/palette.js', /^palette-[A-Z0-9]+\.js$/],
  ['scenes', 'ui/js/scenes.js', /^scenes-[A-Z0-9]+\.js$/],
  ['activity-page', 'ui/js/activity-page.js', /^activity-page-[A-Z0-9]+\.js$/],
];

const lazyEntrySet = new Set(LAZY_VIEWS.map(([, inputPath]) => inputPath));
// clip-player.js is a stateful singleton shared across lazy chunks and imported
// dynamically via /js/clip-player.js, and plan-builds.js is imported via
// /js/plan-builds.js by plugins (feedback-recording), so emit both as named
// lazy entries in manifest.bridge without pulling them into main.js.
lazyEntrySet.add('ui/js/clip-player.js');
// Calendar's Day imports waiting-runs.js the same way.
for (const rel of ['ui/js/plan-builds.js', 'ui/js/waiting-runs.js']) {
  if (existsSync(path.join(root, rel))) lazyEntrySet.add(rel);
}
for (const output of Object.values(pass1.metafile.outputs)) {
  for (const imp of output.imports || []) {
    if (imp.kind !== 'dynamic-import' || imp.external) continue;
    const target = pass1.metafile.outputs[imp.path];
    if (target?.entryPoint?.startsWith('ui/js/')) {
      lazyEntrySet.add(target.entryPoint);
    }
  }
}
const lazyEntryRels = [...lazyEntrySet].sort();
// A module in main.js that is also a lazy entry runs twice, and plugins get the
// second copy, whose state the page never sees.
const loadedTwice = lazyEntryRels.filter(rel => coreModules.includes(rel));
if (loadedTwice.length) {
  throw new Error(`Import ${loadedTwice.join(', ')} statically or through panel-navigation.js: main.js already holds it`);
}

// Build compact aliased re-exports on ui/dist/main.js for core-bundled modules
// so import('/js/<mod>.js') via the shell's importmap shares the exact live ES module
// bindings without ever pulling lazy chunks into main.js.
let aliasCounter = 0;
const bridgeSpecs = [];
const bridgeExports = [];
const coreBridgeByRel = new Map();
for (const relInput of coreModules) {
  const name = path.basename(relInput);
  const exportsList = collectExports(readFileSync(path.join(root, relInput), 'utf8'));
  if (!exportsList.length) {
    bridgeSpecs.push({ url: `/js/${name}`, from: '/dist/main.js', exports: {} });
    coreBridgeByRel.set(relInput, {});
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
  coreBridgeByRel.set(relInput, map);
}

const toPosixRel = absPath => path.posix.relative(
  root.split(path.sep).join(path.posix.sep),
  absPath.split(path.sep).join(path.posix.sep),
);

const coreBridgeRedirect = (rel, importer) => {
  const hasExports = Object.keys(coreBridgeByRel.get(rel) || {}).length > 0;
  const importerRel = importer
    ? (path.isAbsolute(importer) ? toPosixRel(importer) : importer)
    : '';
  return {
    path: `${rel}?from=${importerRel}`,
    namespace: 'orc-core-bridge',
    pluginData: { rel },
    sideEffects: !hasExports,
  };
};

const coreRedirectPlugin = {
  name: 'orc-ui-core-redirect',
  setup(build) {
    build.onResolve({ filter: /^\/dist\/main\.js$/ }, args => ({
      path: args.path,
      external: true,
    }));
    build.onResolve({ filter: /^\/js\/[^/]+\.js$/ }, args => {
      const rel = `ui${args.path}`;
      if (coreBridgeByRel.has(rel)) {
        return coreBridgeRedirect(rel, args.importer);
      }
      return null;
    });
    build.onResolve({ filter: /^\.\.?\// }, args => {
      if (args.namespace === 'orc-core-bridge' || !args.resolveDir) return null;
      const rel = toPosixRel(path.resolve(args.resolveDir, args.path));
      if (coreBridgeByRel.has(rel)) {
        return coreBridgeRedirect(rel, args.importer);
      }
      return null;
    });
    build.onLoad({ filter: /.*/, namespace: 'orc-core-bridge' }, args => {
      const rel = args.pluginData?.rel || args.path.split('?', 1)[0];
      const exportsMap = coreBridgeByRel.get(rel) || {};
      const entries = Object.entries(exportsMap);
      const contents = entries.length
        ? `export { ${entries.map(([sym, alias]) => `${alias} as ${sym}`).join(', ')} } from '/dist/main.js';`
        : `import '/dist/main.js';`;
      return { contents, loader: 'js' };
    });
  },
};

const lazyEntryPoints = Object.fromEntries(
  lazyEntryRels.map(rel => [path.posix.basename(rel, '.js'), path.join(root, rel)]),
);
const passLazy = await esbuild.build({
  absWorkingDir: root,
  entryPoints: lazyEntryPoints,
  bundle: true,
  format: 'esm',
  minify: true,
  splitting: true,
  write: true,
  metafile: true,
  outdir: distDir,
  entryNames: '[name]-[hash]',
  chunkNames: 'chunk-[hash]',
  plugins: [coreRedirectPlugin, externalsPlugin],
  logLevel: 'silent',
});

const lazyOutputByRel = new Map();
for (const [outRel, meta] of Object.entries(passLazy.metafile.outputs)) {
  if (meta.entryPoint && lazyEntrySet.has(meta.entryPoint)) {
    lazyOutputByRel.set(meta.entryPoint, path.posix.basename(outRel));
  }
}
for (const rel of lazyEntryRels) {
  if (!lazyOutputByRel.has(rel)) {
    throw new Error(`Lazy build did not emit output for ${rel}`);
  }
}

const virtualEntryPlugin = {
  name: 'orc-ui-virtual-entry',
  setup(build) {
    build.onResolve({ filter: /^orc-virtual-main$/ }, () => ({
      path: 'ui/js/main.js',
      namespace: 'orc-main-entry',
    }));
    build.onLoad({ filter: /.*/, namespace: 'orc-main-entry' }, () => ({
      contents: `import './main.js';\n${bridgeExports.join('\n')}\n`,
      resolveDir: jsDir,
      loader: 'js',
    }));
  },
};

const lazyRedirectPlugin = {
  name: 'orc-ui-lazy-redirect',
  setup(build) {
    build.onResolve({ filter: /^\.\.?\// }, args => {
      if (args.kind !== 'dynamic-import' || !args.resolveDir) return null;
      const rel = toPosixRel(path.resolve(args.resolveDir, args.path));
      const emitted = lazyOutputByRel.get(rel);
      if (emitted) return { path: `./${emitted}`, external: true };
      return null;
    });
  },
};

const pass2 = await esbuild.build({
  absWorkingDir: root,
  entryPoints: { main: 'orc-virtual-main' },
  bundle: true,
  format: 'esm',
  minify: true,
  splitting: false,
  write: true,
  metafile: true,
  outdir: distDir,
  entryNames: '[name]',
  plugins: [virtualEntryPlugin, lazyRedirectPlugin, externalsPlugin],
  logLevel: 'silent',
});

const mainOut2 = pass2.metafile.outputs[mainKey];
if (!mainOut2) throw new Error('Pass 2 did not emit ui/dist/main.js');
if ((mainOut2.imports || []).some(imp => imp.kind === 'import-statement' && !imp.external)) {
  throw new Error('ui/dist/main.js must be a single self-contained boot bundle');
}
const boot2 = collectStaticInputs(pass2.metafile, mainKey);
const bootInputs2 = new Set(boot2.inputs);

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
for (const outRel of Object.keys(passLazy.metafile.outputs).sort()) {
  const fileName = path.posix.basename(outRel);
  if (fileName === 'main.js' || !fileName.endsWith('.js')) continue;
  const meta = passLazy.metafile.outputs[outRel];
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
for (const [rel, fileName] of lazyOutputByRel.entries()) {
  const jsKey = `/${rel.slice('ui/'.length)}`;
  if (!bridge[jsKey]) bridge[jsKey] = { direct: `/dist/${fileName}` };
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

// On a computer switch the badge is part of the first paint. If it loads
// lazily, its entry can be just a re-export, so preload its imports too.
const linkEntry = lazyOutputByRel.get('ui/js/link.js');
const linkModules = linkEntry ? [...collectStaticInputs(passLazy.metafile, relOutputKey(linkEntry)).visitedOutputs]
  .map(output => `/dist/${path.posix.basename(output)}`) : [];

const manifest = {
  version: versionHash.digest('hex').slice(0, 12),
  css: '/dist/core.css',
  js: '/dist/main.js',
  linkModules,
  cssSources,
  lazyCss,
  vendorVersions: {
    '/vendor/orc-ds.min.js': dsHash,
  },
  chunks,
  bridge,
};

writeFileSync(path.join(distDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
if (sources) writeFileSync(path.join(distDir, '.built-from'), [sources, ...filesAndSizes(distDir)].join('\n'));

const mainJsSize = readFileSync(path.join(distDir, 'main.js')).length;
const target = path.join(here, 'dist');
try {
  renameSync(distDir, target);
} catch (error) {
  if (!['ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error;
  // Local rebuild: exchange directories in one operation, even if killed.
  // Node's rename can't replace a nonempty directory. Both supported kernels
  // offer an exchange; the exit handler now removes the old generation.
  execFileSync('python3', ['-c', `
import ctypes, os, sys
libc = ctypes.CDLL(None, use_errno=True)
src, dst = map(os.fsencode, sys.argv[1:])
if sys.platform == 'darwin':
    result = libc.renamex_np(src, dst, 2)  # RENAME_SWAP
else:
    result = libc.renameat2(-100, src, -100, dst, 2)  # AT_FDCWD, RENAME_EXCHANGE
if result:
    raise OSError(ctypes.get_errno(), os.strerror(ctypes.get_errno()))
`, distDir, target]);
}
console.log(`Built ui/dist (${emittedFiles.length} assets, core.css=${coreCssBytes.length}B, main.js=${mainJsSize}B, version=${manifest.version})`);
for (const [k, v] of Object.entries(chunks)) {
  console.log(`  chunk ${k}: ${v} (${readFileSync(path.join(here, v.slice(1))).length}B)`);
}

function cleanGitEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) delete env[key];
  }
  return env;
}

function gitText(args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    env: cleanGitEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function tryGitText(args) {
  try {
    return gitText(args);
  } catch {
    return null;
  }
}

function readPublicFilesLines(rev) {
  const raw = tryGitText(['show', `${rev}:distribution/public-files.txt`]);
  if (raw === null) return new Set();
  return new Set(raw.split(/\r?\n/).filter(Boolean));
}

// What Git is bringing into HEAD, and the commit both sides grew from. A merge
// brings in a branch; a rebase or cherry-pick brings in one commit's own
// change, and a revert takes one back.
function incomingSides() {
  const commit = rev => tryGitText(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`])?.trim() || '';
  const merging = commit('MERGE_HEAD');
  if (merging) return { theirs: merging, base: tryGitText(['merge-base', 'HEAD', merging])?.trim() || '' };
  // Git leaves REBASE_HEAD behind when a rebase ends, but not its folder.
  const rebasing = ['rebase-merge', 'rebase-apply'].some(name => {
    const folder = tryGitText(['rev-parse', '--git-path', name])?.trim();
    return folder && existsSync(path.resolve(root, folder));
  });
  const picked = (rebasing && commit('REBASE_HEAD')) || commit('CHERRY_PICK_HEAD');
  if (picked) return { theirs: picked, base: commit(`${picked}^`) };
  const reverted = commit('REVERT_HEAD');
  return reverted ? { theirs: commit(`${reverted}^`), base: reverted } : null;
}

function syncPublicFilesInventory() {
  const inventoryPath = path.join(root, 'distribution', 'public-files.txt');
  if (!existsSync(inventoryPath)) return;

  const conflictMarker = /^(?:<{7}|\|{7}|={7}|>{7})(?: |$)/;
  const before = readFileSync(inventoryPath, 'utf8').split(/\r?\n/)
    .filter(line => line && !conflictMarker.test(line));
  const sides = incomingSides();
  const kept = new Set();

  if (sides) {
    const base = sides.base ? readPublicFilesLines(sides.base) : new Set();
    const ours = readPublicFilesLines('HEAD');
    const theirs = readPublicFilesLines(sides.theirs);
    for (const entry of new Set([...base, ...ours, ...theirs])) {
      if (entry.startsWith('ui/dist/')) continue;
      if (base.has(entry) && (!ours.has(entry) || !theirs.has(entry))) continue;
      kept.add(entry);
    }
  } else {
    for (const entry of before) {
      if (!entry.startsWith('ui/dist/')) kept.add(entry);
    }
  }

  // Include cleanly added hashes, not just paths Git reported as conflicts.
  if (sides) gitText(['rm', '-rqf', '--ignore-unmatch', '--', 'ui/dist']);
  const sorted = [...kept].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  writeFileSync(inventoryPath, `${sorted.join('\n')}\n`);
}
