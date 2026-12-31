import { modelIsHidden, modelIsNew, modelIsPinned, subscribeModelCatalog, syncModelCatalog, toggleModelPin, toggleModelVisibility } from './model-catalog.js';
import { canCreateLaunchPreset, canReorderLaunchPresets, configureLaunchPreset, createLaunchPreset, launchPresets, launchPresetsMax, reorderLaunchPresets, subscribeLaunchPresets } from './launch-presets.js';
import { ORCHESTRATE_MARK_PATHS, agentMarkHtml, bindModelIcons, modelIconHtml } from './agent-marks.js';
import { esc } from './core.js';
import { REORDER_HINT, startRowDrag } from './row-reorder.js';
import { numberPickIndex, numberPickLabel } from './shortcuts.js';
import { harnessFor, knownHarness, localLaunch } from './harnesses.js';
import { boltIcon, effortLabel, fastLabel, knownAgentLabel, launchFastChoice, launchTakesEffort, ncAgentOptions, timeLimitName } from './launch-options.js';
import { EVALS_MAX_CANDIDATES, EVALS_MIN_CANDIDATES, knownLaunchModel, launchModels, matchesTrial, sameEvalsPick } from './launch-selection.js';
import { DESKTOP_MEDIA, PHONE_MEDIA } from './layout-media.js';

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.2 2.7 5.5 6 .9-4.35 4.25 1.03 6L12 17l-5.38 2.85 1.03-6L3.3 9.6l6-.9Z"/></svg>';
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const PRESETS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v6M5 16v-6h14v6"/><circle cx="12" cy="3" r="2"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/></svg>';
const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>';
const PLUS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>';
const MINUS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3.5 8h9"/></svg>';
const CHECK = '<span class="check" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 8 3 3 7-7"/></svg></span>';
const entryChoice = entry => entry.kind === 'preset' ? { preset: entry.id } : { agent: entry.agent, model: entry.model };
const SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
const ORCHESTRATES = `<svg class="orchestrates" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ORCHESTRATE_MARK_PATHS}</svg>`;
const CHEVRON = '<svg class="chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// What the foot's controls have switched on, each drawn small on the pill.
const flagIcon = (path, attrs = '') => `<svg${attrs} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const NO_CHECKS = flagIcon('<path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6Z"/><path d="M4 4l16 16"/>', ' class="no-checks"');
const CLOCK = flagIcon('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>');
const CLOUD = flagIcon('<path d="M6 19a5 5 0 0 1-1-9.9 7 7 0 0 1 13.5-1.4A5.7 5.7 0 0 1 18 19Z"/>');
const FLOAT_MAX_HEIGHT = 360;
const MULTIPLE_MAX_HEIGHT = 456;

const agentLabel = knownAgentLabel;
const modelEntry = (agent, model) => {
  const selected = localLaunch({ agent, model });
  return knownLaunchModel(selected.agent, selected.model) || knownLaunchModel(agent, model);
};
export function launchSetupLabel({ agent, model, effort, fast }) {
  return [modelEntry(agent, model)?.[1] || agentLabel(agent), knownHarness(agent)?.label, launchTakesEffort({ agent, model }) && effortLabel(effort),
    fastLabel(launchFastChoice({ agent, model, fast }))].filter(Boolean).join(' · ');
}

// A preset's icon: the picture it was given, the logo of an agent (its
// planner's, or its coordinator's when Planner is unplugged, unless another
// was picked), or the Presets glyph when it has neither.
const presetIconHtml = icon => {
  if (typeof icon?.image === 'string' && icon.image.startsWith('data:image/')) {
    return `<span class="mark preset-image" aria-hidden="true"><img src="${esc(icon.image)}" alt=""></span>`;
  }
  return icon?.agent && agentMarkHtml(icon.agent) || `<span class="mark" aria-hidden="true">${PRESETS}</span>`;
};

class OrcModelPicker extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.state = { agent: 'claude' };
    this.tab = 'claude';
    this.query = '';
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; position: relative; min-width: 0; color: var(--text); font: inherit; }
        * { box-sizing: border-box; }
        svg { display: block; }
        summary { font: inherit; font-size: 13px; padding: 6px 10px; width: 100%; min-width: 0; min-height: 30px; background: var(--orc-panel, #16181b); color: var(--orc-text, #c7cfca); border: 1px solid var(--orc-control-border, #757d79); border-radius: var(--orc-radius-md, 8px); cursor: var(--orc-cursor-pointer, pointer); display: flex; align-items: center; gap: 8px; text-align: left; list-style: none; }
        summary::-webkit-details-marker { display: none; }
        summary:hover, details[open] summary { border-color: var(--orc-green, #9dc76b); }
        summary[data-evals] { border-color: color-mix(in srgb, var(--yellow) 55%, var(--orc-control-border, #757d79)); }
        summary[data-evals]:hover, details[open] summary[data-evals] { border-color: var(--yellow); }
        summary .mark { width: 16px; height: 16px; }
        /* Drops the label as far as the theme font asks, as orc-select does. */
        .value { position: relative; top: var(--orc-font-sans-nudge, 0px); flex: 1; min-width: 0; min-block-size: 1lh; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        /* A preset that routes jobs: Orchestrate's mark right after the model,
           quieter than it, and the chevron still at the far end. */
        .value[data-orchestrates] { flex: 0 1 auto; }
        .orchestrates { flex: none; width: 14px; height: 14px; margin: 0 auto 0 -2px; color: var(--orc-muted-strong); }
        :host([profile-caption]) .value { color: var(--heading); font-weight: 600; }
        .evals-pill { flex: none; padding: 1px 6px; border: 1px solid color-mix(in srgb, var(--yellow) 55%, transparent); border-radius: 999px; background: color-mix(in srgb, var(--yellow) 12%, transparent); color: var(--yellow-text); font-size: 11px; font-weight: 600; line-height: 1.4; font-variant-numeric: tabular-nums; }
        /* What is switched on, after the model. The effort joins it when its slider is
           in the foot; a slider beside the pill already says it. */
        summary[data-setup] .value { flex: 0 1 auto; }
        summary[data-setup] .orchestrates { margin-right: 0; }
        .effort { position: relative; top: var(--orc-font-sans-nudge, 0px); flex: none; margin-left: -2px; white-space: nowrap; }
        .effort > span { margin-right: 4px; color: var(--orc-muted-strong); }
        .flags { display: flex; flex: none; align-items: center; gap: 4px; color: var(--orc-muted-strong); }
        .flags svg { width: 14px; height: 14px; }
        .flags .bolt { fill: var(--yellow); }
        .flags .bolt + .bolt { margin-left: -8px; }
        .flags .no-checks { color: var(--red-text, var(--heading)); }
        .chevron { flex-shrink: 0; margin-left: auto; color: var(--orc-muted-strong); }
        details[open] .chevron { transform: rotate(180deg); }
        .mark { display: inline-flex; flex: none; width: 14px; height: 14px; color: var(--heading); }
        .mark svg { width: 100%; height: 100%; }
        .panel { --panel-max-height: var(--float-max-height, min(360px, calc(100dvh - 32px))); position: absolute; z-index: 50; top: calc(100% + 8px); left: var(--panel-left, 0px); display: grid; grid-template: minmax(0, 1fr) auto / 52px minmax(0, 1fr); width: min(440px, calc(100vw - 32px)); height: auto; min-height: 0; max-height: var(--panel-max-height); background: var(--panel); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--float-shadow); overflow: hidden; }
        .panel:focus { outline: none; }
        /* Inside a scrolling list the panel would be clipped, so on a desktop it opens in the top layer; on a phone the mobile sheet owns .panel[popover]. */
        @media ${DESKTOP_MEDIA} {
          :host(:not([floating])) .panel[data-side="above"] { top: auto; bottom: calc(100% + 8px); }
          :host([floating]) details:not([data-sheet]) .panel[popover] { position: fixed; inset: auto; margin: 0; padding: 0; top: var(--float-top); left: var(--float-left); width: min(440px, calc(100vw - 32px)); height: auto; max-height: var(--panel-max-height); color: inherit; }
          :host([floating]) .panel[popover]:not(:popover-open) { display: none; }
        }
        .panel-header { display: none; }
        .rail { min-height: 0; max-height: calc(var(--panel-max-height) - var(--foot-height, 0px) - 2px); overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 0; border-right: 1px solid var(--border); background: color-mix(in srgb, var(--heading) 3%, var(--panel)); }
        .visibility { margin-top: auto; flex-shrink: 0; }
        .visibility[hidden] { display: none; }
        .visibility > svg { fill: none; }
        li.hidden-model .name { color: var(--muted-strong); }
        .rail hr { width: 28px; margin: 2px 0; border: 0; border-top: 1px solid var(--border); }
        :is(.tab, .visibility) { position: relative; display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--muted-strong); cursor: var(--orc-cursor-pointer, pointer); }
        .tab .mark, :is(.tab, .visibility) > svg { width: 20px; height: 20px; }
        .tab > svg { fill: currentColor; }
        :is(.tab, .visibility):hover { background: color-mix(in srgb, var(--heading) 7%, transparent); color: var(--heading); }
        :is(.tab, .visibility)[aria-pressed="true"] { background: color-mix(in srgb, var(--heading) 11%, transparent); color: var(--heading); }
        .tab[aria-pressed="true"]::before { content: ""; position: absolute; left: -8px; top: 8px; bottom: 8px; width: 3px; border-radius: 0 4px 4px 0; background: var(--accent); }
        .tab[data-tab="presets"] > svg { fill: none; }
        .preset-image > img { width: 100%; height: 100%; border-radius: 4px; object-fit: cover; }
        .main, .list { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; overflow: hidden; }
        .main { max-height: calc(var(--panel-max-height) - var(--foot-height, 0px) - 2px); }
        /* The launch controls a prompt box slots under the list, such as effort. */
        .foot { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 6px 10px 6px 16px; border-top: 1px solid var(--border); }
        .foot slot, .trial-actions { display: contents; }
        .foot[hidden], .foot [hidden], .panel[data-multiple] .foot slot { display: none; }
        .foot button, .trials button { border: 0; padding: 0 8px; min-height: 30px; border-radius: 6px; font: inherit; font-size: 12px; background: transparent; color: var(--text); cursor: var(--orc-cursor-pointer, pointer); }
        .foot button:enabled:hover, .trials button:enabled:hover { background: var(--accent-soft); color: var(--heading); }
        .foot button:focus-visible, .trials button:focus-visible { outline: var(--orc-focus-ring, 2px solid var(--accent)); outline-offset: -2px; }
        .foot .select-multiple, .foot .edit-rows { color: var(--accent-text); font-weight: 600; }
        .foot .select-multiple { margin-left: auto; }
        .trial-total { margin-right: auto; font-size: 12px; color: var(--muted-strong); font-variant-numeric: tabular-nums; }
        .foot .apply-trials { padding-inline: 12px; border-radius: 8px; background: var(--accent); color: var(--bg); }
        .foot .apply-trials:enabled:hover { background: color-mix(in srgb, var(--accent) 90%, var(--heading)); color: var(--bg); }
        .foot .apply-trials:focus-visible { outline-offset: 2px; }
        .foot button:disabled, .trials button:disabled { opacity: .45; cursor: not-allowed; }
        .check { display: grid; place-items: center; flex: none; width: 16px; height: 16px; border: 1px solid var(--muted-strong); border-radius: 4px; }
        .check svg { width: 14px; height: 14px; visibility: hidden; }
        [aria-checked="true"] .check { background: var(--accent); border-color: var(--accent); color: var(--bg); }
        [aria-checked="true"] .check svg { visibility: visible; }
        .row[aria-disabled="true"] { cursor: not-allowed; }
        .row[aria-disabled="true"] .check { opacity: .45; }
        .panel[data-multiple] li { flex-wrap: wrap; row-gap: 0; }
        .panel[data-multiple] li + li { margin-top: 4px; }
        .panel[data-multiple] .row { padding-block: 6px; }
        .run-count { flex: none; margin-right: 4px; color: var(--muted-strong); font-size: 12px; font-variant-numeric: tabular-nums; }
        .trials { display: flex; align-items: center; font-size: 12px; font-variant-numeric: tabular-nums; }
        .trials button { display: flex; align-items: center; justify-content: center; gap: 4px; min-width: 28px; padding: 0; }
        .trials svg { flex: none; width: 14px; height: 14px; }
        .trials [hidden] { display: none; }
        .trials b { min-width: 12px; text-align: center; font-weight: 600; }
        .effort-runs { flex: 0 0 100%; display: flex; flex-wrap: wrap; gap: 4px; padding: 0 8px 8px; animation: show-efforts .15s ease-out; }
        .effort-runs .trials { flex: 1 0 64px; border-radius: 8px; background: color-mix(in srgb, var(--panel) 60%, transparent); }
        .effort-runs .trials[data-picked] { background: var(--panel); color: var(--accent-text); }
        .effort-runs button { color: inherit; }
        .effort-runs .plus { flex: 1; }
        .trials[data-picked] .plus:disabled { opacity: 1; }
        .trials[data-picked] .plus:disabled svg { opacity: .45; }
        @keyframes show-efforts { from { opacity: 0; transform: translateY(-4px); } }
        @media ${DESKTOP_MEDIA} {
          .effort-runs:has(> :nth-child(6)) .trials { flex-basis: 30%; }
          .effort-runs:has(> :nth-child(7)) .trials { flex-basis: 24%; }
          .effort-runs .trials { position: relative; flex-direction: column; }
          .effort-runs .plus { display: grid; grid-template-columns: 1fr 14px 1fr; grid-template-rows: 20px 26px; width: 100%; gap: 0; font-size: 11px; }
          .effort-runs .plus span { grid-column: 1 / -1; align-self: end; }
          .effort-runs .plus b, .effort-runs .plus svg { grid-column: 2; justify-self: center; }
          .effort-runs [data-picked] .plus svg { grid-column: 3; }
          .effort-runs .minus { position: absolute; left: 0; bottom: 0; width: calc(50% - 7px); min-width: 0; min-height: 26px; }
        }
        .list.favourites { display: block; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--muted) transparent; }
        .list.favourites > ul { flex: none; overflow: visible; }
        .search { flex-shrink: 0; display: flex; align-items: center; gap: 8px; margin: 10px 12px 6px; padding: 0 2px 8px; border-bottom: 1px solid var(--border); color: var(--muted-strong); }
        .search:focus-within { border-bottom-color: var(--accent); }
        .search svg { width: 16px; height: 16px; flex: none; }
        .search input { flex: 1; min-width: 0; padding: 4px 0; border: 0; background: transparent; color: var(--heading); font: inherit; font-size: 14px; outline: none; }
        .search input::placeholder { color: var(--placeholder); opacity: 1; }
        .heading { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 6px 14px 4px; color: var(--muted-strong); font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
        .menu-notice { flex-shrink: 0; margin: 0 14px 6px; color: var(--muted-strong); font-size: 12px; line-height: 1.45; }
        .heading:has(.add-preset) { margin: 2px 12px 0 14px; }
        ul { position: relative; flex: 1 1 auto; min-height: 0; max-height: none; list-style: none; margin: 0; padding: 0 8px 8px; overflow-y: auto; overscroll-behavior: contain; }
        li { display: flex; align-items: center; gap: 2px; border-radius: 8px; }
        li[data-reorder] { touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
        li:hover { background: color-mix(in srgb, var(--heading) 7%, transparent); }
        li:has(.row[aria-current="true"], .row[aria-checked="true"]) { background: color-mix(in srgb, var(--accent) 14%, transparent); }
        ul.reordering, ul.reordering * { cursor: grabbing; }
        ul.reordering li:not(.dragging):not(:has(.row[aria-current="true"])):hover { background: transparent; }
        li.dragging { position: relative; z-index: 2; background: color-mix(in srgb, var(--accent) 16%, var(--panel)); outline: 1px solid color-mix(in srgb, var(--accent) 55%, var(--border)); outline-offset: -1px; }
        li.dragging:has(.row[aria-current="true"]) { background: color-mix(in srgb, var(--accent) 22%, var(--panel)); }
        .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        .row { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 8px 6px 8px 8px; border: 0; border-radius: 8px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: var(--orc-cursor-pointer, pointer); }
        .row > .model-icon { display: grid; place-items: center; width: 30px; height: 30px; flex: none; }
        .model-icon > .mark { grid-area: 1 / 1; width: 22px; height: 22px; }
        .model-icon > img { display: none; grid-area: 1 / 1; width: 30px; height: 30px; object-fit: contain; }
        .model-icon.loaded > .mark { display: none; }
        .model-icon.loaded > img { display: block; }
        .row > .mark { width: 22px; height: 22px; margin: 4px; }
        .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        .name { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--heading); font-size: 13px; font-weight: 600; }
        .name > span:first-child { white-space: normal; overflow-wrap: anywhere; }
        .meta { display: flex; align-items: center; gap: 5px; min-width: 0; color: var(--muted-strong); font-size: 12px; white-space: nowrap; overflow: hidden; }
        .meta > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        li[data-preset] .meta { white-space: normal; overflow-wrap: anywhere; }
        .meta .mark { width: 12px; height: 12px; }
        .tag { flex: none; display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px; border: 1px solid var(--border); border-radius: 999px; color: var(--text); font-size: 10.5px; font-weight: 600; line-height: 1.5; }
        .tag.new { color: var(--accent-text); background: var(--accent-soft); border-color: transparent; }
        kbd { flex: none; padding: 2px 6px; border-radius: 6px; background: color-mix(in srgb, var(--heading) 7%, transparent); color: var(--muted-strong); font-family: inherit; font-size: 11px; line-height: 1.4; }
        :is(.star, .hide-model, .configure, .add-preset) { flex: none; display: grid; place-items: center; width: 30px; height: 30px; margin-right: 4px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--muted-strong); cursor: var(--orc-cursor-pointer, pointer); }
        .add-preset { margin-right: 0; }
        :is(.star, .hide-model, .configure, .add-preset) svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; }
        .add-preset svg { width: 17px; height: 17px; stroke-width: 1.8; stroke-linecap: round; }
        :is(.star, .hide-model, .configure, .add-preset):hover { color: var(--heading); background: color-mix(in srgb, var(--heading) 8%, transparent); }
        .add-preset:disabled { opacity: .4; cursor: not-allowed; }
        .add-preset:disabled:hover { color: var(--muted-strong); background: transparent; }
        .star[aria-pressed="true"] { color: var(--yellow); }
        .star[aria-pressed="true"] svg { fill: currentColor; }
        .tab[data-tab="presets"][aria-pressed="true"] svg { fill: currentColor; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; }
        .tab[data-tab="presets"]:not([aria-pressed="true"]) svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; }
        ul + .heading { border-top: 1px solid var(--border); padding-top: 6px; margin-top: 2px; }
        .empty { margin: 18px 16px; color: var(--muted-strong); font-size: 12px; line-height: 1.5; text-align: center; overflow-wrap: anywhere; overflow-y: auto; }
        summary:focus-visible { outline: var(--orc-focus-ring, 1px solid #9dc76b); outline-offset: 1px; }
        .tab:focus-visible, .visibility:focus-visible, li:has(> .row:focus-visible), .star:focus-visible, .hide-model:focus-visible, .configure:focus-visible, .add-preset:focus-visible, .close:focus-visible { outline: var(--orc-focus-ring, 2px solid #9dc76b); outline-offset: -2px; }
        /* WebKit leaves a row that arrow keys focus by script without :focus-visible,
           so while the keyboard moves focus the panel says so and draws the ring itself. */
        .panel[data-keyboard] :is(li:has(> .row:focus), .configure:focus) { outline: var(--orc-focus-ring, 2px solid #9dc76b); outline-offset: -2px; }
        .row:focus-visible { outline: none; }
        .chevron { transition: transform .15s ease-out; }
        @media ${PHONE_MEDIA} {
          summary { min-height: 44px; }
          /* The first details toggle is asynchronous. Don't lay out a desktop
             panel or resize its foot before the sheet reaches the top layer. */
          :host(:not([inline])) details[open]:not([data-sheet]) .panel { display: none; }
        }
        details[data-sheet] {
          .panel { --top-gap: max(8px, env(safe-area-inset-top)); --bottom-gap: max(8px, env(safe-area-inset-bottom)); --left-gap: max(8px, env(safe-area-inset-left)); --right-gap: max(8px, env(safe-area-inset-right)); position: fixed; inset: auto; top: calc(var(--picker-viewport-top, 0px) + var(--top-gap)); left: var(--left-gap); margin: 0; padding: 0; display: grid; width: calc(100vw - var(--left-gap) - var(--right-gap)); height: min(520px, calc(var(--picker-viewport-height, 100dvh) - var(--top-gap) - var(--bottom-gap))); min-height: 0; max-height: none; grid-template: auto minmax(0, 1fr) auto / 52px minmax(0, 1fr); color: inherit; }
          .panel[popover]:not(:popover-open) { display: none; }
          .panel-header { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 8px 4px 14px; border-bottom: 1px solid var(--border); color: var(--heading); font-size: 14px; font-weight: 600; }
          .close { min-width: 44px; min-height: 44px; padding: 8px; border: 0; border-radius: 8px; background: transparent; color: var(--text); font: inherit; cursor: var(--orc-cursor-pointer, pointer); }
          .close:hover { background: color-mix(in srgb, var(--heading) 7%, transparent); }
          .rail, .main { max-height: none; }
          .rail { overflow-y: auto; min-height: 0; }
          :is(.tab, .visibility) { flex-shrink: 0; width: 44px; height: 44px; }
          .tab[aria-pressed="true"]::before { left: -4px; }
          .search { flex-shrink: 0; margin: 4px 10px 0; padding-bottom: 4px; }
          .search input { min-height: 44px; font-size: 16px; }
          .heading { flex-shrink: 0; }
          .heading:has(.add-preset) { margin: 2px 4px 0 14px; }
          & ul { flex: 1; padding-inline: 4px; }
          & li { gap: 0; }
          .row { min-height: 44px; padding: 5px 4px 5px 8px; gap: 6px; line-height: 1.35; }
          .row > .model-icon, .model-icon > img { width: 24px; height: 24px; }
          .row > .mark { margin: 1px; }
          .name { flex-wrap: wrap; }
          .meta { white-space: normal; overflow-wrap: anywhere; }
          & li:not([data-preset]) .meta .mark { display: none; }
          :is(.star, .hide-model, .configure, .add-preset) { width: 44px; height: 44px; margin-right: 0; }
          & kbd { display: none; }
          .foot button, .trials button { min-height: 44px; }
          .trials button { min-width: 44px; }
          .panel[data-multiple] { height: min(640px, calc(var(--picker-viewport-height, 100dvh) - var(--top-gap) - var(--bottom-gap))); }
          .effort-runs { padding-inline: 4px; }
          .effort-runs .trials { flex-basis: 130px; }
          .effort-runs .plus { padding-inline: 4px; }
          .effort-runs [data-picked] .plus { justify-content: space-between; padding-right: 10px; }
          .panel[data-multiple] .row { gap: 8px; padding-inline: 4px; }
          .panel[data-multiple] .row > :is(.model-icon, .mark) { display: none; }
          .panel[data-multiple] .foot { gap: 4px; padding-inline: 10px; }
          @media ${DESKTOP_MEDIA} {
            .panel { max-width: 600px; right: var(--right-gap); margin-inline: auto; }
          }
          /* Share one line for search and Close above a keyboard. When even
             that line would crowd out the rows, put search beside them. */
          .panel[data-compact] { grid-template-rows: minmax(0, 1fr) auto; }
          .panel[data-compact] .panel-header { position: absolute; right: 4px; top: 4px; padding: 0; border: 0; }
          .panel[data-compact] .panel-header span, .panel[data-short] .foot { display: none; }
          .panel[data-compact] .search { margin-right: 70px; }
          .panel[data-compact]:has(input:not(:placeholder-shown)) .heading { display: none; }
          @media (min-width: 540px) {
            .panel[data-short] { --top-gap: max(4px, env(safe-area-inset-top)); --bottom-gap: max(4px, env(safe-area-inset-bottom)); grid-template-columns: 52px minmax(0, 1fr) auto; }
            .panel[data-short] .panel-header { position: static; grid-area: 1 / 3; padding-inline: 4px; }
            .panel[data-short] .rail { padding-block: 1px; gap: 1px; }
            .panel[data-short] .main { display: grid; grid-template: minmax(0, 1fr) auto / 36% minmax(0, 1fr); }
            .panel[data-short] .search { align-self: center; min-width: 0; margin: 0 10px; padding-bottom: 0; }
            .panel[data-short] .menu-notice { max-height: 2.9em; overflow-y: auto; }
            .panel[data-short] .list { grid-area: 1 / 2 / -1; border-left: 1px solid var(--border); }
            .panel[data-short] .row { padding-block: 4px; }
          }
        }
        /* The home fan keeps the same list and launch options in the composer. */
        :host([inline]) :is(summary, .panel-header, kbd) { display: none; }
        :host([inline]) .tab::before { display: none; }
        :host([inline]) .panel {
          position: static; width: 100%; height: auto; max-height: none;
          /* Search and three and a half models on every tab: the cut row says
             the list scrolls, and Build stays put when the tab changes. */
          grid-template: 222px auto / 56px minmax(0, 1fr);
          border: 0; border-top: 1px solid var(--border); border-radius: 0;
          background: transparent; box-shadow: none;
        }
        :host([inline]) :is(.main, .rail) { max-height: none; }
        :host([inline]) .rail {
          align-items: center; padding: 6px 0; gap: 2px; border: 0; background: none;
          overflow-x: hidden; scrollbar-width: thin;
        }
        :host([inline]) .tab { flex-shrink: 0; }
        .foot-gap { display: none; }
        /* The gap and the height hold Build in place for a model without effort levels. */
        :host([inline]) .foot { min-height: 45px; padding: 8px 14px 2px 10px; gap: 6px 8px; }
        :host([inline]) .panel:not([data-multiple]) .foot-gap { display: block; flex: 1; }
        :host([inline]) .foot .select-multiple { margin-left: 0; }
        :host([inline]) .list:not(.favourites) .heading { display: none; }
        :host([inline]) .row { padding-block: 6px; line-height: 1.35; }
        :host([inline]) .row .name { font-size: 14px; }
        :host([inline]) .search { margin: 6px 12px 4px; padding-bottom: 4px; }
        :host([inline]) .row[aria-current=true]::after {
          content: ""; width: 5px; height: 10px; margin: 0 5px; flex: none;
          border: solid var(--accent-text); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg);
        }
        @media ${PHONE_MEDIA} {
          :host([inline]) .foot { padding: 8px 10px 10px; }
          /* Select multiple and the launch buttons always take the second row,
             whichever options the model offers in the first. */
          :host([inline]) .panel:not([data-multiple]) .foot { min-height: 119px; align-content: flex-end; }
          :host([inline]) .panel:not([data-multiple]) .foot-gap { display: none; }
          :host([inline]) .panel:not([data-multiple]) .foot::before { content: ""; order: 1; flex: 0 0 100%; margin-top: -6px; }
          :host([inline]) .foot .select-multiple { order: 1; margin-left: auto; }
          :host([inline]) ::slotted([slot="foot-end"]) { order: 1; }
          :host([inline]) .search { margin: 0 4px 4px; }
          :host([inline]) ul { padding-inline: 0; }
          :host([inline]) .row { gap: 5px; padding-inline: 4px; }
          :host([inline]) .row > :is(.model-icon, .mark) { display: none; }
          :host([inline]) .name > span:first-child { white-space: normal; overflow-wrap: anywhere; }
        }
        @media (forced-colors: active) {
          .list.favourites { scrollbar-color: auto; }
          .tab[aria-pressed="true"], .row[aria-current="true"] { outline: 2px solid Highlight; }
          li.dragging { outline: 2px solid Highlight; }
          summary[data-evals] { border-color: Highlight; }
          .star[aria-pressed="true"] svg { fill: Highlight; }
          .add-preset:disabled, .trials button:disabled, .foot button:disabled { color: GrayText; opacity: 1; }
          [aria-checked="true"] .check { border-color: Highlight; }
        }
      </style>
      <span class="sr-only" role="status" aria-live="polite"></span>
      <details part="control">
        <summary part="trigger"></summary>
        <!-- WebKit does not focus a clicked button, so without tabindex a click on
             the rail drops focus to the page and ⌘1–⌘9 never reach onKeydown. -->
        <div class="panel" part="panel" role="dialog" aria-label="Choose agent and model" tabindex="-1">
          <div class="panel-header" part="header"><span>Agent and model</span><button type="button" class="close" part="close" aria-label="Close model picker">Close</button></div>
          <div class="rail" part="rail" role="group" aria-label="Categories"></div>
          <div class="main">
            <label class="search" part="search">${SEARCH}<input part="input" type="search" placeholder="Search models and profiles…" aria-label="Search models and profiles" autocomplete="off" spellcheck="false"></label>
            <p class="menu-notice" part="notice" hidden></p>
            <div class="list" part="list"></div>
          </div>
          <div class="foot" part="foot" hidden>
            <slot name="foot-start"></slot>
            <span class="foot-gap"></span>
            <slot name="foot"></slot>
            <button type="button" class="select-multiple" hidden>Select multiple</button>
            <slot name="foot-end"></slot>
            <div class="trial-actions" hidden>
              <span class="trial-total" role="status"></span>
              <button type="button" class="cancel-trials">Cancel</button>
              <button type="button" class="edit-rows">Edit as rows</button>
              <button type="button" class="apply-trials">Set up evals</button>
            </div>
          </div>
        </div>
      </details>`;
    this.details = this.shadowRoot.querySelector('details');
    this.panel = this.shadowRoot.querySelector('.panel');
    this.foot = this.shadowRoot.querySelector('.foot');
    const footSlot = this.foot.querySelector('slot[name="foot"]');
    const launchSlots = [...this.foot.querySelectorAll('slot[name="foot-start"], slot[name="foot-end"]')];
    const filled = slot => slot.assignedElements().some(field => !field.hidden);
    this.hasFoot = () => filled(footSlot);
    this.selectMultiple = this.foot.querySelector('.select-multiple');
    this.trialActions = this.foot.querySelector('.trial-actions');
    this.applyTrials = this.foot.querySelector('.apply-trials');
    this.selectMultiple.onclick = () => this.setMultiple(true);
    this.foot.querySelector('.cancel-trials').onclick = () => this.setMultiple(false);
    this.editRows = this.foot.querySelector('.edit-rows');
    this.editRows.onclick = () => this.choose({ editRows: true });
    this.applyTrials.onclick = () => this.choose({ candidates: this.trials });
    this.syncFoot = () => {
      const allowed = this.hasAttribute('allow-evals');
      this.toggleAttribute('data-selecting-multiple', this.inline && !!this.trials);
      this.foot.hidden = !allowed && !this.hasFoot() && !launchSlots.some(filled);
      this.selectMultiple.hidden = !allowed || !!this.trials;
      this.selectMultiple.textContent = this.state.evals ? 'Edit candidates' : 'Select multiple';
      this.trialActions.hidden = !this.trials;
      this.applyTrials.textContent = this.state.evals ? 'Apply changes' : 'Set up evals';
      this.updatePresentation();
    };
    for (const slot of [footSlot, ...launchSlots]) slot.addEventListener('slotchange', this.syncFoot);
    this.footFields = new MutationObserver(this.syncFoot);
    this.footSize = new ResizeObserver(() => this.updatePresentation());
    this.mobileMedia = matchMedia(PHONE_MEDIA);
    this.floatSide = null;
    this.updatePresentation = () => {
      if (!this.details.open || this.inline) return;
      const viewportTop = window.visualViewport?.offsetTop || 0;
      const viewportHeight = window.visualViewport?.height || window.innerHeight;
      // An iPad keeps the desktop shell even when the keyboard leaves less
      // than one panel's height. Use the safe-area sheet instead of the anchor.
      const compact = document.documentElement.hasAttribute('data-phone-keyboard') && viewportHeight < FLOAT_MAX_HEIGHT;
      const sheet = this.mobileMedia.matches || compact;
      this.details.toggleAttribute('data-sheet', sheet);
      this.panel.toggleAttribute('data-compact', compact);
      // Below this there's no room for a wrapped foot and a full result. The
      // foot returns as soon as the keyboard goes down, even after a tap pick.
      this.panel.toggleAttribute('data-short', compact && viewportHeight < 280);
      this.searchInput.placeholder = compact ? 'Search…' : sheet && this.offersPresets
        ? 'Models or profiles…' : `${this.searchInput.getAttribute('aria-label')}…`;
      if (sheet) {
        delete this.panel.dataset.side;
        this.panel.style.removeProperty('--panel-left');
        this.panel.style.removeProperty('--float-max-height');
        this.panel.style.setProperty('--picker-viewport-top', `${viewportTop}px`);
        this.panel.style.setProperty('--picker-viewport-height', `${viewportHeight}px`);
        // The composer can establish a fixed-position containing block; the top
        // layer keeps the phone sheet bounded by the viewport instead.
        this.setPopover(true);
      } else {
        const floating = this.hasAttribute('floating');
        if (!floating) this.setPopover(false);
        const anchor = this.shadowRoot.querySelector('summary').getBoundingClientRect();
        const labelId = floating ? this.getAttribute('aria-labelledby') : null;
        const labelBox = labelId ? this.getRootNode()?.getElementById?.(labelId)?.getBoundingClientRect() : null;
        const anchorTop = labelBox && labelBox.bottom <= anchor.top + 4 && labelBox.top >= anchor.top - 32
          ? labelBox.top
          : anchor.top;
        const viewportLeft = window.visualViewport?.offsetLeft || 0;
        const viewportWidth = window.visualViewport?.width || window.innerWidth;
        const width = Math.min(440, viewportWidth - 32);
        const spaceBelow = Math.max(0, viewportTop + viewportHeight - anchor.bottom - 16);
        const spaceAbove = Math.max(0, anchorTop - viewportTop - 16);
        // The pill's right edge moves as its settings change under the pointer, so a panel with a foot hangs from its left.
        const wantedLeft = this.foot.hidden ? anchor.right - width : anchor.left;
        const floatLeft = Math.max(viewportLeft + 16, Math.min(wantedLeft, viewportLeft + viewportWidth - width - 16));
        if (floating) {
          this.panel.style.setProperty('--float-left', `${floatLeft}px`);
          this.setPopover(true);
        }
        // The foot adds its own height, so it never costs the list a row.
        const footHeight = this.foot.offsetHeight;
        const cap = (this.trials ? MULTIPLE_MAX_HEIGHT : FLOAT_MAX_HEIGHT) + footHeight;
        this.panel.style.setProperty('--foot-height', `${footHeight}px`);
        this.panel.style.setProperty('--float-max-height', `${cap}px`);
        const natural = this.panel.offsetHeight;
        let side = this.floatSide || 'below';
        if (side === 'below' && natural > spaceBelow && spaceAbove > spaceBelow) side = 'above';
        else if (side === 'above' && natural > spaceAbove && spaceBelow > spaceAbove) side = 'below';
        this.floatSide = side;
        const available = side === 'below' ? spaceBelow : spaceAbove;
        const sideCap = Math.max(0, Math.min(cap, Math.floor(available)));
        this.panel.style.setProperty('--float-max-height', `${sideCap}px`);
        this.panel.dataset.side = side;
        if (floating) {
          const height = this.panel.offsetHeight;
          const top = side === 'below'
            ? Math.min(anchor.bottom + 8, viewportTop + viewportHeight - 8 - height)
            : Math.max(viewportTop + 8, anchorTop - 8 - height);
          this.panel.style.setProperty('--float-left', `${Math.round(floatLeft)}px`);
          this.panel.style.setProperty('--float-top', `${Math.round(Math.max(viewportTop + 8, top))}px`);
        } else {
          const hostRect = this.getBoundingClientRect();
          const desiredLeft = Math.max(viewportLeft + 16, Math.min(anchor.left, viewportLeft + viewportWidth - width - 16));
          this.panel.style.setProperty('--panel-left', `${Math.round(desiredLeft - hostRect.left)}px`);
        }
      }
    };
    this.searchInput = this.shadowRoot.querySelector('input');
    this.noticeEl = this.shadowRoot.querySelector('.menu-notice');
    this.details.addEventListener('toggle', () => {
      this.toggleAttribute('data-panel-open', this.details.open);
      if (!this.details.open) {
        this.cancelDrag?.();
        this.preparedOpen = false;
        this.resetPresentation();
        const picked = Boolean(this.picked);
        this.picked = false;
        this.dispatchEvent(new CustomEvent('orc-picker-closed', { detail: { picked } }));
        return;
      }
      if (!this.preparedOpen) this.prepareOpen();
    });
    this.searchInput.addEventListener('input', () => {
      this.query = this.searchInput.value.trim().toLowerCase();
      this.shadowRoot.querySelector('.list').scrollTop = 0;
      this.renderList();
    });
    this.dragging = null;
    this.cancelDrag = null;
    this.paintAfterDrag = false;
    this.dropClick = false;
    this.syncModelIcons = bindModelIcons(this.shadowRoot);
    this.shadowRoot.addEventListener('pointerdown', event => this.onPointerDown(event));
    this.shadowRoot.addEventListener('click', event => this.onClick(event));
    this.shadowRoot.addEventListener('keydown', event => this.onKeydown(event));
    this.closeOutside = event => {
      if (!this.inline && !event.composedPath().includes(this)) this.close();
    };
    this.onViewportScroll = event => {
      if (!this.details.open) return;
      if (event.target === this.panel || this.shadowRoot.contains(event.target)) return;
      this.updatePresentation();
    };
  }

  static get observedAttributes() { return ['presets', 'profile-caption', 'allow-evals']; }

  attributeChangedCallback(name) {
    if (name === 'allow-evals') {
      if (this.trials && this.inline) this.setMultiple(false);
      else if (this.trials) this.close(true);
      this.syncFoot();
      return;
    }
    this.drawnPresetsKey = this.presetsKey();
    if (this.selected) this.renderSummary();
    if (this.details.open) this.redrawKeepingFocus();
  }

  _upgradeProp(prop) {
    if (Object.prototype.hasOwnProperty.call(this, prop)) {
      const value = this[prop];
      delete this[prop];
      this[prop] = value;
    }
  }

  connectedCallback() {
    this._upgradeProp('planMode');
    this._upgradeProp('selection');
    this._upgradeProp('setup');
    this._upgradeProp('menuNotice');
    this.unsubscribeCatalog = subscribeModelCatalog(() => {
      this.renderSummary();
      if (this.details.open) this.redrawKeepingFocus({ listOnly: true });
    });
    // The package says so whenever its rules are read again, changed or not,
    // and redrawing an open panel takes keyboard focus from its row.
    this.drawnPresetsKey = this.presetsKey();
    this.unsubscribePresets = subscribeLaunchPresets(() => {
      const key = this.presetsKey();
      if (key === this.drawnPresetsKey) return;
      if (this.dragging) {
        this.paintAfterDrag = true;
        return;
      }
      this.drawnPresetsKey = key;
      this.renderSummary();
      if (!this.details.open) return;
      if (!this.tabPicked && !this.query && this.presets().length > 1) this.tab = 'presets';
      this.redrawKeepingFocus();
    });
    this.drawnAgentsKey = this.agentsKey();
    this.onPluginsChanged = () => {
      const key = this.agentsKey();
      if (key === this.drawnAgentsKey) return;
      const before = new Set(this.drawnAgentsKey ? this.drawnAgentsKey.split(',') : []);
      const added = key.split(',').some(id => id && !before.has(id));
      this.drawnAgentsKey = key;
      this.renderSummary();
      if (this.details.open) this.redrawKeepingFocus();
      if (added) syncModelCatalog();
    };
    globalThis.addEventListener?.('orc-plugins-changed', this.onPluginsChanged);
    syncModelCatalog();
    document.addEventListener('pointerdown', this.closeOutside);
    document.addEventListener('focusin', this.closeOutside);
    this.mobileMedia.addEventListener('change', this.updatePresentation);
    this.footFields.observe(this, { subtree: true, attributeFilter: ['hidden'] });
    this.footSize.observe(this.foot);
    this.syncFoot();
    window.addEventListener('resize', this.updatePresentation);
    window.addEventListener('scroll', this.onViewportScroll, { capture: true, passive: true });
    window.visualViewport?.addEventListener('resize', this.updatePresentation);
    window.visualViewport?.addEventListener('scroll', this.updatePresentation);
  }

  disconnectedCallback() {
    this.cancelDrag?.();
    this.unsubscribeCatalog?.();
    this.unsubscribePresets?.();
    globalThis.removeEventListener?.('orc-plugins-changed', this.onPluginsChanged);
    this.resetPresentation();
    document.removeEventListener('pointerdown', this.closeOutside);
    document.removeEventListener('focusin', this.closeOutside);
    this.mobileMedia.removeEventListener('change', this.updatePresentation);
    this.footFields.disconnect();
    this.footSize.disconnect();
    window.removeEventListener('resize', this.updatePresentation);
    window.removeEventListener('scroll', this.onViewportScroll, { capture: true });
    window.visualViewport?.removeEventListener('resize', this.updatePresentation);
    window.visualViewport?.removeEventListener('scroll', this.updatePresentation);
  }

  set selection(state) {
    // The composer hands the same state over whenever anything nearby is
    // read again, and redrawing an open panel takes focus from its row.
    const same = this.selected && this.agentsKey() === this.drawnAgentsKey && JSON.stringify(state) === JSON.stringify(this.state);
    this.selected = true;
    this.state = { ...state };
    if (same) return;
    this.syncFoot();
    this.renderSummary();
    if (this.details.open) this.redrawKeepingFocus();
  }

  // What the controls in the foot are set to (launchSetup in launch-selection.js),
  // for the pill to name. A picker nothing sets it on names the model alone.
  set setup(value) {
    if (JSON.stringify(value) === JSON.stringify(this._setup)) return;
    this._setup = value;
    if (this.selected) this.renderSummary();
  }

  get setup() { return this._setup; }

  get panelOpen() { return this.details.open; }

  get inline() { return this.hasAttribute('inline'); }

  openInline() {
    if (this.panelOpen) this.close();
    this.setAttribute('inline', '');
    this.panel.setAttribute('role', 'group');
    this.open();
  }

  focusSearch() {
    (this.mobileMedia.matches && !this.inline ? this.panel : this.searchInput).focus({ preventScroll: true });
  }

  // Whether Start writes a plan or runs Design first. The composer sets it
  // to 'plan', 'design', or '', and on a preset with a matching route the pill
  // names the model the prompt goes to first. Kept out of `selection`, which
  // the launch state owns.
  set planMode(value) {
    const next = value === 'design' || value === 'plan' ? value : '';
    if (next === this.planMode) return;
    this._planMode = next;
    if (this.selected) this.renderSummary();
  }

  get planMode() { return this._planMode || ''; }

  set menuNotice(value) {
    const next = typeof value === 'string' ? value.trim() : '';
    this._menuNotice = next;
    if (!this.noticeEl) return;
    this.noticeEl.textContent = next;
    this.noticeEl.hidden = !next;
  }

  get menuNotice() { return this._menuNotice || ''; }

  get agent() { return this.state.agent; }

  get value() { return this.state.model || undefined; }

  // One model, a profile, a list of candidates or a request to edit the rows.
  get choice() { return this._choice || {}; }

  setPopover(show) {
    // Older WebKit also rejects the :popover-open selector itself.
    if (!this.panel.showPopover) return;
    if (show) this.panel.setAttribute('popover', 'manual');
    if (this.panel.matches(':popover-open') !== show) {
      if (show) this.panel.showPopover();
      else this.panel.hidePopover();
    }
    if (!show) this.panel.removeAttribute('popover');
  }

  resetPresentation() {
    if (this.trials) {
      this.trials = null;
      delete this.panel.dataset.multiple;
      this.syncFoot();
    }
    this.floatSide = null;
    delete this.details.dataset.sheet;
    delete this.panel.dataset.compact;
    delete this.panel.dataset.short;
    this.searchInput.placeholder = `${this.searchInput.getAttribute('aria-label')}…`;
    delete this.panel.dataset.side;
    this.panel.style.removeProperty('--picker-viewport-top');
    this.panel.style.removeProperty('--picker-viewport-height');
    this.panel.style.removeProperty('--float-max-height');
    this.panel.style.removeProperty('--float-top');
    this.panel.style.removeProperty('--float-left');
    this.panel.style.removeProperty('--panel-left');
    this.panel.style.removeProperty('--foot-height');
    this.setPopover(false);
  }

  // A checked run must be removable even if its model is normally hidden.
  canConceal(entry) {
    return entry.kind === 'model' && modelIsHidden(entry.agent, entry.model)
      && !this.trials?.some(row => sameEvalsPick(row, entry));
  }

  // Setting details.open = true queues toggle asynchronously; preparing synchronously in
  // open() and skipping that queued turn keeps immediate tab clicks from being overwritten.
  starredModels() {
    return this.agentOptions().flatMap(([agent]) => (this.state.catalogue?.models || launchModels())[agent]
      .map(([model, label, caption, glyph]) => ({ kind: 'model', agent, model, label, caption, glyph }))
      .filter(entry => modelIsPinned(entry.agent, entry.model) && (this.showHidden || !this.canConceal(entry))));
  }

  hasFavourites() {
    return this.presets().length > 0 || this.starredModels().length > 0;
  }

  prepareOpen() {
    syncModelCatalog();
    this.preparedOpen = true;
    this.floatSide = null;
    this.showHidden = false;
    this.query = this.searchInput.value = '';
    const available = this.agentOptions().map(([id]) => id);
    const fallback = available.includes(this.state.agent) ? this.state.agent : available[0] || this.state.agent;
    // Favourites groups Swarm profiles and starred models first when either exists.
    this.tab = (!this.inline || this.state.preset) && this.hasFavourites() ? 'presets' : fallback;
    this.tabPicked = this.inline;
    this.shadowRoot.querySelector('.list').scrollTop = 0;
    this.renderPanel();
    this.updatePresentation();
    this.focusSearch();
    if (this.inline) {
      const row = this.shadowRoot.querySelector('.row[aria-current=true]');
      const list = row?.closest('.favourites') || row?.closest('ul');
      if (list) list.scrollTop += Math.max(0, row.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom);
      this.searchInput.scrollIntoView({ block: 'nearest' });
    }
  }

  open() {
    if (!this.inline && this.inlineOpener?.()) return;
    const wasOpen = this.details.open;
    this.details.open = true;
    if (!wasOpen) this.prepareOpen();
    else this.focusSearch();
  }

  toggle() {
    if (this.details.open) this.close(true);
    else this.open();
  }

  close(restoreFocus = false) {
    if (!this.details.open) return;
    this.cancelDrag?.();
    this.preparedOpen = false;
    this.resetPresentation();
    delete this.panel.dataset.keyboard;
    this.details.open = false;
    if (this.inline) {
      this.removeAttribute('inline');
      this.panel.setAttribute('role', 'dialog');
    } else if (restoreFocus) this.shadowRoot.querySelector('summary').focus({ preventScroll: true });
  }

  // `keepOpen` leaves the panel up while the pick has controls in the foot to set.
  choose(choice, { keepOpen = false } = {}) {
    if (this.inline && this.trials) this.setMultiple(false);
    keepOpen &&= Boolean(this.querySelector(':scope > [slot="foot"]'));
    this._choice = choice;
    this.picked = !this.inline && keepOpen;
    if (!this.inline && !keepOpen) this.close(true);
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    if (!this.inline && keepOpen && !this.hasFoot()) this.close(true);
  }

  agentOptions() {
    if (this.state.catalogue) return this.state.catalogue.options;
    return ncAgentOptions(this.state.externalRuns && !this.trials).filter(([agent]) => !this.state.hidden?.includes(agent));
  }

  agentsKey() { return this.agentOptions().map(([id]) => id).join(','); }

  // The presets this picker lists: only a picker whose launch can orchestrate
  // (`presets`) offers them, and only while a package provides some. During
  // Evals only the candidates can use profiles. The judge orchestrates nothing.
  get offersPresets() { return this.hasAttribute('presets') && (!this.state.evals || !!this.trials); }

  presets() {
    return this.offersPresets
      ? (this.state.catalogue?.presets || launchPresets()).filter(preset => !preset.sleeping)
      : [];
  }

  // Which preset is chosen comes with the selection: the composer's and each
  // Evals candidate's picker have their own.
  presetsKey() { return JSON.stringify(this.presets()); }

  entries({ includeHidden = this.showHidden } = {}) {
    const presets = this.presets().map(preset => ({ kind: 'preset', ...preset, label: preset.name }));
    const all = this.agentOptions().flatMap(([agent]) => {
      const models = (this.state.catalogue?.models || launchModels())[agent]
        .map(([model, label, caption, glyph]) => ({ kind: 'model', agent, model, label, caption, glyph }))
        .filter(entry => includeHidden || !this.canConceal(entry));
      // Pinned models lead their agent's list, each group in catalogue order.
      return [...models.filter(entry => modelIsPinned(agent, entry.model)), ...models.filter(entry => !modelIsPinned(agent, entry.model))];
    });
    if (this.query) {
      const matches = entry => [entry.label, entry.kind === 'preset' ? this.presetCaption(entry) : entry.caption, entry.agent && agentLabel(entry.agent)].join(' ').toLowerCase().includes(this.query);
      return [...presets, ...all].filter(matches);
    }
    if (this.tab === 'presets') {
      return [...presets, ...all.filter(entry => modelIsPinned(entry.agent, entry.model))];
    }
    return all.filter(entry => entry.agent === this.tab);
  }

  isCurrent(entry) {
    const { agent, model, preset } = this.state;
    if (entry.kind === 'preset') return Boolean(preset) && entry.id === preset;
    if (this.hasAttribute('profile-caption') && preset) return false;
    return entry.agent === agent && entry.model === model;
  }

  modelEntryFor(agent, model) {
    if (!agent) return null;
    const found = this.state.catalogue?.models?.[agent]?.find(([id]) => id === model);
    return found || modelEntry(agent, model);
  }

  modelNameFor(agent, model, explicitName = '') {
    if (explicitName) return explicitName;
    return this.modelEntryFor(agent, model)?.[1] || model || agentLabel(agent);
  }

  profileWorkers(entry) {
    return [entry.reviewer?.name && `${entry.reviewer.name} reviews`,
      entry.workers > 0 && `${entry.workers} ${entry.workers === 1 ? 'worker' : 'workers'}`].filter(Boolean).join(' · ');
  }

  presetCaption(entry) {
    if (entry.caption) return entry.caption;
    if (!entry.lead) return 'No Orchestrator yet';
    const leadName = this.modelNameFor(entry.lead.agent, entry.lead.model, entry.lead.name);
    const tasks = (entry.implementer
      ? ` · ${this.modelNameFor(entry.implementer.agent, entry.implementer.model, entry.implementer.name)} writes code` : '')
      + (entry.reviewer?.name ? ` · ${entry.reviewer.name} reviews` : '');
    if (entry.planner) {
      const plannerName = this.modelNameFor(entry.planner.agent, entry.planner.model, entry.planner.name);
      return entry.planner.agent === entry.lead.agent && entry.planner.model === entry.lead.model
        ? `${plannerName} plans and coordinates${tasks}`
        : `${plannerName} plans · ${leadName} coordinates${tasks}`;
    }
    const parts = [
      leadName,
      launchTakesEffort({ agent: entry.lead.agent, model: entry.lead.model }) && effortLabel(entry.lead.effort),
      fastLabel(launchFastChoice(entry.lead)),
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') + tasks : 'No Orchestrator yet';
  }

  renderSummary() {
    if (this.state.automaticLabel) {
      const summary = this.shadowRoot.querySelector('summary');
      summary.removeAttribute('aria-label');
      summary.innerHTML = `<span class="value" part="value">${esc(this.state.automaticLabel)}</span>${CHEVRON}`;
      return;
    }
    // `action-label` makes the trigger a plain button that adds a model rather
    // than one that shows which is chosen.
    const action = this.getAttribute('action-label');
    if (action) {
      this.shadowRoot.querySelector('summary').textContent = action;
      return;
    }
    const { agent, model, fast, evals, orchestration } = this.state;
    const entry = this.modelEntryFor(agent, model);
    const label = entry?.[1] || model || agentLabel(agent);
    // The pill always names the model that runs first: on a preset, its
    // lead's, its planner's while Start plans, or its design model (falling
    // back to its planner) while Start designs. The preset's name stays in the
    // panel and the title, never the pill. A preset that routes jobs adds
    // Orchestrate's mark (the label and title say "Orchestrate") — except where
    // `profile-caption` places the Swarm mark and profile name directly below.
    const preset = this.state.preset ? this.presets().find(entry => entry.id === this.state.preset) || null : null;
    const presetOrchestrates = Boolean(preset && preset.orchestrates !== false && orchestration);
    const mode = !evals ? this.planMode : '';
    const first = mode === 'design' ? (preset?.design || preset?.planner || null)
      : mode === 'plan' ? (preset?.planner || null)
      : null;
    const profileCaption = this.hasAttribute('profile-caption') && Boolean(preset) && !evals && !first;
    const showSwarmGlyph = !profileCaption && presetOrchestrates;
    const firstName = first ? this.modelNameFor(first.agent, first.model, first.name) : '';
    const setup = this.setup;
    const effort = effortLabel(setup?.effort);
    const speed = setup ? setup.fast : fast;
    const firstEffort = setup ? effort : mode === 'design' ? effortLabel(first?.effort) : '';
    const firstVerb = mode === 'design' ? 'designed' : 'planned';
    const firstNamed = first ? (firstEffort ? `${firstName} (${firstEffort})` : firstName) : '';
    const shown = first
      ? [this.hasAttribute('show-agent') && agentLabel(first.agent), firstName].filter(Boolean).join(' · ')
      : [(this.hasAttribute('show-agent') || harnessFor(agent)?.externalRun) && agentLabel(agent), label].filter(Boolean).join(' · ');
    const summaryIcon = agentMarkHtml(first ? first.agent : agent);
    const summary = this.shadowRoot.querySelector('summary');
    // During Evals the composer's own model only compares the candidates.
    summary.toggleAttribute('data-evals', Boolean(evals));
    const rolePill = evals ? '<span class="evals-pill">Judge</span>' : '';
    summary.innerHTML = `${summaryIcon}<span class="value" part="value"${!profileCaption && presetOrchestrates ? ' data-orchestrates' : ''}>${esc(shown)}</span>${showSwarmGlyph ? ORCHESTRATES : ''}${rolePill}${this.setupHtml()}${CHEVRON}`;
    summary.toggleAttribute('data-setup', Boolean(setup));
    // Said after the model: the effort, unless it already follows the planner's name, and what is on.
    const facts = setup ? [effort && !first && `${effort} effort`, speed && `${fastLabel(speed)} mode`,
      ...this.setupFlags().map(([about]) => about), setup.account && `Account ${setup.account}`].filter(Boolean) : [];
    const spokenFacts = facts.map(fact => `, ${fact.charAt(0).toLowerCase()}${fact.slice(1)}`).join('');
    const spokenSpeed = !setup && speed ? `, ${fastLabel(speed).toLowerCase()} mode` : '';
    const profileWorkers = profileCaption ? this.profileWorkers(preset) : '';
    summary.setAttribute('aria-label', !agent ? 'Agent and model: none connected'
      : (evals
        ? `Judge agent and model: ${agentLabel(agent)}, ${label}`
        : profileCaption
          ? `Build with ${label}, ${preset.name} profile${profileWorkers ? `, ${profileWorkers}` : ''}${spokenSpeed}`
          : first
            ? `Agent and model: ${firstVerb} by ${firstNamed} on ${agentLabel(first.agent)}, built by ${label} on ${agentLabel(agent)}${spokenSpeed}${presetOrchestrates ? ', Orchestrate' : ''}, ${preset.name} preset`
            : `Agent and model: ${agentLabel(agent)}, ${label}${presetOrchestrates ? ', Orchestrate' : ''}${spokenSpeed}${preset ? `, ${preset.name} preset` : ''}`) + spokenFacts);
    const about = !agent ? '' : [agentLabel(agent), label, entry?.[2]].filter(Boolean).join(' · ');
    // A preset with routed jobs plans and delegates; a lead-only preset or
    // plain model launches without Orchestrate.
    const led = first ? `${firstVerb} by ${firstNamed}, built by ${about}` : `led by ${about}`;
    const title = evals ? `Judge: ${about}. Compares the candidates and writes the report.`
      : profileCaption ? `${about} · ${preset.name} profile${profileWorkers ? ` · ${profileWorkers}` : ''}`
      : preset ? (presetOrchestrates
        ? `${preset.name}: Orchestrate, ${led}. Pick a model instead to launch without Orchestrate.`
        : `${preset.name}: ${first ? led : about}. No jobs are routed, so this preset launches without Orchestrate.`)
      : about;
    summary.title = !title || !facts.length ? title
      : title.endsWith('.') ? `${title} ${facts.join(', ')}.` : [title, ...facts].join(' · ');
  }

  // What the foot has switched on besides Fast, each with its words and its icon.
  setupFlags() {
    const { skipsPermissions, timeLimit, cloud } = this.setup;
    return [
      skipsPermissions && ['Permission checks skipped', NO_CHECKS],
      timeLimit && [`Time limit ${timeLimitName(timeLimit)}`, CLOCK],
      cloud && [cloud, CLOUD],
    ].filter(Boolean);
  }

  setupHtml() {
    if (!this.setup) return '';
    const bolts = { true: 1, ultrafast: 2 }[this.setup.fast] || 0;
    const icons = boltIcon('class="bolt"').repeat(bolts) + this.setupFlags().map(([, icon]) => icon).join('');
    const effort = this.querySelector(':scope > [slot="foot"] orc-effort-slider') && effortLabel(this.setup.effort);
    return (effort ? `<span class="effort" part="effort"><span aria-hidden="true">·</span>${esc(effort)}</span>` : '')
      + (icons ? `<span class="flags" part="flags">${icons}</span>` : '');
  }

  redrawKeepingFocus({ listOnly = false } = {}) {
    const held = this.shadowRoot.activeElement;
    const kind = held?.classList?.[0];
    const effort = held?.closest('.trials')?.dataset.effort;
    let index = held?.dataset.index;
    const entry = this.visible?.[index];
    const tab = held?.dataset?.tab;
    const list = this.shadowRoot.querySelector('.list');
    const scroller = () => (list.classList.contains('favourites') ? list : list.querySelector('ul'));
    const shownTab = this.tab, scrolled = scroller()?.scrollTop;
    if (listOnly) this.renderList();
    else this.renderPanel();
    if (scrolled && this.tab === shownTab && scroller()) scroller().scrollTop = scrolled;
    if (!held || (held.isConnected && !held.hidden)) return;
    // A model can move to a different index when the catalogue changes.
    if (entry) {
      const movedTo = this.visible.findIndex(other => sameEvalsPick(entryChoice(other), entryChoice(entry)));
      if (entry.kind === 'model' && (kind === 'star' || kind === 'hide-model')) {
        // Follow the model, or the next action in its place if it left the list.
        const action = list.querySelector(`.${kind}[data-index="${movedTo < 0 ? index : movedTo}"]`);
        const fallback = kind === 'hide-model' ? '.visibility:not([hidden])' : '.tab[aria-pressed="true"]';
        this.focusRow(action || this.shadowRoot.querySelector(fallback) || this.panel);
        return;
      }
      index = movedTo < 0 ? undefined : movedTo;
    }
    const group = effort ? `[data-effort="${CSS.escape(effort)}"] ` : '';
    const selector = tab ? `.tab[data-tab="${tab}"]` : ['add-preset', 'visibility'].includes(kind) ? `.${kind}:not([hidden])` : kind && index !== undefined ? `${group}.${kind}[data-index="${index}"]` : '';
    ((selector && this.shadowRoot.querySelector(selector)) || this.searchInput).focus({ preventScroll: true });
  }

  renderPanel() {
    const options = this.agentOptions();
    this.drawnAgentsKey = options.map(([id]) => id).join(',');
    const available = options.map(([id]) => id);
    const hasFav = this.hasFavourites();
    if (this.tab === 'presets' ? !hasFav : !available.includes(this.tab)) {
      this.tab = available.includes(this.state.agent) ? this.state.agent : available[0] || 'presets';
    }
    const judging = Boolean(this.state.evals);
    const offersPresets = this.offersPresets;
    this.panel.setAttribute('aria-label', this.trials ? 'Choose Evals candidates' : judging ? 'Choose the judge' : offersPresets ? 'Choose a model or Swarm profile' : 'Choose a model');
    this.shadowRoot.querySelector('.panel-header > span').textContent = this.trials ? 'Evals candidates' : judging ? 'Judge' : offersPresets ? 'Model or profile' : 'Model';
    this.searchInput.setAttribute('aria-label', offersPresets ? 'Search models and profiles' : 'Search models');
    const tabs = [...hasFav ? [['presets', 'Favourites']] : [], ...options];
    this.shadowRoot.querySelector('.rail').innerHTML = tabs.map(([tab, label], index) => `
      ${hasFav && index === 1 ? '<hr>' : ''}
      <button type="button" class="tab" data-tab="${tab}" aria-label="${label}" title="${esc(label)}">
        ${tab === 'presets' ? STAR : agentMarkHtml(tab)}
      </button>`).join('') + `<button type="button" class="visibility" aria-label="Show hidden models" title="Show hidden models" aria-pressed="false">${EYE}</button>`;
    this.renderList();
  }

  renderList() {
    if (!this.dragging) this.cancelDrag?.();
    const visibility = this.shadowRoot.querySelector('.visibility');
    // The eye only shows while this list has hidden models for it to reveal or conceal.
    const hasHidden = this.entries({ includeHidden: true }).some(entry => this.canConceal(entry));
    if (visibility) {
      visibility.hidden = !hasHidden;
      visibility.setAttribute('aria-pressed', String(Boolean(this.showHidden)));
      visibility.setAttribute('aria-label', this.showHidden ? 'Conceal hidden models' : 'Show hidden models');
      visibility.title = visibility.getAttribute('aria-label');
    }
    this.shadowRoot.querySelectorAll('.tab[data-tab]').forEach(tab => tab.setAttribute('aria-pressed', String(!this.query && tab.dataset.tab === this.tab)));
    const entries = this.visible = this.entries();
    const empty = hasHidden
      ? `<p class="empty">${this.query ? 'Matching models' : 'All models'} are hidden. Use the eye button to show and restore them.</p>`
      : `<p class="empty">${this.query ? `No models match “${esc(this.searchInput.value.trim())}”.` : 'No models to show.'}</p>`;
    const presetRows = entries.filter(entry => entry.kind === 'preset');
    const reorderable = !this.trials && !this.state.catalogue && !this.query && this.tab === 'presets' && presetRows.length > 1 && canReorderLaunchPresets();
    const renderRow = (entry, index) => {
      const profile = entry.kind === 'preset';
      const canDrag = profile && reorderable;
      const attrs = profile ? `data-preset="${esc(entry.id)}"${canDrag ? ' data-reorder' : ''}`
        : `class="${modelIsHidden(entry.agent, entry.model) ? 'hidden-model' : ''}"`;
      const state = this.trials ? 'role="checkbox"' : `aria-current="${this.isCurrent(entry)}"`;
      const key = !this.trials && numberPickLabel(index) ? `<kbd aria-hidden="true">${numberPickLabel(index)}</kbd>` : '';
      const actions = this.trials ? '' : this.rowActions(entry, index);
      return `<li data-index="${index}" ${attrs}>
        <button type="button" class="row" part="option" data-index="${index}" ${state}${canDrag ? ` aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="${REORDER_HINT}"` : ''}>
          ${this.trials ? CHECK : ''}
          ${profile ? this.profileContent(entry) : this.modelContent(entry)}
          ${this.trials ? '<span class="run-count" hidden></span>' : ''}
          ${key}
        </button>
        ${actions}
      </li>`;
    };
    const addPreset = !this.trials && !this.state.catalogue && !this.query && this.tab === 'presets' && this.offersPresets && canCreateLaunchPreset()
      ? (() => {
        const max = launchPresetsMax();
        const full = launchPresets().length >= max;
        const title = full ? `Swarm keeps up to ${max} profiles` : 'New Swarm profile';
        return `<button type="button" class="add-preset" aria-label="New Swarm profile" title="${esc(title)}"${full ? ' disabled' : ''}>${PLUS}</button>`;
      })()
      : '';
    const list = this.shadowRoot.querySelector('.list');
    const isFavourites = !this.query && this.tab === 'presets';
    const viewChanged = list.classList.contains('favourites') !== isFavourites;
    list.classList.toggle('favourites', isFavourites);
    if (isFavourites) {
      const profileItems = entries.map((entry, index) => entry.kind === 'preset' ? renderRow(entry, index) : '').join('');
      const starredItems = entries.map((entry, index) => entry.kind === 'model' ? renderRow(entry, index) : '').join('');
      const parts = [];
      if (profileItems || addPreset) {
        parts.push(`<p class="heading"><span>Swarm profiles</span>${addPreset}</p>${profileItems ? `<ul>${profileItems}</ul>` : ''}`);
      }
      if (starredItems) {
        parts.push(`<p class="heading"><span>Starred models</span></p><ul>${starredItems}</ul>`);
      }
      list.innerHTML = parts.length ? parts.join('') : empty;
    } else {
      const heading = this.query ? 'Results' : agentLabel(this.tab);
      const rows = entries.map(renderRow).join('');
      list.innerHTML = `<p class="heading"><span>${esc(heading)}</span></p>${rows ? `<ul>${rows}</ul>` : empty}`;
    }
    if (viewChanged || !isFavourites) list.scrollTop = 0;
    if (this.trials) this.paintTrials();
    this.syncModelIcons();
    if (this.details.open) this.updatePresentation();
  }

  profileContent(entry) {
    const defaultAgent = entry.planner?.agent || entry.lead?.agent;
    const icon = entry.icon || (defaultAgent ? { agent: defaultAgent } : null);
    const withLead = this.hasAttribute('profile-caption') && Boolean(entry.lead);
    let caption = this.presetCaption(entry);
    if (withLead) {
      caption = `Led by ${this.modelNameFor(entry.lead.agent, entry.lead.model, entry.lead.name)}`;
      const workers = this.profileWorkers(entry);
      if (workers) caption += ` · ${workers}`;
    }
    return `${presetIconHtml(icon)}
      <span class="text">
        <span class="name"><span>${esc(entry.name)}</span></span>
        <span class="meta">${withLead ? agentMarkHtml(entry.lead.agent) : ''}<span>${esc(caption)}</span></span>
      </span>`;
  }

  modelContent(entry) {
    const fresh = !this.state.catalogue && modelIsNew(entry.agent, entry.model) && !modelIsHidden(entry.agent, entry.model);
    const external = harnessFor(entry.agent)?.externalRun;
    const name = external ? agentLabel(entry.agent) : entry.label;
    // Search and Favourites mix agents. Elsewhere the heading already names this one.
    const showAgent = !external && (this.query !== '' || this.tab === 'presets');
    const subtitle = external ? [entry.label, external.caption] : [showAgent && agentLabel(entry.agent), entry.caption];
    const caption = subtitle.filter(Boolean).join(' · ');
    return `${external ? agentMarkHtml(entry.agent) : modelIconHtml(entry.glyph, entry.agent)}
      <span class="text">
        <span class="name"><span>${esc(name)}</span>${fresh ? '<span class="tag new">New</span>' : ''}</span>
        ${!external && !showAgent ? `<span class="sr-only">${esc(agentLabel(entry.agent))}</span>` : ''}
        ${caption ? `<span class="meta">${showAgent ? agentMarkHtml(entry.agent) : ''}<span>${esc(caption)}</span></span>` : ''}
      </span>`;
  }

  rowActions(entry, index) {
    if (entry.kind === 'preset') {
      return this.state.catalogue ? '' : `<button type="button" class="configure" data-index="${index}" aria-label="Edit ${esc(entry.name)}" title="Edit ${esc(entry.name)}">${GEAR}</button>`;
    }
    const pinned = modelIsPinned(entry.agent, entry.model);
    const name = harnessFor(entry.agent)?.externalRun ? agentLabel(entry.agent) : entry.label;
    const pinLabel = `${pinned ? 'Unpin' : 'Pin'} ${name}`;
    return `${this.visibilityButton(entry, index)}
      <button type="button" class="star" data-index="${index}" aria-pressed="${pinned}" aria-label="${esc(pinLabel)}" title="${esc(`${pinLabel} ${pinned ? 'from' : 'to'} the top of ${agentLabel(entry.agent)}`)}">${STAR}</button>`;
  }

  visibilityButton(entry, index) {
    const hidden = modelIsHidden(entry.agent, entry.model);
    const label = `${hidden ? 'Show' : 'Hide'} ${entry.label}`;
    return `<button type="button" class="hide-model" data-index="${index}" aria-label="${esc(label)}" title="${esc(label)}" aria-pressed="${hidden}">${hidden ? EYE.replace('</svg>', '<path d="m3 3 18 18"/></svg>') : EYE}</button>`;
  }

  // Keep the draft here until Apply. Tabs and search only replace the visible rows.
  setMultiple(active) {
    const { evals, evalsCandidates, agent, model, preset } = this.state;
    const starting = active && !evals && (preset || model);
    const rows = starting ? [this.state] : evalsCandidates;
    this.trials = active ? rows.map(({ preset, agent, model, effort, takesEffort }) => ({
      ...preset ? { preset } : { agent, model },
      ...takesEffort && { effort },
    })) : null;
    // Favourites can open by default without listing the current model.
    if (starting && !preset && !this.tabPicked && !this.query && !modelIsPinned(agent, model)) {
      this.tab = agent;
    }
    this.panel.toggleAttribute('data-multiple', active);
    this.syncFoot();
    this.renderPanel();
    this.focusSearch();
  }

  trialButtons(entry, index) {
    const efforts = this.trialEfforts(entryChoice(entry));
    const buttons = (effort = '') => {
      const label = effortLabel(effort);
      const name = esc(entry.label + (label ? ' at ' + label : ''));
      const count = `count-${index}-${esc(effort)}`;
      return `<span class="trials" data-effort="${esc(effort)}">
        <button type="button" class="minus" data-index="${index}" aria-label="One fewer run of ${name}" aria-describedby="${count}">${MINUS}</button>
        <button type="button" class="plus" data-index="${index}" aria-label="One more run of ${name}" aria-describedby="${count}">${label ? `<span>${esc(label)}</span>` : ''}<b id="${count}"></b>${PLUS}</button>
      </span>`;
    };
    if (!efforts || efforts.options.length < 2) return buttons();
    return `<div class="effort-runs" role="group" aria-label="${esc(entry.label)} effort">${efforts.options.map(([level]) => buttons(level)).join('')}</div>`;
  }

  // Update in place so repeated presses keep focus and the list stays still.
  paintTrials() {
    const total = this.trials.length;
    const full = total >= EVALS_MAX_CANDIDATES;
    const original = total === 1 && matchesTrial(this.state, this.trials[0]);
    this.editRows.hidden = this.state.evals || (total > 0 && !original);
    this.applyTrials.hidden = !this.editRows.hidden;
    this.applyTrials.disabled = total < EVALS_MIN_CANDIDATES;
    this.trialActions.querySelector('.trial-total').textContent = !total
      ? `Choose ${EVALS_MIN_CANDIDATES}–${EVALS_MAX_CANDIDATES} runs`
      : total === 1 ? '1 run · Add one more' : `${total} of ${EVALS_MAX_CANDIDATES} runs`;
    const held = this.shadowRoot.activeElement;
    for (const li of this.shadowRoot.querySelectorAll('li[data-index]')) {
      const index = li.dataset.index;
      const entry = this.visible[index];
      const pick = entryChoice(entry);
      const runs = this.trials.filter(row => sameEvalsPick(pick, row));
      const count = runs.length;
      const row = li.querySelector('.row');
      row.setAttribute('aria-checked', String(count > 0));
      row.setAttribute('aria-disabled', String(full && !count));
      const summary = row.querySelector('.run-count');
      if (!count) {
        if (held && li.contains(held) && held !== row) row.focus({ preventScroll: true });
        row.nextElementSibling?.remove();
        summary.hidden = true;
        continue;
      }
      if (!row.nextElementSibling) li.insertAdjacentHTML('beforeend', this.trialButtons(entry, index));
      summary.hidden = !li.querySelector('.effort-runs');
      summary.textContent = count === 1 ? '1 run' : `${count} runs`;
      for (const controls of li.querySelectorAll('.trials')) {
        const level = controls.dataset.effort;
        const number = level ? runs.filter(run => run.effort === level).length : count;
        controls.toggleAttribute('data-picked', !!number);
        const minus = controls.querySelector('.minus'), plus = controls.querySelector('.plus');
        const value = controls.querySelector('b');
        value.textContent = number;
        value.hidden = minus.hidden = !number;
        plus.disabled = full;
        if (held === minus && !number) plus.focus({ preventScroll: true });
        if (held === plus && full) minus.focus({ preventScroll: true });
      }
    }
  }

  changeTrials(entry, step, effort) {
    const pick = entryChoice(entry);
    const matches = row => sameEvalsPick(pick, row);
    const last = this.trials.findLastIndex(row => matches(row) && (!effort || row.effort === effort));
    if (!step && last >= 0) this.trials = this.trials.filter(row => !matches(row));
    else if (step < 0) {
      if (last >= 0) this.trials.splice(last, 1);
    } else if (this.trials.length < EVALS_MAX_CANDIDATES) {
      pick.effort = effort || this.trialEfforts(pick)?.value;
      const after = last < 0 ? this.trials.findLastIndex(matches) : last;
      this.trials.splice(after < 0 ? this.trials.length : after + 1, 0, pick);
    }
    this.paintTrials();
    this.updatePresentation();
    if (!step && last < 0) this.shadowRoot.querySelector(`li[data-index="${this.visible.indexOf(entry)}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  chooseEntry(entry, options) {
    if (this.trials) this.changeTrials(entry, 0);
    else this.choose(entryChoice(entry), options);
  }

  // The foot's controls are the page's own, and handle their own keys and clicks.
  inFoot(event) { return event.composedPath().includes(this.foot); }

  focusRow(el) {
    if (!el) return;
    el.focus({ preventScroll: true });
    (el.closest('li') || el).scrollIntoView({ block: 'nearest' });
  }

  commitPresetReorder(ids, movedId, { keepFocus = '' } = {}) {
    const moved = this.presets().find(preset => preset.id === movedId);
    const position = ids.indexOf(movedId) + 1;
    if (moved && position > 0) {
      this.shadowRoot.querySelector('[role="status"]').textContent = `${moved.name} moved to position ${position} of ${ids.length}`;
    }
    const focusMoved = () => {
      if (!keepFocus || !this.details.open) return;
      this.focusRow(this.shadowRoot.querySelector(`li[data-preset="${CSS.escape(movedId)}"] > .${keepFocus}`));
    };
    Promise.resolve(reorderLaunchPresets(ids)).then(focusMoved);
    focusMoved();
  }

  onPointerDown(event) {
    this.dropClick = false;
    delete this.panel.dataset.keyboard;
    const held = event.target.closest?.('li[data-preset][data-reorder]');
    if (!held || event.target.closest?.('.configure') || event.button !== 0 || !event.isPrimary || this.dragging) return;
    this.cancelDrag?.();
    const ul = held.closest('ul');
    if (!ul) return;
    this.cancelDrag = startRowDrag(event, held, {
      scroller: ul.closest('.list.favourites') || ul,
      onStart: () => { this.dragging = held; },
      onEnd: (changed, rows) => {
        this.cancelDrag = this.dragging = null;
        if (changed === null) return;
        this.dropClick = true;
        setTimeout(() => { this.dropClick = false; }, 0);
        const pendingPaint = this.paintAfterDrag;
        this.paintAfterDrag = false;
        const ids = rows.map(row => row.dataset.preset);
        const current = this.presets();
        if (changed && ids.length === current.length && ids.every(id => current.some(entry => entry.id === id))) {
          const byId = new Map(this.visible.filter(entry => entry.kind === 'preset').map(entry => [entry.id, entry]));
          const others = this.visible.filter(entry => entry.kind !== 'preset');
          this.visible = [...ids.map(id => byId.get(id)), ...others];
          rows.forEach((row, index) => {
            row.dataset.index = String(index);
            row.querySelectorAll('[data-index]').forEach(el => { el.dataset.index = String(index); });
          });
          this.commitPresetReorder(ids, held.dataset.preset);
        } else if (pendingPaint || changed) {
          this.drawnPresetsKey = this.presetsKey();
          this.renderSummary();
          if (this.details.open) this.redrawKeepingFocus();
        }
        return this.shadowRoot.querySelector(`li[data-preset="${CSS.escape(held.dataset.preset)}"]`);
      },
    });
  }

  onClick(event) {
    if (this.inFoot(event)) return;
    if (this.dropClick && event.detail !== 0) {
      this.dropClick = false;
      event.preventDefault();
      return;
    }
    const target = event.target.closest('button');
    if (!target) return;
    if (target.classList.contains('close')) {
      this.close(true);
      return;
    }
    if (target.classList.contains('tab')) {
      this.tab = target.dataset.tab;
      this.tabPicked = true;
      this.query = this.searchInput.value = '';
      this.shadowRoot.querySelector('.list').scrollTop = 0;
      this.renderList();
      return;
    }
    if (target.classList.contains('visibility')) {
      this.showHidden = !this.showHidden;
      this.renderList();
      target.focus({ preventScroll: true });
      if (this.showHidden) this.shadowRoot.querySelector('.hidden-model')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (target.classList.contains('add-preset')) {
      if (target.disabled) return;
      this.close();
      createLaunchPreset(this.state.orchestration ? this.state.preset : null);
      return;
    }
    const index = Number(target.dataset.index);
    const entry = this.visible?.[index];
    if (!entry) return;
    if (this.trials) {
      const step = target.classList.contains('minus') ? -1 : target.classList.contains('plus') ? 1 : 0;
      this.changeTrials(entry, step, target.closest('.trials')?.dataset.effort);
      return;
    }
    // WebKit doesn't focus a clicked button. Give redrawKeepingFocus the action
    // now, so a late save won't take focus back from someone who has moved on.
    if (target.matches('.hide-model, .star')) target.focus({ preventScroll: true });
    if (target.classList.contains('hide-model')) {
      toggleModelVisibility(entry.agent, entry.model);
      return;
    }
    if (target.classList.contains('star')) {
      const was = modelIsPinned(entry.agent, entry.model);
      toggleModelPin(entry.agent, entry.model).then(() => {
        const now = modelIsPinned(entry.agent, entry.model);
        if (now !== was) {
          this.shadowRoot.querySelector('[role="status"]').textContent = now
            ? `${entry.label} pinned to the top of ${agentLabel(entry.agent)}` : `${entry.label} unpinned`;
        }
      });
      return;
    }
    if (target.classList.contains('configure')) {
      this.close();
      configureLaunchPreset(entry.id);
      return;
    }
    // A pointer pick leaves the panel up for its foot; Enter on a row, a click that counts no presses, closes it.
    this.chooseEntry(entry, { keepOpen: event.detail > 0 });
  }

  onKeydown(event) {
    if (event.isComposing || (this.inline && event.keyCode === 229)) return;
    if (this.inline && event.key === 'Enter' && (event.repeat || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      return;
    }
    // An open menu in the foot takes Escape for itself first.
    if (event.defaultPrevented && this.inFoot(event)) return;
    if (event.key === 'Escape' && this.details.open) {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
      return;
    }
    if (!this.details.open) return;
    const active = this.shadowRoot.activeElement;
    const picked = this.trials ? -1 : numberPickIndex(event);
    if (picked >= 0) {
      const entry = this.visible?.[picked];
      if (entry) {
        event.preventDefault();
        this.chooseEntry(entry);
      }
      return;
    }
    if (this.inFoot(event)) return;
    if (event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      const li = active?.closest?.('li[data-preset][data-reorder]');
      if (!li) return;
      event.preventDefault();
      this.panel.dataset.keyboard = '';
      const ids = this.presets().map(preset => preset.id);
      const from = ids.indexOf(li.dataset.preset);
      const to = from + (event.key === 'ArrowUp' ? -1 : 1);
      if (from < 0 || to < 0 || to >= ids.length) return;
      ids.splice(to, 0, ...ids.splice(from, 1));
      const keepFocus = active.classList.contains('configure') ? 'configure' : 'row';
      this.commitPresetReorder(ids, li.dataset.preset, { keepFocus });
      return;
    }
    if (event.key === 'Enter' && active === this.searchInput && this.visible?.length) {
      event.preventDefault();
      this.chooseEntry(this.visible[0]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const rows = [...this.shadowRoot.querySelectorAll('.row')];
      const at = rows.indexOf(active?.closest('li')?.querySelector('.row'));
      // Up from the search box wraps to the last option; up from the first option returns to search.
      const next = event.key === 'ArrowDown' ? at + 1 : at < 0 ? rows.length - 1 : at - 1;
      event.preventDefault();
      this.panel.dataset.keyboard = '';
      if (next < 0) this.searchInput.focus();
      else this.focusRow(rows[Math.min(next, rows.length - 1)]);
    }
  }
}

customElements.define('orc-model-picker', OrcModelPicker);
