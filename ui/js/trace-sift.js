import { $, toast } from './core.js';
import { replacePromptRange } from './prompt-composer.js';
import { looksLikeLog, sift } from './trace-sift-evidence.js';

const example = `Customer: Northwind
Started PATCH "/documents/801?preview=true" for 192.0.2.12
Processing by Northwind::DocumentsController#update as JSON
  Parameters: {"owner"=>"alex@example.test", "title"=>"Launch"}
  Authorization: Bearer example-only
  SQL (3.4ms) SELECT * FROM documents
Completed 500 Internal Server Error in 246ms

NoMethodError (undefined method 'title' for nil:NilClass):
  app/services/publish.rb:48:in 'render'
  app/controllers/documents_controller.rb:21:in 'update'
  vendor/bundle/gems/actionpack/lib/dispatch.rb:12:in 'call'
  vendor/bundle/gems/rack/lib/runner.rb:81:in 'run'
Retrying in 2s
NoMethodError (undefined method 'title' for nil:NilClass):
  app/services/publish.rb:48:in 'render'`;

const actions = new WeakMap();

export function writable(prompt) {
  return prompt?.getClientRects().length && getComputedStyle(prompt).visibility === 'visible'
    && !prompt.disabled && !prompt.readOnly && !prompt.closest('[inert]');
}

export function logReviewAction() {
  const prompt = [$('nc-prompt'), $('chat-prompt')].find(writable);
  if (prompt?.id === 'chat-prompt' && $('chat-side-toggle')?.getAttribute('aria-expanded') === 'true') return;
  return actions.get(prompt);
}

