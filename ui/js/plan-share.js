import './connect-share.js';
import { PHONE_MEDIA } from './layout-media.js';
import { HARNESS_MARKS } from './agent-marks.js';
import { esc, relativeStamp, toast } from './core.js';
import { stripFrontMatter } from './markdown-render.js';
import { openPlanComposer } from './panel-navigation.js';

const SHARE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';
const CHECK_ICON = '<svg class="plan-share-check" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
const CLAUDE_MARK = HARNESS_MARKS.claude[1].replace('<svg ', '<svg class="plan-share-mark" aria-hidden="true" ');
const NOTION_MCP_PREFILL = 'Using the Notion MCP, export this plan to Notion as a private draft.';
const POLL_MS = 1000;
const host = () => !window.ORC_INSTANCE?.remote && !window.ORC_LINK_VIEW;

export function planShareMenu() {
  return `<orc-menu class="plan-share-menu" label="Share plan" trigger-label="Share" size="compact">
    <span slot="trigger">${SHARE_ICON} Share</span>
    <button type="button" role="menuitem" data-plan-export="copy">Copy as Markdown</button>
    <button type="button" role="menuitem" data-plan-export="file">Export to file</button>
    <button type="button" role="menuitem" data-plan-export="artifact">Convert to Claude artifact</button>
    <button type="button" role="menuitem" data-plan-export="notion">Export to Notion…</button>
  </orc-menu>`;
}

const endpoint = runId => `/api/runs/${encodeURIComponent(runId)}/plan-export`;

async function request(runId, data) {
  const response = await fetch(endpoint(runId), data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : undefined);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || 'Orc could not finish this export.'), {
    status: response.status, code: result.code,
  });
  return result;
}

async function sourceDigest(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function download(title, text) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  link.href = url;
  link.download = (title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 100) || 'Plan') + '.md';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function linkHtml(url, label) {
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
}

const clock = seconds => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

const running = job => job?.state === 'running';

// ---- The plan's saved artifact, kept in the Share menu ----

// The latest export state the page has for each plan, and its poll.
const states = new Map();

function setState(view, state) {
  states.set(view.planId, state);
  paintShareArtifact(view);
  if (view.shareDialog?.isConnected && view.shareDialog.dataset.planId === view.planId) paintDialog(view);
  clearTimeout(view.shareExportPoll);
  if (running(state.job) && view.alive !== false) {
    view.shareExportPoll = setTimeout(() => refreshShareArtifact(view), POLL_MS);
  }
}

// Reads the plan's saved artifact and any export under way. A shared link
// never asks; the owner's phone reads the link but only the computer running
// Orc exports, updates or forgets it.
export async function refreshShareArtifact(view) {
  if (window.ORC_LINK_VIEW || view.layout !== 'page' || !view.planId) return;
  let state;
  try {
    state = await request(view.planId);
  } catch {
    // A server without the route keeps today's menu.
    return;
  }
  setState(view, state);
}

function savedLine(state) {
  if (running(state.job)) return state.job.kind === 'update' ? 'updating now…' : 'publishing…';
  const at = state.saved?.updatedAt;
  return at ? 'updated ' + relativeStamp(new Date(at * 1000)).toLowerCase() : 'saved';
}

// Keep a single menu, including its export state, when the phone rotates.
export function mountPlanShare(view) {
  view.unmountShare?.();
  const menu = view.root.querySelector('.plan-share-menu');
  view.shareMenu = menu;
  if (!menu) return;
  menu.addEventListener('click', event => {
    const action = event.target.closest?.('[data-plan-export]');
    if (action) sharePlan(view, action);
    else refreshShareArtifact(view);
  });
  const actions = menu.parentElement;
  const tabs = document.getElementById('tabs');
  if (!tabs) return;
  const bar = tabs.parentElement;
  const place = () => {
    const style = getComputedStyle(bar);
    const room = bar.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
    const tabStyle = getComputedStyle(tabs);
    const tabWidth = tabs.scrollWidth + parseFloat(tabStyle.marginLeft) + parseFloat(tabStyle.marginRight);
    const fits = matchMedia(PHONE_MEDIA).matches && style.position !== 'absolute'
      && tabs.clientWidth && tabWidth + menu.offsetWidth + parseFloat(style.columnGap) <= room;
    if (fits && menu.parentElement !== bar) bar.append(menu);
    else if (!fits && menu.parentElement !== actions) actions.prepend(menu);
  };
  const observer = new ResizeObserver(place);
  for (const node of [bar, tabs, menu]) observer.observe(node);
  window.addEventListener('resize', place);
  view.unmountShare = () => {
    observer.disconnect();
    window.removeEventListener('resize', place);
    menu.remove();
  };
}

