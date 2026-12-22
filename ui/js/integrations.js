// orc-ui: Settings' Integrations section. One card each for Slack, Notion and
// Figma: its switch where it has one (saved with the rest of Settings), whether it is
// connected, and what Orc does with it on its own and how often.

import { $, absoluteStamp, announce, esc } from './core.js';
import { signInWords } from './figma-sign-in.js';
import { compactAge } from './filters.js';
import { postGithubCliAction } from './github-cli.js';
import { mountAlerts } from './github-alerts.js';

// The status is read again while the section is open, so a Check now or a
// sign-in shows up without a reload. Nothing it reads starts a Slack call.
const POLL_MS = 15000;
const POLL_SIGNIN_MS = 3000;
const SERVICES = ['slack', 'github', 'notion'];
const SWITCH_LABELS = {
  slack: 'Read Slack for review requests',
  github: 'Keep pull requests and statuses up to date',
  notion: 'Let vault automations read Notion',
};
const NAMES = { slack: 'Slack', notion: 'Notion', figma: 'Figma' };
const MARKS = {
  figma: '<svg viewBox="-9.5 0 57 57" aria-hidden="true"><path fill="#1ABCFE" d="M19 28.5a9.5 9.5 0 1 1 19 0 9.5 9.5 0 0 1-19 0z"/><path fill="#0ACF83" d="M0 47.5A9.5 9.5 0 0 1 9.5 38H19v9.5a9.5 9.5 0 1 1-19 0z"/><path fill="#FF7262" d="M19 0v19h9.5a9.5 9.5 0 1 0 0-19z"/><path fill="#F24E1E" d="M0 9.5A9.5 9.5 0 0 0 9.5 19H19V0H9.5A9.5 9.5 0 0 0 0 9.5z"/><path fill="#A259FF" d="M0 28.5A9.5 9.5 0 0 0 9.5 38H19V19H9.5A9.5 9.5 0 0 0 0 28.5z"/></svg>',
  slack: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#E01E5A" d="M5.04 15.17a2.53 2.53 0 0 1-2.52 2.52A2.53 2.53 0 0 1 0 15.17a2.53 2.53 0 0 1 2.52-2.52h2.52v2.52zM6.31 15.17a2.53 2.53 0 0 1 2.52-2.52 2.53 2.53 0 0 1 2.52 2.52v6.31A2.53 2.53 0 0 1 8.83 24a2.53 2.53 0 0 1-2.52-2.52v-6.31z"/><path fill="#36C5F0" d="M8.83 5.04a2.53 2.53 0 0 1-2.52-2.52A2.53 2.53 0 0 1 8.83 0a2.53 2.53 0 0 1 2.52 2.52v2.52H8.83zM8.83 6.31a2.53 2.53 0 0 1 2.52 2.52 2.53 2.53 0 0 1-2.52 2.52H2.52A2.53 2.53 0 0 1 0 8.83a2.53 2.53 0 0 1 2.52-2.52h6.31z"/><path fill="#2EB67D" d="M18.96 8.83a2.53 2.53 0 0 1 2.52-2.52A2.53 2.53 0 0 1 24 8.83a2.53 2.53 0 0 1-2.52 2.52h-2.52V8.83zM17.69 8.83a2.53 2.53 0 0 1-2.52 2.52 2.53 2.53 0 0 1-2.52-2.52V2.52A2.53 2.53 0 0 1 15.17 0a2.53 2.53 0 0 1 2.52 2.52v6.31z"/><path fill="#ECB22E" d="M15.17 18.96a2.53 2.53 0 0 1 2.52 2.52A2.53 2.53 0 0 1 15.17 24a2.53 2.53 0 0 1-2.52-2.52v-2.52h2.52zM15.17 17.69a2.53 2.53 0 0 1-2.52-2.52 2.53 2.53 0 0 1 2.52-2.52h6.31A2.53 2.53 0 0 1 24 15.17a2.53 2.53 0 0 1-2.52 2.52h-6.31z"/></svg>',
  notion: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.46 4.21c.75.6 1.03.56 2.43.47l13.21-.8c.28 0 .05-.28-.04-.32l-2.2-1.59c-.42-.33-.98-.7-2.05-.61L3.01 2.3c-.47.04-.56.28-.37.46zm.79 3.08V21.2c0 .74.37 1.02 1.21.98l14.53-.84c.84-.05.93-.56.93-1.17V6.35c0-.6-.23-.93-.74-.88l-15.18.88c-.56.05-.75.33-.75.94zm14.34.74c.1.42 0 .84-.42.89l-.7.14v10.26c-.61.33-1.17.52-1.64.52-.74 0-.93-.24-1.49-.94l-4.58-7.18v6.95l1.45.33s0 .84-1.17.84l-3.22.19c-.1-.19 0-.65.33-.75l.84-.23V9.85l-1.17-.09c-.09-.42.14-1.03.8-1.07l3.45-.24 4.77 7.28v-6.44l-1.22-.14c-.09-.51.28-.89.75-.93zM1.94 1.04 15.25.05c1.63-.14 2.05-.05 3.08.7l4.25 2.99c.7.51.93.65.93 1.21v16.38c0 1.03-.37 1.63-1.68 1.73l-15.46.93c-.98.05-1.45-.09-1.96-.75l-3.13-4.06c-.56-.75-.79-1.3-.79-1.96V2.67c0-.84.37-1.54 1.45-1.63z"/></svg>',
};

