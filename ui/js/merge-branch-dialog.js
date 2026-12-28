// The Ship bar's branch modal: Merge to another branch… and, in a project
// that asks which branch on every run, Merge to branch….
import { addStyle, el, shipDialog } from './ship-dialog.js';

const STYLE = `
.orc-mb-recent { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; }
.orc-mb-recent-title { margin-right: 2px; font-size: 13px; color: var(--muted-strong, #a9b2ac); }
.orc-mb-chip { padding: 4px 10px; border: 1px solid var(--border, #3b4540); border-radius: 999px;
  background: var(--chip, #29312c); color: var(--text, #c7cfca); cursor: var(--orc-cursor-pointer, pointer);
  font: 500 12px/1.4 var(--orc-font-mono, ui-monospace, monospace); }
.orc-mb-chip:hover { border-color: var(--green, #9dc76b); }
.orc-mb-chip[aria-pressed="true"] { border-color: var(--green, #9dc76b); color: var(--green-text, var(--green, #9dc76b));
  background: color-mix(in srgb, var(--green, #9dc76b) 10%, var(--panel, #16181b)); }
.orc-mb-pin { display: flex; gap: 8px; align-items: center; margin-top: 12px; font-size: 13px;
  color: var(--muted-strong, #a9b2ac); }
`;

// What the go button says for a branch name: the merge it starts, in the
// words of the project's Ship action, or, when the modal only points the run
// at a branch, Use branch.
const GO_LABELS = { merge: 'Merge', 'merge-and-push': 'Merge and push', yeet: 'Yeet it' };
export function goLabel(branch, merges, shipAction = 'merge') {
  const name = String(branch || '').trim();
  if (!merges) return 'Use branch';
  const verb = GO_LABELS[shipAction] || GO_LABELS.merge;
  return name ? `${verb} to ${name}` : verb;
}

/**
 * Open the branch modal in `doc`.
 * offer: { branches, recent, current, ask, project, merge }
 * submit(branch, pin) returns a promise; a rejection shows its message in
 * the modal, and the modal closes once it resolves.
 */
export function openMergeBranchDialog(doc, { offer = {}, opener = null, submit }) {
  addStyle(doc, 'orc-merge-branch-dialog-style', STYLE);
  const merges = !!offer.merge;
  const ask = !!offer.ask;
  const recent = Array.isArray(offer.recent) ? offer.recent : [];
  const { dialog, form, body, go, say, hold } = shipDialog(doc, {
    id: 'orc-merge-branch-dialog', title: 'Merge this run into', opener,
    lead: ask ? `${offer.project || 'This project'} asks which branch on every run.` : '',
  });
  body.appendChild(el(doc, 'label', { className: 'orc-sd-label', for: 'orc-mb-branch', text: 'Branch' }));
  const input = el(doc, 'input', {
    id: 'orc-mb-branch', type: 'text', name: 'branch', required: '', autocomplete: 'off',
    spellcheck: 'false', translate: 'no', list: 'orc-mb-branches', placeholder: offer.current || 'main',
  });
  // Asking every run starts on the last branch, so one press keeps it.
  if (ask && offer.current) input.value = offer.current;
  body.appendChild(input);
  body.appendChild(el(doc, 'datalist', { id: 'orc-mb-branches' },
    (offer.branches || []).map(name => el(doc, 'option', { value: name }))));
  const chips = recent.map(name => el(doc, 'button', {
    type: 'button', className: 'orc-mb-chip', 'data-branch': name, translate: 'no', text: name,
  }));
  if (chips.length) {
    body.appendChild(el(doc, 'div', { className: 'orc-mb-recent', role: 'group', 'aria-label': 'Recent branches' },
      [el(doc, 'span', { className: 'orc-mb-recent-title', text: 'Recent' }), ...chips]));
  }
  let pin = null;
  if (!ask) {
    pin = el(doc, 'input', { type: 'checkbox', name: 'pin' });
    body.appendChild(el(doc, 'label', { className: 'orc-mb-pin' },
      [pin, doc.createTextNode(`Pin it for every run in ${offer.project || 'this project'}`)]));
  }
  if (ask) say('Picked first next time.');

  const sync = () => {
    const value = input.value.trim();
    go.textContent = goLabel(value, merges, offer.merge?.shipAction);
    chips.forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.branch === value)));
  };
  chips.forEach(chip => chip.addEventListener('click', () => {
    input.value = chip.dataset.branch;
    sync();
    input.focus();
  }));
  input.addEventListener('input', sync);
  sync();

  form.addEventListener('submit', event => {
    event.preventDefault();
    const branch = input.value.trim();
    if (!branch || go.disabled) return;
    hold('Saving…', () => submit(branch, !!pin?.checked));
  });
  dialog.showModal();
  input.focus();
  // The caret goes after the last branch, so typing edits it rather than
  // replacing a highlighted name.
  input.setSelectionRange(input.value.length, input.value.length);
  return dialog;
}
