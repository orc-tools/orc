import { SITE_MARKS } from '/js/agent-marks.js';
import { esc, linkHtml } from '/js/core.js';
import { formatBytes } from '/js/download-notice.js';
import { SHORTCUT_IS_MAC } from '/js/shortcuts.js';
import { open } from './dialogs.js';

export const syncName = 'Sync with Cloudflare';
export const cloud = SITE_MARKS.cloudflare[1].replace('currentColor', '#f6821f');
const mark = cloud.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
const here = SHORTCUT_IS_MAC ? 'this Mac' : 'this computer';
const dashboard = linkHtml('https://dash.cloudflare.com/', 'Cloudflare dashboard');
const accountHelp = 'Check Settings → Account & devices → Cloudflare on this computer.';
const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const size = row => [count(row.items, 'save'), count(row.boards, 'board'),
  row.bytes ? formatBytes(row.bytes).replace('.0 MB', ' MB') : '0 B'].join(' · ');
const row = (label, value) => `<dt>${label}</dt><dd>${esc(value)}</dd>`;
const copyRow = (label, value) => `<dt>${label}</dt><dd class="la-copy"><span>${esc(value)}</span>
  <orc-copy-button variant="ghost" size="compact" value="${esc(value)}" aria-label="Copy ${label}">Copy</orc-copy-button></dd>`;
const button = (key, label, primary = false) => `<orc-button size="compact" variant="${primary ? 'primary' : 'ghost'}" data-sync="${key}">${label}</orc-button>`;
const cancel = button('cancel', 'Cancel');
const guidance = text => `<p class="la-guidance">${text}</p>`;

function status(sync) {
  if (sync.paused) return 'Sync paused';
  if (sync.conflicts.length) return 'Review changes';
  if (sync.error) return 'Sync failed';
  if (sync.busy) return 'Syncing…';
  if (sync.dirty) return 'Changes pending';
  return sync.last ? 'Up to date' : 'Waiting to sync';
}

function conflicts(rows) {
  if (!rows.length) return '';
  return `<p>Choose which version to keep on every computer. Cancel to leave both versions for later.</p>
    ${rows.map(({ section, local, remote }, i) => `<fieldset>
      <legend>${section === 'boards' ? 'Board' : 'Save'} · ${i + 1} of ${rows.length}</legend>
      <label><input type="radio" name="choice-${i}" value="local" required><span>This computer<br>${esc(local)}</span></label>
      <label><input type="radio" name="choice-${i}" value="remote" required><span>Cloudflare<br>${esc(remote)}</span></label>
    </fieldset>`).join('')}`;
}

