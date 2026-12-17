import { esc, fileUrl } from './core.js';
import { agentAccountNamesMap, agentAccountsMap, knownAgentLabel, ncAgentOptions } from './launch-options.js';
import { canRescueRun, failedFirstLaunch, isSettledSession, rescueExpectedOwner, switchBlocker } from './run-rescue-state.js';
export { canRescueRun, failedFirstLaunch, isSettledSession, rescueExpectedOwner, switchBlocker };

export function rescueSectionHtml(run) {
  const meta = run.meta || {};
  if (!canRescueRun(meta)) return '';
  const unstarted = failedFirstLaunch(meta);
  const options = ncAgentOptions();
  const fallbackAgent = options.find(([id]) => id !== meta.harness)?.[0] || options[0]?.[0] || 'claude';
  const agent = unstarted ? fallbackAgent : meta.harness;
  const agents = options.some(([id]) => id === agent) ? options : [...options, [agent, knownAgentLabel(agent)]];
  const operation = meta.sessionRescue;
  const failed = operation?.state === 'failed' || meta.headlessTurn?.outcome === 'failed';
  const message = operation?.state === 'failed' ? operation.error
    : failed ? 'The last turn failed. Continue with a fresh session below.'
      : operation?.state === 'started' ? 'The previous session is superseded. Messages go to the replacement.' : '';
  const history = (meta.sessionHistory || []).filter(row => row.state === 'superseded');
  const contextPath = operation?.checkpoint ? operation.checkpoint.replace(/checkpoint\.json$/, 'context.md') : '';
  return `<fieldset class="settings-fieldset control-section"${failed || operation?.state === 'failed' ? ' data-lamp="error"' : ''}>
    <legend class="settings-label"><h5 id="control-rescue-title" tabindex="-1">Switch model or account</h5></legend>
    <p class="control-help">${unstarted
      ? 'This run never started. Start it on another agent or account with the same brief and parent run.'
      : 'Out of usage or stuck? Stop the old session and carry this run into a fresh one. Your branch, unfinished edits and decisions stay with the run.'}</p>
    <form class="control-rescue" data-run-rescue>
      <div class="control-rescue-field"><span>Agent</span><orc-select name="agent" aria-label="Rescue agent">${agents.map(([id, label]) => `<option value="${esc(id)}"${agent === id ? ' selected' : ''}>${esc(label)}</option>`).join('')}</orc-select></div>
      <div class="control-rescue-field" data-rescue-account${agent !== 'claude' ? ' hidden' : ''}><span>${esc(knownAgentLabel(agent) || 'Agent')} account</span><orc-select name="claudeAccount" aria-label="Rescue account" disabled><option value="" selected>Loading accounts…</option></orc-select></div>
      <label>Model (optional)<input name="model" type="text" maxlength="200" autocomplete="off" placeholder="Use Orc's default model" aria-describedby="control-rescue-help"></label>
      ${unstarted ? '' : `<orc-accordion data-recovery-notes label="Recovery handoff (optional)">
        <p class="control-help">Record what the replacement should know. Saved artifacts and recent chat are included automatically. These notes do not approve delivery or certify checks.</p>
        <label>Intended outcome<textarea name="outcome" maxlength="4000" rows="2"></textarea></label>
        <label>Accepted decisions<textarea name="decisions" maxlength="4000" rows="2"></textarea></label>
        <label>Checks so far<textarea name="checks" maxlength="4000" rows="2" placeholder="Commands, results, and what remains unverified"></textarea></label>
        <label>Failed hypotheses<textarea name="failedHypotheses" maxlength="4000" rows="2" placeholder="What was tried and why it did not help"></textarea></label>
        <label>Next step<textarea name="nextStep" maxlength="4000" rows="2"></textarea></label>
      </orc-accordion>`}
      <p id="control-rescue-help" class="control-help">${unstarted
        ? 'The failed launch is retired first. The new session gets no approval or delivery consent.'
        : 'The old session stops before the new one starts. Checks and interrupted actions are revalidated. This keeps the current approval gate.'}</p>
      <button type="submit">${unstarted ? 'Start on this agent' : 'Stop old session and continue'}</button>
    </form>
    <p data-rescue-status class="control-status-line${failed ? ' control-error' : ''}" role="status" aria-live="polite">${esc(message || '')}</p>
    ${contextPath ? `<a href="${esc(fileUrl(run.id, contextPath))}" target="_blank" rel="noopener" data-text-stage data-text-title="Rescue context" data-text-path="${esc(contextPath)}" data-copy-label="Copy context">Read rescue context</a>` : ''}
    ${history.length ? `<orc-accordion label="${history.length} superseded session${history.length === 1 ? '' : 's'}"><ul>${history.map(row => `<li>${esc(row.harness)} ${esc(row.agentAccount || row.claudeAccount || '')} <code>${esc(row.sessionId || row.codexThreadId || row.providerSessionId || 'unrecorded')}</code></li>`).join('')}</ul></orc-accordion>` : ''}
  </fieldset>`;
}

