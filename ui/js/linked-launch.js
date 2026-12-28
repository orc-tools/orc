import { readLaunchProjects } from './linked-runs.js';
import { githubRepoName } from './project-repos.js';

export async function postLinked(route, body, name, signal) {
  const response = await fetch('/api/link/' + route, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error) {
    const error = new Error(data?.error || `Couldn’t reach ${name}. Check its connection and Orc version, then retry.`);
    throw Object.assign(error, { status: response.status, code: data?.code });
  }
  return data;
}

// What a saved draft keeps of its project. The rest is read again on reconnect.
export function pickedProject(project) {
  if (!project) return null;
  const { name, launchKey, checkoutKey, githubRepo, localPath } = project;
  return { name, launchKey, checkoutKey, githubRepo, localPath };
}

// Older drafts saved a pick as "project on computer", once per reload.
export function namedPick({ project, launchKey }, computers) {
  const named = computers.filter(item => !item.current && item.name && project.endsWith(` on ${item.name}`));
  if (named.length !== 1) return null;
  const [computer] = named;
  let name = project;
  while (name.endsWith(` on ${computer.name}`)) name = name.slice(0, -` on ${computer.name}`.length);
  if (!launchKey && name !== 'No project') return null;
  return { computer, origin: launchKey ? { name, launchKey } : null };
}

// Checkout keys belong to one computer. Only the origin travels between them.
export function checkoutChoice(rows, origin, expected) {
  const slug = typeof origin.githubRepo === 'string' && githubRepoName(origin.githubRepo).toLowerCase();
  const matches = rows.flatMap(row => {
    if (typeof row === 'string') return row === origin.launchKey ? [{ name: origin.name, launchKey: row }] : [];
    if (!row) return [];
    const same = origin.launchKey && row.launchKey
      ? row.launchKey === origin.launchKey
      : slug && typeof row.githubRepo === 'string' && row.githubRepo.toLowerCase() === slug;
    return same || (origin.launchKey && row.checkoutKey === origin.launchKey) ? [row] : [];
  });
  const project = expected ? matches.find(row => row.checkoutKey === expected)
    : matches.length === 1 ? matches[0] : null;
  return { project, matches, changed: Boolean(expected && !project) };
}

export async function loadDestination(destination) {
  const { computer, origin } = destination;
  if (origin && !destination.project) {
    const catalog = await readLaunchProjects(computer.id);
    if (catalog.offline) throw new Error(`Couldn’t reach ${computer.name}.`);
    Object.assign(destination, checkoutChoice(catalog.rows, origin, destination.expected));
    if (!destination.project) {
      destination.missing = true;
      destination.legacy = catalog.legacy;
      return null;
    }
  }
  const key = destination.project?.checkoutKey || destination.project?.launchKey;
  if (destination.project && !key) throw new Error('Choose a project before sending.');
  destination.launchKey = key || '';
  const options = await postLinked('launch-options', { target: computer.id, launchKey: destination.launchKey }, computer.name);
  if (!options.headlessAvailable || !options.agents?.length) {
    throw new Error(`Connect an agent on ${computer.name} before sending.`);
  }
  return options;
}

export function retryRequestId(destination, body, requestId) {
  // A dropped reply may mean the run already exists. Reuse its id only
  // for an identical request, including the checkout and attachment list.
  const signature = JSON.stringify(body);
  if (destination.retry?.signature !== signature) destination.retry = { signature, requestId };
  return destination.retry.requestId;
}

export async function sendToDestination(destination, request, attachments) {
  const { computer, launchKey } = destination;
  const { requestId, ...settings } = request;
  delete settings.repo;
  const body = { target: computer.id, launchKey, attachments, request: settings };
  settings.requestId = retryRequestId(destination, body, requestId);
  const data = await postLinked('launch', body, computer.name);
  if (!data.runId || (data.state && !['started', 'queued', 'repeat'].includes(data.state))) throw new Error(`No run confirmed on ${computer.name}. Retry to check.`);
  destination.retry = null;
  return data;
}
