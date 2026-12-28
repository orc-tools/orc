// Merv, the skills wizard, as words and HTML text: what he offers, the
// questions only you can answer, and what he did. No DOM, so
// tests/test-skills-manager-ui.js can run it in a bare VM beside
// skills-model.js.
import { esc } from './core.js';
import { andList, divergedCopies, listSections, listWords, plural, uniqueLines } from './skills-model.js';
import { skillHash } from './skills-list.js';

const POSES = { idle: 'idle', working: 'casting', asking: 'asking', done: 'done' };
export const MERV_POSES = Object.values(POSES);
export const mervSrc = pose => `/assets/persona/merv/${pose}.webp`;

// Skills waiting on an answer, in the list's order, less the ones you
// skipped this time round.
export function wizardQuestions(skills, skipped = new Set()) {
  return listSections(skills).tidy.filter(skill => skill.tidy.ask && !skipped.has(skill.slug));
}

// Before a press: how much needs tidying, and what one press does about it.
export function wizardOffer(summary = {}, { allowNetwork = true, total = 0 } = {}) {
  const count = Number(summary.tidy) || 0;
  const asks = Number(summary.questions) || 0;
  if (!count) {
    return {
      lead: `Merv here! ${total ? 'Your skills are all tidy.' : 'You have no skills of your own yet.'}`,
      text: total && allowNetwork ? 'I can look for new versions and update them for you.' : '',
      button: total && allowNetwork ? 'Check for updates' : '',
    };
  }
  const kinds = summary.tidyKinds || {};
  const dupes = Number(summary.duplicates) || 0;
  const parts = [];
  if (kinds.link) parts.push('link what is missing');
  if (dupes) parts.push(`remove ${dupes} ${plural(dupes, 'duplicate')}`);
  if (allowNetwork) parts.push('bring everything up to date');
  if (asks) parts.push(`ask you about ${asks} ${plural(asks, 'skill')}`);
  return {
    lead: `Merv here! ${count} ${plural(count, 'skill needs', 'skills need')} tidying.`,
    text: parts.length ? `One press and I ${andList(parts)}.` : '',
    button: 'Fix my skills',
  };
}

// One question, as a title and the answers under it. Every answer is one
// press; the recommended one loses nothing you wrote.
export function wizardQuestion(skill, detail = null, { ago = () => '' } = {}) {
  const name = skill.name || skill.slug;
  const news = skill.source?.remoteSummary ? `What changed: ${skill.source.remoteSummary}` : 'The latest from where you got it.';
  if (skill.tidy.ask === 'edits') {
    return {
      title: `You changed ${name}, and there is a new version.`,
      text: 'Which one do you want?',
      options: [
        { answer: 'keep', label: 'Keep mine', note: 'I ask again when the next version is out.', recommended: true },
        { answer: 'update', label: 'Take the new version', note: news },
      ],
    };
  }
  const variants = detail?.variants || [];
  const unique = uniqueLines(variants.map(v => v.preview || ''));
  const cards = divergedCopies(variants).cards;
  const options = variants.map((variant, index) => {
    const { where, tags } = cards[index];
    const own = unique[index].filter(Boolean).length;
    const holders = listWords(tags, 'place', 'places');
    const edited = variant.mtime ? ago(new Date(variant.mtime * 1000)) : '';
    return {
      answer: 'copy',
      digest: variant.digest,
      label: where === 'Global' ? `The global copy, in ${holders}` : `The copy in ${holders}`,
      note: [edited && `Edited ${edited}`, own && `${own} ${plural(own, 'line')} only here`].filter(Boolean).join(' · '),
      recommended: Boolean(variant.newest),
    };
  }).sort((a, b) => Number(b.recommended) - Number(a.recommended));
  if (options.length && skill.tidy.kinds?.includes('update')) {
    options.push({ answer: 'update', label: 'Neither, take the new version', note: news });
  }
  return {
    title: `${name} has ${variants.length > 2 ? `${variants.length} different copies` : 'two different copies'}.`,
    text: 'Which one should I use everywhere?',
    options,
  };
}

