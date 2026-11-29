import { esc, toast } from './core.js';
import { stripFrontMatter } from './diff.js';
import { openPlanComposer } from './panel-navigation.js';

const SHARE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';
const NOTION_MCP_PREFILL = 'Using the Notion MCP, export this plan to Notion as a private draft.';
const host = () => !window.ORC_INSTANCE?.remote && !window.ORC_LINK_VIEW;

export function planShareMenu() {
  return `<orc-menu class="plan-share-menu" label="Share plan" trigger-label="Share" size="compact">
    <span slot="trigger">${SHARE_ICON} Share</span>
    <button type="button" role="menuitem" data-plan-export="copy">Copy as Markdown</button>
    <button type="button" role="menuitem" data-plan-export="file">Export to file</button>
    <button type="button" role="menuitem" data-plan-export="artifact">Convert to Claude artifact</button>
    <button type="button" role="menuitem" data-plan-export="tailscale">Export as Tailscale link</button>
    <button type="button" role="menuitem" data-plan-export="notion">Export to Notion…</button>
  </orc-menu>`;
}

async function post(runId, data) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/plan-export`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || 'Orc could not finish this export.'), {
    status: response.status, code: result.code,
  });
  return result;
}

async function sourceDigest(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

// Reopening the dialog after a lost reply recovers the artifact already created.
function exportRequest(runId, digest, action) {
  const key = ['orc-plan-export', runId, digest, action].join('/');
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
  }
  return { id, key };
}

function download(title, text) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  link.href = url;
  link.download = (title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 100) || 'Plan') + '.md';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function dialogFor(view, heading, content) {
  view.shareDialog?.close();
  const dialog = document.createElement('orc-dialog');
  dialog.className = 'plan-export-dialog';
  dialog.setAttribute('heading', heading);
  dialog.innerHTML = content;
  document.body.append(dialog);
  view.shareDialog = dialog;
  dialog.addEventListener('close', () => {
    if (view.shareDialog === dialog) {
      view.shareDialog = null;
      view.root.querySelector('.plan-share-menu')?.shadowRoot?.querySelector('button')?.focus();
    }
    dialog.remove();
  }, { once: true });
  dialog.show();
  return dialog;
}

function linkHtml(url, label) {
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
}

async function exportArtifact(view, markdown) {
  const dialog = dialogFor(view, 'Convert to Claude artifact', `<p class="plan-export-note" role="status">Creating a private artifact in Claude…</p>
    <div class="plan-export-result"></div>`);
  const note = dialog.querySelector('[role="status"]');
  const result = dialog.querySelector('.plan-export-result');
  try {
    if (!host()) throw new Error('Continue in your Claude chat on this device.');
    const digest = await sourceDigest(markdown);
    const data = await post(view.planId, { action: 'artifact', requestId: exportRequest(view.planId, digest, 'artifact').id, sourceDigest: digest });
    if (!dialog.isConnected) return;
    note.textContent = 'Your private Claude artifact is ready.';
    result.innerHTML = linkHtml(data.url, 'Open artifact');
  } catch (error) {
    if (!dialog.isConnected) return;
    note.textContent = error.message;
    const request = 'Create a private Claude artifact from this plan. Keep its wording, headings, and lists.\n\n' + markdown;
    result.innerHTML = `<p>Copy the request, then paste it into a new Claude chat and send it.</p>
      <div class="plan-export-row"><orc-copy-button variant="ghost" size="compact">Copy request</orc-copy-button>${linkHtml('https://claude.ai/new', 'Open Claude')}</div>`;
    result.querySelector('orc-copy-button').setAttribute('value', request);
    const instance = window.ORC_INSTANCE;
    if (error.status === 502 && !instance?.windows && instance?.runsDir?.startsWith('/')) {
      const cwd = instance.runsDir + '/' + view.planId + '/planning';
      const prompt = 'Create a private Markdown artifact from planning.mdx. Omit the YAML front matter and preserve the plan text.';
      const url = 'claude-cli://open?cwd=' + encodeURIComponent(cwd) + '&q=' + encodeURIComponent(prompt);
      result.insertAdjacentHTML('afterbegin', `<p>${linkHtml(url, 'Continue in Claude Code')} and press Enter to send the prepared request.</p>`);
    }
  }
}

export function sharePlan(view, button) {
  const action = button.dataset.planExport;
  const markdown = stripFrontMatter(view.source);
  const title = view.model?.title || view.planRun.meta?.title || view.planId;
  if (action === 'copy') {
    if (!navigator.clipboard) return toast('Clipboard unavailable', { tone: 'error' });
    navigator.clipboard.writeText(markdown).then(() => toast('Markdown copied', { tone: 'success' }),
      () => toast('Could not copy the plan', { tone: 'error' }));
  } else if (action === 'file') download(title, markdown);
  else if (action === 'artifact') exportArtifact(view, markdown);
  else if (action === 'notion') {
    if (window.ORC_LINK_VIEW) return toast('Open this plan in Orc to export it to Notion.', { tone: 'info' });
    openPlanComposer({ runId: view.planId, title, markdown }, NOTION_MCP_PREFILL);
  } else if (!host()) toast('Open this plan on the computer running Orc to export it.', { tone: 'info' });
  else if (action === 'tailscale') {
    const event = new CustomEvent('orc:plan-share-link', { bubbles: true, cancelable: true, detail: { runId: view.planId } });
    if (button.dispatchEvent(event)) location.hash = 'settings/plugin/tailscale';
  }
}
