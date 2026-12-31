import { $, announce } from './core.js';
import { toast } from './toast.js';
import { offerUndo, refusedForGood } from './undo-history.js';
import { SKILL_MD_LIMIT, detectSkillInputKind, skillsByteLength, skillsCountLabel, skillsFileUrl, tidyDoneWord, undoneLine } from './skills-model.js';
import {
  DETAIL_SKELETON,
  DIALOGS_HTML,
  LIST_SKELETON,
  addHintHtml,
  canManage,
  chooseListHtml,
  detailRegions,
  listRegions,
} from './skills-views.js';
import { SKILLS_HASH, skillHash } from './skills-list.js';
import { createWizard, newWizard } from './skills-wizard.js';
import { MERV_POSES, mervSrc } from './skills-wizard-view.js';
import { shortcutKeyLabel } from './shortcuts.js';

const ENTER_MS = 1100;
const PASTE_FLASH_MS = 950;

const state = {
  snapshot: null,
  listError: '',
  filterMode: 'all',
  searchQuery: '',
  // The add bar, the defaults card and the ignored skills open on request.
  addOpen: false,
  defaultsOpen: false,
  showIgnored: false,
  // Sections whose "more" was pressed.
  expanded: new Set(),
  lastToggledSlug: '',
  // The chip menu that is open: which skill, and which step of it.
  menu: { slug: '', step: '' },
  quickInput: '',
  quickScope: 'global',
  detailSlug: '',
  detail: null,
  detailError: '',
  mdEditing: false,
  mdDraft: null,
  sourceUrlDraft: null,
  openCompanionPath: '',
  openCompanionFile: null,
  companionLoading: '',
  busyKey: '',
  // Skills whose removal is on its way to the server: their bins are off.
  removing: new Set(),
  sectionStatus: {},
  wizard: newWizard(),
};

let active = false;
let started = false;
let viewHash = '';
let wired = false;
// The screen, made once and drawn into the Skills tab of Settings each time
// it shows there.
let section = null;
let listReq = 0;
let detailReq = 0;
let autoCheckTriggered = false;
let pendingFocusAdd = false;
let mdBaseDigest = null;
let chooseState = null; // { source, scope, projects, availableSkills, selected: Set }
let keepFocus = '';
let enterTimer = 0;
let entered = false;
let paintedMode = '';
const painted = new Map();
let listScrollBeforeSkill = 0;

function resetDetailState() {
  state.detail = null;
  state.detailError = '';
  state.mdEditing = false;
  state.mdDraft = null;
  mdBaseDigest = null;
  state.sourceUrlDraft = null;
  state.openCompanionPath = '';
  state.openCompanionFile = null;
  state.companionLoading = '';
  for (const key of Object.keys(state.sectionStatus)) {
    if (key !== 'list') delete state.sectionStatus[key];
  }
}

// Posts that can change which skills the chat's `/` menu offers.
const SKILL_WRITE = /^\/api\/skills-manager\/(?:install|create|sync-all|undo|skills\/.+)$/;

