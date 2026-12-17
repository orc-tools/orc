// orc-ui: Confirm / queue / worktree dialogs raised from the run list and Run Control.

import { ncSwitchProject, refresh, reflectRunChange } from './panel-navigation.js';
import { isStyleLoaded, loadStyles } from './lazy-css.js';
import { $, announce, esc, nativeInput, presentRun, runs, setRuns, showToast, stateText, toast } from './core.js';
import { focusControl, renderList } from './filters.js';
import { evalsPickOffer, evalsPickOfferHtml, evalsPickWinnerHtml } from './evals-state.js';
import { playingScene } from './page-scene.js';
import { attachPathComplete } from './path-complete.js';
import { agentWorking } from './run-presentation.js';

// Bundled and installed plugins import the GitHub mark from this module.
export { GITHUB_MARK_SVG } from './pr-badge.js';

const deleteDialog = $('delete-dialog');
let deleteTarget = null;
// What deleting this run cuts short, or '' when it is idle or finished.
function deleteWarning(run) {
  const { state, unfinished } = presentRun(run);
  if (agentWorking(run.meta || {})) return 'This run’s agent is still working. Deleting the run stops it.';
  return unfinished && state.key !== 'idle' ? `This run isn’t idle (${stateText(state)}).` : '';
}
export function deleteRun(id) {
  deleteTarget = id;
  const run = runs.find(r => r.id === id);
  const warning = run ? deleteWarning(run) : '';
  $('delete-warning-text').textContent = warning;
  $('delete-warning').hidden = !warning;
  $('delete-run-name').textContent = (run && run.meta && run.meta.title) || id;
  $('delete-run-id').textContent = id;
  $('delete-scope').innerHTML = 'Removes the whole run folder from <code>~/.orc/runs</code> — plan, reports, recap, screenshots, decisions, and version history.';
  deleteDialog.show();
}
$('delete-cancel').onclick = () => deleteDialog.close();
$('delete-confirm').onclick = async () => {
  const id = deleteTarget;
  deleteDialog.close();
  if (!id) return;
  const res = await fetch('/api/runs/' + encodeURIComponent(id), { method: 'DELETE' }).catch(() => null);
  if (!res?.ok) {
    const detail = await res?.json().then(b => b && b.error, () => null);
    return toast('Could not delete run', { tone: 'error', description: detail || '' });
  }
  setRuns(runs.filter(r => r.id !== id));
  renderList();
  announce(`Deleted run ${id}`);
  // the trigger no longer exists after renderList — native dialog focus
  // restore lands on <body>; keep keyboard/SR focus in the list instead
  if (!document.activeElement || document.activeElement === document.body) {
    const next = document.querySelector('#list .run-link');
    (next || $('search')).focus();
  }
  if (decodeURIComponent(location.hash.slice(1).split('/')[0] || '') === id) {
    location.hash = '';
    $('empty').hidden = false;
    $('head').hidden = $('tabs').hidden = $('content').hidden = $('version-banner').hidden = true;
  }
};

const cancelDialog = $('cancel-dialog');
let cancelTarget = null;
let cancelDone = null;
let cancelHooks = {};
let cancelBusy = false;

// The confirm says it is working while Orc cancels, and the dialog cannot be
// dismissed half way.
function setCancelBusy(busy) {
  cancelBusy = busy;
  const confirm = $('cancel-confirm');
  confirm.disabled = busy;
  confirm.innerHTML = busy ? '<span class="status-spinner" aria-hidden="true"></span>Cancelling…' : 'Cancel run';
  $('cancel-dismiss').disabled = busy;
}

export async function changeRunPause(id, action) {
  const response = await fetch(`/runs/${encodeURIComponent(id)}/focus`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
  }).catch(() => null);
  if (!response?.ok) {
    const error = response && (await response.json().catch(() => ({}))).error;
    toast(error || 'Could not update the run pause.', { tone: 'error' });
    return;
  }
  announce(action === 'resume' ? 'Run resumed' : 'Run paused');
  await refresh({ force: true });
  reflectRunChange(id);
}

// `onCancelling(id)` runs as the request goes out, `onFailed(id)` when it is
// refused, and `onCancelled(id, reply)` once the run is cancelled, so the
// screen that opened the dialog can show each state where it was.
export function openCancel(id, { onCancelled = null, onCancelling = null, onFailed = null } = {}) {
  cancelTarget = id;
  cancelDone = onCancelled;
  cancelHooks = { onCancelling, onFailed };
  $('cancel-run-id').textContent = id;
  $('cancel-input').value = '';
  setCancelBusy(false);
  cancelDialog.show();
  $('cancel-input').focus();
}
$('cancel-dismiss').onclick = () => cancelDialog.close();
$('cancel-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); $('cancel-confirm').click(); }
});
// Cancels one run and mirrors it into the local cache. Resolves to the
// server's reply, or `{ error }` when the run was not cancelled.
async function postCancel(id, reason) {
  let res;
  try {
    res = await fetch(`/runs/${encodeURIComponent(id)}/cancel`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason })
    });
  } catch { res = null; }
  if (!res || !res.ok) {
    const msg = res ? ((await res.json().catch(() => ({}))).error) : null;
    return { error: msg || 'Failed to cancel run.' };
  }
  const run = runs.find(r => r.id === id);
  if (run && run.meta) {
    run.meta.status = 'cancelled';
    if (reason) run.meta.cancelReason = reason;
  }
  return res.json().catch(() => ({}));
}

