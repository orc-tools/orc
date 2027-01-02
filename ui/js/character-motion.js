import { loadStyle } from './lazy-css.js';

export const themeAllowsCharacterMotion = (theme = document.documentElement.dataset.funMode) => theme !== 'basics';

export function usageSulkHtml() {
  // Chat can open before the sidebar. Hide the strip until its sheet crops it to one frame.
  loadStyle('/provider-usage.css');
  return '<span class="usage-sulk" aria-hidden="true"><img src="/assets/persona/usage-sulk.webp" width="0" alt="" draggable="false"></span>';
}