async function api(url, body) {
  let response = null;
  try {
    response = await fetch(url, body === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
  } catch {}
  const data = response ? await response.json().catch(() => ({})) : {};
  if (response?.ok && body !== undefined && SKILL_WRITE.test(url)) window.dispatchEvent(new Event('orc-skills-changed'));
  return {
    ok: Boolean(response?.ok),
    status: response?.status || 0,
    data: data && typeof data === 'object' ? data : {},
  };
}

function setStatus(section, text, tone = '') {
  state.sectionStatus[section] = { text, tone };
}

// The pressed button shows that work is running, so the step itself is only
// spoken; the last result goes so it cannot read as this one's.
function startBusy(key, section, working) {
  state.busyKey = key;
  if (working) {
    setStatus(section, '');
    announce(working);
  }
  render();
}

function setDialogStatus(id, text, tone = '') {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = `skills-status${tone ? ` is-${tone}` : ''}`;
}

function takeSnapshot(data) {
  if (data.revision < state.snapshot?.revision) return;
  state.snapshot = data;
  // Once the caller has painted, since this can change what Merv asks next.
  queueMicrotask(() => wizard.resume());
}

async function loadSnapshot({ quietDueCheck = true } = {}) {
  const gen = ++listReq;
  const res = await api('/api/skills-manager');
  if (gen !== listReq) return;
  if (res.ok && Array.isArray(res.data.skills)) {
    takeSnapshot(res.data);
    state.listError = '';
    const snap = state.snapshot;
    if (
      quietDueCheck &&
      !autoCheckTriggered &&
      snap.allowNetwork &&
      snap.canManage &&
      snap.updateCheckDue &&
      snap.skills.some(item => item.source?.canCheckUpdates)
    ) {
      autoCheckTriggered = true;
      runBackgroundDueCheck();
    }
  } else {
    state.listError = res.data.error || 'Could not load your skills. Try again.';
  }
  if (active && !state.detailSlug) render();
}

async function runBackgroundDueCheck() {
  const res = await api('/api/skills-manager/check-updates', {});
  if (res.ok && Array.isArray(res.data.skills)) {
    takeSnapshot(res.data);
    if (active && !state.detailSlug) render();
  }
}

function sourceInputOf(detail) {
  const source = detail?.skill?.source;
  return source?.input || source?.gitUrl || source?.rawUrl || '';
}

async function loadDetail(slug) {
  const gen = ++detailReq;
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}`);
  if (gen !== detailReq || slug !== state.detailSlug) return;
  if (!res.ok || !res.data.skill) {
    state.detailError = res.data.error || (res.status === 404 ? 'That skill does not exist.' : 'Could not load this skill.');
    if (res.status === 404) state.detail = null;
  } else {
    state.detailError = '';
    state.detail = res.data;
    if (state.sourceUrlDraft === null) state.sourceUrlDraft = sourceInputOf(state.detail);
  }
  if (active && state.detailSlug === slug) render();
}

function render() {
  const view = $('skills-view');
  if (!view || !active) return;
  let body = $('skills-body');
  if (!body) {
    view.innerHTML = `<div id="skills-body" class="skills-wrap"></div>${DIALOGS_HTML}`;
    body = $('skills-body');
    paintedMode = '';
  }
  const mode = state.detailSlug ? 'detail' : 'list';
  // A redraw keeps the screen where it was. WebKit, which Orc.app runs on,
  // moved Settings' scroller when a table was replaced (a bin press, Sync,
  // Undo). Moving between the list and a skill's page
  // sets its own place in showSkills.
  const keptScroll = paintedMode === mode ? scroller().scrollTop : null;
  if (paintedMode !== mode) {
    body.innerHTML = mode === 'detail' ? DETAIL_SKELETON : LIST_SKELETON;
    paintedMode = mode;
    painted.clear();
  }

  // The rows rise once per visit, when there is something to show, not when
  // the empty frame first paints.
  const ready = mode === 'detail' ? Boolean(state.detail?.skill) : Boolean(state.snapshot);
  if (ready && !entered) {
    entered = true;
    body.classList.add('skills-entering');
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => body.classList.remove('skills-entering'), ENTER_MS);
  }

  const focused = document.activeElement && view.contains(document.activeElement) ? document.activeElement : null;
  const focusId = focused?.id || '';
  const waitingForAddField = focusId === 'skills-add-open' && state.addOpen && !$('skills-quickadd-input');
  const selection = focused && typeof focused.selectionStart === 'number'
    ? [focused.selectionStart, focused.selectionEnd]
    : null;
  const textScroll = focused?.tagName === 'TEXTAREA' ? focused.scrollTop : 0;

  for (const region of mode === 'detail' ? detailRegions(state) : listRegions(state)) {
    const key = region.key ?? region.html;
    if (painted.get(region.id) === key) continue;
    painted.set(region.id, key);
    const el = $(region.id);
    if (el) el.innerHTML = region.html;
  }
  if (keptScroll !== null && scroller().scrollTop !== keptScroll) scroller().scrollTop = keptScroll;
  syncFields();

  // A control that a repaint replaced gets its focus back; one a busy action
  // disabled gets it back once the action ends.
  if (waitingForAddField && $('skills-quickadd-input')) keepFocus = 'skills-quickadd-input';
  else if (focusId && !focused.isConnected) keepFocus = focusId;
  if (keepFocus && !view.querySelector('dialog[open]')) {
    const el = $(keepFocus);
    if (el && view.contains(el) && !el.hasAttribute('disabled')) {
      keepFocus = '';
      el.focus({ preventScroll: true });
      if (selection && typeof el.setSelectionRange === 'function') {
        try { el.setSelectionRange(...selection); } catch {}
      }
      if (textScroll) el.scrollTop = textScroll;
    } else if (!state.busyKey) {
      keepFocus = '';
    }
  }

}

// A field's text is left out of its region's key, so set it here whenever the
// screen changed it rather than the user.
function syncFields() {
  const fields = [
    ['skills-quickadd-input', state.quickInput],
    ['skills-search-input', state.searchQuery],
    ['skills-source-url', state.sourceUrlDraft ?? ''],
  ];
  for (const [id, value] of fields) {
    const el = $(id);
    if (el && el.value !== value) el.value = value;
  }
}

function openChooseDialog(data, scope, projects) {
  const dialog = $('skills-choose-dialog');
  if (!dialog) return;
  const available = data.availableSkills || [];
  chooseState = {
    source: data.source,
    scope,
    projects,
    availableSkills: available,
    selected: new Set(available.map(item => item.subdir || item.slug)),
  };
  renderChooseList();
  setDialogStatus('skills-choose-status', '');
  if (!dialog.open) dialog.showModal();
}

function renderChooseList() {
  const list = $('skills-choose-list');
  const confirmBtn = $('skills-choose-confirm');
  if (!list || !chooseState) return;
  list.innerHTML = chooseListHtml(chooseState);
  if (confirmBtn) {
    const n = chooseState.selected.size;
    confirmBtn.disabled = n === 0;
    confirmBtn.textContent = n ? `Install ${n} skill${n === 1 ? '' : 's'}` : 'Select at least one';
  }
}

function openNewSkillDialog() {
  const dialog = $('skills-new-dialog');
  if (!dialog) return;
  dialog.querySelector('form')?.reset();
  setDialogStatus('skills-new-status', '');
  if (!dialog.open) dialog.showModal();
  $('skills-new-name')?.focus();
}

function skillName(slug) {
  const skill = state.detail?.skill?.slug === slug
    ? state.detail.skill
    : (state.snapshot?.skills || []).find(s => s.slug === slug);
  return skill?.name || slug;
}

function parseQuickScopeValue(val) {
  if (typeof val === 'string' && val.startsWith('project:')) {
    return { scope: 'project', projects: [val.slice('project:'.length)] };
  }
  return { scope: 'global', projects: undefined };
}

function fail(section, message) {
  setStatus(section, message, 'error');
  announce(message);
  render();
}

function succeed(section, message) {
  setStatus(section, message, 'ok');
  announce(message);
}

async function submitQuickInstall(sourceOverride, selectedSubdirs) {
  const raw = String(sourceOverride ?? state.quickInput ?? '').trim();
  if (!raw) {
    setStatus('install', 'Paste a GitHub link, skills.sh URL, owner/repo shorthand, or local folder path.', 'error');
    render();
    $('skills-quickadd-input')?.focus();
    return;
  }
  const { scope, projects } = parseQuickScopeValue(state.quickScope);
  startBusy('install', 'install', 'Fetching and syncing skill…');

  const res = await api('/api/skills-manager/install', {
    source: raw,
    scope,
    ...(projects ? { projects } : {}),
    ...(selectedSubdirs ? { selectedSubdirs } : {}),
  });
  state.busyKey = '';

  if (!res.ok) {
    fail('install', res.data.error || 'Could not install from that link.');
    return;
  }
  if (res.data.status === 'choose_skills') {
    setStatus('install', '');
    render();
    openChooseDialog(res.data, scope, projects);
    return;
  }

  takeSnapshot(res.data);
  const slugs = res.data.installedSlugs || [];
  state.quickInput = '';
  succeed('install', `Installed and synced ${slugs.join(', ') || 'skill'}.`);
  render();
}

async function confirmChooseInstall() {
  if (!chooseState || !chooseState.selected.size) return;
  const btn = $('skills-choose-confirm');
  if (btn) btn.disabled = true;
  setDialogStatus('skills-choose-status', 'Installing selected skills…');

  const res = await api('/api/skills-manager/install', {
    source: chooseState.source,
    scope: chooseState.scope,
    ...(chooseState.projects ? { projects: chooseState.projects } : {}),
    selectedSubdirs: [...chooseState.selected],
  });

  if (btn) btn.disabled = false;
  if (!res.ok) {
    const msg = res.data.error || 'Could not install selected skills.';
    setDialogStatus('skills-choose-status', msg, 'error');
    announce(msg);
    return;
  }

  $('skills-choose-dialog')?.close();
  chooseState = null;
  takeSnapshot(res.data);
  state.quickInput = '';
  const slugs = res.data.installedSlugs || [];
  succeed('install', `Installed and synced ${slugs.length} skill${slugs.length === 1 ? '' : 's'}: ${slugs.join(', ')}.`);
  render();
}

async function submitNewSkill(form) {
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  const description = String(fd.get('description') || '').trim();
  const body = String(fd.get('body') || '').trim();
  const btn = $('skills-new-submit');
  if (!name) {
    setDialogStatus('skills-new-status', 'Name the skill first.', 'error');
    $('skills-new-name')?.focus();
    return;
  }
  if (btn) btn.disabled = true;
  setDialogStatus('skills-new-status', 'Creating…');

  const res = await api('/api/skills-manager/create', { name, description, body });
  if (btn) btn.disabled = false;
  if (!res.ok) {
    const msg = res.data.error || 'Could not create the skill.';
    setDialogStatus('skills-new-status', msg, 'error');
    announce(msg);
    return;
  }

  $('skills-new-dialog')?.close();
  takeSnapshot(res.data);
  const slug = res.data.installedSlugs?.[0];
  announce(`Created ${slug || name}.`);
  if (slug) location.hash = skillHash(slug);
  else render();
}

// A change to the skills comes back with an undo token; the toast that follows
// offers it. A token works once, so there is no redo.
function offerSkillUndo(message, token, back, undo) {
  if (token) offerUndo({ key: `skills:${token}`, title: message, back, stands: () => true, undo: () => undo(token) });
  else toast(message, { tone: 'info' });
  announce(`${message}.${token ? ' Undo is in the notification.' : ''}`);
}
// What came back depends on what you changed since, so the undo says it itself.
const offerTidyUndo = (message, token) => offerSkillUndo(message, token, '', undoTidy);

// Merv's card holds his questions, his result and its Undo. When he gets
// there while you are on another screen, a toast brings them to you.
function wizardNews(message, { undo = null, asks = false, tone = 'info', always = false } = {}) {
  announce(message);
  if (active && !state.detailSlug && !always) return;
  const actions = [];
  if (undo) actions.push({ label: 'Undo', onClick: undo });
  if (asks) actions.push({ label: 'Answer', onClick: () => { location.hash = SKILLS_HASH; } });
  toast(tone === 'error' ? message : `Merv: ${message}`, { tone, actions });
}

// Merv has something new to say: he hops, and focus moves to his words
// unless you have gone on to another control.
function focusWizard() {
  const card = document.querySelector('#skills-r-wizard .skills-wizard');
  if (!card) return;
  card.classList.add('is-arriving');
  const at = document.activeElement;
  if (!at || at === document.body || card.contains(at)) {
    keepFocus = '';
    $('skills-wizard-lead')?.focus({ preventScroll: true });
  }
}

const wizard = createWizard({
  state, api, takeSnapshot, render, announce, notify: wizardNews, focusLead: focusWizard,
});

function startWizard() {
  // His other poses, so none of them pops in late.
  for (const pose of MERV_POSES) new Image().src = mervSrc(pose);
  return wizard.start();
}

async function runTidy(slug, kind) {
  if (state.busyKey) return;
  startBusy(`tidy:${slug}`, 'list', '');
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/tidy`, kind ? { kind } : {});
  state.busyKey = '';
  if (!res.ok) {
    fail('list', res.data.error || `Could not fix ${skillName(slug)}.`);
    return;
  }
  takeSnapshot(res.data);
  setStatus('list', '');
  render();
  offerTidyUndo(`${tidyDoneWord(res.data.undo?.kind || kind)} ${skillName(slug)}`, res.data.undo?.token);
}

