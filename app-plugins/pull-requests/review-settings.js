// What Review in Orc starts on (`ui.prReview`), on the plugin's settings page. A
// review can run on any agent, so this is the review dialog's own picker and
// slider. It saves as it changes.
import { fetchConfigData } from '/js/config-data.js';
import { PR_REVIEW_DEFAULT, prReviewChoice } from '/js/launch-options.js';
import { createStandaloneSelection } from '/js/launch-selection.js';
import { ensureLaunchControls } from '/js/secondary-screens.js';
import { settingsRowHtml } from '/js/settings-sections.js';
import { saveUiSetting } from '/js/ui-setting.js';

export const reviewSettingsHtml = () => `<div class="settings-card" data-settings-anchor="pr-review">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Review in Orc</legend>
      ${settingsRowHtml('Review model', '<orc-model-picker id="set-pr-review-model" floating></orc-model-picker>',
        { hint: 'You can pick another for one review.' })}
      ${settingsRowHtml('Review effort', '<orc-effort-slider id="set-pr-review-effort"></orc-effort-slider>')}
      <p class="settings-note error" data-review-status role="status"></p>
    </fieldset>
  </div>`;

export function mountReviewSettings(root) {
  const gone = new AbortController();
  const { signal } = gone;
  const picker = root.querySelector('#set-pr-review-model');
  const effort = root.querySelector('#set-pr-review-effort');
  const status = root.querySelector('[data-review-status]');
  let selection = null;
  let saved = null;

  const paint = () => {
    const state = selection.snapshot();
    picker.selection = state;
    effort.selection = state;
    effort.closest('.settings-row').hidden = !state.takesEffort;
  };
  const load = async () => {
    try {
      const { config } = await fetchConfigData({ fresh: true });
      const choice = prReviewChoice(config?.ui);
      const [made] = await Promise.all([createStandaloneSelection(choice), ensureLaunchControls()]);
      if (signal.aborted) return;
      selection = made;
      saved = choice;
      paint();
    } catch (error) {
      if (!signal.aborted) status.textContent = `Could not load this setting. ${error.message}`;
    }
  };
  const pick = async change => {
    if (!selection) return;
    change();
    paint();
    const { agent, model, effort: level } = selection.value;
    const picked = { agent, model, effort: level };
    const isDefault = Object.entries(PR_REVIEW_DEFAULT).every(([key, value]) => picked[key] === value);
    try {
      await saveUiSetting({ prReview: isDefault ? undefined : picked });
      saved = picked;
      status.textContent = '';
    } catch (error) {
      if (signal.aborted) return;
      status.textContent = `Could not save this setting. ${error.message}`;
      selection.restore(saved);
      paint();
    }
  };
  picker.addEventListener('change', () => {
    const { agent, model } = picker.choice;
    // The effort stays where it was set, when the new model has that level.
    pick(() => selection.restore({ agent, ...(model ? { model } : {}), effort: selection.value.effort }));
  }, { signal });
  effort.addEventListener('change', () => {
    const level = effort.value;
    pick(() => selection.choose({ effort: level }));
  }, { signal });
  // A model upgrade moved a default this page shows.
  window.addEventListener('orc-model-places-updated', load, { signal });
  load();
  return () => gone.abort();
}
