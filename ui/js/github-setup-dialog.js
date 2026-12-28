// Set up GitHub… on the Ship bar, for a project with no origin remote: pick
// who owns the repository, name it, and Orc creates it and pushes the default
// branch. The server reads the project from the run (POST /api/github-setup),
// so nothing here names a folder.
import { githubFields, githubSetupRequest } from './github-fields.js';
import { el, shipDialog } from './ship-dialog.js';

/**
 * Open the dialog in `doc` for the run `run`.
 * offer: { project, name, branch, next } from the bar's own action.
 * changed() runs once the dialog closes if the project gained its repository.
 */
export function openGithubSetupDialog(doc, { run, offer, opener = null, changed }) {
  const host = doc.defaultView;
  const computer = host.ORC_LINK_VIEW || host.ORC_INSTANCE?.linkView ? offer.computer : null;
  const { dialog, form, body, cancel, go, say, hold } = shipDialog(doc, {
    id: 'orc-github-setup-dialog', title: 'Set up GitHub', opener,
    lead: `${offer.project} is only on ${computer || 'this device'}.`,
  });
  body.className = 'orc-gh-body';
  let created = false;    // the repository exists; only the rest is left
  const github = githubFields(doc, {
    names: [{ label: 'Repository name', value: offer.name }], values: { run }, computer,
    visibilityLabel: 'Who can see it', changed: sync, say,
  });
  github.node.append(el(doc, 'p', { className: 'orc-gh-after', text: `Pushes ${offer.branch} as it is now. ${offer.next
    ? `This run's changes follow when you press ${offer.next}.` : 'This run\'s changes stay out until you push them.'}` }));
  body.append(github.node, github.help);

  function sync() {
    form.querySelector('.orc-sd-lead').hidden = created;
    if (created) github.node.hidden = true;
    go.hidden = github.waiting();
    go.textContent = github.next() || (created ? `Push ${offer.branch} again` : `Create and push ${offer.branch}`);
    go.disabled = !github.next() && !created && !github.usable();
  }

  async function create() {
    const answer = github.answer();
    const error = await hold(created ? `Pushing ${offer.branch}…` : 'Creating the repository and pushing…', async () => {
      await githubSetupRequest('create', { run, owner: answer.owner, name: answer.names[0], private: answer.private });
      created = true;
    });
    if (!error) return;
    if (error.created && !created) {
      // The name is settled now: a retry finishes this repository.
      created = true;
      cancel.textContent = 'Close';
    }
    sync();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (go.disabled || go.hidden) return;
    if (!github.next()) return void create();
    go.disabled = true;
    github.takeNext();
  });
  dialog.addEventListener('close', () => {
    github.stop();
    if (created) changed();
  });
  sync();
  dialog.showModal();
  github.focus();
  github.load();
  return dialog;
}
