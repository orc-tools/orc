// Pull request reads the published description or the run's local Markdown.
// A local save never authorises an update to GitHub.
import { syncDeliveryWidth, watchDeliveryFrame } from './delivery-frame.js';
import { mountChangesNotes, revealChangesCaret } from './changes-notes.js';
import { changesPictures, showReadmes } from './changes-pictures.js';
import { readEvidence } from './ship-offer.js';
import { chatTabAvailable, formatElapsed, mediaKind, mediaReferencePath } from './chat-timeline.js';
import { CHAT_KEY, checkFixOptions, decideCheck, sendCheckFix, doneBarState, hideDoneBar } from './chat.js';
import { deliveryLine, doneBarHtml, resultSteps, settleFromBar, syncDoneBar } from './run-done.js';
import { uncoverChat, revealDiffPanel, chatWorkingOn, refresh, updatePrBody, prUpdateState } from './panel-navigation.js';
import { resolvePrUrls } from './pr-badge.js';
import { detailsTag } from './details-tag.js';
import { isPrImage, prImageUrl } from './pr-images.js';
import { formatDuration } from './activity-model.js';
import { LINEAR_MARK_SVG } from './agent-marks.js';
import { $, EXTERNAL_ICON, announce, artifactUrl, esc, externalizeLinks, fileUrl, focusControl, mediaSignature, prPushPending, resolveRelativeUrls, runById, runsDirUrl, prBodySlug, showToast } from './core.js';
import { fileReferenceLines, fileReferencePath } from './files-panel.js';
import { openFileLink } from './file-links.js';
import { loadStyle } from './lazy-css.js';
import { checkFindingsHtml, checksSectionHtml, panelFixes } from './run-checks.js';
import { readWalkthroughSummary, walkthroughKey, walkthroughSlides } from './qa-launch.js';
import { mountWalkthrough, walkthroughPictures, walkthroughView } from './changes-walkthrough.js';
import { foldPictures, foldSections, isSectionHeading, rememberRow, rowKey } from './changes-sections.js';
import { agentWorking, chatChecksReady, isLocalReviewRun, isReadOnlyRun, shipMergingButtonHtml, shipMergingLabel } from './run-presentation.js';
import { askAboutFinding, loadReviewRecap, openYourReview, reviewRecapParts } from './review-recap-panel.js';
import { loadPrReview, prDraftFile } from './pr-review-card.js';
import { loadRelatedLinks, placeRelatedLinks, relatedLinkSelector } from './related-links.js';
import { openRunAsset } from './secondary-screens.js';
import { hasRunShots, loadRunReadmes, runDiffFiles, runReadmes, runShotManifest } from './assets-state.js';
import { PR_BODY_LOCKED_STATUSES, PR_DRAFT_OVER_STATUSES, shipActionsAvailable, shipActionsKey, prBodyPaths, prFooterEligible, prPanelAvailable, prPanelSheet, sidePanelCoversChat, currentRound, selectedRound, roundInProgress } from './pr-panel-state.js';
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
  const linked = resolvePrUrls(meta, { observed: false }).urls;
  return (!linked.length || (linked.length === 1 && meta.prBody?.editable === true))
    && !isLocalReviewRun(meta)
    && meta.source !== 'pr'
    && !prPushPending(meta)
    && !PR_BODY_LOCKED_STATUSES.includes(meta.status);
}

// BEGIN TESTABLE: pull request presentation
const PR_STATE_LABELS = { open: 'Open', draft: 'Draft', merged: 'Merged', closed: 'Closed' };

function copyMarkdownButton(className, value) {
  return `<orc-copy-button class="${className}" variant="ghost" size="compact" value="${esc(value)}" aria-label="Copy markdown" title="Copy markdown">${COPY_ICON}<span class="sr-only">Copy markdown</span></orc-copy-button>`;
}

function bodyBarHtml(title, value, saveStatus = false) {
  return `<div class="pr-body-bar"><h3 class="pr-body-title">${esc(title)}</h3>` +
    (saveStatus ? '<span class="pr-body-save" role="status" aria-live="polite"></span>' : '') +
    `<div class="pr-body-actions">${saveStatus ? '' : '<button type="button" class="changes-edit" data-annotate aria-pressed="false" data-waiting>Annotate</button>'}${value == null ? '' : copyMarkdownButton('pr-copy', value)}</div></div>`;
}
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
  return runId && prUrl ? prImageUrl(src, prUrl, `/api/runs/${encodeURIComponent(runId)}/pull-request/asset`) : src;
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
// a clean <img> pointing at one of the PR's own pictures and drop every other tag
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
  if (!isPrImage(src, prUrl)) return '';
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
          if (details) return details.open
            ? `<orc-accordion class="pr-details"${details.expanded ? ' open' : ''}><span slot="summary">${esc(details.summary)}</span>\n`
            : '</orc-accordion>\n';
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
    openFileLink(runId, path, fileReferenceLines(code.textContent), () => root.isConnected && !signal?.aborted);
  };
  root.addEventListener('click', activate, { capture: true, signal });
  root.addEventListener('keydown', activate, { capture: true, signal });
  if (!editable) decorate();
}

function readPrBody(runId, path, signal) {
  return fetch(fileUrl(runId, path), { signal }).then(response => response.ok ? response.text() : null).catch(() => null);
}

async function savePrBody(runId, key, text, previousText) {
  const response = await fetch(`/runs/${encodeURIComponent(runId)}/pr-body`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: key, text, previousText }),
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
        const data = await savePrBody(runId, path, text, save.savedText);
        save.size = data.size;
        save.savedText = text;
        // The next update must name the digest for these bytes and pictures.
        if (resolvePrUrls(runById(runId)?.meta).urls.length) await refresh({ force: true });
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

