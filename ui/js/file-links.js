// orc-ui: where a file named in Chat or a PR body opens: the Files panel when
// the run's checkout has it, and its GitHub page when it does not.

import { toast } from './core.js';
import { openRunFile } from './files-panel.js';
import { revealDiffPanel } from './panel-navigation.js';

async function githubPage(runId, path, { missing = false } = {}) {
  const query = new URLSearchParams({ path, ...(missing ? { missing: '1' } : {}) });
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/remote-url?${query}`, { cache: 'no-store' });
  const page = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(page.error || 'Could not find this file on GitHub');
  return page;
}

function openPage(page, lines, title) {
  const range = lines ? `#L${lines.start}${lines.end > lines.start ? `-L${lines.end}` : ''}` : '';
  window.open(page.url + range, '_blank', 'noopener');
  const repository = new URL(page.url).pathname.split('/').slice(1, 3).join('/');
  toast(title, { tone: 'success', description: page.ref === 'HEAD' ? repository : `${repository} on ${page.ref}` });
}

export async function openOnGithub(runId, path, lines = null) {
  const page = await githubPage(runId, path);
  if (!page.url) throw new Error(`${path} is not on GitHub: it is not pushed, and ${page.ref} does not have it`);
  openPage(page, lines, 'Opened on GitHub');
}

let latest = 0;
// Opens GitHub for a file the run's checkout lacks. False when the checkout
// has it, or GitHub does not, so the caller opens it the usual way. A lookup
// can take a moment: once the reader has clicked another link, or
// `stillWanted` says they left the page, there is nothing left to open.
export async function openMissingOnGithub(runId, path, lines = null, stillWanted = () => true) {
  const mine = ++latest;
  const page = await githubPage(runId, path, { missing: true }).catch(() => null);
  if (mine !== latest || !stillWanted()) return true;
  if (!page?.url) return false;
  openPage(page, lines, 'Not checked out here, so opened on GitHub');
  return true;
}

export function linkLines(link) {
  const [start, end] = (link.dataset.chatFileLines || '').split('-').map(Number);
  return start ? { start, end } : null;
}

let opening = null;
export async function openFileLink(runId, path, lines = null, stillWanted = () => true) {
  const key = `${runId}\n${path}`;
  if (opening === key) return;
  opening = key;
  try {
    if (await openMissingOnGithub(runId, path, lines, stillWanted)) return;
    openRunFile(runId, path, lines);
    revealDiffPanel('files');
  } finally {
    if (opening === key) opening = null;
  }
}
