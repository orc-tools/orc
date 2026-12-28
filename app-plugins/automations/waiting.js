// What automations have ready to send, kept in this window's bell. The server
// says when one starts or stops waiting, so a post answered in one window goes
// from every other.
import { isOtherComputerWindow } from '/js/core.js';
import { onLiveEvent } from '/js/live-events.js';
import { notificationInbox } from '/js/workspace-notifications.js';

export function followWaiting(signal, changed) {
  let asked = 0;
  async function read() {
    const turn = ++asked;
    try {
      const response = await fetch('/api/automations/waiting', {signal, cache: 'no-store'});
      const {waiting} = await response.json();
      // A slower, older answer would bring back a post that has gone.
      if (turn === asked && Array.isArray(waiting)) notificationInbox.setWaiting(waiting);
    } catch { /* The next event asks again. */ }
  }
  if (isOtherComputerWindow()) return;
  const stop = [onLiveEvent('automation-waiting', () => { read(); changed(); }),
    // What was sent while the stream was down is gone, so ask once it is back.
    onLiveEvent('state', ({reopened}) => { if (reopened) read(); })];
  signal.addEventListener('abort', () => {
    asked++;
    stop.forEach(off => off());
    notificationInbox.setWaiting([]);
  });
  read();
}
