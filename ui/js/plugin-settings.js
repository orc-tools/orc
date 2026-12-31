import { isZipFile } from './plugin-drop.js';
import { checkPluginZip } from './plugin-zip.js';
import { $, esc, revealRailKey } from './core.js';
import { checkoutPlugins, downloadPrivatePlugin } from './finder.js';
import { canOpenPluginSettings, canSwitchPlugin, isPrivatePlugin, pluginSetup, pluginSignIn, hubPlugin, mutatePlugins, pluginOn, pluginSettingsWide, refreshAppPlugins, mountPluginSettingsCards, switchAction, themeOnlyPlugin } from './app-plugins.js';
import { offeredBy, pluginOffers, reviewPluginOffer } from './connect-offers.js';
import { confirmChange } from './confirm-change.js';
import { loadingSceneHtml } from './loading-scene.js';
import { cloudAccountStatus, loadCloud, connectApi, publishCloud } from './connect-status.js';
import { revealSettingsAnchor, settingsAnchorFromHash, settingsSkeletonHtml, settingsTabFromHash } from './settings.js';

const mounts = new WeakMap();
// The hub lists tools, a plugin that also ships a theme included. Themes live
// in Appearance, drawn by ui/js/theme-gallery.js.
export const pluginSettingsHtml = () => `<section class="settings-card app-plugin-hub" id="app-plugin-settings" data-settings-anchor="plugin-hub" aria-labelledby="app-plugin-title"><fieldset class="settings-fieldset"><legend id="app-plugin-title" class="settings-label">Plugin hub</legend>${loadingSceneHtml('plugins', 'Loading plugins…')}</fieldset></section>`;

const ICON_ATTRS = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const INSTALL_ICON = `<svg ${ICON_ATTRS}><path d="M12 4v11m0 0-4-4m4 4 4-4"/><path d="M5 19h14"/></svg>`;
export const ACTION_ICONS = {
  add: INSTALL_ICON,
  enable: INSTALL_ICON,
  remove: `<svg ${ICON_ATTRS}><path d="M4 7h16"/><path d="M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2"/><path d="M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5l.8-12"/><path d="M10 11v5.5M14 11v5.5"/></svg>`,
  apply: `<svg ${ICON_ATTRS}><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4.5V11h-6.5"/></svg>`,
  // A square with an arrow leaving its top-right corner: the plugin goes out of Orc as a zip.
  export: `<svg ${ICON_ATTRS}><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>`,
};
export const HUB_ICONS = {
  search: '<svg class="app-plugin-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  lock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  globe: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/><path d="M12 3a14.5 14.5 0 0 0 0 18 14.5 14.5 0 0 0 0-18Z"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  tileTools: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3v4M15 3v4M6 7h12v4a6 6 0 0 1-6 6 6 6 0 0 1-6-6V7Z"/><path d="M12 17v4"/></svg>',
  tileThemes: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4a5 5 0 0 0 5-5c0-2.2-4-4-9-4Z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/></svg>',
};

export const pluginTileHtml = plugin => `<span class="app-plugin-icon app-plugin-tile" aria-hidden="true">${plugin && themeOnlyPlugin(plugin) ? HUB_ICONS.tileThemes : HUB_ICONS.tileTools}</span>`;
export function pluginIconHtml(plugin) {
  const icon = plugin.icon || plugin.contributes?.theme?.icon;
  return icon && plugin.base
    ? `<img class="app-plugin-icon" src="${esc(plugin.base + icon)}" alt="" width="48" height="48" loading="lazy">`
    : pluginTileHtml(plugin);
}

export const iconButtonHtml = (action, label, nameId, cls = 'settings-btn-inline') =>
  `<button type="button" class="${cls} app-plugin-icon-btn" data-action="${action}" aria-label="${label}" title="${label}" aria-describedby="${nameId}">${ACTION_ICONS[action]}</button>`;

// A package installed from outside Orc exports the copy Orc runs. Orc's own
// private ones export from the source checkout (`checkout`, from checkoutPlugins).
// A linked folder is already the person's to share.
export const canExportPlugin = (plugin, state, checkout) => Boolean(state.canManage && !plugin.linked
  && (plugin.bundled ? checkout.some(item => item.id === plugin.id) : plugin.installed));
export const exportButtonHtml = (plugin, name = plugin.name) =>
  `<button type="button" class="settings-btn-inline app-plugin-icon-btn" data-private-zip="${esc(plugin.id)}" aria-label="Export ${esc(name)}" title="Export ${esc(name)} as a zip into Downloads">${ACTION_ICONS.export}</button>`;

// Turning on a bundled plugin never installed installs it; turning one off
// disables it and keeps its data.
export const pluginSwitchHtml = (plugin, label = `Enable ${plugin.name}`) =>
  `<orc-switch class="app-plugin-switch" data-plugin-switch aria-label="${esc(label)}"${pluginOn(plugin) ? ' checked' : ''}></orc-switch>`;

// The plugin hub and the list of themes file packages under two headings,
// Private above Public.
// `noun` names what the Private group holds.
export const pluginGroupHtml = (group, headingId, noun, body) => {
  const [title, subtitle, icon] = group === 'private'
    ? ['Private', `Your own and locally installed ${noun}`, HUB_ICONS.lock]
    : ['Public', 'Bundled with Orc', HUB_ICONS.globe];
  return `<section class="app-plugin-section app-plugin-section-${group}" data-plugin-group="${group}" aria-labelledby="${headingId}">
    <div class="app-plugin-section-head">
      <div class="app-plugin-section-heading">
        <span class="app-plugin-section-icon" aria-hidden="true">${icon}</span>
        <h3 id="${headingId}" class="app-plugin-section-title">${title}</h3>
        <span class="settings-hint app-plugin-section-sub">${subtitle}</span>
      </div>
      <span class="app-plugin-section-count" data-plugin-group-count></span>
    </div>
    ${body}
  </section>`;
};

// Hides a group the search left empty and counts what each one shows.
export function countPluginGroups(container, itemSelector) {
  for (const section of container.querySelectorAll('[data-plugin-group]')) {
    const items = [...section.querySelectorAll(itemSelector)];
    const shown = items.filter(item => !item.hidden).length;
    section.hidden = shown === 0;
    section.querySelector('[data-plugin-group-count]').textContent = shown === items.length ? `${items.length}` : `${shown} of ${items.length}`;
  }
}

// Packages from outside Orc say whether installing them runs code. Orc's own
// packages are reviewed with Orc, so they carry no label.
export function trustChipHtml(plugin) {
  if (plugin.bundled || !plugin.trust) return '';
  return plugin.trust === 'no-code'
    ? '<orc-chip class="app-plugin-trust" variant="green" title="Styles and pictures only: it cannot run anything.">No code</orc-chip>'
    : '<orc-chip class="app-plugin-trust" variant="yellow" title="Its scene, frontend or backend runs with your permissions. Keep only packages you trust.">Runs code</orc-chip>';
}

// A plugin installed from Git remembers its repository, branch and commit. The
// card shows them in one panel with the branch's status, a refresh icon and
// pin or follow, then the update log: commits not installed yet, the latest
// update open and earlier ones folded.
const shortSha = sha => String(sha || '').slice(0, 7);
function checkedAgo(iso) {
  const at = Date.parse(iso || '');
  if (!Number.isFinite(at)) return 'not checked yet';
  const minutes = Math.max(0, Math.floor((Date.now() - at) / 60000));
  const unit = (count, word) => `${count} ${word}${count === 1 ? '' : 's'} ago`;
  if (minutes < 1) return 'checked just now';
  if (minutes < 60) return `checked ${unit(minutes, 'minute')}`;
  if (minutes < 1440) return `checked ${unit(Math.floor(minutes / 60), 'hour')}`;
  return `checked ${unit(Math.floor(minutes / 1440), 'day')}`;
}
const dayLabel = at => at.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
// A commit's age, short enough for the log's right-hand column.
function shortAge(iso) {
  const at = new Date(iso || '');
  if (!Number.isFinite(at.getTime())) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - at) / 60000));
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return minutes < 7 * 1440 ? `${Math.floor(minutes / 1440)}d` : dayLabel(at);
}
const updatedAgo = iso => {
  const ago = checkedAgo(iso);
  return ago.startsWith('checked') ? `Updated${ago.slice(7)}` : '';
};

const GIT_LOG_SHOWN = 3;
function gitCommitsHtml(commits, compareUrl) {
  const rows = commits.slice(0, GIT_LOG_SHOWN).map(item => `<li><code>${esc(shortSha(item.sha))}</code><span class="app-plugin-git-msg" title="${esc(item.subject)}">${esc(item.subject)}</span><time datetime="${esc(item.date)}">${esc(shortAge(item.date))}</time></li>`).join('');
  const more = commits.length - GIT_LOG_SHOWN;
  const moreRow = more > 0 ? `<li class="app-plugin-git-more">${compareUrl
    ? `<a href="${esc(compareUrl)}" target="_blank" rel="noopener">+${more} more</a>` : `+${more} more`}</li>` : '';
  return rows || moreRow ? `<ul class="app-plugin-git-commits">${rows}${moreRow}</ul>` : '';
}

