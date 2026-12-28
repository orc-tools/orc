// Starts the build of a finished plan, the same way from the plan's own page
// (plan-page.js) and from the pop-up that brings its Start to another run
// (run-prompts.js).
import { ensureGitIdentity } from './git-identity.js';
import { confirmLaunchUpgrades } from './model-upgrades.js';
import { refresh } from './panel-navigation.js';
import { planProjectPath } from './plan-model.js';
import { planStartAccepted, planStartFailed } from './plan-starts.js';
import { shareShipWhenDoneForProject } from './ship-when-done.js';

// What Orc asks before a start: a name for Git's commits, and whether to build
// on a newer model. False when the reader closed it or `current()` no longer
// holds. A pick of a newer model is written into `request`.
export async function clearPlanStart(planRun, request, current) {
  if (!planRun.meta?.noProject
      && !await ensureGitIdentity({ plan: planRun.id, step: request.step, repoGroup: request.repoGroup }, current)) return false;
  return !!request.evals || confirmLaunchUpgrades(request, request.orchestrationPreset, current);
}

// Sends `request` for a start already held in the sidebar (plan-starts.js).
// `answered` runs before the hold changes. Returns why it did not start, or ''.
export async function sendPlanStart(planRun, request, hold, answered = () => {}) {
  let reply = null;
  let failure = '';
  try {
    if (!('autoMerge' in request)) await shareShipWhenDoneForProject(planProjectPath(planRun.meta));
    const response = await fetch(`/runs/${encodeURIComponent(planRun.id)}/planning-start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
    });
    reply = await response.json().catch(() => null);
    if (!response.ok) failure = reply?.error || `the server answered ${response.status}`;
  } catch {
    failure = 'Orc could not be reached';
  }
  answered();
  if (failure) planStartFailed(planRun.id, hold);
  else {
    planStartAccepted(planRun.id, hold, reply?.childRunId);
    refresh({ force: true });
  }
  return failure;
}
