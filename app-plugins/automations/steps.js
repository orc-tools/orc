// Adding a step: the button under the stack and the + between two steps, and the
// list of steps that either one opens where the new step will go.
import { COLLECTS, NAMES } from './output.js';
import { POSTS, actions, e, fold, icon, watchActions } from './rules.js';

const GROUPS = {Collect: COLLECTS, Make: ['prompt', 'script'], Send: ['remind', 'banner', 'note', 'page', 'board', 'proposal', 'run', 'webhook'], Post: [...POSTS]};
// What a group needs saying about it, once, instead of on every step.
const ABOUT = {Post: 'waits for your press'};
const OFTEN = ['linear', 'prompt', 'remind', 'slack'];
export const MOST_BLOCKS = 8;

const may = (rule, type) => type === 'webhook' ? rule.trigger.type === 'lifecycle' && !rule.id && rule.actions[0]?.type !== 'webhook'
  : rule.trigger.type === 'watch' ? watchActions.includes(type) : rule.trigger.type !== 'lifecycle' || type !== 'run';
const says = type => actions[type] || 'Send a webhook';
const kinds = types => `<div class="kinds">${types.map(type => `<button type="button" data-new="${type}" title="${e(says(type))}. Press to add it, or drag it into place."><span class="cell">${
  icon(type === 'proposal' ? 'page' : type)}</span>${NAMES[type]}</button>`).join('')}</div>`;

// The steps that fit what is typed. With nothing typed, the ones used most and the four groups, one of them open at a time.
export function stepList(rule, {group, search}) {
  const asked = search.toLowerCase().split(/\s+/).filter(Boolean), allowed = types => types.filter(type => may(rule, type));
  if (asked.length) {
    const found = allowed(Object.values(GROUPS).flat()).filter(type => asked.every(word => `${NAMES[type]} ${says(type)}`.toLowerCase().includes(word)));
    return found.length ? kinds(found) : `<p class="none">No step fits “${e(search.trim())}”.</p>`;
  }
  return `<h3>Often used</h3>${kinds(allowed(OFTEN))}${Object.entries(GROUPS).map(([name, types]) => {
    const rows = allowed(types), open = group === name;
    return rows.length ? `<section><button type="button" class="group" data-group="${name}" aria-expanded="${open}"><strong>${name}</strong><small>${
      [rows.length, ABOUT[name]].filter(Boolean).join(' · ')}</small>${fold}</button>${open ? kinds(rows) : ''}</section>` : '';
  }).join('')}`;
}

function shelf(rule, adding) {
  const label = `Search ${Object.values(GROUPS).flat().filter(type => may(rule, type)).length} steps`;
  return `<div class="shelf" role="group" aria-label="Steps to add"><div class="search">${icon('search')}<input type="search" data-search aria-label="${label}" placeholder="${label}" value="${e(adding.search)}"></div>
    <div data-steps>${stepList(rule, adding)}</div></div>`;
}

const isFull = rule => rule.actions.length >= MOST_BLOCKS;

// The + in the gap above the step at `index`, and the list once it is pressed.
export const addAbove = (rule, {adding}, index, after) => isFull(rule) ? '' : `<div class="add-here"><button type="button" data-add="${index}" aria-expanded="${
  adding?.at === index}" aria-label="Add a step after ${e(after)}" title="Add a step here">${icon('plus')}</button></div>`;
export const listAbove = (rule, {adding}, index) => adding?.at === index ? `<li class="adding">${shelf(rule, adding)}</li>` : '';

export const addLast = (rule, {adding}) => `<li class="adding">${isFull(rule) ? '<small>An automation holds up to eight steps.</small>'
  : `<button type="button" class="add-step" data-add="-1" aria-expanded="${adding?.at === -1}">${icon('plus')}Add a step</button>${adding?.at === -1 ? shelf(rule, adding) : ''}`}</li>`;
