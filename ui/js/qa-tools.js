// The four ways to test a run by hand, in the order Orc lists them: the QA
// page and a run's QA tab offer them as cards, and an empty QA window as buttons.
const icon = paths => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const SCREEN = '<rect x="3" y="4" width="18" height="16" rx="2"/>';

// Each tool, and its line on the main checkout and on a run.
const QA_TOOLS = [
  ['browser', 'Browser', 'The app, in a tab', 'This run’s app', icon(`${SCREEN}<path d="M3 9h18"/><path d="M6 6.5h.01M8.5 6.5h.01"/>`)],
  ['terminal', 'Terminal', 'A sandboxed shell', 'A shell in its worktree', icon(`${SCREEN}<path d="m7 9 3 3-3 3"/><path d="M13 15h4"/>`)],
  ['mcp', 'MCP', 'Call its tools', 'Call its tools', icon('<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>')],
  ['api', 'API', 'Send it requests', 'Send it requests', icon('<path d="M4 8h15l-3.5-3.5"/><path d="M20 16H5l3.5 3.5"/>')],
];
export const QA_TOOL_KINDS = QA_TOOLS.map(([, name]) => name);

// The cards (ui/qa-page.css). `attr` carries each tool's id for the click.
export function qaToolsHtml({ attr, onRun = true, off = false, busy = '' }) {
  return `<div class="qa-home-tools" role="group" aria-label="Open">${QA_TOOLS.map(([tool, name, main, run, svg]) =>
    `<button type="button" class="qa-home-tool" ${attr}="${tool}"${off ? ' disabled' : ''}>${svg}<b>${name}</b><small>${busy === tool ? 'Opening…' : onRun ? run : main}</small></button>`).join('')}</div>`;
}
