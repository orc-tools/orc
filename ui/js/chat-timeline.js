import { firstOffsetAfter } from './vertical-offsets.js';
import { knownHarness } from './harnesses.js';
import { hintedLabel, shortcutHint } from './shortcuts.js';
// orc-ui: Chat timeline rules. Turns the items GET /api/runs/<id>/chat reads
// out of a run's transcript into the rows the Chat tab draws. It touches no
// DOM and fetches nothing, so the rules are testable on their own.
//
// A turn starts at a prompt (or a notice the agent answers, like a finished
// background task) and runs to the next one. While the agent works, its turn
// shows everything, newest tool call live at the bottom. Once a turn settles
// it folds to "Worked for 1m 2s" above its final reply, so the conversation
// reads as a conversation; errors and the final reply stay out of the fold.

const PLURAL = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const CATEGORY_SUMMARY = {
  command: n => `ran ${PLURAL(n, 'command')}`,
  edit: n => `edited ${PLURAL(n, 'file')}`,
  read: n => `read ${PLURAL(n, 'file')}`,
  search: n => `searched ${PLURAL(n, 'time')}`,
  web: n => `used the web ${PLURAL(n, 'time')}`,
  agent: n => `ran ${PLURAL(n, 'agent')}`,
  mcp: n => `called ${PLURAL(n, 'tool')}`,
  question: n => `asked ${PLURAL(n, 'question')}`,
  advisor: n => `asked the advisor${n === 1 ? '' : ` ${n} times`}`,
  skill: n => `loaded ${PLURAL(n, 'skill')}`,
  todo: () => 'updated the task list',
  other: n => `used ${PLURAL(n, 'tool')}`,
};
// Commands and edits lead a summary: they are what changed something.
const SUMMARY_LEAD = ['command', 'edit'];
// Distinct files, not calls: three edits to one file "edited 1 file".
const COUNT_DISTINCT = new Set(['edit', 'read']);

// "850ms", "4.2s", "42s", "3m 5s", "1h 2m"
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours) return `${hours}h ${minutes}m`;
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
}

// The live "Working for" counter: whole seconds, then the duration format.
export function formatElapsed(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '0s';
  return ms < 60000 ? `${Math.floor(ms / 1000)}s` : formatDuration(ms);
}

const joinPhrases = parts => parts.length < 2 ? parts.join('')
  : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);

export function summarizeWork(items) {
  const tools = items.filter(item => item.kind === 'tool');
  if (!tools.length) {
    const ms = items.reduce((sum, item) => sum + (item.durationMs || 0), 0);
    return ms ? `Thought for ${formatDuration(ms)}` : 'Thought';
  }
  const counts = new Map();
  for (const tool of tools) {
    const category = CATEGORY_SUMMARY[tool.category] ? tool.category : 'other';
    if (!counts.has(category)) counts.set(category, new Set());
    counts.get(category).add(COUNT_DISTINCT.has(category) ? tool.title : tool.id);
  }
  const rank = category => {
    const lead = SUMMARY_LEAD.indexOf(category);
    return lead >= 0 ? lead : category === 'other' ? SUMMARY_LEAD.length + 1 : SUMMARY_LEAD.length;
  };
  const ranked = [...counts.keys()].sort((a, b) =>
    rank(a) - rank(b) || counts.get(b).size - counts.get(a).size);
  const shown = ranked.slice(0, 2).map(category => CATEGORY_SUMMARY[category](counts.get(category).size));
  const rest = ranked.slice(2).reduce((sum, category) => sum + counts.get(category).size, 0);
  if (rest) shown.push(`${PLURAL(rest, 'other action')}`);
  return capitalize(joinPhrases(shown));
}

// One tool line as {verb, subject, mono}: the verb in prose, the subject (a
// command, path or pattern) as the thing the agent touched.
export function workLabel(item, live = false) {
  if (item.kind === 'thinking') {
    if (live) return { verb: 'Thinking', subject: '', mono: false };
    return { verb: item.durationMs ? `Thought for ${formatDuration(item.durationMs)}` : 'Thought', subject: '', mono: false };
  }
  const running = item.status === 'running';
  const verb = (present, past) => running ? present : past;
  const subject = item.title || '';
  switch (item.category) {
    case 'command': return { verb: verb('Running', 'Ran'), subject, mono: true };
    case 'read': return { verb: verb('Reading', 'Read'), subject, mono: true };
    case 'edit': return { verb: verb('Editing', 'Edited'), subject, mono: true };
    case 'search': return { verb: verb('Searching', 'Searched'), subject, mono: true };
    case 'web': return { verb: verb('Fetching', 'Fetched'), subject, mono: false };
    case 'agent': return { verb: verb('Running agent', 'Ran agent'), subject, mono: false };
    case 'mcp': return { verb: verb('Calling', 'Called'), subject, mono: false };
    case 'question': return { verb: 'Asked', subject, mono: false };
    case 'advisor': return { verb: verb('Asking', 'Asked'), subject: 'the advisor', mono: false };
    case 'skill': return { verb: verb('Loading skill', 'Loaded skill'), subject, mono: true };
    case 'todo': return { verb: 'Updated the task list', subject: '', mono: false };
    case 'plan': return { verb: 'Planned', subject: planSummary(item.detail), mono: false };
    default: return { verb: verb('Using', 'Used'), subject: subject || item.name || 'a tool', mono: false };
  }
}

// A plan the agent wrote for itself (Claude's or Gemini's exit-plan-mode
// call) is its own next steps, not a request to the person: Orc only runs
// agents in auto or bypass mode, so nothing waits on it. It is one step line
// named by its first sentence, with the whole plan behind the line's toggle.
export function planSummary(text) {
  const plain = String(text || '')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .split(/\n/).map(line => line.replace(/^\s*(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, '')).join(' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*~]+/g, '')
    .replace(/\s+/g, ' ').trim();
  const sentence = plain.match(/^.+?[.!?](?=\s|$)/)?.[0] || plain;
  return sentence.length > 240 ? `${sentence.slice(0, 239).trimEnd()}…` : sentence;
}

// A message that reached the agent mid-turn (steer) joins that turn.
// A silent handoff starts the replacement session's turn without drawing a user bubble.
export const startsTurn = item => (item.kind === 'user' && !item.steer)
  || (item.kind === 'notice' && item.turn === true)
  || item.kind === 'handoff';
const endsTurn = item => item.kind === 'turn-end' || item.kind === 'interrupt';

// Whether the transcript itself says the agent finished its latest turn.
export function transcriptSettled(items) {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (endsTurn(item)) return true;
    if (item.kind === 'notice' && !item.turn) continue;
    if (item.kind === 'compaction') continue;
    return false;
  }
  return false;
}

// A prompt the heartbeat has not caught up with yet still reads as work.
const FRESH_PROMPT_MS = 20000;
export function chatWorking({ items = [], sessionRunning = false, sessionIdle = false, starting = false, now = Date.now() } = {}) {
  if (starting) return true;
  if (sessionIdle) return false;
  if (!items.length) return sessionRunning;
  if (transcriptSettled(items)) return false;
  if (sessionRunning) return true;
  const prompt = [...items].reverse().find(startsTurn);
  const at = prompt && Date.parse(prompt.at);
  return Number.isFinite(at) && now - at < FRESH_PROMPT_MS;
}

// Per path, summed across a turn's edits.
export function changedFiles(items) {
  const files = new Map();
  for (const item of items) {
    if (item.kind !== 'tool' || !Array.isArray(item.files)) continue;
    for (const file of item.files) {
      if (!file || !file.path) continue;
      const entry = files.get(file.path) || { path: file.path, additions: 0, deletions: 0 };
      if (file.fullPath) entry.fullPath = file.fullPath;
      entry.additions += Number(file.additions) || 0;
      entry.deletions += Number(file.deletions) || 0;
      files.set(file.path, entry);
    }
  }
  return [...files.values()];
}

// run_files.MEDIA_TYPES in ui/run_files.py, which serves them.
const MEDIA_FILES = [
  ['audio', /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|orcclip)$/i],
  ['video', /\.(mp4|m4v|webm|mov|ogv)$/i],
  ['image', /\.(png|jpe?g|webp|gif|bmp|avif)$/i],
];

// 'audio', 'video' or 'image' for a file the media route serves, else null.
export function mediaKind(path) {
  return MEDIA_FILES.find(([, pattern]) => pattern.test(path))?.[0] || null;
}

