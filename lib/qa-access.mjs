// One QA window's local checks. Only enabled plugin code defines fixtures,
// sign-in and observations. No agent, stored login or walkthrough playback.
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { posix } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import saml from './qa-saml.min.js';

const require = createRequire(import.meta.url);
const elapsed = start => Math.round(performance.now() - start);
class Blocked extends Error {}
function block(reason) { throw new Blocked(reason); }
const reason = (error, fallback) => error instanceof Blocked ? error.message : fallback;
const token = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);
const text = value => typeof value === 'string' && value.trim() && value.length <= 1000;
const find = (items, id) => items.find(item => item.id === id) || block('That test option is no longer available.');

function localPage(origin, path) {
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

function matching(checks, { files, pages }) {
  const matches = (paths, patterns) => paths.find(path => patterns?.some(glob => posix.matchesGlob(path, glob)));
  const result = [];
  for (const check of checks) {
    if (!['allow', 'deny'].includes(check.expect) || !text(check.expected)) continue;
    const page = matches(pages, check.pages);
    if (!page && !matches(files, check.files)) continue;
    if (!token(check.id) || !text(check.title) || result.some(row => row.id === check.id)) {
      block('Each automatic check needs a title and a unique ID.');
    }
    result.push({ ...check, path: check.path || page });
  }
  return result;
}

// Chrome pauses every hop here, including redirects. A synthetic IdP address
// cannot be reached outside this tab. Never follow a redirect to a real IdP.
async function guard(page, origin, root, idp, identity) {
  const client = await page.context().newCDPSession(page);
  const flow = { posted: false, error: null };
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
    return send('failRequest', { errorReason: 'BlockedByClient' });
  });
  await client.send('Fetch.enable', { patterns: [{ urlPattern: 'http*' }] });
  return flow;
}

async function verdict(check, args, flow) {
  const { page, plugin, path, origin } = args;
  const observed = await plugin.observe(args);
  if (!['allow', 'deny'].includes(observed?.access) || !text(observed.actual)) {
    block('The app did not show a recognised sign-in or refusal.');
  }
  const actual = [observed.actual];
  let ok = observed.access === check.expect;
  if (observed.access === 'allow') {
    if (check.sso && !flow.posted) {
      ok = false;
      actual.push('The app skipped test SSO.');
    }
    if (page.url() !== localPage(origin, path)) {
      ok = false;
      actual.push(`The app returned to ${new URL(page.url()).pathname} instead of ${new URL(path, origin).pathname}.`);
    }
  }
  for (const visibility of ['visible', 'hidden']) {
    for (const { selector, label } of check[visibility] || []) {
      const visible = await page.locator(selector).filter({ visible: true }).count() > 0;
      if (visible !== (visibility === 'visible')) {
        ok = false;
        actual.push(`${args.account.role} could ${visible ? '' : 'not '}see **${label}**.`);
      }
    }
  }
  return { status: ok ? 'passed' : 'failed', actual: actual.join(' ') };
}

class Access {
  constructor(job, publish) {
    this.job = job;
    this.publish = publish;
    this.providers = new Map();
    this.checks = new Map();
    this.teams = new Map();
    this.browsers = new Map();
    this.state = { profiles: [], rows: [], errors: [] };
  }

  async start() {
    for (const provider of this.job.providers) {
      try {
        const plugin = await import(pathToFileURL(provider.path));
        const plans = catalog(plugin.plans, ['label']).map(({ id, label, sso }) => ({ id, label, sso: sso === true }));
        const accounts = catalog(plugin.accounts, ['name', 'role']).map(({ id, name, role }) => ({ id, name, role }));
        if (![plugin.prepare, plugin.cleanup, plugin.signIn].every(fn => typeof fn === 'function')) block('Incomplete test team setup.');
        const profile = { id: provider.id, name: provider.name, plans, accounts, teams: [] };
        const rows = matching(plugin.checks || [], this.job).map(check => {
          const plan = find(plans, check.plan);
          const account = find(accounts, check.account);
          const id = provider.id + '/' + check.id;
          const row = { id, title: check.title, why: check.why, expected: check.expected,
            role: account.role, plan: plan.label, sso: Boolean(check.sso), status: 'waiting' };
          const cached = this.job.previous.find(old => old.id === id && old.path === check.path);
          return { check: { ...check, provider: provider.id }, row: cached || { ...row, path: check.path } };
        });
        this.state.profiles.push(profile);
        this.providers.set(provider.id, { plugin, profile });
        for (const { check, row } of rows) {
          this.checks.set(row.id, check);
          this.state.rows.push(row);
        }
      } catch (error) {
        this.state.errors.push(provider.name + ' · ' + reason(error, 'Could not load the access checks.'));
      }
    }
    this.publish(this.state);
    for (const row of this.state.rows) {
      if (this.closing) break;
      if (row.status === 'waiting') await this.run(row);
    }
  }

