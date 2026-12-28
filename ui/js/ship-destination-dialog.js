// What should Ship when done do? For a project with no remote yet: a new
// GitHub repository, that and a Cloudflare site, or this device only. It saves
// the answer and creates nothing; the build that ships does that
// (ui/ship_destination.py).
import { githubFields } from './github-fields.js';
import { addStyle, el, shipDialog } from './ship-dialog.js';
import { destinationRequest, listNames } from './ship-when-done.js';

const CLOUDFLARE_SETTINGS = '#settings/account/cloudflare';

const STYLE = `
.orc-dest-choices { display: grid; gap: 8px; margin: 0 0 18px; padding: 0; border: 0; min-width: 0; }
.orc-dest-choice { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border-radius: 8px;
  border: 1px solid var(--border, #3b4540); background: var(--bg, #1a1c20); cursor: var(--orc-cursor-pointer, pointer); }
.orc-dest-choice:hover { border-color: var(--control-border, var(--border, #3b4540)); }
.orc-dest-choice:has(:checked) { background: color-mix(in srgb, var(--accent, #78a9c2) 12%, transparent);
  border-color: color-mix(in srgb, var(--accent, #78a9c2) 45%, var(--border, #3b4540)); }
.orc-dest-choice:has(:focus-visible) { outline: 2px solid var(--focus, var(--green, #9dc76b)); outline-offset: 2px; }
.orc-dest-choice:has(:disabled) { opacity: .65; cursor: not-allowed; }
.orc-dest-choice input { appearance: none; -webkit-appearance: none; display: grid; place-items: center; flex: none;
  box-sizing: border-box; width: 16px; height: 16px; margin: 2px 0 0; border-radius: 999px;
  border: 1.5px solid var(--control-border, var(--muted, #707a73)); background: none; outline: none; cursor: inherit; }
.orc-dest-choice input:checked { border-color: var(--accent, #78a9c2); }
.orc-dest-choice input:checked::after { content: ""; width: 8px; height: 8px; border-radius: 999px;
  background: var(--accent, #78a9c2); }
.orc-dest-choice span { display: block; min-width: 0; }
.orc-dest-choice .orc-dest-title { font-weight: 600; line-height: 1.4; color: var(--heading, #e0e5e2); }
.orc-dest-choice .orc-dest-hint { font-size: 13px; color: var(--muted-strong, #a9b2ac); }
.orc-dest-stopped { margin: 0 0 14px; font-size: 13px; text-wrap: pretty; color: var(--red-text, var(--red, #e87878)); }
.orc-dest-note { margin: 14px 0 0; font-size: 13px; color: var(--muted-strong, #a9b2ac); text-wrap: pretty; }
`;

/**
 * Ask in `doc` where the projects in `view` (the route's answer) ship, for
 * `target`: { run } or { repo }. `verb` is what the button that saves says,
 * and `stopped` why the last build could not go there.
 * A project whose repository is already there keeps it: only the rest is asked.
 * Resolves with the saved view, or null when the person cancels.
 */