let mounted = null;

// A service is on unless Settings saved it off.
export function integrationOn(config, id) {
  const chosen = config && config.integrations;
  return !(chosen && typeof chosen === 'object' && chosen[id] === false);
}

// Only a switch that differs from the default is saved, as every other
// Settings boolean is.
export function writeIntegrations(cfg, checkedOf) {
  const chosen = cfg.integrations && typeof cfg.integrations === 'object' ? { ...cfg.integrations } : {};
  for (const id of SERVICES) {
    const checked = checkedOf(id);
    if (checked === undefined) continue;
    if (checked) delete chosen[id];
    else chosen[id] = false;
  }
  cfg.webhooks?.forEach((hook, index) => {
    const enabled = checkedOf('webhook-' + index);
    if (enabled !== undefined) hook.enabled = enabled;
  });
  if (Object.keys(chosen).length) cfg.integrations = chosen;
  else delete cfg.integrations;
}

function cardHtml(id, config) {
  return `<div class="settings-card integration-card" data-settings-anchor="${id}">
    <fieldset class="settings-fieldset integration" data-integration="${id}">
      <legend class="settings-label">${NAMES[id]}</legend>
      <div class="integration-switch">
        <span class="integration-mark integration-mark-${id}">${MARKS[id]}</span>
        <orc-switch class="settings-check cp-power" id="set-integration-${id}" name="set-integration-${id}" label="${esc(SWITCH_LABELS[id])}" ${integrationOn(config, id) ? 'checked' : ''}></orc-switch>
      </div>
      <div class="integration-body" data-integration-body="${id}"></div>
    </fieldset>
  </div>`;
}

// Figma has no switch: a run reads a frame only when its request links one.
function figmaCardHtml() {
  return `<div class="settings-card integration-card" data-settings-anchor="figma">
    <fieldset class="settings-fieldset integration" data-integration="figma">
      <legend class="settings-label">${NAMES.figma}</legend>
      <p class="integration-line"><span class="integration-mark-inline">${MARKS.figma}</span>A run that links a Figma frame reads the design and its comments, and shows them beside the build in its Design tab.</p>
      <div class="integration-body" data-integration-body="figma"></div>
    </fieldset>
  </div>`;
}