function gitUpdateHtml(update, heading) {
  const versions = update.fromVersion && update.toVersion && update.fromVersion !== update.toVersion
    ? `<span class="app-plugin-git-versions">v${esc(update.fromVersion)} → v${esc(update.toVersion)}</span>` : '';
  return `<div class="app-plugin-git-update"><p class="app-plugin-git-log-head"><strong>${esc(heading)}</strong> <span>${esc(updatedAgo(update.at))}</span> ${versions}</p>
    ${gitCommitsHtml(update.commits || [], update.compareUrl)}</div>`;
}

function gitSourceHtml(plugin, canManage) {
  const git = plugin.gitSource;
  const behind = Number.isFinite(git.behind) ? git.behind : null;
  const pinnedBehind = !git.follow && behind > 0;
  const checked = checkedAgo(git.checkedAt);
  // Locked by an organization's offer: only versions it approves arrive.
  const [followLead, followLabel] = git.approved ? ['Approved version', 'Follow approved versions'] : ['Following', 'Follow the branch'];
  const [state, lead] = git.follow ? ['ok', followLead]
    : behind > 0 ? ['behind', `${behind} newer commit${behind === 1 ? '' : 's'}`]
    : behind === 0 ? ['ok', 'Up to date'] : ['', ''];
  // A failed check turns the dot red; the note under the status says why.
  const dot = git.error ? 'error' : state;
  const status = lead ? `<strong>${esc(lead)}</strong> · ${checked}` : checked[0].toUpperCase() + checked.slice(1);
  const button = (action, label, title = '', cls = '') => `<button type="button" class="settings-btn-inline${cls}" data-plugin-git="${action}"${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`;
  // The same words as the Install from Git form; the tooltip names the commit.
  const statusButton = !canManage || pinnedBehind ? ''
    : git.follow ? button('git-pin', 'Stay on this commit', `Stay on ${shortSha(git.commit)} and stop ${git.approved ? 'updating' : 'following the branch'}`)
    : button('git-follow', followLabel);
  const behindButtons = canManage && pinnedBehind
    ? `<div class="app-plugin-git-actions">${git.latest ? button('git-update', `Update to ${shortSha(git.latest)}`, '', ' app-plugin-git-primary') : ''}${button('git-follow', followLabel)}</div>` : '';
  const check = canManage ? `<button type="button" class="settings-btn-inline app-plugin-git-check" data-plugin-git="git-check" aria-label="Check now" title="Check the branch for new commits">${ACTION_ICONS.apply}</button>` : '';
  const pending = pinnedBehind ? `<div class="app-plugin-git-update"><p class="app-plugin-git-log-head"><strong>Not installed yet</strong>${git.compareUrl
    ? ` <a href="${esc(git.compareUrl)}" target="_blank" rel="noopener">See what changed</a>` : ''}</p>
    ${gitCommitsHtml(git.pending || [], git.compareUrl)}${behindButtons}</div>` : '';
  const updates = git.updates || [];
  // With commits waiting, every update folds; otherwise the latest stays open.
  const open = pending ? [] : updates.slice(0, 1);
  const folded = updates.slice(open.length);
  const recent = !updates.length && git.recent?.length
    ? `<div class="app-plugin-git-update"><p class="app-plugin-git-log-head"><strong>Recent changes</strong></p>${gitCommitsHtml(git.recent)}</div>` : '';
  const log = pending + open.map(update => gitUpdateHtml(update, 'What changed')).join('') + recent;
  const oldest = new Date(folded.at(-1)?.at || '');
  const earlier = folded.length ? `<details class="app-plugin-git-earlier"><summary><span>${folded.length} ${open.length ? 'earlier ' : ''}update${folded.length === 1 ? '' : 's'}</span>${
    Number.isFinite(oldest.getTime()) ? `<span class="app-plugin-git-since">since ${esc(dayLabel(oldest))}</span>` : ''}</summary>
    ${folded.map(update => gitUpdateHtml(update, update.toVersion ? `v${update.toVersion}` : shortSha(update.to))).join('')}</details>` : '';
  return `<div class="app-plugin-git">
      <div class="app-plugin-git-top">
        <p class="app-plugin-git-meta"><span class="app-plugin-git-repo">${esc(git.repo || git.url)}</span><span class="app-plugin-git-branch"><span>branch</span> ${esc(git.branch)}${git.subdir ? ` <span>· folder</span> ${esc(git.subdir)}` : ''}</span></p>
        <code class="app-plugin-git-sha" title="${git.follow ? 'Installed commit' : 'Pinned at this commit'}">${esc(shortSha(git.commit))}</code>
        <p class="app-plugin-git-status"><span class="app-plugin-git-state">${dot ? `<span class="app-plugin-git-dot" data-state="${dot}" aria-hidden="true"></span>` : ''}<span>${status}</span>${check}</span>${statusButton}</p>
      </div>
      ${git.error ? `<p class="settings-note error app-plugin-git-error" role="status">Last check failed: ${esc(git.error.replace(/[.\s]*$/, '.'))} The installed copy keeps working.</p>` : ''}
      ${log ? `<div class="app-plugin-git-log">${log}</div>` : ''}
      ${earlier}
    </div>`;
}

// The same repository over the other transport: `https://host/owner/repo.git`
// and `git@host:owner/repo.git`. A page link (its branch and folder still in
// the address) or a local folder has no other form, so it stays as typed.
const GIT_CLONE_ADDRESS = [/^https:\/\/([\w.-]+(?::\d+)?)\/([\w./~-]+?)(?:\.git)?\/?$/i, /^(?:ssh:\/\/)?git@([\w.-]+)[:/]([\w./~-]+?)(?:\.git)?\/?$/i];
export function gitAddressFor(url, transport) {
  const raw = String(url || '').trim();
  const match = GIT_CLONE_ADDRESS.map(pattern => raw.match(pattern)).find(Boolean);
  if (!match || /\/(?:tree|blob|src|-)\//.test(match[2])) return raw;
  const host = match[1].toLowerCase();
  return transport === 'ssh' ? `git@${host.split(':')[0]}:${match[2]}.git` : `https://${host}/${match[2]}.git`;
}
export const gitTransportOf = url => /^(?:ssh:\/\/)?git@/i.test(url) ? 'ssh' : /^https:\/\//i.test(url) ? 'https' : null;

// Reads a pasted address or page link on the host: the clone address that
// works (HTTPS first, then SSH), the branch (the link's, else the
// repository's default) and the folder. Changes nothing.
async function resolvePluginGit(state, text) {
  const response = await fetch('/api/app-plugins', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'resolve-git', revision: state.revision, text }),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || `Lookup failed (${response.status})`), { code: result.code });
  return result;
}

// A request from outside the hub (the command palette) to open Install from
// Git with some fields filled in. A hub already showing takes it at once;
// otherwise it opens Settings → Plugins and the hub takes it once plugins have
// loaded. A request nobody took within a minute is dropped, so a later visit
// to Settings never pops up a form asked for long ago.
let gitInstallRequest = null;
let gitInstallOpener = null;
export function requestPluginGitInstall(fields = {}) {
  gitInstallRequest = { fields, at: Date.now() };
  if (settingsTabFromHash() === 'plugins' && gitInstallOpener?.()) return;
  location.hash = 'settings/plugins';
}
const takeRequestedGitFields = () => {
  const request = gitInstallRequest;
  gitInstallRequest = null;
  return request && Date.now() - request.at < 60000 ? request.fields : null;
};

function pluginGitDialog() {
  let dialog = document.getElementById('plugin-git-dialog');
  if (!dialog) {
    dialog = document.createElement('orc-dialog');
    dialog.id = 'plugin-git-dialog';
    dialog.className = 'plugin-zip-dialog plugin-git-dialog';
    dialog.setAttribute('heading', 'Install from Git');
    document.body.append(dialog);
  }
  return dialog;
}

const GIT_FOLLOW_HINTS = {
  pin: 'Update only when you choose.',
  follow: 'Installs each new commit, checked when Orc starts and about hourly.',
};
const pluginGitFormHtml = () => `<form class="plugin-git" data-plugin-git-form novalidate>
    <div class="plugin-git-field">
      <div class="plugin-git-field-top"><span class="settings-label" aria-hidden="true">Repository or GitHub link</span>
        <orc-segmented label="Connect with" data-git-transport value="https"><button type="button" value="https">HTTPS</button><button type="button" value="ssh">SSH</button></orc-segmented></div>
      <orc-input type="text" aria-label="Repository or GitHub link" placeholder="https://github.com/owner/repo/tree/branch" data-git-url></orc-input>
      <p class="settings-hint plugin-git-found" role="status" data-git-found hidden></p>
    </div>
    <div class="plugin-git-pair">
      <orc-input type="text" label="Branch" placeholder="The repository's default" data-git-branch></orc-input>
      <orc-input type="text" label="Folder (optional)" placeholder="Top of the repository" data-git-subdir></orc-input>
    </div>
    <div class="plugin-git-follow"><span class="settings-label" id="plugin-git-follow-label">After installing</span>
      <orc-segmented label="After installing" data-git-follow value="follow"><button type="button" value="follow">Follow the branch</button><button type="button" value="pin">Stay on this commit</button></orc-segmented>
      <p class="settings-hint" data-git-follow-hint>${GIT_FOLLOW_HINTS.follow}</p></div>
    <p class="plugin-zip-warn">A plugin from Git can run its own code with your permissions on this computer. Install only from a repository you trust. Orc uses the Git sign-in this computer already has.</p>
    <div class="plugin-zip-error plugin-git-error" role="alert" data-plugin-git-error hidden><p data-plugin-git-error-text></p><orc-button variant="secondary" size="compact" data-plugin-git-retry hidden></orc-button></div>
  </form>`;

