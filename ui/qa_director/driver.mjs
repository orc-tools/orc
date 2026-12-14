#!/usr/bin/env node
/**
 * Local Auto-QA Playwright driver.
 * Modes: "guided", "account", "walkthrough", "replay-before", "break-it".
 */
import { createInterface } from 'node:readline';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function parseArgs(argv) {
  let jobPath = '';
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--job' && argv[i + 1]) jobPath = argv[++i];
  }
  if (!jobPath) throw new Error('Missing --job <path>');
  return JSON.parse(readFileSync(jobPath, 'utf8'));
}

function writeJsonAtomic(filePath, value) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  renameSync(tmp, filePath);
}

function isLocalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'
          || parsed.hostname === '[::1]' || parsed.hostname.endsWith('.localhost'));
  } catch {
    return false;
  }
}

async function loadPlaywright(playwrightPath) {
  const candidates = [];
  if (playwrightPath) {
    candidates.push(path.join(playwrightPath, 'index.mjs'));
    candidates.push(path.join(playwrightPath, 'index.js'));
    candidates.push(playwrightPath);
  }
  const req = createRequire(import.meta.url);
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      const mod = await import(pathToFileURL(candidate).href);
      if (mod?.chromium) return mod;
      if (mod?.default?.chromium) return mod.default;
    } catch {
      try {
        const cjs = req(candidate);
        if (cjs?.chromium) return cjs;
      } catch {
        // try next candidate
      }
    }
  }
  const fallback = req('playwright');
  if (fallback?.chromium) return fallback;
  throw new Error(`Could not load Playwright from ${playwrightPath || 'default resolution'}`);
}

const DESTRUCTIVE_RE = /\b(delete|remove|destroy|drop|reset|merge|push|publish|ship|yeet|deploy|logout|sign\s*out|cancel|revoke|terminate|kill)\b/i;

