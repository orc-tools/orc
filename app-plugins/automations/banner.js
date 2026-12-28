// A banner an automation shows above the prompt, for its hours of the day. The
// server keeps what each says and what its buttons did, so a press in one
// window ticks it off in every other.
import { extendProjectComposer } from '/js/activity.js';
import { isOtherComputerWindow } from '/js/core.js';
import { askAutomations, pressNotice } from '/js/laid-out-notice.js';
import { onLiveEvent } from '/js/live-events.js';
import { toast } from '/js/toast.js';
import { bannerHtml } from './banner-html.js';

const showing = (banner, now = Date.now()) => Date.parse(banner.from) <= now && now < Date.parse(banner.to);

export function followBanners(signal) {
  // Another computer's window shows that computer's projects, not who is on the rota here.
  if (isOtherComputerWindow()) return;
  let banners = [], top = null, asked = 0, back = 0, timer;
  function paint() {
    clearTimeout(timer);
    const now = Date.now(), next = Math.min(...banners.flatMap(({ from, to }) => [from, to]).map(at => Date.parse(at)).filter(at => at > now));
    if (Number.isFinite(next)) timer = setTimeout(paint, next - now);
    if (!top) return;
    const html = banners.filter(banner => showing(banner, now)).map(bannerHtml).join('');
    if (top.dataset.shown === html) return;
    const held = top.contains(document.activeElement);
    top.dataset.shown = html;
    top.innerHTML = html;
    // The button that was pressed is a tick now, so the keyboard goes to the next one.
    if (held) (top.querySelector('orc-button') || document.getElementById('nc-prompt'))?.focus();
  }
  async function read() {
    const turn = ++asked;
    try {
      const response = await fetch('/api/automations/banners', { signal, cache: 'no-store' });
      const { banners: found } = await response.json();
      if (turn !== asked || !Array.isArray(found)) return;
      banners = found;
      paint();
    } catch { /* The next event asks again. */ }
  }
  // Somebody who comes back may have set the header in Slack: a read has the server look there.
  function returned() {
    // Showing the window and focusing it come together.
    if (document.hidden || Date.now() - back < 1000) return;
    back = Date.now();
    paint();
    read();
  }
  async function press(event) {
    const button = event.target.closest('[data-banner-press], [data-banner-hide]');
    const banner = button && banners.find(({ rule }) => rule === button.closest('[data-banner]').dataset.banner);
    if (!banner || button.hasAttribute('disabled')) return;
    const label = button.textContent, at = button.dataset.bannerPress;
    button.toggleAttribute('disabled', true);
    try {
      if (at === undefined) {
        await askAutomations('hide', { id: banner.rule });
        banners = banners.filter(row => row !== banner);
        paint();
      } else if (await pressNotice({ design: banner, url: '#automations/' + banner.rule }, Number(at), words => { button.textContent = words || label; })) await read();
    } catch (error) {
      toast(error.message, { tone: 'error' });
    }
    if (button.isConnected) button.toggleAttribute('disabled', false);
  }
  const leave = extendProjectComposer(({ top: place }) => {
    top = place;
    top.addEventListener('click', press);
    paint();
    return { dispose() {
      place.removeEventListener('click', press);
      if (top === place) top = null;
      place.replaceChildren();
      delete place.dataset.shown;
    } };
  });
  const stop = [leave, onLiveEvent('automation-banner', read), onLiveEvent('state', ({ reopened }) => { if (reopened) read(); })];
  // A timer stands still while the Mac sleeps.
  document.addEventListener('visibilitychange', returned, { signal });
  window.addEventListener('focus', returned, { signal });
  signal.addEventListener('abort', () => {
    asked++;
    clearTimeout(timer);
    stop.forEach(off => off());
  });
  read();
}
