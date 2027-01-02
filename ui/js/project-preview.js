import { esc } from './core.js';
import { projectIconHtml } from './filters.js';
import { stripFrontMatter } from './markdown-render.js';
import { searchPreviewFooterHtml } from './settings-search.js';
import { outsideMarkdownHtml } from './user-markdown.js';

// Keep a few rendered articles across switcher opens.
// The same checkout can have different actions, labels and destinations.
const MAX_PREVIEWS = 12;

function framePreview(preview, { icon = '', label, description, action }, article) {
  preview.innerHTML = `
    <div class="settings-search-preview-head">
      <div class="settings-search-preview-path" translate="no">
        ${icon}<strong>${esc(label)}</strong>
      </div>
      <span class="settings-search-preview-tag" hidden></span>
    </div>
    ${searchPreviewFooterHtml(description, action)}`;
  preview.querySelector('.settings-search-preview-head').after(article);
  return preview.querySelector('.settings-search-preview-tag');
}

// Skip rows crossed in passing, while keeping the label and action
// immediately available. `load` fills the article unless it was cancelled.
function fillPreview(article, load) {
  if (article) {
    article.className = 'cmdk-project-content';
    article.setAttribute('aria-busy', 'true');
    article.textContent = 'Loading preview…';
  }
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(async () => {
    try {
      await load(signal);
    } catch {
      if (article && !signal.aborted) article.textContent = 'Preview unavailable.';
    } finally {
      article?.removeAttribute('aria-busy');
    }
  }, 40);
  return () => { clearTimeout(timer); controller.abort(); };
}

// A run in Add favourite, with the picture that would be starred.
export function showRunPicture(preview, row, action) {
  const article = document.createElement('article');
  framePreview(preview, { label: row.label, description: row.sub, action }, article);
  return fillPreview(article, async signal => {
    const picture = await row.picture();
    if (signal.aborted) return;
    if (!picture) {
      article.textContent = 'No picture in this run.';
      return;
    }
    if (picture.matches('img')) picture.alt = `Picture from ${row.label}`;
    else picture.setAttribute('aria-label', `Clip from ${row.label}`);
    article.replaceChildren(picture);
  });
}

export function showProjectPreview(preview, row, action, recent, generation) {
  const cached = recent.get(row.path);
  const article = cached?.article || document.createElement('article');
  const tag = framePreview(preview, {
    icon: projectIconHtml(row.path, row.label), label: row.label,
    description: row.currentHome ? row.path : row.sub, action,
  }, article);
  if (cached) {
    recent.delete(row.path);
    recent.set(row.path, cached);
    if (cached.shot) cached.shot.alt = `Screenshot of ${row.label}`;
    tag.textContent = cached.kind;
    tag.hidden = !cached.kind;
    if (cached.generation === generation) return () => {};
  }

  // A kept article stays untouched while we check for local edits.
  return fillPreview(cached ? null : article, async signal => {
    const headers = cached?.etag ? { 'If-None-Match': cached.etag } : {};
    const response = await fetch('/api/project-preview?' + new URLSearchParams({ project: row.path }), {
      signal, headers, cache: 'no-store',
    });
    if (response.status === 304 && cached) {
      cached.generation = generation;
      return;
    }
    if (!response.ok) throw new Error();
    const { readme, image } = await response.json();
    if (signal.aborted) return;
    const shot = await productShot(image, row.label);
    if (signal.aborted) return;
    const next = document.createElement('article');
    next.className = 'cmdk-project-content';
    let kind = '';
    if (shot) {
      kind = 'Screenshot';
      next.append(shot);
    } else {
      const text = stripFrontMatter(readme || '').trim();
      next.innerHTML = outsideMarkdownHtml(text, { preview: true }) ?? esc(text);
      if (next.textContent.trim()) {
        kind = 'README';
        next.classList.add('md');
      } else {
        next.textContent = 'No README or screenshot in this project.';
      }
    }
    article.replaceWith(next);
    tag.textContent = kind;
    tag.hidden = !kind;
    recent.set(row.path, { article: next, shot, kind, generation, etag: response.headers.get('ETag') });
    if (recent.size > MAX_PREVIEWS) recent.delete(recent.keys().next().value);
  });
}

async function productShot(source, name) {
  if (!/^data:image\/(?:png|jpeg|webp|gif|avif|bmp);base64,/.test(source)) return null;
  const image = new Image();
  image.alt = `Screenshot of ${name}`;
  image.src = source;
  try { await image.decode(); } catch { return null; }
  const { naturalWidth: width, naturalHeight: height } = image;
  return Math.min(width, height) >= 160 && Math.max(width, height) >= 320 && width <= height * 3 ? image : null;
}
