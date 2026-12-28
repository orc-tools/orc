import { esc } from './dom-text.js';
import { canOpenPluginSettings, mutatePlugins, pluginOn } from './app-plugins.js';
import { cloudAccountStatus, loadCloud } from './connect-status.js';
import { PRESS_AFTER_MS, clockText, connectList, connectRow, connectState } from './connect-controls.js';

const permissions = {
  'orc:read': 'Read conversations and projects',
  'orc:write': 'Start and manage runs',
  'orc:deliver': 'Ship changes',
  'orc:admin': 'Change settings and run commands',
};
const plugin = () => window.ORC_APP_PLUGINS?.plugins?.find(item => item.id === 'mcp');
let model = {};
let generation = 0;
let copying = false;
const choices = new Map();

async function request(action, body) {
  const response = await fetch('/api/mcp-server/' + action, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { cache: 'no-store' });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not reach the MCP server. Try again.');
  return result;
}

function update(ui, data, user, action) {
  if (user !== cloudAccountStatus()?.userId) return;
  generation++;
  // The five-minute window stays open even after an answer. A poll shouldn't
  // send someone who already approved a request back to pasting the prompt.
  const same = model.user === user && model.url === data.url && model.until === data.until;
  const manual = same && !data.pending?.length ? model.manual : '';
  const lastAction = action ?? (same ? model.lastAction : null);
  if (data.pending?.length && !model.pending?.length) ui.say('mcp-clients', '');
  model = { ...data, user, manual, lastAction };
  for (const id of choices.keys()) {
    if (!data.pending?.some(row => row.id === id)) choices.delete(id);
  }
  ui.repaint();
}

async function mcpClients(ui, s) {
  const item = plugin();
  if (!s.features?.mcp && !(item && pluginOn(item))) return;
  const read = generation;
  try {
    const data = await request('clients');
    if (read === generation) update(ui, data, s.userId);
  } catch (error) {
    if (read === generation && s.features?.mcp) update(ui, { error: error.message }, s.userId);
  }
}

function approval(ui, row) {
  const { id, name, scopes, origin, number } = row;
  if (!choices.has(id)) {
    const choice = { locked: true, scopes: scopes.filter(scope => scope === 'orc:read') };
    choices.set(id, choice);
    // Only a full repaint can unlock the buttons. A checkbox change adopts the existing DOM.
    setTimeout(() => {
      choice.locked = false;
      ui.repaint();
    }, PRESS_AFTER_MS);
  }
  const choice = choices.get(id);
  const { locked } = choice;
  return `<section class="settings-automute" tabindex="-1" data-mcp-request="${esc(id)}">
      <div class="connect-line"><strong><bdi>${esc(name)}</bdi></strong><strong translate="no" class="connect-number">${esc(number)}</strong></div>
      <p class="settings-hint">Match this number in your browser. The client calls itself <bdi>${esc(name)}</bdi> and returns to <bdi>${esc(origin)}</bdi>.</p>
      ${scopes.map(scope => `<orc-checkbox class="settings-check" data-action="mcp-scope" data-id="${esc(id)}-${esc(scope)}" data-mcp-scope="${esc(scope)}" label="${esc(permissions[scope])}"${choice.scopes.includes(scope) ? ' checked' : ''}></orc-checkbox>`).join('')}
      <div class="connect-line">${connectState('Expires at ' + clockText(row.expires), 'wait')}
        <div class="connect-row-actions">
          ${ui.button('mcp-deny', 'Deny', { id, name, locked })}
          ${ui.button('mcp-approve', 'Approve', { id, name, primary: true, locked })}
        </div>
      </div></section>`;
}

function pairing(ui, s, { until, manual, lastAction, clients }, guide) {
  const pairingOpen = s.online && s.features?.mcp && until * 1000 > Date.now();
  const waiting = pairingOpen && (lastAction === 'pair' || (!lastAction && !clients?.length));
  const approved = pairingOpen && lastAction === 'approve';
  const bot = guide ? 'Grok Bot' : 'your bot';
  let title, hint, action;
  if (!s.signedIn || !s.remote || !s.online) {
    title = 'Start with Orc Connect';
    hint = s.unavailable ? s.error : !s.signedIn ? 'Sign in and choose Connect this computer. Then come back here to pair Grok Bot.'
      : s.remote ? 'Reconnect this computer before pairing a bot.' : 'Connect this computer to make Orc available to Grok Bot.';
    const label = !s.signedIn ? 'Open Orc Connect' : s.remote ? 'Check connection' : 'Connect this computer';
    action = guide ? `<a class="settings-btn-inline connect-primary" href="#settings/account/${s.signedIn ? 'connect-phone' : 'connect'}">${label}</a>` : '';
  } else if (approved) {
    title = `Try a question in ${bot}`;
    hint = 'Keep the sign-in page open until your bot finishes connecting. Then ask about a run.';
    action = ui.button('mcp-copy', 'Copy prompt for another bot', { busy: 'Preparing…' });
  } else {
    title = waiting ? `Paste the prompt into ${bot}` : guide ? 'Pair with Grok Bot' : 'Pair a bot';
    hint = waiting ? `Open the sign-in link by ${clockText(until)}. Keep the page open and come back here to match the number.`
      : `Paste the prompt into ${guide ? 'chat' : 'Grok Bot or another MCP bot'}. Open the sign-in link within five minutes, then match the number here.`;
    action = ui.button('mcp-copy', 'Copy connection prompt', { busy: 'Preparing…', primary: !waiting });
    const item = plugin();
    if (!s.features?.mcp) action += `<span class="settings-note">Copying turns on ${item && pluginOn(item) ? 'Private MCP' : 'the MCP server plugin'}.</span>`;
  }
  return `<div class="mcp-task">
      <img src="/assets/persona/mcp/${approved ? 'approved' : waiting ? 'waiting' : 'bot'}.webp" alt="" width="152" height="152">
      <div class="mcp-words">
        <h4 tabindex="-1">${title}</h4>
        <p>${esc(hint)}</p>
        ${action ? `<div class="mcp-actions">${action}</div>` : ''}
        ${manual && waiting ? `<code class="mcp-manual" translate="no">${esc(manual)}</code>` : ''}
        ${ui.note('mcp-clients')}
        ${!guide && !waiting && canOpenPluginSettings(plugin()) ? '<a class="settings-hint" href="#settings/plugin/mcp">See examples for Grok Bot, Claude Code and Codex</a>' : ''}
      </div>
    </div>`;
}

