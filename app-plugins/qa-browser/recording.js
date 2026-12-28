// Auto-QA uses the existing local recording preferences. They save independently of project config.
import { settingsRowHtml } from '/js/settings-sections.js';

const switches = [
  ['autoRunReviews', 'Record pull request reviews in the background'],
  ['autoRunShip', 'Record my runs at Ship in the background'],
  ['includeBreakIt', 'Run Break-It after full walkthroughs'],
  ['showOverlay', 'Show the pointer and captions in recordings'],
];

export async function mountRecordingSettings(root) {
  if (!root) return;
  const endpoint = '/api/qa-director/settings';
  const status = root.querySelector('[role="status"]');
  const fields = root.querySelector('[data-recording-fields]');
  async function settings(patch) {
    const response = await fetch(endpoint, patch ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
    } : { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Recording settings are unavailable.');
    return data;
  }
  try {
    const { settings: saved, tools } = await settings();
    if (!root.isConnected) return;
    const group = (key, label, options) => settingsRowHtml(label, `<orc-segmented data-recording="${key}" label="${label}" value="${saved[key]}">
      ${Object.entries(options).map(([value, name]) => `<button type="button" value="${value}">${name}</button>`).join('')}
      </orc-segmented>`);
    fields.innerHTML = switches.map(([key, label]) =>
      `<orc-switch class="settings-check" data-recording="${key}" label="${label}" ${saved[key] ? 'checked' : ''}></orc-switch>`).join('')
      + group('viewport', 'Recording size', { desktop: 'Desktop', phone: 'Phone' })
      + group('attachFormat', 'PR attachment', { gif: 'GIF', mp4: 'MP4' });
    const hint = tools.ok ? 'Background recording waits during a guided review.' : tools.issues.join(' ');
    status.textContent = hint;
    let writes = Promise.resolve();
    for (const control of fields.querySelectorAll('[data-recording]')) {
      control.addEventListener('change', () => {
        const key = control.dataset.recording;
        const property = control.matches('orc-switch') ? 'checked' : 'value';
        const value = control[property];
        status.textContent = 'Saving…';
        writes = writes.then(async () => {
          try {
            const result = await settings({ [key]: value });
            saved[key] = result.settings[key];
            status.textContent = hint;
          } catch (error) {
            if (control[property] === value) control[property] = saved[key];
            status.textContent = 'Could not save this setting. ' + error.message;
          }
        });
      });
    }
  } catch (error) {
    status.textContent = error.message;
  }
}
