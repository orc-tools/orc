// The QA browser's settings page: the model Greg answers on, where QA opens,
// and what Orc records in the background. Each control saves as it changes.
import { esc } from '/js/core.js';
import { fetchConfigData } from '/js/config-data.js';
import { QA_CHAT_DEFAULT, QA_CHAT_EFFORTS, qaChatChoice } from '/js/launch-options.js';
import { claudeModelOptionsHtml, syncClaudeModelOptions } from '/js/claude-model-options.js';
import { subscribeModelCatalog, syncModelCatalog } from '/js/model-catalog.js';
import { qaCanChooseOwnWindow, qaOwnWindow, setQaOwnWindow } from '/js/qa-picker.js';
import { settingsRowHtml } from '/js/settings-sections.js';
import { saveUiSetting } from '/js/ui-setting.js';
import { mountRecordingSettings } from './recording.js';

const ownWindowHtml = () => qaCanChooseOwnWindow() ? `<orc-switch class="settings-check" id="set-qa-own-window" label="Open QA in its own window" aria-describedby="hint-qa-own-window" ${qaOwnWindow() ? 'checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-qa-own-window">Off, QA opens in this tab. Saved on this device only.</p>` : '';

const pageHtml = chosen => `<div class="settings-sections settings-column"><div class="settings-sections-main">
    <div class="settings-card" data-settings-anchor="qa-window"><fieldset class="settings-fieldset">
      <legend class="settings-label">Chat with Greg</legend>
      ${settingsRowHtml('Chat model', `<orc-select id="set-qa-chat-model" label="Chat model" aria-describedby="hint-qa-chat">
          ${claudeModelOptionsHtml(chosen.model, chosen.model, QA_CHAT_DEFAULT.model)}
        </orc-select>`, { hint: 'You can pick another for one session from the chat itself.', hintId: 'hint-qa-chat' })}
      ${settingsRowHtml('Chat effort', `<orc-segmented id="set-qa-chat-effort" label="Chat effort" value="${esc(chosen.effort)}">${QA_CHAT_EFFORTS.map(([value, label]) => `<button type="button" value="${value}">${label}</button>`).join('')}</orc-segmented>`)}
      ${ownWindowHtml()}
      <p class="settings-note error" data-qa-chat-status role="status"></p>
    </fieldset></div>
    <div class="settings-card" data-settings-anchor="auto-qa"><fieldset class="settings-fieldset" id="qa-recording">
      <legend class="settings-label">Auto-QA</legend>
      <div data-recording-fields></div>
      <p class="settings-hint settings-foot is-waiting" role="status">Loading recording settings…</p>
    </fieldset></div>
  </div></div>`;

export function mountQaSettings(slot) {
  const gone = new AbortController();
  const { signal } = gone;
  let saved = { ...QA_CHAT_DEFAULT };
  const find = selector => slot.querySelector(selector);

  const wire = () => {
    const model = find('#set-qa-chat-model');
    const effort = find('#set-qa-chat-effort');
    const status = find('[data-qa-chat-status]');
    const save = async () => {
      const picked = { model: model.value || QA_CHAT_DEFAULT.model, effort: effort.value || QA_CHAT_DEFAULT.effort };
      const isDefault = picked.model === QA_CHAT_DEFAULT.model && picked.effort === QA_CHAT_DEFAULT.effort;
      try {
        await saveUiSetting({ qaChat: isDefault ? undefined : picked });
        saved = picked;
        status.textContent = '';
      } catch (error) {
        status.textContent = `Could not save this setting. ${error.message}`;
        model.value = saved.model;
        effort.value = saved.effort;
      }
    };
    model.addEventListener('change', save);
    effort.addEventListener('change', save);
    find('#set-qa-own-window')?.addEventListener('change', event => setQaOwnWindow(event.target.checked));
  };

  const load = async () => {
    try {
      const { config } = await fetchConfigData({ fresh: true });
      if (signal.aborted) return;
      saved = qaChatChoice(config?.ui);
      slot.innerHTML = pageHtml(saved);
      wire();
      syncModelCatalog();
      mountRecordingSettings(find('#qa-recording'));
    } catch (error) {
      if (!signal.aborted) slot.innerHTML = `<p class="settings-note error" role="status">Could not load these settings. ${esc(error.message)}</p>`;
    }
  };

  const stopCatalog = subscribeModelCatalog(() => syncClaudeModelOptions(find('#set-qa-chat-model'), saved.model, QA_CHAT_DEFAULT.model));
  // A model upgrade moved a default this page shows.
  window.addEventListener('orc-model-places-updated', load, { signal });
  load();
  return () => {
    gone.abort();
    stopCatalog();
  };
}
