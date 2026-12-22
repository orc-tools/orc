// Linear issue links as a chat shows them: a badge with Linear's mark, the
// issue key and the start of the title. A copied issue link ends with its
// title's words (`…/issue/ENG-482/checkout-button-stays-disabled`), so the
// badge needs nothing from Linear itself.
import { LINEAR_MARK_SVG } from './agent-marks.js';
import { esc } from './dom-text.js';
import { bindHoverCard } from './hover-card.js';

const ISSUE = String.raw`https:\/\/linear\.app\/[\w-]+\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)(?:\/([\w%-]*))?(?:#[\w-]*)?`;
const ISSUE_URL = new RegExp(`^${ISSUE}\\/?$`, 'i');
// In typed text a link written as `[text](link)` keeps the words given it.
const ISSUE_IN_TEXT = new RegExp(`(?<![\\w/]|\\]\\()${ISSUE}`, 'gi');

function slugTitle(slug) {
  let words = slug || '';
  try { words = decodeURIComponent(words); } catch { /* the slug as written */ }
  words = words.split('-').filter(Boolean).join(' ');
  return words && words[0].toUpperCase() + words.slice(1);
}

// The issue a Linear link names, or null for anything else: a project,
// document or view keeps its plain link.
export function linearIssue(url) {
  const match = ISSUE_URL.exec(String(url ?? '').trim());
  return match && { ref: match[1].toUpperCase(), url: match[0], title: slugTitle(match[2]) };
}

const label = issue => `Linear issue ${issue.ref}${issue.title ? `: ${issue.title}` : ''}`;

export function linearBadgeHtml(issue) {
  return `<a class="linear-badge" href="${esc(issue.url)}" target="_blank" rel="noopener noreferrer"`
    + ` aria-label="${esc(label(issue))}" data-linear-issue="${esc(issue.ref)}" data-linear-title="${esc(issue.title)}">`
    + `${LINEAR_MARK_SVG}<span class="linear-badge-ref">${esc(issue.ref)}</span>`
    + `${issue.title ? `<span class="linear-badge-title">${esc(issue.title)}</span>` : ''}</a>`;
}

// The hover card's text: the whole title the badge cuts short.
export function linearCardHtml({ ref, title }) {
  return `<code>${esc(ref)}</code><p>${esc(title || 'Linear issue')}</p>`;
}

// Every chat renders through the same Markdown, so one listener serves them all.
if (globalThis.document?.addEventListener) {
  bindHoverCard(document, '[data-linear-issue]', badge =>
    linearCardHtml({ ref: badge.dataset.linearIssue, title: badge.dataset.linearTitle }));
}

// A draft holds the badge as text, since a textarea cannot hold markup: the
// key and a short title between two thin spaces, an em and a thin space at
// the front for the mark painted under it. Word joiners and no-break spaces
// keep a narrow draft from breaking a badge across lines, and the joiner at
// each end keeps it whole when a draft is trimmed before it is sent.
export const DRAFT_PAD = '\u2004';
const JOIN = '\u2060';
const NBSP = '\u00a0';
const OPEN = [JOIN, DRAFT_PAD, JOIN, '\u2003', JOIN, '\u2009', JOIN].join('');
const CLOSE = `${DRAFT_PAD}${JOIN}`;
const DRAFT_BADGE = new RegExp(`${OPEN}([A-Z][A-Z0-9]*-\\d+)(?:${NBSP}([^\\u2004\\n]+))?${CLOSE}`, 'g');
const spaced = words => words.replaceAll(NBSP, ' ');
const DRAFT_TITLE_MAX = 36;

function shortTitle(title) {
  if (title.length <= DRAFT_TITLE_MAX) return title;
  const cut = title.slice(0, DRAFT_TITLE_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > DRAFT_TITLE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

// The link and whole title behind each key a draft has shown, kept between
// visits so a draft restored later still sends its links.
const STORE = 'orc.linear-issues';
const KEEP = 100;
let known = null;
function knownIssues() {
  if (known) return known;
  known = new Map();
  try {
    for (const [ref, issue] of JSON.parse(globalThis.localStorage?.getItem(STORE) || '[]')) {
      if (issue?.url && linearIssue(issue.url)) known.set(ref, { ref, url: issue.url, title: issue.title || '' });
    }
  } catch { /* no saved issues */ }
  return known;
}
function remember(issue) {
  const issues = knownIssues();
  issues.delete(issue.ref);
  issues.set(issue.ref, issue);
  while (issues.size > KEEP) issues.delete(issues.keys().next().value);
  try {
    globalThis.localStorage?.setItem(STORE, JSON.stringify([...issues].map(([ref, { url, title }]) => [ref, { url, title }])));
  } catch { /* kept for this visit only */ }
}
export const knownLinearIssue = ref => knownIssues().get(ref) || null;

// Each Linear issue link in pasted text, as the badge text a draft shows.
export function draftLinearBadges(text) {
  return String(text ?? '').replace(ISSUE_IN_TEXT, url => {
    const issue = linearIssue(url);
    remember(issue);
    return `${OPEN}${issue.ref}${issue.title ? `${NBSP}${shortTitle(issue.title).replaceAll(' ', NBSP)}` : ''}${CLOSE}`;
  });
}

export const hasLinearBadge = text => String(text ?? '').includes(OPEN);

// Where each badge sits in a draft, with the issue behind it.
export function linearBadgesIn(text) {
  return [...String(text ?? '').matchAll(DRAFT_BADGE)].map(match => ({
    index: match.index, text: match[0], ref: match[1],
    issue: knownLinearIssue(match[1]) || { ref: match[1], url: '', title: spaced(match[2] || '') },
  }));
}

// What is sent: each badge as its link again, or as its key and title when
// the link is no longer known.
export function sentLinearLinks(text) {
  return String(text ?? '').replace(DRAFT_BADGE, (whole, ref, title) =>
    knownLinearIssue(ref)?.url || [ref, title && spaced(title)].filter(Boolean).join(' '));
}
