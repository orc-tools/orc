// The Slack plugin's settings screen: make a Slack app, give Orc its client
// ID and secret, sign in, and see what Pull requests last read with it.
// Settings' Integrations card shows the same state line and links here.

import { announce, esc, openSignIn } from '/js/core.js';
import { slackDoesHtml, slackStateHtml, stateHtml } from '/js/integrations.js';
import { secretStoreName } from '/js/platform.js';

// The screen reads its status again while open, so a sign-in in the browser
// or a Check now shows up without a reload. Nothing it reads calls Slack.
const POLL_MS = 15000;
const SLACK_APPS_URL = 'https://api.slack.com/apps';
const ANNOUNCED = {
  'save-app': 'Slack app saved.',
  'forget-app': 'Slack app forgotten. Paste its details again.',
  'sign-in': 'Finish signing in to Slack in your browser.',
  'sign-out': 'Signed out of Slack.',
  check: 'Checking Slack…',
  reactions: 'Reactions saved.',
};

function checkButton(slack) {
  return `<orc-button size="compact" variant="ghost" data-slack-action="check"${slack.checking ? ' disabled' : ''}>${slack.checking ? 'Checking…' : 'Check now'}</orc-button>`;
}

function appStep(signIn) {
  if (signIn.appSaved) {
    return `<li data-done><strong>Give Orc the app’s client ID and secret</strong><p>Saved for app <code translate="no">${esc(signIn.clientId || '')}</code>. The secret is in your ${secretStoreName()}.</p>
      <orc-button size="compact" variant="ghost" data-slack-action="forget-app">Change</orc-button></li>`;
  }
  return `<li><strong>Give Orc the app’s client ID and secret</strong><p>From the app’s Basic Information. Orc keeps the secret in your ${secretStoreName()}.</p>
      <div class="integration-app-fields" data-slack-app>
        <label class="settings-field"><span>Client ID</span><input type="text" name="slack-client-id" autocomplete="off" spellcheck="false" inputmode="decimal" placeholder="1234567890.1234567890" value="${esc(signIn.clientId || '')}"></label>
        <label class="settings-field"><span>Client secret</span><input type="password" name="slack-client-secret" autocomplete="off" spellcheck="false"></label>
      </div>
      <orc-button size="compact" variant="ghost" data-slack-action="save-app">Save</orc-button></li>`;
}

// Which reaction on a review post means picked up and which means done, and
// whether approving a PR adds done by itself. Off, the review card asks first.
export function reactionsHtml(slack) {
  const reactions = slack.reactions;
  if (!reactions?.choices) return '';
  const select = (field, label) => `<orc-select size="compact" label="${label}" data-slack-reaction="${field}">${(reactions.choices[field] || [])
    .map(choice => `<option value="${esc(choice.name)}"${choice.name === reactions[field] ? ' selected' : ''}>${esc(`${choice.emoji}  ${choice.name}`)}</option>`).join('')}</orc-select>`;
  return `<hr class="integration-rule">
    <h3 class="integration-heading">Reactions on review posts</h3>
    <p class="settings-note">What each reaction means to Orc. Pull requests reads posts with these, and Orc only adds one when you say so.</p>
    <div class="slack-reactions">${select('pickedUpReaction', 'Picked up')}${select('doneReaction', 'Done')}</div>
    <orc-switch class="settings-check" data-slack-auto label="Add Done for me when I approve a PR" aria-describedby="slack-auto-hint"${reactions.autoDoneOnApprove ? ' checked' : ''}></orc-switch>
    <p class="settings-hint" id="slack-auto-hint">Off: after you approve, your review card asks first with Add ${esc((reactions.choices.doneReaction || []).find(choice => choice.name === reactions.doneReaction)?.emoji || '')} in Slack.</p>`;
}

// A sign-in from before Ask for review could post lacks chat:write. The
// Slack app needs the scope too, or Slack leaves it out of the new sign-in.
function postingHtml(scopes) {
  return `<div class="settings-note slack-posting" role="note"><p><strong>Ask for review needs one more permission.</strong> Add the user token scope <code translate="no">chat:write</code> to your Slack app under OAuth &amp; Permissions (all of them: ${scopes}), then sign in again.</p>
      <orc-button size="compact" variant="ghost" data-slack-action="sign-in">Sign in again</orc-button></div>`;
}

