// Settings → General → Fast mode: whether this computer's composer offers
// Codex's Fast switch. Orc never offers Claude's Fast mode, so the switch
// names Codex; harness packages that take Fast follow it too. The card's own
// footer says the answer is saved on this computer only.

export function fastModeSettingsHtml(ui) {
  const offered = ui?.offerFastMode !== false;
  return `<div class="settings-subblock fast-mode-settings" data-settings-anchor="fast-mode">
        <orc-switch class="settings-check" id="set-offer-fast" name="set-offer-fast" label="Offer Codex Fast mode" aria-describedby="hint-offer-fast" ${offered ? 'checked' : ''}></orc-switch>
        <p class="settings-hint" id="hint-offer-fast">Shows Codex’s Fast switch when you start a conversation, for quicker responses that use your plan at a higher rate. Claude never offers Fast mode.</p>
      </div>`;
}
