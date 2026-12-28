// The run's Deploy after merge (ui/deploys.py): its card at the foot of Chat,
// the window its log opens in, and the one that sets deploys up. Also the card
// for a merged Orc change that is not installed yet.

import { $, EXTERNAL_ICON, dateStamp, esc, relativeStamp } from './core.js';
import { SITE_MARKS } from './agent-marks.js';
import { MIN_CHEVRON } from './chat-pr-card.js';
import { formatElapsed } from './chat-timeline.js';
import { BUILD_LIVE, buildLines, buildLink, buildTimes, buildTitle, buildTone, safeWebUrl } from './pr-status.js';
import { requestDeployCommandEdit } from './settings-state.js';

const DEPLOY_TITLES = { queued: 'Waiting to deploy', running: 'Deploying', deployed: 'Deployed', failed: 'Deploy failed' };
const DISMISSED_TITLE = 'Deploy failed · dismissed';
const GITHUB_DEPLOY_URL_RE = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:tree|commit|blob)\/[^\s"'<>]+$/;

// Where a deploy plugin's tracker (ui/deploys.py) sends the site.
const siteProvider = provider => {
  const key = String(provider || '').toLowerCase();
  return Object.hasOwn(SITE_MARKS, key) ? { name: SITE_MARKS[key][0], mark: SITE_MARKS[key][1] } : null;
};
const siteMarkHtml = provider => {
  const found = siteProvider(provider);
  return found ? `<span class="chat-deploy-mark" data-provider="${esc(String(provider).toLowerCase())}">${found.mark}</span>` : '';
};
const deployTitle = deploy => {
  if (deploy.siteVerified === false) return 'Deploy finished · Site not verified';
  const to = deploy.state === 'running' && siteProvider(deploy.provider)?.name;
  return to ? `Deploying to ${to}` : DEPLOY_TITLES[deploy.state] || 'Deploy';
};

const runLink = (id, title, className = '') => `<a${className && ` class="${className}"`} href="#${encodeURIComponent(id)}">${esc(title || id)}</a>`;
// Closing a window goes back to the card's control that opened it. A Chat
// refresh may have replaced that control, and WebKit never focused it, so the
// browser's own focus return is not enough.
function focusCard(runId, focusKey) {
  document.querySelector(`.chat[data-run-id="${CSS.escape(runId || '')}"] [data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
}

const isDismissed = deploy => deploy.state === 'failed' && !!deploy.dismissedAt;
export const deployAttemptKey = deploy => deploy
  ? String(deploy.attemptId || deploy.finishedAt || deploy.startedAt || deploy.requestedAt
    || [deploy.command, deploy.branch, deploy.commit, deploy.exitCode]
      .filter(part => part !== undefined && part !== null && part !== '').join('|')
    || 'current')
  : '';
const deployMinKey = deploy => `deploy-min:${deployAttemptKey(deploy)}`;

function deployTook(deploy) {
  const took = Date.parse(deploy.finishedAt) - Date.parse(deploy.startedAt);
  return Number.isFinite(took) && took > 0 ? `took ${formatElapsed(took)}` : '';
}

// When a finished deploy ended, or null while it runs or without a time.
function deployFinished(deploy) {
  if (deploy.state === 'queued' || deploy.state === 'running') return null;
  const finished = new Date(deploy.finishedAt);
  return Number.isNaN(finished.getTime()) ? null : finished;
}

// "12 minutes ago", with the full date on hover. chat.js keeps the words
// current through data-stamp.
export function deployWhenHtml(date, now = new Date()) {
  return `<time class="chat-deploy-when" datetime="${date.toISOString()}" title="${esc(dateStamp(date))}" data-stamp>${esc(relativeStamp(date, now))}</time>`;
}

const deployWhere = deploy => [deploy.branch && `on ${deploy.branch}`, deploy.commit && `at ${deploy.commit}`].filter(Boolean).join(' ');

function githubRefLink(url, text, title) {
  if (typeof url !== 'string' || !GITHUB_DEPLOY_URL_RE.test(url)) return esc(text);
  return `<a class="chat-deploy-ref" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(title)}">${esc(text)}</a>`;
}

function deployCommandTextHtml(deploy) {
  const command = deploy.command || '';
  if (!command) return '';
  const links = Array.isArray(deploy.commandLinks)
    ? deploy.commandLinks
      .filter(link => link && Number.isInteger(link.start) && Number.isInteger(link.end)
        && link.start >= 0 && link.end > link.start && link.end <= command.length
        && typeof link.url === 'string' && GITHUB_DEPLOY_URL_RE.test(link.url))
      .sort((a, b) => a.start - b.start)
    : [];
  if (!links.length) return esc(command);
  let out = '';
  let cursor = 0;
  for (const link of links) {
    if (link.start < cursor) continue;
    if (link.start > cursor) out += esc(command.slice(cursor, link.start));
    const text = command.slice(link.start, link.end);
    const label = typeof link.path === 'string' && link.path ? link.path : text;
    out += githubRefLink(link.url, text, `Open ${label} on GitHub`);
    cursor = link.end;
  }
  if (cursor < command.length) out += esc(command.slice(cursor));
  return out;
}

function deployWhereHtml(deploy) {
  return [
    deploy.branch && `on ${githubRefLink(deploy.branchUrl, deploy.branch, `Open branch ${deploy.branch} on GitHub`)}`,
    deploy.commit && `at ${githubRefLink(deploy.commitUrl, deploy.commit, `Open commit ${deploy.commit} on GitHub`)}`,
  ].filter(Boolean).join(' ');
}

// What ran and where: "sh tools/web/deploy.sh · on main at 5f0abf2", with
// GitHub links for tracked script paths, the branch and the commit when known.
// A plugin's site shows its name and its page at the provider instead.
function deployCommandHtml(deploy) {
  if (!deploy.command) return '';
  const provider = siteProvider(deploy.provider);
  if (provider && deploy.site) {
    const details = safeWebUrl(deploy.detailsUrl);
    return siteMarkHtml(deploy.provider) + [esc(deploy.site), deployWhereHtml(deploy),
      details && `<a class="chat-deploy-link is-whole" href="${esc(details)}" target="_blank" rel="noopener noreferrer">Open in ${provider.name} ↗</a>`]
      .filter(Boolean).join(' · ');
  }
  return [deployCommandTextHtml(deploy), deployWhereHtml(deploy)].filter(Boolean).join(' · ');
}

// How it ended: "exit 1", then how long it took.
function deployOutcome(deploy) {
  return [deploy.state === 'failed' && Number.isInteger(deploy.exitCode) && `exit ${deploy.exitCode}`, deployTook(deploy)].filter(Boolean);
}

// When and how it ended, as plain text: "12 minutes ago · exit 1 · took 20s".
function deployEnded(deploy) {
  const finished = deployFinished(deploy);
  return [finished && relativeStamp(finished), ...deployOutcome(deploy)].filter(Boolean);
}

// What the failure card's Fix it sends the run's agent: what ran, where, and
// how it ended, so it can fix the cause in the project's checkout. Orc runs
// the deploy itself, so the agent hands the rerun back to Retry deploy.
export function deployFixRequest(deploy) {
  const provider = siteProvider(deploy.provider)?.name;
  const ran = deploy.command && [provider && deploy.site ? `It deployed \`${deploy.site}\` to ${provider}`
    : `It ran \`${deploy.command}\` in the project's own checkout`, deployWhere(deploy),
    Number.isInteger(deploy.exitCode) && `and ended with exit ${deploy.exitCode}`].filter(Boolean).join(' ');
  return [
    'The Deploy after merge failed. Find out why and fix it.',
    ran && `${ran}.`,
    deploy.tail?.trim() && `It said:\n\`\`\`\n${deploy.tail.trim()}\n\`\`\``,
    deploy.log && 'The full log is deploy.log in this run\'s folder.',
    'Ask me before you discard or commit anything in that checkout that this run did not write.',
    'When it is fixed, tell me to press Retry deploy.',
  ].filter(Boolean).join('\n\n');
}

// Whether a prompt matches this failed deploy's Fix it request.
export function isDeployFixPrompt(text, deploy) {
  if (!deploy || deploy.state !== 'failed' || deploy.dismissedAt) return false;
  if (typeof text !== 'string') return false;
  return text.trim() === deployFixRequest(deploy).trim();
}

// The message the active (unsettled) turn in `items` was started or steered
// with that `matches`, or null.
export function activeRequest(items, matches) {
  for (let i = (items?.length || 0) - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (!item) continue;
    if (item.kind === 'turn-end' || item.kind === 'interrupt') return null;
    if (item.kind === 'user') {
      if (matches(item.text)) return item;
      if (!item.steer) return null;
    }
    if ((item.kind === 'notice' && item.turn === true) || item.kind === 'handoff') return null;
  }
  return null;
}

// Whether the active turn was started to fix this failed deploy, and the
// deploy has not failed again since that prompt was sent.
export function isDeployFixTurn(items, deploy) {
  const request = activeRequest(items, text => isDeployFixPrompt(text, deploy));
  if (!request) return false;
  const deployAt = Date.parse(deploy.finishedAt || deploy.startedAt || deploy.requestedAt || '');
  return !(deployAt > Date.parse(request.at || ''));
}

// ---------- setting deploys up ----------
const SETUP_ASK = 'Help me set up deploys for this project.';
export const SETUP_HOSTS = ['Cloudflare', 'Vercel', 'Netlify', 'Fly.io', 'GitHub Pages'];

const setupFound = setup => [setup.config && `\`${setup.config}\` for ${setup.provider}`,
  setup.command && `the deploy command \`${setup.command}\``].filter(Boolean).join(' and ');

function workerProblem(setup) {
  if (setup.missingDatabases?.length) {
    return `Set a production D1 database_id for ${setup.missingDatabases.join(', ')} in ${setup.config} before publishing.`;
  }
  return setup.problem || '';
}

// What the Set up deploys window sends the run's agent. `where` is a host, or
// '' for the agent to suggest one; `when` is merges or once. It asks for a
// look, and never to publish: that takes the user's answer.
export function deploySetupRequest(setup, { where = '', when = 'merges', note = '' } = {}) {
  const found = setupFound(setup);
  const once = when === 'once';
  const cloudflare = (where || setup.provider) === 'Cloudflare';
  const plugin = setup.hosts?.[where || setup.provider];
  return [
    `${SETUP_ASK} It merged and is on GitHub, but Orc found nothing that puts ${setup.name} online.${found ? ` Its files have ${found}.` : ''}`,
    `- Where: ${where ? `${where}.` : 'I have not decided. Suggest a host and say why.'}\n- When: ${once ? 'just this once.' : 'after every merge.'}`,
    ...(note.trim() ? [`Also: ${note.trim()}`] : []),
    'Look first and change nothing: check how it should deploy, whether it is already live somewhere, and what is missing, such as an account, a domain or a secret.',
    'Check for anything that should stay private, such as a privacy or licence note in the README, and for files the site needs that Git ignores, since a build from GitHub would go out without them.',
    ...(cloudflare ? [
      'Start with `orc-cloudflare sites` and `orc-cloudflare status`. Check the production branch, Worker, account, existing deploy owner and Git triggers.',
      [plugin?.account && `Connected account: ${plugin.account}.`, setup.worker && `Worker: ${setup.worker}.`,
        setup.branch && `Branch: ${setup.branch}.`, setup.build && `Build: ${setup.build}.`, workerProblem(setup)].filter(Boolean).join(' '),
      'For a first Worker, explain how to review the deploy from Set up deploys in this run’s menu. Leave publishing and the schedule to my approval there. Do not create resources, save commands or change settings.',
    ].filter(Boolean) : []),
    'Then tell me what you found and what you would run, and ask me before you publish anything. This message is not permission to publish.',
    ...(cloudflare ? [] : [`Once I agree and it works, check the live address. ${once
      ? 'Do not save a deploy command, since I only want this version online.'
      : 'Then save the command with `orc-setting deploy-command`, unless something else already deploys it.'}`]),
  ].join('\n\n');
}

// The setup may change what the project's files say, so only the ask counts.
export const isDeploySetupTurn = items => items.some(item => item.kind === 'user'
  && item.text?.startsWith(SETUP_ASK + ' It merged and is on GitHub,'));

const projectSettingsHref = setup => `#settings/project/${encodeURIComponent(setup.project)}`;

export function deploySetupHtml(setup, { agent = 'The agent', canAsk = false } = {}) {
  const action = canAsk
    ? '<button type="button" class="chat-action is-primary" data-chat-action="deploy-setup" data-focus-key="deploy-setup" aria-haspopup="dialog">Set up deploys…</button>'
    : `<a class="chat-deploy-link" href="${esc(projectSettingsHref(setup))}" data-chat-action="edit-deploy-command" data-project="${esc(setup.project)}" data-focus-key="deploy-setup">Deployment settings</a>`;
  return `<div class="chat-row chat-row-deploy is-queued">
    <div class="chat-deploy-head"><span class="chat-deploy-dot" aria-hidden="true"></span><span class="chat-deploy-title">Deploys aren't set up</span></div>
    <p class="chat-deploy-note">This is on GitHub, but Orc found nothing that puts ${esc(setup.name)} online.${canAsk ? ` You choose where and when, and ${esc(agent)} asks before publishing.` : ''}</p>
    <div class="chat-deploy-actions">${action}<button type="button" class="chat-deploy-dismiss" data-chat-action="deploy-setup-dismiss" data-focus-key="deploy-setup-dismiss">Don't ask for this project</button></div>
  </div>`;
}

let setupOpen = null;   // { runId, setup, ask, asked } behind the window

function syncSetupHint() {
  if (!setupOpen) return;
  const { setup } = setupOpen;
  const where = $('deploy-setup-where').value;
  const host = setup.hosts?.[where];
  const hint = $('deploy-setup-host');
  const worker = where === 'Cloudflare' && setup.worker;
  const review = worker && host?.state === 'ready' && !workerProblem(setup);
  hint.hidden = !host;
  if (host?.state === 'ready') {
    const next = worker ? workerProblem(setup) || `Review the first deploy to create ${worker}.`
      : where === 'Cloudflare' ? 'Add a named Worker in a Wrangler configuration first.' : '';
    hint.textContent = [host.account ? `Connected to ${host.account}.` : `${where} is connected.`, next].filter(Boolean).join(' ');
  } else if (host) {
    const off = host.state === 'off';
    const account = where === 'Cloudflare';
    hint.innerHTML = `${esc(where)} ${off ? 'is off' : 'needs a connection'}. <a href="${account ? '#settings/account/cloudflare' : '#settings/plugins'}">${account ? 'Open Cloudflare settings' : 'Open plugin settings'}</a>. ${worker ? esc(workerProblem(setup)) : ''}`;
  }
  $('deploy-setup-check').hidden = !review;
  $('deploy-setup-ask').setAttribute('variant', review ? 'ghost' : 'primary');
  $('deploy-setup-when-hint').textContent = $('deploy-setup-when').value === 'once'
    ? 'Puts this version online. Later merges will not deploy.'
    : `After approval, each merge${setup.branch ? ' to ' + setup.branch : ''} puts ${setup.name} online.`;
}

function setSetupError(message) {
  $('deploy-setup-error').textContent = message;
  $('deploy-setup-error').hidden = !message;
}

/**
 * Ask where and when a project deploys before its agent starts on it.
 * ask(text) sends the request and returns why it could not, or ''. asked()
 * runs once the window has closed on a sent one.
 */
export function openDeploySetup(runId, setup, { agent, ask, asked, queued }) {
  const dialog = $('deploy-setup-dialog');
  const where = $('deploy-setup-where');
  const note = $('deploy-setup-note');
  // Picks and a half-written note last until another project's window opens.
  const kept = dialog.dataset.project === setup.project ? where.value : null;
  dialog.dataset.project = setup.project;
  setupOpen = { runId, setup, ask, asked, queued };
  const connected = Object.keys(setup.hosts || {}).filter(host => setup.hosts[host].state === 'ready');
  const hosts = [...new Set([...connected, ...SETUP_HOSTS, setup.provider].filter(Boolean))];
  where.innerHTML = [`<option value="">Let ${esc(agent)} suggest</option>`,
    ...hosts.map(host => `<option value="${esc(host)}">${esc(host)}${connected.includes(host) ? ' · Connected' : ''}</option>`)].join('');
  // It reads new options a tick later, and refuses a value it has not read.
  where.syncCustomSelect();
  where.value = kept ?? setup.provider ?? (connected.length === 1 ? connected[0] : '');
  if (kept === null) {
    $('deploy-setup-when').value = 'merges';
    note.value = '';
  }
  const code = value => `<code translate="no">${esc(value)}</code>`;
  const files = setupFound(setup);
  const commands = [setup.build, setup.command].filter(Boolean).map(code);
  setupOpen.description = setup.worker
    ? [`Worker ${code(setup.worker)} in ${code(setup.config)}`, commands.join(' · '),
      `Asking ${esc(agent)} only checks the setup. Publishing needs your approval.`].filter(Boolean).join('<br>')
    : `${files ? `${esc(setup.name)} has ${esc(files).replace(/`([^`]*)`/g, '<code translate="no">$1</code>')}. ` : ''}${esc(agent)} looks first and asks you before publishing.`;
  note.setAttribute('label', `Anything ${agent} should know? (optional)`);
  $('deploy-setup-ask').textContent = `Ask ${agent}`;
  $('deploy-setup-command').href = projectSettingsHref(setup);
  showSetupForm();
  dialog.show();
  where.focus();
}

function showSetupForm() {
  setupOpen.plan = null;
  $('deploy-setup-dialog').setAttribute('heading', 'Set up deploys');
  $('deploy-setup-found').innerHTML = setupOpen.description;
  $('deploy-setup-form').hidden = $('deploy-setup-ask').hidden = $('deploy-setup-command').hidden = false;
  $('deploy-setup-review').hidden = $('deploy-setup-publish').hidden = true;
  $('deploy-setup-cancel').textContent = 'Cancel';
  setSetupError('');
  syncSetupHint();
}

function reviewWorker(plan) {
  setupOpen.plan = plan;
  $('deploy-setup-dialog').setAttribute('heading', 'Publish a new Worker?');
  $('deploy-setup-found').textContent = plan.when === 'once'
    ? 'Orc will publish this commit once. Later merges will not deploy.'
    : `Orc will publish this commit and deploy each later merge to ${plan.branch}.`;
  $('deploy-setup-form').hidden = $('deploy-setup-ask').hidden = $('deploy-setup-command').hidden = $('deploy-setup-check').hidden = true;
  $('deploy-setup-cancel').textContent = 'Back';
  const review = $('deploy-setup-review');
  review.innerHTML = [
    ['Account', plan.accountName], ['Worker', plan.worker], ['GitHub', plan.slug],
    ['Source', `${plan.branch} · ${plan.commit.slice(0, 7)}`], ['Config', plan.config],
    ...(plan.build ? [['Build', plan.build]] : []), ['Publish', 'wrangler deploy'],
  ].map(([key, value]) => `<dt>${key}</dt><dd>${['Source', 'Config', 'Build', 'Publish'].includes(key)
    ? `<code translate="no">${esc(value)}</code>` : esc(value)}</dd>`).join('');
  $('deploy-setup-publish').textContent = plan.when === 'once' ? 'Publish once' : 'Publish and enable deploys';
  review.hidden = $('deploy-setup-publish').hidden = false;
  review.focus();
}

function setupBusy(busy) {
  for (const id of ['ask', 'check', 'publish', 'cancel']) $('deploy-setup-' + id).toggleAttribute('disabled', busy);
}

async function requestWorker(publish) {
  const active = setupOpen;
  const plan = active.plan;
  const when = $('deploy-setup-when').value;
  const button = $(publish ? 'deploy-setup-publish' : 'deploy-setup-check');
  const label = button.textContent;
  setSetupError('');
  setupBusy(true);
  button.textContent = publish ? 'Queueing…' : 'Checking…';
  try {
    const response = await fetch('/api/cloudflare/first-deploy', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runId: active.runId, when, ...(publish
        ? { action: 'publish', approval: plan.approval, confirm: 'Publish ' + plan.worker } : { action: 'preview' }) }),
    });
    const result = await response.json();
    if (active !== setupOpen) return;
    if (!response.ok) {
      if (publish) showSetupForm();
      setSetupError(result.error || 'Check the Cloudflare connection and try again.');
    } else if (publish && result.queued) {
      setupOpen = null;
      $('deploy-setup-dialog').close();
      active.queued();
    } else if (!publish && result.approval && when === $('deploy-setup-when').value && $('deploy-setup-where').value === 'Cloudflare') {
      reviewWorker(result);
    }
  } catch {
    if (active === setupOpen) setSetupError('Orc did not confirm the request. Check the deploy in Chat before trying again.');
  } finally {
    button.textContent = label;
    setupBusy(false);
  }
}

$('deploy-setup-host').onclick = event => { if (event.target.closest('a')) $('deploy-setup-dialog').close(); };
$('deploy-setup-where').addEventListener('change', syncSetupHint);
$('deploy-setup-when').addEventListener('change', syncSetupHint);
$('deploy-setup-check').onclick = () => requestWorker(false);
$('deploy-setup-publish').onclick = () => requestWorker(true);
$('deploy-setup-cancel').onclick = () => {
  if (!setupOpen.plan) return $('deploy-setup-dialog').close();
  showSetupForm();
  $('deploy-setup-check').focus();
};
$('deploy-setup-command').onclick = () => {
  requestDeployCommandEdit(setupOpen.setup.project);
  $('deploy-setup-dialog').close();
};
$('deploy-setup-ask').onclick = async () => {
  const active = setupOpen;
  const { setup, ask, asked } = active;
  setupBusy(true);
  const refusal = await ask(deploySetupRequest(setup, { where: $('deploy-setup-where').value,
    when: $('deploy-setup-when').value, note: $('deploy-setup-note').value }));
  setupBusy(false);
  if (active !== setupOpen) return;
  if (refusal) {
    setSetupError(refusal);
    return;
  }
  setupOpen = null;
  $('deploy-setup-dialog').close();
  asked();
};
$('deploy-setup-dialog').addEventListener('close', () => {
  if (setupOpen) focusCard(setupOpen.runId, 'deploy-setup');
  setupOpen = null;
});

const UPDATE_WAITS = {
  focus: 'Orc installs it once you leave its windows alone for a minute.',
  load: 'Orc installs it once this computer is less busy.',
  batch: 'Orc is waiting to install recent merges together.',
};
const UPDATE_RESTART = 'Updating now restarts Orc. Agents keep working.';

// A merged Orc change that is not in the installed Orc yet (run_orc_update in
// ui/serve.py). A blocked or refused update has its fix in the sidebar.
export function orcUpdateHtml({ state, waitingFor, reason, canInstallNow }) {
  const wait = UPDATE_WAITS[waitingFor] || 'Orc installs it by itself.';
  const [tone, title, note, press] = {
    pending: ['queued', 'Merged, but not in your Orc yet', canInstallNow ? `${wait} ${UPDATE_RESTART}` : wait, 'Update now'],
    installing: ['running', 'Updating Orc…', 'Orc restarts by itself when it is done. Agents keep working.'],
    failed: ['failed', "Orc couldn't update", `${reason || 'The install did not finish.'} Orc tries again by itself.`, 'Try again'],
    blocked: ['queued', "Orc's update is blocked", reason],
    refused: ['failed', 'Orc refused this update', reason],
  }[state];
  return `<div class="chat-row chat-row-deploy chat-row-update is-${tone}" role="${state === 'failed' ? 'alert' : 'status'}">
    <div class="chat-update-copy">
      <div class="chat-deploy-head"><span class="chat-deploy-dot" aria-hidden="true"></span><span class="chat-deploy-title">${title}</span></div>
      ${note ? `<p class="chat-deploy-note">${esc(note)}</p>` : ''}
    </div>
    ${press && canInstallNow ? `<button type="button" class="chat-action is-primary" data-chat-action="update-now" data-focus-key="update-now">${press}</button>` : ''}
  </div>`;
}

function deploySiteHtml(href, finished, log) {
  const when = finished ? ` ${deployWhenHtml(finished)}` : '';
  return `<div class="chat-deploy-site">
    <div class="chat-deploy-summary">
      <div class="chat-deploy-url" translate="no">${esc(href)}</div>
      <div class="chat-deploy-meta"><span class="chat-deploy-dot" aria-hidden="true"></span>Deployed${when}${log ? ` · ${log}` : ''}</div>
    </div>
    <a class="chat-action is-primary chat-deploy-view" data-focus-key="deploy-site" href="${esc(href)}" target="_blank" rel="noopener noreferrer">View site ${EXTERNAL_ICON}</a>
  </div>`;
}

const buildLinkHtml = build => {
  const link = buildLink(build);
  return link ? `<a class="chat-deploy-link" data-focus-key="build-${esc(String(build.id))}" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label)}</a>` : '';
};
const buildLinesHtml = build => {
  const lines = buildLines(build);
  return lines ? `<pre class="chat-deploy-log chat-mono">${esc(lines.join('\n'))}</pre>` : '';
};

// The same push on another host, as one line of the deploy card: "Vercel ·
// Build succeeded · View deployment".
function otherBuildHtml(build, now = Date.now()) {
  const title = buildTitle(build);
  const live = BUILD_LIVE.has(build.state);
  const tone = buildTone(build.state);
  const { elapsed, left } = buildTimes(build, now);
  const facts = [title.includes(build.provider) ? '' : esc(build.provider),
    `<span class="chat-deploy-build-state" role="status">${esc(title)}</span>`,
    live && elapsed, left, buildLinkHtml(build)].filter(Boolean);
  return `<div class="chat-deploy-build${live ? ' chat-build-live' : ''}" data-tone="${tone}">
      <span class="chat-pr-dot${tone === 'live' ? ' is-live' : ''}" data-tone="${tone}" aria-hidden="true"></span>${facts.join(' · ')}
    </div>${buildLinesHtml(build)}`;
}

// Deploying with its clock, then Deployed or Deploy failed with when it
// ended and how long it took. A failure shows the end of the log, Retry
// deploy, Fix it (when the run's agent takes a message) and Dismiss, and its
// head collapses it to one line without dismissing it; one the user
// or a newer failure dismissed shrinks to a grey line that keeps Show log and
// Retry deploy. `builds` are the same push on other hosts, a line each at its
// foot whatever the card's own state.
export function deployRowHtml(deploy, { canFix = false, liveUrl = '', expanded = new Set(), builds = [] } = {}) {
  const others = builds.map(build => otherBuildHtml(build)).join('');
  const button = (className, action, label) => `<button type="button" class="${className}" data-chat-action="${action}" data-focus-key="${action}">${label}</button>`;
  const logButton = (className, label) => deploy.log && button(className, 'deploy-log', label);
  const head = (title, meta, toggleKey = '', minimized = false) => {
    const toggle = toggleKey
      ? `<button type="button" class="chat-pr-min" data-toggle="${esc(toggleKey)}" data-focus-key="toggle:${esc(toggleKey)}" aria-expanded="${!minimized}" aria-label="${minimized ? 'Show' : 'Minimize'} deploy details">${MIN_CHEVRON}</button>`
      : '';
    return `<div class="chat-deploy-head"${toggleKey ? ` data-toggle="${esc(toggleKey)}"` : ''}><span class="chat-deploy-dot" aria-hidden="true"></span><span class="chat-deploy-title">${title}</span>${meta.length ? `<span class="chat-deploy-meta">${meta.join(' · ')}</span>` : ''}${toggle}</div>`;
  };
  if (isDismissed(deploy)) {
    const title = deploy.supersededBy
      ? `Deploy failed · latest attempt in ${runLink(deploy.supersededBy, deploy.supersededByTitle, 'chat-deploy-link')}` : DISMISSED_TITLE;
    const links = [logButton('chat-deploy-link', 'Show log'), button('chat-deploy-link', 'deploy-retry', 'Retry deploy')].filter(Boolean);
    return `<div class="chat-row chat-row-deploy is-failed is-dismissed">
    ${head(title, links)}${others}
  </div>`;
  }
  const live = deploy.state === 'queued' || deploy.state === 'running';
  const failed = deploy.state === 'failed';
  const minKey = failed ? deployMinKey(deploy) : '';
  const minimized = failed && expanded.has(minKey);
  const finished = deployFinished(deploy);
  const meta = live ? [] : [finished && deployWhenHtml(finished), ...deployOutcome(deploy).map(esc)].filter(Boolean);
  if (deploy.state === 'running' && deploy.startedAt) {
    meta.push(`<span class="chat-working-time" data-since="${esc(deploy.startedAt)}">${esc(formatElapsed(Date.now() - Date.parse(deploy.startedAt)))}</span>`);
  }
  const site = deploy.state === 'deployed' && (deploy.siteVerified === undefined
    ? safeWebUrl(liveUrl) || safeWebUrl(deploy.liveUrl)
    : deploy.siteVerified && safeWebUrl(deploy.liveUrl));
  const log = deploy.state === 'deployed' && logButton('chat-deploy-link', 'Show log');
  if (log && !site) meta.push(log);
  // Show log already includes the command, provider and source links.
  const command = site && log ? '' : deployCommandHtml(deploy);
  const covered = deploy.coveredBy
    ? `<p class="chat-deploy-note">One deploy covered this run and ${runLink(deploy.coveredBy, deploy.coveredByTitle)}, merged close together.</p>` : '';
  return `<div class="chat-row chat-row-deploy is-${esc(deploy.state)}${minimized ? ' is-minimized' : ''}"${failed ? ' role="alert"' : live ? ' role="status"' : ''}>
    ${site ? deploySiteHtml(site, finished, log) : head(deployTitle(deploy), meta, minKey, minimized)}
    ${minimized ? '' : `${command ? `<div class="chat-deploy-cmd chat-mono" translate="no">${command}</div>` : ''}${covered}
    ${failed && deploy.tail ? `<pre class="chat-deploy-log chat-mono">${esc(deploy.tail)}</pre>` : ''}
    ${failed ? `<div class="chat-deploy-actions">${button('chat-action is-primary', 'deploy-retry', 'Retry deploy')}${canFix ? button('chat-action', 'deploy-fix', 'Fix it') : ''}${logButton('chat-action', 'Show full log') || ''}${button('chat-deploy-dismiss', 'deploy-dismiss', 'Dismiss')}</div>` : ''}`}${others}
  </div>`;
}

// A watched build neither a PR card nor the deploy card holds (a branch push or
// a dispatch): one card each.
export function buildProgressHtml(build, now = Date.now()) {
  const { provider, state, environment } = build;
  const live = BUILD_LIVE.has(state);
  const { elapsed, left } = buildTimes(build, now);
  const slug = build.slug || '';
  const sha = build.sha || '';
  const commit = /^[\w.-]+\/[\w.-]+$/.test(slug) && /^[0-9a-f]{40,64}$/.test(sha)
    ? githubRefLink(`https://github.com/${slug}/commit/${sha}`, sha.slice(0, 7), 'View pushed commit') : esc(sha.slice(0, 7));
  const ref = build.pr ? 'PR #' + build.pr : build.branch;
  const source = [build.project || slug, ref, provider === 'Vercel' && environment].filter(Boolean).map(esc);
  const tone = { fail: 'failed', ok: 'deployed', live: 'running', quiet: 'queued' }[buildTone(state)];
  return `<div class="chat-row chat-row-deploy chat-build-progress is-${tone}${live ? ' chat-build-live' : ''}">
    <div class="chat-deploy-head"><span class="chat-deploy-dot" aria-hidden="true"></span><span class="chat-deploy-title" role="status">${esc(buildTitle(build))}</span>
    <span class="chat-deploy-meta">${esc([elapsed, left].filter(Boolean).join(' · '))}</span></div>
    <div class="chat-deploy-cmd chat-mono">${siteMarkHtml(provider)}${[...source, commit, buildLinkHtml(build)].filter(Boolean).join(' · ')}</div>
    ${buildLinesHtml(build)}
  </div>`;
}

