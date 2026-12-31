// New vault: what it is called, what it is for and what it draws on, over the
// star field its page is then built in. And the strip that says how that goes.
import { announce, esc, watchSignIn } from '/js/core.js';
import { projectIconHtml } from '/js/filters.js';
import { ncAgents } from '/js/launch-options.js';
import { createStandaloneSelection, launchSetup } from '/js/launch-selection.js';
import { ensureLaunchControls } from '/js/secondary-screens.js';
import { tileHtml, vaultIcon } from './icons.js';
import { icon } from './parts.js';

const NAME_MAX = 60, SAY_MAX = 8000;
const CLOUD = '/api/vaults/.cloudflare';
const PLACEHOLDER = 'What should it show, or help you do? It builds its page from this.';

/** The minutes and seconds since `at`. */
function sinceText(at) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(at)) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The strip under the trip to a new page: what the builder is doing, for how long, and Stop. */
export function flightStrip({ stop }) {
  const node = document.createElement('div');
  node.className = 'pp-console pp-flight';
  node.innerHTML = `<span class="status-spinner" aria-hidden="true"></span>
    <p><strong role="status"></strong><span>You can leave. Orc tells you when it is ready.</span></p>
    <time aria-hidden="true"></time><button type="button" class="cmp-btn cmp-btn-compact">Stop</button>`;
  const [status, time, button] = ['strong', 'time', 'button'].map(name => node.querySelector(name));
  button.onclick = async () => {
    button.disabled = true;
    await stop();
    button.disabled = false;
  };
  let startedAt = '';
  const tick = setInterval(() => {
    if (!node.isConnected) clearInterval(tick);
    else if (startedAt) time.textContent = sinceText(startedAt);
  }, 1000);
  return {
    node,
    update({ activity, startedAt: at }) {
      startedAt = at;
      time.textContent = sinceText(at);
      const doing = activity || 'Getting ready';
      if (status.textContent !== doing) status.textContent = doing;
    },
  };
}

// Orc's own model picker, for the Claude model that builds the page.
async function mountPicker(slot, start) {
  const [selection] = await Promise.all([createStandaloneSelection({ agent: 'claude', ...start }), ensureLaunchControls()]);
  slot.innerHTML = '<orc-model-picker floating aria-label="Model that builds the page"><div slot="foot"><orc-effort-slider orc></orc-effort-slider></div></orc-model-picker>';
  const picker = slot.firstElementChild, slider = picker.querySelector('orc-effort-slider');
  const draw = () => {
    const state = { ...selection.snapshot(), hidden: ncAgents().filter(agent => agent !== 'claude') };
    slider.parentElement.hidden = !state.takesEffort && !state.fixedEffort;
    slider.selection = picker.selection = state;
    picker.setup = launchSetup(state);
  };
  picker.addEventListener('change', event => {
    if (event.target !== picker) return;
    selection.restore(picker.choice);
    draw();
  });
  slider.addEventListener('change', () => {
    selection.choose({ effort: slider.value });
    draw();
  });
  draw();
  return () => {
    const { model, effort = '' } = selection.value;
    return { ...(model && { model }), ...(effort && { effort }) };
  };
}