// A session nobody interrupted keeps working until it reads its stop-work
// notice. `cancelled` is the sentence opener: "Run cancelled", "2 runs cancelled".
// It goes in a toast that stays until dismissed: the Cancel dialog remains the
// only modal, and the warning cannot slip by unread.
async function surfaceStopNotices(cancelled, notes) {
  const note = notes.join('\n\n');
  const one = notes.length === 1;
  let copied = true;
  try { await navigator.clipboard.writeText(note); } catch { copied = false; }
  const which = one ? 'its agent is' : `${notes.length} agents are`;
  const where = one ? 'its session' : 'each session';
  const what = one ? 'the stop-work notice' : 'the stop-work notices';
  toast(`${cancelled}, but ${which} still working`, {
    tone: 'error',
    duration: Infinity,
    description: copied
      ? `Paste ${what} on your clipboard into ${where} to stop it.`
      : `Paste this into ${where} to stop it:\n\n${note}`,
  });
}

$('cancel-confirm').onclick = async () => {
  const id = cancelTarget;
  const done = cancelDone;
  // Enter in the reason field clicks the confirm even while it is disabled.
  if (!id || cancelBusy) return;
  const reason = $('cancel-input').value.trim();
  const { onCancelling, onFailed } = cancelHooks;
  setCancelBusy(true);
  onCancelling?.(id);
  const reply = await postCancel(id, reason);
  const { error, stopped, closed, note } = reply;
  setCancelBusy(false);
  if (error) {
    onFailed?.(id);
    return showToast(error);
  }
  cancelDialog.close();
  reflectRunChange(id);
  done?.(id, reply);
  if (!stopped && note) return surfaceStopNotices('Run cancelled', [note]);
  announce(closed ? 'Run cancelled — agent stopped'
    : stopped ? 'Run cancelled — session interrupted' : 'Run cancelled');
};

// Raised by a Ship bar as soon as its merge is accepted (the merge-queue reply
// in serve.py): merging one eval candidate picks it, so offer to cancel the
// rest. The offer is read from the list as it stands then, and shown once a
// Yeet scene playing over the window has ended.
const evalsPickDialog = $('evals-pick-dialog');
const EVALS_CANCEL_HEADING = 'Cancel the other candidates?';
let evalsPick = null;
// The confirm is red only when it cancels candidates.
function openEvalsPick(offer, { heading, body, confirm, dismiss }) {
  evalsPick = offer;
  $('evals-pick-confirm').classList.toggle('danger', offer.others.length > 0);
  evalsPickDialog.setAttribute('heading', heading);
  $('evals-pick-body').innerHTML = body;
  $('evals-pick-confirm').textContent = confirm;
  $('evals-pick-dismiss').textContent = dismiss;
  $('evals-pick-confirm').disabled = false;
  evalsPickDialog.show();
}
async function offerCancelOtherCandidates(runId) {
  const offer = evalsPickOffer(runId, runs);
  if (!offer) return;
  await playingScene()?.finished;
  const one = offer.others.length === 1;
  openEvalsPick(offer, {
    heading: EVALS_CANCEL_HEADING, body: evalsPickOfferHtml(offer),
    confirm: one ? 'Cancel the other candidate' : `Cancel the other ${offer.others.length} candidates`,
    dismiss: one ? 'Keep it running' : 'Keep them running',
  });
}
window.orcMergeRequested = offerCancelOtherCandidates;

// Pick as winner, from a candidate's row on the Evals page: asked once, it
// ships that candidate as its Ship bar's lead action would (a merge, or its
// PR), then cancels the others once that is accepted.
function offerPickWinner(parentId, childId) {
  const run = runs.find(entry => entry.id === childId);
  const parent = runs.find(entry => entry.id === parentId);
  const child = (parent?.meta?.evals?.children || []).find(entry => entry.childRunId === childId);
  if (!run || !child) return;
  const label = child.label || run.meta?.title || childId;
  const offer = evalsPickOffer(childId, runs)
    || { winner: { id: childId, label }, others: [], reason: '' };
  const count = offer.others.length;
  openEvalsPick({ ...offer, parentId }, {
    heading: `Pick ${label} as winner?`,
    body: evalsPickWinnerHtml(offer, run.meta?.shipAction),
    confirm: `${run.meta?.shipAction === 'pr' ? 'Open its PR' : 'Merge it'}${!count ? '' : ` and cancel ${count === 1 ? 'the other' : `the other ${count}`}`}`,
    dismiss: 'Not yet',
  });
}

