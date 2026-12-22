// Sign-in endpoints answer only Orc on the host; project scope persists in ~/.orc/config.json.
import { announce, esc } from '/js/core.js';
import { harnessMark } from '/js/agent-marks.js';
import { harnessProjectScope, serializeHarnessProjectScope } from '/js/harnesses.js';
import { normPath } from '/js/config-data.js';
import { settingsData } from '/js/settings-state.js';

const POLL_MS = 3000;
const GITHUB_OWNER_RE = /^[a-z0-9](?:[a-z0-9-]{0,38})$/i;

// Amp's login is drawn as Settings → Account draws every agent's (ui/settings.css's
// .login rules); these are the parts only this card has.
const ACCOUNT_STYLE = `<style>
  .amp-account :is(.lan-actions:not(:has(> :not([hidden]))), .login-note:empty, .login-sub[hidden]), [data-amp-note]:empty { display: none; }
  .amp-account-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
  .amp-account .settings-btn-inline:focus-visible, .amp-account-foot .settings-btn-inline:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (pointer: coarse) { .amp-account .settings-btn-inline, .amp-account-foot .settings-btn-inline { min-height: 44px; } }
</style>`;

const SCOPE_STYLE = `<style>
  .amp-scope { display: grid; gap: 12px; }
  .amp-scope-section { display: grid; gap: 8px; }
  .amp-scope-tools, .amp-scope-add { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .amp-scope-actions { display: flex; gap: 8px; align-items: center; }
  .amp-scope-list { display: grid; gap: 4px; max-height: 320px; overflow-y: auto; padding-right: 2px; }
  .amp-scope-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
  .amp-scope [hidden] { display: none !important; }
  .amp-scope-meta { color: var(--muted-strong); font-size: 12px; white-space: nowrap; }
  .amp-scope [data-amp-scope-status]:empty, .amp-scope [data-amp-project-count]:empty { display: none; }
  .amp-scope .settings-btn-inline:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (pointer: coarse) { .amp-scope .settings-btn-inline { min-height: 44px; } }
</style>`;

function stateLine(status) {
  if (!status) return ['muted', 'Checking Amp sign-in…', true];
  if (status.remote) return ['muted', 'Manage Amp sign-in in Orc on the host machine.'];
  if (status.failed) return ['red', 'Couldn’t check Amp sign-in.'];
  if (status.state === 'signed-in') return ['green', 'Signed in'];
  if (status.signingIn) return ['muted', 'Waiting for Amp sign-in…', true];
  if (status.state === 'not-installed') return ['yellow', 'Amp CLI not installed'];
  if (status.state === 'error') return ['red', 'Couldn’t check Amp sign-in.'];
  return ['yellow', 'Not signed in'];
}

