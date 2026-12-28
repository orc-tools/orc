import { esc, runState, showToast, stateText } from './core.js';
import { canCancelRun, hasOpenPullRequest, isMerged, isMergeQueued } from './run-presentation.js';
import { evalsParentOf } from './evals-family.js';

export const EVALS_REPORT = 'evals-report.md';

export const publishedLocalEval = meta => meta?.route === 'evals' && meta.outcome === 'evals' && meta.remote !== true;

export function siteRunLinks(parent, list, className) {
  const sites = list.filter(run => run.meta?.parentRunId === parent && run.meta.evalSite && !run.meta.remote);
  return sites.map(({ id, meta }, index) => {
    const label = sites.length === 1 ? 'Open site run' : `${meta.evalSite.format === 'html' ? 'HTML file' : 'Web project'} · ${sites.length - index}`;
    return `<a class="${className}" href="#${encodeURIComponent(id)}" title="${esc(meta.title || label)}">${label}</a>`;
  }).join('');
}

export async function makeEvalsSite(runId, opener) {
  try {
    const { openEvalsSite } = await import('./evals-site.js');
    await openEvalsSite(runId, opener);
  } catch {
    showToast('Could not open the site preview. Try again.');
  }
}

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
    <div class="nc-evals-synthesis" hidden>
      <div class="nc-evals-combine">
        <orc-switch label="Combine best ideas" description="Adds one build and tests it against the originals."></orc-switch>
        <p class="nc-evals-hint">Adds one build and tests it against the originals.</p>
      </div>
      <div class="nc-evals-builder" role="group" aria-label="Combined candidate" hidden>
        <orc-model-picker floating></orc-model-picker>
        <orc-effort-slider hidden></orc-effort-slider>
        <orc-button variant="ghost" size="compact" hidden>Use best model</orc-button>
      </div>
    </div>
  </section>`;

export const EVALS_TICK_ICON = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.5 6.4 11.7 12.8 4.8"/></svg>';
export const EVALS_CROSS_ICON = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8"/></svg>';

// The judge's mean on its known dimensions, as the report's Score is, or null.
function judgedScore(verdict, index) {
  const scores = (verdict?.candidates || []).find(entry => entry.index === index)?.scores || {};
  const known = Object.values(scores).map(entry => entry?.score).filter(score => typeof score === 'number');
  return known.length ? Math.round(known.reduce((sum, score) => sum + score, 0) / known.length * 10) / 10 : null;
}

export function evalsPickOffer(runId, runList) {
  return candidateOffer(evalsParentOf(runId, runList), runList, { runId });
}

// The report keeps the user's pick, even when the judge preferred another
// candidate. Shipping from a candidate's own Ship leaves no pick on the parent.
export function evalsCancelOffer(parent, runList, confirmedId) {
  return candidateOffer(parent, runList, { confirmedId });
}

function deliveryNote(meta) {
  if (isMerged(meta)) return 'Merged.';
  if (isMergeQueued(meta)) return 'Its merge is queued.';
  if (hasOpenPullRequest(meta)) return 'Its PR is open.';
  return '';
}

function candidateOffer(parent, runList, { runId, confirmedId }) {
  if (parent?.meta?.route !== 'evals' || parent.meta.remote) return null;
  const { verdict, children = [], pick } = parent.meta.evals || {};
  const candidates = children.flatMap(child => {
    const run = runList.find(entry => entry.id === child.childRunId);
    return run ? [{ id: run.id, label: child.label || run.meta?.title || run.id, meta: run.meta || {}, files: run.files || [],
      score: judgedScore(verdict, child.index) }] : [];
  });
  const strip = ({ id, label, score, meta, files }) => {
    const state = runState(meta, files);
    return { id, label, score, state: { key: state.key, text: stateText(state) } };
  };
  // A newly queued candidate earlier in the list cannot replace the one
  // already shown in the confirmation.
  const keep = runId || pick?.childRunId || confirmedId;
  const winner = keep ? candidates.find(candidate => candidate.id === keep)
    : candidates.find(candidate => deliveryNote(candidate.meta));
  if (!winner || winner.meta.status === 'cancelled') return null;
  if (confirmedId && !pick?.childRunId && !deliveryNote(winner.meta)) return null;
  const others = candidates.filter(({ id, meta }) => id !== winner.id && id !== pick?.childRunId
    && canCancelRun(meta) && !isMergeQueued(meta) && !['merging', 'merging-to-parent'].includes(meta.status));
  if (!others.length) return null;
  return { evalsParentId: parent.id, winner: strip(winner), others: others.map(strip), delivery: deliveryNote(winner.meta),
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
  return evalsPickPlanHtml(offer, { did: offer.delivery || 'Picked.', then: one => `${one ? 'This candidate is' : 'These candidates are'} still open:` });
}

// What Pick as winner does, said before it does it. `shipAction` is the
// project's, as the candidate's Ship bar shows it.
export function evalsPickWinnerHtml(offer, shipAction) {
  const push = shipAction === 'merge-and-push' || shipAction === 'yeet';
  const did = shipAction === 'pr' ? 'Orc opens its pull request, as its Ship bar would.'
    : `Orc merges it to main${push ? ' and pushes it' : ''}, as its Ship bar would.`;
  return evalsPickPlanHtml(offer, { did, then: one => `Then it cancels ${one ? 'the candidate' : 'the candidates'} still open:` });
}
