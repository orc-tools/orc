// Sidebar search structured filters: `project:`, `age:` and `model:`.
// Pure parsing, matching, and suggestion helpers shared by filters.js and tests.
import { modelLabel, recordedModel } from './run-presentation.js';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;

const AGE_UNITS = [
  { key: 'm', ms: MINUTE_MS, one: 'minute', many: 'minutes', aliases: ['m', 'min', 'mins', 'minute', 'minutes'] },
  { key: 'h', ms: HOUR_MS, one: 'hour', many: 'hours', aliases: ['h', 'hr', 'hrs', 'hour', 'hours'] },
  { key: 'd', ms: DAY_MS, one: 'day', many: 'days', aliases: ['d', 'day', 'days'] },
  { key: 'w', ms: WEEK_MS, one: 'week', many: 'weeks', aliases: ['w', 'wk', 'wks', 'week', 'weeks'] },
  { key: 'mo', ms: MONTH_MS, one: 'month', many: 'months', aliases: ['mo', 'mon', 'mons', 'month', 'months'] },
];

const AGE_UNIT_MAP = new Map();
for (const unit of AGE_UNITS) {
  for (const alias of unit.aliases) AGE_UNIT_MAP.set(alias, unit);
}

const AGE_UNIT_PATTERN = AGE_UNITS.flatMap(unit => unit.aliases)
  .sort((a, b) => b.length - a.length)
  .join('|');

const AGE_PHRASE_OPS = [
  { op: '<=', phrases: ['at most', 'up to', 'no more than', 'no older than'] },
  { op: '>=', phrases: ['at least', 'no less than', 'no newer than'] },
  { op: '<', phrases: ['less than', 'fewer than', 'newer than', 'younger than', 'under', 'within', 'last', 'past'] },
  { op: '>', phrases: ['more than', 'greater than', 'older than', 'over'] },
];

const AGE_PHRASE_PATTERN = AGE_PHRASE_OPS.flatMap(entry => entry.phrases)
  .sort((a, b) => b.length - a.length)
  .map(phrase => phrase.replace(/\s+/g, '\\s+'))
  .join('|');

const AGE_VALUE_COMPLETE_RE = new RegExp(
  `^(?:(?:${AGE_PHRASE_PATTERN})\\s+|(?:<=|>=|<|>)\\s*)?\\d+(?:\\.\\d+)?\\s*(?:${AGE_UNIT_PATTERN})(?=\\s|$)`,
  'i',
);

const AGE_EXACT_RE = new RegExp(
  `^(?:(?<phrase>${AGE_PHRASE_PATTERN})\\s+|(?<sym><=|>=|<|>)\\s*)?(?<num>\\d+(?:\\.\\d+)?)\\s*(?<unit>${AGE_UNIT_PATTERN})$`,
  'i',
);

const AGE_PARTIAL_NUM_RE = new RegExp(
  `^(?:(?<phrase>${AGE_PHRASE_PATTERN})\\s+|(?<sym><=|>=|<|>)\\s*)?(?<num>\\d+(?:\\.\\d+)?)\\s*(?<unit>[a-z]*)$`,
  'i',
);

const AGE_PRESETS = [
  { compact: '<1h', label: 'Less than 1 hour', terms: 'under within newer last past 1 hour 1h 60m' },
  { compact: '<3h', label: 'Less than 3 hours', terms: 'under within newer last past 3 hours 3h' },
  { compact: '<24h', label: 'Less than 24 hours', terms: 'under within newer last past 24 hours 24h 1 day 1d today' },
  { compact: '<3d', label: 'Less than 3 days', terms: 'under within newer last past 3 days 3d' },
  { compact: '<7d', label: 'Less than 7 days', terms: 'under within newer last past 7 days 7d 1 week 1w' },
  { compact: '<30d', label: 'Less than 30 days', terms: 'under within newer last past 30 days 30d 1 month 1mo' },
  { compact: '>24h', label: 'Older than 24 hours', terms: 'more than greater than over at least 24 hours 24h 1 day 1d' },
  { compact: '>7d', label: 'Older than 7 days', terms: 'more than greater than over at least 7 days 7d 1 week 1w' },
  { compact: '>30d', label: 'Older than 30 days', terms: 'more than greater than over at least 30 days 30d 1 month 1mo' },
];

