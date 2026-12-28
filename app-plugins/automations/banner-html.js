// How a banner looks, over the prompt (banner.js) and in the builder's preview.
import { esc } from '/js/core.js';
import { safeLink, willDo } from '/js/laid-out-notice.js';

const TICK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 5"/></svg>';
// The lifebuoy floats in front of the far waves and behind the near ones.
const waves = (id, stops, path) => `<div class="nc-banner-art" aria-hidden="true"><svg viewBox="0 0 400 64" preserveAspectRatio="none">
  <defs><linearGradient id="${id}" x1="0" x2="1">${stops}</linearGradient></defs><path fill="url(#${id})" d="${path}"/></svg></div>`;
const RING = waves('nc-banner-far', '<stop class="far" offset="0" stop-opacity="0"/><stop class="far" offset=".5" stop-opacity=".32"/>',
  'M0 16q16-12 32 0t32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0V64H0z')
  + `<svg class="nc-banner-ring" viewBox="-103 -103 206 206" aria-hidden="true" focusable="false"><g transform="rotate(-16)" fill="none">
    <path class="rope" d="M52.2 74.5Q0 126-52.2 74.5M-74.5 52.2Q-126 0-74.5-52.2M-52.2-74.5Q0-126 52.2-74.5M74.5-52.2Q126 0 74.5 52.2"/>
    <circle class="ring" r="68"/><circle class="bands" r="68"/><circle class="shine" r="80"/><circle class="shade" r="49"/></g></svg>`
  + waves('nc-banner-near', '<stop class="near" offset="0" stop-opacity="0"/><stop class="near" offset=".42"/>',
    'M0 38q20-14 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0V64H0z');

// Off a whole date, or an hour by itself as a block keeps it.
const clock = at => at.match(/\d\d:\d\d/)[0];
const isDone = (banner, at) => Object.hasOwn(banner.done, at);

// A question right above the header button is answered once that is ticked.
const isAnswered = (banner, { text, at }) => text.trim().endsWith('?') && banner.parts[at + 1]?.does === 'header' && isDone(banner, at + 1);

// A calendar's rota has no page of its own to open.
const hoursHtml = ({ rota, from, to }) => rota === null ? '' : `<p class="nc-banner-hours">You’re on ${
  safeLink(rota) ? `<a href="${esc(rota)}" target="_blank" rel="noopener noreferrer">the rota</a>` : 'the rota'} from ${clock(from)} to ${clock(to)}.</p>`;
const tickHtml = ({ said, url }) => `<span class="nc-banner-tick">${TICK}${safeLink(url) ? `<a href="${esc(url)}"${
  url.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"'}>${esc(said)}</a>` : esc(said)}</span>`;

export function bannerHtml(banner) {
  const parts = banner.parts.map((part, at) => ({ ...part, at }));
  const buttons = parts.filter(part => part.type === 'button'), acts = buttons.filter(part => part.does !== 'link');
  const id = `nc-banner-${banner.rule}`, hide = '<orc-button class="nc-banner-hide" variant="secondary" data-banner-hide>Hide today</orc-button>';
  const folded = acts.length > 0 && acts.every(part => isDone(banner, part.at));
  const first = buttons.find(part => !isDone(banner, part.at))?.at;
  const doing = buttons.map(part => isDone(banner, part.at) ? tickHtml(banner.done[part.at]) : folded ? ''
    : `<orc-button variant="${part.at === first ? 'primary' : 'ghost'}" data-banner-press="${part.at}" title="${esc(willDo(part))}">${esc(part.label)}</orc-button>`).join('');
  const words = parts.filter(part => part.type !== 'button' && !isAnswered(banner, part)).map(part => part.type === 'quote' ? `<blockquote>${esc(part.text)}</blockquote>` : `<p>${esc(part.text)}</p>`).join('');
  return `<section class="nc-banner${folded ? ' is-done' : ''}" data-banner="${esc(banner.rule)}" aria-labelledby="${esc(id)}">
    ${banner.art === 'ring' && !folded ? RING : ''}
    <div class="nc-banner-words"><h3 id="${esc(id)}">${esc(banner.title)}</h3>${folded ? '' : words + hoursHtml(banner)}
      <div class="nc-banner-do">${doing}${hide}</div></div></section>`;
}
