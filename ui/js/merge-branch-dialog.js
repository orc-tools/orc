// The Ship bar's branch modal: Merge to another branch… and, in a project
// that asks which branch on every run, Merge to branch…. The bar sits in a
// frame inside Chat, so it draws this into the page around it (same origin)
// and the modal covers the whole app, not just the bar's strip.

const STYLE_ID = 'orc-merge-branch-dialog-style';
const STYLE = `
.orc-mb-dialog { width: min(520px, calc(100vw - 32px)); box-sizing: border-box; margin: auto;
  padding: 20px 22px; border: 1px solid var(--border, #3b4540); border-radius: var(--dialog-radius, 12px);
  background: var(--panel, #16181b); color: var(--text, #c7cfca);
  font: 400 14px/1.5 var(--orc-font-sans, Inter, -apple-system, sans-serif); }
.orc-mb-dialog::backdrop { background: rgb(0 0 0 / .45); }
.orc-mb-dialog h2 { margin: 0 0 4px; font-size: 18px; line-height: 1.3; font-weight: 600;
  color: var(--heading, #e0e5e2); }
.orc-mb-lead { margin: 0 0 14px; color: var(--muted-strong, #a9b2ac); }
.orc-mb-dialog label.orc-mb-label { display: block; margin: 14px 0 6px; font-weight: 600; font-size: 13px;
  color: var(--heading, #e0e5e2); }
.orc-mb-dialog input[type="text"] { box-sizing: border-box; width: 100%; min-height: 40px; padding: 6px 10px;
  border: 1px solid var(--border, #3b4540); border-radius: 8px; background: var(--bg, #1a1c20);
  color: var(--heading, #e0e5e2); font: 14px/1.4 var(--orc-font-mono, ui-monospace, monospace); }
.orc-mb-dialog input[type="text"]:focus-visible { outline: 2px solid var(--focus, var(--green, #9dc76b));
  outline-offset: 1px; }
.orc-mb-recent { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; }
.orc-mb-recent-title { margin-right: 2px; font-size: 13px; color: var(--muted-strong, #a9b2ac); }
.orc-mb-chip { padding: 4px 10px; border: 1px solid var(--border, #3b4540); border-radius: 999px;
  background: var(--chip, #29312c); color: var(--text, #c7cfca); cursor: var(--orc-cursor-pointer, pointer);
  font: 500 12px/1.4 var(--orc-font-mono, ui-monospace, monospace); }
.orc-mb-chip:hover { border-color: var(--green, #9dc76b); }
.orc-mb-chip[aria-pressed="true"] { border-color: var(--green, #9dc76b); color: var(--green-text, var(--green, #9dc76b));
  background: color-mix(in srgb, var(--green, #9dc76b) 10%, var(--panel, #16181b)); }
.orc-mb-chip:focus-visible, .orc-mb-dialog button:focus-visible { outline: 2px solid var(--focus, var(--green, #9dc76b));
  outline-offset: 2px; }
.orc-mb-pin { display: flex; gap: 8px; align-items: center; margin-top: 12px; font-size: 13px;
  color: var(--muted-strong, #a9b2ac); }
.orc-mb-foot { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
  margin-top: 18px; }
.orc-mb-note { font-size: 13px; color: var(--muted-strong, #a9b2ac); }
.orc-mb-note:empty { display: none; }
.orc-mb-note[data-error] { color: var(--red-text, var(--red, #e87878)); }
.orc-mb-buttons { display: flex; gap: 8px; margin-left: auto; }
.orc-mb-dialog button.orc-mb-cancel, .orc-mb-dialog button.orc-mb-go { min-height: 36px; padding: 0 14px;
  border-radius: 8px; font: 500 14px/1 var(--orc-font-sans, Inter, sans-serif); cursor: var(--orc-cursor-pointer, pointer); }
.orc-mb-dialog button.orc-mb-cancel { border: 1px solid var(--border, #3b4540); background: transparent;
  color: var(--heading, #e0e5e2); }
.orc-mb-dialog button.orc-mb-go { border: 1px solid var(--green, #9dc76b); background: var(--green, #9dc76b);
  color: var(--bg, #16200f); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orc-mb-dialog button.orc-mb-go:disabled { opacity: .6; cursor: default; }
`;

