// Saves settings under config.json's `ui` from outside Settings' own form: a
// plugin's settings page, the command palette. The page takes the new values
// at once and Settings' copy of the config stays in step; without that its next
// save would be refused as stale, or would put the old answer back.

import { saveUiConfig } from './config-data.js';
import { applyUiConfig } from './activity.js';
import { syncSettingsUi } from './settings-state.js';

let saves = Promise.resolve();

// `change` is a patch or a function of the latest ui settings (saveUiConfig).
// Saves run one after another, so two quick changes both land and
// the last one wins. Resolves to the saved config.
export function saveUiSetting(change) {
  const save = saves.then(async () => {
    const saved = await saveUiConfig(change);
    applyUiConfig(saved.config);
    syncSettingsUi(saved.patch, saved);
    return saved.config;
  });
  saves = save.catch(() => {});
  return save;
}
