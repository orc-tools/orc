// The plugins this person's organization offers through Orc Connect. A new one
// asks once, in a toast that waits. Review opens the one screen that says what
// it is, where it comes from and that it updates by itself, and only Install
// there installs anything. An offer put off stays in Settings → Plugins.
import { esc } from './dom-text.js';
import { cloudAccountStatus, connectApi, loadCloud, publishCloud } from './connect-status.js';
import { loadStyle } from './lazy-css.js';
import { onLiveEvent } from './live-events.js';
import { quietNow } from './quiet.js';
import { toast } from './toast.js';

const asked = new Map();
let started = false;

export const pluginOffers = () => cloudAccountStatus()?.pluginOffers || [];
export const offeredBy = offer => offer.org ? `Offered by ${offer.org}` : 'Offered by your organization';

// A no this window could not save, sent again when it next hears from Orc.
const unsaved = new Set();
async function putOff(id) {
  try {
    publishCloud(await connectApi('/plugin-dismiss', { id }));
  } catch { unsaved.add(id); }
}

function ask(offer) {
  // What closed the toast: its own buttons, or someone putting it off.
  let taken = false;
  const handle = toast(`Install ${offer.name}?`, {
    description: `${offer.org || 'Your organization'} offers it to its members. It updates automatically. Find it later in Settings → Plugins.`,
    duration: Infinity,
    actions: [
      { label: 'Review', onClick() { taken = true; reviewPluginOffer(offer.id); } },
      { label: 'Not now' },
    ],
    onDismiss() {
      asked.delete(offer.id);
      if (!taken) putOff(offer.id);
    },
  });
  asked.set(offer.id, () => { taken = true; handle.dismiss(); });
}

// Offers this window has already put on screen, so closing Review after a
// failed install doesn't bring the toast straight back.
const seen = new Set();
function sync() {
  const status = cloudAccountStatus();
  // A failed read says nothing about what is offered.
  if (!status || status.unavailable) return;
  for (const id of unsaved) {
    unsaved.delete(id);
    putOff(id);
  }
  const waiting = pluginOffers().filter(offer => offer.prompt);
  for (const [id, close] of asked) if (!waiting.some(offer => offer.id === id)) close();
  if (quietNow()) return;
  for (const offer of waiting) {
    if (seen.has(offer.id)) continue;
    seen.add(offer.id);
    ask(offer);
  }
}

// Each review has its own dialog, so an install that ends after its review was
// closed never closes or answers another one.
function offerDialog() {
  document.getElementById('plugin-offer-dialog')?.remove();
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'plugin-offer-dialog';
  dialog.className = 'plugin-zip-dialog';
  dialog.setAttribute('heading', 'Install a plugin');
  document.body.append(dialog);
  return dialog;
}

const offerHtml = offer => `<div class="plugin-zip">
    <div class="plugin-zip-who"><span class="plugin-zip-icon plugin-zip-letter" aria-hidden="true">${esc(offer.name.charAt(0).toUpperCase())}</span>
      <div class="plugin-zip-ident"><p class="plugin-zip-name">${esc(offer.name)}</p><p class="plugin-zip-origin">${esc(offeredBy(offer))}</p></div></div>
    ${offer.description ? `<p class="plugin-zip-desc">${esc(offer.description)}</p>` : ''}
    <h4 class="plugin-zip-heading">Updates are automatic</h4>
    <p class="plugin-zip-desc">Orc installs each version ${esc(offer.org || 'your organization')} approves from <code>${esc(offer.branch)}</code> in <code>${esc(offer.repo)}</code>${offer.subdir ? `, folder <code>${esc(offer.subdir)}</code>` : ''}, currently <code>${esc(offer.commit.slice(0, 7))}</code>. Other changes there never reach this machine. You can stop updates, turn it off or remove it in Settings → Plugins.</p>
    <p class="plugin-zip-warn">It runs its own code with your permissions on this machine, and so does every update. Install it only if you trust ${esc(offer.org || 'your organization')}.</p>
    <div class="plugin-zip-error" role="alert" data-offer-error hidden><span data-offer-error-text></span> <a href="#settings/account/github" data-offer-github hidden>Open GitHub sign-in</a></div>
  </div>
  <div slot="footer" class="plugin-zip-actions"><orc-button variant="secondary" data-offer-close>Not now</orc-button><orc-button variant="primary" data-offer-install>Install</orc-button></div>`;

// The review whose install is running. Opening it again shows how that is going.
let installing;

export async function reviewPluginOffer(id) {
  const offer = pluginOffers().find(row => row.id === id);
  if (!offer) return;
  if (installing?.id === id && installing.dialog.isConnected) {
    installing.dialog.show();
    return;
  }
  await loadStyle('/settings.css');
  const dialog = offerDialog();
  dialog.innerHTML = offerHtml(offer);
  const find = name => dialog.querySelector(`[data-offer-${name}]`);
  const install = find('install');
  const error = find('error');
  let wanted = false;
  const closed = () => {
    dialog.removeEventListener('close', closed);
    // Trying to install is not a no, even when it failed.
    if (!wanted && offer.prompt) putOff(offer.id);
  };
  dialog.addEventListener('close', closed);
  find('close').onclick = () => dialog.close();
  find('github').onclick = () => dialog.close();
  install.onclick = async () => {
    if (install.hasAttribute('disabled')) return;
    wanted = true;
    installing = { id, dialog };
    error.hidden = true;
    install.toggleAttribute('disabled', true);
    install.textContent = 'Installing…';
    find('close').textContent = 'Close';
    try {
      const status = await connectApi('/plugin-install', { id: offer.id, key: offer.key });
      publishCloud(status);
      dialog.close();
      toast(status.message, { tone: 'success', description: 'Change that or turn it off in Settings → Plugins.' });
    } catch (failure) {
      await loadCloud();
      if (!dialog.open) toast(failure.message, { tone: 'error' });
      find('error-text').textContent = failure.message;
      find('github').hidden = failure.code !== 'repository-access';
      error.hidden = false;
      install.toggleAttribute('disabled', false);
      install.textContent = 'Try again';
    } finally {
      if (installing?.dialog === dialog) installing = undefined;
    }
  };
  dialog.show();
}

export function startPluginOffers() {
  if (started) return;
  started = true;
  document.addEventListener('orc:cloud-account', sync);
  document.addEventListener('orc:quiet', sync);
  onLiveEvent('connect-offers', loadCloud);
  // An offer sent while the stream was down is gone, so read once on the way back.
  onLiveEvent('state', ({ reopened }) => { if (reopened) loadCloud(); });
  sync();
  // Connect may have answered while this was loading, before anything was listening.
  loadCloud();
}
