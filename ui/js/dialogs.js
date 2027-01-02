// orc-ui: Confirm / queue / worktree dialogs raised from the run list and Run Control.

import { ncChooseLaunchProject, ncSwitchProject, refresh, reflectRunChange } from './panel-navigation.js';
import { launchCatalogState, refreshLaunchCatalogs } from './launch-picker.js';
import { checkoutChoice, postLinked } from './linked-launch.js';
import { fetchConfigData } from './config-data.js';
import { launchLaptops, thisComputerPhrase } from './linked-runs.js';
import { isStyleLoaded, loadStyles } from './lazy-css.js';
import { $, EDIT_ICON, isOtherComputerWindow, announce, esc, isReadOnlyRun, nativeInput, presentRun, runById, runs, searchControl, setRuns, showToast, stateText, toast, toastKept } from './core.js';
import { beginCancel, focusControl, renderList, sidebarRunTitle, syncSettledRuns } from './filters.js';
import { forgetBatchRuns } from './sidebar-batches.js';
import { evalsCancelOffer, evalsPickOffer, evalsPickOfferHtml, evalsPickWinnerHtml, makeEvalsSite } from './evals-state.js';
import { playingScene } from './page-scene.js';
import { postGithubCliAction } from './github-cli.js';
import { githubRepoName, projectRepos, repoSize, requestClone, readClone } from './project-repos.js';
import { cancelPick, editProjectLocation, folderPicker, pickFolder, projectRequest } from './project-location.js';
import { ensureGitIdentity } from './git-identity.js';
import { confirmChange } from './confirm-change.js';
import { attachPathComplete } from './path-complete.js';
import { agentWorking, canCancelRun } from './run-presentation.js';

// Bundled and installed plugins import the GitHub mark from this module.
export { GITHUB_MARK_SVG } from './pr-badge.js';

// The heading, list and confirm button all name the same set of runs.
function showRunDialog(action, targets, onConfirm) {
  const key = action.toLowerCase();
  const dialog = $(`${key}-dialog`);
  const confirm = $(`${key}-confirm`);
  const single = targets.length === 1;
  const label = single ? `${action} run` : `${action} ${targets.length} runs`;
  dialog.setAttribute('heading', `${label}?`);
  dialog.querySelector('.dialog-run').hidden = !single;
  const list = $(`${key}-runs`);
  list.hidden = single;
  if (single) {
    const [{ id, meta }] = targets;
    const title = meta?.title || meta?.sourceRef;
    $(`${key}-run-name`).textContent = title && title !== id ? title : '';
    $(`${key}-run-id`).textContent = id;
  } else {
    list.innerHTML = targets.map(run => `<li>${esc(sidebarRunTitle(run))}</li>`).join('');
  }
  confirm.textContent = label;
  confirm.disabled = false;
  confirm.onclick = onConfirm;
  dialog.show();
}

