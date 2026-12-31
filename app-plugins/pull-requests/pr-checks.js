const CHECK_STATES = {
  SUCCESS: ['Passed', 'ok'], FAILURE: ['Failed', 'fail'], ERROR: ['Failed', 'fail'], TIMED_OUT: ['Timed out', 'fail'],
  STARTUP_FAILURE: ['Failed', 'fail'], CANCELLED: ['Cancelled', 'fail'], ACTION_REQUIRED: ['Action required', 'warn'], STALE: ['Stale', 'warn'],
  SKIPPED: ['Skipped', 'neutral'], NEUTRAL: ['Neutral', 'neutral'],
  PENDING: ['Running', 'active'], IN_PROGRESS: ['Running', 'active'], QUEUED: ['Queued', 'active'], EXPECTED: ['Expected', 'active'],
};
const CHECK_ORDER = { fail: 0, warn: 1, active: 2, neutral: 3 };

const job = check => JSON.stringify([check.workflow || '', check.name]);

// Repeats of one job with one result share a row that counts them.
function counted(checks) {
  const rows = new Map();
  for (const check of checks) {
    const key = `${check.text} ${job(check)}`;
    if (rows.has(key)) rows.get(key).count += 1;
    else rows.set(key, { ...check, count: 1 });
  }
  return [...rows.values()];
}

// GitHub reports a job again for every label and comment that wakes its
// workflow, nearly always skipped. `open` holds what still needs someone or is
// under way, each with its own link; a skip of a job that also ran is left out.
export function checkGroups(checks) {
  const rows = (checks || []).map(check => {
    const state = String(check.state || '').toUpperCase();
    const [text, tone] = CHECK_STATES[state] || [state ? state[0] + state.slice(1).toLowerCase().replace(/_/g, ' ') : 'Unknown', 'neutral'];
    return { ...check, text, tone, skipped: state === 'SKIPPED' };
  });
  const ran = new Set(rows.filter(row => !row.skipped).map(job));
  return {
    open: rows.filter(row => row.tone !== 'ok' && !row.skipped).sort((a, b) => CHECK_ORDER[a.tone] - CHECK_ORDER[b.tone]),
    passed: counted(rows.filter(row => row.tone === 'ok')),
    skipped: counted(rows.filter(row => row.skipped && !ran.has(job(row)))),
  };
}

export const checkCount = rows => rows.reduce((sum, row) => sum + (row.count || 1), 0);