async function undoTidy(token) {
  const res = await api('/api/skills-manager/undo', { token });
  if (!res.ok) {
    const msg = res.data.error || 'Could not undo that.';
    toast(msg, { tone: 'error' });
    announce(msg);
    return refusedForGood(res.status) ? 'gone' : false;
  }
  takeSnapshot(res.data);
  toast(undoneLine(res.data.undoReport?.kept), { tone: 'info' });
  announce(undoneLine(res.data.undoReport?.kept));
  if (active && state.detailSlug) await loadDetail(state.detailSlug);
  else if (active) render();
  return true;
}

async function setIgnored(slug, ignored) {
  if (state.busyKey) return;
  startBusy(`ignore:${slug}`, 'list', '');
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/ignore`, { ignored });
  state.busyKey = '';
  if (!res.ok) {
    fail('list', res.data.error || `Could not change ${skillName(slug)}.`);
    return;
  }
  takeSnapshot(res.data);
  if (!res.data.summary?.ignored) state.showIgnored = false;
  render();
  announce(ignored ? `Ignoring ${skillName(slug)} until it changes.` : `${skillName(slug)} is back on the list.`);
}

// A harness chip moves between cared about and hidden. Hiding links nothing
// and unlinks nothing: Orc only stops looking there.
async function toggleCare(targetId) {
  if (state.busyKey || !state.snapshot) return;
  const targets = state.snapshot.targets || [];
  const cared = new Set(targets.filter(t => t.cared ?? t.defaultEnabled ?? true).map(t => t.id));
  if (cared.has(targetId)) cared.delete(targetId);
  else cared.add(targetId);
  startBusy('care', 'list', '');
  const res = await api('/api/skills-manager/settings', { caredTargets: targets.map(t => t.id).filter(id => cared.has(id)) });
  state.busyKey = '';
  if (!res.ok) {
    fail('list', res.data.error || 'Could not change your harnesses.');
    return;
  }
  takeSnapshot(res.data);
  render();
  const name = targets.find(t => t.id === targetId)?.shortLabel || targetId;
  announce(cared.has(targetId) ? `Showing ${name}.` : `Hid ${name}.`);
  focusCare(targetId);
}

function focusCare(targetId) {
  [...document.querySelectorAll('#skills-view [data-act="care"]')].find(el => el.dataset.target === targetId)?.focus({ preventScroll: true });
}

// The chip menu's choices, as /configure bodies.
function moveBody(skill, to) {
  if (to === 'global') return { scope: 'global', targetMode: 'global', projects: [] };
  if (to.startsWith('project:')) return { scope: 'project', projects: [to.slice('project:'.length)] };
  if (to.startsWith('add:')) {
    const projects = (skill.projects || []).map(p => p.projectId);
    return { scope: 'global', projects: [...projects, to.slice('add:'.length)] };
  }
  return null;
}

async function moveSkill(slug, to) {
  const skill = (state.snapshot?.skills || []).find(s => s.slug === slug);
  const body = skill && moveBody(skill, to);
  closeMenu();
  if (!body || state.busyKey) return;
  startBusy(`move:${slug}`, 'list', '');
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/configure`, body);
  state.busyKey = '';
  if (!res.ok) {
    fail('list', res.data.error || `Could not move ${skillName(slug)}.`);
    return;
  }
  const where = to === 'global'
    ? 'global'
    : (state.snapshot.projects || []).find(p => p.id === to.replace(/^(?:project|add):/, ''))?.name || 'the project';
  announce(to.startsWith('add:') ? `${skillName(slug)} is global and in ${where}.` : `Moved ${skillName(slug)} to ${where}.`);
  await loadSnapshot();
  $(`skills-where-${slug}`)?.focus({ preventScroll: true });
}

