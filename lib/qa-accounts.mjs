// The browser both of QA's own testers use (qa-access.mjs and qa-tester.mjs):
// disposable test teams, sign-in through an enabled access plugin, and pages
// that can reach the app under test and nothing else.
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Gate } from './qa-gate.mjs';
import saml from './qa-saml.min.js';

const require = createRequire(import.meta.url);
// Below the guard on each page is the gate, the browser's only way out. These
// keep what does not use a proxy from going round it: a name looked up ahead of
// a visit, and WebRTC's own packets.
const NO_WAY_ROUND = ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE *.localhost , EXCLUDE 127.0.0.1 , EXCLUDE [::1]'];
export class Blocked extends Error {}
export function block(reason) { throw new Blocked(reason); }
export const reason = (error, fallback) => error instanceof Blocked ? error.message : fallback;
export const token = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);
export const text = value => typeof value === 'string' && value.trim() && value.length <= 1000;
export const find = (items, id) => items.find(item => item.id === id) || block('That test option is no longer available.');

export function localPage(origin, path) {
  if (typeof path !== 'string' || !/^\/(?!\/)/.test(path) || /[\s\\]/.test(path)) block('Choose a page in this app.');
  const target = new URL(path, origin);
  if (target.origin !== origin) block('Choose a page in this app.');
  return target.href;
}

function catalog(items, fields) {
  if (!Array.isArray(items) || !items.length || new Set(items.map(item => item.id)).size !== items.length
      || items.some(item => !token(item.id) || fields.some(field => !text(item[field])))) {
    block('The access plugin needs named test plans and accounts with unique IDs.');
  }
  return items;
}

// Chrome pauses every hop here, including redirects. A synthetic IdP address
// cannot be reached outside this tab. Never follow a redirect to a real IdP.
async function guard(page, origin, root, idp, identity) {
  const client = await page.context().newCDPSession(page);
  const flow = { posted: false, error: null, blocked: new Set() };
  const hosts = [origin, root].map(own => new URL(own).host);
  // Fetch does not pause a WebSocket, so one to anywhere else closes here.
  await page.routeWebSocket(url => !hosts.includes(url.host), socket => {
    flow.blocked.add('websocket ' + new URL(socket.url()).host);
    socket.close();
  });
  let issued = false;
  client.on('Fetch.requestPaused', async ({ requestId, request, resourceType }) => {
    const send = (method, args) => client.send('Fetch.' + method, { requestId, ...args }).catch(() => {});
    const url = new URL(request.url);
    if (url.origin === origin || url.origin === root) {
      if (issued && request.method === 'POST' && request.url === identity.acs) flow.posted = true;
      return send('continueRequest');
    }
    if (resourceType === 'Document') {
      if (idp && !issued && url.origin + url.pathname === idp.config.ssoUrl) {
        try {
          const form = idp.form(request, origin, identity);
          issued = true;
          return send('fulfillRequest', {
            responseCode: 200, body: Buffer.from(form).toString('base64'),
            responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }, { name: 'Cache-Control', value: 'no-store' }],
          });
        } catch {
          flow.error = 'The SAML request did not match the test team, issuer or callback.';
        }
      } else {
        flow.error = 'Sign-in left the local app or tried another identity provider.';
      }
    }
    flow.blocked.add(resourceType.toLowerCase() + ' ' + url.host);
    return send('failRequest', { errorReason: 'BlockedByClient' });
  });
  await client.send('Fetch.enable', { patterns: [{ urlPattern: 'http*' }] });
  return flow;
}

export class Accounts {
  constructor(job) {
    this.job = job;
    this.providers = new Map();
    this.teams = new Map();
    this.browsers = new Map();
    // Device pixels to a CSS pixel. Above 1, the page and its live picture are
    // drawn as sharp as a Retina screen shows them.
    this.scale = 1;
    this.gate = new Gate();
    this.state = { profiles: [], errors: [] };
  }

  async load(provider) {
    const plugin = await import(pathToFileURL(provider.path));
    const plans = catalog(plugin.plans, ['label']).map(({ id, label, sso }) => ({ id, label, sso: sso === true }));
    const accounts = catalog(plugin.accounts, ['name', 'role']).map(({ id, name, role }) => ({ id, name, role }));
    if (![plugin.prepare, plugin.cleanup, plugin.signIn].every(fn => typeof fn === 'function')) block('Incomplete test team setup.');
    return { plugin, profile: { id: provider.id, name: provider.name, plans, accounts, teams: [] } };
  }

  add(loaded) {
    this.state.profiles.push(loaded.profile);
    this.providers.set(loaded.profile.id, loaded);
  }

