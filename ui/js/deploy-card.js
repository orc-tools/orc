// The run's Deploy after merge (ui/deploys.py): its card at the foot of Chat,
// and the window its log opens in.

import { $, dateStamp, esc, relativeStamp } from './core.js';
import { SITE_MARKS } from './agent-marks.js';
import { MIN_CHEVRON } from './chat-pr-card.js';
import { formatElapsed } from './chat-timeline.js';
import { BUILD_LIVE, buildLink, buildTitle, buildTone, safeWebUrl } from './pr-status.js';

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
  const to = deploy.state === 'running' && siteProvider(deploy.provider)?.name;
  return to ? `Deploying to ${to}` : DEPLOY_TITLES[deploy.state] || 'Deploy';
};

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

// Whether the active (unsettled) turn in `items` was started to fix this failed
// deploy, and the deploy has not failed again since that prompt was sent.
export function isDeployFixTurn(items, deploy) {
  if (!Array.isArray(items) || !items.length) return false;
  if (!deploy || deploy.state !== 'failed' || deploy.dismissedAt) return false;
  const deployAt = Date.parse(deploy.finishedAt || deploy.startedAt || deploy.requestedAt || '');
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (!item) continue;
    if (item.kind === 'turn-end' || item.kind === 'interrupt') return false;
    if (item.kind === 'user') {
      if (isDeployFixPrompt(item.text, deploy)) {
        const promptAt = Date.parse(item.at || '');
        if (Number.isFinite(deployAt) && Number.isFinite(promptAt) && deployAt > promptAt) return false;
        return true;
      }
      if (!item.steer) return false;
    }
    if ((item.kind === 'notice' && item.turn === true) || item.kind === 'handoff') return false;
  }
  return false;
}

function deployLiveLinkHtml(url) {
  const href = safeWebUrl(url);
  if (!href) return '';
  return `<a class="chat-deploy-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(`Open ${href}`)}">Open live ↗</a>`;
}