function openMenu(slug, step = '') {
  state.menu = { slug, step };
  render();
  const menu = document.querySelector('#skills-view .skills-menu');
  menu?.scrollIntoView({ block: 'nearest' });
  menu?.querySelector('.skills-menu-item')?.focus({ preventScroll: true });
}

function closeMenu({ focusChip = false } = {}) {
  const slug = state.menu.slug;
  if (!slug) return;
  state.menu = { slug: '', step: '' };
  render();
  if (focusChip) $(`skills-where-${slug}`)?.focus({ preventScroll: true });
}

async function runCheckUpdates(slug = undefined) {
  if (state.busyKey) return;
  const section = slug ? 'source' : 'list';
  startBusy('check-updates', section, 'Checking upstream sources for updates…');
  const res = await api('/api/skills-manager/check-updates', slug ? { slug } : {});
  state.busyKey = '';
  if (!res.ok) {
    fail(section, res.data.error || 'Could not check updates.');
    return;
  }
  takeSnapshot(res.data);
  const ready = state.snapshot.summary?.updatesAvailable || 0;
  succeed(section, ready
    ? `Found ${ready} update${ready === 1 ? '' : 's'} ready to install.`
    : 'All checked skills are up to date.');
  if (slug && state.detailSlug === slug) await loadDetail(slug);
  else render();
}

async function runDetailPreferSync(preferredSource) {
  if (state.busyKey || !state.detailSlug) return;
  const slug = state.detailSlug;
  startBusy('resolve', 'detail', 'Syncing across harnesses…');
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/sync`, { preferredSource });
  state.busyKey = '';
  if (!res.ok) {
    fail('detail', res.data.error || 'Could not sync this skill.');
    return;
  }
  takeSnapshot(res.data);
  setStatus('detail', 'Canonical copy updated and synced across all configured harnesses.', 'ok');
  announce('Synced across all configured harnesses.');
  await loadDetail(slug);
}

// Keep one diverged copy, where it is or everywhere; the toast offers one Undo.
async function runKeepCopy(digest, everywhere) {
  if (state.busyKey || !state.detailSlug || !digest) return;
  const slug = state.detailSlug;
  startBusy(`keep:${digest}:${everywhere ? 'all' : 'here'}`, 'detail', 'Keeping that copy…');
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/keep`, { digest, everywhere, revision: state.detail?.revision });
  state.busyKey = '';
  if (!res.ok) {
    fail('detail', res.data.error || 'Could not keep that copy.');
    return;
  }
  takeSnapshot(res.data);
  setStatus('detail', '');
  await loadDetail(slug);
  offerTidyUndo(`${everywhere ? 'Using one copy of' : 'Kept one copy of'} ${skillName(slug)}`, res.data.undo?.token);
}

