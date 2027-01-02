import { chatMounted, turnVersionsFor } from './chat.js';
import { bindSidePanelEnlarge, bindSidePanelNavigation, bindSidePanelSheetClose, draftInChat } from './panel-navigation.js';
export { revealDiffPanel } from './panel-navigation.js';
import { DIFF_ICON, SIDE_PANEL_RESULT_SEEN_KEY, SIDE_PANEL_WIDTH_KEY, diffPanelBootHandled, diffPanelClampWidth, diffPanelMaxWidth,
  boldInMessageBox, isLiveRun, isSidePanelTucked, registerDiffPanel, sidePanelAvailable, sidePanelSidebarWidth, sidePanelWindowWidth, storedSidePanelWidth, untuckSidePanel } from './diff-panel-state.js';
export { DIFF_ICON, answerTabShown, sidePanelAvailable } from './diff-panel-state.js';
import { DIFF_PREVIEW_BYTES } from './text-preview.js';
import { $, announce, esc, runById, runs, sessionActivity } from './core.js';
import { isStyleLoaded, loadStyles } from './lazy-css.js';
import { liveEventsConnected, onLiveEvent } from './live-events.js';
let diffMod = null;
let diffModPromise = null;
function ensureDiff() {
  return diffMod ? Promise.resolve(diffMod) : (diffModPromise ??= Promise.all([
    import('./diff.js'),
    loadStyles(['/diff-panel.css']),
  ]).then(([mod]) => {
    diffMod = mod;
    return mod;
  }, err => {
    diffModPromise = null;
    throw err;
  }));
}
function diffHiddenFindCounts(root, pattern) {
  return diffMod ? diffMod.diffHiddenFindCounts(root, pattern) : new Map();
}
import { openRunFile, filesPanelAvailable, hideFilesPanel, showFilesPanel } from './files-panel.js';
import { onRunDiffFiles, runDiffFiles } from './assets-state.js';
import { pluginSidePanels } from './plugin-run-tabs.js';
import { hasDescription } from './run-results.js';
import { shortcutMatches, shortcutsShareKey, hintedLabel, shortcutHint } from './shortcuts.js';
import { emptyDiffReason } from './run-presentation.js';
import { PHONE_MEDIA, SHEET_MEDIA } from './layout-media.js';
import { PANE_MOTION, reducedMotion } from './motion.js';

// The pull request's module and sheets, loaded with its first showing.
let prPanelMod = null;
let prPanelPromise = null;
let prPanelTurn = 0;
function ensurePrPanel() {
  return prPanelPromise ??= Promise.all([
    import('./pr-panel.js'),
    loadStyles(['/diff-panel.css', '/markdown-editor.css', '/plan-page.css', '/qa-tab.css']),
  ]).then(([mod]) => prPanelMod = mod, error => {
    prPanelPromise = null;
    throw error;
  });
}

// The arrow after the button's label, saying it opens something.
const SIDE_PANEL_GO = '<svg class="side-panel-chip-go" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

// The panel's state and wiring live in one closure, as the terminal's do: the
// module test reads every top-level name as app-wide.
let diffPanelOpen = false;
let diffPanelSync = () => {};
let diffPanelToggle = () => {};
export function isDiffPanelOpen() { return diffPanelOpen && !isSidePanelTucked(); }
// Called on every openRun pass so route and poll updates reach whichever tab is open.
export function syncDiffPanel() { diffPanelSync(); }
export function toggleDiffPanel() { diffPanelToggle(); }

const diffPatchOf = run => run?.files.find(file => file.path === 'diff.patch') || null;
const diffUrl = (id, scope) => `/api/runs/${encodeURIComponent(id)}/diff?scope=${encodeURIComponent(scope)}`;

// BEGIN TESTABLE: side panel chip
function sidePanelChipText(files) {
  return files > 0 ? [`${files} ${files === 1 ? 'file' : 'files'}`] : [];
}
// The run's whole diff, summed as Chat's changed-files card sums it.
function diffLineTotals(files) {
  return (files || []).reduce((sum, file) => ({
    additions: sum.additions + (file.additions || 0), deletions: sum.deletions + (file.deletions || 0),
  }), { additions: 0, deletions: 0 });
}
// END TESTABLE: side panel chip

// BEGIN TESTABLE: side panel run memory
// Panel state is kept for the most recently opened runs only, newest last, as
// the terminal keeps its open runs: one key per run would otherwise grow with
// every run this machine has ever made.
function rememberSidePanelRun(ids, id, max = 100) {
  const kept = ids.filter(other => other !== id);
  kept.push(id);
  return kept.slice(-max);
}
// END TESTABLE: side panel run memory

// BEGIN TESTABLE: side panel tab strip
// Keeps a selected tab inside the phone's single-row scrolling strip without
// moving the page. When another tab sits to its right, leave room for the
// right-edge fade so the selected label stays legible.
function panelTabScrollDelta({ stripLeft, stripRight, tabLeft, tabRight, padStart = 3, padEnd = 3 }) {
  if (tabLeft < stripLeft + padStart) return Math.floor(tabLeft - (stripLeft + padStart));
  if (tabRight > stripRight - padEnd) {
    return Math.min(Math.ceil(tabRight - (stripRight - padEnd)), Math.floor(tabLeft - (stripLeft + padStart)));
  }
  return 0;
}
function panelTabsHaveEndFade({ scrollWidth, clientWidth, scrollLeft }) {
  return scrollWidth - clientWidth - scrollLeft > 1;
}
// END TESTABLE: side panel tab strip

