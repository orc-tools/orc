// orc-ui: Pane find, preview badge, browser-to-app handoff, polling boot, and lightbox.

import { setupMarkup } from './image-markup.js';
import { feedbackRunId } from './image-feedback.js';
import { openPairs, pairExportMenu, pairsFit, picturePair, pictureZoom, restorePictureFocus, sentScreens, tableScreens } from './picture-pairs.js';
import { orcRegisterOverlayCloser } from './panel-navigation.js';
import { fetchConfigData } from './config-data.js';
import { markSilentSoundCatchUp, noteWindowVisible, playSoundsHere, refresh, routeWithViewTransition, runPollFallbackDue, runsPushedLive, setSoundsEnabled, silenceSoundsUntilVisible, soundsPlayElsewhere, closeSettingsToOrigin } from './activity.js';
import { closeImageMenu, isImageMenuOpen, wasImageMenuDismissedOverLightbox } from './image-menu.js';
import { $, announce, artifactRoute, esc, holdInert, isOrcApp, mediaRoute, runById, selectArtifact, setSidebarProjectOrder } from './core.js';
import { openRunAsset } from './secondary-screens.js';
import { mediaKind } from './chat-timeline.js';
import { diffHiddenFindCounts } from './diff-panel-state.js';
import { renderList, syncSettledRuns } from './filters.js';
import { openNextForYou } from './next-for-you.js';
import { liveEventsConnected, onLiveEvent, startLiveEvents } from './live-events.js';
import { hasUnsavedInstructions, projectOrderFromConfigPayload, settingsDirty, settingsViewActive } from './settings-state.js';
import { planPictureNotes } from './plan-notes-model.js';
import { setCustomSounds, setEventSounds } from './sound.js';
import { setShortcutOverrides } from './shortcuts.js';
import { receiveNotification } from './workspace-notifications.js';
import { keepToastsClearOf, toast } from './toast.js';
import { startShortcutTips } from './shortcut-tips.js';

// The query flag on a URL Orc.app hands to the browser: that tab keeps the
// page instead of handing it back to the app.
const STAY_IN_BROWSER_PARAM = 'stay';

// TESTABLE: content-find helpers
// One pattern for every place Find counts, so the pane and the diff's folded
// files agree on what a match is.
function contentFindPattern(query) {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
}

function contentFindMatches(nodes, query, doc) {
  if (!query) return [];
  const segments = [];
  let text = '';
  for (const node of nodes) {
    const start = text.length;
    text += node.data;
    segments.push({ node, start, end: text.length });
  }
  const found = [];
  let index = 0;
  for (const result of text.matchAll(contentFindPattern(query))) {
    const start = result.index, end = start + result[0].length;
    while (segments[index].end <= start) index++;
    const first = segments[index];
    while (segments[index].end < end) index++;
    const last = segments[index];
    if (first && last) found.push({
      doc, node: first.node, start: start - first.start,
      endNode: last.node, end: end - last.start,
    });
  }
  return found;
}

function wrappedMatchIndex(current, step, total) {
  return total ? (current + step + total) % total : -1;
}

// The diff redraws its rows as it scrolls, polls and changes layout, so the
// current match is found again by where it sits (its line and which match on
// that line), not by its place in a list that just changed. A key that is
// gone keeps the old position, held inside the new list.
function keptMatchIndex(keys, key, fallback) {
  const at = key ? keys.indexOf(key) : -1;
  if (at !== -1) return at;
  return keys.length ? Math.min(Math.max(fallback, 0), keys.length - 1) : -1;
}

function hiddenMatchesLabel(total) {
  return total === 1 ? '1 match' : `${total} matches`;
}
// END TESTABLE: content-find helpers