async function runDetailUpdate() {
  if (state.busyKey || !state.detailSlug) return;
  const slug = state.detailSlug;
  startBusy('detail-update', 'detail', 'Updating from upstream…');
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/update`, {});
  state.busyKey = '';
  if (!res.ok) {
    fail('detail', res.data.error || 'Could not update this skill.');
    return;
  }
  takeSnapshot(res.data);
  setStatus('detail', 'Updated to the latest upstream version.', 'ok');
  announce('Updated skill.');
  await loadDetail(slug);
}

async function saveDetail({ busy, path, body, section, working, failed, done }) {
  if (state.busyKey || !state.detailSlug) return false;
  const slug = state.detailSlug;
  startBusy(busy, section, working);
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/${path}`, body);
  state.busyKey = '';
  if (slug !== state.detailSlug) return false;
  if (!res.ok) {
    fail(section, res.data.error || failed);
    return false;
  }
  state.detail = res.data;
  done();
  render();
  loadSnapshot({ quietDueCheck: false });
  return true;
}

async function setSkillEnabled(slug, enabled) {
  if (state.busyKey || !slug || !canManage(state)) return;
  const section = state.detailSlug ? 'configure' : 'list';
  const name = skillName(slug);
  if (section === 'list') state.lastToggledSlug = slug;
  startBusy('configure', section, enabled ? `Resuming ${name}…` : `Pausing ${name}…`);
  const revision = (state.detailSlug ? state.detail : state.snapshot)?.revision;
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/configure`, { enabled, revision });
  if (res.ok && res.data.skill) {
    if (state.detailSlug === slug) {
      detailReq++;
      state.detail = res.data;
    }
    if (state.snapshot) {
      takeSnapshot({
        ...state.snapshot,
        revision: res.data.revision,
        skills: state.snapshot.skills.map(skill => skill.slug === slug ? res.data.skill : skill),
      });
    }
    const message = enabled ? `Resumed ${name}.` : `Paused ${name}.`;
    if (section === 'list') announce(message);
    else if (state.detailSlug === slug) succeed(section, message);
  } else {
    fail(section, res.data.error || `Could not ${enabled ? 'resume' : 'pause'} ${name}.`);
    if (state.detailSlug === slug) await loadDetail(slug);
  }
  await loadSnapshot({ quietDueCheck: false });
  state.busyKey = '';
  render();
}

function configureCurrentSkill(patch, savedMsg = 'Updated skill sync settings.') {
  return saveDetail({
    busy: 'configure',
    path: 'configure',
    body: patch,
    section: 'configure',
    failed: 'Could not update skill configuration.',
    done: () => succeed('configure', savedMsg),
  });
}

function saveMarkdown() {
  if (state.mdDraft === null) return;
  if (skillsByteLength(state.mdDraft) > SKILL_MD_LIMIT) {
    setStatus('markdown', 'SKILL.md exceeds 256 KB.', 'error');
    render();
    return;
  }
  saveDetail({
    busy: 'markdown',
    path: 'markdown',
    body: { text: state.mdDraft, baseDigest: mdBaseDigest },
    section: 'markdown',
    working: 'Saving SKILL.md…',
    failed: 'Could not save SKILL.md.',
    done: () => {
      state.mdDraft = null;
      mdBaseDigest = null;
      state.mdEditing = false;
      setStatus('markdown', 'Saved SKILL.md and updated every linked harness.', 'ok');
      announce('Saved SKILL.md.');
    },
  });
}

function saveSourceUrl(form) {
  const url = String(new FormData(form).get('sourceUrl') || '').trim();
  saveDetail({
    busy: 'source',
    path: 'configure',
    body: { sourceUrl: url },
    section: 'source',
    working: 'Saving upstream source…',
    failed: 'Could not save source link.',
    done: () => {
      state.sourceUrlDraft = sourceInputOf(state.detail);
      setStatus('source', url ? 'Saved upstream source.' : 'Cleared upstream source.', 'ok');
      announce('Saved upstream source.');
    },
  });
}

async function toggleCompanionFile(path) {
  if (state.openCompanionPath === path) {
    state.openCompanionPath = '';
    state.openCompanionFile = null;
    render();
    return;
  }
  const slug = state.detailSlug;
  state.companionLoading = path;
  render();
  const res = await api(skillsFileUrl(slug, path));
  if (slug !== state.detailSlug || state.companionLoading !== path) return;
  state.companionLoading = '';
  if (!res.ok || !res.data.file) {
    setStatus('detail', res.data.error || `Could not read ${path}.`, 'error');
    render();
    return;
  }
  state.openCompanionPath = path;
  state.openCompanionFile = res.data.file;
  render();
}

// The bin a removal should leave focus on: the next row's, else the one
// before, so the keyboard can carry on down the table.
// Remove sits on a skill's own page. One press removes it from every harness
// and project; no dialog asks first. The toast that follows puts it all back, and the server keeps the
// files in the trash folder after the toast has gone.
async function removeSkill(slug) {
  if (!slug || state.removing.has(slug)) return;
  const name = skillName(slug);
  const fromPage = state.detailSlug === slug;
  if (fromPage && state.mdDraft !== null && !discardDraft()) return;
  state.removing.add(slug);
  render();
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/delete`, { confirm: true });
  state.removing.delete(slug);
  if (!res.ok) {
    const msg = res.data.error || `Could not remove ${name}.`;
    toast(msg, { tone: 'error' });
    announce(msg);
    render();
    return;
  }
  takeSnapshot(res.data);
  const token = res.data.removal?.token;
  offerSkillUndo(`Removed ${name}`, token, `Put back ${name}`, () => undoRemove(slug, name, token));
  if (fromPage && active) {
    location.hash = SKILLS_HASH;
    return;
  }
  render();
}

