// Test it for me (ui/qa_tester.py): the button, and the words for how far the
// test has got and what it found. The QA window draws them over its steps, and
// a review's cards draw them beside what the PR is for (pr-about.js). The
// window's page is not Orc's own, so nothing here may import core.js.
const PLAY = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>';
const STOP = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>';

export const testing = tester => ['starting', 'testing', 'ending'].includes(tester?.state);

// What Orc's own test of a step found, until yours stands over it.
export const ORC_WORDS = { passed: 'Passed by Orc', failed: 'Failed by Orc', left: 'Left for you' };
export const orcResult = ({ result }) => (result?.verdict ? null : result?.orc || null);

// A step's result as it stands: the person's own, else Orc's.
export function stepOutcome({ result }) {
  if (result?.verdict) return { state: result.verdict === 'pass' ? 'passed' : 'failed', by: 'you' };
  return result?.orc ? { ...result.orc, by: 'orc' } : null;
}

export const tried = steps => steps.some(step => step.result?.orc);
const count = (steps, state) => steps.filter(step => stepOutcome(step)?.state === state).length;
// Steps still the person's to do. A failure Orc found is theirs to read.
export const leftForYou = steps => steps.filter(step => !['passed', 'failed'].includes(stepOutcome(step)?.state)).length;

// `attributes(action)` are what the place that draws the button listens for.
export function testerButton(tester, steps, attributes) {
  if (!tester || tester.unavailable) return '';
  if (testing(tester)) {
    return `<button type="button" ${attributes('stop-test')}${tester.state === 'ending' ? ' disabled' : ''}>${STOP}Stop</button>`;
  }
  if (steps.every(step => step.result?.verdict)) return '';
  return `<button type="button" ${attributes('test')} title="Orc does each step you have not checked, in the app">${PLAY}${tried(steps) ? 'Test again' : 'Test it for me'}</button>`;
}

export function testerWords(tester, steps) {
  if (tester?.state === 'testing') {
    return `Step ${Math.min(tester.done + 1, tester.total)} of ${tester.total} · ${tester.control === 'yours' ? 'You have control' : tester.doing}`;
  }
  if (testing(tester)) return tester.doing;
  const failed = count(steps, 'failed');
  const left = leftForYou(steps);
  if (tried(steps)) {
    return [failed && `${failed} failed`, left ? `${left} left for you` : !failed && 'All passed'].filter(Boolean).join(', ');
  }
  const checked = steps.filter(step => step.result?.verdict).length;
  return `${steps.length} QA step${steps.length === 1 ? '' : 's'}, ${checked ? `${checked} checked` : 'none tried yet'}`;
}
