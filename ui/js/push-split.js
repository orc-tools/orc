import { esc } from './core.js';
import { prPushChoices } from './run-presentation.js';

// Push to PR as a split button: the main half pushes, and the arrow opens
// every push choice (the one the main half sends ticked) and Change the
// default…, which opens Settings > Ship action. Picking a choice only selects
// it: the main half takes its name and sends it on the next press, the way
// the agent screen's Plan button works. The pick holds for that run until its
// push goes out (or Orc reloads) and never changes Settings. Chat's done bar
// and the review round's card both draw it; the Ship bar draws the same menu
// in serve.py.

const TICK = '<svg class="push-choice-tick" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

// Each run's picked push choice, by run id.
const picks = new Map();

// The choice `runId`'s main half sends: its pick, else undefined, which every
// reader resolves to the Settings default.
export const pushPick = runId => picks.get(runId);
export function setPushPick(runId, choice) {
  if (choice) picks.set(runId, choice);
  else picks.delete(runId);
}

// One ticked choice in a split button's menu, with its name and a line on
// what it does: a Chat action that carries the choice in `dataKey`. Push to
// PR's menu and Address feedback's (chat-pr-card.js) both draw them.
export function choiceItemHtml({ action, dataKey, value, label, line, checked, disabled }) {
  return `<button type="button" slot="menu" role="menuitemradio" aria-checked="${!!checked}"${disabled ? ' aria-disabled="true"' : ''} class="push-choice" data-chat-action="${esc(action)}" data-${esc(dataKey)}="${esc(value)}">${TICK}<span class="push-choice-text"><span class="push-choice-name">${esc(label)}</span><span class="push-choice-line">${esc(line)}</span></span></button>`;
}

// The menu's items, each a Chat action: `push-pick` with the choice it names,
// then `push-settings`.
export function pushMenuItemsHtml(choice = globalThis.ORC_PR_PUSH_ACTION) {
  return `${prPushChoices(choice).map(item => choiceItemHtml({ action: 'push-pick', dataKey: 'push-choice', value: item.value, label: item.label, line: item.line, checked: item.isDefault })).join('')}<button type="button" slot="menu" role="menuitem" class="push-choice push-choice-settings" data-chat-action="push-settings">Change the default…</button>`;
}

// The whole control, its main half labelled `label`, carrying `mainClass`,
// and sending `choice` when one was picked.
export function pushSplitHtml({ label, mainClass = '', disabled = false, choice } = {}) {
  return `<orc-split-button class="push-split" size="compact" label="Push choices" menu-label="More push options"${disabled ? ' disabled' : ''}><orc-button${mainClass ? ` class="${mainClass}"` : ''} variant="primary" size="compact" data-chat-action="push"${choice ? ` data-push-choice="${esc(choice)}"` : ''}${disabled ? ' disabled' : ''}>${esc(label)}</orc-button>${pushMenuItemsHtml(choice)}</orc-split-button>`;
}