// What he did, from every step's report added together.
export function wizardSummary(done) {
  const parts = [];
  if (done.linked) parts.push(`added ${done.linked} missing ${plural(done.linked, 'link')}`);
  if (done.duplicatesRemoved) parts.push(`removed ${done.duplicatesRemoved} ${plural(done.duplicatesRemoved, 'duplicate')}`);
  if (done.updated.length) parts.push(`updated ${listWords(done.updated, 'skill', 'skills')}`);
  if (done.adopted.length) parts.push(`started keeping ${listWords(done.adopted, 'skill', 'skills')} up to date`);
  if (done.answered) parts.push(`settled ${done.answered} with you`);
  if (!parts.length && done.fixed.size) parts.push(`tidied ${done.fixed.size} ${plural(done.fixed.size, 'skill')}`);
  const words = andList(parts);
  const trouble = Object.entries(done.errors).map(([slug, reason]) => ({ slug, reason }));
  const checked = done.checked ? `Checked ${done.checked} ${plural(done.checked, 'skill')} for new versions.` : '';
  return {
    lead: trouble.length ? (words ? 'Done, apart from these.' : 'That did not work.')
      : done.skipped ? 'Done, apart from what you skipped.' : words ? 'All done!' : 'Nothing to fix.',
    text: [words && `I ${words}.`, checked].filter(Boolean).join(' '),
    trouble,
  };
}

const button = (act, label, { primary = false, id = '', disabled = false } = {}) =>
  `<button type="button" class="settings-btn-inline${primary ? ' skills-primary' : ''}"${id ? ` id="${id}"` : ''} data-act="${act}" ${disabled ? 'disabled' : ''}>${esc(label)}</button>`;

function sayHtml({ lead, text = '', error = '', extra = '', acts = '' }) {
  return `<div class="skills-wizard-say">
      <p class="skills-wizard-lead" id="skills-wizard-lead" tabindex="-1"${error ? ' aria-describedby="skills-wizard-error"' : ''}>${esc(lead)}</p>
      ${text ? `<p class="skills-wizard-text">${esc(text)}</p>` : ''}
      ${error ? `<p class="skills-status is-error" id="skills-wizard-error">${esc(error)}</p>` : ''}
      ${extra}
    </div>
    ${acts ? `<div class="skills-wizard-acts">${acts}</div>` : ''}`;
}

function askingHtml({ wizard, questions, busy, ago }) {
  const [skill] = questions;
  const loading = skill.tidy.ask === 'copies' && wizard.detail?.skill?.slug !== skill.slug;
  const question = wizardQuestion(skill, loading ? null : wizard.detail, { ago });
  const asked = wizard.asked + 1;
  const total = wizard.asked + questions.length;
  const options = question.options.map(option => `<button type="button" class="skills-answer" data-act="wizard-answer" data-slug="${esc(skill.slug)}" data-answer="${option.answer}"${option.digest ? ` data-digest="${esc(option.digest)}"` : ''} ${busy ? 'disabled' : ''}>
      <span class="skills-answer-label">${esc(option.label)}${option.recommended ? '<span class="skills-tag">Recommended</span>' : ''}</span>
      ${option.note ? `<span class="skills-answer-note">${esc(option.note)}</span>` : ''}
    </button>`).join('');
  const note = wizard.error ? '' : '<p class="skills-wizard-text" role="status">Reading the copies…</p>';
  return `${sayHtml({ lead: question.title, text: question.text, error: wizard.error })}
    ${loading ? note : `<div class="skills-answers" role="group" aria-labelledby="skills-wizard-lead">${options}</div>`}
    <div class="skills-wizard-acts is-foot">
      ${questions.length > 1 ? button('wizard-answer-all', `Use the recommended for all ${questions.length}`, { disabled: busy }) : ''}
      ${skill.tidy.ask === 'copies' ? `<a class="skills-link-btn" href="${skillHash(skill.slug)}">Compare them</a>` : ''}
      <button type="button" class="skills-link-btn" data-act="wizard-skip" data-slug="${esc(skill.slug)}" ${busy ? 'disabled' : ''}>Skip</button>
      ${total > 1 ? `<span class="skills-wizard-count">${asked} of ${total}</span>` : ''}
    </div>`;
}

