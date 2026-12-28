import { esc } from './core.js';
import { pullPictures, pullPictureSide, pullPictureUrl, qaBrowserEnabled, walkthroughButtonHtml, walkthroughSlides } from './qa-launch.js';
import { testerButton, testerWords, testing, tried } from './qa-tester.js';

// What a colleague's PR is for, at the top of its review cards (Answer mode's
// first card and Chat's Your review card): one line from the drafted review,
// Test it for me, and the pictures the PR shows. The pictures come from the PR on GitHub, so
// they arrive after the card and a PR without any leaves no gap.

const pictures = new Map();

export function loadPictures(runId, pr) {
  const key = `${runId} ${pr}`;
  if (!pictures.has(key)) {
    pictures.set(key, fetch(`/api/runs/${encodeURIComponent(runId)}/pull-request?${new URLSearchParams({ url: pr })}`)
      .then(response => (response.ok ? response.json() : Promise.reject(new Error('no pull request'))))
      .then(detail => (Array.isArray(detail.pictures) ? detail.pictures : []))
      // GitHub may answer the next time the card is drawn.
      .catch(() => { pictures.delete(key); return []; }));
  }
  return pictures.get(key);
}

// GitHub names a pasted picture "image" or after its file, which says nothing.
const said = text => (/^(?:image|screenshot|screen ?shot|img|cleanshot)\b/i.test(text || '') ? '' : text || '');

function pictureHtml(runId, pr, { src, alt, heading }, index) {
  const url = pullPictureUrl(runId, pr, src);
  const side = pullPictureSide(heading, alt);
  const caption = side ? side[0].toUpperCase() + side.slice(1) : said(heading);
  return `<li><a href="${esc(url)}" target="_blank" rel="noopener" title="Open at full size"><img src="${esc(url)}" alt="${esc(said(alt) || caption || `Picture ${index + 1} on the pull request`)}"></a>${caption ? `<span>${esc(caption)}</span>` : ''}</li>`;
}

// Test it for me on the card. The card is drawn again and again, so what it
// last knew is kept per run and drawn at once, then read again.
const known = new Map();
const polls = new Map();

function draw(host, runId) {
  const data = known.get(runId) || {};
  const { tester, steps } = data;
  const start = walkthroughButtonHtml(runId, walkthroughSlides(data, host.pullSlides));
  if (!tester || !steps?.length) {
    host.innerHTML = start;
    return;
  }
  const focused = host.contains(document.activeElement) && (document.activeElement.matches('[data-tester]') ? '[data-tester]' : '[data-walkthrough]');
  const problem = tester.unavailable || tester.error;
  host.innerHTML = `${start}
    ${testerButton(tester, steps, action => `class="pr-about-button" data-tester="${action}"`)}
    <span role="status">${esc(testerWords(tester, steps))}</span>
    ${tried(steps) || testing(tester) ? `<a class="prr-link" href="/qa/${encodeURIComponent(runId)}">See the steps</a>` : ''}
    ${problem ? `<p class="pr-about-error" role="alert">${esc(problem)}</p>` : ''}`;
  if (focused) host.querySelector(focused)?.focus({ preventScroll: true });
}

async function read(runId, action) {
  const id = encodeURIComponent(runId);
  const response = await (action
    ? fetch(`/runs/${id}/qa`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, view: 'summary' }) })
    : fetch(`/api/runs/${id}/qa/summary`));
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Orc did not answer.');
  return body;
}

async function refresh(host, runId, action) {
  clearTimeout(polls.get(runId));
  try {
    known.set(runId, await read(runId, action));
  } catch (error) {
    // A read that failed keeps what the card shows; a press says why.
    const last = known.get(runId);
    if (!last) return;
    if (action) known.set(runId, { ...last, tester: { ...last.tester, error: error.message } });
  }
  if (!host.isConnected) return;
  draw(host, runId);
  if (testing(known.get(runId).tester)) polls.set(runId, setTimeout(() => refresh(host, runId), 1500));
}

function mountTester(host, runId) {
  if (!host || !qaBrowserEnabled()) return;
  if (known.has(runId)) draw(host, runId);
  host.onclick = event => {
    const button = event.target.closest('[data-tester]');
    if (!button) return;
    button.disabled = true;
    refresh(host, runId, button.dataset.tester);
  };
  refresh(host, runId);
}

export function prAboutHtml(purpose) {
  return purpose ? `<div class="pr-about"><div class="pr-about-main"><p class="pr-about-for">${esc(purpose)}</p><div class="pr-about-test"></div></div></div>` : '';
}

export async function fillPrAbout(host, runId, pr) {
  const about = host.querySelector('.pr-about');
  if (!about) return;
  const controls = about.querySelector('.pr-about-test');
  mountTester(controls, runId);
  if (!pr) return;
  const found = await loadPictures(runId, pr);
  if (!found.length || !about.isConnected) return;
  controls.pullSlides = pullPictures(runId, pr, found);
  draw(controls, runId);
  const list = document.createElement('ul');
  list.className = 'pr-about-shots';
  list.setAttribute('aria-label', 'Pictures on the pull request');
  list.innerHTML = found.map((picture, index) => pictureHtml(runId, pr, picture, index)).join('');
  // A picture GitHub will not give Orc leaves with its caption.
  list.addEventListener('error', event => {
    event.target.closest('li').remove();
    if (!list.children.length) list.remove();
  }, true);
  about.append(list);
}