function mountAccountCard(card) {
  card.innerHTML = `${ACCOUNT_STYLE}<fieldset class="settings-fieldset">
    <legend class="settings-label">Amp</legend>
    <div data-amp-rows></div>
    <div class="login-quiet amp-account-foot" data-amp-foot hidden>
      <span class="login-quiet-end"><button type="button" class="settings-btn-inline agent-account-add" data-amp-sign-in><span class="agent-account-mark" aria-hidden="true">${harnessMark('amp')?.[1] || ''}</span>Add an Amp account</button></span>
    </div>
    <p class="settings-hint" data-amp-hint hidden>Install the Amp CLI from <a href="https://ampcode.com" target="_blank" rel="noopener">ampcode.com</a>, then check again.</p>
    <p class="settings-note" data-amp-note role="status" aria-live="polite"></p>
  </fieldset>`;
  let status = null;
  let timer = null;
  let gone = false;
  const rowsHost = card.querySelector('[data-amp-rows]');
  const foot = card.querySelector('[data-amp-foot]');
  const note = card.querySelector('[data-amp-note]');
  const say = (text, tone = '') => { note.className = `settings-note${tone ? ' ' + tone : ''}`; note.textContent = text; };
  const singleRowHtml = (tone, text, pulse, email, about, { signIn = false, signOut = false } = {}) => `<div class="login amp-account">
      <div class="login-row">
        <div class="login-who">
          <div class="login-title"><span class="agent-account-name"><span class="agent-account-mark" aria-hidden="true">${harnessMark('amp')?.[1] || ''}</span><h4>Amp</h4></span></div>
          ${email ? `<p class="login-sub" translate="no">${esc(email)}</p>` : ''}
        </div>
        <div class="login-middle">
          ${about ? `<p class="login-note">${esc(about)}</p>` : ''}
        </div>
        <div class="login-side"><p class="agent-account-state" role="status" data-tone="${tone}"><orc-status-dot tone="${tone}"${pulse ? ' pulse' : ''}></orc-status-dot><span>${esc(text)}</span></p>
          <div class="login-inline lan-actions">
            ${signIn ? '<button type="button" class="settings-btn-inline agent-account-primary" data-amp-sign-in>Sign in with Amp</button>' : ''}
            ${signOut ? `<button type="button" class="settings-btn-inline" data-amp-sign-out="${esc(email || '')}">Sign out</button>` : ''}
          </div></div>
      </div>
    </div>`;
  const paint = () => {
    const [tone, text, pulse] = stateLine(status);
    const local = status && !status.remote && !status.failed;
    const signedIn = local && status.state === 'signed-in';
    const list = signedIn && Array.isArray(status.accounts) && status.accounts.length
      ? status.accounts
      : signedIn ? [{ email: status.email || '', active: true }] : [];
    const need = local && status.state === 'signed-out' && !status.signingIn ? 'Amp is not signed in.' : '';
    card.dataset.lamp = signedIn ? 'on' : 'idle';
    if ((card.dataset.loginNeed || '') !== need) {
      if (need) card.dataset.loginNeed = need;
      else delete card.dataset.loginNeed;
      card.dispatchEvent(new CustomEvent('orc:login-need', { bubbles: true }));
    }
    if (signedIn && list.length) {
      rowsHost.innerHTML = `<ul class="login-list" aria-label="Amp logins">${list.map((entry, idx) => `<li class="login amp-account">
        <div class="login-row">
          <div class="login-who">
            <div class="login-title"><span class="agent-account-name"><span class="agent-account-mark" aria-hidden="true">${harnessMark('amp')?.[1] || ''}</span><h4>${list.length > 1 ? esc(`Amp ${idx + 1}`) : 'Amp'}</h4></span></div>
            ${entry.email ? `<p class="login-sub" translate="no">${esc(entry.email)}</p>` : ''}
          </div>
          <div class="login-middle">
            <p class="login-note">${entry.active ? 'Active account for new Amp runs when none is picked.' : 'Saved Amp account.'}</p>
          </div>
          <div class="login-side"><p class="agent-account-state" role="status" data-tone="${entry.active ? 'green' : 'muted'}"><orc-status-dot tone="${entry.active ? 'green' : 'muted'}"></orc-status-dot><span>${entry.active ? 'Active' : 'Saved'}</span></p>
            <div class="login-inline lan-actions">
              ${!entry.active && entry.email ? `<button type="button" class="settings-btn-inline" data-amp-switch="${esc(entry.email)}">Use</button>` : ''}
              <button type="button" class="settings-btn-inline" data-amp-sign-out="${esc(entry.email || '')}">Sign out</button>
            </div></div>
        </div>
      </li>`).join('')}</ul>`;
    } else {
      const about = local && status.state === 'signed-out' && !status.signingIn
        ? 'Sign in so Run with Amp and Amp assistants run on your Amp account.' : '';
      rowsHost.innerHTML = singleRowHtml(tone, text, pulse, '', about, {
        signIn: Boolean(local && status.state === 'signed-out'),
      });
      if (need) rowsHost.querySelector('.login')?.classList.add('login-needs');
    }
    foot.hidden = !signedIn;
    card.querySelector('[data-amp-hint]').hidden = !local || status.state !== 'not-installed';
    if (status?.state === 'error' && status.error && !note.textContent) say(status.error, 'error');
  };
  const load = async (refresh = false) => {
    clearTimeout(timer);
    try {
      const response = await fetch(`/api/amp-account${refresh ? '?refresh=1' : ''}`, { cache: 'no-store' });
      status = response.status === 403 ? { remote: true } : response.ok ? await response.json() : { failed: true };
    } catch {
      status = { failed: true };
    }
    if (gone) return;
    paint();
    if (status.signingIn) timer = setTimeout(() => load(true), POLL_MS);
  };
  const post = async (action, payload = {}) => {
    const response = await fetch(`/api/amp-account/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Amp sign-in failed.');
    return data;
  };
  card.addEventListener('click', async event => {
    const button = event.target.closest('[data-amp-sign-in], [data-amp-sign-out], [data-amp-switch]');
    if (!button) return;
    button.disabled = true;
    try {
      if (button.matches('[data-amp-sign-in]')) {
        say('Opening Amp sign-in in Terminal…');
        status = await post('sign-in');
        say('Finish signing in to Amp in the Terminal window. This card updates when you’re done.');
      } else if (button.matches('[data-amp-switch]')) {
        const account = button.dataset.ampSwitch;
        status = await post('switch', { account });
        say(`Switched active Amp account to ${account}.`);
      } else {
        const account = button.dataset.ampSignOut || '';
        status = await post('sign-out', account ? { account } : {});
        say(account ? `Signed out ${account}.` : 'This computer is signed out of Amp.');
      }
      announce(note.textContent);
      paint();
      if (status.signingIn) timer = setTimeout(() => load(true), POLL_MS);
    } catch (error) {
      say(error.message, 'error');
      await load(true);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
  paint();
  load();
  return () => { gone = true; clearTimeout(timer); };
}

function parseOrgHandle(raw) {
  const cleaned = String(raw || '').trim()
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0]
    .trim()
    .toLowerCase();
  return GITHUB_OWNER_RE.test(cleaned) ? cleaned : '';
}

function mountSettingsCard(slot, pluginSignal) {
  const controller = new AbortController();
  const { signal } = controller;
  pluginSignal.addEventListener('abort', () => controller.abort(), { once: true, signal });
  slot.innerHTML = `${SCOPE_STYLE}<fieldset class="settings-fieldset amp-scope" data-amp-projects-card>
    <legend class="settings-label">Amp projects</legend>
    <p class="settings-hint">Choose where Run with Amp appears in the composer. Projects outside this scope run locally without Amp.</p>
    <orc-segmented id="amp-projects-mode" data-amp-mode label="Where Amp can run" value="none">
      <button type="button" value="all">All</button>
      <button type="button" value="projects">Projects</button>
      <button type="button" value="orgs">GitHub orgs</button>
      <button type="button" value="none">None</button>
    </orc-segmented>
    <p class="settings-hint" data-amp-mode-summary></p>
    <div class="amp-scope-section" data-amp-projects-panel hidden>
      <div class="amp-scope-tools">
        <input type="search" id="amp-project-search" class="app-plugin-search" data-amp-project-search placeholder="Search projects or orgs…" aria-label="Search projects" aria-controls="amp-project-list" aria-describedby="amp-project-count" autocomplete="off" spellcheck="false">
        <div class="amp-scope-actions">
          <button type="button" class="settings-btn-inline" data-amp-projects-select>Select shown</button>
          <button type="button" class="settings-btn-inline" data-amp-projects-clear>Clear shown</button>
        </div>
      </div>
      <p class="settings-note" id="amp-project-count" data-amp-project-count role="status" aria-live="polite"></p>
      <div class="amp-scope-list" id="amp-project-list" role="group" aria-label="Configured projects" data-amp-project-list></div>
      <p class="settings-note" data-amp-project-empty hidden></p>
    </div>
    <div class="amp-scope-section" data-amp-orgs-panel hidden>
      <div class="amp-scope-list" id="amp-org-list" role="group" aria-label="GitHub organizations and owners" data-amp-org-list></div>
      <p class="settings-note" data-amp-org-empty hidden></p>
      <div class="amp-scope-add">
        <input type="text" id="amp-org-input" class="app-plugin-search" data-amp-org-input placeholder="Add GitHub org or owner…" aria-label="GitHub org or owner to add" autocomplete="off" spellcheck="false">
        <button type="button" class="settings-btn-inline" data-amp-org-add>Add org</button>
      </div>
    </div>
    <div data-amp-reload-row hidden><button type="button" class="settings-btn-inline" data-amp-reload>Reload settings</button></div>
    <p class="settings-note" data-amp-scope-status role="status" aria-live="polite"></p>
  </fieldset>`;

  const modeControl = slot.querySelector('[data-amp-mode]');
  const summary = slot.querySelector('[data-amp-mode-summary]');
  const projectsPanel = slot.querySelector('[data-amp-projects-panel]');
  const searchInput = slot.querySelector('[data-amp-project-search]');
  const selectShownBtn = slot.querySelector('[data-amp-projects-select]');
  const clearShownBtn = slot.querySelector('[data-amp-projects-clear]');
  const projectCount = slot.querySelector('[data-amp-project-count]');
  const projectList = slot.querySelector('[data-amp-project-list]');
  const projectEmpty = slot.querySelector('[data-amp-project-empty]');
  const orgsPanel = slot.querySelector('[data-amp-orgs-panel]');
  const orgList = slot.querySelector('[data-amp-org-list]');
  const orgEmpty = slot.querySelector('[data-amp-org-empty]');
  const orgInput = slot.querySelector('[data-amp-org-input]');
  const reloadRow = slot.querySelector('[data-amp-reload-row]');
  const statusNote = slot.querySelector('[data-amp-scope-status]');

  let snapshot = null;
  let mode = 'none';
  let pickedProjects = new Set();
  let projectsSeeded = false;
  let pickedOrgs = new Set();
  let knownOrgs = new Set();
  let query = '';
  let saving = false;
  let queued = false;

  const say = (message, error = false) => {
    statusNote.textContent = message;
    statusNote.className = `settings-note${error ? ' error' : ''}`;
    reloadRow.hidden = !error;
  };

  const request = async (url, options = {}) => {
    const response = await fetch(url, { ...options, signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  };

  const configuredProjects = () => Array.isArray(snapshot?.projects) ? snapshot.projects : [];
  const projectKey = project => normPath(String(project?.key || project?.path || ''));
  const projectOwner = project => String(project?.githubOwner || '').trim().toLowerCase();

  const countPlural = (n, singular, plural = `${singular}s`) => `${n} ${n === 1 ? singular : plural}`;

  const renderSummary = () => {
    const projects = configuredProjects();
    if (mode === 'all') {
      summary.textContent = 'Amp is enabled for every project, including projects you add later.';
    } else if (mode === 'none') {
      summary.textContent = 'Amp is off for all projects. Runs launch locally while your Amp history stays readable.';
    } else if (mode === 'projects') {
      const enabledCount = projects.filter(project => pickedProjects.has(projectKey(project))).length;
      summary.textContent = projects.length
        ? `${countPlural(enabledCount, 'project')} enabled of ${projects.length}. Uncheck a project to disable Amp there.`
        : 'Add a project in Settings → Projects to pick where Amp runs.';
    } else {
      const matching = projects.filter(project => {
        const owner = projectOwner(project);
        return owner && pickedOrgs.has(owner);
      }).length;
      summary.textContent = pickedOrgs.size
        ? `Amp runs in repositories under ${countPlural(pickedOrgs.size, 'GitHub org or owner', 'GitHub orgs or owners')} (${countPlural(matching, 'local project')} matched). Projects without a GitHub remote stay local.`
        : 'Pick or add at least one GitHub org or owner. Projects without a matching GitHub remote stay local.';
    }
  };

  const applyProjectFilter = () => {
    const projects = configuredProjects();
    const needle = query.trim().toLowerCase();
    const rows = [...projectList.querySelectorAll('[data-amp-project-row]')];
    let visible = 0;
    rows.forEach((row, index) => {
      const project = projects[index];
      const key = projectKey(project);
      const owner = projectOwner(project);
      const shown = !needle || key.toLowerCase().includes(needle) || owner.includes(needle);
      row.hidden = !shown;
      if (shown) visible += 1;
    });
    selectShownBtn.hidden = visible === 0;
    clearShownBtn.hidden = visible === 0;
    selectShownBtn.textContent = needle ? 'Select shown' : 'Select all';
    clearShownBtn.textContent = needle ? 'Clear shown' : 'Clear all';
    if (!projects.length) {
      projectCount.textContent = '';
      projectEmpty.hidden = false;
      projectEmpty.textContent = 'No configured projects yet.';
      return;
    }
    projectCount.textContent = !needle
      ? ''
      : visible
        ? `Showing ${visible} of ${countPlural(projects.length, 'project')}`
        : 'No projects match';
    projectEmpty.hidden = visible > 0;
    projectEmpty.textContent = needle ? `Nothing matches “${query.trim()}”.` : '';
  };

  const renderProjectsList = () => {
    const projects = configuredProjects();
    projectList.innerHTML = projects.map(project => {
      const key = projectKey(project);
      const owner = projectOwner(project);
      return `<div class="amp-scope-row" data-amp-project-row><orc-checkbox class="settings-check" data-amp-project="${esc(key)}" label="${esc(key)}"${owner ? ` description="GitHub owner ${esc(owner)}"` : ''}${pickedProjects.has(key) ? ' checked' : ''}></orc-checkbox>${owner ? `<span class="amp-scope-meta" aria-hidden="true">${esc(owner)}</span>` : ''}</div>`;
    }).join('');
    applyProjectFilter();
  };

  const renderOrgsList = () => {
    const projects = configuredProjects();
    const counts = new Map();
    for (const project of projects) {
      const owner = projectOwner(project);
      if (!owner) continue;
      knownOrgs.add(owner);
      counts.set(owner, (counts.get(owner) || 0) + 1);
    }
    const orgs = [...knownOrgs].sort((a, b) => a.localeCompare(b));
    orgList.innerHTML = orgs.map(org => {
      const count = counts.get(org) || 0;
      const desc = count ? countPlural(count, 'local project') : 'No local projects';
      return `<div class="amp-scope-row" data-amp-org-row><orc-checkbox class="settings-check" data-amp-org="${esc(org)}" label="${esc(org)}" description="${esc(desc)}"${pickedOrgs.has(org) ? ' checked' : ''}></orc-checkbox><span class="amp-scope-meta" aria-hidden="true">${esc(desc)}</span></div>`;
    }).join('');
    orgEmpty.hidden = orgs.length > 0;
    orgEmpty.textContent = 'No GitHub remotes detected on your current projects yet. Add a GitHub org or owner below.';
  };

  const syncPanels = () => {
    modeControl.setAttribute('value', mode);
    modeControl.value = mode;
    projectsPanel.hidden = mode !== 'projects';
    orgsPanel.hidden = mode !== 'orgs';
    renderSummary();
  };

  const writeScopeToConfig = config => {
    const value = serializeHarnessProjectScope({
      mode,
      projects: [...pickedProjects],
      orgs: [...pickedOrgs],
    });
    if (value === undefined) delete config.ampProjects;
    else config.ampProjects = value;
  };

  const persist = async () => {
    if (!snapshot) return;
    if (saving) {
      queued = true;
      return;
    }
    saving = true;
    say('Saving…');
    try {
      do {
        queued = false;
        const nextConfig = structuredClone(snapshot.config);
        writeScopeToConfig(nextConfig);
        const result = await request('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config: nextConfig, baseMtime: snapshot.configMtime }),
        });
        snapshot = { ...snapshot, config: nextConfig, configMtime: result.configMtime };
        if (settingsData) {
          settingsData.config = structuredClone(nextConfig);
          settingsData.configMtime = result.configMtime;
        }
      } while (queued && !signal.aborted);
      if (!signal.aborted) say('Saved.');
    } catch (error) {
      if (!signal.aborted) say(`${error.message} Reload settings to retry.`, true);
    } finally {
      saving = false;
    }
  };

  // Coming from All or GitHub orgs starts from active projects so disabling one takes a single click.
  const seedProjectsFromCurrentMode = previousMode => {
    if (projectsSeeded) return;
    projectsSeeded = true;
    const projects = configuredProjects();
    if (previousMode === 'all') {
      pickedProjects = new Set(projects.map(projectKey).filter(Boolean));
    } else if (previousMode === 'orgs') {
      pickedProjects = new Set(projects.filter(project => pickedOrgs.has(projectOwner(project))).map(projectKey).filter(Boolean));
    }
  };

  const addOrg = () => {
    const handle = parseOrgHandle(orgInput.value);
    if (!handle) {
      say('Enter a valid GitHub organization or username (letters, numbers, or hyphens).', true);
      orgInput.focus();
      return;
    }
    knownOrgs.add(handle);
    pickedOrgs.add(handle);
    orgInput.value = '';
    renderOrgsList();
    renderSummary();
    persist();
  };

  const load = async () => {
    say('Loading settings…');
    modeControl.setAttribute('disabled', '');
    try {
      snapshot = await request('/api/config');
      if (signal.aborted) return;
      if (snapshot.configError) throw new Error('config.json has a syntax error. Fix it on disk, then reload settings.');
      const parsed = harnessProjectScope(snapshot.config?.ampProjects);
      mode = parsed.mode;
      pickedProjects = new Set(parsed.projects);
      projectsSeeded = parsed.mode === 'projects';
      pickedOrgs = new Set(parsed.orgs);
      knownOrgs = new Set(parsed.orgs);
      searchInput.value = query;
      renderProjectsList();
      renderOrgsList();
      syncPanels();
      modeControl.removeAttribute('disabled');
      say('');
    } catch (error) {
      if (!signal.aborted) say(error.message, true);
    }
  };

  // Keep #settings-body from scheduling General autosaves on plugin-card edits.
  slot.addEventListener('input', event => {
    event.stopPropagation();
    if (event.target === searchInput) {
      query = searchInput.value;
      applyProjectFilter();
    }
  }, { signal });

  slot.addEventListener('keydown', event => {
    if (event.target === orgInput && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      addOrg();
    }
  }, { signal });

  slot.addEventListener('change', event => {
    event.stopPropagation();
    if (event.target === modeControl) {
      const next = modeControl.value || 'none';
      if (next === mode) return;
      const previous = mode;
      mode = next;
      if (mode === 'projects') {
        seedProjectsFromCurrentMode(previous);
        renderProjectsList();
      } else if (mode === 'orgs') {
        renderOrgsList();
      }
      syncPanels();
      persist();
      return;
    }
    const projectBox = event.target.closest?.('orc-checkbox[data-amp-project]');
    if (projectBox) {
      const key = projectBox.dataset.ampProject;
      if (projectBox.checked) pickedProjects.add(key);
      else pickedProjects.delete(key);
      renderSummary();
      persist();
      return;
    }
    const orgBox = event.target.closest?.('orc-checkbox[data-amp-org]');
    if (orgBox) {
      const org = orgBox.dataset.ampOrg;
      if (orgBox.checked) pickedOrgs.add(org);
      else pickedOrgs.delete(org);
      renderSummary();
      persist();
    }
  }, { signal });

  slot.addEventListener('click', event => {
    if (event.target.closest('[data-amp-reload]')) {
      load();
      return;
    }
    if (event.target.closest('[data-amp-org-add]')) {
      addOrg();
      return;
    }
    const selectShown = event.target.closest('[data-amp-projects-select]');
    const clearShown = event.target.closest('[data-amp-projects-clear]');
    if (!selectShown && !clearShown) return;
    const check = Boolean(selectShown);
    for (const row of projectList.querySelectorAll('[data-amp-project-row]:not([hidden])')) {
      const box = row.querySelector('orc-checkbox[data-amp-project]');
      box.checked = check;
      if (check) pickedProjects.add(box.dataset.ampProject);
      else pickedProjects.delete(box.dataset.ampProject);
    }
    renderSummary();
    persist();
  }, { signal });

  load();
  return () => controller.abort();
}

export function activate({ accounts, settings, signal }) {
  accounts(mountAccountCard);
  settings(slot => mountSettingsCard(slot, signal));
  return () => {};
}
