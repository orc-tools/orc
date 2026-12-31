import { esc } from '/js/core.js';
import { agentMarkHtml } from '/js/agent-marks.js';
import { loadCloud } from '/js/connect-status.js';
import { setSettingsFoldValue, settingsFoldHtml } from '/js/settings-sections.js';

const CLIENTS = { grok: 'Grok Bot', claude: 'Claude Code', codex: 'Codex' };
const BOT = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
  <rect x="3" y="6.5" width="18" height="14.5" rx="5"/><path d="M12 6V3h-2M1 13v2m22-2v2M8.5 12v2m7-2v2M10 17.5h4"/></svg>`;
const QUESTION = 'Which Orc runs are waiting for my approval?';
const ANSWER = 'The checkout fix passed all its checks. It’s waiting for your approval to ship.';
const mark = client => client === 'grok' ? BOT : agentMarkHtml(client);

function clientPicker() {
  return `<div class="mcp-picker" data-mcp-client role="radiogroup" aria-label="Client">
    ${Object.entries(CLIENTS).map(([id, name]) => `<label>
      <input type="radio" name="mcp-client" value="${id}"${id === 'grok' ? ' checked' : ''}>
      <span>${mark(id)}${name}</span>
    </label>`).join('')}
  </div>`;
}

function localGuide(client) {
  const name = CLIENTS[client];
  const command = `orc-mcp setup --clients ${client}`;
  return `<div data-guide="${client}" hidden>
    <div class="mcp-task">
      <img src="/assets/persona/mcp/local.webp" alt="" width="152" height="152">
      <div class="mcp-words">
        <h4>Find Orc in ${name}</h4>
        <p>Open a new ${name} session on this computer. Type <code>/mcp</code> and look for <code>orc</code> in the server list.</p>
        <div class="mcp-actions">
          <orc-copy-button value="/mcp" size="compact">Copy /mcp</orc-copy-button>
          <span class="settings-note">Local clients have full access by default. No network setup needed.</span>
        </div>
      </div>
    </div>
    <orc-accordion class="mcp-repair" label="Orc isn’t listed?">
      <p>Orc registers installed clients automatically. If it missed ${name}, run this in Terminal:</p>
      <div class="mcp-command"><code translate="no">${command}</code><orc-copy-button variant="ghost" size="compact" value="${command}">Copy command</orc-copy-button></div>
      <p>Restart ${name} and check <code>/mcp</code> again. Keep Orc open while you work.</p>
    </orc-accordion>
  </div>`;
}

function example(client, question) {
  const name = CLIENTS[client];
  const copy = question ? `<orc-copy-button size="compact" value="${QUESTION}">Copy question</orc-copy-button>` : '';
  if (client === 'grok') {
    return `<div class="mcp-chat">
      <div class="mcp-sent"><span class="sr-only">You: </span>${question ? QUESTION : 'Add this MCP server to my connectors and show me the sign-in link: <span class="mcp-address">[your Orc address]</span>'}</div>
      <div class="mcp-reply">${BOT}<span><span class="sr-only">Grok Bot: </span>${question ? ANSWER : 'Here’s your sign-in link. Keep the page open while you approve in Orc.'}</span></div>
      ${copy}
    </div>`;
  }
  return `<div class="mcp-terminal" translate="no">
    <div class="mcp-input"><span aria-hidden="true">&gt;</span> ${question ? QUESTION : '/mcp'}</div>
    <div class="mcp-output"><span class="sr-only">${name}: </span>${question ? ANSWER : `MCP servers<br><strong>orc</strong> <span>${client === 'claude' ? 'Connected' : 'Enabled'}</span>`}</div>
    ${copy}
  </div>`;
}

// Both can run at once. Each keeps its own approvals, so an owner code belongs to one address.
const NETWORKS = {
  connect: ['Orc Connect', 'An HTTPS address that works from anywhere. Nothing gets in until you approve it here.'],
  lan: ['Local network', 'Also listen for devices on this network. Traffic isn’t encrypted, so use one you trust.'],
};

const networkHtml = (id, [label, description]) => `<div class="mcp-network" data-mcp-network="${id}">
    <orc-switch label="${label}" aria-describedby="mcp-${id}-hint" disabled></orc-switch>
    <p class="settings-hint" id="mcp-${id}-hint">${description}</p>
    <div class="mcp-network-live" hidden>
      <span class="mcp-url" data-mcp-url></span>
      <button type="button" class="settings-btn-inline" data-mcp-owner aria-label="Show owner code for ${label}">Show owner code</button>
    </div>
    <p class="lan-code" data-mcp-code aria-live="polite"></p>
    <div class="mcp-network-note"><p class="settings-note" data-mcp-note role="status"></p>
      <button type="button" class="settings-btn-inline" data-mcp-retry aria-label="Retry ${label}" hidden>Retry</button></div>
  </div>`;

function networkNote(id, network) {
  if (network.running) return '';
  if (network.enabled && network.error) return esc(network.error);
  if (!network.available) {
    if (id === 'lan') return 'Join a Wi-Fi or Ethernet network first.';
    return network.enabled ? 'Waiting for this computer to come online.'
      : '<a href="#settings/account/connect">Connect this computer</a> to turn this on.';
  }
  if (!network.enabled) return '';
  return network.installing ? 'Installing what the MCP server needs…' : 'Starting…';
}

function networkSummary(status) {
  if (!status.eligible) return 'On the computer running Orc';
  const all = Object.keys(NETWORKS);
  const running = all.filter(id => status[id].running).map(id => NETWORKS[id][0]);
  if (running.length) return running.join(' and ').replace('and Local', 'and local');
  const wanted = all.filter(id => status[id].enabled);
  if (!wanted.length) return 'Off';
  return wanted.some(id => status[id].error) ? 'Couldn’t start' : 'Starting…';
}

function mountSettings(slot, pluginSignal) {
  const controller = new AbortController();
  const { signal } = controller;
  pluginSignal.addEventListener('abort', () => controller.abort(), { once: true, signal });
  slot.innerHTML = `<fieldset class="settings-fieldset mcp-settings">
      <legend class="settings-label">Connect a client</legend>
      ${clientPicker()}
      <div data-guide="grok" class="connect-body" data-mcp-bot data-part="mcp"><p class="settings-hint is-waiting" role="status">Checking Orc Connect…</p></div>
      ${localGuide('claude')}${localGuide('codex')}
      <figure class="mcp-demo">
        <figcaption><span data-mcp-caption></span>
          <button type="button" data-mcp-flip><span></span><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10m-4-4 4 4-4 4"/></svg></button>
        </figcaption>
        <div data-mcp-example aria-live="polite"></div>
      </figure>
      ${settingsFoldHtml('mcp-network', 'Network', 'Checking…', `
        ${Object.entries(NETWORKS).map(([id, words]) => networkHtml(id, words)).join('')}
        <p class="settings-hint">Give a client the address it can reach. If its sign-in page asks for an owner code, use the one beside that address.</p>
        <p class="settings-note" data-mcp-action role="status" aria-live="polite"></p>`)}
    </fieldset>`;
  const part = name => slot.querySelector(`[data-mcp-${name}]`);
  let client = 'grok';
  const questions = {};
  const showExample = () => {
    const question = Boolean(questions[client]);
    part('caption').innerHTML = `${mark(client)}${CLIENTS[client]} example`;
    part('flip').querySelector('span').textContent = question ? 'Back to setup' : 'First question';
    part('flip').classList.toggle('back', question);
    part('example').innerHTML = example(client, question);
  };
  part('client').addEventListener('change', event => {
    client = event.target.value;
    for (const guide of slot.querySelectorAll('[data-guide]')) guide.hidden = guide.dataset.guide !== client;
    showExample();
  }, { signal });
  part('flip').addEventListener('click', () => {
    questions[client] = !questions[client];
    showExample();
  }, { signal });
  showExample();

  const rows = Object.keys(NETWORKS).map(id => [id, slot.querySelector(`[data-mcp-network="${id}"]`)]);
  const render = status => {
    setSettingsFoldValue('mcp-network', networkSummary(status));
    for (const [id, row] of rows) {
      const network = status.eligible ? status[id] : {};
      const find = selector => row.querySelector(selector);
      find('orc-switch').checked = Boolean(network.enabled);
      find('orc-switch').toggleAttribute('disabled', !network.enabled && !network.available);
      find('.mcp-network-live').hidden = !network.running;
      find('[data-mcp-url]').innerHTML = network.running
        ? `<code translate="no">${esc(network.url)}</code><orc-copy-button variant="ghost" size="compact" value="${esc(network.url)}">Copy</orc-copy-button>` : '';
      if (!network.running) find('[data-mcp-code]').textContent = '';
      find('[data-mcp-note]').innerHTML = status.eligible ? networkNote(id, network) : '';
      find('[data-mcp-retry]').hidden = !(network.enabled && network.error && !network.running);
    }
    if (!status.eligible) part('action').textContent = status.error || '';
  };

  // Connect starts its listener by itself, so look again until it answers.
  const START_POLL_MS = 3000;
  let generation = 0;
  let again;
  const read = async () => {
    const current = ++generation;
    clearTimeout(again);
    let status;
    try {
      const response = await fetch('/api/mcp-server', { cache: 'no-store', signal });
      status = response.status === 404
        ? { eligible: false, error: 'Turn on the MCP server plugin in Settings → Plugins.' }
        : await response.json();
    } catch {
      status = { eligible: false, error: 'Could not reach Orc. Reopen this page to retry.' };
    }
    if (signal.aborted || current !== generation) return;
    render(status);
    if (status.connect?.enabled && !status.connect.running) again = setTimeout(read, START_POLL_MS);
  };
  signal.addEventListener('abort', () => clearTimeout(again), { once: true });

  const send = async (action, body) => {
    const response = await fetch(`/api/mcp-server/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'MCP server action failed.');
    return data;
  };
  // One change at a time, since pairing above can start Connect too.
  const perform = async work => {
    const fold = slot.querySelector('[data-fold="mcp-network"]');
    generation++;
    clearTimeout(again);
    const focused = document.activeElement;
    part('bot').inert = fold.inert = true;
    part('action').textContent = 'Working…';
    let problem = '';
    try { await work(); } catch (error) { problem = error.message; }
    if (signal.aborted) return;
    await read();
    if (signal.aborted) return;
    part('action').textContent = problem;
    part('bot').inert = fold.inert = false;
    // inert drops the focus of the control that was pressed.
    if (document.activeElement === document.body && fold.contains(focused)) focused.focus();
  };
  for (const [id, row] of rows) {
    const change = enabled => perform(async () => {
      await send(id, { enabled });
      if (id === 'connect') await loadCloud();
    });
    row.querySelector('orc-switch').addEventListener('change', event => change(event.detail.checked), { signal });
    row.querySelector('[data-mcp-retry]').addEventListener('click', () => change(true), { signal });
    row.querySelector('[data-mcp-owner]').addEventListener('click', () => perform(async () => {
      const { code } = await send('owner-code', { channel: id });
      row.querySelector('[data-mcp-code]').innerHTML = `<span class="lan-code-value mcp-owner-value" translate="no">${esc(code)}</span><orc-copy-button variant="ghost" size="compact" value="${esc(code)}">Copy code</orc-copy-button><span class="settings-note">Use once within five minutes.</span>`;
    }), { signal });
  }

  const onBotAction = async (action, result) => {
    const ok = await result;
    if (signal.aborted) return;
    if (action === 'mcp-copy') read();
    if (ok) {
      questions.grok = action === 'mcp-approve';
      if (client === 'grok') showExample();
    }
  };
  read();
  import('/js/cloud-account.js').then(({ mountMcpGuide }) => {
    if (!signal.aborted) return mountMcpGuide(part('bot'), signal, onBotAction);
  }).catch(() => {
    if (!signal.aborted) part('bot').innerHTML = '<p class="settings-hint" role="alert">Couldn’t load pairing. Try <a href="#settings/account/connect-phone">Account &amp; devices</a>.</p>';
  });
  return () => controller.abort();
}

export function activate({ settings, signal, base }) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'mcp.css';
  document.head.append(style);
  settings(slot => mountSettings(slot, signal), { setup: { openOnEnable: true } });
  return () => style.remove();
}