export async function onEvalsAction(event) {
  const pick = event.target.closest('[data-evals-pick]');
  if (pick) {
    const parent = event.target.closest('.evals-page')?.dataset.run;
    if (parent) offerPickWinner(parent, pick.dataset.evalsPick);
    return;
  }
  const judge = event.target.closest('[data-evals-judge]');
  const parent = judge && event.target.closest('.evals-page')?.dataset.run;
  if (!parent || judge.disabled) return;
  judge.disabled = true;
  let reply = null;
  try {
    const response = await fetch(`/runs/${encodeURIComponent(parent)}/evals-judge`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    reply = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(reply.error || 'Could not ask for the report.');
  } catch (error) {
    judge.disabled = false;
    return showToast(error.message);
  }
  const left = (reply.judgedEarly?.leftOut || []).map(entry => entry.label).join(', ');
  announce(left ? `Report asked for. It leaves out ${left}.` : 'Report asked for.');
  refresh({ force: true });
}

$('evals-pick-dismiss').onclick = () => evalsPickDialog.close();
// A link to a candidate leaves the choice for later rather than under the modal.
$('evals-pick-body').addEventListener('click', event => { if (event.target.closest('a')) evalsPickDialog.close(); });

// One refusal never stops the rest.
async function cancelOtherCandidates(offer) {
  const failed = [];
  const notes = [];
  let done = 0;
  for (const other of offer.others) {
    const { error, stopped, note } = await postCancel(other.id, offer.reason);
    if (error) { failed.push(`${other.label}: ${error}`); continue; }
    done += 1;
    if (!stopped && note) notes.push(note);
  }
  renderList();
  const cancelled = `${done} other candidate${done === 1 ? '' : 's'} cancelled`;
  if (failed.length) alert(`${cancelled}. Not cancelled:\n\n${failed.join('\n')}`);
  if (notes.length) return surfaceStopNotices(cancelled, notes);
  announce(cancelled);
}

$('evals-pick-confirm').onclick = async () => {
  const offer = evalsPick;
  if (!offer) return;
  $('evals-pick-confirm').disabled = true;
  if (offer.parentId) {
    let response = null;
    try {
      response = await fetch(`/runs/${encodeURIComponent(offer.parentId)}/evals-pick`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childRunId: offer.winner.id }),
      });
    } catch { response = null; }
    if (!response?.ok) {
      const error = response ? (await response.json().catch(() => ({}))).error : null;
      $('evals-pick-confirm').disabled = false;
      return showToast(error || `Couldn't ship ${offer.winner.label}.`);
    }
    const reply = await response.json().catch(() => ({}));
    evalsPickDialog.close();
    announce(`${offer.winner.label} picked. ${reply.pr ? 'Its PR is open.' : 'Its merge is under way.'}`);
    if (offer.others.length) await cancelOtherCandidates(offer);
    refresh({ force: true });
    return;
  }
  evalsPickDialog.close();
  await cancelOtherCandidates(offer);
};

const linkPrDialog = $('link-pr-dialog');
let linkPrTarget = null;

function isValidPrUrl(url) {
  return /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+\/?$/.test(url);
}

// caps and autofill opt-outs belong on the real fields inside the elements
nativeInput($('cancel-input'), { maxlength: '500', autocomplete: 'off' });
nativeInput($('link-pr-input'), { autocomplete: 'off' });
function setLinkPrError(msg) {
  const el = $('link-pr-error');
  el.textContent = msg || '';
  el.hidden = !msg;
  nativeInput($('link-pr-input'), { 'aria-invalid': msg ? 'true' : 'false' });
}

export function openLinkPr(id) {
  linkPrTarget = id;
  $('link-pr-input').value = '';
  setLinkPrError('');
  $('link-pr-confirm').disabled = false;
  linkPrDialog.show();
  $('link-pr-input').focus();
}
$('link-pr-cancel').onclick = () => linkPrDialog.close();
$('link-pr-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); $('link-pr-confirm').click(); }
});
$('link-pr-confirm').onclick = async () => {
  const id = linkPrTarget;
  if (!id) return;
  const prUrl = $('link-pr-input').value.trim();
  if (!isValidPrUrl(prUrl)) {
    setLinkPrError('Enter a valid GitHub PR URL (https://github.com/org/repo/pull/123).');
    $('link-pr-input').focus();
    return;
  }
  $('link-pr-confirm').disabled = true;
  const result = await patchRunOrError(id, { prUrl });
  if (!result.ok) {
    $('link-pr-confirm').disabled = false;
    setLinkPrError(result.error);
    $('link-pr-input').focus();
    return;
  }
  linkPrDialog.close();
  const run = runs.find(r => r.id === id);
  if (run) { run.meta = run.meta || {}; run.meta.prUrl = prUrl; }
  reflectRunChange(id);
  announce('PR linked');
};