export function slackScreenHtml(slack) {
  const signIn = slack.signIn || {};
  const notice = signIn.notice && !signIn.notice.ok ? `<p class="settings-note error" role="alert">${esc(signIn.notice.text)}</p>` : '';
  const scopes = (slack.scopes || []).map(scope => `<code translate="no">${esc(scope)}</code>`).join(' ');
  const account = signIn.signedIn ? `<div class="integration-total"><span>Signed in with app <code translate="no">${esc(signIn.clientId || '')}</code></span>
      <span class="integration-actions">${slack.prsOn ? checkButton(slack) : ''}<orc-button size="compact" variant="ghost" data-slack-action="sign-out">Sign out</orc-button></span></div>${signIn.canPost === false ? postingHtml(scopes) : ''}` : '';
  const steps = signIn.signedIn ? '' : `<hr class="integration-rule">
    <h3 class="integration-heading">Set up Slack</h3>
    <ol class="integration-steps">
      <li${signIn.appSaved ? ' data-done' : ''}><strong>Make a Slack app in your workspace</strong><p>Slack’s MCP server only lets in an app your workspace owns. In <a href="${SLACK_APPS_URL}" target="_blank" rel="noopener noreferrer">Your Apps</a>, create one from scratch. Under Agents, turn on the Slack Model Context Protocol (MCP) Server. Under OAuth &amp; Permissions, turn on PKCE, add the redirect URL <code translate="no">${esc(slack.redirectUri || 'http://localhost:4173/api/integrations/slack/callback')}</code>, and add the user token scopes ${scopes}. Then install it to your workspace; an admin may need to approve it.</p></li>
      ${appStep(signIn)}
      <li><strong>Sign in to Slack</strong><p>Slack asks once in your browser. Orc keeps its own sign-in, apart from Claude Code’s.</p>
        <orc-button size="compact" variant="ghost" data-slack-action="sign-in"${signIn.appSaved ? '' : ' disabled title="Save the app’s client ID and secret first"'}>Sign in</orc-button></li>
    </ol>`;
  // The shared line points signed-out people here, so this screen says what to do instead.
  const state = slack.state === 'signed-out' && !signIn.signedIn
    ? stateHtml('warn', 'Not signed in.', 'Follow the steps below. Until then Orc reads nothing from Slack.')
    : slackStateHtml(slack);
  return `${state}${notice}${account}${steps}
    <hr class="integration-rule">
    ${signIn.signedIn ? '' : '<h3 class="integration-heading">Once signed in</h3>'}
    ${slackDoesHtml(slack)}
    ${reactionsHtml(slack)}`;
}

function mountScreen(card, signal) {
  const body = document.createElement('div');
  body.className = 'integration-body slack-screen';
  const status = document.createElement('p');
  status.className = 'settings-note';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.hidden = true;
  body.textContent = 'Checking Slack…';
  card.append(body, status);
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop, { once: true });
  let timer = null;
  let painted = '';
  // The last status painted, to put a control back after a failed save.
  let shown = null;

  const showStatus = (message, error = false) => {
    status.hidden = !message;
    status.textContent = message;
    status.classList.toggle('error', error);
  };
  // Repainting only what changed keeps a half-typed client ID and the
  // focused button where they are.
  const paint = data => {
    shown = data;
    const html = slackScreenHtml(data);
    if (html === painted) return;
    painted = html;
    body.innerHTML = html;
  };
  const schedule = () => {
    clearTimeout(timer);
    if (!controller.signal.aborted) timer = setTimeout(load, POLL_MS);
  };
  async function load() {
    try {
      const response = await fetch('/api/slack', { signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Couldn’t check Slack (${response.status}).`);
      showStatus('');
      paint(data);
    } catch (error) {
      if (error.name === 'AbortError') return;
      showStatus(error.message || 'Couldn’t check Slack.', true);
    }
    schedule();
  }

  async function act(button, extra = {}) {
    const action = button.dataset.slackAction || 'reactions';
    const sent = { action, ...extra };
    if (action === 'save-app') {
      const fields = button.closest('li')?.querySelector('[data-slack-app]');
      sent.clientId = fields?.querySelector('[name="slack-client-id"]')?.value || '';
      sent.clientSecret = fields?.querySelector('[name="slack-client-secret"]')?.value || '';
    }
    button.disabled = true;
    try {
      const response = await fetch('/api/slack', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sent), signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Slack set-up failed (${response.status}).`);
      showStatus('');
      announce(ANNOUNCED[action] || '');
      button.blur();
      paint(data);
      schedule();
      if (action === 'sign-in' && typeof data.signInUrl === 'string') openSignIn(data.signInUrl);
    } catch (error) {
      if (error.name === 'AbortError') return;
      showStatus(error.message, true);
      if (button.isConnected) button.disabled = false;
      // A reaction or switch that did not save goes back to what is saved.
      if (action === 'reactions' && shown) {
        painted = '';
        paint(shown);
      }
    }
  }

  body.addEventListener('click', event => {
    const button = event.target.closest('[data-slack-action]');
    if (button && !button.disabled) act(button);
  }, { signal: controller.signal });
  // A reaction picked or the switch flipped saves straight away, as Settings' switches do.
  body.addEventListener('change', event => {
    const control = event.target.closest('[data-slack-reaction], [data-slack-auto]');
    if (!control) return;
    event.stopPropagation();
    const reactions = control.matches('[data-slack-auto]')
      ? { autoDoneOnApprove: !!control.checked } : { [control.dataset.slackReaction]: control.value };
    act(control, { reactions });
  }, { signal: controller.signal });
  // Settings wraps this screen in its own form, so Enter in a field saves
  // the app here instead of submitting that.
  body.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !event.target.closest('[data-slack-app]')) return;
    event.preventDefault();
    const save = body.querySelector('[data-slack-action="save-app"]');
    if (save && !save.disabled) act(save);
  }, { signal: controller.signal });
  load();
  return () => {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    stop();
    // The secret never outlives the screen.
    body.querySelectorAll('input').forEach(input => { input.value = ''; });
    body.remove();
    status.remove();
  };
}

export function activate({ signal, settings }) {
  settings?.(card => mountScreen(card, signal), {
    async signedIn(signal) {
      const response = await fetch('/api/slack', { signal, cache: 'no-store' });
      if (!response.ok) return undefined;
      const status = await response.json();
      return status.signIn?.signedIn;
    },
  });
  return () => {};
}
