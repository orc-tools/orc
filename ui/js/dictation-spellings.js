import { forgetUndo, rememberUndo } from './undo-history.js';

// Match whole words, including punctuation inside Node.js, C++ and O’Neill.
const WORD = /[\p{L}\p{M}\p{N}_]+(?:[.’'-][\p{L}\p{M}\p{N}_]+)*[+#]*/gu;
const MAX_WORDS = 5;
const phrase = text => typeof text === 'string' && text.length <= 64 && /\p{L}/u.test(text)
  && text.split(' ').length <= MAX_WORDS && text.match(WORD)?.join(' ') === text;

// Don't keep the words from a one-off edit. Only two separate takes with
// the same substitution earn a place in this project's local vocabulary.
function fingerprint(text) {
  let hash = 2166136261;
  for (const ch of text) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619);
  return hash >>> 0;
}

function vocabulary(key) {
  const { pairs = [], recent = [] } = JSON.parse(localStorage.getItem(key) || '{}');
  return {
    pairs: pairs.filter(pair => Array.isArray(pair) && pair.length === 2 && pair.every(phrase)),
    recent: new Map(recent),
  };
}

function update(key, change, rejected) {
  if (!change && !rejected.length) return;
  try {
    let { pairs, recent } = vocabulary(key);
    pairs = pairs.filter(([from, to]) => !rejected.some(match => match.pair[0] === from && match.pair[1] === to));
    if (change) {
      const [heard, spelling] = change;
      const source = heard.toLowerCase();
      if (pairs.some(([from, to]) => from.toLowerCase() === source && to === spelling)) return;
      const id = fingerprint(source), edit = fingerprint(`${source}\n${spelling}`);
      const repeated = recent.get(id) === edit;
      recent.delete(id);
      pairs = pairs.filter(([from]) => from.toLowerCase() !== source);
      if (repeated) pairs.push(change);
      else recent.set(id, edit);
    }
    if (pairs.length || recent.size) localStorage.setItem(key, JSON.stringify({ pairs, recent: [...recent].slice(-64) }));
    else localStorage.removeItem(key);
  } catch { /* Dictation and Send still work without device storage. */ }
}

// Compare words rather than characters: removing a single space can change
// two complete words. Ignore a pure addition, deletion or punctuation edit.
function correction(before, after) {
  const original = [...before.matchAll(WORD)], edited = [...after.matchAll(WORD)];
  let i = 0, a = original.length, b = edited.length;
  while (i < a && i < b && original[i][0] === edited[i][0]) i++;
  while (i < a && i < b && original[a - 1][0] === edited[b - 1][0]) { a--; b--; }
  if (i === a || i === b) return null;
  const heard = before.slice(original[i].index, original[a - 1].index + original[a - 1][0].length);
  const spelling = after.slice(edited[i].index, edited[b - 1].index + edited[b - 1][0].length);
  return phrase(heard) && phrase(spelling) ? { first: original[i].index, heard, spelling } : null;
}

function matches(text, pairs, standalone) {
  if (!pairs.length) return [];
  const bySound = new Map(pairs.map(pair => [pair[0].toLowerCase(), pair]));
  const words = [...text.matchAll(WORD)];
  const found = [];
  for (let i = 0; i < words.length; i++) {
    const first = words[i].index;
    // Prefer the whole name over a shorter spelling inside it.
    for (let j = Math.min(i + MAX_WORDS, words.length) - 1; j >= i; j--) {
      const heard = text.slice(first, words[j].index + words[j][0].length);
      const pair = bySound.get(heard.toLowerCase());
      if (!pair) continue;
      // Plain words in prose may be literal. A capital at the beginning of
      // a sentence isn't evidence of a name, either.
      const alone = standalone && !first && /^[.!?]*$/.test(text.slice(heard.length));
      const named = /\p{Lu}/u.test(heard.slice(1)) || (/^\p{Lu}/u.test(heard) && /[^.!?\s]\s+$/.test(text.slice(0, first)));
      if (heard !== pair[1]) found.push({ first, heard, pair, automatic: alone || named });
      i = j;
      break;
    }
  }
  return found;
}

// Count the final edit once, when the take ends, never on a typing timeout.
let lastTake;
export function finishSpelling(area) {
  if (lastTake && (!area || lastTake.area === area)) lastTake.finish();
}

export function applySpellings({ area, owner, visible, project }, key, start, text) {
  const storageKey = `orcDictationSpellings:${key}`;
  const draft = owner();
  const original = area.value;
  const prefix = original.slice(0, start), suffix = original.slice(start + text.length);
  let found;
  try { found = matches(text, vocabulary(storageKey).pairs, original === text); } catch { return; }
  let baseline = text;
  const applied = [], suggestions = [];
  for (const match of found) {
    match.first += baseline.length - text.length;
    const { first, heard, pair, automatic } = match;
    if (automatic) {
      baseline = baseline.slice(0, first) + pair[1] + baseline.slice(first + heard.length);
      applied.push(match);
    } else suggestions.push(match);
  }
  let value = prefix + baseline + suffix, composing = false, suggestion;
  function current() {
    return area.isConnected && !area.disabled && !area.readOnly && visible()
      && !area.hasAttribute('data-private-report') && owner() === draft && project().key === key;
  }
  // WebKit can group insertText with earlier typing, even across takes.
  // Give this change its own Undo, scoped to the unchanged draft. A phone
  // can keep its keyboard folded throughout.
  function write(before, after) {
    const end = start + before.length;
    // Dictation may have placed the caret after a trailing spacer.
    area.setRangeText(after, start, end, area.selectionStart > end ? 'preserve' : 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function replace(before, after, automatic) {
    write(before, after);
    const stands = () => current() && area.value === prefix + after + suffix;
    rememberUndo({ key: 'dictation-spelling', stands, yields: field => field === area, undo() {
      if (!stands()) return 'gone';
      dispose();
      if (automatic) update(storageKey, null, applied);
      write(after, before);
    } });
  }
  function dispose() {
    forgetUndo('dictation-spelling');
    suggestion?.remove();
    document.removeEventListener('selectionchange', selection);
    area.removeEventListener('beforeinput', beforeInput);
    area.removeEventListener('input', onInput);
    lastTake = null;
  }
  function finish() {
    dispose();
    if (composing || !current() || area.value !== value) return;
    const edited = value.slice(start, value.length - suffix.length);
    if (edited === baseline) return;
    const change = correction(baseline, edited);
    if (!change) return;
    const replaced = applied.find(match => match.first === change.first && match.pair[1] === change.heard);
    const from = replaced?.heard ?? change.heard;
    const pair = from === change.spelling ? null : [from, change.spelling];
    update(storageKey, pair, replaced ? [replaced] : []);
  }

  // A literal phrase stays untouched. Only show its alternative if the
  // writer selects those exact words to edit them.
  function selection() {
    if (suggestion && document.activeElement === suggestion) return;
    suggestion?.remove();
    if (area !== document.activeElement || !current() || area.value !== value) return;
    const match = suggestions.find(({ first, heard }) => area.selectionStart === start + first && area.selectionEnd === start + first + heard.length);
    if (!match) return;
    suggestion = document.createElement('button');
    suggestion.className = 'prompt-spelling';
    suggestion.type = 'button';
    suggestion.textContent = match.pair[1];
    suggestion.addEventListener('mousedown', event => event.preventDefault());
    suggestion.addEventListener('click', event => {
      if (!event.currentTarget.isConnected || !current() || area.value !== value) return;
      area.focus({ preventScroll: true });
      area.removeEventListener('input', onInput);
      const before = baseline;
      baseline = before.slice(0, match.first) + match.pair[1] + before.slice(match.first + match.heard.length);
      value = prefix + baseline + suffix;
      replace(before, baseline, false);
      area.setSelectionRange(start + match.first + match.pair[1].length, start + match.first + match.pair[1].length);
      area.addEventListener('input', onInput);
      document.removeEventListener('selectionchange', selection);
      suggestion.remove();
    });
    area.closest('.newconv-prompt').querySelector('footer').before(suggestion);
  }
  function beforeInput(event) {
    if (!current() || area.value !== value) return dispose();
    // Selecting and clearing a finished draft ends the take. Backspacing a
    // character at a time must not teach the last letter left in the box.
    const clearing = event.inputType.startsWith('delete') && area.selectionStart === 0 && area.selectionEnd === value.length;
    if (clearing || area.selectionStart < start || area.selectionEnd > value.length - suffix.length) finish();
  }
  function onInput(event) {
    suggestion?.remove();
    document.removeEventListener('selectionchange', selection);
    const next = area.value;
    if (!event.isTrusted || !current()) return dispose();
    // Pasting, dropping, Undo and restoring a draft never teach spellings.
    if (!/^(insert(Text|ReplacementText|CompositionText)|delete(Content|Word)(Backward|Forward))$/.test(event.inputType)
        || next.length <= start + suffix.length || !next.startsWith(prefix) || !next.endsWith(suffix)) return dispose();
    value = next;
    composing = event.isComposing;
  }

  if (applied.length) replace(text, baseline, true);
  if (!current() || area.value !== value) return dispose();
  lastTake = { area, finish };
  if (suggestions.length) document.addEventListener('selectionchange', selection);
  area.addEventListener('beforeinput', beforeInput);
  area.addEventListener('input', onInput);
}
