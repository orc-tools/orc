// Mirrors run_rescue.unstarted_stub: an orc-ui launch no /orc:run session
// adopted, whose first turn failed.
export const isUnstartedStub = (meta = {}) => meta.launchedBy === 'orc-ui' && meta.titlePending === true
  && meta.status === 'running' && !meta.outcome
  && ['lifecycleVersion', 'route', 'branch', 'repositories'].every(key => meta[key] === undefined);

export function failedFirstLaunch(meta = {}) {
  return isUnstartedStub(meta)
    && (meta.headlessTurn ? meta.headlessTurn.outcome === 'failed' : Boolean(meta.launchFailure));
}

export function isSettledSession(meta = {}) {
  return ['complete', 'merged'].includes(meta.status)
    || ['question', 'evals'].includes(meta.outcome);
}

export function switchBlocker(meta = {}) {
  if (meta.remote) return 'Remote runs cannot switch models from this computer.';
  if (meta.route === 'orchestration-worker') return 'Delegated worker sessions are managed by their coordinator.';
  if (meta.status === 'merged-to-parent') return 'Runs merged into a parent cannot switch sessions.';
  if (meta.outcome && !['question', 'evals'].includes(meta.outcome)) return 'Closed runs cannot switch sessions.';
  if (meta.mergeConflict || meta.mergeOperation || ['merging', 'merging-to-parent'].includes(meta.status)) {
    return 'A git merge is in progress. Wait for it to finish before switching.';
  }
  if (meta.deliveryOperation) return 'A delivery action is in progress. Wait for it to finish before switching.';
  return '';
}

export function canRescueRun(meta = {}) {
  if (switchBlocker(meta)) return false;
  if (isUnstartedStub(meta)) return failedFirstLaunch(meta);
  return true;
}

// The last switch, or the last turn, ended in a failure the form answers.
export const rescueFailed = (meta = {}) => meta.sessionRescue?.state === 'failed' || meta.headlessTurn?.outcome === 'failed';

export function rescueExpectedOwner(meta = {}) {
  const harness = meta.harness || (meta.sessionId ? 'claude' : '');
  const session = harness === 'claude' ? meta.sessionId : harness === 'codex' ? meta.codexThreadId : '';
  return `${harness}:${session || ''}`;
}
