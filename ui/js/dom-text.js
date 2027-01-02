export const esc = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function announce(msg) {
  const el = document.getElementById('announcer');
  el.textContent = '';
  requestAnimationFrame(() => { el.textContent = msg; });
}

// What a browser calls a request nobody answered. It names nothing to act on.
const NO_ANSWER = /^(?:Load failed|Failed to fetch(?! dynamically)|NetworkError)\b/;
/** A failure's message, with the browser's own words for no answer put in Orc's. */
export function failureText(message) {
  return NO_ANSWER.test(message) ? 'Orc is not answering. Try again in a moment.' : message;
}