function webhookSettings(config) {
  const plugins = globalThis.ORC_APP_PLUGINS?.plugins;
  if (plugins && !plugins.some(p => p.id === 'automations' && p.enabled && !p.error)) {
    return `<div class="settings-card" data-settings-anchor="webhooks" id="webhooks">
      <fieldset class="settings-fieldset"><legend class="settings-label">Webhooks</legend>
      <p class="settings-hint">Webhooks are managed in Automations, which did not load. Restart Orc to try again.</p></fieldset>
    </div>`;
  }
  return `<div class="settings-card" data-settings-anchor="webhooks" id="webhooks">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Webhooks</legend>
      <p class="settings-hint">Send updates when a plan is ready or a run changes. Choose events, edit the JSON payload and check delivery history in Automations.</p>
      ${(config.webhooks || []).map((hook, i) => `<div class="webhook-row">
        <orc-switch class="settings-check" id="set-integration-webhook-${i}" name="set-integration-webhook-${i}"
          label="${esc(hook.name || hook.url)}" ${hook.enabled !== false ? 'checked' : ''}></orc-switch>
        <a href="#automations/webhook:${encodeURIComponent(hook.id)}">Edit</a>
      </div>`).join('')}
      <a href="#automations/new/webhook">Add webhook</a>
    </fieldset>
  </div>`;
}

export function integrationsPanelHtml(config) {
  return `<p class="settings-hint integrations-lede">What Orc does on its own with other services, and how often. Each one is on until you switch it off. Off stops the background checks only: Ship and anything you click still work.</p>
    <div class="integrations-grid" hidden>
      ${cardHtml('slack', config)}
      <div class="integrations-stack">${cardHtml('notion', config)}${figmaCardHtml()}</div>
    </div>
    <p class="settings-note integrations-error" data-integrations-status role="status" aria-live="polite" hidden></p>
    ${webhookSettings(config)}`;
}

// "12 s ago", "3 min ago", or the day and time once it is older than a day.
export function lastRanText(value, now = Date.now()) {
  if (!value) return 'Not yet';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not yet';
  const seconds = Math.max(0, Math.round((now - date.getTime()) / 1000));
  if (seconds < 60) return `${seconds} s ago`;
  const age = compactAge(date, new Date(now));
  if (age.endsWith('m')) return `${age.slice(0, -1)} min ago`;
  if (age.endsWith('h')) return `${age.slice(0, -1)} h ago`;
  return absoluteStamp(date);
}

function timeHtml(value, now) {
  const date = value ? new Date(value) : null;
  const text = esc(lastRanText(value, now));
  return date && !Number.isNaN(date.getTime())
    ? `<time datetime="${esc(date.toISOString())}" title="${esc(absoluteStamp(date))}">${text}</time>` : text;
}

export function stateHtml(tone, label, rest) {
  return `<p class="integration-state"><span class="integration-state-${tone}">${esc(label)}</span> ${rest}</p>`;
}

// The Slack plugin's own screen, where Orc signs in to Slack.
export const SLACK_SETTINGS = '#settings/plugin/slack';

function slackPace(slack) {
  const minutes = Math.round((slack.everySeconds || 180) / 60);
  if (!slack.signIn?.signedIn) return 'Not until you sign in';
  return slack.enabled === false ? `${minutes} min<small>while Pull requests is open</small>` : `${minutes} min<small>page open or not</small>`;
}

const SLACK_STATES = {
  'plugin-off': ['muted', 'Slack is off.', 'Turn on the Slack plugin in <a href="#settings/plugins">Plugins</a> to read review channels for Pull requests.'],
  'prs-off': ['warn', 'Pull requests is off.', 'Orc reads Slack for it. Turn it on in <a href="#settings/plugins">Plugins</a>.'],
  'not-set-up': ['muted', 'Not set up.', 'Choose your repositories in <a href="#prs">Pull requests</a> first: Slack is read with them.'],
  'slack-off': ['muted', 'Off in Pull request settings.', 'Nothing is read from Slack until it is on there.'],
  'signed-out': ['warn', 'Not signed in.', `Orc reads Slack once you sign in from <a href="${SLACK_SETTINGS}">Slack settings</a>.`],
  unread: ['muted', 'Not read yet.', 'Orc reads Slack once Pull requests has been opened.'],
};