async function undoRemove(slug, name, token) {
  const res = await api(`/api/skills-manager/skills/${encodeURIComponent(slug)}/restore`, { token });
  if (!res.ok) {
    const msg = res.data.error || `Could not put ${name} back.`;
    toast(msg, { tone: 'error' });
    announce(msg);
    return refusedForGood(res.status) ? 'gone' : false;
  }
  takeSnapshot(res.data);
  if (active && !state.detailSlug) render();
  return true;
}

// The defaults card, opened from the foot of the list.
async function saveDefaults(button) {
  const card = button.closest('.skills-settings-card');
  if (!card) return;
  const autoSync = Boolean(card.querySelector('#skills-setting-autosync')?.checked);
  const nextInterval = card.querySelector('#skills-setting-interval')?.value || 'daily';
  button.disabled = true;
  setDialogStatus('skills-plugin-settings-status', 'Saving…');
  const res = await api('/api/skills-manager/settings', {
    autoSyncNewAccounts: autoSync,
    updateCheckInterval: nextInterval,
  });
  button.disabled = false;
  if (!res.ok) {
    const msg = res.data.error || 'Could not save defaults.';
    setDialogStatus('skills-plugin-settings-status', msg, 'error');
    announce(msg);
    return;
  }
  takeSnapshot(res.data);
  render();
  setDialogStatus('skills-plugin-settings-status', 'Saved.', 'ok');
  announce('Saved Skills defaults.');
}

// The class goes on the region, not the bar inside it, so it outlives the
// repaint that disables the bar while the skill is fetched.
function flashAdd() {
  const region = $('skills-r-add');
  if (!region) return;
  region.classList.add('is-pasted');
  setTimeout(() => region.classList.remove('is-pasted'), PASTE_FLASH_MS);
}

async function pasteFromClipboardButton() {
  const prompt = text => {
    setStatus('install', text);
    render();
    $('skills-quickadd-input')?.focus();
  };
  if (!navigator.clipboard?.readText) {
    prompt(`Press ${shortcutKeyLabel('Mod+V')} inside the field above to paste your link.`);
    return;
  }
  try {
    const clip = (await navigator.clipboard.readText()).trim();
    if (!clip) {
      prompt('Clipboard is empty — copy a skill URL or repository first.');
      return;
    }
    state.quickInput = clip;
    flashAdd();
    await submitQuickInstall(clip);
  } catch {
    prompt(`Press ${shortcutKeyLabel('Mod+V')} to paste your link directly.`);
  }
}

function onDocumentPaste(event) {
  if (!active || state.detailSlug || !canManage(state) || state.busyKey) return;
  const view = $('skills-view');
  if (!view || view.hidden || view.querySelector('dialog[open]')) return;
  const el = document.activeElement;
  if (el && (el.matches('input, textarea, select') || el.isContentEditable)) return;

  const text = event.clipboardData?.getData('text/plain')?.trim() || '';
  if (!text || !detectSkillInputKind(text).valid) return;

  event.preventDefault();
  state.quickInput = text;
  state.addOpen = true;
  render();
  flashAdd();
  submitQuickInstall(text);
}

function discardDraft() {
  if (state.mdDraft !== null && !confirm('Discard your unsaved changes to SKILL.md?')) return false;
  state.mdEditing = false;
  state.mdDraft = null;
  mdBaseDigest = null;
  return true;
}

const ACTIONS = {
  // A row opens its skill. A control in it, or its chip's menu, keeps its own
  // click, and a click that ends a text selection is not a visit.
  'open-skill': (el, event) => {
    if (event.target.closest('a, button, orc-switch, .skills-where-wrap') || String(getSelection())) return;
    location.hash = skillHash(el.dataset.skill);
  },
  retry: () => {
    state.listError = '';
    render();
    loadSnapshot();
  },
  filter: el => {
    state.filterMode = el.dataset.filter;
    render();
  },
  'reset-filters': () => {
    state.filterMode = 'all';
    state.searchQuery = '';
    render();
    $('skills-search-input').focus({ preventScroll: true });
  },
  'focus-add': () => openAdd(),
  'add-toggle': () => {
    if (addShown()) {
      state.addOpen = false;
      state.quickInput = '';
      render();
    } else {
      openAdd();
    }
  },
  'defaults-toggle': () => {
    state.defaultsOpen = !state.defaultsOpen;
    render();
    if (state.defaultsOpen) $('skills-defaults-title')?.scrollIntoView({ block: 'nearest' });
  },
  'show-ignored': () => {
    state.showIgnored = !state.showIgnored;
    render();
  },
  more: el => {
    state.expanded.add(el.dataset.section);
    render();
  },
  care: el => toggleCare(el.dataset.target),
  tidy: el => runTidy(el.dataset.slug, el.dataset.kind),
  ignore: el => setIgnored(el.dataset.slug, el.dataset.ignored === '1'),
  'where-menu': el => (state.menu.slug === el.dataset.slug ? closeMenu({ focusChip: true }) : openMenu(el.dataset.slug)),
  'where-step': el => openMenu(el.dataset.slug, el.dataset.step),
  move: el => moveSkill(el.dataset.slug, el.dataset.to),
  paste: () => pasteFromClipboardButton(),
  'new-open': () => openNewSkillDialog(),
  'new-cancel': () => {
    $('skills-new-dialog')?.close();
    $('skills-new-open')?.focus();
  },
  'choose-all': el => {
    if (!chooseState) return;
    chooseState.selected = new Set(el.dataset.all === '1' ? chooseState.availableSkills.map(i => i.subdir || i.slug) : []);
    renderChooseList();
  },
  'choose-cancel': () => {
    $('skills-choose-dialog')?.close();
    chooseState = null;
    $('skills-quickadd-input')?.focus();
  },
  'wizard-start': () => startWizard(),
  'wizard-answer': el => wizard.answer(el.dataset.slug, el.dataset.answer, el.dataset.digest),
  'wizard-answer-all': () => wizard.answerAll(),
  'wizard-skip': el => wizard.skip(el.dataset.slug),
  'wizard-undo': () => wizard.undo(),
  'check-updates': () => runCheckUpdates(),
  prefer: el => runDetailPreferSync(el.dataset.source),
  'keep-copy': el => runKeepCopy(el.dataset.digest, el.dataset.everywhere === 'true'),
  'detail-update': () => runDetailUpdate(),
  'detail-check': () => runCheckUpdates(state.detailSlug),
  'toggle-enabled': () => {
    setSkillEnabled(state.detailSlug, state.detail?.skill?.enabled === false);
  },
  'set-mode': el => {
    const skill = state.detail?.skill;
    if (el.dataset.mode === 'project') {
      const current = (skill?.projects || []).map(p => p.projectId);
      const first = state.detail?.projects?.[0]?.id;
      configureCurrentSkill({
        scope: 'project',
        projects: current.length ? current : (first ? [first] : []),
      }, 'Scoped skill to selected project repositories.');
    } else if (el.dataset.mode === 'custom') {
      const wanted = (skill?.instances || []).filter(i => i.wanted).map(i => i.targetId);
      configureCurrentSkill({ scope: 'global', targetMode: 'custom', targets: wanted }, 'Switched to custom harnesses for this skill.');
    } else {
      configureCurrentSkill({ scope: 'global', targetMode: 'global', excludedTargets: [] }, 'Following global harness defaults.');
    }
  },
  'md-toggle': () => {
    if (state.mdEditing) {
      if (!discardDraft()) return;
    } else {
      state.mdEditing = true;
      mdBaseDigest = state.detail?.skill?.digest || null;
    }
    render();
    (state.mdEditing ? $('skills-md-editor') : $('skills-md-toggle'))?.focus();
  },
  'md-cancel': () => {
    if (!discardDraft()) return;
    render();
    $('skills-md-toggle')?.focus();
  },
  'md-save': () => saveMarkdown(),
  'open-file': el => toggleCompanionFile(el.dataset.path),
  'entry-remove': el => removeSkill(el.dataset.slug),
  'settings-save': el => saveDefaults(el),
};

