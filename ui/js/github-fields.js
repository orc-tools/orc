// The part of a dialog that says which GitHub repository to create: owner,
// name and who can see it, with the sign-in GitHub may still need. Only New
// project distinguishes a private repo intended for a public release later.
import { postGithubCliAction } from './github-cli.js';
import { addStyle, el } from './ship-dialog.js';

const CHECK_DELAY_MS = 300;
const SIGN_IN_POLL_MS = 2000;
const NAME_RULE = 'Use letters, numbers, dots, dashes and underscores.';

const STYLE = `
.orc-gh-row { display: flex; flex-wrap: wrap; gap: 14px 10px; }
.orc-gh-row > :first-child { flex: 0 1 auto; min-width: 128px; max-width: 100%; }
.orc-gh-row > :last-child { flex: 1 1 220px; min-width: 0; }
.orc-gh-title { display: block; margin: 14px 0 6px; font-weight: 600; font-size: 13px;
  color: var(--heading, #e0e5e2); }
.orc-gh-row .orc-gh-title, .orc-gh-body .orc-gh-row label.orc-sd-label { margin-top: 0; }
.orc-gh-row orc-select { display: block; }
.orc-gh-row orc-select::part(trigger) { box-sizing: border-box; width: 100%; min-height: 40px; border-radius: 8px;
  border-color: var(--border, #3b4540); background: var(--bg, #1a1c20); font-size: 14px; }
.orc-gh-status { margin: 6px 0 0; min-height: 20px; font-size: 13px; line-height: 20px; overflow-wrap: anywhere;
  color: var(--muted-strong, #a9b2ac); }
.orc-gh-status[data-tone="free"] { color: var(--green-text, var(--green, #9dc76b)); }
.orc-gh-status[data-tone="error"] { color: var(--red-text, var(--red, #e87878)); }
.orc-gh-body orc-segmented { --orc-button-hover-chip: var(--bg, #1a1c20); --orc-bg: var(--chip, #29312c); }
.orc-gh-body orc-segmented::part(group) { box-shadow: inset 0 0 0 1px var(--border, #3b4540); }
.orc-gh-body orc-segmented::part(option) { font: 400 13px/1.4 var(--orc-font-sans, Inter, sans-serif); }
.orc-gh-after { margin: 14px 0 0; font-size: 13px; color: var(--muted-strong, #a9b2ac); }
.orc-gh-help { margin: 0; }
.orc-gh-help code { font: 13px/1.4 var(--orc-font-mono, ui-monospace, monospace); color: var(--heading, #e0e5e2); }
`;

const NEXT_STEP = { signin: 'Sign in to GitHub', missing: 'Check again', failed: 'Try again' };

