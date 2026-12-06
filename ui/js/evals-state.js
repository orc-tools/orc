import { esc, runState, stateText } from './core.js';
import { evalsParentOf } from './evals-family.js';

export const EVALS_REPORT = 'evals-report.md';

export const evalsPanelHtml = `
  <section id="nc-evals-panel" class="nc-evals" aria-labelledby="nc-evals-title" hidden>
    <header class="nc-evals-head">
      <h3 id="nc-evals-title">Evals</h3>
      <p class="nc-evals-hint">Each row runs the prompt in its own worktree. The judge compares them once all have finished.</p>
      <orc-menu class="nc-evals-lineups" label="Lineups" size="compact"><span slot="trigger">Lineups</span><div class="nc-evals-lineup-items"></div></orc-menu>
      <span class="nc-evals-count" role="status"></span>
    </header>
    <p class="nc-evals-lineup-note" hidden></p>
    <ol class="nc-evals-rows" aria-label="Candidates"></ol>
    <button type="button" class="nc-evals-add"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2 6h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>Add candidate</button>
  </section>`;

export const EVALS_TICK_ICON = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.5 6.4 11.7 12.8 4.8"/></svg>';
export const EVALS_CROSS_ICON = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8"/></svg>';

const FINISHED = ['complete', 'merged', 'merged-to-parent', 'cancelled'];

// The judge's mean on its known dimensions, as the report's Score is, or null.
function judgedScore(verdict, index) {
  const scores = (verdict?.candidates || []).find(entry => entry.index === index)?.scores || {};
  const known = Object.values(scores).map(entry => entry?.score).filter(score => typeof score === 'number');
  return known.length ? Math.round(known.reduce((sum, score) => sum + score, 0) / known.length * 10) / 10 : null;
}

// Merging one candidate picks it. Null unless `runId` is a candidate of an
// eval here with other candidates still open. Each candidate carries the
// judge's score, when there is one, and where it is now, for the dialog.
export function evalsPickOffer(runId, runList) {
  const parent = evalsParentOf(runId, runList);
  if (!parent) return null;
  const verdict = parent.meta.evals.verdict;
  const candidates = parent.meta.evals.children.flatMap(child => {
    const run = runList.find(entry => entry.id === child.childRunId);
    return run ? [{ id: run.id, label: child.label || run.meta?.title || run.id, meta: run.meta || {}, files: run.files || [],
      score: judgedScore(verdict, child.index) }] : [];
  });
  const strip = ({ id, label, score, meta, files }) => {
    const state = runState(meta, files);
    return { id, label, score, state: { key: state.key, text: stateText(state) } };
  };
  const winner = candidates.find(candidate => candidate.id === runId);
  const others = candidates.filter(candidate => candidate.id !== runId
    && !FINISHED.includes(candidate.meta.status) && candidate.meta.remote !== true);
  if (!winner || !others.length) return null;
  return { winner: strip(winner), others: others.map(strip),
    reason: `${winner.label} was picked instead (${winner.id})`.slice(0, 500) };
}

function pickScoreHtml(score) {
  if (typeof score !== 'number') return '';
  return `<span class="evals-score-cell evals-pick-score" aria-label="${esc(`Scored ${score} of 5`)}"><span class="evals-bar" aria-hidden="true">`
    + `<i style="width:${Math.max(0, Math.min(100, score * 20))}%"></i></span><b>${esc(String(score))}</b></span>`;
}

function evalsPickPlanHtml(offer, { did, then }) {
  const others = offer.others || [];
  const one = others.length === 1;
  const ship = `<div class="evals-pick-row is-ship"><span class="evals-pick-icon">${EVALS_TICK_ICON}</span>`
    + `<span class="evals-pick-what"><strong>${esc(offer.winner.label)}</strong><span class="evals-pick-note">${did}</span></span>`
    + `${pickScoreHtml(offer.winner.score)}</div>`;
  if (!others.length) return ship;
  const rows = others.map(other => `<li class="evals-pick-row is-cancel"><span class="evals-pick-icon">${EVALS_CROSS_ICON}</span>`
    + `<span class="evals-pick-what"><a href="#${encodeURIComponent(other.id)}">${esc(other.label)}</a>`
    + `${other.state?.text ? `<span class="evals-pick-note"><span class="state-${esc(other.state.key)}">${esc(other.state.text)}</span></span>` : ''}</span>`
    + `${pickScoreHtml(other.score)}</li>`).join('');
  return `${ship}<p class="evals-pick-then">${then(one)}</p><ul class="evals-pick-others">${rows}</ul>`
    + `<p class="settings-hint">Cancelling records the reason "${esc(offer.reason)}" on ${one ? 'it' : 'each'}.</p>`;
}

export function evalsPickOfferHtml(offer) {
  return evalsPickPlanHtml(offer, { did: 'You merged it.', then: one => `${one ? 'This candidate is' : 'These candidates are'} still open:` });
}

// What Pick as winner does, said before it does it. `shipAction` is the
// project's, as the candidate's Ship bar shows it.
export function evalsPickWinnerHtml(offer, shipAction) {
  const push = shipAction === 'merge-and-push' || shipAction === 'yeet';
  const did = shipAction === 'pr' ? 'Orc opens its pull request, as its Ship bar would.'
    : `Orc merges it to main${push ? ' and pushes it' : ''}, as its Ship bar would.`;
  return evalsPickPlanHtml(offer, { did, then: one => `Then it cancels ${one ? 'the candidate' : 'the candidates'} still open:` });
}