function quotedStrings(text) {
  const out = [];
  const src = String(text || '');
  for (const m of src.matchAll(/["'`]([^"'`\n]{2,80})["'`]/g)) {
    const val = m[1].trim();
    if (val) out.push(val);
  }
  return out;
}

const OVERLAY_SCRIPT = () => {
  if (window.__orcDirectorInstalled) return;
  window.__orcDirectorInstalled = true;

  let root = null;
  let cursor = null;
  let ripple = null;
  let caption = null;

  function ensure() {
    if (root && root.isConnected) return true;
    const host = document.body || document.documentElement;
    if (!host) return false;
    root = document.createElement('div');
    root.id = 'orc-qa-director-overlay';
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden;font-family:system-ui,-apple-system,sans-serif;';

    cursor = document.createElement('div');
    cursor.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;transform:translate3d(-40px,-40px,0);transition:transform 260ms cubic-bezier(.2,.8,.2,1);filter:drop-shadow(0 2px 4px rgba(0,0,0,.45));';
    cursor.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M4 3L19 11L12 13L9 20L4 3Z" fill="#78a9c2" stroke="#16181b" stroke-width="1.8" stroke-linejoin="round"/></svg>';

    ripple = document.createElement('div');
    ripple.style.cssText = 'position:fixed;left:0;top:0;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:999px;border:2px solid #9dc76b;opacity:0;transform:scale(.3);transition:transform 360ms ease-out,opacity 360ms ease-out;';

    caption = document.createElement('div');
    caption.style.cssText = 'position:fixed;left:16px;bottom:16px;max-width:min(560px,calc(100vw - 32px));display:none;align-items:center;gap:8px;padding:7px 12px;border-radius:8px;background:rgba(22,24,27,.88);border:1px solid rgba(120,169,194,.45);color:#e0e5e2;font-size:12px;line-height:1.35;box-shadow:0 8px 22px rgba(0,0,0,.35);backdrop-filter:blur(6px);';

    root.append(ripple, cursor, caption);
    host.appendChild(root);
    return true;
  }

  window.__orcDirectorMove = (x, y) => {
    if (!ensure()) return;
    cursor.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
  };

  window.__orcDirectorClick = (x, y) => {
    if (!ensure()) return;
    cursor.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
    ripple.style.left = `${Math.round(x)}px`;
    ripple.style.top = `${Math.round(y)}px`;
    ripple.style.transition = 'none';
    ripple.style.opacity = '0.95';
    ripple.style.transform = 'scale(0.35)';
    void ripple.offsetWidth;
    ripple.style.transition = 'transform 360ms ease-out,opacity 360ms ease-out';
    ripple.style.opacity = '0';
    ripple.style.transform = 'scale(1.65)';
  };

  window.__orcDirectorCaption = (badge, text, tone = 'info') => {
    if (!ensure()) return;
    if (!text && !badge) {
      caption.style.display = 'none';
      return;
    }
    const colors = { pass: '#9dc76b', fail: '#e87878', warn: '#d5b05c', info: '#78a9c2' };
    const fg = colors[tone] || colors.info;
    caption.style.display = 'flex';
    caption.replaceChildren();
    if (badge) {
      const tag = document.createElement('span');
      tag.textContent = badge;
      tag.style.cssText = `font-weight:600;color:${fg};white-space:nowrap;`;
      caption.appendChild(tag);
    }
    const body = document.createElement('span');
    body.textContent = text;
    caption.appendChild(body);
  };
};

async function safeEval(page, fn, ...args) {
  try {
    return await page.evaluate(fn, ...args);
  } catch {
    return null;
  }
}

async function moveAndClick(page, x, y, showOverlay) {
  if (showOverlay) {
    await safeEval(page, ([px, py]) => window.__orcDirectorMove?.(px, py), [x, y]);
    await page.waitForTimeout(180);
    await safeEval(page, ([px, py]) => window.__orcDirectorClick?.(px, py), [x, y]);
  }
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  await page.waitForTimeout(220);
}

async function setCaption(page, badge, text, tone, showOverlay) {
  if (!showOverlay) return;
  await safeEval(page, ([b, t, tn]) => window.__orcDirectorCaption?.(b, t, tn), [badge, text, tone]);
}

function createRuntime(job, page) {
  let startMs = Date.now();
  const directorDir = job.directorDir;
  const controlPath = path.join(directorDir, 'control.json');
  const liveStatePath = path.join(directorDir, 'live-state.json');
  const liveFramePath = path.join(directorDir, 'live-frame.jpg');
  const consoleErrors = [];
  const networkErrors = [];
  const actions = [];
  let lastSeq = 0;
  if (existsSync(controlPath)) {
    try {
      lastSeq = Number(JSON.parse(readFileSync(controlPath, 'utf8')).seq || 0);
    } catch {
      lastSeq = 0;
    }
  }
  let paused = false;
  let stopped = false;
  let lastFrameAt = 0;
  const status = {
    state: 'recording',
    mode: job.mode,
    currentStepId: null,
    currentStepTitle: '',
    stepIndex: 0,
    totalSteps: (job.steps || []).length,
  };

  page.on('console', msg => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') {
      consoleErrors.push({
        offsetMs: Date.now() - startMs,
        level: type,
        text: msg.text().slice(0, 600),
      });
    }
  });
  page.on('pageerror', err => {
    consoleErrors.push({
      offsetMs: Date.now() - startMs,
      level: 'pageerror',
      text: String(err?.message || err).slice(0, 600),
    });
  });
  page.on('response', res => {
    if (res.status() >= 400) {
      networkErrors.push({
        offsetMs: Date.now() - startMs,
        status: res.status(),
        method: res.request().method(),
        url: res.url().slice(0, 400),
      });
    }
  });
  page.on('requestfailed', req => {
    networkErrors.push({
      offsetMs: Date.now() - startMs,
      status: 0,
      method: req.method(),
      url: req.url().slice(0, 400),
      failure: req.failure()?.errorText || 'failed',
    });
  });

  function recordAction(kind, detail) {
    actions.push({
      offsetMs: Date.now() - startMs,
      kind,
      detail: String(detail || '').slice(0, 240),
    });
  }

  function frame(data) {
    const tmp = `${liveFramePath}.tmp-${process.pid}`;
    writeFileSync(tmp, data);
    renameSync(tmp, liveFramePath);
  }

  async function publishLive(forceFrame = false) {
    const now = Date.now();
    if (forceFrame || now - lastFrameAt >= 350) {
      lastFrameAt = now;
      try {
        frame(await page.screenshot({ type: 'jpeg', quality: 70, timeout: 3000 }));
      } catch {
        // page may be navigating
      }
    }
    writeJsonAtomic(liveStatePath, {
      ...status,
      paused,
      stopped,
      url: page.url(),
      elapsedMs: now - startMs,
      recentActions: actions.slice(-8),
      consoleErrors: consoleErrors.slice(-8),
      networkErrors: networkErrors.slice(-8),
      consoleErrorCount: consoleErrors.length,
      networkErrorCount: networkErrors.length,
      updatedAt: new Date().toISOString(),
    });
  }

  async function applyControlCommand(cmd) {
    const act = cmd?.action;
    const payload = cmd?.payload || {};
    if (act === 'stop') {
      stopped = true;
      paused = false;
      recordAction('control', 'Stopped by user');
      return;
    }
    if (act === 'pause') {
      paused = true;
      recordAction('control', 'Paused for manual takeover');
      await setCaption(page, 'PAUSED', 'Manual takeover active', 'warn', job.showOverlay !== false);
      return;
    }
    if (act === 'resume') {
      paused = false;
      recordAction('control', 'Resumed Auto-QA');
      return;
    }
    if (!paused) return;
    if (act === 'click') {
      const vp = page.viewportSize() || { width: 1280, height: 800 };
      const x = Math.max(0, Math.min(vp.width - 1, Number(payload.xNorm ?? 0.5) * vp.width));
      const y = Math.max(0, Math.min(vp.height - 1, Number(payload.yNorm ?? 0.5) * vp.height));
      await moveAndClick(page, x, y, job.showOverlay !== false);
      recordAction('manual-click', `(${Math.round(x)}, ${Math.round(y)})`);
    } else if (act === 'type' && typeof payload.text === 'string') {
      await page.keyboard.type(payload.text);
      recordAction('manual-type', 'Typed text');
    } else if (act === 'press' && typeof payload.key === 'string') {
      await page.keyboard.press(payload.key);
      recordAction('manual-press', payload.key);
    } else if (act === 'scroll') {
      await page.mouse.wheel(0, Number(payload.deltaY || 320));
      recordAction('manual-scroll', `dy=${Number(payload.deltaY || 320)}`);
    } else if (act === 'goto' && typeof payload.url === 'string') {
      const target = payload.url.startsWith('/')
        ? new URL(payload.url, job.appUrl).toString()
        : payload.url;
      if (isLocalUrl(target)) {
        await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
        recordAction('manual-goto', target);
      }
    }
  }

  async function drainControl() {
    if (!existsSync(controlPath)) return false;
    let applied = false;
    try {
      const data = JSON.parse(readFileSync(controlPath, 'utf8'));
      const queue = Array.isArray(data.commands) ? data.commands : [data];
      for (const cmd of queue) {
        const seq = Number(cmd?.seq || 0);
        if (seq > lastSeq) {
          lastSeq = seq;
          await applyControlCommand(cmd);
          applied = true;
        }
      }
    } catch {
      // ignore transient read
    }
    return applied;
  }

  async function checkpoint() {
    await drainControl();
    await publishLive(false);
    while (paused && !stopped) {
      await page.waitForTimeout(300);
      const changed = await drainControl();
      await publishLive(changed);
    }
    return !stopped;
  }

  return {
    get startMs() { return startMs; },
    frame,
    begin(token, step, number, total) {
      actions.length = consoleErrors.length = networkErrors.length = 0;
      startMs = Date.now();
      Object.assign(status, { token, currentStepId: step.id, currentStepTitle: step.title,
        stepIndex: number, totalSteps: total });
    },
    consoleErrors,
    networkErrors,
    actions,
    status,
    isStopped: () => stopped,
    recordAction,
    publishLive,
    checkpoint,
  };
}

function loginPage(url) {
  return /^\/(?:login|users\/sign_in|impersonate)(?:\/|$)/i.test(new URL(url).pathname);
}

async function blockedPage(page, response, target) {
  return [401, 403].includes(response?.status())
    || (!loginPage(target) && (loginPage(page.url())
      || await page.locator('form[action*="/login"] input[type="password"]').first().isVisible()));
}

// The provider's one-time link enters through stdin. The login context has
// no video, overlays, page scripts, trace listeners or live control channel.
async function signIn(browser, origin) {
  const link = readFileSync(0, 'utf8');
  const match = /^\/impersonate\/([a-f0-9]{64})#orc-code=([A-Z0-9]{6})$/.exec(link);
  if (!match) return null;
  const login = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' });
  try {
    const page = await login.newPage();
    const url = origin + '/impersonate/' + match[1];
    await login.route('**/*', route => {
      const req = route.request();
      const allowed = req.isNavigationRequest() && req.frame() === page.mainFrame()
        && new URL(req.url()).origin === origin && req.method() === 'GET' && req.url() === url;
      return allowed ? route.continue() : route.abort();
    });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    if (page.url() !== url) return null;
    const fields = await page.evaluate(() => {
      const input = document.querySelector('form input[name="one_time_code"]');
      const form = input?.form;
      if (!form || form.action !== location.href || form.method !== 'post') throw Error('Unexpected form');
      return Object.fromEntries(new FormData(form));
    });
    // Never follow a redirect carrying the code. Rails redirects a successful POST to the dashboard.
    const response = await login.request.post(url, {
      form: { ...fields, one_time_code: match[2] }, headers: { Origin: origin },
      maxRedirects: 0, timeout: 15000,
    });
    const location = response.headers().location;
    if (![302, 303].includes(response.status()) || !location) return null;
    const destination = new URL(location, origin);
    if (destination.origin !== origin || loginPage(destination)) return null;
    const cookies = await login.cookies(origin);
    return cookies.length ? cookies : null;
  } catch {
    return null;
  } finally {
    await login.close();
  }
}

async function recordPages(job, browser, viewport, rawVideoDir) {
  const origin = new URL(job.appUrl).origin;
  if (!isLocalUrl(origin)) throw Error('Local app required');
  const cookies = await signIn(browser, origin);
  if (!cookies) return writeJsonAtomic(job.resultPath, { authenticated: false });
  const context = await browser.newContext({
    viewport, serviceWorkers: 'block', recordVideo: { dir: rawVideoDir, size: viewport },
  });
  await context.addCookies(cookies);
  await context.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    const allowed = url.origin === origin && ['GET', 'HEAD'].includes(req.method())
      && !/^\/(?:__orc|impersonate|logout|sign_out)(?:\/|$)/i.test(url.pathname);
    return allowed ? route.continue() : route.abort();
  });
  if (context.routeWebSocket) await context.routeWebSocket('**/*', socket => socket.close());
  if (job.showOverlay) await context.addInitScript(OVERLAY_SCRIPT);
  const page = await context.newPage();
  const start = Date.now();
  const chapters = [];
  for (const step of job.steps) {
    const startMs = Date.now() - start;
    let verdict = 'Failed';
    let reason = 'Page could not load.';
    try {
      const target = new URL(step.path, origin);
      if (target.origin !== origin || loginPage(target)) throw Error('Not a team page');
      const response = await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(550);
      if (new URL(page.url()).origin !== origin) throw Error('Left team site');
      if (await blockedPage(page, response, target)) {
        verdict = 'Blocked';
        reason = loginPage(page.url()) ? 'Redirected to login.' : 'Access denied.';
      } else if (response?.ok() && (await page.locator('body').innerText({ timeout: 1500 })).trim()) {
        verdict = 'Loaded';
        reason = 'Page loaded. Check interactions manually.';
      } else {
        reason = response?.ok() ? 'Empty page.' : 'Page request failed.';
      }
    } catch {
      // No raw browser errors or redirect URLs in the recording index.
    }
    await setCaption(page, verdict, step.title, verdict === 'Loaded' ? 'info' : verdict === 'Blocked' ? 'warn' : 'fail', job.showOverlay);
    await page.waitForTimeout(850);
    chapters.push({ stepId: step.id, stepIds: step.stepIds, title: step.title, verdict, reason,
      startMs, endMs: Date.now() - start });
  }
  const video = page.video();
  await context.close();
  writeJsonAtomic(job.resultPath, { authenticated: true, rawVideoPath: await video.path(),
    durationMs: chapters.at(-1).endMs, chapters });
}

async function runWalkthrough(job, page, rt) {
  const showOverlay = job.showOverlay !== false;
  const steps = Array.isArray(job.steps) ? job.steps : [];
  const chapters = [];
  const trace = [];
  const thumbsDir = path.join(job.directorDir, 'thumbs');
  mkdirSync(thumbsDir, { recursive: true });

  for (let i = 0; i < steps.length; i++) {
    if (!(await rt.checkpoint())) break;
    const step = steps[i];
    const stepStartMs = Date.now() - rt.startMs;
    const errConsoleBefore = rt.consoleErrors.length;
    const errNetBefore = rt.networkErrors.length;
    rt.status.currentStepId = step.id;
    rt.status.currentStepTitle = step.title || step.id;
    rt.status.stepIndex = job.number || i + 1;

    let before;
    let verdict = 'pass';
    let reason = '';
    const badge = `Step ${rt.status.stepIndex}/${job.total || steps.length}`;

    if (step.kind === 'page') {
      const targetUrl = new URL(step.path || '/', job.appUrl).toString();
      if (!isLocalUrl(targetUrl)) {
        verdict = 'fail';
        reason = `Refused non-local URL: ${targetUrl}`;
      } else {
        rt.recordAction('goto', step.path || '/');
        trace.push({ type: 'goto', path: step.path || '/' });
        try {
          const response = await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
          await page.waitForTimeout(450);
          if (await blockedPage(page, response, targetUrl)) throw new Error('Access blocked');
          if (job.mode === 'guided') {
            before = `thumbs/${rt.status.token}-before.jpg`;
            await page.screenshot({ path: path.join(thumbsDir, path.basename(before)), type: 'jpeg', quality: 75 });
          }
          await setCaption(page, badge, step.title || step.path || '/', 'info', showOverlay);
          if (!(await rt.checkpoint())) break;

          // Execute safe interaction hints from `step.do`
          const hints = quotedStrings(String(step.do || '').replace(/\*\*(.+?)\*\*/g, '"$1"'));
          let interacted = false;
          for (const hint of hints) {
            if (DESTRUCTIVE_RE.test(hint)) continue;
            const locator = page.getByRole('button', { name: hint }).first()
              .or(page.getByRole('link', { name: hint }).first())
              .or(page.getByText(hint, { exact: true }).first()).first();
            try {
              const box = await locator.boundingBox({ timeout: 1200 });
              if (box && box.width > 0 && box.height > 0) {
                const cx = box.x + box.width / 2;
                const cy = box.y + box.height / 2;
                if (job.mode === 'guided') {
                  rt.status.movingTo = hint;
                  await rt.publishLive();
                  await page.waitForTimeout(450);
                }
                if (!(await rt.checkpoint())) break;
                delete rt.status.movingTo;
                await moveAndClick(page, cx, cy, showOverlay);
                rt.recordAction('click', hint);
                trace.push({ type: 'clickText', text: hint, x: cx, y: cy });
                await page.waitForTimeout(350);
                interacted = true;
                if (job.mode !== 'guided') break;
              }
            } catch {
              // target not present
            }
          }
          if (!(await rt.checkpoint())) break;
          if (!interacted) {
            // Smooth visual scroll pass so the video shows the full route cleanly
            await page.mouse.wheel(0, 220);
            await page.waitForTimeout(260);
            await page.mouse.wheel(0, -220);
            await page.waitForTimeout(220);
            trace.push({ type: 'scroll', deltaY: 220 });
          }

          // Evaluate expectations
          const bodyText = await safeEval(page, () => (document.body?.innerText || '').trim()) || '';
          const newErrors = rt.consoleErrors.slice(errConsoleBefore).filter(e => e.level === 'error' || e.level === 'pageerror');
          const new5xx = rt.networkErrors.slice(errNetBefore).filter(e => e.status === 0 || e.status >= 500);
          const expectedTokens = quotedStrings(step.expect);
          const missingToken = expectedTokens.find(tok => !bodyText.toLowerCase().includes(tok.toLowerCase()));

          if (!loginPage(targetUrl) && loginPage(page.url())) {
            verdict = 'Blocked';
            reason = 'Redirected to login.';
          } else if (!bodyText) {
            verdict = 'fail';
            reason = 'Page rendered an empty body.';
          } else if (new5xx.length) {
            verdict = 'fail';
            reason = `Server/network failure (${new5xx[0].status || new5xx[0].failure}) on ${new5xx[0].url}`;
          } else if (missingToken) {
            verdict = 'fail';
            reason = `Expected text "${missingToken}" did not appear on the page.`;
          } else if (newErrors.length) {
            verdict = 'warn';
            reason = `${newErrors.length} console/page error(s): ${newErrors[0].text}`;
          } else {
            verdict = 'pass';
            reason = step.expect || `Loaded ${step.path || '/'} cleanly.`;
          }
        } catch (err) {
          verdict = err.message === 'Access blocked' ? 'Blocked' : 'fail';
          reason = String(err?.message || err).slice(0, 240);
        }
      }
      await setCaption(page, badge, `${step.title || step.path}: ${verdict.toUpperCase()}`, verdict === 'fail' ? 'fail' : ['warn', 'Blocked'].includes(verdict) ? 'warn' : 'pass', showOverlay);
      await page.waitForTimeout(350);
    } else if (step.kind === 'api') {
      const apiSpec = step.api || {};
      const method = String(apiSpec.method || 'GET').toUpperCase();
      const apiPath = apiSpec.path || '/';
      const endpoint = new URL(apiPath, job.appUrl);
      for (const [key, value] of Object.entries(apiSpec.query || {})) endpoint.searchParams.set(key, value);
      const targetUrl = endpoint.toString();
      await setCaption(page, badge, `${method} ${apiPath}`, 'info', showOverlay);
      if (!isLocalUrl(targetUrl)) {
        verdict = 'fail';
        reason = `Refused non-local API URL: ${targetUrl}`;
      } else {
        try {
          if (!(await rt.checkpoint())) break;
          const resp = await page.request.fetch(targetUrl, {
            method, timeout: 15000, maxRedirects: 0,
            data: apiSpec.body, headers: apiSpec.body != null ? { 'Content-Type': 'application/json' } : undefined,
          });
          rt.recordAction('api', `${method} ${apiPath} → ${resp.status()}`);
          verdict = resp.status() < 400 ? 'pass' : 'fail';
          reason = `${method} ${apiPath} returned HTTP ${resp.status()}`;
          await resp.dispose();
          await setCaption(page, badge, reason, verdict, showOverlay);
        } catch (err) {
          verdict = 'fail';
          reason = String(err?.message || err).slice(0, 240);
        }
      }
      await page.waitForTimeout(400);
    } else if (step.kind === 'command') {
      verdict = 'skipped';
      reason = job.isReview
        ? 'Skipped pull-request shell command until approved manually in QA.'
        : 'Skipped command step; run it in the QA Terminal tab.';
      await setCaption(page, badge, `${step.title}: SKIPPED`, 'warn', showOverlay);
      rt.recordAction('skip', `${step.title} (${step.kind})`);
      await page.waitForTimeout(350);
    } else {
      verdict = 'skipped';
      reason = 'MCP step runs from the QA Inspector MCP tab.';
      await setCaption(page, badge, `${step.title}: SKIPPED`, 'warn', showOverlay);
      rt.recordAction('skip', `${step.title} (mcp)`);
      await page.waitForTimeout(350);
    }

    if (!(await rt.checkpoint())) break;
    const thumbRel = `thumbs/${job.mode === 'guided' ? rt.status.token : step.id}.jpg`;
    try {
      await page.screenshot({ path: path.join(job.directorDir, thumbRel), type: 'jpeg', quality: 75 });
    } catch {
      // ignore if page wasn't opened
    }
    const stepEndMs = Date.now() - rt.startMs;
    chapters.push({
      stepId: step.id,
      title: step.title || step.id,
      kind: step.kind,
      group: step.group || 'qa',
      path: step.path || null,
      expect: step.expect || '',
      startMs: stepStartMs,
      endMs: Math.max(stepStartMs + 250, stepEndMs),
      verdict,
      reason,
      before,
      thumb: existsSync(path.join(job.directorDir, thumbRel)) ? thumbRel : null,
      consoleErrors: rt.consoleErrors.slice(errConsoleBefore),
      networkErrors: rt.networkErrors.slice(errNetBefore),
    });
    await rt.publishLive(true);
  }

  return { chapters, trace };
}

async function runReplayBefore(job, page, rt) {
  const showOverlay = job.showOverlay !== false;
  const trace = Array.isArray(job.trace) ? job.trace : [];
  for (const item of trace) {
    if (rt.isStopped()) break;
    if (item.type === 'goto') {
      const target = new URL(item.path || '/', job.baseUrl).toString();
      if (!isLocalUrl(target)) continue;
      rt.recordAction('before-goto', item.path || '/');
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(450);
      await setCaption(page, 'BEFORE', `main: ${item.path || '/'}`, 'warn', showOverlay);
    } else if (item.type === 'clickText' && item.text) {
      const locator = page.getByRole('button', { name: item.text }).first()
        .or(page.getByRole('link', { name: item.text }).first())
        .or(page.getByText(item.text, { exact: false }).first());
      try {
        const box = await locator.boundingBox({ timeout: 1000 });
        if (box) await moveAndClick(page, box.x + box.width / 2, box.y + box.height / 2, showOverlay);
      } catch {
        // missing in base branch is fine
      }
      await page.waitForTimeout(350);
    } else if (item.type === 'scroll') {
      await page.mouse.wheel(0, Number(item.deltaY || 220));
      await page.waitForTimeout(260);
      await page.mouse.wheel(0, -Number(item.deltaY || 220));
      await page.waitForTimeout(220);
    }
  }
  return { chapters: [], trace: [] };
}

function buildReproSpec(routePath, probe, title) {
  const safePath = JSON.stringify(routePath);
  if (probe === 'phone-reflow') {
    return `import { test, expect } from '@playwright/test';

test(${JSON.stringify(`Break-It: ${title} on ${routePath}`)}, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(process.env.APP_URL ? new URL(${safePath}, process.env.APP_URL).toString() : ${safePath});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(2);
});
`;
  }
  return `import { test, expect } from '@playwright/test';

test(${JSON.stringify(`Break-It: ${title} on ${routePath}`)}, async ({ page }) => {
  const errors = [];
  page.on('pageerror', err => errors.push(String(err)));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(process.env.APP_URL ? new URL(${safePath}, process.env.APP_URL).toString() : ${safePath});
  await page.reload({ waitUntil: 'domcontentloaded' });
  expect(errors).toEqual([]);
});
`;
}

async function runBreakIt(job, page, rt) {
  const showOverlay = job.showOverlay !== false;
  const budgetMs = Math.max(10_000, Number(job.budgetSeconds || 45) * 1000);
  const deadline = Date.now() + budgetMs;
  const rawRoutes = (job.steps || [])
    .filter(s => s.kind === 'page' && s.path)
    .map(s => s.path);
  const routes = [...new Set(rawRoutes.length ? rawRoutes : ['/'])];
  const findings = [];
  const specsDir = path.join(job.directorDir, 'specs');
  mkdirSync(specsDir, { recursive: true });

  const baseVp = page.viewportSize() || { width: 1280, height: 800 };

  for (const routePath of routes) {
    if (Date.now() >= deadline || rt.isStopped()) break;
    const targetUrl = new URL(routePath, job.appUrl).toString();
    if (!isLocalUrl(targetUrl)) continue;

    // Probe 1: Phone viewport reflow & clipped controls
    const p1Start = Date.now() - rt.startMs;
    const errConsole1 = rt.consoleErrors.length;
    const errNet1 = rt.networkErrors.length;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(350);
    await setCaption(page, 'BREAK-IT', `Phone reflow probe: ${routePath}`, 'info', showOverlay);
    const reflow = await safeEval(page, () => {
      const sw = document.documentElement.scrollWidth;
      const iw = window.innerWidth;
      const clipped = [...document.querySelectorAll('button,a,input')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.right > iw + 2;
      }).map(el => (el.textContent || el.tagName).trim().slice(0, 40));
      return { overflow: sw - iw, clipped };
    });
    const p1End = Date.now() - rt.startMs;
    if (reflow && reflow.overflow > 2) {
      const id = `break-${findings.length + 1}`;
      const specRel = `specs/${id}.spec.js`;
      writeFileSync(path.join(job.directorDir, specRel), buildReproSpec(routePath, 'phone-reflow', 'Phone horizontal overflow'), 'utf8');
      findings.push({
        id,
        probe: 'phone-reflow',
        severity: 'medium',
        route: routePath,
        title: `Horizontal overflow (+${reflow.overflow}px) at phone width on ${routePath}`,
        detail: reflow.clipped?.length
          ? `Overflowed 390px viewport by ${reflow.overflow}px; clipped controls: ${reflow.clipped.slice(0, 3).join(', ')}`
          : `Document scrollWidth exceeded 390px viewport by ${reflow.overflow}px.`,
        startMs: p1Start,
        endMs: Math.max(p1Start + 300, p1End),
        spec: specRel,
      });
    }

    // Probe 2: Console/network errors on load + keyboard Tab/Escape traversal
    await page.setViewportSize(baseVp);
    const p2Start = Date.now() - rt.startMs;
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);
    await setCaption(page, 'BREAK-IT', `Keyboard & focus probe: ${routePath}`, 'info', showOverlay);
    for (let t = 0; t < 8 && Date.now() < deadline; t++) {
      await page.keyboard.press('Tab').catch(() => {});
      await page.waitForTimeout(45);
    }
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(200);
    const p2End = Date.now() - rt.startMs;
    const newConsole = rt.consoleErrors.slice(errConsole1).filter(e => e.level === 'error' || e.level === 'pageerror');
    const new5xx = rt.networkErrors.slice(errNet1).filter(e => e.status === 0 || e.status >= 500);
    if (newConsole.length || new5xx.length) {
      const id = `break-${findings.length + 1}`;
      const specRel = `specs/${id}.spec.js`;
      writeFileSync(path.join(job.directorDir, specRel), buildReproSpec(routePath, 'runtime-errors', 'Console or server error'), 'utf8');
      findings.push({
        id,
        probe: 'runtime-errors',
        severity: 'high',
        route: routePath,
        title: new5xx.length
          ? `HTTP ${new5xx[0].status || 'network'} error on ${routePath}`
          : `Console/page error on ${routePath}`,
        detail: new5xx.length ? `${new5xx[0].method} ${new5xx[0].url}` : newConsole[0].text,
        startMs: p2Start,
        endMs: Math.max(p2Start + 300, p2End),
        spec: specRel,
      });
    }

    // Probe 3: Safe rapid double-click on non-destructive buttons
    if (Date.now() < deadline) {
      const p3Start = Date.now() - rt.startMs;
      const errConsole3 = rt.consoleErrors.length;
      const errNet3 = rt.networkErrors.length;
      await setCaption(page, 'BREAK-IT', `Double-click probe: ${routePath}`, 'info', showOverlay);
      const buttons = await safeEval(page, () => {
        return [...document.querySelectorAll('button:not([disabled]),[role="tab"]')].slice(0, 8).map(el => {
          const r = el.getBoundingClientRect();
          return {
            label: (el.innerText || el.getAttribute('aria-label') || '').trim(),
            x: r.x + r.width / 2,
            y: r.y + r.height / 2,
            visible: r.width > 4 && r.height > 4,
          };
        });
      }) || [];
      let clicked = 0;
      for (const btn of buttons) {
        if (!btn.visible || DESTRUCTIVE_RE.test(btn.label)) continue;
        await moveAndClick(page, btn.x, btn.y, showOverlay);
        await page.mouse.dblclick(btn.x, btn.y).catch(() => {});
        await page.waitForTimeout(150);
        clicked++;
        if (clicked >= 2 || Date.now() >= deadline) break;
      }
      const p3End = Date.now() - rt.startMs;
      const c3 = rt.consoleErrors.slice(errConsole3).filter(e => e.level === 'error' || e.level === 'pageerror');
      const n3 = rt.networkErrors.slice(errNet3).filter(e => e.status === 0 || e.status >= 500);
      if (c3.length || n3.length) {
        const id = `break-${findings.length + 1}`;
        const specRel = `specs/${id}.spec.js`;
        writeFileSync(path.join(job.directorDir, specRel), buildReproSpec(routePath, 'double-click', 'Double-click crash'), 'utf8');
        findings.push({
          id,
          probe: 'double-click',
          severity: 'high',
          route: routePath,
          title: `Error triggered by rapid interaction on ${routePath}`,
          detail: n3.length ? `${n3[0].status} ${n3[0].url}` : c3[0].text,
          startMs: p3Start,
          endMs: Math.max(p3Start + 300, p3End),
          spec: specRel,
        });
      }
    }

    // Probe 4: Mid-flow reload resilience
    if (Date.now() < deadline) {
      const p4Start = Date.now() - rt.startMs;
      const err4 = rt.consoleErrors.length;
      await setCaption(page, 'BREAK-IT', `Reload resilience: ${routePath}`, 'info', showOverlay);
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(300);
      const bodyLen = await safeEval(page, () => (document.body?.innerText || '').trim().length) ?? 0;
      const c4 = rt.consoleErrors.slice(err4).filter(e => e.level === 'error' || e.level === 'pageerror');
      const p4End = Date.now() - rt.startMs;
      if (bodyLen === 0 || c4.length) {
        const id = `break-${findings.length + 1}`;
        const specRel = `specs/${id}.spec.js`;
        writeFileSync(path.join(job.directorDir, specRel), buildReproSpec(routePath, 'reload', 'Reload resilience failure'), 'utf8');
        findings.push({
          id,
          probe: 'reload',
          severity: 'medium',
          route: routePath,
          title: bodyLen === 0 ? `Blank page after reload on ${routePath}` : `Error after reload on ${routePath}`,
          detail: bodyLen === 0 ? 'Reloading rendered zero visible text.' : c4[0].text,
          startMs: p4Start,
          endMs: Math.max(p4Start + 300, p4End),
          spec: specRel,
        });
      }
    }
  }
  return { findings };
}

// Each input line is a single armed step. Leave the context, page and cookies
// alive while the tester watches the finished file or runs a manual check.
async function runGuided(job, browser, viewport) {
  const context = await browser.newContext({ viewport });
  if (job.showOverlay) await context.addInitScript(OVERLAY_SCRIPT);
  const page = await context.newPage();
  if (!page.screencast?.start) throw new Error('Update Playwright to record individual QA steps.');
  const rt = createRuntime(job, page);
  await rt.publishLive(true);
  const input = createInterface({ input: process.stdin });
  const emit = event => process.stdout.write(JSON.stringify(event) + '\n');
  emit({ ready: true });
  for await (const line of input) {
    const { token, step, number, total } = JSON.parse(line);
    if (!['page', 'api'].includes(step.kind)) throw new Error('This step needs manual QA.');
    rt.begin(token, step, number, total);
    let lastFrame = 0;
    await page.screencast.start({
      path: path.join(job.directorDir, token + '.webm'), size: viewport,
      onFrame({ data }) {
        const now = Date.now();
        if (now - lastFrame < 100) return;
        lastFrame = now;
        rt.frame(data);
      },
    });
    const result = await runWalkthrough({ ...job, steps: [step], number, total }, page, rt);
    await page.screencast.stop();
    if (rt.isStopped()) return;
    const chapter = result.chapters[0];
    emit({ token, ...chapter, durationMs: Date.now() - rt.startMs, actions: rt.actions });
  }
}

async function main() {
  const job = parseArgs(process.argv);
  mkdirSync(job.directorDir, { recursive: true });
  const rawVideoDir = path.join(job.directorDir, '.raw-video');
  mkdirSync(rawVideoDir, { recursive: true });
  const viewport = job.viewport || { width: 1280, height: 800 };

  const pw = await loadPlaywright(job.playwrightPath);
  const browser = await pw.chromium.launch({ headless: true });
  if (job.mode === 'guided') {
    try {
      await runGuided(job, browser, viewport);
    } catch (error) {
      process.stdout.write(JSON.stringify({ error: error.message }) + '\n');
    } finally {
      await browser.close();
    }
    return;
  }
  if (job.mode === 'account') {
    try {
      await recordPages(job, browser, { width: viewport.width, height: viewport.height }, rawVideoDir);
    } finally {
      await browser.close();
    }
    return;
  }
  const context = await browser.newContext({
    viewport,
    recordVideo: { dir: rawVideoDir, size: viewport },
  });
  if (job.showOverlay !== false) {
    await context.addInitScript(OVERLAY_SCRIPT);
  }
  const page = await context.newPage();
  const rt = createRuntime(job, page);

  let modeResult = {};
  try {
    if (job.mode === 'replay-before') {
      modeResult = await runReplayBefore(job, page, rt);
    } else if (job.mode === 'break-it') {
      modeResult = await runBreakIt(job, page, rt);
    } else {
      modeResult = await runWalkthrough(job, page, rt);
    }
  } finally {
    const video = page.video();
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    let rawVideoPath = null;
    if (video) {
      try {
        rawVideoPath = await video.path();
      } catch {
        rawVideoPath = null;
      }
    }
    const durationMs = Date.now() - rt.startMs;
    writeJsonAtomic(path.join(job.directorDir, 'live-state.json'), {
      state: 'encoding',
      mode: job.mode,
      paused: false,
      stopped: rt.isStopped(),
      elapsedMs: durationMs,
      updatedAt: new Date().toISOString(),
    });
    writeJsonAtomic(job.resultPath, {
      ok: true,
      mode: job.mode,
      rawVideoPath,
      durationMs,
      actions: rt.actions,
      consoleErrors: rt.consoleErrors,
      networkErrors: rt.networkErrors,
      ...modeResult,
    });
  }
}

main().catch(err => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