// Deploying with its clock, then Deployed or Deploy failed with when it
// ended and how long it took. A failure shows the end of the log, Retry
// deploy, Fix it (when the run's agent takes a message) and Dismiss, and its
// head collapses it to one line without dismissing it; a dismissed one shrinks
// to a grey line that keeps Show log and Retry deploy.
export function deployRowHtml(deploy, { canFix = false, liveUrl = '', expanded = new Set() } = {}) {
  const button = (className, action, label) => `<button type="button" class="${className}" data-chat-action="${action}" data-focus-key="${action}">${label}</button>`;
  const logButton = (className, label) => deploy.log && button(className, 'deploy-log', label);
  const head = (title, meta, toggleKey = '', minimized = false) => {
    const toggle = toggleKey
      ? `<button type="button" class="chat-pr-min" data-toggle="${esc(toggleKey)}" data-focus-key="toggle:${esc(toggleKey)}" aria-expanded="${!minimized}" aria-label="${minimized ? 'Show' : 'Minimize'} deploy details">${MIN_CHEVRON}</button>`
      : '';
    return `<div class="chat-deploy-head"${toggleKey ? ` data-toggle="${esc(toggleKey)}"` : ''}><span class="chat-deploy-dot" aria-hidden="true"></span><span class="chat-deploy-title">${title}</span>${meta.length ? `<span class="chat-deploy-meta">${meta.join(' · ')}</span>` : ''}${toggle}</div>`;
  };
  if (isDismissed(deploy)) {
    const links = [logButton('chat-deploy-link', 'Show log'), button('chat-deploy-link', 'deploy-retry', 'Retry deploy')].filter(Boolean);
    return `<div class="chat-row chat-row-deploy is-failed is-dismissed">
    ${head(DISMISSED_TITLE, links)}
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
  if (deploy.state === 'deployed') {
    const liveLink = deployLiveLinkHtml(liveUrl || deploy.liveUrl);
    if (liveLink) meta.push(liveLink);
    if (deploy.log) meta.push(logButton('chat-deploy-link', 'Show log'));
  }
  const command = deployCommandHtml(deploy);
  const covered = deploy.coveredBy
    ? `<p class="chat-deploy-note">One deploy covered this run and <a href="#${encodeURIComponent(deploy.coveredBy)}">${esc(deploy.coveredByTitle || deploy.coveredBy)}</a>, merged close together.</p>` : '';
  return `<div class="chat-row chat-row-deploy is-${esc(deploy.state)}${minimized ? ' is-minimized' : ''}"${failed ? ' role="alert"' : live ? ' role="status"' : ''}>
    ${head(deployTitle(deploy), meta, minKey, minimized)}
    ${minimized ? '' : `${command ? `<div class="chat-deploy-cmd chat-mono" translate="no">${command}</div>` : ''}${covered}
    ${failed && deploy.tail ? `<pre class="chat-deploy-log chat-mono">${esc(deploy.tail)}</pre>` : ''}
    ${failed ? `<div class="chat-deploy-actions">${button('chat-action is-primary', 'deploy-retry', 'Retry deploy')}${canFix ? button('chat-action', 'deploy-fix', 'Fix it') : ''}${logButton('chat-action', 'Show full log') || ''}${button('chat-deploy-dismiss', 'deploy-dismiss', 'Dismiss')}</div>` : ''}`}
  </div>`;
}

// A watched build no PR card holds (a branch push or a dispatch): one card
// each. The local Deploy after merge keeps its own controls.
export function buildProgressHtml(build, now = Date.now()) {
  const { provider, state, environment } = build;
  const live = BUILD_LIVE.has(state);
  const elapsed = Math.max(0, (build.finished || now / 1000) - build.started);
  const remaining = build.estimate - elapsed;
  const time = [formatElapsed(elapsed * 1000) + ' elapsed'];
  if (live && remaining > 0) time.push('about ' + Math.max(1, Math.round(remaining / 60)) + 'm left');
  const link = buildLink(build);
  const slug = build.slug || '';
  const sha = build.sha || '';
  const commit = /^[\w.-]+\/[\w.-]+$/.test(slug) && /^[0-9a-f]{40,64}$/.test(sha)
    ? githubRefLink(`https://github.com/${slug}/commit/${sha}`, sha.slice(0, 7), 'View pushed commit') : esc(sha.slice(0, 7));
  const ref = build.pr ? 'PR #' + build.pr : build.branch;
  const source = [build.project || slug, ref, provider === 'Vercel' && environment].filter(Boolean).map(esc);
  const tone = { fail: 'failed', ok: 'deployed', live: 'running', quiet: 'queued' }[buildTone(state)];
  return `<div class="chat-row chat-row-deploy chat-build-progress is-${tone}${live ? ' chat-build-live' : ''}">
    <div class="chat-deploy-head"><span class="chat-deploy-dot" aria-hidden="true"></span><span class="chat-deploy-title" role="status">${esc(buildTitle(build))}</span>
    <span class="chat-deploy-meta">${esc(time.join(' · '))}</span></div>
    <div class="chat-deploy-cmd chat-mono">${siteMarkHtml(provider)}${[...source, commit].join(' · ')}${link ? ` · <a class="chat-deploy-link" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label)}</a>` : ''}</div>
    ${build.lines?.length ? `<pre class="chat-deploy-log chat-mono">${esc(build.lines.join('\n'))}</pre>` : ''}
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
  meta.querySelector('[data-deploy-state]').textContent = `${isDismissed(deploy) ? DISMISSED_TITLE : deployTitle(deploy)}. `;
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
// A Chat refresh may have replaced the link that opened the window, and WebKit
// never focused it, so the browser's own focus return is not enough.
$('deploy-log-dialog').addEventListener('close', () => {
  const chat = document.querySelector(`.chat[data-run-id="${CSS.escape(openedFor || '')}"]`);
  openedFor = null;
  chat?.querySelector('[data-focus-key="deploy-log"]')?.focus({ preventScroll: true });
});