// Media images published by a turn's completed `orc-publish-question` call,
// in the order the helper reported them, so Chat can display them inline even
// if the assistant reply omitted markdown image embeds.
export function publishedMediaImages(body) {
  if (!Array.isArray(body) || !body.length) return [];
  const seen = new Set();
  const images = [];
  const collect = parsed => {
    if (!Array.isArray(parsed?.media)) return;
    for (const entry of parsed.media) {
      if (typeof entry !== 'string') continue;
      const clean = entry.trim().replace(/^\.\//, '');
      if (!clean.startsWith('media/') || mediaKind(clean) !== 'image' || seen.has(clean)) continue;
      seen.add(clean);
      images.push(clean);
    }
  };
  for (const item of body) {
    if (item?.kind !== 'tool' || item.status !== 'done' || typeof item.output !== 'string') continue;
    if (!String(item.detail || item.title || '').includes('orc-publish-question')) continue;
    if (!item.output.includes('"media"')) continue;
    let parsedAny = false;
    for (const rawLine of item.output.split('\n')) {
      const line = rawLine.trim();
      if (!line.startsWith('{')) continue;
      try {
        collect(JSON.parse(line));
        parsedAny = true;
      } catch {}
    }
    if (!parsedAny) {
      const start = item.output.indexOf('{');
      const end = item.output.lastIndexOf('}');
      if (start !== -1 && end > start) {
        try { collect(JSON.parse(item.output.slice(start, end + 1))); } catch {}
      }
    }
  }
  return images;
}

// A media path Chat, PR bodies, or rendered documents can open in Assets:
// local `file://` URLs unwrap to their path, while web/unsafe URLs, shell
// commands, traversal (`..` / `.git`), and bare filenames (unless
// `allowBare` is explicitly requested to match a run/diff file) are ignored.
export function mediaReferencePath(value, { allowBare = false } = {}) {
  if (typeof value !== 'string') return null;
  let path = value.trim();
  if (!path || /[\r\n\t\0<>"'`?*|]/.test(path)) return null;
  if (/^file:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      if (url.hostname && url.hostname.toLowerCase() !== 'localhost') return null;
      path = decodeURIComponent(url.pathname);
    } catch {
      return null;
    }
  } else if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) {
    return null;
  }
  path = path.replace(/\\/g, '/');
  if (!path || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) return null;
  if (path.split('/').some(part => part === '..' || part === '.git')) return null;
  if (/\s-(?:[A-Za-z]|-)|(?:^|\s)(?:&&|\|\|)(?:\s|$)|;/.test(path)) return null;
  if (/\s/.test(path) && !allowBare && !/^(?:\/|~\/|\.\/)/.test(path)) return null;
  if (!mediaKind(path)) return null;
  if (!allowBare && !path.includes('/')) return null;
  return path;
}

// Per file in a run's diff.patch, in patch order. Only hunk lines count, so a
// removed "--- x" line is a deletion, not a header. A media file carries its
// kind, so the card can play it and the Assets tab can list it. One the diff
// deletes is `removed` and carries the blob git still holds it under; without
// that id nothing can show it, so it is no asset. A symlink that became a file
// is a deleted link and a new file under one path: only the file is an asset.
export function diffFiles(patch) {
  const files = [];
  let file = null;
  let inHunk = false;
  for (const line of patch.split('\n')) {
    const head = line.match(/^diff --git a\/.* b\/(.*)$/);
    if (head) {
      file = { path: head[1], additions: 0, deletions: 0 };
      const media = mediaKind(file.path);
      if (media) file.media = media;
      files.push(file);
      inHunk = false;
    } else if (!file) {
      continue;
    } else if (!inHunk && line.startsWith('deleted file mode')) {
      if (/(^|\/)readme\.md$/i.test(file.path)) file.deleted = true;
      if (file.media && /^deleted file mode 100(?:644|755)$/.test(line)) file.removed = true;
      else delete file.media;
    } else if (!inHunk && file.removed && line.startsWith('index ')) {
      const blob = /^index ((?:[0-9a-f]{40}|[0-9a-f]{64}))\.\./.exec(line)?.[1];
      if (blob) file.blob = blob;
    } else if (line.startsWith('@@')) {
      inHunk = true;
    } else if (inHunk && line.startsWith('+')) {
      file.additions++;
    } else if (inHunk && line.startsWith('-')) {
      file.deletions++;
    }
  }
  for (const removed of files) {
    if (!removed.removed || removed.blob) continue;
    delete removed.media;
    delete removed.removed;
  }
  return files;
}

// Audio and video play in turn, as one run's clips; images only show.
export const isClip = file => file.media === 'audio' || file.media === 'video';
// The clips a run made or changed, which the chat's play button runs through.
// A removed clip plays only from the Assets tab and the diff.
export const madeClips = files => files.filter(file => isClip(file) && !file.removed).map(file => file.path);

// Audio and video a run saved in its own folder rather than its repository,
// such as voice takes waiting on an audition: no diff or edit names them, so
// they come from the run's file list, and play from the run folder.
// Captures under shots/ are proof of a change, not something it made.
export function runFolderClips(runFiles) {
  return (runFiles || [])
    .filter(file => typeof file?.path === 'string' && !file.path.startsWith('shots/'))
    .map(file => ({ path: file.path, media: mediaKind(file.path), runFolder: true }))
    .filter(isClip);
}

export function filePathParts(path) {
  const start = path.lastIndexOf('/') + 1;
  return { dir: path.slice(0, start), base: path.slice(start) };
}

const FILES_SHOWN = 8;

// `folderClips` are the run folder's own clips, which play after the
// changed ones; a path the change already has plays once, from the change.
function filesRow(id, files, { expanded, fromDiff, hasDiff, folderClips = [] }) {
  const dir = files.length > 1 ? filePathParts(files[0].path).dir : '';
  const sharedFolder = dir && files.every(file => filePathParts(file.path).dir === dir) ? dir : '';
  const moreId = `${id}:more`;
  const shown = expanded.has(moreId) ? files : files.slice(0, FILES_SHOWN);
  const changed = madeClips(files);
  const runFolder = folderClips.map(clip => clip.path).filter(path => !changed.includes(path));
  return {
    kind: 'files', id, files: shown, count: files.length, sharedFolder,
    additions: files.reduce((sum, file) => sum + file.additions, 0),
    deletions: files.reduce((sum, file) => sum + file.deletions, 0),
    more: files.length - shown.length, moreId, collapsible: files.length > FILES_SHOWN, fromDiff, hasDiff,
    clips: [...changed, ...runFolder], runFolderClips: runFolder,
  };
}

function turnDuration(turn) {
  const end = turn.body.find(item => item.kind === 'turn-end');
  if (end && Number.isFinite(end.durationMs)) return end.durationMs;
  const start = Date.parse(turn.prompt?.at);
  const last = Date.parse([...turn.body].reverse().find(item => item.at)?.at);
  return Number.isFinite(start) && Number.isFinite(last) && last >= start ? last - start : null;
}

// A stopped turn Orc paused, for whom ('queue' or 'you'), or interrupted for a
// new message ('message'), by turn index. Orc
// notes a pause just after its interrupt lands, and some harnesses stamp the
// interrupt a moment later still, so each pause goes to the stop nearest it
// in time, within PAUSE_SLACK_MS. A stop with no pause by it was Stop.
const PAUSE_SLACK_MS = 30000;
// Why the turn ended early, as its fold line and lone line read.
export const pausedLabel = by => (by === 'message' ? 'Interrupted by a new message' : by === 'queue' ? 'Paused by the queue' : by === 'you' ? 'Paused by you' : 'Paused');

function pausedTurns(turns, pauses) {
  const found = new Map();
  if (!pauses?.length) return found;
  const stops = turns.flatMap((turn, index) => {
    const at = Date.parse(turn.body?.find(item => item.kind === 'interrupt')?.at);
    return Number.isFinite(at) ? [{ index, at }] : [];
  });
  for (const pause of pauses) {
    const at = Date.parse(pause.at);
    if (!Number.isFinite(at)) continue;
    let nearest = null;
    for (const stop of stops) {
      const gap = Math.abs(stop.at - at);
      if (gap <= PAUSE_SLACK_MS && (!nearest || gap < nearest.gap)) nearest = { index: stop.index, gap };
    }
    if (nearest) found.set(nearest.index, pause.by);
  }
  return found;
}

// Out of a settled turn's fold: its final reply, anything that went wrong,
// and anything the person said into it.
const staysVisible = (item, terminal) => item === terminal || item.kind === 'user' || (item.kind !== 'tool' && item.images?.length > 0)
  || item.kind === 'compaction' || item.kind === 'interrupt' || item.kind === 'auto-merge'
  || (item.kind === 'notice' && item.tone !== 'info')
  || (item.kind === 'tool' && item.category === 'handoff');

// A live turn's group lists its finished steps one line each, so a step that
// finishes adds a line rather than rewriting the one above it. Past this
// many, unexpanded older steps fold behind a toggle while manually expanded
// steps stay open until closed.
export const LOG_STEPS = 3;
export const failedExit = item => Number.isInteger(item.exitCode) && item.exitCode !== 0;

export function hasDetail(item) {
  if (item.images?.length) return true;
  if (item.kind === 'thinking') return !!item.text;
  if (item.category === 'read' && !item.output) return false;
  return !!((item.detail && item.detail !== item.title) || item.output || item.diff || item.description
    || (item.todos && item.todos.length) || failedExit(item));
}

export const earlierToggleKey = rowId => `earlier:${rowId}`;
export const stepToggleKey = (rowId, itemId) => `${rowId}:${itemId}`;
export const isStepExpanded = (rowId, item, expanded) =>
  hasDetail(item) && expanded.has(stepToggleKey(rowId, item.id));

export function workLogState(row, expanded) {
  const items = row.items;
  const cutoff = Math.max(0, items.length - LOG_STEPS);
  const earlier = items.slice(0, cutoff);
  const recent = items.slice(cutoff);
  const openEarlier = [];
  let hiddenCount = 0;
  for (const item of earlier) {
    if (isStepExpanded(row.id, item, expanded)) openEarlier.push(item);
    else hiddenCount += 1;
  }
  const open = hiddenCount > 0 && expanded.has(earlierToggleKey(row.id));
  return {
    toggleKey: earlierToggleKey(row.id),
    hiddenCount,
    open,
    shown: open ? items : [...openEarlier, ...recent],
  };
}

function turnWorkExpansionKey(workIds, expanded) {
  if (!expanded.size || !workIds.length) return '';
  const hits = [];
  for (const key of expanded) {
    for (const gid of workIds) {
      if (key === earlierToggleKey(gid) || key.startsWith(`${gid}:`)) {
        hits.push(key);
        break;
      }
    }
  }
  return hits.length ? hits.sort().join('\0') : '';
}

// An empty thought between two tool calls is the model pausing, not news. It
// only shows when a group has nothing else to say.
function groupItems(group) {
  const meaningful = group.filter(item => item.kind !== 'thinking' || item.text);
  return meaningful.length ? meaningful : group;
}

// Agents end replies with an "Open in Orc.app" link so a terminal reader can
// jump to the run. Read in Orc, that link leads back to where the reader is,
// so the Chat drops lines holding nothing else. Links to answer.md stay: they
// open the answer panel. Lines inside a code fence stay too. `opensSelf` says
// whether a link leads to the run being read, whatever words the agent gave it.
const LINK_LINE = /^\s*(?:\[([^\]]*)\]\(\s*)?<?(https?:\/\/[^)\s>]+)>?\s*\)?\s*$/i;
const APP_LINK_LABEL = /^Open in Orc(?:\.app)?$/i;
export function withoutAppLinks(text, opensSelf = () => false) {
  let fenced = false;
  const lines = String(text || '').split('\n');
  const kept = lines.filter(line => {
    if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
    const link = !fenced && LINK_LINE.exec(line);
    if (!link) return true;
    const [, label, href] = link;
    return !opensSelf(href) && (!APP_LINK_LABEL.test(label || '') || /\/answer\.md$/i.test(href));
  });
  return kept.length === lines.length ? text : kept.join('\n').trim();
}

