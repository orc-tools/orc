// Only the reviewed, digest-pinned baseline document runs in this browser.
// No request leaves this context. The coordinator carries JSON to the actors.
const { createInterface } = require('node:readline');
const { chromium } = require('@playwright/test');
// Buffer the first request even if the actors are ready before Chromium.
const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const origin = 'https://fixture.invalid';
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'";

async function run(browser) {
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block', permissions: [] });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  let fixture, html, body, resume, posted;
  const request = new Promise(resolve => { posted = resolve; });
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin || req.frame() !== page.mainFrame()) return route.abort();
    if (req.isNavigationRequest() && url.pathname === '/') {
      return route.fulfill({ body: html, contentType: 'text/html', headers: { 'Content-Security-Policy': policy } });
    }
    if (url.pathname !== fixture.endpoint) return route.abort();
    if (req.method() === 'GET') return route.fulfill({ json: body });
    const response = new Promise(resolve => { resume = resolve; });
    posted({ method: req.method(), body: req.postDataJSON(), cookie: await req.headerValue('cookie') });
    const reply = await response;
    await route.fulfill({ status: reply.status, json: reply.body });
  });
  const send = (payload, values = {}, ok = true) => process.stdout.write(JSON.stringify({ ok, payload, values }) + '\n');
  for await (const line of lines) {
    const message = JSON.parse(line);
    if (message.action === 'open') {
      ({ html, fixture } = message);
      body = message.payload.body;
      await context.addCookies([{ url: origin, name: fixture.cookie, value: message.payload.cookie, httpOnly: true }]);
      await page.goto(origin);
      await page.locator(fixture.input).waitFor();
      await page.clock.install();
      await page.clock.fastForward(3600000);
      send(null, { minutes: 60 });
    } else if (message.action === 'request') {
      await page.locator(fixture.input).fill(String(fixture.value));
      if (fixture.submit) await page.locator(fixture.submit).click();
      const payload = await request;
      send(payload, { field: Object.keys(payload.body)[0], expected: fixture.value });
    } else if (message.action === 'acknowledge') {
      resume(message.payload);
      await page.locator(fixture.saved).waitFor();
      send(null, { visible: await page.locator(fixture.saved).innerText() });
    } else if (message.action === 'reload') {
      body = message.payload;
      await page.reload();
      const input = page.locator(fixture.input);
      await input.waitFor();
      const actual = await input.inputValue();
      send(null, { expected: fixture.value, observed: Number(actual) }, actual === String(fixture.value));
    }
  }
}

(async () => {
  const browser = await chromium.launch({ timeout: 10000, chromiumSandbox: true, args: ['--disable-background-networking', '--disable-extensions', '--no-proxy-server',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-sync'] });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch(() => { process.exitCode = 1; });