export function bindLogReview(prompt, destination) {
  const open = () => openSift(prompt, destination);
  actions.set(prompt, open);
  // Capture on the wrapper before a textarea handler can save the original,
  // follow a link, or upload an attachment from a rich clipboard.
  prompt.closest('.newconv-prompt').addEventListener('paste', event => {
    if (event.target !== prompt || event.defaultPrevented || !event.cancelable || !writable(prompt)) return;
    const text = event.clipboardData?.getData('text/plain');
    if (!text || !looksLikeLog(text)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const { selectionStart, selectionEnd, selectionDirection } = prompt;
    openSift(prompt, destination, { text, selectionStart, selectionEnd, selectionDirection, files: !!event.clipboardData.files.length });
  }, true);
  return open;
}

// A composer can survive a project, computer or agent change. Bind review to
// both the actual text box and its destination, never just the current route.
function openSift(prompt, destination, paste) {
  if (!writable(prompt) || $('trace-sift-dialog')) return;
  const draft = prompt.value;
  const route = location.hash;
  const { key, label } = destination();
  const target = JSON.stringify(key);
  const stillHere = () => location.hash === route && writable(prompt) && JSON.stringify(destination().key) === target;
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'trace-sift-dialog';
  dialog.dataset.trackArea = 'Trace Sift';
  dialog.dataset.track = 'Close';
  dialog.setAttribute('heading', paste ? 'This looks like a log' : 'Paste a log');
  dialog.innerHTML = `
    ${paste ? '<div slot="description">The original text may contain private details.</div>' : ''}
    <div class="ts-input">
      <orc-textarea aria-label="Log to inspect" rows="5" placeholder="Paste an error, stack trace or support log here…" data-track="Log input"></orc-textarea>
      <p>Preview errors, requests and file locations on this device. Orc masks customer details it recognises. Only the clues you choose go into your draft.</p>
    </div>
    <div class="ts-review" hidden>
      <div class="ts-summary"><span role="status"></span><button type="button" aria-expanded="false" aria-controls="ts-clues" data-track="Toggle masked lines">Show masked lines</button></div>
      <div id="ts-clues" role="group" aria-label="Clues to add"></div>
      <p class="ts-note"></p>
    </div>
    <div class="ts-footer" slot="footer">
      <span class="ts-destination"></span>
      <orc-button variant="ghost" size="compact" data-example>Try an example</orc-button>
      <orc-button variant="ghost" size="compact" data-original hidden>Paste original</orc-button>
      <orc-button variant="ghost" size="compact" data-reset hidden>Paste another</orc-button>
      <orc-button size="compact" data-review hidden>Review</orc-button>
      <orc-button size="compact" data-add hidden>${paste ? 'Paste trimmed' : 'Add to draft'}</orc-button>
    </div>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const input = find('orc-textarea'), panel = find('.ts-review'), list = find('#ts-clues');
  const status = find('[role=status]'), reveal = find('button');
  const tryIt = find('[data-example]'), reset = find('[data-reset]'), review = find('[data-review]'), add = find('[data-add]');
  input.textarea.autocomplete = 'off';
  input.textarea.spellcheck = false;
  input.textarea.setAttribute('autocorrect', 'off');
  input.textarea.setAttribute('autocapitalize', 'off');
  find('.ts-destination').textContent = label.filter(Boolean).join(' · ');
  const selected = () => [...list.querySelectorAll('orc-checkbox')].filter(box => box.checked);
  function clear() {
    reveal.onclick = list.onchange = null;
    reveal.setAttribute('aria-expanded', 'false');
    reveal.textContent = 'Show masked lines';
    input.value = '';
    list.replaceChildren();
  }
  function inspect(text, sample = false) {
    clear();
    find('.ts-input').hidden = tryIt.hidden = review.hidden = true;
    panel.hidden = reset.hidden = false;
    if (!paste) dialog.setAttribute('heading', sample ? 'Review example log' : 'Review log evidence');
    if (text.length > 1_000_000 || !text.trim()) {
      status.textContent = text.length > 1_000_000 ? 'Paste a smaller section (up to 1 million characters).' : 'Paste plain text. Files stay out.';
      reveal.hidden = add.hidden = true;
      find('.ts-note').textContent = '';
      reset.focus();
      return;
    }
    const { lineCount, clues, skipped, omitted } = sift(text);
    reveal.hidden = add.hidden = !clues.length;
    if (paste && clues.length) {
      find('[slot=description]').textContent = 'Trim the log and mask recognised customer details before pasting?';
      reset.hidden = true;
    }
    for (const { clue, line, count } of clues) {
      const row = document.createElement('div');
      const box = document.createElement('orc-checkbox');
      box.dataset.track = 'Include clue';
      // Let a narrow review break at a path or namespace boundary without
      // inserting invisible characters into the draft's file names.
      box.dataset.clue = clue + (count > 1 ? ` (${count} lines)` : '');
      box.setAttribute('label', box.dataset.clue.replace(/::|\//g, '$&\u200b'));
      box.setAttribute('description', `First seen on line ${line}`);
      box.setAttribute('checked', '');
      const number = document.createElement('span');
      number.textContent = `L${line}`;
      const source = document.createElement('pre');
      source.hidden = true;
      row.append(box, number, source);
      list.append(row);
    }
    reveal.onclick = () => {
      const show = reveal.getAttribute('aria-expanded') === 'false';
      reveal.setAttribute('aria-expanded', String(show));
      reveal.textContent = show ? 'Hide masked lines' : 'Show masked lines';
      list.querySelectorAll('pre').forEach((source, i) => {
        source.hidden = !show;
        source.textContent = show ? clues[i].source : '';
      });
    };
    find('.ts-note').textContent = [
      skipped && `Skipped ${skipped} long ${skipped === 1 ? 'line' : 'lines'} (over 8,192 characters).`,
      omitted && `${omitted} more distinct ${omitted === 1 ? 'clue' : 'clues'} left out.`,
      clues.length ? 'Uncheck any file or code names that still identify a customer.'
        : 'No recognised error, failed request or stack frame. Try the lines around the failure. Nothing was added.',
      paste && clues.length && 'The original is unmasked.',
      paste?.files && 'Files stay out of both versions.',
    ].filter(Boolean).join(' ');
    list.onchange = () => {
      const count = selected().length;
      add.disabled = !count;
      status.textContent = `${lineCount.toLocaleString()} ${lineCount === 1 ? 'line' : 'lines'} · `
        + (clues.length ? `${count} of ${clues.length} selected` : 'No clues');
    };
    list.onchange();
    (list.querySelector('orc-checkbox') || reset).focus();
  }
  reset.onclick = () => {
    clear();
    panel.hidden = reset.hidden = add.hidden = review.hidden = true;
    find('.ts-input').hidden = tryIt.hidden = false;
    dialog.setAttribute('heading', 'Paste a log');
    input.focus();
  };
  tryIt.onclick = () => inspect(example, true);
  input.oninput = () => {
    tryIt.hidden = Boolean(input.value.trim());
    review.hidden = !tryIt.hidden;
  };
  review.onclick = () => inspect(input.value);
  // A rich paste may include a screenshot. Never let it bubble up to Orc's
  // global attachment handler, even when the focus is on a review control.
  dialog.addEventListener('paste', event => {
    event.preventDefault();
    event.stopPropagation();
    if (panel.hidden) inspect(event.clipboardData?.getData('text/plain') || '');
  });
  dialog.addEventListener('drop', event => { event.preventDefault(); event.stopPropagation(); });
  function insert(original) {
    if (!dialog.open) return;
    const clues = selected().map(box => box.dataset.clue);
    if (!original && !clues.length) return;
    // Closing the command palette briefly gives Chat a zero-length selection.
    // For ordinary paste use the selection captured before opening the dialog.
    const { selectionStart, selectionEnd, selectionDirection } = paste || prompt;
    const start = paste ? selectionStart : draft.length, end = paste ? selectionEnd : draft.length;
    const before = draft.slice(0, start), after = draft.slice(end);
    const gap = before.trim() ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
    const tail = after.trim() ? (after.startsWith('\n') ? '\n' : '\n\n') : '';
    const text = original ? paste.text : `${gap}Log evidence:\n• ${clues.join('\n• ')}${tail}`;
    dialog.close();
    if (!stillHere() || prompt.value !== draft) return toast('Draft or destination changed. Paste again to review.');
    replacePromptRange(prompt, start, end, text);
    const inserted = prompt.value;
    const lifetime = new AbortController();
    const notice = toast(original ? 'Original text pasted' : 'Evidence added to draft', { onDismiss: () => lifetime.abort(), actions: [{ label: 'Undo', onClick() {
      if (!stillHere() || prompt.value !== inserted) return;
      replacePromptRange(prompt, start, inserted.length - after.length, draft.slice(start, end));
      prompt.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    } }] });
    for (const [el, type] of [[prompt, 'input'], [window, 'hashchange']]) {
      el.addEventListener(type, notice.dismiss, { signal: lifetime.signal });
    }
  }
  add.onclick = () => insert(false);
  const close = () => dialog.close();
  window.addEventListener('hashchange', close);
  window.addEventListener('pagehide', close);
  dialog.addEventListener('close', () => {
    window.removeEventListener('hashchange', close);
    window.removeEventListener('pagehide', close);
    paste = null;
    clear();
    dialog.remove();
  });
  dialog.show();
  if (paste) {
    const original = find('[data-original]');
    original.hidden = false;
    original.onclick = () => insert(true);
    reset.textContent = 'Cancel';
    reset.onclick = close;
    inspect(paste.text);
  } else input.focus();
}