// Called after every paint of the plan page: the menu is drawn fresh each time.
export function paintShareArtifact(view) {
  const menu = view.shareMenu;
  if (!menu) return;
  const state = states.get(view.planId);
  menu.querySelectorAll('[data-plan-artifact]').forEach(node => node.remove());
  const convert = menu.querySelector('[data-plan-export="artifact"]');
  const saved = state?.saved;
  if (convert) {
    convert.hidden = !!saved;
    convert.textContent = !saved && running(state?.job) ? 'Converting to Claude artifact…' : 'Convert to Claude artifact';
  }
  if (!saved) return;
  const changed = state.planDigest && saved.sourceDigest && state.planDigest !== saved.sourceDigest && !running(state.job);
  const failed = state.job?.state === 'failed' && state.job.kind === 'update';
  const open = `<div class="plan-share-label" role="presentation" data-plan-artifact>${CLAUDE_MARK}<span>Claude artifact · ${esc(savedLine(state))}</span></div>
    <a role="menuitem" href="${esc(saved.url)}" target="_blank" rel="noopener noreferrer" data-plan-artifact>Open artifact <span class="plan-share-note" aria-hidden="true">↗</span></a>`;
  if (!host()) return void menu.insertAdjacentHTML('afterbegin', open + '<div role="separator" data-plan-artifact></div>');
  menu.insertAdjacentHTML('afterbegin', `${open}
    <button type="button" role="menuitemradio" aria-checked="${saved.auto ? 'true' : 'false'}" data-plan-export="auto" data-plan-artifact>Update with each revision ${CHECK_ICON}</button>
    <button type="button" role="menuitem" data-plan-export="update" data-plan-artifact>${running(state.job) ? 'Show progress' : 'Update now'}${
      failed ? '<span class="plan-share-note is-warn">Last update failed</span>'
        : changed ? '<span class="plan-share-note is-warn">Plan changed</span>' : ''}</button>
    <div role="separator" data-plan-artifact></div>`);
  menu.insertAdjacentHTML('beforeend', `<div role="separator" data-plan-artifact></div>
    <button type="button" role="menuitem" class="plan-share-quiet" data-plan-export="forget" data-plan-artifact>Forget saved artifact</button>`);
}

// ---- The export dialog ----

function openDialog(view) {
  if (view.shareDialog?.isConnected && view.shareDialog.dataset.planId === view.planId) return view.shareDialog;
  view.shareDialog?.close();
  const dialog = document.createElement('orc-dialog');
  dialog.className = 'plan-export-dialog';
  dialog.dataset.planId = view.planId;
  dialog.setAttribute('heading', 'Convert to Claude artifact');
  dialog.style.setProperty('--plan-export-mark', `url("data:image/svg+xml,${encodeURIComponent(
    HARNESS_MARKS.claude[1].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}")`);
  dialog.innerHTML = `<div class="plan-export-body"></div><div slot="footer" class="plan-export-foot"></div>`;
  document.body.append(dialog);
  view.shareDialog = dialog;
  const tick = setInterval(() => {
    const time = dialog.querySelector('[data-plan-export-clock]');
    const started = Number(time?.dataset.planExportClock);
    if (time && started) time.textContent = clock(Date.now() / 1000 - started);
  }, 1000);
  dialog.addEventListener('click', event => {
    const action = event.target.closest?.('[data-plan-export-act]')?.dataset.planExportAct;
    if (action === 'cancel') cancelExport(view);
    else if (action === 'close') dialog.close();
    else if (action === 'log') {
      dialog.classList.toggle('is-log-open');
      paintDialog(view);
    }
  });
  dialog.addEventListener('close', () => {
    clearInterval(tick);
    if (view.shareDialog === dialog) {
      view.shareDialog = null;
      view.shareMenu?.shadowRoot?.querySelector('button')?.focus();
    }
    dialog.remove();
  }, { once: true });
  dialog.show();
  return dialog;
}

