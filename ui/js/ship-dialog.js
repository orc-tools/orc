// The modal the Ship bar opens over the app: Merge to another branch… and Set
// up GitHub…. The bar sits in a frame inside Chat, so each dialog is drawn into
// the page around it (same origin) and covers the whole app, not just the
// bar's strip. This is what they share: the look, the footer, and how a modal
// waits for its request.

const STYLE = `
.orc-sd-dialog { width: min(520px, calc(100vw - 32px)); box-sizing: border-box; margin: auto;
  padding: 20px 22px; border: 1px solid var(--border, #3b4540); border-radius: var(--dialog-radius, 12px);
  background: var(--panel, #16181b); color: var(--text, #c7cfca);
  font: 400 14px/1.5 var(--orc-font-sans, Inter, -apple-system, sans-serif); }
.orc-sd-dialog::backdrop { background: rgb(0 0 0 / .45); }
.orc-sd-dialog h2 { margin: 0 0 4px; font-size: 18px; line-height: 1.3; font-weight: 600;
  color: var(--heading, #e0e5e2); }
.orc-sd-lead { margin: 0 0 14px; color: var(--muted-strong, #a9b2ac); }
.orc-sd-dialog label.orc-sd-label { display: block; margin: 14px 0 6px; font-weight: 600; font-size: 13px;
  color: var(--heading, #e0e5e2); }
.orc-sd-dialog input[type="text"] { box-sizing: border-box; width: 100%; min-height: 40px; padding: 6px 10px;
  border: 1px solid var(--border, #3b4540); border-radius: 8px; background: var(--bg, #1a1c20);
  color: var(--heading, #e0e5e2); font: 14px/1.4 var(--orc-font-mono, ui-monospace, monospace); }
.orc-sd-dialog input[type="text"]:focus-visible { outline: 2px solid var(--focus, var(--green, #9dc76b));
  outline-offset: 1px; }
.orc-sd-dialog button:focus-visible { outline: 2px solid var(--focus, var(--green, #9dc76b));
  outline-offset: 2px; }
.orc-sd-foot { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
  margin-top: 18px; }
.orc-sd-note { font-size: 13px; color: var(--muted-strong, #a9b2ac); }
.orc-sd-note:empty { display: none; }
.orc-sd-note[data-error] { color: var(--red-text, var(--red, #e87878)); }
.orc-sd-buttons { display: flex; gap: 8px; margin-left: auto; }
.orc-sd-dialog button.orc-sd-cancel, .orc-sd-dialog button.orc-sd-go { min-height: 36px; padding: 0 14px;
  border-radius: 8px; font: 500 14px/1 var(--orc-font-sans, Inter, sans-serif); cursor: var(--orc-cursor-pointer, pointer); }
.orc-sd-dialog button.orc-sd-cancel { border: 1px solid var(--border, #3b4540); background: transparent;
  color: var(--heading, #e0e5e2); }
.orc-sd-dialog button.orc-sd-go { border: 1px solid var(--green, #9dc76b); background: var(--green, #9dc76b);
  color: var(--bg, #16200f); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orc-sd-dialog button.orc-sd-go:disabled { opacity: .6; cursor: default; }
`;

export function el(doc, tag, props = {}, children = []) {
  const node = doc.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === 'text') node.textContent = value;
    else if (key === 'className') node.className = value;
    else node.setAttribute(key, value);
  });
  children.forEach(child => node.appendChild(child));
  return node;
}

export function addStyle(doc, id, text) {
  if (!doc.getElementById(id)) doc.head.appendChild(el(doc, 'style', { id, text }));
}

/**
 * An unopened modal in `doc` with a heading, an optional lead line, an empty
 * `body` for its fields, and a footer with `note`, Cancel and `go`.
 * say(text, error) writes the footer note. hold(text, work) keeps the modal
 * open while `work` runs, closes it on success, and otherwise shows the
 * error's message and returns the error.
 */
export function shipDialog(doc, { id, title, lead = '', opener = null }) {
  doc.getElementById(id)?.remove();
  addStyle(doc, 'orc-ship-dialog-style', STYLE);
  const dialog = el(doc, 'dialog', { id, className: 'orc-sd-dialog', 'aria-labelledby': `${id}-title` });
  const form = el(doc, 'form', { method: 'dialog' });
  form.appendChild(el(doc, 'h2', { id: `${id}-title`, text: title }));
  if (lead) form.appendChild(el(doc, 'p', { className: 'orc-sd-lead', text: lead }));
  const body = el(doc, 'div');
  const note = el(doc, 'p', { className: 'orc-sd-note', role: 'status', 'aria-live': 'polite' });
  const cancel = el(doc, 'button', { type: 'button', className: 'orc-sd-cancel', text: 'Cancel' });
  const go = el(doc, 'button', { type: 'submit', className: 'orc-sd-go', translate: 'no' });
  form.append(body, el(doc, 'div', { className: 'orc-sd-foot' },
    [note, el(doc, 'div', { className: 'orc-sd-buttons' }, [cancel, go])]));
  dialog.appendChild(form);
  doc.body.appendChild(dialog);

  // While a request is on its way, Cancel and Escape wait: closing would not
  // stop it, only hide what it did.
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

  const say = (text, error = false) => {
    note.toggleAttribute('data-error', error);
    note.textContent = text;
  };
  const hold = async (text, work) => {
    busy = go.disabled = cancel.disabled = true;
    say(text);
    try {
      await work();
    } catch (error) {
      busy = go.disabled = cancel.disabled = false;
      say(error?.message || 'That did not work. Try again.', true);
      return error;
    }
    busy = false;
    close();
    return null;
  };
  return { dialog, form, body, note, cancel, go, say, hold };
}
