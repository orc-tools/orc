// One dialog for a change that someone could regret: it names the change, says
// what it does and waits for the button that says so.
import { $ } from './core.js';

// Resolves true only for the confirm button. Cancel, Escape and any other close resolve false.
// `picture` is the address of a face to show beside the words, and `danger: false` is for a change that takes nothing away.
export function confirmChange({ heading, text, ok, picture = '', danger = true }) {
  const dialog = $('account-confirm-dialog');
  dialog.setAttribute('heading', heading);
  const words = $('account-confirm-desc');
  words.textContent = text;
  if (picture) {
    const face = Object.assign(new Image(48, 48), { className: 'confirm-face', alt: '', referrerPolicy: 'no-referrer', src: picture });
    face.onerror = () => face.remove();
    words.prepend(face);
  }
  $('account-confirm-ok').textContent = ok;
  $('account-confirm-ok').classList.toggle('danger', danger);
  return new Promise(resolve => {
    let confirmed = false;
    $('account-confirm-ok').onclick = () => { confirmed = true; dialog.close(); };
    $('account-confirm-cancel').onclick = () => dialog.close();
    dialog.addEventListener('close', () => resolve(confirmed), { once: true });
    dialog.show();
  });
}