// The Slack plugin's state line, shared by its screen and the Integrations card.
export function slackStateHtml(slack) {
  if (slack.state === 'connected') {
    const read = (slack.channels || []).filter(channel => channel.readAt).map(channel => channel.readAt).sort().pop();
    return stateHtml('ok', 'Connected', `Orc read Slack ${esc(lastRanText(read).toLowerCase())} with its own sign-in.`);
  }
  if (slack.state === 'error') {
    const error = (slack.channels || []).map(channel => channel.error).find(Boolean) || 'Slack could not be read.';
    return stateHtml('warn', 'Couldn’t read Slack.', esc(error));
  }
  const [tone, label, rest] = SLACK_STATES[slack.state] || SLACK_STATES.unread;
  return stateHtml(tone, label, rest);
}

// What Orc reads in Slack and how often, and the notes under it.
export function slackDoesHtml(slack, github) {
  const channels = slack.channels?.length ? slack.channels : [{ name: 'eng-review-requests' }];
  const rows = channels.map(channel => `<tr><td>Reads <code translate="no">#${esc(channel.name)}</code> for pull request links<small>A few requests to Slack’s MCP server with Orc’s own sign-in. No AI model runs.</small></td><td class="integration-num">${slackPace(slack)}</td></tr>`).join('');
  const waits = slack.state === 'connected' && github && !github.enabled
    ? '<p class="settings-note">Slack is read with GitHub in the background, so it waits while GitHub is off.</p>' : '';
  return `<div class="integration-table-wrap"><table class="integration-table">
      <thead><tr><th scope="col">What Orc does</th><th scope="col">How often</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    ${waits}
    <p class="settings-note">Channels are chosen in <a href="#settings/plugin/pull-requests">Pull request settings</a>.</p>`;
}

export function slackBodyHtml(slack, github) {
  const state = slackStateHtml(slack);
  if (slack.state === 'plugin-off') return state;
  return `${state}
    <hr class="integration-rule">
    ${slackDoesHtml(slack, github)}
    ${slack.state === 'signed-out' ? '' : `<p class="settings-note">Signing in and Check now are in <a href="${SLACK_SETTINGS}">Slack settings</a>.</p>`}`;
}

export function githubBodyHtml(github) {
  const remote = typeof window !== 'undefined' && Boolean(window.ORC_INSTANCE?.remote);
  let state;
  let setup = '';
  if (!github.installed) {
    if (remote) {
      state = stateHtml('warn', 'Not installed.', 'Install the GitHub CLI on the host machine from <a href="https://cli.github.com" target="_blank" rel="noopener noreferrer">cli.github.com</a>.');
    } else {
      const cmd = github.install?.command || 'brew install gh';
      state = stateHtml('warn', 'Not installed.', 'Install the GitHub CLI in a terminal, then check again.');
      setup = `<div class="agent-account-install"><code translate="no">${esc(cmd)}</code><orc-copy-button variant="ghost" size="compact" value="${esc(cmd)}" aria-label="Copy the GitHub CLI install command">Copy</orc-copy-button><a href="https://cli.github.com" target="_blank" rel="noopener noreferrer">cli.github.com</a></div>`;
    }
    setup += '<div class="integration-actions"><orc-button size="compact" variant="ghost" data-gh-action="check">Check again</orc-button></div>';
  } else if (!github.login) {
    if (github.signingIn) {
      state = stateHtml('warn', 'Waiting for sign-in…', 'Finish signing in in the Terminal window that opened. This updates on its own.');
      setup = '<div class="integration-actions"><orc-button size="compact" variant="ghost" data-gh-action="check">Check again</orc-button></div>';
    } else if (remote) {
      state = stateHtml('warn', 'Not signed in.', 'Run <code translate="no">gh auth login</code> on the host machine.');
      setup = '<div class="integration-actions"><orc-button size="compact" variant="ghost" data-gh-action="check">Check again</orc-button></div>';
    } else {
      state = stateHtml('warn', 'Not signed in.', 'Sign in to open pull requests and check their status from Orc.');
      setup = '<div class="agent-account-install"><code translate="no">gh auth login</code><orc-copy-button variant="ghost" size="compact" value="gh auth login" aria-label="Copy the GitHub CLI sign-in command">Copy</orc-copy-button></div>'
        + '<div class="integration-actions"><orc-button size="compact" variant="primary" data-gh-action="sign-in">Sign in</orc-button><orc-button size="compact" variant="ghost" data-gh-action="check">Check again</orc-button></div>';
    }
  } else {
    state = stateHtml('ok', 'Connected', `as <b>@${esc(github.login)}</b>`);
  }
  return state + setup;
}

