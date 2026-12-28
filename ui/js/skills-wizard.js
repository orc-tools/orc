// What a press on Merv does: every safe fix, then an update check, then the
// updates it found, then the questions only you can answer, one at a time.
// The screen hands in its API call and its repaint, so
// tests/test-skills-manager-ui.js can run a whole press in a bare VM.
import { undoneLine } from './skills-model.js';
import { wizardQuestion, wizardQuestions, wizardSummary } from './skills-wizard-view.js';

const API = '/api/skills-manager';

const nothingDone = () => ({ fixed: new Set(), adopted: [], linked: 0, duplicatesRemoved: 0, updated: [], errors: {}, checked: 0, answered: 0 });

export function newWizard() {
  return {
    phase: 'idle', step: '', error: '',
    // The undo token of each step, oldest first; one Undo spends them all.
    tokens: [],
    // The press before this one's, still good until this one changes something.
    earlier: [],
    done: nothingDone(),
    // The question on screen: how many came before it, its copies, and the ones passed over.
    asked: 0, detail: null, skipped: new Set(),
  };
}

export function createWizard({ state, api, takeSnapshot, render, announce, notify, focusLead }) {
  const wizard = () => state.wizard;
  const skills = () => state.snapshot?.skills || [];
  const questions = () => wizardQuestions(skills(), wizard().skipped);
  const skillUrl = (slug, action = '') => `${API}/skills/${encodeURIComponent(slug)}${action}`;

  function say(phase, step = '') {
    Object.assign(wizard(), { phase, step, error: '' });
    if (step) announce(step);
    render();
  }

  function take(data) {
    takeSnapshot(data);
    const { done, tokens } = wizard();
    if (data.undo?.token) tokens.push(data.undo.token);
    const report = data.tidyReport;
    if (!report) return;
    for (const slug of report.fixed || []) {
      done.fixed.add(slug);
      delete done.errors[slug];
    }
    done.linked += report.linked || 0;
    done.duplicatesRemoved += report.duplicatesRemoved || 0;
    done.updated.push(...(report.updated || []));
    done.adopted.push(...(report.adopted || []));
    Object.assign(done.errors, report.errors || {});
    // What he left alone is trouble only when he is not about to ask about it.
    const asking = new Set(questions().map(skill => skill.slug));
    for (const [slug, reason] of Object.entries(report.skipped || {})) {
      if (!asking.has(slug)) done.errors[slug] = reason;
    }
  }

  async function fixAll(step) {
    say('working', step);
    const res = await api(`${API}/sync-all`, { strategy: 'ask' });
    if (res.ok) take(res.data);
    return res;
  }

  async function start() {
    if (state.busyKey) return;
    // Asked again after a skip, or part way through: his one Undo still
    // covers what he has done so far.
    const { phase, skipped, tokens, earlier, done } = wizard();
    state.wizard = newWizard();
    if (phase === 'asking' || skipped.size) Object.assign(wizard(), { tokens, earlier, done: { ...done, errors: {} } });
    else wizard().earlier = tokens.length ? tokens : earlier;
    state.busyKey = 'wizard';
    let res = await fixAll('Fixing links and duplicates…');
    if (res.ok) {
      // The store knows what it can reach: a skill from a folder on this
      // computer updates with the network off.
      say('working', 'Looking for new versions…');
      const checked = await api(`${API}/check-updates`, {});
      if (checked.ok) {
        take(checked.data);
        wizard().done.checked = checked.data.checkedCount || 0;
        for (const skill of skills()) {
          if (skill.source?.checkError) wizard().done.errors[skill.slug] = skill.source.checkError;
        }
        const ready = skills().filter(s => !s.ignored && !s.tidy?.ask && s.tidy?.kinds?.includes('update')).length;
        if (ready) res = await fixAll(`Updating ${ready} ${ready === 1 ? 'skill' : 'skills'}…`);
      } else {
        // The fixes stand; only the check is missing, and he says so.
        wizard().done.errors['Update check'] = checked.data.error || 'Could not look for new versions.';
      }
    }
    state.busyKey = '';
    if (!res.ok) {
      wizard().done.errors['Skills'] = res.data.error || 'Could not finish. Try again.';
      finish();
      return;
    }
    await next();
  }

  async function next() {
    const [skill] = questions();
    if (!skill) {
      finish();
      return;
    }
    wizard().detail = null;
    say('asking');
    notify(wizardQuestion(skill).title, { asks: true });
    focusLead();
    if (skill.tidy.ask === 'copies') await readCopies(skill.slug);
  }

  async function readCopies(slug) {
    const res = await api(skillUrl(slug));
    if (wizard().phase !== 'asking' || questions()[0]?.slug !== slug) return null;
    if (res.ok) wizard().detail = res.data;
    else wizard().error = res.data.error || 'Could not read the copies.';
    render();
    return res.ok ? res.data : null;
  }

  function finish() {
    say('done');
    focusLead();
    const press = wizard();
    const { lead, text } = wizardSummary({ ...press.done, skipped: press.skipped.size });
    notify([lead, text].filter(Boolean).join(' '), { undo: press.tokens.length ? () => undo(press) : null });
  }

  // The list changed under him: a question may have been settled by hand, or
  // another may now come first, with copies of its own to read.
  async function resume() {
    if (wizard().phase !== 'asking' || state.busyKey === 'wizard') return;
    const [skill] = questions();
    if (!skill) say('done');
    else if (skill.tidy.ask === 'copies') await readCopies(skill.slug);
  }

  // It did not go through: say why, and leave the keyboard on the question.
  function stuck() {
    render();
    announce(wizard().error);
    focusLead();
  }

  async function send(slug, answer, digest) {
    const res = await api(skillUrl(slug, '/answer'), { answer, ...(digest ? { digest } : {}) });
    if (res.ok) {
      take(res.data);
      wizard().done.answered += 1;
      wizard().asked += 1;
    } else {
      wizard().error = res.data.error || 'That did not work. Try again.';
    }
    return res.ok;
  }

  async function answer(slug, choice, digest) {
    if (state.busyKey) return;
    state.busyKey = 'wizard';
    render();
    const ok = await send(slug, choice, digest);
    state.busyKey = '';
    if (ok) await next();
    else stuck();
  }

  // Every question left, answered with the choice marked Recommended.
  async function answerAll() {
    if (state.busyKey) return;
    state.busyKey = 'wizard';
    render();
    const seen = new Set();
    for (let [skill] = questions(); skill && !seen.has(skill.slug); [skill] = questions()) {
      seen.add(skill.slug);
      if (skill.tidy.ask === 'copies' && wizard().detail?.skill?.slug !== skill.slug && !await readCopies(skill.slug)) break;
      const pick = wizardQuestion(skill, wizard().detail).options.find(option => option.recommended);
      if (!pick || !await send(skill.slug, pick.answer, pick.digest)) break;
      render();
    }
    state.busyKey = '';
    if (wizard().error) stuck();
    else await next();
  }

  async function skip(slug) {
    if (state.busyKey) return;
    wizard().skipped.add(slug);
    wizard().asked += 1;
    await next();
  }

  // Newest first, so each step finds the files as it left them. One that
  // fails keeps its token and the older ones, to try again.
  async function undo(press = wizard()) {
    if (state.busyKey) return;
    state.busyKey = 'wizard';
    render();
    const tokens = press.tokens.length ? press.tokens : press.earlier;
    const kept = new Set();
    let failed = '';
    while (tokens.length && !failed) {
      const res = await api(`${API}/undo`, { token: tokens.at(-1) });
      if (res.ok) {
        takeSnapshot(res.data);
        for (const slug of res.data.undoReport?.kept || []) kept.add(slug);
      } else {
        failed = res.data.error || 'Could not undo that. Try again.';
      }
      // A token the store no longer knows will not work next time either.
      if (res.ok || res.status === 404) tokens.pop();
    }
    state.busyKey = '';
    press.error = failed;
    if (failed && wizard().phase === 'idle') state.wizard = press;
    if (!failed && press === wizard()) state.wizard = newWizard();
    render();
    if (failed) notify(failed, { tone: 'error' });
    else if (kept.size) notify(undoneLine([...kept]), { always: true });
    else announce(undoneLine());
    focusLead();
  }

  return { start, answer, answerAll, skip, resume, undo };
}