/** A web address as the user typed it, or '' when it is not one. */
function webAddress(text) {
  const typed = text.trim();
  try {
    const url = new URL(/^[a-z]+:/i.test(typed) ? typed : `https://${typed}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : '';
  } catch { return ''; }
}
const linkName = href => {
  const { hostname, pathname } = new URL(href);
  return hostname.replace(/^www\./, '') + (pathname === '/' ? '' : pathname);
};

/**
 * Builds the page in `host`. `data()` is /api/vaults as last read, `send(url,
 * body)` talks to it and `made(detail)` is told of the vault that was made.
 */
export function openCreate({ host, room, data, send, made }) {
  const page = document.createElement('div');
  page.className = 'vault-create';
  page.innerHTML = `<div class="plugin-group-tabbar is-project"><div class="pp-lead"><a class="pp-back" href="#vaults" aria-label="All vaults" title="All vaults">${icon('back')}</a>
      <span class="vc-icon"></span><h1 id="vaults-title" tabindex="-1">New vault</h1></div></div>
    <div class="pp-stage"></div>`;
  const [bar, stage] = page.children, title = bar.querySelector('h1');
  // What stands ahead in the sky: the vault, which is named there.
  const head = document.createElement('div');
  head.innerHTML = `<span class="pp-logo"></span><input class="vc-name" form="vault-new-form" id="vault-new-name" type="text" maxlength="${NAME_MAX}" autocomplete="off"
    placeholder="Name your vault" aria-label="Name"><p>What you add below goes past while it is built.</p>`;
  const [logo, name] = head.children;

  let form = null, repos = new Set(), links = [], template = null, picked = () => ({}), busy = false, asked = 0;

  function drawName() {
    const called = name.value.trim(), tile = size => (called ? vaultIcon({ name: called }, size) : tileHtml({ key: '', letters: '+', size, className: 'is-blank' }));
    logo.innerHTML = tile(72);
    bar.querySelector('.vc-icon').innerHTML = tile(20);
    title.textContent = called || 'New vault';
  }
  name.addEventListener('input', drawName);

  const chip = (kind, key, mark, label) => `<span class="vc-chip">${mark}<span>${esc(label)}</span>
    <button type="button" data-drop="${kind}" data-key="${esc(key)}" aria-label="Remove ${esc(label)}">${icon('close')}</button></span>`;
  function drawChips() {
    const known = data()?.repos || [];
    const html = [...(template ? [chip('template', template.id, icon('grid'), template.label)] : []),
      ...known.filter(repo => repos.has(repo.path)).map(repo => chip('repo', repo.path, projectIconHtml(repo.path, repo.name), repo.name)),
      ...links.map(link => chip('link', link, icon('link'), linkName(link)))].join('');
    form.querySelector('.vc-chips').innerHTML = html;
    const templates = data()?.templates || [];
    const row = (kind, key, on, mark, label) => `<button type="button" role="menuitemcheckbox" aria-checked="${on}" data-add="${kind}" data-key="${esc(key)}">${mark}<span>${esc(label)}</span></button>`;
    form.querySelector('.vc-add').innerHTML = `<span slot="trigger">${icon('plus')}Add a repo, link or file</span>
      <button type="button" role="menuitem" data-add="link">${icon('link')}<span>A link…</span></button>
      <button type="button" role="menuitem" data-add="file">${icon('file')}<span>Files…</span></button>
      ${known.map(repo => row('repo', repo.path, repos.has(repo.path), projectIconHtml(repo.path, repo.name), repo.name)).join('')}`;
    form.querySelector('.vc-templates').innerHTML = `<span slot="trigger">Start from a template</span>
      ${templates.filter(each => each.id !== 'blank').map(each => `<button type="button" role="menuitemradio" aria-checked="${template?.id === each.id}" data-add="template" data-key="${esc(each.id)}"><span class="vc-template"><b>${esc(each.label)}</b><small>${esc(each.purpose)}</small></span></button>`).join('')}`;
  }
  const say = text => { form.querySelector('.pp-error').textContent = text; };

  // Only an explicit setup click may create storage. A late sign-in or a
  // response for an earlier draft cannot change the selected destination.
  let checking = 0, destination = '';
  function storageChoices() {
    const row = form.querySelector('.vc-storage'), options = data()?.cloudStorage;
    if (busy || row.hidden === !options) return;
    row.hidden = !options;
    if (!options) {
      checking += 1;
      row.replaceChildren();
      form.querySelector('.vc-cloud').hidden = true;
      form.querySelector('.pp-go').disabled = false;
      return;
    }
    row.innerHTML = `<span>Storage</span><orc-segmented label="Vault storage" value="local"><button type="button" value="local">Local</button><button type="button" value="connect">Orc Connect</button><button type="button" value="cloudflare">Cloudflare</button></orc-segmented>`;
    row.querySelector('orc-segmented').addEventListener('change', () => storage());
  }

  async function storage(setupAccount) {
    const turn = ++checking, group = form.querySelector('.vc-storage orc-segmented');
    const info = form.querySelector('.vc-cloud'), go = form.querySelector('.pp-go');
    const local = group.value === 'local';
    destination = '';
    go.disabled = !local;
    say('');
    info.hidden = local;
    if (local) return;
    if (group.value === 'connect') {
      destination = data()?.cloudStorage?.connect;
      go.disabled = !destination;
      info.innerHTML = destination
        ? '<span>Orc encrypts notes and page files before syncing them. Files over 340 KB, boards and automations stay here.</span>'
        : '<span>Sign in to Orc Connect, turn on Settings sync and check your encryption key in <a href="#settings/account/connect">Account &amp; devices</a>.</span>';
      return;
    }
    info.textContent = setupAccount ? 'Setting up Cloudflare…' : 'Checking Cloudflare…';
    const { ok, data: cloud } = await send(CLOUD, setupAccount ? { account: setupAccount } : undefined);
    if (turn !== checking || !form) return;
    const settings = '<a href="#settings/account/cloudflare">Cloudflare settings</a>';
    const action = text => `<button type="button" class="cmp-btn cmp-btn-compact">${text}</button>`;
    if (!ok) {
      info.innerHTML = action('Try again');
      say(cloud.error || 'Could not check Cloudflare. Try again.');
      info.querySelector('button').onclick = () => storage();
    } else if (cloud.paused || (cloud.signedIn && !cloud.account)) {
      info.innerHTML = `${cloud.paused ? 'Resume Cloudflare' : 'Choose an account'} in ${settings}.`;
    } else if (cloud.signedIn && cloud.mismatch) {
      info.innerHTML = `Choose the original vault account in ${settings}.`;
    } else if (!cloud.worker && !cloud.permitted) {
      info.innerHTML = `<span>Allow Orc to read and write D1 databases in Cloudflare.</span>${action(cloud.signedIn ? 'Allow D1 access' : 'Connect Cloudflare')}`;
      if (cloud.notice) say(cloud.notice);
      info.querySelector('button').onclick = async event => {
        const button = event.currentTarget;
        button.disabled = true;
        const reply = await send('/api/cloudflare', { action: 'connect-vaults' });
        if (turn !== checking) return;
        button.disabled = false;
        if (!reply.ok || !reply.data.signInUrl) return say(reply.data.error || 'Could not start sign-in.');
        window.open(reply.data.signInUrl, '_blank', 'noopener');
        info.innerHTML = `<span>Finish in your browser, then return here.</span><a target="_blank" rel="noopener">Open sign-in</a>`;
        info.querySelector('a').href = reply.data.signInUrl;
        watchSignIn(async () => {
          const next = await send(CLOUD);
          if (turn !== checking) return true;
          if (!next.ok || next.data.notice || (next.data.permitted && next.data.account)
            || (next.data.signedInAt !== cloud.signedInAt && next.data.accountsChecked)) {
            await storage();
            return true;
          }
          return false;
        }, () => turn === checking && info.isConnected);
      };
    } else if (!cloud.configured) {
      info.innerHTML = `<span>Create or join <b>orc-vaults</b> in ${esc(cloud.name || cloud.account)}. Anyone with D1 access can read it. Cloudflare charges may apply.</span>${action('Set up storage')}`;
      info.querySelector('button').onclick = () => storage(cloud.account);
    } else {
      destination = cloud.worker || cloud.account;
      info.innerHTML = `<span>Sync notes and page files up to 1 MB each with <b>${esc(cloud.worker || cloud.name || cloud.account)}</b>. Boards and automations stay here.</span><a href="#vaults">All vaults</a>`;
      go.disabled = false;
    }
  }

  // The sky shows what the vault would know about.
  async function lend() {
    const turn = ++asked;
    const words = [...links.map(link => ({ kind: 'Link', text: linkName(link) })),
      ...[...repos].map(path => ({ kind: 'Repo', text: (data()?.repos || []).find(repo => repo.path === path)?.name || path }))];
    room.lend({ pictures: [], words });
    if (!repos.size) return;
    const { ok, data: found } = await send('/api/vaults/.references', { repos: [...repos] });
    if (!ok || turn !== asked) return;
    room.lend({ pictures: found.pictures.map(({ id }) => `/api/vaults/.references/${id}`), words: [...words, ...found.words] });
  }

  function newForm() {
    [repos, links, template, busy] = [new Set(), [], null, false];
    name.value = '';
    name.disabled = false;
    form = document.createElement('form');
    form.id = 'vault-new-form';
    form.className = 'pp-console';
    form.noValidate = true;
    form.dataset.orcAttachDrop = '';
    form.innerHTML = `<div class="vc-refs"><span class="vc-chips"></span><orc-menu class="vc-add" size="compact" no-chevron label="Add what it should know about" trigger-label="Add a repo, link or file"></orc-menu><orc-menu class="vc-templates" size="compact" label="Start from a template" trigger-label="Start from a template"></orc-menu></div>
      <div class="vc-link" hidden><input type="url" aria-label="Link to add" placeholder="Paste a link"><button type="button" class="cmp-btn" data-link-add>Add link</button></div>
      <textarea id="vault-new-prompt" rows="2" maxlength="${SAY_MAX}" aria-label="What it is for" placeholder="${PLACEHOLDER}" data-orc-attach data-orc-attachment-key="vault-new"></textarea>
      <input type="file" multiple hidden>
      <div class="vc-storage" hidden></div>
      <div class="vc-cloud" role="status" hidden></div>
      <p class="pp-error" role="alert"></p>
      <div class="pp-foot"><div class="pp-model"></div>${(data()?.accounts || []).length > 1 ? `<orc-select size="compact" class="vc-account" aria-label="Claude login it uses">${data().accounts.map(each =>
    `<option value="${esc(each)}">${esc(each)}</option>`).join('')}</orc-select>` : ''}
        <span class="pp-fine">You can leave while it builds.</span>
        <button type="submit" class="pp-go">${icon('rocket')}<span>Create vault</span></button></div>`;
    const box = form.querySelector('textarea'), files = form.querySelector('input[type=file]'), link = form.querySelector('.vc-link');
    const typed = link.firstElementChild;
    picked = () => ({});
    const wanted = form;
    mountPicker(form.querySelector('.pp-model'), data()?.defaults || {}).then(read => { if (form === wanted) picked = read; }, () => {});

    box.addEventListener('input', () => {
      box.style.height = 'auto';
      box.style.height = `${box.scrollHeight + 2}px`;
    });
    const change = () => {
      say('');
      drawChips();
      lend();
    };
    function addLink() {
      const href = webAddress(typed.value);
      if (!href) return say('That is not a web address. Paste the whole link.');
      if (!links.includes(href)) links.push(href);
      typed.value = '';
      link.hidden = true;
      change();
      return box.focus();
    }
    typed.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) addLink();
      else if (event.key === 'Escape') {
        link.hidden = true;
        form.querySelector('.vc-add').focus();
      } else return;
      event.preventDefault();
      event.stopPropagation();
    });
    files.addEventListener('change', () => {
      window.orcAttachFiles?.(box, [...files.files]);
      files.value = '';
    });
    form.addEventListener('click', event => {
      const { add, key, drop, linkAdd } = event.target.closest('button')?.dataset || {};
      if (linkAdd !== undefined) addLink();
      else if (add === 'link') {
        link.hidden = false;
        typed.focus();
      } else if (add === 'file') files.click();
      else if (add === 'repo') {
        if (!repos.delete(key)) repos.add(key);
        change();
      } else if (add === 'template') {
        const was = template;
        template = data().templates.find(each => each.id === key);
        if (!name.value.trim() || name.value === was?.name) name.value = template.name;
        if (!box.value.trim() || box.value === was?.starter) box.value = template.starter || '';
        drawName();
        change();
      } else if (drop) {
        if (drop === 'repo') repos.delete(key);
        else if (drop === 'link') links = links.filter(each => each !== key);
        else {
          if (box.value === template.starter) box.value = '';
          template = null;
        }
        change();
        box.focus();
      }
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      create(box);
    });
    drawChips();
    drawName();
  }

  async function create(box) {
    if (busy) return;
    const row = form.querySelector('.vc-storage'), choice = row.querySelector('orc-segmented')?.value || 'local';
    if (choice !== 'local' && !destination) return;
    const called = name.value.trim(), prompt = box.value.trim();
    const attachments = window.orcTextareaAttachments?.(box) || [];
    const stop = (text, focus) => {
      say(text);
      focus.focus();
    };
    if (!called) return stop('Name the vault first.', name);
    if (attachments.length && !prompt) return stop('Say what to do with the files you added.', box);
    if (window.orcTextareaUploading?.(box)) return stop('Wait for the files to finish adding.', box);
    const go = form.querySelector('.pp-go'), account = form.querySelector('.vc-account')?.value;
    busy = go.disabled = row.inert = true;
    say('');
    const { ok, data: reply } = await send('/api/vaults', { name: called, template: template?.id || 'blank', ...picked(), ...(account && { account }),
      storage: choice, ...(choice !== 'local' && { destination }),
      repos: [...repos], links, ...(prompt && { prompt }), ...(attachments.length && { attachments }) });
    busy = go.disabled = row.inert = false;
    if (!ok || !reply.vault?.slug) return stop(reply.error || 'Could not create the vault. Try again.', box);
    // The build reads the files where Orc staged them, so they stay there.
    window.orcClearAttachments?.(box);
    form.remove();
    form = null;
    announce(reply.buildError ? `Created ${called}. ${reply.buildError}` : prompt ? `Created ${called}. Building its page.` : `Created ${called}.`);
    return made(reply);
  }

  return {
    show(cloud) {
      if (!form) newForm();
      else drawChips();
      if (!page.isConnected) host.append(page);
      room.enter(stage, head);
      room.go('drift');
      if (form.parentElement !== stage) stage.append(form);
      storageChoices();
      const group = form.querySelector('.vc-storage orc-segmented');
      if (group && !busy) {
        if (cloud) group.value = 'cloudflare';
        if (group.value !== 'local') storage();
      }
      lend();
      name.focus({ preventScroll: true });
    },
    /** The vaults were read again: what can be added may have changed. */
    refresh() {
      if (!page.isConnected || !form) return;
      storageChoices();
      if (!busy && form.querySelector('.vc-storage orc-segmented')?.value === 'connect' && !destination) storage();
      if (!form.querySelector('orc-menu[open]')) drawChips();
    },
    hide() { checking += 1; page.remove(); },
  };
}
