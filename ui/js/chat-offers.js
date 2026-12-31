// The buttons under a run's last reply, for what it offers (reply-offers.js):
// ticks in its numbered list, a button each, and the model for a new run.

import { esc } from './core.js';
import { isStyleLoaded, loadStyle } from './lazy-css.js';
import { CLOSE_ICON } from './toast.js';
import { offerLabel, offerLeft, offerMessage, offerShownElsewhere, replyOffers } from './reply-offers.js';

let read = { text: null, offers: [] };
// Every render asks about the same last reply, so its offers are read once.
export function offersIn(text, lexer) {
  if (read.text !== text) read = { text, offers: lexer ? replyOffers(lexer(text)) : [] };
  return read.offers;
}

// Few replies offer anything, so the buttons' styles come with the first that
// does. `repaint` runs once they are in.
export function offerStylesReady(repaint) {
  if (isStyleLoaded('/chat-offers.css')) return true;
  loadStyle('/chat-offers.css').then(repaint);
  return false;
}

// What the reader has done with one reply's offers. It starts afresh on the
// next reply: `picked` holds the ticked numbers, `setup` a chosen model,
// and `sent` is set once a new conversation has taken the answer.
export function offerState(session, replyId) {
  if (session.replyOffer?.replyId !== replyId) session.replyOffer = { replyId, picked: null, setup: null, open: false };
  return session.replyOffer;
}

// `controls` names what the done bar, Ship line and PR card already offer;
// `done` and `plan` say what has happened since, `picked` what is ticked (offerLeft).
export function shownOffers(text, { lexer, controls, done, plan, picked }) {
  return offersIn(text, lexer).filter(offer => !offerShownElsewhere(offer, controls))
    .map(offer => offerLeft(offer, { done, plan, picked })).filter(Boolean);
}

const isTaken = (offer, number) => !!offer.ticks.taken?.includes(number);

export const pickedNumbers = (offer, state) => (offer.ticks
  ? (state.picked || offer.ticks.suggested).filter(number => !isTaken(offer, number)) : []);

// What the ticks drawn in a reply depend on.
export const offerTicksKey = (offer, state) => `ticks:${pickedNumbers(offer, state)}|${offer.ticks.taken || ''}`;

export function toggleNumber(offer, state, number, on) {
  const picked = pickedNumbers(offer, state).filter(other => other !== number);
  state.picked = on ? [...picked, number] : picked;
}

// "start 1 and 3 with Opus 5.6, high effort"
export function offerReply(offer, state, setupWords = '') {
  const message = offerMessage(offer, offer.ticks ? pickedNumbers(offer, state) : undefined);
  return offer.startsWork && setupWords ? `${message.replace(/[.!\s]+$/, '')} with ${setupWords}` : message;
}

// The reply's HTML with a tick box at the start of each item its offer numbers,
// but for a plan step that has started.
export function offerTicksHtml(html, offer, state) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const list = [...template.content.children].filter(element => element.localName === 'ol')[offer.ticks.list];
  const picked = pickedNumbers(offer, state);
  [...list?.children || []].forEach((item, index) => {
    const number = offer.ticks.numbers[index];
    if (isTaken(offer, number)) return;
    const first = [...item.childNodes].find(node => node.nodeType !== Node.TEXT_NODE || node.data.trim());
    // A spaced-out list wraps each item in a paragraph.
    const line = first?.nodeName === 'P' ? first : item;
    const what = line.textContent.trim().replace(/\s+/g, ' ').slice(0, 80);
    line.insertAdjacentHTML('afterbegin', `<orc-checkbox class="chat-offer-tick" data-offer-tick="${number}" data-focus-key="offer-tick:${number}" aria-label="${esc(`${number}. ${what}`)}"${picked.includes(number) ? ' checked' : ''}></orc-checkbox>`);
  });
  return template.innerHTML;
}

// One close for the row: the buttons answer the same reply.
const closeButtonHtml = count => {
  const label = count > 1 ? 'Don’t do any of these' : 'Don’t do this';
  const attrs = `data-chat-action="offer-close" data-focus-key="offer-close" title="${label}"`;
  return count === 1
    ? `<orc-button class="chat-offer-dismiss" variant="primary" size="compact" ${attrs}>${CLOSE_ICON}<span class="sr-only">${label}</span></orc-button>`
    : `<button type="button" class="chat-close" ${attrs} aria-label="${label}">${CLOSE_ICON}</button>`;
};

// What the notice calls the offers once they are closed.
export const closedOffersTitle = (offers, state) => (offers.length > 1 ? 'Closed the suggested replies'
  : `Closed “${offerLabel(offers[0], pickedNumbers(offers[0], state))}”`);

// `pill` is the model pill's inside, as the composer draws its own.
export function offerParts(offers, state, { pill }) {
  // Several offers are a choice the reply did not make, so none leads.
  const variant = offers.length > 1 ? 'ghost' : 'primary';
  const buttons = offers.map((offer, index) => {
    const picked = pickedNumbers(offer, state);
    const label = offerLabel(offer, offer.ticks ? picked : undefined);
    const off = offer.ticks && !picked.length;
    const title = off ? 'Tick at least one first' : offer.send === offer.words ? '' : offer.send;
    return `<orc-button class="chat-offer-send" variant="${variant}" size="compact" data-chat-action="offer" data-offer="${index}" data-focus-key="offer:${index}"${title ? ` title="${esc(title)}"` : ''}${off || state.cloning ? ' disabled' : ''}>${esc(label)}</orc-button>`;
  }).join('');
  const close = closeButtonHtml(offers.length);
  const single = offers.length === 1;
  const replies = single ? `<div class="chat-offer-pair">${buttons}${close}</div>` : buttons;
  const setup = offers.some(offer => offer.startsWork);
  return [
    { key: 'buttons', html: `<div class="chat-offer-buttons" role="group" aria-label="Reply with">${replies}${setup
      ? `<button type="button" class="chat-session-settings" data-chat-action="offer-setup" data-focus-key="offer-setup" aria-expanded="${state.open}" title="Model for the new run">${pill}</button>` : ''}${single ? '' : close}</div>` },
    // Its HTML never changes, so the picker keeps its open menu and the slider
    // its drag while the buttons above are drawn again.
    ...setup && state.open ? [{ key: 'setup', html: `<div class="chat-offer-setup chat-switcher-controls" role="group" aria-label="Model for the new run">
      <orc-model-picker aria-label="Model" floating show-agent></orc-model-picker>
      <orc-effort-slider></orc-effort-slider></div>` }] : [],
  ];
}
