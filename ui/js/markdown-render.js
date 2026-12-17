import { esc } from './dom-text.js';

// marked treats indented lines inside a raw-HTML block (charm-kit components)
// as indented code — swap each column-0 <div>…</div>
// block for a token before parsing, restore verbatim after. Contract
// (render-page.md): outer div opens and closes at column 0, everything inside
// stays indented. Kept in sync by hand with serve.py's PAGE_TMPL copy.
// A protected block is restored verbatim, so markdown inside it never reaches
// marked. Recaps author screenshots as ![alt](src) (orc-recap) inside a
// .before-after pane (render-page.md's charm kit) — both contracts are legal,
// so convert those images to <img> rather than making authors choose. <pre>
// and <code> spans are skipped: ![…](…) in there is sample text (a recap
// explaining this very syntax would otherwise render a broken image).
function mdImages(s) {
  return s.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/).map((part, i) => i % 2 ? part :
    part.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) =>
      `<img alt="${q(alt)}" src="${q(src)}">`)).join('');
}
// a bare " in either half would end the attribute and turn the rest into live
// markup — the block is author-controlled, but a stray quote shouldn't
// silently mangle the tag
export function q(s) {
  return s.replace(/"/g, '&quot;');
}
// Artifacts may open with a YAML frontmatter block. marked reads its closing
// --- as a setext rule and renders the metadata as one giant heading, so drop
// a leading block; a --- divider further down the document is left alone.
export function stripFrontMatter(src) {
  return src.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '');
}
function baPane(label, alt, src) {
  return `<figure class="ba-pane"><h4>${label}</h4><img alt="${q(alt)}" src="${q(src)}"></figure>`;
}
// Ship rows stack Before/After shots as two bare adjacent images (see
// mdImages above) because the ba-pane's column-0 <div> would break the
// list; rewrite a matching pair into that same before-after/ba-pane markup
// so imgLabel/lbGroup group and label it with no lightbox change. Runs
// after protectHtml's raw-<div> extraction so an already-authored charm-kit
// pane is never rescanned, and skips fenced/inline code for the same
// reason mdImages does.
function pairBeforeAfter(s) {
  const answerMedia = /^(?:\.\/)?media\/[^/]+\.(?:png|jpe?g|gif|webp)$/i;
  const mockupPicture = /-mockup\.(?:png|jpe?g|gif|webp)$/i;
  return s.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => {
    if (i % 2) return part;
    return part.replace(
      /^([ \t]*)!\[([^\]]*)\]\(([^)\s]+)\)[ \t]*\r?\n\1!\[([^\]]*)\]\(([^)\s]+)\)[ \t]*$/gm,
      (m, indent, alt1, src1, alt2, src2) => {
        if (/(^|\/)shots\/before\//.test(src1) && /(^|\/)shots\/after\//.test(src2))
          return `${indent}<div class="before-after">${baPane('Before', alt1, src1)}${baPane('After', alt2, src2)}</div>`;
        // A question answer's pair (question_media.py): the screen today, then
        // the picture of its mockup, <label>-mockup.<ext>, as a plan shows them.
        if (answerMedia.test(src1) && answerMedia.test(src2) && mockupPicture.test(src2))
          return `${indent}<div class="before-after">${baPane('Today', alt1, src1)}${baPane('Mockup', alt2, src2)}</div>`;
        return m;
      }
    );
  }).join('');
}
export function protectHtml(src) {
  const blocks = [];
  src = src.replace(/^<div[^>]*>[\s\S]*?\n<\/div>/gm, m => {
    blocks.push(mdImages(m));
    return `\n\nORCRAWHTML${blocks.length - 1}X\n\n`;
  });
  src = pairBeforeAfter(src);
  return { src, restore: html =>
    html.replace(/(?:<p>)?ORCRAWHTML(\d+)X(?:<\/p>)?/g, (_, i) => blocks[+i]) };
}

// Markdown as HTML that is safe to put in Orc's page: every view of a run's
// files goes through here. The raw <div> blocks go back before the cleaning,
// so it sees what the browser would. Without the cleaner (its script did not
// load) the text shows as plain text, never as HTML.
export function markdownHtml(src, { walkTokens } = {}) {
  if (typeof marked === 'undefined' || typeof window.orcSafeHtml !== 'function') return `<pre>${esc(src)}</pre>`;
  const guarded = protectHtml(src);
  return window.orcSafeHtml(guarded.restore(marked.parse(guarded.src, { walkTokens })));
}

export function artifactHtml(text) {
  return markdownHtml(stripFrontMatter(text));
}