// ---------- the log window ----------
// It shows the log as it was when opened, so a Chat refresh never moves what
// is being read.
let openedFor = null;
let copiedTimer = 0;

function setCopyLabel(label) {
  clearTimeout(copiedTimer);
  $('deploy-log-copy').textContent = label;
}

export function openDeployLog(runId, deploy) {
  if (!deploy?.log) return;
  const dialog = $('deploy-log-dialog');
  const meta = $('deploy-log-meta');
  const log = $('deploy-log-text');
  openedFor = runId;
  meta.className = `is-${deploy.state}${isDismissed(deploy) ? ' is-dismissed' : ''}`;
  meta.querySelector('[data-deploy-state]').textContent = `${isDismissed(deploy) && !deploy.supersededBy ? DISMISSED_TITLE : deployTitle(deploy)}. `;
  meta.querySelector('[data-deploy-facts]').innerHTML = [deployCommandHtml(deploy), ...deployEnded(deploy).map(esc)].filter(Boolean).join(' · ');
  log.textContent = deploy.log;
  $('deploy-log-status').textContent = '';
  setCopyLabel('Copy log');
  dialog.show();
  // The result or the error is at the end.
  log.scrollTop = log.scrollHeight;
}

$('deploy-log-copy').onclick = async () => {
  let copied = true;
  try { await navigator.clipboard.writeText($('deploy-log-text').textContent); } catch { copied = false; }
  const label = copied ? 'Copied' : 'Could not copy';
  setCopyLabel(label);
  // The page's own announcer is inert behind a modal, so the window has one.
  $('deploy-log-status').textContent = copied ? 'Log copied' : label;
  copiedTimer = setTimeout(() => setCopyLabel('Copy log'), 1600);
};
$('deploy-log-close').onclick = () => $('deploy-log-dialog').close();
$('deploy-log-dialog').addEventListener('close', () => {
  focusCard(openedFor, 'deploy-log');
  openedFor = null;
});
