// Whether a run has a Swarm: only once its coordinator has started a worker.
// Orchestrate being on, or a native helper subagent, is not one.
// `swarmWorkers` is the Chat feed's count of the run's Orchestrate tasks;
// the Agents tab's feed carries the tasks themselves.
export function isSwarmRun(run) {
  if (run?.meta?.outcome === 'question') return false;
  if (run?.nativeSwarm || run?.meta?.nativeSwarm) return true;
  if (Array.isArray(run?.subagents) && run.subagents.some(a => a?.kind === 'swarm')) return true;
  return (run?.swarmWorkers || run?.tasks?.length || 0) > 0;
}

// Stopping a task is recorded in the failed bucket on disk.
export function swarmMemberState(member) {
  return ['cancelled', 'interrupted'].includes(member.rawState) ? 'stopped' : member.state;
}

export function swarmCounts(board) {
  const workers = (board?.members || []).filter(m => !m.isCoordinator);
  if (!workers.length) return board?.progress || {};
  const counts = {};
  for (const worker of workers) {
    const state = swarmMemberState(worker);
    counts[state] = (counts[state] || 0) + 1;
  }
  return counts;
}
