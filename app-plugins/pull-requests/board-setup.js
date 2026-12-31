import { $, esc } from '/js/core.js';
import { SLACK_MARK_SVG } from '/js/agent-marks.js';
import {
  BOARD_COLUMNS as COLUMNS, DEFAULT_LISTS, NAME_MAX, addBackDefault, addList, arrangeList, boardLists, boardShareText, deleteList, deletedDefaults,
  describeList, filterList, isDefault, listName, mergeBoard, parseTeams, placeBefore, renameList, sharedBoard, stepList, teamsText,
} from './board-lists.js';
import { bindDragReorder, filterChipsHtml, openListEditor } from './list-editor.js';
import { CHANNEL_NAME_RE as CHANNEL, channelName } from './pr-filters.js';
import { findNote, runsHint } from './run-repos.js';

const GRIP_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="6" cy="4" r="1.2"/><circle cx="10" cy="4" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="10" cy="12" r="1.2"/></g></svg>';
const PLUS_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>';
const STEPS = [
  { name: 'Repositories', title: 'Which repositories do you follow?', hint: 'Choose where Orc looks for pull requests and review requests.' },
  { name: 'Slack', title: 'Include reviews from Slack?', hint: 'Orc reads the channels you choose with the Slack plugin’s own sign-in.' },
  { name: 'Layout', title: 'What belongs on your board?', hint: 'Drag the lists into your order, rename them, and choose what each one shows.' },
];
const ORG = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
export const SLACK_SIGN_IN = "Orc isn't signed in to Slack, so Slack is hidden on this page. Sign in from Settings, Slack.";
export const SLACK_PLUGIN_OFF = 'The Slack plugin is off, so Slack is hidden on this page. Turn it on in Settings, Plugins.';

// Why Slack is missing from the page, or '' when nothing stops it.
export function slackBlocked(slack) {
  if (slack?.plugin === false) return SLACK_PLUGIN_OFF;
  return slack?.connected === false ? SLACK_SIGN_IN : '';
}

function channelNames(text) {
  return text.split(',').map(channelName).filter(Boolean);
}

// The Untagged posts menu's own choices; any other value names a team.
const SHOW = ':show';
const SKIP = '';

// Who Orc placed from Slack and nobody typed, one line a team.
function postedTeamsHtml(team) {
  const placed = new Map();
  for (const [login, member] of Object.entries(team?.members || {})) {
    if (!member.typed) placed.set(member.team, [...(placed.get(member.team) || []), login]);
  }
  if (!placed.size) return '';
  const lines = [...placed].sort(([a], [b]) => a.localeCompare(b))
    .map(([name, logins]) => `<li><strong>${esc(name)}</strong> ${esc(logins.sort().join(', '))}</li>`).join('');
  return `<p class="prs-setup-note">From the tags people post their own pull requests under in Slack:</p><ul class="prs-team-placed">${lines}</ul>`;
}

function choice(name, value, label, hint = '', { type = 'checkbox', checked = false, disabled = false } = {}) {
  return `<label class="prs-choice" data-focus-key="${name}:${esc(value.toLowerCase())}">
    <input type="${type}" name="${name}" value="${esc(value)}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}>
    <span><strong>${esc(label)}</strong>${hint ? `<small>${esc(hint)}</small>` : ''}</span></label>`;
}

function selectedNames(names = []) {
  return new Map(names.map(name => [name.toLowerCase(), name]));
}

function repoResults(catalog, draft, loading) {
  const needle = draft.query.trim();
  const low = needle.toLowerCase();
  const orgs = new Map([...draft.orgs, ...catalog.orgs]);
  // Repositories your runs worked in come first, most runs first.
  const found = [...draft.runRepos].map(([key, item]) => [key, item.repo]);
  const repos = new Map([...found, ...draft.repos, ...catalog.repos]);
  if (REPO.test(needle) && !repos.has(low)) repos.set(low, needle);
  if (ORG.test(needle) && !orgs.has(low)) orgs.set(low, needle);
  const groups = [];
  for (const [name, options, label] of [['prs-onboard-org', orgs, 'Organizations'], ['prs-onboard-repo', repos, 'Repositories']]) {
    const entries = [...options].filter(([key]) => key.includes(low));
    if (!entries.length) continue;
    const rows = entries.map(([key, value]) => {
      if (options === orgs) return choice(name, value, value, `Every repository in ${value}/*`, { checked: draft.orgs.has(key) });
      const owner = key.split('/')[0];
      const covered = draft.orgs.has(owner);
      const runs = draft.runRepos.get(key);
      const hint = covered ? `Included with ${draft.orgs.get(owner)}/*` : runs ? runsHint(runs) : '';
      return choice(name, value, value, hint, { checked: covered || draft.repos.has(key), disabled: covered });
    });
    groups.push(`<fieldset class="prs-repo-group"><legend>${label}</legend>${rows.join('')}</fieldset>`);
  }
  if (groups.length) return groups.join('');
  return `<p class="prs-setup-note${loading ? ' is-waiting' : ''}">${loading ? 'Loading repositories…' : 'Enter an organization or owner/repo to add it directly.'}</p>`;
}