function addShown() {
  return Boolean(state.addOpen || state.quickInput || state.busyKey === 'install');
}

function focusAddControl(options) {
  ($('skills-quickadd-input') || $('skills-add-open'))?.focus(options);
}

function openAdd() {
  state.addOpen = true;
  render();
  focusAddControl();
}

function onClick(event) {
  const el = event.target.closest('[data-act]');
  // A click anywhere but the open menu or its chip closes the menu.
  if (state.menu.slug && !event.target.closest('.skills-where-wrap')) closeMenu();
  if (!el || el.disabled) return;
  ACTIONS[el.dataset.act]?.(el, event);
}

// The chip menu: Escape closes it and gives the chip its focus back, the
// arrows move through its items, and Tab leaves it closed.
function onKeydown(event) {
  if (!state.menu.slug) return;
  const menu = event.target.closest?.('.skills-menu');
  if (event.key === 'Escape') {
    event.preventDefault();
    closeMenu({ focusChip: true });
  } else if (menu && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    const items = [...menu.querySelectorAll('.skills-menu-item')];
    const at = items.indexOf(event.target);
    items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  } else if (event.key === 'Tab' && menu) {
    closeMenu({ focusChip: true });
  }
}

function onInput(event) {
  const target = event.target;
  if (target.id === 'skills-quickadd-input') {
    state.quickInput = target.value;
    const hint = $('skills-add-hint');
    if (hint) hint.innerHTML = addHintHtml(target.value);
  } else if (target.id === 'skills-search-input') {
    state.searchQuery = target.value;
    render();
  } else if (target.id === 'skills-md-editor') {
    if (state.mdDraft === null) mdBaseDigest = state.detail?.skill?.digest || null;
    state.mdDraft = target.value;
    const bytes = skillsByteLength(state.mdDraft);
    const over = bytes > SKILL_MD_LIMIT;
    const countEl = $('skills-md-count');
    if (countEl) {
      countEl.textContent = skillsCountLabel(bytes);
      countEl.classList.toggle('is-over', over);
    }
    const saveEl = $('skills-md-save');
    if (saveEl) saveEl.disabled = over || Boolean(state.busyKey);
  } else if (target.id === 'skills-source-url') {
    state.sourceUrlDraft = target.value;
  }
}

function onChange(event) {
  const target = event.target;
  const skill = state.detail?.skill;
  if (target.hasAttribute('data-enable-skill')) {
    setSkillEnabled(target.dataset.enableSkill, target.checked);
  } else if (target.id === 'skills-quickadd-scope') {
    state.quickScope = target.value;
  } else if (target.dataset.skillsChoiceKey !== undefined && chooseState) {
    const key = target.dataset.skillsChoiceKey;
    if (target.checked) chooseState.selected.add(key);
    else chooseState.selected.delete(key);
    renderChooseList();
  } else if (target.dataset.skillsToggleTarget !== undefined && skill) {
    const wanted = new Set((skill.instances || []).filter(i => i.wanted).map(i => i.targetId));
    if (target.checked) wanted.add(target.dataset.skillsToggleTarget);
    else wanted.delete(target.dataset.skillsToggleTarget);
    configureCurrentSkill({
      scope: 'global',
      targetMode: 'custom',
      targets: [...wanted],
    }, 'Updated synced harnesses for this skill.');
  } else if (target.dataset.skillsToggleProject !== undefined && skill) {
    const attached = new Set((skill.projects || []).map(p => p.projectId));
    if (target.checked) attached.add(target.dataset.skillsToggleProject);
    else attached.delete(target.dataset.skillsToggleProject);
    configureCurrentSkill({
      scope: skill.scope === 'project' && !attached.size ? 'global' : skill.scope,
      projects: [...attached],
    }, 'Updated project links for this skill.');
  }
}

