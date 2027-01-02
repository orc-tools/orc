// esbuild entry — bundled to ui/vendor/orc-ds.min.js via `pnpm run build:ui-vendor`.
// Registers the Orc design-system custom elements so orc-ui can use <orc-*> tags.
import { defineOrcElements } from "@orc-tools/orc-design-system/define";
import { OrcCombobox, OrcMenu, OrcSelect } from "@orc-tools/orc-design-system";
import { OrcStyledThemeToggle } from "./orc-theme-toggle.js";

// An open layer closes when something its trigger sits in scrolls. A scroll that
// ended just before the layer opened still sends its event after, and a list
// elsewhere can scroll by itself, so a layer closes only when its trigger moved.
function stillSince(trigger) {
  const from = trigger.getBoundingClientRect();
  return () => {
    const now = trigger.getBoundingClientRect();
    return Math.abs(now.top - from.top) < 1 && Math.abs(now.left - from.left) < 1;
  };
}

// The combobox calls this on every pointer move. New results already carry
// aria-selected, so only the old and new options need updating. Compare nodes
// because filtering can put a different project at the same index and id.
class OrcPaletteCombobox extends OrcCombobox {
  syncActiveDescendant() {
    const next = this.results?.getElementsByClassName("option")[this.activeIndex];
    if (next === this.activeOption) return;
    if (this.activeOption?.isConnected) this.activeOption.setAttribute("aria-selected", "false");
    this.activeOption = next;
    if (!next) {
      this.input.removeAttribute("aria-activedescendant");
      return;
    }
    next.setAttribute("aria-selected", "true");
    this.input.setAttribute("aria-activedescendant", next.id);
  }
}

class OrcPaneSelect extends OrcSelect {
  open() {
    if (this.layer?.isOpen) return;
    super.open();
    const options = this.layer?.options;
    if (!options) return;
    const still = stillSince(options.anchor);
    const { onDismiss } = options;
    options.onDismiss = reason => (reason === "scroll" && still() ? false : onDismiss(reason));
  }
}

class OrcPaneMenu extends OrcMenu {
  constructor() {
    super();
    let still;
    this.addEventListener("open", () => { still = stillSince(this.trigger); });
    this.addEventListener("cancel", event => {
      if (event.detail?.reason === "scroll" && still?.()) event.preventDefault();
    });
    // The package places the layer when it opens, so one whose rows change
    // afterwards can grow off screen. syncOpenState re-places an open layer and
    // leaves focus alone, where show() would move it to the first row.
    new ResizeObserver(() => { if (this.open) this.syncOpenState(); }).observe(this.menu);
  }
}

if (typeof customElements !== "undefined") {
  for (const [name, component] of [
    ["orc-combobox", OrcPaletteCombobox],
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

// The theme toggle and Orc's own controls share one copy, independent of the editor.
export { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom';