// ---- add project modal ----
// Project home's way in for a machine with no projects yet; Settings keeps its
// own Add repo row for bulk setup.
const addProjectDialog = $('add-project-dialog');
const ADD_PROJECT_HINT = $('add-project-hint').textContent;
// { cloneDir } while gh is signed in to GitHub, else null: the dialog then
// takes folder paths only and never mentions GitHub.
let addProjectGithub = null;
let addProjectPicked = null;
let addProjectAskDir = false;
let addProjectOpening = 0;
const githubRepoName = text => {
  const match = /^(?:(?:https?:\/\/|ssh:\/\/git@)github\.com\/|git@github\.com:)?([a-z\d][a-z\d-]*)\/([\w.][\w.-]*?)(?:\.git)?\/?$/i.exec(text.trim());
  return match ? `${match[1]}/${match[2]}` : '';
};
// The repo the field names: the one picked from the list, or a typed
// owner/name or GitHub URL.
function addProjectRepo() {
  if (!addProjectGithub) return null;
  const text = $('add-project-input').value.trim();
  if (addProjectPicked && addProjectPicked.name === text) return addProjectPicked;
  const name = githubRepoName(text);
  return name ? { name, project: null } : null;
}
function setAddProjectError(msg) {
  const el = $('add-project-error');
  el.textContent = msg || '';
  el.hidden = !msg;
  nativeInput($('add-project-input'), { 'aria-invalid': msg ? 'true' : 'false' });
}
function renderAddProjectClone() {
  const repo = addProjectRepo();
  const cloning = repo && !repo.project;
  const dir = addProjectGithub?.cloneDir;
  const askDir = Boolean(cloning && (addProjectAskDir || !dir));
  $('add-project-clone').hidden = !repo || askDir;
  $('add-project-clone-change').hidden = !cloning;
  $('add-project-dir-row').hidden = !askDir;
  if (repo?.project) $('add-project-clone-text').textContent = `${repo.name} is already on this machine at ${repo.project}.`;
  else if (cloning && !askDir) $('add-project-clone-text').textContent = `Clones into ${dir}/${repo.name.split('/')[1]}.`;
  if (askDir) $('add-project-dir-label').textContent = `Folder to clone ${repo.name} into`;
  $('add-project-confirm').textContent = cloning ? 'Clone and add' : 'Add project';
}
async function searchAddProjectRepos(query) {
  try {
    const res = await fetch('/api/github-repos?q=' + encodeURIComponent(query));
    return res.ok ? (await res.json()).repos || [] : [];
  } catch {
    return [];
  }
}
nativeInput($('add-project-input'), { autocomplete: 'off', spellcheck: 'false' });
nativeInput($('add-project-dir'), { autocomplete: 'off', spellcheck: 'false' });
const addProjectComplete = attachPathComplete($('add-project-input'), {
  after: $('add-project-field'),
  repos: {
    search: query => (addProjectGithub ? searchAddProjectRepos(query) : []),
    pick(repo) {
      addProjectPicked = repo;
      $('add-project-input').value = repo.name;
      setAddProjectError('');
      renderAddProjectClone();
    },
  },
});
attachPathComplete($('add-project-dir'));
$('add-project-input').addEventListener('input', renderAddProjectClone);
// The Mac and Windows apps open the system's folder picker; a browser tab or
// a phone has none, so it keeps the typed path.
const addProjectFolderPicker = () => window.orcWindowsPickFolder || window.webkit?.messageHandlers?.orcPickFolder;
let addProjectPicking = false;
// The app answers with the chosen folder's path, or null when cancelled.
window.orcFolderPicked = path => {
  const waiting = addProjectPicking;
  addProjectPicking = false;
  $('add-project-browse').disabled = false;
  // A late answer after the dialog closed, or a cancel, changes nothing.
  if (!waiting || !addProjectDialog.open || typeof path !== 'string' || !path) return;
  const input = $('add-project-input');
  input.value = path;
  addProjectComplete?.close();
  addProjectPicked = null;
  setAddProjectError('');
  renderAddProjectClone();
  input.focus();
};
$('add-project-browse').onclick = () => {
  const picker = addProjectFolderPicker();
  if (!picker || addProjectPicking) return;
  addProjectPicking = true;
  $('add-project-browse').disabled = true;
  try {
    picker.postMessage({ action: 'pick' });
  } catch {
    addProjectPicking = false;
    $('add-project-browse').disabled = false;
  }
};
$('add-project-clone-change').onclick = () => {
  addProjectAskDir = true;
  $('add-project-dir').value = addProjectGithub?.cloneDir ? `${addProjectGithub.cloneDir}/` : '';
  renderAddProjectClone();
  $('add-project-dir').focus();
};

