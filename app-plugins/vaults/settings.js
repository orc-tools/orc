// What a vault is called, the icon it wears and whether it is in the sidebar,
// each saved as it is chosen. And the question before a vault is deleted.
import { announce, esc } from '/js/core.js';
import { projectMonogram } from '/js/filters.js';
import { glyphOf, glyphs, tileHtml, vaultIcon } from './icons.js';
import { vaultPictureHue } from './vault-helpers.js';

const LOGO_SIDE = 160;

function loadImage(src) {
  return new Promise((done, failed) => {
    const picture = new Image();
    picture.onload = () => done(picture);
    picture.onerror = failed;
    picture.src = src;
  });
}

/** Any picture as what a vault wears: the square PNG a logo is kept as, and the hue its folder takes from it. */
export async function logoFrom(src) {
  const picture = await loadImage(src).catch(() => { throw new Error('That file is not a picture Orc can read.'); });
  const pen = document.createElement('canvas').getContext('2d');
  pen.canvas.width = pen.canvas.height = LOGO_SIDE;
  const [width, height] = [picture.naturalWidth || LOGO_SIDE, picture.naturalHeight || LOGO_SIDE];
  const scale = LOGO_SIDE / Math.max(width, height);
  pen.drawImage(picture, (LOGO_SIDE - width * scale) / 2, (LOGO_SIDE - height * scale) / 2, width * scale, height * scale);
  return { logo: pen.canvas.toDataURL('image/png'), hue: vaultPictureHue(pen.getImageData(0, 0, LOGO_SIDE, LOGO_SIDE).data) };
}

/**
 * Opens a vault's name and icon. `find()` is its row as it is now, `choose(body)`
 * and `rename(name)` keep a choice, and each is followed by the vaults being read again.
 */
export function openLook({ find, choose, rename }) {
  const vault = find(), dialog = document.createElement('orc-dialog');
  dialog.id = 'vault-look-dialog';
  dialog.setAttribute('heading', 'Name and icon');
  const pick = (id, label) => `<button type="button" class="vl-pick" data-glyph="${id}" aria-label="${esc(label)}" title="${esc(label)}">${
    tileHtml({ key: vault.slug, glyph: id, letters: projectMonogram(vault.name), size: 30 })}</button>`;
  dialog.innerHTML = `<label class="vl-name"><span class="vl-now"></span><input type="text" maxlength="60" autocomplete="off" aria-label="Name" value="${esc(vault.name)}"></label>
    <fieldset><legend>Icon</legend><div class="vl-glyphs">${pick('letters', 'Its initials')}${glyphs().map(({ id, label }) => pick(id, label)).join('')}</div>
      <label class="cmp-btn cmp-btn-compact vl-upload">Choose a picture…<input type="file" accept="image/*" class="sr-only"></label></fieldset>
    <orc-switch label="Show in the sidebar" data-choice="sidebar"${vault.work.sidebar ? ' checked' : ''}></orc-switch>
    <orc-switch label="Show your team’s Linear sprint" data-choice="sprint"${vault.work.sprint ? ' checked' : ''}></orc-switch>
    <p class="pp-error" role="alert"></p>`;
  document.body.append(dialog);
  const error = dialog.querySelector('.pp-error'), name = dialog.querySelector('input'), picks = [...dialog.querySelectorAll('.vl-pick')];
  function draw() {
    const now = find() || vault, worn = now.work.logo ? '' : glyphOf(now) || 'letters';
    dialog.querySelector('.vl-now').innerHTML = vaultIcon(now, 40);
    for (const button of picks) button.setAttribute('aria-pressed', String(button.dataset.glyph === worn));
  }
  draw();

  async function save(keep) {
    error.textContent = '';
    try {
      await keep();
      draw();
      return true;
    } catch (problem) {
      error.textContent = problem.message;
      return false;
    }
  }

  dialog.addEventListener('click', event => {
    const glyph = event.target.closest('[data-glyph]')?.dataset.glyph;
    if (glyph) save(() => choose({ icon: glyph, logo: null }));
  });
  dialog.querySelector('.vl-upload input').addEventListener('change', async ({ target }) => {
    const [file] = target.files || [];
    if (!file) return;
    const src = URL.createObjectURL(file);
    await save(async () => choose(await logoFrom(src)));
    URL.revokeObjectURL(src);
    target.value = '';
  });
  name.addEventListener('change', async () => {
    const next = name.value.trim();
    if (next !== (find() || vault).name && !await save(() => rename(next))) name.focus();
  });
  name.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) name.dispatchEvent(new Event('change'));
  });
  for (const choice of dialog.querySelectorAll('[data-choice]')) {
    choice.addEventListener('change', async () => {
      if (!await save(() => choose({ [choice.dataset.choice]: choice.checked }))) choice.checked = !choice.checked;
    });
  }
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.show();
}

/** Asks before a vault goes. `remove()` deletes it, and an error it throws shows here. */
export function confirmDelete(name, remove) {
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'vault-delete-dialog';
  dialog.setAttribute('heading', `Delete ${name}?`);
  dialog.innerHTML = `<p>Its page, board and notes move to <code translate="no">~/.orc/vaults/.trash</code> and <code translate="no">~/.orc/campaigns/.trash</code>, where you can fetch them back.
      Its automations stop. Its runs and repos stay as they are.</p>
    <p class="pp-error" role="alert"></p>
    <div slot="footer" class="pp-dialog-foot"><orc-button variant="ghost" size="compact">Cancel</orc-button><orc-button variant="danger" size="compact">Delete vault</orc-button></div>`;
  document.body.append(dialog);
  const [cancel, go] = dialog.querySelectorAll('orc-button');
  cancel.onclick = () => dialog.close();
  go.onclick = async () => {
    go.setAttribute('disabled', '');
    try {
      await remove();
      dialog.close();
      announce(`Deleted ${name}.`);
    } catch (error) {
      go.removeAttribute('disabled');
      dialog.querySelector('.pp-error').textContent = error.message;
    }
  };
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.show();
  cancel.focus();
}
