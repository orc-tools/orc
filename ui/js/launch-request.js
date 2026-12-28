// Match against the live pickers, not a second list of supported versions.
// Only the words naming a control get normalised. Never rewrite task prose.
const numbers = 'zero one two three four five six seven eight nine ten'.split(' ');
const ordinals = 'zeroth first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ');
function key(text) {
  return text.toLowerCase().normalize('NFKC')
    .replace(/\b[a-z]+\b/g, word => numbers.includes(word) ? numbers.indexOf(word) : word)
    .replace(/(\d)\s*(?:point|dot)\s*(?=\d)/g, '$1').replace(/[^\p{L}\d]/gu, '');
}

// Allow one missed or misheard letter in a long model name, never a digit.
function closeName(a, b) {
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length >= b.length)) === b.slice(i + Number(b.length >= a.length));
}

function modelMatches(words, models, explicit = true) {
  const wanted = key(words);
  const digits = wanted.replace(/\D/g, '');
  const family = wanted.replace(/\d/g, '');
  const exact = [], short = [], near = [];
  for (const option of models) {
    const { agent, model, label, provider } = option;
    const names = [model, label, `${agent} ${label}`, `${provider} ${label}`].map(key);
    if (digits && names.includes(wanted)) exact.push(option);
    else if (names.some(name => {
      if (digits && digits !== name.replace(/\D/g, '')) return false;
      const stem = name.replace(/\d/g, '');
      if (family === stem || (family === 'gpt' && digits && stem.startsWith('gpt'))) return true;
      // Drop the prefix in “Claude Opus 5.6” only for a known model request.
      return explicit && family && /\d/.test(name) && family === stem.replace(/^(?:claude|gpt|gemini)/, '');
    })) short.push(option);
    // A near miss alone isn't a model instruction: “build a site using Astro”.
    else if ((explicit || digits) && names.some(name => (!digits || digits === name.replace(/\D/g, ''))
      && closeName(family, name.replace(/\d/g, '')))) near.push(option);
  }
  if (exact.length) return exact;
  if (!short.length) return near;
  if (digits || short.length === 1) return short;

  // The picker can list older releases first. Compare 5.10 as [5, 10],
  // ignoring date suffixes. Tied providers still need a choice.
  const versions = short.map(({ label, model }) =>
    (label.match(/\d+/g) || model.match(/\d+/g) || []).filter(part => part.length !== 8).map(Number));
  const compare = ([majorA = 0, minorA = 0], [majorB = 0, minorB = 0]) => majorA - majorB || minorA - minorB;
  const latest = versions.reduce((a, b) => compare(a, b) > 0 ? a : b);
  return short.filter((_, i) => compare(versions[i], latest) === 0);
}

const device = /\s+(?:computer|laptop|desktop|machine|mac(?:book)?(?: (?:pro|air|mini|studio))?)$/i;
const deviceKey = name => key(name.replace(device, ''));
const effortLevels = 'low|medium|high|(?:extra|x)[ -]?high|max(?:imum)?|ultra|persistent';
const effortWord = new RegExp('^(?:' + effortLevels + ')$', 'i');
const modelWithEffort = new RegExp('^(.+?)\\s+((?:' + effortLevels + ')\\s+effort(?: level)?)$', 'i');
const effortName = /\b(?:effort(?: level)?|f level)\b/i;

function accountName(words) {
  return key(words.replace(/\b(?:my|account|number)\b/gi, '').replace(/(\d)(?:st|nd|rd|th)\b/i, '$1'));
}

export function matchingOptions(kind, words, options) {
  if (kind === 'model') {
    // A version alone is a useful answer to “Which model?”, never a cue
    // to extract a number from the task itself.
    const version = key(words);
    if (/^\d+$/.test(version)) return options.filter(item => key(item.label).replace(/\D/g, '') === version);
    return modelMatches(words, options);
  }
  if (kind === 'computer') {
    if (/^(?:this|current) (?:computer|mac|laptop|machine)$/i.test(words)) return options.filter(item => item.current);
    const exact = options.filter(item => key(item.name) === key(words));
    return exact.length ? exact : options.filter(item => deviceKey(item.name) === deviceKey(words));
  }
  if (kind === 'account') {
    const name = accountName(words);
    const number = ordinals.includes(name) ? ordinals.indexOf(name) : Number(name);
    return options.filter(item => number ? item.number === number : name && [item.name, item.account].some(value => value && key(value) === name));
  }
  const level = key(words.replace(effortName, '').replace(/^\s*(?:set to|to|at|of)\b/i, ''))
    .replace(/^extrahigh$/, 'xhigh').replace(/^maximum$/, 'max');
  return options.filter(item => item.effort === level);
}