export function openAddProject(path = '') {
  $('add-project-input').value = path;
  $('add-project-dir').value = '';
  addProjectPicked = null;
  addProjectAskDir = false;
  setAddProjectError('');
  $('add-project-confirm').disabled = false;
  // An answer to a pick from an earlier opening is ignored.
  addProjectPicking = false;
  $('add-project-browse').disabled = false;
  $('add-project-browse').hidden = !addProjectFolderPicker();
  renderAddProjectClone();
  const mine = ++addProjectOpening;
  const showDialog = () => {
    addProjectDialog.show();
    $('add-project-input').focus();
  };
  if (isStyleLoaded('/settings.css')) showDialog();
  else loadStyles(['/settings.css']).then(() => {
    if (mine === addProjectOpening) showDialog();
  });
  fetch('/api/github-repos').then(res => (res.ok ? res.json() : null)).catch(() => null).then(body => {
    if (mine !== addProjectOpening) return;
    addProjectGithub = body?.available ? { cloneDir: body.cloneDir || '' } : null;
    $('add-project-hint').textContent = addProjectGithub
      ? 'Choose the project’s folder, type its name to find it on this machine or its repo on GitHub, or paste the path. Orc starts new conversations there.'
      : ADD_PROJECT_HINT;
    renderAddProjectClone();
    // A name carried in from the palette lists its matches straight away.
    if (path) addProjectComplete?.suggest();
  });
}
window.orcOpenAddProject = openAddProject;
$('add-project-cancel').onclick = () => addProjectDialog.close();
for (const id of ['add-project-input', 'add-project-dir']) {
  $(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); $('add-project-confirm').click(); }
  });
}
$('add-project-confirm').onclick = async () => {
  const path = $('add-project-input').value.trim();
  const repo = addProjectRepo();
  const cloning = repo && !repo.project;
  const askDir = !$('add-project-dir-row').hidden;
  const dir = $('add-project-dir').value.trim();
  if (!path) {
    setAddProjectError('Type a project’s name and pick it from the list, or enter the path of a folder, like ~/Projects/my-repo.');
    $('add-project-input').focus();
    return;
  }
  const windowsPath = window.ORC_INSTANCE?.windows && /^(?:[A-Z]:[\\/]|\\\\(?:wsl\.localhost|wsl\$)\\)/i.test(path);
  if (!repo && !windowsPath && !/^~?\//.test(path)) {
    setAddProjectError(`Pick a folder${addProjectGithub ? ' or repo' : ''} from the list, or enter the path of a folder, like ~/Projects/my-repo.`);
    $('add-project-input').focus();
    return;
  }
  if (cloning && askDir && !dir) {
    setAddProjectError('Enter the folder to clone into, like ~/Projects.');
    $('add-project-dir').focus();
    return;
  }
  $('add-project-confirm').disabled = true;
  if (cloning) $('add-project-confirm').textContent = 'Cloning…';
  setAddProjectError('');
  let body = {};
  try {
    const res = await fetch(cloning ? '/api/project-clone' : '/api/project-add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cloning ? { repo: repo.name, ...(askDir ? { dir } : {}) } : { path: repo?.project || path }),
    });
    body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  } catch (e) {
    $('add-project-confirm').disabled = false;
    // The server could not tell where this machine keeps its projects.
    if (body.code === 'clone-dir-needed') {
      addProjectAskDir = true;
      if (addProjectGithub) addProjectGithub.cloneDir = '';
    }
    renderAddProjectClone();
    setAddProjectError(cloning ? `Couldn’t clone ${repo.name}: ${e.message}` : `Couldn’t add project: ${e.message}`);
    (cloning && !$('add-project-dir-row').hidden ? $('add-project-dir') : $('add-project-input')).focus();
    return;
  }
  addProjectDialog.close();
  // Welcome keeps its place and folds its project step; anywhere else the
  // composer opens on the new project.
  if (location.hash !== '#welcome') ncSwitchProject(body.key);
  // Welcome and a composer prompt held for a project pick up from here.
  document.dispatchEvent(new CustomEvent('orc:project-added', { detail: { key: body.key } }));
  announce(body.cloned ? `Cloned and added ${body.key}` : body.added ? `Added ${body.key}` : `${body.key} is already a project`);
};

// ---- merge queue modal ----
// A print-queue view of the repo's merge queue: every entry read from queue
// authority via the run's own /api/runs/<id>/merge-queue, removed via the
// existing DELETE. An actively merging entry has no Remove — the server
// refuses it, and the refusal text is what shows if it races.
const queueDialog = $('queue-dialog');
let queueDialogRun = null;
const QUEUE_ICON = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const QUEUE_BRANCH_ICON = QUEUE_ICON('<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>');
const QUEUE_MERGE_ICON = QUEUE_ICON('<circle cx="6" cy="5" r="3"/><path d="M6 8v10M18 8a6 6 0 0 1-6 6H6"/><circle cx="6" cy="21" r="2"/><circle cx="18" cy="5" r="3"/>');
// held across removals: the chip leaves the DOM when there is no project, so
// there is nothing left to look up by id
const queueProjectChip = $('queue-project');
function setQueueProject(project) {
  queueProjectChip.textContent = project || '';
  if (project) queueDialog.prepend(queueProjectChip);
  else queueProjectChip.remove();
}

// A queued run's Ship line (a frame drawn by serve.py) asks for this window with Open queue.
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.data?.type !== 'orc-open-merge-queue') return;
  if (typeof event.data.runId === 'string' && event.data.runId) openQueueDialog(event.data.runId);
});

export function openQueueDialog(id) {
  queueDialogRun = id;
  $('queue-error').hidden = true;
  setQueueProject('');
  $('queue-list').innerHTML = '<li class="queue-empty">Loading…</li>';
  queueDialog.open = true;
  renderQueueDialog();
}