export async function githubSetupRequest(action, values = {}) {
  const response = await fetch('/api/github-setup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...values }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'Orc did not answer. Try again.'), { created: !!body.created });
  return body;
}

/**
 * What the line under the name says, and whether the name can be used, for a
 * `check` answer about `full` (owner/name) and the visibility picked.
 */
export function nameStatus(full, answer, isPrivate) {
  if (answer.state === 'free') return { text: `${full} is free`, tone: 'free', ok: true };
  if (answer.state !== 'empty') return { text: `${full} is taken. Choose another name.`, tone: 'error', ok: false };
  // Never push somewhere the person did not ask for.
  if (answer.private !== isPrivate) {
    const has = answer.private ? 'private' : 'public';
    return { text: `${full} already exists and is ${has}. Choose ${answer.private ? 'Private' : 'Public'}, or another name.`,
      tone: 'error', ok: false };
  }
  return { text: `${full} is yours and still empty. Orc will use it.`, tone: 'free', ok: true };
}

const validName = name => /^[\w.][\w.-]{0,99}$/.test(name) && !/^\.\.?$|\.git$/i.test(name);

/**
 * The fields for one repository per entry of `names` ({ label, value }), all
 * with one owner. `values` go with every request, `changed()` runs whenever
 * `usable()` or `next()` may answer differently, and `say(text, error)` shows
 * a failure. Put `node` and `help` in the dialog: one shows at a time.
 */
export function githubFields(doc, { names, values = {}, picked = {}, computer, visibilityLabel, allowLater = false, changed, say }) {
  addStyle(doc, 'orc-github-fields-style', STYLE);
  const owner = el(doc, 'orc-select', { 'aria-label': 'Owner' });
  const initial = allowLater && picked.visibility === 'later' ? 'later' : picked.private === false ? 'public' : 'private';
  const visibility = el(doc, 'orc-segmented', { label: visibilityLabel, value: initial }, [
    el(doc, 'button', { type: 'button', value: 'private', text: 'Private' }),
    ...allowLater ? [el(doc, 'button', { type: 'button', value: 'later', text: 'Public later' })] : [],
    el(doc, 'button', { type: 'button', value: 'public', text: allowLater ? 'Public now' : 'Public' }),
  ]);
  const isPrivate = () => visibility.value !== 'public';
  const rows = names.map(({ label, value }, index) => {
    const id = index ? `orc-gh-name-${index + 1}` : 'orc-gh-name';
    const input = el(doc, 'input', {
      id, type: 'text', name: 'repository', autocomplete: 'off', autocapitalize: 'off',
      spellcheck: 'false', translate: 'no', maxlength: '100', 'aria-describedby': `${id}-status`,
    });
    input.value = value;
    const status = el(doc, 'p', { id: `${id}-status`, className: 'orc-gh-status', role: 'status', translate: 'no' });
    // `answer` is the last check, for the name now in the box.
    const row = { input, status, answer: null, checks: 0, timer: 0,
      full: () => `${owner.value}/${input.value.trim()}`,
      usable: () => row.answer && nameStatus(row.full(), row.answer, isPrivate()),
      tell: (text, tone = '') => { status.textContent = text; status.dataset.tone = tone; } };
    row.field = el(doc, 'div', {}, [el(doc, 'label', { className: 'orc-sd-label', for: id, text: label }), input]);
    return row;
  });
  const node = el(doc, 'div', {}, [
    ...rows.flatMap((row, index) => [
      index ? row.field : el(doc, 'div', { className: 'orc-gh-row' }, [
        el(doc, 'div', {}, [el(doc, 'span', { className: 'orc-gh-title', text: 'Owner' }), owner]), row.field]),
      row.status,
    ]),
    el(doc, 'span', { className: 'orc-gh-title', text: visibilityLabel }),
    visibility,
  ]);
  const help = el(doc, 'p', { className: 'orc-gh-help' });

  // `state` is the server's: ready, signin, waiting or missing, with loading
  // before its first answer and failed when it has none.
  let state = 'loading';
  let install = '';
  let poll = 0;
  let stopped = false;

  function sync() {
    if (stopped) return;
    const asking = state === 'ready' || state === 'loading';
    node.hidden = !asking;
    help.hidden = asking;
    rows.forEach(row => {
      const found = asking && row.usable();
      if (found) row.tell(found.text, found.tone);
    });
    if (!asking) {
      help.textContent = {
        signin: computer ? `Sign in to GitHub first. Orc will open Terminal on ${computer}.`
          : 'Sign in to GitHub first, so Orc can create the repository for you.',
        waiting: computer ? `Finish signing in on ${computer}. Orc will check again automatically.`
          : 'Finish signing in in the Terminal window that opened. This carries on by itself.',
        missing: computer ? `Install the GitHub CLI on ${computer}, then check again: `
          : 'Orc creates the repository with the GitHub CLI. Install it, then check again: ',
      }[state] || '';
      if (state === 'missing') help.appendChild(el(doc, 'code', { text: install }));
    }
    changed();
  }

  function check(row) {
    const asked = ++row.checks;
    row.answer = null;
    clearTimeout(row.timer);
    const name = row.input.value.trim();
    if (!validName(name)) {
      row.tell(name ? NAME_RULE : 'Give the repository a name.', 'error');
      sync();
      return;
    }
    row.tell(`Checking ${row.full()}…`);
    sync();
    row.timer = setTimeout(async () => {
      try {
        const found = await githubSetupRequest('check', { ...values, owner: owner.value, name });
        // A slower answer about an earlier name says nothing about this one.
        if (asked !== row.checks) return;
        row.answer = found;
      } catch (error) {
        if (asked !== row.checks) return;
        row.tell(error.message, 'error');
      }
      sync();
    }, CHECK_DELAY_MS);
  }
  const checkAll = () => rows.forEach(check);

  async function load(refresh = false) {
    say('');
    try {
      const options = await githubSetupRequest('options', { ...values, ...refresh ? { refresh } : {} });
      if (stopped) return;
      const before = state;
      state = options.state;
      install = options.install || '';
      if (state === 'ready') {
        const first = options.owners.includes(picked.owner) ? picked.owner : options.owners[0];
        owner.replaceChildren(...options.owners.map(login => {
          const option = el(doc, 'option', { value: login, text: login });
          option.selected = login === first;
          return option;
        }));
        owner.value = first;
        checkAll();
        if (before !== 'loading') rows[0].input.focus();
      } else if (state === 'waiting') {
        clearTimeout(poll);
        poll = setTimeout(load, SIGN_IN_POLL_MS);
      }
    } catch (error) {
      if (stopped) return;
      state = 'failed';
      say(error.message, true);
    }
    sync();
  }

  rows.forEach(row => {
    row.input.addEventListener('input', () => check(row));
    row.tell('');
  });
  rows[0].tell('Checking your GitHub sign-in…');
  owner.addEventListener('change', checkAll);
  visibility.addEventListener('change', sync);
  node.hidden = false;
  help.hidden = true;

  return {
    node, help, load, visibility,
    /** Every name is free, or an empty repository of the same visibility. */
    usable: () => state === 'ready' && rows.every(row => row.usable()?.ok),
    waiting: () => state === 'waiting',
    ready: () => state === 'ready' || state === 'loading',
    /** What the main button says until the fields can be filled in, and does. */
    next: () => NEXT_STEP[state] || '',
    async takeNext() {
      if (state !== 'signin') return load(true);
      try {
        await postGithubCliAction('sign-in');
        await load();
      } catch (error) {
        say(error.message, true);
        changed();
      }
    },
    answer: () => ({ owner: owner.value, names: rows.map(row => row.input.value.trim()), private: isPrivate() }),
    focus() {
      const [{ input }] = rows;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    },
    stop() {
      stopped = true;
      clearTimeout(poll);
      rows.forEach(row => clearTimeout(row.timer));
    },
  };
}