const deleteDialog = $('delete-dialog');
function deleteWarning(targets) {
  if (targets.length > 1) {
    const working = targets.filter(run => agentWorking(run.meta)).length;
    if (!working) return '';
    return working === 1 ? 'One agent is still working. Deleting its run stops it.'
      : `${working} agents are still working. Deleting their runs stops them.`;
  }
  const [run] = targets;
  const { state, unfinished } = presentRun(run);
  if (agentWorking(run.meta)) return 'This run’s agent is still working. Deleting the run stops it.';
  return unfinished && state.key !== 'idle' ? `This run isn’t idle (${stateText(state)}).` : '';
}
export function deleteRun(id) {
  const run = runById(id);
  if (run) deleteRuns([run]);
}
export function deleteRuns(targets) {
  const going = targets.filter(run => !isReadOnlyRun(run.meta));
  if (!going.length) return;
  const staying = targets.filter(run => isReadOnlyRun(run.meta));
  $('delete-kept').hidden = !staying.length;
  $('delete-kept').textContent = staying.length ? `Kept (read-only): ${staying.map(sidebarRunTitle).join(', ')}.` : '';
  const warning = deleteWarning(going);
  $('delete-warning-text').textContent = warning;
  $('delete-warning').hidden = !warning;
  const ids = going.map(run => run.id);
  showRunDialog('Delete', going, () => deleteConfirmed(ids));
}
$('delete-cancel').onclick = () => deleteDialog.close();
async function deleteConfirmed(ids) {
  $('delete-confirm').onclick = null;
  deleteDialog.close();
  const gone = [], kept = [];
  // One refusal never stops the rest.
  for (const id of ids) {
    const res = await fetch('/api/runs/' + encodeURIComponent(id), { method: 'DELETE' }).catch(() => null);
    if (res?.ok) { gone.push(id); continue; }
    const run = runById(id);
    const detail = await res?.json().then(b => b && b.error, () => null);
    kept.push({ title: run ? sidebarRunTitle(run) : id, reason: detail || '' });
  }
  if (kept.length && ids.length === 1) return toast('Could not delete run', { tone: 'error', description: kept[0].reason });
  toastKept('deleted', kept.map(({ title, reason }) => ({ title, reason: reason || 'Orc is not answering' })));
  if (!gone.length) return;
  forgetBatchRuns(gone);
  setRuns(runs.filter(r => !gone.includes(r.id)));
  renderList();
  announce(gone.length === 1 ? `Deleted run ${gone[0]}` : `Deleted ${gone.length} runs`);
  // the trigger no longer exists after renderList — native dialog focus
  // restore lands on <body>; keep keyboard/SR focus in the list instead
  if (!document.activeElement || document.activeElement === document.body) {
    const next = document.querySelector('#list .run-link');
    (next || searchControl()).focus();
  }
  if (gone.includes(decodeURIComponent(location.hash.slice(1).split('/')[0] || ''))) {
    location.hash = '';
    $('empty').hidden = false;
    $('head').hidden = $('tabs').hidden = $('content').hidden = $('version-banner').hidden = true;
  }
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

const cancelDialog = $('cancel-dialog');
const cancelInput = $('cancel-input');
const cancelConfirm = $('cancel-confirm');
function showCancel(targets, submit) {
  cancelInput.value = '';
  $('cancel-dismiss').disabled = false;
  showRunDialog('Cancel', targets, submit);
  cancelInput.focus();
}
$('cancel-dismiss').onclick = () => cancelDialog.close();
cancelInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); cancelConfirm.click(); }
});
// Restore may already have won by the time the interrupt finishes. Read
// the current run state rather than replaying an old cancellation locally.
async function postCancel(id, reason, evals) {
  let res;
  try {
    res = await fetch(`/runs/${encodeURIComponent(id)}/cancel`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, ...evals })
    });
  } catch { res = null; }
  if (!res || !res.ok) {
    const msg = res ? ((await res.json().catch(() => ({}))).error) : null;
    return { error: msg || 'Failed to cancel run.' };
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

// Cancels each target ({ id, title }) in turn. One refusal never stops the rest.
async function cancelEach(targets, reason, cancel = postCancel) {
  const kept = [], notes = [];
  for (const { id, title } of targets) {
    const { error, stopped, note } = await cancel(id, reason);
    if (error) kept.push({ title, reason: error });
    else if (!stopped && note) notes.push(note);
  }
  return { done: targets.length - kept.length, kept, notes };
}
function reportCancelled(cancelled, { done, kept, notes }) {
  toastKept('cancelled', kept);
  if (notes.length) return surfaceStopNotices(cancelled, notes);
  if (done) announce(cancelled);
}

export function openCancelRuns(members) {
  const open = members.filter(run => canCancelRun(run.meta));
  if (!open.length) return;
  const ids = new Set(open.map(run => run.id));
  showCancel(open, async () => {
    cancelConfirm.onclick = null;
    cancelDialog.close();
    // Never add a run or cancel one that finished while the question was open.
    const targets = runs.filter(run => ids.has(run.id) && canCancelRun(run.meta))
      .map(run => ({ id: run.id, title: sidebarRunTitle(run) }));
    const finish = targets.map(({ id }) => beginCancel(id));
    if (!document.activeElement || document.activeElement === document.body) (document.querySelector('#list .run-link') || searchControl()).focus();
    const result = await cancelEach(targets, cancelInput.value.trim());
    if (result.done) await syncSettledRuns();
    finish.forEach(done => done());
    renderList();
    refresh({ force: true });
    reportCancelled(`${result.done} run${result.done === 1 ? '' : 's'} cancelled`, result);
  });
}

// Screens with their own progress feedback keep the dialog until the reply.
// The sidebar instead moves the run out of the way as the request goes out.
export function openCancel(id, { onCancelled, onCancelling, onFailed } = {}) {
  if (!id) return;
  showCancel([runById(id) || { id }], async function submit() {
    if (cancelConfirm.disabled) return;
    cancelConfirm.disabled = true;
    onCancelling?.(id);
    const request = postCancel(id, cancelInput.value.trim());
    let finish;
    if (onCancelled) {
      $('cancel-dismiss').disabled = true;
      cancelConfirm.innerHTML = '<span class="status-spinner" aria-hidden="true"></span>Cancelling…';
    } else {
      cancelDialog.close();
      finish = beginCancel(id);
    }
    const reply = await request;
    const { error, stopped, closed, note } = reply;
    if (finish) {
      if (!error) await syncSettledRuns();
      finish();
      renderList();
    } else if (cancelConfirm.onclick === submit) {
      if (!error) cancelDialog.close();
      else {
        cancelConfirm.textContent = 'Cancel run';
        cancelConfirm.disabled = $('cancel-dismiss').disabled = false;
      }
    }
    if (error) {
      onFailed?.(id);
      return showToast(error);
    }
    refresh({ force: true });
    onCancelled?.(id, reply);
    if (!stopped && note) return surfaceStopNotices('Run cancelled', [note]);
    announce(closed ? 'Run cancelled — agent stopped'
      : stopped ? 'Run cancelled — session interrupted' : 'Run cancelled');
  });
}

// Raised by a Ship bar as soon as its merge is accepted (the merge-queue reply
// in serve.py): merging one eval candidate picks it, so offer to cancel the
// rest. The offer is read from the list as it stands then, and shown once a
// Yeet scene playing over the window has ended.
const evalsPickDialog = $('evals-pick-dialog');
const EVALS_CANCEL_HEADING = 'Cancel the other candidates?';
let evalsPick = null;
// The confirm is red only when it cancels candidates.
async function openEvalsPick(offer, { heading, body, confirm, dismiss }) {
  await loadStyles(['/evals-panel.css']);
  evalsPick = offer;
  $('evals-pick-confirm').classList.toggle('danger', offer.others.length > 0);
  evalsPickDialog.setAttribute('heading', heading);
  $('evals-pick-body').innerHTML = body;
  $('evals-pick-confirm').textContent = confirm;
  $('evals-pick-dismiss').textContent = dismiss;
  $('evals-pick-confirm').disabled = false;
  evalsPickDialog.show();
}
function offerCancelOtherCandidates(offer) {
  const one = offer.others.length === 1;
  openEvalsPick(offer, {
    heading: EVALS_CANCEL_HEADING, body: evalsPickOfferHtml(offer),
    confirm: one ? 'Cancel the other candidate' : `Cancel the other ${offer.others.length} candidates`,
    dismiss: one ? 'Keep it running' : 'Keep them running',
  });
}
window.orcMergeRequested = async runId => {
  await playingScene()?.finished;
  const offer = evalsPickOffer(runId, runs);
  if (offer) offerCancelOtherCandidates({ ...offer, delivery: offer.delivery || 'Its merge is queued.' });
};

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
  const site = event.target.closest('[data-evals-site]');
  if (site) return makeEvalsSite(site.closest('.evals-page').dataset.run, site);
  const parent = event.target.closest('.evals-page')?.dataset.run;
  if (!parent) return;
  if (event.target.closest('[data-evals-cancel-others]')) {
    const offer = evalsCancelOffer(runById(parent), runs);
    if (offer) offerCancelOtherCandidates({ ...offer, fromReport: true });
    return;
  }
  const pick = event.target.closest('[data-evals-pick]');
  if (pick) return offerPickWinner(parent, pick.dataset.evalsPick);
  const judge = event.target.closest('[data-evals-judge]');
  if (!judge || judge.disabled) return;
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

async function cancelOtherCandidates(offer) {
  // A later candidate can join the merge queue while an earlier one stops.
  const targets = offer.others.map(({ id, label }) => ({ id, title: label }));
  const result = await cancelEach(targets, offer.reason, async (id, reason) => {
    let checked = false;
    await refresh({ force: true, onFresh: () => { checked = true; } });
    if (!checked) return { error: 'Could not check the latest run state.' };
    const current = offer.fromReport
      ? evalsCancelOffer(runById(offer.evalsParentId), runs, offer.winner.id)
      : evalsPickOffer(offer.winner.id, runs);
    if (current?.winner.id !== offer.winner.id || current.evalsParentId !== offer.evalsParentId
      || !current.others.some(other => other.id === id)) return { error: 'The candidate list changed.' };
    return postCancel(id, reason, { evalsParentId: offer.evalsParentId, evalsWinnerId: offer.winner.id });
  });
  if (result.done) await syncSettledRuns();
  refresh({ force: true });
  reportCancelled(`${result.done} other candidate${result.done === 1 ? '' : 's'} cancelled`, result);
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
const projectPathExample = () => window.ORC_INSTANCE?.windows ? '/Projects/my-repo' : '~/Projects/my-repo';

// Only Existing project needs GitHub. A signed-out search still finds local folders.
let addProjectGithub = null;
let signingInForClone = false;
let addProjectPicked = null;
let addProjectAskDir = false;
let addProjectOpening = 0;
let linkedClone = null;
// A composer pick preselects a destination, but the user can still change it.
let composerComputer = null;
let addProjectCompletion = null;
// The repo the field names: the one picked from the list, or a typed
// owner/name or GitHub URL.
function addProjectRepo() {
  if (!addProjectGithub && !composerComputer) return null;
  const text = $('add-project-input').value.trim();
  if (addProjectPicked && addProjectPicked.name === text) return addProjectPicked;
  const name = githubRepoName(text);
  return name ? { name, project: null } : null;
}
// Another computer the picked repo goes to: { computer, options, error }, with
// options null until it answers. Null is the computer this window shows.
let cloneTarget = null;
let cloneTargetRevision = 0;
let localCheckout = null;
const cloneComputer = $('clone-computer');
let cloneComputersPainted = '';

// The computers a repo can be cloned to, the shown one first. Empty when there
// is no choice: none linked, or a clone already asked for on this computer.
function cloneComputers() {
  const current = launchLaptops.find(item => item.current);
  if (!current || linkedClone || location.hash === '#welcome') return [];
  const others = launchLaptops.filter(item => !item.current && !item.connect);
  return others.length ? [current, ...others] : [];
}

function paintCloneComputers(repo = addProjectRepo()) {
  const computers = repo ? cloneComputers() : [];
  $('clone-target').hidden = !computers.length;
  if (!computers.length) return computers;
  const chosen = cloneTarget?.computer.id || computers[0].id;
  const html = computers.map(item => {
    const state = item.current ? '' : item.asleep ? 'asleep' : !item.href || launchCatalogState(item.id)?.offline ? 'unavailable' : '';
    const note = [state || (item.thisDevice && 'this device'),
      item.headless && 'headless'].filter(Boolean).join(', ');
    return `<option value="${esc(item.id)}"${item.id === chosen ? ' selected' : ''}${state ? ' disabled' : ''}>${esc(item.name)}${note ? ` (${esc(note)})` : ''}</option>`;
  }).join('');
  if (html !== cloneComputersPainted) cloneComputer.innerHTML = cloneComputersPainted = html;
  return computers;
}

function resetCloneTarget() {
  cloneTargetRevision++;
  cloneTarget = null;
  localCheckout = null;
}

async function chooseCloneComputer(id) {
  const repo = addProjectRepo();
  const computer = cloneComputers().find(item => item.id === id);
  if (!repo || !computer) return;
  if (composerComputer) composerComputer = computer;
  resetCloneTarget();
  const mine = cloneTargetRevision;
  addProjectAskDir = false;
  $('add-project-dir').value = '';
  dirComplete?.close();
  setAddProjectError('');
  clearCloneLog();
  cloneTarget = computer.current ? null : { computer, options: null };
  if (computer.current && composerComputer) localCheckout = { checking: true };
  renderAddProjectClone();
  if (!cloneTarget) {
    if (!composerComputer) return;
    try {
      const { projects, config } = await fetchConfigData({ fresh: true });
      if (mine !== cloneTargetRevision) return;
      const configured = projects.filter(row => Object.hasOwn(config.repos, row.path));
      localCheckout = checkoutChoice(configured, { githubRepo: repo.name });
      if (!localCheckout.matches.length && githubReady && !addProjectGithub) {
        setAddProjectError(`Sign in to GitHub on ${computer.name}, then try again.`);
      }
    } catch {
      if (mine !== cloneTargetRevision) return;
      setAddProjectError(`Couldn’t check projects on ${computer.name}. Choose it again to retry.`);
    }
    renderAddProjectClone();
    return;
  }
  let options = null, error = '';
  try {
    options = await postLinked('clone-options', { target: id, repo: repo.name }, computer.name);
    if (!options.available && !options.project && !options.matches?.length) error = `Sign in to GitHub on ${computer.name}, then choose it again.`;
  } catch (failure) {
    error = failure.message;
  }
  if (mine !== cloneTargetRevision) return;
  Object.assign(cloneTarget, { options: error ? null : options, error });
  renderAddProjectClone();
  setAddProjectError(error);
}

// Where the repo would go on the chosen computer.
function cloneHost(repo) {
  if (!cloneTarget) {
    const existing = localCheckout?.matches?.length;
    return { ready: !localCheckout?.checking && (!repo || !composerComputer || Boolean(existing || addProjectGithub)),
      matches: existing > 1 ? localCheckout.matches : null,
      dir: addProjectGithub?.cloneDir, create: addProjectGithub?.createCloneDir,
      windows: Boolean(window.ORC_INSTANCE?.windows), project: composerComputer ? localCheckout?.project?.path : repo?.project, name: composerComputer?.name || 'this machine' };
  }
  const { computer, options } = cloneTarget;
  return { ready: Boolean(options), dir: options?.cloneDir, create: options?.createCloneDir,
    windows: Boolean(options?.windows), project: options?.project, matches: options?.matches, name: computer.name };
}

function setAddProjectError(msg) {
  const el = $('add-project-error');
  el.textContent = msg || '';
  el.hidden = !msg;
  nativeInput(newMode() ? newName : existingInput, { 'aria-invalid': msg ? 'true' : 'false' });
}
function selectComposerComputer() {
  if (composerComputer && !composerComputer.current && addProjectRepo()) {
    // Never fall back to a local write while a selected peer is disconnected.
    if (!cloneComputers().some(item => item.id === composerComputer.id)) {
      cloneTarget = { computer: composerComputer, options: null, error: true };
      setAddProjectError(`Couldn’t reach ${composerComputer.name}.`);
    } else return chooseCloneComputer(composerComputer.id);
  }
  renderAddProjectClone();
}

// Only an explicit GitHub reference in the local picker can offer sign-in.
// Folder searches stay local until a GitHub account is available.
function needsGithubLogin() {
  return !addProjectGithub && !composerComputer && !linkedClone && !isOtherComputerWindow()
    && Boolean(githubRepoName(existingInput.value));
}

function renderAddProjectClone() {
  if (newMode()) return;
  const repo = addProjectRepo();
  const login = needsGithubLogin();
  const waiting = !cloneTarget && !localCheckout?.matches?.length && addProjectPicked && !addProjectGithub && existingInput.value === addProjectPicked.name;
  const host = cloneHost(repo);
  if (!addProjectDialog.hasAttribute('data-cloning')) {
    confirmProject.disabled = login ? !githubReady || signingInForClone : Boolean(waiting) || !host.ready;
  }
  const cloning = repo && !host.project && !host.matches?.length;
  const { dir, windows } = host;
  const creating = cloning && host.create;
  const askDir = Boolean(cloning && host.ready && !windows && (addProjectAskDir || !dir));
  const computers = paintCloneComputers(repo);
  $('add-project-hint').hidden = Boolean(linkedClone?.confirmOn) || computers.length > 0;
  $('add-project-clone').hidden = !repo || askDir || Boolean(cloneTarget?.error);
  $('add-project-clone-change').hidden = !cloning || !host.ready || windows;
  $('add-project-dir-row').hidden = !askDir;
  const size = cloning && repoSize(repo);
  const sizeInline = size && computers.length && !askDir;
  $('add-project-size').hidden = !size || sizeInline;
  $('add-project-size').textContent = size ? `Estimated repo size ${size}` : '';
  if (!host.ready) $('add-project-clone-text').textContent = `Checking ${host.name}…`;
  else if (host.matches?.length) $('add-project-clone-text').textContent = `${host.name} has ${host.matches.length} copies of ${repo.name}.`;
  else if (repo && host.project) $('add-project-clone-text').textContent = `${repo.name} is already on ${host.name} at ${host.project}.`;
  else if (cloning && !dir && windows) $('add-project-clone-text').textContent = 'Check the Ubuntu drive in Settings → Projects.';
  else if (creating) $('add-project-clone-text').textContent = `Orc will create ${dir} in Ubuntu and clone ${repo.name.split('/')[1]} there.`;
  else if (cloning && !askDir) $('add-project-clone-text').textContent = `Clones into ${dir}/${repo.name.split('/')[1]}.${sizeInline ? ` ${size}.` : ''}`;
  if (askDir) $('add-project-dir-label').textContent = `Folder to clone ${repo.name} into`;
  confirmProject.textContent = (login || waiting) && !githubReady ? 'Checking GitHub…'
    : login ? signingInForClone ? 'Waiting for sign-in…' : 'Sign in to GitHub'
    : host.matches?.length ? 'Choose folder'
    : cloneTarget ? `${host.project ? 'Use' : 'Clone'} ${host.project ? 'on' : 'to'} ${host.name}`
      : host.project && composerComputer ? `Use on ${host.name}`
      : creating ? 'Create folder and clone' : composerComputer && repo ? `Clone to ${host.name}` : linkedClone?.confirmOn ? 'Clone' : cloning || waiting ? 'Clone and add' : 'Add project';
}

const cloneLog = $('clone-log');
const cloneLines = cloneLog.querySelector('pre');
function clearCloneLog() {
  cloneLog.hidden = true;
  cloneLog.open = false;
  cloneLines.textContent = '';
}
function showCloneProgress({ step, percent, received, line }) {
  const value = percent == null ? '' : `${percent}%`;
  const bytes = received ? `${received.replace(/(\.\d*?)0+ /, '$1 ').replace('. ', ' ')} received` : '';
  if ($('clone-step').textContent !== step) $('clone-step').textContent = step;
  $('clone-count').textContent = [value, bytes].filter(Boolean).join(' · ');
  const track = $('clone-track');
  track.hidden = !value;
  if (value) {
    track.setAttribute('aria-valuenow', percent);
    track.style.setProperty('--progress', value);
  }
  if (line) {
    const follow = !cloneLog.open || cloneLines.scrollHeight - cloneLines.scrollTop <= cloneLines.clientHeight + 2;
    cloneLog.hidden = false;
    cloneLines.append(document.createTextNode(line + '\n'));
    if (cloneLines.childNodes.length > 100) cloneLines.firstChild.remove();
    if (follow) cloneLines.scrollTop = cloneLines.scrollHeight;
  }
}
cloneLog.addEventListener('toggle', () => {
  if (cloneLog.open) cloneLines.scrollTop = cloneLines.scrollHeight;
});
function projectDialogHeading() {
  return linkedClone?.confirmOn ? `Clone to ${linkedClone.confirmOn}?` : 'Add project';
}

function setCloning(repo, folder) {
  addProjectDialog.toggleAttribute('data-cloning', !!repo);
  addProjectDialog.setAttribute('heading', repo ? `Cloning ${repo.name}` : projectDialogHeading());
  $('clone-progress').hidden = !repo;
  if (!repo) return;
  clearCloneLog();
  const destination = `${cloneTarget ? `${cloneTarget.computer.name} · ` : ''}${folder.replace(/[\\/]+$/, '')}/${repo.name.split('/')[1]}`;
  $('clone-location').textContent = [destination, $('add-project-size').textContent].filter(Boolean).join(' · ');
  showCloneProgress({ step: 'Connecting to GitHub…' });
}
const mode = $('add-project-mode');
const newName = $('new-project-name');
const existingInput = $('add-project-input');
const confirmProject = $('add-project-confirm');
const wizardBody = $('project-wizard');
const cancelProject = $('add-project-cancel');
const browse = $('add-project-browse');
const noMatches = $('add-project-new');
const useExisting = $('new-project-existing');
const newMode = () => mode.value === 'new';
const plainName = text => /^[^~.\\/:*?"<>|\x00-\x1f][^\\/:*?"<>|\x00-\x1f]*$/u.test(text) && !text.endsWith('.');
let preview = null;
let previewRevision = 0;
let previewTimer;
let writing = false;
let githubReady = false;
let wizard = null;
let wizardDraft = null;

function leaveWizard() {
  if (!wizard) return;
  wizard.stop();
  wizard = null;
  wizardBody.hidden = true;
  addProjectDialog.removeAttribute('data-setup');
  addProjectDialog.setAttribute('heading', projectDialogHeading());
  $('add-project-choice').hidden = $('new-project').hidden = false;
  cancelProject.textContent = 'Cancel';
  confirmProject.textContent = 'Continue';
}

function clearPreview() {
  clearTimeout(previewTimer);
  previewRevision++;
  preview = null;
  useExisting.hidden = true;
}

function previewProject(message = '') {
  clearPreview();
  const revision = previewRevision;
  const name = newName.value.trim();
  const note = $('new-project-preview');
  setAddProjectError(message);
  confirmProject.disabled = true;
  note.textContent = name ? 'Checking folder…' : 'Type a name. Orc will choose a folder for you.';
  previewTimer = setTimeout(async () => {
    try {
      const result = await projectRequest(name ? 'preview' : 'location', { name });
      if (revision !== previewRevision) return;
      const path = document.createElement('code');
      path.textContent = result.path || result.directory;
      const where = window.ORC_INSTANCE?.windows ? ' in Ubuntu' : '';
      if (!name) {
        note.replaceChildren('Type a name. Orc will save your project in ', path, where + '.');
      } else if (result.existing) {
        note.replaceChildren(path, ' already exists. Use that folder or change the name.');
        useExisting.hidden = false;
        useExisting.onclick = () => {
          setExistingPath(result.path);
          switchProjectMode('existing', true);
        };
      } else {
        note.replaceChildren('Orc will create ', path, where + '.', result.missing ? ' Orc will also create the parent folder.' : '');
        preview = { name, path: result.path, suggestedName: result.suggestedName };
        confirmProject.disabled = false;
      }
    } catch (error) {
      if (revision !== previewRevision) return;
      note.textContent = 'Check the name or edit the default location.';
      setAddProjectError(error.message);
    }
  }, name ? 160 : 0);
}

function setExistingPath(path) {
  existingInput.value = path;
  addProjectComplete?.close();
  addProjectPicked = null;
  resetCloneTarget();
  noMatches.hidden = true;
  setAddProjectError('');
  renderAddProjectClone();
}

function switchProjectMode(value, focus = false) {
  clearPreview();
  cancelPick(browse);
  addProjectComplete?.close();
  dirComplete?.close();
  noMatches.hidden = true;
  mode.value = value;
  resetCloneTarget();
  $('existing-project').hidden = newMode();
  $('new-project').hidden = !newMode();
  setAddProjectError('');
  clearCloneLog();
  const query = existingInput.value.trim();
  if (newMode()) {
    linkedClone = null;
    if (plainName(query)) newName.value = query;
    confirmProject.textContent = 'Continue';
    previewProject();
    if (focus) newName.focus();
  } else {
    if (!query || plainName(query)) existingInput.value = newName.value;
    confirmProject.disabled = false;
    selectComposerComputer();
    if (focus) existingInput.focus();
  }
}

async function createProject() {
  const target = preview;
  const current = () => target === preview && newMode() && addProjectDialog.open && target.name === newName.value.trim();
  if (!target || !current() || confirmProject.disabled) return;
  setAddProjectError('');
  if (!wizard) {
    confirmProject.disabled = true;
    try {
      const { projectWizard } = await import('./project-wizard.js');
      if (!current()) return;
      $('add-project-choice').hidden = $('new-project').hidden = true;
      wizardBody.hidden = false;
      cancelProject.textContent = 'Back';
      addProjectDialog.setAttribute('data-setup', '');
      addProjectDialog.setAttribute('heading', `Set up ${target.name}`);
      wizard = projectWizard(target, wizardDraft?.name === target.name ? wizardDraft : null, setAddProjectError);
    } catch (error) {
      if (!current()) return;
      confirmProject.disabled = false;
      setAddProjectError(error.message);
    }
    return;
  }
  if (!wizard.advance()) return;
  const choices = wizard.answer();
  wizardBody.inert = confirmProject.disabled = cancelProject.disabled = true;
  let result;
  try {
    if (!choices.github && (!await ensureGitIdentity({ newProject: true }, current) || !current())) return;
    writing = true;
    addProjectDialog.toggleAttribute('no-close', true);
    confirmProject.textContent = 'Creating…';
    result = await projectRequest('create', { name: target.name, path: target.path, ...choices });
  } catch (error) {
    if (!current()) return;
    if (error.body?.refresh || error.body?.existing) {
      wizardDraft = wizard.draft();
      leaveWizard();
      previewProject(error.message);
      newName.focus();
    } else setAddProjectError(error.message);
  } finally {
    writing = false;
    addProjectDialog.removeAttribute('no-close');
    wizardBody.inert = cancelProject.disabled = false;
    if (current()) wizard?.sync();
  }
  if (result?.key) finishProject(result, addProjectCompletion);
}

nativeInput(newName, { autocomplete: 'off', spellcheck: 'false' });
newName.addEventListener('input', () => previewProject());
mode.addEventListener('change', () => switchProjectMode(mode.value));
noMatches.onclick = () => switchProjectMode('new', true);
$('new-project-edit').innerHTML = EDIT_ICON;
$('new-project-edit').onclick = () => editProjectLocation(() => {
  if (newMode() && addProjectDialog.open) previewProject();
});
addProjectDialog.addEventListener('cancel', event => { if (writing) event.preventDefault(); });
addProjectDialog.addEventListener('close', () => {
  if (addProjectDialog.open) return;
  ++cloneTargetRevision;
  leaveWizard();
  wizardDraft = null;
  clearPreview();
  cancelPick(browse);
});

nativeInput($('add-project-input'), { autocomplete: 'off', spellcheck: 'false' });
nativeInput($('add-project-dir'), { autocomplete: 'off', spellcheck: 'false' });
const addProjectComplete = attachPathComplete($('add-project-input'), {
  after: $('add-project-field'),
  onPath: () => {
    setAddProjectError('');
    renderAddProjectClone();
  },
  repos: {
    search: async query => addProjectGithub ? (await projectRepos(query)).repos : [],
    empty(name) {
      if (githubReady && !newMode() && plainName(name) && !isOtherComputerWindow()) noMatches.hidden = false;
    },
    pick(repo) {
      noMatches.hidden = true;
      addProjectPicked = repo;
      $('add-project-input').value = repo.name;
      resetCloneTarget();
      setAddProjectError('');
      selectComposerComputer();
    },
  },
});
const dirComplete = attachPathComplete($('add-project-dir'), { enabled: () => !cloneTarget });
cloneComputer.addEventListener('change', () => chooseCloneComputer(cloneComputer.value));
for (const type of ['orc:launch-laptops', 'orc:launch-catalogs']) {
  document.addEventListener(type, () => {
    if (!addProjectDialog.open || newMode() || addProjectDialog.hasAttribute('data-cloning')) return;
    renderAddProjectClone();
  });
}
existingInput.addEventListener('input', () => {
  cancelPick(browse);
  noMatches.hidden = true;
  addProjectPicked = null;
  resetCloneTarget();
  setAddProjectError('');
  clearCloneLog();
  selectComposerComputer();
});
browse.onclick = () => pickFolder(browse, path => {
  if (!addProjectDialog.open || newMode()) return;
  setExistingPath(path);
  existingInput.focus();
});
$('add-project-clone-change').onclick = () => {
  addProjectAskDir = true;
  const { dir } = cloneHost(addProjectRepo());
  $('add-project-dir').value = dir ? `${dir}/` : '';
  renderAddProjectClone();
  $('add-project-dir').focus();
};

export function openAddProject(path = '', picked = null, github = null, clone = null, onAdded = null, startNew = false) {
  if (writing) return;
  if (addProjectDialog.hasAttribute('data-cloning')) {
    addProjectDialog.show();
    return;
  }
  leaveWizard();
  wizardDraft = null;
  addProjectCompletion = onAdded;
  composerComputer = clone?.computer || null;
  linkedClone = !composerComputer && clone && githubRepoName(path) === path ? { ...clone, repo: path } : null;
  addProjectGithub = github;
  clearCloneLog();
  $('add-project-input').setAttribute('placeholder', `my-repo or ${projectPathExample()}`);
  $('add-project-input').value = path;
  $('add-project-dir').value = '';
  addProjectPicked = picked;
  addProjectAskDir = false;
  resetCloneTarget();
  if (launchLaptops.length > 1) refreshLaunchCatalogs();
  cancelPick(browse);
  addProjectComplete?.close();
  dirComplete?.close();
  githubReady = false;
  signingInForClone = false;
  browse.hidden = !folderPicker();
  const confirmClone = Boolean(linkedClone?.confirmOn);
  addProjectDialog.setAttribute('heading', projectDialogHeading());
  $('add-project-cancel').textContent = confirmClone ? 'Close' : 'Cancel';
  $('add-project-choice').hidden = confirmClone || isOtherComputerWindow();
  $('add-project-field').hidden = confirmClone;
  $('add-project-label').textContent = confirmClone ? `${path} isn’t on this machine.` : 'Find a folder';
  mode.value = 'existing';
  newName.value = '';
  clearPreview();
  $('new-project').hidden = true;
  $('existing-project').hidden = false;
  noMatches.hidden = true;
  confirmProject.disabled = false;
  setAddProjectError('');
  selectComposerComputer();
  const mine = ++addProjectOpening;
  const showDialog = () => {
    addProjectDialog.show();
    if (confirmClone) $('add-project-cancel').focus();
    else if (startNew && !isOtherComputerWindow()) switchProjectMode('new', true);
    else existingInput.focus();
  };
  const ready = isStyleLoaded('/settings.css') ? Promise.resolve() : loadStyles(['/settings.css']);
  ready.then(() => {
    if (mine === addProjectOpening) showDialog();
  });
  Promise.all([ready, github || projectRepos()]).then(([, body]) => {
    if (mine !== addProjectOpening) return;
    showProjectSources(body);
    if (newMode()) return;
    renderAddProjectClone();
    if (!cloneTarget && addProjectDialog.open && picked && addProjectPicked === picked && !addProjectGithub && existingInput.value === picked.name) {
      setAddProjectError(`Check your connection and sign in to GitHub on ${composerComputer?.name || thisComputerPhrase()}, then reopen the clone option.`);
    } else if (!confirmClone && linkedClone && addProjectGithub && addProjectDialog.open && existingInput.value === linkedClone.repo) {
      if (!$('add-project-dir-row').hidden) $('add-project-dir').focus();
      else if (addProjectGithub.createCloneDir) $('add-project-confirm').focus();
      else $('add-project-confirm').click();
    }
    // A name carried in from the palette lists its matches straight away.
    if (!picked && $('add-project-input').value) addProjectComplete?.suggest();
  });
}

function showProjectSources(body) {
  addProjectGithub = body?.available ? { cloneDir: body.cloneDir || '', createCloneDir: body.createCloneDir } : null;
  githubReady = true;
  const github = addProjectGithub || (!composerComputer && !linkedClone && !isOtherComputerWindow());
  if (!linkedClone?.confirmOn) $('add-project-label').textContent = github ? 'Find a folder or GitHub repo' : 'Find a folder';
  $('add-project-hint').textContent = window.ORC_INSTANCE?.windows
    ? 'Orc copies Windows folders into Ubuntu and keeps the originals.'
    : github ? 'Search by name, or paste a folder path or GitHub link.' : 'Type a name to search or paste a folder path.';
}

async function signInForClone() {
  const opening = addProjectOpening;
  const current = () => opening === addProjectOpening && addProjectDialog.open;
  signingInForClone = true;
  setAddProjectError('');
  renderAddProjectClone();
  try {
    let { github } = await postGithubCliAction('check');
    if (!current() || newMode() || !needsGithubLogin()) return;
    if (!github.installed) throw new Error(`Install the GitHub CLI first: ${github.install?.command || 'https://cli.github.com/'}`);
    if (!github.login && !github.signingIn) ({ github } = await postGithubCliAction('sign-in'));
    while (current() && github.signingIn) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      if (!current()) return;
      ({ github } = await postGithubCliAction('check'));
    }
    if (!current()) return;
    if (!github.login) throw new Error('GitHub sign-in didn’t finish. Try again or choose a local folder.');
    const body = await projectRepos();
    if (!current()) return;
    if (!body.available) throw new Error('Orc could not reach GitHub. Check your connection and try again.');
    showProjectSources(body);
  } catch (error) {
    if (current() && !newMode() && needsGithubLogin()) setAddProjectError(error.message);
  } finally {
    if (current()) {
      signingInForClone = false;
      if (githubRepoName(existingInput.value)) renderAddProjectClone();
    }
  }
}
window.orcOpenAddProject = openAddProject;
export function openNewProject(name = '') {
  openAddProject(plainName(name) ? name : '', null, null, null, null, true);
}
window.orcOpenNewProject = openNewProject;
cancelProject.onclick = () => {
  if (!wizard) return addProjectDialog.close();
  if (wizard.back()) return;
  wizardDraft = wizard.draft();
  leaveWizard();
  previewProject();
  newName.focus();
};
for (const id of ['add-project-input', 'add-project-dir', 'new-project-name']) {
  $(id).addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); confirmProject.click(); }
  });
}
// Orc builds in a copy of the last saved version. Resolves true once someone
// agrees to save a first one, and Git has a name to save it under.
async function agreesToFirstVersion(key) {
  return await confirmChange({
    heading: `Save a first version of ${key.split('/').pop()}?`,
    text: 'Orc builds in a copy, so it needs a saved version to start from. It saves what is in the folder now, using Git. Your files stay as they are, and nothing leaves this computer.',
    ok: 'Save and add', danger: false,
  }) && ensureGitIdentity({ newProject: true }, () => addProjectDialog.open);
}
confirmProject.onclick = async () => {
  if (confirmProject.disabled) return;
  if (newMode()) return createProject();
  if (needsGithubLogin()) return signInForClone();
  const path = $('add-project-input').value.trim();
  const repo = addProjectRepo();
  const target = cloneTarget;
  const host = cloneHost(repo);
  if (!host.ready) return;
  const cloning = repo && !host.project && !host.matches?.length;
  const onAdded = addProjectCompletion;
  if (repo && composerComputer && !composerComputer.current && target?.computer.id !== composerComputer.id) {
    return selectComposerComputer();
  }
  // A Use button authorizes selecting that checkout only. An older peer
  // may give just a path, in which case refresh its catalog without writing.
  if (target && host.project) {
    const project = target.options.checkout;
    if (project?.checkoutKey) return finishRemoteClone({ computer: target.computer, project }, onAdded, repo);
    addProjectDialog.close();
    return ncChooseLaunchProject({ computer: target.computer,
      origin: { name: repo.name.split('/')[1], githubRepo: repo.name }, manual: true });
  }
  if (localCheckout?.project && onAdded) {
    const project = localCheckout.project;
    addProjectDialog.close();
    return onAdded({ key: project.path, project }, repo);
  }
  if (host.matches?.length) return chooseExistingFolder(target, repo, host.matches, onAdded);
  const clone = cloning && linkedClone?.repo === repo.name ? linkedClone : null;
  const askDir = !$('add-project-dir-row').hidden;
  const dir = $('add-project-dir').value.trim();
  const example = projectPathExample();
  if (!path) {
    setAddProjectError(`Type a project’s name and pick it from the list, or enter the path of a folder, like ${example}.`);
    $('add-project-input').focus();
    return;
  }
  const windowsPath = window.ORC_INSTANCE?.windows && /^(?:[A-Z]:[\\/]|\\\\(?:wsl\.localhost|wsl\$)\\)/i.test(path);
  if (!repo && !windowsPath && !/^~?\//.test(path)) {
    setAddProjectError(`Pick a folder${addProjectGithub ? ' or repo' : ''} from the list, or enter the path of a folder, like ${example}.`);
    $('add-project-input').focus();
    return;
  }
  if (cloning && askDir && !dir) {
    setAddProjectError('Enter the folder to clone into, like ~/Projects.');
    $('add-project-dir').focus();
    return;
  }
  $('add-project-confirm').disabled = true;
  if (cloning) setCloning(repo, askDir ? dir : host.dir);
  setAddProjectError('');
  let body = {};
  const post = history => cloning || target
    ? requestClone({ target: target?.computer.id, repo: repo.name, dir: askDir ? dir : undefined }, showCloneProgress)
    : fetch('/api/project-add', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ path: repo?.project || path, history }),
    }).then(res => readClone(res, showCloneProgress));
  try {
    let { status, result } = await post('ask');
    if (result.code === 'no-history') {
      if (!await agreesToFirstVersion(result.key)) {
        confirmProject.disabled = false;
        existingInput.focus();
        return;
      }
      confirmProject.textContent = 'Saving…';
      ({ status, result } = await post('start'));
    }
    body = result;
    if (status >= 400 || !body.key) throw new Error(body.error || `HTTP ${status}`);
  } catch (e) {
    if (cloning) setCloning(null);
    $('add-project-confirm').disabled = false;
    if (body.code === 'choose-checkout' && body.matches?.length) return chooseExistingFolder(target, repo, body.matches, onAdded);
    // The server could not tell where this machine keeps its projects.
    if (body.code === 'clone-dir-needed') {
      addProjectAskDir = true;
      if (target?.options) target.options.cloneDir = '';
      else if (addProjectGithub) addProjectGithub.cloneDir = '';
    }
    renderAddProjectClone();
    setAddProjectError(cloning ? `Couldn’t clone ${repo.name}: ${e.message}` : `Couldn’t add project: ${e.message}`);
    if (!addProjectDialog.open) {
      toast($('add-project-error').textContent, { tone: 'error', actions: [{ label: 'Retry', onClick: () => addProjectDialog.show() }] });
      return;
    }
    const retry = linkedClone?.confirmOn ? confirmProject : existingInput;
    (cloning && !$('add-project-dir-row').hidden ? $('add-project-dir') : retry).focus();
    return;
  }
  if (cloning) setCloning(null);
  if (composerComputer && repo && !addProjectDialog.open) {
    refreshLaunchCatalogs();
    announce(`Added ${repo.name} on ${host.name}.`);
    return;
  }
  if (target) finishRemoteClone({ ...body, computer: target.computer }, onAdded, repo);
  else finishProject(body, onAdded, clone, repo);
};