async function renderQueueDialog() {
  const id = queueDialogRun;
  if (!id) return;
  let state = null;
  try {
    const res = await fetch(`/api/runs/${encodeURIComponent(id)}/merge-queue`, { cache: 'no-store' });
    if (res.ok) state = await res.json();
  } catch { state = null; }
  if (!queueDialog.open || queueDialogRun !== id) return;   // closed/reopened while fetching
  // one queue is one repo, so the project names the whole view rather than each row
  const project = state && state.project;
  setQueueProject(project);
  // a fail-closed queue (malformed state) answers 200 without entries — say so
  // instead of passing it off as an empty queue
  const unavailable = !state || state.state === 'unavailable';
  const entries = (state && state.entries) || [];
  if (unavailable || !entries.length) {
    $('queue-list').innerHTML = `<li class="queue-empty">${QUEUE_MERGE_ICON}<span>${unavailable
      ? esc((state && state.detail) || 'Queue unavailable.')
      : 'Nothing queued.'}</span></li>`;
    queueDialogPoll();
    return;
  }
  $('queue-list').innerHTML = entries.map(e => {
    const stuck = e.state === 'recovery-blocked';
    // A run that only will conflict needs nothing from anyone, so it keeps the
    // calm panel row; the orange is for a run a conflict actually stopped.
    const willConflict = queueWillConflict(e);
    const conflicted = !willConflict && (Boolean(e.conflictsWithMain) || e.state === 'blocked-conflict');
    const classes = [e.runId === id && 'queue-current',
                     willConflict && 'queue-will-conflict',
                     conflicted && 'queue-conflict',
                     !e.removable && (stuck ? 'queue-stuck' : 'queue-merging')].filter(Boolean);
    const remove = e.removable
      ? `<button type="button" class="queue-remove" data-remove="${esc(e.runId)}"
             aria-label="Remove ${esc(e.title)} from the merge queue">Remove</button>`
      : `<span class="queue-state">${stuck ? '' : '<span class="dot pulse" aria-hidden="true"></span>'}${esc(queueRowLabel(e))}</span>`;
    const fix = willConflict && queueCanResolveNow(e)
      ? `<button type="button" class="queue-fix" data-resolve="${esc(e.runId)}"
             aria-label="Resolve the conflict for ${esc(e.title)} now">Resolve now</button>`
      : '';
    return `
    <li${classes.length ? ` class="${classes.join(' ')}"` : ''}>
      <span class="queue-pos">${e.position}</span>
      <span class="queue-run">
        <a href="#${encodeURIComponent(e.runId)}">${esc(e.title)}</a>
        <span class="queue-branch">${QUEUE_BRANCH_ICON}<span>${esc(e.branch)}</span></span>
        ${queueRowDetail(e)}
      </span>
      ${fix ? `<span class="queue-actions">${fix}${remove}</span>` : remove}
      ${willConflict ? queueConflictStepsHtml(queueConflictSteps(e)) : ''}
    </li>`;
  }).join('');
  queueDialogPoll();
}

// The merge runs in-process with nothing watching it, so "Merging…" alone
// cannot tell a healthy head from a wedged one. The age does: a merge still
// going after several minutes is the signal to read the run's merge-main.log.
// A recovery-blocked head still holds its claim, so it is unremovable too —
// it must not borrow the healthy label and read as merely slow.
function queueRowLabel(e) {
  if (e.state === 'recovery-blocked') return 'Stuck';
  if (e.state !== 'active') return 'Merging…';
  const age = elapsedSince(e.claimedAt);
  return age ? `Merging… ${age}` : 'Merging…';
}

// Only the states that need explanation get a line of their own —
// "Waiting behind 2 queued runs" is already obvious from the position column.
const QUEUE_BAD_STATES = ['recovery-blocked', 'delivery-unavailable',
                          'blocked-conflict', 'waiting-conflict', 'waiting-conflict-resolution',
                          'blocked-active-merge', 'waiting-checkout',
                          'waiting-origin-sync', 'origin-sync-stopped'];
function queueRowDetail(e) {
  if (e.state === 'retry-waiting') {
    return [
      e.detail,
      e.lastFailure ? `Last attempt: ${e.lastFailure}` : '',
      e.mergeBlocker ? `Current blocker: ${e.mergeBlocker}` : '',
    ].filter(Boolean).map(detail =>
      `<span class="queue-detail">${esc(detail)}</span>`).join('');
  }
  const lines = [];
  if (queueWillConflict(e)) {
    lines.push(queueConflictNote(e));   // its steps get a full-width line of their own
    if (e.mergeBlocker) lines.push(`<span class="queue-note-muted">${esc(e.mergeBlocker)}</span>`);
  } else if ((QUEUE_BAD_STATES.includes(e.state) || e.conflictsWithMain) && e.detail) {
    lines.push(`<span class="queue-detail">${esc(e.detail)}</span>`);
  }
  if (Array.isArray(e.regeneratedFiles) && e.regeneratedFiles.length) {
    lines.push(`<span class="queue-regen">Regenerates ${esc(e.regeneratedFiles.slice(0, 3).join(', '))} on merge</span>`);
  }
  return lines.join('');
}

// A queued run that WILL conflict with main is not stuck: Orc resolves the
// conflict when the run reaches the front. Only a run a conflict actually
// stopped (blocked-conflict, waiting-conflict-resolution) keeps the warning.
function queueWillConflict(e) {
  return e.state === 'waiting-conflict' || (e.state === 'blocked-active-merge' && Boolean(e.conflictsWithMain));
}

function queueEarlyState(e) {
  return (e.earlyResolution && e.earlyResolution.state) || '';
}

// Resolve now is offered only when the server says it can start one and none
// is already under way or done.
function queueCanResolveNow(e) {
  return e.canResolveEarly === true && !['preparing', 'ready'].includes(queueEarlyState(e));
}

// Up to three file names, then a count, so a wide conflict stays one line.
function queueConflictFiles(files) {
  const names = Array.isArray(files) ? files.filter(Boolean) : [];
  if (!names.length) return '';
  const shown = names.slice(0, 3).map(f => `<code>${esc(f)}</code>`).join(', ');
  return names.length > 3 ? `${shown} and ${names.length - 3} more` : shown;
}

