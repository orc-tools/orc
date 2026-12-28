import { linkedId } from './linked-runs.js';
import { readStars, starredRuns } from './run-pictures.js';

// Home follows the project picker, independently of which sidebar is showing.
// Keep only the current project's reads. A late reply cannot restore a removed copy.
const reads = new Map();
export function homeHistory(copies, gallery, refresh) {
  const starred = starredRuns(readStars(gallery));
  const keep = new Set();
  const rows = [];
  for (const { computer, project, unavailable } of copies) {
    if (computer.current || computer.connect || computer.asleep || !computer.href || unavailable || !project.checkoutKey) continue;
    const key = JSON.stringify([computer.id, computer.href, project.checkoutKey]);
    if (keep.has(key)) continue;
    keep.add(key);
    const state = reads.get(key) || { rows: [], next: 0 };
    reads.set(key, state);
    if (!state.pending && Date.now() >= state.next) {
      state.pending = new AbortController();
      const params = new URLSearchParams({ checkout: project.checkoutKey });
      const prefix = linkedId(computer.id, '');
      for (const id of starred) if (id.startsWith(prefix)) params.append('star', id.slice(prefix.length));
      const url = '/api/link/sidebar/' + encodeURIComponent(computer.id) + '/home?' + params;
      fetch(url, { cache: 'no-store', signal: state.pending.signal }).then(response => response.ok ? response.json() : [])
        .catch(() => []).then(result => {
          if (reads.get(key) !== state) return;
          state.pending = null;
          state.next = Date.now() + 10000;
          state.rows = Array.isArray(result) ? result.filter(row => row?.meta && typeof row.id === 'string' && /^[a-z0-9][a-z0-9._-]{0,120}$/i.test(row.id)) : [];
          refresh();
        });
    }
    for (const row of state.rows) {
      rows.push({ id: linkedId(computer.id, row.id), originalId: row.id, owner: computer.id, checkout: project.checkoutKey,
        source: computer.name, origin: new URL(computer.href).origin, meta: row.meta, mtime: row.mtime,
        merged: row.merged, files: Array.isArray(row.files) ? row.files.filter(file => typeof file?.path === 'string') : [],
        shots: Array.isArray(row.shots) ? row.shots.filter(shot => typeof shot?.afterPath === 'string') : [], viewOnly: true });
    }
  }
  for (const [key, state] of reads) if (!keep.has(key)) {
    reads.delete(key);
    state.pending?.abort();
  }
  return rows;
}