export async function bindRunRescue(run, root, refresh) {
  const form = root.querySelector('[data-run-rescue]');
  if (!form) return;
  const agent = form.querySelector('[name="agent"]');
  const account = form.querySelector('[name="claudeAccount"]');
  const accountField = form.querySelector('[data-rescue-account]');
  const accountFieldLabel = accountField.querySelector('span');
  const button = form.querySelector('button[type="submit"]');
  const status = root.querySelector('[data-rescue-status]');
  let busy = false;
  let accountsReady = false;
  let accountsByAgent = {};
  let namesByAgent = {};
  let renderedAgent = null;
  const syncAccountOptions = () => {
    const selected = agent.value;
    if (!accountsReady) return;
    const list = accountsByAgent[selected] || [];
    const customNames = namesByAgent[selected] || {};
    const show = selected === 'claude' ? list.length >= 1 : list.length > 1;
    if (accountFieldLabel) accountFieldLabel.textContent = `${knownAgentLabel(selected) || 'Agent'} account`;
    if (renderedAgent !== selected) {
      renderedAgent = selected;
      const recorded = run.meta?.agentAccount || run.meta?.claudeAccount;
      const wanted = list.includes(recorded) ? recorded : list[0] || '';
      const defaultName = selected === 'claude' ? 'Default account' : (customNames[`.${selected}`] || 'Default account');
      account.replaceChildren(...list.map((name, idx) => new Option(
        customNames[name] || (idx === 0 && name.startsWith('.') ? defaultName : name),
        name,
        name === wanted,
        name === wanted,
      )));
      account.syncCustomSelect?.();
    }
    accountField.hidden = !show;
    account.disabled = !show || busy;
  };
  const updateAccount = () => {
    syncAccountOptions();
    if (!accountsReady) {
      accountField.hidden = agent.value !== 'claude';
      account.disabled = true;
      button.disabled = busy || agent.value === 'claude';
      return;
    }
    const list = accountsByAgent[agent.value] || [];
    const needsAccount = agent.value === 'claude' || list.length > 1;
    button.disabled = busy || (needsAccount && list.length === 0);
  };
  agent.addEventListener('change', updateAccount);
  updateAccount();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || button.disabled) return;
    busy = true;
    const meta = run.meta || {};
    const payload = { agent: agent.value, expectedOwner: rescueExpectedOwner(meta) };
    if (meta.sessionRescue?.token) payload.expectedGeneration = meta.sessionRescue.token;
    const model = form.elements.model.value.trim();
    if (model) payload.model = model;
    const recoveryNotes = {};
    for (const key of ['outcome', 'decisions', 'checks', 'failedHypotheses', 'nextStep']) {
      const text = form.elements[key]?.value.trim();
      if (text) recoveryNotes[key] = text;
    }
    if (Object.keys(recoveryNotes).length) payload.recoveryNotes = recoveryNotes;
    if (!accountField.hidden && account.value) {
      if (agent.value === 'claude') payload.claudeAccount = account.value;
      else payload.account = account.value;
    }
    form.querySelectorAll('input, textarea, orc-select, button').forEach(control => { control.disabled = true; });
    status.classList.remove('control-error');
    status.textContent = 'Stopping the old session, saving context and starting the replacement…';
    try {
      const response = await fetch(`/runs/${encodeURIComponent(run.id)}/rescue`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The replacement could not start.');
      status.textContent = 'Replacement started. Continue in Chat.';
      await refresh();
      const refreshedStatus = root.querySelector('[data-rescue-status]');
      if (refreshedStatus) {
        refreshedStatus.classList.remove('control-error');
        refreshedStatus.textContent = 'Replacement started. Continue in Chat.';
      }
    } catch (error) {
      status.textContent = error.message || 'Could not reach Orc. Refresh Run settings to check whether the session changed.';
      status.classList.add('control-error');
      busy = false;
      form.querySelectorAll('input, textarea, orc-select, button').forEach(control => { control.disabled = false; });
      updateAccount();
    }
  });
  try {
    const response = await fetch('/api/config', { cache: 'no-store', headers: { 'X-Orc-Config-Scope': 'slim' } });
    if (!response.ok) throw new Error('Could not load accounts.');
    const config = await response.json();
    accountsByAgent = agentAccountsMap(config);
    namesByAgent = agentAccountNamesMap(config);
    accountsReady = true;
  } catch {
    account.replaceChildren(new Option('Accounts unavailable. Reopen Run settings to retry.', '', true, true));
    account.syncCustomSelect?.();
  }
  updateAccount();
}
