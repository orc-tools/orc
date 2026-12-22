import { openQaWindow, qaBrowserEnabled, reserveQaWindow } from './qa-launch.js';
import { showToast } from './toast.js';

const reference = /\b(?:linear\.app\/[^/\s]+\/issue\/|github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+|sentry\.io\/(?:organizations\/[\w-]+\/)?issues\/\d+|[\w-]+\/[\w.-]+#\d+|sentry(?:\s+(?:error|issue|event))?[:#\s]+[\w-]+)/i;
const copied = /\b(?:steps to reproduce|reproduction steps|bug report|actual (?:behaviou?r|result)|expected (?:behaviou?r|result)|(?:type|reference|syntax|range)error:|(?:linear|github) (?:ticket|issue):)/i;

export function isReport(text) {
  return reference.test(text) || copied.test(text) || /\b[A-Z][A-Z0-9]{0,15}-[1-9]\d{0,11}\b/.test(text)
    || /(?:^|\s)#[1-9]\d{0,11}\b/.test(text) || /^(?:[a-f\d]{32}|\d{6,20})$/i.test(text.trim())
    || (/\bexpected\s*:/i.test(text) && /\bactual\s*:/i.test(text));
}

function encode(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(file);
  });
}

const held = new WeakMap();
// One listener for every bound composer, holding each only weakly: a listener
// per composer on window would keep every old Chat composer alive.
const bound = new Set();
window.addEventListener('orc-plugins-changed', () => {
  for (const ref of bound) {
    const prompt = ref.deref();
    if (!prompt) bound.delete(ref);
    else if (prompt.isConnected) held.get(prompt)?.sync();
  }
});

// Reports and images stay in memory until an explicit choice. Plan and Send
// still use the normal attachment tray when the user chooses either.
export async function stageReportFiles(prompt) {
  const draft = held.get(prompt);
  if (!draft?.files.length) return;
  draft.staging = true;
  try {
    await window.orcAttachFiles(prompt, draft.files.splice(0));
    draft.sync();
  } finally { draft.staging = false; }
}

export function bindReproduce(prompt, before, project) {
  const button = document.createElement('orc-button');
  button.setAttribute('size', 'compact');
  button.setAttribute('variant', 'secondary');
  button.className = 'reproduce';
  button.textContent = 'Reproduce';
  button.title = 'Check this report locally with fictional data';
  before.before(button);
  const tray = document.createElement('button');
  tray.className = 'reproduce-files';
  tray.type = 'button';
  prompt.closest('.newconv-prompt').querySelector('footer').before(tray);
  const files = [];
  const sync = () => {
    const report = isReport(prompt.value);
    if (!prompt.value) files.length = 0;
    // An edit may remove the ticket key while leaving personal text behind.
    if (report || !prompt.value) prompt.toggleAttribute('data-private-report', report);
    button.hidden = !report || !qaBrowserEnabled();
    tray.hidden = !files.length;
    tray.textContent = 'Remove ' + files.length + (files.length === 1 ? ' local attachment' : ' local attachments');
  };
  const draft = { files, sync };
  held.set(prompt, draft);
  tray.addEventListener('click', () => { files.length = 0; sync(); prompt.focus(); });
  prompt.addEventListener('input', sync, true);
  bound.add(new WeakRef(prompt));
  // A rich clipboard can contain both the report and a screenshot. Claim
  // that paste before the shared tray uploads its file and drops the text.
  prompt.addEventListener('paste', event => {
    const text = event.clipboardData?.getData('text/plain');
    if (!text || !isReport(text) || !event.clipboardData.files.length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    prompt.setRangeText(text, prompt.selectionStart, prompt.selectionEnd, 'end');
    files.push(...event.clipboardData.files);
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
  }, true);
  prompt.addEventListener('orc:before-attach', event => {
    if (draft.staging || !prompt.hasAttribute('data-private-report')) return;
    event.preventDefault();
    files.push(...event.detail);
    sync();
  });
  sync();

  button.addEventListener('click', async () => {
    if (button.disabled || !isReport(prompt.value)) return;
    const report = prompt.value;
    const repo = project();
    if (!repo) return showToast('Choose a project to reproduce this issue.');
    if (files.length > 3 || files.some(file => file.size > 4 * 1024 * 1024)) {
      return showToast('Use up to three screenshots, each under 4 MB.');
    }
    if (window.orcTextareaAttachments?.(prompt)?.length || window.orcTextareaUploading?.(prompt)) {
      return showToast('Remove staged files and add screenshots after the report for local processing.');
    }
    const popup = reserveQaWindow();
    button.disabled = true;
    button.textContent = 'Opening…';
    try {
      const images = await Promise.all(files.map(encode));
      const response = await fetch('/api/reproduce', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo, report, images }),
      });
      const data = await response.json();
      if (!response.ok || !data.runId) {
        if (popup) popup.close();
        return showToast(data.error || 'Orc could not start QA.');
      }
      if (prompt.value === report) {
        prompt.value = '';
        prompt.dispatchEvent(new Event('input', { bubbles: true }));
      }
      openQaWindow(data.runId, popup);
    } catch {
      if (popup) popup.close();
      showToast('Orc could not open the reproduction. Try again.');
    } finally {
      button.disabled = false;
      button.textContent = 'Reproduce';
    }
  });
}
