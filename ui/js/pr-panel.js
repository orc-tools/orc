// ---- side panel: Pull request ----
// Laid out like T3 Code's Pull request surface. T3 Code shows it only once a
// PR exists; Orc shows it as soon as the run has a PR body, editable until
// the PR opens. After that the view reads the PR from the host
// (ui/run_pull_request.py) and is read-only, because pr_body_edit_blocker
// refuses the save.

import { chatTabAvailable, formatElapsed, mediaReferencePath } from './chat-timeline.js';
import { revealDiffPanel, chatWorkingOn } from './panel-navigation.js';
import { resolvePrUrls } from './pr-badge.js';
import { detailsTag } from './details-tag.js';
import { formatDuration } from './activity-model.js';
import { LINEAR_MARK_SVG } from './agent-marks.js';
import { $, EXTERNAL_ICON, artifactUrl, esc, externalizeLinks, fileUrl, mediaSignature, prPushPending, resolveRelativeUrls, runById, runsDirUrl, prBodySlug } from './core.js';
import { openRunFile, fileReferenceLines, fileReferencePath } from './files-panel.js';
import { checksSectionHtml } from './run-checks.js';
import { agentWorking, isLocalReviewRun, shipMergingButtonHtml, shipMergingLabel } from './run-presentation.js';
import { askAboutFinding, loadReviewRecap, openYourReview, reviewRecapParts } from './review-recap-panel.js';
import { loadPrReview, prDraftFile } from './pr-review-card.js';
import { openRunAsset } from './secondary-screens.js';
import { loadRunDiffFiles } from './assets-state.js';
import { PR_BODY_LOCKED_STATUSES, PR_DRAFT_OVER_STATUSES, isPrDeliveryReady, prBodyPaths, prFooterEligible, prPanelAvailable, prPanelSheet, currentRound, selectedRound, roundInProgress } from './pr-panel-state.js';
import { onLiveEvent } from './live-events.js';
import { reviewPassed, reviewRisk, suggestionsOf } from './pr-status.js';
export { prBodyPaths, prPanelAvailable };

let prPanelShow = () => {};
export function showPrPanel(run) { return prPanelShow(run); }
let prPanelRetire = () => {};
export function retirePrPanelUnlessRun(runId) { prPanelRetire(runId); }

const PR_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M6 9v12"/></svg>';
const CHEVRON_ICON = '<svg class="pr-section-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
const COPY_ICON = '<svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false"><path d="M208,34H88A14,14,0,0,0,74,48V74H48A14,14,0,0,0,34,88V208a14,14,0,0,0,14,14H168a14,14,0,0,0,14-14V182h26a14,14,0,0,0,14-14V48A14,14,0,0,0,208,34ZM170,208a2,2,0,0,1-2,2H48a2,2,0,0,1-2-2V88a2,2,0,0,1,2-2H168a2,2,0,0,1,2,2Zm40-40a2,2,0,0,1-2,2H182V88a14,14,0,0,0-14-14H86V48a2,2,0,0,1,2-2H208a2,2,0,0,1,2,2Z"/></svg>';
// The eyes your team reacts with in Slack, as the mark on a person who has a PR.
const PICKED_UP_ICON = '<span class="pr-chip-mark" role="img" aria-label="Picked up">👀</span>';
const APPROVED_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-label="Approved" role="img"><path d="M20 6 9 17l-5-5"/></svg>';
// The same tick inside a chip whose text already says it passed.
const APPROVED_MARK = APPROVED_ICON.replace('aria-label="Approved" role="img"', 'aria-hidden="true"');
const ARROW_LEFT_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="receives changes from" role="img"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>';

// Mirrors the server's authoritative pr_body_edit_blocker only to decide what
// to draw; the save itself is what the server refuses.
export function prBodyEditable(run) {
  const meta = run.meta || {};
  // Only a recorded PR locks the body, as on the server.
  return resolvePrUrls(meta, { observed: false }).urls.length === 0
    && meta.source !== 'pr'
    && !prPushPending(meta)
    && !PR_BODY_LOCKED_STATUSES.includes(meta.status);
}

// BEGIN TESTABLE: pull request presentation
const PR_STATE_LABELS = { open: 'Open', draft: 'Draft', merged: 'Merged', closed: 'Closed' };

// Before the PR exists, diff.patch is the only source of the counts.

function copyMarkdownButton(className, value) {
  return `<orc-copy-button class="${className}" variant="ghost" size="compact" value="${esc(value)}" aria-label="Copy markdown" title="Copy markdown">${COPY_ICON}</orc-copy-button>`;
}

function bodyBarHtml(title, value, saveStatus = false) {
  return `<div class="pr-body-bar"><h3 class="pr-body-title">${esc(title)}</h3>` +
    (saveStatus ? '<span class="pr-body-save" role="status" aria-live="polite"></span>' : '') +
    `${copyMarkdownButton('pr-copy', value)}</div>`;
}
function prDiffStatFromFiles(files) {
  let additions = 0, deletions = 0;
  for (const file of files) {
    additions += file.additions || 0;
    deletions += file.deletions || 0;
  }
  return { files: files.length, additions, deletions };
}

