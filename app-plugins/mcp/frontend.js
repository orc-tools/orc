import { esc } from '/js/core.js';

const HELP = `<orc-accordion class="settings-hint connect-help" label="How to connect on your network">
    <ol>
      <li>Add the address above to your MCP client or bot.</li>
      <li>When the consent page asks for an owner code, click <strong>Show owner code</strong> and paste the code there.</li>
      <li>Grant <code>orc:read</code> and <code>orc:write</code> to view and start runs. Delivery and admin are separate permissions.</li>
    </ol>
    <p><strong>LAN only</strong> listens on your local network so devices on the same Wi-Fi or subnet can connect. <strong>Connect only</strong> exposes the server privately over Orc Connect (<a href="#settings/account/connect">account settings</a>). Use an approved OAuth client or a private token.</p>
    <p>If MCP dependencies are missing, run <code>orc-mcp setup --clients none</code>. Turning network access off keeps existing grants; run <code data-mcp-revoke>orc-mcp auth revoke</code> to revoke them.</p>
  </orc-accordion>`;

function channelNote(mode, channel) {
  if (mode === 'connect') {
    if (channel.error) return channel.error;
    if (channel.enabled && !channel.running) return 'On, but not running yet.';
    if (!channel.enabled && channel.owned) return 'Off. Orc Connect still has the saved route.';
    return '';
  }
  if (channel.error) return channel.error;
  if (channel.enabled && !channel.running) return 'On, but not running yet.';
  return '';
}

function statusLine(status, mode) {
  if (status?.eligible === false) return status.error || 'Manage MCP server in Orc on the host machine.';
  if (mode === 'connect') {
    const connect = status?.connect || {};
    if (!connect.available) return connect.error || 'Connect access needs the Orc Connect. Enable remote access in Account & devices.';
    if (!connect.connected) return connect.error || 'Orc Connect is not connected yet. Check Orc Connect account settings.';
    return `Orc Connect connected as ${connect.host}.`;
  }
  const lan = status?.lan || {};
  return lan.host
    ? `Listening on your local network (${lan.host}:${lan.port || 4174}).`
    : 'Connect to a local network (Wi-Fi or Ethernet) to share over LAN.';
}