function el(doc, tag, props = {}, children = []) {
  const node = doc.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === 'text') node.textContent = value;
    else if (key === 'className') node.className = value;
    else node.setAttribute(key, value);
  });
  children.forEach(child => node.appendChild(child));
  return node;
}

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
  const old = doc.getElementById('orc-merge-branch-dialog');
  if (old) old.remove();
  if (!doc.getElementById(STYLE_ID)) {
    doc.head.appendChild(el(doc, 'style', { id: STYLE_ID, text: STYLE }));
  }
  const merges = !!offer.merge;
  const ask = !!offer.ask;
  const recent = Array.isArray(offer.recent) ? offer.recent : [];
  const dialog = el(doc, 'dialog', {
    id: 'orc-merge-branch-dialog', className: 'orc-mb-dialog', 'aria-labelledby': 'orc-mb-title',
  });
  const form = el(doc, 'form', { method: 'dialog' });
  form.appendChild(el(doc, 'h2', { id: 'orc-mb-title', text: 'Merge this run into' }));
  if (ask) {
    form.appendChild(el(doc, 'p', {
      className: 'orc-mb-lead', text: `${offer.project || 'This project'} asks which branch on every run.`,
    }));
  }
  form.appendChild(el(doc, 'label', { className: 'orc-mb-label', for: 'orc-mb-branch', text: 'Branch' }));
  const input = el(doc, 'input', {
    id: 'orc-mb-branch', type: 'text', name: 'branch', required: '', autocomplete: 'off',
    spellcheck: 'false', translate: 'no', list: 'orc-mb-branches', placeholder: offer.current || 'main',
  });
  // Asking every run starts on the last branch, so one press keeps it.
  if (ask && offer.current) input.value = offer.current;
  form.appendChild(input);
  form.appendChild(el(doc, 'datalist', { id: 'orc-mb-branches' },
    (offer.branches || []).map(name => el(doc, 'option', { value: name }))));
  const chips = recent.map(name => el(doc, 'button', {
    type: 'button', className: 'orc-mb-chip', 'data-branch': name, translate: 'no', text: name,
  }));
  if (chips.length) {
    form.appendChild(el(doc, 'div', { className: 'orc-mb-recent', role: 'group', 'aria-label': 'Recent branches' },
      [el(doc, 'span', { className: 'orc-mb-recent-title', text: 'Recent' }), ...chips]));
  }
  let pin = null;
  if (!ask) {
    pin = el(doc, 'input', { type: 'checkbox', name: 'pin' });
    form.appendChild(el(doc, 'label', { className: 'orc-mb-pin' },
      [pin, doc.createTextNode(`Pin it for every run in ${offer.project || 'this project'}`)]));
  }
  const note = el(doc, 'p', { className: 'orc-mb-note', role: 'status', 'aria-live': 'polite',
    text: ask ? 'Picked first next time.' : '' });
  const cancel = el(doc, 'button', { type: 'button', className: 'orc-mb-cancel', text: 'Cancel' });
  const go = el(doc, 'button', { type: 'submit', className: 'orc-mb-go', translate: 'no' });
  form.appendChild(el(doc, 'div', { className: 'orc-mb-foot' },
    [note, el(doc, 'div', { className: 'orc-mb-buttons' }, [cancel, go])]));
  dialog.appendChild(form);
  doc.body.appendChild(dialog);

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

  // While a pick is on its way, Cancel and Escape wait: closing would not
  // stop the request, only hide what it did.
  let busy = false;
  const close = () => {
    if (!busy && dialog.open) dialog.close();
  };
  dialog.addEventListener('cancel', event => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    try { opener?.focus?.(); } catch {}
  });
  cancel.addEventListener('click', close);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const branch = input.value.trim();
    if (!branch || go.disabled) return;
    go.disabled = true;
    cancel.disabled = true;
    busy = true;
    note.removeAttribute('data-error');
    note.textContent = 'Saving…';
    Promise.resolve()
      .then(() => submit(branch, !!pin?.checked))
      .then(() => { busy = false; close(); })
      .catch(error => {
        busy = false;
        go.disabled = false;
        cancel.disabled = false;
        note.setAttribute('data-error', '');
        note.textContent = error?.message || `Could not use ${branch}.`;
      });
  });
  dialog.showModal();
  input.focus();
  // The caret goes after the last branch, so typing edits it rather than
  // replacing a highlighted name.
  input.setSelectionRange(input.value.length, input.value.length);
  return dialog;
}