// A private repository's attachments only load for a signed-in github.com
// session, so the server reads them with gh's token instead.
const GITHUB_ASSET_URL_RE = /^https:\/\/github\.com\/user-attachments\/assets\/[0-9a-fA-F-]{36}$/;
const RAW_HTML_IMG_RE = /^<img\b([^>]*)\/?>$/i;
const HTML_ATTR_RE = /\b([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export function safeWebUrl(url) {
  const value = String(url || '').trim();
  if (!value || CONTROL_CHAR_RE.test(value)) return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? value : '';
  } catch {
    return '';
  }
}

export function safePrHref(url, { allowRelative = false } = {}) {
  const value = String(url || '').trim();
  if (!value || CONTROL_CHAR_RE.test(value)) return '';
  if (allowRelative && !value.startsWith('//') && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) {
    return value;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:' ? value : '';
  } catch {
    return '';
  }
}

const STATIC_IMAGE_PATH_RE = /^\/(?!\/)(?!api\/)[^\s?#]+\.(?:png|jpe?g|gif|webp|avif|apng|bmp)(?:[?#].*)?$/i;

export function safePrImageSrc(url, { allowRelative = false } = {}) {
  const value = String(url || '').trim();
  if (!value || CONTROL_CHAR_RE.test(value)) return '';
  if (allowRelative && !value.startsWith('//') && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) {
    return value;
  }
  if (!value.includes('..') && STATIC_IMAGE_PATH_RE.test(value)) {
    return value;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? value : '';
  } catch {
    return '';
  }
}

function proxyAssetUrl(src, runId, prUrl) {
  if (!runId || !prUrl || !GITHUB_ASSET_URL_RE.test(src)) return src;
  return `/api/runs/${encodeURIComponent(runId)}/pull-request/asset?${new URLSearchParams({ url: prUrl, src }).toString()}`;
}

function decodeHtmlAttr(value) {
  return String(value || '')
    .replaceAll('&quot;', '"')
    .replaceAll('&#34;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

// GitHub drag-and-drop uploads insert raw <img> tags into PR bodies. Keep only
// a clean <img> pointing at a GitHub attachment URL and drop every other tag
// and attribute so inline scripts and event handlers can never run.
function safeGithubAttachmentImg(rawHtml, runId, prUrl) {
  const match = RAW_HTML_IMG_RE.exec(String(rawHtml || '').trim());
  if (!match) return '';
  let src = '';
  let alt = '';
  for (const attr of match[1].matchAll(HTML_ATTR_RE)) {
    const name = attr[1].toLowerCase();
    const value = decodeHtmlAttr(attr[2] ?? attr[3] ?? attr[4] ?? '');
    if (name === 'src') src = value.trim();
    else if (name === 'alt') alt = value;
  }
  if (!GITHUB_ASSET_URL_RE.test(src)) return '';
  return `<img src="${esc(proxyAssetUrl(src, runId, prUrl))}" alt="${esc(alt)}">`;
}

const prMarkdownParsers = new Map();

export function renderPrMarkdown(text, { runId = '', prUrl = '', allowRelative = false } = {}) {
  const source = String(text ?? '');
  const lib = globalThis.marked;
  if (!lib?.Marked) return `<pre>${esc(source)}</pre>`;
  const key = `${allowRelative ? '1' : '0'}|${runId}|${prUrl}`;
  let parser = prMarkdownParsers.get(key);
  if (!parser) {
    if (prMarkdownParsers.size >= 32) prMarkdownParsers.clear();
    parser = new lib.Marked({
      gfm: true,
      renderer: {
        html(token) {
          const raw = token.raw ?? token.text;
          const details = detailsTag(raw);
          if (details) return details.open ? `<details><summary>${esc(details.summary)}</summary>\n` : '</details>\n';
          return safeGithubAttachmentImg(raw, runId, prUrl);
        },
        link(token) {
          const label = this.parser.parseInline(token.tokens);
          const href = safePrHref(token.href, { allowRelative });
          if (!href) return label;
          const title = token.title ? ` title="${esc(token.title)}"` : '';
          return `<a href="${esc(href)}"${title}>${label}</a>`;
        },
        image(token) {
          const alt = String(token.text || '');
          const src = safePrImageSrc(token.href, { allowRelative });
          if (!src) return esc(alt);
          const resolved = proxyAssetUrl(src, runId, prUrl);
          const title = token.title ? ` title="${esc(token.title)}"` : '';
          return `<img src="${esc(resolved)}" alt="${esc(alt)}"${title}>`;
        },
      },
    });
    prMarkdownParsers.set(key, parser);
  }
  return parser.parse(source);
}

// END TESTABLE: pull request presentation

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

const DISALLOWED_MD_ELEMENTS = 'script, iframe, object, embed, svg, math, style, link, meta, base, form, template, noscript';

function sanitizePrDom(root, { allowRelative = false } = {}) {
  root.querySelectorAll(DISALLOWED_MD_ELEMENTS).forEach(node => node.remove());
  root.querySelectorAll('*').forEach(node => {
    for (const attr of [...node.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') {
        node.removeAttribute(attr.name);
      } else if (name === 'href' && !safePrHref(attr.value, { allowRelative })) {
        node.removeAttribute(attr.name);
      } else if (name === 'src' && !safePrImageSrc(attr.value, { allowRelative }) && !attr.value.startsWith('/api/runs/')) {
        node.removeAttribute(attr.name);
      }
    }
  });
}

function bindFileReferences(root, runId, { editable = false, signal } = {}) {
  const decorate = () => {
    root.querySelectorAll('code').forEach(code => {
      const inBlock = code.closest('pre, a');
      const path = !inBlock && fileReferencePath(code.textContent);
      const asset = !inBlock && !path && mediaReferencePath(code.textContent);
      if (path) {
        if (code.dataset.fileReference === path) return;
        code.removeAttribute('data-asset-reference');
        code.dataset.fileReference = path;
        code.setAttribute('role', 'link');
        code.setAttribute('tabindex', '0');
        code.setAttribute('title', 'Open in Files');
        code.setAttribute('contenteditable', 'false');
      } else if (asset) {
        if (code.dataset.assetReference === asset) return;
        code.removeAttribute('data-file-reference');
        code.dataset.assetReference = asset;
        code.setAttribute('role', 'link');
        code.setAttribute('tabindex', '0');
        code.setAttribute('title', 'Open in Assets');
        code.setAttribute('contenteditable', 'false');
      } else if (code.hasAttribute('data-file-reference') || code.hasAttribute('data-asset-reference')) {
        for (const name of ['data-file-reference', 'data-asset-reference', 'role', 'tabindex', 'title', 'contenteditable']) code.removeAttribute(name);
      }
    });
  };
  const activate = event => {
    if (event.type === 'keydown' && event.key !== 'Enter') return;
    const target = event.type === 'keydown' ? document.activeElement : event.target;
    const code = target?.closest('[data-file-reference], [data-asset-reference]');
    if (!code || !root.contains(code)) return;
    if (code.hasAttribute('data-asset-reference')) {
      const asset = mediaReferencePath(code.textContent);
      if (!asset) return;
      event.preventDefault();
      event.stopPropagation();
      openRunAsset(runById(runId), asset, { opener: code });
      return;
    }
    const path = fileReferencePath(code.textContent);
    if (!path) return;
    event.preventDefault();
    event.stopPropagation();
    openRunFile(runId, path, fileReferenceLines(code.textContent));
    revealDiffPanel('files');
  };
  root.addEventListener('click', activate, { capture: true, signal });
  root.addEventListener('keydown', activate, { capture: true, signal });
  if (!editable) decorate();
}

function readPrBody(runId, path, signal) {
  return fetch(fileUrl(runId, path), { signal }).then(response => response.ok ? response.text() : null).catch(() => null);
}

async function savePrBody(runId, key, text) {
  const response = await fetch(`/runs/${encodeURIComponent(runId)}/pr-body`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: key, text }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'save failed');
    error.status = response.status;
    throw error;
  }
  return data;
}

// The editor's stylesheet loads with the first editor, not with the page.
// Crepe's toolbar and menus sit in the page flow under the text until it
// applies, so the editor mounts only once this settles.
let editorStyles = null;
let editorModuleAttempt = 0;

function waitBrief(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function ensureEditorStyles() {
  editorStyles ??= new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.id = 'orc-editor-styles';
    link.rel = 'stylesheet';
    link.href = '/vendor/orc-editor.min.css';
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', () => {
      link.remove();
      editorStyles = null;
      reject(new Error('editor stylesheet failed to load'));
    }, { once: true });
    document.head.append(link);
  });
  return editorStyles;
}

async function loadEditorStyles(signal) {
  try {
    return await ensureEditorStyles();
  } catch (firstError) {
    if (signal?.aborted) throw firstError;
    await waitBrief(250, signal);
    return ensureEditorStyles();
  }
}

async function loadEditorModule(signal) {
  try {
    return await import('/vendor/orc-editor.min.js');
  } catch (firstError) {
    if (signal?.aborted) throw firstError;
    await waitBrief(250, signal);
    const probe = await fetch('/vendor/orc-editor.min.js', { cache: 'no-store', signal });
    if (!probe.ok) {
      await probe.body?.cancel();
      throw new Error(`editor bundle failed (${probe.status})`);
    }
    await probe.body?.cancel();
    // Bust the rejected module-cache entry after confirming the asset fetches cleanly.
    editorModuleAttempt += 1;
    return import(`/vendor/orc-editor.min.js?retry=${editorModuleAttempt}`);
  }
}

function retryPrImages(container, signal) {
  const attempts = new WeakMap();
  const timers = new Set();
  signal.addEventListener('abort', () => {
    timers.forEach(timer => clearTimeout(timer));
    timers.clear();
  }, { once: true });
  container.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;
    const source = image.getAttribute('src');
    if (!source) return;
    const url = new URL(source, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/runs/')) return;
    const previous = attempts.get(image);
    const count = previous?.source === source ? previous.count : 0;
    if (count >= 3) return;
    const next = new URL(url);
    next.searchParams.set('orc-image-retry', String(count + 1));
    const retrySource = next.pathname + next.search + next.hash;
    attempts.set(image, { source: retrySource, count: count + 1 });
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (image.isConnected && image.getAttribute('src') === source) {
        image.setAttribute('src', retrySource);
      }
    }, 500 * 2 ** count);
    timers.add(timer);
  }, { capture: true, signal });
}

