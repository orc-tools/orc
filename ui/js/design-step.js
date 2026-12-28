import { agentMarkHtml } from './agent-marks.js';
import { announce, esc } from './core.js';
import { DESIGN_MAX_VARIANTS, DESIGN_VARIATIONS, validDesignVariation } from './design-state.js';

const MINUS = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8"/></svg>';
const PLUS = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2 6h8"/></svg>';
const BACK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5"/></svg>';
const keyOf = ({ agent, model }) => JSON.stringify([agent, model]);
const designs = count => `${count} design${count === 1 ? '' : 's'}`;

// The second step of a package's start choice that declares `design`, in the
// text box's place: which models draw, how many
// each, and how different the designs are. The composer keeps its own Start
// button, which this step's total names.
export function mountDesignStep(box, { setVariation, setCount, startFocus }) {
  const step = document.createElement('section');
  step.className = 'nc-design';
  step.hidden = true;
  step.setAttribute('aria-labelledby', 'nc-design-title');
  step.innerHTML = `
    <p class="nc-design-brief"></p>
    <h3 id="nc-design-title">What do you want to compare?</h3>
    <div class="nc-design-row">
      <span class="nc-design-label" id="nc-design-models">Models</span>
      <div class="nc-design-models" role="group" aria-labelledby="nc-design-models">
        <orc-model-picker class="nc-design-more" floating action-label="More…"></orc-model-picker>
        <p class="nc-design-hint"></p>
      </div>
    </div>
    <div class="nc-design-row">
      <span class="nc-design-label" id="nc-design-different">How different</span>
      <div class="nc-design-styles">
        <div class="nc-design-segmented" role="radiogroup" aria-labelledby="nc-design-different">
          ${DESIGN_VARIATIONS.map(({ id, label }) => `<button type="button" role="radio" class="nc-design-seg" data-design-variation="${id}">${label}</button>`).join('')}
        </div>
        <p class="nc-design-hint nc-design-style-hint"></p>
      </div>
    </div>`;
  const footer = box.querySelector('footer');
  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'nc-design-back';
  backButton.hidden = true;
  backButton.innerHTML = `${BACK}Back`;
  footer.before(step);
  footer.prepend(backButton);

  const more = step.querySelector('.nc-design-more');
  const styles = [...step.querySelectorAll('[data-design-variation]')];
  // The chips keep the order the step opened with, so none moves when pressed.
  let order = [], state = null, back = null;
  const chips = new Map();
  // A model just added has its minus where the plus was. The rest of a quick
  // run of presses goes on adding.
  let adding = null;

  const change = (pick, count, event) => {
    // WebKit gives a clicked button no focus. After the mouse, Enter starts.
    const byPointer = event.detail > 0;
    const before = pick.count;
    const next = setCount(pick, count);
    const now = next.designOffers.find(entry => keyOf(entry) === keyOf(pick))?.count || 0;
    if (now !== before) announce(`${pick.label}: ${now || 'removed'}. ${designs(next.designTotal)} in all.`);
    if (byPointer) startFocus();
    else chips.get(keyOf(pick))?.querySelector(event.currentTarget?.dataset.step === 'less' && now ? '[data-step="less"]' : '[data-step="more"]')?.focus();
  };

  function chipFor(key) {
    const chip = document.createElement('div');
    chip.className = 'nc-design-chip';
    chip.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || button.getAttribute('aria-disabled') === 'true') return;
      const pick = chip.pick;
      if (event.detail < 2) adding = null;
      const less = button.dataset.step === 'less' && adding !== key;
      if (!pick.count && event.detail) adding = key;
      change(pick, pick.count + (less ? -1 : 1), { detail: event.detail, currentTarget: button });
    });
    return chip;
  }

  function paintChip(chip, pick) {
    const picked = pick.count > 0;
    const total = state.designTotal;
    const full = total >= DESIGN_MAX_VARIANTS ? `${DESIGN_MAX_VARIANTS} designs is the most` : '';
    const away = state.designSolo && !picked ? 'Choose a project to compare different models' : '';
    const least = total <= state.designLeast ? (state.designLeast > 1 ? `Design needs at least ${state.designLeast} to compare` : 'One model has to draw') : '';
    if (chip.dataset.picked !== String(picked)) {
      chip.dataset.picked = String(picked);
      const name = `${agentMarkHtml(pick.agent)}<span class="nc-design-name">${esc(pick.label)}</span>`;
      if (picked) chip.setAttribute('role', 'group');
      else chip.removeAttribute('role');
      chip.innerHTML = picked
        ? `${name}<button type="button" data-step="less">${MINUS}</button><b></b><button type="button" data-step="more">${PLUS}</button>`
        : `<button type="button" class="nc-design-add" data-step="more">${name}${PLUS}</button>`;
    }
    const mark = (button, label, reason) => {
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-disabled', String(Boolean(reason)));
      button.title = reason;
    };
    const plus = chip.querySelector('[data-step="more"]');
    if (picked) {
      chip.setAttribute('aria-label', `${pick.label}: ${pick.count}`);
      chip.querySelector('b').textContent = pick.count;
      mark(plus, `One more from ${pick.label}`, full);
      mark(chip.querySelector('[data-step="less"]'), `One fewer from ${pick.label}`, least);
    } else {
      chip.removeAttribute('aria-label');
      mark(plus, `Add ${pick.label}`, away || full);
    }
    chip.pick = pick;
  }

  more.addEventListener('change', () => {
    const { agent, model } = more.choice;
    if (!agent || !model) return;
    const pick = state.designOffers.find(entry => keyOf(entry) === keyOf({ agent, model }));
    const next = setCount({ agent, model }, (pick?.count || 0) + 1);
    announce(`${designs(next.designTotal)} in all.`);
    startFocus();
  });

  const chooseStyle = button => setVariation(button.dataset.designVariation);
  styles.forEach((button, index) => {
    button.addEventListener('click', event => {
      chooseStyle(button);
      if (event.detail > 0) startFocus();
    });
    button.addEventListener('keydown', event => {
      const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!move) return;
      event.preventDefault();
      const next = styles[(index + move + styles.length) % styles.length];
      chooseStyle(next);
      next.focus();
    });
  });

  backButton.addEventListener('click', () => back?.());
  const onKeydown = event => {
    // An open menu or a note being edited keeps its own Esc.
    const ours = event.target === document.body || box.contains(event.target);
    if (event.key !== 'Escape' || !ours || !box.offsetWidth || document.querySelector('dialog[open]')) return;
    if (more.shadowRoot?.querySelector('details')?.open) return;
    event.preventDefault();
    event.stopPropagation();
    back?.();
  };
  // A held Enter opens the step and must not run on into its Start button.
  const onHeldEnter = event => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); };

  function render(next) {
    state = next;
    if (step.hidden || !state.design) return;
    const offers = new Map(state.designOffers.map(offer => [keyOf(offer), offer]));
    for (const [key, offer] of offers) if (offer.count && !order.some(entry => keyOf(entry) === key)) order.push(offer);
    // A model signed out meanwhile stays listed only while it can be picked.
    const wanted = order.map(entry => offers.get(keyOf(entry)) || { ...entry, count: 0 });
    for (const pick of wanted) {
      const key = keyOf(pick);
      if (!chips.has(key)) {
        chips.set(key, chipFor(key));
        more.before(chips.get(key));
      }
      paintChip(chips.get(key), pick);
    }
    const first = wanted.find(pick => pick.count) || wanted[0];
    const full = state.designTotal >= DESIGN_MAX_VARIANTS;
    more.hidden = state.designSolo || full;
    more.selection = { agent: first?.agent, model: first?.model, catalogue: state.catalogue };
    step.querySelector('.nc-design-models .nc-design-hint').textContent = state.designSolo
      ? 'Choose a project to compare different models.'
      : full ? `${DESIGN_MAX_VARIANTS} designs is the most.` : 'Press + for another design from the same model.';
    const chosen = validDesignVariation(state.designVariation);
    for (const button of styles) {
      const active = button.dataset.designVariation === chosen;
      button.setAttribute('aria-checked', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    step.querySelector('.nc-design-style-hint').textContent = DESIGN_VARIATIONS.find(entry => entry.id === chosen).hint;
  }

  const setBrief = brief => {
    const line = step.querySelector('.nc-design-brief');
    if (line.textContent !== brief) line.textContent = brief;
  };

  return {
    setBrief,
    get asking() { return !step.hidden; },
    render,
    open(brief, onBack) {
      back = onBack;
      setBrief(brief);
      if (!step.hidden) return;
      for (const chip of chips.values()) chip.remove();
      chips.clear();
      adding = null;
      order = [...(state?.designOffers || [])];
      step.hidden = backButton.hidden = false;
      document.addEventListener('keydown', onKeydown, true);
      box.addEventListener('keydown', onHeldEnter);
    },
    close() {
      step.hidden = backButton.hidden = true;
      more.close?.();
      document.removeEventListener('keydown', onKeydown, true);
      box.removeEventListener('keydown', onHeldEnter);
    },
  };
}
