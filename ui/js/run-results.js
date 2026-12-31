// Results share the run tab lifecycle. Their existing renderers own the same
// nodes across visits (in particular the media player and its event bindings).
import { $, isQuestionRun, reviewsForRun, runById } from './core.js';
import { isFlashcardRun, isLocalReviewRun } from './run-presentation.js';
import { hasAssets, hasRunShots, clearRunReadmes, loadRunReadmes, runReadmes, loadRunNotionDocs, onRunDiffFiles, runDiffFiles } from './assets-state.js';
import { hasDiagram, hasTechDoc, showDiagramPanel, showTechDocPanel } from './markdown-panel.js';
import { showAnswerPanel } from './answer-panel.js';
import { showReviewPanel } from './review-panel.js';
import { prPanelAvailable, prPanelShowing } from './pr-panel-state.js';
import { reflectRunChange } from './panel-navigation.js';
import { hideAssetsPanel, showAssetsPanel } from './secondary-screens.js';
import { loadStyles } from './lazy-css.js';

// The pull request's old tab. Links to it open the side panel now.
export const CHANGES = '__changes__';
export const ASSETS = '__assets__';
const resultViews = new Map([
  [ASSETS, 'assets'], ['__answer__', 'answer'], ['__recap__', 'pr'],
  ['__diagram__', 'diagram'], ['__techdoc__', 'techdoc'], ['__reviews__', 'review'],
]);
export const isResultTab = key => resultViews.has(key);
// Whether the side panel has a Pull request tab to show. A review of someone
// else's PR reads in its own run tab.
export const hasDescription = run => !isLocalReviewRun(run.meta) && !isFlashcardRun(run)
  && (runReadmes(run).length > 0 || prPanelAvailable(run) || hasRunShots(run));

const hasRevision = meta => meta.branch || meta.mergeCommit || meta.mergeMainTransaction?.sourceHead
  || (meta.worktree?.enabled && meta.worktree.path);
const hasCheckout = meta => hasRevision(meta) || meta.repositories?.some(hasRevision);

// The first README can be the change that makes the tab appear, without
// changing any run metadata. So can a Notion page the agent creates. Only the
// open run needs discovery.
let discovery;
function discover(run, readmes) {
  clearInterval(discovery);
  if (readmes) loadRunReadmes(run);
  loadRunNotionDocs(run);
  const settled = ['merged', 'merged-to-parent', 'cancelled', 'complete'].includes(run.meta.status);
  // A page made just before the run settled needs one more look.
  const last = settled && run.activity !== 'running';
  const id = run.id;
  discovery = setInterval(() => {
    const latest = runById(id);
    if (!latest || decodeURIComponent(location.hash.slice(1).split('/')[0]) !== id) {
      clearInterval(discovery);
    } else if (!document.hidden) {
      if (readmes && !settled && hasCheckout(latest.meta)) loadRunReadmes(latest);
      loadRunNotionDocs(latest);
      if (last) clearInterval(discovery);
    }
  }, 4000);
}

export function addResultTabs(run, tabs, chat, file) {
  runDiffFiles(run);
  const available = hasCheckout(run.meta) || run.files.some(file => ['diff.patch', 'delivery-authority.json'].includes(file.path));
  if (!available) clearRunReadmes(run.id);
  discover(run, available && !isLocalReviewRun(run.meta) && !isFlashcardRun(run) && !isQuestionRun(run)
    && (prPanelShowing() || !prPanelAvailable(run)));
  const add = (key, label) => tabs.push({ key, label });
  if (chat && isQuestionRun(run)) add('__answer__', isFlashcardRun(run) ? 'Flashcard' : 'Answer');
  if (hasAssets(run) || file === ASSETS) add(ASSETS, 'Assets');
  if (hasDiagram(run)) add('__diagram__', 'Diagram');
  if (hasTechDoc(run)) add('__techdoc__', 'Tech doc');
  if (chat && isLocalReviewRun(run.meta) && prPanelAvailable(run)) add('__recap__', 'Review');
  if (reviewsForRun(run.id).length) add('__reviews__', 'Review');
}

onRunDiffFiles(id => {
  if (decodeURIComponent(location.hash.slice(1).split('/')[0]) === id && runById(id)) reflectRunChange(id);
});

export function resultTab(key) {
  if (!isResultTab(key)) return;
  return { className: 'run-result', label: 'this tab', async mount({ run, slot, signal }) {
    const view = resultViews.get(key);
    const assets = view === 'assets';
    const panel = $(`run-panel-${view}`);
    const [pr, clips] = await Promise.all([
      view === 'pr' && import('./pr-panel.js'),
      assets && import('./clip-player.js'),
      loadStyles(view === 'pr' ? ['/diff-panel.css', '/markdown-editor.css', '/plan-page.css', '/qa-tab.css'] : ['/diff-panel.css']),
    ]);
    if (signal.aborted) return;
    // A review borrows the side panel's Pull request view for its own tab.
    const home = $(view === 'pr' ? 'run-diff' : 'run-results');
    slot.append(panel);
    panel.hidden = false;
    let latest = run;
    function syncAssets() {
      if (document.hidden) {
        hideAssetsPanel();
        clips.pauseClipsOutsideRun('assets', null);
      } else {
        clips.pauseClipsOutsideRun('assets', latest.id);
        showAssetsPanel(latest);
      }
    }
    if (assets) document.addEventListener('visibilitychange', syncAssets, { signal });
    signal.addEventListener('abort', () => {
      if (assets) {
        hideAssetsPanel();
        if ($('assets-video-modal')?.hidden !== false) clips.pauseClipsOutsideRun('assets', null);
      }
      if (pr) pr.retirePrPanelUnlessRun(null);
      panel.hidden = true;
      home.append(panel);
    }, { once: true });
    if (view === 'review') $('tabs').querySelector('button.active')?.focus({ preventScroll: true });
    const render = { answer: showAnswerPanel, diagram: showDiagramPanel, techdoc: showTechDocPanel,
      review: showReviewPanel, assets: syncAssets, pr: pr?.showPrPanel }[view];
    function update(next) {
      latest = next;
      render(next);
    }
    update(run);
    // The Assets list handles arrows and media keys from its own root.
    if (assets && (document.activeElement === document.body || document.activeElement?.closest('#tabbar'))) {
      panel.focus({ preventScroll: true });
    }
    return { update };
  } };
}
