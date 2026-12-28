// What a project is called, the logo it wears, and where it shows. Each choice
// is saved as it is made.
import { refreshProjectNames } from '/js/activity.js';
import { announce, esc, toast } from '/js/core.js';
import { ownProjectIconUrl, projectMonogram } from '/js/filters.js';
import { logoHtml } from './library.js';
import { loadImage } from './project-nav.js';

const LOGO_SIDE = 160;

/** Give a project another name in Orc. Its folder keeps its own. */
export async function renameProject(path, name) {
  if (!name) throw new Error('Enter a project name.');
  const response = await fetch('/api/chat-settings/rename-project', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: path, name }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Could not rename this project.');
  announce('Renamed project to ' + body.name);
  refreshProjectNames().catch(() => toast('Name saved. Reload Orc to refresh the switcher.'));
}

// Any picture as the square PNG a logo is kept as.
async function logoFrom(src) {
  const picture = await loadImage(src).catch(() => { throw new Error('That file is not a picture Orc can read.'); });
  const pen = document.createElement('canvas').getContext('2d');
  pen.canvas.width = pen.canvas.height = LOGO_SIDE;
  const [width, height] = [picture.naturalWidth || LOGO_SIDE, picture.naturalHeight || LOGO_SIDE];
  const scale = LOGO_SIDE / Math.max(width, height);
  pen.drawImage(picture, (LOGO_SIDE - width * scale) / 2, (LOGO_SIDE - height * scale) / 2, width * scale, height * scale);
  return pen.canvas.toDataURL('image/png');
}

/**
 * Opens a project's settings. `ask` talks to the project's own addresses,
 * `find()` is its row as it is now and `saved()` reads the projects again.
 */
export function openSettings(row, { ask, find, saved }) {
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'project-settings-dialog';
  dialog.setAttribute('heading', 'Project settings');
  dialog.innerHTML = `<div class="ps-logo"><span class="ps-now"></span>
      <fieldset><legend>Logo</legend><div class="ps-logos">
        <label class="cmp-btn cmp-btn-compact ps-upload">Choose a file…<input type="file" accept="image/*" class="sr-only"></label></div></fieldset></div>
    <label class="ps-name"><span>Name</span><input type="text" maxlength="100" autocomplete="off" value="${esc(row.name)}">
      <small>Only the name in Orc changes. The folder keeps its own: ${esc(row.path)}</small></label>
    <orc-switch label="Show in the sidebar" data-choice="sidebar"${row.inSidebar ? ' checked' : ''}></orc-switch>
    <orc-switch label="Show your team’s Linear sprint" data-choice="sprint"${row.hasSprint ? ' checked' : ''}></orc-switch>
    <p class="pp-error" role="alert"></p>`;
  document.body.append(dialog);
  const error = dialog.querySelector('.pp-error'), logos = dialog.querySelector('.ps-logos'), name = dialog.querySelector('.ps-name input');
  const now = () => find() || row;
  const draw = () => {
    dialog.querySelector('.ps-now').innerHTML = logoHtml(now());
    logos.querySelector('.is-own')?.setAttribute('aria-pressed', String(!now().logo));
  };
  draw();

  async function save(work) {
    error.textContent = '';
    try {
      await work();
      await saved();
      draw();
      return true;
    } catch (problem) {
      error.textContent = problem.message;
      return false;
    }
  }
  const wear = logo => save(async () => ask(`${row.id}/choose`, { logo: logo && await logoFrom(logo) }));

  Promise.all([ask(`${row.id}/start`), loadImage(ownProjectIconUrl(row.path)).catch(() => null)]).then(([{ references }, own]) => {
    if (!dialog.isConnected) return;
    const pick = (label, drawing, src = '') => `<button type="button" class="ps-pick${src ? '' : ' is-own'}" data-logo="${esc(src)}" aria-label="${esc(label)}" title="${esc(label)}">${drawing}</button>`;
    const picture = src => `<img src="${esc(src)}" alt="">`;
    const { group } = now();
    // What it wears by itself comes first: it is the way back from any other.
    const first = group ? pick('The icon it came with', group.icon) + (own ? pick('The icon in its folder', picture(own.src), own.src) : '')
      : pick('The project’s own icon', own ? picture(own.src) : esc(projectMonogram(row.name)));
    logos.insertAdjacentHTML('afterbegin', first + references.logos.map(({ id, label }) => {
      const src = `/api/campaigns/projects/${row.id}/references/${id}`;
      return pick(label, picture(src), src);
    }).join(''));
    draw();
  }).catch(() => {});

  logos.addEventListener('click', event => {
    const pick = event.target.closest('[data-logo]');
    if (pick) wear(pick.dataset.logo || null);
  });
  logos.addEventListener('change', async event => {
    const [file] = event.target.files || [];
    if (!file) return;
    const src = URL.createObjectURL(file);
    await wear(src);
    URL.revokeObjectURL(src);
    event.target.value = '';
  });
  name.addEventListener('change', async () => {
    const before = now().name;
    if (name.value.trim() === before) return;
    if (!await save(() => renameProject(row.path, name.value.trim()))) name.focus();
  });
  name.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) name.dispatchEvent(new Event('change'));
  });
  for (const choice of dialog.querySelectorAll('[data-choice]')) {
    choice.addEventListener('change', async () => {
      const done = await save(() => ask(`${row.id}/choose`, { [choice.dataset.choice]: choice.checked }));
      if (!done) choice.checked = !choice.checked;
    });
  }
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.show();
}