  async browser(interactive) {
    let browser = this.browsers.get(interactive);
    if (!browser?.isConnected()) {
      try {
        const { chromium } = require('@playwright/test');
        browser = await chromium.launch({ headless: !interactive });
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

  async visit(choice, row, interactive) {
    const started = performance.now();
    const provider = this.providers.get(choice.provider);
    if (!provider) block('Choose an enabled access plugin.');
    const { profile, plugin } = provider;
    const plan = find(profile.plans, choice.plan);
    const account = find(profile.accounts, choice.account);
    const sso = choice.sso === true;
    if (sso && !plan.sso && choice.expect !== 'deny') block('This plan does not offer test SSO.');
    const root = this.job.origin;
    if (choice.path) localPage(root, choice.path);
    const prepared = await this.prepare(provider, plan, sso, choice.team, Boolean(row));
    const { setup, team, idp } = prepared;
    const host = new URL(root);
    if (team.subdomain) {
      if (!/^[a-z0-9-]{1,63}$/.test(team.subdomain) || !host.hostname.endsWith('.localhost')) block('Invalid test subdomain.');
      host.hostname = team.subdomain + '.' + host.hostname;
    }
    const origin = host.origin;
    const args = { ...setup, origin, account, team, sso, path: choice.path, check: row ? choice : null };
    if (plugin.destination) args.path = await plugin.destination(args);
    localPage(origin, args.path);
    const identity = idp ? await plugin.identity(args) : null;
    const browser = await this.browser(interactive);
    const context = await browser.newContext({ baseURL: origin, serviceWorkers: 'block', ignoreHTTPSErrors: true, acceptDownloads: false });
    context.setDefaultTimeout(8000);
    let keep = false;
    try {
      const page = await context.newPage();
      page.on('popup', popup => popup.close().catch(() => {}));
      const flow = await guard(page, origin, root, idp, identity);
      if (row && !interactive) row.setupMs = elapsed(started);
      const checking = performance.now();
      try {
        await plugin.signIn({ ...args, page });
        if (flow.error) block(flow.error);
        if (interactive) {
          if (idp && !flow.posted) block('The app did not return through test SSO.');
          keep = true;
          page.once('close', () => context.close().catch(() => {}));
          return;
        }
        return await verdict(choice, { ...args, page, plugin }, flow);
      } catch (error) {
        if (flow.error) block(flow.error);
        throw error;
      } finally {
        if (row && !interactive) row.checkMs = elapsed(checking);
      }
    } finally {
      if (!keep) await context.close();
    }
  }

  async run(row) {
    Object.assign(row, { status: 'running', actual: '', setupMs: null, checkMs: null });
    this.publish(this.state);
    try {
      Object.assign(row, await this.visit(this.checks.get(row.id), row, false));
    } catch (error) {
      Object.assign(row, { status: 'blocked', actual: reason(error, 'Could not prepare the team or verify sign-in. Check the local app and try again.') });
    }
    this.publish(this.state);
  }

  async action(command) {
    this.state.message = null;
    const row = command.id ? find(this.state.rows, command.id) : null;
    if (command.do === 'retry' && row) return this.run(row);
    if (command.do !== 'open') block('Choose an access check.');
    const { provider, plan, account, sso, path, team } = command;
    await this.visit(row ? this.checks.get(row.id) : { provider, plan, account, sso, path, team }, row, true);
    this.state.message = 'Opened in a separate QA window.';
  }

  async close() {
    for (const browser of this.browsers.values()) await browser.close().catch(() => {});
    for (const { provider, setup, team } of this.teams.values()) {
      try { await provider.plugin.cleanup({ ...setup, team }); }
      catch { this.state.errors.push(provider.profile.name + ' could not remove a disposable team.'); }
    }
    this.teams.clear();
  }
}

async function main() {
  const input = createInterface({ input: process.stdin });
  const publish = state => process.stdout.write(JSON.stringify(state) + '\n');
  let access;
  input.on('close', () => { if (access) access.closing = true; });
  try {
    for await (const line of input) {
      const command = JSON.parse(line);
      if (!access) {
        access = new Access(command, publish);
        await access.start();
      } else {
        try { await access.action(command); }
        catch (error) { access.state.problem = reason(error, 'Could not open this session. Check the local app and test team.'); }
      }
      publish({ ...access.state, done: true });
      access.state.problem = null;
    }
  } finally {
    if (access) {
      await access.close();
      publish({ ...access.state, closed: true });
    }
  }
}

await main();
