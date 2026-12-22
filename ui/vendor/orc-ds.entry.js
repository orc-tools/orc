// esbuild entry — bundled to ui/vendor/orc-ds.min.js via `pnpm run build:ui-vendor`.
// Registers the Orc design-system custom elements so orc-ui can use <orc-*> tags.
import { defineOrcElements } from "@orc-tools/orc-design-system/define";
import { OrcMenu } from "@orc-tools/orc-design-system";
import { OrcStyledThemeToggle } from "./orc-theme-toggle.js";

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
    // The package places the layer when it opens, so one whose rows change
    // afterwards can grow off screen. syncOpenState re-places an open layer and
    // leaves focus alone, where show() would move it to the first row.
    new ResizeObserver(() => { if (this.open) this.syncOpenState(); }).observe(this.menu);
  }
}

if (typeof customElements !== "undefined") {
  for (const [name, component] of [
    ["orc-menu", OrcPaneMenu],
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