function chooseExistingFolder(target, repo, matches, onAdded) {
  if (!addProjectDialog.open) return;
  addProjectDialog.close();
  const computer = target?.computer;
  if (onAdded && composerComputer) return onAdded({ computer, matches }, repo);
  const origin = { name: repo.name.split('/')[1], githubRepo: repo.name };
  ncChooseLaunchProject({ computer, origin, manual: true });
}

// Point the composer at a project another computer now has.
export function chooseClonedProject({ computer, project }) {
  const chosen = launchLaptops.find(item => item.id === computer.id) || computer;
  return ncChooseLaunchProject({ computer: chosen, project, key: project.checkoutKey || project.launchKey });
}

function finishRemoteClone(body, onAdded, repo) {
  addProjectDialog.close();
  refreshLaunchCatalogs();
  if (onAdded) onAdded(body, repo);
  else chooseClonedProject(body);
  announce(`${body.cloned ? 'Cloned to' : 'Already on'} ${body.computer.name}: ${body.project.name}`);
}

function finishProject(body, onAdded, clone = null, repo = null) {
  addProjectDialog.close();
  if (onAdded) onAdded(body, repo);
  else if (location.hash !== '#welcome') ncSwitchProject(body.key, clone?.launchKey, { manual: true });
  // Notify Welcome and linked clone listeners after selecting the project.
  document.dispatchEvent(new CustomEvent('orc:project-added', { detail: { key: body.key, linkedClone: !!clone, missingAgent: clone?.missingAgent } }));
  announce(body.cloned ? `Cloned and added ${body.key}` : body.added ? `Added ${body.key}` : `${body.key} is already a project`);
}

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