const PLUGIN_TABS = [
  { id: 'public', label: 'Public', icon: HUB_ICONS.globe },
  { id: 'private', label: 'Private', icon: HUB_ICONS.lock },
];

function setupHtml(plugin, state) {
  const prompt = pluginSetup(plugin.id);
  if (prompt?.needed && canOpenPluginSettings(plugin, state)) {
    return `<p class="settings-note"><a href="#settings/plugin/${encodeURIComponent(plugin.id)}">${esc(prompt.label)}</a> ${esc(prompt.hint)}</p>`;
  }
  if (!plugin.setupPlugin) return '';
  const setup = state.plugins.find(other => other.id === plugin.setupPlugin);
  const name = esc(setup?.name || plugin.setupPlugin);
  if (!setup || (!pluginOn(setup) && !canSwitchPlugin(setup, state))) {
    return `<p class="settings-note">Needs ${name} on the host computer.</p>`;
  }
  if (!pluginOn(setup)) {
    return `<p class="settings-note">Needs ${name} <button type="button" class="settings-btn-inline" data-setup-plugin="${esc(setup.id)}">Turn on ${name}</button></p>`;
  }
  if (canOpenPluginSettings(setup, state)) {
    return `<p class="settings-note"><a href="#settings/plugin/${encodeURIComponent(setup.id)}">Open ${name} settings</a> to check your sign-in.</p>`;
  }
  return `<p class="settings-note">${name} is on. Manage sign-in on the host computer.</p>`;
}

const summaries = new Map([
  ['calendar', 'See meetings from your calendars alongside your runs.'],
  ['datadog', 'Match errors from Rails and Sidekiq releases to Orc runs.'],
  ['elevenlabs', 'Check Codex MCP access and your remaining API credits.'],
  ['evals', 'See every eval you have run, its scores and who won.'],
  ['feedback-recording', 'Record a test session with a transcript, clips and screenshots.'],
  ['linear-conflict-checks', 'Flag changes that overlap with work on other Linear tickets.'],
  ['mcp-client', 'Connect to MCP servers and try their tools, resources and prompts.'],
  ['postgres', 'Browse local Postgres databases and run SQL queries.'],
  ['pull-requests', 'Review pull requests, manage your queue and track review requests.'],
  ['qa-browser', 'Open a browser to test runs and pull requests or run QA steps.'],
  ['rex', 'Open Orc terminal tabs in the Rex app on this computer.'],
  ['slack', 'Read review channels and request reviews from a pull request.'],
  ['stay-awake', 'Keep this computer awake while Orc runs.'],
  ['vaults', 'Keep a page, runs and notes together for anything you work on.'],
]);

const connectHref = () => cloudAccountStatus()?.signedIn ? '#settings/account/connect-sync' : '#settings/account/connect';
// Set while the top switch has sent someone to Connect, so coming back lands on it.
let returnToShare = false;

// Whether this account keeps one list for all its computers. It does while it
// holds any shared choice; with none, each computer keeps its own.
function sharing() {
  const account = cloudAccountStatus();
  const sync = account?.pluginSync;
  if (sync && sync.supported !== false) return { sync, on: Object.keys(sync.scopes).length > 0 };
  return { sync: null, on: false, checking: !account, unavailable: Boolean(sync || account?.unavailable) };
}
const away = (scope, sync) => Boolean(scope?.id && scope.id !== sync.machine);
// Where a shareable plugin runs while the account keeps a list. One the list
// leaves out is set on each computer.
const placeOf = (plugin, sync) => {
  const scope = sync.scopes[plugin.id];
  if (!scope) return 'each';
  return !scope.id ? 'all' : away(scope, sync) ? 'other' : 'here';
};
const PLACES = [
  ['all', 'All computers', 'The switch changes every computer.'],
  ['here', 'Only this computer', 'On here, off on the others.'],
  ['each', 'Set on each computer', 'The switch changes this one only.'],
];
// The choice a menu was drawn with, to tell when another computer has changed it.
const scopeKey = (id, sync) => JSON.stringify(sync?.scopes[id] ?? null);
function placeMenuHtml(plugin, sync) {
  const place = placeOf(plugin, sync);
  const places = place === 'other' ? [['other', `Only on ${sync.scopes[plugin.id].name}`, 'Off on this computer.'], ...PLACES] : PLACES;
  const label = places.find(([value]) => value === place)[1];
  const name = esc(plugin.name);
  return `<orc-menu class="app-plugin-place" label="Where ${name} runs" trigger-label="${esc(label)}: where ${name} runs" data-plugin-place="${place}" data-scope="${esc(scopeKey(plugin.id, sync))}">
    <span slot="trigger">${esc(label)}</span>${places.map(([value, title, hint]) => `
    <button type="button" role="menuitemradio" aria-checked="${value === place}" data-place="${value}">${HUB_ICONS.check}<span><b>${esc(title)}</b><small>${hint}</small></span></button>`).join('')}
  </orc-menu>`;
}
// Connect carries only Orc's own tools (TOOLS in ui/connect_plugins.py). Every
// other plugin has a switch for this computer alone.
const canShare = (plugin, state, sync) => Boolean(sync?.tools?.includes(plugin.id) && state.canManage && canSwitchPlugin(plugin, state)
  && !isPrivatePlugin(plugin) && !plugin.linked && !plugin.gitSource && !plugin.error);
const listed = new Intl.ListFormat('en', { type: 'conjunction' });
const nameList = plugins => listed.format(plugins.map(plugin => plugin.name));

const scopeActionHtml = (value, label) => `<button type="button" class="settings-btn-inline" data-scope-action="${value}">${label}</button>`;
// Changes Connect has not taken yet. One is told under its row; several, or
// ones that cleared the list, in one line under the top switch.
const waitingToSync = sync => (sync?.pending || []).filter(key => sync.tools?.includes(key));
const waitsUnderRow = (waiting, shared) => shared && waiting.length === 1;

// What a shared plugin's row has to add to its switch.
function scopeNotesHtml(plugin, sync) {
  const scope = sync.scopes[plugin.id];
  const waiting = waitingToSync(sync);
  const issue = sync.issues?.[plugin.id];
  const other = away(scope, sync);
  const wanted = scope !== 'none' && !other;
  const value = scope?.id ? 'here' : scope;
  return `${waitsUnderRow(waiting, true) && waiting[0] === plugin.id ? `<p class="settings-note" role="status">Waiting to sync. ${scopeActionHtml('retry', 'Retry')}</p>` : ''}
  ${issue ? `<p class="settings-note error" role="alert">${esc(issue)}</p>` : ''}
  ${scope && pluginOn(plugin) !== wanted ? `<p class="settings-note">${pluginOn(plugin) ? 'On' : 'Off'} on this computer. ${other ? '' : scopeActionHtml(value, issue?.startsWith('Approve') ? 'Approve' : 'Apply here')}</p>` : ''}`;
}

function pluginRowHtml(plugin, state, zippable, refused, signIn) {
  const nameId = `app-plugin-name-${esc(plugin.id)}`;
  const isPrivate = isPrivatePlugin(plugin);
  const manageable = canSwitchPlugin(plugin, state);
  const { sync, on: shared } = sharing();
  const followsAccount = shared && canShare(plugin, state, sync);
  const connect = manageable && !isPrivate && pluginOn(plugin) && signIn[plugin.id] === false;
  const settingsLabel = connect ? `Connect ${plugin.name}` : `${plugin.name} settings`;
  const href = `#settings/plugin/${encodeURIComponent(plugin.id)}`;
  const buttons = [
    // Only a package installed by hand can really be deleted; Orc keeps its own.
    state.canManage && manageable && plugin.installed && !plugin.bundled ? iconButtonHtml('remove', 'Remove', nameId, 'settings-btn-inline app-plugin-remove') : '',
    state.canManage && ['stopping', 'error'].includes(plugin.state) ? iconButtonHtml('apply', 'Apply again', nameId) : '',
    canExportPlugin(plugin, state, zippable) ? exportButtonHtml(plugin) : '',
    canOpenPluginSettings(plugin, state) ? `<a class="app-plugin-cog${connect ? ' settings-btn-inline' : ''}" href="${href}" aria-label="${esc(settingsLabel)}" title="${esc(settingsLabel)}">${connect ? 'Connect' : 'Settings'}</a>` : '',
    manageable ? pluginSwitchHtml(plugin) : '',
  ].join('');
  const source = plugin.required ? 'Built in' : plugin.bundled && !plugin.private ? 'Bundled with Orc'
    : plugin.linked ? 'Linked folder' : plugin.gitSource ? 'From Git' : 'Private package';
  const version = plugin.version ? `v${esc(plugin.version)}` : '';
  const needs = (plugin.requires || []).map(id => state.plugins.find(other => other.id === id) || { name: id }).filter(other => !pluginOn(other));
  // The switch already says on or off, and one of Orc's own plugins needs no
  // word on where it came from. A state such as Stopping always shows.
  const quiet = manageable && !isPrivate && !plugin.linked;
  const details = [
    manageable && ['enabled', 'disabled', 'available'].includes(plugin.state) ? ''
      : `<span class="app-plugin-state">${esc(plugin.state[0].toUpperCase() + plugin.state.slice(1))}</span>`,
    quiet ? '' : source,
    quiet ? '' : version,
    needs.length ? `Needs ${esc(nameList(needs))}` : '',
    shared && manageable && !followsAccount && !plugin.error ? 'Stays on this computer' : '',
  ].filter(Boolean).join(' · ');
  const description = esc(summaries.get(plugin.id) || plugin.description);
  return `<li class="app-plugin-row" data-app-plugin="${esc(plugin.id)}" data-settings-anchor="plugin-${esc(plugin.id)}" data-plugin-tier="${isPrivate ? 'private' : 'public'}"${pluginOn(plugin) ? '' : ' data-off'} aria-labelledby="${nameId}">
    ${pluginIconHtml(plugin)}
    <div class="app-plugin-title">
      <div class="app-plugin-sub"><h3 id="${nameId}"${version ? ` title="${esc(plugin.name)} ${version}"` : ''}>${esc(plugin.name)}</h3>${followsAccount ? placeMenuHtml(plugin, sync) : ''}${trustChipHtml(plugin)}${details ? `<p class="app-plugin-meta">${details}</p>` : ''}</div>
      <p class="app-plugin-desc" title="${description}">${description}</p>
    </div>
    <div class="app-plugin-side">${buttons}</div>
    <div class="app-plugin-main">
      ${refused?.id === plugin.id ? `<p class="settings-note error" role="alert" data-plugin-refused>${esc(refused.text)}</p>` : ''}
      ${followsAccount ? scopeNotesHtml(plugin, sync) : ''}
      ${setupHtml(plugin, state)}
      ${plugin.gitSource ? gitSourceHtml(plugin, state.canManage) : ''}
      ${plugin.linked ? `<p class="settings-note app-plugin-linked">Orc reads <code>${esc(plugin.linked)}</code> directly, so saved edits show within a few seconds.</p>` : ''}
      ${plugin.message ? `<p class="settings-note">${esc(plugin.message)}</p>` : ''}
      ${plugin.error ? `<orc-accordion label="Error details"><pre>${esc(plugin.error)}</pre></orc-accordion>` : ''}
    </div>
  </li>`;
}

