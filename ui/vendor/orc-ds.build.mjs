import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const nodePaths = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);

// The shared package serves other apps; Orc always uses its animated styles.
function animatedStyles(source) {
  const query = /@media\s*\(prefers-reduced-motion:\s*(reduce|no-preference)\)\s*\{/;
  let match;
  while ((match = query.exec(source))) {
    const start = match.index + match[0].length;
    let end = start, depth = 1;
    while (depth && end < source.length) {
      if (source[end] === '{') depth++;
      if (source[end] === '}') depth--;
      end++;
    }
    if (depth) throw new Error('Unclosed design-system media rule');
    source = source.slice(0, match.index)
      + (match[1] === 'no-preference' ? source.slice(start, end - 1) : '')
      + source.slice(end);
  }
  return source.replace(/^[ \t]+$/gm, '');
}

// A fun theme sets its own pointing hand as --orc-cursor-pointer on the page,
// and the property inherits into each control's shadow root.
function themedPointer(source) {
  return source.replace(/cursor:\s*pointer\b/g, 'cursor: var(--orc-cursor-pointer, pointer)');
}

// Some theme fonts draw their capitals above the middle of the line, so a
// label looks high in its control. A theme declares how far to drop it as
// --orc-font-sans-nudge beside the --orc-font-sans it goes with. Buttons,
// tabs and chips move the label by taking that from the bottom padding and
// adding it to the top, so the box keeps its size, and a button's icon moves
// back up to stay on the middle. A select moves only its value. The segmented
// control is drawn in the mono font, which needs no nudge.
function nudgedLabels(source) {
  if (!source.includes('["orc-button",')) return source;
  const nudge = 'var(--orc-font-sans-nudge, 0px)';
  const drop = (block, inline) => `padding: calc(${block} + ${nudge}) ${inline} calc(${block} - ${nudge});`;
  const edits = [
    [
      String.raw`gap: 5px;\n      max-inline-size: 100%;\n      padding: var(--orc-space-2, 8px) var(--orc-space-3, 12px);`,
      String.raw`gap: 5px;\n      max-inline-size: 100%;\n      ` + drop('var(--orc-space-2, 8px)', 'var(--orc-space-3, 12px)'),
    ],
    [
      String.raw`:host([size=\"compact\"]) button {\n      padding: calc(var(--orc-space-2, 8px) * 0.75) var(--orc-space-2, 8px);`,
      String.raw`::slotted(:is(svg, img)) {\n      translate: 0 calc(-1 * ${nudge});\n    }\n\n    :host([size=\"compact\"]) button {\n      ` + drop('var(--orc-space-2, 8px) * 0.75', 'var(--orc-space-2, 8px)'),
    ],
    [
      String.raw`cursor: pointer;\n      padding: var(--orc-space-2, 8px) var(--orc-space-3, 12px);`,
      String.raw`cursor: pointer;\n      ` + drop('var(--orc-space-2, 8px)', 'var(--orc-space-3, 12px)'),
    ],
    [
      String.raw`capsule. */\n      padding: 3px 10px;`,
      String.raw`capsule. */\n      ` + drop('3px', '10px'),
    ],
    [
      String.raw`.value {\n      flex: 1;\n      min-width: 0;\n      min-block-size: 1lh;`,
      String.raw`.value {\n      position: relative;\n      top: ${nudge};\n      flex: 1;\n      min-width: 0;\n      min-block-size: 1lh;`,
    ],
  ];
  for (const [before, after] of edits) {
    if (source.split(before).length !== 2) {
      throw new Error(`orc-ds.build.mjs expected one design-system snippet: ${JSON.stringify(before.slice(0, 80))}`);
    }
    source = source.replace(before, () => after);
  }
  return source;
}

const result = await build({
  entryPoints: ['ui/vendor/orc-ds.entry.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  nodePaths,
  outfile: 'ui/vendor/orc-ds.min.js',
  write: false,
  plugins: [{
    name: 'orc-animated-controls',
    setup(builder) {
      // The theme toggle also imports Orc's shared tooltip. Resolve its imports
      // from this bundle against the source, never a previous build's output.
      builder.onResolve({ filter: /\/orc-ds\.min\.js$/ }, () => ({ path: path.resolve('ui/vendor/orc-ds.entry.js') }));
      builder.onLoad({ filter: /orc-design-system\/.*\.js$/ }, async ({ path: file }) => ({
        contents: themedPointer(animatedStyles(nudgedLabels(await readFile(file, 'utf8')))),
        loader: 'js',
      }));
    },
  }],
});
await writeFile('ui/vendor/orc-ds.min.js', result.outputFiles[0].text.replace(/^[ \t]+$/gm, ''));
const distDir = path.dirname(require.resolve('@orc-tools/orc-design-system/define'));
await copyFile(path.join(distDir, 'tokens.css'), 'ui/vendor/orc-ds.tokens.css');
