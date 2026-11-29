// Which evals parent a candidate run belongs to: the evals run whose
// children name it, or null. The Evals panel and the Factory both ask, so
// they agree on who a candidate's judge is. A remote parent is left out: its
// candidates run elsewhere.
export function evalsParentOf(runId, runList = []) {
  if (!runId) return null;
  return runList.find(run => run?.meta?.route === 'evals' && run.meta.remote !== true
    && (run.meta.evals?.children || []).some(child => child.childRunId === runId)) || null;
}
