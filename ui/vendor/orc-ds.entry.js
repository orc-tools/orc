// esbuild entry — bundled to ui/vendor/orc-ds.min.js via `pnpm run build:ui-vendor`.
// Registers the Orc design-system custom elements so orc-ui can use <orc-*> tags.
import { defineOrcElements } from "@orc-tools/orc-design-system/define";
import { OrcMenu, OrcSelect } from "@orc-tools/orc-design-system";
import { OrcStyledThemeToggle } from "./orc-theme-toggle.js";

// A select's menu is fixed to the viewport. Scrolling a separate Orc pane
// leaves the trigger in place, including when the run list reveals a row.
// A named select also takes part in its form like a native <select>: a hidden
// input child carries its value, so form.elements[name] and FormData read it.
// A hidden input works in every WebKit Orc runs on, unlike ElementInternals.
class OrcPaneSelect extends OrcSelect {
  static get observedAttributes() {
    return [...super.observedAttributes, "name"];
  }

  attributeChangedCallback(name, ...rest) {
    if (name !== "name") super.attributeChangedCallback(name, ...rest);
    this.syncFormField();
  }

  get value() {
    return super.value;
  }

  set value(next) {
    super.value = next;
    this.syncFormField();
  }

  syncCustomSelect() {
    super.syncCustomSelect();
    this.syncFormField();
  }

  renderListboxOptions() {
    super.renderListboxOptions();
    for (const [index, row] of [...this.listboxEl.children].entries()) {
      if (!this.select.options[index]?.disabled) continue;
      row.setAttribute("aria-disabled", "true");
      row.style.opacity = "0.55";
      row.style.cursor = "default";
    }
  }

  visibleOptions() {
    return super.visibleOptions().filter(row => !row.hasAttribute("aria-disabled"));
  }

  pick(value) {
    if ([...this.select.options].some(option => option.value === value && option.disabled)) return;
    super.pick(value);
  }

  syncFormField() {
    const name = this.getAttribute("name");
    let field = [...this.children].find(child => child.matches("input[data-orc-select-field]"));
    if (!name) return field?.remove();
    if (!field) {
      field = document.createElement("input");
      field.type = "hidden";
      field.dataset.orcSelectField = "";
      this.append(field);
    }
    field.name = name;
    field.value = this.value;
    field.disabled = this.disabled;
  }

  constructor() {
    super();
    this.addEventListener("change", () => this.syncFormField());
    this.menuEl.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
    });
    const dismiss = this.onDocumentDismiss;
    this.onDocumentDismiss = event => {
      if (event.type !== "scroll") return dismiss(event);
      const scroller = event.composedPath()[0];
      for (let node = this; node; node = node.assignedSlot || node.parentNode || node.host) {
        if (node === scroller) return dismiss(event);
      }
    };
  }
}

class OrcPaneMenu extends OrcMenu {
  constructor() {
    super();
    let openedAt;
    this.addEventListener("open", () => { openedAt = this.trigger.getBoundingClientRect(); });
    this.addEventListener("cancel", event => {
      if (event.detail?.reason !== "scroll" || !openedAt) return;
      const current = this.trigger.getBoundingClientRect();
      if (Math.abs(current.top - openedAt.top) < 1 && Math.abs(current.left - openedAt.left) < 1) {
        event.preventDefault();
      }
    });
  }
}

if (typeof customElements !== "undefined") {
  for (const [name, component] of [
    ["orc-menu", OrcPaneMenu],
    ["orc-select", OrcPaneSelect],
    ["orc-theme-toggle", OrcStyledThemeToggle],
  ]) {
    if (!customElements.get(name)) customElements.define(name, component);
  }
}
defineOrcElements();

// <orc-theme-toggle> drives whichever controller is registered on the document,
// so the shell has to create one — and it can only reach the constructor
// through this bundle.
export { createThemeController } from "@orc-tools/orc-design-system/controller";
