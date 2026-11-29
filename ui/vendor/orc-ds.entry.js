// esbuild entry — bundled to ui/vendor/orc-ds.min.js via `pnpm run build:ui-vendor`.
// Registers the Orc design-system custom elements so orc-ui can use <orc-*> tags.
import { defineOrcElements } from "@orc-tools/orc-design-system/define";
import { OrcMenu, OrcSelect } from "@orc-tools/orc-design-system";
import { OrcStyledThemeToggle } from "./orc-theme-toggle.js";

// A select's menu is fixed to the viewport. Scrolling a separate Orc pane
// leaves the trigger in place, including when the run list reveals a row.
class OrcPaneSelect extends OrcSelect {
  constructor() {
    super();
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
