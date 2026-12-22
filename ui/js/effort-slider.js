import { ControlTooltip } from './control-tooltip.js';
import { effortControlState } from './launch-selection.js';

// Codex model catalog, supported_reasoning_levels.
const codexEffort = {
  low: 'Fast responses with lighter reasoning',
  medium: 'Balances speed and reasoning depth for everyday tasks',
  high: 'Greater reasoning depth for complex problems',
  xhigh: 'Extra high reasoning depth for complex problems',
  max: 'Maximum reasoning depth for the hardest problems',
  ultra: 'Maximum reasoning with automatic task delegation',
  persistent: 'Keep working on long-running tasks',
};

// https://code.claude.com/docs/en/model-config
const claudeEffort = {
  low: 'Quick exchanges where you review each result, such as brainstorming, a first sketch, or a small change like a rename',
  medium: 'The default on the Fable 5.2, Opus 5.6, Opus 5.5, Sonnet 5.5, and Haiku 5.5 models.',
  high: 'Work where verification matters or edge cases are likely, such as fixing a bug in an existing codebase.',
  xhigh: 'Deeper reasoning at higher token spend.',
  max: 'Hard problems you want Claude to work through without you, such as finding security vulnerabilities.',
};

function effortDescription(agent, model, level) {
  if (agent === 'codex') return codexEffort[level];
  if (agent !== 'claude') return '';
  if (level === 'medium' && ['claude-opus-5-6', 'claude-opus-5-5', 'claude-sonnet-5-5'].includes(model)) {
    return 'On Opus 5.6, Opus 5.5, and Sonnet 5.5, it fits day-to-day engineering work with a clear scope, such as implementing a new feature.';
  }
  return claudeEffort[level];
}

