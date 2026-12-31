// A notification somebody laid out in Automations, once it has been sent: what
// its buttons do wherever it shows, which is its pop-up, the bell and the
// automation's own run history. Nothing here acts until a button is pressed,
// and what a button starts is read from what the server sent, never from here.
import { typeInPageTerminal } from './dialogs.js';
import { loadStyle } from './lazy-css.js';
import { composeWith } from './panel-navigation.js';
import { toast } from './toast.js';

export const noticeStyle = () => loadStyle('/laid-out-notice.css');

const STARTS = { run: 'Starting…', compose: 'Filling it in…', automation: 'Starting…', on: 'Turning it on…', later: 'Setting it…', left: 'Starting…' };
const DOES = { result: 'Opens the result', run: 'Starts an Orc run', compose: 'Fills in a prompt, ready for you to start', automation: 'Runs an automation', on: 'Turns an automation on for today',
  header: 'Shows a Slack header before and after, for you to set', later: 'Reminds you later', copy: 'Copies its text', left: 'Starts a run for each one' };
const TONES = ['info', 'success', 'error'];
const text = value => value === undefined || typeof value === 'string';

export const safeLink = url => /^(?:https:\/\/[^\s/]|#[^\s])/.test(url || '');

// What a button does, whatever its label says: a label can hold somebody else's words.
export const willDo = part => part.does === 'link' ? `Opens ${part.url}` : part.does === 'terminal' ? `Types this into a terminal, for you to run: ${part.command}` : DOES[part.does];

// Both live alerts and saved history carry these parts.
export const validDesign = design => Boolean(design) && TONES.includes(design.tone) && [design.rule, design.event, design.sound, design.stays].every(text)
  && Array.isArray(design.parts) && design.parts.every(part => part && ['text', 'quote', 'button'].includes(part.type)
    && [part.text, part.label, part.does, part.url, part.command].every(text) && (part.does !== 'link' || safeLink(part.url)));

export const go = url => {
  if (url.startsWith('#')) location.hash = url;
  else window.open(url, '_blank', 'noopener,noreferrer');
};

// Asks the server for what a press does, and says why when it can't.
export async function askAutomations(action, body) {
  const response = await fetch('/api/automations/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const done = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(done.error || 'Orc could not do that. Try again.');
  return done;
}

// Does what button `at` says. `wait(words)` shows what it is doing on the
// button, and clears it when called with nothing. True once it is done.
export async function pressNotice({ design, url }, at, wait = () => {}) {
  const part = design.parts[at];
  if (design.test && !['link', 'copy', 'terminal'].includes(part.does)) {
    toast(`${willDo(part)} when this is sent for real`, { tone: 'info' });
    return true;
  }
  if (part.does === 'result') go(url);
  else if (part.does === 'link') go(part.url);
  else if (part.does === 'copy') {
    const copied = await navigator.clipboard.writeText(part.text || '').then(() => true, () => false);
    toast(copied ? 'Copied' : 'Could not copy that', { tone: copied ? 'success' : 'error' });
    return copied;
  } else if (part.does === 'terminal') {
    wait('Opening…');
    const error = await typeInPageTerminal(part.command);
    wait();
    if (error) toast(error, { tone: 'error' });
    return !error;
  } else if (part.does === 'header') {
    // Its window belongs to Automations, which opens it. Nothing changes in Slack before somebody presses Set header there.
    if (document.dispatchEvent(new CustomEvent('orc:slack-header', { cancelable: true, detail: { id: design.rule, event: design.event, step: design.step, button: at } }))) {
      toast('Turn on Automations to set this header', { tone: 'error' });
      return false;
    }
  } else {
    wait(STARTS[part.does]);
    try {
      const { said, url: made, again, compose } = await askAutomations('press', { id: design.rule, event: design.event, step: design.step, button: at });
      // Pressed before, here or in another window: it opens what that press started.
      if (compose) composeWith(compose);
      else if (again && made) go(made);
      else toast(said, { tone: 'success', actions: made ? [{ label: 'Open', onClick: () => go(made) }] : [] });
    } catch (error) {
      toast(error.message, { tone: 'error' });
      return false;
    } finally { wait(); }
  }
  return true;
}
