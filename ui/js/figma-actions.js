// What Chat's Figma sign-in line and the Design tab send: connecting the run's login,
// asking the run to read a frame, and what you say on a line of the design.
import { esc } from './core.js';

// Figma's numbers and names arrive as they were stored; esc takes strings only.
export const safe = value => esc(String(value ?? ''));

export const ANSWERS = { done: ['yes', 'Done'], kept: ['quiet', 'Kept as built'], 'not-met': ['no', 'Not met'], 'needs-you': ['you', 'Needs you'] };

// Equal layer names are a lead, not proof that both use the same code.
export const componentHint = ({ name, sameName }) => sameName > 1
  ? `Check ${sameName === 2 ? 'both' : `all ${sameName}`} components named ${name} in this frame.`
  : `Check other uses of ${name}.`;

const REPLIES = {
  read: url => `Read the Figma frame ${url} with Figma's tools, with all pages of open comments and replies and the frames beside it, and record it with orc-figma. If the built page can be measured, check it against the frame again.`,
  connected: () => 'Figma is connected now. Read the linked Figma frame and its comments, and carry on.',
  'carry-on': () => 'Carry on without Figma: build from the request, and say in the PR body that the Figma frame was not read or checked.',
};

const post = (url, body, signal) => fetch(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });

export async function postFigma(url, body, signal) {
  const response = await post(url, body, signal);
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.error || 'Figma could not be connected. Try again.');
  return answer;
}

// Always from a press: a message starts the run's agent.
async function sendToRun(runId, text, signal) {
  const response = await post(`/runs/${encodeURIComponent(runId)}/chat-send`, { text }, signal);
  if (!response.ok) throw new Error('The message to the run was not sent. Try again.');
}
export const askRun = (runId, reply, url, signal) => sendToRun(runId, REPLIES[reply](url), signal);

// What you said on lines of the design: one message to the run, then the same
// words for the run to keep. When the message does not go nothing is kept, so
// pressing again says it once. Neither stops when the tab closes. Gives the
// design as it stands after it. `sent` on the error is true when the run has
// the words and only keeping them failed.
export async function sayOnDesign(runId, message, frame, says) {
  await sendToRun(runId, message).catch(error => {
    throw error instanceof TypeError ? new Error('The message to the run was not sent. Try again.') : error;
  });
  // Names this press, so the second try keeps nothing twice.
  const press = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const keep = () => postFigma(`/api/figma/runs/${encodeURIComponent(runId)}/design`, { action: 'say', frame, says, press });
  try {
    return await keep().catch(keep);
  } catch (error) {
    throw Object.assign(new Error(`The run has your message, but it was not kept here. ${error.message}`), { sent: true });
  }
}