const NEXT_FILTER_RE = /\s+(?:project|age|model):/i;
const FILTER_KEY_RE = /(?:^|\s)(project|age|model):/gi;

function opFromTokens(phrase, sym) {
  if (sym) return sym;
  if (phrase) {
    const normalized = phrase.toLowerCase().replace(/\s+/g, ' ').trim();
    for (const entry of AGE_PHRASE_OPS) {
      if (entry.phrases.includes(normalized)) return entry.op;
    }
  }
  return '<';
}

function opLabel(op) {
  if (op === '<=') return 'At most';
  if (op === '>') return 'Older than';
  if (op === '>=') return 'At least';
  return 'Less than';
}

function formatNumber(n) {
  return Number.isInteger(n) ? String(n) : String(n).replace(/\.?0+$/, '');
}

function formatAgeOption(op, num, unit) {
  const n = formatNumber(num);
  const word = num === 1 ? unit.one : unit.many;
  return {
    op,
    ms: num * unit.ms,
    compact: `${op}${n}${unit.key}`,
    label: `${opLabel(op)} ${n} ${word}`,
  };
}

function unquoteTokenValue(slice) {
  if (!slice) return { value: '', quoted: false, closed: false };
  const quote = slice[0];
  if (quote !== '"' && quote !== "'") return { value: slice, quoted: false, closed: true };
  let value = '';
  let closed = false;
  for (let i = 1; i < slice.length; i++) {
    const ch = slice[i];
    if (ch === '\\' && i + 1 < slice.length) {
      value += slice[++i];
    } else if (ch === quote) {
      closed = true;
      break;
    } else {
      value += ch;
    }
  }
  return { value, quoted: true, closed };
}

function readQuotedEnd(raw, start) {
  const quote = raw[start];
  for (let i = start + 1; i < raw.length; i++) {
    if (raw[i] === '\\' && i + 1 < raw.length) {
      i++;
      continue;
    }
    if (raw[i] === quote) return i + 1;
  }
  return raw.length;
}

export function parseAgeValue(rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return { valid: false, incomplete: true, invalid: false, raw: trimmed };
  const match = AGE_EXACT_RE.exec(trimmed);
  if (!match) return { valid: false, incomplete: false, invalid: true, raw: trimmed };
  const num = Number(match.groups.num);
  const unit = AGE_UNIT_MAP.get(match.groups.unit.toLowerCase());
  if (!Number.isFinite(num) || num <= 0 || !unit) {
    return { valid: false, incomplete: false, invalid: true, raw: trimmed };
  }
  const op = opFromTokens(match.groups.phrase, match.groups.sym);
  const formatted = formatAgeOption(op, num, unit);
  return { valid: true, incomplete: false, invalid: false, raw: trimmed, ...formatted };
}

