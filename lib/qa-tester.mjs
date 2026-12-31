// The browser behind Test it for me (ui/qa_tester.py): one page of the app
// under test, driven one command a line. Each command is one of the few things
// a person does to a page. It can open no other site, and it runs no script.
//
// While someone watches, it also writes what the page shows and where Orc
// points: lines with an `event`, which answer no command. When they take
// control, `hold` notes where the page is, `hand` passes on what they do and
// `resume` puts the page back.
import { createInterface } from 'node:readline';
import { Accounts, block, localPage, reason } from './qa-accounts.mjs';

const OUTLINE_MAX = 14_000;
const KEYS = /^(?:(?:Shift|Control|Alt|Meta|ControlOrMeta)\+){0,2}(?:Enter|Escape|Tab|Backspace|Delete|Space|Home|End|PageUp|PageDown|Arrow(?:Up|Down|Left|Right)|[A-Za-z0-9])$/;
// How long the drawn cursor takes to reach what Orc clicks, and the shortest
// time between two pictures.
const TRAVEL = 450;
const FRAME_EVERY = 80;
const write = value => process.stdout.write(JSON.stringify(value) + '\n');
const pause = ms => new Promise(done => setTimeout(done, ms));
const said = error => String(error?.message || error).split('\n')[0].replace(/\u001b\[[0-9;]*m/g, '').slice(0, 300);

// Every scrolled box on the page, by its place in the tree, so a page that was
// loaded again can be scrolled back.
function readScroll() {
  const path = node => {
    const steps = [];
    for (let at = node; at !== document.documentElement; at = at.parentElement) steps.unshift([...at.parentElement.children].indexOf(at));
    return steps;
  };
  return [...document.querySelectorAll('*')].filter(node => node.scrollTop || node.scrollLeft)
    .map(node => ({ path: path(node), top: node.scrollTop, left: node.scrollLeft }));
}
function writeScroll(boxes) {
  for (const { path, top, left } of boxes) {
    const node = path.reduce((at, index) => at?.children[index], document.documentElement);
    node?.scrollTo({ top, left, behavior: 'instant' });
  }
}

// The dropdown at a point. Its list is the system's own, which no picture of
// the page has in it, so whoever has control is shown the options instead.
function selectAt([x, y]) {
  const node = document.elementFromPoint(x, y)?.closest('select');
  if (!node || node.disabled || node.multiple || node.size > 1) return null;
  node.focus();
  const box = node.getBoundingClientRect();
  return { x: box.x, y: box.y, width: box.width, height: box.height, picked: node.selectedIndex,
    options: [...node.options].slice(0, 200).map(option => ({ label: option.label, disabled: option.disabled })) };
}

class Tester extends Accounts {
  constructor(job) {
    super(job);
    this.scale = 2;
    this.watched = false;
    this.filming = Promise.resolve();
  }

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
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) this.tellPage(); });
    await this.film();
  }

  // ---------- what a watcher sees ----------

  watch(on) {
    this.watched = on;
    if (on) this.tellPage();
    this.film();
  }

  tellPage() {
    if (!this.watched || !this.visit) return;
    const url = new URL(this.visit.page.url());
    if (/^http/.test(url.protocol)) write({ event: 'page', path: url.pathname + url.search + url.hash });
  }

  // Starts or stops the pictures, one change at a time.
  film() {
    this.filming = this.filming.then(() => this.cast()).catch(() => {});
    return this.filming;
  }

  // Pictures of the page as it changes, for as long as someone watches. The
  // browser sends the next one once this one is acknowledged.
  async cast() {
    const { visit } = this;
    if (!visit || visit.page.isClosed()) return;
    if (!this.watched) {
      const cast = visit.cast;
      visit.cast = null;
      return cast?.detach();
    }
    if (visit.cast) return;
    const cast = visit.cast = await visit.context.newCDPSession(visit.page);
    let last = 0;
    cast.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
      if (visit.cast === cast && this.visit === visit) {
        write({ event: 'frame', image: data, width: metadata.deviceWidth, height: metadata.deviceHeight });
      }
      await pause(Math.max(0, last + FRAME_EVERY - Date.now()));
      last = Date.now();
      cast.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cast.send('Page.startScreencast', { format: 'jpeg', quality: 72, maxWidth: 2560, maxHeight: 1600 });
  }

  // Shows the cursor going to an element before Orc uses it. What it finds
  // out about the element is only for the picture: the action checks its own.
  async point(element, press) {
    if (!this.watched) return;
    try {
      await element.scrollIntoViewIfNeeded({ timeout: 1500 });
      const box = await element.boundingBox({ timeout: 1500 });
      if (!box) return;
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      write({ event: 'cursor', ...at });
      await pause(TRAVEL);
      if (press) write({ event: 'cursor', ...at, press: true });
    } catch { /* The action says what is wrong with the element. */ }
  }

  // ---------- someone else at the controls ----------

  async hold() {
    const page = await this.current();
    this.place = { url: page.url(), used: false, scrolled: false,
      scroll: await page.evaluate(readScroll).catch(() => []),
      cookies: await this.visit.context.cookies().catch(() => []) };
    return {};
  }

  async hand({ kind, x, y, dx, dy, clicks, key, text, index }) {
    const { page } = this.visit;
    if (kind === 'wheel') this.place.scrolled = true;
    else if (kind !== 'move') this.place.used = true;
    switch (kind) {
      case 'move': await page.mouse.move(x, y); break;
      case 'down': {
        await page.mouse.move(x, y);
        const select = await page.evaluate(selectAt, [x, y]).catch(() => null);
        if (select) return { select };
        await page.mouse.down({ clickCount: clicks });
        break;
      }
      case 'up': await page.mouse.move(x, y); await page.mouse.up({ clickCount: clicks }); break;
      case 'wheel': await page.mouse.move(x, y); await page.mouse.wheel(dx, dy); break;
      case 'key':
        if (!KEYS.test(key)) block('That key does nothing here.');
        await page.keyboard.press(key);
        break;
      case 'text':
        // One plain character is a key press, so the app's own shortcuts hear it.
        if (/^[ -~]$/.test(text)) await page.keyboard.press(text === ' ' ? 'Space' : text);
        else await page.keyboard.insertText(text);
        break;
      case 'choose': await page.locator('select:focus').selectOption({ index }); break;
      case 'back': await page.goBack({ waitUntil: 'commit' }); break;
      case 'forward': await page.goForward({ waitUntil: 'commit' }); break;
      case 'reload': await page.reload({ waitUntil: 'commit' }); break;
      default: block('Unknown browser command.');
    }
    return {};
  }

  // The page, sign-in and scroll position Orc left. A page someone only
  // scrolled is scrolled back; one they used is opened again, so nothing they
  // did to it is taken for something Orc saw.
  async resume() {
    const { page, context, flow } = this.visit;
    const { url, scroll, cookies, used, scrolled } = this.place;
    this.place = null;
    if (used) {
      await context.clearCookies();
      await context.addCookies(cookies);
      // The same address with a # in it would only move within the page.
      if (url.includes('#')) await page.goto('about:blank');
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await this.settle(page);
      flow.error = null;
      flow.blocked.clear();
      this.gate.refused.clear();
      this.notes = [];
    }
    if (used || scrolled) {
      await page.evaluate(writeScroll, [{ path: [], top: 0, left: 0 }, ...scroll]).catch(() => {});
    }
    return { used };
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
    const image = await page.screenshot({ type: 'jpeg', quality: 72, scale: 'css', timeout: 8000, animations: 'disabled' });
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
      case 'hold': return this.hold();
      case 'hand': return this.hand(command);
      case 'resume': return this.resume();
      case 'click': {
        const element = this.element(page, command.ref);
        await this.point(element, true);
        await element.click();
        break;
      }
      case 'fill': {
        const element = this.element(page, command.ref);
        await this.point(element, true);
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
  let tester, last;
  const answer = async command => {
    try {
      write({ ok: true, ...await tester.act(command) });
    } catch (error) {
      write({ ok: false, error: reason(error, said(error)) });
    }
  };
  try {
    for await (const line of input) {
      const command = JSON.parse(line);
      if (!tester) {
        tester = new Tester(command);
        write({ ok: true, ...await tester.start() });
      } else if (command.do === 'watch') {
        // Heard while Orc is part way through something, and never answered.
        tester.watch(command.on);
      } else {
        await last;
        last = answer(command);
      }
    }
    await last;
  } finally {
    await tester?.close();
  }
}

await main();
