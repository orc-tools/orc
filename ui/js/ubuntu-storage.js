import { $, esc } from './core.js';
import { formatSize } from './storage-usage.js';
import { revealInFinder } from './finder.js';

const size = bytes => bytes >= 1e12 ? `${(bytes / 1e12).toFixed(1)} TB` : formatSize(bytes);

function row(job) {
  const warning = job.status.startsWith('Waiting') || job.detail;
  const run = job.run;
  const paths = run ? `<details><summary>${run.verified ? 'Verified' : 'Check'} paths for ${esc(run.id)}</summary>
    ${Object.entries(run.paths).map(([name, path]) => `<p>${esc(name)} <code>${esc(path || 'Not present')}</code></p>`).join('')}</details>` : '';
  const copies = job.copies?.length > 1
    ? `<p>The second checkout is at <code>${esc(job.copies[1])}</code>. Its Git references are under <code>refs/orc-ubuntu/</code>.</p>` : '';
  const detail = job.detail ? `<p>${esc(job.detail)}</p>` : '';
  return `<tr><th scope="row">${job.destination
    ? `<orc-button variant="ghost" size="compact" data-explore="${esc(job.destination)}" title="Show in Explorer">${esc(job.name)}</orc-button>`
    : esc(job.name)}</th><td>${esc(job.storage)}</td><td class="${warning ? 'waiting' : ''}">${esc(job.status)}</td></tr>
    ${detail || paths || copies ? `<tr><td colspan="3">${detail}${copies}${paths}</td></tr>` : ''}`;
}

export function openUbuntuStorage(onChanged) {
  const dialog = $('ubuntu-storage');
  if (dialog.open) return;
  const body = $('ubuntu-body');
  const start = $('ubuntu-start');
  const later = $('ubuntu-later');
  const note = $('ubuntu-status');
  let timer, changed = false, closed = false, previous = '';
  dialog.addEventListener('close', () => {
    closed = true;
    clearTimeout(timer);
    if (changed) onChanged();
  }, { once: true });
  later.onclick = () => dialog.close();
  body.onclick = event => {
    const project = event.target.closest('[data-explore]')?.dataset.explore;
    if (project) revealInFinder(project);
  };
  later.textContent = 'Later';
  start.textContent = 'Start migration';
  start.disabled = true;
  start.hidden = false;
  note.textContent = '';
  body.innerHTML = '<p class="pending-status" role="status">Checking drives, projects and worktrees…</p>';
  dialog.show();
  async function load(request) {
    clearTimeout(timer);
    start.disabled = true;
    if (request) {
      changed = true;
      note.textContent = 'Checking storage… Windows may ask for administrator approval.';
    }
    try {
      const response = await fetch('/api/ubuntu-storage', request ? {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      } : { cache: 'no-store' });
      const data = await response.json();
      if (closed) return;
      if (!response.ok) throw new Error(data.error || 'Could not check storage.');
      const { disk, jobs, working, complete } = data;
      const drives = disk ? [disk] : data.drives;
      const options = drives.map(d => `<option value="${esc(d.serial)}">${esc(d.label)} (${esc(d.letter)})${disk ? '' : ' · ' + size(d.free) + ' free'}</option>`).join('');
      const hint = disk
        ? (complete ? 'Migration complete. Start a run in each project to check its paths here.' : 'Orc will use this drive for new projects. You can close this window.')
        : 'Orc will create a Linux virtual disk here without formatting the drive. New projects will use it too.';
      const markup = `<orc-select id="ubuntu-drive" label="Drive for Ubuntu projects" ${disk || !options ? 'disabled' : ''}>${options}</orc-select>
        <p>${hint}</p>
        <table aria-label="Projects to move"><thead><tr><th>Project</th><th>${disk ? 'Original storage' : 'Current storage'}</th><th>Status</th></tr></thead>
          <tbody>${jobs.map(row).join('')}</tbody></table>
        <p>${disk ? 'Your original files stay where they are.' : 'Orc will wait for busy projects and check each copy before switching. Your original files will stay where they are.'}</p>`;
      if (previous !== markup || !$('ubuntu-drive')) {
        body.innerHTML = markup;
        previous = markup;
      }
      const drive = $('ubuntu-drive');
      later.textContent = disk ? 'Close' : 'Later';
      start.hidden = Boolean(working || complete);
      start.textContent = disk ? 'Retry' : 'Start migration';
      if (disk) {
        changed = true;
        note.textContent = data.message || (!data.online && !working ? 'Reconnect the selected drive and retry.' : '');
        start.disabled = working;
        start.onclick = () => load({ action: 'retry' });
        if (working) timer = setTimeout(() => load(), 3000);
      } else {
        const validate = () => {
          const picked = drives.find(d => d.serial === drive.value);
          const enough = picked && picked.free >= data.needed;
          note.textContent = !picked ? 'Connect a local NTFS drive and check again.'
            : enough ? '' : `Orc needs ${size(data.needed)} free. Choose a larger drive.`;
          start.disabled = !enough;
        };
        if (drives.length) drive.value = drives[0].serial;
        drive.onchange = validate;
        validate();
        start.onclick = () => load({ action: 'start', serial: drive.value });
        if (!options) {
          start.disabled = false;
          start.textContent = 'Check again';
          start.onclick = () => load();
        }
      }
    } catch (error) {
      if (closed) return;
      body.querySelector('.pending-status')?.remove();
      note.textContent = error.message;
      start.hidden = false;
      start.disabled = false;
      start.textContent = 'Check again';
      start.onclick = () => load();
    }
  }
  load();
}
