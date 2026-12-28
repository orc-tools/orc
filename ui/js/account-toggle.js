import { HARNESS_MARKS, harnessMark } from './agent-marks.js';
import { launchToggleTooltip } from './control-tooltip.js';
import { accountChoices } from './launch-options.js';
import { PHONE_MEDIA } from './layout-media.js';

const agentTitle = agent => harnessMark(agent)?.[0]
  || ({ claude: 'Claude', codex: 'Codex' }[agent] || (agent ? agent[0].toUpperCase() + agent.slice(1) : 'Agent'));

const accountPlace = (account, names) => names?.[account] || (account.startsWith('.') ? `~/${account}` : account);

class OrcAccountToggle extends HTMLElement {
  static observedAttributes = ['agent', 'named'];

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: inline-block; color: var(--text); font: inherit; }
        :host([hidden]) { display: none; }
        * { box-sizing: border-box; }
        button { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-width: 30px; min-height: 30px; padding: 4px 8px; border: 1px solid var(--orc-control-border, var(--border)); border-radius: 999px; background: transparent; color: var(--muted-strong); font: inherit; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1; cursor: var(--orc-cursor-pointer, pointer); white-space: nowrap; }
        button:hover { border-color: var(--orc-green, var(--border)); color: var(--heading); }
        button:focus-visible { outline: var(--orc-focus-ring, 2px solid var(--focus, var(--green))); outline-offset: 2px; }
        button.other { border-color: color-mix(in srgb, var(--accent) 55%, transparent); background: color-mix(in srgb, var(--accent) 10%, transparent); color: var(--heading); }
        .mark { display: inline-flex; }
        .mark svg { width: 14px; height: 14px; flex: none; }
        .labels { display: grid; max-width: min(18em, 60vw); white-space: normal; overflow-wrap: anywhere; line-height: 1.25; }
        .labels > span { grid-area: 1 / 1; align-self: center; }
        /* The widest account sets the width even when another one is selected. */
        .labels > span:not([part]) { visibility: hidden; }
        @media ${PHONE_MEDIA} { button { min-width: 44px; min-height: 44px; } }
        button { transition: background-color .15s ease-out, border-color .15s ease-out, color .15s ease-out; }
        @media (forced-colors: active) {
          button.other { border-color: Highlight; }
        }
      </style>
      <button type="button" part="button" aria-describedby="hint">
        <span class="mark" part="icon" aria-hidden="true">${HARNESS_MARKS.claude[1]}</span>
        <span class="labels" aria-hidden="true"></span>
      </button>`;
    this.button = this.shadowRoot.querySelector('button');
    this.markEl = this.shadowRoot.querySelector('.mark');
    this.labels = this.shadowRoot.querySelector('.labels');
    this.tooltip = launchToggleTooltip(this, this.button);
    this._agent = 'claude';
    this._accounts = [];
    this._names = {};
    this._value = null;
    this.button.addEventListener('click', () => {
      const next = this.next();
      if (!next) return;
      this.value = next;
      this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    });
  }

  attributeChangedCallback(name, _old, value) {
    if (name === 'agent') this._agent = value || 'claude';
    this.render();
  }

  next() {
    const index = this._accounts.indexOf(this._value);
    return this._accounts.length > 1 ? this._accounts[(index + 1) % this._accounts.length] : null;
  }

  render() {
    const value = this._value || '';
    const agent = this._agent || 'claude';
    const label = agentTitle(agent);
    this.markEl.innerHTML = harnessMark(agent)?.[1] || HARNESS_MARKS.claude[1];
    const choices = accountChoices(this._accounts, this._names, agent);
    const named = this.hasAttribute('named');
    this.labels.replaceChildren(...choices.map(choice => {
      const span = document.createElement('span');
      span.textContent = named ? choice.name || choice.label : choice.number;
      if (choice.account === value) span.setAttribute('part', 'label');
      return span;
    }));
    this.button.classList.toggle('other', Boolean(value) && value !== this._accounts[0]);
    const next = this.next();
    const choiceFor = account => choices[this._accounts.indexOf(account)];
    const title = account => `account ${choiceFor(account)?.number ?? ''}`;
    const describe = account => `${title(account)} (${named ? choiceFor(account)?.name || account : account})`;
    const current = `${label} ${describe(value)}`;
    this.button.setAttribute('aria-label', next ? `${current}. Switch to ${describe(next)}` : current);
    const here = accountPlace(value, this._names);
    const there = next ? accountPlace(next, this._names) : '';
    this.tooltip.set(`${label} ${title(value)}`, next ? `runs under ${here} · click for ${there}` : `runs under ${here}`);
  }

  get agent() { return this._agent; }

  set agent(agent) {
    this._agent = agent || 'claude';
    this.render();
  }

  get accounts() { return [...this._accounts]; }

  set accounts(list) {
    this._accounts = Array.isArray(list) ? [...list] : [];
    this.render();
  }

  get names() { return { ...this._names }; }

  set names(map) {
    this._names = map && typeof map === 'object' ? { ...map } : {};
    this.render();
  }

  get value() { return this._value; }

  set value(account) {
    this._value = account;
    this.render();
  }
}

customElements.define('orc-account-toggle', OrcAccountToggle);
