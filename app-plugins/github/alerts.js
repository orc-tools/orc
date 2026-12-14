import { openSignIn } from '/js/core.js';

const endpoint = '/api/github/alerts';

export function mountAlerts(card, signal) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop, { once: true });
  card.innerHTML = `<h3 class="integration-heading">Pull request alerts</h3>
    <p class="settings-note" data-polling role="status">Checking alert preferences…</p>
    <orc-switch class="settings-check" label="Comments and inline replies" data-alert="comments" disabled></orc-switch>
    <orc-switch class="settings-check" label="Submitted reviews" data-alert="reviews" disabled></orc-switch>
    <orc-switch class="settings-check" label="Failed checks on the latest commit" data-alert="checks" disabled></orc-switch>
    <p class="settings-note error" role="alert" data-error></p>
    <details data-webhook><summary>Set up instant alerts with a GitHub App</summary>
    <div class="integration-body">
      <p class="settings-note" data-funnel></p><a class="settings-note" data-funnel-help hidden target="_blank" rel="noopener noreferrer">Open Tailscale setup</a>
      <label class="settings-field"><span>Repository owner</span><input name="github-owner" autocomplete="off" spellcheck="false"></label>
      <p class="settings-note">On GitHub, confirm the app and select repositories. Comments on your PRs and failed checks will appear in Orc.</p>
      <orc-button size="compact" variant="primary" data-action="register" disabled>Set up on GitHub</orc-button>
      <hr class="integration-rule"><details><summary>Use an existing GitHub App</summary>
        <p class="settings-note">Set the webhook URL in your app on GitHub and enter the same secret here once.</p>
        <label class="settings-field"><span>This Mac’s webhook URL</span><input name="github-endpoint" readonly></label>
        <orc-copy-button size="compact" variant="ghost" data-copy>Copy URL</orc-copy-button>
        <label class="settings-field"><span>Webhook secret</span><input name="github-secret" type="password" autocomplete="off"></label>
        <orc-button size="compact" data-action="connect" disabled>Connect existing app</orc-button>
        <p class="settings-note">Give the app read access to pull requests, issues, Actions, checks and commit statuses. Subscribe to pull request, review, review comment, issue comment, workflow run, check run and status events.</p>
      </details>
      <p class="settings-note">Orc stores the signing secret on this device. The public URL accepts signed GitHub deliveries.</p>
      <hr class="integration-rule"><h3 class="integration-heading">Last delivery</h3>
      <p class="settings-note" data-delivery></p>
      <orc-button size="compact" variant="ghost" data-action="disable" hidden>Disconnect webhook</orc-button>
      <p class="settings-note error" role="alert" data-webhook-error></p>
    </div></details>`;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('github-alerts.css', import.meta.url).href;
  card.prepend(style);
  const find = selector => card.querySelector(selector);
  const owner = find('[name="github-owner"]');
  const secret = find('[name="github-secret"]');
  const webhook = find('[data-webhook]');
  const switches = [...card.querySelectorAll('[data-alert]')];
  let initialized = false;
  let generation = 0;
  let busy = false;
  let timer;
  async function request(options) {
    const r = await fetch(endpoint + (webhook.open && !options ? '?webhook=1' : ''), { cache: 'no-store', signal: controller.signal, ...options });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Could not check GitHub alerts.');
    return data;
  }
  function preferences(data) {
    for (const toggle of switches) {
      toggle.toggleAttribute('disabled', !data.available);
      toggle.checked = !!data.preferences?.[toggle.dataset.alert];
    }
    const active = switches.some(toggle => toggle.checked);
    find('[data-polling]').textContent = !data.available ? 'Manage alerts on the computer running Orc.'
      : !active ? 'Alerts are off. Choose what you want to hear about.'
      : !data.login ? 'Sign in to GitHub to receive alerts.'
      : !data.polling ? 'Background checks are paused. Check GitHub in Integrations.'
      : 'Orc checks your open pull requests every minute, including those opened outside Orc.';
    find('[data-error]').textContent = data.pollError || '';
  }
  async function refresh() {
    const id = ++generation;
    const expanded = webhook.open;
    const data = await request();
    if (controller.signal.aborted || id !== generation) return;
    preferences(data);
    if (!expanded) return;
    find('[data-funnel]').textContent = data.ready
      ? 'Tailscale Funnel is ready on this Mac. Choose the account that owns the repositories you want to follow.'
      : 'Connect Tailscale and enable Funnel on this Mac to receive live updates.';
    const help = find('[data-funnel-help]');
    help.hidden = !data.setupUrl;
    if (data.setupUrl) help.href = data.setupUrl;
    if (!initialized) owner.value = data.owner || data.login || '';
    initialized = true;
    find('[name="github-endpoint"]').value = data.endpoint || '';
    find('[data-copy]').setAttribute('value', data.endpoint || '');
    find('[data-action="register"]').disabled = !data.ready || !data.login;
    find('[data-action="connect"]').disabled = !data.ready || !data.login;
    find('[data-action="disable"]').hidden = !data.enabled;
    const state = data.running ? 'Listening for GitHub.' : data.enabled ? 'Reconnecting.' : 'No webhook connected.';
    find('[data-delivery]').textContent = state + (data.lastDelivery ? ' Last verified ' + new Date(data.lastDelivery).toLocaleString() + '.' : '');
    find('[data-webhook-error]').textContent = data.error || '';
  }
  function error(e) {
    if (controller.signal.aborted) return;
    find('[data-polling]').textContent = 'Could not refresh alert settings.';
    find(webhook.open ? '[data-webhook-error]' : '[data-error]').textContent = e.message;
  }
  async function poll() {
    try { if (!busy) await refresh(); } catch (e) { error(e); }
    clearTimeout(timer);
    if (!controller.signal.aborted && webhook.open) timer = setTimeout(poll, 15000);
  }
  async function act(e) {
    const button = e.target.closest('[data-action]');
    if (!button || busy || button.disabled) return;
    busy = true;
    button.disabled = true;
    try {
      ++generation;
      const action = button.dataset.action;
      const body = { action, endpoint: find('[name="github-endpoint"]').value };
      if (action === 'connect') body.secret = secret.value;
      if (action === 'register') body.owner = owner.value.trim();
      const data = await request({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      secret.value = '';
      if (data.url) openSignIn(data.url);
      button.disabled = false;
      await refresh();
    } catch (e) { button.disabled = false; error(e); } finally { busy = false; }
  }
  webhook.addEventListener('toggle', () => {
    clearTimeout(timer);
    if (!webhook.open) secret.value = '';
    poll();
  }, { signal: controller.signal });
  card.addEventListener('change', async event => {
    const toggle = event.target.closest('[data-alert]');
    if (!toggle) return;
    if (busy) { toggle.checked = !event.detail.checked; return; }
    const enabled = event.detail.checked;
    busy = true;
    ++generation;
    switches.forEach(el => { el.toggleAttribute('disabled', true); });
    try {
      const body = { action: 'preference', category: toggle.dataset.alert, enabled };
      await request({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch (e) {
      toggle.checked = !enabled;
      find('[data-error]').textContent = e.message;
      return;
    } finally {
      switches.forEach(el => { el.toggleAttribute('disabled', false); });
      busy = false;
    }
    await refresh().catch(error);
  }, { signal: controller.signal });
  card.addEventListener('click', act, { signal: controller.signal });
  poll();
  return () => {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    stop();
    secret.value = '';
    card.replaceChildren();
  };
}
