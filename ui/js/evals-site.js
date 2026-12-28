// The preview is the server's projection of the eval. Only the switches and
// its revision go back to Start, never the rendered results.
import { esc, nativeInput } from './core.js';
import { SITE_MARKS } from './agent-marks.js';
import { GITHUB_MARK_SVG } from './pr-badge.js';
import { SETUP_HOSTS } from './deploy-card.js';
import { ensureGitIdentity } from './git-identity.js';
import { ncSavedAgent } from './launch-options.js';
import { createStandaloneSelection, launchModels, launchSetup } from './launch-selection.js';
import { loadStyle } from './lazy-css.js';
import { retryRequestId } from './linked-launch.js';
import { openStartedChat } from './panel-navigation.js';
import { projectRequest } from './project-location.js';
import { newRequestId } from './request-id.js';
import { ensureLaunchControls } from './secondary-screens.js';
import './fast-toggle.js';

const labels = { images: 'Images', time: 'Time', verdict: 'Judge’s verdict', cost: 'Cost' };

function addHostIcons(host) {
  const glyph = paths => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${paths}</svg>`;
  const icons = new Map([
    ['', glyph('<path d="M10 3Q11 12 19 13Q11 14 10 23Q9 14 1 13Q9 12 10 3ZM19 0Q19.5 5 24 5.5Q19.5 6 19 11Q18.5 6 14 5.5Q18.5 5 19 0Z"/>')],
    ['Cloudflare', SITE_MARKS.cloudflare[1]],
    ['Vercel', glyph('<path d="M12 2 24 22H0Z"/>')],
    ['Netlify', glyph('<path d="M10 0h3v7h-3zm0 17h3v7h-3zM0 10h7v3H0zm17 0h7v3h-7zM2 4l2-2 5 5-2 2zm13 3 5-5 2 2-5 5zM2 20l5-5 2 2-5 5zm13-3 2-2 5 5-2 2zM8 10l2-2h4l2 2v4l-2 2h-4l-2-2z"/>')],
    ['Fly.io', glyph('<path fill-rule="evenodd" d="M12 1a9 9 0 0 0-9 9c0 4 3 7 6 9h6c3-2 6-5 6-9a9 9 0 0 0-9-9Zm0 1c-5 4-5 10 0 16 5-6 5-12 0-16ZM9 20h6l-1 3h-4Z"/>')],
    ['GitHub Pages', GITHUB_MARK_SVG],
  ]);
  // orc-select rebuilds the selected text on change. Keep its labels and keyboard handling intact.
  function decorate(label, value) {
    const svg = icons.get(value);
    if (!label || !svg) return;
    label.insertAdjacentHTML('afterbegin', svg);
    label.firstElementChild.setAttribute('part', 'host-icon');
  }
  for (const option of host.shadowRoot.querySelectorAll('[role="option"]')) {
    decorate(option.querySelector('.option-label'), option.dataset.value);
  }
  const selected = () => decorate(host.shadowRoot.querySelector('[part="value"]'), host.value);
  selected();
  host.addEventListener('change', selected);
}

async function siteRequest(runId, body, signal) {
  const response = await fetch(`/runs/${encodeURIComponent(runId)}/evals-site`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error) {
    throw Object.assign(new Error(data?.error || 'Could not reach Orc. Try again.'), { stale: data?.stale });
  }
  return data;
}

function sitePreviewHtml({ title, summary, candidates, verdict, breakdown }) {
  const models = Object.values(launchModels()).flat();
  const images = candidates.some(item => item.image);
  const rows = candidates.map(({ name, score, image, status, time, cost }) => {
    const glyph = models.find(([, label]) => name === label || name.startsWith(label + ' ·'))?.[3];
    const icon = glyph ? `<img src="/assets/model-icons/${esc(glyph)}.png" alt="">` : '';
    const shot = /^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(image)
      ? `<button class="es-picture" type="button" aria-label="Enlarge result from ${esc(name)}">
          <img class="es-shot" src="${esc(image)}" alt="Result from ${esc(name)}"></button>`
      : images ? '<span class="es-shot">No image</span>' : '';
    const parts = score?.match(/^(.+?)(\s*\/\s*.+)$/);
    const result = parts ? `<strong>${esc(parts[1])}</strong>${esc(parts[2])}`
      : score ? `<strong>${esc(score)}</strong>` : 'Unscored';
    return `<figure>${shot}<figcaption>
      <span class="es-name">${icon}${esc(name)}</span>
      <span class="es-stats"><span>${result}</span>${[time, cost].filter(Boolean).map(value => `<span>${esc(value)}</span>`).join('')}</span>
      ${status && status !== 'Not scored' ? `<span>${esc(status)}</span>` : ''}
    </figcaption></figure>`;
  });
  const scores = breakdown?.length ? `<div class="es-breakdown"><table aria-label="Score breakdown">
    <thead><tr><th scope="col">Score</th>${candidates.map(c => `<th scope="col">${esc(c.name)}</th>`).join('')}</tr></thead>
    <tbody>${breakdown.map(row => `<tr><th scope="row">${esc(row.label)}</th>${row.scores.map(score =>
      `<td>${esc(String(score ?? '—'))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
  return `<h2 tabindex="-1">${esc(title)}</h2>${summary ? `<p class="es-summary">${esc(summary)}</p>` : ''}
    <div class="es-results${rows.length === 2 || rows.length === 4 ? ' es-pairs' : ''}">${rows.join('')}</div>
    ${scores}${verdict ? `<section class="es-verdict"><h3>${esc(verdict.title)}</h3><p>${esc(verdict.reason)}</p></section>` : ''}`;
}

function suggestedName(title) {
  const words = title.normalize('NFKD').toLowerCase().replace(/\p{Mark}/gu, '').match(/[a-z0-9]+/g);
  const stem = words?.slice(0, 4).join('-').slice(0, 48).replace(/-+$/, '') || 'comparison';
  return stem.endsWith('-eval') ? stem : stem + '-eval';
}

// Never silently change a name the user typed. Only the initial suggestion
// can try another folder, and a late answer cannot replace a newer choice.
async function checkProject(base, suggest, current, runId) {
  for (let i = 1; current(); i++) {
    const name = i === 1 ? base : `${base}-${i}`;
    const { path, existing } = globalThis.ORC_LINK_VIEW
      ? await siteRequest(runId, { action: 'check-folder', name })
      : await projectRequest('preview', { name });
    if (!existing && path) return { name, path };
    if (!suggest || i >= 20 || !existing) throw new Error('Choose a different project name. This folder is unavailable.');
  }
}

function siteStartBody(include, revision, selection, project, deployment) {
  const { agent, model, effort, fast } = selection.value;
  return {
    action: 'start', include, revision, agent, model, ...effort && { effort }, ...(agent === 'codex' || fast) && { fast },
    format: project ? 'project' : 'html', ...project && { project, deployment },
  };
}

const dialogHtml = `
  <div class="es-layout">
    <section class="es-proof" aria-label="Site content preview">
      <div class="es-row">
        <button type="button" class="es-back"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="m12 5-5 5 5 5"/></svg>Eval report</button>
        <span role="status">Content preview</span>
      </div>
      <div class="es-content"></div>
    </section>
    <div class="es-panel">
      <div class="es-row">
        <h2>Make a site</h2>
        <orc-icon-button label="Close" size="compact"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="m5 5 10 10M15 5 5 15"/></svg></orc-icon-button>
      </div>
      <orc-segmented label="Site format" value="html">
        <button type="button" value="html">HTML file</button>
        <button type="button" value="project">Web project</button>
      </orc-segmented>
      <div class="es-field es-project" hidden>
        <label for="evals-site-name">Project name</label>
        <orc-input id="evals-site-name" aria-label="Project name"></orc-input>
        <p role="status"></p>
      </div>
      <div class="es-field es-hosting" hidden>
        <orc-select id="evals-site-host" label="Deploy to"></orc-select>
        <label for="evals-site-domain">Preferred domain (optional)</label>
        <orc-input id="evals-site-domain" aria-label="Preferred domain" placeholder="results.example.com"></orc-input>
      </div>
      <fieldset hidden><legend>Include with the scores</legend>
        <div class="es-options">${Object.entries(labels).map(([key, label]) =>
          `<orc-checkbox data-include="${key}" label="${label}"></orc-checkbox>`).join('')}</div>
      </fieldset>
      <div class="es-field es-model" hidden>
        <span id="evals-site-model-label">Model to build the site</span>
        <orc-model-picker aria-labelledby="evals-site-model-label" floating>
          <div slot="foot" class="es-effort"><orc-effort-slider orc></orc-effort-slider></div>
          <div slot="foot"><orc-fast-toggle named></orc-fast-toggle></div>
        </orc-model-picker>
      </div>
      <p class="es-note"></p>
      <p class="es-error" role="alert"></p>
      <orc-button class="es-retry" variant="ghost" size="compact" hidden>Retry preview</orc-button>
      <orc-button class="es-start" variant="primary" disabled>Start site run</orc-button>
    </div>
  </div>`;

export async function openEvalsSite(runId, opener) {
  await loadStyle('/evals-site.css');
  if (document.getElementById('evals-site-dialog')) return;
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'evals-site-dialog';
  dialog.setAttribute('label', 'Make a site');
  dialog.setAttribute('no-close', '');
  dialog.innerHTML = dialogHtml;
  document.body.append(dialog);
  const get = selector => dialog.querySelector(selector);
  const content = get('.es-content');
  const caption = get('.es-proof [role="status"]');
  const format = get('orc-segmented');
  const options = [...dialog.querySelectorAll('orc-checkbox')];
  const name = get('#evals-site-name');
  const domain = get('#evals-site-domain');
  const host = get('#evals-site-host');
  host.innerHTML = '<option value="">Recommend a host</option>' + SETUP_HOSTS.map(value =>
    `<option value="${esc(value)}">${esc(value)}</option>`).join('');
  host.syncCustomSelect();
  host.value = '';
  addHostIcons(host);
  nativeInput(domain, { autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', inputmode: 'url' });
  const folder = get('.es-project p');
  const picker = get('orc-model-picker');
  const slider = get('orc-effort-slider');
  const speed = get('orc-fast-toggle');
  const retry = get('.es-retry');
  const start = get('.es-start');
  const error = get('.es-error');
  const include = { images: true, time: true, cost: false, verdict: true };
  const attempt = {};
  let selection, revision, preview, title, project, timer;
  let checking = 0, edited = false, starting = false, launched = false;
  const web = () => format.value === 'project';
  const ready = () => dialog.open && !starting && revision && selection?.value.model
    && (!web() || (project && project.name === name.value.trim()));
  const updateStart = () => { start.disabled = !ready(); };

  function previewFolder() {
    const version = ++checking;
    const current = () => dialog.open && version === checking;
    clearTimeout(timer);
    project = null;
    if (revision) retry.hidden = true;
    updateStart();
    if (!web() || (!edited && !title)) return;
    if (!edited) name.value = suggestedName(title);
    const base = name.value.trim();
    folder.textContent = base ? 'Checking folder…' : 'Enter a project name.';
    folder.classList.remove('es-error');
    if (!base) return;
    timer = setTimeout(async () => {
      try {
        const result = await checkProject(base, !edited, current, runId);
        if (!current()) return;
        project = result;
        if (!edited) name.value = result.name;
        folder.textContent = result.path + (window.ORC_INSTANCE?.windows ? ' in Ubuntu' : '');
        updateStart();
      } catch (failure) {
        if (!current()) return;
        folder.classList.add('es-error');
        folder.textContent = failure.message;
        if (revision && globalThis.ORC_LINK_VIEW) retry.hidden = false;
      }
    }, edited ? 160 : 0);
  }

  function showFormat() {
    get('.es-hosting').hidden = get('.es-project').hidden = !web();
    get('.es-note').textContent = web()
      ? 'Orc prepares the site for deployment. You approve publishing and any domain changes.'
      : 'A new run will make one HTML file you can save and open offline.';
    previewFolder();
  }

  function showModel() {
    const state = selection.snapshot();
    slider.parentElement.hidden = !state.takesEffort && !state.fixedEffort;
    speed.parentElement.hidden = !state.takesFast;
    slider.selection = speed.selection = state;
    picker.selection = state;
    picker.setup = launchSetup(state);
    get('.es-model').hidden = false;
    if (!state.model) error.textContent = 'Connect an agent to build the site.';
    updateStart();
  }

  async function refresh({ stale = false, retrying = false } = {}) {
    preview?.abort();
    preview = new AbortController();
    const { signal } = preview;
    revision = null;
    updateStart();
    error.textContent = stale ? 'The results changed. Review the updated preview before starting.' : '';
    retry.hidden = true;
    caption.textContent = 'Loading preview…';
    content.setAttribute('aria-busy', 'true');
    try {
      const [data, model] = await Promise.all([
        siteRequest(runId, { action: 'preview', include }, signal),
        selection || createStandaloneSelection({ agent: ncSavedAgent() }),
        ensureLaunchControls(),
      ]);
      if (signal.aborted || !dialog.open) return;
      const { available, content: results } = data;
      if (!data.revision || !results?.candidates?.length) throw new Error('No results to preview. Try again.');
      content.innerHTML = sitePreviewHtml(results);
      for (const box of options) {
        const key = box.dataset.include;
        box.hidden = !available[key];
        box.checked = include[key];
        if (key === 'images') box.setAttribute('label', `${available.images} image${available.images === 1 ? '' : 's'}`);
      }
      get('fieldset').hidden = options.every(box => box.hidden);
      const suggest = !edited && title !== results.title;
      title = results.title;
      if (suggest || stale || (web() && !project)) previewFolder();
      revision = data.revision;
      selection = model;
      showModel();
      caption.textContent = 'Content preview';
    } catch (failure) {
      if (signal.aborted) return;
      revision = null;
      content.replaceChildren();
      caption.textContent = 'Preview unavailable';
      error.textContent = failure.message;
      retry.hidden = false;
    } finally {
      if (!signal.aborted) {
        content.removeAttribute('aria-busy');
        if (stale || retrying) (revision ? get('.es-content h2') : retry).focus();
      }
    }
  }

  async function launch() {
    if (!ready()) return;
    starting = true;
    error.textContent = '';
    start.disabled = true;
    start.textContent = 'Starting…';
    dialog.setAttribute('no-light-dismiss', '');
    get('.es-layout').inert = true;
    try {
      if (web() && !await ensureGitIdentity({ newProject: true }, () => dialog.open)) return;
      if (!dialog.open) return;
      const body = siteStartBody(include, revision, selection, web() ? project : null, {
        host: host.value, domain: domain.value.trim().toLowerCase(),
      });
      body.requestId = retryRequestId(attempt, body, newRequestId());
      const data = await siteRequest(runId, body);
      if (!data.runId) throw new Error('Orc did not confirm the site run. Try again.');
      launched = true;
      dialog.close();
      openStartedChat(data.runId);
    } catch (failure) {
      if (failure.stale) {
        refresh({ stale: true });
      } else {
        error.textContent = failure.message;
      }
    } finally {
      if (!launched && dialog.open) {
        starting = false;
        dialog.removeAttribute('no-light-dismiss');
        get('.es-layout').inert = false;
        start.textContent = 'Start site run';
        updateStart();
        start.focus();
      }
    }
  }

  nativeInput(name, { autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none' });
  name.addEventListener('input', () => { edited = true; previewFolder(); });
  format.addEventListener('change', showFormat);
  for (const box of options) box.addEventListener('change', () => {
    include[box.dataset.include] = box.checked;
    refresh();
  });
  picker.addEventListener('change', event => {
    if (event.target !== picker) return;
    selection.restore(picker.choice);
    showModel();
  });
  slider.addEventListener('change', () => { selection.choose({ effort: slider.value }); showModel(); });
  speed.addEventListener('change', () => { selection.choose({ fast: speed.speed }); showModel(); });
  start.onclick = launch;
  content.addEventListener('click', event => {
    const button = event.target.closest('.es-picture');
    if (!button) return;
    event.stopPropagation();
    const image = button.querySelector('img').cloneNode();
    const expanded = document.createElement('orc-dialog');
    expanded.className = 'es-expanded';
    expanded.setAttribute('label', image.alt);
    expanded.append(image);
    document.body.append(expanded);
    expanded.addEventListener('close', () => {
      expanded.remove();
      button.focus({ preventScroll: true });
    }, { once: true });
    expanded.show();
  });
  retry.onclick = () => refresh({ retrying: true });
  get('.es-back').onclick = get('orc-icon-button').onclick = () => dialog.close();
  dialog.addEventListener('cancel', event => { if (starting) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    preview?.abort();
    clearTimeout(timer);
    dialog.remove();
    if (launched) return;
    // Polling may have replaced the button in the report behind the dialog.
    const trigger = opener?.isConnected ? opener : document.getElementById(opener?.id)
      || document.querySelector(`[data-evals-site="${CSS.escape(runId)}"]`);
    trigger?.focus({ preventScroll: true });
  }, { once: true });
  dialog.show();
  showFormat();
  await refresh();
}
