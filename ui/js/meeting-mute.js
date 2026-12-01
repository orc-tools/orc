// The sidebar logo while Automute during meetings keeps Orc quiet: the face
// dozes under rising z's, and pointing at it, clicking it or tabbing to it
// opens a card that says until when, with Unmute until then.

import { $ } from './core.js';
import { quietNow, unmuteUntilQuietEnds } from './quiet.js';

const TIME = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' });

// TESTABLE: meeting mute card
// The card's sentence for a meeting quiet ending at `until`, or '' with none on.
export function meetingMuteText(quiet) {
  if (quiet?.reason !== 'meeting') return '';
  return `Orc makes no sound until it ends at ${TIME.format(new Date(quiet.until))}.`;
}
// END TESTABLE: meeting mute card

function render() {
  const holder = $('logo-warning');
  const button = $('logo-meeting');
  const card = $('meeting-mute');
  if (!holder || !button || !card) return;
  const text = meetingMuteText(quietNow());
  holder.toggleAttribute('data-meeting', Boolean(text));
  button.hidden = !text;
  card.hidden = !text;
  $('logo-snooze').hidden = !text;
  if (text) $('meeting-mute-until').textContent = text;
  else button.setAttribute('aria-expanded', 'false');
}

export function startMeetingMute() {
  const holder = $('logo-warning');
  const button = $('logo-meeting');
  if (!holder || !button) return;
  button.addEventListener('click', () => {
    holder.removeAttribute('data-dismissed');
    button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
  });
  $('meeting-unmute').addEventListener('click', () => {
    unmuteUntilQuietEnds();
    button.focus();
  });
  // A click elsewhere, or focus leaving the logo, puts the card away.
  document.addEventListener('pointerdown', event => {
    if (!holder.contains(event.target)) button.setAttribute('aria-expanded', 'false');
  });
  holder.addEventListener('focusout', event => {
    if (!holder.contains(event.relatedTarget)) button.setAttribute('aria-expanded', 'false');
  });
  holder.addEventListener('keydown', event => {
    if (event.key === 'Escape') button.setAttribute('aria-expanded', 'false');
  });
  document.addEventListener('orc:quiet', render);
  render();
}