// Mid-turn sync nudges older Orc servers steered into busy Build turns.
// Conflict and dirty-overlap prompts carry different wording and stay visible.
const BUILD_SYNC_NUDGE = /^\[Orc\] \S+ moved to [0-9a-f]{7,} while you are building\. Once your current edit is saved, run `orc-sync-main --run-dir [^\n`]+` to merge \S+ into this worktree(?:, settle any conflict while you have the context, and reset buildBaseCommit)?\.$/;

export function isBuildSyncNudge(item) {
  return item?.kind === 'user'
    && !item.attachments?.length
    && !item.imageCount
    && BUILD_SYNC_NUDGE.test((item.text || '').trim());
}

const shownItemCache = new WeakMap();

function shownItemOf(item, opensSelf) {
  if (!item || typeof item !== 'object') return item;
  if (shownItemCache.has(item)) return shownItemCache.get(item);
  let out = item;
  if (isBuildSyncNudge(item)) {
    out = item.steer ? null : { id: item.id, kind: 'handoff', at: item.at };
  } else if (item.kind === 'assistant' && item.text) {
    const text = withoutAppLinks(item.text, opensSelf);
    if (text !== item.text) out = text ? { ...item, text } : null;
  }
  shownItemCache.set(item, out);
  return out;
}

const noticeTurns = new WeakSet();

function turnsFromItems(items, cache, opensSelf) {
  if (cache && cache.items === items && Array.isArray(cache.turns)) {
    return cache.turns;
  }
  let turns = [];
  let turnStarts = [];
  let startIdx = 0;
  if (cache && Array.isArray(cache.items) && Array.isArray(cache.turns) && Array.isArray(cache.turnStarts)) {
    const prev = cache.items;
    const limit = Math.min(prev.length, items.length);
    let common = 0;
    while (common < limit && prev[common] === items[common]) common += 1;
    let keep = 0;
    while (keep + 1 < cache.turns.length && cache.turnStarts[keep + 1] < common) {
      keep += 1;
    }
    if (keep > 0) {
      turns = cache.turns.slice(0, keep);
      turnStarts = cache.turnStarts.slice(0, keep);
      startIdx = cache.turnStarts[keep];
    }
  }
  let turn = { prompt: null, body: [] };
  let turnStart = -1;
  let turnHasNotice = false;
  const pushTurn = () => {
    if (turn.prompt || turn.body.length) {
      if (turnHasNotice) noticeTurns.add(turn);
      turns.push(turn);
      turnStarts.push(turnStart);
    }
  };
  for (let i = startIdx; i < items.length; i += 1) {
    const item = shownItemOf(items[i], opensSelf);
    if (!item) continue;
    if (item.kind === 'model-switch') {
      pushTurn();
      turns.push({ divider: item, prompt: null, body: [] });
      turnStarts.push(i);
      turn = { prompt: null, body: [] };
      turnStart = -1;
      turnHasNotice = false;
    } else if (startsTurn(item)) {
      pushTurn();
      turn = { prompt: item, body: [] };
      turnStart = i;
      turnHasNotice = false;
    } else {
      if (turnStart === -1) turnStart = i;
      if (item.kind === 'notice') turnHasNotice = true;
      turn.body.push(item);
    }
  }
  pushTurn();
  if (cache) Object.assign(cache, { items, turns, turnStarts });
  return turns;
}

// Context-window errors say "context limit" too, so match only usage, rate,
// quota, and timed reset notices.
const QUOTA_NOTICE = /\b(?:quota|rate[-_ ]limit(?:ed|_error)?|usage limit|(?:daily|weekly|monthly|session) limit|hit your (?:[\w-]+ )?limit|resets?\s+(?:in|at|after)\b)|·\s*resets?\b/i;
const STREAM_INTERRUPT_NOTICE = /\b(?:stream\s+(?:was\s+)?(?:interrupted|disconnected|closed|lost|reset|ended\s+(?:unexpectedly|prematurely))|connection\s+(?:was\s+)?(?:interrupted|lost|reset|dropped)|econnreset)\b/i;
const UNIT_MS = {
  ms: 1, millisecond: 1, milliseconds: 1,
  s: 1000, sec: 1000, secs: 1000, second: 1000, seconds: 1000,
  m: 60000, min: 60000, mins: 60000, minute: 60000, minutes: 60000,
  h: 3600000, hr: 3600000, hrs: 3600000, hour: 3600000, hours: 3600000,
  d: 86400000, day: 86400000, days: 86400000,
};
const RELATIVE_RESET = /\b(?:resets?\s+(?:in|after)|(?:try again|retry)\s+(?:in|after))\s+((?:\d+(?:\.\d+)?\s*(?:ms|milliseconds?|secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|[smhd])(?![a-z])(?:[\s,]+(?:and\s+)?)?)+)/i;
const DURATION_PART = /(\d+(?:\.\d+)?)\s*(ms|milliseconds?|secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|[smhd])(?![a-z])/gi;
const CLOCK_RESET = /(?:·\s*resets?|\bresets?\s+at|\bresets?(?=\s+\d{1,2}(?::\d{2}|\s*(?:am|pm)\b))|\btry again at)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s*\(([A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?)\))?/i;

export function isQuotaNotice(item) {
  return item?.kind === 'notice' && item.tone === 'error' && QUOTA_NOTICE.test(item.text || '');
}

export function isStreamInterruptNotice(item) {
  return item?.kind === 'notice' && item.tone === 'error' && STREAM_INTERRUPT_NOTICE.test(item.text || '');
}

function zonedClockMs(year, month, day, hour, minute, formatter) {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offsetAt = ms => {
    const parts = Object.fromEntries(formatter.formatToParts(ms).map(part => [part.type, Number(part.value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute, parts.second) - Math.floor(ms / 1000) * 1000;
  };
  const first = guess - offsetAt(guess);
  return guess - offsetAt(first);
}

export function quotaResetAt(item) {
  if (!isQuotaNotice(item)) return null;
  const text = String(item.text || '');
  const epoch = /\|(\d{10})\b/.exec(text);
  if (epoch) return Number(epoch[1]) * 1000;
  const base = Date.parse(item.at);
  if (!Number.isFinite(base)) return null;
  const relative = RELATIVE_RESET.exec(text);
  if (relative) {
    let total = 0;
    for (const match of relative[1].matchAll(DURATION_PART)) {
      total += Number(match[1]) * UNIT_MS[match[2].toLowerCase()];
    }
    return total > 0 ? base + total : null;
  }
  const clock = CLOCK_RESET.exec(text);
  if (!clock || (!clock[2] && !clock[3])) return null;
  const rawHour = Number(clock[1]);
  const minute = clock[2] ? Number(clock[2]) : 0;
  const meridiem = clock[3]?.toLowerCase() || null;
  if (minute > 59 || (meridiem ? rawHour < 1 || rawHour > 12 : rawHour > 23)) return null;
  const hour = meridiem ? (rawHour % 12) + (meridiem === 'pm' ? 12 : 0) : rawHour;
  if (!clock[4]) {
    const next = new Date(base);
    next.setHours(hour, minute, 0, 0);
    if (next.getTime() <= base) next.setDate(next.getDate() + 1);
    return next.getTime();
  }
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: clock[4], year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    const parts = Object.fromEntries(formatter.formatToParts(base).map(part => [part.type, Number(part.value)]));
    let candidate = zonedClockMs(parts.year, parts.month, parts.day, hour, minute, formatter);
    if (candidate <= base) candidate = zonedClockMs(parts.year, parts.month, parts.day + 1, hour, minute, formatter);
    return candidate;
  } catch {
    return null;
  }
}

const isAgentWork = item => item.kind === 'tool' || item.kind === 'thinking' || item.kind === 'assistant';
const isErrorNotice = item => item.kind === 'notice' && item.tone === 'error';

function noticeDividerSpec(item) {
  if (isQuotaNotice(item)) return { kind: 'quota-reset', text: 'Quota reset', match: isQuotaNotice };
  if (isStreamInterruptNotice(item)) return { kind: 'stream-resumed', text: 'Stream resumed', match: isStreamInterruptNotice };
  return null;
}

const EMPTY_MAP = new Map();
const EMPTY_SET = new Set();

function passedNoticeDividers(turns, working, now) {
  let afterNotice = null;
  let afterTurn = null;
  let switchedAfterNotice = null;
  const lastTurn = turns.length ? turns[turns.length - 1] : null;
  let lastTurnHasError = null;
  for (let turnIndex = 0; turnIndex < turns.length; turnIndex += 1) {
    const turn = turns[turnIndex];
    if (turn.divider || !noticeTurns.has(turn)) continue;
    const active = turnIndex === turns.length - 1 && working;
    let nextSwitchIndex = turns.length;
    for (let t = turnIndex + 1; t < turns.length; t += 1) {
      if (turns[t].divider) { nextSwitchIndex = t; break; }
    }
    const hasSwitchAfter = nextSwitchIndex < turns.length;
    const body = turn.body;
    for (let itemIndex = 0; itemIndex < body.length; itemIndex += 1) {
      const item = body[itemIndex];
      const spec = noticeDividerSpec(item);
      if (!spec) continue;
      if (spec.kind === 'quota-reset' && hasSwitchAfter) {
        (switchedAfterNotice ??= new Set()).add(item.id);
      }
      // Consecutive retries that hit the same wall with no agent work between
      // them collapse onto the last notice in that streak.
      let superseded = false;
      let resumedInTurn = false;
      for (let j = itemIndex + 1; j < body.length; j += 1) {
        const next = body[j];
        if (isAgentWork(next)) { resumedInTurn = true; break; }
        if (spec.match(next)) { superseded = true; break; }
      }
      let resumedLater = false;
      if (!superseded && !resumedInTurn) {
        outer: for (let t = turnIndex + 1; t < nextSwitchIndex; t += 1) {
          const laterBody = turns[t].body;
          for (let j = 0; j < laterBody.length; j += 1) {
            const next = laterBody[j];
            if (isAgentWork(next)) { resumedLater = true; break outer; }
            if (spec.match(next)) { superseded = true; break outer; }
          }
        }
      }
      if (superseded) continue;
      if (!resumedInTurn && !resumedLater) {
        outer2: for (let t = turnIndex + 1; t < nextSwitchIndex; t += 1) {
          const laterBody = turns[t].body;
          for (let j = 0; j < laterBody.length; j += 1) {
            if (isAgentWork(laterBody[j])) { resumedLater = true; break outer2; }
          }
        }
      }
      let activeAfter = false;
      if (!hasSwitchAfter && working && turns.length - 1 > turnIndex && !lastTurn.divider) {
        if (lastTurnHasError === null) lastTurnHasError = lastTurn.body.some(isErrorNotice);
        activeAfter = !lastTurnHasError;
      }
      const resetAt = spec.kind === 'quota-reset' && !hasSwitchAfter ? quotaResetAt(item) : null;
      const clockPassed = resetAt !== null && now >= resetAt;
      if (!resumedInTurn && !resumedLater && !activeAfter && !clockPassed) continue;
      const id = `${spec.kind}:${item.id}`;
      const divider = { kind: 'divider', id, item: { id, kind: spec.kind, text: spec.text } };
      if (resumedInTurn || active) (afterNotice ??= new Map()).set(item.id, divider);
      else (afterTurn ??= new Map()).set(turnIndex, divider);
    }
  }
  return {
    afterNotice: afterNotice || EMPTY_MAP,
    afterTurn: afterTurn || EMPTY_MAP,
    switchedAfterNotice: switchedAfterNotice || EMPTY_SET,
  };
}

// A message Orc resumed the run with. Whatever the person had queued went out
// in the same prompt, and stays their own message under the badge.
const hasOwnWords = item => !!((item.text || '').trim() || item.attachments?.length || item.imageCount
  || item.note || item.gateAnswers || item.promptFile);
function userRows(item) {
  const user = { kind: 'user', id: item.id, item };
  if (!item.resumed) return [user];
  const joined = hasOwnWords(item);
  const badge = { kind: 'resumed', id: `resumed:${item.id}`, item, joined };
  return joined ? [badge, user] : [badge];
}

const autoMergeRow = item => ({ kind: 'auto-merge', id: `auto-merge:${item.id}`, item });

// Puts the flips that happened during a turn where they happened in it: the
// ones before its first step under the prompt (`lead`), the rest among its
// steps, and any made since its newest step last (`since`).
function placeFlips(turn, flips) {
  const lead = [], since = [], inside = [...turn.body];
  for (const flip of flips) {
    const at = Date.parse(flip.at);
    const next = inside.findIndex(item => Date.parse(item.at) > at);
    if (next === 0 || Date.parse(turn.prompt?.at) >= at) lead.push(flip);
    else if (next === -1) since.push(flip);
    else inside.splice(next, 0, flip);
  }
  return { lead, since, inside };
}

// A live turn draws each group as a log of its latest steps (`log`), so a
// group a reply closes keeps its lines instead of turning into a summary.
export function groupRows(items, { live = false, afterNotice = null, switchedAfterNotice = null } = {}) {
  const rows = [];
  let group = null;
  for (const item of items) {
    // Work handed to another model stands out of the steps as a badge, and
    // hand-offs side by side share one row.
    if (item.kind === 'tool' && item.category === 'handoff') {
      group = null;
      const last = rows.at(-1);
      if (last?.kind === 'handoff') last.items.push(item);
      else rows.push({ kind: 'handoff', id: `handoff:${item.id}`, item, items: [item] });
      continue;
    }
    if (item.kind === 'tool' || item.kind === 'thinking') {
      if (!group) {
        group = { kind: 'work', id: `work:${item.id}`, items: [], log: live };
        rows.push(group);
      }
      group.items.push(item);
      continue;
    }
    group = null;
    if (item.kind === 'assistant') rows.push({ kind: 'assistant', id: item.id, item });
    else if (item.kind === 'user') rows.push(...userRows(item));
    else if (item.kind === 'notice') {
      const showQuotaAction = isQuotaNotice(item) && !switchedAfterNotice?.has(item.id);
      rows.push({ kind: 'notice', id: item.id, item, ...(showQuotaAction && { quota: true }) });
      const divider = afterNotice?.get(item.id);
      if (divider) rows.push(divider);
    }
    else if (item.kind === 'compaction') rows.push({ kind: 'divider', id: item.id, item });
    else if (item.kind === 'interrupt') rows.push({ kind: 'interrupt', id: item.id, item });
    else if (item.kind === 'auto-merge') rows.push(autoMergeRow(item));
  }
  for (const row of rows) {
    if (row.kind === 'work') row.items = groupItems(row.items);
  }
  return rows;
}

// Every row the Chat tab draws, in order.
//   items          transcript items in transcript order
//   working        the agent is on a turn right now
//   expanded       row ids the reader opened
//   startPrompt    {text, attachments} the run launched with, shown until the
//                  transcript records its first prompt
//   launch         {state, error} while a composer launch is still reporting
//   queued/outbox  messages waiting for the turn's end / on their way
//   queueStranded  the run's status no longer lets the queue go
//   queueError     why the last attempt to send the queue failed
//   turnFailure    {turn, error} when the latest turn failed, offered for Retry
//   stalled        stalledRun payload when a build or Persistent run stalled
//   permissionFallback {requested, effective, reason} when Claude settings
//                  stepped the launch's permission mode down
//   answer         a published answer.md, the reply to show when the
//                  conversation itself cannot be read
//   resultAt       the build result's time, or '' for an undated result
//   diffFiles      the run's diff.patch per file, summed on the last settled
//                  turn in place of that turn's own edits
//   folderClips    runFolderClips(run.files), offered on the last settled turn
//   detailed       false keeps a live turn to what the agent said and the
//                  step it is on now
//   now            clock ms used to tell whether a quota reset time has passed
//   prCards        where each of the run's pull requests stands
//                  (pr-status.js), one card each after the conversation
//   settingChanges Orc settings this run changed (ui/chat_settings.py),
//                  placed the same way, each with its Undo
//   watches        watches this run set (Automations), each a card placed
//                  where it was set and kept current
//   addedAutomations  what this run added to Automations when asked to,
//                  placed the same way, each with its Undo
//   autoMergeChanges  each time Auto merge was turned on or off, placed where
//                  it happened, inside a turn too
//   buildProgress  watched builds no PR card holds: a line on the deploy card
//                  for the push it deploys, else one card each after it
//   deploy         the run's Deploy after merge (ui/deploys.py). A successful
//                  deployment stays with the result when the chat continues.
//   fixingDeploy   true while a Fix it repair for the current failed deploy is
//                  running: hides the failure card and renames Thinking
//   orcUpdate      a merged Orc change that is not in the installed Orc yet:
//                  one card with Update now, under the deploy
//   deploySetup    the project nothing deploys yet, on its newest merged run:
//                  one card that offers to set deploys up
const HEX_SHA_RE = /^[0-9a-f]{4,64}$/i;
const DEPLOY_PROVIDER_RES = [
  ['cloudflare', /(?:^|[\s&·])cloudflare(?=$|[\s&·])/i],
  ['vercel', /(?:^|[\s&·])vercel(?=$|[\s&·])/i],
];

function sameCommit(a, b) {
  const left = typeof a === 'string' ? a.trim().toLowerCase() : '';
  const right = typeof b === 'string' ? b.trim().toLowerCase() : '';
  if (!HEX_SHA_RE.test(left) || !HEX_SHA_RE.test(right)) return false;
  return left === right || left.startsWith(right) || right.startsWith(left);
}

// Whether a watched build came from the push this Deploy after merge is for.
function sharesPush(deploy, build) {
  if (!deploy?.state || !build || build.pr) return false;
  if (build.branch && deploy.branch && build.branch !== deploy.branch) return false;
  if (deploy.commit && build.sha) return sameCommit(deploy.commit, build.sha);
  if (deploy.state === 'queued' && !deploy.commit && deploy.branch && build.branch) {
    return deploy.branch === build.branch;
  }
  return false;
}

function sameHost(deploy, build) {
  const provider = typeof build.provider === 'string' ? build.provider.trim().toLowerCase() : '';
  if (provider && provider === deploy.provider) return true;
  const match = DEPLOY_PROVIDER_RES.find(([name]) => name === provider);
  return !!match && typeof deploy.command === 'string' && match[1].test(deploy.command);
}

// One push, one card. The deploy card already says how its own host's build
// went (that build is dropped) and lists the push's builds on other hosts
// (`beside`). Builds of any other push keep their own card (`apart`), as do
// all of them while a Fix it repair hides the deploy card.
function placeBuilds(deploy, builds, hidden) {
  const beside = [];
  const apart = [];
  for (const build of builds) {
    if (!sharesPush(deploy, build)) apart.push(build);
    else if (!sameHost(deploy, build)) (hidden ? apart : beside).push(build);
  }
  return { beside, apart };
}

// Where the rows of the runs a conversation opened go: under its newest reply.
// A turn still at work grows below them, so they stay still meanwhile.
export function openedRunsAt(rows) {
  const working = rows.findLastIndex(row => row.kind === 'working');
  const asked = working < 0 ? -1 : rows.findLastIndex((row, at) => at < working && row.kind === 'user');
  if (asked >= 0 && rows.slice(0, asked).some(row => row.kind === 'assistant' && row.terminal)) return asked;
  const unsent = rows.findIndex(row => row.kind === 'outbox' || row.kind === 'queued');
  return unsent < 0 ? rows.length : unsent;
}

export function chatRows(items, {
  working = false, expanded = new Set(), startPrompt = null, launch = null,
  queued = [], outbox = [], supported = true, transcriptState = 'ready',
  agentName = 'The agent', hasDiff = false, diffFiles = null, folderClips = [], waitingOnYou = false,
  queueStranded = false, queueError = null, answer = null, turnFailure = null, stalled = null,
  permissionFallback = null, detailed = true, now = Date.now(), prCards = [], settingChanges = [], runActions = [], watches = [], addedAutomations = [],
  autoMergeChanges = [], mergeConfirmation = null, resultAt = null, walkthroughs = [], startDetail = '',
  deploy = null, fixingDeploy = false, orcUpdate = null, deploySetup = null, buildProgress = [], pauses = [], cache = null,
  opensSelf,
} = {}) {
  const liveLabel = fixingDeploy ? { label: 'Fixing deployment' } : {};
  const turns = turnsFromItems(items, cache, opensSelf);
  const rows = [];
  if (permissionFallback) {
    const names = { bypass: 'bypass permissions', auto: 'auto mode', default: 'Manual mode' };
    const mode = key => names[key] || key;
    rows.push({ kind: 'notice', id: 'permission-fallback', item: { id: 'permission-fallback', kind: 'notice', tone: 'warning',
      text: `${permissionFallback.reason}, so this run uses ${mode(permissionFallback.effective)} instead of ${mode(permissionFallback.requested)}.` } });
  }
  const paused = pausedTurns(turns, pauses);
  const { afterNotice, afterTurn, switchedAfterNotice } = passedNoticeDividers(turns, working, now);
  // A later question doesn't own the build's pictures, files or clips. Keep
  // them with the finished turn, including when opening an existing chat.
  const resultTime = resultAt ? Date.parse(resultAt) : NaN;
  const followUp = Number.isFinite(resultTime) ? turns.findIndex(turn =>
    Date.parse((turn.prompt || turn.divider)?.at) > resultTime) : -1;
  const lastWorkTurnIndex = turns.findLastIndex((turn, index) => !turn.divider && (followUp < 0 || index < followUp));
  let resultIndex;
  const prompted = turns.some(turn => turn.prompt && turn.prompt.kind === 'user');
  if (!prompted && startPrompt && (startPrompt.text || (startPrompt.attachments || []).length)) {
    rows.push({ kind: 'user', id: 'start-prompt', item: { id: 'start-prompt', kind: 'user', ...startPrompt, pending: true } });
  }
  const updates = [
    ...(mergeConfirmation ? [{ kind: 'merge-confirmation', item: mergeConfirmation }] : []),
    ...settingChanges.map(item => ({ kind: 'setting-change', item })),
    ...runActions.map(item => ({ kind: 'run-action', item })),
    ...walkthroughs.map(item => ({ kind: 'walkthrough', item })),
    ...watches.filter(item => item.at).map(item => ({ kind: 'watch', item })),
    ...addedAutomations.map(item => ({ kind: 'automation', item })),
    ...autoMergeChanges.map(change => ({ kind: 'auto-merge', item: { ...change, kind: 'auto-merge' } })),
  ].sort((a, b) => Date.parse(a.item.at) - Date.parse(b.item.at));
  const pushUpdatesBefore = at => {
    const limit = at === null ? Infinity : Date.parse(at);
    while (updates.length && !(Date.parse(updates[0].item.at) >= limit)) {
      const { kind, item } = updates.shift();
      rows.push({ kind, id: `${kind}:${item.id}`, item });
    }
  };
  // The flips made while a turn ran: up to its last step, or up to now while
  // it runs. Later ones wait for the next prompt, like every other update.
  const takeFlips = (turn, active) => {
    if (!updates.length) return [];
    const ended = active ? Infinity
      : Date.parse((turn.body.findLast(item => item.at && item.kind !== 'turn-end') || turn.prompt)?.at);
    const flips = updates.filter(update => update.kind === 'auto-merge' && Date.parse(update.item.at) < ended);
    for (const flip of flips) updates.splice(updates.indexOf(flip), 1);
    return flips.map(flip => flip.item);
  };
  turns.forEach((turn, index) => {
    const last = index === turns.length - 1;
    const at = (turn.prompt || turn.divider)?.at;
    if ((index > 0 || index === followUp) && at) pushUpdatesBefore(at);
    if (index === followUp) resultIndex = rows.length;
    if (turn.divider) {
      rows.push({ kind: 'divider', id: turn.divider.id, item: turn.divider });
      if (last && working) {
        rows.push(waitingOnYou
          ? { kind: 'working', id: `working:${turn.divider.id}`, since: null, label: `${agentName} is waiting on you`, steps: 0, detailed }
          : { kind: 'working', id: `working:${turn.divider.id}`, since: turn.divider.at || null, steps: 0, detailed });
        rows.push({ kind: 'live', id: `thinking:${turn.divider.id}`, item: null, groupId: null, quiet: waitingOnYou, ...liveLabel });
      }
      return;
    }
    const id = turn.prompt ? turn.prompt.id : `turn:${index}`;
    const active = last && working;
    if (turn.prompt?.kind === 'user') rows.push(...userRows(turn.prompt));
    else if (turn.prompt && turn.prompt.kind !== 'handoff') {
      const showQuota = isQuotaNotice(turn.prompt) && !switchedAfterNotice.has(turn.prompt.id);
      rows.push({ kind: 'notice', id: turn.prompt.id, item: turn.prompt, ...(showQuota && { quota: true }) });
    }
    const { lead, since, inside } = placeFlips(turn, takeFlips(turn, active));
    rows.push(...lead.map(autoMergeRow));
    const foldId = `fold:${id}`;
    const open = expanded.has(foldId);
    const filesOpen = expanded.has(`files:${id}:more`);
    const pausedBy = paused.get(index);
    // Notices depend on later turns and the clock. The most recent turn also
    // owns the run's live file and media cards. A turn with Auto merge flips
    // among its rows is drawn again, since those arrive apart from its items.
    const reusable = cache && turn.prompt && index < lastWorkTurnIndex
      && inside.length === turn.body.length && !since.length
      && !noticeTurns.has(turn);
    const prior = reusable && cache.completed.get(turn.prompt);
    if (prior && prior.open === open && prior.filesOpen === filesOpen
        && prior.hasDiff === hasDiff && prior.pausedBy === pausedBy
        && prior.workExpanded === turnWorkExpansionKey(prior.workIds, expanded)
        && (prior.body === turn.body || (prior.body.length === turn.body.length
          && turn.body.every((item, i) => item === prior.body[i])))) {
      for (const row of prior.rows) rows.push(row);
      return;
    }
    const start = rows.length;
    const body = inside.filter(item => item.kind !== 'turn-end');
    if (active) {
      const steps = body.filter(item => item.kind === 'tool').length;
      // A question it asked stops the clock: the turn is waiting on a person.
      rows.push(waitingOnYou
        ? { kind: 'working', id: `working:${id}`, since: null, label: `${agentName} is waiting on you`, steps, detailed }
        : { kind: 'working', id: `working:${id}`, since: turn.prompt?.at || null, steps, detailed });
      const grouped = groupRows(body, { live: true, afterNotice, switchedAfterNotice });
      const tail = grouped.at(-1)?.kind === 'work' ? grouped.at(-1) : null;
      const newest = tail?.items.at(-1);
      // The steps it is on now leave the log for the live slot, so finished
      // steps only ever add lines above the slot, never swap rows with it.
      // Several can be unfinished at once, and they often run in turn, so the
      // slot shows the oldest and counts the rest.
      // A question it is waiting on stays in the log: the slot is blank then.
      const inSlot = !tail || waitingOnYou ? [] : tail.items.filter(item => item.status === 'running');
      if (tail && !waitingOnYou && newest.kind === 'thinking') inSlot.unshift(newest);
      const [current = null, ...more] = inSlot;
      if (current) {
        const rest = tail.items.filter(item => !inSlot.includes(item));
        grouped.splice(-1, 1, ...(rest.length ? [{ ...tail, items: rest }] : []));
      }
      rows.push(...(detailed ? grouped : grouped.filter(row => row.kind !== 'work')));
      rows.push(...since.map(autoMergeRow));
      // One slot at the turn's foot for the whole turn, so the live chip never
      // moves between rows. groupId keeps the step's toggle key once it lands
      // in that group's log.
      rows.push({ kind: 'live', id: `thinking:${id}`, item: current, more, groupId: tail?.id || null, quiet: waitingOnYou, ...liveLabel });
      return;
    }
    // A paused turn folds away whole: Orc or the person paused it, so its
    // last message was a note mid-work, not a reply. The fold line says who
    // paused it, in place of a line of its own. One a new message interrupted
    // keeps its last message, as a stopped turn does: it may be a reply.
    const stop = pausedBy ? body.find(item => item.kind === 'interrupt') : null;
    const terminal = pausedBy && pausedBy !== 'message' ? null : [...body].reverse().find(item => item.kind === 'assistant') || null;
    const publishedMedia = terminal ? publishedMediaImages(body) : [];
    const foldable = body.filter(item => item !== stop && !staysVisible(item, terminal));
    const shown = foldable.length && stop ? body.filter(item => item !== stop) : body;
    // The fold line always shows when the final reply landed, so that reply
    // keeps no hover time of its own.
    const foldAt = foldable.length ? (stop || terminal)?.at || null : null;
    const allGrouped = groupRows(shown, { afterNotice, switchedAfterNotice });
    const workIds = allGrouped.filter(row => row.kind === 'work').map(row => row.id);
    if (foldable.length) {
      const ms = turnDuration(turn);
      const interrupted = body.some(item => item.kind === 'interrupt');
      const ended = pausedBy ? pausedLabel(pausedBy) : 'Stopped';
      const verb = interrupted ? `${ended} after` : 'Worked for';
      rows.push({ kind: 'fold', id: foldId, expanded: open, at: foldAt, workIds,
                  label: ms === null ? (interrupted ? ended : 'Worked') : `${verb} ${formatDuration(ms)}`,
                  ...(ms !== null && { ms, verb }) });
    }
    const turnRows = foldable.length && !open
      ? allGrouped.flatMap(row => {
          if (row.kind === 'work') {
            if (workLogState(row, expanded).open) return [{ ...row, log: true }];
            const openItems = row.items.filter(item => isStepExpanded(row.id, item, expanded));
            return openItems.length ? [{ ...row, items: openItems, log: false, pinned: true }] : [];
          }
          if (row.kind === 'resumed') return [row];
          if (row.kind === 'divider' && (row.item.kind === 'quota-reset' || row.item.kind === 'stream-resumed')) return [row];
          return staysVisible(row.item, terminal) ? [row] : [];
        })
      : allGrouped;
    for (const row of turnRows) {
      if (row.kind === 'interrupt' && pausedBy) row.pausedBy = pausedBy;
      if (row.kind === 'assistant' && row.item === terminal) {
        row.terminal = true;
        if (foldAt) row.timeOnFold = true;
        if (publishedMedia.length) row.publishedMedia = publishedMedia;
      }
      rows.push(row);
    }
    rows.push(...since.map(autoMergeRow));
    const isLastWorkTurn = index === lastWorkTurnIndex;
    const fromDiff = isLastWorkTurn && !!diffFiles?.length;
    const files = fromDiff ? diffFiles : changedFiles(body);
    const ownClips = isLastWorkTurn ? folderClips : [];
    if (fromDiff) {
      const mergeIndex = updates.findIndex(update => update.kind === 'merge-confirmation');
      if (mergeIndex !== -1) {
        const [{ kind, item }] = updates.splice(mergeIndex, 1);
        rows.push({ kind, id: `${kind}:${item.id}`, item });
      }
    }
    if (files.length || ownClips.length) {
      rows.push(filesRow(`files:${id}`, files, { expanded, fromDiff, hasDiff, folderClips: ownClips }));
    }
    const resetDivider = afterTurn.get(index);
    if (resetDivider) rows.push(resetDivider);
    if (reusable) cache.completed.set(turn.prompt, {
      open, filesOpen, hasDiff, pausedBy, workIds,
      workExpanded: turnWorkExpansionKey(workIds, expanded),
      body: turn.body, rows: rows.slice(start),
    });
  });
  pushUpdatesBefore(null);
  for (const status of prCards) rows.push({ kind: 'pr-card', id: `pr-card:${status.key}`, status });
  const { beside, apart } = placeBuilds(deploy, buildProgress, fixingDeploy);
  for (const build of apart) rows.push({ kind: 'build-progress', id: 'build-' + build.id, build });
  if (deploy?.state && !fixingDeploy) {
    const card = { kind: 'deploy', id: 'deploy', deploy, builds: beside };
    if (resultIndex !== undefined && deploy.state === 'deployed') rows.splice(resultIndex++, 0, card);
    else rows.push(card);
  }
  if (orcUpdate) rows.push({ kind: 'orc-update', id: 'orc-update', update: orcUpdate });
  if (deploySetup) rows.push({ kind: 'deploy-setup', id: 'deploy-setup', setup: deploySetup });
  // With nothing readable, say why rather than show a start that never ends.
  // A fresh session records its id before its first transcript write, so a
  // missing transcript only means something once the agent has stopped.
  const unreadable = !supported || (transcriptState === 'missing' && !working);
  if (!turns.length && unreadable && answer) {
    rows.push({ kind: 'assistant', id: 'answer', terminal: true,
                item: { id: 'answer', kind: 'assistant', text: answer } });
  } else if (!turns.length && unreadable) {
    rows.push({ kind: 'empty', id: 'empty', text: !supported
      ? `${agentName} conversations can't be shown here yet. Follow along in the ${hintedLabel('terminal', shortcutHint('terminal'))}; messages you send below still reach it.`
      : 'This session left no transcript on this machine.' });
  } else if (!turns.length && working) {
    const trust = launch && launch.state === 'needs-trust';
    rows.push(trust ? { kind: 'working', id: 'working:start', since: null, label: `${agentName} is waiting for you` }
      : { kind: 'starting', id: 'working:start', label: `Starting ${agentName}`, detail: startDetail });
  }
  if (launch && launch.state === 'needs-trust') {
    rows.push({ kind: 'launch', id: 'launch', state: 'needs-trust',
                text: `${agentName} is waiting for you to trust this folder in its terminal. Your prompt is queued for 5 minutes.` });
  } else if (launch && launch.state === 'failed') {
    rows.push({ kind: 'launch', id: 'launch', state: 'failed',
                text: launch.error ? `Couldn't start: ${launch.error}` : 'No session appeared. Check your terminal.' });
  }
  if (turnFailure && !working) {
    rows.push({ kind: 'turn-failed', id: `turn-failed:${turnFailure.turn}`, turn: turnFailure.turn,
                text: `${agentName} couldn't finish: ${turnFailure.error}`, stalled: stalled || null,
                agentName, error: turnFailure.error });
  } else if (stalled && !working) {
    rows.push({ kind: 'run-stalled', id: `run-stalled:${stalled.turn ?? 'idle'}:${stalled.kind}`, stalled, agentName });
  }
  if (resultAt !== null) rows.splice(resultIndex ?? rows.length, 0, { kind: 'result', id: 'build-result' });
  for (const entry of outbox) rows.push({ kind: 'outbox', id: `outbox:${entry.id}`, entry });
  for (const entry of queued) rows.push({ kind: 'queued', id: `queued:${entry.id}`, entry, stranded: entry.stranded ?? queueStranded });
  if (queued.length && queueError) {
    rows.push({ kind: 'notice', id: 'queue-error', item: { id: 'queue-error', kind: 'notice', tone: 'error',
      text: `Couldn't send the queued messages: ${queueError}. Orc tries again every 15 seconds.` } });
  }
  if (transcriptState === 'failed') {
    // Last, because Chat opens at its end and the run's cards can fill the screen.
    rows.push({ kind: 'empty', id: 'empty', failed: true, text: "Couldn't load this chat. Orc keeps trying." });
  } else if (!rows.some(row => row.id !== 'permission-fallback')) {
    // While Orc reads the chat, and before the session's first transcript write,
    // a spinner stands in for the empty chat; its text is read out but not shown.
    const opening = transcriptState === 'loading';
    rows.push(opening || transcriptState === 'waiting'
      ? { kind: 'empty', id: 'empty', loading: true, opening, text: opening ? 'Loading this chat.' : `Waiting for ${agentName} to start its session.` }
      : { kind: 'empty', id: 'empty', text: 'No messages yet.' });
  }
  return rows;
}

