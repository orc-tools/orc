// The replies an agent offers in its message, such as Say "push it", which
// Chat shows as buttons. Pure: Marked's block tokens in, offers out.

const ASK = /\b(?:(say|type|tell me)\b:?|(reply|answer|respond)\b(?: with\b:?| back\b:?)?)\s+(?=["“'‘*`])/gi;
// What may come straight before the verb when it asks the reader. Anything
// else is about words on a screen: the button will say "Saved".
const OPENS = /(?:^|[.!?:;,(·|]|\s[-–—])[\s*_]*(?:(?:then|and|or|just|please|simply|otherwise|you can|if you)[\s*_]+)*$/i;
const JOINS = /\b(?:or|and|just|please|simply|otherwise|you can|if you)[\s*_]*$/i;
// Labels also "turn green and say" things, so say needs a clause
// of its own, or to be the next step: open the picture and say "build it".
const JOINS_SAY = /(?:\b(?:or|please|you can|if you)|\bnext:[^.!?]*\band)[\s*_]*$/i;
// Some labels, say "Merged", are stale. A tag (type "module") loads late.
const ASIDE_BEFORE = /[,(][\s*_]*$/, ASIDE_AFTER = /^["”'’*`]*(?:\)|,\s+(?!(?:and|or|then|but|if|to|for|i|i['’]\w+)\b))/i;
// The words are for another run, a terminal or a Slack thread, or need more
// from the reader than a press can say: "open the PR" and which base to use.
const ELSEWHERE_BEFORE = /\bin (?:the|your|that|its) [^.!?]{1,60},\s*$/i;
const ELSEWHERE_AFTER = /^["”'’*`]*\s*(?:there\b|(?:in|on|to) (?:the|your|that|its) \S|and (?:press|which|what|whether|how)\b)/i;
const QUOTED = /^(?:"([^"]+)"|“([^”]+)”|‘([^’]+)’(?!\w)|'([^']+)'(?!\w)|`([^`]+)`|\*\*([^*]+)\*\*)/;
// Say "go" to start, or "stop" to leave it.
const ANOTHER = /^(?:\s*,\s*(?:or\s+)?|[^.!?"“`*]{0,60}?\bor\s+)(?=["“'‘*`])/i;
// "After #9318 merges" says when, not what to do.
const CONDITION = /^(?:after|before|when|once|if|until)\b/i;
const PLACEHOLDER = /[<>[\]{}|\\…↵]|\.\.\.|https?:/;
const MAX_WORDS = 40;
const MAX_OFFERS = 3;

const NUMBERS = /\d+(?:(?:\s*,\s*(?:and\s+)?|\s+and\s+|\s*[&+–-]\s*|\s+to\s+)\d+)*/g;
// "Start 2 and 3" can take more numbers; "use 2" and "option 2" pick just one.
const PICKS_ONE = /^(?:(?:go with|pick|choose|use|take)\s+)?$|\b(?:option|choice|variant|version|pr|issue)\s+$/i;
const AFTER_NUMBERS = /^(?:$|[,.;]|\s+(?:and|then|with|now|please|first|too)\b)/i;

// The plan steps "start 1 to 4 on Opus, 5 on Sonnet" names. A number that
// follows a model's name is the model's own.
const AFTER_STEPS = '(?=$|[,.;](?!\\d)|\\s+(?:on|using|and|then|with|now|please|first|too|in|at|as|together|separately|next)\\b)';
const FIRST_STEPS = new RegExp(`^(?:(?:yes|ok|okay|please|just|go ahead and)[,\\s]+)*(?:start|build)\\s+(?:steps?\\s+)?(${NUMBERS.source})${AFTER_STEPS}`, 'i');
const MORE_STEPS = new RegExp(`(?:,\\s*(?:and\\s+)?(?:then\\s+)?|\\b(?:and|then|and\\s+then)\\s+)(?:steps?\\s+)?(${NUMBERS.source})${AFTER_STEPS}`, 'gi');

const STARTS_WORK = /^(?:(?:yes|ok|okay)[,\s]+)?(?:start|build|plan)\b/i;
// What each control Chat may already show does: the whole of a short command,
// since "fix the test and push" asks for more than the control gives.
const COMMAND_WORDS = 'it|this|that|them|now|first|anyway|as is|up|to|the|a|an|my|new|draft|pr|pull request|branch|commits?|changes|run|main|#?\\d+';
const command = (verbs, { takes = COMMAND_WORDS, also = '', last = '' } = {}) => new RegExp('^(?:(?:yes|ok|okay|please|just|go ahead and)[,\\s]+)*'
  + `(?:${verbs})(?:\\s+(?:${takes}${also}))*${last}$`, 'i');
const CONTROLS = {
  push: command('push'),
  body: command('push|update|post', { last: '\\s+(?:body|description)' }),
  merge: command('merge'),
  ship: command(/ship|push|open|merge(?: and push(?: to [a-z\d][a-z\d-]*\/[\w.][\w.-]*)?)?/.source),
  settle: command('settle'),
  address: command('address', { also: '|all|feedback|comments?|review|suggestions?|threads?' }),
};

// The open PR having every commit answers "push it", not a push somewhere else.
const PUSH_ELSEWHERE = /\b(?:main|an?|new|draft)\b/i;
const alreadyDone = ({ words }, done) => done.some(control => CONTROLS[control].test(words)
  && !(control === 'push' && PUSH_ELSEWHERE.test(words)));

// "Start it" on a plan is all of its steps. "Start a new run" is other work.
const START_PLAN = command('start|build', { takes: 'it|this|that|them|now|the|plan|work|build|everything|all|both|each|every|of|steps?|\\d+|two|three|four|five|six|seven|eight|nine|ten' });

function quoted(source) {
  const match = QUOTED.exec(source);
  if (!match) return null;
  let words = match.slice(1).find(Boolean).trim();
  // **"push it"** is one phrase in two wrappers.
  const inner = QUOTED.exec(words);
  if (inner?.[0].length === words.length) words = inner.slice(1).find(Boolean).trim();
  return { words: words.replace(/[.,;:]+$/, ''), length: match[0].length };
}

const offerable = words => words.length <= MAX_WORDS && /[\p{L}\p{N}]/u.test(words)
  && !/^[/!$@#]/.test(words) && !CONDITION.test(words) && !PLACEHOLDER.test(words);

function phrases(raw) {
  const text = raw.replace(/\s+/g, ' ');
  const found = [];
  for (const ask of text.matchAll(ASK)) {
    const before = text.slice(0, ask.index);
    // An odd backtick before it puts the ask itself inside code.
    const verb = (ask[1] || ask[2]).toLowerCase();
    if (!(OPENS.test(before) || (verb === 'say' ? JOINS_SAY : JOINS).test(before)) || ELSEWHERE_BEFORE.test(before) || (before.match(/`/g) || []).length % 2) continue;
    let rest = text.slice(ask.index + ask[0].length);
    // A command after "type" is for a terminal or a field.
    if (verb === 'type' && rest.startsWith('`')) continue;
    for (let phrase = quoted(rest); phrase; phrase = quoted(rest)) {
      rest = rest.slice(phrase.length);
      if (/^(?:say|type)$/.test(verb) && ASIDE_BEFORE.test(before) && ASIDE_AFTER.test(rest)) break;
      if (offerable(phrase.words) && !ELSEWHERE_AFTER.test(rest)) found.push(phrase.words);
      const next = ANOTHER.exec(rest);
      if (!next) break;
      rest = rest.slice(next[0].length);
    }
  }
  return found;
}

const FOLLOWUP_BLOCKS = new Set(['paragraph', 'text', 'heading']);
function* inlineFollowups(tokens = []) {
  for (const token of tokens) {
    if (token.type === 'codexFollowup') yield token;
    else yield* inlineFollowups(token.tokens);
  }
}

// Code, quotes, tables and folded sections hold examples and other people's
// words, so only the reply's own prose and lists are read.
function* blockOffers(tokens) {
  for (const token of tokens) {
    if (token.type === 'list') {
      for (const item of token.items) yield* blockOffers(item.tokens);
    } else if (FOLLOWUP_BLOCKS.has(token.type)) {
      for (const words of phrases(token.raw)) yield { words, send: words };
      for (const { text, prompt } of inlineFollowups(token.tokens)) yield { words: text, send: prompt };
    }
  }
}

function numbersIn(text) {
  const numbers = [];
  for (const [, from, dash, to] of text.matchAll(/(\d+)(?:(\s*[–-]\s*|\s+to\s+)(\d+))?/g)) {
    const last = dash ? Number(to) : Number(from);
    if (last - Number(from) > MAX_WORDS) return [];
    for (let number = Number(from); number <= last; number++) numbers.push(number);
  }
  return [...new Set(numbers)];
}

function tickable(words, lists) {
  const groups = [...words.matchAll(NUMBERS)];
  if (groups.length !== 1) return null;
  const [{ 0: text, index }] = groups;
  const before = words.slice(0, index), after = words.slice(index + text.length);
  if (!/(?:^|\s)$/.test(before) || PICKS_ONE.test(before) || !AFTER_NUMBERS.test(after)) return null;
  const suggested = numbersIn(text);
  const list = lists.findLast(({ numbers }) => suggested.length && suggested.every(number => numbers.includes(number)));
  return list ? { list: list.index, numbers: list.numbers, suggested, before, after } : null;
}

// `list` in an offer's `ticks` counts the reply's top-level numbered lists.
export function replyOffers(tokens) {
  const lists = tokens.filter(token => token.type === 'list' && token.ordered)
    .map(({ start, items }, index) => ({ index, numbers: items.map((_, item) => Number(start || 1) + item) }))
    .filter(({ numbers }) => numbers.length > 1);
  const offers = new Map();
  for (const offer of blockOffers(tokens)) {
    const key = offer.send.toLowerCase();
    offers.delete(key);
    offers.set(key, { ...offer, startsWork: STARTS_WORK.test(offer.send),
      ticks: offer.send === offer.words ? tickable(offer.words, lists) : null });
  }
  // A reply ends on what it asks, so the last offers are the ones to keep.
  const kept = [...offers.values()].slice(-MAX_OFFERS);
  // One set of ticks cannot serve two buttons.
  if (kept.filter(offer => offer.ticks).length > 1) for (const offer of kept) offer.ticks = null;
  return kept;
}

function numberList(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted.length < 2 ? sorted.join('') : `${sorted.slice(0, -1).join(', ')} and ${sorted.at(-1)}`;
}

// The words a press sends, with the ticked numbers in place of the agent's.
export function offerMessage({ send, ticks }, picked = ticks?.suggested) {
  if (!ticks) return send;
  const { said = ticks.suggested } = ticks;
  const same = picked.length === said.length && said.every(number => picked.includes(number));
  return same ? send : `${ticks.before}${numberList(picked)}${ticks.after}`;
}

export function offerLabel(offer, picked = offer.ticks?.suggested) {
  const words = !offer.ticks ? offer.words
    : picked.length ? offerMessage(offer, picked) : `${offer.ticks.before.trim()}${offer.ticks.after}`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Whether a control Chat shows, named as in CONTROLS, already does this.
export const offerShownElsewhere = ({ words }, controls) => controls.some(control => CONTROLS[control].test(words));

export function stepsNamed(words) {
  const first = FIRST_STEPS.exec(words);
  if (!first) return [];
  const rest = words.slice(first[0].length);
  return numbersIn([first[1], ...[...rest.matchAll(MORE_STEPS)].map(match => match[1])].join(', '));
}

// What is left of an offer once `done`, the controls whose work has happened,
// and `plan`, its number of `steps` and those `left` to start, are taken off
// it. Null when nothing is. `picked` holds the numbers the reader ticked. A
// list written once the whole plan had started (`startedBefore`) numbers
// something else.
export function offerLeft(offer, { done = [], plan = null, picked = null } = {}) {
  if (alreadyDone(offer, done)) return null;
  const { ticks } = offer;
  if (!plan || ticks && plan.startedBefore) return offer;
  const taken = number => number <= plan.steps && !plan.left.includes(number);
  const named = stepsNamed(offer.send);
  if (!named.length) return !plan.left.length && START_PLAN.test(offer.send) ? null : offer;
  if (!named.every(number => number >= 1 && number <= plan.steps) || !named.some(taken)
    && !ticks?.numbers.some(taken)) return offer;
  if (!ticks) return null;
  const open = numbers => numbers.filter(number => !taken(number));
  const suggested = open(ticks.suggested);
  // A tick of the reader's own keeps the rest, and so does taking it off again.
  const ticking = picked && (picked.length ? open(picked).length : open(ticks.numbers).length);
  // `numbers` stays whole, as each one's place is its item in the list.
  return suggested.length || ticking
    ? { ...offer, ticks: { ...ticks, suggested, said: ticks.suggested, taken: ticks.numbers.filter(taken) } } : null;
}