function scanFilterToken(raw, kind, keyStart, valueStart) {
  const ch = raw[valueStart];
  let end = valueStart;
  let valueSlice = '';
  if (ch === '"' || ch === "'") {
    end = readQuotedEnd(raw, valueStart);
    valueSlice = raw.slice(valueStart, end);
  } else if (kind === 'age') {
    const rest = raw.slice(valueStart);
    const complete = AGE_VALUE_COMPLETE_RE.exec(rest);
    if (complete) {
      end = valueStart + complete[0].length;
    } else {
      const lowered = rest.toLowerCase();
      const phraseStart = AGE_PHRASE_OPS.some(entry => entry.phrases.some(p => {
        const prefix = p.split(' ')[0];
        return lowered.startsWith(prefix) || prefix.startsWith(lowered);
      }));
      const symStart = /^(?:<=|>=|<|>)(?:\s|$|\d)/.test(rest);
      const numStart = /^\d+(?:\.\d+)?(?:\s|$|[a-z])/i.test(rest);
      if (phraseStart || symStart || numStart) {
        const nextFilter = NEXT_FILTER_RE.exec(rest);
        const rawEnd = nextFilter ? nextFilter.index : rest.length;
        // Stop before trailing whitespace so a space after a non-matching word closes naturally
        end = valueStart + rawEnd;
      } else {
        const ws = rest.search(/\s/);
        end = valueStart + (ws === -1 ? rest.length : ws);
      }
    }
    valueSlice = raw.slice(valueStart, end);
  } else {
    const rest = raw.slice(valueStart);
    const ws = rest.search(/\s/);
    end = valueStart + (ws === -1 ? rest.length : ws);
    valueSlice = raw.slice(valueStart, end);
  }
  const { value, quoted, closed } = unquoteTokenValue(valueSlice);
  const parsedAge = kind === 'age' ? parseAgeValue(value) : null;
  const trimmedEnd = kind === 'age' && !quoted ? valueStart + valueSlice.trimEnd().length : end;
  const editEnd = kind === 'age' && !quoted && !AGE_VALUE_COMPLETE_RE.test(raw.slice(valueStart)) ? end : trimmedEnd;
  return {
    kind,
    start: keyStart,
    valueStart,
    end: trimmedEnd,
    editEnd,
    raw: raw.slice(keyStart, trimmedEnd),
    value: value.trim(),
    quoted,
    closed,
    ...(parsedAge ? { parsed: parsedAge } : {}),
  };
}

export function parseSearchQuery(raw) {
  const input = String(raw || '');
  const tokens = [];
  let searchFrom = 0;
  while (searchFrom < input.length) {
    FILTER_KEY_RE.lastIndex = searchFrom;
    const match = FILTER_KEY_RE.exec(input);
    if (!match) break;
    const leadingWs = match[0].length - match[1].length - 1;
    const keyStart = match.index + leadingWs;
    const kind = match[1].toLowerCase();
    const valueStart = match.index + match[0].length;
    const token = scanFilterToken(input, kind, keyStart, valueStart);
    tokens.push(token);
    searchFrom = Math.max(token.end, valueStart);
  }
  const filters = { project: null, age: null, model: null };
  let text = '';
  let cursor = 0;
  for (const token of tokens) {
    // Only the first filter of each kind applies. Keep all of them out of free text.
    filters[token.kind] ??= token;
    text += input.slice(cursor, token.start) + ' ';
    cursor = token.end;
  }
  text += input.slice(cursor);
  const normalizedText = text.replace(/\s+/g, ' ').trim().toLowerCase();
  return { raw: input, ...filters, tokens, text: normalizedText };
}

export function activeFilterToken(raw, caretPos) {
  const input = String(raw || '');
  const caret = typeof caretPos === 'number' && caretPos >= 0 ? caretPos : input.length;
  const { tokens } = parseSearchQuery(input);
  for (const token of tokens) {
    if (caret < token.valueStart || caret > (token.editEnd ?? token.end)) continue;
    // A closed quoted token followed by caret at the end does not reopen until edited.
    if (token.quoted && token.closed && caret === token.end) continue;
    return token;
  }
  return null;
}

export function replaceFilterToken(raw, token, completion) {
  const input = String(raw || '');
  const inserted = `${token.kind}:${completion}`;
  const replaceEnd = token.editEnd ?? token.end;
  const before = input.slice(0, token.start);
  const after = input.slice(replaceEnd);
  const needsSpace = !/^\s/.test(after);
  const value = `${before}${inserted}${needsSpace ? ' ' : ''}${after}`;
  const caret = before.length + inserted.length + (needsSpace ? 1 : 0);
  return { value, caret };
}

