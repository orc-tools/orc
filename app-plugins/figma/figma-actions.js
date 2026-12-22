// What Chat's Figma card, the Design tab and the design beside the running app
// share: connecting the run's login, asking the run to read a frame, and saying
// how close the build is.
import { esc } from '/js/core.js';

// Figma's numbers and names arrive as they were stored; esc takes strings only.
export const safe = value => esc(String(value ?? ''));

export const ANSWERS = { done: ['yes', 'Done'], 'not-met': ['no', 'Not met'], 'needs-you': ['you', 'Needs you'] };

const REPLIES = {
  read: url => `Read the Figma frame ${url} with Figma's tools, with its open comments and the frames beside it, and record it with orc-figma. If the built page can be measured, check it against the frame again.`,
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
export async function askRun(runId, reply, url, signal) {
  const response = await post(`/runs/${encodeURIComponent(runId)}/chat-send`, { text: REPLIES[reply](url) }, signal);
  if (!response.ok) throw new Error('The message to the run was not sent. Try again.');
}

const VERDICTS = { pass: ['yes', 'Matches'], fail: ['no', 'Not close enough'], running: ['', 'Not checked yet'] };

export function verdictHtml(board) {
  if (!board.frame) {
    return `<p class="fd-verdict"><b>Not built yet</b>This run links another frame. This one sits beside it in Figma.</p>`;
  }
  const [tone, says] = VERDICTS[board.frame.status] || VERDICTS.running;
  // Comments have their own list below, so the line keeps to the measurements
  // unless they are what stands in the way.
  const parts = String(board.frame.detail || '').split(' · ');
  const measured = parts.filter(part => !/\bcomments?\b/.test(part));
  const alone = board.frame.status === 'fail' && !board.frame.off.some(item => item.kind !== 'eye');
  const said = board.frame.built ? (alone || !measured.length ? parts : measured).join(', ')
    : 'The run measures the built page against this frame before Ship.';
  return `<p class="fd-verdict"><b class="${tone}">${says}</b>${safe(said)}</p>`;
}
