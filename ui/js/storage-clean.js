// Auto clean: one button in Settings → Storage that checks everything Orc can
// clear by itself, lists it ticked, and moves it to the Bin in one press
// (ui/orc_storage_clean.py). What needs judgement goes to an agent instead, as
// one draft that starts only when the user presses Start.

import { $, esc, toast } from './core.js';
import { prefillNewConversation } from './panel-navigation.js';
import { formatSize, postStorage } from './storage-usage.js';

// New conversation's project value for "No project": these folders are Orc's
// own, not a repository's.
const NO_PROJECT = '';

const plural = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`;

const KINDS = {
  scratch: { label: 'Finished runs’ scratch files',
    hint: count => `Working files ${plural(count, 'finished run')} left behind. Plans, chats and screenshots stay.` },
  runs: { label: 'Settled runs’ large files',
    hint: count => `Recordings, full-size screenshots and old logs from ${plural(count, 'run')}. Plans, chats and smaller screenshots stay.` },
  versions: { label: 'Old Orc versions', hint: count => `${plural(count, 'version')} nothing is using.` },
};

// The folder as the user knows it: ~/.orc/runs rather than the full home path.
function shortPath(path, orcHome) {
  const home = String(orcHome || '').replace(/[\\/]\.orc$/, '');
  return home && path.startsWith(home) && path !== home ? `~${path.slice(home.length)}` : path;
}

export function deepCleanPrompt(usage) {
  const folders = usage?.folders || [];
  const orcHome = folders.find(row => !row.id)?.path
    || (folders[0]?.path || '').replace(/[\\/][^\\/]+$/, '');
  const sizes = folders.filter(row => row.id)
    .map(row => `- ${row.label}: ${shortPath(row.path, orcHome)}, ${formatSize(row.bytes)}`);
  return [
    `Find what else can go from Orc's folder (${orcHome ? shortPath(orcHome, orcHome) : '~/.orc'}, ${formatSize(usage?.totalBytes) || 'size unknown'}). Check every folder in it, and show me one list of what to archive or delete, largest first, with sizes.`,
    ...(sizes.length ? ['', 'The largest folders:', ...sizes] : []),
    '',
    'Keep the Orc version running now, the dictation model in use, dev server certificates, and anything the running Orc or an open run still needs. Ask me once before deleting anything.',
  ].join('\n');
}

export function draftDeepClean(usage) {
  prefillNewConversation(deepCleanPrompt(usage), null, null, NO_PROJECT);
  location.hash = 'new';
}

function itemHtml(item) {
  const kind = KINDS[item.id];
  return `<li>
      <orc-checkbox data-clean-kind="${esc(item.id)}" label="${esc(kind.label)}" checked></orc-checkbox>
      <span class="storage-clean-size">${formatSize(item.bytes)}</span>
      <small>${esc(kind.hint(item.count))}</small>
    </li>`;
}

// `usage` answers the sizes Settings shows now; `onCleaned` takes the new ones.
export function openStorageClean({ usage, onCleaned }) {
  const dialog = $('storage-clean');
  if (dialog.open) return;
  const body = $('storage-clean-body');
  const go = $('storage-clean-go');
  const cancel = $('storage-clean-cancel');
  const deeper = $('storage-clean-deeper');
  let closed = false, items = [];
  dialog.addEventListener('close', () => { closed = true; }, { once: true });
  cancel.onclick = () => dialog.close();
  deeper.onclick = () => { dialog.close(); draftDeepClean(usage()); };

  const say = text => { body.innerHTML = `<p role="status">${esc(text)}</p>`; };
  const picked = () => items.filter(item => body.querySelector(`[data-clean-kind="${item.id}"]`)?.checked);
  const pickedBytes = () => picked().reduce((sum, item) => sum + item.bytes, 0);
  const label = () => {
    const bytes = pickedBytes();
    go.textContent = bytes ? `Move ${formatSize(bytes)} to the Bin` : 'Move to the Bin';
    go.disabled = !picked().length;
  };
  const settle = text => {
    say(text);
    go.hidden = true;
    deeper.hidden = false;
    cancel.textContent = 'Done';
  };

  async function check() {
    go.hidden = true;
    deeper.hidden = true;
    cancel.textContent = 'Cancel';
    say('Checking what nothing needs any more…');
    try {
      ({ items } = await postStorage('audit'));
    } catch (error) {
      if (closed) return;
      say(`Could not check Orc’s files. ${error.message}`);
      go.textContent = 'Check again';
      go.disabled = go.hidden = false;
      go.onclick = check;
      return;
    }
    if (closed) return;
    items = items.filter(item => KINDS[item.id]);
    if (!items.length) return settle('Nothing to clean. Everything here is still in use, or needs your say.');
    body.innerHTML = `<ul role="list" aria-label="What can go">${items.map(itemHtml).join('')}</ul>
      <p>You can put anything back from the Bin until you empty it.</p>`;
    body.onchange = label;
    label();
    go.hidden = false;
    go.onclick = clean;
  }

  async function clean() {
    const kinds = picked().map(item => item.id);
    const bytes = pickedBytes();
    go.hidden = true;
    cancel.textContent = 'Close';
    say('Moving to the Bin… You can close this. It carries on.');
    let failed;
    try {
      const after = await postStorage('clean', { items: kinds });
      failed = after.error;
      onCleaned(after);
    } catch (error) {
      failed = error.message;
    }
    const title = failed ? 'Some files could not move to the Bin' : `Moved ${formatSize(bytes)} to the Bin`;
    const detail = failed || 'Empty the Bin to free the space.';
    if (closed) toast(title, { tone: failed ? 'error' : 'success', description: detail });
    else settle(`${title}. ${detail}`);
  }

  dialog.show();
  check();
}
