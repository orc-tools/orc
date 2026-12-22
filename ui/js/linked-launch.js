import { readLaunchProjects } from './linked-runs.js';

async function post(route, body, name) {
  const response = await fetch('/api/link/' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error) {
    throw new Error(data?.error || `Couldn’t reach ${name}. Check its connection and Orc version, then retry.`);
  }
  return data;
}

// Only a unique origin identifies a copy when the user picked just a laptop.
export async function loadDestination(destination) {
  const { computer, origin } = destination;
  if (origin) {
    const catalog = await readLaunchProjects(computer.id);
    if (catalog.offline) throw new Error(`Couldn’t reach ${computer.name}.`);
    const matches = catalog.rows.map(row => typeof row === 'string'
      ? { name: origin.name, launchKey: row } : row)
      .filter(row => origin.launchKey && row.launchKey === origin.launchKey);
    if (matches.length !== 1) {
      destination.missing = true;
      throw new Error(`No unique match for ${origin.name} on ${computer.name}. Choose a project or use No project.`);
    }
    destination.project = matches[0];
  }
  const key = destination.project?.checkoutKey || destination.project?.launchKey;
  if (destination.project && !key) throw new Error('Choose a project before sending.');
  destination.launchKey = key || '';
  const options = await post('launch-options', { target: computer.id, launchKey: destination.launchKey }, computer.name);
  if (!options.headlessAvailable || !options.agents?.length) {
    throw new Error(`Connect an agent on ${computer.name} before sending.`);
  }
  return options;
}

export async function sendToDestination(destination, request, attachments) {
  const { computer, launchKey } = destination;
  const { requestId, ...settings } = request;
  delete settings.repo;
  const body = { target: computer.id, launchKey, attachments, request: settings };
  // A dropped reply may mean the run already exists. Reuse its id only
  // for an identical request, including the checkout and attachment list.
  const signature = JSON.stringify(body);
  if (destination.retry?.signature !== signature) destination.retry = { signature, requestId };
  settings.requestId = destination.retry.requestId;
  const data = await post('launch', body, computer.name);
  if (!data.runId || (data.state && !['started', 'queued', 'repeat'].includes(data.state))) throw new Error(`No run confirmed on ${computer.name}. Retry to check.`);
  destination.retry = null;
  return data;
}
