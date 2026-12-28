// Finished work summaries and PR actions for the thread screen.
const count = (number, noun) => `${number} ${noun}${number === 1 ? '' : 's'}`;

export function finishedText({ commits, tests, checks }) {
  return [commits && count(commits, 'commit'), `${tests ? count(tests, 'test') : count(checks, 'check')} passed`]
    .filter(Boolean).join(', ');
}

export const prVerb = action => (action === 'update' ? { busy: 'Updating…', label: 'Update PR' } : { busy: 'Writing…', label: 'Write PR' });

// `{ runId }` of the run that writes it, or `{ error }`.
export async function writePr(path, scope, signal) {
  let result;
  try {
    const response = await fetch(path + '/pr', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope }), signal,
    });
    result = await response.json();
  } catch { /* A repeated press finds the run a lost reply left. */ }
  return result?.runId ? { runId: result.runId } : { error: result?.error || 'Orc did not answer. Try again.' };
}