(() => {
  const OPEN_KEY = 'orcDiffPanelOpen:';
  const READY_KEY = SIDE_PANEL_RESULT_SEEN_KEY;
  const VIEWED_KEY = 'orcDiffViewed:';
  const WIDTH_KEY = SIDE_PANEL_WIDTH_KEY;
  const RUNS_KEY = 'orcSidePanelRuns';
  const MAX_REMEMBERED_RUNS = 100;
  // Under this width the panel is a sheet over the run (ui/index.html).
  const sheetQuery = matchMedia(SHEET_MEDIA);
  const phoneQuery = matchMedia(PHONE_MEDIA);
  const MIN_WIDTH = 360;
  const TAB_PAD = 3;
  const TAB_FADE_CLEARANCE = 36;
  const panel = $('run-diff');
  const tabStrip = $('run-panel-tabs');
  const handle = $('run-diff-resize');
  const body = $('run-diff-body');
  const scopeSelect = $('run-diff-scope');
  const LIVE_POLL_ACTIVE_MS = 2500;
  const LIVE_POLL_SSE_MS = 5000;
  const LIVE_POLL_IDLE_MS = 10000;
  let loadedKey = null;
  let loadedRunId = null;
  let loadedScope = 'turn';
  let loadedEtag = null;
  let loadSeq = 0;
  let loadController = null;
  let lastDiffPollAt = 0;
  let liveDiffNudgeTimer = 0;
  let returnFocus = null;
  let sourcePath = null;
  let pendingPanelFocus = false;
  let revealedTabKey = null;
  let userScrolledTabs = false;
  // Deliberately not persisted: a tab picked on one run, or in an earlier
  // session, would otherwise hide the next run's PR body.
  const DIFF_CACHE_MAX = 8;
  const diffCache = new Map();
  let lastAutoSyncState = '';
  let lastSidePanelDetail = '';
  const autoSyncState = () => `${location.hash}|${$('head').hidden ? '1' : '0'}`;
  function rememberDiffCache(cacheId, entry) {
    diffCache.delete(cacheId);
    diffCache.set(cacheId, entry);
    while (diffCache.size > DIFF_CACHE_MAX) diffCache.delete(diffCache.keys().next().value);
  }
  let chosenView = 'diff', picked = false;
  // The package's tab on screen, such as a live preview. It follows the user to
  // other runs that offer it, until they close the panel on it or pick another.
  let keptView = null;

  // Maximized lays the panel over the chat. Not persisted, and dropped on a
  // run change or close: every run should open on its Chat.
  let maximized = false;
  let panelMotion = null;
  let panelSlide = null;

  let openRunId = null;
  const openByRun = new Map();
  const scopeByRun = new Map();
  let editVersion = null;
  let versionMenu = '';
  const historical = scope => scope.startsWith('version-');
  function syncVersionMenu(run, scope) {
    const versions = turnVersionsFor(run.id);
    const signature = JSON.stringify([run.id, versions, scope]);
    if (versionMenu === signature) return;
    versionMenu = signature;
    for (const option of scopeSelect.querySelectorAll('[data-version]')) option.remove();
    const add = (key, label) => {
      const option = new Option(label, key);
      option.dataset.version = '';
      scopeSelect.append(option);
    };
    for (const v of versions) add('version-' + v.id, `Turn ${v.turn}${v.reason ? ' · Unavailable' : ''}`);
    if (historical(scope) && !versions.some(v => 'version-' + v.id === scope)) add(scope, 'Saved turn');
    // orc-select mirrors the selected attributes after option mutations.
    for (const option of scopeSelect.querySelectorAll('option')) {
      option.toggleAttribute('selected', option.value === scope);
    }
  }
  document.addEventListener('orc:turn-versions', event => {
    if (event.detail === currentRun()?.id) diffPanelSync();
  });

  const scopeFor = run => (run && scopeByRun.get(run.id)) || 'turn';
  const isWorkingRun = run => isLiveRun(run) && sessionActivity(run.meta) !== 'idle';

  // Every run opens on its pull request, when it has one, else on its diff.
  function syncOpen(run) {
    const id = run?.id || null;
    if (id === openRunId) {
      // A description written since then comes first once the panel opens.
      if (run && !picked && !diffPanelOpen && hasDescription(run)) chosenView = 'pr';
      return;
    }
    openRunId = id;
    picked = false;
    sourcePath = null;
    maximized = false;
    chosenView = run && hasDescription(run) ? 'pr' : 'diff';
    returnFocus = null;
    if (id) rememberRun(id);
    if (id && !openByRun.has(id)) {
      let open = false;
      try { open = localStorage.getItem(OPEN_KEY + id) === '1'; } catch {}
      openByRun.set(id, open);
    }
    // A sheet covers Chat, so on a phone or narrow window every run opens on
    // Chat however its panel was left; the chip or a link opens it again.
    diffPanelOpen = !sheetQuery.matches && (openByRun.get(id) || false);
  }

  // Moves a run to the newest end of the remembered list and drops the keys
  // of the runs that fall off it. The first pass after Orc starts also clears
  // keys left by runs the list no longer holds, such as every run's from
  // before the list existed.
  let swept = false;
  function rememberRun(id) {
    let ids = null;
    try { ids = JSON.parse(localStorage.getItem(RUNS_KEY)); } catch {}
    if (!Array.isArray(ids)) {
      ids = runs.filter(run => run.id !== id).sort((a, b) => (a.mtime || 0) - (b.mtime || 0)).map(run => run.id);
    } else if (swept && ids[ids.length - 1] === id) return;
    const kept = rememberSidePanelRun(ids, id, MAX_REMEMBERED_RUNS);
    try {
      localStorage.setItem(RUNS_KEY, JSON.stringify(kept));
      const keep = new Set(kept);
      const stale = swept ? ids.filter(other => !keep.has(other)).flatMap(other => [OPEN_KEY + other, READY_KEY + other, VIEWED_KEY + other])
        : Object.keys(localStorage).filter(key => [OPEN_KEY, READY_KEY, VIEWED_KEY].some(prefix =>
          key.startsWith(prefix) && !keep.has(key.slice(prefix.length))));
      stale.forEach(key => localStorage.removeItem(key));
    } catch {}
    swept = true;
  }

  function currentRun() {
    const id = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
    return id && !$('head').hidden ? runById(id) : null;
  }

  const sidebarWidth = sidePanelSidebarWidth;
  function setWidth(px, persist = true) {
    const width = diffPanelClampWidth(px, sidePanelWindowWidth(), sidebarWidth(), MIN_WIDTH);
    panel.style.setProperty('--run-diff-width', `${width}px`);
    handle.setAttribute('aria-valuenow', String(width));
    handle.setAttribute('aria-valuemax', String(diffPanelMaxWidth(sidePanelWindowWidth(), sidebarWidth(), MIN_WIDTH)));
    if (persist) { try { localStorage.setItem(WIDTH_KEY, String(width)); } catch {} }
  }

  function syncWidth() {
    setWidth(storedSidePanelWidth(), false);
  }

  // The maximized panel, and the sheet a narrow window shows, start at the
  // run list's right edge, wherever a fold or a narrow window has left it.
  function syncMaximized() {
    const on = maximized && !panel.hidden;
    if (!panel.hidden) {
      const left = sidebarWidth() ? $('run-sidebar').getBoundingClientRect().right : 0;
      panel.style.setProperty('--run-diff-left', `${Math.round(left)}px`);
    }
    // Over Chat, Pull request is its pictures at their full size, and its
    // button says the way back in words.
    const back = on && viewFor(currentRun()) === 'pr' && !sheetQuery.matches;
    $('run-panel-back').hidden = !back;
    panel.toggleAttribute('data-enlarged', back);
    $('run-diff-maximize').hidden = back;
    if (panel.classList.contains('maximized') === on) return;
    stopPanelMotion();
    panel.classList.toggle('maximized', on);
    const button = $('run-diff-maximize');
    button.setAttribute('label', on ? 'Restore side panel' : 'Maximize side panel');
    button.querySelector('[data-icon="maximize"]').hidden = on;
    button.querySelector('[data-icon="restore"]').hidden = !on;
  }

  // Maximize and Restore move the panel's left edge in one quick motion.
  // It moves in the docked box (diff-panel.css): a negative margin lets the
  // panel reach over the chat while the chat keeps its width, so only the
  // panel lays out again, and the diff's code fades in at its new width
  // while file names and line numbers stay (fadeDiffCode). The maximized
  // layout lands when the motion ends; a second press starts from where it
  // got to.
  function stopPanelMotion() {
    panelMotion?.forEach(animation => animation.cancel());
    panelMotion = null;
    panel.removeAttribute('data-motion');
  }
  function setMaximized(on) {
    if (panelSlide && !panelSlide.open) return;
    stopPanelSlide();
    const from = panel.getBoundingClientRect();
    stopPanelMotion();
    maximized = on;
    syncMaximized();
    // Chat and the pull request trade the Ship actions as one covers the other.
    announcePanel();
    if (reducedMotion() || panel.hidden || isSheet()) return;
    const to = panel.getBoundingClientRect();
    if (Math.round(from.left) === Math.round(to.left)) return;
    panel.setAttribute('data-motion', '');
    const dock = panel.getBoundingClientRect();
    const reach = rect => `${Math.min(0, rect.left - dock.left)}px`;
    const timing = { ...PANE_MOTION, fill: 'both' };
    const edge = panel.animate({ marginLeft: [reach(from), reach(to)], width: [`${from.width}px`, `${to.width}px`] }, timing);
    panelMotion = [edge, ...(diffMod?.fadeDiffCode(panel, timing) ?? [])];
    edge.finished.then(() => { if (panelMotion?.[0] === edge) stopPanelMotion(); }, () => {});
  }

  // The panel slides in from the window's right edge when opened and back
  // out when closed, moved by a transform alone so no frame lays the chat
  // out again (a long chat made each frame of a margin slide twice as slow
  // in WebKit). Opening, the chat takes its narrower width at once and the
  // panel slides into the room it left. Closing, the docked panel lifts out
  // of the row where it stands (data-leaving) and slides out over the chat,
  // which takes its full width at once; maximized, it is already over the
  // chat. While it leaves, diffPanelSync holds off; the close lands when the
  // slide ends. A second press turns it back from where it got to.
  function liftPanel(rect) {
    panel.toggleAttribute('data-leaving', Boolean(rect));
    for (const side of ['top', 'left', 'width', 'height']) {
      if (rect) panel.style.setProperty(side, `${rect[side]}px`);
      else panel.style.removeProperty(side);
    }
  }
  function stopPanelSlide() {
    const slide = panelSlide;
    panelSlide = null;
    slide?.animation.cancel();
    liftPanel(null);
  }
  function slidePanel(open) {
    const now = panelSlide ? getComputedStyle(panel).transform : null;
    const rect = panel.getBoundingClientRect();
    const shift = now && now !== 'none' ? new DOMMatrixReadOnly(now).m41 : 0;
    stopPanelSlide();
    stopPanelMotion();
    if (!open) {
      liftPanel({ top: rect.top, left: rect.left - shift, width: rect.width, height: rect.height });
    }
    const inset = Math.max(0, sidePanelWindowWidth() - (rect.right - shift));
    const out = `translateX(${rect.width + 2 * inset}px)`;
    const animation = panel.animate({ transform: [now ?? (open ? out : 'none'), open ? 'none' : out] }, { ...PANE_MOTION, fill: 'both' });
    const slide = panelSlide = { animation, open, runId: currentRun()?.id };
    animation.finished.then(() => {
      if (panelSlide !== slide) return;
      stopPanelSlide();
      if (!open) diffPanelSync();
    }, () => {});
  }
  const panelSlides = () => !reducedMotion() && !panel.hidden && !panel.hasAttribute('data-holding') && !isSheet();

  // A package's words land in Chat, so a panel lying over it makes way.
  const pluginPanels = pluginSidePanels((run, text) => {
    if (currentRun()?.id !== run.id || !draftInChat(run, text)) return false;
    if (isSheet()) {
      setOpen(false);
      diffPanelSync();
    } else if (maximized) setMaximized(false);
    return true;
  });

  function panelTabs(run) {
    return [
      { view: 'pr', label: 'Pull request', shown: !!run && hasDescription(run) },
      { view: 'diff', label: 'Diff', shown: true },
      { view: 'files', label: 'Files', shown: filesPanelAvailable() },
      ...pluginPanels.sync(run),
    ];
  }

  function syncChip(run, tabs) {
    const chip = $('links').querySelector('.side-panel-chip');
    if (!chip) return;
    chip.setAttribute('aria-expanded', String(isDiffPanelOpen()));
    const shown = tabs.filter(tab => tab.shown);
    const changed = shown.some(tab => tab.view === 'diff') ? runDiffFiles(run) || [] : [];
    const files = changed.length;
    const { additions, deletions } = diffLineTotals(changed);
    const parts = sidePanelChipText(files);
    const names = shown.map(tab => (tab.view === 'diff' && files
      ? `Diff (${files} ${files === 1 ? 'file' : 'files'}, ${additions} added, ${deletions} removed)` : tab.label));
    const title = `${hintedLabel('Side panel', shortcutHint('side-panel'))}${names.length ? `: ${names.join(', ')}` : ''}`;
    const key = JSON.stringify([parts, files, title]);
    if (chip.dataset.contents === key) return;
    chip.dataset.contents = key;
    chip.title = title;
    if (files) chip.setAttribute('aria-description', `Branch, ${files} ${files === 1 ? 'file' : 'files'}, ${additions} added, ${deletions} removed`);
    else chip.removeAttribute('aria-description');
    chip.classList.toggle('labelled', parts.length > 0);
    const statParts = [];
    if (additions) statParts.push(`<span class="side-panel-chip-plus">+${additions}</span>`);
    if (deletions) statParts.push(`<span class="side-panel-chip-minus">−${deletions}</span>`);
    chip.innerHTML = DIFF_ICON + (files ? '<span class="side-panel-chip-prefix" aria-hidden="true">Branch <i>·</i></span>' : '') + (parts.length
      ? `<span class="side-panel-chip-label" aria-hidden="true">${parts.map(esc).join(' <i>·</i> ')}</span>` : '')
      + (files && statParts.length ? `<span class="side-panel-chip-stat" aria-hidden="true">${statParts.join('')}</span>` : '')
      + (parts.length ? SIDE_PANEL_GO : '')
      + (files ? `<span class="side-panel-chip-count" aria-hidden="true">${files}</span>` : '');
  }

  // The sheet covers the whole run column, so Escape closes it.
  const isSheet = () => !panel.hidden && sheetQuery.matches;
  // Pictures grow over Chat from their own button, a press on one, or the
  // panel's maximize button, and focus goes back to where it came from.
  let enlargedFrom = null;
  function enlarge(on) {
    if (on === maximized || isSheet()) return;
    if (on) enlargedFrom = document.activeElement;
    setMaximized(on);
    announce(on ? 'Pictures enlarged over Chat.' : 'Back beside Chat.');
    if (on) return void $('run-panel-back').focus({ preventScroll: true });
    const back = enlargedFrom?.isConnected && enlargedFrom.getClientRects().length ? enlargedFrom : $('run-panel-tab-pr');
    enlargedFrom = null;
    back.focus({ preventScroll: true });
  }
  bindSidePanelEnlarge(enlarge);
  $('run-panel-back').addEventListener('click', () => enlarge(false));

  function closeSheet() {
    setOpen(false);
    diffPanelSync();
    restoreFocus();
  }

  function restoreFocus() {
    (returnFocus?.isConnected ? returnFocus : $('links').querySelector('.side-panel-chip'))?.focus({ preventScroll: true });
    returnFocus = null;
  }

  // The chosen tab, or the run's first view when that tab is not shown.
  function viewFor(run) {
    if (panelTabs(run).some(tab => tab.view === chosenView && tab.shown)) return chosenView;
    return 'diff';
  }

  // A package can find out late that a run has its tab, so this is asked on every pass.
  function keepView(run) {
    if (!keptView || picked || sheetQuery.matches || !sidePanelAvailable(run) || chosenView === keptView
      || !panelTabs(run).some(tab => tab.view === keptView && tab.shown)) return;
    chosenView = keptView;
    diffPanelOpen = true;
  }

  function syncTabsFade() {
    const more = !panel.hidden && phoneQuery.matches && panelTabsHaveEndFade(tabStrip);
    tabStrip.toggleAttribute('data-fade-end', more);
  }

  function revealPanelTab(tab) {
    if (!tab || !phoneQuery.matches || tabStrip.scrollWidth <= tabStrip.clientWidth + 1) return;
    const strip = tabStrip.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    if (!strip.width || !box.width) return;
    const visible = [...tabStrip.querySelectorAll('[role="tab"]')].filter(item => !item.hidden);
    const hasAfter = visible.indexOf(tab) < visible.length - 1;
    const delta = panelTabScrollDelta({
      stripLeft: strip.left,
      stripRight: strip.right,
      tabLeft: box.left,
      tabRight: box.right,
      padStart: TAB_PAD,
      padEnd: hasAfter ? TAB_FADE_CLEARANCE : TAB_PAD,
    });
    if (delta) tabStrip.scrollLeft += delta;
  }

  function paintTabs(view) {
    for (const tab of document.querySelectorAll('#run-panel-tabs [role="tab"]')) {
      const selected = tab.dataset.view === view;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    // A review's own tab borrows the Pull request view.
    if (panel.contains($('run-panel-pr'))) $('run-panel-pr').hidden = view !== 'pr';
    $('run-panel-diff').hidden = view !== 'diff';
    $('run-panel-files').hidden = view !== 'files';
  }

  // `why`, when given, goes under the note as a second, quieter line.
  function note(text, { retry = false, why = '', waiting = false } = {}) {
    $('run-diff-summary').textContent = '';
    const viewed = $('run-diff-viewed');
    if (viewed) {
      viewed.textContent = '';
      viewed.hidden = true;
    }
    diffMod?.closeDiffJump?.(false);
    const jumpPanel = $('diff-jump-panel');
    if (jumpPanel) jumpPanel.hidden = true;
    $('run-diff-tools').innerHTML = '';
    diffMod?.clearDiffViews();
    body.innerHTML = `<div class="run-diff-note" role="status"><p${waiting ? ' class="is-waiting"' : ''}>${why ? `<strong>${text}</strong>` : text}</p>` +
      (why ? `<p class="run-diff-why">${esc(why)}</p>` : '') +
      (retry ? '<button type="button" data-diff-retry>Try again</button>' : '') + '</div>';
  }

  async function readPreview(downloadUrl, signal, poll = false, etag = null) {
    const headers = { Range: `bytes=0-${DIFF_PREVIEW_BYTES - 1}` };
    if (etag) headers['If-None-Match'] = etag;
    // The panel reads the patch with every file listed (run_diff.panel_patch);
    // the download is the whole one.
    const url = `${downloadUrl}&view=panel${poll ? '&poll=1' : ''}`;
    const response = await fetch(url, { headers, signal }).catch(() => null);
    if (response?.status === 304) return { response };
    const empty = response?.status === 416 && response.headers.get('Content-Range') === 'bytes */0';
    const text = empty ? '' : response?.ok ? await response.text().catch(() => null) : null;
    const contentRange = response?.headers.get('Content-Range')?.match(/^bytes \d+-(\d+)\/(\d+)$/);
    const truncated = !!contentRange && Number(contentRange[1]) + 1 < Number(contentRange[2]);
    return { response, text, truncated };
  }

  // Resolve against the same preview we will paint. An absent file should
  // leave Chat in place, even when the diff would cover it as a sheet.
  async function openBranchFile(runId, row, signal) {
    const path = row.dataset.chatDiffFile;
    const download = diffUrl(runId, 'branch');
    const [preview, mod] = await Promise.all([readPreview(download, signal), ensureDiff()]);
    if (signal.aborted || preview.text === null) return { failed: true };
    const api = preview.text.trim() ? await mod.loadDiffsModule() : null;
    if (signal.aborted || !row.isConnected || currentRun()?.id !== runId || !chatMounted(runId)) return;
    const files = api ? mod.previewFiles(api, preview.text, preview.truncated) : [];
    const file = files.find(f => f.newPath === path) || files.find(f => f.status === 'renamed' && f.oldPath === path);
    if (!file) {
      if (preview.truncated || (preview.text.trim() && !files.length)) return { download };
      const source = filesPanelAvailable() && await fetch(`/api/runs/${encodeURIComponent(runId)}/file?${new URLSearchParams({ path: row.dataset.chatFile })}`, { signal });
      if (source && source.status >= 500) return { failed: true };
      return { source: source?.ok };
    }
    const run = currentRun();
    syncOpen(run);
    returnFocus = row;
    pendingPanelFocus = false;
    scopeByRun.set(runId, 'branch');
    setOpen(true);
    selectView('diff', { focus: false, jump: { ...preview, mod, api, files, file } });
    sourcePath = file.status === 'deleted' ? null : file.newPath;
  }

  async function load(run, scope, key, { revalidate = false, poll = false, jump } = {}) {
    if (historical(scope)) {
      if (poll) return;
      const token = ++loadSeq;
      loadController?.abort();
      loadController = new AbortController();
      loadedKey = key;
      loadedRunId = run.id;
      loadedScope = scope;
      loadedEtag = null;
      note('Loading saved changes…', { waiting: true });
      panel.setAttribute('aria-busy', 'true');
      const edit = editVersion === scope;
      editVersion = null;
      try {
        const [mod, history] = await Promise.all([ensureDiff(), import('./turn-versions.js')]);
        if (token !== loadSeq) return;
        await history.showVersion(run, scope.slice(8), edit, mod, loadController.signal);
      } catch (error) {
        if (token === loadSeq) note('Checkpoint unavailable', { why: error.message, retry: true });
      } finally {
        if (token === loadSeq) panel.removeAttribute('aria-busy');
      }
      return;
    }
    const token = ++loadSeq;
    lastDiffPollAt = Date.now();
    loadController?.abort();
    loadController = new AbortController();
    const sameRun = loadedRunId === run.id;
    const sameScope = sameRun && loadedScope === scope;
    const cacheId = `${run.id}:${scope}`;
    const cached = !poll && !jump ? diffCache.get(cacheId) : null;
    loadedKey = key;
    loadedRunId = run.id;
    loadedScope = scope;
    // a poll that saw the patch grow repaints in place; a new run or scope starts at the top
    const scrollTop = sameScope ? body.scrollTop : 0;
    const downloadUrl = diffUrl(run.id, scope);
    let paintedWarm = false;
    if (!sameScope && cached) {
      rememberDiffCache(cacheId, cached);
      loadedEtag = cached.etag;
      if (!cached.text.trim()) {
        note('No changes yet', { why: emptyDiffReason(run.meta, run.files) });
      } else {
        const [mod, api] = await Promise.all([
          ensureDiff(),
          ensureDiff().then(m => m.loadDiffsModule()).catch(() => null),
        ]);
        if (token !== loadSeq) return;
        mod.renderDiffPanel(api, cached.text, run.id, {
          truncated: cached.truncated,
          downloadUrl,
          proof: cached.proof,
          downloadName: cached.downloadName,
          scope,
        });
        body.scrollTop = scrollTop;
      }
      paintedWarm = true;
    } else if (!jump && !sameScope && !revalidate) {
      note('Loading diff…', { waiting: true });
    }
    if (!revalidate && !paintedWarm) panel.setAttribute('aria-busy', 'true');
    // Start loading the bundle in parallel on a fresh scope; steady polls wait
    // so an empty run returning 304 or 416 never imports @pierre/diffs.
    const prewarmedApi = !jump && !sameScope && !paintedWarm ? ensureDiff().then(mod => mod.loadDiffsModule()).catch(() => null) : null;
    const preview = jump ?? await readPreview(downloadUrl, loadController.signal, poll, (sameScope || paintedWarm) && loadedEtag);
    if (token !== loadSeq) return;
    const { response, text, truncated } = preview;
    if (response?.status === 304) {
      if (cached) rememberDiffCache(cacheId, { ...cached, key });
      panel.removeAttribute('aria-busy');
      return;
    }
    const [mod, api] = jump ? [jump.mod, jump.api] : text === null || !text.trim()
      ? [null, null]
      : await Promise.all([
        ensureDiff(),
        prewarmedApi || ensureDiff().then(m => m.loadDiffsModule()).catch(() => null),
      ]);
    if (token !== loadSeq) return;
    panel.removeAttribute('aria-busy');
    if (text === null) {
      // forget the key so the next poll retries on its own, too
      loadedKey = null;
      loadedEtag = null;
      if (!paintedWarm) note("Couldn't load this run's diff.", { retry: true });
      return;
    }
    loadedEtag = response?.headers.get('ETag') || null;
    const proof = response.headers.get('X-Orc-Ship-Proof');
    const downloadName = scope === 'turn' ? 'turn-diff.patch' : 'diff.patch';
    rememberDiffCache(cacheId, { key, text, truncated, etag: loadedEtag, proof, downloadUrl, downloadName });
    if (!text.trim()) {
      note('No changes yet', { why: emptyDiffReason(run.meta, run.files) });
      return;
    }
    mod.renderDiffPanel(api, text, run.id, {
      truncated,
      downloadUrl,
      proof,
      downloadName, scope, prepared: jump?.files,
    });
    if (jump) mod.diffJumpToFile(panel, jump.file.newPath);
    else body.scrollTop = scrollTop;
  }

  function cancelLoad() {
    clearTimeout(liveDiffNudgeTimer);
    liveDiffNudgeTimer = 0;
    if (!loadController) return;
    ++loadSeq;
    loadController.abort();
    loadController = null;
    if (panel.hasAttribute('aria-busy')) {
      loadedKey = null;
      loadedEtag = null;
      panel.removeAttribute('aria-busy');
    }
  }

  function announcePanel() {
    const open = !panel.hidden && !panel.hasAttribute('data-holding');
    const view = open ? viewFor(currentRun()) : null;
    const detail = `${open}:${view || ''}:${open && maximized}`;
    if (detail === lastSidePanelDetail) return;
    lastSidePanelDetail = detail;
    document.dispatchEvent(new CustomEvent('orc:side-panel', { detail: { open, view } }));
  }

  // Shown again on every poll, so a new description or check arrives in place.
  function showPr(run) {
    const turn = ++prPanelTurn;
    if (prPanelMod) { prPanelMod.showPrPanel(run); return; }
    ensurePrPanel().then(mod => {
      const latest = currentRun();
      if (turn === prPanelTurn && latest?.id === run.id && !panel.hidden && viewFor(latest) === 'pr') mod.showPrPanel(latest);
    }).catch(() => {
      if (turn !== prPanelTurn || $('run-pr-body').childElementCount) return;
      $('run-pr-body').innerHTML = '<div class="run-diff-note" role="status"><p>Couldn’t load the pull request.</p><button type="button">Try again</button></div>';
      $('run-pr-body').querySelector('button').onclick = () => {
        $('run-pr-body').replaceChildren();
        diffPanelSync();
      };
    });
  }

  diffPanelSync = jump => {
    lastAutoSyncState = autoSyncState();
    const run = currentRun();
    if (panelSlide && !panelSlide.open) {
      if (panelSlide.runId === run?.id && !isDiffPanelOpen()) return;
      stopPanelSlide();
    }
    // Leaving a run saves an edit in progress. Closing the panel or picking
    // another tab leaves it mounted. A review's own tab looks after itself.
    if (panel.contains($('run-panel-pr'))) {
      ++prPanelTurn;
      prPanelMod?.retirePrPanelUnlessRun(run?.id);
    }
    if (loadedRunId && loadedRunId !== run?.id) {
      cancelLoad();
      loadedKey = null;
      loadedRunId = null;
      loadedEtag = null;
      note('');
    }
    syncOpen(run);
    keepView(run);
    const focused = document.activeElement;
    const tabs = panelTabs(run);
    const lostTabFocus = tabs.some(tab => !tab.shown && (
      focused === $(`run-panel-tab-${tab.view}`) || $(`run-panel-${tab.view}`)?.contains(focused)))
      || (focused && !focused.isConnected);
    for (const tab of tabs) $(`run-panel-tab-${tab.view}`).hidden = !tab.shown;
    const showRequested = isDiffPanelOpen() && sidePanelAvailable(run);
    const stylesReady = !showRequested || isStyleLoaded('/diff-panel.css');
    const show = showRequested && stylesReady;
    const view = show ? viewFor(run) : null;
    // A panel held open before this module loaded (diff-panel-state.js) keeps
    // standing while its stylesheet loads, so the chat beside it stays put.
    // Chat heard nothing of a held panel, so showing one counts as opening it.
    const held = panel.hasAttribute('data-holding');
    const keepHeld = held && showRequested && !stylesReady;
    if (!show && !keepHeld) panel.removeAttribute('data-holding');
    if (show) paintTabs(view);
    const moved = held ? show : panel.hidden === show;
    panel.hidden = !show && !keepHeld;
    if (!show) maximized = false;
    syncMaximized();
    if (moved) lastSidePanelDetail = '';
    if (!keepHeld) announcePanel();
    syncChip(run, tabs);
    const pluginShown = pluginPanels.show(run, view);
    if (!show) {
      diffMod?.closeDiffJump?.(false);
      cancelLoad();
      hideFilesPanel();
      revealedTabKey = null;
      userScrolledTabs = false;
      tabStrip.removeAttribute('data-fade-end');
      if (showRequested && !stylesReady) {
        loadStyles(['/diff-panel.css']).then(() => {
          if (isDiffPanelOpen() && sidePanelAvailable(currentRun())) {
            const shut = panel.hidden;
            diffPanelSync();
            // A press that waited for the sheet slides in once it lands; a
            // panel left open stands at startup.
            if (pendingPanelFocus) {
              pendingPanelFocus = false;
              if (shut && panelSlides()) slidePanel(true);
              document.querySelector('#run-panel-tabs [aria-selected="true"]')?.focus({ preventScroll: true });
            }
          }
        });
      }
      return;
    }
    if (pendingPanelFocus) {
      pendingPanelFocus = false;
      queueMicrotask(() => document.querySelector('#run-panel-tabs [aria-selected="true"]')?.focus());
    }
    syncWidth();
    // Its parts come into view with their tab already chosen: shown before,
    // a measurement above would style the HTML's Diff tab as picked and the
    // picked tab's tint would then fade across to this view's.
    panel.removeAttribute('data-holding');
    if (lostTabFocus) {
      $(`run-panel-tab-${view}`)?.focus({ preventScroll: true });
    }
    const visibleTabKey = tabs.filter(tab => tab.shown).map(tab => tab.view).join(',');
    const tabKey = `${run?.id || ''}:${view}:${visibleTabKey}`;
    if (tabKey !== revealedTabKey) {
      revealedTabKey = tabKey;
      userScrolledTabs = false;
      revealPanelTab(tabStrip.querySelector('[aria-selected="true"]'));
    }
    syncTabsFade();
    if (view !== 'diff') {
      diffMod?.closeDiffJump?.(false);
      cancelLoad();
    }
    if (view === 'files') { showFilesPanel(run); return; }
    hideFilesPanel();
    if (pluginShown) return;
    if (view === 'pr') { showPr(run); return; }
    const scope = scopeFor(run);
    syncVersionMenu(run, scope);
    if (scopeSelect.value !== scope) scopeSelect.value = scope;
    const patch = diffPatchOf(run);
    const key = historical(scope) ? `${run.id}:${scope}` : `${run.id}:${scope}:${patch ? patch.size : -1}:${run.meta?.status || ''}:${run.mtime || 0}`;
    if (jump || key !== loadedKey) {
      const revalidate = loadedRunId === run.id && loadedScope === scope && Boolean(loadedEtag);
      load(run, scope, key, { revalidate, jump });
    }
  };

  function selectView(view, { focus = true, jump } = {}) {
    const run = currentRun();
    const tab = $(`run-panel-tab-${view}`);
    if (!run || !tab || !tabStrip.contains(tab)) return;
    if (view === 'files' && sourcePath) openRunFile(run.id, sourcePath);
    sourcePath = null;
    if (tab.dataset.plugin !== undefined) keptView = view;
    else if (chosenView === keptView) keptView = null;
    chosenView = view;
    picked = true;
    revealedTabKey = null;
    userScrolledTabs = false;
    diffPanelSync(jump);
    if (focus) tab.focus();
  }

  function setOpen(open) {
    const run = currentRun();
    if (!run) return;
    syncOpen(run);
    untuckSidePanel();
    diffPanelOpen = open;
    if (!open && chosenView === keptView) keptView = null;
    if (!open) pendingPanelFocus = false;
    sourcePath = null;
    openByRun.set(run.id, open);
    try { localStorage.setItem(OPEN_KEY + run.id, open ? '1' : '0'); } catch {}
  }

  diffPanelToggle = branch => {
    const run = currentRun();
    if (!run) { announce('Open a run to see its side panel.'); return; }
    if (!sidePanelAvailable(run)) return;
    syncOpen(run);
    if (isDiffPanelOpen()) {
      const hadFocus = panel.contains(document.activeElement);
      setOpen(false);
      if (panelSlides()) slidePanel(false);
      else diffPanelSync();
      if (hadFocus || returnFocus?.matches('.chat-files-row')) restoreFocus();
      else returnFocus = null;
      return;
    }
    if (branch) {
      chosenView = 'diff';
      scopeByRun.set(run.id, 'branch');
      loadedKey = null;
    }
    returnFocus = document.activeElement;
    pendingPanelFocus = !isStyleLoaded('/diff-panel.css');
    const leaving = panelSlide && !panelSlide.open && panelSlide.runId === run.id;
    setOpen(true);
    if (leaving) slidePanel(true);
    const shut = panel.hidden;
    diffPanelSync();
    if (shut && panelSlides()) slidePanel(true);
    // Mid-slide the tab is still past the window's edge, and a plain focus
    // would scroll the page sideways to reach it.
    if (!pendingPanelFocus) {
      document.querySelector('#run-panel-tabs [aria-selected="true"]')?.focus({ preventScroll: true });
    }
  };

  function setScope(next) {
    const run = currentRun();
    if (!run) return;
    const normalized = historical(next) || next === 'branch' ? next : 'turn';
    sourcePath = null;
    scopeByRun.set(run.id, normalized);
    scopeSelect.value = normalized;
    loadedKey = null;
    loadedEtag = null;
    diffPanelSync();
  }

  bindSidePanelNavigation((view, options) => {
    const run = currentRun();
    syncOpen(run);
    if (run && (options?.version || options?.scope === 'turn' || options?.scope === 'branch')) {
      const scope = options.version ? 'version-' + options.version : options.scope;
      editVersion = options.edit ? scope : null;
      scopeByRun.set(run.id, scope);
      loadedKey = null;
      loadedEtag = null;
    }
    returnFocus = document.activeElement;
    pendingPanelFocus = Boolean(options?.focus) && !isStyleLoaded('/diff-panel.css');
    setOpen(true);
    selectView(view, { focus: Boolean(options?.focus) && !pendingPanelFocus });
  });

  // Stable entry point for Orc.app's View menu, same as ⌘J's terminal toggle.
  // When side-panel and build-mode share a key (both default to ⌘B), the native
  // menu claims it before the page sees keydown; off a run on the composer,
  // hand it to the composer's start menu instead.
  if (!diffPanelBootHandled) {
    window.orcToggleDiff = ({ sidePanelOnly = false } = {}) => {
      if (boldInMessageBox()) return;
      if (!sidePanelOnly && !currentRun() && shortcutsShareKey('side-panel', 'build-mode') && window.orcToggleStartMenu?.()) {
        return;
      }
      toggleDiffPanel();
    };

  // ⌘B on a Mac, Ctrl+B elsewhere. Off a run the browser keeps the key, and
  // off a Mac the terminal keeps its Ctrl chords, such as tmux's Ctrl+B prefix.
  const mac = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || '');
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || !shortcutMatches('side-panel', event)) return;
    if (!currentRun() || event.target?.closest?.('[data-slack-editor]')) return;
    if (!mac && event.ctrlKey && $('run-terminal').contains(document.activeElement)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) toggleDiffPanel();
  }, true);

    document.addEventListener('click', event => {
      if (event.target.closest?.('#links .side-panel-chip')) toggleDiffPanel();
    });
  }
  tabStrip.addEventListener('click', event => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) selectView(tab.dataset.view);
  });
  // Arrow keys move between the tabs, as a tablist's do.
  tabStrip.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const all = [...tabStrip.querySelectorAll('[role="tab"]')].filter(tab => !tab.hidden && tab.getAttribute('aria-disabled') !== 'true');
    const at = all.indexOf(document.activeElement);
    const next = event.key === 'Home' ? all[0]
      : event.key === 'End' ? all[all.length - 1]
      : all[(at + (event.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
    event.preventDefault();
    if (next) selectView(next.dataset.view);
  });
  tabStrip.addEventListener('scroll', syncTabsFade, { passive: true });
  for (const type of ['pointerdown', 'touchstart', 'wheel']) {
    tabStrip.addEventListener(type, () => { userScrolledTabs = true; }, { passive: true });
  }
  document.fonts?.ready.then(() => {
    if (panel.hidden || userScrolledTabs) return;
    revealPanelTab(tabStrip.querySelector('[aria-selected="true"]'));
    syncTabsFade();
  });
  new ResizeObserver(syncTabsFade).observe(tabStrip);
  phoneQuery.addEventListener('change', () => {
    if (phoneQuery.matches) revealPanelTab(tabStrip.querySelector('[aria-selected="true"]'));
    syncTabsFade();
  });
  $('run-diff-close').setAttribute('label', hintedLabel('Close side panel', shortcutHint('side-panel')));
  $('run-diff-close').addEventListener('click', () => toggleDiffPanel());
  bindSidePanelSheetClose(({ includeMaximized = false } = {}) => {
    if (isSheet() || (includeMaximized && maximized)) closeSheet();
  });
  // Escape belongs to whatever handled it first: a menu, a dialog, the
  // composer, or the terminal's own programs.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    const enlarged = maximized && !panel.hidden && viewFor(currentRun()) === 'pr';
    if (!isSheet() && !enlarged) return;
    if (document.body.classList.contains('sidebar-open') || $('run-terminal').contains(document.activeElement)) return;
    if (document.querySelector('orc-dialog[open], dialog[open], #lightbox.open, #assets-video-modal:not([hidden])')) return;
    event.preventDefault();
    if (isSheet()) closeSheet();
    else enlarge(false);
  });
  $('run-diff-maximize').addEventListener('click', () => {
    if (viewFor(currentRun()) === 'pr') return enlarge(!maximized);
    setMaximized(!maximized);
    announce(maximized ? 'Side panel maximized.' : 'Side panel restored.');
  });
  new ResizeObserver(() => { syncMaximized(); if (!panel.hidden) syncWidth(); }).observe($('run-sidebar'));
  scopeSelect.addEventListener('change', () => setScope(scopeSelect.value));
  panel.addEventListener('focusin', event => {
    const file = event.target.closest('.diff-file');
    if (file && file.dataset.path !== sourcePath) sourcePath = null;
    if (event.target.matches('.diff-comment-composer textarea')) revealDiffInput();
  });
  // Focus scrolls into the old viewport. As the keyboard moves, scroll
  // only the list or the code, leaving room for the returning sticky header.
  function revealDiffInput() {
    const active = document.activeElement;
    if (!panel.contains(active) || !matchMedia('(orientation: landscape)').matches) return;
    if (!phoneQuery.matches && !matchMedia('(pointer: coarse)').matches) return;
    const jump = active.closest('#diff-jump-panel');
    const target = jump ? jump.querySelector('.diff-jump-row.is-active')
      : active.closest('.diff-comment-composer');
    if (!target) return;
    const scroller = jump ? $('diff-jump-list') : body;
    const bounds = scroller.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    const header = target.closest('.diff-file')?.querySelector('.diff-file-head');
    const gap = header ? 8 + (getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0) : 0;
    if (box.top < bounds.top + gap || box.bottom > bounds.bottom) scroller.scrollTop += box.top - bounds.top - gap;
  }
  new ResizeObserver(revealDiffInput).observe($('run-panel-diff'));
  body.addEventListener('click', event => {
    if (!event.target.closest('[data-diff-retry]')) return;
    const run = currentRun();
    if (run) diffCache.delete(`${run.id}:${scopeFor(run)}`);
    loadedKey = null;
    loadedEtag = null;
    diffPanelSync();
  });

  setInterval(() => {
    if (document.hidden || panel.hidden || panel.hasAttribute('aria-busy')) return;
    const run = currentRun();
    if (!run || !isLiveRun(run) || viewFor(run) !== 'diff' || !loadedKey) return;
    const interval = !isWorkingRun(run)
      ? LIVE_POLL_IDLE_MS
      : (liveEventsConnected() ? LIVE_POLL_SSE_MS : LIVE_POLL_ACTIVE_MS);
    if (Date.now() - lastDiffPollAt < interval) return;
    load(run, scopeFor(run), loadedKey, { revalidate: true, poll: true });
  }, LIVE_POLL_ACTIVE_MS);

  onLiveEvent('chat', ev => {
    if (document.hidden || panel.hidden || panel.hasAttribute('aria-busy')) return;
    const run = currentRun();
    if (!run || (ev?.runId && ev.runId !== run.id) || !isLiveRun(run) || viewFor(run) !== 'diff' || !loadedKey) return;
    if (liveDiffNudgeTimer) return;
    liveDiffNudgeTimer = setTimeout(() => {
      liveDiffNudgeTimer = 0;
      if (document.hidden || panel.hidden || panel.hasAttribute('aria-busy')) return;
      const latest = currentRun();
      if (!latest || latest.id !== run.id || !isLiveRun(latest) || viewFor(latest) !== 'diff' || !loadedKey) return;
      load(latest, scopeFor(latest), loadedKey, { revalidate: true, poll: true });
    }, 1000);
  });

  // Leaving the run for Settings, Tickets or any other view hides the panel;
  // coming back brings it back.
  const syncOnAutoEvent = () => {
    const next = autoSyncState();
    if (next === lastAutoSyncState) return;
    diffPanelSync();
  };
  new MutationObserver(syncOnAutoEvent).observe($('head'), { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('hashchange', syncOnAutoEvent);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) diffPanelSync(); });
  window.addEventListener('orc-files-provider-changed', () => diffPanelSync());
  window.addEventListener('orc-run-tabs-changed', () => diffPanelSync());
  // The Assets tab appears once the run's diff is read.
  onRunDiffFiles(runId => { if (currentRun()?.id === runId) diffPanelSync(); });

  handle.addEventListener('dblclick', () => {
    try { localStorage.removeItem(WIDTH_KEY); } catch {}
    syncWidth();
  });

  // Drag the left edge, or focus it and use the arrow keys, to resize.
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = panel.getBoundingClientRect().width;
    panel.classList.add('resizing');
    const move = e => setWidth(startWidth + (startX - e.clientX));
    const up = () => {
      panel.classList.remove('resizing');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
  handle.addEventListener('keydown', event => {
    const step = event.shiftKey ? 80 : 20;
    const current = panel.getBoundingClientRect().width;
    // the handle is the panel's left edge: left widens it
    if (event.key === 'ArrowLeft') setWidth(current + step);
    else if (event.key === 'ArrowRight') setWidth(current - step);
    else if (event.key === 'Home') setWidth(MIN_WIDTH);
    else if (event.key === 'End') setWidth(Infinity);
    else return;
    event.preventDefault();
  });
  window.addEventListener('resize', () => { if (!panel.hidden) { syncWidth(); syncMaximized(); } });

  registerDiffPanel({
    openBranchFile,
    isOpen: isDiffPanelOpen,
    sync: () => diffPanelSync(),
    toggle: diffPanelToggle,
    hiddenFindCounts: (root, pattern) => diffHiddenFindCounts(root, pattern),
  });
})();