// For pane search, only the native shell owns the shortcut.
(function () {
  const bar = $('content-find'), input = $('content-find-input');
  const count = $('content-find-count'), prev = $('content-find-prev'), next = $('content-find-next');
  let matches = [], activeMatchIndex = -1, restoreTo = null, selectedDocument = null;

  const main = document.querySelector('main'), panel = $('run-diff');
  const content = $('content');
  let lastPane = null, scope = null;

  function rememberPane(event) {
    if (bar.contains(event.target)) return;
    lastPane = event.target.closest('#run-diff, main');
  }
  document.addEventListener('pointerdown', rememberPane, true);
  document.addEventListener('focusin', rememberPane, true);
  document.addEventListener('orc:side-panel', () => { lastPane = null; });

  function findScope() {
    const focus = document.activeElement;
    const pane = focus?.matches('iframe') ? focus.closest('#run-diff, main') : lastPane;
    if (!panel.hidden && (pane !== main || getComputedStyle(panel).position === 'fixed')) {
      return panel.querySelector('[role="tabpanel"]:not([hidden])');
    }
    if (!content.hidden) return content;
    return main.querySelector(':scope > [id$="-view"]:not([hidden])');
  }

  $('phone-actions').addEventListener('open', () => {
    $('phone-find').disabled = !findScope();
    $('phone-find').textContent = settingsViewActive ? 'Search settings' : 'Find on page';
  });

  // Every match gets a soft accent tint and the current one a solid accent, as
  // browser find does. The Highlight API paints over the text without touching
  // the diff's markup; WebKit before Safari 17.2 lacks it and keeps the old
  // selection. A ::highlight() rule only reaches text in its own tree, so each
  // shadow root and frame Find enters adopts the same sheet.
  const highlightsSupported = typeof Highlight === 'function' && Boolean(window.CSS?.highlights);
  const HIGHLIGHT_CSS = '::highlight(orc-find) { background-color: color-mix(in srgb, var(--accent, #78a9c2) 32%, transparent); }\n' +
    '::highlight(orc-find-current) { background-color: var(--accent, #78a9c2); color: var(--bg, #1a1c20); }';
  const styledTrees = new WeakSet();
  const paintedWindows = new Set();
  const roots = new Set();
  let currentKey = null, heldIndex = 0, refreshTimer = 0;

  function styleTree(tree) {
    if (!highlightsSupported || styledTrees.has(tree)) return;
    styledTrees.add(tree);
    const view = (tree.ownerDocument || tree).defaultView;
    try {
      const sheet = new view.CSSStyleSheet();
      sheet.replaceSync(HIGHLIGHT_CSS);
      tree.adoptedStyleSheets = [...tree.adoptedStyleSheets, sheet];
    } catch (err) {}
  }

  function collect(query) {
    roots.clear();
    if (!query || !scope) return [];
    const found = [];
    let nodes = [], tree;
    function flush() {
      if (!nodes.length) return;
      for (const match of contentFindMatches(nodes, query, nodes[0].ownerDocument)) found.push(match);
      nodes = [];
    }
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const root = node.getRootNode();
        const parent = node.parentElement || root.host;
        if (!node.data || !parent?.getClientRects().length) return;
        if (root !== tree) { flush(); tree = root; }
        nodes.push(node);
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node === bar || node.matches('script, style, template, [hidden], [aria-hidden="true"], .sr-only')) return;
        const style = node.ownerDocument.defaultView.getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        if (node.localName === 'iframe') {
          const body = node.contentDocument?.body;
          if (body) { styleTree(node.contentDocument); visit(body); }
          return;
        }
        if (node.shadowRoot) {
          roots.add(node.shadowRoot);
          styleTree(node.shadowRoot);
          visit(node.shadowRoot);
          return;
        }
        if (node.localName === 'slot') {
          const assigned = node.assignedNodes({ flatten: true });
          if (assigned.length) { assigned.forEach(visit); return; }
        }
      }
      node.childNodes.forEach(visit);
    }
    visit(scope);
    flush();
    const seen = new Map();
    for (const match of found) {
      const base = lineKey(match.node);
      const nth = seen.get(base) || 0;
      seen.set(base, nth + 1);
      match.key = base && `${base}#${nth}`;
    }
    return found;
  }

  // A diff row's file, side and index; other text has no stable place.
  function lineKey(node) {
    const element = node.parentElement;
    const line = element?.closest('[data-line-index], [data-line]');
    if (!line) return null;
    const side = line.closest('[data-deletions]') ? 'old' : 'new';
    const file = node.getRootNode().host?.closest('[data-path]')?.dataset.path ?? '';
    return `${file}|${side}|${line.getAttribute('data-line-index') ?? line.getAttribute('data-line')}`;
  }

  function clearHighlights() {
    for (const view of paintedWindows) {
      try {
        view.CSS.highlights.delete('orc-find');
        view.CSS.highlights.delete('orc-find-current');
      } catch (err) {}
    }
    paintedWindows.clear();
  }

  function paintHighlights() {
    clearHighlights();
    const byWindow = new Map();
    matches.forEach((match, index) => {
      const view = match.doc.defaultView;
      if (!view?.Highlight) return;
      if (!byWindow.has(view)) byWindow.set(view, { all: [], current: [] });
      const range = new view.StaticRange({ startContainer: match.node, startOffset: match.start, endContainer: match.endNode, endOffset: match.end });
      byWindow.get(view)[index === activeMatchIndex ? 'current' : 'all'].push(range);
    });
    for (const [view, { all, current }] of byWindow) {
      view.CSS.highlights.set('orc-find', new view.Highlight(...all));
      view.CSS.highlights.set('orc-find-current', new view.Highlight(...current));
      paintedWindows.add(view);
    }
  }

  // Folded and not-yet-painted diff files hold no rows to search, so their
  // header says how many matches wait inside.
  function markHiddenMatches({ clear = false } = {}) {
    const counts = !clear && input.value && scope?.closest('#run-diff')
      ? diffHiddenFindCounts(scope, contentFindPattern(input.value)) : new Map();
    for (const path of scope?.querySelectorAll('.diff-file-head .diff-path[data-find-hidden]') || []) {
      if (!counts.has(path)) path.removeAttribute('data-find-hidden');
    }
    for (const [path, total] of counts) path.dataset.findHidden = hiddenMatchesLabel(total);
  }

  function paintCount() {
    count.textContent = matches.length ? `${activeMatchIndex + 1} of ${matches.length}` : '0 matches';
    prev.disabled = next.disabled = matches.length === 0;
  }

  function clearSelection() {
    selectedDocument?.getSelection()?.removeAllRanges();
    selectedDocument = null;
  }

  function showMatch({ scroll }) {
    clearSelection();
    const match = matches[activeMatchIndex];
    // With nothing on screen (a folded file), the place is held for when the
    // rows come back.
    if (match) { currentKey = match.key; heldIndex = activeMatchIndex; }
    if (highlightsSupported) paintHighlights();
    else if (match) {
      // WebKit drops a Range added from a diff's shadow root while Find has focus.
      match.doc.getSelection().setBaseAndExtent(match.node, match.start, match.endNode, match.end);
      selectedDocument = match.doc;
    }
    if (match && scroll) scrollToMatch(match);
    paintCount();
  }

  // Centre the match by scrolling its pane up or down only. scrollIntoView
  // also slid the diff's code sideways to line up a long row's text node,
  // cutting the start off every line.
  function scrollToMatch(match) {
    const element = match.node.parentElement || match.node.getRootNode().host;
    const range = match.doc.createRange();
    range.setStart(match.node, match.start);
    range.setEnd(match.endNode, match.end);
    const rect = range.getBoundingClientRect();
    for (let node = element; node; node = node.parentElement || node.getRootNode().host) {
      const { overflowY } = node.ownerDocument.defaultView.getComputedStyle(node);
      const scroller = node === node.ownerDocument.scrollingElement || /auto|scroll/.test(overflowY);
      if (!scroller || node.scrollHeight <= node.clientHeight) continue;
      const box = node === node.ownerDocument.scrollingElement ? { top: 0, height: node.clientHeight } : node.getBoundingClientRect();
      node.scrollTop += rect.top + rect.height / 2 - (box.top + box.height / 2);
      break;
    }
    // Sideways only when the match is out of sight: past the right edge it
    // comes in with a little room, and left of the code it goes back to the
    // start, the one spot a sticky line-number gutter never covers.
    for (let node = element; node; node = node.parentElement || node.getRootNode().host) {
      if (node.scrollWidth <= node.clientWidth || !/auto|scroll/.test(node.ownerDocument.defaultView.getComputedStyle(node).overflowX)) continue;
      const box = node.getBoundingClientRect();
      if (rect.right > box.left + node.clientWidth) node.scrollLeft += rect.right - (box.left + node.clientWidth) + 32;
      else if (rect.left < box.left) node.scrollLeft = 0;
      break;
    }
    // A frame's own scroll is done; the pane around it still has to bring
    // the frame into view.
    const frame = match.doc.defaultView.frameElement;
    if (frame) frame.scrollIntoView({ block: 'nearest' });
  }

  function selectMatch(index) {
    activeMatchIndex = matches.length ? wrappedMatchIndex(index, 0, matches.length) : -1;
    showMatch({ scroll: true });
  }

  function watchTrees() {
    treeObserver.disconnect();
    // A shadow root's changes stay inside it, so each one Find entered is
    // watched too. Opening a folded file only flips its <details>.
    treeObserver.observe(scope, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['open'] });
    for (const tree of roots) treeObserver.observe(tree, { childList: true, subtree: true, characterData: true });
  }

  function search() {
    currentKey = null;
    heldIndex = 0;
    matches = collect(input.value);
    watchTrees();
    markHiddenMatches();
    selectMatch(matches.length ? 0 : -1);
  }

  // Rows the diff redrew are new nodes: find the matches again, keep the
  // current one where it was, and leave the scroll alone.
  function refresh() {
    refreshTimer = 0;
    if (bar.hidden || !scope) return;
    matches = collect(input.value);
    watchTrees();
    markHiddenMatches();
    activeMatchIndex = keptMatchIndex(matches.map(match => match.key), currentKey, heldIndex);
    showMatch({ scroll: false });
  }
  // The bar sits inside the pane, and its own count changing is no reason to
  // search again. A live Chat changes often, so redraws settle first.
  const treeObserver = new MutationObserver(records => {
    if (refreshTimer || records.every(record => bar.contains(record.target))) return;
    refreshTimer = setTimeout(refresh, 120);
  });

  function close() {
    if (bar.hidden) return;
    visibilityObserver.disconnect();
    treeObserver.disconnect();
    clearTimeout(refreshTimer);
    refreshTimer = 0;
    matches = [];
    markHiddenMatches({ clear: true });
    scope = null;
    roots.clear();
    currentKey = null;
    clearHighlights();
    clearSelection();
    bar.hidden = true;
    if (restoreTo?.isConnected && (bar.contains(document.activeElement) || document.activeElement === document.body)) restoreTo.focus();
    restoreTo = null;
  }

  const visibilityObserver = new MutationObserver(() => {
    if (scope && !scope.getClientRects().length) close();
  });
  window.orcOpenContentFind = () => {
    const target = findScope();
    if (!target) return;
    if (bar.hidden || !bar.contains(document.activeElement)) restoreTo = document.activeElement;
    scope = target;
    styleTree(document);
    const host = panel.contains(scope) ? scope : scope === content ? $('content-shell') : main;
    if (bar.parentElement !== host) host.prepend(bar);
    visibilityObserver.disconnect();
    for (const element of new Set([scope, panel])) {
      visibilityObserver.observe(element, { attributes: true, attributeFilter: ['hidden'] });
    }
    bar.hidden = false;
    input.focus();
    input.input?.select();
    if (scope === content) document.dispatchEvent(new CustomEvent('orc:content-find'));
    search();
  };
  window.orcCloseContentFind = close;
  input.addEventListener('input', search);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); selectMatch(activeMatchIndex + (e.shiftKey ? -1 : 1)); }
  });
  bar.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  prev.addEventListener('click', () => selectMatch(activeMatchIndex - 1));
  next.addEventListener('click', () => selectMatch(activeMatchIndex + 1));
  $('content-find-close').addEventListener('click', close);
})();