// Built from the structured fields, never by parsing the server's detail.
function queueConflictNote(e) {
  const target = esc(e.targetBranch || 'main');
  const files = queueConflictFiles(e.conflictFiles);
  const where = files ? ` in ${files}` : '';
  const early = queueEarlyState(e);
  if (early === 'ready') {
    return `<span class="queue-note">Conflict with ${target}${where} is resolved. Orc uses the fix when this run reaches the front.</span>`;
  }
  const note = `<span class="queue-note">Will conflict with ${target}${where}.</span>`;
  if (early !== 'failed') return note;
  const why = e.earlyResolution.detail;
  return `${note}<span class="queue-note-muted">${why ? `Resolve now stopped: ${esc(why)}` : 'Resolve now stopped.'}</span>`;
}

// waitingFor lists the positions ahead that this run waits on; none (or a
// server that predates the field) means no waiting step.
function queueWaitingLabel(e) {
  const ahead = Array.isArray(e.waitingFor) ? e.waitingFor : [];
  if (!ahead.length) return '';
  return ahead.length === 1 ? `Waiting for run ${ahead[0]}` : `Waiting for ${ahead.length} runs`;
}

// The steps between here and merged, first one current: [{label, current}].
function queueConflictSteps(e) {
  const waiting = queueWaitingLabel(e);
  const early = queueEarlyState(e);
  const labels = early === 'preparing' ? ['Resolving now', waiting, 'Merges']
    : early === 'ready' ? [waiting, 'Merges']
    : [waiting, 'Orc resolves the conflict', 'Merges'];
  return labels.filter(Boolean).map((label, i) => ({ label, current: i === 0 }));
}

function queueConflictStepsHtml(steps) {
  return `<span class="queue-steps">${steps.map(step => step.current
    ? `<span class="queue-step is-current" aria-current="step">${esc(step.label)}</span>`
    : `<span class="queue-step">${esc(step.label)}</span>`)
    .join('<span class="queue-step-join" aria-hidden="true"></span>')}</span>`;
}

