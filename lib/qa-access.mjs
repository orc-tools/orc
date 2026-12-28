// One QA window's local checks. Only enabled plugin code defines fixtures,
// sign-in and observations. No agent, stored login or walkthrough playback.
import { posix } from 'node:path';
import { createInterface } from 'node:readline';
import { Accounts, block, find, localPage, reason, text, token } from './qa-accounts.mjs';

const elapsed = start => Math.round(performance.now() - start);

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

class Access extends Accounts {
  constructor(job, publish) {
    super(job);
    this.publish = publish;
    this.checks = new Map();
    this.state.rows = [];
  }

  async start() {
    for (const provider of this.job.providers) {
      try {
        const loaded = await this.load(provider);
        const { plans, accounts } = loaded.profile;
        const rows = matching(loaded.plugin.checks || [], this.job).map(check => {
          const plan = find(plans, check.plan);
          const account = find(accounts, check.account);
          const id = provider.id + '/' + check.id;
          const row = { id, title: check.title, why: check.why, expected: check.expected,
            role: account.role, plan: plan.label, sso: Boolean(check.sso), status: 'waiting' };
          const cached = this.job.previous.find(old => old.id === id && old.path === check.path);
          return { check: { ...check, provider: provider.id }, row: cached || { ...row, path: check.path } };
        });
        this.add(loaded);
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

  async visit(choice, row, interactive) {
    const started = performance.now();
    const { context, page, flow, plugin, args, idp } = await this.open(choice,
      { interactive, automatic: Boolean(row), check: row ? choice : null });
    let keep = false;
    try {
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
