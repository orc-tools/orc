// Mute sound and Unmute sound in the command palette. They flip the master
// Sound effects switch in Settings → Sounds (config.json ui.sounds), so the
// palette, Settings and `orc-setting sounds` always agree.

import { $ } from './core.js';
import { saveUiConfig } from './config-data.js';
import { applyUiConfig, soundsSwitchOn } from './activity.js';
import { syncSettingsUi } from './project-order.js';
import { quietNow } from './quiet.js';

const TIME = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' });

// The palette row for the Sound effects switch: `on` is the switch, `quiet`
// what quietNow() answers (a meeting or another busy time keeping Orc quiet).
export function muteSoundRow(on, quiet, format = time => TIME.format(new Date(time))) {
  if (!on) return { label: 'Unmute sound', sub: 'Sound is muted' };
  if (!quiet) return { label: 'Mute sound', sub: 'Sound is on' };
  const until = format(quiet.until);
  return { label: 'Mute sound', sub: quiet.reason === 'meeting' ? `Muted for a meeting until ${until}` : `Muted until ${until}` };
}

// The config with Sound effects set to `on`. On is the default, so it is
// stored by leaving the key out, as Settings does.
export function withSounds(config, on) {
  const ui = { ...(config?.ui || {}) };
  if (on) delete ui.sounds;
  else ui.sounds = false;
  return { ...(config || {}), ui };
}

export const currentMuteSoundRow = () => muteSoundRow(soundsSwitchOn(), quietNow());

// Saves Sound effects through config.json.
export async function saveSoundsEnabled(on) {
  const { config, configMtime } = await saveUiConfig({ sounds: withSounds({}, on).ui.sounds });
  applyUiConfig(config);
  // Settings keeps its own copy of the config; without this its next save
  // would be refused as stale or put the old answer back.
  syncSettingsUi({ sounds: config.ui.sounds }, configMtime);
  const control = $('set-sounds');
  if (control) control.checked = on;
}