// A build paired with its plan (plan-pair.js) shows one conversation: the
// plan's rows, a Start work divider, then the build's. The build's first
// prompt is the brief Start work sent, which the divider stands for. Below
// the prompt the plan began from, a Plan divider names what the plan ran on;
// the Start work divider already names the build's.
export function pairedChatRows(planRows, buildRows, { planLabel = '', buildLabel = '' } = {}) {
  const taken = new Set(buildRows.map(row => row.id));
  const plan = planRows.filter(row => row.kind !== 'empty')
    .map(row => (taken.has(row.id) ? { ...row, id: `plan:${row.id}` } : row));
  const asked = plan[0]?.kind === 'user' ? 1 : 0;
  const kickoff = buildRows.findIndex(row => row.kind === 'user');
  const build = buildRows.filter((row, index) => index !== kickoff);
  return [
    ...plan.slice(0, asked),
    ...(plan.length > asked ? [{ kind: 'divider', id: 'part:plan', item: { kind: 'plan', text: planLabel ? `Plan · ${planLabel}` : 'Plan' } }] : []),
    ...plan.slice(asked),
    { kind: 'divider', id: 'part:start', item: { kind: 'start-work', text: buildLabel ? `Start work · building with ${buildLabel}` : 'Start work' } },
    ...build,
  ];
}