// The same line's Set up GitHub…. The dialog lives here because the frame that
// asked is redrawn as soon as the project has an origin.
window.addEventListener('message', async event => {
  const { type, runId, offer } = event.data || {};
  if (event.origin !== location.origin || type !== 'orc-github-setup' || typeof runId !== 'string' || !offer) return;
  const bar = event.source;
  const { openGithubSetupDialog } = await import('./github-setup-dialog.js');
  openGithubSetupDialog(document, {
    run: runId, offer,
    opener: { focus: () => bar.document.querySelector('#orc-next orc-split-button[label="More actions"] button:not([slot])')?.focus() },
    changed: () => bar.location.reload(),
  });
});

export function openQueueDialog(id) {
  loadStyles(['/chat-pr-merge.css']);
  queueDialogRun = id;
  $('queue-error').hidden = true;
  setQueueProject('');
  $('queue-list').innerHTML = '<li class="queue-empty is-waiting">Loading…</li>';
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
  // check the queue dialog uses) so we never say "empty" when we couldn't look.
  if (!state || state.state === 'unavailable') return showToast('Could not load the merge queue. Try again.');
  const removable = (state.entries || []).filter(e => e.removable);
  if (!removable.length) return toast(state.entries?.length ? 'Nothing in the merge queue can be removed' : 'The merge queue is already empty');
  if (!confirm(`Remove ${removable.length} run${removable.length === 1 ? '' : 's'} from the merge queue?`)) return;
  let failed = 0;
  for (const e of removable) {
    try {
      const res = await fetch(`/runs/${encodeURIComponent(e.runId)}/merge-queue`, { method: 'DELETE' });
      if (!res.ok) failed++;
    } catch { failed++; }
  }
  if (failed) showToast(`Could not remove ${failed} run${failed === 1 ? '' : 's'} from the merge queue`);
  else toast('Merge queue cleared', { tone: 'success' });
  try { await refresh({ force: true }); } catch {}
  reflectRunChange(id);
}
// Opens a new tab in a run's terminal, or in the one at a project's root. With
// `typed`, it holds that command at its prompt, unrun. Resolves to why it could
// not open, or to nothing.
async function openTerminal({ runId = null, project }, typed) {
  announce('Opening terminal…');
  const body = { ...(runId ? {} : { project }), ...(typed ? { type: typed } : {}) };
  const res = await fetch(runId ? `/runs/${encodeURIComponent(runId)}/open-terminal` : '/open-terminal', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok || !data) return data?.error || 'Could not open the terminal. Try again.';
  // Only a run has a Chat to send what the command prints to.
  document.dispatchEvent(new CustomEvent('orc-open-terminal-tab', { detail: { runId, index: data.terminalTab, herdrTab: data.herdrTab, warning: data.warning, typed: runId ? typed : '', pane: data.pane } }));
  // The terminal speaks a warning itself, and it means the command may not be there.
  if (!data.warning) announce(typed ? 'Typed into a new terminal tab. Press Enter there to run it.' : 'Terminal opened.');
  return '';
}
export async function postOpenTerminal(id, typed = '') {
  const error = await openTerminal({ runId: id }, typed);
  if (error) showToast(error);
}
// Types a command into the terminal of the page on screen: its run's, or
// outside a run the current project's.
export async function typeInPageTerminal(command) {
  const run = runById(decodeURIComponent(location.hash.slice(1).split('/')[0]));
  if (run) return openTerminal({ runId: run.id }, command);
  const project = window.orcCurrentProject?.();
  return project ? openTerminal({ project }, command) : 'Pick a project on the home screen first. The terminal opens there.';
}

/** Runs a project's script in a new terminal tab. The caller shows the `error` it resolves to. */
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
    return { ok: false, error: msg || `Could not run ${script.name}.` };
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
