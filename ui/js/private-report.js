const reference = /\b(?:linear\.app\/[^/\s]+\/issue\/|github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+|sentry\.io\/(?:organizations\/[\w-]+\/)?issues\/\d+|[\w-]+\/[\w.-]+#\d+|sentry(?:\s+(?:error|issue|event))?[:#\s]+[\w-]+)/i;
const copied = /\b(?:steps to reproduce|reproduction steps|bug report|actual (?:behaviou?r|result)|expected (?:behaviou?r|result)|(?:type|reference|syntax|range)error:|(?:linear|github) (?:ticket|issue):)/i;

function isReport(text) {
  return reference.test(text) || copied.test(text) || /\b[A-Z][A-Z0-9]{0,15}-[1-9]\d{0,11}\b/.test(text)
    || /(?:^|\s)#[1-9]\d{0,11}\b/.test(text) || /^(?:[a-f\d]{32}|\d{6,20})$/i.test(text.trim())
    || (/\bexpected\s*:/i.test(text) && /\bactual\s*:/i.test(text));
}

const held = new WeakMap();

// Neither an in-memory screenshot nor an unfinished upload has a reference
// yet. A draft with either is already different from a submitted draft.
export function hasPendingAttachments(prompt) {
  return Boolean(held.get(prompt)?.files.length || window.orcTextareaUploading?.(prompt));
}

// Reports and images stay in memory until an explicit choice. Plan and Send
// still use the normal attachment tray when the user chooses either.
export async function stageReportFiles(prompt) {
  const draft = held.get(prompt);
  if (!draft?.files.length) return true;
  const text = prompt.value;
  // Keep failed and untried files for retry. An edit or another paste during
  // staging needs a fresh press, not a send of the new draft.
  try {
    for (const file of draft.files.slice()) {
      draft.staging = file;
      // A removed file or a closed Chat must not leave a private thumbnail
      // on the next draft or in the detached composer's session storage.
      const stillWanted = () => prompt.isConnected && draft.files[0] === file;
      if (!await window.orcAttachFiles(prompt, [file], stillWanted)) return false;
      draft.files.shift();
      draft.sync();
      if (prompt.value !== text) return false;
    }
    return !draft.files.length;
  } finally { draft.staging = null; }
}

export function bindPrivateReport(prompt) {
  const tray = document.createElement('button');
  tray.className = 'private-report-files';
  tray.type = 'button';
  prompt.closest('.newconv-prompt').querySelector('footer').before(tray);
  const files = [];
  const sync = () => {
    const report = isReport(prompt.value);
    if (!prompt.value) files.length = 0;
    // An edit may remove the ticket key while leaving personal text behind.
    if (report || !prompt.value) prompt.toggleAttribute('data-private-report', report);
    tray.hidden = !files.length;
    tray.textContent = 'Remove ' + files.length + (files.length === 1 ? ' local attachment' : ' local attachments');
  };
  const draft = { files, sync };
  held.set(prompt, draft);
  tray.addEventListener('click', () => { files.length = 0; sync(); prompt.focus(); });
  prompt.addEventListener('input', sync, true);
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
    // An agent that refused this file must not get it back on the next send.
    if (event.defaultPrevented || draft.staging === event.detail[0] || !prompt.hasAttribute('data-private-report')) return;
    event.preventDefault();
    files.push(...event.detail);
    sync();
  });
  sync();
  return sync;
}