export function askDestination(doc, { target, view, verb, stopped = '', opener = null }) {
  addStyle(doc, 'orc-ship-destination-style', STYLE);
  const { projects, local, cloudflare, linkedComputer } = view;
  const canSetUpGithub = local || !!linkedComputer;
  const computer = linkedComputer || 'this device';
  const several = projects.length > 1;
  const names = listNames(projects.map(project => project.name));
  const unmade = projects.filter(project => !project.repository);
  const made = projects.filter(project => project.repository);
  const kept = made.map(project => `${project.name} is already on GitHub as ${project.repository}, and ${project.private ? 'private' : 'public'}.`).join(' ');
  const { dialog, form, body, go, say, hold } = shipDialog(doc, {
    id: 'orc-ship-destination-dialog', title: 'What should Ship when done do?', opener,
    lead: `${kept || `${names} ${several ? 'are' : 'is'} only on ${computer}.`} Pick where ${several ? 'their builds go' : 'its build goes'}.`,
  });
  body.className = 'orc-gh-body';
  const chosen = projects.find(project => project.chosen)?.chosen;
  const start = !canSetUpGithub ? 'device'
    : chosen ? (local && chosen.cloudflare ? 'cloudflare' : chosen.github ? 'github' : 'device')
      : local && cloudflare.state === 'ready' ? 'cloudflare' : 'github';
  const repositories = unmade.length > 1 ? 'repositories' : 'repository';
  const creates = unmade.length ? `Creates the ${repositories}, merges` : 'Merges';
  const radios = [
    ['cloudflare', 'Put it on GitHub and deploy to Cloudflare', `${creates}, pushes, then puts the site live`],
    ['github', 'Put it on GitHub', `${creates} and pushes`],
    ['device', `Keep it on ${computer}`, linkedComputer ? 'Merges to main without publishing' : 'Merges to main here and publishes nothing'],
  ].map(([value, title, hint]) => {
    const input = el(doc, 'input', { type: 'radio', name: 'destination', value, 'aria-describedby': `orc-dest-${value}` });
    input.checked = value === start;
    input.disabled = value === 'cloudflare' ? !local : value === 'github' && !canSetUpGithub;
    input.addEventListener('change', sync);
    return el(doc, 'label', { className: 'orc-dest-choice' }, [input, el(doc, 'span', {}, [
      el(doc, 'span', { className: 'orc-dest-title', text: title }),
      el(doc, 'span', { className: 'orc-dest-hint', id: `orc-dest-${value}`, text: hint }),
    ])]);
  });
  // With every repository there, nothing is left to name.
  const github = unmade.length ? githubFields(doc, {
    computer: linkedComputer,
    names: unmade.map(project => ({
      label: several ? `Repository name for ${project.name}` : 'Repository name',
      value: project.chosen?.github?.split('/')[1] || project.suggestedName,
    })),
    picked: { owner: chosen?.github?.split('/')[0], private: chosen?.github ? chosen.private : true },
    visibilityLabel: `Who can see the ${repositories}`, changed: sync, say,
  }) : null;
  const note = el(doc, 'p', { className: 'orc-dest-note' });
  if (stopped) body.append(el(doc, 'p', { className: 'orc-dest-stopped', text: stopped }));
  body.append(el(doc, 'fieldset', { className: 'orc-dest-choices', 'aria-label': 'Where it goes' }, radios),
    ...github ? [github.node, github.help] : [], note);

  const picked = () => form.elements.destination.value;
  const connecting = () => picked() === 'cloudflare' && cloudflare.state !== 'ready';

  function sync() {
    const choice = picked();
    const naming = github && choice !== 'device' && !connecting();
    if (github) {
      github.node.hidden = !naming || !github.ready();
      github.help.hidden = !naming || github.ready();
    }
    const later = unmade.length ? ' Nothing is created until the build ships.' : '';
    note.textContent = !canSetUpGithub ? 'Open Orc on the computer that holds this project to put it on GitHub.'
      : connecting() ? 'Orc needs your Cloudflare account to put the site live. Connect it in Settings, then come back and choose again.'
        : choice === 'cloudflare' ? `Deploys to the ${cloudflare.account} account on Cloudflare. Anyone with the link can open the site, even when the repository is private.${later}`
          : choice === 'github' ? later.trim() : '';
    note.hidden = !note.textContent;
    go.hidden = !!naming && github.waiting();
    go.textContent = connecting() ? 'Connect Cloudflare' : naming && github.next() || verb;
    go.disabled = !!naming && !github.next() && !github.usable();
  }

  return new Promise(resolve => {
    let saved = null;
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (go.disabled || go.hidden) return;
      if (connecting()) {
        dialog.close();
        doc.defaultView.location.hash = CLOUDFLARE_SETTINGS;
        return;
      }
      const usesGithub = picked() !== 'device';
      if (usesGithub && github?.next()) {
        go.disabled = true;
        github.takeNext();
        return;
      }
      const answer = github?.answer();
      hold('Saving…', async () => {
        saved = await destinationRequest('', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...target, choice: usesGithub ? 'github' : 'device',
            projects: projects.map(project => ({
              key: project.key, ...usesGithub && !project.repository && { name: answer.names[unmade.indexOf(project)] },
            })),
            ...usesGithub && answer && { owner: answer.owner, private: answer.private },
            ...usesGithub && { cloudflare: picked() === 'cloudflare' },
          }),
        });
      }).then(error => { if (error) sync(); });
    });
    dialog.addEventListener('close', () => {
      github?.stop();
      resolve(saved);
    });
    sync();
    dialog.showModal();
    form.querySelector('input[type="radio"]:checked').focus();
    if (canSetUpGithub) github?.load();
  });
}
