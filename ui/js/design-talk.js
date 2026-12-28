// What the Design tab says about each line of a frame, with no page in it:
// whose turn it is, the headline, the answers to press and the message a press
// sends. A line is something that is off, a comment in Figma, or a part either
// of you asked about, as `lines()` in figma_design.py lists them. A part you
// have just pressed has no key there yet, so it goes by its `layer`, and is
// `isNew` until you write about it.

const SETTLED = ['kept', 'fixed', 'done'];
const NAME_MAX = 80;

export const isSettled = line => SETTLED.includes(line.state);
export const isOffLine = line => ['missing', 'size', 'impact', 'eye'].includes(line.kind);
const lastOf = line => line.talk[line.talk.length - 1] || null;
const spoke = line => line.talk.some(entry => entry.by === 'you');

// Whose turn a line is: 'settled', 'yours', 'asked' while the agent has it, or
// 'chat' when its turn ended without an answer here, which leaves the line to
// you. `working` is whether a turn is running, and `pressed` holds the keys
// just sent, since the run says it is working only a moment later.
export function turnOf(line, { working = false, pressed = new Set() } = {}) {
  if (isSettled(line)) return 'settled';
  if (line.isNew) return 'yours';
  const last = lastOf(line);
  // You kept it, and its numbers have changed since.
  if (last?.by === 'you' && last.settle === 'kept') return 'yours';
  if (last?.by === 'you') return working || pressed.has(line.key) ? 'asked' : 'chat';
  if (last ? last.choices?.length || /\?\s*$/.test(last.text) : line.answer?.state === 'needs-you') return 'yours';
  return working ? 'asked' : 'yours';
}

const isYours = turn => turn === 'yours' || turn === 'chat';

// The lines of a frame by whose turn they are. A comment you have not written
// yet is nobody's.
export function tally(lines, state) {
  const turns = new Map(lines.map(line => [line.key, turnOf(line, state)]));
  const real = lines.filter(line => !line.isNew);
  const yours = real.filter(line => isYours(turns.get(line.key)));
  const left = real.filter(line => turns.get(line.key) !== 'settled');
  return { turns, yours, left, kept: real.filter(line => line.state === 'kept').length,
    begun: real.some(line => isSettled(line) && spoke(line)) };
}

const VERDICTS = { pass: ['yes', 'Matches'], fail: ['no', 'Not close enough'], running: ['', 'Not checked yet'] };
export const verdictOf = status => VERDICTS[status] || VERDICTS.running;

// The words under the frame's name. The verdict is the check's own, so the tab
// and Ship say the same. `when` is how long ago the page was measured.
export function headline(status, count, { agent, when = '', finished = false, commentsIssue }) {
  const [tone, says] = verdictOf(status);
  const left = count.left.length;
  if (commentsIssue) return { tone: 'no', says: commentsIssue, under: finished ? 'This run finished without a full comment review.' : 'Read the frame again to check every thread.' };
  if (finished) return { tone, says, under: "This run has finished, so it can't take changes." };
  if (count.yours.length) {
    return { tone, says, under: count.begun ? `${left} left to settle` : `${left} thing${left === 1 ? '' : 's'} to settle` };
  }
  if (left) return { tone: 'on', says: `${agent} is on it`, under: 'This updates as it works.' };
  if (!when) return { tone, says, under: 'The run measures the built page against this frame before Ship.' };
  return { tone, says, under: `Checked ${when}${count.kept ? `, ${count.kept} kept as built` : ''}.` };
}

// A frame's row, when the run links more than one.
export function frameSays(status, count) {
  if (count.yours.length) return { tone: status === 'fail' ? 'no' : 'you', says: `${count.left.length} to settle` };
  if (count.left.length) return { tone: 'on', says: 'On it' };
  const [tone, says] = verdictOf(status);
  return { tone, says };
}

// The answers to press, the recommended one first. The agent's own come with
// its last question; where it has asked nothing, each kind of line has two.
// Its own question without answers is for the box, and one asked about other
// numbers than the line has now is out of date.
export function answersFor(line) {
  const asked = [...line.talk].reverse().find(entry => entry.by === 'run' && !entry.stale);
  if (asked?.choices?.length) return asked.choices;
  if (asked && /\?\s*$/.test(asked.text)) return [];
  if (line.kind === 'size') return [{ text: `Make it ${line.figma}` }, { text: `Keep ${line.built}`, keep: true }];
  if (line.kind === 'missing') return [{ text: 'Build it' }, { text: 'Leave it out', keep: true }];
  if (line.kind === 'impact') return [{ text: 'Fix it' }, { text: 'Keep it', keep: true }];
  if (line.kind === 'eye') return [{ text: 'Match Figma' }, { text: 'Keep it', keep: true }];
  if (line.kind === 'comment' && line.answer?.state !== 'needs-you') return [{ text: 'Do it' }, { text: 'Leave it', keep: true }];
  return [];
}

// What "Let Claude decide" sends for a line: its recommendation, or the choice.
export const letDecide = line => {
  const [choice] = answersFor(line);
  return choice ? { line, choice } : { line, text: 'You decide.' };
};

// A layer's name is somebody else's text, so it is quoted, on one line and cut
// short, and a comment in Figma is never repeated.
function nameOf(line) {
  if (line.kind === 'comment') return 'a Figma comment';
  const name = String(line.label || '').replace(/[“”"]/g, "'").replace(/\s+/g, ' ').trim();
  return `“${name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1)}…` : name}”`;
}

// The message a press sends: a line of it for each line of the tab.
// `hook_context` in figma_design.py finds each key in it.
export const messageFor = says => says.map(({ line, choice, text }) =>
  `About ${nameOf(line)} in the design (${line.layer || line.key}): ${choice?.text || text}`).join('\n');

// The same, for the run to keep, with the numbers you agreed to.
export const recordFor = says => says.map(({ line, choice, text }) => ({
  ...(line.layer ? { layer: line.layer } : { line: line.key }), ...(choice ? { choice } : { text }),
  ...(choice?.keep && line.kind === 'size' && { figma: line.figma, built: line.built }) }));

// The word at the end of a line's row.
export function rowSays(line, turn, open) {
  if (line.state === 'fixed') return { tone: 'yes', says: 'Fixed' };
  if (line.state === 'done') return { tone: 'yes', says: 'Done' };
  if (line.state === 'kept') return { tone: 'quiet', says: 'Kept' };
  if (!open && turn === 'asked') return { tone: 'on', says: 'On it', busy: true };
  if (!open && turn === 'chat') return { tone: 'you', says: 'Answered in Chat' };
  if (!open && turn === 'yours' && spoke(line)) return { tone: 'you', says: 'Your turn' };
  if (line.unmeasured) return { tone: 'quiet', says: 'Not measured' };
  if (line.kind === 'missing') return { tone: 'no', says: 'Missing' };
  if (line.kind === 'impact') return { tone: 'no', says: 'Shared component' };
  if (line.kind === 'size') return { figma: line.figma, built: line.built };
  return null;
}