// A long conversation opens on its latest rows; the rest wait behind "Show
// earlier messages", so the time to open one does not grow with its length.
export const ROWS_SHOWN = 120;
export const ROWS_EARLIER = 240;
// A window starts on the prompt that opens a turn when one is this close, and
// a start this near the top is not worth hiding anything for.
const WINDOW_SLACK = 20;

// The index a window of `count` rows ending before `end` starts at.
export function windowStart(rows, count, end = rows.length) {
  const start = Math.max(0, end - count);
  if (start <= WINDOW_SLACK) return 0;
  for (let index = start; index > start - WINDOW_SLACK; index -= 1) {
    if (rows[index].kind === 'user') return index - (rows[index - 1]?.joined ? 1 : 0);
    if (rows[index].kind === 'resumed') return index;
  }
  return start;
}

// The prompt text and the attachment paths it references, the same split ui/run_chat.py makes on the server.
export function splitAttachments(text) {
  const attachments = [];
  const rest = String(text || '').replace(/^\[(?:Image|Video|Audio|File) attachment: (\/[^\]\r\n]+)\]\s*$/gm, (line, path) => {
    attachments.push(path);
    return '';
  });
  return { text: attachments.length ? rest.trim() : String(text || ''), attachments };
}

// Thumbnails exist only for files inside Orc's own attachment folders, the
// two places the server will serve one from.
export function attachmentUrl(path) {
  const value = String(path || '');
  const staged = /\/\.orc\/attachments\/([^/]+)$/.exec(value);
  if (staged) return `/api/attachments/${encodeURIComponent(staged[1])}`;
  const owned = /\/\.orc\/runs\/([^/]+)\/attachments\/([^/]+)$/.exec(value);
  if (owned) return `/runs/${encodeURIComponent(owned[1])}/attachments/${encodeURIComponent(owned[2])}`;
  return null;
}

