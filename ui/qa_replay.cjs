// One fresh, network-restricted browser for the throwaway check. Instructions
// and selectors come only from the installed provider, never from the recipe.
const { chromium } = require('@playwright/test');
const { readFileSync } = require('node:fs');

async function matches(page, condition) {
  if (!condition.visible?.length) return false;
  for (const selector of condition.visible) {
    if (!await page.locator(selector).isVisible()) return false;
  }
  for (const selector of condition.absent || []) {
    if (await page.locator(selector).count()) return false;
  }
  return true;
}

// Keep a frame before each action and at the verdict. Between them Chromium
// supplies changed frames. JPEGs keep playback independent of host video codecs.
async function recorder(page) {
  const session = await page.context().newCDPSession(page);
  const frames = [];
  const marks = [];
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  let budget = 6 * 1024 * 1024;
  session.on('Page.screencastFrame', ({ data, sessionId }) => {
    session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    if (frames.length && elapsed() - frames.at(-1)[0] >= 100 && budget >= data.length) {
      frames.push([elapsed(), data]);
      budget -= data.length;
    }
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 72 });
  async function mark() {
    const data = await page.screenshot({ type: 'jpeg', quality: 80 });
    marks.push(elapsed());
    frames.push([marks.at(-1), data.toString('base64')]);
  }
  return {
    mark,
    async finish() {
      await session.send('Page.stopScreencast');
      await mark();
      return { marks, frames };
    },
  };
}

async function check({ url, actions, outcomes, clock, record }) {
  const browser = await chromium.launch();
  try {
    const origin = new URL(url).origin;
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false,
      viewport: { width: 960, height: 600 } });
    await context.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin !== origin) return route.abort();
      // Check redirects as well as the initial request.
      return route.fetch({ maxRedirects: 0 }).then(response => route.fulfill({ response }), () => route.abort());
    });
    await context.routeWebSocket('**/*', socket => socket.close());
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    await page.clock.setFixedTime(new Date(clock));
    let camera;
    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
      if (!response?.ok()) return { verdict: 'trigger' };
      if (record) camera = await recorder(page);
      for (const action of actions) {
        await camera?.mark();
        if (action.click) await page.locator(action.click).click();
        else if (action.fill) await page.locator(action.fill).fill(action.value);
        else if (action.select) await page.locator(action.select).selectOption(action.value);
        else return { verdict: 'trigger' };
      }
    } catch { return { verdict: 'trigger' }; }
    // An unexpected screen or a missing symptom is not evidence of a fix.
    const until = Date.now() + 6000;
    while (Date.now() < until) {
      const hit = await matches(page, outcomes.reproduced);
      const alternative = await matches(page, outcomes['not-reproduced']);
      if (hit !== alternative) return { verdict: hit ? 'reproduced' : 'not-reproduced',
        recording: await camera?.finish() };
      await page.waitForTimeout(80);
    }
    return { verdict: 'unknown' };
  } finally {
    await browser.close();
  }
}

check(JSON.parse(readFileSync(0, 'utf8'))).then(result => process.stdout.write(JSON.stringify(result)))
  .catch(() => { process.exitCode = 1; });
