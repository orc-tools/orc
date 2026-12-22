// Project home's share of Projects: the features of the project that is open,
// under the composer, and the picker that starts a run inside one of them.
import { esc, toast } from '/js/core.js';
import { folder, icon, progress, viewSwitch } from './library.js';
import { chooseView, chosenView, dueHtml, featuresOf, progressText, runsHtml, wholeDate } from './features.js';

const REFRESH_MS = 15000;

// Linear owns the date of a linked feature, so only an unlinked one offers to set it.
function deadlineHtml(feature) {
  const html = feature.deadline || feature.linearProjects?.length ? dueHtml(feature.deadline)
    : `<span class="pf-quiet">No date</span> <button type="button" class="pf-link" data-set-due="${esc(feature.slug)}">Set one</button>`;
  return `<span class="pf-due" data-feature="${esc(feature.slug)}">${html}</span>`;
}

function featureFolder(feature) {
  return folder({
    key: feature.slug,
    open: `a href="#campaigns/${encodeURIComponent(feature.slug)}"`,
    name: esc(feature.name),
    // A folder has room for the short count only.
    sub: esc(feature.linear?.issuesTotal ? progressText(feature) : progress(feature)),
    caption: `${deadlineHtml(feature)}<span class="pf-runs">${runsHtml(feature.runCounts?.running, feature.needsYou, '')}</span>`,
  });
}

function featureRow(feature) {
  const linked = feature.linearProjects || [];
  const chips = linked.length
    ? linked.map(project => `<span class="pf-chip">${esc(project.projectName)}</span>`).join('')
    : '<span class="pf-quiet">Not linked</span>';
  return `<li><a class="pf-name" href="#campaigns/${encodeURIComponent(feature.slug)}">${esc(feature.name)}</a>
    <div class="pf-chips">${chips}</div>
    <span class="pf-num">${esc(progressText(feature))}</span>
    ${deadlineHtml(feature)}
    <span class="pf-runs">${runsHtml(feature.runCounts?.running, feature.needsYou)}</span></li>`;
}

function featuresHtml(features, doneOpen) {
  const open = features.filter(feature => !feature.done);
  const done = features.filter(feature => feature.done);
  const view = chosenView();
  const doneHtml = done.length ? `<details class="pf-done"${doneOpen ? ' open' : ''}>
      <summary>${icon('right')}<b>Done</b><span class="pf-num">${done.length}</span></summary>
      <ul role="list">${done.map(feature => `<li><a href="#campaigns/${encodeURIComponent(feature.slug)}">${esc(feature.name)}</a>
        <button type="button" class="pf-link" data-bring-back="${esc(feature.slug)}" aria-label="Bring back ${esc(feature.name)}">Bring back</button></li>`).join('')}</ul>
    </details>` : '';
  const list = view === 'folders' ? `${open.length ? `<ul class="pj-grid pf-feature-folders" role="list">${open.map(featureFolder).join('')}</ul>` : ''}${doneHtml}`
      : `<ul class="pf-list pf-features" role="list">
      ${open.length ? '<li class="pf-list-head" aria-hidden="true"><span>Feature</span><span>Linear projects</span><span>Progress</span><span>Deadline</span><span>Runs</span></li>' : ''}
      ${open.map(featureRow).join('')}${doneHtml ? `<li class="pf-done-row">${doneHtml}</li>` : ''}</ul>`;
  return `<div class="pf-section-head"><h2>Features</h2>
      <div class="pf-tools">${viewSwitch(view)}<button type="button" class="cmp-btn" data-new-feature="linear">Import from Linear</button>
        <button type="button" class="cmp-btn" data-new-feature="blank">${icon('plus')}New feature</button></div></div>
    ${list}`;
}

