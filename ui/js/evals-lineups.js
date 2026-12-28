// Evals lineups: a set of candidate rows kept to launch again. The last one an
// eval launched from this browser is kept on its own, and named ones are saved
// beside it. Both live in this browser only, like saved sidebar views. A row
// keeps its agent, model, effort, speed and Orchestrate preset, never its own
// prompt, which belongs to the eval it was written for.
//
// Pure: storage comes in as an argument, and launch-selection.js hands over
// whatever it needs to name or check a row.

export const EVALS_LINEUPS_KEY = 'orcEvalsLineups';
export const EVALS_LAST_LINEUP_KEY = 'orcEvalsLastLineup';

const evalsLineupRead = (storage, key) => {
  try { return JSON.parse(storage?.getItem(key) || 'null'); } catch { return null; }
};
const evalsLineupWrite = (storage, key, value) => {
  try { storage?.setItem(key, JSON.stringify(value)); } catch {}
};

// One row as a lineup keeps it. `name` is the model's name as it read when the
// lineup was kept, so a model that has since left the catalog can still be named.
function evalsLineupRow(candidate, nameFor) {
  if (!candidate || typeof candidate.agent !== 'string' || !candidate.agent) return null;
  const row = { agent: candidate.agent };
  if (typeof candidate.model === 'string' && candidate.model) row.model = candidate.model;
  if (typeof candidate.effort === 'string' && candidate.effort) row.effort = candidate.effort;
  row.fast = candidate.fast === 'ultrafast' ? 'ultrafast' : candidate.fast === true;
  if (candidate.orchestration === true) row.orchestration = true;
  if (typeof candidate.preset === 'string' && candidate.preset) row.preset = candidate.preset;
  const name = nameFor ? nameFor(row) : candidate.name;
  if (typeof name === 'string' && name) row.name = name;
  return row;
}

export function evalsLineupFromCandidates(candidates, nameFor = null) {
  return (Array.isArray(candidates) ? candidates : []).map(candidate => evalsLineupRow(candidate, nameFor)).filter(Boolean);
}

const withSynthesis = pick => {
  if (pick === 'best') return { synthesis: pick };
  const row = evalsLineupRow(pick);
  if (!row?.model) return {};
  return { synthesis: { agent: row.agent, model: row.model, ...row.effort && { effort: row.effort } } };
};

const evalsLineupRows = value => evalsLineupFromCandidates(Array.isArray(value) ? value : null);

export function readEvalsLineups(storage) {
  const last = evalsLineupRead(storage, EVALS_LAST_LINEUP_KEY);
  const saved = evalsLineupRead(storage, EVALS_LINEUPS_KEY);
  const lastRows = evalsLineupRows(last?.candidates);
  return {
    last: lastRows.length ? { candidates: lastRows, ...withSynthesis(last.synthesis) } : null,
    saved: (Array.isArray(saved) ? saved : []).map(entry => {
      const rows = evalsLineupRows(entry?.candidates);
      const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
      return rows.length && name && typeof entry.id === 'string' && entry.id ? { id: entry.id, name, candidates: rows, ...withSynthesis(entry.synthesis) } : null;
    }).filter(Boolean),
  };
}

export function rememberLastEvalsLineup(storage, candidates, nameFor = null, synthesis = null) {
  const rows = evalsLineupFromCandidates(candidates, nameFor);
  if (rows.length) evalsLineupWrite(storage, EVALS_LAST_LINEUP_KEY, { candidates: rows, ...withSynthesis(synthesis) });
}

const evalsLineupSame = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Saving under a name that is taken replaces that lineup, keeping its place.
export function saveEvalsLineup(storage, name, candidates, nameFor = null, synthesis = null) {
  const clean = String(name || '').trim();
  const rows = evalsLineupFromCandidates(candidates, nameFor);
  if (!clean || !rows.length) return null;
  const { saved } = readEvalsLineups(storage);
  const taken = saved.find(entry => evalsLineupSame(entry.name, clean));
  const lineup = { id: taken?.id || `lineup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, name: clean, candidates: rows, ...withSynthesis(synthesis) };
  const next = taken ? saved.map(entry => entry === taken ? lineup : entry) : [...saved, lineup];
  evalsLineupWrite(storage, EVALS_LINEUPS_KEY, next);
  return lineup;
}

// A new name another lineup already has is refused, so two never share one.
export function renameEvalsLineup(storage, id, name) {
  const clean = String(name || '').trim();
  const { saved } = readEvalsLineups(storage);
  const lineup = saved.find(entry => entry.id === id);
  if (!clean || !lineup || saved.some(entry => entry.id !== id && evalsLineupSame(entry.name, clean))) return null;
  lineup.name = clean;
  evalsLineupWrite(storage, EVALS_LINEUPS_KEY, saved);
  return lineup;
}

export function deleteEvalsLineup(storage, id) {
  const { saved } = readEvalsLineups(storage);
  const lineup = saved.find(entry => entry.id === id);
  if (!lineup) return null;
  evalsLineupWrite(storage, EVALS_LINEUPS_KEY, saved.filter(entry => entry !== lineup));
  return lineup;
}

const EVALS_LINEUP_TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times'];

// "Opus 5.5 · Astra 6 · Gemini 4 Argon", or "Opus 5.5 · Medium, four times"
// when every row is the same model at the same effort.
export function evalsLineupSummary(rows, nameFor = row => row.name || row.model || row.agent, effortName = effort => effort) {
  if (!rows?.length) return '';
  const names = rows.map(nameFor);
  const repeat = rows.length > 1 && rows.every(row => JSON.stringify({ ...row, name: '' }) === JSON.stringify({ ...rows[0], name: '' }));
  if (repeat) {
    const times = EVALS_LINEUP_TIMES[rows.length] || `${rows.length} times`;
    return [names[0], rows[0].effort ? `${effortName(rows[0].effort)}, ${times}` : times].join(' · ');
  }
  return names.join(' · ');
}

export const evalsLineupCount = rows => `${rows.length} candidate${rows.length === 1 ? '' : 's'}`;

// Splits a lineup into the rows that can run here and the ones it skips.
// `usable(row)` gives the row as the selection will hold it, or null when it
// cannot be offered; rows past `max` are skipped too.
export function planEvalsLineup(rows, usable, max = Infinity) {
  const picks = [], skipped = [];
  for (const row of rows || []) {
    const pick = usable(row);
    if (!pick) skipped.push({ row, reason: 'unavailable' });
    else if (picks.length >= max) skipped.push({ row, reason: 'limit' });
    else picks.push(pick);
  }
  return { picks, skipped };
}

// What to say about a load: '' when every row came in.
export function evalsLineupSkipNotice(skipped, nameFor = row => row.name || row.model || row.agent, max = 0) {
  if (!skipped?.length) return '';
  const gone = skipped.filter(entry => entry.reason !== 'limit').map(entry => nameFor(entry.row));
  const over = skipped.length - gone.length;
  const list = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
  return [
    gone.length && `Skipped ${list(gone)}: ${gone.length === 1 ? 'it is' : 'they are'} not offered here.`,
    over && `Skipped ${over} more: Evals compares at most ${max || 'so many'} candidates.`,
  ].filter(Boolean).join(' ');
}