  async browser(interactive) {
    let browser = this.browsers.get(interactive);
    if (!browser?.isConnected()) {
      try {
        const { chromium } = require('@playwright/test');
        this.exit ||= this.gate.open();
        // Chromium goes straight to this computer's own addresses unless told not to.
        browser = await chromium.launch({ headless: !interactive,
          args: this.scale === 1 ? NO_WAY_ROUND : [...NO_WAY_ROUND, '--force-device-scale-factor=' + this.scale],
          proxy: { server: await this.exit, bypass: '<-loopback>' } });
        this.browsers.set(interactive, browser);
      } catch {
        block('Orc could not start Chromium. Check the local Playwright installation.');
      }
    }
    return browser;
  }

  async prepare(provider, plan, sso, selection, automatic) {
    const { profile, plugin } = provider;
    const useIdp = sso && plan.sso;
    if (selection) {
      const existing = this.teams.get(selection);
      if (!existing || existing.provider !== provider || existing.plan !== plan || Boolean(existing.idp) !== useIdp) {
        block('Choose a test team prepared for this plan and sign-in.');
      }
      return existing;
    }
    if (automatic) {
      for (const team of this.teams.values()) {
        if (team.provider === provider && team.plan === plan && Boolean(team.idp) === useIdp && team.automatic) return team;
      }
    }
    const owner = randomUUID();
    let idp;
    if (useIdp) {
      try { idp = saml.createIdp(); } catch { block('Orc could not create the test certificate. Check OpenSSL.'); }
    }
    const setup = { runId: this.job.runId, checkout: this.job.checkout, origin: this.job.origin, owner,
      plan: plan.id, accounts: profile.accounts, idp: idp?.config || null, block };
    const entry = { provider, plan, setup, idp, automatic };
    try {
      entry.team = await plugin.prepare(setup);
      if (entry.team?.owner !== owner || !text(entry.team?.label)) block('The plugin did not confirm a disposable test team.');
    } catch (error) {
      await plugin.cleanup({ ...setup, team: null });
      throw error;
    }
    this.teams.set(owner, entry);
    profile.teams.push({ id: owner, label: entry.team.label, plan: plan.id, sso: useIdp });
    return entry;
  }

  // A guarded page in a context of its own, which the caller closes.
  async page(origin, root, idp, identity, interactive = false) {
    const browser = await this.browser(interactive);
    for (const own of [origin, root]) this.gate.allow(own);
    const context = await browser.newContext({ baseURL: origin, serviceWorkers: 'block', ignoreHTTPSErrors: true, acceptDownloads: false,
      deviceScaleFactor: this.scale });
    context.setDefaultTimeout(8000);
    try {
      const page = await context.newPage();
      page.on('popup', popup => popup.close().catch(() => {}));
      return { context, page, flow: await guard(page, origin, root, idp, identity) };
    } catch (error) {
      await context.close();
      throw error;
    }
  }

  // A page ready for the plugin to sign in on, as one account of a test team.
  async open(choice, { interactive = false, automatic = false, check = null } = {}) {
    const provider = this.providers.get(choice.provider);
    if (!provider) block('Choose an enabled access plugin.');
    const { profile, plugin } = provider;
    const plan = find(profile.plans, choice.plan);
    const account = find(profile.accounts, choice.account);
    const sso = choice.sso === true;
    if (sso && !plan.sso && choice.expect !== 'deny') block('This plan does not offer test SSO.');
    const root = this.job.origin;
    if (choice.path) localPage(root, choice.path);
    const { setup, team, idp } = await this.prepare(provider, plan, sso, choice.team, automatic);
    const host = new URL(root);
    if (team.subdomain) {
      if (!/^[a-z0-9-]{1,63}$/.test(team.subdomain) || !host.hostname.endsWith('.localhost')) block('Invalid test subdomain.');
      host.hostname = team.subdomain + '.' + host.hostname;
    }
    const origin = host.origin;
    const args = { ...setup, origin, account, team, sso, path: choice.path, check };
    if (plugin.destination) args.path = await plugin.destination(args);
    localPage(origin, args.path);
    const identity = idp ? await plugin.identity(args) : null;
    return { ...await this.page(origin, root, idp, identity, interactive), plugin, args, idp, plan };
  }

  async close() {
    for (const browser of this.browsers.values()) await browser.close().catch(() => {});
    this.gate.close();
    for (const { provider, setup, team } of this.teams.values()) {
      try { await provider.plugin.cleanup({ ...setup, team }); }
      catch { this.state.errors.push(provider.profile.name + ' could not remove a disposable team.'); }
    }
    this.teams.clear();
  }
}