// Handle the click on the host, after orc-menu has returned focus to its
// trigger. The new field needs focus in the tap itself for the iOS keyboard.
const phoneActions = $('phone-actions');
orcRegisterOverlayCloser('phone-actions', () => phoneActions.close('programmatic', false));
phoneActions.addEventListener('click', event => {
  if (event.target.id === 'phone-commands') {
    window.orcOpenCommandPalette();
    $('cmdk-combobox').focus();
  }
  if (event.target.id === 'phone-find' && !window.orcOpenSettingsSearch()) window.orcOpenContentFind();
  if (event.target.id === 'phone-next') openNextForYou(toast);
});
$('run-panel-find').addEventListener('click', () => window.orcOpenContentFind());

// A LAN page is the host's own Orc, so it gets no badge and keeps the plain title.
if (window.ORC_INSTANCE?.browserOnly && !window.ORC_INSTANCE.remote) {
  const badge = $('preview-badge');
  badge.hidden = false;
  const kind = window.ORC_INSTANCE.preview ? 'preview' : window.ORC_INSTANCE.kind === 'demo' ? 'demo' : 'isolated';
  badge.textContent = kind[0].toUpperCase() + kind.slice(1);
  $('preview-root').hidden = false;
  $('preview-root').textContent = kind === 'demo' ? 'Made-up data. Nothing here is saved.'
    : window.ORC_INSTANCE.root || ('Port ' + window.ORC_INSTANCE.port);
  badge.tabIndex = 0;
  badge.setAttribute('aria-describedby', 'preview-root');
  const anchor = $('preview-anchor');
  const heading = anchor.parentElement;
  // A diagonal from the badge to the wider path crosses the empty heading.
  // Keep the path available there until the pointer reaches its next target.
  heading.addEventListener('pointerout', event => {
    anchor.toggleAttribute('data-crossing-title', event.relatedTarget === heading && anchor.contains(event.target));
  });
  anchor.addEventListener('keydown', event => {
    if (event.key === 'Escape') anchor.setAttribute('data-dismissed', '');
  });
  anchor.addEventListener('pointerleave', () => anchor.removeAttribute('data-dismissed'));
  anchor.addEventListener('focusout', () => anchor.removeAttribute('data-dismissed'));
  document.title = kind === 'demo' ? 'Orc demo' : 'Orc ' + kind + ' — ' + window.ORC_INSTANCE.id;
}

// browser→app handoff: a deep link clicked in the terminal lands in Orc.app
// when it's running (POST /api/navigate answers 409 when no app is connected,
// leaving the browser behaving as before). The app webview tags its UA with
// "OrcApp" so it never hands off to itself.
(function () {
  // ⌘K's "Open this page in your browser" marks its URL so the tab it opens
  // stays put instead of handing straight back to the app it came from.
  const search = new URLSearchParams(location.search);
  if (search.has(STAY_IN_BROWSER_PARAM)) {
    search.delete(STAY_IN_BROWSER_PARAM);
    sessionStorage.setItem('orc-stay', '1');
    const rest = search.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
  }
  if (window.ORC_INSTANCE?.browserOnly) return;
  const frag = location.hash.slice(1);
  // Settings tabs and the theme pages stay in the browser, whose own theme they
  // set; a project's settings page still hands off.
  if (!frag || frag === 'settings' || /^settings\/(?!project\/)/.test(frag) || frag === 'gallery' || /^(?:themes|new-theme)(?:\/|$)/.test(frag)) return;
  if (navigator.userAgent.includes('OrcApp')) return;
  if (sessionStorage.getItem('orc-stay')) return;
  // Only a fresh navigation is a click. A reload, a back/forward, or the
  // browser restoring this tab at launch would otherwise re-fire the handoff
  // and yank Orc.app to the front with nobody touching anything.
  if (performance.getEntriesByType('navigation')[0]?.type !== 'navigate') return;
  fetch('/api/navigate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fragment: frag, foreground: true }),
  }).then(r => {
    if (!r.ok) return;
    // terminal-opened tabs (no history, no opener) usually let scripts close
    // them — the overlay below is only the fallback when the browser refuses
    window.close();
    const ov = document.createElement('div');
    ov.setAttribute('role', 'alertdialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-labelledby', 'orc-handoff-title');
    ov.setAttribute('aria-describedby', 'orc-handoff-desc');
    ov.style.cssText = 'position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;background:var(--bg)';
    ov.innerHTML = '<div style="text-align:center;color:var(--text);font-size:14px">' +
      '<h2 id="orc-handoff-title" style="margin:0 0 12px;font-size:16px;color:var(--heading)">Opened in Orc.app</h2>' +
      '<p id="orc-handoff-desc" style="margin:0 0 16px">This link was handed off to the app — you can close this tab, or press Escape to continue here.</p>' +
      '<orc-button id="orc-stay-btn" variant="ghost" size="compact">Continue in browser</orc-button></div>';
    const prevFocus = document.activeElement;
    const siblings = Array.from(document.body.children);
    document.body.appendChild(ov);
    siblings.forEach(el => { el.inert = true; });
    const onKey = e => { if (e.key === 'Escape') dismiss(); };
    const dismiss = () => {
      sessionStorage.setItem('orc-stay', '1');
      siblings.forEach(el => { el.inert = false; });
      document.removeEventListener('keydown', onKey);
      ov.remove();
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    };
    document.addEventListener('keydown', onKey);
    const btn = ov.querySelector('#orc-stay-btn');
    btn.focus();
    btn.onclick = dismiss;
  }).catch(() => {});
})();