function pathSegments(path) {
  return String(path || '').replace(/\\/g, '/').split('/').filter(Boolean);
}

function formatProjectCompletion(label, disambiguator) {
  if (disambiguator) return `${disambiguator}/${label}`;
  return /\s/.test(label) ? `"${label}"` : label;
}

export function buildProjectCatalog(runs, { runProjectPath, runProject }) {
  const byKey = new Map();
  for (const run of runs || []) {
    const info = runProject(run);
    const path = runProjectPath(run);
    const mtime = Number(run?.mtime) || 0;
    const existing = byKey.get(info.key);
    if (existing) {
      if (mtime > existing.latest) existing.latest = mtime;
      if (!existing.path && path) existing.path = path;
      continue;
    }
    const parts = pathSegments(path);
    byKey.set(info.key, {
      key: info.key,
      label: info.label,
      path,
      parts,
      parent: parts.length >= 2 ? parts[parts.length - 2] : '',
      latest: mtime,
    });
  }
  const items = [...byKey.values()];
  const labelCounts = new Map();
  for (const item of items) {
    const lower = item.label.toLowerCase();
    labelCounts.set(lower, (labelCounts.get(lower) || 0) + 1);
  }
  for (const item of items) {
    if ((labelCounts.get(item.label.toLowerCase()) || 0) > 1 && item.parts.length >= 2) {
      item.disambiguator = item.parent;
    } else {
      item.disambiguator = '';
    }
  }
  // If two projects also share the same immediate parent folder, walk up until unique.
  const pairCounts = new Map();
  for (const item of items) {
    if (!item.disambiguator) continue;
    const pairKey = `${item.disambiguator}/${item.label}`.toLowerCase();
    pairCounts.set(pairKey, (pairCounts.get(pairKey) || 0) + 1);
  }
  for (const item of items) {
    if (!item.disambiguator) continue;
    const pairKey = `${item.disambiguator}/${item.label}`.toLowerCase();
    if ((pairCounts.get(pairKey) || 0) > 1 && item.parts.length >= 3) {
      item.disambiguator = item.parts.slice(-3, -1).join('/');
    }
  }
  for (const item of items) {
    item.qualified = item.disambiguator ? `${item.disambiguator}/${item.label}` : item.label;
    item.completion = formatProjectCompletion(item.label, item.disambiguator);
  }
  return items;
}

export function buildProjectOptions(runs, rawFilter, helpers) {
  const needle = String(rawFilter || '').trim().toLowerCase();
  const catalog = buildProjectCatalog(runs, helpers);
  const rankItem = item => {
    const label = item.label.toLowerCase();
    const qualified = item.qualified.toLowerCase();
    const parent = item.parent.toLowerCase();
    if (!needle) return item.path ? 0 : 1;
    if (label.startsWith(needle)) return 0;
    if (qualified.startsWith(needle)) return 1;
    if (label.includes(needle)) return 2;
    if (qualified.includes(needle)) return 3;
    if (item.disambiguator && parent.includes(needle)) return 4;
    if (needle.includes('/') && item.path.replace(/\\/g, '/').toLowerCase().includes(needle)) return 5;
    return -1;
  };
  return catalog
    .map(item => ({ item, rank: rankItem(item) }))
    .filter(entry => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank
      || (Boolean(b.item.path) - Boolean(a.item.path))
      || (b.item.latest - a.item.latest)
      || a.item.label.localeCompare(b.item.label)
      || a.item.disambiguator.localeCompare(b.item.disambiguator))
    .map(({ item }) => ({
      kind: 'project',
      key: item.key,
      path: item.path,
      label: item.label,
      sub: item.disambiguator,
      completion: item.completion,
      announceText: item.disambiguator ? `${item.label}, ${item.disambiguator}` : item.label,
    }));
}

