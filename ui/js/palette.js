import { botTarget, gameCatalog, openBotViewer, playGame } from './game-launch.js';
import { orcRegisterOverlayCloser, reflectRunChange } from './panel-navigation.js';
import { resolvePrUrls } from './pr-badge.js';
import { cachedConfigData, normPath } from './config-data.js';
// orc-ui: Command palette (Cmd/Ctrl+K).

import { ncChooseLaunchProject, ncCurrentProject, ncHasProject, ncFetchProjects, ncProjectName, ncProjects, ncSwitchProject, refresh, route, syncSettingsPowerMode } from './activity.js';
import { hasLinkedLaunchLaptops, launchCatalogState, launchComputer, launchProjectGroups, localCloneRepo } from './launch-picker.js';
import { latestProjectCopy, sortSwitchProjectRows } from './default-machine.js';
import { githubRepoName, projectRepos, repoQuery, repoSize } from './project-repos.js';
import { showProjectPreview, showRunPicture } from './project-preview.js';
import { openQueueModeModal } from './queue-mode-modal.js';
import { STATUS_VALUES, forkIntoComposer } from './control.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { $, CHAT_KEY, LINK_TYPE_LABELS, POWER_MODES, RUN_MODE_LABEL, announce, applyStatusPatch, copyWithToast, esc, fileUrl, isOtherComputerWindow, isReadOnlyRun, isShipReady, powerMode, relativeStamp, runs, previewThemeMode, setFocusRunDestination, setPowerMode, setThemeMode, showToast, syncOpenArtifactThemes, themeMode, toast, tabsFor } from './core.js';
import { clearMergeQueue, openAddProject, openLinkPr, openNewProject, openQueueDialog, patchRun, postLinkAction, postOpenTerminal, postProjectScript, resumeId } from './dialogs.js';
import { openNextForYou } from './next-for-you.js';
import { askIconsOnScreen, earlierTitleText, groupedPlanBuild, openAdjacentRun, projectIconHtml, projectMonogramHtml, projectOrderKeys, queryRank, rememberSettle, runProject, runProjectPath, runSummary, selectProjectFilter } from './filters.js';
import { canJoinWindows, canSplitTab, focusNextWindow, hasDesktopWindows, joinWindows, openInNewWindow, openNewWindow, splitTab } from './desktop-windows.js';
import { runAction, runActionCopy, runActionItems } from './run-actions.js';
import { renderedRunTabs } from './artifact.js';
import {
  SETTINGS_SEARCH_ICON_MAP, buildSettingsIndex, openSettingItem, renderSettingPreviewHtml,
  searchHitIconHtml, searchPreviewCardHtml, searchPreviewHtml, searchSettingsIndex, settingsHighlightHtml,
} from './settings-search.js';
import { PALETTE_INSIDE_ROWS, contentQuery, contentResult, insideHeading, insideHits, nextInsideHits, moreText, onContentResults, whereText } from './run-content-search.js';
import { animationsOff, onReducedMotionChange, setAnimationsOff, systemReducedMotion } from './motion.js';
import { setSendOffsEnabled } from './send-offs-state.js';
import { setAutomuteDuringMeetings } from './quiet.js';
import { showSidebarUsage } from './provider-usage.js';
import { setSettingsFoldValue } from './settings-sections.js';
import { saveUiSetting } from './ui-setting.js';
import { openYearInReview, skillsCommands } from './secondary-screens.js';
import { feedbackPoints, giveFeedback } from './feedback.js';
import { reportChunkLoadError } from './chunk-load.js';
import { logReviewAction } from './trace-sift.js';
import { focusSettingsHeading } from './settings.js';
import { launchLaptops, laptops, thisComputerPhrase, runLink, linkedSidebar, readLinkedGames, openLaptop, linkRunListMode, setLinkRunListMode } from './linked-runs.js';
import { requestSettingsSpotlight, settingsProjectForPath } from './settings-state.js';
import { syncInstructionsFromCommand } from './instructions.js';
import { TICKET_STATUS_LABELS } from './tickets.js';
import { currentMuteSoundRow, saveSoundsEnabled } from './sound-mute.js';
import { trackUsage } from './usage-tracking.js';
import { cloudAccountStatus } from './connect-status.js';
import { shortcutHint, shortcutMatches } from './shortcuts.js';
import { configurablePlugins, pluginCommands, pluginFeedbackNote } from './app-plugins.js';
import { focusModeOn, setFocusMode } from './focus-mode.js';
import { requestPluginGitInstall } from './plugin-settings.js';
import { downloadPrivatePlugin, formatBytes, revealInFinder } from './finder.js';
import {
  basicsAccents, chooseFunMode, defaultTheme, heldFunMode, isCustomAccent, paintedFunMode, pickableFunModes, previewBasicsAccent, savedBasicsAccent,
  savedCustomAccent, savedFunMode, setBasicsAccent,
} from './fun-modes.js';
import { fileManagerName, showInFileManagerLabel } from './platform.js';
import { themeListed, themeName } from './theme-preview.js';

const paletteIcons = {
  ...SETTINGS_SEARCH_ICON_MAP,
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m20 20-4.5-4.5"/>',
  filter: '<path d="M3 6h18M6 12h12M10 18h4"/>',
  compose: '<path d="M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M10 14l1-4 8-8 3 3-8 8-4 1Z"/>',
  queue: '<path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1"/>',
  clear: '<path d="M4 5h16M4 12h7M4 19h5M15 13l6 6m0-6-6 6"/>',
  run: '<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z"/><path d="M8 9h8M8 13h5"/>',
  'new-window': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M12 12v5m-2.5-2.5h5"/>',
  watch: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  rename: '<path d="m4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4"/>',
  settle: '<path d="M3 4h18v4H3zM5 8v12h14V8m-9 4h4"/>',
  'group-runs': '<path d="m2 7 10-5 10 5-10 5-10-5Zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
  pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>',
  'pause-until-idle': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  resume: '<path d="m6 4 14 8-14 8Z"/>',
  link: '<path d="m10 14 4-4m-6 1-3 3a4 4 0 0 0 5 6l4-4m2-3 3-3a4 4 0 0 0-5-6l-4 4"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/>',
  cancel: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>',
  delete: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  terminal: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 9 3 3-3 3m6 0h5"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
};

// The query flag on a URL Orc.app hands to the browser: that tab keeps the
// page instead of handing it back to the app (the handoff below).
const STAY_IN_BROWSER_PARAM = 'stay';

// Orc.app's bridge that opens a URL in the person's browser. A plain browser
// tab has none, and needs none: it is already in the browser. The command is
// for Orc's owner only (the server sets the flag while gh is signed in as them).
const appBrowserBridge = () => window.webkit?.messageHandlers?.orcQa || null;
const offersOpenPageInBrowser = () => window.ORC_SHOW_OPEN_PAGE_IN_BROWSER === true && Boolean(appBrowserBridge());

function openCurrentPageInBrowser() {
  const url = new URL(location.href);
  url.searchParams.set(STAY_IN_BROWSER_PARAM, '1');
  appBrowserBridge()?.postMessage({ action: 'open-external', url: url.href });
}