export function mcpHtml(ui, s, guide = false) {
  const data = s.signedIn && s.remote && model.user === s.userId ? model : {};
  const { clients = [], pending = [], error } = data;
  const active = s.features?.mcp && pending.length;
  return `<section class="connect-group" data-mcp-clients data-settings-anchor="mcp-clients">
      ${guide ? '' : '<h3 class="integration-heading" tabindex="-1">MCP clients</h3>'}
      ${active ? pending.map(row => approval(ui, row)).join('') + ui.note('mcp-clients') : pairing(ui, s, data, guide)}
      ${clients.length ? connectList(clients.map(row => connectRow({
        name: row.name, facts: [row.origin, ...row.scopes.map(scope => permissions[scope])],
        actions: ui.button('mcp-revoke', 'Revoke', { id: row.id, name: row.name, busy: 'Revoking…' }),
      }))) : ''}
      ${error ? `<p class="settings-note error">${esc(error)}</p>` : ''}
    </section>`;
}

async function prepare(ui) {
  const { userId } = cloudAccountStatus();
  const item = plugin();
  if (item && !pluginOn(item)) {
    await mutatePlugins(window.ORC_APP_PLUGINS, item.installed ? 'enable' : 'add', { id: 'mcp' });
  }
  for (let attempt = 0; attempt < 90; attempt++) {
    if (cloudAccountStatus()?.userId !== userId) throw new Error('Sign in again to connect a client.');
    const data = await request('pair', {});
    if (!data.installing) {
      if (!data.url) throw new Error('MCP is still starting. Try again.');
      await loadCloud();
      update(ui, data, userId, 'pair');
      return 'Add this MCP server to my connectors and show me the sign-in link: ' + data.url;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('MCP setup is taking a while. Try again in a minute.');
}

async function copyPrompt(ui) {
  if (copying) return;
  copying = true;
  try {
    // WebKit needs clipboard.write during the click, even when setup takes time.
    const text = prepare(ui);
    const clipboard = navigator.clipboard;
    const copied = (async () => {
      if (window.ClipboardItem && clipboard?.write) {
        const blob = text.then(value => new Blob([value], { type: 'text/plain' }));
        await clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      } else {
        await clipboard.writeText(await text);
      }
    })().then(() => true, () => false);
    const prompt = await text;
    if (await copied) return 'Prompt copied.';
    model.manual = prompt;
    return 'Select and copy the prompt above.';
  } finally {
    copying = false;
  }
}

function mcpActions(ui) {
  const decide = action => id => ({
    at: 'mcp-clients',
    work: async () => {
      const { userId } = cloudAccountStatus();
      const scopes = action === 'approve' ? choices.get(id)?.scopes : undefined;
      update(ui, await request(action, { id, scopes }), userId, action);
    },
    done: { approve: 'Access approved.', deny: 'Request denied.', revoke: 'Client revoked.' }[action],
  });
  return {
    'mcp-copy': () => ({ at: 'mcp-clients', work: () => copyPrompt(ui) }),
    'mcp-approve': decide('approve'), 'mcp-deny': decide('deny'), 'mcp-revoke': decide('revoke'),
  };
}

// The account page and the plugin both keep the approval on the screen that
// started pairing. Use the same lockout, scope choices and clipboard gesture.
export function bindMcp(ui, part, { signal, onAction } = {}) {
  const actions = mcpActions(ui);
  part.addEventListener('click', event => {
    const control = event.target.closest('[data-action]:not([disabled])');
    const action = control?.dataset.action;
    if (!Object.hasOwn(actions, action)) return;
    const { at, work, done } = actions[action](control.dataset.id);
    const result = ui.run(control, work, { at, done, failed: loadCloud });
    onAction?.(action, result);
  }, { signal });
  part.addEventListener('change', event => {
    const control = event.target;
    if (!control.matches('orc-checkbox[data-mcp-scope]')) return;
    const id = control.closest('[data-mcp-request]').dataset.mcpRequest;
    const choice = choices.get(id);
    choice.scopes = choice.scopes.filter(scope => scope !== control.dataset.mcpScope);
    if (control.checked) choice.scopes.push(control.dataset.mcpScope);
    ui.repaint({ adopt: part.dataset.part });
  }, { signal });
  async function poll() {
    if (signal?.aborted || !part.isConnected) return;
    const s = cloudAccountStatus();
    if (s?.remote && !document.hidden && part.getClientRects().length) await mcpClients(ui, s);
    setTimeout(poll, 2500);
  }
  poll();
}