export function matchesProjectFilter(run, filterValue, { runProjectPath, runProject, exactLabels }) {
  const needle = String(filterValue || '').trim().toLowerCase();
  if (!needle) return true;
  const info = runProject(run);
  const label = info.label.toLowerCase();
  const path = runProjectPath(run).replace(/\\/g, '/').toLowerCase();
  if (needle.includes('/')) {
    const parts = path.split('/').filter(Boolean);
    const needleParts = needle.split('/').filter(Boolean);
    if (!needleParts.length) return true;
    const suffix = parts.slice(-needleParts.length).join('/');
    return suffix === needleParts.join('/') || path.includes(needle);
  }
  if (exactLabels && exactLabels.has(needle)) return label === needle;
  return label.includes(needle);
}

// Type part of a name or id. The picker quotes the full name so choosing
// "GPT 6" doesn't also match "GPT 6 Astra".
export function matchingModel(run, value, exact = false) {
  const model = recordedModel(run.meta || {});
  const label = modelLabel(model);
  if (!label || label === 'inherited') return null;
  const key = label.toLowerCase();
  const id = model.trim().toLowerCase();
  const needle = value.toLowerCase();
  if (exact ? key !== needle && id !== needle : !key.includes(needle) && !id.includes(needle)) return null;
  return { key, id, label };
}

export function buildModelOptions(runs, rawFilter) {
  const options = new Map();
  for (const run of runs) {
    const model = matchingModel(run, rawFilter);
    if (!model || options.has(model.key)) continue;
    options.set(model.key, {
      kind: 'model', ...model, completion: JSON.stringify(model.label), announceText: model.label,
    });
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

export function buildAgeOptions(rawFilter) {
  const trimmed = String(rawFilter || '').trim();
  const needle = trimmed.toLowerCase().replace(/\s+/g, ' ');
  const options = [];
  const seen = new Set();
  const push = opt => {
    if (seen.has(opt.compact)) return;
    seen.add(opt.compact);
    options.push({
      kind: 'age',
      key: opt.compact,
      label: opt.label,
      sub: opt.compact,
      completion: opt.compact,
      announceText: `${opt.label}, ${opt.compact}`,
    });
  };
  if (!needle) {
    for (const preset of AGE_PRESETS) push(preset);
    return options;
  }
  const exact = parseAgeValue(trimmed);
  if (exact.valid) push(exact);

  const partial = AGE_PARTIAL_NUM_RE.exec(trimmed);
  if (partial) {
    const num = Number(partial.groups.num);
    if (Number.isFinite(num) && num > 0) {
      const hasOp = Boolean(partial.groups.phrase || partial.groups.sym);
      const ops = hasOp ? [opFromTokens(partial.groups.phrase, partial.groups.sym)] : ['<', '>'];
      const unitPrefix = (partial.groups.unit || '').toLowerCase();
      const matchingUnits = unitPrefix
        ? AGE_UNITS.filter(u => u.aliases.some(alias => alias.startsWith(unitPrefix)))
        : AGE_UNITS.filter(u => u.key !== 'mo');
      for (const op of ops) {
        for (const unit of matchingUnits) {
          push(formatAgeOption(op, num, unit));
        }
      }
    }
  }

  for (const preset of AGE_PRESETS) {
    const haystack = `${preset.label} ${preset.compact} ${preset.terms}`.toLowerCase();
    if (haystack.includes(needle) || needle.split(/\s+/).every(word => haystack.includes(word))) {
      push(preset);
    }
  }
  return options;
}

export function matchesAgeFilter(ageMs, parsedAge, now) {
  if (!parsedAge || parsedAge.incomplete) return true;
  if (!parsedAge.valid || !Number.isFinite(ageMs)) return false;
  const elapsed = Math.max(0, now - ageMs);
  if (parsedAge.op === '<') return elapsed < parsedAge.ms;
  if (parsedAge.op === '<=') return elapsed <= parsedAge.ms;
  if (parsedAge.op === '>') return elapsed > parsedAge.ms;
  if (parsedAge.op === '>=') return elapsed >= parsedAge.ms;
  return false;
}