// A suffix of launch instructions, or “use <settings> to <task>”. Stop at
// the first ordinary phrase: “write about Astra using React” stays intact.
const separator = /\b(?:and\s+)?(?:(?:i (?:want|need) you to )?(?:do|run|build) (?:it|this|that) )?(?:on|with|using|use|via|at)\s+|[,;]\s*|\band\s+/gi;
function control(words, intro, models, computers) {
  if (!words || words.length > 100 || /[\n`"“”]/.test(words)) return null;
  if (/^(?:account (?:number )?#?[\w.-]+|[\w.-]+(?: [\w.-]+)? account)$/i.test(words)) return 'account';
  if (/^(?:effort(?: level)?|f level)\s+|\s+(?:effort(?: level)?|f level)$/i.test(words)
    || (effortWord.test(words) && /\b(?:at|with|on)\b/i.test(intro))) return 'effort';
  if (device.test(words)
    || (/\bon\b/i.test(intro) && matchingOptions('computer', words, computers).length)) return 'computer';
  if (/^(?:model[: ]+\S|g[. -]*p[. -]*t(?:\b|\d)|(?:claude|gemini|codex|astra|sol|luna|terra|opus|sonnet|haiku|fable)\b)/i.test(words)
    || modelMatches(words.replace(/ model$/i, ''), models, / model$/i.test(words)).length) return 'model';
  return null;
}

export function launchRequest(text, models, computers, accounts, voiceStart) {
  const source = text.trim();
  const wordsOf = fragment => fragment.trim().replace(/^(?:my|the) /i, '').replace(/[.!?]+$/, '');
  function readSettings(task, prefix) {
    const terms = {};
    function add(kind, words) {
      const value = kind === 'model' ? words.replace(/^model[: ]+| model$/gi, '') : words;
      (terms[kind] ??= []).unshift(value);
    }
    let accountIntro;
    // Only the tail can be settings. Don't scan a pasted file or code sample.
    const start = Math.max(0, task.length - 512);
    const boundaries = [...task.slice(start).matchAll(separator)].reverse();
    if (prefix) boundaries.push({ index: 0, 0: '' });
    for (const match of boundaries) {
      const index = start + match.index;
      if (index >= task.length) continue;
      const words = wordsOf(task.slice(index + match[0].length));
      const kind = control(words, match[0], models, computers);
      if (!kind) break;
      if (kind === 'account') accountIntro = match[0];
      // “Astra 6.3 max effort” omits “with”. Require a model cue on the left
      // so ordinary prose can't silently select an effort.
      const both = kind === 'effort' && modelWithEffort.exec(words);
      if (both && control(both[1], match[0], models, computers) === 'model') {
        add('model', both[1]);
        add('effort', both[2]);
      } else add(kind, words);
      task = task.slice(0, index).trimEnd().replace(/[,;]$/, '');
    }
    if ((prefix && task) || !Object.keys(terms).length) return null;
    // “Log in with my user account” is prose. Beside another setting the
    // account may belong to a different model or computer: resolve it there.
    if (accountIntro && !/\b(?:on|use|using)\b/i.test(accountIntro) && Object.keys(terms).length === 1) {
      const [words] = terms.account;
      const name = accountName(words);
      if (!/^\d+$/.test(name) && !ordinals.includes(name) && !matchingOptions('account', words, accounts).length) return null;
    }
    return { task, terms };
  }
  const prefix = /^(?:(?:can|could|would) you )?(?:please )?use (.{1,512}?(?: set to \w+(?:[ -]high)?)?) to (.+)$/i.exec(source)
    || /^using (.{1,512}?), (.+)$/i.exec(source);
  const settings = prefix && readSettings(prefix[1], true);
  const result = settings ? { task: prefix[2], terms: settings.terms }
    : readSettings(source.replace(/,? please[.!?]*$/i, ''), false) || { task: source, terms: {} };
  // A setting between two tasks could refer to either. Don't silently use
  // defaults for “fix search on my work computer and make the page red”.
  if (voiceStart) {
    const tail = result.task.slice(-512);
    const parts = [...tail.matchAll(separator)];
    for (const [i, part] of parts.slice(0, -1).entries()) {
      const words = wordsOf(tail.slice(part.index + part[0].length, parts[i + 1].index));
      if (control(words, part[0], models, computers)) return { review: true };
    }
  }
  return result;
}
