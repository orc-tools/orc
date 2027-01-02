// The QA browser's element inspector, the QA window's half (ui/qa.html).
//
// js/qa-inspector-agent.js runs inside the page under test and reports what is
// under the pointer; this module draws everything around it:
//
// - Inspect (beside the camera, or ⌘⇧C): hovering shows a label with the
//   element's selector, size, colours, font, contrast and accessible name;
//   a click picks it and opens the Elements panel docked under the page.
// - Measuring: with an element picked, holding ⌥ over another shows the gap
//   between them, as in Figma.
// - Annotate: a click pins a numbered note to an element. The note belongs to
//   the current QA step and goes wherever the step's failures go.
//
// In Orc.app the agent runs in a content world of its own in the native
// browser pane, and the app draws the highlight over it (app/main.swift). The
// labels, pins and note box are this page's HTML, shown through cutouts in the
// pane. A plain browser tab shows the app in a frame from another origin, so
// it has no inspector. The showcase and tests opt in with
// `window.ORC_QA_INSPECTOR_FRAME` after putting the agent in the frame
// themselves: then commands and events go by postMessage, and this module
// draws the highlight too.

import { SHORTCUT_IS_MAC } from './shortcuts.js';

// The agent is a plain script, so the modules it measures and names elements
// with go in front of it with their exports taken off.
const AGENT = ['/vendor/orc-inspector.min.js', '/js/measure-gaps.js', '/js/element-facts.js', '/js/qa-inspector-agent.js'];
const HEIGHT_KEY = 'orc-qa-inspector-height';
const DEFAULT_HEIGHT = 360;
const MIN_HEIGHT = 180;
const MIN_PAGE = 140;

