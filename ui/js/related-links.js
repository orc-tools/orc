// The Linear, Figma, Notion and GitHub links a run is about, one chip each
// with the app's logo, at the top of Pull request. related_links.py finds them.
import { FIGMA_MARK_SVG, LINEAR_MARK_SVG, NOTION_MARK_SVG } from './agent-marks.js';
import { GITHUB_MARK_SVG } from './pr-badge.js';
import { esc } from './dom-text.js';
import { keepRecent } from './core.js';

const APPS = {
  linear: ['Linear', LINEAR_MARK_SVG], figma: ['Figma', FIGMA_MARK_SVG],
  notion: ['Notion', NOTION_MARK_SVG], github: ['GitHub', GITHUB_MARK_SVG],
};
const SHOWN = 6; // The rest wait behind a button, so a long list never buries the description.
const TTL = 5000; // The open run asks again while its agent works.
const KEEP = 20;
const runs = new Map(); // runId -> { links, until, pending, again, all }

const entryFor = run => runs.get(run.id) || { links: [], until: 0, pending: false, again: false, all: false };

// `fresh` reads again now, since something the links come from has changed.
export function loadRelatedLinks(run, changed, { fresh = false } = {}) {
  const entry = entryFor(run);
  keepRecent(runs, run.id, entry, KEEP);
  if (fresh) {
    entry.until = 0;
    entry.again = entry.pending;
  }
  if (entry.pending || Date.now() < entry.until) return;
  entry.pending = true;
  fetch(`/runs/${encodeURIComponent(run.id)}/links`, { cache: 'no-store' })
    .then(response => (response.ok ? response.json() : null)).catch(() => null).then(links => {
      entry.pending = false;
      entry.until = Date.now() + TTL;
      // A failed read keeps the links already shown.
      if (Array.isArray(links)) entry.links = links;
      changed();
      if (entry.again) loadRelatedLinks(run, changed, { fresh: true });
    });
}

// The run's own ticket leads. Orc can know it from the branch name alone,
// which no text links.
export function withTicket(links, ticket) {
  if (!ticket?.url) return links;
  const same = link => link.kind === 'linear' && link.label === ticket.ref;
  return [links.find(same) || { kind: 'linear', url: ticket.url, label: ticket.ref, title: '' },
    ...links.filter(link => !same(link))];
}

function chipHtml({ kind, url, label, title }) {
  const [app, mark] = APPS[kind];
  const name = `${app}: ${label}${title ? `, ${title}` : ''}`;
  // A ticket's key says little by itself, so its title follows it.
  const words = kind === 'linear' && title ? `<b>${esc(label)}</b><span>${esc(title)}</span>` : `<span>${esc(label)}</span>`;
  return `<li><a class="pr-chip" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(name)}" aria-label="${esc(name)}">${mark}${words}</a></li>`;
}

export function relatedLinksHtml(links, all = false) {
  const known = links.filter(link => Object.hasOwn(APPS, link.kind) && /^https:\/\//.test(link.url));
  // Hiding a single link would cost as much room as showing it.
  const shown = all || known.length <= SHOWN + 1 ? known : known.slice(0, SHOWN);
  const more = known.length - shown.length;
  return shown.map(chipHtml).join('')
    + (more ? `<li><button type="button" class="pr-chip" data-more-links>${more} more</button></li>` : '');
}

// What finds the focused chip again once a redraw has replaced the row.
export function relatedLinkSelector(node) {
  if (!node?.closest('.related-links')) return null;
  return node.matches('a') ? `.related-links a[href="${CSS.escape(node.getAttribute('href'))}"]` : '.related-links [data-more-links]';
}

// Draw the row at the end of `home`, or take it away when there is nothing to
// link. An unchanged row is left alone, so a focused link keeps focus.
export function placeRelatedLinks(run, home, keepPlace) {
  if (!home) return;
  const entry = entryFor(run);
  const html = relatedLinksHtml(withTicket(entry.links, run.meta?.linearTicket), entry.all);
  const row = home.querySelector('.related-links');
  if ((row?.source || '') === html) return;
  keepPlace(() => {
    if (!html) return row.remove();
    const list = row || document.createElement('ul');
    const held = relatedLinkSelector(document.activeElement);
    list.className = 'related-links';
    list.setAttribute('aria-label', 'Related links');
    list.innerHTML = html;
    list.source = html;
    if (!row) home.append(list);
    if (held) home.querySelector(held)?.focus({ preventScroll: true });
    const more = list.querySelector('[data-more-links]');
    if (more) more.onclick = () => {
      entry.all = true;
      placeRelatedLinks(run, home, change => change());
      list.querySelectorAll('a')[SHOWN]?.focus({ preventScroll: true });
    };
  });
}
