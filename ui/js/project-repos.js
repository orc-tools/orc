import { formatBytes } from './download-notice.js';

export const githubRepoName = text => {
  const match = /^(?:(?:https?:\/\/|ssh:\/\/git@)github\.com\/|git@github\.com:)?([a-z\d][a-z\d-]*)\/([\w.][\w.-]*?)(?:\.git)?\/?$/i.exec(text.trim());
  return match ? `${match[1]}/${match[2]}` : '';
};

export const repoSize = repo => repo.sizeKiB > 0 ? formatBytes(repo.sizeKiB * 1024).replace('.0 MB', ' MB') : '';

// A bare name searches the account. Only a complete GitHub reference can
// trigger a lookup outside it. Keep local paths out of the request.
export function repoQuery(text) {
  const name = text.trim();
  if (name.length < 2 || /^[~.]/.test(name)) return '';
  return githubRepoName(name) || (/^[\w.-]+(?:\s+[\w.-]+)*$/.test(name) ? name : '');
}

export async function projectRepos(query = '') {
  const name = repoQuery(query);
  if (!query || name) {
    try {
      const res = await fetch('/api/github-repos' + (name ? '?q=' + encodeURIComponent(name) : ''));
      if (res.ok) {
        const body = await res.json();
        if (body.available) return body;
      }
    } catch {}
  }
  return { available: false, repos: [] };
}

export async function readClone(response, progress) {
  if (!response.headers.get('content-type')?.includes('application/x-ndjson')) {
    return { status: response.status, result: await response.json() };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) throw new Error('Lost the connection to Orc. Check the destination folder before retrying.');
    const lines = (pending + decoder.decode(value, { stream: true })).split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue; // Sent while Git has nothing to say.
      const event = JSON.parse(line);
      if (event.result) return event;
      progress(event);
    }
  }
}

export function requestClone({ repo, target, dir }, progress = () => {}) {
  return fetch(target ? '/api/link/clone' : '/api/project-clone', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    body: JSON.stringify({ target, repo, dir }),
  }).then(response => readClone(response, progress));
}
