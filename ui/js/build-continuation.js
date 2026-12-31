import { $, esc, toast } from './core.js';
import { launchLaptops, openLaptop } from './linked-runs.js';
import { postLinked } from './linked-launch.js';
import { refresh } from './panel-navigation.js';

const destinations = () => launchLaptops.filter(item => !item.current && !item.thisDevice && !item.connect && item.href);

export function canContinueBuild(id, meta) {
  return !id.startsWith('@') && meta.status === 'running' && meta.phase === 'build'
    && launchLaptops.some(item => item.current && item.thisDevice) && destinations().length > 0;
}

function count(number, noun, plural = noun + 's') {
  return number + ' ' + (number === 1 ? noun : plural);
}

function previewHtml(data) {
  const { summary, project, base, messages, decisions, excludedText } = data;
  const paths = summary.paths.map(esc).join('\n');
  const omissions = [summary.excluded && count(summary.excluded, 'new file'),
    excludedText && count(excludedText, 'text entry', 'text entries')].filter(Boolean);
  return `<p><strong>${esc(project)}</strong> · New worktree from <code>${esc(base.slice(0, 8))}</code></p>
    <p><strong>Goes with you</strong><br>The task, ${count(decisions, 'decision')} and ${count(messages, 'recent message')}.<br>
    ${count(summary.commits, 'commit')} · ${summary.staged} staged · ${count(summary.edits, 'unstaged edit')} · ${count(summary.new, 'new file')}</p>
    ${paths ? `<details><summary>Review ${count(summary.paths.length, 'file')}</summary><pre>${paths}</pre></details>` : ''}
    <p><strong>Stays here</strong><br>Ignored files, detected secrets, credentials, attachments, running processes and approvals.
    ${omissions.length ? `Orc excluded ${omissions.join(' and ')} for privacy.` : ''}</p>
    <p>This copy becomes read-only. ${esc(data.name)} uses its own ${esc(data.agent)} account, runs fresh checks and waits for manual Ship. No branch is pushed.</p>`;
}

let generation = 0;

export function previewContinuation(runId, title) {
  const dialog = $('continue-build-dialog');
  const picker = $('continue-build-target');
  const preview = $('continue-build-preview');
  const submit = $('continue-build-confirm');
  const cancel = $('continue-build-cancel');
  const status = $('continue-build-status');
  const choices = destinations();
  if (!choices.length) return toast('Link a computer first.');
  $('continue-build-title').textContent = title;
  const first = (choices.find(item => !item.asleep) || choices[0]).id;
  picker.innerHTML = choices.map(c => `<option value="${esc(c.id)}"${c.id === first ? ' selected' : ''}>${esc(c.name)}${c.asleep ? ' · Asleep' : ''}${c.headless ? ' · Headless' : ''}</option>`).join('');
  picker.disabled = false;
  cancel.textContent = 'Cancel';
  cancel.onclick = () => dialog.close();
  let paused = false;
  const resumeHint = 'Paused here. To keep working on this machine, choose Resume run in the run menu.';
  dialog.addEventListener('close', () => {
    generation++;
    const row = [...document.querySelectorAll('#list .run')].find(item => item.dataset.id === runId);
    row?.querySelector('.run-link')?.focus({ preventScroll: true });
  }, { once: true });

  async function load(pauseTurn = null) {
    const current = ++generation;
    preview.hidden = true;
    submit.disabled = true;
    submit.textContent = pauseTurn === null ? 'Move build' : 'Pausing…';
    status.removeAttribute('data-error');
    status.textContent = pauseTurn === null ? 'Checking the project and destination…' : 'Waiting for the agent to stop…';
    // The select rebuilds its options in a mutation observer.
    await Promise.resolve();
    if (current !== generation) return;
    const target = picker.value || first;
    const computer = choices.find(item => item.id === target);
    try {
      if (!computer) throw new Error('Choose a linked computer and retry.');
      if (pauseTurn !== null) {
        picker.disabled = true;
        cancel.textContent = 'Close';
        try {
          await postLinked('continue/pause', { runId, target, turn: pauseTurn }, computer.name);
          paused = true;
        } finally {
          if (current === generation) picker.disabled = false;
          refresh({ force: true });
        }
        if (current !== generation) return;
        status.textContent = 'Run paused. Checking local changes…';
      }
      const data = await postLinked('continue/preview', { runId, target }, computer.name);
      if (current !== generation || target !== picker.value) return;
      paused = data.paused;
      if (data.pauseTurn != null) {
        status.textContent = 'Pause the agent to review its latest changes. Nothing moves until you confirm. If you cancel after pausing, the run stays paused here.';
        submit.textContent = 'Pause and preview';
        submit.disabled = false;
        submit.onclick = () => {
          if (!submit.disabled && current === generation && target === picker.value) load(data.pauseTurn);
        };
        return;
      }
      preview.innerHTML = previewHtml(data);
      preview.hidden = false;
      status.textContent = paused ? resumeHint : '';
      cancel.textContent = 'Cancel';
      submit.textContent = data.name.length > 18 ? 'Move build' : 'Move to ' + data.name;
      submit.disabled = false;
      submit.onclick = async () => {
        if (submit.disabled || current !== generation || target !== picker.value) return;
        submit.disabled = picker.disabled = true;
        cancel.textContent = 'Close';
        status.textContent = 'Verifying the build on ' + data.name + '…';
        const { requestId, proof, expires } = data;
        try {
          const moved = await postLinked('continue/confirm', { runId, target, requestId, proof, expires, confirmed: true }, data.name);
          if (current === generation) dialog.close();
          toast('Continued on ' + moved.name, { description: 'Open the new run from Chat.' });
        } catch (error) {
          if (current === generation) dialog.close();
          toast('Check the transfer in Chat', { tone: 'error', description: error.message });
        } finally {
          await refresh({ force: true });
        }
      };
    } catch (error) {
      if (current !== generation) return;
      status.textContent = paused ? `${error.message} ${resumeHint}` : error.message;
      status.setAttribute('data-error', '');
      submit.textContent = 'Retry preview';
      submit.disabled = false;
      submit.onclick = () => load();
    }
  }
  picker.onchange = () => load();
  dialog.show();
  load();
}

