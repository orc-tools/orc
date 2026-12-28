// The browser behind Test it for me (ui/qa_tester.py): one page of the app
// under test, driven one command a line. Each command is one of the few things
// a person does to a page. It can open no other site, and it runs no script.
import { createInterface } from 'node:readline';
import { Accounts, block, localPage, reason } from './qa-accounts.mjs';

const OUTLINE_MAX = 14_000;
const KEYS = /^(?:(?:Shift|Control|Alt|Meta|ControlOrMeta)\+){0,2}(?:Enter|Escape|Tab|Backspace|Delete|Space|Home|End|PageUp|PageDown|Arrow(?:Up|Down|Left|Right)|[A-Za-z0-9])$/;
const said = error => String(error?.message || error).split('\n')[0].replace(/\u001b\[[0-9;]*m/g, '').slice(0, 300);

class Tester extends Accounts {
  async start() {
    for (const provider of this.job.providers) {
      try {
        this.add(await this.load(provider));
      } catch (error) {
        this.state.errors.push(provider.name + ' · ' + reason(error, 'Could not load the test accounts.'));
      }
    }
    return { profiles: this.state.profiles.map(({ id, name, plans, accounts }) => ({ id, name, plans, accounts })),
      errors: this.state.errors };
  }

  // The page the tester is on: signed out until it signs in.
  async use(opened, origin) {
    await this.visit?.context.close().catch(() => {});
    this.visit = { ...opened, origin };
    this.notes = [];
    const { page } = opened;
    // A person presses OK on "Are you sure?"; the tester is told it did.
    page.on('dialog', dialog => {
      this.notes.push(`The page asked "${dialog.message().slice(0, 200)}" and Orc pressed OK.`);
      dialog.accept().catch(() => {});
    });
    // A link to a new tab opens in this one.
    page.on('popup', popup => {
      const url = popup.url();
      const own = url.startsWith(origin + '/');
      this.notes.push(own ? 'That opened a new tab, which Orc shows here.' : 'That opened a new tab, which Orc closed.');
      if (own) page.goto(url).catch(() => {});
    });
    page.on('response', response => {
      if (response.status() >= 500) this.notes.push(`${response.status()} from ${new URL(response.url()).pathname}`);
    });
  }

  async current() {
    if (!this.visit || this.visit.page.isClosed()) {
      await this.use(await this.page(this.job.origin, this.job.origin, null, null), this.job.origin);
    }
    return this.visit.page;
  }

  async settle(page) {
    await page.waitForLoadState('load', { timeout: 8000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 1200 }).catch(() => {});
  }

  async outline() {
    const { page, flow, origin } = this.visit;
    await this.settle(page);
    let outline = await page.ariaSnapshot({ mode: 'ai', timeout: 8000 });
    if (outline.length > OUTLINE_MAX) outline = outline.slice(0, OUTLINE_MAX) + '\n[Orc cut the rest of this page.]';
    const url = new URL(page.url());
    const lines = [`Page: ${url.origin === origin ? url.pathname + url.search : page.url()}`, `Title: ${await page.title()}`];
    if (flow.error) lines.push('The page tried to leave this app, and Orc stopped it.');
    flow.error = null;
    const blocked = [...flow.blocked, ...this.gate.refused];
    this.gate.refused.clear();
    if (blocked.length) lines.push('Blocked, because they are not this app: ' + blocked.slice(0, 8).join(', '));
    lines.push(...this.notes.splice(0).slice(0, 6));
    return lines.join('\n') + '\n\n' + outline;
  }

  async picture() {
    const page = await this.current();
    const image = await page.screenshot({ type: 'jpeg', quality: 72, timeout: 8000, animations: 'disabled' });
    return image.toString('base64');
  }

  element(page, ref) {
    if (typeof ref !== 'string' || !/^(?:f\d+)?e\d{1,6}$/.test(ref)) block('Name an element by its ref from the outline, such as e12.');
    return page.locator('aria-ref=' + ref);
  }

  async act(command) {
    const page = await this.current();
    switch (command.do) {
      case 'open': {
        const response = await page.goto(localPage(this.visit.origin, command.path), { waitUntil: 'domcontentloaded', timeout: 30_000 });
        if (response && response.status() >= 400) this.notes.push(`The app answered ${response.status()}.`);
        break;
      }
      case 'look': return { text: await this.outline(), image: await this.picture() };
      case 'picture': return { image: await this.picture(), page: new URL(page.url()).pathname + new URL(page.url()).search };
      case 'click': await this.element(page, command.ref).click(); break;
      case 'fill': {
        const element = this.element(page, command.ref);
        if (await element.evaluate(node => node.tagName === 'SELECT')) await element.selectOption({ label: command.text });
        else await element.fill(command.text);
        break;
      }
      case 'press':
        if (!KEYS.test(command.key || '')) block('Press one key, such as Enter, Escape, Tab or ArrowDown.');
        await page.keyboard.press(command.key);
        break;
      case 'sign_in': {
        const { provider, plan, account, path } = command;
        const opened = await this.open({ provider, plan, account, path: path || '/' }, { automatic: true });
        await this.use(opened, opened.args.origin);
        await opened.plugin.signIn({ ...opened.args, page: opened.page });
        if (opened.flow.error) block(opened.flow.error);
        break;
      }
      default: block('Unknown browser command.');
    }
    return { text: await this.outline() };
  }
}

async function main() {
  const input = createInterface({ input: process.stdin });
  const answer = value => process.stdout.write(JSON.stringify(value) + '\n');
  let tester;
  try {
    for await (const line of input) {
      const command = JSON.parse(line);
      if (!tester) {
        tester = new Tester(command);
        answer({ ok: true, ...await tester.start() });
        continue;
      }
      try {
        answer({ ok: true, ...await tester.act(command) });
      } catch (error) {
        answer({ ok: false, error: reason(error, said(error)) });
      }
    }
  } finally {
    await tester?.close();
  }
}

await main();