function logHtml(job) {
  const lines = job?.log || [];
  if (!lines.length) return '';
  return `<ol class="plan-export-log">${lines.map((line, index) =>
    `<li${running(job) && index === lines.length - 1 ? ' class="is-now"' : ''}><span class="plan-export-at">${clock(line.at)}</span><span>${esc(line.text)}</span></li>`).join('')}</ol>`;
}

const SPINNER = '<span class="plan-export-spin" aria-hidden="true"></span>';
const DONE = '<svg class="plan-export-ok" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';

// The step a running export is on, for the line above its log.
function workingLine(job) {
  const last = job.log?.at(-1)?.text || '';
  if (job.cancelling) return 'Stopping Claude Code…';
  if (last === 'Publishing…') return job.kind === 'update' ? 'Updating the artifact in Claude' : 'Publishing the page to Claude';
  if (last === 'Wrote the page' || last.startsWith('Read the current')) return 'Writing the page';
  return 'Starting Claude Code';
}

function paintDialog(view) {
  const dialog = view.shareDialog;
  if (!dialog) return;
  const state = states.get(view.planId) || {};
  const job = dialog.localJob || state.job;
  const body = dialog.querySelector('.plan-export-body');
  const foot = dialog.querySelector('.plan-export-foot');
  const update = job?.kind === 'update';
  dialog.setAttribute('heading', update ? 'Update Claude artifact' : 'Convert to Claude artifact');
  const elapsed = job ? ((running(job) ? Date.now() / 1000 : job.endedAt || Date.now() / 1000) - job.startedAt) : 0;
  const time = job?.startedAt ? `<span class="plan-export-time"${running(job) ? ` data-plan-export-clock="${job.startedAt}"` : ''}>${clock(elapsed)}</span>` : '';
  const logOpen = dialog.classList.contains('is-log-open');
  if (dialog.failure) {
    body.innerHTML = `<p class="plan-export-status is-error" role="status">${esc(dialog.failure.message)}</p>${dialog.failure.update ? '' : finishInClaude(view)}`;
    foot.innerHTML = '<orc-button variant="ghost" size="compact" data-plan-export-act="close">Close</orc-button>';
    mountFinishInClaude(view, body);
    return;
  }
  if (!job || running(job)) {
    body.innerHTML = `<div class="plan-export-status" role="status">${SPINNER}<span>${esc(job ? workingLine(job) : 'Starting Claude Code')}</span>${time}</div>${logHtml(job)}`;
    foot.innerHTML = `<orc-button variant="ghost" size="compact" data-plan-export-act="cancel"${job?.cancelling ? ' disabled' : ''}>Cancel</orc-button>`;
    return;
  }
  const toggle = job.log?.length
    ? `<orc-button variant="secondary" size="compact" class="plan-export-toggle" data-plan-export-act="log">${logOpen ? 'Hide log' : 'Show log'}</orc-button>` : '';
  if (job.state === 'done') {
    const auto = state.saved?.auto !== false;
    body.innerHTML = `<div class="plan-export-status" role="status">${DONE}<span>${update ? 'Your artifact is up to date' : 'Your private artifact is ready'}</span>${time}</div>
      <p class="plan-export-hint">Saved on this plan. ${auto ? 'It updates by itself after each revision, and Share opens it again.' : 'Share opens it again and updates it.'}</p>
      ${logOpen ? logHtml(job) : ''}`;
    foot.innerHTML = `${toggle}<orc-button variant="ghost" size="compact" data-plan-export-act="close">Close</orc-button>
      <a class="plan-export-open" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer">Open artifact ↗</a>`;
    return;
  }
  if (job.state === 'cancelled') {
    body.innerHTML = `<p class="plan-export-status" role="status">Cancelled. Nothing was published.</p>${logOpen ? logHtml(job) : ''}`;
    foot.innerHTML = `${toggle}<orc-button variant="ghost" size="compact" data-plan-export-act="close">Close</orc-button>`;
    return;
  }
  body.innerHTML = `<p class="plan-export-status is-error" role="status">${esc(job.error || 'Claude Code stopped before it finished.')}</p>${logHtml(job)}${update ? '' : finishInClaude(view)}`;
  foot.innerHTML = '<orc-button variant="ghost" size="compact" data-plan-export-act="close">Close</orc-button>';
  mountFinishInClaude(view, body);
}

