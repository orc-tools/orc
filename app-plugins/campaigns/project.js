// A project's Features tab: its features, as folders or a list.
import { esc } from '/js/core.js';
import { cover, folder, icon, progress, viewSwitch } from './library.js';
import { chosenView, dueHtml, featuresOf, progressText, projectAt, runsHtml } from './features.js';

// Linear owns the date of a linked feature, so only an unlinked one offers to set it.
function deadlineHtml(feature, dating) {
  if (feature.slug === dating) {
    return `<label class="pf-due-set"><span class="pf-quiet">Deadline</span><input type="date" data-due-for="${esc(feature.slug)}"></label>`;
  }
  const html = feature.deadline || feature.linearProjects?.length ? dueHtml(feature.deadline)
    : `<span class="pf-quiet">No date</span> <button type="button" class="pf-link" data-set-due="${esc(feature.slug)}">Set one</button>`;
  return `<span class="pf-due" data-feature="${esc(feature.slug)}">${html}</span>`;
}

function featureFolder(feature, dating) {
  return folder({
    key: feature.slug,
    open: `a href="#campaigns/${encodeURIComponent(feature.slug)}"`,
    name: esc(feature.name),
    // A folder has room for the short count only.
    sub: esc(feature.linear?.issuesTotal ? progressText(feature) : progress(feature)),
    caption: `${deadlineHtml(feature, dating)}<span class="pf-runs">${runsHtml(feature.runCounts?.running, feature.needsYou, '')}</span>`,
  });
}

function featureRow(feature, dating) {
  const linked = feature.linearProjects || [];
  const chips = linked.length
    ? linked.map(project => `<span class="pf-chip">${esc(project.projectName)}</span>`).join('')
    : '<span class="pf-quiet">Not linked</span>';
  return `<li><a class="pf-name" href="#campaigns/${encodeURIComponent(feature.slug)}">${esc(feature.name)}</a>
    <div class="pf-chips">${chips}</div>
    <span class="pf-num">${esc(progressText(feature))}</span>
    ${deadlineHtml(feature, dating)}
    <span class="pf-runs">${runsHtml(feature.runCounts?.running, feature.needsYou)}</span></li>`;
}

// The page before its first feature: the folders to come, what they are for and
// the two ways to make one. Each key picks a print, so the three differ.
function noFeatures(buttons) {
  return `<div class="pf-empty">
    <div class="pf-empty-art" aria-hidden="true">${cover('h', true)}${cover('j', true)}
      <span class="pj-face">${cover('g')}<strong>Your first feature</strong><span>No runs yet</span></span></div>
    <h3>No features yet</h3>
    <p>A feature groups the runs for one piece of work, with its own brief and deadline.</p>
    <div class="cmp-btn-row">${buttons}</div>
  </div>`;
}

// `state` holds what the page remembers between redraws: the project's path, the
// feature whose deadline is being set, and whether Done is open.
export function projectPage(data, { selectedProject, dating, doneOpen }) {
  const project = projectAt(data, selectedProject);
  if (!project) return '<p class="pj-empty">Orc has no project at this address. <a href="#campaigns">Projects</a></p>';
  const features = featuresOf(data.campaigns, project);
  const open = features.filter(feature => !feature.done);
  const done = features.filter(feature => feature.done);
  const view = chosenView();
  const doneHtml = done.length ? `<details class="pf-done"${doneOpen ? ' open' : ''}>
      <summary id="pf-done-toggle">${icon('right')}<b>Done</b><span class="pf-num">${done.length}</span></summary>
      <ul role="list">${done.map(feature => `<li><a href="#campaigns/${encodeURIComponent(feature.slug)}">${esc(feature.name)}</a>
        <button type="button" class="pf-link" data-bring-back="${esc(feature.slug)}" aria-label="Bring back ${esc(feature.name)}">Bring back</button></li>`).join('')}</ul>
    </details>` : '';
  const importButton = '<button type="button" class="cmp-btn" data-new-feature="linear">Import from Linear</button>';
  const newButton = `<button type="button" class="cmp-btn" data-new-feature="blank">${icon('plus')}New feature</button>`;
  const list = !features.length ? noFeatures(newButton + importButton)
    : view === 'folders' ? `${open.length ? `<ul class="pj-grid pf-feature-folders" role="list">${open.map(feature => featureFolder(feature, dating)).join('')}</ul>` : ''}${doneHtml}`
      : `<ul class="pf-list pf-features" role="list">
      ${open.length ? '<li class="pf-list-head" aria-hidden="true"><span>Feature</span><span>Linear projects</span><span>Progress</span><span>Deadline</span><span>Runs</span></li>' : ''}
      ${open.map(feature => featureRow(feature, dating)).join('')}${doneHtml ? `<li class="pf-done-row">${doneHtml}</li>` : ''}</ul>`;
  return `<div class="pf-page">
    <section class="pf-project" aria-labelledby="pf-features-title">
      <div class="pf-section-head"><h2 id="pf-features-title">Features</h2>${features.length ? `
        <div class="pf-tools">${viewSwitch(view)}${importButton}${newButton}</div>` : ''}</div>
      ${list}
    </section>
  </div>`;
}