window.onhashchange = routeWithViewTransition;
$('settings-btn').addEventListener('click', e => {
  if (!settingsViewActive) return;
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  closeSettingsToOrigin();
});
window.addEventListener('beforeunload', e => {
  if (settingsViewActive && (settingsDirty || hasUnsavedInstructions())) {
    e.preventDefault();
    e.returnValue = '';
  }
});
// server returns Settings' effective project order: saved overrides first,
// then newly discovered projects appended in first-seen order
fetchConfigData().then(d => {
  setSidebarProjectOrder(projectOrderFromConfigPayload(d));
  setSoundsEnabled(d.config?.ui?.sounds !== false);
  setCustomSounds(d.customSounds);
  setEventSounds(d.config?.ui?.eventSounds);
  setShortcutOverrides(d.config?.ui?.shortcuts);
  renderList();
}).catch(() => {});
startShortcutTips();
const LIVE_FALLBACK_POLL_MS = 30000;
let sseRunsTimer = 0;
startLiveEvents();
onLiveEvent('notification', receiveNotification);
onLiveEvent('runs', () => {
  if (sseRunsTimer) return;
  sseRunsTimer = setTimeout(() => {
    sseRunsTimer = 0;
    refresh();
  }, 80);
});
// A run list change pushed while the stream was closed never arrives.
onLiveEvent('state', ({ connected, reopened }) => {
  if (connected && reopened) refresh();
});
onLiveEvent('sidebar-settled', ev => {
  syncSettledRuns(ev?.etag || null).then(changed => {
    if (changed) renderList();
  });
});
refresh();
setInterval(() => {
  if (document.hidden) return;
  if (liveEventsConnected() && runsPushedLive() && !runPollFallbackDue(LIVE_FALLBACK_POLL_MS)) return;
  refresh();
}, 3000);
// WebKit can hold a hidden page's timers back, so Orc.app wakes the poll
// itself while its window is open on this computer.
window.orcBackgroundPoll = () => refresh({ background: true });
window.orcSilenceUntilVisible = () => silenceSoundsUntilVisible();
window.orcSoundsHere = here => playSoundsHere(here);
window.addEventListener('focus', () => {
  if (!document.hidden) noteWindowVisible();
  refresh();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (!isOrcApp() || soundsPlayElsewhere()) markSilentSoundCatchUp();
  } else {
    noteWindowVisible();
    refresh();
  }
});