// When Claude Code cannot publish here, the reader finishes in a Claude chat.
function finishInClaude(view) {
  const instance = window.ORC_INSTANCE;
  const local = !instance?.windows && instance?.runsDir?.startsWith('/');
  let code = '';
  if (local) {
    const cwd = instance.runsDir + '/' + view.planId + '/planning';
    const prompt = 'Create a private Markdown artifact from planning.mdx. Omit the YAML front matter and preserve the plan text.';
    const url = 'claude-cli://open?cwd=' + encodeURIComponent(cwd) + '&q=' + encodeURIComponent(prompt);
    code = `<p>${linkHtml(url, 'Continue in Claude Code')} and press Enter to send the prepared request.</p>`;
  }
  return `<div class="plan-export-result">${code}<p>Or copy the request, then paste it into a new Claude chat and send it.</p>
    <div class="plan-export-row"><orc-copy-button variant="ghost" size="compact">Copy request</orc-copy-button>${linkHtml('https://claude.ai/new', 'Open Claude')}</div></div>`;
}

function mountFinishInClaude(view, body) {
  const copy = body.querySelector('orc-copy-button');
  if (copy) copy.setAttribute('value', 'Create a private Claude artifact from this plan. Keep its wording, headings, and lists.\n\n'
    + stripFrontMatter(view.source));
}

async function startExport(view, action) {
  const dialog = openDialog(view);
  dialog.failure = null;
  dialog.classList.remove('is-log-open');
  // An export already under way is shown, never started twice.
  if (running(states.get(view.planId)?.job)) return void paintDialog(view);
  const update = action === 'update';
  dialog.localJob = { kind: update ? 'update' : 'artifact', state: 'running', startedAt: Date.now() / 1000, log: [] };
  paintDialog(view);
  try {
    if (!host()) throw new Error('Continue in your Claude chat on this device.');
    const data = update ? { action: 'update' }
      : { action: 'artifact', sourceDigest: await sourceDigest(stripFrontMatter(view.source)) };
    const state = await request(view.planId, data);
    dialog.localJob = null;
    if (dialog.isConnected) setState(view, state);
  } catch (error) {
    dialog.localJob = null;
    if (!dialog.isConnected) return;
    dialog.failure = Object.assign(error, { update });
    paintDialog(view);
  }
}

async function cancelExport(view) {
  const job = states.get(view.planId)?.job;
  if (!running(job)) return;
  setState(view, { ...states.get(view.planId), job: { ...job, cancelling: true } });
  try {
    setState(view, await request(view.planId, { action: 'cancel', jobId: job.id }));
  } catch (error) {
    toast(error.message, { tone: 'error' });
    refreshShareArtifact(view);
  }
}

async function artifactSetting(view, data, done) {
  try {
    setState(view, await request(view.planId, data));
    if (done) toast(done, { tone: 'success' });
  } catch (error) {
    toast(error.message, { tone: 'error' });
  }
}

function sharePlan(view, button) {
  const action = button.dataset.planExport;
  const markdown = stripFrontMatter(view.source);
  const title = view.model?.title || view.planRun.meta?.title || view.planId;
  if (action === 'copy') {
    if (!navigator.clipboard) return toast('Clipboard unavailable', { tone: 'error' });
    navigator.clipboard.writeText(markdown).then(() => toast('Markdown copied', { tone: 'success' }),
      () => toast('Could not copy the plan', { tone: 'error' }));
  } else if (action === 'file') download(title, markdown);
  else if (action === 'artifact') startExport(view, 'artifact');
  else if (action === 'update') startExport(view, 'update');
  else if (action === 'auto') {
    const on = button.getAttribute('aria-checked') !== 'true';
    artifactSetting(view, { action: 'auto', on }, on ? 'The artifact updates with each revision' : 'Automatic updates are off');
  } else if (action === 'forget') artifactSetting(view, { action: 'forget' }, 'The artifact stays in Claude; this plan no longer links to it');
  else if (action === 'notion') {
    if (window.ORC_LINK_VIEW) return toast('Open this plan in Orc to export it to Notion.', { tone: 'info' });
    openPlanComposer({ runId: view.planId, title, markdown }, NOTION_MCP_PREFILL);
  } else if (!host()) toast('Open this plan on the computer running Orc to export it.', { tone: 'info' });
  else if (action === 'connect') {
    const event = new CustomEvent('orc:plan-share-link', { bubbles: true, cancelable: true, detail: { runId: view.planId } });
    button.dispatchEvent(event);
  }
}