export function githubActivityHtml(github, now = Date.now()) {
  // A job the switch stops says so in its pace, so the table never claims a
  // check that is not running.
  const pace = job => (!github.enabled && job.switch
    ? `Off${job.background ? `<small>${esc(job.every)} while Pull requests is open</small>` : ''}`
    : `${esc(job.every)}${job.background ? `<small>${esc(job.background)}</small>` : ''}`);
  const rows = (github.jobs || []).map(job => `<tr${!github.enabled && job.switch ? ' data-off' : ''}><td>${esc(job.title)}<small>${esc(job.detail || '')}</small></td><td class="integration-num">${pace(job)}</td><td class="integration-num">${timeHtml(job.lastRan, now)}</td><td class="integration-num integration-count" data-unit=" calls this hour">${Number(job.pastHour) || 0}</td></tr>`).join('');
  const pollOff = github.mergePollOff ? '<p class="settings-note">Merge checks are off in <code translate="no">ui.prPoll</code>, so runs do not learn their pull request merged.</p>' : '';
  return `
    <div class="integration-table-wrap"><table class="integration-table">
      <thead><tr><th scope="col">What Orc does</th><th scope="col">How often</th><th scope="col">Last ran</th><th scope="col" class="integration-count">Calls, past hour</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="integration-total"><span>Total in the past hour</span><span class="integration-num">${Number(github.pastHour) || 0}</span></p>
    ${pollOff}
    <p class="settings-note">Counts start when Orc starts. An agent’s own gh calls in a run are its own and not counted.</p>`;
}

export function notionBodyHtml(notion, now = Date.now()) {
  if (!notion.pluginOn) return stateHtml('warn', 'Vaults is off.', 'Its automations are what read Notion. Turn it on in <a href="#settings/plugins">Plugins</a>.');
  if (!notion.vaults) {
    return `${stateHtml('muted', 'Not in use.', 'No vault lists a Notion tool, though Claude Code’s own settings may still allow one.')}
      <p class="settings-note">A vault chooses its automations and Notion tools in its settings, in <a href="#vaults">Vaults</a>.</p>`;
  }
  const rows = (notion.automations || []).map(item => `<tr${item.enabled ? '' : ' data-off'}><td>${esc(item.title)}<small>In <a href="#vaults/${encodeURIComponent(item.slug)}">${esc(item.vault)}</a>${item.enabled ? '' : ', switched off'}</small></td><td class="integration-num">${esc(item.when || '')}</td><td class="integration-num">${timeHtml(item.lastRan, now)}</td><td class="integration-num integration-count" data-unit=" runs today">${Number(item.pastDay) || 0}</td></tr>`).join('');
  const vaults = notion.vaults === 1 ? 'one vault' : `${notion.vaults} vaults`;
  return `${stateHtml('ok', 'In use', `by ${vaults}, through Claude Code’s own Notion connection.`)}
    <hr class="integration-rule">
    ${rows ? `<div class="integration-table-wrap"><table class="integration-table">
      <thead><tr><th scope="col">What Orc does</th><th scope="col">When</th><th scope="col">Last ran</th><th scope="col" class="integration-count">Runs, past day</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>` : '<p class="settings-note">These vaults have no automations, so Orc reads Notion only when you ask a vault to rebuild.</p>'}
    <p class="settings-note">Each vault chooses its automations and Notion tools in <a href="#vaults">its settings</a>. Off, an automation is refused every Notion tool; a rebuild you ask for keeps them.</p>`;
}

