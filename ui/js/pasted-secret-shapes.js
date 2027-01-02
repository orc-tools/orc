// Which parts of a paste are API keys. The key shapes follow T3 Code's
// detectPastedSecret (MIT); unlike it, Orc also looks inside sentences and
// commands. A false alarm interrupts an ordinary paste, so anything uncertain
// is left alone.

// Each has its documented prefix, length and alphabet. The random part is
// group 1, unless the alphabet alone already rules out words.
const shapes = [
  ['OPENROUTER_API_KEY', /^sk-or-v1-[0-9a-f]{64}$/],
  ['ANTHROPIC_API_KEY', /^sk-ant-(?:api03|admin01)-([\w-]{93})AA$/],
  ['CLAUDE_CODE_OAUTH_TOKEN', /^sk-ant-oat01-([\w-]{80,120})$/],
  ['OPENAI_API_KEY', /^sk-(?:proj|svcacct|admin)-((?:[\w-]{74}|[\w-]{58})T3BlbkFJ(?:[\w-]{74}|[\w-]{58}))$/],
  ['OPENAI_API_KEY', /^sk-([A-Za-z0-9]{20}T3BlbkFJ[A-Za-z0-9]{20})$/],
  ['GITHUB_TOKEN', /^gh[pousr]_([A-Za-z0-9]{36})$/],
  ['GITHUB_TOKEN', /^github_pat_([A-Za-z0-9]{22}_[A-Za-z0-9]{59})$/],
  ['GOOGLE_API_KEY', /^AIza([\w-]{35})$/],
  ['GROQ_API_KEY', /^gsk_([A-Za-z0-9]{52})$/],
  ['XAI_API_KEY', /^xai-([A-Za-z0-9]{80})$/],
  ['HF_TOKEN', /^hf_([A-Za-z]{34})$/],
  ['PERPLEXITY_API_KEY', /^pplx-([A-Za-z0-9]{48})$/],
  ['REPLICATE_API_TOKEN', /^r8_([A-Za-z0-9]{37})$/],
  ['STRIPE_SECRET_KEY', /^[sr]k_(?:live|test)_([A-Za-z0-9]{24,247})$/],
  ['NPM_TOKEN', /^npm_([A-Za-z0-9]{36})$/],
  ['LINEAR_API_KEY', /^lin_api_([A-Za-z0-9]{40})$/],
  ['SENDGRID_API_KEY', /^SG\.([\w-]{22}\.[\w-]{43})$/],
  ['SLACK_TOKEN', /^xox[bp]-\d{6,}-\d{6,}(?:-\d{6,})?-[A-Za-z0-9]{24,64}$/],
  ['ELEVENLABS_API_KEY', /^sk_[0-9a-f]{48}$/],
];

// Build tools ship these to the browser, so their values are already public.
const published = /^(?:(?:NEXT_|NUXT_|EXPO_)?PUBLIC|VITE|REACT_APP|VUE_APP|GATSBY|STORYBOOK)_/i;
const secretName = /(?:^|_)(?:API_?KEY|(?:ACCESS|SECRET|PRIVATE|AUTH|SIGNING|ENCRYPTION|MASTER)_KEY|TOKEN|SECRET|PASSWORD|PASSWD)(?:_BASE)?$/;

// Random text has two capitals in a row somewhere; camelCase names and
// Title-Case slugs almost never do. Hugging Face keys have no digits.
const looksRandom = (body, name) => /[a-z]/.test(body) && /[A-Z]{2}/.test(body) && (name === 'HF_TOKEN' || /\d/.test(body));

// A secret's name vouches for a value of no known shape only when letters and
// digits alternate through it, which a word, a path, a date and a placeholder don't.
const looksGenerated = value => /^(?!\/|.*:\/\/)[\w+/=.:~-]{20,512}$/.test(value)
  && (value.match(/[a-z](?=\d)|\d(?=[a-z])/gi) || []).length > 3 && new Set(value).size > 9;

// A variable's name just before its value, and a line that is nothing but a
// key or its assignment once the value is taken out.
const named = /\b([A-Za-z_]\w*)[ \t]*=[ \t]*["']?$/;
const bare = /^(?:(?:export[ \t]+)?[A-Z][A-Z0-9_]*[ \t]*=[ \t]*(?:""|'')?(?:[ \t]*#.*)?)?$/;

function secretsIn(line) {
  const found = [];
  const add = (name, value, index) => found.push({ name, value, index, line: bare.test(line.replace(value, '')) ? line : null });
  for (const match of line.matchAll(/\b([A-Z][A-Z0-9_]*)[ \t]*=[ \t]*["']?([\w+/=.:~-]{20,})(?=["'`\s;&|),]|$)/g)) {
    const value = match[2].replace(/[.:]+$/, '');
    if (secretName.test(match[1]) && !published.test(match[1]) && looksGenerated(value)) add(match[1], value, match.index);
  }
  for (const match of line.matchAll(/[\w.-]{20,}/g)) {
    const value = match[0].replace(/\.+$/, '');
    const [, given = ''] = named.exec(line.slice(Math.max(0, match.index - 80), match.index)) || [];
    if (published.test(given) || found.some(secret => secret.value.includes(value))) continue;
    for (const [name, shape] of shapes) {
      const body = shape.exec(value);
      if (!body) continue;
      if (!body[1] || looksRandom(body[1], name)) add(/^[A-Z][A-Z0-9_]*$/.test(given) ? given : name, value, match.index);
      break;
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

/** The secrets in a paste, each once and under a name of its own. `line` is set when one has a line to itself. */
export function pastedSecrets(text) {
  const found = [];
  for (const secret of text.split(/\r\n?|\n/).flatMap(line => secretsIn(line.trim()))) {
    const known = found.find(({ value }) => value === secret.value);
    if (known) {
      known.line ??= secret.line;
      continue;
    }
    const { name } = secret;
    for (let n = 2; found.some(other => other.name === secret.name); n++) secret.name = `${name}_${n}`;
    found.push(secret);
  }
  return found;
}

/** The paste without any saved value. A key on its own line becomes its
    reference; inside a sentence or command it becomes $NAME, and the reference
    follows on a line of its own. */
export function withoutSecrets(text, saved) {
  return saved.reduce((rest, { name, value, line, reference }) => {
    let placed = false;
    const swapped = rest.replace(/[^\r\n]+/g, row => {
      if (placed || !line || row.trim() !== line) return row;
      placed = true;
      return row.replace(line, () => reference);
    }).replaceAll(value, () => `$${name}`);
    return placed ? swapped : `${swapped.replace(/[\r\n]+$/, '')}\n${reference}`;
  }, text);
}
