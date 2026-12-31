// What Settings › Projects does with one repo: start a run in it, give it
// another name in Orc, and keep it out of the switcher.
import { refreshProjectNames, setNewConvPendingProject } from './activity.js';
import { normPath } from './config-data.js';
import { announce, esc, toast } from './core.js';
import { projectName } from './settings.js';

async function post(url, body, problem) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const answer = await response?.json().catch(() => ({})) || {};
  if (!response?.ok) throw new Error(answer.error || problem);
  return answer;
}

/** Whether `project` is kept out of the switcher. */
export const projectHidden = (project, ui) => (ui?.hiddenProjects || []).some(path => normPath(path) === normPath(project.configKey || project.path));

export const projectActionsHtml = hidden => `<div class="project-detail-acts">
    <orc-button type="button" variant="ghost" size="compact" data-project-act="run">New run</orc-button>
    <orc-button type="button" variant="ghost" size="compact" data-project-act="rename">Rename</orc-button>
    <orc-button type="button" variant="ghost" size="compact" data-project-act="${hidden ? 'show' : 'hide'}" title="${hidden ? 'Put it back in Switch project' : 'Take it out of Switch project. Its runs stay.'}">${hidden ? 'Show' : 'Hide'}</orc-button>
  </div>`;

function rename(project, settled) {
  const was = projectName(project), dialog = document.createElement('orc-dialog');
  dialog.id = 'project-rename-dialog';
  dialog.setAttribute('heading', 'Rename project');
  dialog.innerHTML = `<form id="project-rename-form">
      <input id="project-rename-name" type="text" aria-label="Project name" aria-describedby="project-rename-status" maxlength="100" autocomplete="off" value="${esc(was)}">
      <p id="project-rename-status" role="status">Only the name in Orc changes. The folder and GitHub repository keep their names.</p>
    </form>
    <div id="project-rename-actions" slot="footer"><orc-button variant="ghost" size="compact">Cancel</orc-button><orc-button variant="primary" size="compact">Rename</orc-button></div>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form'), input = dialog.querySelector('input'), status = dialog.querySelector('p');
  const [cancel, keep] = dialog.querySelectorAll('orc-button');
  cancel.onclick = () => dialog.close();
  keep.onclick = () => form.requestSubmit();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  form.onsubmit = async event => {
    event.preventDefault();
    if (keep.disabled) return;
    const name = input.value.trim();
    if (name === was) {
      dialog.close();
      return;
    }
    input.disabled = keep.disabled = true;
    try {
      if (!name) throw new Error('Enter a name.');
      // A change still unsaved holds the old name, and would put it back.
      await settled();
      await post('/api/chat-settings/rename-project', { project: project.path, name }, 'Could not rename this project. Try again.');
      dialog.close();
      announce(`Renamed the project to ${name}`);
      refreshProjectNames().catch(() => toast('Name saved. Reload Orc to refresh the switcher.'));
    } catch (error) {
      status.dataset.error = '';
      status.textContent = error.message;
      input.disabled = keep.disabled = false;
      input.focus();
    }
  };
  dialog.show();
  input.focus();
  input.select();
}

/** Wires the buttons in `head`. `settled()` waits for any change on the page to be saved, and `reload()` draws the page again. */
export function wireProjectActions(head, project, { settled, reload }) {
  async function hide(button, hidden) {
    button.disabled = true;
    try {
      await settled();
      await post('/api/campaigns/projects/hide', { project: project.path, hidden }, 'Could not save the change. Try again.');
      window.dispatchEvent(new CustomEvent('orc:projects-hidden'));
      announce(hidden ? 'Project hidden from the switcher.' : 'Project shown in the switcher again.');
      await reload();
    } catch (error) {
      toast(error.message, { tone: 'error' });
      button.disabled = false;
    }
  }
  head?.addEventListener('click', event => {
    const button = event.target.closest('[data-project-act]'), act = button?.dataset.projectAct;
    if (act === 'run') {
      setNewConvPendingProject(project.key || project.path);
      location.hash = '#new';
    } else if (act === 'rename') rename(project, settled);
    else if (act) hide(button, act === 'hide');
  });
}
