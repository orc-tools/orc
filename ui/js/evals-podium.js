// Shared by the run report and the Evals overview. Each report supplies its own places.
import { esc } from './dom-text.js';
import { modelAgent, modelGlyph, modelIconHtml } from './agent-marks.js';

export const ORDINALS = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
export const modelMarkHtml = item => `<span class="ev-mark">${modelIconHtml(modelGlyph(item.model), item.agent || modelAgent(item.model))}</span>`;

// Each candidate's model alone where no other candidate has it, else its whole label.
export function shortNames(candidates) {
  const model = item => item.label.split(' · ')[0];
  const seen = candidates.map(model);
  return item => (seen.filter(name => name === model(item)).length > 1 ? item.label : model(item));
}

const gleam = `<svg class="ev-gleam" viewBox="0 0 180 96" fill="currentColor" aria-hidden="true">
  <path d="M28 32q1 9 8 10-7 1-8 10-1-9-8-10 7-1 8-10M146 49q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8M58 3q.6 6 5 7-4.4 1-5 7-.6-6-5-7 4.4-1 5-7"/>
  <path d="m37 16 4 5m94 7 5-6M15 68l7-2m138-30 5-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  <g opacity=".6"><circle cx="10" cy="37" r="1.5"/><circle cx="45" cy="58" r="1.5"/><circle cx="156" cy="73" r="1.5"/><circle cx="126" cy="4" r="1.5"/></g></svg>`;

export function evalsPodiumHtml(candidates, winner, all = candidates) {
  if (!winner) return '';
  const short = shortNames(all);
  // A filter must never promote someone. Keep tied places on equal steps.
  const stands = candidates.filter(item => [1, 2, 3].includes(item.place));
  const list = stands.map(item => `<li class="ev-stand is-${item.place}">
      <div class="ev-platform"><div class="ev-player">${item === winner ? gleam : ''}${modelMarkHtml(item)}</div>
      <div class="ev-step"><b>${item.place}<span class="sr-only">${ORDINALS[item.place].slice(1)}</span></b></div></div>
      <span class="ev-team">${esc(short(item))}</span>
    </li>`).join('');
  return list ? `<ol class="ev-stands" role="list" aria-label="Podium" data-count="${stands.length}">${list}</ol>` : '';
}
