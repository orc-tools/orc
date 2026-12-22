import { ControlTooltip } from './control-tooltip.js';

customElements.define('orc-plan-ship-preview', class extends HTMLElement {
  connectedCallback() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: 'open' });
    root.append(document.createElement('slot'));
    const toggle = this.querySelector('orc-switch');
    const help = this.querySelector('[data-plan-ship-help]');
    const tip = new ControlTooltip(root, { hover: this, focus: [toggle.input || toggle, help], placement: 'above' });
    this.tip = tip;
    tip.set(toggle.getAttribute('label'), this.dataset.detail);
    help.addEventListener('click', () => {
      if (this.pinned && tip.isOpen()) this.dismiss();
      else {
        this.pinned = true;
        tip.show();
        document.addEventListener('pointerdown', this.outside, true);
      }
    });
  }

  outside = event => {
    if (!event.composedPath().includes(this)) this.dismiss();
  };

  dismiss() {
    this.pinned = false;
    this.tip?.forget();
    document.removeEventListener('pointerdown', this.outside, true);
  }

  disconnectedCallback() { this.dismiss(); }
});