class OrcEffortSlider extends HTMLElement {
  constructor() {
    super();
    this.effortLevels = null;
    this.fixedEffort = null;
    this.options = effortControlState().options;
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; color: var(--text); }
        :host([hidden]) { display: none; }
        * { box-sizing: border-box; }
        .control { display: flex; align-items: center; gap: 8px; height: 34px; --effort-accent: var(--green); }
        .control.ultra { --effort-accent: var(--purple); }
        .control.disabled { --effort-accent: var(--muted); }
        .control.disabled .track { opacity: .55; }
        .control.disabled output { color: var(--muted-strong); }
        .ultra output { color: var(--purple-text); }
        .heading { display: contents; }
        output { order: 1; flex: 0 0 68px; color: var(--heading); font-size: 12px; line-height: 1; font-weight: 600; white-space: nowrap; }
        .track { flex: 1; position: relative; height: 34px; margin: 0 10px; }
        .rail, .fill, .stops { position: absolute; left: 0; right: 0; top: 14px; height: 6px; border-radius: 6px; pointer-events: none; }
        .rail { background: color-mix(in srgb, var(--border) 75%, var(--panel)); }
        .fill { right: auto; width: var(--fill); background: var(--effort-accent); }
        .stops { display: flex; justify-content: space-between; align-items: center; }
        .stop { width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--muted); outline: 2px solid var(--panel); }
        .stop.lit { background: var(--effort-accent); }
        .stop:first-child { transform: translateX(-3px); }
        .stop:last-child { transform: translateX(3px); }
        input { appearance: none; position: absolute; top: -5px; left: -16px; width: calc(100% + 32px); height: 44px; margin: 0; padding: 0 6px; background: transparent; cursor: grab; accent-color: var(--effort-accent); }
        input::-webkit-slider-runnable-track { background: transparent; }
        input::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; opacity: 0; }
        input::-moz-range-track { background: transparent; }
        input::-moz-range-thumb { width: 20px; height: 20px; border: 0; opacity: 0; }
        /* The fill and thumb share the same position, while the range input
           handles pointer and keyboard interaction. */
        .thumb {
          position: absolute; top: 7px; left: var(--fill); width: 20px; height: 20px;
          translate: -50% 0; border: 2px solid var(--panel); border-radius: 50%; pointer-events: none;
          background: radial-gradient(circle at 35% 25%, color-mix(in srgb, var(--effort-accent) 55%, white), var(--effort-accent) 55%, color-mix(in srgb, var(--effort-accent) 65%, black));
          outline: 1px solid var(--effort-accent); transition: transform 120ms ease-out;
        }
        input:focus-visible { outline: none; }
        input:focus-visible + .thumb { outline: 2px solid var(--focus); outline-offset: 2px; transform: scale(1.1); }
        input:not(:disabled):hover + .thumb { transform: scale(1.1); }
        input:not(:disabled):active { cursor: grabbing; }
        input:not(:disabled):active + .thumb { transform: scale(1.05); }
        input:disabled { cursor: not-allowed; }
        label, .caption { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        @media (forced-colors: active) {
          input { appearance: auto; }
          input:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
          input::-webkit-slider-thumb { appearance: auto; background: ButtonText; opacity: 1; }
          input::-moz-range-thumb { background: ButtonText; opacity: 1; }
          .rail, .fill, .stops, .thumb { display: none; }
          .control.disabled .track { opacity: 1; }
          .control.disabled output { color: GrayText; }
        }
      </style>
      <div class="control" part="control">
        <div class="heading" part="heading"><label for="effort" part="label">Effort</label><output for="effort" part="output"></output></div>
        <div class="track" part="track">
          <div class="rail" part="rail"></div><div class="fill" part="fill"></div>
          <div class="stops" aria-hidden="true">${this.options.map(() => '<span class="stop"></span>').join('')}</div>
          <input id="effort" part="input" type="range" min="0" max="${this.options.length - 1}" step="1" aria-label="Effort level" aria-describedby="caption">
          <span class="thumb" aria-hidden="true"></span>
        </div>
        <div id="caption" class="caption"></div>
      </div>`;
    this.input = this.shadowRoot.querySelector('input');
    // WebKit leaves form controls out of the Tab order unless macOS Full
    // Keyboard Access is on; an explicit tabindex keeps the slider reachable.
    this.input.tabIndex = 0;
    this.input.addEventListener('input', () => this.update());
    this.input.addEventListener('change', () => {
      this.update();
      this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    });
    const output = this.shadowRoot.querySelector('output');
    this.tooltip = new ControlTooltip(this.shadowRoot, {
      hover: output, focus: this.input, anchor: output, placement: 'above',
    });
    this.tooltip.sep.textContent = '·';
    this.value = effortControlState().value;
  }

  disconnectedCallback() {
    this.tooltip.forget();
  }

  connectedCallback() {
    for (const prop of ['selection', 'value', 'ultraAvailable']) {
      if (Object.prototype.hasOwnProperty.call(this, prop)) {
        const value = this[prop];
        delete this[prop];
        this[prop] = value;
      }
    }
  }

  get value() {
    return this.options[Number(this.input.value)][0];
  }

  step(offset) {
    if (this.input.disabled) return;
    const index = Math.min(Math.max(Number(this.input.value) + offset, 0), this.options.length - 1);
    if (index === Number(this.input.value)) return;
    this.input.value = String(index);
    this.input.dispatchEvent(new Event('change'));
  }

  set value(value) {
    const state = effortControlState(value, this.ultraAvailable, this.effortLevels);
    const index = String(this.options.findIndex(([key]) => key === state.value));
    if (this.input.value !== index) this.input.value = index;
    this.update();
  }

  get disabled() { return Boolean(this.input.disabled); }

  get ultraAvailable() { return this.options.some(([key]) => key === 'ultra'); }

  set ultraAvailable(available) {
    this.selection = {
      agent: this.agent, model: this.model, effort: this.value, ultraAvailable: available, effortLevels: this.effortLevels,
      takesEffort: !this.input.disabled, fixedEffort: this.fixedEffort,
    };
  }

  set selection({ agent, model, effort, ultraAvailable, effortLevels = null, takesEffort = true, fixedEffort = null } = {}) {
    const disabled = !takesEffort && Boolean(fixedEffort);
    const shownEffort = disabled ? fixedEffort : effort;
    const state = effortControlState(shownEffort, !disabled && ultraAvailable, effortLevels);
    if (!state.options.length) return;
    this.agent = agent;
    this.model = model;
    this.effortLevels = effortLevels;
    this.fixedEffort = disabled ? fixedEffort : null;
    this.input.disabled = disabled;
    const same = state.options.length === this.options.length
      && state.options.every(([key], index) => key === this.options[index][0]);
    if (!same) {
      this.options = state.options;
      this.input.max = String(this.options.length - 1);
      this.shadowRoot.querySelector('.stops').innerHTML = this.options.map(() => '<span class="stop"></span>').join('');
    }
    this.value = state.value;
  }

  update() {
    const index = Number(this.input.value);
    const [key, label] = this.options[index];
    const disabled = Boolean(this.input.disabled);
    const caption = disabled ? 'Fixed by this model' : effortDescription(this.agent, this.model, key) || '';
    this.input.setAttribute('aria-valuetext', label);
    this.shadowRoot.querySelector('output').textContent = label.replace(' effort', '');
    this.shadowRoot.querySelector('.caption').textContent = caption;
    const control = this.shadowRoot.querySelector('.control');
    this.tooltip.set(label, caption);
    control.classList.toggle('ultra', !disabled && key === 'ultra');
    control.classList.toggle('disabled', disabled);
    control.style.setProperty('--fill', `${index / ((this.options.length - 1) || 1) * 100}%`);
    this.shadowRoot.querySelectorAll('.stop').forEach((stop, i) => stop.classList.toggle('lit', i <= index));
  }
}

customElements.define('orc-effort-slider', OrcEffortSlider);