// ---- command palette (Cmd/Ctrl+K) ----
// Tiers: 'root' (commands) -> searchable sub-tiers, including Search runs.
// <orc-combobox> owns the input, the listbox, filtering display and the
// aria-activedescendant navigation; this module keeps the tier model, the
// option data and what each row does. Option ids point back into the flat list
// of rows, even when a refresh inserts another command.
export function installCommandPalette({ loadSwitchProjects, showPaletteSearch, resultsReady }) {
  const dialog = $('cmdk'), combo = $('cmdk-combobox'), crumb = $('cmdk-crumb');
  const preview = $('cmdk-preview');
  let tier = 'root';
  const detailedTier = () => tier === 'root' || tier === 'runs' || paneTier();
  // These load what they preview beside the list, so a narrow screen skips it.
  const paneTier = () => tier === 'switch-project' || tier === 'favourite';
  // Never back past the tier the caller opened, e.g. a direct project switcher.
  let floorTier = 'root';
  const parents = [];
  let query = '';
  let insideLimit = 0;
  let rows = [];
  // A row with an `optionKey` keeps its option id when rows arrive around it, so a
  // late group (Search runs' content matches) leaves the selection where it was.
  const optionIdOf = (row, index) => (row.optionKey ? `key:${row.optionKey}` : String(index));
  const rowsById = new Map();
  const rowByOptionId = id => rowsById.get(String(id));
  let openGeneration = 0;

  // Only Orc's source checkout carries the installer, and only this Mac can open it.
  let installerAvailable = false;
  // The checkout's private plugins, which an exported installer can carry and
  // which zip one at a time on this Mac even without the installer.
  let installerPrivatePlugins = [];
  // The public themes an exported installer can start on, Swamp first.
  let installerThemes = [];
  async function loadInstallerAvailability() {
    try {
      const res = await fetch('/api/installer', { cache: 'no-store' });
      const body = res.ok ? await res.json() : {};
      installerAvailable = body.available === true;
      installerPrivatePlugins = Array.isArray(body.privatePlugins) ? body.privatePlugins : [];
      installerThemes = Array.isArray(body.themes) ? body.themes : [];
    } catch {
      installerAvailable = false;
      installerPrivatePlugins = [];
      installerThemes = [];
    }
  }
  // "A", "A and B", "A, B and C": the plugins a built installer carries.
  const pluginNames = plugins => {
    const names = plugins.map(item => item.name);
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');
  };
  // An export (from the Export installer dialog) shows its zip in Finder; any
  // other build opens. theme is the one a new install starts on, null for Swamp.
  async function openInstaller(preview, { plugins = [], theme = null, export: exporting = false } = {}) {
    exporting = exporting && !preview;
    const name = preview ? 'installer preview' : 'installer';
    const carries = [theme && `Starts on ${theme.name}`, plugins.length && `With ${pluginNames(plugins)}`].filter(Boolean);
    const pending = toast(`Building the ${name}…`, {
      tone: 'loading',
      description: [...carries, exporting ? `${fileManagerName()} shows the zip when it finishes` : 'It opens when the build finishes'].join(' · '),
    });
    const request = { preview };
    if (exporting) request.export = true;
    if (theme) request.theme = theme.id;
    if (plugins.length) request.private = plugins.map(item => item.id);
    try {
      const res = await fetch('/api/installer/open', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        pending.update({ title: `The ${name} did not ${exporting ? 'build' : 'open'}`, tone: 'error', description: body.error });
        return;
      }
      if (exporting) {
        pending.update({ title: 'Installer exported', tone: 'success', description: body.zip || '' });
        return;
      }
      pending.update({
        title: preview ? 'Installer preview opened' : 'Installer opened', tone: 'success',
        description: preview ? 'Click through it freely: it changes nothing on this computer' : '',
      });
    } catch {
      pending.update({ title: `The ${name} did not open`, tone: 'error', description: 'Orc is not answering' });
    }
  }
  // The demo is offered only from Orc's source checkout, on this Mac, to its owner.
  let demo = { available: false, running: false };
  // Whether the MCP server can mint an owner code from this browser:
  // 'on' when it runs over Orc Connect or the local network, 'off' when
  // neither runs or the plugin is off, 'host-only' on a paired remote browser, and null
  // before /api/mcp-server answers.
  let privateOrigin = null;
  async function loadPrivateOrigin() {
    privateOrigin = null;
    if (window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW) return;
    try {
      const response = await fetch('/api/connect', { cache: 'no-store' });
      if (!response.ok) return;
      const status = await response.json();
      if (status.online && status.remote && status.phoneUrl) privateOrigin = new URL(status.phoneUrl).origin;
    } catch {}
  }
  let mcpAccess = null;
  async function loadMcpAccess() {
    try {
      const res = await fetch('/api/mcp-server', { cache: 'no-store' });
      if (res.status === 404) { mcpAccess = 'off'; return; }
      if (!res.ok) { mcpAccess = null; return; }
      const status = await res.json();
      if (status?.eligible === false) { mcpAccess = 'host-only'; return; }
      const running = Boolean(status?.connect?.running || status?.lan?.running);
      mcpAccess = running ? 'on' : 'off';
    } catch {
      mcpAccess = null;
    }
  }
  async function loadDemoAvailability() {
    let answer = null;
    try {
      const res = await fetch('/api/demo', { cache: 'no-store' });
      if (res.ok) answer = await res.json();
    } catch {
      // No answer reads as no demo.
    }
    demo = { available: answer?.available === true, running: answer?.running === true };
  }
  async function demoCommand(stop) {
    const pending = toast(stop ? 'Stopping the demo…' : demo.running ? 'Opening the demo…' : 'Starting the demo…', {
      tone: 'loading', description: stop || demo.running ? '' : 'It opens in your browser in about half a minute',
    });
    const failed = stop ? 'The demo did not stop' : 'The demo did not open';
    try {
      const res = await fetch(stop ? '/api/demo/stop' : '/api/demo/open', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        pending.update({ title: failed, tone: 'error', description: body.error });
        return;
      }
      pending.update(stop
        ? { title: 'Demo stopped', tone: 'success', description: 'Its data is deleted' }
        : { title: 'Demo opened', tone: 'success', description: 'Made-up data. Nothing in it is saved' });
    } catch {
      pending.update({ title: failed, tone: 'error', description: 'Orc is not answering' });
    }
  }
  async function downloadDemo() {
    const pending = toast('Zipping the demo…', { tone: 'loading', description: 'A copy that runs on another Mac' });
    try {
      const res = await fetch('/api/demo/download', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        pending.update({ title: 'The demo did not download', tone: 'error', description: body.error });
        return;
      }
      pending.update({
        title: `Saved ${body.name}`, tone: 'success', description: [formatBytes(body.size), 'Downloads'].filter(Boolean).join(' · '),
        actions: [{ label: showInFileManagerLabel(), onClick: () => revealInFinder(body.path) }],
      });
    } catch {
      pending.update({ title: 'The demo did not download', tone: 'error', description: 'Orc is not answering' });
    }
  }
  function demoRows() {
    const open = {
      label: 'Open demo', searchOnly: true, sub: demo.running ? 'Running · open it again' : 'Orc over a made-up Orc Park · nothing is saved',
      action: () => { closePalette(); demoCommand(false); },
    };
    const download = {
      label: 'Download demo', searchOnly: true, sub: 'Zip a copy that runs on another Mac into Downloads',
      action: () => { closePalette(); downloadDemo(); },
    };
    return demo.running
      ? [open, { label: 'Stop demo', searchOnly: true, sub: 'Stop it and delete its data', action: () => { closePalette(); demoCommand(true); } }, download]
      : [open, download];
  }
  function installerRow() {
    return {
      label: 'Open installer', searchOnly: true, sub: 'Build and open the Mac installer · right-click to preview it',
      action: () => { closePalette(); openInstaller(false); },
      menu: [{
        label: 'Open without making changes', sub: 'A preview to click through to the end',
        track: 'Open installer preview', action: () => { closePalette(); openInstaller(true); },
      }],
    };
  }
  // One dialog for the theme a new install starts on and every private plugin,
  // so one zip can carry several. Swamp with nothing ticked exports the usual
  // installer; Escape cancels.
  function chooseInstallerExport(preview) {
    const chooser = document.createElement('orc-dialog');
    chooser.id = 'installer-export-dialog';
    chooser.setAttribute('heading', preview ? 'Preview installer' : 'Export installer');
    const hint = document.createElement('p');
    hint.className = 'settings-hint';
    hint.slot = 'description';
    const tick = installerPrivatePlugins.length ? ' and tick any plugins it sets up' : '';
    hint.textContent = preview ? `Pick a theme to start on${tick}. Nothing on this computer changes.`
      : `Pick a theme to start on${tick}. ${fileManagerName()} shows the zip when it finishes.`;
    const body = document.createElement('div');
    body.style.cssText = 'display: flex; flex-direction: column; gap: 18px;';
    const themeField = document.createElement('div');
    themeField.style.cssText = 'display: flex; flex-direction: column; gap: 6px;';
    const themes = installerThemes.length ? installerThemes : [{ id: 'swamp', name: 'Swamp' }];
    const picker = document.createElement('orc-select');
    picker.id = 'installer-export-theme';
    picker.setAttribute('label', 'Default theme');
    picker.setAttribute('aria-describedby', 'installer-export-theme-hint');
    picker.innerHTML = themes.map(item => `<option value="${esc(item.id)}"${item.id === 'swamp' ? ' selected' : ''}>${esc(item.name)}</option>`).join('');
    const themeHint = document.createElement('p');
    themeHint.id = 'installer-export-theme-hint';
    themeHint.className = 'settings-hint';
    themeHint.style.margin = '0';
    themeHint.textContent = 'Already picked when they install. Leave it on Swamp for the usual installer.';
    themeField.append(picker, themeHint);
    body.append(themeField);
    const list = document.createElement('div');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Private plugins');
    list.style.cssText = 'display: flex; flex-direction: column; gap: 10px;';
    const boxes = installerPrivatePlugins.map(item => {
      const box = document.createElement('orc-checkbox');
      box.setAttribute('label', item.name);
      list.append(box);
      return { box, item };
    });
    if (boxes.length) {
      const group = document.createElement('div');
      group.style.cssText = 'display: flex; flex-direction: column; gap: 10px;';
      // Matches the Default theme select's own label.
      const heading = document.createElement('div');
      heading.style.cssText = 'font-size: 13px; font-weight: 600; color: var(--heading);';
      heading.textContent = 'Private plugins';
      group.append(heading, list);
      body.append(group);
    }
    const footer = document.createElement('div');
    footer.slot = 'footer';
    footer.style.cssText = 'display: flex; flex-wrap: wrap; gap: 10px; justify-content: flex-end;';
    const cancel = document.createElement('orc-button');
    cancel.setAttribute('variant', 'ghost');
    cancel.setAttribute('size', 'compact');
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => chooser.close());
    const build = document.createElement('orc-button');
    build.setAttribute('variant', 'primary');
    build.setAttribute('size', 'compact');
    build.textContent = preview ? 'Open preview' : 'Export installer';
    build.addEventListener('click', submit);
    footer.append(cancel, build);
    chooser.append(hint, body, footer);
    function submit() {
      const plugins = boxes.filter(({ box }) => box.checked).map(({ item }) => item);
      const picked = themes.find(item => item.id === picker.value);
      chooser.close();
      openInstaller(preview, { plugins, theme: picked && picked.id !== 'swamp' ? picked : null, export: !preview });
    }
    // A focused button, the dialog's own close button included, presses itself
    // on Enter, and the theme picker keeps Enter for choosing; anywhere else,
    // Enter builds.
    const OWNS_ENTER = ['button', 'orc-button', 'select', 'orc-select'];
    chooser.addEventListener('keydown', event => {
      const path = event.composedPath?.() || [event.target];
      if (event.key !== 'Enter' || event.defaultPrevented || path.some(node => OWNS_ENTER.includes(node?.localName))) return;
      event.preventDefault();
      submit();
    });
    chooser.addEventListener('close', () => chooser.remove(), { once: true });
    document.body.append(chooser);
    chooser.show();
    picker.focus();
    return chooser;
  }
  function exportInstallerRow() {
    return {
      label: 'Export installer…', track: 'Export installer', searchOnly: true,
      keywords: ['Export installer', 'Default theme', 'Private plugin', ...installerPrivatePlugins.map(item => item.name)],
      sub: installerPrivatePlugins.length ? 'Pick its theme and private plugins for one zip to send · right-click to preview'
        : 'Pick the theme it starts on for one zip to send · right-click to preview',
      action: () => { closePalette(); chooseInstallerExport(false); },
      menu: [{
        label: 'Open without making changes', sub: 'A preview to click through to the end',
        track: 'Open installer preview', action: () => { closePalette(); chooseInstallerExport(true); },
      }],
    };
  }

  async function muteSoundCommand(mute) {
    try {
      await saveSoundsEnabled(!mute);
      toast(mute ? 'Sound muted' : 'Sound on', { tone: 'success' });
    } catch (error) {
      toast(mute ? 'Could not mute sound' : 'Could not turn sound on', { tone: 'error', description: error.message });
    }
  }

  async function choosePowerMode(mode) {
    if (mode.value === 'low') {
      openQueueModeModal();
      return;
    }
    try {
      const res = await fetch('/api/power-mode', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: mode.value }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast('Could not change the run mode', { tone: 'error', description: body.error });
        return;
      }
      setPowerMode(body.mode);
      syncSettingsPowerMode(body);
      announce(`${RUN_MODE_LABEL}: ${mode.label}`);
      refresh({ force: true });
    } catch {
      toast('Could not change the run mode', { tone: 'error', description: 'Orc is not answering' });
    }
  }

  let switchComputer = 'all';
  let checkoutPicker = null;
  let projectSelectionMoved = false;
  let switchResultsKey = '';
  let computersBar = null;
  let computersKey = '';
  let scroller;
  function revealSelection() {
    const row = combo.activeOption;
    // When a wrapped path fills more than a screen, show its name first.
    if (row) row.scrollIntoView({ block: row.offsetHeight > scroller.clientHeight ? 'start' : 'nearest' });
  }
  function selectComputer(value) {
    if (switchComputer === value) return;
    switchComputer = value;
    render(true);
  }
  function installPaletteChrome() {
    const root = combo.shadowRoot;
    if (!root || root.querySelector('[data-orc-palette-chrome]')) return;
    const style = document.createElement('style');
    style.dataset.orcPaletteChrome = '';
    style.textContent = `
      .computers {
        display: flex;
        flex-wrap: wrap;
        flex: 0 0 auto;
        gap: 2px;
        padding: 8px 6px 2px;
      }
      .computers[hidden] { display: none; }
      .computers button {
        padding: 5px 10px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        font: inherit;
        font-size: 13px;
        line-height: 1.5;
        color: var(--muted-strong);
        cursor: var(--orc-cursor-pointer, pointer);
        overflow-wrap: anywhere;
      }
      .computers button:hover { color: var(--heading); }
      .computers button[aria-checked="true"] {
        color: var(--accent-text);
        font-weight: 600;
        background: color-mix(in srgb, var(--accent) 16%, transparent);
      }
      .computers button:focus-visible {
        outline: 2px solid var(--focus);
        outline-offset: -2px;
      }
      @media (max-width: 440px) {
        .computers button { padding-inline: 8px; }
      }
      @media (pointer: coarse) {
        .computers button { min-height: 44px; padding-block: 12px; }
      }
      .palette-choices {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        min-block-size: 0;
      }
      .palette-body {
        display: flex;
        flex: 1 1 auto;
        block-size: var(--cmdk-body-height);
        min-block-size: 0;
        overflow: hidden;
      }
      :host([loading]) .palette-body { display: none; }
      .results, .palette-choices { scroll-padding-block: 6px; }
      .results {
        flex: 1 1 auto;
        min-block-size: 0;
        max-block-size: none;
        padding: 10px 8px 12px;
        border: 0;
        border-radius: 0;
        background: transparent;
      }
      .group + .group {
        margin-block-start: 10px;
        border-block-start: 0;
      }
      .group-label:empty { display: none; }
      .group-label {
        padding: 2px 10px 6px;
        font-size: 10.5px;
        font-weight: 650;
        letter-spacing: .09em;
        color: var(--muted-strong);
      }
      /* Keep the short pickers steady when a preview changes the page font. */
      .option {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        box-sizing: border-box;
        block-size: 36px;
        padding: 6px 10px;
        border: 1px solid transparent;
        border-radius: 8px;
        font-size: 13px;
        overflow-wrap: normal;
      }
      .group-label:not(:empty) + .option { scroll-margin-block-start: 27px; }
      .option[aria-selected="true"] {
        background: color-mix(in srgb, var(--accent) 12%, transparent);
        border-color: color-mix(in srgb, var(--accent) 45%, transparent);
        box-shadow: none;
      }
      .option[aria-disabled="true"] {
        cursor: default;
        opacity: 1;
      }
      .option-label {
        flex-shrink: 0;
        max-inline-size: 70%;
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: inherit;
        font-weight: 500;
        line-height: 18px;
      }
      .option-description {
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 12px;
        line-height: 18px;
      }
      .option[aria-disabled="true"] .option-description {
        font-style: italic;
      }
      /* Lay out the label and description the combobox already owns. */
      :host([detailed]) .option {
        display: grid;
        grid-template-columns: 26px minmax(0, 1fr) auto;
        grid-template-rows: auto auto;
        align-content: center;
        gap: 0 10px;
        block-size: auto;
        min-block-size: 46px;
        padding: 4px 10px 4px 12px;
      }
      :host([detailed]) .option + .option { margin-block-start: 2px; }
      :host([detailed]) .option-label {
        grid-area: 1 / 2;
        max-inline-size: none;
        font-weight: 600;
        line-height: 17px;
      }
      :host([detailed]) .option-label:last-child { grid-row: 1 / -1; }
      :host([detailed]) .option:not([aria-disabled="true"]) .option-label { color: var(--heading); }
      :host([detailed]) .option-description {
        grid-area: 2 / 2;
        color: var(--muted-strong);
        font-size: 11.5px;
        line-height: 16px;
      }
      /* Add favourite: the run's title on the left, its picture on the right. */
      :host([favourites]) .option { grid-template-columns: minmax(0, 1fr) 80px; padding-block: 5px; }
      :host([favourites]) .option-label {
        grid-area: 1 / 1; align-self: end;
        display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
        white-space: normal; overflow-wrap: anywhere;
      }
      :host([favourites]) .option-description { grid-area: 2 / 1; align-self: start; }
      :host([favourites]) .option[aria-selected="true"]::after { display: none; }
      :host([favourites]) .option:not(:has(.run-picture)) { grid-template-columns: minmax(0, 1fr); }
      .run-picture {
        grid-area: 1 / 2 / -1; position: relative; overflow: hidden;
        inline-size: 80px; aspect-ratio: 16 / 10; border-radius: 6px; background: var(--chip);
      }
      .run-picture > * { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; object-fit: cover; }
      .settings-search-hit-icon {
        grid-area: 1 / 1 / -1;
        display: grid;
        place-items: center;
        box-sizing: border-box;
        width: 26px; height: 26px;
        border-radius: 6px;
        border: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
        background: color-mix(in srgb, var(--bg) 60%, var(--panel));
        color: var(--muted-strong);
      }
      .settings-search-hit-icon svg { width: 14px; height: 14px; }
      .settings-search-hit-icon img { width: 20px; height: 20px; }
      .settings-search-hit-icon img.project-icon { width: 16px; height: 16px; object-fit: contain; border-radius: 3px; }
      .project-monogram { font: 700 10px/1 var(--orc-font-mono); letter-spacing: -.04em; }
      [aria-selected="true"] .settings-search-hit-icon {
        background: color-mix(in srgb, var(--accent) 16%, transparent);
        border-color: color-mix(in srgb, var(--accent) 50%, transparent);
        color: var(--accent);
      }
      mark {
        background: color-mix(in srgb, var(--green) 22%, transparent);
        color: var(--green-text);
        border-radius: 2px;
        font-weight: 700;
      }
      /* The key is a hint, not part of the option's accessible name. */
      .option.keyed::after, :host([detailed]) .option[aria-selected="true"]::after,
      :host([switch-project]) .option::after {
        grid-area: 1 / 3 / -1;
        content: var(--cmdk-key, "↵") / "";
        font: 500 11px/16px var(--orc-font-mono);
        color: var(--muted-strong);
        background: var(--chip);
        border: 1px solid var(--border);
        border-radius: 4px;
        padding: 1px 5px;
        white-space: nowrap;
      }
      /* Keep long project paths wrapped the same way as the highlight moves. */
      :host([switch-project]) .option:not([aria-selected="true"])::after { visibility: hidden; }
      :host([detailed]) .option[aria-selected="true"]::after {
        background: color-mix(in srgb, var(--accent) 14%, transparent);
        border-color: color-mix(in srgb, var(--accent) 35%, transparent);
        color: var(--accent-text);
      }
      :host([basics-accent]) .option { justify-content: flex-start; }
      :host([basics-accent]) .option-description { margin-inline-start: auto; }
      .option.swatch::before {
        content: ""; flex: 0 0 12px; block-size: 12px;
        border-radius: 50%; background: var(--cmdk-swatch);
      }
      .option.chevron .option-description {
        display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; max-inline-size: 55%;
      }
      .option.chevron .option-description::after {
        content: ""; flex: none; width: 5px; height: 5px; margin-inline-end: 2px;
        border-inline-end: 1.5px solid currentColor; border-block-start: 1.5px solid currentColor;
        transform: rotate(45deg);
      }
      :host([switch-project]) .option[aria-disabled="true"] {
        color: var(--muted-strong);
      }
      :host([switch-project]) .option[aria-disabled="true"] .option-description {
        font-style: normal;
      }
      /* Project actions must keep the destination visible. */
      :host([checkout]) .option {
        block-size: auto;
        min-block-size: 30px;
        flex-wrap: wrap;
        gap: 2px 12px;
        padding: 5px 9px;
        font-size: 13px;
      }
      :host([switch-project]) :is(.option-label, .option-description), :host([checkout]) .option > span {
        max-inline-size: 100%;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      :host([checkout]) .option > span { line-height: 20px; }
      :host([checkout]) .group-label { display: none; }
      :host([checkout]) .option-label { font: 400 12.5px/20px var(--orc-font-mono); }
      :host([checkout]) label {
        padding: 14px var(--cmdk-inset);
        border-block-end: 1px solid var(--border);
        font-size: 15px;
        font-weight: 400;
        overflow-wrap: anywhere;
      }
      /* Keep the combobox's focused, read-only input for arrow keys and
         aria-activedescendant. Its label names the repo instead of a query. */
      :host([checkout]) .palette-field {
        position: absolute;
        inline-size: 1px;
        block-size: 1px;
        min-height: 0;
        padding: 0;
        clip-path: inset(50%);
      }
      :host([checkout]) .palette-field:focus-within ~ .palette-choices .option[aria-selected="true"] {
        outline: 2px solid var(--focus);
        outline-offset: -2px;
      }
      @media (max-width: 720px), (pointer: coarse) {
        .option, :host([checkout]) .option, .computers button { min-block-size: 44px; }
      }
      @media (max-width: 720px), (max-height: 500px) and (pointer: coarse) {
        .scroll-together { overflow-y: auto; overscroll-behavior: contain; }
        .scroll-together .palette-body { flex: none; overflow: visible; }
        :host([detailed]) .option-label, :host([detailed]) .option-description {
          white-space: normal; overflow-wrap: anywhere;
        }
        :host([detailed]) .option::after, :host([detailed]) .option[aria-selected="true"]::after { display: none; }
      }
      @media (max-width: 500px) {
        :host([checkout]) .option-description {
          flex-basis: 100%;
        }
      }
      .status {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
        border: 0;
      }
      .results[hidden] + .status {
        position: static;
        align-self: center;
        flex: 1 1 auto;
        width: auto;
        height: auto;
        margin: 0;
        padding: 14px 9px;
        overflow: visible;
        clip-path: none;
        white-space: normal;
        text-align: center;
      }
    `;
    root.append(style);
    const resultsEl = root.querySelector('.results');
    if (resultsEl?.parentNode) {
      computersBar = document.createElement('div');
      computersBar.className = 'computers';
      computersBar.setAttribute('role', 'radiogroup');
      computersBar.setAttribute('aria-label', 'Show projects on');
      computersBar.hidden = true;
      computersBar.addEventListener('click', event => {
        const button = event.target.closest('button[role="radio"]');
        if (button) selectComputer(button.dataset.computer);
      });
      computersBar.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        const buttons = [...computersBar.querySelectorAll('button[role="radio"]')];
        const index = buttons.indexOf(event.target);
        if (index < 0 || !buttons.length) return;
        event.preventDefault();
        let next = index;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % buttons.length;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = buttons.length - 1;
        selectComputer(buttons[next].dataset.computer);
        buttons[next].focus();
      });
      const choices = document.createElement('div');
      choices.className = 'palette-choices';
      const body = document.createElement('div');
      body.className = 'palette-body';
      const slot = document.createElement('slot');
      slot.name = 'preview';
      resultsEl.before(choices);
      choices.append(computersBar, body);
      body.append(resultsEl, combo.status, slot);

      // The combobox treats a swipe as hover and cancels pointerdown to
      // keep focus. WebKit then drops the tap's click. Keep the touch
      // gesture native and prevent only the mouse focus change instead.
      for (const type of ['pointermove', 'pointerdown']) {
        resultsEl.addEventListener(type, event => {
          if (event.pointerType === 'touch') event.stopPropagation();
        }, true);
      }
      resultsEl.addEventListener('mousedown', event => {
        if (event.target.closest('.option')) event.preventDefault();
      });

      // Keep the computer filters pinned unless the keyboard would leave
      // less than two touch targets for results. Then scroll both together.
      scroller = resultsEl;
      const resize = new ResizeObserver(() => {
        if (!dialog.open) return;
        const together = narrow?.matches && !computersBar.hidden && choices.clientHeight - computersBar.offsetHeight < 88;
        choices.classList.toggle('scroll-together', together);
        scroller = together ? choices : resultsEl;
        if (root.activeElement === combo.input) revealSelection();
      });
      resize.observe(choices);
      resize.observe(computersBar);
    }
  }
  installPaletteChrome();

  const runName = r => r.id.replace(/-\d{8}-\d{4,6}$/, '');
  const runLabel = r => (r.meta || {}).title || (r.meta || {}).sourceRef || runName(r);

  // The folder name is the row's tooltip, and a query still matches it.
  function runRow(r, { project = false, q = '' } = {}) {
    return {
      optionKey: `run:${r.id}`, run: r, glyph: 'run', label: runLabel(r), track: 'Open run',
      sub: [earlierTitleText(r, q), runSummary(r, { project })].filter(Boolean).join(' · '), title: r.id,
      action: () => {
        closePalette();
        // A paired plan redirects before it paints a heading. Send the one-shot
        // focus request to the build, or keep the current tab if already there.
        const id = (groupedPlanBuild(r) || r).id;
        if (currentRun()?.id === id) return $('title').focus();
        setFocusRunDestination(true);
        location.hash = encodeURIComponent(id);
      },
      menu: [{ label: 'Watch', track: 'Watch run', action: () => { closePalette(); runAction(r.id, 'watch'); } }],
    };
  }

  // ---- current-run tier: commands scoped to whatever run the hash names ----
  function currentRun() {
    const id = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
    return id ? runs.find(r => r.id === id) : null;
  }
  function statusRows(run) {
    const meta = run.meta || {};
    return STATUS_VALUES.map(s => ({
      label: s.charAt(0).toUpperCase() + s.slice(1),
      active: meta.status === s,
      action: () => {
        closePalette();
        patchRun(run.id, { status: s }).then(ok => { if (ok) { applyStatusPatch(meta, s); reflectRunChange(run.id); } });
      },
    }));
  }
  // Link type is chosen one tier before the target run, then carried across
  // the tier transition here — currentRun() (the run being linked from) stays
  // derivable from location.hash the whole time, no separate state needed for it.
  let linkFlowType = null;
  function linkTypeRows() {
    return [
      ...Object.entries(LINK_TYPE_LABELS).map(([type, label]) => ({
        label,
        action: () => { linkFlowType = type; resetTier('link-target'); },
      })),
      // A ticket is not a run-to-run link — it is the other direction, several
      // runs reporting to one ticket — so it leads to its own tier rather than
      // the run picker, and never touches meta.links.
      { label: 'Ticket', sub: 'Put this run on a ticket',
        action: () => { loadTicketTier(); resetTier('link-ticket'); } },
    ];
  }
  // Tickets are not part of the polled run payload, so the ticket tier fetches
  // them when it opens. `null` means still loading: an empty list would read as
  // "no tickets", which is a different thing to say.
  let ticketList = null;
  let ticketListError = '';
  async function loadTicketTier() {
    ticketList = null;
    ticketListError = '';
    const generation = openGeneration;
    try {
      const response = await fetch('/api/tickets');
      if (!response.ok) throw new Error('tickets unavailable');
      const data = await response.json();
      ticketList = Array.isArray(data.tickets) ? data.tickets : [];
    } catch (error) {
      ticketList = [];
      ticketListError = 'Tickets could not be loaded.';
    }
    if (!dialog.open || generation !== openGeneration || tier !== 'link-ticket') return;
    render(true);
  }
  function ticketTierRows(run) {
    // Creating leads: on a fresh install it is the only thing this tier can do,
    // and it is what a run that has outgrown itself needs most.
    const create = { label: 'New ticket from this run…', sub: 'Titled after this run',
      action: () => submitNewTicket(run) };
    if (ticketList === null) return [create, { label: 'Loading tickets…', disabled: true }];
    if (ticketListError) return [create, { label: ticketListError, disabled: true }];
    if (!ticketList.length) return [create, { label: 'No tickets yet', disabled: true }];
    return [create, ...ticketList.map(ticket => {
      const linked = (ticket.runIds || []).includes(run.id);
      const status = TICKET_STATUS_LABELS[ticket.status] || ticket.status;
      // The identifier is the name to search for; what the ticket is about is
      // the line under it, which is where the status went too.
      return {
        label: String(ticket.id || '').toUpperCase(),
        track: 'Link to ticket',
        sub: [linked ? 'Already on this ticket' : status, ticket.excerpt]
          .filter(Boolean).join(' · '),
        disabled: linked,
        action: linked ? undefined : () => submitTicketLink(run, ticket),
      };
    })];
  }
  async function postTicketAction(path, body) {
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return { ok: false, error: data.error || 'Orc could not save it. Try again.' };
      return { ok: true, ticket: data };
    } catch (error) {
      return { ok: false, error: 'Orc is not answering. Try again in a moment.' };
    }
  }
  async function submitTicketLink(run, ticket) {
    closePalette();
    const result = await postTicketAction('/api/tickets/' + encodeURIComponent(ticket.id),
      { runId: run.id });
    if (!result.ok) return toast('Not linked', { tone: 'error', kind: 'prose', description: result.error });
    toast(`Linked to ${String(ticket.id || '').toUpperCase()}`, { tone: 'success' });
    reflectRunChange(run.id);
  }
  // Body and the run link in one request — the create endpoint runs the same
  // field validation an update does. A ticket is only its text, so it takes no
  // project from the run.
  async function submitNewTicket(run) {
    closePalette();
    // The run's own label is what the ticket is about; the identifier it gets
    // is the server's to hand out.
    const result = await postTicketAction('/api/tickets', { body: runLabel(run), runId: run.id });
    if (!result.ok) return toast('Ticket not created', { tone: 'error', kind: 'prose', description: result.error });
    announce('Ticket created and linked. Its note is on project home.');
    reflectRunChange(run.id);
    location.hash = 'tickets/' + encodeURIComponent(result.ticket.id);
  }
  function linkTargetRow(run, target) {
    return { label: runLabel(target), track: 'Link to run', sub: runSummary(target), title: target.id, action: () => submitRunLink(run.id, linkFlowType, target.id) };
  }
  async function submitRunLink(runId, type, targetRunId) {
    closePalette();
    const result = await postLinkAction(runId, { op: 'add', type, targetRunId });
    if (!result.ok) return showToast(result.error);
    if (result.settled) rememberSettle(runId);
    toast('Link added', { tone: 'success', kind: 'prose', description: result.settled ? 'The superseded run is settled.' : '' });
    try { await refresh({ force: true }); } catch {}
    reflectRunChange(runId);
  }
  function linkRunRow(run) {
    return { label: 'Link run…', glyph: 'link', hint: 'Connect this run to another run or ticket', action: () => resetTier('link-type') };
  }
  function forkRunRow(run) {
    return { label: 'Fork run…', glyph: 'branch', hint: 'Start a new run from this one', action: () => { closePalette(); forkIntoComposer(run.id); } };
  }
  const ARTIFACT_TAB_KEYS = ['plan.html', 'pr-body.md', 'recap/recap.html', 'present/present.html'];
  // Clipboard rows share one shape: copy the value and say so, or render
  // disabled-with-reason while the run has no value yet (pre-plan runs have
  // no branch; imported runs may lack a recorded path).
  function copyRow(label, value, missingSub) {
    if (!value) return { label, glyph: 'copy', disabled: true, sub: missingSub };
    return {
      label, glyph: 'copy',
      action: () => {
        closePalette();
        copyWithToast(value, `Copied ${label.slice(5)}`);
      },
    };
  }
  let promptGeneration = 0;
  function viewPromptRow(run) {
    return {
      label: 'View prompt', glyph: 'instructions',
      action: async () => {
        closePalette();
        const generation = ++promptGeneration;
        const promptDialog = $('view-prompt-dialog');
        const content = $('view-prompt-content');
        $('view-prompt-run').textContent = runLabel(run);
        content.textContent = 'Loading prompt…';
        promptDialog.show();
        try {
          const response = await fetch(fileUrl(run.id, 'inputs/start-prompt.txt'), { cache: 'no-store' });
          if (response.status === 404) {
            if (generation === promptGeneration) content.textContent = 'No original prompt was saved for this run.';
            return;
          }
          if (!response.ok) throw new Error('prompt unavailable');
          const prompt = await response.text();
          if (generation === promptGeneration) content.textContent = prompt || 'No original prompt was saved for this run.';
        } catch {
          if (generation === promptGeneration) content.textContent = 'Could not load the prompt. Close this dialog and try View prompt again.';
        }
      },
    };
  }
  function copyPromptRow(run) {
    return {
      label: 'Copy prompt', glyph: 'copy',
      action: async () => {
        closePalette();
        try {
          const response = await fetch(fileUrl(run.id, 'inputs/start-prompt.txt'), { cache: 'no-store' });
          if (response.status === 404) return showToast('No original prompt was saved for this run.');
          if (!response.ok) throw new Error('prompt unavailable');
          await copyWithToast(await response.text(), 'Copied prompt', '');
        } catch {
          showToast('Could not load the prompt. Try again.');
        }
      },
    };
  }
  let ownerCodeGeneration = 0;
  let ownerCode = '';
  function ownerCodeShown(generation) {
    return dialog.open && tier === 'owner-code' && generation === ownerCodeGeneration;
  }
  async function showOwnerCode() {
    const generation = ++ownerCodeGeneration;
    ownerCode = '';
    resetTier('owner-code');
    $('cmdk-owner-code').textContent = '';
    $('cmdk-owner-status').textContent = 'Creating owner code…';
    $('cmdk-owner-copy').disabled = true;
    $('cmdk-owner-copy').textContent = 'Copy code';
    try {
      const response = await fetch('/api/mcp-server/owner-code', { method: 'POST' });
      let data = {};
      try { data = await response.json(); } catch {}
      if (!ownerCodeShown(generation)) return;
      if (response.status === 404) {
        $('cmdk-owner-status').textContent = 'Turn on the MCP server plugin to create an owner code.';
        return;
      }
      if (response.status === 403) {
        $('cmdk-owner-status').textContent = 'Owner codes can only be created in Orc on the computer running Orc.';
        return;
      }
      if (!response.ok) {
        $('cmdk-owner-status').textContent = data.error || 'Could not create an owner code. Go back and try again.';
        return;
      }
      const code = typeof data.code === 'string' ? data.code.trim() : '';
      if (!code) throw new Error('code unavailable');
      ownerCode = code;
      $('cmdk-owner-code').textContent = code;
      $('cmdk-owner-status').textContent = 'Use once within five minutes to approve MCP access.';
      $('cmdk-owner-copy').disabled = false;
      $('cmdk-owner-copy').focus();
    } catch {
      if (ownerCodeShown(generation)) {
        $('cmdk-owner-status').textContent = 'Could not create an owner code. Go back and try again.';
      }
    }
  }
  $('cmdk-owner-back').addEventListener('click', () => pop());
  $('cmdk-owner-copy').addEventListener('click', async () => {
    const generation = ownerCodeGeneration;
    try {
      await navigator.clipboard.writeText(ownerCode);
      if (!ownerCodeShown(generation)) return;
      $('cmdk-owner-copy').textContent = 'Copied';
      $('cmdk-owner-status').textContent = 'Owner code copied.';
    } catch {
      if (ownerCodeShown(generation)) {
        $('cmdk-owner-status').textContent = 'Copy failed. Select the code above to copy it manually.';
      }
    }
  });
  const SESSION_ID_LABELS = {
    claude: 'Copy Claude session id',
    codex: 'Copy Codex thread id',
  };
  // The Ship bar's own buttons, read from the Chat's Ship frame, so a row does
  // exactly what pressing its button does. Off the Chat, where the frame is not
  // mounted, a Ship-ready run gets one row that goes to it.
  function shipRows(run) {
    const id = run.id;
    const prFrame = document.querySelector?.('#run-pr-footer:not([hidden]) iframe.pr-delivery');
    const chatFrame = document.querySelector?.('.chat-delivery iframe');
    const frame = prFrame?.getClientRects().length && prFrame.getAttribute('src') === `/runs/${encodeURIComponent(id)}/pr-delivery`
      ? prFrame
      : chatFrame?.getAttribute('src') === `/runs/${encodeURIComponent(id)}/chat-delivery`
        ? chatFrame : null;
    if (frame) {
      let buttons = [];
      try { buttons = [...frame.contentDocument.querySelectorAll('#orc-next button')]; } catch {}
      const seen = new Set();
      return buttons.filter(button => {
        if (run.meta?.gameLaunches?.length && button.closest('.orc-worktree-links')) return false;
        if (button.hidden || button.matches('.orc-next-feedback-toggle')) return false;
        const label = button.textContent.trim().replace(/\s+/g, ' ');
        if (!label || seen.has(label)) return false;
        seen.add(label);
        return true;
      }).map(button => ({
        label: button.textContent.trim().replace(/\s+/g, ' '),
        sub: 'Ship action',
        track: 'Ship action',
        keywords: ['ship', 'merge', 'yeet', 'pull request'],
        disabled: button.disabled || button.getAttribute('aria-disabled') === 'true',
        action: () => { closePalette(); button.click(); },
      }));
    }
    if (!isShipReady(run.meta || {})) return [];
    return [{
      label: 'Ship…', sub: 'Open the Chat, where its Ship actions are', keywords: ['ship', 'merge', 'yeet', 'open pr'],
      action: () => { location.hash = `${encodeURIComponent(id)}/${CHAT_KEY}`; closePalette(); },
    }];
  }
  function runCopyRows(run, urls) {
    const id = run.id, meta = run.meta || {};
    const rows = [
      copyRow('Copy run id', id),
      copyPromptRow(run),
      copyRow(SESSION_ID_LABELS[String(meta.harness || '').toLowerCase()] || 'Copy session id',
        resumeId(meta), 'no session id recorded'),
      copyRow('Copy branch', meta.branch, 'no branch yet'),
      copyRow('Copy path', meta.repoPath || meta.mainRepoPath, 'no path recorded'),
    ];
    if (privateOrigin && !meta.remote) rows.push(copyRow('Copy private phone link', `${privateOrigin}/#${encodeURIComponent(id)}`));
    rows.push(copyRow('Copy run link', runLink(id)));
    if (urls.length) rows.push(copyRow('Copy PR URL', urls[0]));
    return rows;
  }
  function currentRunRows(run) {
    const id = run.id, meta = run.meta || {};
    const { urls } = resolvePrUrls(meta);
    // The run menu's actions (run-actions.js), so right-click and ⌘K offer the
    // same ones. Its copy rows and danger actions come below, beside the palette's own.
    const shared = runActionItems(id).filter(item => !item.separator && !runActionCopy(id, item.key));
    const hints = {
      rename: 'Change the title in the sidebar',
      'group-runs': 'Keep related runs together in the sidebar',
      pause: 'Resume this run when you’re ready',
      'pause-until-idle': 'Resume automatically',
    };
    const sharedRow = item => ({
      label: item.paletteLabel || item.label,
      glyph: item.key,
      hint: !item.sub && hints[item.key],
      sub: item.sub || undefined,
      disabled: item.disabled || undefined,
      searchOnly: item.danger,
      keywords: [item.label],
      track: item.paletteLabel || item.label,
      action: () => { closePalette(); runAction(id, item.key); },
    });
    const rows = [...gameScenes([run]), ...shipRows(run), ...shared.filter(item => !item.danger).map(sharedRow), forkRunRow(run)];
    rows.push({ label: 'Link PR…', glyph: 'link', hint: 'Attach an existing pull request', action: () => { closePalette(); openLinkPr(id); } });
    if (urls.length) rows.push({
      label: 'Open PR ↗', glyph: 'branch', action: () => { closePalette(); window.open(urls[0], '_blank', 'noopener'); },
    });
    rows.push({ label: 'Change status…', glyph: 'gauge', action: () => resetTier('status') });
    rows.push(linkRunRow(run));
    rows.push(...shared.filter(item => item.danger).map(sharedRow));
    rows.push(viewPromptRow(run));
    // Searching by name skips the picker.
    if (query.trim()) rows.push(...runCopyRows(run, urls));
    rows.push({ label: 'Copy from run…', glyph: 'copy', hint: 'Choose a link, ID, prompt, branch or path', action: () => resetTier('copy-run') });
    // The tabs the run's strip shows while it is open; otherwise its main pages.
    const strip = renderedRunTabs();
    const tabs = strip?.id === id
      ? strip.tabs.filter(t => t.key !== strip.current)
      : tabsFor(run).filter(t => ARTIFACT_TAB_KEYS.includes(t.key));
    tabs.forEach(t => rows.push({
      label: `Open ${t.label}`, glyph: 'instructions', track: 'Open run tab', action: () => { location.hash = `${encodeURIComponent(id)}/${t.key}`; closePalette(); },
    }));
    rows.push({ glyph: 'terminal', label: 'Open in terminal', action: () => { closePalette(); postOpenTerminal(id); } });
    const scriptBlock = isReadOnlyRun(meta) ? 'run is read-only' : '';
    (Array.isArray(meta.projectScripts) ? meta.projectScripts : []).forEach(script => rows.push(scriptBlock
      ? { label: `Run script: ${script.name}`, disabled: true, sub: scriptBlock }
      : { label: `Run script: ${script.name}`, track: 'Run script', sub: script.command, action: async () => {
        closePalette();
        const { error } = await postProjectScript(id, script);
        if (error) showToast(error);
      } }));
    return rows.map(row => ({ ...row, forRun: run }));
  }
  // <a download> as Settings' export does: a server error becomes a failed
  // download rather than a navigation off the SPA, and the app says when the
  // zip has landed.
  function backupRuns() {
    const a = document.createElement('a');
    a.href = '/api/backup-runs';
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('Backing up runs', { kind: 'prose', description: 'The download starts once the zip is built.' });
  }
  function queueProjectRows(clear = false) {
    const projects = new Map();
    runs.forEach(run => {
      const path = run.meta?.mainRepoPath;
      if (!path) return;
      const key = normPath(path).toLowerCase();
      if (!projects.has(key)) projects.set(key, {
        label: ncProjectName(path), sub: path, notranslate: true,
        action: () => { closePalette(); clear ? clearMergeQueue(run.id) : openQueueDialog(run.id); },
      });
    });
    return [...projects.values()];
  }
  function openQueueCommand(clear = false) {
    const run = currentRun();
    if (run?.meta?.mainRepoPath) {
      closePalette();
      return clear ? clearMergeQueue(run.id) : openQueueDialog(run.id);
    }
    const projects = queueProjectRows(clear);
    if (projects.length === 1) return projects[0].action();
    resetTier(clear ? 'clear-merge-queue' : 'merge-queue');
  }
  function projectSample(path) {
    const folder = normPath(path);
    // Keep the parent folder in view when several projects share a long prefix.
    const sub = folder.length > 48 ? `…/${folder.split('/').slice(-2).join('/')}` : folder;
    return { label: ncProjectName(path), sub };
  }
  function queuePreview() {
    const path = currentRun()?.meta?.mainRepoPath;
    return path ? listPreview('Current project', [projectSample(path)])
      : listPreview('Projects with runs', queueProjectRows().slice(0, 4).map(row => projectSample(row.sub)));
  }
  function pluginSettingsRow(plugin) {
    const words = String(plugin.name || '').trim().split(/\s+/).filter(Boolean);
    const tab = plugin.settingsTab;
    const targetHash = tab ? `settings/${tab.id}` : `settings/plugin/${encodeURIComponent(plugin.id)}`;
    return {
      label: `Open ${plugin.name} settings`, searchOnly: true,
      glyph: 'plugins', previewId: tab?.id || `plugin-${plugin.id}`,
      sub: tab ? `Settings → ${tab.label}` : plugin.contributes?.theme ? 'Theme settings' : 'Plugin settings',
      track: 'Open plugin settings',
      keywords: [
        'open plugin settings',
        `open ${plugin.id} settings`,
        `open ${plugin.id.replace(/-/g, ' ')} settings`,
        ...words.map(word => `open ${word} settings`),
        ...(plugin.id === 'mcp' ? ['mcp owner code'] : []),
        ...(plugin.keywords || []),
      ],
      action: () => openSettingsPage(targetHash),
    };
  }
  function windowRows() {
    if (!hasDesktopWindows()) return [];
    const row = (label, act, more = {}) => ({ label, keywords: ['window', 'windows', 'tab', 'split'], ...more, action: () => { closePalette(); act(); } });
    return [
      row('New window', openNewWindow, { shortcut: 'new-window', sub: 'Another Orc beside this one' }),
      ...launchLaptops.filter(item => !item.current && !item.asleep && item.href).map(item => row(
        `Open ${item.name} in a new window`, () => openInNewWindow(item.href),
        { track: 'Open a computer in a new window', keywords: ['window', 'computer', 'laptop', 'linked', 'split', item.name] })),
      ...(canJoinWindows() ? [row('Join all windows', joinWindows, { sub: 'Every Orc window becomes a tab of this one', keywords: ['merge windows', 'combine', 'tabs', 'window'] })] : []),
      ...(canSplitTab() ? [row('Move this tab to its own window', splitTab, { keywords: ['split', 'separate', 'window', 'tab'] })] : []),
      ...(canJoinWindows() || canSplitTab() ? [row('Go to the next window', focusNextWindow, { shortcut: 'next-window' })] : []),
    ];
  }
  function phoneRows() {
    if (window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW) return [];
    return [{
      label: 'Connect a phone', glyph: 'devices', previewId: 'account-connect', sub: 'Open Account & devices',
      keywords: ['phone', 'iphone', 'qr code', 'pair', 'remote access'],
      action: () => { closePalette(); location.hash = cloudAccountStatus()?.signedIn ? 'settings/account/connect-phone' : 'settings/account/connect'; },
    }];
  }
  const MCP_OWNER_KEYWORDS = ['owner code', 'one-time owner code', 'one-time', 'mcp', 'mcp server', 'bot', 'your bot', 'consent', 'oauth', 'authorize'];
  const NEEDS_MCP_NETWORK = 'Needs Orc Connect or local network access';
  const MCP_HOST_ONLY = 'Only on the computer running Orc';
  function mcpPlugin() {
    return (globalThis.ORC_APP_PLUGINS?.plugins || []).find(plugin => plugin.id === 'mcp') || null;
  }
  const mcpPluginOn = plugin => Boolean(plugin?.enabled && plugin.state === 'enabled');
  function mcpSettingsHash() {
    return mcpAccess === 'on' || mcpPluginOn(mcpPlugin()) ? 'settings/plugin/mcp' : 'settings/plugins/plugin-mcp';
  }
  function mcpOwnerRows() {
    const ownerRow = {
      label: 'Show owner code', searchOnly: true,
      sub: 'Approve an MCP client or bot',
      keywords: MCP_OWNER_KEYWORDS,
      action: showOwnerCode,
    };
    if (mcpAccess === 'host-only') {
      return [{
        ...ownerRow, disabled: true, sub: MCP_HOST_ONLY,
        title: 'Manage MCP server in Orc on the host machine.',
      }];
    }
    if (mcpAccess !== 'off') return [ownerRow];
    const pluginOn = mcpPluginOn(mcpPlugin());
    return [{
      ...ownerRow, disabled: true, sub: NEEDS_MCP_NETWORK,
      title: 'Turn on Orc Connect or Local network in MCP server settings to create an owner code.',
    }, {
      label: 'Open MCP server settings', searchOnly: true,
      sub: pluginOn ? 'Choose how clients reach Orc' : 'Turn on the MCP server plugin',
      track: 'Open plugin settings',
      keywords: [...MCP_OWNER_KEYWORDS, 'open mcp server settings', 'network access', ...(mcpPlugin()?.keywords || [])],
      action: () => openSettingsPage(mcpSettingsHash()),
    }];
  }
  // Going to the hash the window already holds does nothing, so a page that is
  // on screen is asked itself: `again` runs instead.
  function openPage(hash, again) {
    const alreadyOpen = location.hash.replace(/^#/, '') === hash;
    closePalette();
    if (alreadyOpen) again();
    else location.hash = hash;
  }
  const openSettingsPage = hash => openPage(hash, focusSettingsHeading);
  const settingsPageRow = (row, hash) => ({ ...row, action: () => openSettingsPage(hash) });
  // Commands that also have a keyboard shortcut. Each goes through the same
  // entry point as its key and Orc.app's menu, and its row shows the key.
  function shortcutCommandRows() {
    const entry = name => (typeof window[name] === 'function' ? window[name] : null);
    const call = (name, ...args) => () => { closePalette(); entry(name)?.(...args); };
    // Fast mode and effort belong to the new-conversation composer.
    const inComposer = (name, what, ...args) => () => {
      closePalette();
      if (!entry(name)?.(...args)) toast(`${what} works in the New run box`, { description: 'Open New run and try again' });
    };
    const rows = [
      { label: 'Show or hide the terminal', shortcut: 'terminal', needs: 'orcToggleTerminal', keywords: ['terminal', 'shell', 'console'], action: call('orcToggleTerminal') },
      { label: 'Show or hide the side panel', shortcut: 'side-panel', needs: 'orcToggleDiff', sub: 'The run’s diff and pull request', keywords: ['side panel', 'diff', 'changes', 'pull request'], action: call('orcToggleDiff', { sidePanelOnly: true }) },
      { label: 'Choose a model', shortcut: 'model-picker', needs: 'orcOpenModelPicker', keywords: ['model', 'model picker'], action: call('orcOpenModelPicker') },
      { label: 'Open or close the Build menu', shortcut: 'build-mode', needs: 'orcToggleStartMenu', keywords: ['plan', 'build', 'build mode', 'plan first', 'build now', 'build & ship', 'evals', 'start menu', 'toggle mode'], action: inComposer('orcToggleStartMenu', 'The Build menu') },
      { label: 'Turn Fast mode on or off', sub: 'For this conversation', shortcut: 'fast-mode', needs: 'orcRunFastModeShortcut', keywords: ['fast mode', 'toggle fast'], action: inComposer('orcRunFastModeShortcut', 'Fast mode') },
      { label: 'Raise the effort', shortcut: 'effort-up', needs: 'orcStepEffort', keywords: ['effort', 'more effort', 'thinking'], action: inComposer('orcStepEffort', 'Effort', 1) },
      { label: 'Lower the effort', shortcut: 'effort-down', needs: 'orcStepEffort', keywords: ['effort', 'less effort', 'thinking'], action: inComposer('orcStepEffort', 'Effort', -1) },
      ...(currentRun() ? [{ label: 'Stop the agent', searchOnly: true, shortcut: 'stop-agent', needs: 'orcStopChat', sub: 'Stops this run’s turn and keeps your draft', keywords: ['stop', 'interrupt', 'halt'], action: call('orcStopChat') }] : []),
      { label: 'Start or stop dictation', shortcut: 'dictation', needs: 'orcToggleDictation', keywords: ['dictation', 'voice', 'speak', 'microphone'], action: call('orcToggleDictation') },
      { label: 'Open project settings', shortcut: 'project-settings', needs: 'orcOpenProjectSettings', keywords: ['project settings', 'repo settings'], action: call('orcOpenProjectSettings') },
      { label: 'Open the next run that needs you', shortcut: 'next-needs-you', keywords: ['needs you', 'waiting', 'attention', 'next'], action: () => { closePalette(); openNextForYou(); } },
      { label: 'Open next run', shortcut: 'next-run', keywords: ['next run'], action: () => { closePalette(); openAdjacentRun(true); } },
      { label: 'Open previous run', shortcut: 'previous-run', keywords: ['previous run'], action: () => { closePalette(); openAdjacentRun(false); } },
      {
        label: 'Keyboard shortcuts', glyph: 'keyboard', previewId: 'general-shortcuts', sub: 'See and change every shortcut in Settings', keywords: ['shortcuts', 'keys', 'hotkeys', 'keybindings'],
        action: () => { requestSettingsSpotlight('shortcuts'); openSettingsPage('settings/general/shortcuts'); },
      },
    ];
    return rows.filter(row => !row.needs || entry(row.needs));
  }
  const GITHUB_REPO_KEYWORDS = ['github', 'open on github', 'open repo', 'repo', 'repository'];
  function currentProjectPath() {
    const base = String(location.hash || '').slice(1).split('?')[0];
    if (base === 'new' || base.startsWith('new/')) return String(ncCurrentProject() || '').trim();
    const run = currentRun();
    return run ? runProjectPath(run) : '';
  }
  function knownProjects() {
    const data = cachedConfigData();
    if (Array.isArray(data?.projects)) return data.projects;
    const projects = ncProjects();
    return Array.isArray(projects) ? projects : [];
  }
  function githubSlugOf(project) {
    const slug = typeof project?.githubRepo === 'string' ? project.githubRepo.trim() : '';
    return /^[\w.-]+\/[\w.-]+$/.test(slug) ? slug : '';
  }
  function openGithubRepo(slug) {
    window.open(`https://github.com/${slug}`, '_blank', 'noopener');
  }
  function githubProjectRows() {
    const seen = new Set();
    const list = [];
    for (const project of knownProjects()) {
      const slug = githubSlugOf(project);
      const path = project?.path || project?.key || project?.checkoutPath || '';
      if (!slug || !path) continue;
      const key = normPath(path).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        label: ncProjectName(path),
        sub: slug,
        track: 'Open project on GitHub',
        keywords: [slug, path],
        notranslate: true,
        title: `https://github.com/${slug}`,
        action: () => { closePalette(); openGithubRepo(slug); },
      });
    }
    return list;
  }
  function openGithubRow() {
    const projects = knownProjects();
    const loading = !cachedConfigData() && !projects.length;
    const activePath = currentProjectPath();
    if (activePath) {
      if (loading) {
        return { label: 'Open on GitHub ↗', sub: 'Loading…', track: 'Open on GitHub', keywords: GITHUB_REPO_KEYWORDS, disabled: true };
      }
      const slug = githubSlugOf(settingsProjectForPath(activePath, projects));
      if (slug) {
        return {
          label: 'Open on GitHub ↗',
          sub: slug,
          track: 'Open on GitHub',
          keywords: [...GITHUB_REPO_KEYWORDS, slug],
          action: () => { closePalette(); openGithubRepo(slug); },
        };
      }
      return {
        label: 'Open on GitHub ↗',
        sub: 'No GitHub origin remote',
        title: 'Add a github.com origin remote to open this project on GitHub.',
        track: 'Open on GitHub',
        keywords: GITHUB_REPO_KEYWORDS,
        disabled: true,
      };
    }
    const githubProjects = githubProjectRows();
    if (!githubProjects.length) {
      return {
        label: 'Open on GitHub ↗',
        sub: loading ? 'Loading…' : 'No projects have a GitHub origin remote',
        track: 'Open on GitHub',
        keywords: GITHUB_REPO_KEYWORDS,
        disabled: true,
      };
    }
    if (githubProjects.length === 1) {
      const only = githubProjects[0];
      return {
        label: 'Open on GitHub ↗',
        sub: only.sub,
        track: 'Open on GitHub',
        keywords: [...GITHUB_REPO_KEYWORDS, only.sub, only.label],
        action: only.action,
      };
    }
    return {
      label: 'Open on GitHub…',
      sub: 'Choose a project to open on GitHub',
      track: 'Open on GitHub',
      keywords: GITHUB_REPO_KEYWORDS,
      action: () => resetTier('open-github'),
    };
  }

  let gameChoice = null;
  function chooseGame(run, launch) {
    const choice = { run, launch, reason: 'Checking the game host…' };
    gameChoice = choice;
    resetTier('game-actions');
    gameCatalog(run.id).then(catalog => {
      choice.catalog = catalog;
      choice.target = botTarget(launch, catalog.targets || []);
      choice.reason = choice.target ? '' : 'No bot for this scene';
    }).catch(() => { choice.reason = 'Game host unavailable'; }).finally(() => {
      if (gameChoice === choice && tier === 'game-actions' && dialog.open) render();
    });
  }
  function gameRuns() {
    return laptops.length ? linkedSidebar(runs, {}).runs : runs;
  }
  let gameHosts = new Map();
  function separateGameHosts() {
    return laptops.length ? [] : launchLaptops.filter(host => !host.current && !host.hidden);
  }
  function openGamePicker() {
    const hosts = new Map();
    gameHosts = hosts;
    for (const host of separateGameHosts()) {
      const entry = { rows: [], message: host.asleep || !host.href ? 'Host offline' : 'Loading games…' };
      hosts.set(host.id, entry);
      if (host.asleep || !host.href) continue;
      readLinkedGames(host.id).then(rows => {
        entry.rows = rows;
        entry.message = '';
      }).catch(() => { entry.message = 'Host unavailable'; }).finally(() => {
        if (gameHosts === hosts && dialog.open && tier === 'games') render();
      });
    }
    resetTier('games');
  }
  function gamePickerRows() {
    const rows = gameScenes(gameRuns());
    for (const host of separateGameHosts()) {
      const entry = gameHosts.get(host.id);
      if (entry?.rows.length) rows.push(...gameScenes(entry.rows));
      else if (entry?.message) rows.push({ label: host.name, sub: entry.message, disabled: true });
    }
    return rows.length ? rows : [{ label: 'No game scenes available', disabled: true }];
  }
  function gameScenes(source) {
    return source.flatMap(run => {
      const owner = run.owner && launchLaptops.find(item => item.id === run.owner);
      const offline = owner && (owner.asleep || !owner.href);
      return (run.meta?.gameLaunches || []).map(launch => ({
        label: launch.title, sub: [runLabel(run), owner?.name, offline && 'Host offline'].filter(Boolean).join(' · '),
        keywords: [runLabel(run), 'play', 'watch bot'], track: 'Choose game scene', disabled: offline,
        action: () => {
          if (!owner) return chooseGame(run, launch);
          closePalette();
          openLaptop(owner.id, encodeURIComponent(run.originalId) + '/__game_menu_' + launch.sceneKey + '__', {});
        },
      }));
    });
  }
  function gameActions() {
    const { run, launch, target, reason, catalog } = gameChoice;
    return [
      { label: 'Play', sub: launch.title, action: async () => {
        closePalette();
        try {
          location.hash = encodeURIComponent(run.id) + '/' + CHAT_KEY;
          const detail = await playGame(run.id, launch);
          document.dispatchEvent(new CustomEvent('orc-open-terminal-tab', { detail }));
        } catch (error) { toast(error.message, { tone: 'error' }); }
      } },
      { label: 'Watch bot', sub: reason || launch.title, disabled: !target, action: () => {
        closePalette();
        openBotViewer(run.id, target, catalog).catch(error => toast(error.message, { tone: 'error' }));
      } },
    ];
  }
  function rootCommandRows(q = '') {
    // Two project rows, two different actions: 'Filter by project…' narrows the
    // sidebar roster, 'Switch project…' changes which project home describes.
    const cmds = [
      {
        label: 'Search runs', glyph: 'search', shortcut: 'search', hint: 'Find runs by title or search inside them',
        previewList: () => listPreview('Recent runs', runs.slice(0, 4).map(r => ({ label: runLabel(r), sub: runSummary(r, { project: true }) }))),
        action: () => resetTier('runs'),
      },
      {
        label: 'Filter by project…', glyph: 'filter', hint: 'Show one project’s runs in the sidebar',
        previewList: () => listPreview('Projects with runs', projectRows().slice(1, 6)),
        action: () => resetTier('project'),
      },
      {
        label: 'Switch project…', glyph: 'projects', shortcut: 'switch-project', hint: 'Choose where to start a run',
        previewList: () => listPreview('Projects', knownProjects().filter(p => p.path).slice(0, 4).map(p => projectSample(p.path))),
        action: () => openSwitchProjectTier(),
      },
    ];
    if (separateGameHosts().length || gameRuns().some(run => run.meta?.gameLaunches?.length)) cmds.push({
      label: 'Play or watch a game…', keywords: ['watch bot', 'scene'], action: openGamePicker,
    });
    cmds.push({
      label: 'New run', glyph: 'compose', shortcut: 'new-conversation', hint: 'Open the composer to start a run',
      // Its name before the sidebar's button became New run: people still type
      // it, and the usage history is kept under it.
      keywords: ['new conversation'], track: 'New conversation',
      action: () => { location.hash = 'new'; closePalette(); },
    });
    cmds.push({ label: 'Open merge queue', glyph: 'queue', hint: 'See which branches are waiting to merge', previewList: queuePreview, action: () => openQueueCommand() });
    cmds.push({ label: 'Clear merge queue', searchOnly: true, glyph: 'clear', hint: 'Remove queued merges for a project', previewList: queuePreview, action: () => openQueueCommand(true) });
    cmds.push({ ...openGithubRow(), glyph: 'branch' });
    const focusOn = focusModeOn();
    cmds.push({
      label: focusOn ? 'Turn off Focus mode' : 'Turn on Focus mode',
      sub: focusOn ? 'Bring back your theme and sidebar' : 'Just the chat and pull request, in Basics with your accent',
      keywords: ['Toggle Focus mode', 'zen mode', 'distraction free', 'quiet', 'minimal'],
      track: 'Focus mode',
      action: () => { closePalette(); setFocusMode(!focusOn); },
    });
    cmds.push({ label: 'Toggle dark mode…', glyph: 'sunMoon', previewId: 'appearance-color-scheme', sub: 'Preview each mode as you move', keywords: ['light mode'], action: openThemeModeTier });
    const ui = cachedConfigData()?.config?.ui || {};
    const offered = ui.offerFastMode !== false;
    for (const [id, label, on, keywords] of [
      ['set-offer-fast', 'Offer Fast mode', offered, ['fast mode']],
      ['set-default-fast', 'Use Fast mode by default', ui.defaultFastMode === true, ['default fast mode', 'fast mode default']],
    ]) {
      const disabled = !offered && id === 'set-default-fast';
      cmds.push({
        label, searchOnly: true, glyph: 'bolt', previewId: 'account-fast-mode', keywords, disabled,
        sub: disabled ? 'Turn on Offer Fast mode first' : `Codex · ${on ? 'On' : 'Off'}`,
        actionLabel: on ? 'Turn off' : 'Turn on',
        action: () => changeSetting(id, !on),
      });
    }
    const animationsAreOff = animationsOff();
    cmds.push({
      label: animationsAreOff ? 'Toggle animations on' : 'Toggle animations off',
      glyph: 'motion', previewId: 'appearance-motion',
      sub: animationsAreOff ? 'Animations are off' : systemReducedMotion()
        ? 'Orc setting is on · System Reduce Motion is active'
        : 'Animations are on',
      keywords: ['reduce animations', 'character animations'],
      track: 'Toggle animations',
      action: () => { closePalette(); setAnimationsOff(!animationsAreOff); },
    });
    const muteRow = currentMuteSoundRow();
    cmds.push({
      ...muteRow, glyph: 'volume', previewId: 'sounds-sound-effects',
      keywords: ['sound', 'sounds', 'audio', 'quiet', 'silence', 'unmute', 'sound effects'],
      track: 'Mute sound',
      action: () => { closePalette(); muteSoundCommand(muteRow.label === 'Mute sound'); },
    });
    const openThemes = id => openPage(id ? `themes/${id}` : 'themes', route);
    cmds.push({ label: 'Themes', glyph: 'appearance', previewId: 'appearance-themes', sub: 'See each one full screen and pick', keywords: ['toggle theme', 'browse themes', 'random theme', 'appearance', 'skin'], action: () => openThemes() });
    cmds.push({ ...defaultThemeRow(), searchOnly: true, glyph: 'appearance', previewId: `theme-${defaultTheme()}` });
    if (paintedFunMode() === 'basics' && !focusOn) cmds.push({ label: 'Basics accent…', glyph: 'appearance', sub: 'Pick the colour Basics uses', action: openBasicsAccentTier });
    // Browse once through Themes, or jump straight to any theme by name.
    for (const plugin of (globalThis.ORC_APP_PLUGINS?.plugins || []).filter(themeListed)) {
      const { id, description } = plugin.contributes.theme;
      cmds.push({ label: `${themeName(plugin)} theme`, searchOnly: true, glyph: 'appearance', previewId: `theme-${id}`, sub: description, keywords: id === 'bricks' ? ['lego'] : [], track: 'Theme', action: () => openThemes(id) });
    }
    cmds.push({
      label: 'Give Orc feedback', shortcut: 'give-feedback', track: 'Give feedback',
      sub: feedbackPoints() ? pluginFeedbackNote()?.sub || 'Point at what’s off and tell Orc’s creator' : 'Send a note or screenshots to Orc’s creator',
      keywords: ['give feedback', 'bug', 'report', 'suggestion', 'idea', 'contact', 'point'],
      action: () => { closePalette(); giveFeedback(); },
    });
    const reviewLog = logReviewAction();
    if (reviewLog) cmds.push({
      label: 'Paste log as bug evidence', sub: 'Choose clues locally before adding them to this draft',
      keywords: ['trace sift', 'stack', 'error', 'redact', 'mask', 'support'],
      action: () => { closePalette(); reviewLog(); },
    });
    cmds.push({
      label: 'Find existing work', sub: 'Runback · Paste a handoff, ticket, PR or Amp thread',
      keywords: ['runback', 'linear', 'link', 'slack', 'github', 'duplicate'],
      action: () => {
        closePalette();
        import('./runback.js').then(mod => mod.openRunback()).catch(error => reportChunkLoadError(error, { label: 'Runback' }));
      },
    });
    cmds.push({
      label: 'Measure a screenshot', sub: 'Calipers · Check spacing, colours and contrast',
      keywords: ['calipers', 'pixels', 'ruler', 'spacing', 'distance guides', 'insets', 'eyedropper', 'colour picker', 'color picker', 'contrast'],
      action: () => {
        closePalette();
        import('./calipers.js').then(mod => mod.openCalipers()).catch(error => reportChunkLoadError(error, { label: 'Calipers' }));
      },
    });
    for (const command of [...skillsCommands(), ...pluginCommands()]) cmds.push({ ...command, action: () => { closePalette(); command.action(); } });
    cmds.push({ label: 'Ready to ship', sub: 'Every finished build, with its before and after pictures and its merge button', keywords: ['review', 'merge', 'before', 'after'], action: () => { location.hash = 'ready'; closePalette(); } });
    cmds.push({ label: 'Gallery', sub: 'A wall of pictures from your past runs', keywords: ['pictures', 'screenshots', 'past runs', 'favourites', 'browse'], action: () => { location.hash = 'run-gallery'; closePalette(); } });
    cmds.push({ label: 'View activity', sub: 'When you worked, where runs ended up and how long they took', action: () => { location.hash = 'stats'; closePalette(); } });
    // The dialog has its own period picker. Without a named period it resumes the last one.
    const periods = ['day', 'week', 'month', 'year'];
    const period = periods.find(kind => q.startsWith(kind));
    cmds.push({
      label: 'Activity in review…', glyph: 'calendar', hint: 'Pick a day, week, month or year to share',
      keywords: periods.map(kind => `${kind} in review`),
      action: () => { closePalette(); openYearInReview(period); },
    });
    cmds.push({ label: 'View server logs', sub: 'Live output of each dev server', keywords: ['servers', 'logs', 'output', 'rails', 'mcp'], action: () => { location.hash = 'servers/logs'; closePalette(); } });
    if (offersOpenPageInBrowser()) cmds.push({
      label: 'Open this page in your browser', sub: 'Pick up right where you are, in a browser tab',
      keywords: ['open in browser', 'browser tab', 'external'],
      action: () => { closePalette(); openCurrentPageInBrowser(); },
    });
    cmds.push(...windowRows());
    cmds.push(...phoneRows());
    cmds.push(...mcpOwnerRows());
    cmds.push({ label: 'Settings', glyph: 'general', shortcut: 'settings', hint: 'Manage preferences, projects and plugins', action: () => { location.hash = 'settings'; closePalette(); } });
    cmds.push(settingsPageRow({
      label: 'Open instructions', glyph: 'instructions', previewId: 'instructions-main',
      sub: 'Your CLAUDE.md, AGENTS.md and GEMINI.md across every account',
    }, 'settings/instructions'));
    cmds.push({
      label: 'Sync instructions', searchOnly: true, glyph: 'instructions', previewId: 'instructions-accounts',
      sub: 'Write the main copy into every account that is missing it or out of date',
      action: () => { closePalette(); syncInstructionsFromCommand(); },
    });
    cmds.push(settingsPageRow({
      label: 'Open Swarm', glyph: 'orchestrate', previewId: 'orchestrate-tab',
      sub: 'Profiles for the model picker, and which model does each job when a run delegates',
      keywords: ['Swarm', 'profiles', 'routes', 'presets', 'orchestrate'],
    }, 'settings/orchestrate'));
    cmds.push(...shortcutCommandRows());
    cmds.push({ label: 'Open changelog', sub: 'What changed in each Orc release', keywords: ['release notes', 'what’s new', 'version'], action: () => { location.hash = 'changelog'; closePalette(); } });
    cmds.push({ label: 'Add plugin…', searchOnly: true, sub: 'Install from a Git link', keywords: ['install plugin', 'plugin from git'], action: () => { closePalette(); requestPluginGitInstall(); } });
    cmds.push({ label: 'Browse plugins', glyph: 'plugins', previewId: 'plugins-hub', sub: 'Manage plugins in Settings', action: () => { location.hash = 'settings/plugins'; closePalette(); } });
    // While the MCP server cannot be reached, its settings row already sits beside the greyed command.
    for (const plugin of configurablePlugins()) {
      if (plugin.id !== 'mcp' || mcpAccess !== 'off') {
        cmds.push(pluginSettingsRow(plugin));
      }
    }
    const queueModeOn = powerMode === 'low';
    const nextMode = POWER_MODES.find(mode => mode.value === (queueModeOn ? 'standard' : 'low'));
    cmds.push({
      label: queueModeOn ? 'Turn off Queue mode' : 'Turn on Queue mode…',
      glyph: 'gauge', previewId: 'general-performance',
      track: 'Power mode',
      keywords: ['Toggle Queue mode', 'Run mode: Queue mode', 'Run mode: Standard', 'Low power', 'Power mode'],
      sub: queueModeOn ? 'Switch to Standard mode' : 'Choose which runs to queue',
      action: () => { closePalette(); choosePowerMode(nextMode); },
    });
    if (linkRunListMode) {
      const isCombined = linkRunListMode === 'combined';
      cmds.push({
        label: isCombined ? 'Switch run list to Separate' : 'Switch run list to Combined',
        track: 'Run list mode',
        keywords: ['linked laptops', 'sidebar mode', 'combined', 'separate', 'run list', 'toggle run list'],
        sub: isCombined ? 'Currently Combined — show one laptop at a time' : 'Currently Separate — show all linked laptops together',
        action: () => { closePalette(); setLinkRunListMode(isCombined ? 'separate' : 'combined'); },
      });
    }
    cmds.push({ label: 'Back up runs', searchOnly: true, sub: 'Download every run as a zip', action: () => { closePalette(); backupRuns(); } });
    if (window.ORC_SHOW_ANIMATIONS_GALLERY === true) {
      cmds.push({
        label: 'View send-offs', searchOnly: true, sub: 'Every theme\u2019s Open PR and merge scenes', track: 'View animations',
        keywords: ['send offs', 'sendoffs', 'character animations', 'view animations', 'yeet'],
        action: () => { location.hash = 'gallery'; closePalette(); },
      });
    }
    if (installerAvailable) cmds.push(installerRow(), exportInstallerRow());
    if (installerPrivatePlugins.length) {
      cmds.push({
        label: 'Download private plugin…', searchOnly: true, sub: 'Pick one to zip into Downloads',
        keywords: ['Download private plugins', ...installerPrivatePlugins.map(item => item.name)],
        action: () => resetTier('private-plugin'),
      });
    }
    if (demo.available) cmds.push(...demoRows());
    return cmds;
  }
  function themeRows() {
    return [
      { mode: 'dark', label: 'Dark mode' }, { mode: 'light', label: 'Light mode' }, { mode: 'system', label: 'System default' },
    ].map(t => ({
      label: t.label, themeMode: t.mode, active: themeMode === t.mode,
      action: () => { setThemeModePreviewing(false); setThemeMode(t.mode); closePalette(); },
    }));
  }
  function defaultThemeRow() {
    // Focus mode and the Themes page hold another theme painted, so the theme
    // to leave is the saved one.
    const on = heldFunMode() ? savedFunMode() : paintedFunMode();
    if (on === defaultTheme()) return { label: 'Use default theme', sub: 'Already using the default', disabled: true };
    const label = pickableFunModes().find(mode => mode.name === on)?.label || on;
    return {
      label: 'Use default theme', sub: `Leave ${label}`,
      action: () => {
        // Focus mode paints Basics over it, so it ends first.
        if (focusModeOn()) setFocusMode(false);
        chooseFunMode(defaultTheme(), on);
        syncOpenArtifactThemes();
        closePalette();
        announce('Default theme on');
      },
    };
  }
  // Moving the highlight paints that accent on the real page behind the
  // palette; only Enter or a click saves it, and anything else that leaves the
  // tier puts the saved one back.
  let accentPreviewing = false;
  // Light or dark while the left and right arrows preview it in that tier.
  let accentModePreview = null;
  // The mode tier previews dark, light and system the same way. A null
  // themeModePainted means no mode preview is running.
  let themeModePainted = null;
  function paintComputersBar() {
    if (!computersBar) return;
    const show = tier === 'switch-project' && hasLinkedLaunchLaptops();
    computersBar.hidden = !show;
    if (!show) return;
    if (switchComputer !== 'all' && !launchLaptops.some(item => item.id === switchComputer)) {
      switchComputer = 'all';
    }
    const items = [
      { id: 'all', label: 'All computers', translate: true },
      ...launchLaptops.map(item => ({ id: item.id, label: item.name, translate: false })),
    ];
    const nextKey = items.map(item => `${item.id}\0${item.label}`).join('\n');
    if (nextKey !== computersKey) {
      computersKey = nextKey;
      computersBar.textContent = '';
      for (const item of items) {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'radio');
        button.dataset.computer = item.id;
        button.textContent = item.label;
        if (!item.translate) button.setAttribute('translate', 'no');
        computersBar.append(button);
      }
    }
    for (const button of computersBar.querySelectorAll('button[role="radio"]')) {
      const checked = button.dataset.computer === switchComputer;
      button.setAttribute('aria-checked', String(checked));
      button.tabIndex = checked ? 0 : -1;
    }
  }
  // A project and a theme show their own icon, the one their preview has. Only a
  // project's row has a `repo`, and one on another computer shows its initials.
  function ownIcon(row) {
    if ('repo' in row) return row.path ? projectIconHtml(row.path, row.label, { ask: false }) : projectMonogramHtml(row.label);
    if (!row.previewId?.startsWith('theme-')) return '';
    const url = paletteSettings().find(item => item.id === row.previewId)?.preview.iconUrl;
    return url && `<img src="${esc(url)}" alt="">`;
  }
  const rowIcon = row => searchHitIconHtml(row.setting?.icon || paletteIcons[row.glyph]
    || (tier === 'switch-project' ? paletteIcons.projects : row.shortcut ? paletteIcons.keyboard : paletteIcons.bolt), ownIcon(row));

  // A long history has hundreds of pictures. Load only the ones in view.
  const picturesOnScreen = combo.results && new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      picturesOnScreen.unobserve(target);
      rowByOptionId(target.parentElement?.dataset.optionId)?.picture()
        .then(picture => { if (picture) target.append(picture); }).catch(() => {});
    }
  });

  // The combobox replaces its groups when it filters. Decorate just the new
  // options, never the nodes we add or the moving selection.
  function decorateOptions() {
    picturesOnScreen.disconnect();
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    for (const node of combo.results.querySelectorAll('[data-option-id]')) {
      const row = rowByOptionId(node.dataset.optionId);
      if (!row) continue;
      if (row.title) node.title = row.title;
      if (row.chevron) node.classList.add('chevron');
      if (row.swatch) {
        node.classList.add('swatch');
        node.style.setProperty('--cmdk-swatch', row.swatch);
      }
      const key = row.shortcut && shortcutHint(row.shortcut);
      if (key) {
        node.classList.add('keyed');
        node.style.setProperty('--cmdk-key', JSON.stringify(key));
      }
      if (!detailedTier()) continue;
      if (tier === 'favourite') {
        node.insertAdjacentHTML('beforeend', `<span class="run-picture"></span>`);
        if (row.picture) picturesOnScreen.observe(node.lastElementChild);
      } else node.insertAdjacentHTML('afterbegin', rowIcon(row));
      if (row.hint) {
        node.setAttribute('aria-label', row.label);
        node.setAttribute('aria-description', row.hint);
      }
      if (row.back || !terms.length) continue;
      const label = node.querySelector('.option-label');
      const lower = label.textContent.toLowerCase();
      const ranges = row.titleRanges || terms.flatMap(term => {
        const start = lower.indexOf(term);
        return start < 0 ? [] : [[start, start + term.length]];
      });
      if (ranges.length) label.innerHTML = settingsHighlightHtml(label.textContent, ranges);
    }
    if (tier === 'switch-project') askIconsOnScreen(combo.results);
  }
  if (combo.results) new MutationObserver(decorateOptions).observe(combo.results, { childList: true });
  function setAccentPreviewing(on) {
    accentPreviewing = on;
    if (!on && accentModePreview !== null) {
      accentModePreview = null;
      previewThemeMode();
    }
    dialog.toggleAttribute('theme-preview', on);
  }
  function setThemeModePreviewing(on) {
    themeModePainted = on ? themeMode : null;
    dialog.toggleAttribute('theme-preview', on);
  }
  function openThemeModeTier() {
    setThemeModePreviewing(true);
    resetTier('theme');
    const startRow = rows.findIndex(row => row.themeMode === themeMode);
    if (startRow >= 0) combo.setActive?.(startRow, true);
  }
  function paintThemeMode(mode) {
    if (themeModePainted === null || mode === themeModePainted) return;
    themeModePainted = mode;
    previewThemeMode(mode);
  }
  function endThemeModePreview() {
    if (themeModePainted === null) return;
    paintThemeMode(themeMode);
    setThemeModePreviewing(false);
  }
  function openBasicsAccentTier() {
    setAccentPreviewing(true);
    resetTier('basics-accent');
    const startRow = rows.findIndex(row => row.active);
    if (startRow >= 0) combo.setActive?.(startRow, true);
  }
  function endAccentPreview() {
    if (!accentPreviewing) return;
    previewBasicsAccent(savedBasicsAccent());
    setAccentPreviewing(false);
  }
  function basicsAccentRows() {
    const saved = savedBasicsAccent();
    const pick = accent => {
      setAccentPreviewing(false);
      setBasicsAccent(accent);
      syncOpenArtifactThemes();
      closePalette();
    };
    const custom = savedCustomAccent();
    return [...basicsAccents.map(id => ({
      label: id[0].toUpperCase() + id.slice(1),
      sub: id === 'green' ? 'Default' : undefined,
      basicsAccent: id,
      swatch: `var(--basics-${id})`,
      active: id === saved,
      action: () => pick(id),
    })), {
      // The hex is typed in Appearance, not here: Custom takes its last colour
      // and opens the field.
      label: 'Custom',
      sub: 'Paste a hex colour in Appearance',
      basicsAccent: custom,
      swatch: custom,
      active: isCustomAccent(saved),
      action: () => {
        pick(custom);
        requestSettingsSpotlight('basics-accent-hex');
        location.hash = 'settings/appearance/basics-accent-hex';
      },
    }];
  }
  function listPreview(legend, entries) {
    if (!entries.length) return '';
    return searchPreviewCardHtml(legend, entries.map(entry => `<div class="cmdk-sample">
      <div class="ss-entity-title">${esc(entry.label)}</div>
      ${entry.sub ? `<div class="ss-mini-hint">${esc(entry.sub)}</div>` : ''}
    </div>`).join(''));
  }
  function previewAction(option, label) {
    return `<button type="button" class="settings-search-open-link" data-command="${esc(option.dataset.optionId)}">${esc(label)}</button>`;
  }
  let savingSetting = false;
  let settingError = '';
  async function changeSetting(id, on) {
    if (savingSetting) return;
    settingError = '';
    savingSetting = true;
    preview.querySelectorAll('[data-setting]').forEach(el => el.setAttribute('disabled', ''));
    try {
      if (id === 'set-animations-off') setAnimationsOff(on);
      else if (id === 'set-send-offs') setSendOffsEnabled(on);
      else if (id === 'set-automute') setAutomuteDuringMeetings(on);
      else if (id === 'set-sounds') await saveSoundsEnabled(on);
      else {
        await saveUiSetting(ui => {
          // As in Settings, a value equal to its default is left out.
          if (id === 'set-offer-fast') return { offerFastMode: on ? undefined : false };
          if (id === 'set-default-fast') return { defaultFastMode: on || undefined };
          if (id === 'set-offer-permissions') return { offerPermissionSwitch: on || undefined };
          if (id === 'set-show-usage') return { showUsage: on ? undefined : false };
          if (id === 'set-five-hour-limits') return { showFiveHourLimits: on ? undefined : false };
          if (id === 'set-alert-phone') {
            const alerts = { ...ui.eventAlerts };
            if (on) alerts.phone = true;
            else delete alerts.phone;
            return { eventAlerts: Object.keys(alerts).length ? alerts : undefined };
          }
          if (!id.startsWith('set-show-usage-')) throw new Error('Unknown setting');
          const provider = id.slice('set-show-usage-'.length);
          const hidden = new Set(Array.isArray(ui.hiddenUsage) ? ui.hiddenUsage : []);
          if (on) hidden.delete(provider);
          else hidden.add(provider);
          return { hiddenUsage: hidden.size ? [...hidden].sort() : undefined };
        });
        // The form can be mounted behind the palette. Its next save reads
        // the controls, so update them without triggering a second save.
        const control = $(id);
        if (control) control.checked = on;
        if (id === 'set-offer-fast') $('set-default-fast')?.toggleAttribute('disabled', !on);
        if (id === 'set-offer-permissions') setSettingsFoldValue('composer-switches', on ? 'On' : 'Off');
        if (id === 'set-show-usage') {
          showSidebarUsage(on);
          document.querySelectorAll('#set-five-hour-limits, [data-usage-shown]').forEach(el => el.toggleAttribute('disabled', !on));
        }
      }
    } catch (error) {
      if (dialog.open && tier === 'root') settingError = `Could not save setting: ${error.message}`;
      else toast('Could not save setting', { tone: 'error', description: error.message });
    } finally {
      savingSetting = false;
      settingsIndex = null;
      if (dialog.open && tier === 'root') {
        render();
        followPreviewHighlight();
      }
    }
  }
  // Native input from a slotted switch is not a new search query.
  preview.addEventListener('input', event => event.stopPropagation());
  preview.addEventListener('change', event => {
    const control = event.target;
    if (!control.dataset.setting) return;
    event.stopPropagation();
    focusPaletteInput();
    changeSetting(control.dataset.setting, control.checked);
  });
  function selectionPreview(row, option) {
    if (row.back) {
      const message = rows.length === 1 && query.trim() ? 'Try another title, project or run ID.' : 'Return to commands, settings and runs.';
      return `<div class="settings-search-preview-empty">${message}</div>`;
    }
    const group = option.parentElement.getAttribute('aria-label') || 'Search runs';
    const target = row.run || row.forRun;
    let path = [group, row.label];
    let description = row.hint || row.sub || '';
    let label = row.actionLabel || row.label;
    let canvas = row.previewList?.();
    let interactive = false;
    if (target) {
      const project = runProject(target).label;
      if (row.run) {
        path = ['Runs', project];
        label = 'Open run';
        description = row.optionKey.startsWith('inside:') ? row.sub : '';
      }
      canvas = searchPreviewCardHtml(project, `<div class="cmdk-run">
        <strong>${esc(runLabel(target))}</strong>
        <div class="ss-mini-hint">${esc(runSummary(target))}</div>
        ${target.meta?.branch ? `<div>Branch <code>${esc(target.meta.branch)}</code></div>` : ''}
        <div>Run ID <code>${esc(target.id)}</code></div>
      </div>`);
    } else if (!canvas) {
      const id = row.previewId || (row.shortcut && `shortcut-${row.shortcut}`);
      const item = row.setting || (id && paletteSettings().find(entry => entry.id === id));
      if (row.setting) {
        path = ['Settings', item.sectionLabel, item.title];
        description = item.jumpNote;
        label = item.openLabel;
      }
      if (item) canvas = renderSettingPreviewHtml(item, query, (id, name, checked, disabled) => {
        interactive = true;
        const tag = id === 'set-default-fast' ? 'orc-checkbox' : 'orc-switch';
        return `<${tag} data-setting="${esc(id)}" label="${esc(name)}" ${checked ? 'checked' : ''} ${disabled || savingSetting ? 'disabled' : ''}></${tag}>`;
      });
    }
    const action = previewAction(option, label);
    if (canvas) return searchPreviewHtml({ path, canvas, description, action, interactive });
    // An action without a view to preview needs just its explanation and button.
    return `<div class="cmdk-command">
      ${rowIcon(row)}${esc(description)}${action}
      ${row.menu ? '<span>Right-click the command for more options</span>' : ''}
    </div>`;
  }
  preview.addEventListener('click', event => {
    const button = event.target.closest('button[data-command]');
    if (button) runAt(button.dataset.command);
  });

  // <orc-combobox> moves its highlight without an event, but always mirrors
  // it into the input's aria-activedescendant.
  let previewedRow, cancelProjectPreview;
  const projectPreviews = new Map();
  let previewScrolled = false;
  preview.addEventListener('scroll', () => { previewScrolled = preview.scrollTop > 0; });
  const narrow = window.matchMedia?.('(max-width: 720px), (max-height: 500px) and (pointer: coarse)');
  function clearProjectPreview() {
    if (!cancelProjectPreview) return;
    cancelProjectPreview();
    cancelProjectPreview = null;
    previewedRow = null;
    preview.replaceChildren();
  }
  narrow?.addEventListener('change', () => {
    if (dialog.open && paneTier()) {
      clearProjectPreview();
      previewedRow = null;
      followPreviewHighlight();
    }
  });
  function followPreviewHighlight() {
    const input = combo.shadowRoot?.querySelector('input');
    const optionId = input?.getAttribute('aria-activedescendant');
    const option = optionId ? combo.shadowRoot.getElementById(optionId) : null;
    const row = option ? rowByOptionId(option.dataset.optionId) : null;
    if (tier === 'theme') paintThemeMode(row?.themeMode || themeMode);
    else if (accentPreviewing) previewBasicsAccent(row?.basicsAccent || savedBasicsAccent());
    else if (detailedTier() && row !== previewedRow) {
      // Refreshing the catalog or GitHub hits can rebuild the same option.
      if (cancelProjectPreview && row?.optionKey === previewedRow.optionKey
        && row.path === previewedRow.path && row.label === previewedRow.label && row.sub === previewedRow.sub) return;
      clearProjectPreview();
      previewedRow = row;
      if (paneTier() && (narrow?.matches || !dialog.open)) {
        preview.replaceChildren();
      } else if (row?.picture) {
        cancelProjectPreview = showRunPicture(preview, row, previewAction(option, row.added ? 'Show favourite' : 'Add favourite'));
      } else if (tier === 'switch-project' && row?.path) {
        const action = previewAction(option, row.currentHome ? 'Close' : 'Switch project');
        cancelProjectPreview = showProjectPreview(preview, row, action, projectPreviews, openGeneration);
      } else {
        preview.innerHTML = row ? selectionPreview(row, option) : '';
      }
      // Writing scrollTop after replacing the pane forces layout on every hover.
      if (previewScrolled) preview.scrollTop = 0;
    }
  }
  onReducedMotionChange(() => {
    settingsIndex = null;
    if (dialog.open && tier === 'root') render();
  });
  function updateSwitchProjects() {
    if (!dialog.open) return;
    if (tier === 'switch-project') render();
  }
  window.addEventListener('orc:project-renamed', () => { if (dialog.open) render(); });
  document.addEventListener('orc:launch-catalogs', updateSwitchProjects);
  document.addEventListener('orc:launch-laptops', updateSwitchProjects);
  window.addEventListener('orc-plugins-changed', () => {
    if (dialog.open && tier === 'root') render();
  });
  // Another window saving an accent repaints this page under the preview. Its
  // paint runs first, then the highlighted accent goes back over it. A window
  // that leaves Basics takes the accents with it, so the tier closes.
  window.addEventListener('storage', () => {
    if (!accentPreviewing) return;
    setTimeout(() => {
      if (!accentPreviewing) return;
      if (savedFunMode() !== 'basics') { resetTier('root'); return; }
      render();
      followPreviewHighlight();
    });
  });
  {
    const input = combo.shadowRoot?.querySelector('input');
    if (input && typeof MutationObserver === 'function') {
      new MutationObserver(followPreviewHighlight)
        .observe(input, { attributes: true, attributeFilter: ['aria-activedescendant'] });
    }
  }
  function projectRows() {
    const projects = projectGroups(runs, '', r => runProject(r))
      .map(group => group.rows[0]);
    return [
      { label: 'All projects', action: () => { selectProjectFilter(null); closePalette(); } },
      ...projects.map(project => ({
        label: project.label,
        track: 'Filter by project',
        notranslate: true,
        title: project.label,
        action: () => { selectProjectFilter(project.key); closePalette(); },
      })),
    ];
  }
  // Switching project is a different action from the project *filter* above:
  // these rows retarget project home, they do not narrow the run roster. The
  // list is whatever the composer last loaded, refreshed as the tier opens.
  const exactProjectName = name => name.toLowerCase() === query.trim().toLowerCase();
  // Selecting the current home only dismisses the picker. Disabling this row
  // would give Enter to the next partial match and switch projects instead.
  const currentHomeRow = project => ({
    optionKey: 'current:' + project.path,
    currentHome: true,
    lastRun: project.lastRun,
    label: ncProjectName(project.path),
    sub: 'Current',
    path: project.path,
    repo: project.githubRepo,
    track: 'Switch to project',
    notranslate: true,
    action: closePalette,
  });
  const currentSwitch = () => {
    const run = currentRun();
    const home = location.hash.slice(1).split('/')[0] === 'new';
    const project = run && runProject(run);
    // From a run, an exact search is also a way back to that project's home.
    const currentPath = home
      ? normPath(ncCurrentProject()).toLowerCase()
      : project && !exactProjectName(project.label) ? project.key : '';
    const onNoProject = home ? !ncHasProject() : project?.key === 'other';
    // A computer chosen above the list is where the pick runs. Otherwise the
    // draft stays on the computer it is already set to.
    const picked = linkedSwitchEnabled() ? activeSwitchFilter() : null;
    const pinned = picked || (home && window.orcComposerTarget?.());
    const current = launchLaptops.find(item => item.current);
    const preferred = !pinned && linkedSwitchEnabled() && launchComputer(ncProjects());
    const computer = pinned || (home && preferred && launchLaptops.find(item => item.id === preferred.id)) || current;
    const linked = linkedSwitchEnabled();
    const localActions = !linked || isShowingLocalActions();
    const canUnplace = linked
      ? (home || localActions) && (pinned || !onNoProject || !ncProjects().length)
      : pinned || (ncProjects().length ? !onNoProject : !switchFailed);
    const noProject = canUnplace && !picked?.asleep ? noProjectRow(linked && home ? computer : pinned) : null;
    return { home, currentPath, noProject, localActions, picked, pinned, computer, current, preferred };
  };
  const isCurrentCopy = (copy, currentPath) => Boolean(
    copy.computer.current && currentPath && copy.project.path && normPath(copy.project.path).toLowerCase() === currentPath
  );
  const copyUnavailableReason = (copy, isCurrent) => (
    isCurrent ? 'Current'
      : copy.computer.asleep ? 'Asleep'
        : copy.unavailable ? 'Unavailable'
          : ''
  );
  const linkedSwitchEnabled = () => Boolean(typeof hasLinkedLaunchLaptops === 'function' && hasLinkedLaunchLaptops());
  const activeSwitchFilter = () => {
    if (switchComputer === 'all') return null;
    return launchLaptops.find(item => item.id === switchComputer) || null;
  };
  const isShowingLocalActions = () => {
    const filter = activeSwitchFilter();
    return !filter || Boolean(filter.current);
  };
  function noProjectRow(computer) {
    return {
      label: 'No project',
      glyph: 'compose',
      optionKey: 'no-project',
      track: 'Switch to project',
      sub: computer ? `Run on ${computer.name}` : 'Works in a folder of its own, with no branch',
      action() {
        closePalette();
        if (computer) ncChooseLaunchProject({ computer, noProject: true, manual: true, remember: Boolean(activeSwitchFilter()) });
        else ncSwitchProject('');
      },
    };
  }
  function switchProjectRows({ currentPath, noProject, pinned } = currentSwitch()) {
    const projects = ncProjects();
    const rows = projects.flatMap(project => {
      const name = ncProjectName(project.path);
      const isCurrent = (!pinned || pinned.current) && normPath(project.path).toLowerCase() === currentPath;
      if (isCurrent) {
        if (exactProjectName(name)) return currentHomeRow(project);
        return query.trim() ? [] : { ...currentHomeRow(project), disabled: true };
      }
      return {
        label: name,
        optionKey: 'local:' + project.path,
        track: 'Switch to project',
        sub: pinned && !pinned.current ? `Run on ${pinned.name}` : project.path,
        path: project.path,
        repo: project.githubRepo,
        keywords: project.githubRepo ? [project.githubRepo] : [],
        lastRun: project.lastRun,
        notranslate: true,
        title: project.path,
        action: () => {
          closePalette();
          const key = project.checkoutKey || project.launchKey;
          if (!pinned) ncSwitchProject(project.path, key);
          else if (pinned.current) ncChooseLaunchProject({ computer: pinned, project, key, manual: true });
          else ncChooseLaunchProject({ computer: pinned, origin: { ...project, name }, manual: true });
        },
      };
    });
    const sorted = sortSwitchProjectRows(rows);
    // Last, as in the project list: a run with no repository, for a one-off
    // chore, working in a folder of its own.
    if (noProject) sorted.push(noProject);
    return sorted;
  }
  function linkedSwitchProjectRows({ currentPath, current, picked, pinned, preferred }) {
    const local = ncProjects().map(project => ({ ...project, name: ncProjectName(project.path) }));
    const groups = launchProjectGroups(local, current);
    const result = [];
    for (const group of groups) {
      const { copies } = group;
      const matches = picked ? copies.filter(item => item.computer.id === picked.id) : copies;
      if (!matches.length) continue;
      // History can pick a computer, never one of several folders on it.
      const computer = pinned || (latestProjectCopy(copies, preferred?.id) || copies[0]).computer;
      const onTarget = copies.filter(item => item.computer.id === computer.id);
      const copy = onTarget[0] || matches[0];
      const resolve = onTarget.length !== 1;
      const lastRun = Math.max(...copies.map(item => item.project.lastRun || 0));
      const exactCopy = matches.find(item => exactProjectName(item.project.name));
      const name = exactCopy?.project.name || matches[0].project.name;
      if (!resolve && exactCopy && isCurrentCopy(copy, currentPath)) {
        result.push({ ...currentHomeRow(copy.project), label: name });
        continue;
      }
      const cloneTarget = !pinned && exactCopy && localCloneRepo(group.repo, copy.project.launchKey, copies, knownProjects())
        ? current?.name : null;
      const isCurrent = !resolve && isCurrentCopy(copy, currentPath);
      const reason = onTarget.length ? copyUnavailableReason(copy, isCurrent) : '';
      const path = copy.computer.current ? copy.project.path : '';
      const detail = path || copy.project.githubRepo || '';
      let sub = computer.name;
      if (!onTarget.length) sub = `Run on ${computer.name}`;
      else if (isCurrent) sub = 'Current';
      else if (reason) sub = `${computer.name} · ${reason}`;
      else if (resolve) sub = `Choose folder on ${computer.name}…`;
      else if (picked) sub = detail;
      result.push({
        // Preserve a local highlight when the first linked list arrives.
        optionKey: path && !resolve ? 'local:' + path : `copy:${computer.id}:${group.key}`,
        lastRun,
        label: name,
        sub,
        disabled: Boolean(reason && !exactCopy),
        notranslate: true,
        track: 'Switch to project',
        keywords: [group.repo, ...matches.flatMap(item => [item.project.name, item.project.githubRepo, item.computer.name, item.computer.current && item.project.path])].filter(Boolean),
        title: copy.project.githubRepo || detail || computer.name,
        repo: copy.project.githubRepo || group.repo || '', cloneTarget,
        missingOnTarget: !onTarget.length,
        path,
        action: () => {
          closePalette();
          if (reason) {
            toast(`${name} on ${computer.name} · ${reason}. Your draft is here.`, { tone: 'error' });
            return;
          }
          if (resolve) return ncChooseLaunchProject({ computer, origin: copy.project, manual: true, remember: Boolean(picked), chooseFolder: onTarget.length > 1 });
          ncChooseLaunchProject({
            computer, manual: Boolean(pinned), remember: Boolean(picked),
            project: copy.project,
            key: copy.project.checkoutKey || copy.project.launchKey,
          });
        },
      });
    }
    return sortSwitchProjectRows(result);
  }
  function linkedStatusRows() {
    const filter = activeSwitchFilter();
    const showingAll = !filter;
    const statusRows = [];
    for (const computer of launchLaptops) {
      if (computer.current) continue;
      if (filter && filter.id !== computer.id) continue;
      const catalog = launchCatalogState(computer.id);
      if (catalog?.rows?.length) continue;
      const status = computer.asleep ? 'Asleep' : catalog?.offline || !computer.href ? 'Unavailable' : !catalog?.rows ? 'Loading…' : '';
      if (status) {
        statusRows.push({
          optionKey: 'status:' + computer.id,
          label: showingAll ? `${computer.name} · ${status}` : status,
          disabled: true,
        });
      }
    }
    return statusRows;
  }
  // Kept out of the query filter: a search that finds no project is exactly
  // when adding one is wanted. What was typed, a path or a name to search for,
  // is carried into the dialog.
  function addProjectRow(q, github, pinned) {
    const text = q.trim();
    const path = /^[~/.]/.test(text);
    return {
      optionKey: 'add-project',
      glyph: 'new-window',
      label: !text ? 'Add project…' : path ? `Add project ${text}` : `Add project “${text}”…`,
      track: 'Add project',
      sub: path ? 'Register a folder on this machine' : pinned ? `Run on ${pinned.name}`
        : !text ? 'Register a folder on this machine' : github ? 'Search for a folder or repo' : 'Search for a project by that name',
      action() {
        closePalette();
        if (pinned && !path && window.orcComposerAdd) window.orcComposerAdd(pinned, text);
        else openAddProject(text);
      },
    };
  }
  let repoSearch = null;
  let repoTimer;
  function searchSwitchRepos() {
    clearTimeout(repoTimer);
    repoSearch = null;
    const name = tier === 'switch-project' && repoQuery(query);
    if (!name) return;
    const search = repoSearch = {};
    repoTimer = setTimeout(async () => {
      const github = await projectRepos(name);
      if (search !== repoSearch || !dialog.open || !github.available) return;
      search.github = github;
      render();
    }, 120);
  }

  function githubAction(repo, computer) {
    const name = computer?.name || thisComputerPhrase();
    const remote = computer && !computer.current;
    const catalog = remote && launchCatalogState(computer.id);
    const projects = remote ? catalog?.rows : ncProjects();
    const uncertain = remote
      ? computer.asleep || !computer.href || !projects || catalog.offline || catalog.legacy || catalog.pending
      : switchRequest || switchFailed;
    if (uncertain) return `Check on ${name}…`;
    const matches = projects.filter(project => githubSlugOf(project).toLowerCase() === repo.name.toLowerCase());
    if (matches.length > 1) return `Choose folder on ${name}…`;
    if (matches.length) return `Use on ${name}`;
    if (!remote && repo.project) return `Check on ${name}…`;
    return `Clone to ${name}…`;
  }
  // The composer owns a pick made from home or for another computer. From
  // anywhere else a repo opens or adds its folder on this one.
  const composerPicks = ({ home, picked }) => home || Boolean(picked && !picked.current);
  function githubProjectOption(repo, github, context) {
    const { computer, picked } = context;
    const size = repoSize(repo);
    const composer = composerPicks(context) && window.orcPickComposerRepo;
    const action = composer && githubAction(repo, computer);
    return {
      optionKey: 'repo:' + repo.name.toLowerCase(),
      glyph: 'branch',
      path: repo.project,
      label: repo.name,
      track: repo.project ? 'Switch to project' : 'Add project',
      notranslate: true,
      sub: (!composer && repo.project) || [repo.private && 'Private', size && `About ${size}`, action].filter(Boolean).join(' · '),
      action() {
        closePalette();
        if (composer) composer(repo, github, computer, Boolean(picked));
        else if (repo.project && picked) ncChooseLaunchProject({ computer: picked, project: { path: repo.project }, manual: true, remember: true });
        else if (repo.project) ncSwitchProject(repo.project);
        else openAddProject(repo.name, repo, github);
      },
    };
  }

  function withLocalCloneOptions(projects, github) {
    const offered = new Set();
    return projects.flatMap(row => {
      if (!row.cloneTarget) return [row];
      const slug = row.repo.toLowerCase();
      const repo = github?.repos?.find(item => item.name.toLowerCase() === slug) || { name: row.repo };
      if (repo.project || offered.has(slug)) return [row];
      offered.add(slug);
      const label = `Clone to ${row.cloneTarget}…`;
      return [row, {
        optionKey: 'clone:' + slug,
        label, sub: repo.name, title: `${label} ${repo.name}`,
        track: 'Add project',
        action() {
          closePalette();
          const { home, current } = currentSwitch();
          if (home && current && window.orcComposerAdd) window.orcComposerAdd(current, repo.name, repo, github);
          else openAddProject(repo.name, repo, github);
        },
      }];
    });
  }

  function switchProjectGroups(local, above, context) {
    const { home, pinned, noProject, localActions } = context;
    const viaComposer = composerPicks(context);
    const linked = linkedSwitchEnabled();
    const github = repoSearch?.github;
    const repos = new Map();
    // A full reference identifies a repo even if this computer cannot search
    // GitHub. The destination will check its own access before offering a clone.
    const slug = viaComposer && githubRepoName(query);
    if (slug) repos.set(slug.toLowerCase(), { name: slug });
    for (const repo of github?.repos || []) {
      if (repo.name && (!slug || repo.name.toLowerCase() === slug.toLowerCase())) repos.set(repo.name.toLowerCase(), repo);
    }
    // A visible copy already offers the action unless it's on another
    // computer and the GitHub result can act directly on the pinned target.
    const projects = [];
    for (const row of local) {
      const key = row.repo?.toLowerCase();
      // An explicit owner/name must never activate a longer prefix match.
      // For a local list of individual paths, let the composer resolve the
      // slug, including the case of more than one matching folder.
      if (slug && (!linked || key !== slug.toLowerCase())) continue;
      if (row.missingOnTarget && repos.has(key)) {
        // Keep an exact project's position and selection when its target
        // action arrives. Other GitHub hits go under the GitHub heading.
        if (row.projectRank == null) continue;
        const option = githubProjectOption(repos.get(key), github, context);
        projects.push({ ...option, optionKey: row.optionKey, projectRank: row.projectRank });
      } else projects.push(row);
      repos.delete(key);
    }
    if (!viaComposer) {
      const paths = new Set(projects.filter(row => row.path).map(row => normPath(row.path).toLowerCase()));
      paths.add(normPath(ncCurrentProject()).toLowerCase());
      for (const [key, repo] of repos) {
        if (repo.project && paths.has(normPath(repo.project).toLowerCase())) repos.delete(key);
      }
    }
    const remote = [...repos.values()].map(repo => githubProjectOption(repo, github, context));
    const mainRows = linked ? [...withLocalCloneOptions(projects, github), ...linkedStatusRows()] : projects;
    const actions = [];
    if (linked && noProject && noProject.label.toLowerCase().includes(query.trim().toLowerCase())) {
      actions.push(noProject);
    }
    if (localActions) {
      const add = addProjectRow(query, github, home && pinned);
      // With no local match, the placeholder gives way to the first real match.
      if (remote.length && !projects.length) add.optionKey = 'add-another';
      actions.push(add);
    }
    const groups = [];
    if (mainRows.length) groups.push({ rows: mainRows });
    if (remote.length) groups.push({ label: 'GitHub', rows: remote });
    if (actions.length) groups.push({ rows: actions });
    if (above.length) groups.push({ rows: above });
    return groups;
  }

  function checkoutRows({ computer, matches, choose }) {
    // Compare calendar dates so a clock change doesn't move a run to yesterday.
    const day = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
    const today = day(new Date());
    return [...matches].sort((a, b) => (b.lastRun || 0) - (a.lastRun || 0)).map((project, index) => {
      const days = today - day(new Date(project.lastRun * 1000));
      const lastUsed = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
      const label = project.folderLabel || (computer.current && project.path) || project.name;
      return {
        label,
        track: 'Choose project folder',
        sub: project.lastRun > 0 ? `Last used ${lastUsed}` : 'No runs yet',
        optionKey: 'folder:' + (project.checkoutKey || index),
        action() { closePalette(); choose(project); },
      };
    });
  }

  let favouritePicker = null;
  function favouriteRow(run) {
    const { added, picture, choose } = favouritePicker;
    const mergedAt = new Date(run.meta.mergedAt);
    return {
      optionKey: `favourite:${run.id}`,
      label: runLabel(run),
      sub: [added(run) && 'Favourite', !Number.isNaN(+mergedAt) && relativeStamp(mergedAt)].filter(Boolean).join(' · '),
      title: run.id,
      track: 'Add favourite',
      added: added(run),
      picture: () => picture(run),
      async action() {
        const generation = openGeneration;
        const show = await choose(run);
        if (!dialog.open || generation !== openGeneration) return;
        if (!show) return toast('This run has no picture to add', { tone: 'error' });
        // Closing hands focus back to the button that opened this.
        dialog.addEventListener('close', show, { once: true });
        closePalette();
      },
    };
  }

  // A cold open starts this same request alongside the palette download.
  let switchRequest = null;
  let switchFailed = false;
  function openSwitchProjectTier(request = loadSwitchProjects(), initialQuery = '') {
    switchComputer = 'all';
    switchFailed = false;
    switchRequest = request;
    const cached = ncProjects();
    resetTier('switch-project', initialQuery);
    request.then(projects => {
      if (switchRequest !== request) return;
      switchRequest = null;
      switchFailed = !projects && !cached.length;
      if (combo.loading || projects !== cached) updateSwitchProjects();
    });
  }
  // A selectable sibling of Escape: sub-tiers lead with this so back is
  // reachable by mouse/arrow, not only the keyboard shortcut. `back:true` keeps
  // it out of the default selection so Enter never triggers it accidentally,
  // and out of the result count so a filtered-to-empty tier still reads "No
  // results". The footer already documents the esc shortcut, so no `sub` hint.
  function backRow() {
    return { optionKey: 'back', label: 'Back', glyph: 'back', back: true, action: pop };
  }
  // Runs listed in the palette read as project sections — a row otherwise
  // carries only its run id, so which project it belongs to is invisible here.
  // Key, label and order come from the sidebar's group-by helpers, so the two
  // surfaces can never disagree about a project's name or position. Query
  // ranking is stable, so substring hits lead and recency order survives inside
  // each project.
  // A single-project install gets no project header — splitting one project
  // into a section it can never be compared against is pure noise, and for
  // screen readers a redundant group landmark per palette open.
  // <orc-combobox> draws every option it is given, and a long history holds
  // thousands of runs, so a list of runs passes `limit` to hand over its best
  // matches and one row that counts the rest.
  const RUN_ROWS = 50;
  function projectGroups(source, q, toRow, limit = Infinity) {
    const ranked = q
      ? source.map(r => ({ r, rank: queryRank(r, q) })).filter(x => x.rank >= 0)
        .sort((a, b) => a.rank - b.rank).map(x => x.r)
      : source;
    const more = Math.max(0, ranked.length - limit);
    const countRow = more ? [{ key: 'more', label: null, rows: [{
      label: `${more} more ${more === 1 ? 'run' : 'runs'}`, sub: 'Keep typing to narrow the list', disabled: true,
    }] }] : [];
    const order = projectOrderKeys();
    const groups = new Map();
    ranked.slice(0, limit).forEach(r => {
      const project = runProject(r);
      if (!groups.has(project.key)) {
        groups.set(project.key, { key: project.key, label: project.label, rows: [] });
      }
      groups.get(project.key).rows.push(toRow(r));
    });
    const built = [...groups.values()];
    if (built.length < 2) return [...built.map(group => ({ ...group, label: null })), ...countRow];
    return [...built.sort((a, b) => {
      const ai = order.indexOf(a.key), bi = order.indexOf(b.key);
      if (ai !== -1 || bi !== -1) return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
      // runs with no recorded repo path are a catch-all, so they read last
      if ((a.key === 'other') !== (b.key === 'other')) return a.key === 'other' ? 1 : -1;
      return a.label.localeCompare(b.label);
    }), ...countRow];
  }
  // Below the title matches, the runs found by what is inside them, each saying
  // where. A run that matched by title stays up there, once.
  function insideGroups(q) {
    if (typeof contentResult !== 'function') return [];
    const result = contentResult(q);
    const byId = new Map(runs.map(r => [r.id, r]));
    const titled = { has: id => queryRank(byId.get(id), q) === 0 };
    const options = { known: byId, exclude: titled };
    const { hits: shown, count } = insideHits(result, { ...options, limit: insideLimit || PALETTE_INSIDE_ROWS });
    const pending = result.status === 'loading' || !!result.indexing;
    if (!pending && !count) return [];
    const groupRows = shown.map(hit => ({ ...runRow(byId.get(hit.id)), optionKey: `inside:${hit.id}`, sub: whereText(hit) }));
    const more = count - shown.length;
    if (more > 0) groupRows.push({
      optionKey: 'inside-more', label: moreText(more), track: 'Show more matching runs',
      action: async () => {
        const generation = openGeneration;
        try {
          const fresh = await nextInsideHits(q, options, shown);
          if (!dialog.open || generation !== openGeneration || tier !== 'runs' || q !== contentQuery(query)) return;
          insideLimit = Math.max(insideLimit, shown.length + fresh.length);
          render();
          if (fresh.length) {
            const index = rows.findIndex(row => row.optionKey === `inside:${fresh[0].id}`);
            if (index >= 0) combo.setActive(index, true);
          }
        } catch {
          toast('Could not load more runs. Try again.');
        }
      },
    });
    if (pending) groupRows.push({ optionKey: 'inside-status', label: insideHeading(result, count), disabled: true });
    return [{ key: 'inside', label: 'Found inside runs', rows: groupRows }];
  }
  // The runs listed by title: a run found inside whose title only matches
  // loosely goes to the content group instead, where it says what matched.
  function titledRuns(q) {
    const result = typeof contentResult === 'function' ? contentResult(q) : null;
    const insideIds = new Set(result ? result.hits.map(hit => hit.id) : []);
    return runs.filter(r => (insideIds.has(r.id) ? queryRank(r, q) === 0 : true));
  }
  // Commands this viewer ran from the root, most recent first, kept in this
  // browser only: a convenience, so a blocked store just means no reordering.
  const RECENT_KEY = 'orcPaletteRecent';
  const RECENT_ROWS = 4;
  const recentKey = row => row.track || row.label;
  function recentCommands() {
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(saved) ? saved.filter(key => typeof key === 'string') : [];
    } catch { return []; }
  }
  function rememberCommand(row) {
    try {
      const key = recentKey(row);
      localStorage.setItem(RECENT_KEY, JSON.stringify([key, ...recentCommands().filter(k => k !== key)].slice(0, 20)));
    } catch {}
  }
  // Settings found by name, through the index Settings' own search uses. The
  // index lasts until the palette closes or a fresh config arrives.
  const SETTING_ROWS = 5;
  const ROOT_RUN_ROWS = 5;
  let settingsIndex = null;
  let indexedConfig;
  function paletteSettings() {
    const data = cachedConfigData();
    if (settingsIndex && indexedConfig === data?.config) return settingsIndex;
    try {
      settingsIndex = buildSettingsIndex(data ? { settingsData: data } : {});
      indexedConfig = data?.config;
      return settingsIndex;
    } catch {
      return [];
    }
  }
  function settingRows(q, preferredId) {
    if (q.length < 2) return [];
    try {
      // Only a setting each typed word names: the start of a word in its title
      // or its keywords. Fuzzy and typo matches are for the Settings page; here
      // "set" bringing up "Search runs" is noise. A card made once per project,
      // plugin, theme or shortcut shares its keywords with all the others
      // ("ship action" on every project), so it needs its own name.
      const perEntry = /^(project|plugin|theme|shortcut)-/;
      const starts = (text, word) => String(text || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(word));
      // The Themes page and each theme on it have commands of their own.
      const named = ({ item }) => !item.href?.startsWith('#themes')
        && q.split(/\s+/).filter(Boolean).every(word => starts(item.title, word)
          || (!perEntry.test(item.id) && (item.keywords || []).some(k => starts(k, word))));
      const hits = searchSettingsIndex(paletteSettings(), q).flatHits.filter(named);
      if (preferredId) {
        const index = hits.findIndex(({ item }) => item.id === preferredId);
        if (index > 0) hits.unshift(...hits.splice(index, 1));
      }
      return hits.slice(0, SETTING_ROWS).map(({ item, titleRanges }) => ({
        optionKey: `setting:${item.id}`,
        setting: item, titleRanges,
        label: item.title,
        sub: item.sectionLabel ? `Settings › ${item.sectionLabel}` : 'Settings',
        track: 'Open setting',
        action: () => { closePalette(); openSettingItem(item); },
      }));
    } catch {
      return [];
    }
  }
  function buildGroups(switchContext) {
    const q = query.trim().toLowerCase();
    // A match at the start of the label, then at the start of a word, beats one
    // inside a word: typing "view" means View activity, not Activity in review.
    // The sort is stable, so declaration order still breaks ties.
    const textRank = text => {
      const l = text.toLowerCase();
      if (l.startsWith(q)) return 0;
      for (let i = l.indexOf(q); i > 0; i = l.indexOf(q, i + 1)) {
        if (!/[\p{L}\p{N}]/u.test(l[i - 1])) return 1;
      }
      return l.includes(q) ? 2 : -1;
    };
    // A row's keywords are other names for it, so "light mode" finds Toggle
    // dark mode… and ranks as if the label had said it.
    const matchRank = row => {
      const labelRank = textRank(row.label);
      const keywordRank = (row.keywords || []).map(textRank).filter(rank => rank >= 0)
        .reduce((a, b) => Math.min(a, b), Infinity);
      if (tier === 'switch-project') return labelRank >= 0 ? labelRank : 3 + keywordRank;
      return labelRank >= 0 ? Math.min(labelRank, keywordRank) : keywordRank;
    };
    // Among equally good matches, the commands used most recently lead.
    const recent = recentCommands();
    // Even an old history entry must not put Clear ahead of Open for "merge queue".
    const recency = row => { const at = row.searchOnly ? -1 : recent.indexOf(recentKey(row)); return at === -1 ? Infinity : at; };
    const filterRows = list => q
      ? list.map(row => ({ row, rank: row.projectRank ?? matchRank(row), used: recency(row) }))
        .filter(x => x.rank !== Infinity)
        .sort((a, b) => a.rank - b.rank || (a.used === b.used ? 0 : a.used < b.used ? -1 : 1))
        .map(({ row }) => row)
      : list.filter(row => !row.searchOnly);
    // Back is navigation, not a result, so it survives every query — filtering
    // it out would strand a mouse user in a sub-tier with nothing to click.
    // At the floor there is nothing above to go back to, so the row would
    // point at a tier the user never opened.
    const above = tier !== floorTier ? [backRow()] : [];
    const subTier = tierRows => [{ label: null, rows: [...above, ...filterRows(tierRows)] }];
    if (tier === 'runs') {
      // With a query, Back follows the results, so the best match is the one
      // selected and Enter opens it.
      const results = projectGroups(q ? titledRuns(q) : runs, q, r => runRow(r, { q }), RUN_ROWS);
      if (q) results.push(...insideGroups(q));
      const back = { label: results.length ? null : q ? 'No matching runs' : 'No runs yet', rows: above };
      return q ? [...results, back] : [back, ...results];
    }
    if (tier === 'favourite') return [...projectGroups(favouritePicker.runs, q, favouriteRow, RUN_ROWS), { rows: above }];
    if (tier === 'games') return subTier(gamePickerRows());
    if (tier === 'game-actions' && gameChoice) return subTier(gameActions());
    if (tier === 'project') return subTier(projectRows());
    if (tier === 'checkout') return [{
      label: `Folders on ${checkoutPicker.computer.name}`, rows: checkoutRows(checkoutPicker),
    }];
    if (tier === 'merge-queue' || tier === 'clear-merge-queue') {
      const projects = queueProjectRows(tier === 'clear-merge-queue');
      return subTier(projects.length ? projects : [{ label: 'No projects with runs yet', disabled: true }]);
    }
    if (tier === 'open-github') {
      const projects = githubProjectRows();
      return subTier(projects.length ? projects : [{ label: 'No projects have a GitHub origin remote', disabled: true }]);
    }
    if (tier === 'switch-project') {
      const context = switchContext || currentSwitch();
      const source = linkedSwitchEnabled() ? linkedSwitchProjectRows(context) : switchProjectRows(context);
      if (q) {
        for (const row of source) {
          if (row.optionKey === 'no-project' || !exactProjectName(row.label)) continue;
          row.projectRank = row.currentHome ? -2 : -1;
        }
      }
      return switchProjectGroups(filterRows(source), above, context);
    }
    if (tier === 'theme') return subTier(themeRows());
    if (tier === 'private-plugin') {
      return subTier(installerPrivatePlugins.map(plugin => ({
        label: plugin.name, sub: `Zip it into Downloads as ${plugin.id}.zip`, track: 'Download private plugin',
        action: () => { closePalette(); downloadPrivatePlugin(plugin); },
      })));
    }
    if (tier === 'basics-accent') return subTier(basicsAccentRows());
    if (tier === 'copy-run') {
      const run = currentRun();
      return subTier(run ? runCopyRows(run, resolvePrUrls(run.meta || {}).urls) : []);
    }
    if (tier === 'status') {
      const run = currentRun();
      return subTier(run ? statusRows(run) : []);
    }
    if (tier === 'link-type') {
      return subTier(linkTypeRows());
    }
    if (tier === 'link-ticket') {
      const run = currentRun();
      return subTier(run ? ticketTierRows(run) : []);
    }
    if (tier === 'link-target') {
      const run = currentRun();
      const source = runs.filter(r => r.id !== run?.id);
      const groups = projectGroups(source, q, r => linkTargetRow(run, r), RUN_ROWS);
      const currentProjectKey = run ? runProject(run).key : null;
      const currentProjectIndex = groups.findIndex(group => group.key === currentProjectKey);
      if (currentProjectIndex > 0) groups.unshift(groups.splice(currentProjectIndex, 1)[0]);
      return [{ label: null, rows: above }, ...groups];
    }
    // root: labelled groups, all filtered and ranked by the same query. The
    // active run's own group keeps commands like Link PR one keystroke away.
    const activeRun = currentRun();
    const groups = [];
    const commands = rootCommandRows(q);
    // A late plugin or availability check can shift every command below it.
    // Keep the highlighted command, even if two plugins use the same label.
    const occurrences = new Map();
    for (const command of commands) {
      const count = (occurrences.get(command.label) || 0) + 1;
      occurrences.set(command.label, count);
      command.optionKey = `command:${count}:${command.label}`;
    }
    // Promote recent commands from the visible list instead of duplicating them.
    let matches = filterRows(commands);
    if (!q) {
      const used = recent.map(key => matches.find(row => recentKey(row) === key)).filter(Boolean).slice(0, RECENT_ROWS);
      if (used.length) {
        groups.push({ label: 'Recently used', rows: used });
        matches = matches.filter(row => !used.includes(row));
      }
    }
    if (activeRun) groups.push({ label: 'Current run', rows: filterRows(currentRunRows(activeRun)) });
    groups.push({ label: 'Commands', rows: matches });
    const preferredSetting = q === 'plugins' ? 'plugins-hub' : null;
    const settings = { label: 'Settings', rows: settingRows(q, preferredSetting) };
    if (preferredSetting && settings.rows[0]?.setting.id === preferredSetting) groups.unshift(settings);
    else groups.push(settings);
    // Typing at the root also finds a few runs by title, short of Search runs.
    if (q) groups.push({ label: 'Runs', rows: runs.map(r => ({ r, rank: queryRank(r, q) })).filter(x => x.rank >= 0)
      .sort((a, b) => a.rank - b.rank).slice(0, ROOT_RUN_ROWS).map(({ r }) => runRow(r, { project: true, q })) });
    return groups.filter(g => g.rows.length);
  }
  function paintProjectActions(context) {
    const none = $('cmdk-no-project');
    const create = $('cmdk-new-project');
    none.hidden = !context?.noProject;
    none.title = context?.noProject?.sub || '';
    none.onclick = context?.noProject?.action || null;
    const remotePin = context?.pinned && !context.pinned.current;
    create.hidden = !context?.localActions || remotePin || isOtherComputerWindow();
    const visible = !none.hidden || !create.hidden;
    $('cmdk-project-actions').hidden = !visible;
    $('cmdk-hints').toggleAttribute('data-project-actions', visible);
  }
  $('cmdk-new-project').addEventListener('click', () => {
    closePalette();
    openNewProject(query.trim());
  });

  function render(resetSelection = false) {
    const showingCode = tier === 'owner-code';
    const pickingAccent = tier === 'basics-accent';
    const detailed = detailedTier();
    dialog.toggleAttribute('compact', !detailed);
    combo.toggleAttribute('detailed', detailed);
    if (pickingAccent) combo.setAttribute('basics-accent', '');
    else combo.removeAttribute('basics-accent');
    if (tier === 'switch-project') combo.setAttribute('switch-project', '');
    else combo.removeAttribute('switch-project');
    combo.toggleAttribute('favourites', tier === 'favourite');
    combo.hidden = showingCode;
    $('cmdk-owner').hidden = !showingCode;
    $('cmdk-escape').textContent = tier === floorTier ? 'Close' : 'Back';
    if (resetSelection) settingError = '';
    const error = tier === 'switch-project' && switchFailed ? 'Could not load projects. Reopen to retry.' : settingError;
    $('cmdk-error').textContent = error;
    $('cmdk-error').hidden = !error;
    $('cmdk-hints').toggleAttribute('data-error', Boolean(error));
    $('cmdk-scope').hidden = tier !== 'root' || Boolean(error);
    $('cmdk-preview-hint').hidden = !pickingAccent;
    paintComputersBar();
    const switchContext = tier === 'switch-project' ? currentSwitch() : null;
    paintProjectActions(switchContext);
    if (showingCode) { crumb.hidden = true; return; }
    if (resetSelection) projectSelectionMoved = false;
    // A missing first list is different from a search with no matches. Enter
    // must not open Add project while the user's project is still on its way.
    if (tier === 'switch-project' && switchRequest && !ncProjects().length
      && isShowingLocalActions() && !launchLaptops.some(item => launchCatalogState(item.id)?.rows?.length)) {
      combo.loading = true;
      crumb.hidden = false;
      showPaletteSearch(true);
      return;
    }
    const groups = buildGroups(switchContext);
    // The combobox preserves option IDs across updates; a new query or tier
    // starts at its first result instead of retaining a previous hover.
    // Follow a late exact match or newer project until the user picks a row.
    const exactArrived = groups[0]?.rows[0]?.projectRank != null && rows[0]?.projectRank == null;
    const newestArrived = tier === 'switch-project' && !query.trim()
      && groups[0]?.rows.find(row => !row.disabled)?.optionKey !== rows.find(row => !row.disabled)?.optionKey;
    const selectFirstRun = tier === 'runs' && (resetSelection || !rows.some(row => row.run));
    const resetOptions = resetSelection || (!projectSelectionMoved && (exactArrived || newestArrived));
    if (resetOptions && combo.options.length) combo.options = [];
    // A Back row is an escape hatch, not the thing Enter should do — the
    // element makes the first enabled option active, so Back sorts last.
    rows = groups.flatMap(g => g.rows).sort((a, b) => (a.back ? 1 : 0) - (b.back ? 1 : 0));
    rowsById.clear();
    rows.forEach((row, index) => rowsById.set(optionIdOf(row, index), row));
    if (tier === 'switch-project') {
      $('cmdk-count').textContent = '';
      // Refresh the actions above, but keep unchanged options under the pointer.
      // Replacing a pressed row on a laptop poll costs the user their click.
      const key = JSON.stringify(groups, ['rows', 'optionKey', 'label', 'sub', 'disabled', 'title', 'path', 'glyph']);
      if (!resetOptions && !combo.loading && key === switchResultsKey) {
        showPaletteSearch(true);
        return;
      }
      switchResultsKey = key;
    } else if (detailed) {
      const count = tier === 'runs' ? rows.filter(row => row.run).length
        : tier === 'favourite' ? rows.filter(row => row.picture).length
        : rows.length;
      const truncated = groups.some(g => g.key === 'more') || rowsById.has('key:inside-more');
      $('cmdk-count').textContent = !count && rowsById.has('key:inside-status') ? 'Searching…'
        : tier === 'favourite' && !query.trim() ? ''
        : tier === 'runs' && (!query.trim() || truncated) ? `${count} shown`
        : query.trim() ? (count === 1 ? '1 match' : `${count} matches`) : `${count} commands`;
    }
    // buildGroups() already filtered against the current tier and query, which
    // knows more than a substring match over one row can. Carrying the query as
    // a keyword tells the element's own filter that the row already matched, so
    // this filter stays the authoritative one.
    // A project may appear in a large linked list. Index the rows once
    // instead of scanning the whole list for each comparison, ID and title.
    const order = new Map(rows.map((row, index) => [row, index]));
    // Replacing the options scrolls the highlight into view. If the user
    // scrolled away from it, a background refresh shouldn't pull them back.
    const previous = combo.activeOption;
    let keepTop;
    if (previous) {
      const row = previous.getBoundingClientRect(), list = scroller.getBoundingClientRect();
      if (row.bottom <= list.top || row.top >= list.bottom) keepTop = scroller.scrollTop;
    }
    combo.options = groups.map((g, gi) => ({
      id: `cmdk-group-${gi}`,
      label: g.label || '',
      options: [...g.rows].sort((a, b) => order.get(a) - order.get(b)).map(row => ({
        id: optionIdOf(row, order.get(row)),
        label: row.active ? `${row.label} ✓` : row.label,
        description: [row.sub || row.hint, row.active && !row.basicsAccent ? '(current)' : ''].filter(Boolean).join(' · ') || undefined,
        keywords: query ? [query] : undefined,
        disabled: row.disabled || undefined,
      })),
    }));
    if (keepTop != null && previous.dataset.optionId === combo.activeOption?.dataset.optionId) scroller.scrollTop = keepTop;
    // Back leads the unfiltered list and can be the only choice while we
    // search inside runs. Preview the first real match when it arrives.
    if (selectFirstRun && rows[0]?.run) combo.setActive?.(groups[0].rows[0]?.back ? 1 : 0, false);
    if (combo.loading) {
      combo.loading = false;
      resultsReady(tier === 'switch-project' && switchFailed);
    }
    crumb.hidden = tier === 'root';
    if (tier === 'checkout') {
      const { computer, origin } = checkoutPicker;
      crumb.textContent = `Choose folder on ${computer.name}`;
      combo.setAttribute('label', githubSlugOf(origin) || origin.name);
      combo.setAttribute('placeholder', '');
      combo.setAttribute('aria-label', `Folders on ${computer.name}`);
      return;
    }
    if (tier === 'root' || tier === 'switch-project') {
      showPaletteSearch(tier === 'switch-project');
      return;
    }
    crumb.textContent = tier === 'favourite' ? 'Add favourite' : tier === 'games' ? 'Choose a game scene' : tier === 'game-actions' ? gameChoice.launch.title : tier === 'runs' ? 'Search runs' : tier === 'project' ? 'Filter by project'
      : tier === 'merge-queue' ? 'Open merge queue — Choose project'
      : tier === 'clear-merge-queue' ? 'Clear merge queue — Choose project'
      : tier === 'open-github' ? 'Open on GitHub — Choose project'
      : tier === 'theme' ? 'Toggle dark mode'
      : tier === 'private-plugin' ? 'Download private plugin'
      : tier === 'basics-accent' ? 'Basics accent'
      : tier === 'copy-run' ? 'Copy from run'
      : tier === 'status' ? 'Change status' : tier === 'link-type' ? 'Link run…'
      : tier === 'link-ticket' ? 'Link run — Ticket'
      : tier === 'link-target' ? `Link run — ${LINK_TYPE_LABELS[linkFlowType] || ''}` : '';
    combo.setAttribute('placeholder', tier === 'runs' || tier === 'favourite' ? 'Search runs…' : tier === 'project' ? 'Search projects…'
      : tier === 'merge-queue' || tier === 'clear-merge-queue' || tier === 'open-github' ? 'Search projects…'
      : tier === 'basics-accent' ? 'Filter colours…'
      : tier === 'theme' ? 'Filter themes…' : tier === 'status' ? 'Filter statuses…'
      : tier === 'link-type' ? 'Choose a link type…' : tier === 'link-target' ? 'Search runs to link…'
      : tier === 'link-ticket' ? 'Search tickets…'
      : tier === 'private-plugin' ? 'Search plugins…'
      : 'Search actions…');
    combo.setAttribute('aria-label', tier === 'project' ? 'Search projects to filter by'
      : tier === 'favourite' ? 'Search merged runs to add a favourite'
      : tier === 'merge-queue' || tier === 'clear-merge-queue' ? 'Search projects for merge queue'
      : tier === 'open-github' ? 'Search projects to open on GitHub'
      : tier === 'basics-accent' ? 'Filter Basics accent colours'
      : tier === 'copy-run' ? 'Search what to copy from this run'
      : 'Search runs or commands');
  }
  // Rows built from runs, tickets, projects or saved views carry a `track`
  // name so their user-content label never reaches usage analytics.
  function runAt(id) {
    const row = rowByOptionId(id);
    if (!row || row.disabled || !row.action) return;
    trackUsage('palette.command', `Palette › ${row.track || row.label}`, { tier });
    if (row.optionKey?.startsWith('command:') && !row.searchOnly) rememberCommand(row);
    // Remember the command, not its index: running it can change the recent order.
    const parent = { tier, query, label: row.label, optionKey: row.optionKey };
    row.action();
    if (!row.back && tier !== parent.tier) parents.push(parent);
  }
  function resetTier(next, initialQuery = '') {
    clearProjectPreview();
    if (next === floorTier) parents.length = 0;
    dialog.toggleAttribute('checkout', next === 'checkout');
    if (combo.input) combo.input.readOnly = next === 'checkout';
    if (next === 'checkout') combo.setAttribute('checkout', '');
    else {
      checkoutPicker = null;
      combo.removeAttribute('checkout');
      combo.removeAttribute('label');
    }
    if (tier === 'owner-code' && next !== tier) { ownerCodeGeneration++; ownerCode = ''; }
    if (tier === 'basics-accent' && next !== 'basics-accent') endAccentPreview();
    if (tier === 'theme' && next !== 'theme') endThemeModePreview();
    insideLimit = 0;
    tier = next; query = initialQuery; combo.value = initialQuery;
    // Back is below every project. Keep it beside the query on phones when
    // the switcher was opened from commands, and Cancel on a direct open.
    const back = tier === 'switch-project' && tier !== floorTier;
    $('cmdk-cancel').textContent = back ? 'Back' : 'Cancel';
    $('cmdk-cancel').onclick = back ? pop : closePalette;
    searchSwitchRepos();
    render(true);
    focusPaletteInput();
  }
  function focusPaletteInput() {
    requestAnimationFrame(() => {
      if (!dialog.open) return;
      if (tier === 'owner-code') {
        ($('cmdk-owner-copy').disabled ? $('cmdk-owner-back') : $('cmdk-owner-copy')).focus();
      } else {
        combo.focus();
      }
    });
  }
  // Escape returns to the parent tier, or closes at the floor. Backspace
  // only goes back when the input is already empty.
  function pop() {
    if (tier === floorTier) return closePalette();
    const parent = parents.pop();
    resetTier(parent?.tier ?? floorTier, parent?.query);
    if (!parent) return;
    const index = rows.findIndex(row => row.label === parent.label && row.optionKey === parent.optionKey);
    if (index >= 0) combo.setActive?.(index, true);
    if (query) combo.input?.select?.();
  }
  const openPaletteAt = (initialTier, projects) => {
    const preopened = dialog.dataset?.loadingPalette === '1';
    if (dialog.dataset) delete dialog.dataset.loadingPalette;
    const initialQuery = preopened ? (combo.value || '') : '';
    if (!preopened && dialog.open) { closePalette(); return; }
    const generation = ++openGeneration;
    if (!dialog.open) dialog.show();
    floorTier = initialTier;
    settingsIndex = null;
    if (initialTier === 'switch-project') {
      return openSwitchProjectTier(projects, initialQuery);
    }
    resetTier(initialTier, initialQuery);
    if (initialTier === 'checkout' || initialTier === 'favourite') return;
    (async () => {
      try {
        await Promise.all([refresh({ force: true }), ncFetchProjects().catch(() => {}), loadInstallerAvailability(), loadDemoAvailability(), loadMcpAccess(), loadPrivateOrigin()]);
      } catch (_) {
        // The palette's local commands remain useful while the viewer is
        // disconnected. refresh() owns connection-state reporting.
      }
      if (!dialog.open || generation !== openGeneration || tier === 'switch-project') return;
      render();
      if (tier !== 'owner-code') focusPaletteInput();
    })();
  };
  const openPalette = () => { openPaletteAt('root'); };
  const closePalette = () => {
    closeRowMenu();
    endAccentPreview();
    endThemeModePreview();
    openGeneration++;
    ownerCodeGeneration++;
    ownerCode = '';
    if (dialog.dataset) delete dialog.dataset.loadingPalette;
    // Not close(), which leaves `open` set for another frame: ⌘K straight after
    // Escape would find the palette open and only close it again.
    dialog.open = false;
  };
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    clearProjectPreview();
    clearTimeout(repoTimer);
    repoSearch = null;
    if (tier === 'checkout' || tier === 'switch-project') {
      checkoutPicker = null;
      switchRequest = null;
      switchResultsKey = '';
      // Avoid laying out the old list under the next dialog's initial focus.
      combo.options = [];
      rows = [];
      rowsById.clear();
    }
    if (accentPreviewing || themeModePainted !== null) closePalette();
  });
  orcRegisterOverlayCloser('cmdk', closePalette);
  // Stable entry point shared by browser shortcuts and Orc.app's native menu.
  window.orcOpenCommandPalette = openPalette;
  window.orcShowGameActions = (run, launch) => {
    openPaletteAt('root');
    chooseGame(run, launch);
  };
  // Control tab's "Link run…" button jumps straight to the type tier — the
  // hash already names the current run, so currentRun() resolves the same way.
  window.orcOpenLinkRunPalette = () => openPaletteAt('link-type');
  // Project home's "Switch project" button opens the same tier the root
  // command does, so there is one project switcher, not two. A closed palette
  // opens straight on the tier, making it the floor, so Escape closes rather
  // than dropping the user into a root list they never asked for. An
  // already-open palette just changes tier — closing and reopening would drop
  // the field, and its floor stays wherever the user opened it. A dialog shown
  // by secondary-screens.js while this module loaded is not open yet in that
  // sense: openPaletteAt takes it over, keeping what was typed meanwhile.
  window.orcOpenSwitchProjectPalette = projects => {
    if (dialog.open && dialog.dataset?.loadingPalette !== '1') {
      if (floorTier === 'checkout') floorTier = 'switch-project';
      else if (tier === floorTier && tier !== 'switch-project') parents.push({ tier, query });
      openSwitchProjectTier();
    } else openPaletteAt('switch-project', projects);
  };
  // Home's picker for a favourite: runs on the left, their pictures beside them.
  window.orcOpenFavouritePalette = picker => {
    favouritePicker = picker;
    openPaletteAt('favourite');
  };
  window.orcOpenCheckoutPalette = picker => {
    const open = () => {
      if (picker.current && !picker.current()) return;
      checkoutPicker = picker;
      openPaletteAt('checkout');
    };
    // A fast catalog can answer during the project palette's close animation.
    if (dialog.open && dialog.dataset?.loadingPalette !== '1') {
      if (tier === 'switch-project') dialog.addEventListener('close', open, { once: true });
      return;
    }
    open();
  };
  // Arrows, Home, End, Enter and the aria-activedescendant that follows them
  // belong to <orc-combobox>; Backspace-to-pop is this palette's own tier idiom.
  combo.addEventListener('input', () => { insideLimit = 0; query = combo.value; searchSwitchRepos(); render(true); });
  // Content matches arrive after the title matches; drawing them keeps the
  // selection where it was.
  if (typeof onContentResults === 'function') onContentResults(term => { if (dialog.open && tier === 'runs' && term === contentQuery(query)) render(); });
  combo.addEventListener('keydown', event => {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) || event.composedPath()[0] !== combo.input) return;
    if (tier === 'switch-project') projectSelectionMoved = true;
    if (combo.activeOption?.offsetHeight > scroller.clientHeight) revealSelection();
  });
  let pointerPosition = null;
  let hoverTimer;
  combo.addEventListener('keydown', () => clearTimeout(hoverTimer), true);
  combo.addEventListener('pointerdown', () => clearTimeout(hoverTimer), true);
  // WebKit can send its first mouse move at the last tap when a key scrolls
  // the list. That pointer is already parked, just like a stationary mouse.
  combo.addEventListener('pointerup', event => {
    if (event.pointerType === 'touch') pointerPosition = { x: event.clientX, y: event.clientY };
  });
  document.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const headingRight = pointerPosition && event.clientX > pointerPosition.x;
    const moved = pointerPosition
      ? event.clientX !== pointerPosition.x || event.clientY !== pointerPosition.y
      : true;
    pointerPosition = { x: event.clientX, y: event.clientY };
    // Replacing results beneath a parked pointer must not change selection.
    if (!moved && event.composedPath().includes(combo)) event.stopPropagation();
    // A diagonal trip to a switch crosses other results. Only highlight one
    // of them if the pointer stops there instead of reaching the preview.
    if (hoverTimer) clearTimeout(hoverTimer);
    if (headingRight && dialog.open && tier === 'root' && !narrow?.matches) {
      const option = event.composedPath().find(node => node.dataset?.optionId);
      if (option && option !== combo.activeOption && preview.querySelector('[data-setting]')) {
        event.stopPropagation();
        hoverTimer = setTimeout(() => {
          if (option.isConnected && option.getAttribute('aria-disabled') !== 'true') combo.setActive(Number(option.dataset.index), false);
        }, 150);
      }
    }
    if (moved && tier === 'switch-project' && event.composedPath().some(node => node.dataset?.optionId)) {
      projectSelectionMoved = true;
    }
  }, true);
  combo.addEventListener('activate', e => { runAt(e.detail.id); });

  // A row's `menu` holds its secondary actions, opened by right-click or the
  // keyboard's context-menu keys. The menu is a popover so it paints above the
  // modal palette without leaving it.
  const rowMenu = $('cmdk-menu');
  let rowMenuItems = [];
  function closeRowMenu({ refocus = false } = {}) {
    if (rowMenu.hidden) return;
    hideContextMenu(rowMenu);
    if (refocus) focusPaletteInput();
  }
  function openRowMenu(option, x, y) {
    const row = rowByOptionId(option.dataset.optionId);
    if (!row || !row.menu || row.disabled) return false;
    rowMenuItems = row.menu;
    rowMenu.setAttribute('aria-label', `${row.label} options`);
    rowMenu.innerHTML = row.menu.map((item, index) => `<button type="button" role="menuitem" data-index="${index}">${esc(item.label)}${item.sub ? `<span class="run-menu-sub">${esc(item.sub)}</span>` : ''}</button>`).join('');
    placeContextMenu(rowMenu, option, x, y);
    return true;
  }
  combo.addEventListener('contextmenu', event => {
    const option = event.composedPath().find(node => node.dataset && node.dataset.optionId !== undefined);
    if (option && openRowMenu(option, event.clientX, event.clientY)) event.preventDefault();
  });
  rowMenu.addEventListener('click', event => {
    const item = rowMenuItems[Number(event.target.closest('[data-index]')?.dataset.index)];
    if (!item) return;
    closeRowMenu();
    trackUsage('palette.command', `Palette › ${item.track || item.label}`, { tier });
    item.action();
  });
  bindContextMenu(rowMenu, closeRowMenu);
  combo.addEventListener('keydown', e => {
    if (accentPreviewing && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
      && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      accentModePreview = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      previewThemeMode(accentModePreview);
      trackUsage('palette.command', 'Palette › Preview light/dark mode', { tier, mode: accentModePreview });
      return;
    }
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      const active = combo.shadowRoot?.querySelector('[role="option"][aria-selected="true"]');
      if (active && openRowMenu(active)) e.preventDefault();
      return;
    }
    if (e.key === 'Backspace' && !combo.value && tier !== 'root') { e.preventDefault(); pop(); }
  });
  // Escape on a modal dialog is exposed as `cancel`, including in Orc.app's
  // WKWebView. Own it so a child tier goes back while root closes reliably.
  dialog.addEventListener('cancel', e => { e.preventDefault(); pop(); });
  // orc-combobox swallows Escape's keydown itself (so its own listbox logic
  // stays in charge) and re-dispatches a non-bubbling `cancel` on itself —
  // it never reaches the dialog above. Listen here too, same pop().
  combo.addEventListener('cancel', () => { pop(); });
  // Fires even with an input/textarea focused — modifier-based, not a bare key.
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && dialog.open && (tier === 'owner-code')) {
      e.preventDefault(); pop(); return;
    }
    const palette = shortcutMatches('command-palette', e);
    if (!palette && !shortcutMatches('switch-project', e)) return;
    e.preventDefault();
    if (palette) window.orcOpenCommandPalette();
    else window.orcOpenSwitchProjectPalette();
  });
}
