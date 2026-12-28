// What ⌘Z takes back and ⇧⌘Z does again, in one order for the whole window:
// a settle, a rename or a group edit in the run list, what is closed or hidden
// in Chat, a removed note or comment, and the notes board. Each place records
// its own steps here, and they end with a reload.
import { SHORTCUT_IS_MAC } from './shortcuts.js';
import { showToast, toast } from './toast.js';

const KEPT = 50;
export const UNDO_KEY_LABEL = SHORTCUT_IS_MAC ? '⌘Z' : 'Ctrl+Z';
export const REDO_KEY_LABEL = SHORTCUT_IS_MAC ? '⇧⌘Z' : 'Ctrl+Shift+Z';

// Oldest first: `done` is what ⌘Z takes back, `undone` what ⇧⌘Z does again.
let done = [];
let undone = [];
let typedCount = 0;
let recorded = 0;
// Steps run one at a time, in the order they were asked for.
let running = null;
let queue = Promise.resolve();
// The one notice left up for what was last taken back or done again.
let told = null;

function forget(matches) {
  done = done.filter(entry => !matches(entry));
  undone = undone.filter(entry => !matches(entry));
  if (running && matches(running)) running.forgotten = true;
}

export const forgetUndo = key => forget(entry => entry.key === key);
export const forgetUndoGroup = group => forget(entry => entry.group === group);

// Whether a host that answered with `status` will refuse the same step again.
export const refusedForGood = status => status >= 400 && status < 500;

// `stands()` says whether there is still something to take back, and
// `canRedo()` whether it can be done again. `undo()` and `redo()` answer false
// when they could not and are worth another try, or 'gone' when they never can.
// `yields(field)` lets an entry judge a text field for itself. Entries of one
// `group` stop at the newest one whose `over()` says it is gone for good.
export function rememberUndo(entry) {
  forgetUndo(entry.key);
  recorded++;
  undone = [];
  done = [...done, { ...entry, typed: typedCount }].slice(-KEPT);
}

function newest(entries, holds) {
  const over = new Set();
  return entries.findLast(entry => {
    if (over.has(entry.group)) return false;
    if (holds(entry)) return true;
    if (entry.group && entry.over?.()) over.add(entry.group);
    return false;
  });
}
const nextUndo = () => newest(done, entry => entry.stands());
const nextRedo = () => newest(undone, entry => entry.canRedo?.() ?? true);

async function take(entry, back) {
  const from = back ? done : undone;
  const place = from.indexOf(entry);
  if (place < 0) return;
  const at = recorded;
  if (back) done = done.filter(other => other !== entry);
  else undone = undone.filter(other => other !== entry);
  running = entry;
  let answer = false;
  try {
    answer = await (back ? entry.undo() : entry.redo());
  } finally {
    running = null;
    if (!entry.forgotten && answer !== 'gone') {
      const failed = answer === false;
      if (!failed) entry.typed = typedCount;
      // One that failed goes back under anything done meanwhile.
      if (failed && back) done = [...done.slice(0, place), entry, ...done.slice(place)];
      else if (!failed && !back) done = [...done, entry];
      // Something newer was done meanwhile, so there is nothing left to redo.
      else if (entry.redo && recorded === at) undone = [...undone, entry];
    }
  }
  if (answer === false || answer === 'gone') entry.notice?.dismiss();
  else tell(entry, back);
}

function run(back, pick) {
  queue = queue.then(() => {
    const entry = pick();
    return entry && take(entry, back);
  }).catch(error => console.error(error));
  return queue;
}

// One entry by name, for its own button. False when it no longer stands.
export function undoNamed(key) {
  const entry = done.find(candidate => candidate.key === key);
  if (!entry?.stands()) return false;
  run(true, () => entry);
  return true;
}

export function redoNamed(key) {
  const entry = undone.find(candidate => candidate.key === key);
  if (!entry || !(entry.canRedo?.() ?? true)) return false;
  run(false, () => entry);
  return true;
}

const modalOpen = () => [...document.querySelectorAll('dialog[open], orc-dialog[open]')]
  .some(dialog => dialog.localName !== 'dialog' || dialog.matches(':modal'));

const showing = notice => notice?.element?.isConnected && !('removed' in notice.element.dataset);

function show(entry, title, action) {
  const content = { title, description: '', tone: 'info', ...entry.look, actions: action ? [action] : [] };
  if (showing(entry.notice)) entry.notice.update(content);
  else entry.notice = toast(title, content);
}
const undoAction = entry => ({ label: `Undo ${UNDO_KEY_LABEL}`, dismiss: false, onClick: () => {
  if (undoNamed(entry.key)) return;
  entry.notice.dismiss();
  showToast(entry.blocked?.() || 'There is nothing left to undo.');
} });
const redoAction = entry => ({ label: `Redo ${REDO_KEY_LABEL}`, dismiss: false, onClick: () => {
  if (redoNamed(entry.key)) return;
  entry.notice.dismiss();
  showToast('There is nothing left to redo.');
} });

function tell(entry, back) {
  if (told !== entry.notice) told?.dismiss();
  if (back ? entry.back : entry.title) {
    if (back) show(entry, entry.back, undone.includes(entry) && redoAction(entry));
    else show(entry, entry.title, undoAction(entry));
  } else entry.notice?.dismiss();
  told = entry.notice;
}

// Records a step and says so, with its Undo. `title` names what was done and
// `back` what came back, on the same notice with Redo. `look` dresses it
// (`tone`, `description`), and `blocked()` says why a press could do nothing.
export function offerUndo(step) {
  rememberUndo(step);
  const entry = done.at(-1);
  show(entry, entry.title, undoAction(entry));
  return { withdraw() { forget(other => other === entry); entry.notice.dismiss(); } };
}

function shortcut(event) {
  if (event.altKey || event.isComposing || !(event.metaKey || event.ctrlKey)) return '';
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  return key === 'y' && !SHORTCUT_IS_MAC && !event.shiftKey ? 'redo' : '';
}

// A text field keeps both keys for itself once something has been typed since
// the entry. Until then it has nothing newer to undo, and a Settle or a close
// in a run's chat leaves the focus in a message box.
document.addEventListener('input', event => { if (event.isTrusted) typedCount++; }, true);
document.addEventListener('keydown', event => {
  const asked = shortcut(event);
  if (!asked || event.defaultPrevented) return;
  const back = asked === 'undo';
  const pick = back ? nextUndo : nextRedo;
  const entry = pick() || running;
  if (!entry) return;
  const path = event.composedPath();
  if (modalOpen() || path.some(element => element.matches?.('dialog, orc-dialog'))) return;
  const field = path[0]?.isContentEditable || path[0]?.closest?.('input, textarea, select') ? path[0] : null;
  if (field && !(entry.yields?.(field) ?? entry.typed === typedCount)) return;
  event.preventDefault();
  if (!event.repeat) run(back, pick);
});