const FORMS = {
  install: () => submitQuickInstall(),
  choose: () => confirmChooseInstall(),
  create: form => submitNewSkill(form),
  'save-source': form => saveSourceUrl(form),
};

function onSubmit(event) {
  const submit = FORMS[event.target.dataset.form];
  if (!submit) return;
  event.preventDefault();
  submit(event.target);
}

function wire(view) {
  if (wired) return;
  wired = true;
  view.addEventListener('click', onClick);
  view.addEventListener('input', onInput);
  view.addEventListener('change', onChange);
  view.addEventListener('submit', onSubmit);
  view.addEventListener('keydown', onKeydown);
}

export function interceptSkillsRoute(nextHash) {
  if (!active || !state.detailSlug || state.mdDraft === null) return null;
  const targetSlug = slugFromHash(nextHash);
  if (targetSlug === state.detailSlug) return null;
  if (!confirm('Discard your unsaved changes to SKILL.md?')) {
    history.replaceState(history.state, '', skillHash(state.detailSlug));
    return { stop: true };
  }
  state.mdDraft = null;
  mdBaseDigest = null;
  state.mdEditing = false;
  return null;
}

function slugFromHash(hash) {
  const path = String(hash || '').replace(/^#/, '');
  if (!path.startsWith(SKILLS_HASH + '/')) return '';
  const raw = path.slice(SKILLS_HASH.length + 1);
  try { return decodeURIComponent(raw); } catch { return raw; }
}

// Settings' scroller, which the screen scrolls inside now that it is a tab.
const scroller = () => $('settings-view') || section;

export function showSkills(hash = '#' + SKILLS_HASH) {
  const path = String(hash || '').replace(/^#/, '') || SKILLS_HASH;
  const host = document.querySelector('[data-settings-tab-host="skills"]');
  if (!section || !host) return;
  if (section.parentNode !== host) host.replaceChildren(section);
  wire(section);
  section.hidden = false;

  const changed = viewHash !== path;
  const fromSkill = active && Boolean(state.detailSlug);
  active = true;
  viewHash = path;

  const slug = slugFromHash(path);
  if (slug !== state.detailSlug) {
    const kept = state.detail?.skill?.slug === slug ? state.detail : null;
    if (!state.detailSlug) listScrollBeforeSkill = scroller().scrollTop;
    resetDetailState();
    state.detailSlug = slug;
    state.detail = kept;
    state.menu = { slug: '', step: '' };
  }
  if (changed) entered = false;
  render();
  if (changed) {
    if (slug || fromSkill) scroller().scrollTop = !slug && fromSkill ? listScrollBeforeSkill : 0;
    if (pendingFocusAdd && !slug) {
      pendingFocusAdd = false;
      focusAddControl({ preventScroll: true });
    } else if (slug || fromSkill) {
      // Opening the tab leaves focus with Settings' tab row, so arrowing
      // through the tabs keeps working; a move inside Skills takes it.
      $('skills-title')?.focus({ preventScroll: true });
    }
  }
  if (slug) loadDetail(slug);
  loadSnapshot();
}

export function hideSkills() {
  active = false;
  state.lastToggledSlug = '';
  if (state.wizard.phase === 'done') state.wizard = newWizard();
  viewHash = '';
  listReq++;
  detailReq++;
  $('skills-choose-dialog')?.close?.();
  $('skills-new-dialog')?.close?.();
  if (section) section.hidden = true;
}

const isSkillsHash = hash => hash === '#' + SKILLS_HASH || hash.startsWith(`#${SKILLS_HASH}/`);

export function skillsCommands() {
  const openSkills = () => { location.hash = SKILLS_HASH; };
  return [
    {
      label: 'Open Skills',
      sub: 'Settings → Skills: global and project skills across Carbon, Codex, .agents and Claude',
      action: openSkills,
    },
    {
      label: 'Add skill from link', searchOnly: true,
      sub: 'Paste a GitHub repo, skills.sh URL, or owner/repo shorthand',
      action: () => {
        if (active && !state.detailSlug) {
          openAdd();
          return;
        }
        state.addOpen = true;
        pendingFocusAdd = true;
        openSkills();
      },
    },
    ...(canManage(state) ? [
      {
        label: 'Fix all my skills', searchOnly: true,
        sub: 'Merv links what is missing, removes duplicates and applies updates, and asks before replacing anything you wrote',
        action: async () => {
          if (!active || state.detailSlug) openSkills();
          await startWizard();
        },
      },
      {
        label: 'Check skill updates', searchOnly: true,
        sub: 'Probe upstream GitHub repositories and URLs for newer skill versions',
        action: async () => {
          if (!active || state.detailSlug) openSkills();
          await runCheckUpdates();
        },
      },
    ] : []),
  ];
}

export function startSkillsManager() {
  if (started) return;
  started = true;

  // Skills is part of Orc: Settings has a Skills tab, and this screen is drawn
  // into it whenever the address is `#settings/skills` or a skill's page.
  section = document.createElement('section');
  section.id = 'skills-view';
  section.setAttribute('aria-labelledby', 'skills-title');
  section.hidden = true;

  document.addEventListener('paste', onDocumentPaste);
  document.addEventListener('visibilitychange', () => {
    if (!active || document.hidden) return;
    if (state.detailSlug) loadDetail(state.detailSlug);
    else loadSnapshot({ quietDueCheck: false });
  });
  window.addEventListener('orc:account-sign-in', () => {
    if (active) loadSnapshot({ quietDueCheck: false });
  });
  window.addEventListener('beforeunload', event => {
    if (active && state.mdDraft !== null) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  window.addEventListener('pagehide', hideSkills);
  window.addEventListener('pageshow', event => {
    if (event.persisted && isSkillsHash(location.hash)) showSkills(location.hash);
  });
}
