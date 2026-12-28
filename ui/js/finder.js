// orc-ui: showing a file Orc saved on this computer, and saying how big it is, and
// zipping a private plugin into Downloads.

import { toast } from './core.js';
import { formatBytes } from './download-notice.js';
import { fileManagerName, showInFileManagerLabel } from './platform.js';

export { formatBytes, fileManagerName };

// Finder and the clipboard take a path on disk, and Chat and the Assets tab
// name a file from the run's checkout.
export function checkoutPathOnDisk(run, path) {
  if (/^(?:\/|~(?:\/|$))/.test(path)) return path;
  const checkout = run.meta?.worktree?.path || run.meta?.repoPath || run.meta?.mainRepoPath;
  return checkout ? `${checkout.replace(/\/$/, '')}/${path.replace(/^\.\//, '')}` : null;
}

export const revealInFileManagerLabel = () => (window.ORC_INSTANCE?.windows ? 'Show in Explorer' : 'Reveal in Finder');

export function revealInFinder(path) {
  const manager = fileManagerName();
  fetch('/api/finder/reveal', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }),
  }).then(async response => {
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `${manager} did not open`);
  }).catch(error => toast(`Could not show it in ${manager}`, { tone: 'error', description: error.message }));
}

export async function localImageAction(action, url) {
  const response = await fetch(`/api/image/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || (action === 'reveal' ? `${fileManagerName()} did not open` : 'Clipboard write failed'));
  }
}

// The source checkout's private plugins, [{id, name}]: none away from this Mac.
export async function checkoutPlugins(signal) {
  try {
    const res = await fetch('/api/installer', { cache: 'no-store', signal });
    const body = res.ok ? await res.json() : {};
    return Array.isArray(body.privatePlugins) ? body.privatePlugins : [];
  } catch {
    return [];
  }
}

// Settings → Plugins, its Themes list and the command palette each zip one plugin at a time.
export async function downloadPrivatePlugin(plugin) {
  const failed = `${plugin.name} did not download`;
  const zipping = toast(`Zipping ${plugin.name}…`, { tone: 'loading', description: 'Into Downloads' });
  try {
    const res = await fetch('/api/private-plugins/download', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: plugin.id }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      zipping.update({ title: failed, tone: 'error', description: body.error });
      return;
    }
    zipping.update({
      title: `Saved ${body.name}`, tone: 'success',
      description: [formatBytes(body.size), 'Downloads'].filter(Boolean).join(' · '),
      actions: [{ label: showInFileManagerLabel(), onClick: () => revealInFinder(body.path) }],
    });
  } catch {
    zipping.update({ title: failed, tone: 'error', description: 'Orc is not answering' });
  }
}