// Only the local plugin handles sync. Display its status independently of
// library revisions, which need not change when a transfer finishes.
export function syncControls(trigger, request) {
  let sync, updateStatus;
  function update(next) {
    sync = next;
    trigger.disabled = false;
    const label = sync?.enabled ? status(sync) : '';
    trigger.querySelector('span').textContent = label && label !== 'Up to date' ? label : 'Sync';
    trigger.setAttribute('aria-description', label);
    trigger.toggleAttribute('data-attention', !!(sync?.error || sync?.conflicts.length));
    updateStatus?.();
  }

  function show() {
    const dialog = open(syncName, `<div class="la-sync-body" tabindex="-1"></div>
      <p class="la-error" role="alert" hidden></p><p class="la-wait" role="status"></p>
      <div slot="footer" class="la-footer"></div>`, 'la-sync');
    dialog.style.setProperty('--la-mark', `url("data:image/svg+xml,${encodeURIComponent(mark)}")`);
    dialog.setAttribute('no-light-dismiss', '');
    const body = dialog.querySelector('.la-sync-body'), footer = dialog.querySelector('.la-footer');
    const error = dialog.querySelector('.la-error'), wait = dialog.querySelector('.la-wait');
    let setup, preview, working = false, reviewing = false;
    const field = key => body.querySelector(`[data-field="${key}"]`);
    function clearKeys() {
      for (const input of body.querySelectorAll('[type=password]')) input.value = '';
    }
    function forget() {
      if (!preview) return;
      const { token } = preview;
      preview = null;
      request('sync-cancel', { token }).catch(() => {});
    }
    dialog.addEventListener('close', () => {
      updateStatus = null;
      clearKeys();
      forget();
    });
    dialog.addEventListener('cancel', event => {
      if (dialog.hasAttribute('no-close')) event.preventDefault();
    });
    function screen(heading, html, actions, focus = true) {
      updateStatus = null;
      clearKeys();
      error.hidden = true;
      dialog.setAttribute('heading', heading);
      body.innerHTML = html;
      footer.innerHTML = actions;
      if (focus) {
        body.inert = false;
        body.focus();
        body.scrollIntoView({ block: 'start' });
      }
    }

    function start() {
      const { account, bucket, wrangler } = setup;
      screen(syncName, `<p>Create a private space in Cloudflare R2 for your saves, original files and boards. Chats stay on ${here}.</p>
        <dl>${row('Cloudflare account', account)}${row('New bucket', bucket)}${row('On ' + here, size(setup))}</dl>
        ${guidance((wrangler ? 'Orc will use your Wrangler sign-in to create an empty bucket.' :
          'Enable R2 if needed and create an empty bucket in the Cloudflare dashboard.') +
          ' You’ll review the first upload separately. Cloudflare may charge for storage and requests.')}`,
      `<button class="la-join" data-sync="join">Join existing library</button>${cancel}` +
        (wrangler ? button('create', 'Create private bucket', true) : button('manual', 'Set up in dashboard', true)));
    }

    function credentials(join, manual = false) {
      screen(join ? 'Join existing library' : 'Give this computer access',
        `<dl>${row('Cloudflare account', setup.account)}${join ? '' : copyRow('Bucket', setup.bucket)}</dl>
        ${manual ? `<p>In the ${dashboard}, open R2 Object Storage, choose Create bucket and use the exact name above. Choose Standard storage and leave the bucket empty.</p>` : ''}
        ${join ? `<p>Copy both values from Sync on the other computer. Use the same Cloudflare account. Orc saves a local copy before merging.</p>
          <div class="la-form">
            <label>Bucket<input data-field="bucket" required maxlength="63" autocapitalize="off" spellcheck="false"></label>
            <label>Library ID<input data-field="library" required maxlength="32" pattern="[0-9a-fA-F]{32}" autocapitalize="off" spellcheck="false"></label>
          </div>` : ''}
        <p>In the ${dashboard}, go to R2 Object Storage → Manage API tokens. Create a token for ${here} with <strong>Object Read &amp; Write</strong> for this bucket only.</p>
        <div class="la-form">
          <label>Access Key ID<input type="password" data-field="access" required autocomplete="off" spellcheck="false"></label>
          <label>Secret Access Key<input type="password" data-field="secret" required autocomplete="off" spellcheck="false"></label>
        </div>
        ${guidance('Orc stores the keys in secure storage on ' + here + ' when you confirm sync. Keep them out of Chat.')}
        <label><input type="checkbox" data-field="private" required>In the bucket’s Settings, I checked that Public Development URL is disabled and there are no Custom Domains.</label>`,
        cancel + button('preview', join ? 'Preview merge' : 'Review first upload', true));
      field('bucket')?.addEventListener('input', () => { field('private').checked = false; });
    }

    function review() {
      const { first, bucket, account, upload, download, total } = preview;
      const heading = reviewing ? 'Review changes' : first ? 'Start syncing with Cloudflare?' : 'Join this Cloudflare library?';
      const label = reviewing ? 'Apply choices' : first ? 'Upload and sync' : 'Merge and sync';
      screen(heading, `<p>Sync ${here} with <strong>${esc(bucket)}</strong> in the ${esc(account)} account.
          Each computer will keep ${count(total.items, 'save')} and ${count(total.boards, 'board')}.</p>
        <dl>${row('Download to ' + here, size(download))}${row('Upload to Cloudflare', size(upload))}</dl>
        ${conflicts(preview.conflicts)}
        <p>From now on, edits and deletions sync both ways. You can restore deleted saves and boards for 30 days.</p>
        ${guidance('Chats stay on ' + here + '. You can turn off sync here at any time.')}`,
      cancel + button('confirm', label, true));
    }

    function manage() {
      let rendered;
      function refresh() {
        if (working || !dialog.open || rendered === JSON.stringify(sync)) return;
        if (!sync?.enabled) return dialog.close();
        const initial = !rendered;
        rendered = JSON.stringify(sync);
        const focused = document.activeElement?.dataset.sync;
        const { last, account, bucket, library, deleted, paused, busy } = sync;
        screen(syncName, `<div role="status"><strong>${status(sync)}</strong>
          ${sync.dirty && (paused || sync.error || busy || sync.conflicts.length) ? ' · Changes pending' : ''}
          ${guidance(last ? 'Last synced ' + new Date(last * 1000).toLocaleString() : 'No completed sync yet.')}
          ${sync.error ? `<p class="la-error">${esc(sync.error)}</p>` : ''}</div>
          <div class="la-sync-actions">${sync.conflicts.length && !paused ? button('review', 'Review changes', true) : ''}
            ${button('pause', paused ? 'Resume sync' : 'Pause sync')}
            ${!paused && !busy && !sync.conflicts.length ? button('retry', sync.error ? 'Retry sync' : 'Sync now') : ''}</div>
          <dl>${row('Cloudflare account', account)}${copyRow('Bucket', bucket)}${copyRow('Library ID', library)}</dl>
          ${guidance('To join on another computer, use the same account and copy the bucket name and library ID. Create separate keys there.')}
          <section><strong>Recently deleted</strong>
            ${guidance('Restore saves and boards for 30 days. After that, sync can permanently remove their files.')}
            ${deleted.map((entry, i) => `<div class="la-restore"><div>${esc(entry.title)}
              ${guidance((entry.section === 'boards' ? 'Board' : 'Save') + ' · Restore before ' + new Date(entry.expires * 1000).toLocaleString())}</div>
              ${button('restore-' + i, 'Restore')}</div>`).join('') || guidance('Nothing to restore.')}</section>`,
        `<button class="la-text la-danger" data-sync="stop">Stop sync…</button>${button('cancel', 'Done')}`, initial);
        updateStatus = refresh;
        if (focused) dialog.querySelector(`[data-sync="${focused}"]`)?.focus({ preventScroll: true });
      }
      updateStatus = refresh;
      refresh();
    }

    async function run(message, action, lock = false) {
      if (working) return;
      working = true;
      error.hidden = true;
      body.inert = true;
      footer.inert = true;
      dialog.toggleAttribute('no-close', lock);
      wait.textContent = message;
      try {
        await action();
      } catch (problem) {
        error.textContent = problem.message;
        error.hidden = false;
        error.scrollIntoView({ block: 'nearest' });
      } finally {
        working = false;
        wait.textContent = '';
        body.inert = false;
        footer.inert = false;
        dialog.removeAttribute('no-close');
        updateStatus?.();
      }
    }

    function loadSetup() {
      screen(syncName, guidance(accountHelp), cancel + button('setup', 'Try again'));
      return run('Checking Cloudflare access…', async () => {
        ({ setup } = await request('sync-setup', {}));
        if (dialog.open) start();
      });
    }

    function getPreview(reviewingSync) {
      reviewing = reviewingSync;
      if (!reviewing && ![...body.querySelectorAll('input')].every(input => input.reportValidity())) return;
      return run('Checking the library…', async () => {
        // No form submission, named password fields, saved draft or retry
        // object. Clear both inputs before waiting on the local request.
        const pending = reviewing ? request('sync-review', {}) : request('sync-preview', {
          accountId: setup.accountId, bucket: field('bucket')?.value.trim() ?? setup.bucket,
          library: field('library')?.value.trim().toLowerCase() || '',
          access: field('access').value.trim(), secret: field('secret').value.trim(), private: field('private').checked,
        });
        clearKeys();
        ({ preview } = await pending);
        if (!dialog.open) return forget();
        review();
      });
    }

    dialog.addEventListener('click', event => {
      const key = event.target.closest('[data-sync]')?.dataset.sync;
      if (!key || working) return;
      if (key === 'cancel') return dialog.close();
      if (key === 'setup') return loadSetup();
      if (key === 'join' || key === 'manual') return credentials(key === 'join', key === 'manual');
      if (key === 'create' && setup.wrangler) return run('Creating the bucket…', async () => {
        try {
          await request('sync-create', { accountId: setup.accountId, bucket: setup.bucket });
        } catch (problem) {
          // A matching sign-in can still lack bucket creation rights.
          setup.wrangler = false;
          start();
          throw problem;
        }
        if (dialog.open) credentials(false);
      }, true);
      if (key === 'preview' || key === 'review') return getPreview(key === 'review');
      if (key === 'confirm') {
        const choices = {};
        for (const [i, entry] of preview.conflicts.entries()) {
          const radio = body.querySelector(`[name="choice-${i}"]`);
          if (!radio.reportValidity()) return;
          choices[entry.section + '/' + entry.id] = body.querySelector(`[name="choice-${i}"]:checked`).value;
        }
        return run('Applying changes…', async () => {
          try {
            await request('sync-confirm', { token: preview.token, choices });
          } catch (problem) {
            if (dialog.open && sync?.enabled) {
              preview = null;
              manage();
            } else if (dialog.open) {
              const join = !preview.first;
              preview = null;
              credentials(join);
            }
            throw problem;
          }
          preview = null;
          if (dialog.open) manage();
        }, true);
      }
      if (key === 'stop') return screen('Stop sync on ' + here + '?',
        '<p>Your local files and the Cloudflare library will stay intact. Changes here will no longer sync.</p>',
        button('back', 'Cancel') + button('disconnect', 'Stop sync', true));
      if (key === 'back') return manage();
      if (key === 'disconnect') return run('Stopping sync…', async () => {
        await request('sync-stop', {});
        dialog.close();
      }, true);
      if (key === 'pause') return run('Updating sync…', () => request('sync-pause', { paused: !sync.paused }));
      if (key === 'retry') return run('Starting sync…', () => request('sync-retry', {}));
      if (key.startsWith('restore-')) {
        const { section, id } = sync.deleted[Number(key.slice(8))];
        return run('Restoring…', () => request('sync-restore', { section, id }));
      }
    });
    if (sync?.enabled) manage();
    else loadSetup();
  }

  return { show, update };
}