// What an attachment is, from its extension as ui/staged_images.py tells it:
// 'image', 'video', 'audio', or 'file' for everything else.
export function attachmentKind(path) {
  const value = String(path || '');
  if (/\.(mp4|mov|webm)$/i.test(value)) return 'video';
  if (/\.(mp3|wav|m4a|ogg|oga|opus|flac|aac|aif|aiff)$/i.test(value)) return 'audio';
  return /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(value) ? 'image' : 'file';
}

// Whether Orc cannot say that a message sent to a run arrived or did not: no
// answer, or one that names neither outcome.
export function uncertainReply(response, body) {
  if (!response || !body || body.code === 'uncertain') return true;
  if (body.code === 'definitely_unsent') return false;
  if (response.ok) return !body.sent && !body.queued && body.state !== 'launched' && !body.ok;
  return response.status >= 500 && body.retryable !== true;
}

// The line that hands an attachment to the agent.
export function attachmentLine(path) {
  const kind = attachmentKind(path);
  return `[${kind[0].toUpperCase()}${kind.slice(1)} attachment: ${path}]`;
}

// A stored attachment's own name, without the suffix its upload gave it.
export const attachmentName = path => String(path || '').split('/').pop()
  .replace(/-[0-9a-f]+-[0-9a-f]{10}(?=\.[^.]*$|$)/, '');