// The card at the top of the Skills tab: Merv, and what he has to say. A
// press on him is a press on his button, which is the one the keyboard and a
// screen reader get.
export function wizardHtml({ snapshot, wizard, manage, busyKey = '', ago } = {}) {
  if (!snapshot) return '';
  const questions = wizardQuestions(snapshot.skills, wizard.skipped);
  const phase = wizard.phase === 'asking' && !questions.length ? 'done' : wizard.phase;
  const allowNetwork = snapshot.allowNetwork !== false;
  const total = (snapshot.skills || []).filter(skill => skill.kind !== 'orc-plugin').length;
  const offer = wizardOffer(snapshot.summary, { allowNetwork, total });
  let say = '';
  let act = '';
  if (!manage) {
    // The note under the title says where to fix them.
    say = sayHtml({ lead: offer.lead });
  } else if (phase === 'working') {
    say = sayHtml({ lead: wizard.step, acts: button('wizard-start', 'Working…', { primary: true, id: 'skills-wizard-btn', disabled: true }) });
  } else if (phase === 'asking') {
    say = askingHtml({ wizard, questions, busy: Boolean(busyKey), ago });
  } else if (phase === 'done') {
    const { lead, text, trouble } = wizard.error
      ? { lead: 'I could not put it all back.', text: '', trouble: [] }
      : wizardSummary({ ...wizard.done, skipped: wizard.skipped.size });
    const undo = wizard.tokens.length ? 'Undo' : wizard.earlier.length ? 'Undo the last fixes' : '';
    const named = new Set(snapshot.skills.map(skill => skill.slug));
    const row = ({ slug, reason }) => `<li>${named.has(slug) ? `<a href="${skillHash(slug)}">${esc(slug)}</a>` : esc(slug)}: ${esc(reason)}</li>`;
    const extra = trouble.length ? `<ul class="skills-wizard-trouble">${trouble.map(row).join('')}</ul>` : '';
    act = 'wizard-start';
    say = sayHtml({ lead, text, error: wizard.error, extra, acts: `${undo ? button('wizard-undo', undo, { disabled: Boolean(busyKey) }) : ''}${button('wizard-start', wizard.skipped.size ? 'Ask me again' : 'Check again', { id: 'skills-wizard-btn', disabled: Boolean(busyKey) })}` });
  } else {
    act = offer.button ? 'wizard-start' : '';
    say = sayHtml({ lead: offer.lead, text: offer.text, acts: offer.button ? button('wizard-start', offer.button, { primary: Boolean(snapshot.summary?.tidy), id: 'skills-wizard-btn', disabled: Boolean(busyKey) }) : '' });
  }
  const needsYou = phase === 'asking' || (phase === 'idle' && Number(snapshot.summary?.tidy) > 0);
  const pose = phase === 'done' && wizard.error ? POSES.asking : POSES[phase];
  const merv = `<img src="${mervSrc(pose)}" alt="" width="124" height="124" draggable="false">${phase === 'working' ? '<i></i><i></i><i></i>' : ''}`;
  return `<section class="skills-wizard is-${phase}${needsYou ? ' needs-you' : ''}" aria-label="Merv, the skills wizard">
    ${act ? `<button type="button" class="skills-merv" data-act="${act}" tabindex="-1" aria-hidden="true" title="Merv, the skills wizard" ${busyKey ? 'disabled' : ''}>${merv}</button>` : `<span class="skills-merv" aria-hidden="true">${merv}</span>`}
    <div class="skills-wizard-bubble">${say}</div>
  </section>`;
}