// Each login the user has approved Figma for, or can. Its agent keeps the
// sign-in; Orc only knows that there is one.
export function figmaBodyHtml(figma, remote = typeof window !== 'undefined' && Boolean(window.ORC_INSTANCE?.remote)) {
  const rows = (figma.logins || []).map(login => {
    const words = signInWords(login);
    const act = (action, label, variant = 'ghost') => `<orc-button size="compact" variant="${variant}" data-figma-action="${action}" data-agent="${esc(login.agent)}" data-account="${esc(login.account || '')}">${label}</orc-button>`;
    const press = remote ? ''
      : login.state === 'waiting' ? act('cancel', 'Cancel')
      : login.state === 'terminal' ? act('connected', 'Signed in') + act('cancel', 'Cancel')
      : act('connect', login.state === 'connected' ? 'Connect again' : 'Connect Figma', login.state === 'connected' ? 'ghost' : 'primary');
    const note = words.error || words.note;
    return `<li><div>${stateHtml(words.tone, login.login, esc(words.label.replace(/^\w/, first => first.toLowerCase())))}${note ? `<p class="settings-note${words.error ? ' error' : ''}">${esc(note)}</p>` : ''}</div>
      <div class="integration-actions">${press}</div></li>`;
  }).join('');
  if (!rows) return stateHtml('muted', 'No agent login yet.', 'Sign in to Claude Code or Codex first.');
  return `<ul class="integration-logins">${rows}</ul>
    <p class="settings-note">${remote ? 'Connect Figma from Orc on the computer that runs it.' : 'Opens your browser to approve. Each login needs its own approval, once.'}</p>`;
}

function paint(data) {
  if (!mounted) return;
  const now = Date.now();
  const bodies = {
    slack: () => slackBodyHtml(data.slack, data.github),
    github: () => githubBodyHtml(data.github),
    notion: () => notionBodyHtml(data.notion, now),
    figma: () => figmaBodyHtml(data.figma),
  };
  // Account's list of sections marks GitHub while its login needs the user.
  if (mounted.slot.id === 'github-card' && data.github) {
    const need = !data.github.installed ? 'The GitHub CLI is not installed.' : !data.github.login ? 'The GitHub CLI is not signed in.' : '';
    mounted.slot.toggleAttribute('data-section-need', Boolean(need));
    if (need) mounted.slot.dataset.sectionNeed = need;
  }
  const activity = mounted.slot.querySelector('[data-github-jobs]');
  if (activity && data.github) activity.innerHTML = githubActivityHtml(data.github, now);
  for (const id of Object.keys(bodies)) {
    const body = mounted.slot.querySelector(`[data-integration-body="${id}"]`);
    // A focused button keeps its place: the redraw waits for the next poll.
    if (body && data[id] && !body.contains(document.activeElement)) body.innerHTML = bodies[id]();
  }
}

function showStatus(message, error = false) {
  const note = mounted?.slot.querySelector('[data-integrations-status]');
  if (!note) return;
  note.hidden = !message;
  note.textContent = message;
  note.classList.toggle('error', error);
}

function scheduleIntegrationsPoll() {
  if (!mounted) return;
  clearTimeout(mounted.timer);
  const signingIn = mounted.data?.github?.signingIn || mounted.data?.figma?.logins?.some(login => login.state === 'waiting');
  const delay = signingIn ? POLL_SIGNIN_MS : POLL_MS;
  mounted.timer = setTimeout(load, delay);
}