export function syncContinuation(root, run) {
  const { continuation: moved, continuedFrom, continuationImport: importing, continuationStart: firstTurn } = run.meta;
  const info = moved || continuedFrom;
  const row = root.querySelector('.chat-continuation');
  root.querySelector('.newconv-prompt').hidden = Boolean(moved || importing || firstTurn);
  row.hidden = !info && !importing;
  if (row.hidden) return;
  const pending = moved?.state === 'pending';
  const label = importing ? (run.meta.status === 'failed' ? 'Transfer failed' : 'Receiving build')
    : pending ? 'Waiting for ' + moved.name : (moved ? 'Continued on ' : 'Continued from ') + info.name;
  const detail = firstTurn ? 'Your files are here. Start the agent on this computer to continue.'
    : pending ? 'Check the transfer before resuming work.' : importing ? 'Keep the original until Orc confirms the transfer.'
    : moved ? 'This copy is read-only. Your branch and local files are still here.' : 'Fresh checks and manual Ship apply here.';
  const key = JSON.stringify([label, detail, info?.runId, info?.target]);
  if (row.dataset.key === key) return;
  row.dataset.key = key;
  row.innerHTML = `<div><strong>${esc(label)}</strong><div class="chat-follow-row-meta">${esc(detail)}</div></div>
    ${importing ? '' : `<orc-button variant="ghost" size="compact">${firstTurn ? 'Start build' : pending ? 'Check transfer' : moved ? 'Open build' : 'Open original'}</orc-button>`}`;
  if (importing) return;
  const button = row.querySelector('orc-button');
  button.onclick = async () => {
    if (!pending && !firstTurn) {
      const computer = launchLaptops.find(item => item.peerId === info.target);
      const hash = '#' + encodeURIComponent(info.runId) + '/__chat__';
      if (computer?.current) location.hash = hash;
      else await openLaptop(computer?.id || info.target, hash, {});
      return;
    }
    button.disabled = true;
    try {
      await postLinked(firstTurn ? 'continue/start' : 'continue/recover', { runId: run.id }, info.name);
    } catch (error) {
      toast('Transfer status', { description: error.message });
    } finally {
      button.disabled = false;
      await refresh({ force: true });
    }
  };
}
