import { orcRegisterOverlayCloser, reflectRunChange } from './panel-navigation.js';
import { resolvePrUrls } from './pr-badge.js';
import { cachedConfigData, normPath } from './config-data.js';
// orc-ui: Command palette (Cmd/Ctrl+K).

import { ncCurrentProject, ncFetchProjects, ncProjectName, ncProjects, ncSwitchProject, refresh, syncSettingsPowerMode } from './activity.js';
import { openQueueModeModal } from './queue-mode-modal.js';
import { STATUS_VALUES, forkIntoComposer } from './control.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { $, CHAT_KEY, LINK_TYPE_LABELS, POWER_MODES, RUN_MODE_LABEL, announce, applyStatusPatch, esc, fileUrl, isReadOnlyRun, isShipReady, powerMode, runs, previewThemeMode, setPowerMode, setThemeMode, syncOpenArtifactThemes, themeMode, toast, tabsFor } from './core.js';
import { clearMergeQueue, openAddProject, openCancel, openLinkPr, openQueueDialog, patchRun, postLinkAction, postOpenTerminal, postProjectScript, resumeId } from './dialogs.js';
import { openAdjacentRun, projectOrderKeys, queryRank, rememberSettle, runProject, selectProjectFilter } from './filters.js';
import { runAction, runActionCopy, runActionItems } from './run-actions.js';
import { renderedRunTabs } from './artifact.js';
import { buildSettingsIndex, openSettingItem, searchSettingsIndex } from './settings-search.js';
import { PALETTE_INSIDE_ROWS, contentQuery, contentResult, insideHeading, insideHits, nextInsideHits, moreText, onContentResults, whereText } from './run-content-search.js';
import { animationsOff, onReducedMotionChange, setAnimationsOff, systemReducedMotion } from './motion.js';
import { openYearInReview, skillsCommands } from './secondary-screens.js';
import { openFeedback } from './feedback.js';
import { focusSettingsHeading } from './settings.js';
import { requestSettingsSpotlight } from './settings-state.js';
import { syncInstructionsFromCommand } from './instructions.js';
import { TICKET_STATUS_LABELS } from './tickets.js';
import { currentMuteSoundRow, saveSoundsEnabled } from './sound-mute.js';
import { trackUsage } from './usage-tracking.js';
import { shortcutHint, shortcutMatches } from './shortcuts.js';
import { configurablePlugins, pluginCommands } from './app-plugins.js';
import { focusModeOn, setFocusMode } from './focus-mode.js';
import { openQaBrowser } from './qa-launch.js';
import { requestPluginGitInstall } from './plugin-settings.js';
import { downloadPrivatePlugin, formatBytes, revealInFinder } from './finder.js';
import {
  basicsAccents, chooseFunMode, defaultTheme, isCustomAccent, paintedFunMode, pendingFunMode, pickableFunModes, previewBasicsAccent, previewFunMode, savedBasicsAccent,
  savedCustomAccent, savedFunMode, setBasicsAccent,
} from './fun-modes.js';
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
// option data and what each row does. rows is the flat, index-addressable list
// the element's option ids point back into.
(() => {
  const dialog = $('cmdk'), combo = $('cmdk-combobox'), crumb = $('cmdk-crumb');
  let tier = 'root';
  // The tier the palette was opened at. Escape returns here and then closes,
  // so the project switcher does not dump the user in a ⌘K root list they never saw.
  let floorTier = 'root';
  let query = '';
  let insideLimit = 0;
  let rows = [];
  // A row with an `optionKey` keeps its option id when rows arrive around it, so a
  // late group (Search runs' content matches) leaves the selection where it was.
  const optionIdOf = (row, index) => (row.optionKey ? `key:${row.optionKey}` : String(index));
  const rowByOptionId = id => rows.find((row, index) => optionIdOf(row, index) === String(id));
  let openGeneration = 0;

  // The palette predates the shared combobox's field chrome. Keep the shared
  // behavior, but restore the palette-specific treatment without editing DS.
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
      description: [...carries, exporting ? 'Finder shows the zip when it finishes' : 'It opens when the build finishes'].join(' · '),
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
        description: preview ? 'Click through it freely: it changes nothing on this Mac' : '',
      });
    } catch {
      pending.update({ title: `The ${name} did not open`, tone: 'error', description: 'Orc is not answering' });
    }
  }
  // The demo is offered only from Orc's source checkout, on this Mac, to its owner.
  let demo = { available: false, running: false };
  // Whether a phone can reach Orc: the Tailscale plugin is on and its Phone
  // access is running. null until /api/lan answers, which keeps the phone
  // commands usable rather than greying them on a guess.
  let phoneAccess = null;
  async function loadPhoneAccess() {
    try {
      const res = await fetch('/api/lan', { cache: 'no-store' });
      phoneAccess = res.ok ? (await res.json())?.running === true : null;
    } catch {
      phoneAccess = null;
    }
  }
  // Whether MCP network access can mint an owner code from this browser:
  // 'on' when LAN or Tailnet HTTP is running, 'off' when the plugin or
  // network access is off, 'host-only' on a paired remote browser, and null
  // before /api/mcp-server answers.
  let mcpAccess = null;
  async function loadMcpAccess() {
    try {
      const res = await fetch('/api/mcp-server', { cache: 'no-store' });
      if (res.status === 404) { mcpAccess = 'off'; return; }
      if (!res.ok) { mcpAccess = null; return; }
      const status = await res.json();
      if (status?.eligible === false) { mcpAccess = 'host-only'; return; }
      const running = Boolean((status?.mode === 'tailnet' && status?.tailnet?.running) || status?.lan?.running);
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
        actions: [{ label: 'Show in Finder', onClick: () => revealInFinder(body.path) }],
      });
    } catch {
      pending.update({ title: 'The demo did not download', tone: 'error', description: 'Orc is not answering' });
    }
  }
  function demoRows() {
    const open = {
      label: 'Open demo', sub: demo.running ? 'Running · open it again' : 'Orc over a made-up Orc Park · nothing is saved',
      action: () => { closePalette(); demoCommand(false); },
    };
    const download = {
      label: 'Download demo', sub: 'Zip a copy that runs on another Mac into Downloads',
      action: () => { closePalette(); downloadDemo(); },
    };
    return demo.running
      ? [open, { label: 'Stop demo', sub: 'Stop it and delete its data', action: () => { closePalette(); demoCommand(true); } }, download]
      : [open, download];
  }
  function installerRow() {
    return {
      label: 'Open installer', sub: 'Build and open the Mac installer · right-click to preview it',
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
    hint.textContent = preview ? `Pick a theme to start on${tick}. Nothing on this Mac changes.`
      : `Pick a theme to start on${tick}. Finder shows the zip when it finishes.`;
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
    themeHint.textContent = "Picked on the installer's Theme step. Leave it on Swamp for the usual installer.";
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
      label: 'Export installer…', track: 'Export installer',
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

  function installPaletteChrome() {
    const root = combo.shadowRoot;
    if (!root || root.querySelector('[data-orc-palette-chrome]')) return;
    const style = document.createElement('style');
    style.dataset.orcPaletteChrome = '';
    style.textContent = `
      .combobox {
        display: flex;
        flex-direction: column;
        gap: 0;
        flex: 1 1 auto;
        min-block-size: 0;
      }
      input {
        flex: 0 0 auto;
        min-block-size: 0;
        padding: 16px;
        border: 0;
        border-block-end: 1px solid var(--orc-border, #3b4540);
        border-radius: 0;
        background: transparent;
        font-size: 15px;
      }
      input:focus-visible {
        border-block-end-color: var(--focus, var(--orc-green, #9dc76b));
        outline: none;
      }
      .results {
        flex: 1 1 auto;
        min-block-size: 0;
        max-block-size: none;
        padding: 6px;
        border: 0;
        border-radius: 0;
        background: transparent;
      }
      .group + .group {
        margin-block-start: 4px;
        border-block-start: 0;
      }
      .group-label {
        padding: 6px 8px 4px;
        font-weight: 600;
      }
      /* Every row is one line at a set height. A line height of normal follows
         the font, so a theme with its own font would change the row height and
         move the rows under the pointer in the theme picker. */
      .option {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
        box-sizing: border-box;
        block-size: 30px;
        padding: 6px 9px;
        border-radius: 8px;
        font-size: 13.5px;
        overflow-wrap: normal;
      }
      .option[aria-selected="true"] {
        background: var(--orc-chip, #29312c);
        box-shadow: none;
      }
      .option[aria-disabled="true"] {
        cursor: default;
        opacity: 1;
      }
      /* The label keeps its words; a long description gives way to it. */
      .option-label {
        flex-shrink: 0;
        max-inline-size: 70%;
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: inherit;
        font-weight: 400;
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
      @media (forced-colors: active) {
        input:focus-visible { border-block-end-color: Highlight; }
      }
    `;
    root.append(style);
  }
  installPaletteChrome();

  const runName = r => r.id.replace(/-\d{8}-\d{4,6}$/, '');
  const runLabel = r => (r.meta || {}).title || (r.meta || {}).sourceRef || runName(r);

  function runRow(r) {
    return { optionKey: `run:${r.id}`, label: runLabel(r), track: 'Open run', sub: r.id, action: () => { location.hash = encodeURIComponent(r.id); closePalette(); } };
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
      if (!response.ok) return { ok: false, error: data.error || 'request failed' };
      return { ok: true, ticket: data };
    } catch (error) {
      return { ok: false, error: 'orc-ui is not reachable' };
    }
  }
  async function submitTicketLink(run, ticket) {
    closePalette();
    const result = await postTicketAction('/api/tickets/' + encodeURIComponent(ticket.id),
      { runId: run.id });
    if (!result.ok) return announce(`Not linked. ${result.error}`);
    announce(`Linked to ${String(ticket.id || '').toUpperCase()}.`);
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
    if (!result.ok) return announce(`Ticket not created. ${result.error}`);
    announce('Ticket created and linked. Its note is on project home.');
    reflectRunChange(run.id);
    location.hash = 'tickets/' + encodeURIComponent(result.ticket.id);
  }
  function linkTargetRow(run, target) {
    return { label: runLabel(target), track: 'Link to run', sub: target.id, action: () => submitRunLink(run.id, linkFlowType, target.id) };
  }
  async function submitRunLink(runId, type, targetRunId) {
    closePalette();
    const result = await postLinkAction(runId, { op: 'add', type, targetRunId });
    if (!result.ok) return announce(result.error);
    if (result.settled) rememberSettle(runId);
    announce(result.settled ? 'Link added. The superseded run is settled.' : 'Link added.');
    try { await refresh({ force: true }); } catch {}
    reflectRunChange(runId);
  }
  function linkRunRow(run) {
    return { label: 'Link run…', action: () => resetTier('link-type') };
  }
  function forkRunRow(run) {
    return { label: 'Fork run…', action: () => { closePalette(); forkIntoComposer(run.id); } };
  }
  const ARTIFACT_TAB_KEYS = ['plan.html', 'pr-body.md', 'recap/recap.html', 'present/present.html'];
  // Clipboard rows share one shape: copy the value + announce, or render
  // disabled-with-reason while the run has no value yet (pre-plan runs have
  // no branch; imported runs may lack a recorded path).
  function copyRow(label, value, missingSub) {
    if (!value) return { label, disabled: true, sub: missingSub };
    return {
      label,
      action: () => {
        closePalette();
        navigator.clipboard.writeText(value).then(
          () => announce(`Copied ${label.slice(5)}`), () => announce('Copy failed'));
      },
    };
  }
  let promptGeneration = 0;
  function viewPromptRow(run) {
    return {
      label: 'View prompt',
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
      label: 'Copy prompt',
      action: async () => {
        closePalette();
        try {
          const response = await fetch(fileUrl(run.id, 'inputs/start-prompt.txt'), { cache: 'no-store' });
          if (!response.ok) throw new Error('prompt unavailable');
          const prompt = await response.text();
          await navigator.clipboard.writeText(prompt);
          announce('Copied prompt');
        } catch {
          announce('Copy prompt failed');
        }
      },
    };
  }
  let pairingGeneration = 0;
  let pairingCode = '';
  let shownCodeKind = 'pairing';
  const isCodeTier = value => value === 'pairing' || value === 'owner-code';
  function codeViewCurrent(expectedTier, generation) {
    return dialog.open && tier === expectedTier && generation === pairingGeneration;
  }
  function openCodeView(nextTier, kind, title, statusText) {
    shownCodeKind = kind;
    const panel = $('cmdk-pairing');
    if (panel.dataset) {
      if (kind === 'owner') panel.dataset.kind = 'owner';
      else delete panel.dataset.kind;
    }
    if ($('cmdk-pairing-title')) $('cmdk-pairing-title').textContent = title;
    $('cmdk-pairing-code').setAttribute?.('aria-label', title);
    resetTier(nextTier);
    $('cmdk-pairing-code').textContent = '';
    $('cmdk-pairing-status').textContent = statusText;
    $('cmdk-pairing-copy').disabled = true;
    $('cmdk-pairing-copy').textContent = 'Copy code';
  }
  async function showPairingCode() {
    const generation = ++pairingGeneration;
    pairingCode = '';
    openCodeView('pairing', 'pairing', 'Pairing code', 'Getting pairing code…');
    try {
      const response = await fetch('/api/lan');
      if (!response.ok) throw new Error('status unavailable');
      let status = await response.json();
      if (!codeViewCurrent('pairing', generation)) return;
      if (!status.running) {
        $('cmdk-pairing-status').textContent = 'Turn on the Tailscale plugin and its Phone access to show a pairing code.';
        return;
      }
      if (status.customCodeSet) {
        $('cmdk-pairing-status').textContent = 'Your custom pairing code is saved and hidden. Change it in Settings on the host machine.';
        return;
      }
      if (!status.pairing?.code) {
        const created = await fetch('/api/lan/pairing-code', { method: 'POST' });
        if (!created.ok) throw new Error('code unavailable');
        status = await created.json();
      }
      if (!codeViewCurrent('pairing', generation)) return;
      pairingCode = status.pairing?.code;
      if (!pairingCode) throw new Error('code unavailable');
      $('cmdk-pairing-code').textContent = pairingCode;
      $('cmdk-pairing-status').textContent = 'Enter this code on your phone to pair with Orc.';
      $('cmdk-pairing-copy').disabled = false;
      $('cmdk-pairing-copy').focus();
    } catch {
      if (codeViewCurrent('pairing', generation)) {
        $('cmdk-pairing-status').textContent = 'Could not get a pairing code. Go back and try again.';
      }
    }
  }
  async function showOwnerCode() {
    const generation = ++pairingGeneration;
    pairingCode = '';
    openCodeView('owner-code', 'owner', 'Owner code', 'Creating owner code…');
    try {
      const response = await fetch('/api/mcp-server/owner-code', { method: 'POST' });
      let data = {};
      try { data = await response.json(); } catch {}
      if (!codeViewCurrent('owner-code', generation)) return;
      if (response.status === 404) {
        $('cmdk-pairing-status').textContent = 'Turn on the MCP server plugin and its Network access to create an owner code.';
        return;
      }
      if (response.status === 403) {
        $('cmdk-pairing-status').textContent = 'Owner codes can only be created in Orc on the computer running Orc.';
        return;
      }
      if (!response.ok) {
        $('cmdk-pairing-status').textContent = data.error || 'Could not create an owner code. Go back and try again.';
        return;
      }
      const code = typeof data.code === 'string' ? data.code.trim() : '';
      if (!code) throw new Error('code unavailable');
      pairingCode = code;
      $('cmdk-pairing-code').textContent = code;
      $('cmdk-pairing-status').textContent = 'Use once within five minutes to approve MCP access.';
      $('cmdk-pairing-copy').disabled = false;
      $('cmdk-pairing-copy').focus();
    } catch {
      if (codeViewCurrent('owner-code', generation)) {
        $('cmdk-pairing-status').textContent = 'Could not create an owner code. Go back and try again.';
      }
    }
  }
  $('cmdk-pairing-back').addEventListener('click', () => pop());
  $('cmdk-pairing-copy').addEventListener('click', async () => {
    const generation = pairingGeneration;
    const expectedTier = shownCodeKind === 'owner' ? 'owner-code' : 'pairing';
    try {
      await navigator.clipboard.writeText(pairingCode);
      if (!codeViewCurrent(expectedTier, generation)) return;
      $('cmdk-pairing-copy').textContent = 'Copied';
      $('cmdk-pairing-status').textContent = shownCodeKind === 'owner' ? 'Owner code copied.' : 'Pairing code copied.';
    } catch {
      if (codeViewCurrent(expectedTier, generation)) {
        $('cmdk-pairing-status').textContent = 'Copy failed. Select the code above to copy it manually.';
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
    const frame = prFrame?.getAttribute('src') === `/runs/${encodeURIComponent(id)}/pr-delivery`
      ? prFrame
      : chatFrame?.getAttribute('src') === `/runs/${encodeURIComponent(id)}/chat-delivery`
        ? chatFrame : null;
    if (frame) {
      let buttons = [];
      try { buttons = [...frame.contentDocument.querySelectorAll('#orc-next button')]; } catch {}
      const seen = new Set();
      return buttons.filter(button => {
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
  function currentRunRows(run) {
    const id = run.id, meta = run.meta || {};
    const { urls } = resolvePrUrls(meta);
    // The run menu's actions (run-actions.js), so right-click and ⌘K offer the
    // same ones. Its copy rows and Delete come below, beside the palette's own.
    const shared = runActionItems(id).filter(item => !item.separator && !runActionCopy(id, item.key));
    const sharedRow = item => ({
      label: item.paletteLabel || item.label,
      sub: item.sub || undefined,
      disabled: item.disabled || undefined,
      keywords: [item.label],
      track: item.paletteLabel || item.label,
      action: () => { closePalette(); runAction(id, item.key); },
    });
    const rows = [...shipRows(run), ...shared.filter(item => item.key !== 'delete').map(sharedRow), forkRunRow(run)];
    rows.push({ label: 'Link PR…', action: () => { closePalette(); openLinkPr(id); } });
    if (urls.length) rows.push({
      label: 'Open PR ↗', action: () => { closePalette(); window.open(urls[0], '_blank', 'noopener'); },
    });
    rows.push({ label: 'Change status…', action: () => resetTier('status') });
    rows.push(linkRunRow(run));
    rows.push({ label: 'Cancel run…', action: () => { closePalette(); openCancel(id); } });
    rows.push(...shared.filter(item => item.key === 'delete').map(sharedRow));
    rows.push(copyRow('Copy run id', id));
    rows.push(viewPromptRow(run));
    rows.push(copyPromptRow(run));
    rows.push(copyRow(SESSION_ID_LABELS[String(meta.harness || '').toLowerCase()] || 'Copy session id',
      resumeId(meta), 'no session id recorded'));
    rows.push(copyRow('Copy branch', meta.branch, 'no branch yet'));
    rows.push(copyRow('Copy path', meta.repoPath || meta.mainRepoPath, 'no path recorded'));
    rows.push(copyRow('Copy run link', `${location.origin}/#${encodeURIComponent(id)}`));
    if (urls.length) rows.push(copyRow('Copy PR URL', urls[0]));
    // The tabs the run's strip shows while it is open; otherwise its main pages.
    const strip = renderedRunTabs();
    const tabs = strip?.id === id
      ? strip.tabs.filter(t => t.key !== strip.current)
      : tabsFor(run).filter(t => ARTIFACT_TAB_KEYS.includes(t.key));
    tabs.forEach(t => rows.push({
      label: `Open ${t.label}`, track: 'Open run tab', action: () => { location.hash = `${encodeURIComponent(id)}/${t.key}`; closePalette(); },
    }));
    rows.push({ label: 'Open in terminal', action: () => { closePalette(); postOpenTerminal(id); } });
    const scriptBlock = isReadOnlyRun(meta) ? 'run is read-only' : '';
    (Array.isArray(meta.projectScripts) ? meta.projectScripts : []).forEach(script => rows.push(scriptBlock
      ? { label: `Run script: ${script.name}`, disabled: true, sub: scriptBlock }
      : { label: `Run script: ${script.name}`, track: 'Run script', sub: script.command, action: () => { closePalette(); postProjectScript(id, script); } }));
    return rows;
  }
  // <a download> as Settings' export does: a server error becomes a failed
  // download rather than a navigation off the SPA, and the app shows its
  // Save panel for it.
  function backupRuns() {
    const a = document.createElement('a');
    a.href = '/api/backup-runs';
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
    announce('Backing up runs. The download starts once the zip is built.');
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
  function pluginSettingsRow(plugin) {
    const words = String(plugin.name || '').trim().split(/\s+/).filter(Boolean);
    const targetHash = `settings/plugin/${encodeURIComponent(plugin.id)}`;
    return {
      label: `Open ${plugin.name} settings`,
      sub: plugin.contributes?.theme ? 'Theme settings' : 'Plugin settings',
      track: 'Open plugin settings',
      keywords: [
        'open plugin settings',
        `open ${plugin.id} settings`,
        `open ${plugin.id.replace(/-/g, ' ')} settings`,
        ...words.map(word => `open ${word} settings`),
        ...(plugin.id === 'mcp' ? ['mcp owner code'] : []),
      ],
      action: () => openSettingsPage(targetHash),
    };
  }
  // The phone app's setup screen names Show phone QR code word for word.
  const PHONE_KEYWORDS = ['phone', 'iphone', 'qr code', 'pair', 'tailscale', 'connect phone'];
  const NEEDS_PHONE_ACCESS = "Needs Tailscale's Phone access";
  function tailscalePlugin() {
    return (globalThis.ORC_APP_PLUGINS?.plugins || []).find(plugin => plugin.id === 'tailscale') || null;
  }
  const tailscaleOn = plugin => Boolean(plugin?.enabled && plugin.state === 'enabled');
  // The plugin's own page while it is on (the page loads its card itself),
  // else its row in the plugin hub, where it is turned on.
  function tailscaleSettingsHash() {
    return phoneAccess || tailscaleOn(tailscalePlugin()) ? 'settings/plugin/tailscale' : 'settings/plugins/plugin-tailscale';
  }
  let phoneQrWatch = null;
  function stopPhoneQrWatch() {
    if (!phoneQrWatch) return;
    phoneQrWatch.observer.disconnect();
    clearTimeout(phoneQrWatch.timer);
    phoneQrWatch = null;
  }
  // The plugin draws its card after its own fetch, so wait for the code. A
  // card left from an earlier visit can still be in a hidden view, so only a
  // drawn one counts.
  function revealPhoneQr() {
    stopPhoneQrWatch();
    const reveal = () => {
      const qr = [...document.querySelectorAll('[data-ts-qr]')].find(node => !node.hidden && node.getClientRects().length);
      if (!qr) return false;
      stopPhoneQrWatch();
      qr.scrollIntoView({ block: 'center' });
      return true;
    };
    if (reveal() || typeof MutationObserver !== 'function') return;
    const observer = new MutationObserver(reveal);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    phoneQrWatch = { observer, timer: setTimeout(stopPhoneQrWatch, 8000) };
  }
  function openTailscaleSettings(showQr) {
    const target = tailscaleSettingsHash();
    closePalette();
    if (location.hash.replace(/^#/, '') !== target) location.hash = target;
    if (showQr) revealPhoneQr();
  }
  function phoneRows() {
    const qrRow = {
      label: 'Show phone QR code', sub: 'Opens Tailscale settings at the code',
      keywords: PHONE_KEYWORDS, action: () => openTailscaleSettings(true),
    };
    const pairingRow = { label: 'Show pairing code', sub: 'Pair a phone with Orc', keywords: ['phone', 'pair'], action: showPairingCode };
    if (phoneAccess !== false) return [qrRow, pairingRow];
    const pluginOn = tailscaleOn(tailscalePlugin());
    const off = row => ({ ...row, disabled: true, sub: NEEDS_PHONE_ACCESS, title: `Turn on Phone access in Tailscale settings to ${row === qrRow ? 'show the QR code' : 'show a pairing code'}.` });
    return [off(qrRow), {
      label: 'Open Tailscale settings', sub: pluginOn ? 'Turn on Phone access' : 'Turn on the Tailscale plugin',
      track: 'Open plugin settings',
      keywords: [...PHONE_KEYWORDS, 'open tailscale settings', 'phone access'],
      action: () => openTailscaleSettings(false),
    }, off(pairingRow)];
  }
  const MCP_OWNER_KEYWORDS = ['owner code', 'one-time owner code', 'one-time', 'mcp', 'mcp server', 'bot', 'your bot', 'consent', 'oauth', 'authorize'];
  const NEEDS_MCP_NETWORK = "Needs MCP server's Network access";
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
      label: 'Show owner code',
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
      title: 'Turn on Network access in MCP server settings to create an owner code.',
    }, {
      label: 'Open MCP server settings',
      sub: pluginOn ? 'Turn on Network access' : 'Turn on the MCP server plugin',
      track: 'Open plugin settings',
      keywords: [...MCP_OWNER_KEYWORDS, 'open mcp server settings', 'network access'],
      action: () => openSettingsPage(mcpSettingsHash()),
    }];
  }
  // A Settings page already on screen gets its heading focused; going to the
  // hash it already holds would do nothing.
  function openSettingsPage(hash) {
    const alreadyOpen = location.hash.replace(/^#/, '') === hash;
    closePalette();
    if (alreadyOpen) focusSettingsHeading();
    else location.hash = hash;
  }
  const settingsPageRow = (row, hash) => ({ ...row, action: () => openSettingsPage(hash) });
  // Commands that also have a keyboard shortcut. Each goes through the same
  // entry point as its key and Orc.app's menu, and its row shows the key.
  function shortcutCommandRows() {
    const entry = name => (typeof window[name] === 'function' ? window[name] : null);
    const call = (name, ...args) => () => { closePalette(); entry(name)?.(...args); };
    // Fast mode and effort belong to the new-conversation composer.
    const inComposer = (name, what, ...args) => () => {
      closePalette();
      if (!entry(name)?.(...args)) toast(`${what} works in the new conversation composer`, { description: 'Open New conversation and try again' });
    };
    const rows = [
      { label: 'Show or hide the terminal', shortcut: 'terminal', needs: 'orcToggleTerminal', keywords: ['terminal', 'shell', 'console'], action: call('orcToggleTerminal') },
      { label: 'Show or hide the side panel', shortcut: 'side-panel', needs: 'orcToggleDiff', sub: 'The run’s diff and pull request', keywords: ['side panel', 'diff', 'changes', 'pull request'], action: call('orcToggleDiff', { sidePanelOnly: true }) },
      { label: 'Choose a model', shortcut: 'model-picker', needs: 'orcOpenModelPicker', keywords: ['model', 'model picker'], action: call('orcOpenModelPicker') },
      { label: 'Switch between Plan and Build', shortcut: 'build-mode', needs: 'orcToggleBuildMode', keywords: ['plan', 'build', 'build mode', 'plan first', 'build now', 'toggle mode'], action: inComposer('orcToggleBuildMode', 'Plan / Build mode') },
      { label: 'Turn Fast mode on or off', shortcut: 'fast-mode', needs: 'orcRunFastModeShortcut', keywords: ['fast mode', 'toggle fast'], action: inComposer('orcRunFastModeShortcut', 'Fast mode') },
      { label: 'Raise the effort', shortcut: 'effort-up', needs: 'orcStepEffort', keywords: ['effort', 'more effort', 'thinking'], action: inComposer('orcStepEffort', 'Effort', 1) },
      { label: 'Lower the effort', shortcut: 'effort-down', needs: 'orcStepEffort', keywords: ['effort', 'less effort', 'thinking'], action: inComposer('orcStepEffort', 'Effort', -1) },
      ...(currentRun() ? [{ label: 'Stop the agent', shortcut: 'stop-agent', needs: 'orcStopChat', sub: 'Stops this run’s turn and keeps your draft', keywords: ['stop', 'interrupt', 'halt'], action: call('orcStopChat') }] : []),
      { label: 'Start or stop dictation', shortcut: 'dictation', needs: 'orcToggleDictation', keywords: ['dictation', 'voice', 'speak', 'microphone'], action: call('orcToggleDictation') },
      { label: 'Open project settings', shortcut: 'project-settings', needs: 'orcOpenProjectSettings', keywords: ['project settings', 'repo settings'], action: call('orcOpenProjectSettings') },
      { label: 'Open next run', shortcut: 'next-run', keywords: ['next run'], action: () => { closePalette(); openAdjacentRun(true); } },
      { label: 'Open previous run', shortcut: 'previous-run', keywords: ['previous run'], action: () => { closePalette(); openAdjacentRun(false); } },
      {
        label: 'Keyboard shortcuts', sub: 'See and change every shortcut in Settings', keywords: ['shortcuts', 'keys', 'hotkeys', 'keybindings'],
        action: () => { requestSettingsSpotlight('shortcuts'); openSettingsPage('settings/general/shortcuts'); },
      },
    ];
    return rows.filter(row => !row.needs || entry(row.needs));
  }
  function rootCommandRows() {
    // Two project rows, two different actions: 'Filter by project…' narrows the
    // sidebar roster, 'Switch project…' changes which project home describes.
    const cmds = [
      { label: 'Search runs', shortcut: 'search', action: () => resetTier('runs') },
      { label: 'Filter by project…', action: () => resetTier('project') },
      { label: 'Switch project…', shortcut: 'switch-project', action: () => openSwitchProjectTier() },
    ];
    cmds.push({ label: 'New conversation', shortcut: 'new-conversation', action: () => { location.hash = 'new'; closePalette(); } });
    cmds.push({
      label: 'Open QA browser', sub: 'Test a run, a pull request or a project’s main checkout',
      keywords: ['qa', 'test', 'browser', 'pull request', 'review'],
      action: () => { closePalette(); openQaBrowser(); },
    });
    cmds.push({ label: 'Open merge queue', action: () => openQueueCommand() });
    cmds.push({ label: 'Clear merge queue', action: () => openQueueCommand(true) });
    const focusOn = focusModeOn();
    cmds.push({
      label: focusOn ? 'Turn off Focus mode' : 'Turn on Focus mode',
      sub: focusOn ? 'Bring back your theme and sidebar' : 'Just the chat and pull request, in Basics with your accent',
      keywords: ['Toggle Focus mode', 'zen mode', 'distraction free', 'quiet', 'minimal'],
      track: 'Focus mode',
      action: () => { closePalette(); setFocusMode(!focusOn); },
    });
    cmds.push({ label: 'Toggle dark mode…', sub: 'Preview each mode as you move', keywords: ['light mode'], action: openThemeModeTier });
    const animationsAreOff = animationsOff();
    cmds.push({
      label: animationsAreOff ? 'Toggle animations on' : 'Toggle animations off',
      sub: animationsAreOff ? 'Animations are off' : systemReducedMotion()
        ? 'Orc setting is on · System Reduce Motion is active'
        : 'Animations are on',
      keywords: ['reduce animations', 'character animations'],
      track: 'Toggle animations',
      action: () => { closePalette(); setAnimationsOff(!animationsAreOff); },
    });
    const muteRow = currentMuteSoundRow();
    cmds.push({
      ...muteRow,
      keywords: ['sound', 'sounds', 'audio', 'quiet', 'silence', 'unmute', 'sound effects'],
      track: 'Mute sound',
      action: () => { closePalette(); muteSoundCommand(muteRow.label === 'Mute sound'); },
    });
    const installed = pickableFunModes();
    // Focus mode holds Basics, so a theme pick leaves it first to show the pick.
    const leavingFocus = row => (focusOn && row.action ? { ...row, action: () => { setFocusMode(false); row.action(); } } : row);
    if (installed.length) cmds.push(leavingFocus({ label: 'Toggle theme…', sub: 'Preview each fun mode as you move', action: openFunThemeTier }));
    cmds.push({ label: 'Browse themes', sub: 'Install and manage themes in Settings', action: () => { location.hash = 'settings/visuals'; closePalette(); } });
    cmds.push(leavingFocus(defaultThemeRow()));
    for (const mode of installed) cmds.push(leavingFocus({
      label: `Use ${mode.label} theme`, sub: mode.blurb,
      action: mode.name === 'basics' ? openBasicsAccentTier : () => { chooseFunMode(mode.name, paintedFunMode()); closePalette(); },
    }));
    cmds.push({
      label: 'Give feedback…', sub: 'Send a note or screenshots to Orc’s maker', track: 'Give feedback',
      keywords: ['feedback', 'bug', 'report', 'suggestion', 'idea', 'contact'],
      action: () => { closePalette(); openFeedback(); },
    });
    for (const command of [...skillsCommands(), ...pluginCommands()]) cmds.push({ ...command, action: () => { closePalette(); command.action(); } });
    cmds.push({ label: 'View activity', sub: 'When you worked, where runs ended up and how long they took', action: () => { location.hash = 'stats'; closePalette(); } });
    cmds.push({ label: 'Year in review', sub: 'Your day, week, month or year in Orc as shareable cards and a GIF', action: () => { closePalette(); openYearInReview(); } });
    cmds.push({ label: 'Day in review', sub: 'Today in Orc as shareable cards and a GIF', action: () => { closePalette(); openYearInReview('day'); } });
    cmds.push({ label: 'Week in review', sub: 'This week in Orc as shareable cards and a GIF', action: () => { closePalette(); openYearInReview('week'); } });
    cmds.push({ label: 'Month in review', sub: 'This month in Orc as shareable cards and a GIF', action: () => { closePalette(); openYearInReview('month'); } });
    cmds.push({ label: 'Open servers', sub: 'Dev servers for each project', action: () => { location.hash = 'servers'; closePalette(); } });
    cmds.push({ label: 'View server logs', sub: 'Live output of each dev server', keywords: ['logs', 'output', 'rails', 'mcp'], action: () => { location.hash = 'servers/logs'; closePalette(); } });
    if (offersOpenPageInBrowser()) cmds.push({
      label: 'Open this page in your browser', sub: 'Pick up right where you are, in a browser tab',
      keywords: ['open in browser', 'browser tab', 'external'],
      action: () => { closePalette(); openCurrentPageInBrowser(); },
    });
    cmds.push(...phoneRows());
    cmds.push(...mcpOwnerRows());
    cmds.push({ label: 'Settings', shortcut: 'settings', action: () => { location.hash = 'settings'; closePalette(); } });
    cmds.push(settingsPageRow({
      label: 'Open instructions',
      sub: 'Your CLAUDE.md, AGENTS.md and GEMINI.md across every account',
    }, 'settings/instructions'));
    cmds.push({
      label: 'Sync instructions',
      sub: 'Write the main copy into every account that is missing it or out of date',
      action: () => { closePalette(); syncInstructionsFromCommand(); },
    });
    cmds.push(settingsPageRow({
      label: 'Open Orchestrate',
      sub: 'Presets for the model picker, and which model does each job when a run delegates',
      keywords: ['Orchestrate', 'routes', 'presets'],
    }, 'settings/orchestrate'));
    cmds.push(...shortcutCommandRows());
    cmds.push({ label: 'Open changelog', sub: 'What changed in each Orc release', keywords: ['release notes', 'what’s new', 'version'], action: () => { location.hash = 'changelog'; closePalette(); } });
    cmds.push({ label: 'Add plugin…', sub: 'Install from a Git link', keywords: ['install plugin', 'plugin from git'], action: () => { closePalette(); requestPluginGitInstall(); } });
    cmds.push({ label: 'Browse plugins', sub: 'Manage plugins in Settings', action: () => { location.hash = 'settings/plugins'; closePalette(); } });
    // With Phone access or MCP Network access off, the matching settings row
    // already sits beside the greyed command.
    for (const plugin of configurablePlugins()) {
      if ((plugin.id !== 'tailscale' || phoneAccess !== false) && (plugin.id !== 'mcp' || mcpAccess !== 'off')) {
        cmds.push(pluginSettingsRow(plugin));
      }
    }
    const queueModeOn = powerMode === 'low';
    const nextMode = POWER_MODES.find(mode => mode.value === (queueModeOn ? 'standard' : 'low'));
    cmds.push({
      label: queueModeOn ? 'Turn off Queue mode' : 'Turn on Queue mode…',
      track: 'Power mode',
      keywords: ['Toggle Queue mode', 'Run mode: Queue mode', 'Run mode: Standard', 'Low power', 'Power mode'],
      sub: queueModeOn ? 'Switch to Standard mode' : 'Choose which runs to queue',
      action: () => { closePalette(); choosePowerMode(nextMode); },
    });
    cmds.push({ label: 'Back up runs', sub: 'Download every run as a zip', action: () => { closePalette(); backupRuns(); } });
    if (window.ORC_SHOW_ANIMATIONS_GALLERY === true) {
      cmds.push({ label: 'View animations', action: () => { location.hash = 'gallery'; closePalette(); } });
    }
    if (installerAvailable) cmds.push(installerRow(), exportInstallerRow());
    if (installerPrivatePlugins.length) {
      cmds.push({
        label: 'Download private plugin…', sub: 'Pick one to zip into Downloads',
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
    // Under Focus mode's Basics, the theme to leave is the saved one.
    const on = focusModeOn() ? savedFunMode() : paintedFunMode();
    if (on === defaultTheme()) return { label: 'Use default theme', sub: 'Already using the default', disabled: true };
    const label = pickableFunModes().find(mode => mode.name === on)?.label || on;
    return {
      label: 'Use default theme', sub: `Leave ${label}`,
      action: () => {
        chooseFunMode(defaultTheme(), on);
        syncOpenArtifactThemes();
        closePalette();
        announce('Default theme on');
      },
    };
  }
  // Moving the highlight paints that theme on the real page behind the
  // palette; only Enter or a click saves it. funThemeStart is the mode painted
  // when the tier opened, and anything else that leaves the tier puts it back.
  let funThemeStart = null;
  let funThemePreviewing = false;
  let funThemePainted = null;
  let funThemeModePreview = null;
  // The mode tier previews dark, light and system the same way. A null
  // themeModePainted means no mode preview is running.
  let themeModePainted = null;
  const shadowStyle = (host, css) => {
    if (!host.shadowRoot) return;
    const style = document.createElement('style');
    style.textContent = css;
    host.shadowRoot.append(style);
    return style;
  };
  // The modal backdrop dims the page, which misrepresents the colours being
  // previewed, so drop it while the preview runs.
  shadowStyle(dialog, ':host([theme-preview]) dialog::backdrop { background: transparent; }');
  // The component fills the highlighted row with --chip, which several themes
  // set to the panel's own colour. The accent stands out from every panel.
  shadowStyle(combo, `.option[aria-selected="true"] {
    background: color-mix(in srgb, var(--accent) 24%, transparent);
    box-shadow: none;
  }
  :host([basics-accent]) [part="option"] {
    align-items: center;
    justify-content: flex-start;
    gap: 9px;
  }
  :host([basics-accent]) .option-description { margin-inline-start: auto; }
  :host([basics-accent]) [part="option"]::before {
    content: var(--cmdk-swatch-content, none);
    flex: 0 0 12px;
    block-size: 12px;
    border-radius: 50%;
    background: var(--cmdk-swatch);
  }`);
  const swatchStyle = shadowStyle(combo, '');
  // <orc-combobox> options have a label and a description only, so a row's
  // keyboard shortcut is drawn after them, in a column of its own, from here.
  // Its empty alt text keeps the key out of the option's name: "Search runs",
  // not "Search runs /".
  const keyStyle = shadowStyle(combo, '');
  function paintShortcutHints() {
    if (!keyStyle) return;
    const hinted = rows.flatMap((row, index) => {
      const hint = row.shortcut ? shortcutHint(row.shortcut) : '';
      return hint ? [{ id: JSON.stringify(optionIdOf(row, index)), hint: JSON.stringify(hint) }] : [];
    });
    if (!hinted.length) { keyStyle.textContent = ''; return; }
    const options = `.option:is(${hinted.map(({ id }) => `[data-option-id=${id}]`).join(', ')})`;
    keyStyle.textContent = `${options}::after {
    content: var(--cmdk-key); flex: none; margin-inline-start: auto; align-self: center;
    font-family: var(--orc-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 11px; line-height: 16px; font-weight: 500;
    color: var(--muted-strong); background: var(--chip); border: 1px solid var(--border); border-radius: 4px; padding: 0 5px; white-space: nowrap;
  }
  @supports (content: "a" / "") { ${options}::after { content: var(--cmdk-key) / ""; } }
  ${hinted.map(({ id, hint }) => `[data-option-id=${id}] { --cmdk-key: ${hint}; }`).join('\n  ')}`;
  }
  // <orc-combobox> has no tooltip field and redraws its options on its own
  // filtering, so a row's `title` is put back on its option after each draw.
  let optionTitles = new Map();
  function applyOptionTitles() {
    for (const node of combo.shadowRoot?.querySelectorAll('[data-option-id]') || []) {
      const title = optionTitles.get(node.dataset.optionId);
      if (title) node.title = title;
      else node.removeAttribute('title');
    }
  }
  if (combo.shadowRoot && typeof MutationObserver === 'function') {
    new MutationObserver(applyOptionTitles).observe(combo.shadowRoot, { childList: true, subtree: true });
  }
  function setFunThemePreviewing(on) {
    funThemePreviewing = on;
    if (!on && funThemeModePreview !== null) {
      funThemeModePreview = null;
      previewThemeMode();
    }
    dialog.toggleAttribute('theme-preview', on);
    dialog.toggleAttribute('theme-picker', on);
    nameThemeInBanner();
  }
  // The shell's own banner for a painted theme that brings none, so the
  // picker's banner slot is never an empty strip.
  function nameThemeInBanner() {
    const layout = $('cmdk-layout');
    const label = funThemePreviewing && pickableFunModes().find(mode => mode.name === funThemePainted)?.label;
    if (label) layout.dataset.themeBanner = `${label.toLowerCase()} mode`;
    else delete layout.dataset.themeBanner;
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
  function startFunThemePreview() {
    funThemeStart = paintedFunMode();
    funThemePainted = funThemeStart;
    setFunThemePreviewing(true);
  }
  function openFunThemeTier() {
    startFunThemePreview();
    resetTier('fun-theme');
    const startRow = rows.findIndex(row => 'funMode' in row && row.funMode === funThemeStart);
    if (startRow >= 0) combo.setActive?.(startRow, true);
  }
  function paintFunTheme(name) {
    if (!funThemePreviewing || name === funThemePainted) return;
    funThemePainted = name;
    nameThemeInBanner();
    previewFunMode(name);
    syncOpenArtifactThemes();
  }
  function endFunThemePreview() {
    if (!funThemePreviewing) return;
    if (tier === 'basics-accent') previewBasicsAccent(savedBasicsAccent());
    paintFunTheme(funThemeStart);
    setFunThemePreviewing(false);
  }
  function openBasicsAccentTier() {
    if (!funThemePreviewing) startFunThemePreview();
    paintFunTheme('basics');
    resetTier('basics-accent');
    const startRow = rows.findIndex(row => row.active);
    if (startRow >= 0) combo.setActive?.(startRow, true);
  }
  function basicsAccentRows() {
    const saved = savedBasicsAccent();
    const pick = accent => {
      setFunThemePreviewing(false);
      if (funThemeStart === 'basics') setBasicsAccent(accent);
      else setBasicsAccent(accent, 'basics');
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
  function funThemeRows() {
    return pickableFunModes().map(funTheme => ({
      label: funTheme.label,
      sub: funTheme.blurb || undefined,
      track: 'Toggle theme',
      funMode: funTheme.name,
      active: funTheme.name === funThemeStart,
      action: funTheme.name === 'basics' ? openBasicsAccentTier : () => {
        setFunThemePreviewing(false);
        chooseFunMode(funTheme.name, funThemeStart);
        syncOpenArtifactThemes();
        closePalette();
      },
    }));
  }
  // <orc-combobox> moves its highlight without an event, but always mirrors
  // it into the input's aria-activedescendant.
  function followPreviewHighlight() {
    if (tier !== 'fun-theme' && tier !== 'theme' && tier !== 'basics-accent') return;
    const input = combo.shadowRoot?.querySelector('input');
    const optionId = input?.getAttribute('aria-activedescendant');
    const option = optionId ? combo.shadowRoot.getElementById(optionId) : null;
    const row = option ? rowByOptionId(option.dataset.optionId) : null;
    if (tier === 'theme') paintThemeMode(row?.themeMode || themeMode);
    else if (tier === 'basics-accent' && funThemePreviewing) {
      paintFunTheme('basics');
      previewBasicsAccent(row?.basicsAccent || savedBasicsAccent());
    } else paintFunTheme(row && 'funMode' in row ? row.funMode : funThemeStart);
  }
  onReducedMotionChange(() => {
    if (dialog.open && tier === 'root') render();
  });
  window.addEventListener('orc-plugins-changed', () => {
    if (dialog.open && (tier === 'root' || tier === 'fun-theme')) render();
  });
  // Another window switching modes repaints this page under the preview. The
  // mode handlers run first, then the picker takes the new saved mode as its
  // starting point and repaints the highlighted row over it.
  window.addEventListener('storage', () => {
    if (!funThemePreviewing) return;
    setTimeout(() => {
      if (!funThemePreviewing) return;
      funThemeStart = savedFunMode();
      // A theme still loading is about to paint, so the highlight repaints over it.
      funThemePainted = pendingFunMode() || paintedFunMode();
      nameThemeInBanner();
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
  function switchProjectRows() {
    const run = currentRun();
    const home = location.hash.slice(1).split('/')[0] === 'new';
    const current = home
      ? normPath(ncCurrentProject()).toLowerCase()
      : run ? runProject(run).key : '';
    const projects = ncProjects();
    const rows = projects.filter(project => normPath(project.path).toLowerCase() !== current).map(project => ({
      label: ncProjectName(project.path),
      track: 'Switch to project',
      sub: project.path,
      notranslate: true,
      title: project.path,
      action: () => { closePalette(); ncSwitchProject(project.path); },
    }));
    // Last, as in the project list: a run with no repository, for a one-off
    // chore, working in a folder of its own.
    const onNoProject = home ? !ncCurrentProject() : run && runProject(run).key === 'other';
    if (projects.length && !onNoProject) rows.push({
      label: 'No project',
      track: 'Switch to project',
      sub: 'Works in a folder of its own, with no branch',
      action: () => { closePalette(); ncSwitchProject(''); },
    });
    return rows;
  }
  // Kept out of the query filter: a search that finds no project is exactly
  // when adding one is wanted. What was typed, a path or a name to search for,
  // is carried into the dialog.
  function addProjectRow(q) {
    const text = q.trim();
    const path = /^[~/.]/.test(text);
    return {
      label: !text ? 'Add project…' : path ? `Add project ${text}` : `Add project “${text}”…`,
      track: 'Add project',
      sub: path || !text ? 'Register a folder on this machine' : 'Search for a project by that name',
      action: () => { closePalette(); openAddProject(text); },
    };
  }
  // The cached list renders straight away so the tier is usable on the first
  // keystroke; the refetch only ever adds a project added in Settings since.
  function fetchSwitchProjects() {
    ncFetchProjects().then(() => { if (dialog.open && tier === 'switch-project') render(); }, () => {});
  }
  function openSwitchProjectTier() {
    resetTier('switch-project');
    fetchSwitchProjects();
  }
  // A selectable sibling of Escape: sub-tiers lead with this so back is
  // reachable by mouse/arrow, not only the keyboard shortcut. `back:true` keeps
  // it out of the default selection so Enter never triggers it accidentally,
  // and out of the result count so a filtered-to-empty tier still reads "No
  // results". The footer already documents the esc shortcut, so no `sub` hint.
  function backRow() {
    return { optionKey: 'back', label: 'Back', back: true, action: pop };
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
  // index is built once per opening: it reads the saved config and the page.
  const SETTING_ROWS = 5;
  const ROOT_RUN_ROWS = 5;
  let settingsIndex = null;
  function settingRows(q) {
    if (q.length < 2) return [];
    try {
      const data = cachedConfigData();
      settingsIndex ||= buildSettingsIndex(data ? { settingsData: data } : {});
      // Only a setting each typed word names: the start of a word in its title
      // or its keywords. Fuzzy and typo matches are for the Settings page; here
      // "set" bringing up "Search runs" is noise. A card made once per project,
      // plugin, theme or shortcut shares its keywords with all the others
      // ("ship action" on every project), so it needs its own name.
      const perEntry = /^(project|plugin|theme|shortcut)-/;
      const starts = (text, word) => String(text || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(word));
      const named = ({ item }) => q.split(/\s+/).filter(Boolean).every(word => starts(item.title, word)
        || (!perEntry.test(item.id) && (item.keywords || []).some(k => starts(k, word))));
      return searchSettingsIndex(settingsIndex, q).flatHits.filter(named).slice(0, SETTING_ROWS).map(({ item }) => ({
        optionKey: `setting:${item.id}`,
        label: item.title,
        // The section alone: an option's description shares the label's line,
        // and a long one squeezes the label out.
        sub: item.sectionLabel ? `Settings › ${item.sectionLabel}` : 'Settings',
        track: 'Open setting',
        action: () => { closePalette(); openSettingItem(item); },
      }));
    } catch {
      return [];
    }
  }
  function buildGroups() {
    const q = query.trim().toLowerCase();
    // A match at the start of the label, then at the start of a word, beats one
    // inside a word: typing "view" means View activity, not Year in review.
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
    const matchRank = row => [row.label, ...(row.keywords || [])]
      .map(textRank).filter(rank => rank >= 0).reduce((a, b) => Math.min(a, b), Infinity);
    // Among equally good matches, the commands used most recently lead.
    const recent = recentCommands();
    const recency = row => { const at = recent.indexOf(recentKey(row)); return at === -1 ? Infinity : at; };
    const filterRows = list => q
      ? list.map(row => ({ row, rank: matchRank(row), used: recency(row) }))
        .filter(x => x.rank !== Infinity)
        .sort((a, b) => a.rank - b.rank || (a.used === b.used ? 0 : a.used < b.used ? -1 : 1))
        .map(({ row }) => row)
      : list;
    // Back is navigation, not a result, so it survives every query — filtering
    // it out would strand a mouse user in a sub-tier with nothing to click.
    // At the floor there is nothing above to go back to, so the row would
    // point at a tier the user never opened.
    const above = tier !== floorTier ? [backRow()] : [];
    const subTier = tierRows => [{ label: null, rows: [...above, ...filterRows(tierRows)] }];
    if (tier === 'runs') {
      // With a query, Back follows the results, so the best match is the one
      // selected and Enter opens it.
      if (q) return [...projectGroups(titledRuns(q), q, runRow, RUN_ROWS), ...insideGroups(q), { label: null, rows: above }];
      return [{ label: null, rows: above }, ...projectGroups(runs, q, runRow, RUN_ROWS)];
    }
    if (tier === 'project') return subTier(projectRows());
    if (tier === 'merge-queue' || tier === 'clear-merge-queue') {
      const projects = queueProjectRows(tier === 'clear-merge-queue');
      return subTier(projects.length ? projects : [{ label: 'No projects with runs yet', disabled: true }]);
    }
    if (tier === 'switch-project') {
      return [{ label: null, rows: [...above, ...filterRows(switchProjectRows()), addProjectRow(query.trim())] }];
    }
    if (tier === 'theme') return subTier(themeRows());
    if (tier === 'private-plugin') {
      return subTier(installerPrivatePlugins.map(plugin => ({
        label: plugin.name, sub: `Zip it into Downloads as ${plugin.id}.zip`, track: 'Download private plugin',
        action: () => { closePalette(); downloadPrivatePlugin(plugin); },
      })));
    }
    if (tier === 'fun-theme') return subTier(funThemeRows());
    if (tier === 'basics-accent') return subTier(basicsAccentRows());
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
    // active run's own group goes first — it's what "current run" commands
    // like Link PR need to stay reachable one keystroke away. Runs stay out of
    // root, even while typing; they only appear under Search runs.
    const activeRun = currentRun();
    const groups = [];
    const commands = rootCommandRows();
    // With nothing typed, the few commands used last lead, by the same names.
    if (!q) {
      const used = recent.slice(0, RECENT_ROWS).map(key => commands.find(row => recentKey(row) === key)).filter(Boolean);
      if (used.length) groups.push({ label: 'Recently used', rows: used.map(row => ({ ...row, optionKey: `recent:${recentKey(row)}` })) });
    }
    if (activeRun) groups.push({ label: 'Current run', rows: filterRows(currentRunRows(activeRun)) });
    groups.push({ label: 'Commands', rows: filterRows(commands) });
    groups.push({ label: 'Settings', rows: settingRows(q) });
    // Typing at the root also finds a few runs by title, short of Search runs.
    if (q) groups.push({ label: 'Runs', rows: runs.map(r => ({ r, rank: queryRank(r, q) })).filter(x => x.rank >= 0)
      .sort((a, b) => a.rank - b.rank).slice(0, ROOT_RUN_ROWS).map(({ r }) => runRow(r)) });
    return groups.filter(g => g.rows.length);
  }
  function render(resetSelection = false) {
    const pairing = isCodeTier(tier);
    const pickingAccent = tier === 'basics-accent';
    if (pickingAccent) combo.setAttribute('basics-accent', '');
    else combo.removeAttribute('basics-accent');
    combo.hidden = pairing;
    $('cmdk-pairing').hidden = !pairing;
    $('cmdk-footer').textContent = pairing ? 'esc back' : '↑↓ navigate · ↵ select · esc back';
    $('cmdk-preview-hint').hidden = tier !== 'fun-theme' && !pickingAccent;
    if (pairing) { crumb.hidden = true; return; }
    const groups = buildGroups();
    // The combobox preserves option IDs across updates; a new query or tier
    // starts at its first result instead of retaining a previous hover.
    if (resetSelection) combo.options = [];
    // A Back row is an escape hatch, not the thing Enter should do — the
    // element makes the first enabled option active, so Back sorts last.
    rows = groups.flatMap(g => g.rows).sort((a, b) => (a.back ? 1 : 0) - (b.back ? 1 : 0));
    // The combobox exposes each native option's ID but has no swatch field.
    if (swatchStyle) swatchStyle.textContent = pickingAccent
      ? rows.flatMap((row, index) => row.basicsAccent
        ? [`[data-option-id="${index}"] { --cmdk-swatch-content: ""; --cmdk-swatch: ${row.swatch}; }`]
        : []).join('\n')
      : '';
    paintShortcutHints();
    // buildGroups() already filtered against the current tier and query, which
    // knows more than a substring match over one row can. Carrying the query as
    // a keyword tells the element's own filter that the row already matched, so
    // this filter stays the authoritative one.
    combo.options = groups.map((g, gi) => ({
      id: `cmdk-group-${gi}`,
      label: g.label || '',
      options: [...g.rows].sort((a, b) => rows.indexOf(a) - rows.indexOf(b)).map(row => ({
        id: optionIdOf(row, rows.indexOf(row)),
        label: row.active ? `${row.label} ✓` : row.label,
        description: [row.sub, row.active && !row.basicsAccent ? '(current)' : ''].filter(Boolean).join(' · ') || undefined,
        keywords: query ? [query] : undefined,
        disabled: row.disabled || undefined,
      })),
    }));
    optionTitles = new Map(rows.filter(row => row.title).map(row => [optionIdOf(row, rows.indexOf(row)), row.title]));
    applyOptionTitles();
    crumb.hidden = tier === 'root';
    crumb.textContent = tier === 'runs' ? 'Search runs' : tier === 'project' ? 'Filter by project'
      : tier === 'merge-queue' ? 'Open merge queue — Choose project'
      : tier === 'clear-merge-queue' ? 'Clear merge queue — Choose project'
      : tier === 'switch-project' ? 'Switch project'
      : tier === 'theme' ? 'Toggle dark mode'
      : tier === 'private-plugin' ? 'Download private plugin'
      : tier === 'fun-theme' ? 'Toggle theme'
      : tier === 'basics-accent' ? 'Toggle theme › Basics accent'
      : tier === 'status' ? 'Change status' : tier === 'link-type' ? 'Link run…'
      : tier === 'link-ticket' ? 'Link run — Ticket'
      : tier === 'link-target' ? `Link run — ${LINK_TYPE_LABELS[linkFlowType] || ''}` : '';
    combo.setAttribute('placeholder', tier === 'runs' ? 'Search runs…' : tier === 'project' ? 'Search projects…'
      : tier === 'merge-queue' || tier === 'clear-merge-queue' ? 'Search projects…'
      : tier === 'switch-project' ? 'Search projects to switch to…'
      : tier === 'basics-accent' ? 'Filter colours…'
      : tier === 'theme' || tier === 'fun-theme' ? 'Filter themes…' : tier === 'status' ? 'Filter statuses…'
      : tier === 'link-type' ? 'Choose a link type…' : tier === 'link-target' ? 'Search runs to link…'
      : tier === 'link-ticket' ? 'Search tickets…'
      : tier === 'private-plugin' ? 'Search private plugins…'
      : 'Type a command or search…');
    combo.setAttribute('aria-label', tier === 'project' ? 'Search projects to filter by'
      : tier === 'merge-queue' || tier === 'clear-merge-queue' ? 'Search projects for merge queue'
      : tier === 'switch-project' ? 'Search projects to switch to'
      : tier === 'basics-accent' ? 'Filter Basics accent colours'
      : 'Search runs or commands');
  }
  // Rows built from runs, tickets, projects or saved views carry a `track`
  // name so their user-content label never reaches usage analytics.
  function runAt(id) {
    const row = rowByOptionId(id);
    if (!row || row.disabled || !row.action) return;
    trackUsage('palette.command', `Palette › ${row.track || row.label}`, { tier });
    if (tier === 'root' && rootCommandRows().some(command => recentKey(command) === recentKey(row))) rememberCommand(row);
    row.action();
  }
  function resetTier(next, initialQuery = '') {
    if (isCodeTier(tier) && next !== tier) { pairingGeneration++; pairingCode = ''; }
    if (next !== 'basics-accent' && next !== 'fun-theme' && (tier === 'fun-theme' || tier === 'basics-accent')) endFunThemePreview();
    if (tier === 'theme' && next !== 'theme') endThemeModePreview();
    insideLimit = 0;
    tier = next; query = initialQuery; combo.value = initialQuery;
    render(true);
    focusPaletteInput();
  }
  function focusPaletteInput() {
    requestAnimationFrame(() => {
      if (!dialog.open) return;
      if (isCodeTier(tier)) {
        ($('cmdk-pairing-copy').disabled ? $('cmdk-pairing-back') : $('cmdk-pairing-copy')).focus();
      } else {
        combo.focus();
      }
    });
  }
  // Escape returns to the parent tier, or closes at the floor. Backspace
  // only goes back when the input is already empty.
  function pop() {
    if (tier === 'basics-accent') {
      endFunThemePreview();
      openFunThemeTier();
    } else if (tier !== floorTier) resetTier(floorTier);
    else closePalette();
  }
  const openPaletteAt = (initialTier) => {
    const preopened = dialog.dataset?.loadingPalette === '1';
    if (dialog.dataset) delete dialog.dataset.loadingPalette;
    const initialQuery = preopened ? (combo.value || '') : '';
    if (!preopened && dialog.open) { closePalette(); return; }
    const generation = ++openGeneration;
    if (!dialog.open) dialog.show();
    floorTier = initialTier;
    settingsIndex = null;
    resetTier(initialTier, initialQuery);
    (async () => {
      try {
        await Promise.all([refresh({ force: true }), loadInstallerAvailability(), loadDemoAvailability(), loadPhoneAccess(), loadMcpAccess()]);
      } catch (_) {
        // The palette's local commands remain useful while the viewer is
        // disconnected. refresh() owns connection-state reporting.
      }
      if (!dialog.open || generation !== openGeneration) return;
      render();
      if (!isCodeTier(tier)) focusPaletteInput();
    })();
  };
  const openPalette = () => { openPaletteAt('root'); };
  const closePalette = () => {
    closeRowMenu();
    endFunThemePreview();
    endThemeModePreview();
    openGeneration++;
    pairingGeneration++;
    pairingCode = '';
    if (dialog.open) dialog.close();
  };
  dialog.addEventListener('close', () => {
    if (!dialog.open && (funThemePreviewing || themeModePainted !== null)) closePalette();
  });
  orcRegisterOverlayCloser('cmdk', closePalette);
  // Stable entry point shared by browser shortcuts and Orc.app's native menu.
  window.orcOpenCommandPalette = openPalette;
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
  window.orcOpenSwitchProjectPalette = () => {
    if (dialog.open && dialog.dataset?.loadingPalette !== '1') openSwitchProjectTier();
    else { openPaletteAt('switch-project'); fetchSwitchProjects(); }
  };
  // Arrows, Home, End, Enter and the aria-activedescendant that follows them
  // belong to <orc-combobox>; Backspace-to-pop is this palette's own tier idiom.
  combo.addEventListener('input', () => { insideLimit = 0; query = combo.value; render(true); });
  // Content matches arrive after the title matches; drawing them keeps the
  // selection where it was.
  if (typeof onContentResults === 'function') onContentResults(term => { if (dialog.open && tier === 'runs' && term === contentQuery(query)) render(); });
  let pointerPosition = null;
  document.addEventListener('pointermove', event => {
    const moved = pointerPosition
      ? event.clientX !== pointerPosition.x || event.clientY !== pointerPosition.y
      : true;
    pointerPosition = { x: event.clientX, y: event.clientY };
    // Replacing results beneath a parked pointer must not change selection.
    if (!moved && event.composedPath().includes(combo)) event.stopPropagation();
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
    if (funThemePreviewing && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
      && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      funThemeModePreview = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      previewThemeMode(funThemeModePreview);
      trackUsage('palette.command', 'Palette › Preview light/dark mode', { tier, mode: funThemeModePreview });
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
    if (e.key === 'Escape' && dialog.open && isCodeTier(tier)) {
      e.preventDefault(); pop(); return;
    }
    const palette = shortcutMatches('command-palette', e);
    if (!palette && !shortcutMatches('switch-project', e)) return;
    e.preventDefault();
    if (palette) window.orcOpenCommandPalette();
    else window.orcOpenSwitchProjectPalette();
  });
})();