async function load() {
  const current = mounted;
  if (!current) return;
  try {
    const response = await fetch('/api/integrations', { signal: current.controller.signal });
    if (!response.ok) throw new Error(`Couldn’t check integrations (${response.status}).`);
    const data = await response.json();
    if (mounted !== current) return;
    if (current.data && (current.data.github?.login !== data.github?.login ||
        current.data.github?.enabled !== data.github?.enabled)) current.refreshAlerts?.();
    current.data = data;
    showStatus('');
    paint(data);
  } catch (error) {
    if (error.name === 'AbortError' || mounted !== current) return;
    showStatus(error.message || 'Couldn’t check integrations.', true);
  }
  if (current.grid) current.grid.hidden = false;
  scheduleIntegrationsPoll();
}

async function githubAction(button) {
  const current = mounted;
  const action = button.dataset.ghAction;
  const held = document.activeElement === button;
  button.disabled = true;
  try {
    const data = await postGithubCliAction(action);
    if (mounted !== current) return;
    showStatus('');
    announce({ 'sign-in': 'Finish signing in to GitHub in the Terminal window that opened.', check: 'GitHub CLI checked.' }[action] || '');
    button.blur();
    if (mounted) {
      mounted.refreshAlerts?.();
      mounted.data = data;
      paint(data);
      scheduleIntegrationsPoll();
      if (held && action === 'check') {
        mounted.slot.querySelector('[data-integration-body="github"] [data-gh-action="check"]')?.focus();
      }
    }
  } catch (error) {
    if (mounted !== current) return;
    showStatus(error.message, true);
    if (button.isConnected) button.disabled = false;
  }
}

async function figmaAction(button) {
  const current = mounted;
  const { figmaAction: action, agent, account } = button.dataset;
  button.disabled = true;
  try {
    const response = await fetch('/api/figma/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, agent, account }), signal: current.controller.signal });
    const figma = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(figma.error || 'Figma could not be connected. Try again.');
    if (mounted !== current) return;
    showStatus('');
    if (action === 'connect') announce('Approve Figma in the browser window that opened.');
    button.blur();
    current.data = { ...current.data, figma };
    paint(current.data);
    scheduleIntegrationsPoll();
  } catch (error) {
    if (error.name === 'AbortError' || mounted !== current) return;
    showStatus(error.message, true);
    if (button.isConnected) button.disabled = false;
  }
}

export function githubActivitySettings(config) {
  return `<details><summary>GitHub activity</summary>
    <orc-switch class="settings-check" id="set-integration-github" name="set-integration-github" label="${SWITCH_LABELS.github}" ${integrationOn(config, 'github') ? 'checked' : ''}></orc-switch>
    <div class="integration-body" data-github-jobs></div></details>`;
}

export function activateIntegrations(tab) {
  const slot = tab === 'account' ? $('github-card') : $('settings-panel-integrations');
  if (!slot || (mounted && mounted.slot === slot)) return;
  deactivateIntegrations();
  const controller = new AbortController();
  const grid = slot.querySelector('.integrations-grid');
  mounted = { slot, grid, controller, timer: null };
  const alerts = slot.querySelector('[data-github-alerts]');
  if (alerts) mounted.refreshAlerts = mountAlerts(alerts, controller.signal);
  if (grid?.hidden) showStatus('Checking integrations…');
  slot.addEventListener('click', event => {
    const ghButton = event.target.closest('[data-gh-action]');
    if (ghButton && !ghButton.disabled) githubAction(ghButton);
    const figmaButton = event.target.closest('[data-figma-action]');
    if (figmaButton && !figmaButton.disabled) figmaAction(figmaButton);
  }, { signal: controller.signal });
  // A switch flips its card at once; the saved config and the next poll agree.
  slot.addEventListener('change', event => {
    const id = /^set-integration-(\w+)$/.exec(event.target.id || '')?.[1];
    const service = id && mounted?.data?.[id];
    if (!service) return;
    service.enabled = event.target.checked;
    paint(mounted.data);
  }, { signal: controller.signal });
  load();
}

export function deactivateIntegrations() {
  if (!mounted) return;
  clearTimeout(mounted.timer);
  mounted.controller.abort();
  mounted = null;
}