// Milkdown and its code blocks turn every Tab into an indent, which edits the
// PR and never lets the keyboard out. Tab passes through instead, except in a
// list, table or code block someone has clicked or typed in. Escape hands Tab
// back there too, as code editors do.
function bindEditorTabExit(mountPoint, signal) {
  const options = { capture: true, signal };
  let passing = true;
  mountPoint.addEventListener('pointerdown', () => { passing = false; }, options);
  mountPoint.addEventListener('focusin', event => {
    if (event.target.matches('[role="textbox"], [contenteditable="true"]')) {
      event.target.setAttribute('aria-description', 'After editing a list, table or code block, press Escape and then Tab to leave it.');
    }
  }, options);
  mountPoint.addEventListener('keydown', event => {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    if (event.key !== 'Tab') {
      passing = event.key === 'Escape' && !event.isComposing;
      return;
    }
    const at = getSelection().anchorNode;
    const caret = at instanceof Element ? at : at?.parentElement;
    if (!passing && !event.target.closest('button, input') && caret?.closest('li, td, th, .cm-editor')) return;
    passing = true;
    mountPoint.querySelector('.milkdown-slash-menu')?.setAttribute('data-show', 'false');
    event.stopPropagation();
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
        bindEditorTabExit(mountPoint, signal);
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
    flush: () => saveTimer !== null || (save.message.startsWith('Save failed') && !save.locked) ? flushSave() : save.request,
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
  live.className = 'pr-live';
  const archive = document.createElement('div');
  archive.className = 'pr-archive';
  let shownRun = null;
  let shownState = null;
  // Follow a grouped link while earlier pictures and the notes dock settle.
  // The existing panel observer sees both, including pictures loaded lazily.
  let linked = null;
  const descriptionTop = target => target.getBoundingClientRect().top - body.getBoundingClientRect().top;
  function trackDescription(target, editing = false) {
    linked = { target, editing, top: body.scrollTop, height: body.clientHeight, targetTop: descriptionTop(target) };
  }
  function jumpToDescription(target, follow = true) {
    target.scrollIntoView();
    if (follow) trackDescription(target);
  }
  function selectDescription(state) {
    linked = null;
    const changed = state.destination !== body.dataset.destination;
    const path = state.destination = body.dataset.destination;
    // An explicit link still works mid-edit. Neither a refresh nor a
    // picture resizing should take the reader away from the editor.
    if (!path || live.hidden || (state.editing && !changed)) return;
    const target = live.querySelector(`[data-body="${CSS.escape(path)}"]`);
    if (target) jumpToDescription(target, !state.editing);
  }
  function syncPosition(resized) {
    if (linked) {
      const { target, editing, top, height, targetTop } = linked;
      // WebKit can clamp the scroll before the notes dock opens, or even
      // reset it on resize. A reader's scroll changes the screen position
      // by the scroll delta alone. Reflow above the link moves it in the
      // document as well, sometimes in the very same frame.
      const clamped = body.scrollTop < top
        && body.scrollTop >= body.scrollHeight - Math.max(height, body.clientHeight) - 2;
      const shift = descriptionTop(target) - targetTop;
      const moved = !clamped && body.clientHeight === height && Math.abs(shift) > 1
        && Math.abs(shift + body.scrollTop - top) <= 1;
      const destination = editing ? shownState.editing : body.dataset.destination;
      if (live.hidden || target.dataset.body !== destination || moved || (!editing && shownState.editing)) {
        linked = null;
        // Followed once: a later redraw must not take the reader back, and
        // pressing the same link again must.
        if (moved) {
          delete body.dataset.destination;
          delete shownState.destination;
        }
      } else if (resized && editing) {
        // Earlier sections can finish after editing starts. Keep the caret
        // at the same height, accounting for any native scroll anchoring.
        if (Math.abs(shift) > 1) body.scrollTop += shift;
        trackDescription(target, true);
      } else if (resized) jumpToDescription(target);
    }
  }
  body.addEventListener('scroll', () => syncPosition(false), { passive: true });

  // The keyboard belongs to the last editor, even during a check repaint
  // or the blur between pressing and releasing one of its actions.
  body.parentElement.addEventListener('focusin', ({ target }) => {
    if (!target.matches('textarea, input, [contenteditable]')) return;
    const reply = target.closest('.check-response');
    body.toggleAttribute('data-check-writing', !!reply);
    // A refresh can move a reply without resizing the list. Wait for its
    // selection and the reader's scroll position to have been restored.
    if (reply) requestAnimationFrame(revealCheckReply);
  });
  function revealCheckReply() {
    const field = document.activeElement;
    const reply = field?.closest('.check-response');
    if (!reply || !live.contains(reply) || !document.documentElement.hasAttribute('data-phone-keyboard')) return;
    // scrollIntoView can pan the whole page as the keyboard slides in.
    const port = body.getBoundingClientRect();
    // The check's name stays with its reply wherever both fit.
    const rows = [reply.closest('[data-check-id]'), reply, field].map(node => node?.getBoundingClientRect());
    const row = rows.find(rect => rect && rect.height <= port.height) || rows.at(-1);
    const gap = Math.min(4, Math.max(0, (port.height - row.height) / 2));
    if (row.top < port.top + gap) body.scrollTop += row.top - port.top - gap;
    else if (row.bottom > port.bottom - gap) body.scrollTop += row.bottom - port.bottom + gap;
    if (field.matches('textarea')) revealChangesCaret(field);
  }
  const resize = new ResizeObserver(() => {
    syncPosition(true);
    // Pictures above a focused reply can finish loading after the repaint.
    if (document.documentElement.hasAttribute('data-phone-keyboard')) return revealCheckReply();
    const reply = document.activeElement?.closest('.check-response');
    if (reply && live.contains(reply)) reply.scrollIntoView({ block: 'nearest' });
  });
  for (const element of [body, live, archive]) resize.observe(element);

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
    linked = null;
    state.readmes?.remove();
    bodyLoads?.abort();
    bodyLoads = null;
    const editors = state.editors;
    state.editors = new Map();
    for (const entry of editors.values()) entry.handle?.dispose();
  }

  prPanelRetire = runId => {
    if (!shownState || shownRun?.id === runId) return;
    const state = shownState;
    state.read?.abort();
    state.history?.clearPictures?.();
    shownRun = null;
    shownState = null;
    delete body.dataset.destination;
    paintedSignature = null;
    clearFooter();
    state.notes?.destroy();
    state.loads.abort();
    dropWalkthrough(state);
    retireEditors(state);
    stopRoundTimer();
    body.replaceChildren();
    live.replaceChildren();
    archive.replaceChildren();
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
    syncUpdateFooter(shownRun, shownState, saving);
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

  function headHtml(run, state) {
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
    const stat = pr ? { files: pr.changedFiles, additions: pr.additions, deletions: pr.deletions } : null;
    const head = pr ? pr.headBranch : meta.branch || '';
    const branches = pr
      ? `<code>${esc(pr.baseBranch)}</code>${ARROW_LEFT_ICON}<code>${esc(head)}</code>`
      : head ? `<code>${esc(head)}</code>` : '';
    const statHtml = diffStatButtonHtml(stat);
    const title = pr?.title || meta.review?.prTitle || meta.title || run.id;
    return `<header class="pr-head">
      ${crumb ? `<div class="pr-crumb">${crumb}</div>` : ''}
      <h2 class="pr-title">${esc(title)}</h2>
      ${branches || statHtml ? `<div class="pr-branches"><span class="pr-branch-names">${branches}</span>${statHtml}</div>` : ''}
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
    const mark = outcome === 'running' ? '<span class="status-spinner" aria-hidden="true"></span>'
      : reviewPassed(review) ? APPROVED_MARK : '';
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

  // One invitation per run, outside the editable markdown, even when several
  // repositories have their own descriptions. It leads: under the description
  // when there is one short enough to sit above it, else ahead of it.
  function placeWalkthrough(state) {
    const tour = state.walkthrough;
    const shown = live.querySelector('.changes-tour');
    const view = tour && tour.key !== null && !state.editing ? walkthroughView(shownRun, tour, Boolean(state.openPictures)) : null;
    if (!view) {
      // Without saved previews there is no Retry button. Let the next
      // refresh try the same revision again as it did before.
      if (tour?.failed && !state.editing) state.walkthrough = null;
      state.tourRedrawn = false;
      state.tourFocus = null;
      // Editing puts the same card back afterwards.
      if (!state.editing) dropWalkthrough(state);
      if (shown) keepPlace(() => shown.remove());
      return;
    }
    // Pictures already open on the page leave the panel without its own.
    const content = live.querySelector('.pr-content:not([aria-busy])');
    if (!content || state.openPictures === undefined) return;
    const key = JSON.stringify(view);
    const same = state.card?.key === key;
    if (shown && same) return;
    const held = shown?.contains(document.activeElement) ? document.activeElement : state.tourFocus;
    // Kept until the control is back, in case this card is replaced first too.
    state.tourFocus = held;
    const last = state.card;
    if (!same) {
      state.card = Object.assign(mountWalkthrough(shownRun, view, last), { key });
      last?.destroy();
    }
    const { card } = state, panel = card.node;
    // A card with no height to take over takes its room in the page once,
    // when its first pictures are drawn.
    const first = !same && !last?.height && view.pictures.length > 0;
    if (first) panel.classList.add('changes-tour-loading');
    // A redraw kept the scroll position the panel was part of, so putting the
    // panel back must not move the page a second time.
    const back = state.tourRedrawn && !shown;
    state.tourRedrawn = false;
    (back ? holdScroll : keepPlace)(() => {
      shown?.remove();
      const text = live.querySelector('.pr-body-host > .md');
      const short = text?.matches('.changes-lead') || (!state.openPictures && !text?.querySelector('h1, h2, h3, h4, table, img'));
      const title = content.querySelector(':scope > .pr-body-bar');
      const screen = content.querySelector('.changes-screen');
      // With no description the title leads, then the panel, then its pictures.
      if (!text && title && !(screen && screen.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING)) title.after(panel);
      else if (!text) content.prepend(panel);
      else if (short) text.after(panel);
      else text.before(panel);
    });
    const refocus = () => {
      if (held && document.activeElement === document.body) card.takeFocus(held);
    };
    // The slider is hidden until its pictures are drawn, so it waits for them.
    if (!first && !held?.matches('input')) refocus();
    card.ready.then(() => {
      const reveal = () => panel.classList.remove('changes-tour-loading');
      const current = state.card === card && panel.isConnected;
      if (first && current) keepPlace(reveal);
      else reveal();
      if (!current) return;
      refocus();
      state.tourFocus = null;
    });
  }

  function dropWalkthrough(state) {
    state.card?.destroy();
    state.card = null;
  }

  // The card goes on from the picture and mode full screen was left in.
  document.addEventListener('orc:walkthrough-closed', ({ detail }) => {
    if (shownRun?.id === detail.run) shownState.card?.follow(detail.picture, detail.compare);
  });

  function holdScroll(change) {
    const { scrollTop } = body;
    change();
    body.scrollTop = scrollTop;
  }

  // Evidence can arrive after someone starts reading. WebKit has no scroll
  // anchoring, so keep the text under their eyes where it is.
  function keepPlace(change) {
    if (body.scrollTop <= 0 || body.dataset.destination) return change();
    const top = body.getBoundingClientRect().top;
    const under = nodes => [...nodes].find(node => !node.matches('.pr-description, .changes-tour')
      && node.getClientRects().length && node.getBoundingClientRect().bottom > top);
    // Rows come and go inside one container, so go down to the line being
    // read. The change can replace it, and then what held it stands in.
    const reading = [];
    for (let node = under(live.querySelectorAll('.pr-body-host > *, .pr-content > *')); node; node = under(node.children)) {
      reading.unshift({ node, y: node.getBoundingClientRect().top });
    }
    if (!reading.length) return change();
    body.style.overflowAnchor = 'none';
    change();
    const kept = reading.find(({ node }) => node.isConnected && node.getClientRects().length);
    if (kept) body.scrollTop += kept.node.getBoundingClientRect().top - kept.y;
    requestAnimationFrame(() => { body.style.overflowAnchor = ''; });
  }

  function placeLinks(run) {
    // A review has no description bar of its own, so its header holds them.
    const home = live.querySelector('.pr-body-bar') || live.querySelector('.pr-head');
    placeRelatedLinks(run, home, keepPlace);
    const held = home && shownState?.linkFocus;
    if (!held) return;
    shownState.linkFocus = null;
    if (document.activeElement === document.body) home.querySelector(held)?.focus({ preventScroll: true });
  }

  function loadLinks(run, state, options) {
    loadRelatedLinks(run, () => { if (shownState === state) placeLinks(shownRun); }, options);
  }

  async function loadWalkthrough(run, state) {
    if (isLocalReviewRun(run.meta)) return;
    const key = walkthroughKey(run);
    if (key === state.walkthrough?.key) return;
    // Until the new pictures are read, a redraw puts the last ones back.
    const tour = state.walkthrough = key ? { ...state.walkthrough, key } : { key };
    if (!key) return placeWalkthrough(state);
    tour.promise = readWalkthroughSummary(run, state.loads.signal);
    const data = await tour.promise;
    if (shownState !== state || tour !== state.walkthrough) return;
    if (data) state.walkthrough = { key, slides: walkthroughSlides(data), pictures: walkthroughPictures(run, data) };
    // A failed read keeps what is on show, and the next sync tries again. With
    // nothing on show, the panel offers Retry.
    else if (tour.slides === undefined) state.walkthrough = { key, failed: true };
    else tour.key = '';
    placeWalkthrough(state);
  }

  function placeOutcome(run, state) {
    placeLinks(run);
    const title = live.querySelector('.pr-body-bar');
    if (!title) return;
    const steps = resultSteps(run);
    const pr = state.detail || (resolvePrUrls(run.meta).urls.length
      ? { state: state.error ? 'unavailable' : 'loading' } : null);
    // Beside Chat, Chat says this itself.
    const words = !state.editing && hostsDelivery(run) && deliveryLine(run, steps, pr);
    let line = title.querySelector('.run-outcome');
    if (!words) return line?.remove();
    if (!line) {
      line = document.createElement('div');
      line.className = 'run-outcome';
      line.setAttribute('role', 'status');
      line.append(document.createTextNode(''));
      title.append(line);
    }
    // Keep the focused link while deployment news changes the sentence.
    let link = line.querySelector('a');
    const show = steps && chatTabAvailable(run);
    const text = show ? words + ' ' : words;
    if (line.firstChild.data !== text) line.firstChild.data = text;
    if (!show) return link?.remove();
    if (!link) {
      link = document.createElement('a');
      link.href = `#${encodeURIComponent(run.id)}/${CHAT_KEY}?steps`;
      // The steps are in Chat, which the panel may cover.
      link.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        uncoverChat();
      });
      line.append(link);
    }
    const label = `View ${plural(steps, 'step')}${shipActionsAvailable(run.meta) ? ' for after shipping' : ''}`;
    if (link.textContent !== label) link.textContent = label;
  }

  // Fix it for the failed checks, once Chat's card would offer it. A request
  // sent from here takes the offer's place until a check is reported again.
  function offeredFixes(run, state, working) {
    if (!state.verification || !chatTabAvailable(run) || !chatChecksReady(run.meta, run.files || [])) return null;
    const { checks } = state.verification;
    const repaint = () => { if (shownState === state) paintVerification(state); };
    const fixes = panelFixes(checks, { working, ...checkFixOptions(run, { working, repaint,
      onScreen: () => shownState === state,
      send: async (text, usage) => {
        const reports = JSON.stringify(checks);
        const say = (note, error = false) => {
          state.fixPress = { reports, note, error };
          if (shownState === state) announce(note);
          repaint();
        };
        say('Sending to this run…');
        const error = await sendCheckFix(run.id, text, usage);
        say(error || 'Sent to this run. Check Chat for progress.', !!error);
      } }) });
    // The latest press is the one that says how it went.
    if (fixes.starting || fixes.error) state.fixPress = null;
    const press = state.fixPress;
    if (!fixes.actions.length || press?.reports !== JSON.stringify(checks)) return fixes;
    return { ...fixes, actions: press.error ? fixes.actions : [], note: press.note, error: press.error };
  }

  function readOffer(run, state) {
    const working = chatWorkingOn?.(run.id) ?? agentWorking(run.meta || {});
    return { working, fixes: offeredFixes(run, state, working) };
  }

  // What the run's agent checked. Problems someone must act on (a ticket, a
  // deployment, a database) stand above the folded rows; the list is one row.
  // Folding passes the `offer` already on screen, so a newer one still counts
  // as a change.
  function verificationHtml(run, state, offer = readOffer(run, state)) {
    const { verification } = state;
    state.offer = offer;
    const { working, fixes } = offer;
    const findings = verification ? checkFindingsHtml(verification.checks, { sent: state.requestedFixes,
      canApply: run.meta?.phase === 'ship-review' && run.meta.status === 'awaiting-gate' && chatTabAvailable(run) }) : '';
    const hidden = !verification || (state.preDraft && !runReadmes(run).length && !verification.checks?.some(check => check.deployment || check.database));
    const editable = !isReadOnlyRun(run.meta) && run.meta.phase !== 'done'
      && !PR_DRAFT_OVER_STATUSES.includes(run.meta.status) && !['merging', 'merging-to-parent'].includes(run.meta.status);
    state.verificationHtml = hidden ? { findings: '', list: '' } : { findings, list: checksSectionHtml(run.id, verification,
      { open: state.verificationOpen, passedOpen: state.verificationPassedOpen, working, fixes,
        review: editable ? { replies: state.checkReplies, canSend: chatTabAvailable(run) } : null }) };
    return state.verificationHtml;
  }

  const verificationHosts = (run, state) => {
    const { findings, list } = verificationHtml(run, state);
    return `<div class="changes-findings">${findings}</div><div class="pr-verification-host">${list}</div>`;
  };

  // With one description, its own words about the checks and the run's list
  // share a row. Several repositories keep their words, and the list follows.
  function showDescription(host, state, pictures) {
    if (!host.dataset.body) host.dataset.published = state.url || '';
    const rows = foldSections(host, state.openRows);
    if (rows && live.querySelectorAll('.pr-body-host').length === 1) {
      rows.before(live.querySelector('.changes-findings'));
      const held = document.activeElement;
      rows.prepend(live.querySelector('.pr-verification-host'));
      if (held && held !== document.activeElement && held.closest('.check-response, .review-unread summary')) {
        held.focus({ preventScroll: true });
      }
      state.writtenChecks = rows.querySelector(':scope > [data-row="checks"] > .md');
      joinChecks(state);
    }
    showChangeTitle(host);
    pictures.mount(host);
    foldPictures(host, state.openRows);
    refocusRow(state);
  }

  // A rewrite replaces the row the keyboard was on. Give it back.
  function refocusRow(state) {
    if (!state.focusedRow || document.activeElement !== document.body) return;
    [...live.querySelectorAll('.changes-row')].find(row => rowKey(row) === state.focusedRow)?.focus({ preventScroll: true });
  }

  function joinChecks(state) {
    const row = live.querySelector('.changes-row[data-row="checks"]');
    if (!state.writtenChecks || !row) return;
    const list = live.querySelector('.pr-verification [data-section-body="verification"]');
    row.hidden = Boolean(list);
    const actions = list?.querySelector(':scope > .chat-checks-foot');
    if (actions) actions.before(state.writtenChecks);
    else (list || row).append(state.writtenChecks);
  }

  // The editor replaces the description, rows and all.
  function releaseChecks(state) {
    state.writtenChecks?.remove();
    state.writtenChecks = null;
    [...live.querySelectorAll('.pr-content > .pr-description')].at(-1)
      .after(live.querySelector('.changes-findings'), live.querySelector('.pr-verification-host'));
  }

  // The agent reports checks as it works, so every refresh of the panel asks
  // again. The section repaints alone: painting the panel remounts the editor.
  async function loadVerification(run, state, force = false) {
    if (state.verificationLoading && !force) {
      // The read under way may have left before what changed just now.
      state.verificationLoading.again = true;
      return;
    }
    const request = state.verificationLoading = {};
    const response = await fetch(`/api/runs/${encodeURIComponent(run.id)}/checks`, { cache: 'no-store', signal: state.loads.signal }).catch(() => null);
    const data = response?.ok ? await response.json().catch(() => null) : null;
    const valid = Array.isArray(data?.checks) && data.checks.every(check => check && typeof check.status === 'string');
    if (valid && data.checks.some(check => check.details?.plugin === 'figma')) await loadStyle('/figma.css');
    // A decision can be saved while a read of the old result is in flight.
    if (state.verificationLoading !== request) return;
    state.verificationLoading = null;
    if (shownState !== state) return;
    if (request.again) loadVerification(shownRun, state);
    if (!valid) return;
    state.verification = data;
    for (const token of state.checkReplies.keys()) {
      if (!data.checks.some(check => check.reviewToken === token)) state.checkReplies.delete(token);
    }
    clearTimeout(state.rolloutPoll);
    if (data.checks?.some(check => check.deployment && check.status === 'running')) {
      // An adapter can finish without changing the run list or the draft.
      state.rolloutPoll = setTimeout(() => {
        if (shownState === state && !state.loads.signal.aborted) loadVerification(shownRun, state);
      }, 2000);
    }
    paintVerification(state);
  }

  // Keep typed text out of the HTML signature: a poll should never repaint
  // just because the reader typed. Restore only drafts for the same report.
  function restoreCheckReplies(state, active) {
    for (const group of live.querySelectorAll('.check-response')) {
      const token = group.dataset.checkToken;
      const field = group.querySelector('textarea');
      if (field) {
        field.value = state.checkReplies.get(token)?.text || '';
        const send = group.querySelector('[data-check-action="send"]');
        if (send) send.disabled = field.disabled || !field.value.trim();
      }
      if (active?.closest('.check-response')?.dataset.checkToken !== token) continue;
      if (active.dataset.checkAction) {
        group.querySelector(`[data-check-action="${active.dataset.checkAction}"]`)?.focus({ preventScroll: true });
      } else if (field && active.matches('textarea')) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(active.selectionStart, active.selectionEnd, active.selectionDirection);
        field.scrollTop = active.scrollTop;
      }
    }
  }

  function paintVerification(state) {
    if (!body.querySelector('.pr-verification-host')) return;
    const was = state.verificationHtml;
    const { findings, list } = verificationHtml(shownRun, state);
    const scroll = body.scrollTop;
    if (findings !== was.findings) repaintChecks('.changes-findings', findings);
    if (list !== was.list) {
      const active = document.activeElement;
      repaintChecks('.pr-verification-host', list);
      joinChecks(state);
      restoreCheckReplies(state, active);
    }
    body.scrollTop = scroll;
    const empty = body.querySelector('[data-no-draft]');
    if (empty) empty.hidden = Boolean(findings || list);
  }

  // Redraws a part of the panel around the reader: the folds they changed and the one they are on
  // stay as they are, and the rest take the new default.
  function keepingFolds(host, draw) {
    const changed = new Map([...host.querySelectorAll('[data-rollout]')]
      .filter(el => !el.dataset.startOpen || String(el.open) !== el.dataset.startOpen)
      .map(el => [el.dataset.rollout, el.open]));
    const active = document.activeElement;
    const focused = host.contains(active) && active.closest('[data-rollout]')?.dataset.rollout;
    draw();
    for (const el of host.querySelectorAll('[data-rollout]')) {
      if (changed.has(el.dataset.rollout)) el.open = changed.get(el.dataset.rollout);
      if (el.dataset.rollout === focused) el.querySelector('summary')?.focus({ preventScroll: true });
    }
  }

  function repaintChecks(selector, html) {
    const host = body.querySelector(selector);
    if (!host) return;
    const active = document.activeElement;
    const held = host.contains(active);
    const passedFocused = held && Boolean(active.closest('.pr-verification-passed-head'));
    const focusKey = held && active.closest('[data-focus-key]')?.dataset.focusKey;
    const ticket = held && active.closest('.linear-finding')?.dataset.ticket;
    const control = active?.matches('.linear-link') ? '.linear-link' : active?.matches('.linear-ticket') ? '.linear-ticket' : 'summary';
    const opened = new Set([...host.querySelectorAll('.linear-comparison[open]')]
      .map(el => el.closest('.linear-finding').dataset.ticket));
    keepingFolds(host, () => { host.innerHTML = html; });
    for (const el of host.querySelectorAll('.linear-finding')) {
      if (opened.has(el.dataset.ticket)) el.querySelector('details').open = true;
    }
    if (held && !host.contains(document.activeElement)) {
      const target = (passedFocused && host.querySelector('.pr-verification-passed-head'))
        || (ticket && host.querySelector(`.linear-finding[data-ticket="${CSS.escape(ticket)}"] ${control}`))
        || (focusKey && host.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]:not([disabled])`));
      focusControl(target || body.querySelector('.pr-verification-head'), { preventScroll: true });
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
    state.history?.clearPictures?.();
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
    state.notes?.update(run);
    archive.hidden = !entry;
    // A progress update must not replace the description someone is reading.
    if (changed || history.renderedRows !== history.rows) history.clearPictures?.();
    if (entry && (changed || history.renderedRows !== history.rows)) {
      const template = document.createElement('template');
      template.innerHTML = `<p class="pr-previous-note">${warning}</p>` + archiveHtml(history, entry);
      const pictures = changesPictures(run, archive, { manifest: false });
      template.content.querySelectorAll('.pr-description .md').forEach(pictures.prepare);
      archive.replaceChildren(template.content);
      pictures.mount(archive);
      history.clearPictures = pictures.dispose;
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
      <div class="pr-body-host">${bodyBarHtml('Pull request description', text)}<div class="md">${markdown}</div></div></section>`;
  }

  // Move a description's own title into the bar, keeping its sanitized links
  // and note target intact. A section's heading is not a title.
  function showChangeTitle(host) {
    for (const heading of host.querySelectorAll(':scope > .md:not(.changes-try) > :is(h1, h2):first-child')) {
      if (!heading.textContent.trim() || isSectionHeading(heading)) continue;
      const title = document.createElement('div');
      title.className = 'pr-body-title md';
      title.append(heading);
      const slug = prBodySlug(host.dataset.body || '');
      if (slug) {
        const project = document.createElement('span');
        project.textContent = slug;
        title.prepend(project);
      }
      host.querySelector('.pr-body-title').replaceWith(title);
    }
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

  function summaryHtml(run, state, paths) {
    if (isLocalReviewRun(run.meta)) return reviewSummaryHtml(run, state);
    const pr = state.detail;
    let out = '';
    if (state.error) out += prErrorHtml(state.error);
    if (paths.length) {
      for (const path of paths) {
        const slug = prBodySlug(path);
        const title = slug ? `Pull request description (${slug})` : 'Pull request description';
        out += `<section class="pr-description" aria-label="${esc(title)}">
          <div class="pr-body-host" data-body="${esc(path)}" data-title="${esc(title)}" aria-busy="true"></div></section>`;
      }
    } else if (pr) {
      out += descriptionHtml(pr.body, renderPrMarkdown(pr.body.trim() ? pr.body : '_No description provided._', { runId: run.id, prUrl: state.url }));
    } else if (runShotManifest(run).shots.length) {
      out += bodyBarHtml('Build result', null);
    }
    out += verificationHosts(run, state);
    if (pr) {
      out += `<dl class="pr-meta-rows">${githubRowsHtml(run, state, pr)}</dl>`;
      const checks = pr.checks.length
        ? `<ul class="pr-checks">${pr.checks.map(checkItemHtml).join('')}</ul>`
        : '<p class="pr-none">No checks reported.</p>';
      out += sectionHtml(state, 'checks', 'GitHub checks', checks);
    }
    return out;
  }

  function comparePublished(run, state) {
    live.querySelector('.changes-published')?.remove();
    const host = live.querySelector('[data-body="pr-body.md"]');
    const pr = state.detail;
    if (!host || !pr || !run.meta.prBody?.pending) return;
    const conflict = run.meta.prBody.conflict || prUpdateState(run.id).error;
    const compare = document.createElement('details');
    compare.className = 'changes-published';
    compare.open = !!conflict;
    compare.innerHTML = `<summary>Published on GitHub</summary><div class="md">${renderPrMarkdown(pr.body,
      { runId: run.id, prUrl: state.url })}</div>`;
    sanitizePrDom(compare.querySelector('.md'));
    externalizeLinks(compare);
    host.after(compare);
  }

  function finishPictures(run, state, content, manifest) {
    for (const host of content.querySelectorAll('.pr-body-host')) foldPictures(host, state.openRows);
    // Only inline comparisons widen the page and use the compact invitation.
    // A folded Screenshots row leaves the reading column alone.
    const inline = [...content.querySelectorAll('.changes-screen:not(.changes-readme), .changes-video')].some(screen => !screen.closest('.changes-row'));
    if (!inline && manifest?.promise && hasRunShots(run) && !content.querySelector('.changes-rows')) {
      content.dataset.expectShots = state.notes ? '' : 'loading';
    } else if (inline) delete content.dataset.expectShots;
    else if ('expectShots' in content.dataset) content.dataset.expectShots = '';
    state.openPictures = inline || 'expectShots' in content.dataset;
    placeWalkthrough(state);
    refocusRow(state);
  }

  function renderBody(run, state, data, editable, pictures, read, signal) {
    let { path, key, pending, save, text, size, previous, order } = data;
    const host = live.querySelector(`.pr-body-host[data-body="${CSS.escape(path)}"]`);
    host.removeAttribute('aria-busy');
    const failed = text === null;
    if (failed && previous == null) {
      // Leave the pictures a home below the error, not above it.
      host.innerHTML = `<div class="pr-body-bar"><p class="pr-error" role="status">Couldn’t load this description.
        <button type="button" data-pr-retry>Try again</button></p></div><div class="md"></div>`;
      return;
    }
    text ??= previous;
    const entry = { text };
    state.editors.set(path, entry);
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'changes-edit';
    const edit = () => {
      // An edit supersedes an incoming refresh, but other descriptions
      // in this same reading copy can still finish loading.
      if (state.read !== read) state.read?.abort();
      pictures.dispose(host);
      state.editing = path;
      state.readmes?.remove();
      placeOutcome(shownRun, state);
      placeWalkthrough(state);
      releaseChecks(state);
      state.notes?.update(run);
      syncFooter(shownRun, state);
      host.removeAttribute('aria-label');
      entry.save = save ??= newPrBodySave(run.id, path, text, size, updateDelivery);
      entry.handle = mountPrBodyEditor(host, run.id, path, save, updateDelivery);
      placeLinks(shownRun);
      action.textContent = 'Done';
      host.querySelector('.pr-body-actions').append(action);
      action.focus({ preventScroll: true });
      if (order > 0) trackDescription(host, true);
      action.onclick = async () => {
        action.disabled = true;
        await entry.handle.flush();
        if (signal.aborted) return;
        action.disabled = false;
        if (entry.handle.pending()) return;
        state.editing = null;
        paint(shownRun, state, prBodyPaths(shownRun), prBodyEditable(shownRun));
      };
      updateDelivery(run.id);
    };
    if (editable && !failed && (state.editing === path || failedPrDraft(key) || pending)) {
      edit();
      return;
    }
    // A detached img can still fetch /shots/... before it knows which
    // run owns it. Resolve the whole description in an inert template.
    host.setAttribute('aria-label', 'PR body');
    const template = document.createElement('template');
    template.innerHTML = bodyBarHtml(host.dataset.title, text) +
      `<div class="md">${renderPrMarkdown(text.trim() ? text : '_No description provided._', { allowRelative: true })}</div>`;
    const md = template.content.querySelector('.md');
    sanitizePrDom(md, { allowRelative: true });
    resolveRelativeUrls(md, run.id, path);
    pictures.prepare(md);
    host.replaceChildren(template.content);
    showDescription(host, state, pictures);
    bindFileReferences(host, run.id);
    externalizeLinks(host);
    if (failed) {
      // Retry takes Edit's place without pushing the reading copy down.
      host.querySelector('.pr-body-actions').insertAdjacentHTML('beforeend', `<span class="pr-error" role="status">
        <button type="button" data-pr-retry title="Couldn’t refresh. Showing the previous description.">Old copy<br><u>Try again</u></button></span>`);
    } else if (editable) {
      action.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m4 16 13-13 4 4L8 20l-5 1zM14 6l4 4"/></svg>Edit';
      action.onclick = edit;
      host.querySelector('.pr-body-actions').append(action);
    }
    updateDelivery(run.id);
  }

  function mountNotes(state) {
    comparePublished(shownRun, state);
    state.notes ??= mountChangesNotes(body.parentElement, live, shownRun, state, () => refresh({ force: true }),
      feedback => {
        if (shownState !== state || state.feedback === feedback) return;
        state.feedback = feedback;
        syncFooter(shownRun, state);
      });
    state.notes.update(shownRun, true);
  }

  async function loadDetail(run, state, url, force = false) {
    if (!force && state.url === url && Date.now() - state.detailAt < 30_000) return;
    const request = state.detailRequest = {};
    state.url = url;
    state.detailAt = Date.now();
    const query = new URLSearchParams(state.recheckPr ? { url, fresh: '1' } : { url });
    state.recheckPr = false;
    const response = await fetch(`/api/runs/${encodeURIComponent(run.id)}/pull-request?${query}`,
      { signal: state.loads.signal }).catch(() => null);
    const data = response ? await response.json().catch(() => null) : null;
    if (shownState !== state || request !== state.detailRequest || !resolvePrUrls(shownRun.meta).urls.includes(url) || state.url !== url) return;
    const previous = JSON.stringify([state.detail, state.error]);
    const switching = state.switching;
    state.switching = false;
    if (response?.ok && data) {
      state.detail = data;
      state.error = null;
      // The fresh host read confirms both the PR's state and its branch.
      const first = state.confirmed !== url;
      state.confirmed = url;
      if (run.meta.status === 'complete' && prBodyPaths(run).length && first) {
        refresh({ force: true });
      }
    }
    else { state.detail = null; state.error = data?.error || "Orc couldn't reach the host"; }
    // A listing refresh or a PR body update can arrive during this read.
    // Retire outdated advice immediately, even while the description loads.
    const changed = switching || previous !== JSON.stringify([state.detail, state.error]);
    // The server reads a description kept only on GitHub from this same read.
    if (changed && state.detail) loadLinks(shownRun, state, { fresh: true });
    if (changed && !state.editing) {
      placeOutcome(shownRun, state);
      paint(shownRun, state, prBodyPaths(shownRun), prBodyEditable(shownRun));
    } else if (changed || force) {
      comparePublished(shownRun, state);
    }
  }

  // Chat's bar and this one change places as the panel covers Chat or
  // uncovers it.
  function syncCover() {
    if (!shownRun || !shownState?.history) return;
    placeOutcome(shownRun, shownState);
    syncFooter(shownRun, shownState);
    // Apply any pending save to the new frame after Chat switches layouts.
    queueMicrotask(() => { if (shownRun) updateDelivery(shownRun.id); });
  }
  prPanelSheet?.addEventListener('change', syncCover);
  document.addEventListener('orc:side-panel', syncCover);

  function syncUpdateFooter(run, state, saving = false) {
    const sync = run.meta.prBody;
    const url = safeWebUrl(resolvePrUrls(run.meta).urls[0]);
    if (!sync?.editable || !url || !footer || !state.history || run.meta.status !== 'complete' || run.meta.phase !== 'done') return false;
    const { busy, error } = prUpdateState(run.id);
    const number = url.match(/\/pull\/(\d+)/)?.[1];
    const pending = sync.pending && sync.digest;
    if (footer.dataset.footerKey !== url) {
      footer.dataset.footerKey = url;
      footer.innerHTML = `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${PR_ICON}<span>Pull request</span><b>PR</b>${number ? ' #' + number : ''} ↗</a>
        <span class="changes-status" role="status"></span><button class="changes-update" type="button">Update PR body</button>`;
    }
    const status = footer.querySelector('.changes-status');
    const button = footer.querySelector('.changes-update');
    const failed = [...state.editors.values()].some(entry => entry.save?.message.startsWith('Save failed'));
    status.textContent = failed ? 'Save failed. Your draft is still here.' : saving ? 'Saving in Orc…' : busy ? 'Updating GitHub…'
      : sync.conflict ? 'GitHub changed. Compare the two descriptions before trying again.'
        : error || (pending ? 'Saved in Orc only' : 'Up to date');
    status.toggleAttribute('data-error', Boolean(failed || error || sync.conflict));
    button.hidden = !pending && !busy;
    button.disabled = saving || busy || failed;
    button.onclick = async () => {
      if (button.disabled || !pending || shownRun?.id !== run.id || state.loads.signal.aborted) return;
      button.disabled = true;
      await updatePrBody(run);
    };
    footer.hidden = state.history.visible !== state.history.current;
    return true;
  }

  document.addEventListener('orc:pr-body-update', async event => {
    const run = shownRun, state = shownState;
    if (!run || event.detail !== run.id) return;
    updateDelivery(run.id);
    if (!prUpdateState(run.id).busy && state.url) {
      await loadDetail(run, state, state.url, true);
    }
  });

  // Beside Chat, the bar over its message box is the one to press. A run from
  // before Chat has no other.
  const hostsDelivery = run => sidePanelCoversChat() || !chatTabAvailable(run);

  function clearFooter() {
    if (!footer) return;
    footer.hidden = true;
    delete footer.dataset.footerKey;
    footer.replaceChildren();
  }

  function syncSettleFooter(run, state) {
    if (isLocalReviewRun(run.meta) || state.history.visible !== state.history.current) return clearFooter();
    const bar = doneBarState(run);
    if (bar.hidden || bar.kind !== 'done') return clearFooter();
    if (footer.dataset.footerKey !== 'done') {
      footer.dataset.footerKey = 'done';
      footer.innerHTML = doneBarHtml();
      const id = run.id;
      footer.querySelector('.chat-done-dismiss').onclick = () => {
        hideDoneBar(id, 'done', () => shownRun?.id === id);
        clearFooter();
        (sidePanelCoversChat() ? $('run-panel-tab-pr') : $('tabs').querySelector('.active'))?.focus({ preventScroll: true });
      };
      const settle = footer.querySelector('.chat-done-main');
      settle.onclick = () => settleFromBar(id, settle);
    }
    syncDoneBar(footer.firstElementChild, run, bar, {
      stepsLeft: resultSteps(run) ?? 0, stepsWhere: chatTabAvailable(run) ? ' in Chat' : '',
    });
    footer.hidden = false;
  }

  function syncFooter(run, state) {
    if (!footer || syncUpdateFooter(run, state)) return;
    if (state.preDraft || !hostsDelivery(run)) return clearFooter();
    if (!prFooterEligible(run)) return syncSettleFooter(run, state);
    const merging = shipMergingLabel(run.meta);
    const footerKey = `${run.id}:${merging || shipActionsKey(run.meta)}`;
    footer.hidden = state.history.visible !== state.history.current || Boolean(!merging && !state.editing && state.feedback);
    if (footer.dataset.footerKey !== footerKey || !footer.firstChild) {
      footer.dataset.footerKey = footerKey;
      if (merging) {
        footer.innerHTML = shipMergingButtonHtml(merging);
      } else {
        const slot = document.createElement('div');
        slot.className = 'pr-delivery-slot';
        slot.setAttribute('aria-busy', 'true');
        const frame = document.createElement('iframe');
        frame.className = 'pr-delivery';
        frame.title = 'Delivery actions';
        frame.src = `/runs/${encodeURIComponent(run.id)}/pr-delivery`;
        // The first ready event can precede the split button's arrow. Wait
        // for its real width before exposing the neighboring action, or use
        // the final load event if the component could not load.
        watchDeliveryFrame(frame, slot, run.id, () => {
          const doc = frame.contentDocument;
          if (doc?.readyState !== 'complete' && doc?.querySelector('orc-split-button:not(:defined)')) return;
          syncDeliveryWidth(slot);
          slot.removeAttribute('aria-busy');
        });
        slot.append(frame);
        footer.replaceChildren(slot);
      }
    }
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

  function syncReadmes(run, state) {
    const host = live.querySelector('.pr-verification-host');
    if (!host || state.editing || isLocalReviewRun(run.meta)) return;
    const docs = runReadmes(run);
    if (!docs.length && !state.readmes) return;
    state.readmes ??= showReadmes(run, state.loads.signal);
    state.readmes.update(host, docs);
  }

  async function paint(run, state, paths, editable) {
    state.read?.abort();
    const urls = resolvePrUrls(run.meta).urls;
    const recap = isLocalReviewRun(run.meta);
    const manifest = runShotManifest(run);
    const preDraft = !manifest.shots.length && !paths.length && !urls.length && !recap;
    if (state.preDraft && !preDraft) state.history.picked = state.history.current;
    state.preDraft = preDraft;
    state.working = preDraft && roundInProgress(run, state.history.entries);
    body.querySelector(':scope > .pr-round')?.remove();
    if (state.working) live.insertAdjacentHTML('beforebegin', roundHtml(state.working));
    if (!editable || !paths.includes(state.editing)) state.editing = null;
    if (preDraft) {
      const scrollTop = body.scrollTop;
      const previousRound = state.history.visible;
      const focused = document.activeElement;
      retireEditors(state);
      const [note, why] = PR_DRAFT_OVER_STATUSES.includes(run.meta?.status)
        ? ['No pull request', 'This run finished without one.']
        : [state.history.entries.length ? 'No pull request for this round yet' : 'No pull request yet', 'Its draft shows here when the run reaches Ship.'];
      const checks = verificationHosts(run, state);
      const { findings, list } = state.verificationHtml;
      const html = state.working || runReadmes(run).length ? checks
        : `${checks}<div data-no-draft${findings || list ? ' hidden' : ''} class="run-diff-note" role="status"><p><strong>${note}</strong></p><p class="run-diff-why">${why}</p></div>`;
      keepingFolds(live, () => { live.innerHTML = html; });
      syncReadmes(run, state);
      showRound(run, state);
      restoreCheckReplies(state, focused);
      if (previousRound === state.history.visible) body.scrollTop = scrollTop;
      return;
    }
    const url = prUrlFor(run, urls);
    const switcher = switcherHtml(urls, url);
    // A picked PR replaces the whole tab, so the last one's drafts never show while it loads.
    if (!recap && (state.switching || (!paths.length && urls.length)) && !state.detail && !state.error) {
      const focusedPr = body.querySelector('.pr-switch [data-pr-index]:focus')?.dataset.prIndex;
      retireEditors(state);
      live.innerHTML = switcher + '<div class="run-diff-note" role="status"><p>Loading pull request…</p></div>';
      if (focusedPr !== undefined) body.querySelector(`.pr-switch [data-pr-index="${focusedPr}"]`)?.focus({ preventScroll: true });
      showRound(run, state);
      return;
    }
    // Keep the reading copy mounted while its replacement loads. On first
    // open, checks have no slot to paint into until the description is ready.
    const local = !state.detail || editable || run.meta.prBody?.pending ? paths : [];
    const read = state.read = new AbortController();
    if (recap) return present();
    const previousEditors = state.editors;
    const first = !live.querySelector('.pr-content, .pr-switch') || live.querySelector('.pr-body-editor');
    if (first) {
      retireEditors(state);
      live.innerHTML = switcher + '<div class="pr-content" aria-busy="true" role="status"></div>';
      const status = live.querySelector('[role="status"]');
      setTimeout(() => { if (status.isConnected) status.textContent = 'Loading changes…'; }, 180);
    }
    for (const button of live.querySelectorAll('.changes-edit:not([data-annotate])')) button.disabled = !editable;
    // Keep a keyboard retry focused until the new description is ready.
    for (const button of live.querySelectorAll('.pr-body-host [data-pr-retry]')) button.setAttribute('aria-disabled', 'true');
    showRound(run, state);
    const includeShots = !state.detail || editable;
    let proof;
    const evidence = includeShots && !state.editing
      ? readEvidence(run.id, read.signal).catch(() => null).then(value => { proof = value; }) : null;
    const reads = local.map(async (path, order) => {
      const key = prBodySaveKey(run.id, path);
      const pending = pendingPrBodySaves.get(key);
      const entry = previousEditors.get(path);
      const save = editable ? pending ?? (entry?.handle?.pending() ? entry.save : null) : null;
      const file = run.files.find(file => file.path === path);
      if (!save && pending) await pending.request;
      const text = save?.text ?? await readPrBody(run.id, path, read.signal);
      return { path, order, key, pending, save, text, size: file?.size ?? null, previous: entry?.save?.savedText ?? entry?.text };
    });
    // On first open each grouped description has its own place immediately.
    // During a refresh leave the previous copy intact until its replacement is ready.
    const bodies = first && reads.length > 1 ? null : await Promise.all(reads);
    if (!read.signal.aborted) present(bodies);

    function present(bodies) {
      // The reader can move while the replacement loads. Remember their
      // position and focused row only when we replace the reading copy.
      const scrollTop = body.scrollTop;
      const previousRound = state.history.visible;
      const focusedPr = body.querySelector('.pr-switch [data-pr-index]:focus')?.dataset.prIndex;
      const focused = document.activeElement;
      const inPanel = live.contains(focused);
      const stepsFocused = inPanel && focused.matches('.run-outcome a');
      const annotating = inPanel && focused.matches('[data-annotate]') && (focused.closest('.pr-body-host')?.dataset.body ?? '');
      const toolbar = inPanel && focused.matches('[data-pr-retry], .pr-copy') && focused.closest('.pr-body-host')?.dataset.body;
      state.linkFocus = inPanel ? relatedLinkSelector(focused) : null;
      state.focusedRow = inPanel && focused.matches('.changes-row') ? rowKey(focused) : null;
      const card = live.querySelector('.changes-tour');
      state.tourRedrawn = Boolean(card);
      if (card?.contains(focused)) state.tourFocus = focused;
      state.writtenChecks = null;
      retireEditors(state);
      const content = summaryHtml(run, state, local);
      const head = recap || state.detail ? headHtml(run, state) : '';
      const template = document.createElement('template');
      template.innerHTML = switcher + (recap ? head : '') + `<div class="pr-content">${content}</div>`
        + (!recap && urls.length ? head : '');
      const panel = template.content.querySelector('.pr-content');
      const pictures = !recap && changesPictures(run, panel, {
        manifest: includeShots, sessions: state.videoSessions ??= new Map(),
      });
      for (const md of panel.querySelectorAll('.md')) {
        sanitizePrDom(md, { allowRelative: false });
        if (pictures && md.closest('.pr-description')) pictures.prepare(md);
      }
      keepingFolds(live, () => { live.replaceChildren(template.content); });
      if (focusedPr !== undefined) body.querySelector(`.pr-switch [data-pr-index="${focusedPr}"]`)?.focus({ preventScroll: true });
      if (recap) placeLinks(run);
      showRound(run, state);
      restoreCheckReplies(state, focused);
      live.querySelectorAll('.pr-content .md').forEach(node => {
        bindFileReferences(node, run.id);
        externalizeLinks(node);
      });
      if (!recap) {
        syncReadmes(run, state);
        bodyLoads = new AbortController();
        const { signal } = bodyLoads;
        signal.addEventListener('abort', () => pictures.dispose());
        const published = panel.querySelector('.pr-body-host:not([data-body])');
        if (published) showDescription(published, state, pictures);
        const render = data => {
          if (read.signal.aborted) return;
          renderBody(run, state, data, editable, pictures, read, signal);
          if (toolbar === data.path && document.activeElement === document.body) {
            const host = panel.querySelector(`.pr-body-host[data-body="${CSS.escape(toolbar)}"]`);
            const action = focused.matches('.pr-copy') ? '.pr-copy' : '[data-pr-retry], .changes-edit:not([data-annotate])';
            (host?.querySelector(action) || host?.querySelector('.pr-copy'))?.focus({ preventScroll: true });
          }
        };
        function finish() {
          if (read.signal.aborted || state.editing) return;
          placeOutcome(shownRun, state);
          function update() {
            if (includeShots) pictures.supplement(proof?.screens, state.openRows);
            finishPictures(run, state, panel, includeShots && manifest);
          }
          update();
          mountNotes(state);
          // The new button takes focus only once the notes are ready for it.
          if (annotating !== false && document.activeElement === document.body) {
            const host = [...panel.querySelectorAll('.pr-body-host')].find(node => (node.dataset.body ?? '') === annotating);
            (host || panel).querySelector('[data-annotate]')?.focus({ preventScroll: true });
          }
          if (stepsFocused && document.activeElement === document.body) {
            live.querySelector('.run-outcome a')?.focus({ preventScroll: true });
          }
          // Enrich the same nodes as optional reads finish. The viewer
          // follows its selected picture even if a new one precedes it.
          function refreshPictures() {
            if (read.signal.aborted || state.editing) return;
            keepPlace(update);
            state.notes.update(shownRun, true);
          }
          if (includeShots) manifest.promise?.then(refreshPictures);
          if (evidence && proof === undefined) evidence.then(refreshPictures);
          state.focusedRow = null;
        }
        if (bodies) {
          bodies.forEach(render);
          selectDescription(state);
          finish();
        } else {
          selectDescription(state);
          Promise.all(reads.map(task => task.then(render))).then(finish);
        }
      }
      if (previousRound === state.history.visible && !body.dataset.destination) body.scrollTop = scrollTop;
      updateDelivery(run.id);
    }
  }

  prPanelShow = async run => {
    prPanelRetire(run.id);
    const state = shownState ??= { loads: new AbortController(), closed: new Set(['checks', 'github', 'review-description']), url: null,
      detail: null, detailAt: 0, error: null, editors: new Map(),
      requestedFixes: new Map(), checkReplies: new Map(), verification: null, verificationOpen: null,
      verificationPassedOpen: false, verificationHtml: { findings: '', list: '' }, openRows: new Set() };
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
    // The run list can learn about a closure or reopening before the host
    // sends its next PR detail. Retire the old header along with its advice.
    const url = urls.length ? prUrlFor(run, urls) : null;
    const prChanged = state.prState !== run.meta?.prState;
    if (prChanged || state.url !== url) {
      state.recheckPr = state.url === url && !!url;
      state.url = url;
      state.prState = run.meta?.prState;
      state.detailRequest = null;
      state.detail = null;
      state.error = null;
      state.detailAt = 0;
    }
    const reviewKey = JSON.stringify([run.meta?.prReview?.state, (run.meta?.slackReviewPosts || []).map(post => post.state)]);
    if (state.reviewKey !== undefined && state.reviewKey !== reviewKey) state.detailAt = 0;
    state.reviewKey = reviewKey;
    // Names behind a Slack reaction repaint the panel without a new PR read.
    const slackBy = (run.meta?.slackReviewPosts || []).map(post => post.by || []);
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
    // A late list of stills can join the existing gallery. Recordings can
    // replace a GIF or change its timing, so they need a new player.
    if (!state.editing) {
      // Include the requested version, not just the last one on screen. A
      // second poll for the same revision must not restart a slow read.
      const { key, shots } = runShotManifest(run);
      state.manifest = [key, !paths.length && !urls.length && shots.length > 0,
        shots.filter(shot => shot.recordings || shot.fps || mediaKind(shot.beforePath) === 'video' || mediaKind(shot.afterPath) === 'video'),
        (runDiffFiles(run) || []).filter(file => file.media === 'video'),
        run.files.filter(file => mediaKind(file.path) === 'video'),
        paths.map(path => run.files.find(file => file.path === path)?.size), paths.length && mediaSignature(run)];
    }
    const signature = JSON.stringify([run.id, paths, state.manifest, !paths.length && !urls.length && !!runReadmes(run).length, urls, url, editable, run.meta?.phase, run.meta?.status, shipActionsAvailable(run.meta), shipMergingLabel(run.meta), reviewKey, slackBy, historyKey, recapKey,
      !paths.length && !urls.length && roundInProgress(run, entries)]);
    // Done redraws with the latest status. A status-only refresh can leave
    // the live editor and its selection alone while the file stays editable.
    const fresh = signature !== paintedSignature || (prChanged && !state.editing);
    shownRun = run;
    paintedSignature = signature;
    if (shownState !== state || shownRun !== run || paintedSignature !== signature) return;
    if (!isLocalReviewRun(run.meta)) loadRunReadmes(run);
    if (fresh) {
      paint(run, state, paths, editable);
    } else {
      if (state.destination !== body.dataset.destination) selectDescription(state);
      syncReadmes(run, state);
      state.notes?.update(run);
      placeOutcome(run, state);
      if (!state.detail && isLocalReviewRun(run.meta)) {
        const titleEl = body.querySelector('.pr-title');
        const nextTitle = run.meta?.review?.prTitle || run.meta?.title || run.id;
        if (titleEl && titleEl.textContent !== nextTitle) titleEl.textContent = nextTitle;
      }
      syncFooter(run, state);
      if (state.syncKey !== JSON.stringify(run.meta.prBody)) comparePublished(run, state);
    }
    state.syncKey = JSON.stringify(run.meta.prBody);
    tickRound();
    updateDelivery(run.id);
    loadLinks(run, state);
    loadWalkthrough(run, state);
    loadVerification(run, state);
    if (urls.length) await loadDetail(run, state, url);
  };

  // A plugin's relay heard from GitHub that this run's PR changed, and the
  // host has dropped its cached read (pr_changed in ui/serve.py): read it now
  // rather than when the 30-second wait runs out.
  onLiveEvent('pr-changed', event => {
    if (!shownState || !shownRun || !Array.isArray(event.runs) || !event.runs.includes(shownRun.id)) return;
    shownState.detailAt = 0;
    prPanelShow(shownRun);
  });

  body.addEventListener('input', event => {
    const field = event.target;
    if (!shownState || !field.matches('.pr-verification .check-response textarea')) return;
    const group = field.closest('.check-response');
    shownState.checkReplies.set(group.dataset.checkToken, { text: field.value });
    group.querySelector('.chat-checks-note')?.remove();
    const send = group.querySelector('[data-check-action="send"]');
    if (send) send.disabled = !field.value.trim();
    requestAnimationFrame(revealCheckReply);
  });

  body.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || !(event.metaKey || event.ctrlKey)
        || !event.target.matches('.pr-verification .check-response textarea')) return;
    event.preventDefault();
    event.target.closest('.check-response').querySelector('[data-check-action="send"]')?.click();
  });

  async function respondToCheck(button, state) {
    const token = button.closest('.check-response').dataset.checkToken;
    const check = state.verification.checks.find(row => row.reviewToken === token);
    const reply = state.checkReplies.get(token) || {};
    const action = button.dataset.checkAction;
    const send = action === 'send';
    const comment = reply.text?.trim() || '';
    if (!check || button.disabled || reply.busy || (send && !comment)) return;
    const runId = shownRun.id;
    state.verificationOpen = true;
    state.checkReplies.set(token, { text: reply.text, busy: true, note: send ? 'Sending to this run…' : 'Saving…' });
    paintVerification(state);
    const error = send
      ? await sendCheckFix(runId, `Failed check: ${check.label} (${check.id})\n\n${comment}`, ['chat.check-comment', 'Pull request › Comment on a failed check'])
      : await decideCheck(runId, { id: check.id, token, action, comment });
    if (shownState !== state) return;
    if (!send) await loadVerification(shownRun, state, true);
    if (shownState !== state) return;
    if (state.checkReplies.has(token)) {
      state.checkReplies.set(token, { text: error ? reply.text : '', error: !!error,
        note: error || (send ? 'Sent to this run. Check Chat for progress.' : 'Decision saved. Refresh to see the result.') });
      paintVerification(state);
    } else if (error) showToast(error);
    if (document.activeElement === document.body || document.activeElement.matches('.pr-verification-head')) {
      const group = live.querySelector(`.pr-verification [data-check-id="${CSS.escape(check.id)}"] .check-response`);
      focusControl(group?.querySelector('textarea, [data-check-action="undo"]'), { preventScroll: true });
      group?.scrollIntoView({ block: 'nearest' });
    }
  }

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
      verificationHtml(shownRun, shownState, shownState.offer);
    } else if (event.target.matches('.changes-row') && event.target.isConnected && shownState) {
      rememberRow(event.target, shownState.openRows);
    }
  }, true);

  // Touch browsers can snap a gap onto a check action, even moving the
  // click coordinates. Hit-test the original press before the page pans.
  let touchHit;
  body.addEventListener('pointerdown', event => {
    touchHit = event.pointerType === 'touch' ? document.elementFromPoint(event.clientX, event.clientY) : undefined;
  }, true);
  body.addEventListener('click', event => {
    const state = shownState;
    if (!state) return;
    const reply = event.target.closest('.pr-verification .check-response [data-check-action]');
    if (reply) {
      if (event.detail && touchHit !== undefined && !reply.contains(touchHit)) return;
      return respondToCheck(reply, state);
    }
    const fix = event.target.closest('.changes-findings .database-preview [data-database-fix]');
    if (fix) return requestDatabaseFix(fix, state);
    const checkFix = event.target.closest('.pr-verification [data-fix-index]');
    if (checkFix) return state.offer?.fixes?.actions[checkFix.dataset.fixIndex]?.run();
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
        if (open) toggle.closest('.pr-verification').scrollIntoView({ block: 'nearest' });
        state.verificationOpen = open;
        verificationHtml(shownRun, state, state.offer);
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
    if (event.target.closest('[data-annotate]')) return state.notes.annotate();
    const retry = event.target.closest('[data-retry-tour]');
    if (retry) {
      if (!state.walkthrough?.failed) return;
      state.walkthrough = null;
      retry.setAttribute('aria-busy', 'true');
      loadWalkthrough(shownRun, state).finally(() => retry.removeAttribute('aria-busy'));
      return;
    }
    if (event.target.closest('[data-pr-retry]:not([aria-disabled])')) {
      state.detailAt = 0;
      paintedSignature = null;
      prPanelShow(shownRun);
    }
  });

})();
