// Whether a run has a Swarm: only once its coordinator has started a worker.
// Orchestrate being on, or a native helper subagent, is not one.
// `swarmWorkers` is the Chat feed's count of the run's Orchestrate tasks;
// the Swarm tab's feed carries the tasks themselves.
export function isSwarmRun(run) {
  if (run?.meta?.outcome === 'question') return false;
  return (run?.swarmWorkers || run?.tasks?.length || 0) > 0;
}