(function () {
  const lb = $('lightbox'), lbImg = lb.querySelector('.lb-stage img');
  const closeBtn = $('lightbox-close');
  const pairExport = pairExportMenu(closeBtn);
  lbImg.addEventListener('contextmenu', event => pairExport.openContext(event, lbImg, lbImg));
  const badgeLabel = lb.querySelector('.lb-label'), badgeHint = lb.querySelector('.lb-hint');
  const which = lb.querySelector('.lb-which'), seg = lb.querySelector('.lb-seg'), badgeCount = lb.querySelector('.lb-count');
  const prevBtn = lb.querySelector('.lb-prev'), nextBtn = lb.querySelector('.lb-next');
  const stage = lb.querySelector('.lb-stage'), pins = lb.querySelector('.lb-pins');
  const useDesign = lb.querySelector('.lb-use');
  const zoomOut = lb.querySelector('.lb-zoom-out'), zoomLevel = lb.querySelector('.lb-zoom-level'), zoomIn = lb.querySelector('.lb-zoom-in');
  const annotateSwitch = lb.querySelector('.lb-annotate'), notesToggle = lb.querySelector('.lb-notes-toggle');
  const notesPanel = lb.querySelector('.lb-notes'), notesList = lb.querySelector('.lb-notes-list');
  const noteBox = lb.querySelector('.lb-note-box'), noteField = noteBox.querySelector('textarea'), noteError = noteBox.querySelector('.lb-note-error');
  let lastFocus = null, items = [], at = 0, rows = [], rowAt = 0, column = 0;
  // Notes on a plan's pictures (planPictureNotes in ui/js/plan-notes.js), when
  // the viewer opened from one. Annotate is off each time the viewer opens.
  // `wanted` is the switch as the reader left it; `annotating` is whether the
  // open picture can take a note now.
  let plan = null, wanted = false, annotating = false, listOpen = false, adding = false;
  let spot = null;    // Where the note being written is pinned: { image, x, y }.
  let shown = '';     // The note last picked from the list, whose pin stands out.

  let markupOrigin = null;
  const markup = setupMarkup(lb, lbImg, pins, panBy, closeLightbox);

  // zoom / pan state — scale about the stage centre, translate in px
  const MIN = 1, STEP = 1.25;
  const zoomLevels = () => pictureZoom(lbImg.naturalWidth, lbImg.naturalHeight, lbImg.offsetWidth, stage.clientWidth);
  // ⌘] and ⌘[ zoom a step, as + and − do; Ctrl on Windows and Linux.
  const MOD = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || '') ? '⌘' : 'Ctrl+';
  let scale = 1, tx = 0, ty = 0;
  // `ease` glides to the new place, for one step of zoom. A drag, a pinch and
  // the wheel follow the hand, so they never ease.
  function applyTransform(ease = false) {
    stage.classList.toggle('easing', ease);
    lbImg.style.transform = pins.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    pins.style.setProperty('--lb-unzoom', String(1 / scale));
    stage.classList.toggle('zoomed', scale > 1);
    const percent = `${Math.round(scale * 100)}%`;
    zoomLevel.textContent = percent;
    zoomLevel.setAttribute('aria-label', `Zoom ${percent}. Fit the picture`);
    // A button about to go grey hands its focus to the scale beside it.
    const atMax = scale >= zoomLevels().max;
    const spent = scale <= MIN ? zoomOut : atMax ? zoomIn : null;
    if (spent && document.activeElement === spent) zoomLevel.focus({ preventScroll: true });
    zoomOut.disabled = scale <= MIN;
    zoomIn.disabled = atMax;
    placeBox();
  }
  function resetZoom(ease = false) { scale = 1; tx = 0; ty = 0; applyTransform(ease); }
  // keep the image overlapping the stage — no dragging it fully out of view.
  // Worked out from the picture's laid-out size, which a glide in progress
  // does not change.
  function clampPan() {
    const maxX = Math.max(0, (lbImg.offsetWidth * scale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (lbImg.offsetHeight * scale - stage.clientHeight) / 2);
    tx = Math.max(-maxX, Math.min(maxX, tx));
    ty = Math.max(-maxY, Math.min(maxY, ty));
  }
  function panBy(dx, dy) {
    tx += dx;
    ty += dy;
    clampPan();
    applyTransform();
  }
  // zoom by factor, keeping the point under (clientX,clientY) fixed
  function zoomAt(factor, clientX, clientY, ease = false) {
    const next = Math.max(MIN, Math.min(zoomLevels().max, scale * factor));
    if (next === scale) return;
    const r = stage.getBoundingClientRect();
    const dx = clientX - (r.left + r.width / 2), dy = clientY - (r.top + r.height / 2);
    const k = next / scale;
    tx = dx - k * (dx - tx);
    ty = dy - k * (dy - ty);
    scale = next;
    if (scale === MIN) { tx = 0; ty = 0; }
    clampPan();
    applyTransform(ease);
  }
  function zoomCentre(factor) {
    const r = stage.getBoundingClientRect();
    zoomAt(factor, r.left + r.width / 2, r.top + r.height / 2, true);
  }
  // A click or a double tap goes in once towards the pointer and, from any
  // zoom, all the way back to the fitted picture. The bar's buttons and the
  // keys zoom further.
  function toggleZoom(clientX, clientY) {
    if (scale > MIN) resetZoom(true);
    else zoomAt(zoomLevels().click, clientX, clientY, true);
  }
  // The middle of the picture as laid out, in the window: zoom and pan are
  // measured from it.
  function pictureCentre() {
    const r = stage.getBoundingClientRect();
    return { x: r.left + stage.clientLeft + lbImg.offsetLeft + lbImg.offsetWidth / 2,
      y: r.top + stage.clientTop + lbImg.offsetTop + lbImg.offsetHeight / 2 };
  }
  // Where a spot on the picture (0 to 1 each way) sits in the window, and back.
  function spotPoint(place) {
    const c = pictureCentre();
    return { x: c.x + tx + scale * (place.x - .5) * lbImg.offsetWidth, y: c.y + ty + scale * (place.y - .5) * lbImg.offsetHeight };
  }
  function pointSpot(clientX, clientY) {
    const c = pictureCentre();
    const unit = value => Math.min(1, Math.max(0, value));
    return { x: unit((clientX - c.x - tx) / scale / (lbImg.offsetWidth || 1) + .5),
      y: unit((clientY - c.y - ty) / scale / (lbImg.offsetHeight || 1) + .5) };
  }

  // ---------- notes on a plan's pictures ----------
  const pathAt = index => (plan && items[index] ? plan.path(items[index].src) : '');
  // The list opens by itself only where it leaves the picture's name in view.
  const listFits = () => !window.matchMedia('(max-width: 600px)').matches;
  const noteCount = count => `${count} picture note${count === 1 ? '' : 's'}`;
  function pinNode(place, n, state) {
    const pin = document.createElement('span');
    pin.className = `lb-pin${state ? ` ${state}` : ''}`;
    pin.style.left = `${place.x * 100}%`;
    pin.style.top = `${place.y * 100}%`;
    pin.textContent = String(n);
    return pin;
  }
  // The pins lie over the picture as laid out and take its zoom and pan.
  function layoutPins() {
    Object.assign(pins.style, { left: `${lbImg.offsetLeft}px`, top: `${lbImg.offsetTop}px`,
      width: `${lbImg.offsetWidth}px`, height: `${lbImg.offsetHeight}px` });
    placeBox();
  }
  // The box sits beside its pin, on whichever side has room.
  function placeBox() {
    if (!spot) return;
    const point = spotPoint(spot), gap = 18, edge = 12;
    const width = noteBox.offsetWidth, height = noteBox.offsetHeight;
    const fit = (near, size, room) => Math.max(edge, Math.min(near + gap + size > room - edge ? near - gap - size : near + gap, room - edge - size));
    noteBox.style.left = `${fit(point.x, width, window.innerWidth)}px`;
    noteBox.style.top = `${fit(point.y, height, window.innerHeight)}px`;
  }
  function growField() {
    noteField.style.height = 'auto';
    noteField.style.height = `${noteField.scrollHeight + 2}px`;
    placeBox();
  }
  function paintNotes() {
    const all = plan ? plan.list() : [];
    const here = pathAt(at);
    const use = plan?.designButton(here);
    useDesign.hidden = !use;
    useDesign.disabled = !use || use.disabled || Boolean(spot);
    useDesign.textContent = use?.textContent || '';
    annotating = wanted && Boolean(plan?.takes && here);
    if (!annotating) {
      // A poll can lock picture notes while the reader is still typing.
      if (plan && !plan.takes && writing()) plan.keepMessage(noteField.value);
      dropSpot();
    }
    if (!all.length) listOpen = false;
    annotateSwitch.hidden = !(plan?.takes && here);
    annotateSwitch.checked = annotating;
    notesToggle.hidden = !all.length;
    notesToggle.querySelector('.lb-dot').textContent = String(all.length);
    notesToggle.querySelector('.lb-notes-count').textContent = noteCount(all.length);
    notesToggle.setAttribute('aria-expanded', String(listOpen));
    notesPanel.hidden = !listOpen;
    const held = notesList.contains(document.activeElement) ? document.activeElement.dataset.lbNote : '';
    notesList.innerHTML = all.map(note => {
      const item = items.find((_, index) => pathAt(index) === note.image);
      return `<li><button type="button" class="lb-note" data-lb-note="${esc(note.id)}"${note.image === here ? ' aria-current="true"' : ''}>
        <span class="lb-dot" aria-hidden="true">${note.n}</span>
        <span><span class="lb-note-where">${esc(item?.label || item?.alt || 'Picture')}</span><span class="lb-note-words">${esc(note.body || 'Images only')}</span></span></button></li>`;
    }).join('');
    if (held) (notesList.querySelector(`[data-lb-note="${CSS.escape(held)}"]`) || notesToggle).focus();
    pins.replaceChildren(...all.filter(note => note.image === here)
      .map(note => pinNode(note, note.n, note.id === shown ? 'is-shown' : '')), ...(spot ? [pinNode(spot, plan.next, 'is-new')] : []));
    noteBox.hidden = !spot;
    stage.classList.toggle('annotating', annotating);
    lb.querySelector('.lb-tip-keys').innerHTML = annotating ? '<b>Click a spot</b> on the picture to leave a note'
      : `<span class="lb-wide"><b>Click</b> to zoom · <b>${MOD}]</b> <b>${MOD}[</b> or <b>+</b> <b>−</b> to zoom further</span>
         <span class="lb-compact">Click or + − to zoom</span>`;
    lb.querySelector('.lb-tip-touch').innerHTML = annotating ? '<b>Tap a spot</b> on the picture to leave a note' : '<b>Double-tap</b> to zoom';
  }
  // Puts the note being written away, with its words and any failure it showed.
  function dropSpot() {
    spot = null;
    noteField.value = '';
    noteError.hidden = true;
    plan?.draft('');
  }
  // A swipe or an arrow key never takes the reader off a note with words in it.
  const writing = () => Boolean(spot && noteField.value.trim());
  function closeBox({ refocus = false } = {}) {
    if (!spot) return;
    dropSpot();
    paintNotes();
    if (refocus) lbImg.focus({ preventScroll: true });
  }
  // A click with Annotate on pins the spot and opens the box beside it; a
  // click elsewhere moves the pin and keeps what is written.
  function dropPin(clientX, clientY) {
    if (!annotating || adding) return;
    spot = { image: pathAt(at), ...pointSpot(clientX, clientY) };
    noteError.hidden = true;
    shown = '';
    paintNotes();
    growField();
    noteField.focus({ preventScroll: true });
  }
  async function addNote() {
    const body = noteField.value.trim(), notes = plan, place = spot;
    if (!body || !place || !notes || adding) return;
    adding = true;
    let added = false;
    try { added = await notes.add(place, body); } finally { adding = false; }
    if (plan !== notes || spot !== place) return;   // The viewer closed or moved on meanwhile.
    if (!added) {
      noteError.textContent = `Note not added: ${notes.error || 'this plan is not taking notes now'}`;
      noteError.hidden = false;
      placeBox();
      return;
    }
    listOpen = listOpen || listFits();
    closeBox({ refocus: true });
  }
  function setAnnotating(on) {
    wanted = on;
    paintNotes();
    listOpen = annotating && plan.list().length > 0 && listFits();
    announce(annotating ? 'Annotate on: click a spot on the picture to leave a note' : 'Annotate off: click to zoom in or out');
    paintNotes();
  }
  annotateSwitch.addEventListener('change', () => setAnnotating(Boolean(annotateSwitch.checked)));
  notesToggle.addEventListener('click', () => { listOpen = !listOpen; paintNotes(); });
  notesList.addEventListener('click', e => {
    const note = plan?.list().find(candidate => candidate.id === e.target.closest('[data-lb-note]')?.dataset.lbNote);
    if (!note) return;
    const index = items.findIndex((_, i) => pathAt(i) === note.image);
    if (index >= 0 && index !== at) show(index);
    shown = note.id;
    paintNotes();
  });
  // The plan keeps the words, so a reload, which closes the viewer, hands
  // them to its chat box.
  noteField.addEventListener('input', () => { growField(); plan?.draft(noteField.value); });
  const NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  noteField.addEventListener('keydown', e => {
    // Alt and an arrow move the pin, for a reader with no pointer to place it.
    if (e.altKey && NUDGE[e.key] && spot) {
      e.preventDefault();
      const unit = value => Math.min(1, Math.max(0, value));
      spot = { ...spot, x: unit(spot.x + NUDGE[e.key][0] * .02), y: unit(spot.y + NUDGE[e.key][1] * .02) };
      paintNotes();
      placeBox();
      return;
    }
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    addNote();
  });
  // Enter on the picture pins the middle of what is in view.
  lbImg.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !annotating || e.repeat) return;
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    dropPin(r.left + r.width / 2, r.top + r.height / 2);
  });
  noteBox.addEventListener('submit', e => { e.preventDefault(); addNote(); });
  noteBox.addEventListener('click', e => {
    if (e.target.closest('[data-lb-note-add]')) addNote();
    else if (e.target.closest('[data-lb-note-cancel]')) closeBox({ refocus: true });
  });
  zoomOut.addEventListener('click', () => zoomCentre(1 / STEP));
  zoomIn.addEventListener('click', () => zoomCentre(STEP));
  zoomLevel.addEventListener('click', () => resetZoom(true));
  lbImg.addEventListener('load', layoutPins);
  new ResizeObserver(() => {
    layoutPins();
    if (markup.active) { clampPan(); applyTransform(); }
    if (offsetX || offsetY) placeUse();
  }).observe(stage);
  // The pictures of the pair `index` belongs to: a plan's Today and Mockup, or
  // a row's Before and After. Pictures handed over by another page carry no
  // pair, so there it is the run around `index` whose labels all differ.
  function labelledRun(index) {
    // A page's own pictures say which pair they belong to (lbGroup).
    const set = items[index].set;
    if (set !== undefined) return set < 0 ? [] : items.flatMap((item, i) => (item.set === set && item.label ? [i] : []));
    let run = [];
    for (let i = 0; i < items.length; i += 1) {
      const label = items[i].label || '';
      if (!label || run.some(member => items[member].label === label)) {
        if (run.includes(index)) break;
        run = [];
      }
      if (label) run.push(i);
    }
    return run.includes(index) ? run : [];
  }
  const imgAlt = img => {
    if (img.alt) return img.alt;
    const cap = img.closest('figure')?.querySelector('figcaption');
    if (cap && cap.textContent.trim()) return cap.textContent.trim();
    return decodeURIComponent((img.src.split('/').pop() || '').split('?')[0]);
  };
  function imgLabel(img) {
    const pane = img.closest('.ba-pane');
    if (pane) return pane.querySelector('h4')?.textContent.trim() || '';
    const td = img.closest('#pairs td, #run-pr-body td');
    if (td) return td.closest('table').querySelector('tr')?.querySelectorAll('th')[td.cellIndex]?.textContent.trim() || '';
    const chatImage = img.closest('.chat-image');
    if (chatImage) {
      return chatImage.querySelector('.chat-image-caption')?.textContent.trim()
        || (img.alt && img.alt !== 'Image' ? img.alt.trim() : '');
    }
    return '';
  }
  function lbItem(img) {
    return { src: img.currentSrc || img.src, alt: imgAlt(img), label: imgLabel(img), column: img.closest('td, th')?.cellIndex ?? 0 };
  }
  function lbGroup(img) {
    // A plan steps through every picture on it, today and mockup of each pair in turn.
    // Pictures pasted into a note being written are not the plan's.
    const ofPlan = image => image.closest('.plan-doc, .plan-lede') && !image.closest('.plan-note-form');
    const plan = ofPlan(img) && img.closest('.plan-page');
    const chatReply = img.closest('.chat-image') && img.closest('.chat-row-assistant');
    const scope = plan || chatReply || img.closest('.before-after, #pairs tr, #run-pr-body tr');
    const inScope = image => plan ? ofPlan(image) && !image.closest('.ba-pane[data-missing]') : chatReply ? Boolean(image.closest('.chat-image')) && !image.hidden : true;
    const imgs = scope ? [...scope.querySelectorAll('img')].filter(image => (image.currentSrc || image.src) && inScope(image)) : [img];
    if (plan && img.hasAttribute('data-plan-order')) imgs.sort((a, b) => a.dataset.planOrder - b.dataset.planOrder);
    const table = img.closest('#run-pr-body table');
    const rows = table ? [...table.rows].map(row => [...row.querySelectorAll('img')]
      .filter(image => image.currentSrc || image.src)).filter(images => images.length) : [];
    const pairs = [...new Set(imgs.map(image => image.closest('.before-after, tr')))];
    return { items: imgs.map(image => ({ ...lbItem(image), set: pairs.indexOf(image.closest('.before-after, tr') || undefined) })), i: Math.max(0, imgs.indexOf(img)),
      rows: rows.map(images => images.map(lbItem)), row: Math.max(0, rows.findIndex(images => images.includes(img))) };
  }
  function show(i, keepColumn = false) {
    at = (i + items.length) % items.length;
    const it = items[at];
    if (!keepColumn) column = it.column ?? at;
    lbImg.src = it.src;
    lbImg.alt = it.alt;
    markup.show(it, markupOrigin);
    dropSpot();
    shown = '';
    resetZoom();
    const many = items.length > 1;
    // Which picture this is, large above it, beside the others of its pair.
    const run = labelledRun(at);
    pairExport.show(picturePair(run.map(index => items[index])) || { after: it.src }, it.src);
    seg.innerHTML = run.length > 1
      ? run.map(index => `<button type="button" data-lb-show="${index}" aria-current="${index === at}">${esc(items[index].label)}</button>`).join('')
      : it.label ? `<span aria-current="true">${esc(it.label)}</span>` : '';
    badgeLabel.textContent = it.label || '';
    badgeCount.textContent = many ? `Picture ${at + 1} of ${items.length}` : '';
    which.hidden = !it.label && !many;
    const vertical = rows.length > 1;
    badgeHint.hidden = !many && !vertical;
    badgeHint.querySelector('.lb-hint-keys').textContent = vertical
      ? `${many ? '← → images · ' : ''}↑ ↓ rows` : '← → to switch';
    badgeHint.querySelector('.lb-hint-touch').textContent = many ? 'Swipe to switch' : '';
    prevBtn.hidden = nextBtn.hidden = !many;
    paintNotes();
    layoutPins();
  }
  seg.addEventListener('click', e => {
    const picked = e.target.closest('[data-lb-show]');
    if (!picked) return;
    show(Number(picked.dataset.lbShow));
    seg.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
  });
  // Only a fresh press can choose. Releasing a drag also fires a click.
  let press = null, dragged = false, offsetX = 0, offsetY = 0;
  function placeUse(x = 0, y = 0) {
    offsetX = x;
    offsetY = y;
    useDesign.style.transform = x || y ? `translate(${x}px, ${y}px)` : '';
  }
  useDesign.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || e.ctrlKey || useDesign.disabled) return;
    dragged = false;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, left: offsetX, top: offsetY };
    useDesign.setPointerCapture(e.pointerId);
  });
  useDesign.addEventListener('pointermove', e => {
    if (press?.id !== e.pointerId) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!dragged && Math.hypot(dx, dy) <= 5) return;
    dragged = true;
    useDesign.classList.add('moving');
    const limit = Math.max(0, (stage.clientWidth - useDesign.offsetWidth) / 2 - 12);
    placeUse(Math.max(-limit, Math.min(limit, press.left + dx)),
      Math.max(-stage.clientHeight, Math.min(0, press.top + dy)));
  });
  useDesign.addEventListener('lostpointercapture', e => {
    if (press?.id !== e.pointerId) return;
    press = null;
    useDesign.classList.remove('moving');
  });
  useDesign.addEventListener('contextmenu', e => {
    e.preventDefault();
    placeUse();
  });
  useDesign.addEventListener('click', e => {
    if (e.ctrlKey || (dragged && e.detail) || useDesign.disabled) return;
    const use = plan?.designButton(pathAt(at));
    if (!use?.isConnected || use.disabled) return;
    closeLightbox();
    use.click();
  });
  function moveRow(step) {
    const next = rowAt + step;
    if (next < 0 || next >= rows.length) return;
    rowAt = next;
    items = rows[rowAt];
    const target = items.reduce((best, item, index) =>
      Math.abs(item.column - column) < Math.abs(items[best].column - column) ? index : best, 0);
    show(target, true);
  }
  // `notes` is the plan's notes on its pictures, when a plan opened the viewer.
  function openLightbox(list, i, imageRows = [], row = 0, notes = null, origin = null, trigger = null) {
    if (markup.active) return;
    markupOrigin = origin;
    rows = imageRows;
    rowAt = row;
    items = list;
    if (plan) plan.onchange = null;
    plan = notes;
    if (plan) plan.onchange = paintNotes;
    wanted = Boolean(plan?.takes && trigger?.dataset.planPicture === 'note');
    listOpen = false;
    lastFocus = trigger || document.activeElement;
    show(i ?? 0);
    $('lightbox-title').textContent = $('title').textContent || document.title;
    lb.classList.add('open');
    keepToastsClearOf(lb.querySelector('.lb-controls'), 'player');
    document.documentElement.style.overflow = 'hidden';
    holdInert('lightbox', document.querySelectorAll('body > :not(#lightbox):not(#image-menu):not(#toast-region)'));
    closeBtn.focus();
  }
  function closeLightbox() {
    markup.finish();
    pairExport.show(null);
    markupOrigin = null;
    closeImageMenu();
    lb.classList.remove('open');
    keepToastsClearOf(null, 'player');
    document.documentElement.style.overflow = '';
    holdInert('lightbox');
    lbImg.removeAttribute('src');
    resetZoom();
    items = [];
    rows = [];
    placeUse();
    // Closing the viewer puts its unsent note away, as Cancel does.
    if (plan) { plan.onchange = null; plan.draft(''); }
    plan = null;
    wanted = false;
    listOpen = false;
    paintNotes();
    const opener = lastFocus;
    lastFocus = null;
    if (opener?.closest?.('.plan-page')) restorePictureFocus(opener, () => lb.classList.contains('open'));
    else opener?.focus?.();
  }
  // The lightbox inerts the whole shell, so a route behind it would land on a
  // view the user cannot touch.
  orcRegisterOverlayCloser('lightbox', closeLightbox);
  const openMediaLink = (href, opener = null) => {
    const route = mediaRoute(href);
    if (!route || !mediaKind(route.path)) return false;
    let hashRunId = '';
    try { hashRunId = decodeURIComponent(location.hash.replace(/^#/, '').split('/')[0]); } catch {}
    const activeRun = (hashRunId && runById(hashRunId)) || runById(route.id);
    if (!activeRun) return false;
    const options = route.source === 'media' || route.source === 'checkout'
      ? { opener, checkout: true, sourceMediaRun: route.id !== activeRun.id ? route.id : null, blob: route.blob || null }
      : route.source === 'hash' && route.id === activeRun.id
        ? { opener }
        : { sourceRun: route.id, opener };
    return openRunAsset(activeRun, route.path, options);
  };
  const handleDocumentMediaClick = e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
    const link = e.target.closest('a[href]');
    // The check's own handler opens the lightbox. Don't also open Assets behind it.
    if (link?.matches('.run-check-open[data-pictures]')) return true;
    if (!link || link.querySelector('img') || link.matches('.chat-asset-link, .assets-now-open') || link.closest('#run-panel-assets')) return false;
    if (!openMediaLink(link.href, link)) return false;
    e.preventDefault();
    return true;
  };
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'orc-media-link') return;
    if (typeof e.data.href === 'string') openMediaLink(e.data.href);
  });
  $('run-diff').addEventListener('click', handleDocumentMediaClick);
  $('content').addEventListener('click', e => {
    if (handleDocumentMediaClick(e)) return;
    if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      const link = e.target.closest('a[href]');
      // A link marked for the text viewer (a check's Open) opens there, even
      // when the run's file list already names that file as a tab.
      const artifact = link && !link.hasAttribute('data-text-stage') && artifactRoute(link.href);
      if (artifact && selectArtifact(artifact)) {
        e.preventDefault();
        return;
      }
    }
    const action = e.target.closest('.plan-screen [data-plan-picture]');
    const img = action ? action.closest('.plan-screen').querySelector('[data-side="mockup"] img[data-plan-order]')
      : e.target.tagName === 'IMG' ? e.target : e.target.closest('a')?.querySelector('img');
    if (!img || img.hidden || img.closest('.orc-attachment-preview, .changes-tour, .chat-run-preview')) return;
    e.preventDefault();
    const g = lbGroup(img);
    const page = !img.closest('.plan-note-form') && img.closest('.plan-doc, .plan-lede') && img.closest('.plan-page');
    const origin = !page && img.closest('.chat-image, .chat-attachment, #pairs') ? { runId: feedbackRunId() } : null;
    openLightbox(g.items, g.i, g.rows, g.row, (page && planPictureNotes.get(page)) || null, origin, action || (page && e.isTrusted && img.tabIndex === 0 ? img : null));
  });
  // Before and After fill the window side by side where there is room for them.
  function openRunPairs({ screens, at }) {
    if (at < 0 || !pairsFit()) return false;
    const id = feedbackRunId(), run = runById(id);
    openPairs({ runs: [{ id, title: run?.meta.title || id, screens }], run: id, screen: at });
    return true;
  }
  // Crepe handles image clicks inside its node views, so intercept the preview
  // before the editor consumes it or follows an image's enclosing link.
  const previewImage = e => {
    const img = e.target.closest('.pr-content img');
    return img && !img.closest('[data-picture], .changes-tour') && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey ? img : null;
  };
  // A press that reaches ProseMirror selects the image node, and closing the
  // lightbox refocuses the editor with it still selected, so the next keystroke
  // or text input replaces the image.
  $('run-pr-body').addEventListener('mousedown', e => {
    if (!previewImage(e)) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  $('run-pr-body').addEventListener('click', e => {
    const img = previewImage(e);
    if (!img) return;
    e.preventDefault();
    e.stopPropagation();
    if (openRunPairs(tableScreens($('run-pr-body'), img))) return;
    const g = lbGroup(img);
    openLightbox(g.items, g.i, g.rows, g.row, null, { runId: feedbackRunId() });
  }, true);
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'orc-lightbox') return;
    if (!e.data.items || !e.data.items.length) return;
    const runId = feedbackRunId();
    const proof = e.data.feedbackRunId === runId && e.source === window
      || e.data.items.every(item => String(item.src).includes('/runs/' + encodeURIComponent(runId) + '/shots/'));
    if (!e.data.markup && openRunPairs(sentScreens(e.data.items, e.data.i))) return;
    if (proof) openLightbox(e.data.items, e.data.i, [], 0, null, { runId });
    else openLightbox(e.data.items, e.data.i);
    if (e.data.markup) markup.mark();
  });
  window.orcPreviewDraftImage = (field, reference, src) => {
    const alt = reference.split('/').pop();
    openLightbox([{ src, alt, label: 'Attachment' }], 0, [], 0, null, { field, reference });
  };
  closeBtn.addEventListener('click', closeLightbox);
  prevBtn.addEventListener('click', () => show(at - 1));
  nextBtn.addEventListener('click', () => show(at + 1));

  // Browsers expose trackpad pinch as a wheel event with Ctrl held. Ordinary
  // two-finger scrolling should move a zoomed image instead of changing scale.
  function handleLightboxWheel(e) {
    if (e.ctrlKey) {
      e.preventDefault();
      const factor = Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01);
      zoomAt(factor, e.clientX, e.clientY);
      return;
    }
    if (scale <= MIN) return;
    e.preventDefault();
    const dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaMode === 2 ? e.deltaX * stage.clientWidth : e.deltaX;
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * stage.clientHeight : e.deltaY;
    tx -= dx;
    ty -= dy;
    clampPan();
    applyTransform();
  }
  stage.addEventListener('wheel', handleLightboxWheel, { passive: false });
  // drag to pan; a press that doesn't move toggles the zoom, or with Annotate on pins a note
  let dragging = false, moved = false, sx = 0, sy = 0, suppressClose = false, touchPress = false;
  // clear the drag-swallow flag on any new press, in case the drag ended off-stage
  window.addEventListener('mousedown', () => { suppressClose = false; });
  // A tap also sends compatibility mouse events after its pointer events.
  // Touch has its own gestures below, so the mouse path ignores those.
  window.addEventListener('pointerdown', e => { touchPress = e.pointerType === 'touch'; }, true);
  lbImg.addEventListener('mousedown', e => {
    // Ctrl-click is a Mac's right click, and belongs to the picture's context menu.
    if (markup.active || e.button !== 0 || e.ctrlKey || touchPress) return;
    e.preventDefault();
    dragging = true; moved = false; sx = e.clientX; sy = e.clientY;
  });
  window.addEventListener('mousemove', e => {
    if (!dragging) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!moved && Math.hypot(dx, dy) > 4) { moved = true; stage.classList.add('panning'); }
    if (moved) { panBy(dx, dy); sx = e.clientX; sy = e.clientY; }
  });
  window.addEventListener('mouseup', e => {
    if (!dragging) return;
    dragging = false; stage.classList.remove('panning');
    if (!moved && e.button === 0) {
      if (annotating) dropPin(e.clientX, e.clientY);
      else toggleZoom(e.clientX, e.clientY);
    } else if (moved) {
      suppressClose = true;  // swallow the click that ends a drag
    }
  });
  // Touch: one finger swipes between images at fit scale and pans when zoomed,
  // two fingers pinch, and a double-tap toggles zoom. A single tap on the image
  // does nothing so a slow swipe can't zoom by accident; a tap on the backdrop
  // still closes through the click below.
  const fingers = new Map();
  let swipe = null, pinched = false, lastTap = null;
  const SWIPE_MIN = 50, TAP_SLOP = 10, DOUBLE_TAP_MS = 300;
  stage.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    // No preventDefault: in WebKit it also cancels the long press that opens
    // Save to Photos and Share. touch-action: none already stops page scroll and zoom.
    suppressClose = false;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) {
      pinched = false;
      swipe = { x: e.clientX, y: e.clientY, moved: false, onImg: e.target === lbImg };
    } else {
      pinched = true;
      swipe = null;
    }
  });
  stage.addEventListener('pointermove', e => {
    const prev = fingers.get(e.pointerId);
    if (!prev) return;
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()];
      const other = a === prev ? b : a;
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 0) zoomAt(after / before, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
    } else if (fingers.size === 1 && !markup.active) {
      if (swipe && !swipe.moved && Math.hypot(e.clientX - swipe.x, e.clientY - swipe.y) > TAP_SLOP) swipe.moved = true;
      if (scale > MIN) panBy(e.clientX - prev.x, e.clientY - prev.y);
    }
    prev.x = e.clientX;
    prev.y = e.clientY;
  });
  function endTouch(e) {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    const s = swipe;
    swipe = null;
    if (markup.active || pinched || !s) { suppressClose = true; return; }
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (s.moved) {
      suppressClose = true;
      if (e.type === 'pointerup' && scale <= MIN && items.length > 1 && !writing() &&
          Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) show(at + (dx < 0 ? 1 : -1));
      return;
    }
    // WebKit cancels the press that opens the long-press menu; that is not a tap.
    if (!s.onImg || e.type !== 'pointerup') return;
    if (annotating) { lastTap = null; dropPin(e.clientX, e.clientY); return; }
    const now = e.timeStamp;
    if (lastTap && now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
      lastTap = null;
      toggleZoom(e.clientX, e.clientY);
    } else {
      lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
  }
  stage.addEventListener('pointerup', endTouch);
  stage.addEventListener('pointercancel', endTouch);
  stage.addEventListener('click', e => {
    if (suppressClose) { suppressClose = false; return; }
    if (markup.active || wasImageMenuDismissedOverLightbox()) return;
    if (e.target === lbImg) return;
    // A click off the picture puts an open note away before it closes the viewer.
    if (spot) closeBox({ refocus: true });
    else closeLightbox();
  });
  // ⌘] and ⌘[ are the composer's effort keys elsewhere, and the browser's
  // forward and back; over the viewer they are its zoom alone.
  window.addEventListener('keydown', e => {
    if (!lb.classList.contains('open') || e.target === noteField) return;
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    const zoom = { BracketRight: STEP, BracketLeft: 1 / STEP }[e.code] ?? { ']': STEP, '[': 1 / STEP }[e.key];
    if (!zoom) return;
    e.preventDefault();
    e.stopPropagation();
    zoomCentre(zoom);
  }, true);
  document.addEventListener('keydown', e => {
    if (!lb.classList.contains('open') || isImageMenuOpen() || pairExport.menu.open || e.defaultPrevented || markup.keydown(e)) return;
    if (e.key === 'Escape') {
      if (e.isComposing || e.defaultPrevented) return;   // Esc here cancels the word being composed.
      e.preventDefault();   // The view under the picture stays open.
      if (spot) closeBox({ refocus: true }); else closeLightbox();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const stops = [...lb.querySelectorAll('button, orc-menu, orc-switch, orc-button, input, textarea, img[tabindex]')]
        .filter(el => !el.disabled && el.getClientRects().length);
      let k = stops.indexOf(document.activeElement);
      if (k < 0) k = e.shiftKey ? 0 : -1;
      const next = stops[(k + (e.shiftKey ? -1 : 1) + stops.length) % stops.length];
      // An orc-button keeps its real button inside, and does not pass focus on.
      (next.matches('orc-button') && next.shadowRoot?.querySelector('button') || next).focus();
      return;
    }
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      if (document.activeElement !== lbImg) return;
      e.preventDefault();
      const r = lbImg.getBoundingClientRect();
      lbImg.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
      }));
      return;
    }
    // The keys below are the viewer's; in the note box they are words.
    if (e.target === noteField) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomCentre(STEP); return; }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomCentre(1 / STEP); return; }
    if (e.key === '0') { e.preventDefault(); resetZoom(true); return; }
    if (rows.length > 1 && !writing() && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveRow(e.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (items.length < 2 || writing()) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); show(at - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(at + 1); }
  });
})();