const INSPECT_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 20H5.5A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5V10"/><path d="M13 13l8 2.7-3.4 1.4-1.4 3.4z"/></svg>';
const ANNOTATE_ICON = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 12A8.5 8.5 0 0 1 8.2 19.6L3 21l1.4-5.2A8.5 8.5 0 1 1 20.5 12Z"/><path d="M8.5 10.5h7m-7 3.5H13"/></svg>';
const CHECK_ICON = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4.5 4.5L19 7"/></svg>';
const CLOSE_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const CHEVRON = {
  open: '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  shut: '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M3.5 2l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

// Everything a colour can be written as in a declaration, for its swatch.
const COLOR_VALUE = /^(#[0-9a-f]{3,8}|(?:rgb|hsl|oklch|oklab|lab|lch|color)a?\([^)]*\)|transparent|currentcolor|[a-z]+)$/i;
const COLOR_PROPS = /(^|-)(color|background|fill|stroke)$/;

// A CSS colour as #rrggbbaa, for the app's drawing. A probe resolves the
// theme's variables; a one-pixel canvas reads back whatever form the browser
// keeps the result in (WebKit keeps color-mix() as color(srgb …)).
function hexOf(value, probe) {
  probe.style.color = '';
  probe.style.color = value;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || !probe.style.color) return null;
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = getComputedStyle(probe).color;
  context.fillRect(0, 0, 1, 1);
  return '#' + Array.from(context.getImageData(0, 0, 1, 1).data, part => part.toString(16).padStart(2, '0')).join('');
}

export function createInspector({ pageView, viewport, toolbar, native, post, frame, announce, step, tabId, addNote, notes, syncCutouts, onDesign = () => {}, isActive = () => true }) {
  const ac = new AbortController();
  const { signal } = ac;
  const state = {
    wanted: false,        // the window shows a page the inspector could look at
    seen: false,          // an agent has spoken: an older Orc.app has none
    available: false,
    open: false,          // the Elements panel
    picking: false,
    annotating: false,
    details: null,        // what the agent said about the picked element
    children: new Map(),  // node → [summaries] as last fetched
    expanded: new Set(),  // nodes shown open in the tree
    tab: 'styles',
    hover: null,          // {tip, rect} under the pointer while picking
    labels: [],           // measuring labels
    pins: [],             // [{id, x, y, visible, missing}]
    draft: null,          // the element and page being annotated
    page: null,           // the agent's page path, from `ready`
    design: null,         // {root, layers, words, guides} of the design the page sits beside
    height: Number(localStorage.getItem(HEIGHT_KEY)) || DEFAULT_HEIGHT,
  };

  // ---------- toolbar ----------

  function toolButton(action, label, title, icon) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'qa-btn qa-glyph qai-tool';
    button.dataset.act = action;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', 'false');
    button.title = title;
    button.innerHTML = icon;
    button.hidden = true;
    return button;
  }

  const inspectButton = toolButton('inspect', 'Inspect an element', SHORTCUT_IS_MAC ? 'Inspect an element (⌘⇧C)' : 'Inspect an element', INSPECT_ICON);
  const annotateButton = toolButton('annotate', 'Annotate', 'Annotate an element', ANNOTATE_ICON);
  toolbar.devtools.before(inspectButton, annotateButton);

  // ---------- the panel ----------

  const panel = document.createElement('section');
  panel.className = 'qai-panel';
  panel.setAttribute('aria-label', 'Elements');
  panel.hidden = true;
  panel.innerHTML = `<div class="qai-resize" role="separator" aria-orientation="horizontal" aria-label="Resize the Elements panel" tabindex="0"></div>
    <div class="qai-head">
      <h2 class="qai-title">Elements</h2>
      <span class="qai-status" role="status"></span>
      <button type="button" class="qa-btn quiet qai-copy" data-act="copy-selector" disabled>Copy selector</button>
      <button type="button" class="qa-btn quiet qai-close" data-act="close" aria-label="Close the inspector" title="Close the inspector">${CLOSE_ICON}</button>
    </div>
    <div class="qai-body">
      <div class="qai-left">
        <div class="qai-tree" role="tree" aria-label="The page's elements" tabindex="0"></div>
        <nav class="qai-crumbs" aria-label="Where the element is"></nav>
      </div>
      <div class="qai-side">
        <div class="qai-tabs" role="tablist" aria-label="Element details">
          <button type="button" role="tab" data-tab="styles" aria-selected="true">Styles</button>
          <button type="button" role="tab" data-tab="computed" aria-selected="false">Computed</button>
          <button type="button" role="tab" data-tab="audit" aria-selected="false">Accessibility</button>
        </div>
        <div class="qai-side-body" role="tabpanel"></div>
        <div class="qai-box" aria-label="Box model"></div>
        <div class="qai-audit" role="tabpanel" aria-label="Accessibility" hidden>
          <div class="qai-audit-head">
            <button type="button" class="qa-btn" data-act="audit">Run audit</button>
            <span role="status"></span>
          </div>
          <div class="qai-issues"></div>
        </div>
      </div>
    </div>`;
  viewport.after(panel);
  const tree = panel.querySelector('.qai-tree');
  const crumbs = panel.querySelector('.qai-crumbs');
  const sideBody = panel.querySelector('.qai-side-body');
  const tabs = [...panel.querySelectorAll('[role="tab"]')];
  const auditView = panel.querySelector('.qai-audit');
  const auditButton = auditView.querySelector('button');
  const auditStatus = auditView.querySelector('[role="status"]');
  const issues = auditView.querySelector('.qai-issues');
  const boxView = panel.querySelector('.qai-box');
  const status = panel.querySelector('.qai-status');
  const copyButton = panel.querySelector('.qai-copy');

  // ---------- what floats over the page ----------

  // Shown through cutouts in the native pane, so each piece is its own box.
  const layer = document.createElement('div');
  layer.className = 'qai-layer';
  // Keep the editor mounted when pins or measurements move under the caret.
  const draftLayer = document.createElement('div');
  draftLayer.className = 'qai-layer';
  viewport.append(layer, draftLayer);
  // The highlight, drawn here only for a frame of this origin.
  const overlay = document.createElement('div');
  overlay.className = 'qai-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  viewport.append(overlay);

  // ---------- the page's side: native pane or frame ----------

  const replies = new Map();
  let lastId = 0;
  let agentSource = null;

  const frameHost = () => !native() && window.ORC_QA_INSPECTOR_FRAME === true;
  const frameWindow = () => frame()?.contentWindow || null;
  const loadAgent = () => (agentSource ??= Promise.all(AGENT.map(url => fetch(url)
    .then(response => (response.ok ? response.text() : Promise.reject(new Error('no agent'))))))
    .then(parts => parts.join('\n').replace(/^export /gm, '')));

  // Orc.app keeps the agent and installs it in every page the pane loads.
  let installed = false;
  function install() {
    if (installed || !native()) return;
    installed = true;
    loadAgent().then(source => {
      post({ action: 'inspector-script', source });
      sendPalette();
    }).catch(() => { installed = false; });
  }

  // Only the frame's own window may speak for the page there.
  window.addEventListener('message', event => {
    if (!isActive() || !frameHost() || !event.source || event.source !== frameWindow() || event.data?.orcInspector !== 'event') return;
    receive(event.data.message);
  }, { signal });

  function command(cmd) {
    const target = frameHost() ? frameWindow() : null;
    if (!target && !native()) return Promise.resolve(null);
    const id = 'c' + (++lastId);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { replies.delete(id); resolve(null); }, cmd.type === 'audit' ? 30000 : 5000);
      replies.set(id, { resolve, reject, timer });
      if (target) target.postMessage({ orcInspector: 'command', id, command: cmd }, '*');
      else post({ action: 'inspector', command: { ...cmd, id } });
    });
  }
  const tell = cmd => { command(cmd).catch(() => {}); };

  // The app draws the highlight in the theme's own colours.
  function sendPalette() {
    if (!native()) return;
    const probe = document.createElement('span');
    probe.style.display = 'none';
    pageView.append(probe);
    const style = getComputedStyle(panel);
    const color = name => hexOf(style.getPropertyValue(name).trim(), probe);
    post({ action: 'inspector-palette', colors: {
      content: color('--qai-content'), padding: color('--qai-padding'), border: color('--qai-border'),
      margin: color('--qai-margin'), outline: color('--qai-outline'), line: color('--qai-outline'),
    } });
    probe.remove();
  }

  // ---------- events from the page ----------

  function receive(message) {
    if (!message || typeof message !== 'object') return;
    if (!state.seen && message.event !== 'reply') {
      state.seen = true;
      sync();
    }
    switch (message.event) {
      case 'reply': {
        const waiting = replies.get(message.id);
        if (!waiting) return;
        replies.delete(message.id);
        clearTimeout(waiting.timer);
        if (message.error) waiting.reject(new Error(message.error));
        else waiting.resolve(message.result ?? null);
        return;
      }
      case 'ready':
        state.page = message.page || null;
        pageChanged();
        return;
      case 'overlay':
        state.labels = Array.isArray(message.labels) ? message.labels : [];
        if (frameHost()) drawOverlay(message.shapes || []);
        if (state.draft && message.anchor?.node === state.draft.node) {
          state.draft.rect = message.anchor.rect;
          placeDraft();
          syncCutouts();
        }
        drawLayer();
        return;
      case 'hover':
        state.hover = message.node ? { tip: message.tip, rect: message.rect } : null;
        drawLayer();
        return;
      case 'pick':
        state.picking = false;
        showDetails(message.details, { reveal: true });
        if (!state.open) openPanel();
        sync();
        return;
      case 'annotate':
        startDraft(message);
        return;
      case 'pins':
        state.pins = Array.isArray(message.pins) ? message.pins : [];
        drawLayer();
        return;
      case 'escape':
        stopPicking();
        return;
      // Where the design's parts are on the page, and the ones pointed at and picked there.
      case 'place':
        // Parts can be picked as soon as the design is on the page; after
        // that Inspect is the person's to turn off, to use the app.
        if (state.design && message.origin && !state.design.found) {
          state.design.found = true;
          startPicking();
        }
        onDesign(message);
        return;
      case 'layers':
      case 'point':
      case 'press':
      case 'alt':
        onDesign(message);
        return;
      case 'changed':
        if (state.open) refresh();
        return;
      default:
    }
  }

  // A new page: nothing on it is picked, and its pins are its own.
  function pageChanged() {
    resetAudit();
    state.details = null;
    state.pins = [];
    state.children.clear();
    state.expanded.clear();
    state.hover = null;
    state.labels = [];
    state.draft = null;
    // The page's agent is new and knows nothing yet.
    lastMode = null;
    lastPins = '';
    pushMode();
    pushPins();
    pushDesign();
    if (frameHost()) drawOverlay([]);
    drawPanel();
    drawLayer();
  }

  // ---------- modes ----------

  const agentMode = () => {
    if (!state.available) return 'off';
    if (state.annotating) return 'annotate';
    if (state.picking) return 'pick';
    return state.open || state.design || notesHere().length ? 'idle' : 'off';
  };

  let lastMode = null;
  function pushMode() {
    const mode = agentMode();
    if (mode === lastMode) return;
    lastMode = mode;
    tell({ type: 'mode', mode });
  }

  function pushDesign() {
    if (!state.design || !state.available) return;
    const { root, layers, words, guides } = state.design;
    tell({ type: 'design', root, layers, words, guides });
  }

  function startPicking() {
    if (!state.available) return;
    state.picking = true;
    state.annotating = false;
    state.draft = null;
    if (!state.open && !state.design) openPanel();
    sync();
    announce('Pick an element on the page. Esc stops.');
  }

  function stopPicking() {
    if (!state.picking && !state.annotating) return;
    state.picking = false;
    state.annotating = false;
    state.draft = null;
    state.hover = null;
    sync();
  }

  function toggleInspect() {
    if (state.picking) stopPicking();
    else startPicking();
  }

  function toggleAnnotate() {
    state.annotating = !state.annotating;
    state.picking = false;
    state.hover = null;
    if (!state.annotating) state.draft = null;
    sync();
    announce(state.annotating ? 'Annotate is on. Click an element to pin a note to it.' : 'Annotate is off.');
  }

  function openPanel() {
    state.open = true;
    panel.hidden = false;
    applyHeight();
    drawPanel();
  }

  function closePanel() {
    resetAudit();
    state.open = false;
    state.picking = false;
    state.details = null;
    state.hover = null;
    panel.hidden = true;
    sync();
  }

  // ---------- the panel's contents ----------

  async function refresh() {
    let details = null;
    try { details = await command({ type: 'details' }); } catch {}
    if (details) showDetails(details);
    else if (state.details) { state.details = null; drawPanel(); }
    const fresh = [...state.expanded].filter(node => !details?.children?.[node]);
    for (const node of fresh) {
      try {
        const list = await command({ type: 'children', node });
        if (list) state.children.set(node, list);
        else state.expanded.delete(node);
      } catch {}
    }
    drawTree();
  }

  function showDetails(details, { reveal = false } = {}) {
    if (!details) return;
    state.details = details;
    for (const [node, list] of Object.entries(details.children || {})) state.children.set(node, list);
    // The tree opens down to the picked element.
    if (reveal) for (const crumb of details.path.slice(0, -1)) state.expanded.add(crumb.node);
    drawPanel();
    if (reveal) requestAnimationFrame(() => tree.querySelector('.qai-row.sel')?.scrollIntoView({ block: 'nearest' }));
  }

  async function select(node, reveal = false) {
    const version = auditVersion;
    let details = null;
    try { details = await command({ type: 'select', node, reveal }); } catch {}
    if (reveal && version !== auditVersion) return;
    if (details) showDetails(details, { reveal });
    else if (reveal) auditStatus.textContent = 'Element unavailable. Run the audit again.';
  }

  // Keep the audit separate from the live tree: DOM changes refresh the tree,
  // not the report, its scroll position or the focused result.
  let auditVersion = 0;
  function resetAudit() {
    auditVersion++;
    auditButton.removeAttribute('aria-disabled');
    auditStatus.textContent = 'Check this page with axe, excluding embedded frames.';
    issues.replaceChildren();
  }

  async function runAudit() {
    if (auditButton.hasAttribute('aria-disabled')) return;
    stopPicking();
    const version = ++auditVersion;
    auditButton.setAttribute('aria-disabled', 'true');
    auditStatus.textContent = 'Checking this page…';
    issues.replaceChildren();
    const result = await command({ type: 'audit' }).catch(() => null);
    if (version !== auditVersion) return;
    auditButton.removeAttribute('aria-disabled');
    if (!result) {
      auditStatus.textContent = 'Could not check this page. Try again.';
      return;
    }
    const { total, incomplete } = result;
    let summary = total ? `${total} ${total === 1 ? 'issue' : 'issues'}.` : 'Axe found no issues.';
    if (total > result.issues.length) summary += ` Showing the first ${result.issues.length}.`;
    if (incomplete) summary += ` ${incomplete} ${incomplete === 1 ? 'check needs' : 'checks need'} review.`;
    auditStatus.textContent = summary;
    issues.innerHTML = result.issues.map(issue => `<button type="button" class="qai-issue" data-node="${escapeHtml(issue.node)}">
      ${escapeHtml(issue.help)}<span>${escapeHtml(issue.impact)} · <code>${escapeHtml(issue.selector)}</code></span>
    </button>`).join('');
  }

  async function toggleNode(node) {
    if (state.expanded.has(node)) {
      state.expanded.delete(node);
      drawTree();
      return;
    }
    state.expanded.add(node);
    if (!state.children.has(node)) {
      try {
        const list = await command({ type: 'children', node });
        if (list) state.children.set(node, list);
      } catch {}
    }
    drawTree();
  }

  const tagHtml = item => {
    const attrs = item.attrs.map(([name, value]) => `&nbsp;<span class="qai-a">${escapeHtml(name)}</span>${value === '' ? '' : `<span class="qai-p">="</span><span class="qai-v">${escapeHtml(value)}</span><span class="qai-p">"</span>`}`).join('');
    return `<span class="qai-p">&lt;</span><span class="qai-t">${escapeHtml(item.tag)}</span>${attrs}<span class="qai-p">&gt;</span>`;
  };
  const closeHtml = item => `<span class="qai-p">&lt;/</span><span class="qai-t">${escapeHtml(item.tag)}</span><span class="qai-p">&gt;</span>`;

  function rowsFor(item, depth, rows) {
    const selected = state.details?.node === item.node;
    const open = state.expanded.has(item.node) && state.children.has(item.node);
    const expandable = item.childCount > 0;
    let body = tagHtml(item);
    if (!expandable && !item.empty) body += `${item.text ? `<span class="qai-txt">${escapeHtml(item.text)}</span>` : ''}${closeHtml(item)}`;
    else if (expandable && !open) body += `<span class="qai-p">…</span>${closeHtml(item)}`;
    const twisty = expandable ? `<span class="qai-tw" data-act="twisty">${open ? CHEVRON.open : CHEVRON.shut}</span>` : '<span class="qai-tw"></span>';
    rows.push(`<div class="qai-row${selected ? ' sel' : ''}" role="treeitem" style="--d:${depth}" data-node="${escapeHtml(item.node)}"${expandable ? ` aria-expanded="${open}"` : ''} aria-selected="${selected}" aria-level="${depth + 1}">${twisty}<span class="qai-code">${body}</span></div>`);
    if (!open) return;
    for (const child of state.children.get(item.node)) rowsFor(child, depth + 1, rows);
    rows.push(`<div class="qai-row qai-closing" role="none" style="--d:${depth}"><span class="qai-tw"></span><span class="qai-code">${closeHtml(item)}</span></div>`);
  }

  function drawTree() {
    const details = state.details;
    if (!details) {
      tree.innerHTML = `<p class="qai-empty">${state.picking ? 'Click an element on the page.' : 'Press Inspect, then click an element on the page.'}</p>`;
      crumbs.innerHTML = '';
      return;
    }
    const keep = tree.scrollTop;
    const rows = [];
    rowsFor(details.root, 0, rows);
    tree.innerHTML = rows.join('');
    tree.scrollTop = keep;
    crumbs.innerHTML = details.path.filter(crumb => crumb.name !== 'html').map((crumb, index, list) => {
      const now = index === list.length - 1;
      return `<button type="button" class="qai-crumb${now ? ' now' : ''}" data-node="${escapeHtml(crumb.node)}"${now ? ' aria-current="true"' : ''}>${escapeHtml(crumb.name)}</button>${now ? '' : CHEVRON.shut}`;
    }).join('');
    crumbs.scrollLeft = crumbs.scrollWidth;
  }

  const swatch = (name, value) => {
    const text = value.trim();
    return COLOR_PROPS.test(name) && COLOR_VALUE.test(text) && CSS.supports('color', text)
      ? `<span class="qai-swatch" style="background:${escapeHtml(text)}"></span>` : '';
  };

  function stylesHtml(details) {
    const rules = details.rules.filter(rule => rule.decls.length || !rule.inline);
    const blocks = rules.map(rule => `<div class="qai-rule">
        <div class="qai-rule-head"><span class="qai-sel">${escapeHtml(rule.selector)} {</span>${rule.source ? `<span class="qai-src">${escapeHtml(rule.source)}</span>` : ''}</div>
        ${rule.decls.map(decl => `<div class="qai-decl${decl.overridden ? ' over' : ''}"${decl.overridden ? ' title="Overridden by a stronger rule"' : ''}><span class="qai-k">${escapeHtml(decl.name)}</span>: ${swatch(decl.name, decl.value)}${escapeHtml(decl.value)}${decl.important ? ' !important' : ''};</div>`).join('')}
        <div>}</div></div>`).join('');
    const foreign = details.unreadable
      ? `<p class="qai-note">${details.unreadable === 1 ? 'One stylesheet comes from another site, so its rules show only under Computed.' : `${details.unreadable} stylesheets come from another site, so their rules show only under Computed.`}</p>` : '';
    return (blocks || '<p class="qai-note">No rules on this page’s stylesheets match it.</p>') + foreign;
  }

  const computedHtml = details => `<dl class="qai-computed">${details.computed.map(item => `<dt class="qai-k">${escapeHtml(item.name)}</dt><dd>${swatch(item.name, item.value)}${escapeHtml(item.value)}</dd>`).join('')}</dl>`;

  function boxHtml(box) {
    const sides = values => {
      const [top, right, bottom, left] = values.map(value => (value ? String(value) : '–'));
      return `<span class="qai-n t">${top}</span><span class="qai-n b">${bottom}</span><span class="qai-n l">${left}</span><span class="qai-n r">${right}</span>`;
    };
    return `<div class="qai-bm m"><span class="qai-lbl">margin</span>${sides(box.margin)}
      <div class="qai-bm br"><span class="qai-lbl">border</span>${sides(box.border)}
        <div class="qai-bm pd"><span class="qai-lbl">padding</span>${sides(box.padding)}
          <div class="qai-bm ct">${box.width} × ${box.height}</div></div></div></div>`;
  }

  function drawPanel() {
    if (panel.hidden) return;
    drawTree();
    const details = state.details;
    copyButton.disabled = !details;
    for (const tab of tabs) {
      const active = tab.dataset.tab === state.tab;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    auditView.hidden = state.tab !== 'audit';
    sideBody.hidden = !auditView.hidden;
    if (!details || !auditView.hidden) {
      sideBody.innerHTML = '';
      boxView.hidden = true;
      return;
    }
    const keep = sideBody.scrollTop;
    sideBody.innerHTML = state.tab === 'styles' ? stylesHtml(details) : computedHtml(details);
    sideBody.scrollTop = keep;
    boxView.hidden = false;
    boxView.innerHTML = boxHtml(details.box);
  }

  // ---------- the panel's height ----------

  function maxHeight() {
    const room = pageView.getBoundingClientRect().height - (toolbar.bar?.offsetHeight || 48);
    return Math.max(MIN_HEIGHT, room - MIN_PAGE);
  }

  function applyHeight() {
    const height = Math.round(clamp(state.height, MIN_HEIGHT, maxHeight()));
    panel.style.height = `${height}px`;
    syncFloor();
  }

  function syncFloor() {
    const pane = pageView.parentElement;
    if (!pane) return;
    const floor = !panel.hidden && !pageView.hidden ? panel.offsetHeight : 0;
    if (floor) pane.style.setProperty('--qa-floor', `${floor}px`);
    else pane.style.removeProperty('--qa-floor');
  }

  const resize = panel.querySelector('.qai-resize');
  resize.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    resize.setPointerCapture(event.pointerId);
    const startY = event.clientY;
    const startHeight = panel.offsetHeight;
    panel.classList.add('is-resizing');
    const move = moved => {
      state.height = clamp(startHeight + startY - moved.clientY, MIN_HEIGHT, maxHeight());
      applyHeight();
    };
    const end = () => {
      panel.classList.remove('is-resizing');
      resize.removeEventListener('pointermove', move);
      resize.removeEventListener('pointerup', end);
      resize.removeEventListener('pointercancel', end);
      try { localStorage.setItem(HEIGHT_KEY, String(Math.round(state.height))); } catch {}
    };
    resize.addEventListener('pointermove', move);
    resize.addEventListener('pointerup', end);
    resize.addEventListener('pointercancel', end);
  });
  resize.addEventListener('keydown', event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    state.height = clamp(panel.offsetHeight + (event.key === 'ArrowUp' ? 24 : -24), MIN_HEIGHT, maxHeight());
    applyHeight();
    try { localStorage.setItem(HEIGHT_KEY, String(Math.round(state.height))); } catch {}
  });

  // ---------- labels, pins and the note box ----------

  const viewportBox = () => ({ width: viewport.clientWidth, height: viewport.clientHeight });

  function tipHtml(tip) {
    const row = (name, value, extra = '') => `<dt>${name}</dt><dd${extra}>${value}</dd>`;
    const swatchOf = color => (color ? `<span class="qai-swatch" style="background:${escapeHtml(color)}"></span>` : '');
    const rows = [];
    if (tip.color) rows.push(row('Color', `${swatchOf(tip.color)}${escapeHtml(tip.color)}`));
    rows.push(row('Font', escapeHtml(tip.font)));
    rows.push(row('Background', `${swatchOf(tip.background)}${escapeHtml(tip.background)}${tip.gradient ? ' <span class="qai-none">in a gradient</span>' : ''}`));
    if (tip.contrast != null) {
      const ratio = Number(tip.contrast).toFixed(2);
      const below = Number(ratio) > tip.contrast && (ratio === '4.50' || ratio === '3.00');
      rows.push(row('Contrast', `${below ? '&lt;' : ''}${ratio}${tip.contrastPasses ? ', passes AA' : ', below AA'}`, tip.contrastPasses ? '' : ' class="qai-bad"'));
    }
    rows.push('<span class="qai-tip-sep" aria-hidden="true"></span>');
    rows.push(row('Name', tip.label ? escapeHtml(tip.label) : '<span class="qai-none">none</span>'));
    rows.push(row('Role', tip.role ? escapeHtml(tip.role) : '<span class="qai-none">generic</span>'));
    rows.push(row('Keyboard', tip.focusable ? 'focusable' : 'not focusable'));
    return `<div class="qai-tip-head"><span class="qai-tip-sel mono">${escapeHtml(tip.name)}</span><span class="qai-tip-size mono">${tip.width} × ${tip.height}</span></div><dl>${rows.join('')}</dl>`;
  }

  // Under the element when it fits, else above it, else at the page's foot.
  function placeBox(node, rect, width, gap = 8) {
    const area = viewportBox();
    const height = node.offsetHeight;
    let top = rect.y + rect.height + gap;
    if (top + height > area.height - 4) top = rect.y - height - gap;
    if (top < 4) top = clamp(rect.y + rect.height + gap, 4, area.height - height - 4);
    const left = clamp(rect.x, 4, area.width - width - 4);
    node.style.left = `${Math.round(left)}px`;
    node.style.top = `${Math.round(top)}px`;
  }

  let layerKey = '';
  function drawLayer() {
    const draft = state.draft;
    const notesList = notesHere();
    const pins = state.pins.filter(pin => !pin.missing && pin.visible !== false).map(pin => {
      const note = notesList.find(item => item.id === pin.id);
      return note ? { ...pin, n: note.n, note: note.note } : null;
    }).filter(Boolean);
    const key = JSON.stringify([state.hover, state.labels, pins, Boolean(draft)]);
    if (key === layerKey) return;
    layerKey = key;
    if (!draft) draftLayer.replaceChildren();
    const parts = [];
    for (const pin of pins) {
      parts.push(`<button type="button" class="qai-pin" data-act="pin" data-note="${escapeHtml(pin.id)}" data-qa-cutout data-qa-cutout-radius="12" style="left:${pin.x}px;top:${pin.y}px" aria-label="Note ${pin.n}: ${escapeHtml(pin.note)}" title="${escapeHtml(pin.note)}">${pin.n}</button>`);
    }
    if (!draft && state.hover?.tip) {
      parts.push(`<div class="qai-tip" data-qa-cutout="show" data-qa-cutout-radius="8">${tipHtml(state.hover.tip)}</div>`);
    }
    for (const label of state.labels) {
      const kind = `${label.kind === 'gap' ? `gap ${label.vertical ? 'v' : 'h'}` : label.kind === 'tag' ? 'tag' : 'size'}${label.off ? ' is-off' : ''}`;
      parts.push(`<span class="qai-pill ${kind}" data-qa-cutout="show" data-qa-cutout-radius="4" style="left:calc(${label.x}px * var(--qa-page-scale, 1));top:calc(${label.y}px * var(--qa-page-scale, 1))">${escapeHtml(label.text)}</span>`);
    }
    layer.innerHTML = parts.join('');
    const tip = layer.querySelector('.qai-tip');
    if (tip && state.hover) placeBox(tip, state.hover.rect, tip.offsetWidth);
    syncCutouts();
  }

  // ---------- notes ----------

  // The current step's notes on elements of the page showing now.
  function notesHere() {
    const list = notes() || [];
    if (!state.page || state.design) return [];
    return list.filter(note => !note.page || note.page === state.page);
  }

  let lastPins = '';
  function pushPins() {
    const list = state.available ? notesHere().map(note => ({ id: note.id, selector: note.selector })) : [];
    const key = JSON.stringify(list);
    if (key === lastPins) return;
    lastPins = key;
    tell({ type: 'pins', notes: list });
  }

  function startDraft(message) {
    state.draft = {
      node: message.node, selector: message.selector, label: message.label || null,
      rect: message.rect, page: message.page || state.page, busy: false, n: (notes() || []).length + 1,
    };
    draftLayer.innerHTML = `<span class="qai-marker" data-qa-cutout="show" data-qa-cutout-radius="11" aria-hidden="true"></span>
      <div class="qai-notebox" role="dialog" aria-label="Note on ${escapeHtml(message.name || message.selector)}" data-qa-cutout>
        <button type="button" data-act="note-cancel" title="Cancel (Esc)" aria-label="Cancel">${CLOSE_ICON}</button>
        <textarea rows="1" aria-label="Note on this element" placeholder="Add a comment…"></textarea>
        <button type="button" data-act="note-add" title="Add note (Enter)" aria-label="Add note">${CHECK_ICON}</button>
        <p class="qai-note-error" role="alert" hidden></p>
      </div>`;
    updateDraft();
    drawLayer();
    draftLayer.querySelector('textarea').focus({ preventScroll: true });
  }

  function placeDraft() {
    const { rect } = state.draft;
    const area = viewportBox();
    const box = draftLayer.querySelector('.qai-notebox');
    const marker = draftLayer.querySelector('.qai-marker');
    const x = rect.x + rect.width / 2;
    const center = node => Math.round(clamp(x - node.offsetWidth / 2, 4, area.width - node.offsetWidth - 4));
    const gap = 8;
    const height = box.offsetHeight + marker.offsetHeight + gap;
    const below = rect.y + rect.height + gap;
    const above = below + height > area.height - 4 && rect.y - gap > area.height - below;
    const top = clamp(above ? rect.y - gap - height : below, 4, area.height - height - 4);
    marker.style.left = `${center(marker)}px`;
    marker.style.top = `${Math.round(above ? top + box.offsetHeight + gap : top)}px`;
    box.style.left = `${center(box)}px`;
    box.style.top = `${Math.round(above ? top : top + marker.offsetHeight + gap)}px`;
  }

  function updateDraft(error = '') {
    const box = draftLayer.querySelector('.qai-notebox');
    const input = box.querySelector('textarea');
    const feedback = box.querySelector('[role="alert"]');
    feedback.textContent = error;
    feedback.hidden = !error;
    const { busy } = state.draft;
    input.readOnly = busy;
    box.setAttribute('aria-busy', String(busy));
    box.querySelector('[data-act="note-add"]').disabled = busy || !input.value.trim();
    box.querySelector('[data-act="note-cancel"]').disabled = busy;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
    const expanded = Boolean(input.value || error);
    box.classList.toggle('expanded', expanded);
    box.dataset.qaCutoutRadius = expanded ? '12' : '22';
    placeDraft();
    syncCutouts();
  }

  draftLayer.addEventListener('input', () => updateDraft());
  const draftResizeObserver = new ResizeObserver(() => {
    if (isActive() && state.draft) updateDraft(draftLayer.querySelector('[role="alert"]').textContent);
  });
  draftResizeObserver.observe(viewport);

  function cancelDraft() {
    if (!state.draft) return;
    state.draft = null;
    tell({ type: 'mark', node: null });
    drawLayer();
  }

  async function snapshot(rect) {
    if (!native()) return null;
    const requestId = 's' + (++lastId);
    return new Promise(resolve => {
      const timer = setTimeout(() => { snapshots.delete(requestId); resolve(null); }, 4000);
      snapshots.set(requestId, image => { clearTimeout(timer); resolve(image); });
      post({ action: 'element-snapshot', requestId, rect });
    });
  }
  const snapshots = new Map();

  async function submitDraft() {
    const draft = state.draft;
    const input = draftLayer.querySelector('textarea');
    if (!draft || !input || draft.busy) return;
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    draft.busy = true;
    updateDraft();
    const image = await snapshot(draft.rect);
    if (state.draft !== draft) return;
    const error = await addNote({ note: text, selector: draft.selector, label: draft.label, page: draft.page, image });
    if (state.draft !== draft) return;
    if (error) {
      draft.busy = false;
      updateDraft(error);
      input.focus({ preventScroll: true });
      return;
    }
    cancelDraft();
    announce(`Note ${draft.n} added to this step.`);
  }

  // ---------- the highlight, for a frame of this origin ----------

  function drawOverlay(shapes) {
    overlay.innerHTML = shapes.map(shape => {
      if (shape.kind === 'line') {
        const vertical = shape.x1 === shape.x2;
        const x = Math.min(shape.x1, shape.x2), y = Math.min(shape.y1, shape.y2);
        const style = vertical
          ? `left:${x}px;top:${y}px;height:${Math.abs(shape.y2 - shape.y1)}px`
          : `left:${x}px;top:${y}px;width:${Math.abs(shape.x2 - shape.x1)}px`;
        return `<i class="qai-line ${vertical ? 'v' : 'h'}" style="${style}"></i>`;
      }
      const style = `left:${shape.x}px;top:${shape.y}px;width:${shape.width}px;height:${shape.height}px`;
      if (shape.kind === 'outline') return `<i class="qai-outline${shape.dashed ? ' dashed' : ''}" style="${style};border-radius:${Number(shape.radius) || 0}px"></i>`;
      return `<i class="qai-fill ${escapeHtml(shape.fill)}" style="${style}"></i>`;
    }).join('');
  }

  // ---------- controls ----------

  inspectButton.addEventListener('click', toggleInspect);
  annotateButton.addEventListener('click', toggleAnnotate);
  auditButton.addEventListener('click', runAudit);
  panel.querySelector('.qai-tabs').addEventListener('keydown', event => {
    const index = tabs.indexOf(event.target);
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next == null) return;
    event.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    tab.click();
    tab.focus();
  });

  panel.addEventListener('click', event => {
    const control = event.target.closest('[data-act], [data-tab], [data-node]');
    if (!control) return;
    if (control.dataset.act === 'close') return closePanel();
    if (control.dataset.act === 'copy-selector') return copySelector();
    if (control.dataset.tab) {
      state.tab = control.dataset.tab;
      drawPanel();
      return;
    }
    const row = event.target.closest('[data-node]');
    if (!row) return;
    if (event.target.closest('[data-act="twisty"]')) return toggleNode(row.dataset.node);
    select(row.dataset.node, issues.contains(row));
  });
  panel.addEventListener('dblclick', event => {
    const row = event.target.closest('.qai-row[data-node][aria-expanded]');
    if (row) toggleNode(row.dataset.node);
  });
  // Pointing at a row in the tree shows that element on the page.
  let marked = null;
  panel.addEventListener('pointerover', event => {
    const node = event.target.closest?.('[data-node]')?.dataset.node || null;
    if (state.draft || node === marked) return;
    marked = node;
    tell({ type: 'mark', node });
  });
  panel.addEventListener('pointerleave', () => {
    if (!marked) return;
    marked = null;
    tell({ type: 'mark', node: null });
  });

  tree.addEventListener('keydown', event => {
    if (!state.details) return;
    const rows = [...tree.querySelectorAll('.qai-row[data-node]')];
    const index = rows.findIndex(row => row.classList.contains('sel'));
    const current = rows[index];
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const next = rows[index + (event.key === 'ArrowDown' ? 1 : -1)];
      event.preventDefault();
      if (next) select(next.dataset.node);
    } else if ((event.key === 'ArrowRight' || event.key === 'ArrowLeft') && current?.hasAttribute('aria-expanded')) {
      const open = current.getAttribute('aria-expanded') === 'true';
      event.preventDefault();
      if (open !== (event.key === 'ArrowRight')) toggleNode(current.dataset.node);
    }
  });

  async function copySelector() {
    const selector = state.details?.selector;
    if (!selector) return;
    try {
      await navigator.clipboard.writeText(selector);
      status.textContent = 'Copied';
    } catch {
      status.textContent = 'Could not copy';
    }
    setTimeout(() => { status.textContent = ''; }, 1800);
  }

  layer.addEventListener('click', event => {
    const control = event.target.closest('[data-act]');
    if (!control) return;
    if (control.dataset.act === 'pin') {
      const note = notesHere().find(item => item.id === control.dataset.note);
      if (note) tell({ type: 'reveal', selector: note.selector });
      document.dispatchEvent(new CustomEvent('orc-qa-element-note', { detail: { id: control.dataset.note } }));
    }
  });
  draftLayer.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.act;
    if (action === 'note-add') submitDraft();
    if (action === 'note-cancel') cancelDraft();
  });
  draftLayer.addEventListener('keydown', event => {
    if (event.isComposing || state.draft.busy) return;
    if (event.target.matches('textarea') && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitDraft();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelDraft();
    }
  });

  // Esc stops picking; ⌘⇧C starts it, as in a browser's own tools. In Orc.app
  // a press the page does not take reaches the app's menu, which says
  // `inspector-shortcut`, so the key works with the browser pane focused too.
  let shortcutAt = 0;
  function shortcut() {
    const now = Date.now();
    if (now - shortcutAt < 300 || !state.available) return;
    shortcutAt = now;
    toggleInspect();
  }
  document.addEventListener('keydown', event => {
    if (!isActive()) return;
    if (event.key === 'Escape' && (state.picking || state.annotating) && !event.defaultPrevented && !event.target.closest?.('dialog[open], .qai-notebox')) {
      stopPicking();
      return;
    }
    if (event.metaKey && event.shiftKey && !event.altKey && !event.ctrlKey && event.key.toLowerCase() === 'c' && state.available) {
      event.preventDefault();
      shortcut();
    }
  }, { signal });

  window.addEventListener('orc-qa-browser', event => {
    if (!isActive()) return;
    const detail = event.detail || {};
    if (detail.tabId && detail.tabId !== tabId()) return;
    if (detail.type === 'inspector') receive(detail);
    else if (detail.type === 'inspector-shortcut') shortcut();
    else if (detail.type === 'element-snapshot') {
      const done = snapshots.get(detail.requestId);
      if (!done) return;
      snapshots.delete(detail.requestId);
      done(detail.dataUrl || null);
    }
  }, { signal });

  window.addEventListener('resize', () => { if (isActive() && state.open) applyHeight(); }, { signal });
  // A theme or mode change repaints the highlight in the new colours.
  const paletteObserver = new MutationObserver(() => { if (isActive()) sendPalette(); });
  paletteObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style', 'data-fun-mode'] });

  // ---------- keeping up with the QA window ----------

  // Called on each redraw: whether there is a page to inspect, and the notes
  // the current step holds.
  function sync({ available = state.wanted } = {}) {
    state.wanted = Boolean(available);
    const host = native() || (frameHost() && Boolean(frameWindow()));
    // Orc.app gets the agent as soon as there is a page; the controls wait
    // until it answers, so an app too old to run it never shows them.
    if (state.wanted && native()) install();
    const can = state.wanted && host && state.seen;
    if (can !== state.available) {
      state.available = can;
      if (can) pushDesign();
      else {
        state.picking = false;
        state.annotating = false;
        state.draft = null;
        state.hover = null;
        state.labels = [];
        state.pins = [];
      }
    }
    inspectButton.hidden = annotateButton.hidden = !state.seen || (!native() && !frameHost());
    // A note goes to a QA step, and there is none beside a design.
    if (state.design) annotateButton.hidden = true;
    inspectButton.disabled = !can;
    annotateButton.disabled = !can || !step();
    if (annotateButton.disabled) {
      state.annotating = false;
      state.draft = null;
    }
    inspectButton.setAttribute('aria-pressed', String(state.picking));
    annotateButton.setAttribute('aria-pressed', String(state.annotating));
    panel.hidden = !state.open || !can;
    if (!panel.hidden) applyHeight();
    else syncFloor();
    if (state.open && can) drawPanel();
    pushMode();
    pushPins();
    drawLayer();
  }

  return {
    sync,
    leaveTab() {
      sync({ available: false });
      state.open = state.seen = false;
      state.page = null;
      for (const { timer, resolve } of replies.values()) {
        clearTimeout(timer);
        resolve(null);
      }
      replies.clear();
      pageChanged();
    },
    enterTab() { tell({ type: 'ready' }); },
    // The browser started loading another page.
    navigating() {
      resetAudit();
      state.page = null;
      state.hover = null;
      state.labels = [];
      state.pins = [];
      state.draft = null;
      layerKey = '';
      drawLayer();
    },
    // Puts the page beside its design, or takes it away with null.
    setDesign(design) {
      const had = state.design;
      state.design = design && { ...design, found: false };
      if (design) {
        closePanel();
        pushDesign();
      } else if (had) {
        tell({ type: 'design', layers: null });
        stopPicking();
      }
      sync();
    },
    // A guide moved, a pair picked or the canvas dragged on the design's side.
    tellDesign(cmd) {
      if (!state.design) return;
      if (cmd.type === 'guides') state.design.guides = { x: cmd.x, y: cmd.y };
      tell(cmd);
    },
    get available() { return state.available; },
    get open() { return state.open; },
    get picking() { return state.picking; },
    dispose() {
      ac.abort();
      draftResizeObserver.disconnect();
      paletteObserver.disconnect();
      for (const { timer, resolve } of replies.values()) {
        clearTimeout(timer);
        resolve(null);
      }
      replies.clear();
      for (const done of snapshots.values()) done(null);
      snapshots.clear();
    },
  };
}