const TABLE_DELIMITER_ROW = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const FENCE_LINE = /^\s*(`{3,}|~{3,})/;

// Crepe reads a pipe table with no blank line above it as more of the list
// item or sentence before it, so the rows show as one line of pipes.
function separateGluedTables(markdown) {
  const lines = markdown.split('\n');
  const out = [];
  let fence = null;
  lines.forEach((line, index) => {
    const marker = line.match(FENCE_LINE)?.[1];
    if (marker && (fence === null || marker[0] === fence[0] && marker.length >= fence.length)) {
      fence = fence === null ? marker : null;
    } else if (fence === null && index > 0 && lines[index - 1].trim() && line.includes('|')
        && lines[index + 1]?.includes('|') && TABLE_DELIMITER_ROW.test(lines[index + 1])
        && !lines[index - 1].includes('|')) {
      out.push('');
    }
    out.push(line);
  });
  return out.join('\n');
}

// A write can outlive its editor. Keep only unsettled writes here so a
// remount sees the latest draft and queues its updates behind earlier writes.
const pendingPrBodySaves = new Map();
const prBodySaveKey = (runId, path) => JSON.stringify([runId, path]);
// A failed write belongs to the user's draft even after its editor closes.
// Keep the text in this tab if browser storage is full or unavailable.
const unstoredPrDrafts = new Map();
function failedPrDraft(key) {
  if (unstoredPrDrafts.has(key)) return unstoredPrDrafts.get(key);
  try { return JSON.parse(sessionStorage.getItem('orc-pr-draft:' + key)); } catch { return null; }
}
function rememberPrDraft(key, draft) {
  try {
    if (draft) sessionStorage.setItem('orc-pr-draft:' + key, JSON.stringify(draft));
    else sessionStorage.removeItem('orc-pr-draft:' + key);
    unstoredPrDrafts.delete(key);
  } catch {
    if (draft) unstoredPrDrafts.set(key, draft);
    else unstoredPrDrafts.delete(key);
  }
}

function newPrBodySave(runId, path, text, size, onChange) {
  const key = prBodySaveKey(runId, path);
  const draft = failedPrDraft(key);
  const save = { runId, text: draft?.text ?? text, size, savedText: text, message: draft?.message ?? '',
    locked: false, request: null, updateEditor: null, write };

  function notify() {
    save.updateEditor?.();
    onChange(runId);
  }

  function write(text) {
    if (save.locked) return;
    save.text = text;
    save.message = 'Saving…';
    const request = (save.request || Promise.resolve()).then(async () => {
      if (save.locked) return;
      try {
        const data = await savePrBody(runId, path, text);
        save.size = data.size;
        save.savedText = text;
        if (save.request === request) save.message = 'Saved';
      } catch (error) {
        if (error.status === 409) save.locked = true;
        if (save.locked || save.request === request) save.message = `Save failed: ${error.message}`;
      }
    }).finally(() => {
      if (save.request !== request) return;
      save.request = null;
      rememberPrDraft(key, save.message.startsWith('Save failed') ? { text: save.text, message: save.message } : null);
      pendingPrBodySaves.delete(key);
      notify();
    });
    save.request = request;
    pendingPrBodySaves.set(key, save);
    notify();
    return request;
  }

  return save;
}

function bindTableActionKeyboard(editable, signal) {
  const tableButton = '.milkdown-table-block :is(.add-button, .button-group > button)';
  const allowNativeActivation = event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element
        && event.target.matches(tableButton)) event.stopPropagation();
  };
  const options = { capture: true, signal };
  editable.addEventListener('keydown', allowNativeActivation, options);
  editable.addEventListener('keypress', allowNativeActivation, options);
  editable.addEventListener('click', event => {
    const button = event.target;
    if (event.detail !== 0 || !(button instanceof Element) || !button.matches(tableButton)
        || button.classList.contains('add-button')) return;
    event.stopPropagation();
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  }, options);
}

function mountPrBodyEditor(host, runId, key, save, updateDelivery, { getStatus = null, onStatusChange = null } = {}) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let crepeEditor = null;
  let saveTimer = null;

  host.innerHTML = bodyBarHtml(host.dataset.title, save.savedText, !getStatus) + '<div class="pr-body-editor md-editor" aria-busy="true"></div>';
  const mountPoint = host.querySelector('.pr-body-editor');
  const localStatus = host.querySelector('.pr-body-save');
  const copy = host.querySelector('.pr-copy');
  const saveMessage = () => (saveTimer !== null && !save.locked ? 'Unsaved changes' : save.message || 'Autosaved');
  const pending = () => saveTimer !== null || !!save.request || save.message.startsWith('Save failed');
  const updateEditor = () => {
    const message = saveMessage();
    const status = getStatus ? getStatus() : localStatus;
    if (status) {
      status.textContent = message;
      status.toggleAttribute('data-failed', message.startsWith('Save failed'));
    }
    copy.setAttribute('value', save.savedText);
    onStatusChange?.();
  };
  const flushSave = () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (save.locked) return;
    let text;
    try {
      text = crepeEditor ? crepeEditor.getMarkdown() : mountPoint.querySelector('textarea').value;
    } catch (error) {
      save.message = `Save failed: ${error.message}`;
      save.updateEditor?.();
      updateDelivery(runId);
      return;
    }
    return save.write(text);
  };
  const queueSave = () => {
    if (save.locked) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 600);
    updateEditor();
    updateDelivery(runId);
  };
  save.updateEditor = updateEditor;
  updateEditor();
  retryPrImages(mountPoint, signal);

  const destroy = editor => {
    void editor.destroy().catch(error => console.warn('Could not destroy PR body editor', error));
  };

  async function mountRendered() {
    try {
      // Lazy: the editor bundle is by far the largest thing orc-ui serves.
      const [{ Crepe, codeBlockTheme, fileReferencePlugin, htmlCommentPlugin, keepTightLists, nameTableActions, onDocumentChange }] = await Promise.all([loadEditorModule(signal), loadEditorStyles(signal)]);
      if (signal.aborted) return;
      // Resolve only the displayed URL so editing preserves authored paths.
      const images = { proxyDomURL: url => artifactUrl(url, runId, key) };
      const editor = new Crepe({
        root: mountPoint, defaultValue: separateGluedTables(save.text),
        featureConfigs: {
          // Wrap the extension so Crepe's deep defaults cannot merge the One Dark array into it.
          [Crepe.Feature.CodeMirror]: { theme: { extension: codeBlockTheme } },
          [Crepe.Feature.ImageBlock]: images,
        },
      });
      keepTightLists(editor.editor);
      nameTableActions(editor.editor);
      editor.editor.use(fileReferencePlugin(fileReferencePath));
      editor.editor.use(htmlCommentPlugin());
      editor.editor.use(onDocumentChange(() => {
        if (crepeEditor === editor && !signal.aborted) queueSave();
      }));
      await editor.create();
      // Milkdown waits for creation inside destroy(), so a retired mount
      // cleans up here once it can be destroyed.
      if (signal.aborted) {
        destroy(editor);
        return;
      }
      crepeEditor = editor;
      const editable = mountPoint.querySelector('[contenteditable="true"]');
      if (editable) {
        editable.setAttribute('aria-label', 'PR body');
        bindFileReferences(editable, runId, { editable: true, signal });
        bindTableActionKeyboard(editable, signal);
      }
    } catch {
      if (signal.aborted) return;
      if (crepeEditor) destroy(crepeEditor);
      crepeEditor = null;
      mountPoint.innerHTML = '<p class="ticket-editor-fallback" role="alert">The rich editor could not load, so this is plain markdown.</p>' +
        '<textarea aria-label="PR body" rows="16"></textarea>';
      const area = mountPoint.querySelector('textarea');
      area.value = save.text;
      area.addEventListener('input', queueSave, { signal });
      document.addEventListener('orc-viewer-reconnected', () => {
        if (!signal.aborted && !crepeEditor && area.value === save.text) {
          void mountRendered();
        }
      }, { once: true, signal });
    }
    mountPoint.removeAttribute('aria-busy');
  }

  mountRendered();
  return {
    pending,
    status: saveMessage,
    dispose() {
      lifetime.abort();
      save.updateEditor = null;
      try {
        if (saveTimer !== null) flushSave();
      } finally {
        if (crepeEditor) destroy(crepeEditor);
        crepeEditor = null;
      }
    },
  };
}

// How long typing must pause, after the PR body saves, before delivery returns.
const DELIVERY_SETTLE_MS = 1000;

const SLACK_POST_STATES = { waiting: 'Posted, no reaction yet', 'picked-up': 'Picked up', approved: 'Approved' };

(() => {
  const body = $('run-pr-body');
  const footer = $('run-pr-footer');
  // Switching rounds leaves the live editor attached, including its selection and undo stack.
  const live = document.createElement('div');
  const archive = document.createElement('div');
  archive.className = 'pr-archive';
  let shownRun = null;
  let shownState = null;
  let paintedSignature = null;
  // The PR each multi-PR run shows, until Orc reloads. The first opens first.
  const pickedPr = new Map();
  const prUrlFor = (run, urls) => (urls.includes(pickedPr.get(run.id)) ? pickedPr.get(run.id) : urls[0]);

  // One segment per PR, named by its repository and number, when the run has more than one.
  function switcherHtml(urls, url) {
    if (urls.length < 2) return '';
    const segments = urls.map((each, index) => {
      const [, repo, number] = each.match(/github\.com\/[^/]+\/([^/]+)\/pull\/(\d+)/) || [];
      const label = repo ? `${repo} #${number}` : `PR ${index + 1}`;
      return `<button type="button" class="diff-tool" data-pr-index="${index}" aria-pressed="${each === url}">${PR_ICON}${esc(label)}</button>`;
    }).join('');
    return `<div class="pr-switch"><div class="diff-tool-group" role="group" aria-label="Pull request">${segments}</div></div>`;
  }
  let bodyLoads = null;

  function retireEditors(state) {
    bodyLoads?.abort();
    bodyLoads = null;
    const editors = state.editors;
    state.editors = new Map();
    for (const entry of editors.values()) entry.handle?.dispose();
    return editors;
  }

  prPanelRetire = runId => {
    if (!shownState || shownRun?.id === runId) return;
    const state = shownState;
    shownRun = null;
    shownState = null;
    paintedSignature = null;
    state.loads.abort();
    retireEditors(state);
    stopRoundTimer();
    body.replaceChildren();
    live.replaceChildren();
    archive.replaceChildren();
    if (footer) {
      footer.hidden = true;
      delete footer.dataset.footerKey;
      footer.replaceChildren();
    }
  };

  // Delivery dims while the PR body is unsaved rather than hiding, so typing
  // never moves the composer. It comes back only after the body has saved and
  // typing has paused, so a steady typist sees no flicker.
  let deliveryHold = null;

  function holdDelivery(runId, held) {
    const frames = [footer?.querySelector('.pr-delivery')];
    const chatActions = document.querySelector('.chat-delivery iframe');
    if (chatActions?.getAttribute('src') === `/runs/${encodeURIComponent(runId)}/chat-delivery`) frames.push(chatActions);
    for (const frame of frames) {
      if (!frame) continue;
      frame.toggleAttribute('data-saving', held);
      frame.inert = held;
    }
  }

  function updateDelivery(runId) {
    if (shownRun?.id !== runId) return;
    const saving = [...shownState.editors.values()].some(entry => entry.handle?.pending())
      || [...pendingPrBodySaves.values()].some(save => save.runId === runId)
      || (prBodyEditable(shownRun) && prBodyPaths(shownRun).some(path => failedPrDraft(prBodySaveKey(runId, path))));
    if (deliveryHold && deliveryHold.runId !== runId) {
      clearTimeout(deliveryHold.timer);
      deliveryHold = null;
    }
    if (saving) {
      clearTimeout(deliveryHold?.timer);
      deliveryHold = { runId, timer: null };
    } else if (deliveryHold && deliveryHold.timer === null) {
      deliveryHold.timer = setTimeout(() => {
        deliveryHold = null;
        if (shownRun?.id === runId) updateDelivery(runId);
      }, DELIVERY_SETTLE_MS);
    }
    holdDelivery(runId, !!deliveryHold);
  }

  function sectionHtml(state, id, title, inner, actions = '') {
    const open = !state.closed.has(id);
    return `<section class="pr-section" aria-label="${esc(title)}">
        <div class="pr-section-head">
          <button type="button" class="pr-section-toggle" data-section="${esc(id)}" aria-expanded="${open}">
            <span>${esc(title)}</span>${CHEVRON_ICON}</button>${actions}
        </div>
        <div class="pr-section-body" data-section-body="${esc(id)}"${open ? '' : ' hidden'}>${inner}</div>
      </section>`;
  }

  function diffStatButtonHtml(stat, className = 'pr-stat') {
    if (!stat) return '';
    return `<button type="button" class="${className}" aria-controls="run-diff"><span class="sr-only">Open diff: </span>` +
      `<span class="pr-stat-files">${esc(plural(stat.files, 'file'))}</span> ` +
      `<span class="pr-add">+${stat.additions.toLocaleString()}</span> <span class="pr-del">−${stat.deletions.toLocaleString()}</span></button>`;
  }

  function saveSummary(state, editable) {
    if (!editable) return { text: 'Read-only', failed: false };
    let failed = null;
    let saving = false;
    let unsaved = false;
    let saved = false;
    for (const entry of state.editors.values()) {
      const msg = entry.handle?.status?.() || '';
      if (msg.startsWith('Save failed')) failed = msg;
      else if (msg === 'Saving…') saving = true;
      else if (msg === 'Unsaved changes') unsaved = true;
      else if (msg === 'Saved') saved = true;
    }
    if (failed) return { text: failed, failed: true };
    if (saving) return { text: 'Saving…', failed: false };
    if (unsaved) return { text: 'Unsaved changes', failed: false };
    return { text: saved ? 'Saved' : 'Autosaved', failed: false };
  }

  function syncHeadSaveStatus(state, editable) {
    const el = live.querySelector('.pr-head .pr-autosave');
    if (!el) return;
    const summary = saveSummary(state, editable);
    if (el.textContent !== summary.text) el.textContent = summary.text;
    el.toggleAttribute('data-failed', summary.failed);
  }

  function headHtml(run, state, editable, { multiBody = false } = {}) {
    const meta = run.meta || {};
    const pr = state.detail;
    const prHref = pr ? safeWebUrl(pr.url) : '';
    const prNumber = pr && prHref
      ? `<a class="pr-number pr-tone-${esc(pr.state)}" href="${esc(prHref)}" target="_blank" rel="noopener" aria-label="Open pull request #${pr.number} on GitHub">#${pr.number}${EXTERNAL_ICON}</a>`
      : pr ? `<span class="pr-number pr-tone-${esc(pr.state)}">#${pr.number}</span>` : '';
    const ticket = meta.linearTicket;
    const ticketContent = ticket ? `${LINEAR_MARK_SVG}${esc(ticket.ref)}` : '';
    const ticketHref = ticket ? safeWebUrl(ticket.url) : '';
    const ticketCrumb = !ticket ? ''
      : ticketHref
        ? `<a class="pr-ticket" href="${esc(ticketHref)}" target="_blank" rel="noopener" aria-label="Open Linear ticket ${esc(ticket.ref)}">${ticketContent}</a>`
        : `<span class="pr-ticket" title="Linear ticket">${ticketContent}</span>`;
    const stateLabel = pr && PR_STATE_LABELS[pr.state];
    const badge = stateLabel
      ? `<span class="pr-state pr-tone-${esc(pr.state)}">${PR_ICON}<span class="pr-state-label">${esc(stateLabel)}</span></span>` : '';
    const crumb = prNumber + ticketCrumb + badge;
    const stat = pr ? { files: pr.changedFiles, additions: pr.additions, deletions: pr.deletions } : state.stat;
    const head = pr ? pr.headBranch : meta.branch || '';
    const branches = pr
      ? `<code>${esc(pr.baseBranch)}</code>${ARROW_LEFT_ICON}<code>${esc(head)}</code>`
      : head ? `<code>${esc(head)}</code>` : '';
    const statHtml = diffStatButtonHtml(stat);
    if (pr || isLocalReviewRun(meta)) {
      const title = pr?.title || meta.review?.prTitle || meta.title || run.id;
      return `<header class="pr-head">
        ${crumb ? `<div class="pr-crumb">${crumb}</div>` : ''}
        <h2 class="pr-title">${esc(title)}</h2>
        ${branches || statHtml ? `<div class="pr-branches"><span class="pr-branch-names">${branches}</span>${statHtml}</div>` : ''}
      </header>`;
    }
    const summary = saveSummary(state, editable);
    const autosaveClass = editable && !multiBody ? 'pr-autosave pr-body-save' : 'pr-autosave';
    const autosaveHtml = `<span class="${autosaveClass}" role="status" aria-live="polite"${summary.failed ? ' data-failed' : ''}>${esc(summary.text)}</span>`;
    if (crumb) {
      return `<header class="pr-head">
        <div class="pr-head-row"><div class="pr-crumb">${crumb}</div>${statHtml}</div>
        <div class="pr-head-row">${branches ? `<span class="pr-branch-names">${branches}</span>` : '<span></span>'}${autosaveHtml}</div>
      </header>`;
    }
    return `<header class="pr-head">
        <div class="pr-head-row">${branches ? `<span class="pr-branch-names">${branches}</span>` : '<span></span>'}<span class="pr-head-meta">${statHtml}${autosaveHtml}</span></div>
      </header>`;
  }

  // One person on the PR: a mark before the name once they have it, else the
  // name and what they are at.
  function personChip(name, outcome, mark) {
    return `<span class="pr-chip pr-reviewer" data-outcome="${esc(outcome)}">${mark}${esc(name)}</span>`;
  }

  function reviewerChip(reviewer) {
    const outcome = reviewer.outcome || 'requested';
    return outcome === 'approved'
      ? personChip(reviewer.login, outcome, APPROVED_ICON)
      : `<span class="pr-chip pr-reviewer" data-outcome="${esc(outcome)}">${esc(reviewer.login)} · ${esc(reviewer.outcome ? outcome.replace('_', ' ') : 'review requested')}</span>`;
  }

  // The Slack post's reactors marked like reviewers, then the post itself.
  // With nobody named, the post's chip says what state it is in instead.
  function slackHtml(post) {
    const mark = { approved: APPROVED_ICON, 'picked-up': PICKED_UP_ICON }[post.state];
    const people = mark ? (post.by || []).filter(Boolean) : [];
    const label = people.length ? `#${post.channel}` : `${SLACK_POST_STATES[post.state] || SLACK_POST_STATES.waiting} in #${post.channel}`;
    const href = safeWebUrl(post.permalink);
    const chip = href
      ? `<a class="pr-chip" data-outcome="${esc(post.state)}" href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`
      : `<span class="pr-chip" data-outcome="${esc(post.state)}">${esc(label)}</span>`;
    return people.map(name => personChip(name, post.state, mark)).join('') + chip;
  }

  // Zerohands' newest review of the PR (ui/zerohands_review.py): one chip
  // linking its Actions run, and while it runs, which reviewers still are.
  function zerohandsHtml(review) {
    const started = Date.parse(review.startedAt || '');
    const label = {
      queued: 'Queued',
      reviewing: Number.isNaN(started) ? 'Reviewing' : `Reviewing · ${formatDuration((Date.now() - started) / 1000)}`,
      passed: 'Looks good to merge',
      clear: 'Looks good to merge',
      commented: review.comments ? `Left ${plural(review.comments, 'comment')}` : 'Left a review',
      failed: 'Review failed',
      done: 'Reviewed',
    }[review.state];
    if (!label) return '';
    const outcome = { queued: 'requested', reviewing: 'running', passed: 'approved', clear: 'approved', commented: 'changes_requested',
      failed: 'failed', done: 'requested' }[review.state];
    const mark = reviewPassed(review) ? APPROVED_MARK : '';
    const href = safeWebUrl(review.url);
    // A review Chat can show step by step opens there; the card's own link
    // goes on to GitHub for the full log.
    const inChat = Array.isArray(review.steps) && review.steps.length && ['reviewing', 'failed'].includes(review.state);
    const chip = inChat
      ? `<button type="button" class="pr-chip pr-zerohands" data-outcome="${outcome}" data-show-review aria-label="${esc(label)}: show the review's steps in Chat">${mark}${esc(label)}</button>`
      : href
      ? `<a class="pr-chip pr-zerohands" data-outcome="${outcome}" href="${esc(href)}" target="_blank" rel="noopener" aria-label="${esc(label)}: open the Zerohands run on GitHub">${mark}${esc(label)}${EXTERNAL_ICON}</a>`
      : `<span class="pr-chip pr-zerohands" data-outcome="${outcome}">${mark}${esc(label)}</span>`;
    const running = review.state === 'reviewing' && Array.isArray(review.running) ? review.running.filter(Boolean) : [];
    // A pass names how many suggestions it left optional; Chat's PR card lists them.
    const optional = suggestionsOf(review).length;
    const details = [reviewRisk(review), optional ? plural(optional, 'optional suggestion') : ''].filter(Boolean);
    const sub = running.length
      ? `<span class="pr-zerohands-running">${running.map(name => `<b>${esc(name)}</b> running`).join(' · ')}</span>`
      : details.length ? `<span class="pr-zerohands-running">${esc(details.join(' · '))}</span>` : '';
    return chip + sub;
  }

  // The checks the run's agent reported, above the description they back up.
  function verificationHtml(run, state) {
    state.verificationHtml = state.verification ? checksSectionHtml(run.id, state.verification,
      { open: state.verificationOpen, passedOpen: state.verificationPassedOpen, sent: state.requestedFixes,
        canApply: run.meta?.phase === 'ship-review' && run.meta.status === 'awaiting-gate' && chatTabAvailable(run),
        working: chatWorkingOn(run.id) ?? agentWorking(run.meta || {}) }) : '';
    if (state.preDraft && !state.verification?.checks?.some(check => check.deployment || check.database)) state.verificationHtml = '';
    return state.verificationHtml;
  }

  // The agent reports checks as it works, so every refresh of the panel asks
  // again. The section repaints alone: painting the panel remounts the editor.
  async function loadVerification(run, state) {
    if (state.verificationLoading) return;
    state.verificationLoading = true;
    const response = await fetch(`/api/runs/${encodeURIComponent(run.id)}/checks`, { cache: 'no-store', signal: state.loads.signal }).catch(() => null);
    const data = response?.ok ? await response.json().catch(() => null) : null;
    state.verificationLoading = false;
    if (!data || shownState !== state) return;
    state.verification = data;
    clearTimeout(state.rolloutPoll);
    if (data.checks?.some(check => check.deployment && check.status === 'running')) {
      // An adapter can finish without changing the run list or the draft.
      state.rolloutPoll = setTimeout(() => {
        if (shownState === state && !state.loads.signal.aborted) loadVerification(shownRun, state);
      }, 2000);
    }
    const host = body.querySelector('.pr-verification-host');
    const was = state.verificationHtml;
    if (!host || verificationHtml(shownRun, state) === was) return;
    const held = host.contains(document.activeElement);
    const active = document.activeElement;
    const passedFocused = held && Boolean(active?.closest('.pr-verification-passed-head'));
    const scroll = body.scrollTop;
    const rollout = held && active.closest('[data-rollout]')?.dataset.rollout;
    // Only what the reader folded or opened carries over; the rest takes the new default.
    const expanded = new Map([...host.querySelectorAll('[data-rollout]')]
      .filter(el => !el.dataset.startOpen || String(el.open) !== el.dataset.startOpen)
      .map(el => [el.dataset.rollout, el.open]));
    const ticket = held && active.closest('.linear-finding')?.dataset.ticket;
    const control = active?.matches('.linear-link') ? '.linear-link' : active?.matches('.linear-ticket') ? '.linear-ticket' : 'summary';
    const opened = new Set([...host.querySelectorAll('.linear-comparison[open]')]
      .map(el => el.closest('.linear-finding').dataset.ticket));
    host.innerHTML = state.verificationHtml;
    const empty = body.querySelector('[data-no-draft]');
    if (empty) empty.hidden = !!state.verificationHtml;
    for (const el of host.querySelectorAll('[data-rollout]')) {
      if (expanded.has(el.dataset.rollout)) el.open = expanded.get(el.dataset.rollout);
      if (el.dataset.rollout === rollout) el.querySelector('summary').focus({ preventScroll: true });
    }
    body.scrollTop = scroll;
    for (const el of host.querySelectorAll('.linear-finding')) {
      if (opened.has(el.dataset.ticket)) el.querySelector('details').open = true;
    }
    if (held && !host.contains(document.activeElement)) {
      const target = (passedFocused && host.querySelector('.pr-verification-passed-head'))
        || (ticket && host.querySelector(`.linear-finding[data-ticket="${CSS.escape(ticket)}"] ${control}`));
      (target || host.querySelector('.pr-verification-head'))?.focus({ preventScroll: true });
    }
  }

  async function historyRequest(run, state, suffix = '') {
    const url = `/api/runs/${encodeURIComponent(run.id)}/earlier-deliveries${suffix}`;
    try {
      const response = await fetch(url, { cache: 'no-store', signal: state.loads.signal });
      if (response.ok) return await response.json();
    } catch { /* An aborted panel has no result to show. */ }
    return null;
  }

  async function loadHistory(run, state, history) {
    const rows = await historyRequest(run, state);
    if (shownState !== state || state.history !== history) return;
    history.rows = rows || {};
    history.failed = !rows;
    showRound(shownRun, state);
  }

  function historyLink(url) {
    const number = url.match(/github\.com\/[^/]+\/[^/]+\/pull\/(\d+)/)?.[1];
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open PR${number ? ' #' + number : ''}${EXTERNAL_ICON}</a>`;
  }

  async function findEarlierPr(run, state, round) {
    const history = state.history;
    const row = history.rows[round];
    if (!row?.canFind || row.busy) return;
    row.busy = true;
    row.error = '';
    const refresh = () => {
      const item = body.querySelector(`[data-history-round="${round}"]`);
      if (!item) return;
      const focused = item.querySelector('[data-find-pr]') === document.activeElement;
      item.innerHTML = archiveHeader(history, history.entries.find(entry => entry.round === round));
      if (focused) item.querySelector('a, button')?.focus({ preventScroll: true });
    };
    refresh();
    const result = await historyRequest(run, state, `/${round}/pr`);
    if (shownState !== state || history !== state.history) return;
    row.busy = false;
    row.url = safeWebUrl(result?.url);
    if (!row.url) row.error = result?.error || 'GitHub lookup failed. Try again.';
    refresh();
  }

  function archiveHeader(history, { round, mergeCommit, branch, prUrl }) {
    const row = history.rows?.[round];
    const href = safeWebUrl(prUrl) || row?.url;
    const parts = [];
    if (branch) parts.push(`<code title="${esc(branch)}">${esc(branch)}</code>`);
    if (mergeCommit) parts.push(`<code title="${esc(mergeCommit)}">${esc(mergeCommit.slice(0, 7))}</code>`);
    if (href) parts.push(historyLink(href));
    else if (row?.canFind) {
      parts.push(`<button type="button" data-find-pr="${round}" aria-label="Find PR for round ${round}"${row.busy ? ' aria-disabled="true"' : ''}>${row.busy ? 'Finding PR…' : 'Find PR'}</button>`);
    }
    return `<div class="pr-head-row"><span class="pr-branch-names">${parts.join(' · ')}</span><span class="pr-autosave">Read-only</span></div>
      ${row?.error ? `<span class="pr-error" role="status">${esc(row.error)}</span>` : ''}`;
  }

  function archiveHtml(history, entry) {
    const { round } = entry;
    const text = history.rows?.[round]?.description;
    const message = history.failed ? 'Couldn’t load saved descriptions.'
      : history.rows ? 'No saved description for this round.' : 'Loading saved description…';
    return `<header class="pr-head" data-history-round="${round}">${archiveHeader(history, entry)}</header>
      <div class="pr-content">${text
        ? descriptionHtml(text, archivedDescriptionHtml(history.runId, round, text))
        : `<p class="run-diff-note" role="status">${message}</p>`}</div>`;
  }

  function mountRounds(run, state, entries, key) {
    const current = currentRound(entries);
    const history = { entries, key, current, runId: run.id, scroll: new Map() };
    state.history = history;
    body.replaceChildren(live);
    live.hidden = false;
    if (!entries.length) return;
    const options = [current, ...entries.map(entry => entry.round).sort((a, b) => b - a)];
    body.insertAdjacentHTML('afterbegin', `<div class="pr-round-picker">
      <orc-select size="compact" aria-label="Pull request round">${options.map(round =>
        `<option value="${round}">Round ${round}${round === current ? ' · Current' : ''}</option>`).join('')}</orc-select></div>`);
    history.picker = body.querySelector('.pr-round-picker orc-select');
    history.picker.addEventListener('change', () => {
      history.picked = Number(history.picker.value);
      showRound(shownRun, state);
    });
    archive.hidden = true;
    body.append(archive);
    loadHistory(run, state, history);
  }

  function showRound(run, state) {
    const { history, working } = state;
    const round = selectedRound(history, working);
    const entry = history.entries.find(item => item.round === round);
    const changed = history.visible !== round;
    if (changed && history.visible) history.scroll.set(history.visible, body.scrollTop);
    history.visible = round;
    if (history.picker && history.picker.value !== String(round)) history.picker.value = String(round);
    const warning = entry && history.rows?.[round]?.description
      ? `<strong>Round ${round}’s description is out of date.</strong>` : '';
    if (working) {
      body.querySelector('.pr-round p').innerHTML = warning
        ? `${warning} A new draft replaces it at Ship.`
        : `The pull request draft for Round ${working.round} will appear here at Ship.`;
    }
    live.hidden = !!entry;
    archive.hidden = !entry;
    // A progress update must not replace the description someone is reading.
    if (entry && (changed || history.renderedRows !== history.rows)) {
      archive.innerHTML = `<p class="pr-previous-note">${warning}</p>` + archiveHtml(history, entry);
      history.renderedRows = history.rows;
    }
    if (entry) archive.querySelector('.pr-previous-note').hidden = !!working || !warning;
    else if (changed) archive.replaceChildren();
    syncFooter(run, state);
    if (changed) body.scrollTop = history.scroll.get(round) || 0;
  }

  // A round's saved description, drawn like the live one. Starting the next
  // round moved that round's files into its archive, so a path into this run
  // resolves there and never to a newer file at the same path.
  function archivedDescriptionHtml(runId, round, text) {
    const template = document.createElement('template');
    template.innerHTML = renderPrMarkdown(text, { allowRelative: true });
    const root = template.content;
    sanitizePrDom(root, { allowRelative: true });
    const archive = `.deliveries/round-${round}/`;
    const own = fileUrl(runId, '');
    root.querySelectorAll('img[src], a[href]').forEach(el => {
      const attr = el.hasAttribute('src') ? 'src' : 'href';
      const raw = el.getAttribute(attr);
      const served = runsDirUrl(raw);
      if (!served.startsWith(own)) {
        el.setAttribute(attr, artifactUrl(raw, runId, archive + 'pr-body.md'));
        return;
      }
      const path = decodeURIComponent(served.slice(own.length));
      el.setAttribute(attr, fileUrl(runId, path.startsWith('.deliveries/') ? path : archive + path));
    });
    externalizeLinks(root);
    return template.innerHTML;
  }

  function descriptionHtml(text, markdown) {
    return `<section class="pr-description" aria-label="Description">
      <div class="pr-body-host">${bodyBarHtml('Description', text)}<div class="md">${markdown}</div></div></section>`;
  }

  // The PR body as its author wrote it, folded by default under the verdict
  // so the review's own findings still lead.
  function authorDescriptionHtml(run, state, pr) {
    const title = pr.author ? `Author's description · ${pr.author}` : "Author's description";
    const body = pr.body?.trim() ? pr.body : '_No description provided._';
    return sectionHtml(state, 'review-description', title,
      `<div class="rr-author-body md">${renderPrMarkdown(body, { runId: run.id, prUrl: state.url })}</div>`);
  }

  // A review of a PR: its recap leads, with the author's description folded
  // under the verdict, and what GitHub says about the PR (reviewers, labels,
  // CI) waits in one collapsed section at the foot.
  function reviewSummaryHtml(run, state) {
    const recap = state.recap;
    const pr = state.detail;
    const description = pr ? authorDescriptionHtml(run, state, pr) : '';
    let out = '';
    if (recap?.model) {
      const draft = prDraftFile(run) ? state.draft?.model ?? null : null;
      const { card, sections } = reviewRecapParts(run.id, recap.model, { draft, status: run.meta?.status });
      out += card + description + sections.map(part => sectionHtml(state, part.id, part.title, part.html)).join('');
    } else {
      if (recap?.error) {
        out += `<p class="pr-error" role="status">Couldn't load the review: ${esc(recap.error)}</p>`;
      } else if (!recap?.loading) {
        out += '<p class="pr-none rr-pending" role="status">The review will appear here when it is published.</p>';
      }
      out += description;
    }
    if (pr) {
      const checks = pr.checks.length ? `<dt>CI</dt><dd><ul class="pr-checks">${pr.checks.map(checkItemHtml).join('')}</ul></dd>` : '';
      out += sectionHtml(state, 'github', 'On GitHub', `<dl class="pr-meta-rows rr-github">${githubRowsHtml(run, state, pr)}${checks}</dl>`);
    } else if (state.error) {
      out += prErrorHtml(state.error);
    }
    return out;
  }

  function githubRowsHtml(run, state, pr) {
    const reviewers = pr.reviewers.length
      ? pr.reviewers.map(reviewerChip).join('')
      : '<span class="pr-none">None</span>';
    const post = (run.meta?.slackReviewPosts || []).find(item => item.prUrl === state.url);
    const slack = post ? `<dt>Slack</dt><dd>${slackHtml(post)}</dd>` : '';
    const labels = pr.labels.length
      ? pr.labels.map(label => `<span class="pr-chip">${esc(label)}</span>`).join('')
      : '<span class="pr-none">None</span>';
    const zerohandsChip = pr.zerohands ? zerohandsHtml(pr.zerohands) : '';
    const zerohands = zerohandsChip ? `<dt>Zerohands</dt><dd>${zerohandsChip}</dd>` : '';
    return `<dt>Reviewers</dt><dd>${reviewers}</dd>${zerohands}${slack}<dt>Labels</dt><dd>${labels}</dd>`;
  }

  function checkItemHtml(check) {
    const href = safeWebUrl(check.url);
    return `<li class="pr-check pr-check-${esc(check.outcome)}">` +
      `<span class="pr-check-outcome">${esc(check.outcome)}</span>` +
      (href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(check.name)}</a>` : `<span>${esc(check.name)}</span>`) +
      '</li>';
  }

  function prErrorHtml(error) {
    const errorHtml = esc(error).replace(
      'Settings → Account',
      '<a href="#settings/account/github">Settings → Account</a>',
    );
    const period = /[.!?]$/.test(error.trim()) ? '' : '.';
    return `<p class="pr-error" role="status">Couldn't read the pull request: ${errorHtml}${period} <button type="button" data-pr-retry>Try again</button></p>`;
  }

  function summaryHtml(run, state, paths, editable) {
    if (isLocalReviewRun(run.meta)) return reviewSummaryHtml(run, state);
    const pr = state.detail;
    let out = '';
    const verification = `<div class="pr-verification-host">${verificationHtml(run, state)}</div>`;
    if (pr) {
      out += `<dl class="pr-meta-rows">${githubRowsHtml(run, state, pr)}</dl>`;
      out += verification;
      out += descriptionHtml(pr.body, renderPrMarkdown(pr.body.trim() ? pr.body : '_No description provided._', { runId: run.id, prUrl: state.url }));
      const checks = pr.checks.length
        ? `<ul class="pr-checks">${pr.checks.map(checkItemHtml).join('')}</ul>`
        : '<p class="pr-none">No checks reported.</p>';
      out += sectionHtml(state, 'checks', 'Checks', checks);
      return out;
    }
    if (state.error) out += prErrorHtml(state.error);
    out += verification;
    for (const path of paths) {
      const slug = path === 'pr-body.md' ? null : prBodySlug(path);
      const title = slug ? `Description (${slug})` : 'Description';
      out += `<section class="pr-description" aria-label="${esc(title)}">
        <div class="pr-body-host" data-body="${esc(path)}" data-title="${esc(title)}" aria-busy="true"></div></section>`;
    }
    return out;
  }

  async function loadBodies(run, state, paths, editable, previousEditors, signal) {
    for (const path of paths) {
      const host = live.querySelector(`.pr-body-host[data-body="${CSS.escape(path)}"]`);
      if (!host) continue;
      const pending = pendingPrBodySaves.get(prBodySaveKey(run.id, path));
      const previous = previousEditors.get(path)?.save;
      let save = editable ? pending ?? previous : null;
      let text = save?.text;
      const size = run.files.find(file => file.path === path)?.size ?? null;
      if (!save) {
        if (pending) await pending.request;
        if (signal.aborted) return;
        text = await readPrBody(run.id, path, signal);
      }
      if (signal.aborted) return;
      host.removeAttribute('aria-busy');
      if (text === null) { host.innerHTML = '<p class="pr-error" role="status">Couldn\'t load this body.</p>'; continue; }
      if (editable) {
        save ??= newPrBodySave(run.id, path, text, size, updateDelivery);
        const getStatus = paths.length === 1 ? () => live.querySelector('.pr-head .pr-body-save') : null;
        const onStatusChange = paths.length > 1 ? () => syncHeadSaveStatus(state, editable) : null;
        const handle = mountPrBodyEditor(host, run.id, path, save, updateDelivery, { getStatus, onStatusChange });
        state.editors.set(path, { media: mediaSignature(run), handle, save });
        if (paths.length > 1) syncHeadSaveStatus(state, editable);
      } else {
        host.innerHTML = bodyBarHtml(host.dataset.title, text) +
          `<div class="md">${renderPrMarkdown(text, { allowRelative: true })}</div>`;
        const md = host.querySelector('.md');
        if (md) sanitizePrDom(md, { allowRelative: true });
        bindFileReferences(host, run.id);
        resolveRelativeUrls(host, run.id, path);
        externalizeLinks(host);
        state.editors.set(path, { size, media: mediaSignature(run) });
      }
      updateDelivery(run.id);
    }
  }

  async function loadStat(run, state) {
    const patch = run.files.find(file => file.path === 'diff.patch');
    const key = patch ? `${run.id}:${patch.size}` : null;
    if (key === state.statKey) return false;
    state.statKey = key;
    state.stat = null;
    if (!patch) return true;
    const files = await loadRunDiffFiles(run);
    if (state.loads.signal.aborted || shownState !== state || state.statKey !== key) return false;
    state.stat = files === null ? null : prDiffStatFromFiles(files);
    return true;
  }

  async function loadDetail(run, state, url, force = false) {
    if (!force && state.url === url && Date.now() - state.detailAt < 30_000) return false;
    state.url = url;
    state.detailAt = Date.now();
    const response = await fetch(`/api/runs/${encodeURIComponent(run.id)}/pull-request?${new URLSearchParams({ url })}`,
      { signal: state.loads.signal }).catch(() => null);
    const data = response ? await response.json().catch(() => null) : null;
    if (shownState !== state || !resolvePrUrls(shownRun.meta).urls.includes(url) || state.url !== url) return false;
    state.switching = false;
    if (response?.ok && data) { state.detail = data; state.error = null; }
    else { state.detail = null; state.error = data?.error || "Orc couldn't reach the host"; }
    return true;
  }

  prPanelSheet?.addEventListener('change', () => {
    if (!shownRun || !shownState) return;
    syncFooter(shownRun, shownState);
    // Apply any pending save to the new frame after Chat switches layouts.
    queueMicrotask(() => { if (shownRun) updateDelivery(shownRun.id); });
  });

  function syncFooter(run, state) {
    if (!footer) return;
    if (state.preDraft || !prFooterEligible(run)) {
      footer.hidden = true;
      delete footer.dataset.footerKey;
      footer.replaceChildren();
      return;
    }
    const merging = shipMergingLabel(run.meta);
    const footerKey = JSON.stringify([run.id, merging, isPrDeliveryReady(run.meta)]);
    if (footer.dataset.footerKey !== footerKey || !footer.firstChild) {
      footer.dataset.footerKey = footerKey;
      footer.innerHTML = `<div class="pr-delivery-slot">${merging ? shipMergingButtonHtml(merging) : `<iframe class="pr-delivery" title="Delivery actions" src="/runs/${encodeURIComponent(run.id)}/pr-delivery"></iframe>`}</div>`;
    }
    footer.hidden = state.history.visible !== state.history.current;
  }

  function roundHtml({ round, label, since, branch }) {
    const time = since === null ? '' : ` for <span data-round-since="${since}">${esc(formatElapsed(Date.now() - since))}</span>`;
    return `<section class="pr-round" aria-label="Round ${round}">
      <span class="status-spinner" aria-hidden="true"></span>
      <div class="pr-round-main">
        <div class="pr-round-head"><strong role="status">Round ${round} in progress</strong><span class="pr-round-time">${esc(label)}${time}</span></div>
        <p></p>
        ${branch ? `<div class="pr-round-foot"><code title="${esc(branch)}">${esc(branch)}</code><button type="button" data-round-changes aria-controls="run-diff">View changes so far</button></div>` : ''}
      </div>
    </section>`;
  }

  // Only the timer's own text changes each second: a repaint would drop focus.
  // It stops when the card goes or the panel hides, and the next sync restarts it.
  let roundTimer = 0;
  function stopRoundTimer() {
    clearInterval(roundTimer);
    roundTimer = 0;
  }
  function tickRound() {
    const time = body.querySelector('[data-round-since]');
    if (!time || !body.offsetParent) { stopRoundTimer(); return; }
    time.textContent = formatElapsed(Date.now() - Number(time.dataset.roundSince));
    roundTimer ||= setInterval(tickRound, 1000);
  }

  function paint(run, state, paths, editable) {
    const scrollTop = body.scrollTop;
    const previousRound = state.history.visible;
    const previousEditors = retireEditors(state);
    for (const [path, entry] of previousEditors) {
      if (editable && entry.handle?.pending()) previousEditors.set(path, { save: entry.save });
      else previousEditors.delete(path);
    }
    const preDraft = !paths.length && !resolvePrUrls(run.meta).urls.length && !isLocalReviewRun(run.meta);
    if (state.preDraft && !preDraft) state.history.picked = state.history.current;
    state.preDraft = preDraft;
    state.working = preDraft && roundInProgress(run, state.history.entries);
    body.querySelector(':scope > .pr-round')?.remove();
    if (state.working) live.insertAdjacentHTML('beforebegin', roundHtml(state.working));
    if (preDraft) {
      const [note, why] = PR_DRAFT_OVER_STATUSES.includes(run.meta?.status)
        ? ['No pull request', 'This run finished without one.']
        : [state.history.entries.length ? 'No pull request for this round yet' : 'No pull request yet', 'Its draft shows here when the run reaches Ship.'];
      const checks = `<div class="pr-verification-host">${verificationHtml(run, state)}</div>`;
      live.innerHTML = state.working ? checks
        : `${checks}<div data-no-draft${state.verificationHtml ? ' hidden' : ''} class="run-diff-note" role="status"><p><strong>${note}</strong></p><p class="run-diff-why">${why}</p></div>`;
      showRound(run, state);
      if (previousRound === state.history.visible) body.scrollTop = scrollTop;
      return;
    }
    const content = summaryHtml(run, state, paths, editable);
    const urls = resolvePrUrls(run.meta).urls;
    const url = prUrlFor(run, urls);
    const switcher = switcherHtml(urls, url);
    const focusedPr = body.querySelector('.pr-switch [data-pr-index]:focus')?.dataset.prIndex;
    // A picked PR replaces the whole tab, so the last one's drafts never show while it loads.
    if (state.switching && !state.detail && !state.error) {
      live.innerHTML = switcher + '<div class="run-diff-note" role="status"><p>Loading pull request…</p></div>';
    } else {
      live.innerHTML = switcher + headHtml(run, state, editable, { multiBody: paths.length > 1 }) + `<div class="pr-content">${content}</div>`;
    }
    if (focusedPr !== undefined) body.querySelector(`.pr-switch [data-pr-index="${focusedPr}"]`)?.focus({ preventScroll: true });
    showRound(run, state);
    if (state.switching && !state.detail && !state.error) return;
    live.querySelectorAll('.pr-content .md').forEach(node => {
      sanitizePrDom(node, { allowRelative: false });
      bindFileReferences(node, run.id);
      externalizeLinks(node);
    });
    if (previousRound === state.history.visible) body.scrollTop = scrollTop;
    if (!state.detail) {
      bodyLoads = new AbortController();
      loadBodies(run, state, paths, editable, previousEditors, bodyLoads.signal);
    }
    updateDelivery(run.id);
  }

  // An editor keeps its text across polls; only a body rewritten from outside
  // (the agent regenerating it) while nobody is typing remounts it.
  async function bodiesChangedOutside(run, state) {
    const media = mediaSignature(run);
    for (const [path, entry] of state.editors) {
      const size = run.files.find(file => file.path === path)?.size ?? null;
      if (size === (entry.save ? entry.save.size : entry.size) && media === entry.media) continue;
      if (entry.handle?.pending()) continue;
      if (!entry.save || media !== entry.media) return true;
      // A poll started before autosave can report the old size after the write.
      // Replacing the live editor discards its selection and undo history.
      const savedText = entry.save.savedText;
      const text = await readPrBody(run.id, path, state.loads.signal);
      if (state.editors.get(path) !== entry || entry.handle.pending() || entry.save.savedText !== savedText) continue;
      if (text !== null && text !== savedText) return true;
    }
    return false;
  }

  prPanelShow = async run => {
    prPanelRetire(run.id);
    const state = shownState ??= { loads: new AbortController(), closed: new Set(['checks', 'github', 'review-description']), url: null,
      detail: null, detailAt: 0, error: null, stat: null, statKey: null, editors: new Map(),
      requestedFixes: new Map(), verification: null, verificationOpen: null, verificationPassedOpen: false, verificationHtml: '', verificationLoading: false };
    const paths = prBodyPaths(run);
    const urls = resolvePrUrls(run.meta).urls;
    const editable = prBodyEditable(run);
    // A review's recap and your drafted review load on their own; each
    // arrival repaints the panel if this run is still the one shown.
    let recapKey = '';
    if (isLocalReviewRun(run.meta)) {
      const repaint = () => {
        if (shownRun?.id !== run.id) return;
        paintedSignature = null;
        prPanelShow(shownRun);
      };
      state.recap = loadReviewRecap(run, repaint);
      state.draft = prDraftFile(run) ? loadPrReview(run, repaint) : null;
      const draft = state.draft?.model;
      recapKey = JSON.stringify([state.recap.key, state.recap.loading, Boolean(state.recap.model), state.recap.error,
        draft?.state, draft?.posted?.event, (draft?.comments || []).filter(comment => comment.kept).length]);
    } else {
      state.recap = state.draft = null;
    }
    // A review or a Slack reaction the host noticed is news the cached PR read lacks.
    const reviewKey = JSON.stringify([run.meta?.prReview?.state, (run.meta?.slackReviewPosts || []).map(post => post.state)]);
    if (state.reviewKey !== undefined && state.reviewKey !== reviewKey) state.detailAt = 0;
    state.reviewKey = reviewKey;
    const deliveryKey = JSON.stringify([
      run.meta?.shipAction || '',
      Boolean(run.meta?.mergeQueued),
      Boolean(run.meta?.mergeQueueConflict),
      Boolean(run.meta?.mergeCheckoutWait),
      run.meta?.mergeWaitingOn?.runId || '',
      Boolean(run.meta?.mergeConflict?.resolutionPending),
    ]);
    const deliveryChanged = state.deliveryKey !== undefined && state.deliveryKey !== deliveryKey;
    state.deliveryKey = deliveryKey;
    // Names behind a Slack reaction repaint the panel without a new PR read.
    const slackBy = (run.meta?.slackReviewPosts || []).map(post => post.by || []);
    const url = urls.length ? prUrlFor(run, urls) : null;
    const entries = (!isLocalReviewRun(run.meta) && Array.isArray(run.meta?.deliveryHistory) ? run.meta.deliveryHistory : [])
      .filter(item => item && typeof item === 'object').map((item, index) => ({
        round: Number.isInteger(item.round) && item.round > 0 ? item.round : index + 1,
        mergeCommit: typeof item.mergeCommit === 'string' ? item.mergeCommit.trim() : '',
        branch: typeof item.branch === 'string' ? item.branch.trim() : '',
        prUrl: item.prUrl,
      }));
    const historyKey = JSON.stringify(entries);
    if (state.history?.key !== historyKey) {
      mountRounds(run, state, entries, historyKey);
    }
    const signature = JSON.stringify([run.id, paths, urls, url, editable, run.meta?.phase, run.meta?.status, isPrDeliveryReady(run.meta), shipMergingLabel(run.meta), reviewKey, slackBy, historyKey, recapKey,
      !paths.length && !urls.length && roundInProgress(run, entries)]);
    const fresh = signature !== paintedSignature;
    shownRun = run;
    paintedSignature = signature;
    const bodyChanged = !fresh && !state.detail && await bodiesChangedOutside(run, state);
    if (shownState !== state || shownRun !== run || paintedSignature !== signature) return;
    if (fresh || bodyChanged) {
      paint(run, state, paths, editable);
    } else {
      if (deliveryChanged) {
        footer?.querySelector('.pr-delivery')?.contentWindow?.location.reload();
      }
      if (!state.detail && isLocalReviewRun(run.meta)) {
        const titleEl = body.querySelector('.pr-title');
        const nextTitle = run.meta?.review?.prTitle || run.meta?.title || run.id;
        if (titleEl && titleEl.textContent !== nextTitle) titleEl.textContent = nextTitle;
      }
      syncFooter(run, state);
    }
    tickRound();
    updateDelivery(run.id);
    loadVerification(run, state);
    const statChanged = !urls.length && await loadStat(run, state);
    const detailChanged = urls.length > 0 && await loadDetail(run, state, url);
    if (shownState !== state || paintedSignature !== signature) return;
    if (detailChanged || (statChanged && !body.querySelector('.pr-body-editor, .pr-body-host[aria-busy]'))) {
      paint(run, state, paths, editable);
    } else if (statChanged) {
      const headEl = live.querySelector('.pr-head');
      if (headEl) {
        const prevStatus = headEl.querySelector('.pr-autosave');
        const prevText = prevStatus?.textContent;
        const prevFailed = prevStatus?.hasAttribute('data-failed');
        headEl.outerHTML = headHtml(run, state, editable, { multiBody: paths.length > 1 });
        if (prevStatus) {
          const nextStatus = live.querySelector('.pr-head .pr-autosave');
          if (nextStatus && prevText !== undefined) {
            nextStatus.textContent = prevText;
            nextStatus.toggleAttribute('data-failed', Boolean(prevFailed));
          }
        }
      }
    }
  };

  // A plugin's relay heard from GitHub that this run's PR changed, and the
  // host has dropped its cached read (pr_changed in ui/serve.py): read it now
  // rather than when the 30-second wait runs out.
  onLiveEvent('pr-changed', event => {
    if (!shownState || !shownRun || !Array.isArray(event.runs) || !event.runs.includes(shownRun.id)) return;
    shownState.detailAt = 0;
    prPanelShow(shownRun);
  });

  async function requestDatabaseFix(button, state) {
    const token = button.dataset.databaseFix;
    if (state.requestedFixes.get(token)?.disabled || button.disabled) return;
    function update(text, disabled = true) {
      state.requestedFixes.set(token, { text, disabled });
      if (shownState !== state) return;
      const current = body.querySelector(`[data-database-fix="${CSS.escape(token)}"]`);
      if (!current) return;
      current.disabled = disabled;
      current.parentElement.querySelector('[role=status]').textContent = text;
    }
    update('Sending to this run…');
    try {
      const response = await fetch(`/runs/${encodeURIComponent(shownRun.id)}/chat-send`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ databaseFix: token }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        update(result.error || 'Unable to send. Check Chat before retrying.',
          result.retryable === false || response.status === 409);
        return;
      }
      update(result.queued ? 'Queued in this run.' : 'Sent to this run. Check Chat for progress.');
    } catch {
      update('Couldn’t confirm the request. Check Chat before retrying.');
    }
  }

  // An archived picture that is gone shows its caption, not a broken image.
  body.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.closest('.pr-archive .md')) return;
    const caption = document.createElement('span');
    caption.className = 'pr-history-missing';
    caption.textContent = image.alt.trim() || 'Picture not found';
    image.replaceWith(caption);
  }, true);

  body.addEventListener('toggle', event => {
    if (event.target.matches('.pr-verification-passed') && shownState) {
      shownState.verificationPassedOpen = event.target.open;
      verificationHtml(shownRun, shownState);
    }
  }, true);

  body.addEventListener('click', event => {
    const state = shownState;
    if (!state) return;
    const fix = event.target.closest('.pr-verification-host .database-preview [data-database-fix]');
    if (fix) return requestDatabaseFix(fix, state);
    const find = event.target.closest('[data-find-pr]');
    if (find) return findEarlierPr(shownRun, state, Number(find.dataset.findPr));
    if (event.target.closest('[data-show-review]')) {
      window.dispatchEvent(new CustomEvent('orc:show-pr-review', { detail: { runId: shownRun.id, url: state.url } }));
      return;
    }
    const segment = event.target.closest('.pr-switch [data-pr-index]');
    if (segment) {
      const url = resolvePrUrls(shownRun.meta).urls[Number(segment.dataset.prIndex)];
      if (!url || segment.getAttribute('aria-pressed') === 'true') return;
      pickedPr.set(shownRun.id, url);
      Object.assign(state, { detail: null, error: null, detailAt: 0, switching: true });
      prPanelShow(shownRun);
      return;
    }
    // The file count and a running round's link both open the diff.
    if (event.target.closest('.pr-stat, [data-round-changes]')) {
      revealDiffPanel('diff', { scope: 'branch' });
      // The button leaves with the Pull request tab, so focus goes to the tab it opened.
      document.getElementById('run-panel-tab-diff').focus();
      return;
    }
    const toggle = event.target.closest('.pr-section-toggle, .pr-verification-head');
    if (toggle) {
      const id = toggle.dataset.section;
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      body.querySelector(`[data-section-body="${CSS.escape(id)}"]`).hidden = !open;
      if (id === 'verification') {
        state.verificationOpen = open;
        verificationHtml(shownRun, state);
      } else if (open) state.closed.delete(id);
      else state.closed.add(id);
      return;
    }
    if (event.target.closest('[data-open-your-review]')) {
      openYourReview(shownRun);
      return;
    }
    const ask = event.target.closest('[data-rr-ask]');
    if (ask) {
      askAboutFinding(shownRun, ask);
      return;
    }
    if (event.target.closest('[data-pr-retry]')) {
      state.detailAt = 0;
      paintedSignature = null;
      prPanelShow(shownRun);
    }
  });

})();