// Coarse on purpose: this answers "is it stuck?", not "how long exactly".
function elapsedSince(stamp) {
  const started = stamp ? Date.parse(stamp) : NaN;
  if (!Number.isFinite(started)) return '';
  const mins = Math.floor((Date.now() - started) / 60000);
  if (mins < 1) return '';
  return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h${mins % 60}m`;
}

// A queue only changes from the outside — the dispatcher tick, another run
// landing — so the open dialog has to ask again or it lies the moment it
// renders. One timer, cleared on close, never stacked. A re-render replaces
// the whole list, so it waits while focus is inside it rather than yanking a
// keyboard user off the Remove button they were about to press.
let queuePollTimer = null;
function queueDialogPoll() {
  clearTimeout(queuePollTimer);
  if (!queueDialog.open || !queueDialogRun) return;
  queuePollTimer = setTimeout(() => {
    if ($('queue-list').contains(document.activeElement)) return queueDialogPoll();
    renderQueueDialog();
  }, 5000);
}

$('queue-list').onclick = async e => {
  if (e.target.closest('a')) return closeQueueDialog();   // navigating to that run
  const fix = e.target.closest('button[data-resolve]');
  if (fix) return resolveQueueConflictNow(fix);
  const btn = e.target.closest('button[data-remove]');
  if (!btn) return;
  btn.disabled = true;
  $('queue-error').hidden = true;
  let res;
  try {
    res = await fetch(`/runs/${encodeURIComponent(btn.dataset.remove)}/merge-queue`, { method: 'DELETE' });
  } catch { res = null; }
  if (!res || !res.ok) {
    const msg = res ? ((await res.json().catch(() => ({}))).error) : null;
    $('queue-error').textContent = msg || 'Could not remove that run from the queue.';
    $('queue-error').hidden = false;
  } else {
    announce('Removed from the merge queue');
    // The open gate page renders Remove from queue / Merge to main from queue
    // state at request time, so it goes stale the moment this dialog drops an
    // entry. Same refresh the palette's Clear merge queue does — and it runs
    // before the focus restore below, so nothing route() touches steals focus.
    try { await refresh({ force: true }); } catch {}
    reflectRunChange(btn.dataset.remove);
  }
  await renderQueueDialog();
  // the clicked button is gone with the re-render — keep focus inside the dialog
  if (queueDialog.open) focusControl($('queue-close'));
};

// Resolve now starts the run's own session on the conflict while it waits, so
// the merge finds the fix ready instead of resolving it at the front.
async function resolveQueueConflictNow(btn) {
  btn.disabled = true;
  $('queue-error').hidden = true;
  let res;
  try {
    res = await fetch(`/runs/${encodeURIComponent(btn.dataset.resolve)}/merge-queue-resolve`, { method: 'POST' });
  } catch { res = null; }
  if (!res || !res.ok) {
    const msg = res ? ((await res.json().catch(() => ({}))).error) : null;
    $('queue-error').textContent = msg || 'Could not start resolving that conflict.';
    $('queue-error').hidden = false;
  } else {
    announce('Resolving the conflict now');
  }
  await renderQueueDialog();
  // the clicked button is gone with the re-render — keep focus inside the dialog
  if (queueDialog.open) focusControl($('queue-close'));
}

function closeQueueDialog() {
  queueDialogRun = null;
  clearTimeout(queuePollTimer);
  if (queueDialog.open) queueDialog.close();
}
$('queue-close').onclick = closeQueueDialog;
queueDialog.addEventListener('close', () => {
  queueDialogRun = null;
  clearTimeout(queuePollTimer);
});

// Empty a run's repo merge queue in one action — the palette counterpart to the
// queue dialog's per-row Remove. There is no bulk endpoint, so this reuses the
// same per-run DELETE the dialog uses over every removable entry; an actively
// merging (claimed) entry is skipped because the server refuses it anyway.
export async function clearMergeQueue(id) {
  let state = null;
  try {
    const res = await fetch(`/api/runs/${encodeURIComponent(id)}/merge-queue`, { cache: 'no-store' });
    if (res.ok) state = await res.json();
  } catch { state = null; }
  // Distinguish a failed/unavailable read from a genuinely empty queue (same
  // check the queue dialog uses) so we never announce "empty" when we couldn't look.
  if (!state || state.state === 'unavailable') return announce('Could not load the merge queue');
  const removable = (state.entries || []).filter(e => e.removable);
  if (!removable.length) return announce('Merge queue is already empty');
  if (!confirm(`Remove ${removable.length} run${removable.length === 1 ? '' : 's'} from the merge queue?`)) return;
  let failed = 0;
  for (const e of removable) {
    try {
      const res = await fetch(`/runs/${encodeURIComponent(e.runId)}/merge-queue`, { method: 'DELETE' });
      if (!res.ok) failed++;
    } catch { failed++; }
  }
  announce(failed ? `Cleared merge queue; ${failed} could not be removed` : 'Merge queue cleared');
  try { await refresh({ force: true }); } catch {}
  reflectRunChange(id);
}
// With `typed`, the new tab holds that command at its prompt, unrun.
export async function postOpenTerminal(id, typed = '') {
  announce('Opening terminal…');
  let res;
  try {
    res = await fetch(`/runs/${encodeURIComponent(id)}/open-terminal`, typed
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: typed }) }
      : { method: 'POST' });
  } catch { res = null; }
  if (!res || !res.ok) {
    const msg = res ? ((await res.json().catch(() => ({}))).error) : null;
    announce(msg || 'Failed to open terminal.');
    return;
  }
  const data = await res.json();
  document.dispatchEvent(new CustomEvent('orc-open-terminal-tab', { detail: { runId: id, index: data.terminalTab, herdrTab: data.herdrTab, warning: data.warning } }));
  announce(typed ? 'Typed into a new terminal tab. Press Enter there to run it.' : 'Terminal opened.');
}

export async function postProjectScript(id, script) {
  announce(`Running ${script.name}…`);
  let res;
  try {
    res = await fetch(`/runs/${encodeURIComponent(id)}/run-script`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: script.id }),
    });
  } catch { res = null; }
  if (!res || !res.ok) {
    const msg = res ? ((await res.json().catch(() => ({}))).error) : null;
    const error = msg || `Could not run ${script.name}.`;
    announce(error);
    return { ok: false, error };
  }
  const data = await res.json();
  document.dispatchEvent(new CustomEvent('orc-open-terminal-tab', { detail: { runId: id, index: data.terminalTab, herdrTab: data.herdrTab, warning: data.warning, launchTitle: script.name } }));
  announce(`${script.name} started in a new terminal tab.`);
  return { ok: true };
}

// the id that resumes a stopped session — each harness records its own id
export function resumeId(meta) {
  meta = meta || {};
  const harness = String(meta.harness || '').toLowerCase();
  if (!harness && meta.cursorSessionId) return undefined;
  if (harness === 'codex') return meta.codexThreadId;
  if (harness === 'claude') return meta.sessionId;
  if (harness) return undefined;
  return meta.sessionId;
}

export async function patchRun(id, body) {
  try {
    const res = await fetch('/api/runs/' + encodeURIComponent(id), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error();
    return true;
  } catch (_) {
    alert('Failed to update run.');
    return false;
  }
}

// Same PATCH as patchRun, but surfaces the server's error text instead of
// alert()ing — callers with an inline error slot (e.g. the Link PR dialog)
// need the detail to show next to the field, not in a modal.
export async function patchRunOrError(id, body) {
  try {
    const res = await fetch('/api/runs/' + encodeURIComponent(id), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true };
    const detail = await res.json().catch(() => ({}));
    return { ok: false, error: (detail && detail.error) || 'Failed to update run.' };
  } catch (_) {
    return { ok: false, error: 'Failed to update run.' };
  }
}

// Add/remove a typed run-to-run link. Shared by the Cmd-K "Link run…" flow and
// the Control tab's Linked runs section, both of which surface the server's
// error text inline rather than alert()ing (mirrors patchRunOrError).
export async function postLinkAction(id, body) {
  try {
    const res = await fetch(`/runs/${encodeURIComponent(id)}/link`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const detail = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, settled: detail?.settled === true };
    return { ok: false, error: (detail && detail.error) || 'Could not update the link. Try again.' };
  } catch (_) {
    return { ok: false, error: 'Could not update the link. Try again.' };
  }
}