// Which runs get a Chat tab: every run whose agent session Orc can name, and
// every run the composer launched, which has one on the way.
export function chatTabAvailable(run) {
  const meta = (run && run.meta) || {};
  if (run && run.pending) return true;
  if (meta.launchedBy === 'orc-ui') return true;
  const harness = meta.harness || (meta.sessionId ? 'claude' : null);
  if (harness === 'claude') return !!meta.sessionId;
  if (harness === 'codex') return !!meta.codexThreadId;
  if (knownHarness(harness)) return meta.sessionBackend === 'headless' || Boolean(meta.sessionRescue);
  return false;
}

// The instruction Orc sends to hand a batch of notes on an artifact to the
// session (ui/artifact_feedback.py delivery_text), naming the run and batch.
// It is paths and helper commands for the agent, so Chat shows it as Orc's
// badge, which opens to the notes themselves (notesHandoffHtml in chat.js).
export const FEEDBACK_HANDOFF = /^Process Orc artifact feedback for run `([^`\n]+)`, batch `([^`\n]+)`\. Adopt this existing run and its immutable batch\. [\s\S]+ Feedback grants no gate approval or delivery consent\.$/;

// The watcher instruction a queued merge sends, the notice serve.py's
// announce_merge_to_pane sends once it lands (not when it parked a stash,
// which the user must see), the Ship action conflict_resolution_text sends
// when that merge conflicts, with or without the instructions it adds for
// the agent, and its review_refresh_text.
export function mergeBadgeLabel(text) {
  if (/^Merge queued for Orc run ([\w.-]+)\. Run `[^`\n]+\/orc-merge-watch \1` and report the result in chat when it exits\. The merge is already authorized and runs in the background; do not merge again or show Ready to ship after it lands\.$/.test(text)) return 'Merge queued';
  if (/^Orc run [\w.-]+ merged \S+ to main \([0-9a-f]{7,}\) in the background\. Report this result in chat so the earlier Ready to ship message is no longer the last status\. Do not merge again\. Log: [^\n]+\/merge-main\.log$/.test(text)) return 'Merged to main';
  if (/^\w+ action \([\w.-]+\): resolve merge conflicts(?:\. This merge is already approved, [^\n]*)?$/.test(text)) return 'Resolving merge conflicts';
  if (/^Ship action \([\w.-]+\): refresh the Build review\. [^\n]*$/.test(text)) return 'Refreshing the Build review';
  return '';
}

export const TURN_OUTLINE_MIN = 3;

// The prompt Orc builds a plan's Start work from (whole_plan_build_prompt in
// ui/serve.py).
const PLAN_BUILD_PROMPT = /^Build what the planning session settled in planning\/planning\.mdx \(run [\w.-]+\)\. /;

// What the Turns list calls a message Orc sent rather than the person's own
// words: `label` names a step the person took (Merge queued, their notes,
// Start work), and `auto` marks one Orc sent by itself (a note from another
// run, Merged to main, an `[Orc]` nudge or reminder), whose work belongs to
// the turn before it. null for the person's own message.
export function orcPrompt(item) {
  if (!item) return null;
  if (item.note) return { auto: true };
  if (item.promptFile?.body || item.gateAnswers || item.attachments?.length || item.imageCount) return null;
  const text = (item.text || '').trim();
  const merge = mergeBadgeLabel(text);
  if (merge) return { label: merge, auto: merge === 'Merged to main' };
  const handoff = FEEDBACK_HANDOFF.exec(text);
  if (handoff) return { label: 'Orc sent your notes', notes: { runId: handoff[1], batchId: handoff[2] } };
  if (PLAN_BUILD_PROMPT.test(text)) return { label: 'Start work', detail: 'build the plan' };
  if (text.startsWith('[Orc] ')) return { auto: true };
  return null;
}

const promptSnippetCache = new WeakMap();

// The person's words for a turn, as Chat shows that message: a context or
// follow-up prompt by its request, gate answers by their page.
function turnPromptSnippet(item) {
  if (item && typeof item === 'object' && promptSnippetCache.has(item)) {
    return promptSnippetCache.get(item);
  }
  const snippet = computeTurnPromptSnippet(item);
  if (item && typeof item === 'object') promptSnippetCache.set(item, snippet);
  return snippet;
}

function computeTurnPromptSnippet(item) {
  if (item?.promptFile?.body) {
    const [first, ...rest] = item.promptFile.body.trim().split('\n');
    const parent = /^#\s+(?:Context child|Follow-up):\s+(.+)$/.exec(first)?.[1];
    const split = rest.findIndex(line => /^##\s/.test(line));
    const request = parent && split > 0 ? rest.slice(0, split).join('\n').trim() : '';
    const snippet = (request || first.replace(/^(?:#{1,6}|[-*+]|\d+[.)])\s+/, '')).replace(/\s+/g, ' ').trim();
    if (snippet) return snippet;
  }
  if (item?.gateAnswers?.label) return `${item.gateAnswers.label} answers`;
  const { text, attachments } = splitAttachments(item?.text || '');
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed) return collapsed;
  const mediaCount = (attachments?.length || 0) + (Number(item?.imageCount) || 0);
  if (mediaCount > 0) return `${mediaCount} attachment${mediaCount === 1 ? '' : 's'}`;
  return 'Message';
}

const foldVerb = verb => (verb === 'Worked for' ? 'Worked' : verb);

// Summarizes each turn the person started in rendered chat rows for the turn
// outline. A turn Orc started by itself adds its time and files to the turn
// before. `orcLabel(item, orc)` may name an Orc message more exactly than
// orcPrompt can on its own, such as how many notes a handoff carried.
export function chatTurnOutline(rows, { working = false, shipReady = false, checksPassed = false, orcLabel = null } = {}) {
  const turns = [];
  const worked = new Map();
  let current = null;
  (rows || []).forEach((row, rowIndex) => {
    if (!row) return;
    if (row.kind === 'user' && !row.item?.steer) {
      const orc = orcPrompt(row.item);
      if (orc?.auto && current) return;
      current = {
        index: turns.length + 1,
        rowIndex,
        rowId: row.id,
        messageId: row.item?.id || null,
        prompt: orc?.label ? (orcLabel?.(row.item, orc) || orc.label) : turnPromptSnippet(row.item),
        orc: Boolean(orc?.label),
        detail: orc?.detail || '',
        at: row.item?.at || null,
        duration: '',
        files: null,
        badges: [],
      };
      turns.push(current);
      return;
    }
    if (!current) return;
    if (row.kind === 'fold') {
      if (!current.at && row.at) current.at = row.at;
      const sum = worked.get(current);
      if (Number.isFinite(row.ms) && (sum || !current.duration)) {
        const next = { verb: sum?.verb || foldVerb(row.verb), ms: (sum?.ms || 0) + row.ms };
        worked.set(current, next);
        current.duration = `${next.verb} ${formatDuration(next.ms)}`;
      } else if (!current.duration && row.label) {
        current.duration = String(row.label).replace(/^Worked for\s+/, 'Worked ');
      }
    } else if (row.kind === 'assistant' && !current.at && row.item?.at) {
      current.at = row.item.at;
    } else if (row.kind === 'files' && row.count > 0) {
      if (!current.files) {
        current.files = { count: row.count, additions: row.additions || 0, deletions: row.deletions || 0 };
      } else {
        current.files.count += row.count;
        current.files.additions += row.additions || 0;
        current.files.deletions += row.deletions || 0;
      }
    }
  });
  const last = turns.at(-1);
  if (last) {
    if (working) {
      last.badges.push({ tone: 'accent', text: 'Working' });
    } else {
      if (checksPassed) last.badges.push({ tone: 'green', text: 'Checks passed' });
      if (shipReady) last.badges.push({ tone: 'orange', text: 'Ship ready' });
    }
  }
  return turns;
}

export function activeTurnIndex(turns, viewportHeight, { atTop = false, atBottom = false, offsetOf = value => value } = {}) {
  if (!Array.isArray(turns) || !turns.length) return -1;
  if (atTop && !atBottom) return 0;
  if (atBottom) return turns.length - 1;
  const threshold = Math.min(112, Math.max(64, Math.round((Number(viewportHeight) || 0) * 0.16)));
  return Math.max(0, firstOffsetAfter(turns, threshold, offsetOf) - 1);
}
