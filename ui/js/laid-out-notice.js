// A notification somebody laid out in Automations, once it has been sent: what
// its buttons do wherever it shows, which is its pop-up, the bell and the
// automation's own run history. Nothing here acts until a button is pressed,
// and what a button starts is read from what the server sent, never from here.
import { loadStyle } from './lazy-css.js';
import { toast } from './toast.js';

export const noticeStyle = () => loadStyle('/laid-out-notice.css');

const STARTS = { run: 'Starting…', automation: 'Starting…', later: 'Setting it…' };
const DOES = { result: 'Opens the result', run: 'Starts an Orc run', automation: 'Runs an automation', later: 'Reminds you later', copy: 'Copies its text' };
const TONES = ['info', 'success', 'error'];
const text = value => value === undefined || typeof value === 'string';

export const safeLink = url => /^(?:https:\/\/[^\s/]|#[^\s])/.test(url || '');

// What a button does, whatever its label says: a label can hold somebody else's words.
export const willDo = part => part.does === 'link' ? `Opens ${part.url}` : DOES[part.does];

// It comes back from this tab's storage as well as from the server.
export const validDesign = design => Boolean(design) && TONES.includes(design.tone) && [design.rule, design.event, design.sound, design.stays].every(text)
  && Array.isArray(design.parts) && design.parts.every(part => part && ['text', 'quote', 'button'].includes(part.type)
    && [part.text, part.label, part.does, part.url].every(text) && (part.does !== 'link' || safeLink(part.url)));

const go = url => {
  if (url.startsWith('#')) location.hash = url;
  else window.open(url, '_blank', 'noopener,noreferrer');
};

async function start(design, at) {
  const response = await fetch('/api/automations/press', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: design.rule, event: design.event, step: design.step, button: at }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Orc could not do that. Try again.');
  return body;
}

// Does what button `at` says. `wait(words)` shows what it is doing on the
// button, and clears it when called with nothing. True once it is done.
export async function pressNotice({ design, url }, at, wait = () => {}) {
  const part = design.parts[at];
  if (design.test && !['link', 'copy'].includes(part.does)) {
    toast(`${willDo(part)} when this is sent for real`, { tone: 'info' });
    return true;
  }
  if (part.does === 'result') go(url);
  else if (part.does === 'link') go(part.url);
  else if (part.does === 'copy') {
    const copied = await navigator.clipboard.writeText(part.text || '').then(() => true, () => false);
    toast(copied ? 'Copied' : 'Could not copy that', { tone: copied ? 'success' : 'error' });
    return copied;
  } else {
    wait(STARTS[part.does]);
    try {
      const { said, url: made, again } = await start(design, at);
      // Pressed before, here or in another window: it opens what that press started.
      if (again && made) go(made);
      else toast(said, { tone: 'success', actions: made ? [{ label: 'Open', onClick: () => go(made) }] : [] });
    } catch (error) {
      toast(error.message, { tone: 'error' });
      return false;
    } finally { wait(); }
  }
  return true;
}