function mountSettings(slot, pluginSignal) {
  const controller = new AbortController();
  const { signal } = controller;
  pluginSignal.addEventListener('abort', () => controller.abort(), { once: true, signal });
  slot.innerHTML = `<fieldset class="settings-fieldset mcp-settings">
      <legend class="settings-label">Network access</legend>
      <p class="settings-hint">Let MCP clients and bots on your local network or Orc Connect view and start runs. Connect uses a private client token or an approved OAuth client.</p>
      <p class="settings-note" data-mcp-network-note role="status" aria-live="polite">Checking network status…</p>
      <section class="connect-channel" aria-label="Network access">
        <orc-switch data-mcp-switch label="Network access" description="Let clients on your LAN or Orc Connect connect through MCP." disabled></orc-switch>
        <p class="settings-hint mcp-switch-hint" aria-hidden="true">Let clients on your LAN or Orc Connect connect through MCP.</p>
        <p class="settings-note connect-channel-status" data-mcp-status role="status"></p>
        <div class="lan-actions">
          <button type="button" class="settings-btn-inline" data-mcp-retry hidden>Retry connection</button>
          <button type="button" class="settings-btn-inline" data-mcp-remove hidden>Remove saved route</button>
        </div>
        <div class="mcp-reach" data-mcp-reach-row>
          <span class="settings-note" aria-hidden="true">Who can connect</span>
          <orc-segmented data-mcp-reach label="Who can connect" value="lan"><button type="button" value="lan">LAN only</button><button type="button" value="connect">Connect only</button></orc-segmented>
        </div>
        <div class="connect-live" data-mcp-owner hidden>
          <p class="connect-url" data-mcp-url></p>
          <p class="lan-code" data-mcp-code aria-live="polite"></p>
          <div class="lan-actions"><button type="button" class="settings-btn-inline" data-mcp-owner-show>Show owner code</button></div>
        </div>
        ${HELP}
      </section>
      <p class="settings-note" data-mcp-action role="status" aria-live="polite"></p>
    </fieldset>
    <fieldset class="settings-fieldset mcp-settings">
      <legend class="settings-label">Clients on this computer</legend>
      <p class="settings-hint">Claude Code and Codex connect over stdio. Run <code>orc-mcp setup --clients auto</code> to register them, then restart their MCP connection.</p>
    </fieldset>`;
  const part = name => slot.querySelector(`[data-mcp-${name}]`);
  let busy = false;
  let last = null;
  let selectedMode = null;

  const render = status => {
    last = status;
    const eligible = status?.eligible === true;
    const mode = selectedMode || (status?.mode === 'connect' ? 'connect' : 'lan');
    selectedMode = mode;
    const channel = mode === 'connect' ? (status?.connect || {}) : (status?.lan || {});
    const canEnable = mode === 'connect' ? !!channel.connected : !!channel.host;
    const enabled = !!channel.enabled;
    const running = !!channel.running;

    part('network-note').textContent = statusLine(status, mode);
    const toggle = part('switch');
    toggle.checked = enabled;
    toggle.toggleAttribute('disabled', !eligible || (!canEnable && !enabled));
    part('reach').value = mode;
    part('reach').toggleAttribute('disabled', !eligible);
    part('retry').hidden = !eligible || !enabled || running;
    part('retry').disabled = !canEnable;
    part('remove').hidden = !eligible || mode !== 'connect' || enabled || !channel.owned;
    part('status').textContent = eligible ? channelNote(mode, channel) : '';
    part('owner').hidden = !eligible || !running;
    part('url').innerHTML = running && channel.url
      ? `<a href="${esc(channel.url)}" target="_blank" rel="noopener" translate="no">${esc(channel.url)}</a><orc-copy-button variant="ghost" size="compact" value="${esc(channel.url)}">Copy</orc-copy-button>`
      : '';
    if (part('owner').hidden) part('code').textContent = '';
    if (mode === 'connect' && channel.host) {
      part('revoke').textContent = `orc-mcp auth revoke --state-dir ~/.orc/mcp/connect/${channel.host}`;
    } else {
      part('revoke').textContent = 'orc-mcp auth revoke --state-dir ~/.orc/mcp/lan';
    }
  };

  const refresh = async () => {
    const response = await fetch('/api/mcp-server', { cache: 'no-store', signal });
    if (response.status === 404) {
      return render({ eligible: false, error: 'Turn on the MCP server plugin in Settings → Plugins.' });
    }
    const status = await response.json();
    if (!selectedMode) selectedMode = status?.mode === 'connect' ? 'connect' : 'lan';
    render(status);
  };

  const perform = async (action, payload) => {
    if (busy) { render(last); return; }
    busy = true;
    const note = part('action');
    const controls = [...slot.querySelectorAll('button, orc-switch, orc-segmented')];
    controls.forEach(control => control.toggleAttribute('disabled', true));
    note.textContent = action ? 'Working…' : '';
    try {
      if (action) {
        const response = await fetch(`/api/mcp-server/${action}`, {
          method: 'POST',
          headers: payload ? { 'Content-Type': 'application/json' } : undefined,
          body: payload ? JSON.stringify(payload) : undefined,
          signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'MCP server action failed.');
        if (action === 'owner-code') {
          part('code').innerHTML = `<span class="lan-code-value mcp-owner-value" translate="no">${esc(data.code)}</span><orc-copy-button variant="ghost" size="compact" value="${esc(data.code)}">Copy code</orc-copy-button><span class="settings-note">Use once within five minutes.</span>`;
        } else {
          selectedMode = data?.mode === 'connect' ? 'connect' : 'lan';
          render(data);
        }
      }
      note.textContent = '';
    } catch (error) {
      if (signal.aborted) return;
      note.textContent = error.message;
    } finally {
      if (!signal.aborted) {
        controls.forEach(control => control.toggleAttribute('disabled', false));
        try { await refresh(); } catch { if (!signal.aborted) render({ eligible: false, error: 'Could not reach Orc. Reopen this page to retry.' }); }
      }
      busy = false;
    }
  };

  part('switch').addEventListener('change', event => {
    const mode = selectedMode || 'lan';
    perform(event.detail?.checked ? 'enable' : 'disable', event.detail?.checked ? { mode } : undefined);
  }, { signal });
  part('reach').addEventListener('change', event => {
    const nextMode = event.detail?.value === 'connect' ? 'connect' : 'lan';
    selectedMode = nextMode;
    const wasEnabled = !!(last?.lan?.enabled || last?.connect?.enabled);
    if (wasEnabled) {
      perform('enable', { mode: nextMode });
    } else {
      render(last);
    }
  }, { signal });
  part('retry').addEventListener('click', () => perform('enable', { mode: selectedMode || 'lan' }), { signal });
  part('remove').addEventListener('click', () => perform('disable'), { signal });
  part('owner-show').addEventListener('click', () => perform('owner-code'), { signal });
  perform();
  return () => controller.abort();
}

export function activate({ settings, signal, base }) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'mcp.css';
  document.head.append(style);
  settings(slot => mountSettings(slot, signal));
  return () => style.remove();
}
