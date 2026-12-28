// Reports include computers hidden from the sidebar and work in either run-list mode.
import { esc } from './core.js';
import { launchLaptops } from './linked-runs.js';

export function reportMachines() {
  if (!launchLaptops.length) return [{ id: 'self', current: true, name: 'This machine' }];
  return launchLaptops.map(({ id, peerId, name, current, href, asleep, connect }) =>
    ({
      id, peerId, current, href, connect, unavailable: !current && (asleep || !href),
      name: launchLaptops.some(item => item.id !== id && item.name === name)
        ? `${name} (${(peerId || id).slice(-6)})` : name,
    }));
}

export function machinePicker(id, machines, value) {
  if (machines.length < 2) return '';
  const options = [{ id: '', name: 'All machines' }, ...machines];
  return `<orc-select id="${id}" size="compact" aria-label="Machine" data-focus="${id}">${options.map(item =>
    `<option value="${esc(item.id)}"${item.id === value ? ' selected' : ''}>${esc(item.name)}</option>`).join('')}</orc-select>`;
}

// Phones go directly to the approved destination. Desktop windows (including
// switched windows) use the local link, which resolves "self" on the viewer.
export async function readReport(machine, part, { year, signal, headers } = {}) {
  const query = year ? '?year=' + year : '';
  const path = part === 'activity' ? '/api/runs?part=activity'
    : part === 'year-in-review' ? '/api/year-in-review/usage' + query : '/api/' + part;
  const phone = !machine.current && machine.connect;
  const url = machine.current ? path : phone ? new URL(path, machine.href)
    : '/api/link/sidebar/' + encodeURIComponent(machine.id) + '/' + part + query;
  const response = await fetch(url, {
    cache: 'no-store', signal, redirect: 'error',
    credentials: phone ? 'include' : 'same-origin', headers: phone ? undefined : headers,
  });
  if (response.headers.get('X-Orc-Link-Offline')) throw new Error('Machine offline.');
  if (!response.ok && response.status !== 304) throw new Error(`Orc answered ${response.status}.`);
  return response;
}

export function missingMachines(machines) {
  if (!machines.length) return '';
  const names = machines.map(item => item.name).join(', ');
  const hint = machines.some(item => item.connect && !item.unavailable)
    ? ' Open each machine in Connect to check access.' : '';
  return `Unavailable: ${names}.${hint}`;
}
