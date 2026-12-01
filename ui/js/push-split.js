import { esc } from './core.js';
import { prPushChoices } from './run-presentation.js';

// Push to PR as a split button: the main half pushes the Settings default,
// and the arrow opens both push choices (the default ticked) and Change the
// default…, which opens Settings > Ship action. Picking the other choice
// pushes that way for that click only. Chat's done bar and the review round's
// card both draw it; the Ship bar draws the same menu in serve.py.

const TICK = '<svg class="push-choice-tick" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

// The menu's items, each a Chat action: `push` with the choice it names, then
// `push-settings`.
export function pushMenuItemsHtml(choice = globalThis.ORC_PR_PUSH_ACTION) {
  return `${prPushChoices(choice).map(item => `<button type="button" slot="menu" role="menuitemradio" aria-checked="${item.isDefault}" class="push-choice" data-chat-action="push" data-push-choice="${item.value}">${TICK}<span class="push-choice-text"><span class="push-choice-name">${esc(item.label)}</span><span class="push-choice-line">${esc(item.line)}</span></span></button>`).join('')}<button type="button" slot="menu" role="menuitem" class="push-choice push-choice-settings" data-chat-action="push-settings">Change the default…</button>`;
}

// The whole control, its main half labelled `label` and carrying `mainClass`.
export function pushSplitHtml({ label, mainClass = '', disabled = false, choice } = {}) {
  return `<orc-split-button class="push-split" size="compact" label="Push choices" menu-label="More push options"${disabled ? ' disabled' : ''}><orc-button${mainClass ? ` class="${mainClass}"` : ''} variant="primary" size="compact" data-chat-action="push"${disabled ? ' disabled' : ''}>${esc(label)}</orc-button>${pushMenuItemsHtml(choice)}</orc-split-button>`;
}