// What this person's organization offers and isn't installed here, whether or
// not they put the prompt off (ui/js/connect-offers.js).
const pluginOffersHtml = () => pluginOffers().map(offer => `<article class="app-plugin-offer" data-plugin-offer="${esc(offer.id)}" aria-labelledby="plugin-offer-${esc(offer.id)}">
    <div class="app-plugin-head">${pluginTileHtml()}
      <div class="app-plugin-title"><h3 id="plugin-offer-${esc(offer.id)}">${esc(offer.name)}</h3><p class="app-plugin-meta">${esc(offeredBy(offer))}</p></div>
      <div class="app-plugin-side"><button type="button" class="settings-btn-inline" data-plugin-offer-open="${esc(offer.id)}" aria-label="Install ${esc(offer.name)}">Install…</button></div></div>
    ${offer.description ? `<p class="settings-hint">${esc(offer.description)}</p>` : ''}
  </article>`).join('');

export async function mountPluginSettings(focusPlugin = null) {
  const card = $('app-plugin-settings');
  if (!card) return;
  const id = name => `app-plugin-${name}`;
  mounts.get(card)?.abort();
  const controller = new AbortController();
  mounts.set(card, controller);
  const { signal } = controller;
  let state;
  let query = '';
  let activeTab = 'public';
  let hasTabs = false;
  let lastCounts = { public: 0, private: 0 };
  let lastTotal = 0;
  // The source checkout's private plugins, each of which one click zips into
  // Downloads. Only Orc on this Mac lists any.
  let zippable = [];
  // The last switch Orc refused, and why. Its row says so, because the message
  // under the list can be a screen away from the switch that flipped back.
  let refused = null;
  let shownOffers = '';
  let shownFrame = '';
  let shareError = '';
  // Plugins that are on come first. Each keeps the place it had when the page
  // opened, so a pressed row never moves from under the pointer.
  const placedOn = new Map();
  let wasPluginsTab = settingsTabFromHash() === 'plugins';
  const shownPlugins = () => state.plugins.filter(hubPlugin);
  const pluginIdFromAnchor = anchor => (anchor?.startsWith('plugin-') ? anchor.slice('plugin-'.length) : anchor);
  const tabOf = plugin => (isPrivatePlugin(plugin) ? 'private' : 'public');
  const tabMeta = tab => PLUGIN_TABS.find(item => item.id === tab) || PLUGIN_TABS[0];
  const inPlace = list => {
    for (const plugin of list) if (!placedOn.has(plugin.id)) placedOn.set(plugin.id, pluginOn(plugin));
    return [...list].sort((a, b) => placedOn.get(b.id) - placedOn.get(a.id));
  };

  const updateCountStatus = () => {
    const status = card.querySelector('[data-plugin-count]');
    if (!status) return;
    const totalVisible = lastCounts.public + lastCounts.private;
    const noun = count => `${count} plugin${count === 1 ? '' : 's'}`;
    if (hasTabs) {
      const otherTab = activeTab === 'public' ? 'private' : 'public';
      const activeShown = lastCounts[activeTab];
      const otherShown = lastCounts[otherTab];
      status.textContent = totalVisible === lastTotal ? noun(lastTotal)
        : activeShown === 0 && otherShown > 0 ? `No ${activeTab} plugins match; ${otherShown} in ${tabMeta(otherTab).label}`
        : totalVisible ? `Showing ${totalVisible} of ${noun(lastTotal)}` : 'No plugins match';
      return;
    }
    status.textContent = totalVisible === lastTotal ? noun(lastTotal)
      : totalVisible ? `Showing ${totalVisible} of ${noun(lastTotal)}` : 'No plugins match';
  };

  const selectTab = (tab, { focus = false } = {}) => {
    activeTab = tab === 'private' ? 'private' : 'public';
    for (const button of card.querySelectorAll('[data-plugin-tab]')) {
      const selected = button.dataset.pluginTab === activeTab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected) {
        revealRailKey(button);
        if (focus) button.focus();
      }
    }
    for (const panel of card.querySelectorAll('[data-plugin-panel]')) {
      panel.hidden = panel.dataset.pluginPanel !== activeTab;
    }
    showSharing();
    updateCountStatus();
  };

  const emptyHtml = (tab, otherShown) => {
    const trimmed = query.trim();
    if (!trimmed) return `<p class="settings-note">No ${tab} plugins yet.</p>`;
    if (hasTabs && otherShown > 0) {
      const otherTab = tab === 'public' ? 'private' : 'public';
      return `<p class="settings-note">No ${tab} plugins match “${esc(trimmed)}”.</p><button type="button" class="settings-btn-inline app-plugin-tab-jump" data-plugin-tab-jump="${otherTab}">Show ${otherShown} in ${tabMeta(otherTab).label}</button>`;
    }
    return `<p class="settings-note">Nothing matches “${esc(trimmed)}”. Try another name or word. Themes live in <a href="#settings/appearance">Appearance</a>.</p>`;
  };

  const applyFilter = () => {
    const needle = query.trim().toLocaleLowerCase();
    const counts = { public: 0, private: 0 };
    lastTotal = 0;
    for (const row of card.querySelectorAll('.app-plugin-row')) {
      const plugin = state.plugins.find(candidate => candidate.id === row.dataset.appPlugin);
      const text = `${plugin.name} ${plugin.description} ${(plugin.keywords || []).join(' ')} ${summaries.get(plugin.id) || ''}`.toLocaleLowerCase();
      // People often type a two-word name like Grok Bot as one word.
      row.hidden = !text.includes(needle) && !text.split(/[^\p{L}\p{N}]+/u)
        .some((word, i, words) => i > 0 && (words[i - 1] + word).startsWith(needle));
      if (!row.hidden) counts[row.dataset.pluginTier]++;
      lastTotal++;
    }
    lastCounts = counts;
    for (const panel of card.querySelectorAll('[data-plugin-panel]')) {
      const tab = panel.dataset.pluginPanel;
      const shown = counts[tab];
      if (hasTabs) card.querySelector(`[data-plugin-tab-count="${tab}"]`).textContent = String(shown);
      const list = panel.querySelector('.app-plugin-list');
      list.hidden = shown === 0;
      // Two columns read down the first, then the second (app-plugins.css).
      list.style.setProperty('--rows', Math.ceil(shown / 2));
      const empty = panel.querySelector('[data-app-plugin-empty]');
      empty.hidden = shown > 0;
      empty.innerHTML = shown ? '' : emptyHtml(tab, counts[tab === 'public' ? 'private' : 'public']);
    }
    updateCountStatus();
  };

  const tabsHtml = () => `<div class="cp-rail app-plugin-tabs" role="tablist" aria-label="Plugin collections" data-plugin-tabs>${PLUGIN_TABS.map(tab => {
    const selected = tab.id === activeTab;
    return `<button type="button" class="cp-key app-plugin-tab app-plugin-tab-${tab.id}" id="${id(`tab-${tab.id}`)}" role="tab" data-plugin-tab="${tab.id}" aria-controls="${id(`panel-${tab.id}`)}" aria-selected="${selected}" tabindex="${selected ? 0 : -1}">${tab.icon}<span>${tab.label}</span><span class="app-plugin-tab-count" data-plugin-tab-count="${tab.id}"></span></button>`;
  }).join('')}</div>`;

  const signIn = {};
  const panelHtml = (tab, list) => `<div class="app-plugin-panel" data-plugin-panel="${tab}"${hasTabs ? ` id="${id(`panel-${tab}`)}" role="tabpanel" aria-labelledby="${id(`tab-${tab}`)}"${tab === activeTab ? '' : ' hidden'}` : ''}>
    <ul class="app-plugin-list" aria-label="${tabMeta(tab).label} plugins">${inPlace(list).map(plugin => pluginRowHtml(plugin, state, zippable, refused, signIn)).join('')}</ul>
    <div class="app-plugin-empty" data-app-plugin-empty hidden></div>
  </div>`;

  const dropHtml = () => (state.canManage ? `<div class="app-plugin-drop" aria-hidden="true"><div><strong>Drop to check this plugin</strong><span>Orc shows what it adds before anything installs</span></div></div>` : '');

  // The top switch and the line it has to say.
  function showSharing() {
    const control = card.querySelector('[data-plugin-share]');
    if (!control) return;
    const { sync, on, checking, unavailable } = sharing();
    control.checked = on;
    control.toggleAttribute('disabled', Boolean(checking || unavailable));
    const hint = card.querySelector('[data-plugin-share-hint]');
    hint.classList.toggle('is-waiting', Boolean(checking));
    hint.textContent = checking ? 'Checking Orc Connect…'
      : unavailable ? 'Plugin sync is unavailable. Check Orc Connect and refresh plugins.'
      : !on ? 'Off, so each switch below changes this computer only.'
      : activeTab === 'private' ? 'On, but private plugins stay on this computer.'
      : state.plugins.some(plugin => canShare(plugin, state, sync) && placeOf(plugin, sync) !== 'all') ? 'On, except where a plugin below says otherwise.'
      : 'On, so each switch below changes all of them.';
    const waiting = waitingToSync(sync);
    card.querySelector('[data-plugin-share-note]').innerHTML = `${shareError ? `<p class="settings-note error" role="alert">${esc(shareError)}</p>` : ''}${
      waiting.length && !waitsUnderRow(waiting, on)
        ? `<p class="settings-note" role="status">${waiting.length} change${waiting.length === 1 ? '' : 's'} waiting to sync. ${scopeActionHtml('retry', 'Retry')}</p>` : ''}`;
  }

  const PLACE = '[data-plugin-place]';
  const SHARE = 'Same plugins on all my computers';
  const manageHtml = () => `<orc-menu class="app-plugin-install" label="Install a plugin" size="compact" no-chevron data-plugin-install>
      <span slot="trigger">Install…</span>
      <button type="button" role="menuitem" data-plugin-zip-pick>From a zip…</button>
      <button type="button" role="menuitem" data-plugin-git-open>From Git…</button>
      <button type="button" role="menuitem" data-action="refresh">Refresh plugins</button>
      <p class="app-plugin-menu-note" role="none">Or drop a zip anywhere in Orc. Plugins run with your permissions.</p>
    </orc-menu>
    <div class="app-plugin-share">
      <div><strong>${SHARE}</strong><p class="settings-hint" id="${id('share-hint')}" data-plugin-share-hint></p></div>
      <orc-switch class="app-plugin-switch" data-plugin-share aria-label="${SHARE}" aria-describedby="${id('share-hint')}"></orc-switch>
    </div>`;
  const pairedHtml = () => `<button type="button" class="settings-btn-inline" data-action="refresh">Refresh plugins</button>
    <p class="settings-hint app-plugin-share">${state.canSwitch ? 'Plugins on the host computer. Turn a plugin off to hide it; its data is kept.'
      : 'Plugins on the host computer. To turn plugins on or off, open Orc on that computer.'}</p>`;
  // Everything but the lists is drawn once, so a late reply or a pressed
  // switch leaves the search and an open menu alone.
  const frameHtml = () => `<fieldset class="settings-fieldset"><legend id="${id('title')}" class="settings-label">Plugin hub</legend>
      <div class="app-plugin-offers" data-plugin-offers></div>
      <div class="app-plugin-tools">
        ${hasTabs ? tabsHtml() : ''}
        <div class="app-plugin-search-box">${HUB_ICONS.search}<input type="search" id="${id('search')}" class="app-plugin-search" data-plugin-search placeholder="Search plugins" aria-label="Search plugins" aria-controls="${id('list')}" aria-describedby="${id('count')}" autocomplete="off" spellcheck="false"></div>
        ${state.canManage ? manageHtml() : pairedHtml()}
      </div>
      <div class="app-plugin-share-note" data-plugin-share-note></div>
      <p class="app-plugin-count-sr" id="${id('count')}" data-plugin-count role="status" aria-live="polite"></p>
      <div class="app-plugin-panels" id="${id('list')}"></div>
      <p class="settings-note app-plugin-message" role="status" data-plugin-message></p></fieldset>`;

  // Set while a redraw waits for an open menu to close.
  let redrawDue = false;
  const render = () => {
    redrawDue = false;
    const all = shownPlugins();
    const privatePlugins = all.filter(isPrivatePlugin);
    const publicPlugins = all.filter(plugin => !isPrivatePlugin(plugin));
    hasTabs = privatePlugins.length > 0;
    if (!hasTabs) activeTab = 'public';
    else if (!publicPlugins.length) activeTab = 'private';
    const frame = JSON.stringify([state.canManage, state.canSwitch, hasTabs]);
    if (frame !== shownFrame || !card.querySelector('.app-plugin-panels')) {
      card.innerHTML = frameHtml();
      card.querySelector('[data-plugin-search]').value = query;
      shownFrame = frame;
      shownOffers = '';
    }
    showOffers();
    // A change in progress turned these off (perform).
    for (const button of card.querySelectorAll('.app-plugin-tools button')) button.disabled = false;
    card.querySelector('.app-plugin-panels').innerHTML = `${panelHtml('public', publicPlugins)}${hasTabs ? panelHtml('private', privatePlugins) : ''}${dropHtml()}`;
    showSharing();
    applyFilter();
  };
  const renderLoadError = message => {
    card.innerHTML = `<fieldset class="settings-fieldset"><legend id="${id('title')}" class="settings-label">Plugin hub</legend>
      <p class="settings-note error" role="status" data-plugin-message>${esc(message)}</p>
      <div><button type="button" class="settings-btn-inline app-plugin-refresh-btn" data-action="refresh">${ACTION_ICONS.apply}<span>Refresh plugins</span></button></div></fieldset>`;
  };
  // A re-render nobody asked for (a late reply) rebuilds the hub's markup, so
  // focus would fall to the page: find the same control again and put it back.
  // The switch comes first: Remove must never be one stray press away.
  const focusRow = row => {
    const target = row?.querySelector('orc-switch') || row?.querySelector('button:not(.app-plugin-remove)');
    target?.focus({ preventScroll: true });
    return !!target;
  };
  // An open menu would close under the pointer, so the redraw waits for it.
  const renderKeepingFocus = () => {
    redrawDue = Boolean(card.querySelector('[data-plugin-place][open]'));
    if (redrawDue) return;
    const focused = card.contains(document.activeElement) ? document.activeElement : null;
    const row = focused?.closest('[data-app-plugin]')?.dataset.appPlugin;
    const inRow = ['.app-plugin-cog', 'orc-switch', '[data-private-zip]', '[data-scope-action]', '[data-plugin-place]'].find(selector => focused?.matches(selector));
    const inNote = focused?.closest('[data-plugin-share-note]');
    render();
    // The search, the tabs and the top switch are not redrawn.
    if (!focused || focused.isConnected) return;
    if (inNote) { focusHub('[data-plugin-share-note] [data-scope-action]', '[data-plugin-share]'); return; }
    if (!row) return;
    const scope = card.querySelector(`[data-app-plugin="${CSS.escape(row)}"]`);
    const again = inRow && scope?.querySelector(inRow);
    if (again) again.focus({ preventScroll: true });
    else focusRow(scope);
  };
  card.addEventListener('error', event => {
    if (!event.target.matches?.('img.app-plugin-icon')) return;
    const plugin = state?.plugins.find(candidate => candidate.id === event.target.closest('[data-app-plugin]')?.dataset.appPlugin);
    if (plugin) event.target.outerHTML = pluginTileHtml(plugin);
  }, { capture: true, signal });
  card.addEventListener('change', event => {
    event.stopPropagation();
    if (event.target.matches?.('[data-plugin-share]')) { share(event.target.checked); return; }
    if (!event.target.matches?.('[data-plugin-switch]')) return;
    const pluginId = event.target.closest('[data-app-plugin]')?.dataset.appPlugin;
    switchPlugin(state.plugins.find(candidate => candidate.id === pluginId), event.target.checked);
  }, { signal });
  // The redraw that waited for a menu. A press that closed it is finished
  // first, so what was pressed is still there to take the click, and a change
  // that starts draws the rows itself.
  let pressing = false;
  const redrawIfDue = () => setTimeout(() => {
    if (redrawDue && !pressing && !busy && !signal.aborted && card.isConnected) renderKeepingFocus();
  });
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
    window.addEventListener(type, () => {
      pressing = type === 'pointerdown';
      if (redrawDue && !pressing) redrawIfDue();
    }, { capture: true, signal });
  }
  // `close` does not bubble.
  card.addEventListener('close', event => {
    if (redrawDue && event.target.matches?.('[data-plugin-place]')) redrawIfDue();
  }, { capture: true, signal });
  card.addEventListener('input', event => {
    event.stopPropagation();
    if (!event.target.matches?.('[data-plugin-search]')) return;
    query = event.target.value;
    applyFilter();
  }, { signal });
  card.addEventListener('keydown', event => {
    const tab = event.target.closest?.('[data-plugin-tab]');
    if (!tab) return;
    const tabs = [...card.querySelectorAll('[data-plugin-tab]')];
    const at = tabs.indexOf(tab);
    if (at < 0) return;
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(tabs[(next + tabs.length) % tabs.length].dataset.pluginTab, { focus: true });
  }, { signal });
  const shownRow = pluginId => {
    const row = pluginId ? card.querySelector(`[data-app-plugin="${CSS.escape(pluginId)}"]:not([hidden])`) : null;
    return row?.closest('[hidden]') ? null : row;
  };
  window.addEventListener('orc-plugin-setup', () => {
    if (state && card.isConnected) renderKeepingFocus();
  }, { signal });
  function openPluginSetup(plugin, firstInstall, requested = false) {
    if (!card.isConnected || settingsTabFromHash() !== 'plugins' || !canOpenPluginSettings(plugin, state)) return false;
    const setup = pluginSetup(plugin.id);
    if (!requested && !(setup && (firstInstall || setup.needed || setup.openOnEnable))) return false;
    location.hash = 'settings/plugin/' + encodeURIComponent(plugin.id);
    return true;
  }
  let busy = false;
  // Asks first. A no puts the switches back and leaves focus where it was.
  const agreed = async (question, refocus) => {
    busy = true;
    const ok = await confirmChange(question);
    busy = false;
    if (signal.aborted) return false;
    if (!ok) { render(); refocus(); }
    return ok;
  };
  // One change at a time: the redraw after it turns these back on.
  const lockControls = () => {
    for (const control of card.querySelectorAll('button')) control.disabled = true;
    for (const control of card.querySelectorAll('orc-switch, [data-plugin-place]')) control.toggleAttribute('disabled', true);
  };
  // A switch reaches other computers only while its plugin runs on all of them.
  // Otherwise it changes this one, and a plugin kept on one computer is from
  // then on set on each, so the others stay as they are.
  const switchPlugin = async (plugin, on, options = {}) => {
    // The account says how far this switch reaches, so a press waits for it.
    if (state.canManage && !cloudAccountStatus()) {
      if (busy) return;
      busy = true;
      lockControls();
      await loadCloud();
      busy = false;
      if (signal.aborted) return;
    }
    const { sync, on: shared } = sharing();
    const place = shared && canShare(plugin, state, sync) ? placeOf(plugin, sync) : 'each';
    if (place === 'all') return choose(plugin, on ? 'everywhere' : 'none', options);
    return perform(switchAction(plugin, on), plugin.id, { ...options, save: place === 'each' ? null : saveChoice(plugin, null) });
  };
  const saveChoice = (plugin, value) => {
    const { userId } = cloudAccountStatus();
    const choice = { userId, key: plugin.id, value, previous: sharing().sync.scopes[plugin.id] ?? null, revision: state.revision };
    return () => connectApi('/plugin-choice', choice);
  };
  // Saves where one plugin runs: everywhere, none, here alone, or null to
  // leave each computer its own.
  const choose = async (plugin, value, options = {}) => {
    if (busy) return;
    const key = plugin.id;
    const { sync } = sharing();
    const save = saveChoice(plugin, value);
    const previous = sync.scopes[key] ?? null;
    // Where it may be on now and would not be after this.
    const elsewhere = previous?.id ? away(previous, sync) && previous.name : previous !== 'none' && 'other synced computers';
    if (value && value !== 'everywhere' && elsewhere && !await agreed({
      heading: value === 'none' ? `Turn off ${plugin.name} everywhere?` : `Keep ${plugin.name} only here?`,
      text: `${plugin.name} will turn off on ${elsewhere} at the next sync. Its data stays on each computer.`,
      ok: value === 'none' ? 'Turn off' : previous?.id ? 'Move here' : 'Keep only here',
    }, () => { if (!focusInRow(key, options.focus)) focusHub(options.focus); })) return;
    await perform('scope', key, { ...options, save });
  };
  // The top switch. On makes this computer's list the account's. Off clears
  // that list, and every computer keeps the plugins it has.
  const share = async on => {
    const { sync } = sharing();
    if (busy || !sync) {
      showSharing();
      if (!sync) { returnToShare = true; location.hash = connectHref(); }
      return;
    }
    const { userId } = cloudAccountStatus();
    const revision = state.revision;
    const plugins = state.plugins.filter(plugin => canShare(plugin, state, sync));
    const choices = on
      ? plugins.map(plugin => ({ key: plugin.id, value: pluginOn(plugin) ? 'everywhere' : 'none', previous: sync.scopes[plugin.id] ?? null }))
      : Object.entries(sync.scopes).map(([key, previous]) => ({ key, value: null, previous }));
    if (on) {
      const ons = plugins.filter(pluginOn);
      const offs = plugins.filter(plugin => !pluginOn(plugin));
      const changes = [ons.length && `turn on ${nameList(ons)}`, offs.length && `turn off ${nameList(offs)}`].filter(Boolean).join('. They ');
      if (!await agreed({
        heading: 'Use this computer’s plugins on all of them?',
        text: `At the next sync, your other computers ${changes}. Data and private plugins stay as they are.`,
        ok: 'Share this list', danger: offs.length > 0,
      }, () => focusHub('[data-plugin-share]'))) return;
    }
    await perform('scope', null, { save: () => connectApi('/plugin-choice', { userId, choices, revision }), focus: '[data-plugin-share]' });
  };

  const perform = async (action, pluginId, { openSetup = false, save = null, focus = '' } = {}) => {
    if (busy) return;
    busy = true;
    refused = null;
    shareError = '';
    const shared = sharing().on;
    hubMessage('');
    lockControls();
    try {
      // The switch goes first: one Orc refuses then leaves the saved choice alone.
      if (!['scope', 'refresh'].includes(action)) state = await mutatePlugins(state, action, { id: pluginId });
      if (save) {
        const userId = cloudAccountStatus()?.userId;
        const result = await save();
        if (userId === cloudAccountStatus()?.userId) publishCloud(result);
      }
      else if (action === 'refresh' && state.canManage) await loadCloud();
      // Saving a choice syncs, which can change plugins here.
      if (save || action === 'refresh') state = await refreshAppPlugins();
      if (signal.aborted) return;
      render();
      checkSignIns();
      if ((openSetup || action === 'add' || action === 'enable') &&
          openPluginSetup(state.plugins.find(plugin => plugin.id === pluginId), action === 'add', openSetup)) return;
      if (pluginId && shared && !sharing().on) hubMessage('No plugin is shared now, so each computer keeps its own list.');
      else if (!waitingToSync(sharing().sync).length) hubMessage('Plugin state applied.');
      // Search can hide the row just changed, so focus stays in the hub.
      // The row is the one just clicked, so focusing it must not scroll the page.
      if (!focusInRow(pluginId, focus)) focusHub(focus);
    } catch (error) {
      if (signal.aborted) return;
      if (!state) { renderLoadError(error.message); return; }
      // Connect says why it refused a choice. What it was refused against has
      // moved on, so read both again before the switches are drawn.
      if (save) {
        await loadCloud();
        state = await refreshAppPlugins().catch(() => state);
        if (signal.aborted) return;
      }
      const text = error.status === 409 && !save ? 'Plugins changed elsewhere. Choose Refresh plugins, then try again.' : error.message;
      if (pluginId) refused = { id: pluginId, text };
      else if (save) shareError = text;
      render();
      if (focusInRow(pluginId, focus)) return;
      if (!shareError) hubMessage(text);
      focusHub(focus);
    } finally {
      busy = false;
    }
  };

  // Back to a changed plugin's row: the menu that was pressed, else its switch.
  function focusInRow(pluginId, focus) {
    const row = shownRow(pluginId);
    const menu = focus === PLACE && row?.querySelector(PLACE);
    if (!menu) return focusRow(row);
    menu.focus({ preventScroll: true });
    return true;
  }
  // Focus on what was pressed: the first control named that is there, else where Refresh is, else the search.
  function focusHub(...selectors) {
    const target = selectors.filter(Boolean).map(selector => card.querySelector(selector)).find(Boolean)
      || card.querySelector('[data-plugin-install]')?.shadowRoot?.querySelector('button')
      || card.querySelector('.app-plugin-tools [data-action="refresh"], [data-plugin-search]');
    target?.focus({ preventScroll: true });
  }
  function hubMessage(text) {
    const message = card.querySelector('[data-plugin-message]');
    if (message) message.textContent = text;
  }
  const checkZip = file => {
    hubMessage('');
    checkPluginZip(file, (result, installed, firstInstall) => {
      if (signal.aborted) return;
      state = result;
      render();
      if (firstInstall && openPluginSetup(installed, true)) return;
      if (installed && hasTabs) selectTab(tabOf(installed));
      hubMessage(result.message || `Installed ${installed?.name || result.installedId}.`);
      card.querySelector(`[data-app-plugin="${CSS.escape(result.installedId)}"]:not([hidden]) orc-switch`)?.focus();
    });
  };
  // Install from Git: one form. A pasted address or page link is looked up on
  // the host, which fills in the branch, the folder and HTTPS or SSH. Errors
  // stay in the dialog with the inputs, with a retry over the other transport
  // when the sign-in was turned down.
  const openGitInstall = (fields = {}) => {
    hubMessage('');
    const dialog = pluginGitDialog();
    dialog.innerHTML = `<div class="plugin-zip">${pluginGitFormHtml()}</div><div slot="footer" class="plugin-zip-actions"><orc-button variant="secondary" data-plugin-git-close>Cancel</orc-button><orc-button variant="primary" data-plugin-git-install>Install</orc-button></div>`;
    const field = name => dialog.querySelector(`[data-git-${name}]`);
    const url = field('url');
    const transport = field('transport');
    const found = field('found');
    const mode = field('follow');
    const error = dialog.querySelector('[data-plugin-git-error]');
    const errorText = dialog.querySelector('[data-plugin-git-error-text]');
    const retry = dialog.querySelector('[data-plugin-git-retry]');
    const install = dialog.querySelector('[data-plugin-git-install]');
    url.value = fields.url || '';
    field('branch').value = fields.branch || '';
    field('subdir').value = fields.subdir || '';
    mode.addEventListener('change', () => {
      dialog.querySelector('[data-git-follow-hint]').textContent = GIT_FOLLOW_HINTS[mode.value === 'follow' ? 'follow' : 'pin'];
    });
    const value = name => String(field(name).value || '').trim();
    const show = (text, code) => {
      errorText.textContent = text;
      // A turned-down sign-in may work over the other transport.
      const other = code === 'auth' && { https: 'ssh', ssh: 'https' }[gitTransportOf(value('url'))];
      retry.hidden = !other;
      if (other) { retry.dataset.transport = other; retry.textContent = `Retry with ${other === 'ssh' ? 'SSH' : 'HTTPS'}`; }
      error.hidden = false;
    };
    const clearError = () => { error.hidden = true; retry.hidden = true; };
    const LOOKING = 'Looking up the repository…';
    const setFound = html => { found.innerHTML = html; found.hidden = !html; found.classList.toggle('pending-status', html === LOOKING); };
    // The address the last lookup ran for, so the form's own rewrite of the
    // address after a lookup does not start another one.
    let lookedUp = '';
    let lookup = 0;
    const resolve = async () => {
      const text = value('url');
      if (!text || text === lookedUp || !/[/:]/.test(text)) return;
      lookedUp = text;
      const mine = ++lookup;
      setFound(LOOKING);
      try {
        const result = await resolvePluginGit(state, text);
        if (mine !== lookup || !dialog.isConnected) return;
        lookedUp = result.url;
        url.value = result.url;
        if (result.transport) transport.value = result.transport;
        field('branch').value = result.branch || '';
        field('subdir').value = result.subdir || '';
        const branch = result.branch ? `branch <code>${esc(result.branch)}</code>` : '';
        const folder = result.subdir ? `, folder <code>${esc(result.subdir)}</code>` : '';
        setFound(result.fromLink ? `From the link you pasted: ${branch}${folder}.` : branch ? `Default ${branch}.` : '');
        if (result.error) show(result.error.message, result.error.kind); else clearError();
      } catch (failure) {
        if (mine !== lookup || !dialog.isConnected) return;
        setFound('');
        show(failure.message, failure.code);
      }
    };
    let typing = 0;
    url.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(resolve, 500); });
    url.addEventListener('change', () => { clearTimeout(typing); resolve(); });
    // HTTPS or SSH rewrites the address; the branch and folder stay.
    transport.addEventListener('change', () => {
      const next = gitAddressFor(value('url'), transport.value);
      if (next === value('url')) return;
      lookedUp = next;
      url.value = next;
      clearError();
    });
    dialog.querySelector('[data-plugin-git-close]').onclick = () => dialog.close();
    const submit = async () => {
      const source = value('url');
      if (!source) { show('Enter the repository to install from.'); url.focus(); return; }
      clearError();
      install.toggleAttribute('disabled', true);
      install.textContent = 'Installing…';
      try {
        const previous = state;
        const result = await mutatePlugins(state, 'install-git', {
          url: source, branch: value('branch'), subdir: value('subdir'), follow: mode.value === 'follow',
        });
        dialog.close();
        if (signal.aborted) return;
        const firstInstall = !previous.plugins.some(plugin => plugin.id === result.installedId && plugin.installed);
        state = result;
        render();
        const installed = state.plugins.find(plugin => plugin.id === result.installedId);
        if (firstInstall && openPluginSetup(installed, true)) return;
        if (installed && hasTabs) selectTab(tabOf(installed));
        hubMessage(result.message || `${installed?.name || result.installedId} installed from Git.`);
      } catch (failure) {
        show(failure.message, failure.code);
        install.toggleAttribute('disabled', false);
        install.textContent = 'Install';
        // A refusal for a stale revision passes once the hub holds the new one.
        try { state = await refreshAppPlugins(); if (!signal.aborted) render(); } catch { /* the hub keeps its last state */ }
      }
    };
    retry.addEventListener('click', () => {
      transport.value = retry.dataset.transport;
      lookedUp = url.value = gitAddressFor(value('url'), retry.dataset.transport);
      submit();
    });
    install.onclick = submit;
    dialog.querySelector('form').addEventListener('submit', event => { event.preventDefault(); submit(); });
    dialog.show();
    if (fields.url) resolve();
    // A filled-in repository leaves the branch, the part most likely to need a look.
    field(fields.url ? 'branch' : 'url').focus();
  };
  // Takes a waiting palette request once plugins have loaded. A paired browser
  // cannot install, so it says why instead of opening a form that would fail.
  const takeGitInstallRequest = () => {
    if (!gitInstallRequest || !state || signal.aborted || !card.isConnected || settingsTabFromHash() !== 'plugins') return false;
    const fields = takeRequestedGitFields();
    if (!fields) return false;
    if (!state.canManage) { hubMessage('Install plugins from Orc on the host computer.'); return true; }
    openGitInstall(fields);
    return true;
  };
  gitInstallOpener = takeGitInstallRequest;
  signal.addEventListener('abort', () => { if (gitInstallOpener === takeGitInstallRequest) gitInstallOpener = null; });
  const takeFiles = files => {
    if (files.length !== 1) { hubMessage('Drop one plugin zip at a time.'); return; }
    if (!isZipFile(files[0])) { hubMessage(`${files[0].name} is not a zip. Drop a plugin's .zip file.`); return; }
    checkZip(files[0]);
  };
  const pickZip = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,application/zip';
    input.hidden = true;
    input.setAttribute('data-plugin-zip-input', '');
    const done = () => input.remove();
    input.addEventListener('change', () => { const files = [...input.files]; done(); if (files.length) takeFiles(files); }, { once: true });
    input.addEventListener('cancel', done, { once: true });
    document.body.append(input);
    input.click();
  };
  // The hub's own state, so a render mid-drag keeps the overlay showing.
  let dragDepth = 0;
  const carriesFiles = event => Boolean(state?.canManage) && [...(event.dataTransfer?.types || [])].includes('Files');
  card.addEventListener('dragenter', event => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    dragDepth += 1;
    card.toggleAttribute('data-zip-drag', true);
  }, { signal });
  card.addEventListener('dragover', event => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    card.toggleAttribute('data-zip-drag', true);
  }, { signal });
  card.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) card.removeAttribute('data-zip-drag');
  }, { signal });
  card.addEventListener('drop', event => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    card.removeAttribute('data-zip-drag');
    takeFiles([...event.dataTransfer.files]);
  }, { signal });
  card.addEventListener('click', event => {
    const scope = event.target.closest('[data-scope-action]');
    if (scope) {
      event.stopPropagation();
      const key = scope.closest('[data-app-plugin]')?.dataset.appPlugin;
      if (scope.dataset.scopeAction === 'retry') perform('refresh', key, { save: () => connectApi('/sync-now', {}), focus: '[data-plugin-share]' });
      else choose(state.plugins.find(plugin => plugin.id === key), scope.dataset.scopeAction);
      return;
    }
    const place = event.target.closest('button[data-place]');
    if (place) {
      event.stopPropagation();
      const plugin = state.plugins.find(candidate => candidate.id === place.closest('[data-app-plugin]').dataset.appPlugin);
      const { sync } = sharing();
      if (place.closest(PLACE).dataset.scope !== scopeKey(plugin.id, sync)) {
        refused = { id: plugin.id, text: 'This changed on another computer. Check where it runs and choose again.' };
        renderKeepingFocus();
        return;
      }
      if (place.getAttribute('aria-checked') === 'true') return;
      // One kept on a single computer is on there, so all of them turn on.
      const everywhere = sync.scopes[plugin.id]?.id || pluginOn(plugin) ? 'everywhere' : 'none';
      choose(plugin, { all: everywhere, here: 'here', each: null }[place.dataset.place], { focus: PLACE });
      return;
    }
    const offer = event.target.closest('button[data-plugin-offer-open]');
    if (offer) {
      event.stopPropagation();
      reviewPluginOffer(offer.dataset.pluginOfferOpen);
      return;
    }
    const git = event.target.closest('button[data-plugin-git]');
    if (git && !git.disabled) {
      event.stopPropagation();
      // The refresh icon spins while the check runs; perform disables it, and its re-render replaces it.
      if (git.dataset.pluginGit === 'git-check') git.setAttribute('aria-busy', 'true');
      perform(git.dataset.pluginGit, git.closest('[data-app-plugin]')?.dataset.appPlugin);
      return;
    }
    const gitOpen = event.target.closest('button[data-plugin-git-open]');
    if (gitOpen && !gitOpen.disabled) {
      event.stopPropagation();
      openGitInstall();
      return;
    }
    const pick = event.target.closest('button[data-plugin-zip-pick]');
    if (pick && !pick.disabled) {
      event.stopPropagation();
      pickZip();
      return;
    }
    const tab = event.target.closest('[data-plugin-tab]');
    if (tab && !tab.disabled) {
      event.stopPropagation();
      selectTab(tab.dataset.pluginTab);
      return;
    }
    const jump = event.target.closest('[data-plugin-tab-jump]');
    if (jump && !jump.disabled) {
      event.stopPropagation();
      selectTab(jump.dataset.pluginTabJump, { focus: true });
      return;
    }
    const zip = event.target.closest('button[data-private-zip]');
    if (zip) {
      event.stopPropagation();
      downloadPrivatePlugin(state.plugins.find(item => item.id === zip.dataset.privateZip));
      return;
    }
    const setup = event.target.closest('button[data-setup-plugin]');
    if (setup && !setup.disabled) {
      const plugin = state.plugins.find(candidate => candidate.id === setup.dataset.setupPlugin);
      if (plugin && canSwitchPlugin(plugin, state)) switchPlugin(plugin, true, { openSetup: true });
      return;
    }
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) return;
    event.stopPropagation();
    perform(button.dataset.action, button.closest('[data-app-plugin]')?.dataset.appPlugin);
  }, { signal });
  function showOffers() {
    const list = card.querySelector('[data-plugin-offers]');
    const html = pluginOffersHtml();
    if (list && html !== shownOffers) list.innerHTML = shownOffers = html;
  }
  let reading = 0;
  const checkSignIns = () => {
    if (!state.canManage || settingsTabFromHash() !== 'plugins') return;
    const request = ++reading;
    for (const plugin of state.plugins.filter(pluginOn)) {
      const key = plugin.id;
      const check = pluginSignIn(key);
      if (!check) continue;
      check(signal).then(connected => {
        if (request !== reading || signal.aborted || connected === signIn[key]) return;
        signIn[key] = connected;
        if (!busy && card.isConnected) renderKeepingFocus();
      }).catch(() => {});
    }
  };
  const returnToSwitch = () => {
    if (!returnToShare || settingsTabFromHash() !== 'plugins') return;
    returnToShare = false;
    focusHub('[data-plugin-share]');
  };
  // Waiting, signed out and a failed read all lack a user ID and plugin list.
  const accountKey = () => {
    const account = cloudAccountStatus();
    return account && JSON.stringify([account.userId, account.pluginSync, account.unavailable]);
  };
  let lastAccount = accountKey();
  document.addEventListener('orc:cloud-account', () => {
    showOffers();
    const key = accountKey();
    if (lastAccount === key) return;
    lastAccount = key;
    if (state && card.isConnected && !busy) renderKeepingFocus();
  }, { signal });
  window.addEventListener('orc-plugins-changed', () => {
    if (!card.isConnected) { controller.abort(); return; }
    state = window.ORC_APP_PLUGINS;
    if (!busy) renderKeepingFocus();
    // Removing an offered plugin puts its offer back here.
    if (cloudAccountStatus()?.signedIn) loadCloud();
  }, { signal });
  window.addEventListener('hashchange', () => {
    if (!card.isConnected) { controller.abort(); return; }
    const onPlugins = settingsTabFromHash() === 'plugins';
    const entered = onPlugins && !wasPluginsTab;
    wasPluginsTab = onPlugins;
    if (!onPlugins || !state) return;
    if (entered && !busy) { placedOn.clear(); render(); }
    if (entered && state.canManage && !cloudAccountStatus()) loadCloud();
    checkSignIns();
    returnToSwitch();
    if (takeGitInstallRequest()) return;
    const anchor = settingsAnchorFromHash();
    if (anchor) {
      const target = shownPlugins().find(plugin => plugin.id === pluginIdFromAnchor(anchor));
      if (target && hasTabs) {
        const wanted = tabOf(target);
        if (wanted !== activeTab) selectTab(wanted);
      }
      revealSettingsAnchor();
    } else if (entered && hasTabs && activeTab !== 'public') {
      selectTab('public');
    }
  }, { signal });
  checkoutPlugins(signal).then(found => {
    zippable = found;
    if (zippable.length && state && card.isConnected && card.querySelector('[data-plugin-search]')) renderKeepingFocus();
  });
  try {
    state = await refreshAppPlugins();
    if (signal.aborted || !card.isConnected) return;
    const anchor = settingsTabFromHash() === 'plugins' ? settingsAnchorFromHash() : null;
    const targetId = focusPlugin || pluginIdFromAnchor(anchor);
    const targetPlugin = targetId && shownPlugins().find(plugin => plugin.id === targetId);
    // A plugin update may already have drawn the tabs during the refresh.
    if (targetPlugin && isPrivatePlugin(targetPlugin)) selectTab('private');
    render();
    // Offers and sharing join the list when the account answers (orc:cloud-account).
    if (state.canManage && settingsTabFromHash() === 'plugins') loadCloud();
    checkSignIns();
    returnToSwitch();
    if (focusPlugin) {
      const row = card.querySelector(`[data-app-plugin="${CSS.escape(focusPlugin)}"]`);
      if (row?.querySelector('.app-plugin-cog')) row.querySelector('.app-plugin-cog').focus();
      else focusRow(row);
    } else if (anchor && !card.closest('[hidden]')) {
      revealSettingsAnchor();
    }
    takeGitInstallRequest();
  }
  catch (error) { if (!signal.aborted) renderLoadError(error.message); }
}