// `api` reads and posts /api/campaigns; `newFeature(mode, project)` opens the
// drawer that makes one.
export function projectHomeFeatures({ api, newFeature }) {
  return function mount({ bar, panels, currentProject }) {
    const controller = new AbortController();
    const section = document.createElement('section');
    section.className = 'pf-home';
    section.setAttribute('aria-label', 'Features');
    section.hidden = true;
    panels.append(section);
    const pick = document.createElement('label');
    pick.className = 'newconv-field pf-pick';
    pick.hidden = true;
    bar?.append(pick);
    // The feature picked for each project, kept while Orc stays open.
    const picked = new Map();
    let project = '';
    let request = 0;
    let doneOpen = false;
    let shown = '';
    let pickerShown = '';
    let latest = null;

    function render(data) {
      latest = data;
      const features = featuresOf(data.campaigns, (data.overview || []).find(row => row.path === project) || { path: project });
      // A project with no features shows no section: the palette and Projects still make one.
      const html = features.length ? featuresHtml(features, doneOpen) : '';
      // Leave the list alone while a date is being typed into it.
      if (html !== shown && !section.contains(document.activeElement)) {
        shown = html;
        section.innerHTML = html;
      }
      section.hidden = !features.length;
      const open = features.filter(feature => !feature.done);
      const current = open.some(feature => feature.slug === picked.get(project)) ? picked.get(project) : '';
      picked.set(project, current);
      pick.hidden = !open.length;
      const picker = open.length ? `<span>Feature</span><orc-select size="compact" aria-label="Feature this run joins">
        <option value=""${current ? '' : ' selected'}>None</option>
        ${open.map(feature => `<option value="${esc(feature.slug)}"${feature.slug === current ? ' selected' : ''}>${esc(feature.name)}</option>`).join('')}
      </orc-select>` : '';
      // Rebuilt only when the features changed: a refresh must not close an open list.
      if (picker !== pickerShown) {
        pickerShown = picker;
        pick.innerHTML = picker;
      }
    }

    async function load() {
      const seq = ++request;
      const wanted = project;
      if (!wanted) return;
      try {
        const data = await api('');
        if (seq === request && wanted === project && !controller.signal.aborted) render(data);
      } catch {
        // Project home works without the list; the next refresh tries again.
      }
    }

    async function change(path, body) {
      try {
        await api(path, body);
      } catch (error) {
        toast(error.message, { kind: 'error' });
      }
      shown = '';
      section.querySelector(':focus')?.blur();
      load();
    }

    pick.addEventListener('change', event => picked.set(project, event.target.value));
    section.addEventListener('toggle', event => {
      if (event.target.matches('.pf-done')) doneOpen = event.target.open;
    }, true);
    section.addEventListener('click', event => {
      const target = event.target.closest('[data-view], [data-new-feature], [data-set-due], [data-bring-back]');
      if (!target) return;
      if (target.dataset.view) {
        chooseView(target.dataset.view);
        target.blur();
        if (latest) render(latest);
        section.querySelector(`[data-view="${chosenView()}"]`)?.focus();
        return;
      }
      const { newFeature: mode, setDue, bringBack } = target.dataset;
      if (mode) newFeature(mode, project);
      else if (bringBack) change(`/${encodeURIComponent(bringBack)}/done`, { done: false });
      else if (setDue) {
        target.parentElement.innerHTML = `<label class="pf-due-set"><span class="pf-quiet">Deadline</span><input type="date" data-due-for="${esc(setDue)}"></label>`;
        section.querySelector(`[data-due-for="${CSS.escape(setDue)}"]`).focus();
      }
    });
    section.addEventListener('change', event => {
      const slug = event.target.dataset?.dueFor;
      if (slug && wholeDate(event.target.value)) change(`/${encodeURIComponent(slug)}/deadline`, { date: event.target.value });
    });
    const timer = setInterval(() => {
      if (project && section.isConnected && section.offsetParent && !document.hidden) load();
    }, REFRESH_MS);

    return {
      update(next) {
        if ((next || '') === project) return;
        project = next || '';
        request++;
        shown = '';
        section.hidden = true;
        section.replaceChildren();
        pick.hidden = true;
        pickerShown = '';
        pick.replaceChildren();
        load();
      },
      // What a run started from this composer carries: the feature it joins.
      launchFields: repo => (repo === project && picked.get(project) ? { feature: picked.get(project) } : {}),
      refresh: load,
      dispose() {
        controller.abort();
        clearInterval(timer);
        section.remove();
        pick.remove();
      },
    };
  };
}
