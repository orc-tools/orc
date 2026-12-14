import { PLANNING_PAGE, runs } from './core.js';
import { isPlanBuiltInRun, isPlanningComplete, planOf } from './run-presentation.js';

// Rounds still open keep the embedded page and its question form. A run a
// plan started shows that plan in its own Plan tab.
export const planPageShows = (run, key) => key === PLANNING_PAGE
  && (run?.meta?.planning?.designStage === 'preview' || isPlanningComplete(run?.meta) || isPlanBuiltInRun(run?.meta) || !!planOf(run, runs));
