// Conversations a package's agent keeps outside Orc, such as Amp threads no
// run started. A plugin can offer its own list in the computer menu.
import { loadStyles } from './lazy-css.js';

const lists = new Map();

const seconds = stamp => Date.parse(stamp) / 1000;
const labels = { working: 'Running', merging: 'Merging', deploying: 'Deploying', waiting: 'Needs you',
  approval: 'Needs you', ready: 'Ready', replied: 'Replied', idle: 'Idle', error: 'Failed', stopped: 'Stopped' };
export const threadStateLabel = state => Object.hasOwn(labels, state) ? labels[state] : '';
export const threadRunning = state => ['working', 'merging', 'deploying'].includes(state);

// `meta` holds what the list's search, filters and groups read of a run.
// A thread can take another message even when its executor has stopped.
const listRow = (agent, thread, view) => ({
  id: thread.id,
  thread: { href: view ? `#${encodeURIComponent(view)}/${encodeURIComponent(thread.id)}` : '', url: thread.url, place: thread.place || '', messages: thread.messages || 0, state: thread.state || '',
    ...(thread.galleryImage ? { galleryImage: thread.galleryImage, source: agent === 'amp' ? 'Amp' : agent } : {}),
    needsReply: !!thread.attention, started: seconds(thread.startedAt) || seconds(thread.updatedAt) || 0 },
  mtime: seconds(thread.updatedAt),
  meta: { title: thread.title, sourceRef: agent, harness: agent, projectContext: thread.project || '',
    sessionAlive: true, sessionActivity: threadRunning(thread.state) ? 'running' : 'idle' },
});

let selected = null;
export const threadSources = () => [...lists.values()].filter(list => list.label);
export const activeThreadSource = () => lists.get(selected);
export function selectThreadSource(plugin) {
  if (selected === plugin || (plugin && !lists.get(plugin)?.label)) return;
  selected = plugin;
  document.dispatchEvent(new CustomEvent('orc:thread-source'));
}

export function setPluginThreads(plugin, agent, threads, view = '', source = {}) {
  const signature = threads.length || source.label ? JSON.stringify([agent, threads, view, source]) : undefined;
  if (lists.get(plugin)?.signature === signature) return;
  if (signature) lists.set(plugin, { ...source, plugin, agent, signature, rows: threads.map(thread => listRow(agent, thread, view)) });
  else lists.delete(plugin);
  if (selected === plugin && !source.label) selectThreadSource(null);
  loadStyles(signature ? ['/plugin-threads.css'] : [])
    .then(() => document.dispatchEvent(new CustomEvent('orc:plugin-threads')));
}

// The page is going away and may be drawn a moment longer, so nothing redraws.
export const clearPluginThreads = () => lists.clear();

export const pluginThreads = ({ sharedOnly = false } = {}) =>
  [...lists.values()].flatMap(list => sharedOnly && list.label ? [] : list.rows);