function repositoryStep(draft) {
  return `<fieldset class="prs-choices prs-scope-options"><legend class="sr-only">Repository scope</legend>
    ${choice('repo-mode', 'all', 'All repositories', 'Includes repositories you join later.', { type: 'radio', checked: draft.all })}
    ${choice('repo-mode', 'selected', 'Choose repositories', 'Follow specific organizations or repos.', { type: 'radio', checked: !draft.all })}
  </fieldset>
  <div id="prs-onboard-picker"${draft.all ? ' hidden' : ''}>
    <div class="prs-onboard-find"><label class="prs-onboard-search"><span class="sr-only">Search organizations and repositories</span>
      <input id="prs-onboard-search" type="search" placeholder="Org or owner/repo" autocomplete="off" spellcheck="false" value="${esc(draft.query)}"></label>
      <button type="button" id="prs-find-runs" class="settings-btn-inline">Find from my runs</button></div>
    <p id="prs-find-runs-note" class="prs-setup-note" role="status" hidden></p>
    <div id="prs-onboard-notice"></div>
    <div id="prs-onboard-results" class="prs-onboard-results"></div>
  </div>`;
}

function slackStep(draft) {
  return `<div class="prs-slack-choice">${SLACK_MARK_SVG}<div><strong>Check Slack for reviews</strong><small>Include team review requests and see who picked them up.</small></div>
    <orc-switch id="prs-onboard-slack" aria-label="Check Slack for reviews"${draft.useSlack ? ' checked' : ''}></orc-switch></div>
    <div id="prs-channel-settings"${draft.useSlack ? '' : ' hidden'}>
      <label for="prs-onboard-channel">Review channels</label>
      <div class="prs-channel-entry"><input id="prs-onboard-channel" type="text" autocomplete="off" spellcheck="false" placeholder="#team-reviews" aria-describedby="prs-channel-help" value="${esc(draft.channelInput)}">
        <button type="button" id="prs-channel-add" class="settings-btn-inline">Add</button></div>
      <p id="prs-channel-help" class="prs-setup-note">Enter a channel name, or separate several with commas.</p>
      <ul id="prs-channels" aria-label="Selected Slack channels"></ul>
      <p id="prs-channel-teams-help" class="prs-setup-note" hidden><strong>Show</strong> lists a channel's pull request links that have no <strong>Team:</strong> label. <strong>Skip</strong> leaves them out, and a team tags them as that team's.</p>
      <p id="prs-onboard-slack-note" class="prs-setup-note"${draft.blocked ? '' : ' hidden'}>${esc(draft.blocked)}</p>
      <label for="prs-onboard-nudge">Nudge message</label>
      <input id="prs-onboard-nudge" type="text" autocomplete="off" maxlength="300" aria-describedby="prs-nudge-help" placeholder="${esc(draft.nudgeDefault)}" value="${esc(draft.nudge)}">
      <p id="prs-nudge-help" class="prs-setup-note">Orc offers to post this in a review's thread after a working day with no reaction. Leave it empty to post “${esc(draft.nudgeDefault)}”.</p>
      ${draft.asks ? `<fieldset class="prs-asks"><legend>Request review buttons</legend>
        <ul id="prs-asks"></ul>
        <button type="button" id="prs-ask-add" class="settings-btn-inline">Add a button</button>
        <p class="prs-setup-note">When Zerohands passes your pull request, its pop-up has these buttons, and one press posts as you. <code>{pr}</code> is the pull request's linked title. Remove them all to go back to Orc's own.</p></fieldset>` : ''}
      <label for="prs-onboard-teams">Teams</label>
      <textarea id="prs-onboard-teams" rows="4" autocomplete="off" spellcheck="false" aria-describedby="prs-teams-help" placeholder="Payments: ada-lovelace, grace-hopper&#10;Search: alan-turing">${esc(draft.teams)}</textarea>
      <p id="prs-teams-help" class="prs-setup-note">One team a line: its name, a colon, then GitHub names. Group by team uses these first, in this order, and a name here wins over Slack.</p>
      ${postedTeamsHtml(draft.team)}
    </div>`;
}

const blankAsk = ({ label, channel, message }) => !label.trim() && !channelName(channel) && !message.trim();
const asksText = asks => JSON.stringify(asks.filter(ask => !blankAsk(ask)).map(({ label, channel, message }) => [label.trim(), channelName(channel), message.trim()]));