let detailController;
export function unmountPluginSettingsDetail() {
  detailController?.abort();
  detailController = null;
  mountPluginSettingsCards(null);
  $('app-plugin-detail')?.remove();
}

export async function renderPluginSettingsDetail(id) {
  if (id === 'amp') {
    location.replace('#settings/account/amp');
    return;
  }
  const controller = new AbortController();
  detailController = controller;
  const { signal } = controller;
  $('settings-view').innerHTML = `<div id="app-plugin-settings-page">${settingsSkeletonHtml('<section id="app-plugin-detail" class="settings-panel-single" aria-labelledby="plugin-settings-title"><div class="project-detail-head app-plugin-detail-head cp-module"><div><h3 id="plugin-settings-title" tabindex="-1">Plugin settings</h3><p class="settings-hint" data-plugin-detail-description></p></div></div><div data-plugin-detail-body><p class="pending-status" role="status">Loading settings…</p></div></section>', null, { backHref: '#settings/plugins', backLabel: 'Back to plugins' })}</div>`;
  const card = $('app-plugin-detail');
  const head = card.querySelector('.app-plugin-detail-head');
  // A plugin's card sits inside Settings' form. Its fields save themselves,
  // and submitting that form would reload the page with them in the address.
  $('settings-body').addEventListener('submit', event => event.preventDefault(), { signal });
  let previous;
  let shown;
  card.addEventListener('error', event => {
    if (shown && event.target.matches?.('img.app-plugin-icon')) event.target.outerHTML = pluginTileHtml(shown);
  }, { capture: true, signal });
  const render = state => {
    if (signal.aborted || !card.isConnected) return;
    const plugin = state.plugins.find(item => item.id === id);
    const available = canOpenPluginSettings(plugin, state);
    const key = JSON.stringify([plugin?.name, available, plugin?.digest]);
    if (key === previous) return;
    previous = key;
    mountPluginSettingsCards(null);
    shown = plugin;
    card.querySelector('h3').textContent = plugin?.name || 'Plugin not found';
    card.querySelector('[data-plugin-detail-description]').textContent = plugin?.description || '';
    head.querySelector('.app-plugin-icon')?.remove();
    // Disabled plugins keep package asset routes closed on the detail page, so fall back to the icon tile.
    if (plugin) head.insertAdjacentHTML('afterbegin', available ? pluginIconHtml(plugin) : pluginTileHtml(plugin));
    if (plugin && themeOnlyPlugin(plugin)) {
      const back = $('app-plugin-settings-page').querySelector('.settings-back');
      if (back) {
        back.href = '#settings/appearance';
        back.querySelector('[data-back-label]').textContent = 'Back to appearance';
      }
    }
    card.classList.toggle('settings-panel-wide', available && pluginSettingsWide(id));
    card.querySelector('[data-plugin-detail-body]').innerHTML = available
      ? `<div class="settings-card" data-plugin-settings="${esc(id)}"></div>`
      : '<p class="settings-note" role="status">Settings unavailable. Enable a plugin with settings from the Plugin hub on a device that can manage it.</p>';
    mountPluginSettingsCards(card);
  };
  window.addEventListener('orc-plugins-changed', () => render(window.ORC_APP_PLUGINS), { signal });
  try {
    render(await refreshAppPlugins());
  } catch (error) {
    if (!signal.aborted) card.querySelector('[data-plugin-detail-body]').innerHTML = `<p class="settings-note error" role="status">${esc(error.message)}</p>`;
  }
  // A link to one of the page's cards puts the focus there instead, when the
  // plugin has its cards to show.
  if (!signal.aborted && !(settingsAnchorFromHash() && card.querySelector('[data-plugin-settings]'))) card.querySelector('h3').focus({ preventScroll: true });
}