// Your request review buttons, one line each: what it says, where it posts
// and its message.
function asksHtml(asks) {
  const field = (index, name, label, value, more = '') => `<input type="text" data-ask="${index}" name="${name}" value="${esc(value)}" aria-label="${label} ${index + 1}" autocomplete="off" ${more}>`;
  return asks.map(({ label, channel, message }, index) => `<li>
    ${field(index, 'label', 'Button', label, 'maxlength="40" placeholder="Ask my team"')}
    ${field(index, 'channel', 'Channel for button', channel && `#${channelName(channel)}`, 'spellcheck="false" placeholder="#team-reviews"')}
    ${field(index, 'message', 'Message for button', message, 'maxlength="300" placeholder="{pr}"')}
    <button type="button" data-remove-ask="${index}" aria-label="Remove ${esc(label || `button ${index + 1}`)}">×</button></li>`).join('');
}

// The lists the board can show: a Slack list waits, kept, while Slack is off.
function availableLists(draft) {
  return draft.lists.filter(entry => draft.useSlack || !DEFAULT_LISTS[entry.id]?.slack);
}

// One list in the Layout step. Its name is a field: type to rename it. Under
// it, what it was called, its line and the filters it adds.
function layoutListHtml(entry, viewer) {
  const { id } = entry;
  const label = listName(entry);
  const own = !isDefault(id);
  const line = typeof entry.description === 'string' ? entry.description : own ? '' : DEFAULT_LISTS[id].hint;
  const parts = [!own && entry.name ? `Was “${esc(DEFAULT_LISTS[id].label)}”` : '', line ? esc(line) : '', filterChipsHtml(entry.filters, viewer)].filter(Boolean);
  return `<li class="prs-layout-list" data-list-id="${esc(id)}">
    <button type="button" class="prs-layout-grip" data-grip aria-label="Move ${esc(label)}" title="Drag to move, or use the arrow keys" data-focus-key="grip:${esc(id)}">${GRIP_SVG}</button>
    <div class="prs-layout-name"><span class="prs-layout-title"><input type="text" name="list-name" value="${esc(label)}" maxlength="${NAME_MAX}" aria-label="Name of ${esc(label)}" autocomplete="off" spellcheck="false" data-focus-key="name:${esc(id)}">${own ? '<span class="prs-yours">Your list</span>' : ''}</span>
      ${parts.length ? `<small>${parts.join(' · ')}</small>` : ''}</div>
    <div class="prs-layout-actions"><button type="button" class="settings-btn-inline" data-list-filters="${esc(id)}" data-focus-key="filters:${esc(id)}">Edit filters</button>
      <button type="button" class="prs-quiet-btn" data-list-delete="${esc(id)}" aria-label="Delete ${esc(label)}" data-focus-key="delete:${esc(id)}">Delete</button></div></li>`;
}

function layoutListsHtml(draft, viewer) {
  const gone = deletedDefaults(draft.lists).filter(id => draft.useSlack || !DEFAULT_LISTS[id].slack);
  const adds = gone.length
    ? `<span class="prs-layout-restore">Add back a default: ${gone.map(id => `<button type="button" class="prs-link-btn" data-list-restore="${id}" data-focus-key="restore:${id}">${esc(DEFAULT_LISTS[id].label)}</button>`).join(', ')}</span>`
    : '';
  return `<ol class="prs-layout-lists" aria-label="Lists">${availableLists(draft).map(entry => layoutListHtml(entry, viewer)).join('')}</ol>
    <p class="prs-layout-adds"><button type="button" class="prs-layout-new" data-list-new data-focus-key="new-list">${PLUS_SVG}New list</button>${adds}</p>`;
}

const ASKS_MAX = 4;
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Export and Import, as Orchestrate shares a preset: the board as text on
// the clipboard. Where the page cannot use the clipboard, such as plain http
// from another computer, the box below holds the text to copy or takes a
// paste. An import waits for Replace my board or Add to my board.
function foundText(share) {
  if (share.found) return `Found ${plural(share.found.lists.length, 'list')} and ${plural(share.found.teams.length, 'team')}. Replace swaps your lists, teams and columns for these; Add puts them after yours.`;
  return share.error || (share.mode === 'import' ? 'Paste the text someone copied with Export.' : '');
}

function shareHtml(share) {
  const importing = share.mode === 'import';
  // A board read straight from the clipboard needs no box to paste into.
  const pasted = !(importing && share.clipboard);
  const label = !pasted ? 'A board someone shared, from your clipboard' : importing ? 'Paste a board someone shared with you' : 'Copy this text to share your board';
  return `<div class="prs-board-share-bar"><span class="prs-board-share-title">Share this board</span>
      <button type="button" class="settings-btn-inline" data-board-export data-focus-key="board-export" title="Copy these lists, teams and columns to share them">Export</button>
      <button type="button" class="settings-btn-inline" data-board-import data-focus-key="board-import" title="Use a board someone shared with you">Import</button>
      <span id="prs-board-share-status" class="prs-setup-note" role="status">${esc(share.status || '')}</span></div>
    <div id="prs-board-share" class="prs-board-share"${share.mode ? '' : ' hidden'}>
      ${pasted ? `<label for="prs-board-share-text">${label}</label>
      <textarea id="prs-board-share-text" rows="3" autocomplete="off" spellcheck="false"${importing ? '' : ' readonly'} aria-describedby="prs-board-share-found">${esc(share.text)}</textarea>`
        : `<p class="prs-board-share-label">${label}</p>`}
      <p id="prs-board-share-found" class="prs-setup-note${share.error ? ' is-error' : ''}">${esc(foundText(share))}</p>
      <div class="prs-board-share-actions">${importing ? `
        <button type="button" class="settings-btn-inline" data-board-apply="replace"${share.found ? '' : ' disabled'}>Replace my board</button>
        <button type="button" class="settings-btn-inline" data-board-apply="add" data-focus-key="board-add"${share.found ? '' : ' disabled'}>Add to my board</button>` : ''}
        <button type="button" class="prs-quiet-btn" data-board-share-close>Close</button></div>
    </div>`;
}

function layoutStep(draft, viewer) {
  // Ticket chips belong to the Linear conflict checks plugin; a saved choice
  // stays in the draft while it is off.
  const columns = Object.entries(COLUMNS).filter(([id]) => id !== 'ticket' || draft.linearTickets)
    .map(([id, label]) => choice('board-column', id, label, '', { checked: draft.columns.has(id) }));
  return `<div class="prs-board-share-slot" id="prs-board-share-slot">${shareHtml(draft.share)}</div>
    <div class="prs-layout-group" role="group" aria-labelledby="prs-layout-lists-label"><p class="prs-layout-legend" id="prs-layout-lists-label">Lists</p>
      <div id="prs-layout-lists">${layoutListsHtml(draft, viewer)}</div></div>
    <fieldset class="prs-choices prs-layout-columns"><legend>Extra columns</legend>${columns.join('')}</fieldset>
    <figure class="prs-board-example"><figcaption>Row preview</figcaption><div id="prs-board-preview"></div></figure>`;
}

// `rows()` gives every pull request Orc follows and `count(lists, id, filters)`
// how many a list would show, for the filters dialog.
export function mountBoardSetup(view, snapshot, { saved, cancel, preview, crest, rows = () => [], count }) {
  const scope = snapshot.repoScope;
  const editing = snapshot.onboardingComplete !== false;
  const draft = {
    all: !scope || scope.mode === 'all',
    orgs: selectedNames(scope?.orgs), repos: selectedNames(scope?.repos), query: '',
    useSlack: editing && snapshot.slack?.enabled !== false,
    channels: editing ? [...(snapshot.slack?.channels || [snapshot.slack?.channel].filter(Boolean))] : [],
    channelTeams: { ...(editing && snapshot.slack?.channelTeams || {}) },
    // Channels whose untagged links show. A saved channel keeps what it had;
    // one added here starts on Show.
    untagged: new Set(editing ? snapshot.slack?.untaggedChannels || [] : []),
    runRepos: new Map(), runsNote: '',
    blocked: slackBlocked(snapshot.slack), channelInput: '',
    nudge: snapshot.slack?.nudge || '', nudgeDefault: snapshot.slack?.nudgeDefault || 'Could someone take a look?',
    // Orc's own follow the channels above until you change them.
    asks: editing && snapshot.slack?.asks?.map(ask => ({ ...ask })), ownAsks: snapshot.slack?.ownAsks,
    teams: teamsText(snapshot.team?.teams), team: snapshot.team,
    lists: boardLists(snapshot),
    columns: new Set(snapshot.columns || []),
    linearTickets: snapshot.linearTickets !== false,
    share: { mode: null, text: '', found: null, error: '', status: '' },
  };
  const asksBefore = draft.asks && asksText(draft.asks);
  const viewer = snapshot.viewer?.login || '';
  const catalog = { orgs: new Map(), repos: new Map() };
  const events = new AbortController();
  let step = 0;
  let visited = editing ? STEPS.length - 1 : 0;
  let saving = false;
  let repoRequest;
  let repoTimer;
  let catalogLoaded = false;
  let repoNotice = '';
  let runsRequest = null;

  view.innerHTML = `<div id="prs-onboarding" class="prs-onboard-stage"><form class="prs-onboard-card" aria-labelledby="pr-manager-title" novalidate>
    <header class="prs-setup-head"><span class="prs-setup-brand">${crest}Pull requests</span>${editing ? '<button type="button" id="prs-onboard-cancel" class="prs-quiet-btn">Cancel</button>' : ''}</header>
    <ol class="prs-setup-steps" aria-label="Setup progress">${STEPS.map(({ name }, i) => `<li><button type="button" data-setup-step="${i}"><span aria-hidden="true">${i + 1}</span>${name}</button></li>`).join('')}</ol>
    <h2 id="pr-manager-title" tabindex="-1"></h2><p id="prs-setup-hint"></p>
    <fieldset id="prs-step-fields"><legend class="sr-only">Board settings</legend><div id="prs-step-body"></div></fieldset>
    <p id="prs-onboard-error" role="alert"></p>
    <footer class="prs-setup-footer"><p id="prs-setup-summary" role="status"></p><div>
      <button type="button" id="prs-onboard-back" class="am-btn ghost">Back</button>
      <button type="submit" id="prs-onboard-next" class="am-btn primary"></button>
    </div></footer></form></div>`;
  const form = view.querySelector('form');

  function pendingChannels() {
    return [...new Set([...draft.channels, ...channelNames(draft.channelInput)])];
  }

  const asksValid = () => (draft.asks || []).every(ask => blankAsk(ask) || (ask.label.trim() && CHANNEL.test(channelName(ask.channel))));

  const channelsValid = () => pendingChannels().length > 0 && pendingChannels().every(name => CHANNEL.test(name));

  function valid(index) {
    if (index === 0) return draft.all || draft.orgs.size + draft.repos.size > 0;
    if (index === 1) return !draft.useSlack || (channelsValid() && asksValid());
    return availableLists(draft).length > 0;
  }

  function summary() {
    if (!step) {
      if (draft.all) return 'You can change this in Board settings.';
      return [draft.orgs.size && `${draft.orgs.size} organization${draft.orgs.size === 1 ? '' : 's'}`, draft.repos.size && `${draft.repos.size} ${draft.repos.size === 1 ? 'repository' : 'repositories'}`].filter(Boolean).join(' · ') || 'Choose at least one repository or organization';
    }
    if (step === 1) {
      if (!draft.useSlack) return 'GitHub only';
      if (!channelsValid()) return pendingChannels().length ? 'Use letters, numbers, dots, dashes or underscores.' : 'Add a channel to continue';
      if (!asksValid()) return 'Give each request review button a name and a channel';
      return `${pendingChannels().length} ${pendingChannels().length === 1 ? 'channel' : 'channels'} selected`;
    }
    const lists = availableLists(draft).length;
    if (!lists) return 'Keep at least one list';
    return [plural(lists, 'list'), draft.columns.size && plural(draft.columns.size, 'extra column')].filter(Boolean).join(' · ');
  }

  function sync() {
    const last = step === STEPS.length - 1;
    $('prs-onboard-next').textContent = saving ? 'Saving…' : last ? (editing ? 'Save changes' : 'Open my board') : 'Continue';
    $('prs-onboard-next').disabled = saving || !valid(step);
    $('prs-onboard-back').hidden = step === 0;
    $('prs-onboard-back').disabled = saving;
    if (editing) $('prs-onboard-cancel').disabled = saving;
    $('prs-step-fields').disabled = saving;
    $('prs-setup-summary').textContent = summary();
    for (const button of form.querySelectorAll('[data-setup-step]')) {
      const index = Number(button.dataset.setupStep);
      button.disabled = saving || index > visited || (index > step && !valid(step));
      if (index === step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    }
    if (step === 1) {
      $('prs-channel-settings').hidden = !draft.useSlack;
      $('prs-channel-add').disabled = !channelNames(draft.channelInput).length || !channelsValid();
      $('prs-onboard-channel').setAttribute('aria-invalid', String(!!draft.channelInput.trim() && !channelsValid()));
    }
    if (last) $('prs-board-preview').innerHTML = preview([...draft.columns]);
  }

  function renderCatalog() {
    if (events.signal.aborted || step !== 0 || draft.all) return;
    $('prs-find-runs').disabled = !!runsRequest;
    $('prs-find-runs').textContent = runsRequest ? 'Finding…' : 'Find from my runs';
    $('prs-find-runs-note').hidden = !draft.runsNote;
    $('prs-find-runs-note').textContent = draft.runsNote;
    const results = $('prs-onboard-results');
    const focused = results.contains(document.activeElement) ? document.activeElement.closest('label')?.dataset.focusKey : null;
    results.innerHTML = repoResults(catalog, draft, !!repoRequest);
    if (focused) [...results.querySelectorAll('label')].find(el => el.dataset.focusKey === focused)?.querySelector('input:enabled')?.focus({ preventScroll: true });
    $('prs-onboard-notice').innerHTML = repoNotice ? `<p class="prs-catalog-error">${esc(repoNotice)} <button type="button" id="prs-onboard-retry-repos" class="settings-btn-inline">Retry</button></p>` : '';
  }

  async function loadRepos(q = '', force = false) {
    repoRequest?.abort();
    const controller = new AbortController();
    repoRequest = controller;
    renderCatalog();
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (force) params.set('refresh', '1');
    try {
      const res = await fetch(`/api/prs/repos${params.size ? '?' + params : ''}`, { signal: controller.signal, cache: 'no-store' });
      const data = await res.json();
      if (controller !== repoRequest) return;
      if (!res.ok) throw new Error(data.error || 'Could not load repositories.');
      for (const { login } of data.orgs || []) catalog.orgs.set(login.toLowerCase(), login);
      for (const repo of data.repos || []) {
        catalog.repos.set(repo.toLowerCase(), repo);
        const owner = repo.split('/')[0];
        catalog.orgs.set(owner.toLowerCase(), owner);
      }
      repoNotice = data.error || '';
      if (!q) catalogLoaded = !repoNotice;
    } catch (error) {
      if (!controller.signal.aborted) repoNotice = error.message || 'Could not reach GitHub.';
    } finally {
      if (repoRequest === controller) {
        repoRequest = null;
        renderCatalog();
      }
    }
  }

  // Ticks the repositories a run worked in lately and lists the older ones
  // unticked, each with its run count. Nothing saves until the setup does.
  async function findFromRuns() {
    if (runsRequest) return;
    const controller = new AbortController();
    runsRequest = controller;
    renderCatalog();
    try {
      const res = await fetch('/api/prs/run-repos', { signal: controller.signal, cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not read your runs.');
      const found = (data.repos || []).filter(item => typeof item?.repo === 'string');
      draft.runRepos = new Map(found.map(item => [item.repo.toLowerCase(), item]));
      const ticked = found.filter(item => item.recent && !draft.orgs.has(item.repo.split('/')[0].toLowerCase()));
      for (const item of ticked) draft.repos.set(item.repo.toLowerCase(), item.repo);
      draft.runsNote = findNote(found.length, ticked.length, found.filter(item => !item.recent).length);
    } catch (error) {
      if (controller.signal.aborted) return;
      draft.runsNote = error.message || 'Could not read your runs.';
    } finally {
      if (runsRequest === controller) runsRequest = null;
    }
    renderCatalog();
    sync();
    // Brings the run repositories into view: they sit below the organizations.
    const results = $('prs-onboard-results');
    const group = draft.runRepos.size && results?.querySelector('input[name="prs-onboard-repo"]')?.closest('fieldset');
    if (group) results.scrollTop += group.getBoundingClientRect().top - results.getBoundingClientRect().top;
  }

  // Redraws the lists, keeping focus on the control it was on.
  function renderLayoutLists(focusKey) {
    const box = $('prs-layout-lists');
    if (!box) return;
    const key = focusKey || (box.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null);
    box.innerHTML = layoutListsHtml(draft, viewer);
    sync();
    if (key) ([...box.querySelectorAll('[data-focus-key]')].find(el => el.dataset.focusKey === key) || box.querySelector('[data-list-new]'))?.focus({ preventScroll: true });
  }

  function setLists(next, focusKey) {
    draft.lists = next;
    $('prs-onboard-error').textContent = '';
    renderLayoutLists(focusKey);
  }

  function editFilters(id) {
    const entry = id ? draft.lists.find(item => item.id === id) : null;
    const narrows = !!entry && isDefault(id);
    let landing = '';
    openListEditor({
      heading: entry ? `Edit ${listName(entry)}` : 'New list',
      lead: narrows ? `${DEFAULT_LISTS[id].label} keeps its own rule. The filters you pick here narrow it.`
        : 'Your list shows every pull request Orc follows that matches all you pick.',
      entry: entry || {},
      rows: rows(),
      viewer,
      // The repositories picked in this setup's first step, saved or not.
      scope: draft.all ? null : { mode: 'selected', orgs: [...draft.orgs.values()], repos: [...draft.repos.values()] },
      focus: entry ? 'filters' : 'name',
      arrange: !narrows,
      count: count && (filters => count(entry ? filterList(draft.lists, id, filters) : [...draft.lists, { id: 'list-draft', name: 'Draft', filters }], id || 'list-draft')),
      save(made) {
        const name = made.name.trim();
        if (!name && !narrows) return 'Give the list a name.';
        if (!entry) {
          const added = addList(draft.lists, made);
          landing = `filters:${added.id}`;
          setLists(added.lists);
          return '';
        }
        let next = arrangeList(filterList(renameList(draft.lists, id, name), id, made.filters), id, made);
        if (typeof entry.description === 'string' || made.description.trim()) next = describeList(next, id, made.description);
        setLists(next);
        return '';
      },
      closed() {
        if (!form.isConnected) return;
        const key = landing || (id ? `filters:${id}` : 'new-list');
        ([...form.querySelectorAll('[data-focus-key]')].find(el => el.dataset.focusKey === key) || form.querySelector('[data-list-new]'))?.focus();
      },
    });
  }

  function renderShare(focusKey) {
    const slot = $('prs-board-share-slot');
    if (!slot) return;
    slot.innerHTML = shareHtml(draft.share);
    if (!focusKey) return;
    const target = focusKey === 'text' ? $('prs-board-share-text') : slot.querySelector(`[data-focus-key="${focusKey}"]`);
    target?.focus({ preventScroll: true });
    if (focusKey === 'text' && target?.readOnly) target.select();
  }

  // The board as it stands in this setup, saved or not.
  function boardNow() {
    return { lists: draft.lists, teams: parseTeams(draft.teams), columns: Object.keys(COLUMNS).filter(id => draft.columns.has(id)) };
  }

  function readShared(text) {
    try {
      return { found: sharedBoard(text), error: '' };
    } catch (error) {
      return { found: null, error: text.trim() ? `${error.message}.` : '' };
    }
  }

  async function exportBoard() {
    const text = boardShareText(boardNow());
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      draft.share = { mode: 'export', text, found: null, error: '', status: '' };
      renderShare('text');
      return;
    }
    draft.share = { mode: null, text: '', found: null, error: '', status: 'Copied your board. Send it to someone to Import.' };
    renderShare('board-export');
  }

  async function importBoard() {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch {}
    const read = typeof text === 'string' && text.trim() ? readShared(text) : { found: null, error: '' };
    draft.share = { mode: 'import', text: '', clipboard: !!read.found, found: read.found, error: read.error, status: '' };
    renderShare(read.found ? 'board-add' : 'text');
  }

  function applyBoard(mode) {
    const { found } = draft.share;
    if (!found) return;
    const now = boardNow();
    const next = mergeBoard(now, found, mode);
    draft.lists = next.lists;
    draft.teams = teamsText(next.teams);
    draft.columns = new Set(next.columns);
    const left = next.skipped ? ` ${plural(next.skipped, 'list')} did not fit.` : '';
    const status = mode === 'replace' ? `Replaced your board with ${plural(next.added, 'list')}. Save changes to keep it.`
      : next.added ? `Added ${plural(next.added, 'list')}.${left} Save changes to keep them.` : `Every list in it is already on your board.${left}`;
    draft.share = { mode: null, text: '', found: null, error: '', status };
    show(step, false);
    form.querySelector('[data-board-import]')?.focus({ preventScroll: true });
  }

  function closeShare() {
    const refocus = draft.share.mode === 'export' ? 'board-export' : 'board-import';
    draft.share = { mode: null, text: '', found: null, error: '', status: '' };
    renderShare(refocus);
  }

  // The teams a channel's untagged posts can count as: typed teams, then
  // those Slack posts already name, then any a channel already uses.
  function channelTeamNames() {
    const names = [...parseTeams(draft.teams).map(team => team.name), ...(draft.team?.tags || []), ...Object.values(draft.channelTeams)];
    return [...new Map(names.filter(name => name && name.toLowerCase() !== 'all').map(name => [name.toLowerCase(), name])).values()];
  }

  function renderChannels() {
    const teams = channelTeamNames();
    $('prs-channels').innerHTML = draft.channels.map(name => {
      const chosen = draft.channelTeams[name] || (draft.untagged.has(name) ? SHOW : SKIP);
      const option = (value, label) => `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${esc(label)}</option>`;
      const options = [option(SHOW, 'Show'), option(SKIP, 'Skip'), ...teams.map(team => option(team, team))].join('');
      return `<li><span class="prs-channel-name">#${esc(name)}</span><label class="prs-channel-team">Untagged posts
        <orc-select size="compact" data-channel-team="${esc(name)}" aria-label="Untagged posts in #${esc(name)}">${options}</orc-select></label><button type="button" data-remove-channel="${esc(name)}" aria-label="Remove #${esc(name)}">×</button></li>`;
    }).join('');
    $('prs-channel-teams-help').hidden = !draft.channels.length;
  }

  function renderAsks(focus) {
    if (!draft.asks) return;
    $('prs-asks').innerHTML = asksHtml(draft.asks);
    $('prs-ask-add').disabled = draft.asks.length >= ASKS_MAX;
    if (focus !== undefined) ($('prs-asks').querySelector(`[data-ask="${focus}"]`) || $('prs-ask-add')).focus();
  }

  function show(index, focus = true) {
    step = index;
    visited = Math.max(visited, step);
    $('pr-manager-title').textContent = STEPS[step].title;
    $('prs-setup-hint').textContent = STEPS[step].hint;
    $('prs-onboard-error').textContent = '';
    $('prs-step-body').innerHTML = [repositoryStep, slackStep, layoutStep][step](draft, viewer);
    if (step === 0 && !draft.all) {
      renderCatalog();
      if (!catalogLoaded && !repoRequest) loadRepos();
    }
    if (step === 1) {
      renderChannels();
      renderAsks();
    }
    sync();
    if (focus) {
      $('pr-manager-title').focus({ preventScroll: true });
      view.scrollTop = 0;
    }
  }

  function addChannels() {
    if (!channelsValid()) return;
    for (const name of pendingChannels()) if (!draft.channels.includes(name)) draft.untagged.add(name);
    draft.channels = pendingChannels();
    draft.channelInput = '';
    $('prs-onboard-channel').value = '';
    renderChannels();
    sync();
    $('prs-onboard-channel').focus();
  }

  function go(index) {
    if (step === 1 && draft.useSlack && valid(1)) addChannels();
    show(index);
  }

  form.addEventListener('input', event => {
    if (event.target.id === 'prs-onboard-search') {
      draft.query = event.target.value;
      clearTimeout(repoTimer);
      renderCatalog();
      const q = draft.query.trim();
      if (q.length >= 2) repoTimer = setTimeout(() => loadRepos(q), 220);
    } else if (event.target.id === 'prs-onboard-channel') {
      draft.channelInput = event.target.value;
      sync();
    } else if (event.target.id === 'prs-board-share-text') {
      if (event.target.readOnly) return;
      const read = readShared(event.target.value);
      draft.share = { ...draft.share, text: event.target.value, ...read };
      const found = $('prs-board-share-found');
      found.textContent = foundText(draft.share);
      found.classList.toggle('is-error', !!read.error);
      for (const button of $('prs-board-share-slot').querySelectorAll('[data-board-apply]')) button.disabled = !read.found;
    } else if (event.target.dataset.ask) {
      draft.asks[event.target.dataset.ask][event.target.name] = event.target.value;
      $('prs-onboard-error').textContent = '';
      sync();
    } else if (event.target.id === 'prs-onboard-nudge') {
      draft.nudge = event.target.value;
    } else if (event.target.id === 'prs-onboard-teams') {
      draft.teams = event.target.value;
      $('prs-onboard-error').textContent = '';
      renderChannels();
    }
  });
  form.addEventListener('change', event => {
    const field = event.target;
    if (field.dataset?.channelTeam) {
      const name = field.dataset.channelTeam;
      delete draft.channelTeams[name];
      draft.untagged.delete(name);
      if (field.value === SHOW) draft.untagged.add(name);
      else if (field.value !== SKIP) draft.channelTeams[name] = field.value;
    } else if (field.name === 'repo-mode') {
      draft.all = field.value === 'all';
      $('prs-onboard-picker').hidden = draft.all;
      if (!draft.all) {
        renderCatalog();
        if (!catalogLoaded && !repoRequest) loadRepos();
      }
    } else if (field.name === 'prs-onboard-org' || field.name === 'prs-onboard-repo') {
      const map = field.name === 'prs-onboard-org' ? draft.orgs : draft.repos;
      const key = field.value.toLowerCase();
      if (field.checked) map.set(key, field.value);
      else map.delete(key);
      if (field.checked && map === draft.orgs) {
        for (const repo of draft.repos.keys()) if (repo.startsWith(key + '/')) draft.repos.delete(repo);
      }
      renderCatalog();
    } else if (field.id === 'prs-onboard-slack') {
      draft.useSlack = event.detail.checked;
    } else if (field.name === 'list-name') {
      const id = field.closest('[data-list-id]').dataset.listId;
      const name = field.value.trim();
      const plain = isDefault(id) && name === DEFAULT_LISTS[id].label ? '' : name;
      setLists(renameList(draft.lists, id, plain));
      return;
    } else if (field.name === 'board-column') {
      if (field.checked) draft.columns.add(field.value);
      else draft.columns.delete(field.value);
    }
    $('prs-onboard-error').textContent = '';
    sync();
  });
  form.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || saving) return;
    if (button.hasAttribute('data-setup-step')) go(Number(button.dataset.setupStep));
    else if (button.id === 'prs-onboard-cancel') cancel();
    else if (button.id === 'prs-onboard-back') go(step - 1);
    else if (button.id === 'prs-onboard-retry-repos') loadRepos(draft.query.trim(), true);
    else if (button.id === 'prs-find-runs') findFromRuns();
    else if (button.id === 'prs-channel-add') addChannels();
    else if (button.hasAttribute('data-board-export')) exportBoard();
    else if (button.hasAttribute('data-board-import')) importBoard();
    else if (button.dataset.boardApply) applyBoard(button.dataset.boardApply);
    else if (button.hasAttribute('data-board-share-close')) closeShare();
    else if (button.dataset.listFilters) editFilters(button.dataset.listFilters);
    else if (button.hasAttribute('data-list-new')) editFilters(null);
    else if (button.dataset.listRestore) setLists(addBackDefault(draft.lists, button.dataset.listRestore), `name:${button.dataset.listRestore}`);
    else if (button.dataset.listDelete) {
      const id = button.dataset.listDelete;
      const shown = availableLists(draft).map(entry => entry.id);
      const after = shown[shown.indexOf(id) + 1] || shown[shown.indexOf(id) - 1];
      setLists(deleteList(draft.lists, id), after ? `delete:${after}` : 'new-list');
    }
    else if (button.id === 'prs-ask-add') {
      draft.asks.push({ label: '', channel: '', message: '' });
      renderAsks(draft.asks.length - 1);
    } else if (button.dataset.removeAsk) {
      draft.asks.splice(Number(button.dataset.removeAsk), 1);
      renderAsks(Math.min(Number(button.dataset.removeAsk), draft.asks.length - 1));
      sync();
    }
    else if (button.hasAttribute('data-remove-channel')) {
      draft.channels = draft.channels.filter(name => name !== button.dataset.removeChannel);
      renderChannels();
      sync();
      $('prs-onboard-channel').focus();
    }
  });
  form.addEventListener('keydown', event => {
    // A list's grip moves it with the arrow keys.
    const grip = event.target.closest?.('[data-grip]');
    const step = grip && { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (step) {
      event.preventDefault();
      const id = grip.closest('[data-list-id]').dataset.listId;
      setLists(stepList(draft.lists, id, step, availableLists(draft).map(entry => entry.id)), `grip:${id}`);
      return;
    }
    if (event.key === 'Escape' && event.target.closest?.('#prs-board-share')) {
      event.preventDefault();
      closeShare();
      return;
    }
    if (event.key !== 'Enter') return;
    if (event.target.name === 'list-name') {
      event.preventDefault();
      event.target.blur();
      return;
    }
    if (event.target.id === 'prs-onboard-search') event.preventDefault();
    if (event.target.id === 'prs-onboard-channel') {
      event.preventDefault();
      addChannels();
    }
  });
  bindDragReorder(form, '.prs-layout-list', {
    axis: 'y',
    handle: '[data-grip]',
    signal: events.signal,
    drop: (id, before) => setLists(placeBefore(draft.lists, id, before), `grip:${id}`),
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && editing && !saving && !document.querySelector('#prs-list-dialog[open]')) {
      event.preventDefault();
      cancel();
    }
  }, { signal: events.signal });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || !valid(step)) return;
    if (step < STEPS.length - 1) return go(step + 1);
    const invalid = STEPS.findIndex((_, index) => !valid(index));
    if (invalid !== -1) return show(invalid);
    const payload = {
      mode: draft.all ? 'all' : 'selected', orgs: draft.all ? [] : [...draft.orgs.values()], repos: draft.all ? [] : [...draft.repos.values()],
      useSlack: draft.useSlack, slackChannels: draft.useSlack ? pendingChannels() : draft.channels,
      slackNudge: draft.nudge.trim(),
      // With Slack off a half-filled button is off the page, so what was saved stays.
      ...(draft.asks && asksValid() && (draft.ownAsks || asksText(draft.asks) !== asksBefore) ? { slackAsks: draft.asks.filter(ask => !blankAsk(ask)) } : {}),
      teams: parseTeams(draft.teams),
      slackChannelTeams: Object.fromEntries(pendingChannels().filter(name => draft.channelTeams[name]).map(name => [name, draft.channelTeams[name]])),
      // A channel typed but never added with Add starts on Show too.
      slackUntaggedChannels: pendingChannels().filter(name => !draft.channelTeams[name] && (draft.untagged.has(name) || !draft.channels.includes(name))),
      boardLists: draft.lists,
      columns: Object.keys(COLUMNS).filter(id => draft.columns.has(id)),
    };
    saving = true;
    $('prs-onboard-error').textContent = '';
    sync();
    try {
      const res = await fetch('/api/prs/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok || !data.onboardingComplete) throw new Error(data.error || 'Could not save your board settings.');
      if (!events.signal.aborted) saved(data);
    } catch (error) {
      if (events.signal.aborted) return;
      saving = false;
      $('prs-onboard-error').textContent = error.message || 'Could not save your board settings.';
      sync();
      $('prs-onboard-next').focus();
    }
  });

  show(0);
  return () => {
    events.abort();
    document.getElementById('prs-list-dialog')?.close?.();
    clearTimeout(repoTimer);
    repoRequest?.abort();
    runsRequest?.abort();
  };
}
