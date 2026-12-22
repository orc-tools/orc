import { LINEAR_MARK_SVG, SLACK_MARK_SVG } from '/js/agent-marks.js';
import { $, announce, esc } from '/js/core.js';
import { showToast, toast } from '/js/toast.js';
import { GITHUB_MARK_SVG, openCancel } from '/js/dialogs.js';
import { cachedConfigData, fetchConfigData } from '/js/config-data.js';
import { prReviewChoice } from '/js/launch-options.js';
import { createLaunchSelection, createStandaloneSelection } from '/js/launch-selection.js';
import { prefillNewConversation } from '/js/panel-navigation.js';
import {
  DEFAULT_LISTS, DESCRIPTION_MAX, NAME_MAX, addBackDefault, addList, arrangeList, boardLists, deleteList, deletedDefaults, describeList, duplicateList, filterList,
  LISTS_MAX, isDefault, listFilters, listLook, listName, placeBefore, renameList, restoreList, stepList,
} from './board-lists.js';
import { ARCHIVED_TAB, archiveEntry, archivedEntry, archivedRows, prKey, withPending } from './archive.js';
import { mountBoardSetup, slackBlocked } from './board-setup.js';
import { bindDragReorder, bindLongPress, openListEditor } from './list-editor.js';
import { hideContextMenu, placeContextMenu, bindContextMenu } from '/js/context-menu.js';
import {
  ADVANCED_FIELDS, MENU_GROUPS, activeCount, chips, emptyFilters, hasTag, listsReviewRequests, matchesFilters, matchesRunFilters, menuOptions,
  normalizeFilters, readFilters, toggled, uniqueRows, without, writeFilters,
} from './pr-filters.js';
import { REVIEW_BATCH_MAX, reviewAllLabel, reviewView, splitReviews, waitsOnYou } from './your-reviews.js';
let reviewPickersLoading = null;
const ensureReviewPickers = () => (reviewPickersLoading ??= Promise.all([
  import('/js/model-picker.js'),
  import('/js/effort-slider.js'),
]).catch(() => { reviewPickersLoading = null; }));

const SIBLING_VIEWS = ['empty', 'head', 'tabs', 'version-banner', 'content', 'settings-view', 'changelog-view', 'new-view', 'stats-view', 'gallery-view', 'servers-view', 'bots-view', 'welcome-view', 'run-times'];
const REFRESHING_POLL_MS = 3000;
const IDLE_POLL_MS = 60000;
// While a review is under way: its row changes in minutes, not seconds.
const REVIEWING_POLL_MS = 15000;
const DAY_MS = 86400000;
const TEAM_KEY = 'orc.prManager.team';
const TAB_KEY = 'orc.prManager.tab';
const PASSED_CHECKS_SHOWN = 6;
// The description and conversation are GitHub-rendered HTML written by anyone
// who can comment, so they get no scripts, no connections and no plugins.
// Images and video stay because PR descriptions are mostly screenshots.
const DESCRIPTION_CSP = "default-src 'none'; img-src https: data:; media-src https:; style-src 'unsafe-inline'";
const DESCRIPTION_SANDBOX = 'allow-same-origin allow-popups allow-popups-to-escape-sandbox';
const FRAME_TOKENS = ['--text', '--heading', '--muted-strong', '--accent', '--accent-text', '--border', '--code', '--panel', '--bg', '--chip',
  '--green', '--green-text', '--red', '--red-text', '--yellow', '--yellow-text', '--purple', '--purple-text'];
const TIMELINE_REVIEWS = {
  APPROVED: ['ok', 'ok', 'approved these changes'],
  CHANGES_REQUESTED: ['fail', 'fail', 'requested changes'],
  COMMENTED: ['neutral', 'reply', 'reviewed'],
  DISMISSED: ['neutral', 'neutral', 'left a review that was dismissed'],
  PENDING: ['neutral', 'reply', 'has a pending review'],
};
const TIMELINE_EVENTS = {
  merged: ['merged', 'merged', 'merged commit'],
  closed: ['fail', 'fail', 'closed this pull request'],
  reopened: ['ok', 'ok', 'reopened this pull request'],
  ready: ['neutral', 'ok', 'marked this pull request as ready for review'],
  draft: ['neutral', 'neutral', 'marked this pull request as draft'],
  'review-requested': ['neutral', 'gate', 'requested a review from'],
  'force-pushed': ['neutral', 'commit', 'force-pushed the branch'],
};
const ICON_PATHS = {
  ok: '<path d="M3.5 8.5l3 3 6-7"/>',
  fail: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  active: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.2l2 1.3"/>',
  warn: '<path d="M8 2.5l6 11H2z"/><path d="M8 6.8v2.7M8 11.6v.01"/>',
  gate: '<circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5c.6-2.6 2.6-4 5-4s4.4 1.4 5 4"/>',
  merged: '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="9" r="1.5"/><path d="M4.5 5v6M4.5 5c0 3 2 4 5.5 4"/>',
  neutral: '<circle cx="8" cy="8" r="4.5"/>',
  reply: '<path d="M4 2.5h8A1.5 1.5 0 0 1 13.5 4v5.5A1.5 1.5 0 0 1 12 11H7.5l-3 2.5V11H4a1.5 1.5 0 0 1-1.5-1.5V4A1.5 1.5 0 0 1 4 2.5z"/>',
  commit: '<circle cx="8" cy="8" r="2.5"/><path d="M1.5 8h4M10.5 8h4"/>',
  conflict: '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="12.5" r="1.5"/><path d="M4.5 5v6M11.5 11V7.5a2 2 0 0 0-2-2H7"/><path d="M8.5 4L7 5.5 8.5 7"/>',
  stack: '<path d="M8 2l6 3-6 3-6-3z"/><path d="M2 8l6 3 6-3M2 11l6 3 6-3"/>',
  link: '<path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5"/>',
  settings: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.6-3.7"/><path d="M13.2 2.6v2.6h-2.6"/>',
  bolt: '<path d="M9 1.8 3.8 9h3.6L6.6 14.2 12.2 7H8.4z"/>',
  team: '<circle cx="6" cy="6" r="2.2"/><path d="M2 13c.4-2.3 2-3.5 4-3.5s3.6 1.2 4 3.5"/><circle cx="11.5" cy="5.2" r="1.7"/><path d="M11.6 9c1.5.2 2.5 1.2 2.9 3"/>',
  eye: '<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.8"/>',
  pr: '<circle cx="4" cy="3.6" r="1.6"/><circle cx="4" cy="12.4" r="1.6"/><circle cx="12" cy="12.4" r="1.6"/><path d="M4 5.2v5.6M12 10.8V7a2 2 0 0 0-2-2H7.6"/><path d="M9 3.4 7.4 5 9 6.6"/>',
  dots: '<path d="M4.4 8h.01M8 8h.01M11.6 8h.01" stroke-width="2.4"/>',
  pencil: '<path d="M3 13l.6-2.8 7-7a1.4 1.4 0 0 1 2 0l.2.2a1.4 1.4 0 0 1 0 2l-7 7z"/><path d="M9.6 4.2l2.2 2.2"/>',
  launch: '<path d="M8 13V3.4M4.2 7 8 3.2 11.8 7"/><path d="M3 13.4h10"/>',
  bell: '<path d="M4 11V7.5a4 4 0 0 1 8 0V11l1.2 1.5H2.8z"/><path d="M6.8 14a1.3 1.3 0 0 0 2.4 0"/>',
  megaphone: '<path d="M2.5 6.5v3h2l5 3v-9l-5 3z"/><path d="M12 6.2a2.6 2.6 0 0 1 0 3.6"/>',
  filter: '<path d="M2 4h12M4.5 8h7M7 12h2"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  funnel: '<path d="M2 3.5h12L9.5 8.5v4l-3 1.5v-5.5z"/>',
  tree: '<path d="M8 1.8 3.8 7.2h2.3L3 11.4h10L9.9 7.2h2.3z"/><path d="M8 11.4v2.8"/>',
  star: '<path d="m8 2 1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3l-3.7 2 .8-4.1L2 6.3l4.2-.5z"/>',
  tick: '<path d="m3 8.5 3.2 3L13 4.5"/>',
  archive: '<rect x="2" y="3" width="12" height="3" rx="1"/><path d="M3 6v6.5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6M6.5 9h3"/>',
};
// Drawn on a 40px grid. An outline says what kind of thing sits in it before
// the words are read; its colour is the tone.
const ring = (points, outer, inner) => Array.from({ length: points * 2 }, (_, index) => {
  const radius = index % 2 ? inner : outer;
  const angle = Math.PI * index / points - Math.PI / 2;
  return `${(20 + radius * Math.cos(angle)).toFixed(1)} ${(20 + radius * Math.sin(angle)).toFixed(1)}`;
});
const burst = points => `M${ring(points, 18.5, 14.2).join('L')}z`;
// Each lobe curves out from one inner point to the next, pulled by the outer point between them.
const scallop = lobes => {
  const points = ring(lobes, 22.5, 15.5);
  return `M${points.at(-1)}${Array.from({ length: lobes }, (_, lobe) => `Q${points[lobe * 2]} ${points[lobe * 2 + 1]}`).join('')}z`;
};
const SHAPE_PATHS = {
  circle: 'M20 2.5a17.5 17.5 0 1 1 0 35 17.5 17.5 0 0 1 0-35z',
  squircle: 'M20 2.5c12.6 0 17.5 4.9 17.5 17.5S32.6 37.5 20 37.5 2.5 32.6 2.5 20 7.4 2.5 20 2.5z',
  octagon: 'M13 2.8h14L37.2 13v14L27 37.2H13L2.8 27V13z',
  diamond: 'M20 2 38 20 20 38 2 20z',
  hexagon: 'M20 2 35.6 11v18L20 38 4.4 29V11z',
  shield: 'M20 2.5 34.5 7.5v11c0 8.6-5.6 15-14.5 19-8.9-4-14.5-10.4-14.5-19v-11z',
  bubble: 'M9 4h22a6 6 0 0 1 6 6v13a6 6 0 0 1-6 6H20.5L12 37v-8H9a6 6 0 0 1-6-6V10a6 6 0 0 1 6-6z',
  blob: 'M22 2.6c8.4.6 14.8 6 15.3 15 .5 9.4-4.8 18.6-15.4 19.7C11.3 38.4 3.4 31.6 2.7 21.8 2 11.6 11.2 1.8 22 2.6z',
  ticket: 'M5.5 7h29a3 3 0 0 1 3 3v5.2a4.8 4.8 0 0 0 0 9.6V30a3 3 0 0 1-3 3h-29a3 3 0 0 1-3-3v-5.2a4.8 4.8 0 0 0 0-9.6V10a3 3 0 0 1 3-3z',
  burst: burst(10),
  seal: scallop(9),
};
const SIDEBAR_PR_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5v7M18 15.5V10a3 3 0 0 0-3-3h-4"/><path d="M13 4.5 10.5 7 13 9.5"/></svg>';
const CHECK_SIGNALS = { success: ['ok', 'Checks passing'], failure: ['fail', 'Checks failing'], pending: ['active', 'Checks running'] };
const SLACK_STATES = {
  approved: ['ok', 'Approved in Slack', '✅'],
  'picked-up': ['active', 'Picked up in Slack', '👀'],
  waiting: ['neutral', 'Not picked up yet', ''],
};
const STATE_LABELS = { OPEN: ['Open', 'ok'], MERGED: ['Merged', 'merged'], CLOSED: ['Closed', 'fail'] };
const REVIEW_STATES = {
  APPROVED: ['Approved', 'ok'], CHANGES_REQUESTED: ['Changes requested', 'fail'], COMMENTED: ['Commented', 'neutral'],
  DISMISSED: ['Dismissed', 'neutral'], PENDING: ['Pending', 'neutral'],
};
const CHECK_STATES = {
  SUCCESS: ['Passed', 'ok'], FAILURE: ['Failed', 'fail'], ERROR: ['Failed', 'fail'], TIMED_OUT: ['Timed out', 'fail'],
  STARTUP_FAILURE: ['Failed', 'fail'], CANCELLED: ['Cancelled', 'fail'], ACTION_REQUIRED: ['Action required', 'warn'], STALE: ['Stale', 'warn'],
  SKIPPED: ['Skipped', 'neutral'], NEUTRAL: ['Neutral', 'neutral'],
  PENDING: ['Running', 'active'], IN_PROGRESS: ['Running', 'active'], QUEUED: ['Queued', 'active'], EXPECTED: ['Expected', 'active'],
};
const CHECK_ORDER = { fail: 0, warn: 1, active: 2, neutral: 3, ok: 4 };
const DECISIVE_REVIEWS = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED']);

let active = false;
let wired = false;
let mode = null;
let shellKind = null;
let timer = 0;
let request = null;
let snapshot = null;
let loadError = false;
let query = '';
let detailPath = null;
let detail = null;
let reviewSetup = null;
let mergePending = false;
let conflictPending = false;
let disposeSetup = null;
let openOnboardingNext = false;
let settingsSlot = null;
let pickedTab = readStore(TAB_KEY);
let filters = readFilters(storage());
// Lists saved from the tabs and not yet confirmed: a poll that lands first
// does not put the old ones back.
let pendingLists = null;
// Moves on with every list save, so a poll that started before one keeps
// the lists the page has rather than the ones it fetched.
let listsEpoch = 0;
// Archives and put-backs not yet confirmed, by pull request key: the board
// hides or shows the row at once. The epoch does for them what listsEpoch
// does for lists.
const archiveOps = new Map();
let archiveEpoch = 0;
let savingArchive = false;
let listMenu = null;
let listMenuFor = null;
const frames = new Map();

function storage() {
  try { return localStorage; } catch { return null; }
}

function readStore(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeStore(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode: the choice lasts until reload */ }
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function pluralRepo(count) {
  return count === 1 ? '1 repository' : `${count} repositories`;
}

function elapsedMs(iso) {
  const at = Date.parse(iso || '');
  return Number.isNaN(at) ? null : Math.max(0, Date.now() - at);
}

function shortAge(iso) {
  const ms = elapsedMs(iso);
  if (ms === null) return null;
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  const days = Math.floor(minutes / 1440);
  return days < 365 ? `${days}d` : `${Math.floor(days / 365)}y`;
}

// "just now", "3 min ago", "2 hours ago" or "11 days ago"; null when unknown.
function sinceText(iso) {
  const ms = elapsedMs(iso);
  if (ms === null) return null;
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${plural(Math.floor(minutes / 60), 'hour')} ago`;
  return `${plural(Math.floor(minutes / 1440), 'day')} ago`;
}

function updatedText(iso, source = '') {
  const since = sinceText(iso);
  const updated = source ? `${source} updated` : 'Updated';
  return since ? `${updated} ${since}` : updated;
}

function icon(name) {
  return `<svg class="prs-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ICON_PATHS.neutral}</svg>`;
}

// Only the outline is hidden from a screen reader: a count inside is still read.
function shaped(shape, inner, cls) {
  return `<span class="prs-shape ${cls}" data-shape="${shape}"><svg class="prs-shape-bg" viewBox="0 0 40 40" aria-hidden="true"><path d="${SHAPE_PATHS[shape] || SHAPE_PATHS.circle}"/></svg>${inner}</span>`;
}

// Pictures that failed to load, so the next render does not ask for them again.
const brokenImages = new Set();

function monogram(name) {
  const words = String(name || '').split(/[^A-Za-z0-9]+/).filter(Boolean);
  return ((words.length > 1 ? words[0][0] + words[1][0] : words[0]?.slice(0, 2)) || '?').toUpperCase();
}

// The monogram shows until a picture loads over it and stays when none does.
function logo(kind, name, sources) {
  const [src, ...rest] = sources.filter(source => source && !brokenImages.has(source));
  const image = src ? `<img src="${esc(src)}" alt="" loading="lazy" data-fallback="${esc(rest.join(' '))}">` : '';
  return `<span class="prs-logo" data-kind="${kind}" aria-hidden="true"><span>${esc(monogram(name))}</span>${image}</span>`;
}

function logoFailed(image) {
  brokenImages.add(image.getAttribute('src'));
  const [next, ...rest] = image.dataset.fallback.split(' ').filter(Boolean);
  if (!next) return image.remove();
  image.dataset.fallback = rest.join(' ');
  image.src = next;
}

// The Orc project a PR's repository is checked out in, or undefined.
const rowProject = row => snapshot?.repoProjects?.[String(row.repo).toLowerCase()];

// An Orc project shows its own icon, as in the sidebar. Any other repository
// shows its owner's GitHub picture.
function repoRef(row) {
  const project = rowProject(row);
  const mark = logo('repo', String(row.repo).split('/').pop(),
    [project && `/api/project-icon?project=${encodeURIComponent(project)}`, safeUrl(row.ownerAvatarUrl)]);
  return `<span class="prs-repo">${mark}<span class="prs-ref">${esc(prRef(row))}</span></span>`;
}

// Whether the signed-in GitHub user wrote this pull request.
function isOwn(author, viewer) {
  return !!author && !!viewer && String(author).toLowerCase() === String(viewer).toLowerCase();
}

function authorName(row) {
  if (isOwn(row.author, snapshot?.viewer?.login)) {
    return '<span class="prs-author prs-mine">You</span>';
  }
  return `<span class="prs-author">${logo('person', row.author, [safeUrl(row.authorAvatarUrl)])}${esc(row.author || 'unknown')}</span>`;
}

function pill(html, tone = 'neutral') {
  return `<span class="prs-pill" data-tone="${tone}">${html}</span>`;
}

function signal(tone, text, mark = icon(tone), title = '') {
  return `<span class="prs-signal" data-tone="${tone}"${title ? ` title="${esc(title)}"` : ''}>${mark}<span>${text}</span></span>`;
}

// Who left the reaction behind a Slack post's state: "by Juan and Kim", or ''.
const NAME_LIST = new Intl.ListFormat('en', { type: 'conjunction' });
function slackBy(slack) {
  const names = slack?.state === 'waiting' ? [] : (slack?.by || []).filter(Boolean);
  return names.length ? `by ${NAME_LIST.format(names)}` : '';
}

// The people behind a picked-up or approved Slack post, you first, each with
// their Slack picture when Orc found one.
const FACES_SHOWN = 3;
function slackPeople(slack) {
  if (!slack || slack.state === 'waiting') return [];
  const people = (slack.people || []).filter(person => person?.name);
  return [...people.filter(person => person.you), ...people.filter(person => !person.you)];
}

// Up to three overlapping pictures; a person with none shows their initials.
function faces(people) {
  return `<span class="prs-faces">${people.slice(0, FACES_SHOWN).map(person => logo('person', person.name, [safeUrl(person.avatarUrl)])).join('')}</span>`;
}

// "Picked up by Juno and Kit", or "Picked up by A, B, C and 2 more".
function pickedUpBy(slack, people) {
  if (slack.byYou) return 'Picked up by you';
  const names = people.map(person => person.name);
  const extra = names.length - FACES_SHOWN;
  return `Picked up by ${NAME_LIST.format(extra > 0 ? [...names.slice(0, FACES_SHOWN), `${extra} more`] : names)}`;
}

// The Slack state's words and mark: the pickers' faces and names once Orc
// knows who they are, else the state's emoji.
function slackFaces(slack, text, mark) {
  const people = slackPeople(slack);
  if (!people.length) return [text, mark ? emoji(mark) : null];
  return [slack.state === 'picked-up' ? pickedUpBy(slack, people) : text, faces(people)];
}

function emoji(char) {
  return char ? `<span class="prs-emoji" aria-hidden="true">${char}</span>` : icon('neutral');
}

function prHash(row) {
  return `#prs/${String(row.repo).split('/').map(encodeURIComponent).join('/')}/${encodeURIComponent(row.number)}`;
}

function prRef(row) {
  return `${row.repo}#${row.number}`;
}

function diffStat(row) {
  if (!Number.isFinite(row.additions) && !Number.isFinite(row.deletions)) return '';
  const added = row.additions || 0;
  const deleted = row.deletions || 0;
  // Five squares split as the change is. A side with any lines keeps one square.
  const green = Math.min(deleted ? 4 : 5, Math.max(added ? 1 : 0, Math.round(5 * added / (added + deleted))));
  const squares = added + deleted
    ? `<span class="prs-diff-squares" aria-hidden="true">${'<i data-kind="add"></i>'.repeat(green)}${'<i data-kind="del"></i>'.repeat(5 - green)}</span>`
    : '';
  return `<span class="prs-diff">${squares}<span class="prs-add">+${added.toLocaleString()}</span> <span class="prs-del">−${deleted.toLocaleString()}</span><span class="sr-only"> lines</span></span>`;
}

function ticketChip(ticket) {
  if (!ticket?.ref) return '';
  const mark = /^https:\/\/linear\.app\//.test(ticket.url || '') ? LINEAR_MARK_SVG : '';
  return ticket.url
    ? `<a class="prs-ticket" href="${esc(ticket.url)}" target="_blank" rel="noopener noreferrer">${mark}${esc(ticket.ref)}</a>`
    : `<span class="prs-ticket">${esc(ticket.ref)}</span>`;
}

function reviewerName(login) {
  return login.startsWith('team:') ? `${login.slice(5)} (team)` : login;
}

function nameList(names) {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, 2).join(', ')} and ${plural(names.length - 2, 'other')}`;
}

function notPickedUp(posted) {
  return posted ? `Posted ${posted} ago, not picked up` : 'Posted, not picked up';
}

function checksSignal(row) {
  const [tone, text] = CHECK_SIGNALS[row.checkStatus] || [];
  return tone ? signal(tone, text) : '';
}

function reviewSignal(row) {
  if (row.reviewStatus === 'changes_requested') return signal('fail', 'Changes requested');
  if (row.reviewStatus === 'approved') return signal('ok', row.approvals > 1 ? `${row.approvals} approvals` : 'Approved');
  if (row.reviewStatus === 'review_required') return signal('neutral', row.hasCommentReviews ? 'Comments, no approval' : row.zerohands ? 'No human reviews yet' : 'No reviews yet');
  return '';
}

const zerohandsFeedback = reason => reason.kind === 'feedback' && reason.bot && reason.label === 'Zerohands';

function zerohandsSignal(row) {
  const { approved, risk } = row.zerohands || {};
  const feedback = row.actionReasons?.some(zerohandsFeedback);
  if (!approved && !risk && !feedback) return '';
  const label = approved && feedback ? 'Zerohands replied after approval' : approved ? 'Zerohands approved' : 'Zerohands reviewed';
  return signal(feedback ? 'active' : approved ? 'ok' : 'neutral',
    esc([label, risk && `${risk} risk`].filter(Boolean).join(' · ')), icon(approved && !feedback ? 'ok' : 'reply'));
}

// More than one person's reaction is worth its count: two pairs of eyes
// already on a post is a reason to pick up another.
function slackSignal(row) {
  if (!slackOn()) return '';
  if (!row.slack) return signal('neutral', 'Not posted in Slack');
  const [tone, text, mark] = SLACK_STATES[row.slack.state] || ['neutral', 'Posted in Slack', ''];
  // The reactions behind the state, as Slack settings' Reactions section names them.
  const marks = row.slack.marks || (row.slack.state === 'approved' ? null : ['eyes']);
  const counted = name => (marks ? marks.includes(name) : name.includes('check'));
  const count = (row.slack.reactions || []).reduce((sum, reaction) => sum + (counted(String(reaction.name)) ? reaction.count || 0 : 0), 0);
  const by = slackBy(row.slack);
  const tooltip = by && `${text} ${by}`;
  if (slackPeople(row.slack).length) {
    const [label, faceMarks] = slackFaces(row.slack, text, mark);
    return signal(tone, esc(label), faceMarks, tooltip);
  }
  const label = row.slack.byYou && row.slack.state === 'picked-up' ? 'Picked up by you'
    : count > 1 && mark ? `${text} · ${count}` : text;
  return signal(tone, label, emoji(mark), tooltip);
}

// How long since anything happened on the PR or its Slack post. Slack does not
// say when a reaction was left, so the post's own time stands in for it.
function quietFor(row) {
  const times = [elapsedMs(row.updatedAt), elapsedMs(row.slack?.postedAt)].filter(ms => ms !== null);
  return times.length ? Math.min(...times) : null;
}

// Problems outrank Draft so a draft the server files under Needs your action says why.
function ownStatus(row) {
  const posted = shortAge(row.slack?.postedAt);
  const waitingOn = (row.requestedReviewers || []).map(reviewerName);
  // A team is asked by CODEOWNERS, so only a person or a reaction means someone has it.
  const people = (row.requestedReviewers || []).filter(login => !login.startsWith('team:'));
  const pickedUp = row.slack?.state === 'picked-up';
  if (row.mergeable === 'CONFLICTING') return { id: 'conflict', tone: 'fail', text: 'Resolve the conflict', detail: `Conflicts with ${row.baseRef || 'its base branch'}` };
  if (row.checkStatus === 'failure') return { id: 'checks', tone: 'fail', text: 'Fix failing checks' };
  if (row.reviewStatus === 'changes_requested') return { id: 'changes', tone: 'fail', text: 'Address requested changes' };
  if ((row.actionReasons || []).some(reason => reason.kind === 'feedback')) return { id: 'feedback', tone: 'fail', text: 'Address new feedback' };
  if (row.isDraft) return { id: 'draft', tone: 'neutral', text: 'Draft', detail: row.reviewStatus === 'approved' ? 'Approved; mark it ready to merge' : 'Not ready for review' };
  if (row.reviewStatus === 'approved') {
    return row.checkStatus === 'pending'
      ? { id: 'approved', tone: 'active', text: 'Approved, checks running', detail: 'Merge when they pass' }
      : { id: 'ready', tone: 'ok', text: 'Ready to merge' };
  }
  if (row.slack?.state === 'approved') return { id: 'slack-approved', tone: 'active', text: 'Approved in Slack', detail: 'No GitHub approval yet' };
  const quiet = quietFor(row);
  if ((pickedUp || people.length) && quiet !== null && quiet >= DAY_MS) {
    const days = Math.floor(quiet / DAY_MS);
    return { id: 'chase', tone: 'warn', text: 'Chase the review', detail: `${pickedUp ? 'Picked up in Slack' : `Waiting on ${nameList(people)}`}, quiet for ${days}d` };
  }
  if (pickedUp) return { id: 'reviewing', tone: 'active', text: 'Being reviewed', detail: posted ? `Posted ${posted} ago` : '' };
  if (!waitingOn.length && !row.slack) return { id: 'ask', tone: 'warn', text: 'Ask for a review', detail: slackOn() ? 'No reviewer requested, not posted in Slack' : 'No reviewer requested' };
  const detail = waitingOn.length ? `Waiting on ${nameList(waitingOn)}` : notPickedUp(posted);
  const stale = row.slack && elapsedMs(row.slack.postedAt) >= DAY_MS;
  return { id: 'waiting', tone: stale ? 'warn' : 'neutral', text: 'Waiting for review', detail };
}

// Slack turned off in Settings, the Slack plugin off, or Orc signed out of Slack, leaves no
// Slack on the page. The server already drops Slack from every row; this hides
// the parts that would otherwise say "not posted".
function slackOn() {
  return mode === 'detail' ? detail?.slackShown !== false : snapshot?.slack?.shown !== false;
}

function sameTag(a, b) {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

function teamOptions() {
  const tags = (snapshot?.team?.tags || []).filter(tag => !sameTag(tag, 'All'));
  const team = selectedTeam();
  return team && !tags.some(tag => sameTag(tag, team)) ? [...tags, team].sort() : tags;
}

function selectedTeam() {
  const stored = readStore(TEAM_KEY);
  if (stored !== null) return stored || null;
  return snapshot?.team?.detected || null;
}

const tagged = hasTag;

function matchesQuery(row) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const haystack = [row.title, row.repo, `${row.repo}#${row.number}`, `#${row.number}`, row.author, row.ticket?.ref]
    .filter(Boolean).join('\n').toLowerCase();
  return terms.every(term => haystack.includes(term));
}

const renderedHtml = new WeakMap();

// WebKit has no scroll anchoring: swapping a list's rows sends the board's
// scroller back to the top, so each render holds its place.
function replaceHtml(el, html) {
  if (!el || renderedHtml.get(el) === html) return;
  renderedHtml.set(el, html);
  const focused = el.contains(document.activeElement) ? document.activeElement : null;
  const scroller = $('pr-manager-view');
  const top = scroller?.scrollTop;
  el.innerHTML = html;
  if (scroller && scroller.scrollTop !== top) scroller.scrollTop = top;
  if (!focused) return;
  const key = focused.dataset.focusKey;
  const target = (key && [...el.querySelectorAll('[data-focus-key]')].find(node => node.dataset.focusKey === key))
    || $(el.closest('[role="tabpanel"]')?.getAttribute('aria-labelledby')) || $('pr-manager-title');
  target?.focus({ preventScroll: true });
}

// The server sections whose rows go to Do next instead of your other pull requests.
const TOP_SECTIONS = ['ready', 'needs-action'];

// The lists in your order. Each is a tab: its button carries the count, its
// panel the rows. Your lists of your own sit among Orc's.
const currentLists = () => boardLists(snapshot);
const findList = id => currentLists().find(entry => entry.id === id);

function tabHtml({ id }) {
  return `<button type="button" role="tab" id="prs-${id}-title" class="prs-tab" data-tab="${id}" data-list-id="${id}" aria-controls="prs-panel-${id}" aria-selected="false" tabindex="-1"></button>`;
}

function panelHtml({ id }) {
  const extra = id === 'team-reviews' ? '<div id="prs-team-pick" class="prs-panel-tools"></div>' : '';
  return `<section id="prs-panel-${id}" class="prs-section" role="tabpanel" aria-labelledby="prs-${id}-title" hidden>${extra}<div id="prs-${id}"></div></section>`;
}

function listsHtml() {
  return `<div id="prs-lists" class="prs-lists"><div id="prs-tabs" class="prs-tabs" role="tablist" aria-label="Pull request lists"></div>
    <div id="prs-panels"></div></div>`;
}

// Draws a tab and a panel for each list when the set of lists changes, and
// keeps them in your order. Panels stay put, so their rows are not redrawn
// for a move.
function syncListShell(lists) {
  const tabs = $('prs-tabs');
  const want = lists.map(entry => entry.id).join(' ');
  if (tabButtons().map(tab => tab.dataset.tab).join(' ') === want) return;
  const focused = tabs.contains(document.activeElement) ? document.activeElement : null;
  const panels = $('prs-panels');
  const oldTabs = new Map(tabButtons().map(tab => [tab.dataset.tab, tab]));
  // A name being typed stays beside its tab, focus and all.
  const fields = [...tabs.querySelectorAll(':scope > .prs-tab-rename')];
  const oldPanels = new Map([...panels.children].map(panel => [panel.id.replace(/^prs-panel-/, ''), panel]));
  const make = html => {
    const box = document.createElement('div');
    box.innerHTML = html;
    return box.firstElementChild;
  };
  tabs.replaceChildren(...lists.map(entry => oldTabs.get(entry.id) || make(tabHtml(entry))));
  panels.replaceChildren(...lists.map(entry => oldPanels.get(entry.id) || make(panelHtml(entry))));
  for (const field of fields) $(`prs-${field.dataset.for}-title`)?.after(field);
  if (focused && !focused.isConnected) $(`prs-${focused.dataset.tab}-title`)?.focus({ preventScroll: true });
  else if (focused && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

const tabButtons = () => [...$('prs-tabs').querySelectorAll(':scope > .prs-tab')];
const visibleTabs = () => tabButtons().filter(tab => !tab.hidden && !tab.dataset.renaming);

// The tab you picked while it is on the page, else the first one there.
// Focus on a tab that just left follows to the open one.
function showTab(onTab = false) {
  const tabs = visibleTabs();
  const current = tabs.find(tab => tab.dataset.tab === pickedTab) || tabs[0];
  for (const tab of tabButtons()) {
    const on = tab === current;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !on;
  }
  const lists = $('prs-lists');
  // The first tab stands on the panel's square corner; any other needs a foot on both sides.
  lists.dataset.lead = String(current === tabs[0]);
  lists.dataset.loud = String(current?.dataset.tab === 'now' && current.dataset.tone === 'fail');
  if (onTab && document.activeElement !== current) (current || $('prs-settings')).focus({ preventScroll: true });
}

function pickTab(tab) {
  pickedTab = tab.dataset.tab;
  writeStore(TAB_KEY, pickedTab);
  showTab();
  tab.focus();
  tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// Saves the lists at once on the page, then on the server. A failure puts
// the lists back and says so.
// The page shows pendingLists at once; snapshot.boardLists stays what the
// server last confirmed. One save goes at a time, and edits made while it is
// on its way go in the next, so the server never takes them out of order. A
// failure drops what was not saved and goes back to the confirmed lists.
let savingLists = false;

function saveLists(next, done = '') {
  // The open tab stays open wherever it moves to.
  if (!pickedTab) pickedTab = tabButtons().find(tab => tab.getAttribute('aria-selected') === 'true')?.dataset.tab || null;
  pendingLists = next;
  listsEpoch += 1;
  renderDashboard();
  if (!savingLists) sendLists(done);
}

async function sendLists(done) {
  savingLists = true;
  try {
    while (pendingLists) {
      const sending = pendingLists;
      const archiveAt = archiveEpoch;
      const response = await fetch('/api/prs/lists', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ boardLists: sending }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Try again.');
      // An archive saved while this was on its way is newer than its answer.
      if ((archiveAt !== archiveEpoch || savingArchive) && snapshot) data.archived = snapshot.archived;
      snapshot = data;
      if (pendingLists === sending) pendingLists = null;
    }
    renderDashboard();
    if (done) announce(done);
  } catch (error) {
    pendingLists = null;
    renderDashboard();
    showToast(`Could not save your lists. ${error.message}`);
  } finally {
    savingLists = false;
    listsEpoch += 1;
  }
}

// The archive as the page shows it: the server's, with unconfirmed changes on top.
const currentArchive = () => withPending(snapshot?.archived, new Map([...archiveOps].map(([key, op]) => [key, op.entry])));

// Archives a row from the list `from`, or puts it back, at once on the page
// and then on the server, one save at a time as saveLists does.
function setArchived(url, archived, from = '', button = null) {
  const row = allPullRequests().find(item => item.url === url);
  if (!row) return;
  // The row's button leaves with it, so focus goes to the same button on the
  // row after it, else the one before.
  const buttons = button ? [...(button.closest('[role="tabpanel"]')?.querySelectorAll(archived ? '[data-archive]' : '[data-unarchive]') || [])] : [];
  const at = buttons.indexOf(button);
  const nextKey = (buttons[at + 1] || buttons[at - 1])?.dataset.focusKey;
  archiveOps.set(prKey(row), { url, entry: archived ? archiveEntry(row, from) : null });
  archiveEpoch += 1;
  renderDashboard();
  if (button) settleArchiveFocus(nextKey);
  if (archived) {
    toast('Archived', {
      description: `${row.title}. It comes back here when something new happens on it.`,
      kind: 'prose',
      actions: [{ label: 'Undo', onClick: () => setArchived(url, false) }],
    });
  } else announce(`Put ${prRef(row)} back on its list.`);
  if (!savingArchive) sendArchive();
}

// A list emptied by the change can leave the page, taking focus with it:
// then the open tab, else the page's heading, takes it.
function settleArchiveFocus(key) {
  const target = key && [...document.querySelectorAll('#pr-manager-view [data-focus-key]')]
    .find(node => node.dataset.focusKey === key && node.getClientRects().length);
  if (target) {
    target.focus({ preventScroll: true });
    return;
  }
  const focused = document.activeElement;
  if (focused && focused !== document.body && focused.isConnected && focused.getClientRects().length) return;
  (visibleTabs().find(tab => tab.getAttribute('aria-selected') === 'true') || $('pr-manager-title'))?.focus({ preventScroll: true });
}

async function sendArchive() {
  savingArchive = true;
  try {
    while (archiveOps.size) {
      const [key, sending] = archiveOps.entries().next().value;
      const { url, entry } = sending;
      const listsAt = listsEpoch;
      const body = { url, archived: !!entry, seen: entry?.seen || '', from: entry?.from || '' };
      const response = await fetch('/api/prs/archive', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Try again.');
      // Lists saved while this was on its way are newer than its answer.
      if ((listsAt !== listsEpoch || savingLists) && snapshot) data.boardLists = snapshot.boardLists;
      snapshot = data;
      if (archiveOps.get(key) === sending) archiveOps.delete(key);
    }
  } catch (error) {
    archiveOps.clear();
    showToast(`Could not save your archive. ${error.message}`);
  } finally {
    savingArchive = false;
    archiveEpoch += 1;
    renderDashboard();
  }
}

// Your lists on the page, in order; Archived is none of them.
const shownListIds = () => visibleTabs().map(tab => tab.dataset.tab).filter(id => id !== ARCHIVED_TAB);

// After an action on a list its tab opens and takes focus: a redraw sends
// focus on any other tab to the open one. A list that is not showing hands
// focus to Settings, where New list lives.
function landOn(id) {
  const tab = $(`prs-${id}-title`);
  if (tab && !tab.hidden && !tab.dataset.renaming) pickTab(tab);
  else $('prs-settings')?.focus();
}
// A tab's words without its count.
const tabName = tab => tab.textContent.replace(/\s*\d+\s*$/, '').trim();

function listMenuRows(id) {
  const shown = shownListIds();
  const at = shown.indexOf(id);
  return [
    { label: 'Rename', act: 'rename' },
    { label: 'Edit description', act: 'describe' },
    { label: 'Edit filters…', act: 'filters' },
    { label: 'Move left', act: 'left', off: at <= 0 },
    { label: 'Move right', act: 'right', off: at === -1 || at === shown.length - 1 },
    { separator: true },
    { label: 'Duplicate as a new list', act: 'duplicate', off: atListLimit() },
    { label: 'Delete list', act: 'delete', danger: true },
  ];
}

function closeListMenu({ refocus = false } = {}) {
  if (!listMenu || listMenu.hidden) return;
  const id = listMenuFor;
  listMenuFor = null;
  hideContextMenu(listMenu);
  $('prs-settings')?.setAttribute('aria-expanded', 'false');
  if (refocus) $(id === 'settings' ? 'prs-settings' : `prs-${id}-title`)?.focus();
}

function ensureListMenu() {
  if (listMenu) return listMenu;
  listMenu = document.createElement('div');
  listMenu.id = 'prs-list-menu';
  listMenu.className = 'orc-menu prs-list-menu';
  listMenu.setAttribute('role', 'menu');
  listMenu.hidden = true;
  document.body.append(listMenu);
  listMenu.addEventListener('click', event => {
    const item = event.target.closest('[data-act]');
    if (!item || item.getAttribute('aria-disabled') === 'true') return;
    const id = listMenuFor;
    const { act, list } = item.dataset;
    closeListMenu({ refocus: !['rename', 'describe', 'filters', 'new', 'setup'].includes(act) });
    listAction(act, id, list);
  });
  bindContextMenu(listMenu, closeListMenu);
  return listMenu;
}

function menuHtml(rows) {
  return rows.map(row => (row.separator ? '<div role="separator"></div>'
    : `<button type="button" role="menuitem" data-act="${row.act}"${row.list ? ` data-list="${esc(row.list)}"` : ''} tabindex="-1"${row.off ? ' aria-disabled="true"' : ''}${row.danger ? ' class="is-danger"' : ''}><span class="run-menu-label">${esc(row.label)}</span></button>`)).join('');
}

function openListMenu(tab, x = 0, y = 0) {
  const id = tab.dataset.tab;
  if (!(pendingLists || currentLists()).some(entry => entry.id === id)) return;
  const menu = ensureListMenu();
  listMenuFor = id;
  menu.setAttribute('aria-label', `${tabName(tab)} list`);
  menu.innerHTML = menuHtml(listMenuRows(id));
  placeContextMenu(menu, tab, x, y);
}

const atListLimit = () => (pendingLists || currentLists()).length >= LISTS_MAX;

// Settings holds what is rarely needed: a new list, each deleted default to
// add back, and the board's setup.
function openSettingsMenu(button) {
  const gone = deletedDefaults(pendingLists || currentLists());
  const menu = ensureListMenu();
  listMenuFor = 'settings';
  menu.setAttribute('aria-label', 'Settings');
  menu.innerHTML = menuHtml([{ label: 'New list…', act: 'new', off: atListLimit() },
    ...gone.map(id => ({ label: `Add back ${DEFAULT_LISTS[id].label}`, act: 'restore', list: id })),
    { separator: true }, { label: 'Board settings…', act: 'setup' }]);
  button.setAttribute('aria-expanded', 'true');
  const box = button.getBoundingClientRect();
  placeContextMenu(menu, button, box.left, box.bottom + 4);
  // The menu sits under the right edge of the page, so it lines up with the button's right edge.
  menu.style.left = `${Math.max(4, Math.min(box.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 4))}px`;
}

function listAction(act, id, extra) {
  const lists = pendingLists || currentLists();
  const entry = lists.find(item => item.id === id);
  const name = entry ? tabName($(`prs-${id}-title`)) || listName(entry) : '';
  if (act === 'rename') startRename(id);
  else if (act === 'describe') startDescribe(id);
  else if (act === 'filters') editList(id);
  else if (act === 'new') editList(null);
  else if (act === 'setup') openOnboarding();
  else if (act === 'left' || act === 'right') {
    saveLists(stepList(lists, id, act === 'left' ? -1 : 1, shownListIds()), `Moved ${name} ${act}.`);
    landOn(id);
  } else if (act === 'duplicate') {
    const { lists: next, id: copy } = duplicateList(lists, id);
    if (!copy) return;
    pickedTab = copy;
    writeStore(TAB_KEY, copy);
    saveLists(next, `Added ${listName(next.find(item => item.id === copy))}.`);
    landOn(copy);
  } else if (act === 'delete') {
    const at = shownListIds().indexOf(id);
    const place = lists.findIndex(item => item.id === id);
    saveLists(deleteList(lists, id), `Deleted ${name}.`);
    landOn(shownListIds()[Math.max(0, at - 1)]);
    toast(`Deleted ${name}`, {
      description: isDefault(id) ? 'Add it back any time from Settings.' : '',
      actions: [{ label: 'Undo', onClick: () => {
        saveLists(restoreList(pendingLists || currentLists(), entry, place), `Put back ${name}.`);
        landOn(id);
      } }],
    });
  } else if (act === 'restore') {
    pickedTab = extra;
    writeStore(TAB_KEY, extra);
    saveLists(addBackDefault(lists, extra), `Added back ${DEFAULT_LISTS[extra].label}.`);
    landOn(extra);
  }
}

// An edit made in place: Enter or leaving the field saves, Escape keeps what was there.
function editInPlace(field, finish) {
  let finished = false;
  const end = keep => {
    if (finished) return;
    finished = true;
    field.remove();
    finish(keep, field.value.trim());
  };
  field.addEventListener('keydown', event => {
    if (event.key === 'Enter') end(true);
    else if (event.key === 'Escape') end(false);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  field.addEventListener('blur', () => end(true));
  field.focus();
  field.select();
}

// Rename happens in the tab itself.
function startRename(id) {
  const tab = $(`prs-${id}-title`);
  const entry = (pendingLists || currentLists()).find(item => item.id === id);
  if (!tab || !entry || tab.dataset.renaming) return;
  const field = document.createElement('input');
  field.type = 'text';
  field.className = 'prs-tab-rename';
  field.dataset.for = id;
  field.maxLength = NAME_MAX;
  field.value = entry.name || tabName(tab);
  field.placeholder = isDefault(id) ? DEFAULT_LISTS[id].label : 'List name';
  field.setAttribute('aria-label', 'List name');
  const fit = () => { field.size = Math.max(8, field.value.length + 1); };
  fit();
  field.addEventListener('input', fit);
  tab.dataset.renaming = 'true';
  tab.after(field);
  editInPlace(field, (keep, name) => {
    delete tab.dataset.renaming;
    const before = entry.name || tabName(tab);
    if (keep && name !== before && (name || isDefault(id))) {
      saveLists(renameList(pendingLists || currentLists(), id, name), `Renamed to ${name || DEFAULT_LISTS[id].label}.`);
    } else renderDashboard();
    landOn(id);
  });
}

// The line under the tabs is edited where it shows. Left empty, no line shows.
function startDescribe(id) {
  const tab = $(`prs-${id}-title`);
  const panel = $(`prs-panel-${id}`);
  const entry = (pendingLists || currentLists()).find(item => item.id === id);
  if (!tab || !panel || !entry || panel.dataset.describing) return;
  pickTab(tab);
  const shown = typeof entry.description === 'string' ? entry.description
    : panel.querySelector('.prs-list-description')?.textContent || '';
  const field = document.createElement('input');
  field.type = 'text';
  field.className = 'prs-describe';
  field.maxLength = DESCRIPTION_MAX;
  field.value = shown;
  field.placeholder = 'A line under the tabs. Leave it empty for none.';
  field.setAttribute('aria-label', `Description of ${tabName(tab)}`);
  panel.dataset.describing = 'true';
  $(`prs-${id}`).before(field);
  editInPlace(field, (keep, text) => {
    delete panel.dataset.describing;
    if (keep && text !== shown) {
      saveLists(describeList(pendingLists || currentLists(), id, text), text ? 'Description saved.' : 'Description removed.');
    }
    landOn(id);
  });
}

// The dialog for New list (id null) and for Edit filters on any list. A
// default's filters narrow its own rule; a list of your own draws from every
// pull request Orc follows.
function editList(id) {
  const lists = pendingLists || currentLists();
  const entry = id ? lists.find(item => item.id === id) : null;
  if (id && !entry) return;
  const options = {
    team: selectedTeam(),
    splitActions: !snapshot.customSections && lists.some(item => item.id === 'now'),
    usesTeamList: lists.some(item => item.id === 'team-reviews'),
  };
  const probe = id || 'list-draft';
  const count = rule => {
    const entries = entry ? filterList(lists, id, rule) : [...lists, { id: probe, name: 'Draft', filters: rule }];
    return collectLists(keepRow, keepRun, { ...options, entries }).counts[probe] || 0;
  };
  let landing = id;
  const narrows = !!entry && isDefault(id);
  openListEditor({
    heading: entry ? `Edit ${tabName($(`prs-${id}-title`)) || listName(entry)}` : 'New list',
    lead: narrows ? `${DEFAULT_LISTS[id].label} keeps its own rule. The filters you pick here narrow it.`
      : 'Your list shows every pull request Orc follows that matches all you pick.',
    entry: entry || {},
    rows: allPullRequests(),
    viewer: snapshot.viewer?.login || '',
    scope: snapshot.repoScope,
    channels: snapshot.slack?.channels || [snapshot.slack?.channel].filter(Boolean),
    focus: entry ? 'filters' : 'name',
    arrange: !narrows,
    count,
    save(draft) {
      const name = draft.name.trim();
      if (!name && !narrows) return 'Give the list a name.';
      const now = pendingLists || currentLists();
      if (!entry) {
        const { lists: next, id: made } = addList(now, draft);
        pickedTab = made;
        writeStore(TAB_KEY, made);
        landing = made;
        saveLists(next, `Added ${name}.`);
        return '';
      }
      let next = arrangeList(filterList(renameList(now, id, name), id, draft.filters), id, draft);
      if (typeof entry.description === 'string' || draft.description.trim()) next = describeList(next, id, draft.description);
      saveLists(next, `Saved ${name || DEFAULT_LISTS[id].label}.`);
      return '';
    },
    closed() {
      if (active && mode === 'dashboard') landOn(landing);
    },
  });
}

function headingHtml() {
  return `<div class="prs-heading">${shaped('blob', icon('pr'), 'prs-crest')}<div><h2 id="pr-manager-title" tabindex="-1">Pull requests</h2>
      <p class="prs-note"><span id="prs-status" role="status">Loading pull requests…</span><span id="prs-sources"></span></p></div></div>`;
}

function loadingShell() {
  return `<div class="prs-wrap"><header class="prs-header">${headingHtml()}</header></div>`;
}

function dashboardShell() {
  return `<div class="prs-wrap"><header class="prs-header">${headingHtml()}
      <div class="prs-header-actions"><label class="prs-search">${icon('search')}<span class="sr-only">Search pull requests</span><input id="prs-search" type="search" placeholder="Search pull requests" title="Searches the title, repository, #number, author and ticket" autocomplete="off" spellcheck="false"></label>
      <div class="prs-filters"><button type="button" id="prs-filters" class="settings-btn-inline prs-filters-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="prs-filter-menu">${icon('filter')}<span>Filters</span><span id="prs-filter-count" class="prs-filter-count" hidden></span></button>
        <div id="prs-filter-menu" class="prs-filter-menu" role="menu" aria-label="Filter pull requests" hidden></div></div>
      <button type="button" id="prs-refresh" class="settings-btn-inline">${icon('refresh')}<span>Refresh</span></button>
      <button type="button" id="prs-settings" class="settings-btn-inline prs-settings-btn" aria-label="Settings" aria-haspopup="menu">${icon('settings')}<span>Settings</span></button></div></header>
    <div id="prs-applied" class="prs-applied" role="group" aria-label="Filters applied" hidden></div>
    <ul id="prs-notices" class="prs-notices"></ul>
    ${listsHtml()}<p id="prs-no-lists" class="prs-empty" hidden></p>
    <div id="prs-ticked" class="prs-ticked" role="group" aria-label="Ticked pull requests" hidden></div></div>`;
}

function scopeSummaryText(scope) {
  if (!scope) return 'Not configured yet';
  if (scope.mode === 'all') return 'All repositories';
  const orgs = scope.orgs || [];
  const repos = scope.repos || [];
  const items = [...orgs.map(org => `${org}/*`), ...repos];
  if (!items.length) return 'Not configured yet';
  if (items.length <= 2) return items.join(', ');
  const parts = [];
  if (orgs.length) parts.push(plural(orgs.length, 'org'));
  if (repos.length) parts.push(pluralRepo(repos.length));
  return parts.join(', ');
}

function teamPickHtml(team) {
  const options = teamOptions().map(tag => `<option value="${esc(tag)}"${sameTag(tag, team) ? ' selected' : ''}>${esc(tag)}</option>`).join('');
  return `<div class="prs-team"><span>Team</span><orc-select id="prs-team" aria-label="Team" size="compact" data-focus-key="team"><option value=""${team ? '' : ' selected'}>No team</option>${options}</orc-select></div>`;
}

function reviewHash(row) {
  return `${prHash(row)}/review`;
}

function githubLink(row) {
  return `<a class="prs-icon-link" href="${esc(row.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(prRef(row))} on GitHub" title="Open on GitHub" data-focus-key="github:${esc(row.url)}">${GITHUB_MARK_SVG}</a>`;
}

// Shows while the pointer is on the row or focus is in it, and always on a phone.
function archiveButton(row) {
  return `<button type="button" class="prs-icon-link prs-archive" data-archive="${esc(row.url)}" aria-label="Archive ${esc(prRef(row))} until something new happens" title="Archive until something new happens" data-focus-key="archive:${esc(row.url)}">${icon('archive')}</button>`;
}

// Pull requests ticked to review together, by URL.
const ticked = new Set();
const canReview = row => !isMine(row) && !row.isDraft && !!rowProject(row) && !reviewOf(row);
const tickedRows = () => pagePullRequests().filter(row => ticked.has(row.url) && canReview(row));

// Shows as Archive does, and on every row once one is ticked.
function tickBox(row) {
  if (!canReview(row)) return '';
  return `<label class="prs-tick-box" title="Tick to review several at once"><input type="checkbox" data-tick-review="${esc(row.url)}"${ticked.has(row.url) ? ' checked' : ''} aria-label="Tick ${esc(prRef(row))} to review with others" data-focus-key="tick:${esc(row.url)}"></label>`;
}

function rowLinks(row, lead = '') {
  const ref = esc(prRef(row));
  const slack = row.slack?.permalink
    ? `<a class="prs-icon-link" href="${esc(row.slack.permalink)}" target="_blank" rel="noopener noreferrer" aria-label="Open the Slack post for ${ref}" title="Open the Slack post" data-focus-key="slack:${esc(row.url)}">${SLACK_MARK_SVG}</a>`
    : '';
  return `<div class="prs-row-links">${tickBox(row)}${lead}${archiveButton(row)}${slack}${githubLink(row)}</div>`;
}

function rowTitle(row) {
  return `<a class="prs-row-title" href="${esc(prHash(row))}" data-focus-key="pr:${esc(row.url)}">${esc(row.title)}</a>`;
}

function meta(parts) {
  const content = parts.filter(Boolean).map(part => `<span>${part}</span>`).join('');
  return content ? `<p class="prs-meta">${content}</p>` : '';
}

const COLUMN_RENDERERS = { repo: repoRef, author: authorName, size: diffStat, ticket: row => ticketChip(row.ticket), checks: checksSignal };

function boardFields(row, fields, columns = snapshot?.columns) {
  return fields.filter(field => !columns || columns.includes(field)).map(field => COLUMN_RENDERERS[field](row));
}

function previewRow(columns) {
  const row = { repo: 'team/web', number: 42, author: 'alex', additions: 18, deletions: 4, ticket: { ref: 'WEB-12' }, checkStatus: 'success' };
  return `<strong>Update the sign-in flow</strong>${meta(boardFields(row, Object.keys(COLUMN_RENDERERS), columns))}`;
}

function shortRef(target, row) {
  return target.repo === row.repo ? `#${target.number}` : `${String(target.repo).split('/').pop()}#${target.number}`;
}

function relationLinks(row, targets) {
  return targets.map(target => `<a href="${esc(prHash(target))}" data-focus-key="relation:${esc(row.url)}:${esc(target.url)}">${esc(shortRef(target, row))}</a>`).join(', ');
}

// A linked PR already framed beside this row needs no chip; one in another
// list or section does, because nothing else on screen connects them.
function relations(row, near) {
  const linked = (row.linkedWith || []).filter(target => !near.has(target.url));
  return [
    row.stackedOn ? `<span class="prs-relation">${icon('stack')}Stacked on ${relationLinks(row, [row.stackedOn])}</span>` : '',
    linked.length ? `<span class="prs-relation">${icon('link')}Linked to ${relationLinks(row, linked)}</span>` : '',
  ];
}

function groupLabel(kind, rows) {
  if (kind === 'stack') return `Stack · ${rows.length} PRs`;
  const tickets = new Set(rows.map(row => row.ticket?.ref).filter(Boolean));
  const repos = new Set(rows.map(row => row.repo)).size;
  return ['Linked', tickets.size === 1 ? [...tickets][0] : '', repos > 1 ? `${repos} repos` : `${rows.length} PRs`].filter(Boolean).join(' · ');
}

// A stack runs from its base up, unless the rows come sorted by the age of
// their Slack post: then a stack keeps that order too.
function rowsHtml(rows, render, sorted = false) {
  const counts = new Map();
  for (const row of rows) if (row.group) counts.set(row.group.id, (counts.get(row.group.id) || 0) + 1);
  const shown = new Set();
  return rows.map(row => {
    const id = row.group?.id;
    if (!id || counts.get(id) < 2) return render(row, new Set());
    if (shown.has(id)) return '';
    shown.add(id);
    const members = rows.filter(other => other.group?.id === id);
    if (!sorted) members.sort((a, b) => a.group.position - b.group.position);
    const near = new Set(members.map(member => member.url));
    const label = groupLabel(row.group.kind, members);
    return `<li class="prs-group" data-kind="${esc(row.group.kind)}"><p class="prs-group-label">${icon(row.group.kind === 'stack' ? 'stack' : 'link')}<span>${esc(label)}</span></p>
      <ul class="prs-rows" aria-label="${esc(label)}">${members.map(member => render(member, near)).join('')}</ul></li>`;
  }).join('');
}

const isUnpicked = row => !row.slack || row.slack.state === 'waiting';

// A PR someone else wants reviewed. In your team's list the post may already
// be picked up, so the lead says how long ago it was posted, not that it waits.
// `led` rows sit under a heading whose own button leads, so theirs goes quiet.
function reviewRow(row, near, { team = false, led = false } = {}) {
  if (reviewOf(row)) return yourReviewRow(row, near);
  const waited = shortAge(row.waitingSince);
  const unpicked = isUnpicked(row);
  const tone = unpicked && waited && elapsedMs(row.waitingSince) >= DAY_MS ? 'warn' : 'neutral';
  // The ring closes at two days, so it is half full when a day's wait turns it yellow.
  const filled = Math.round(100 * Math.min(1, elapsedMs(row.waitingSince) / (2 * DAY_MS)));
  const dial = `<svg class="prs-dial" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><circle cx="20" cy="20" r="17" pathLength="100" stroke-dasharray="${filled} 100"/></svg>`;
  const lead = waited
    ? `<div class="prs-wait" data-tone="${tone}">${dial}<span class="prs-wait-value">${waited}</span><span class="prs-wait-label">${unpicked ? 'waiting' : 'ago'}</span></div>`
    : '<div class="prs-wait"></div>';
  const tag = !team && row.slack?.tag ? `<span class="prs-tag"><span class="sr-only">Slack tag </span>${esc(row.slack.tag)}</span>` : '';
  const signals = [row.isDraft ? signal('neutral', 'Draft') : '', team ? slackSignal(row) : '', team && row.reviewRequestedFromYou ? signal('gate', 'Requested from you') : '',
    ...boardFields(row, ['checks']), team && row.reviewStatus === 'approved' ? reviewSignal(row) : '', zerohandsSignal(row),
    row.reviewStatus === 'changes_requested' ? signal('fail', 'Changes requested') : '',
    row.mergeable === 'CONFLICTING' ? signal('fail', 'Conflict', icon('conflict')) : ''];
  const start = `<a class="prs-start" href="${esc(reviewHash(row))}" data-review-url="${esc(row.url)}"${unpicked && !led ? ' data-lead="true"' : ''} aria-label="Review ${esc(prRef(row))} in Orc" data-focus-key="start:${esc(row.url)}">Review in Orc</a>`;
  return `<li class="prs-row prs-row-waiting">${lead}
    <div class="prs-row-body">${rowTitle(row)}
      ${meta([...boardFields(row, ['repo', 'author', 'size', 'ticket']), tag, ...relations(row, near), ...signals])}</div>
    ${rowLinks(row, start)}</li>`;
}

// A post left in Slack with no 👀 or ✅. The way to move it is in Slack, so
// Open in Slack leads; your own posts are marked so you can bump them.
function staleRow(row) {
  if (reviewOf(row)) return yourReviewRow(row, new Set());
  const age = shortAge(row.waitingSince);
  const old = elapsedMs(row.waitingSince) >= 7 * DAY_MS;
  const tag = row.slack?.tag ? `<span class="prs-tag"><span class="sr-only">Slack tag </span>${esc(row.slack.tag)}</span>` : '';
  const ref = esc(prRef(row));
  const open = row.slack?.permalink
    ? `<a class="prs-open-slack" href="${esc(row.slack.permalink)}" target="_blank" rel="noopener noreferrer" aria-label="Open the Slack post for ${ref}" data-focus-key="slack:${esc(row.url)}">${SLACK_MARK_SVG}<span>Open in Slack</span></a>`
    : '';
  return `<li class="prs-row prs-row-stale"><div class="prs-age" data-tone="${old ? 'fail' : 'warn'}"><b>${esc(age || '')}</b><span>no reaction</span></div>
    <div class="prs-row-body">${rowTitle(row)}
      ${meta([...boardFields(row, ['repo', 'author', 'size', 'ticket', 'checks']), tag, zerohandsSignal(row)])}</div>
    <div class="prs-row-links">${tickBox(row)}${open}${archiveButton(row)}${githubLink(row)}</div></li>`;
}

const STATUS_MARKS = {
  conflict: ['diamond', 'conflict'], checks: ['octagon', 'fail'], changes: ['bubble', 'fail'], feedback: ['bubble', 'dots'],
  draft: ['squircle', 'pencil'], approved: ['circle', 'active'], ready: ['seal', 'ok'], 'slack-approved': ['circle', 'ok'],
  chase: ['hexagon', 'bell'], reviewing: ['circle', 'eye'], ask: ['hexagon', 'megaphone'], waiting: ['circle', 'active'],
  open: ['seal', 'launch'], cancelling: ['seal', 'spinner'], cancelled: ['circle', 'fail'], rereview: ['shield', 'gate'], replied: ['bubble', 'dots'], pushed: ['circle', 'commit'], author: ['circle', 'active'],
  archived: ['circle', 'archive'],
  'review-approve': ['seal', 'ok'], 'review-approved': ['seal', 'ok'], 'review-outdated': ['circle', 'commit'], 'review-comments': ['bubble', 'dots'],
  'review-asking': ['shield', 'gate'], 'review-reviewing': ['seal', 'spinner'], 'review-starting': ['seal', 'spinner'], 'review-queued': ['circle', 'active'],
  'review-failed': ['octagon', 'fail'],
};

function statusHtml(status) {
  const [shape, mark] = STATUS_MARKS[status.id];
  const inner = mark === 'spinner' ? '<span class="status-spinner" aria-hidden="true"></span>' : icon(mark);
  return `<div class="prs-status" data-tone="${status.tone}">${shaped(shape, inner, 'prs-status-mark')}
    <p class="prs-status-line"><span class="prs-status-text">${esc(status.text)}</span>${status.detail ? `<span class="prs-status-detail">${esc(status.detail)}</span>` : ''}</p></div>`;
}

// What your last press on a review's row came to, by PR key: `approving`,
// `approved`, `starting`, or the `error` it met, with the run it was about.
const reviewPresses = new Map();

// Someone else's pull request's newest Orc review, while it is under way or
// waits on you. One you just approved keeps its place until GitHub is read again.
function reviewOf(row) {
  if (isMine(row)) return undefined;
  const key = prKey(row);
  const press = reviewPresses.get(key);
  return press?.state === 'approved' ? press.run : snapshot?.reviewRuns?.[key];
}

// Drops what a fresh read has overtaken: an approval GitHub has been read
// since, and an error about a review that has moved on.
function settleReviewPresses() {
  for (const [key, press] of reviewPresses) {
    const run = snapshot.reviewRuns?.[key];
    if (press.state === 'approved' ? Date.parse(snapshot.github?.fetchedAt || '') > press.at
      : !press.state && (run?.runId !== press.run.runId || run?.state !== press.run.state)) reviewPresses.delete(key);
  }
}

function reviewButton(row, { act, label, href, lead, busy }) {
  const shared = `class="prs-start"${lead ? ' data-lead="true"' : ''} aria-label="${esc(`${label} ${prRef(row)}`)}" data-focus-key="review-${act}:${esc(row.url)}"`;
  return href ? `<a ${shared} href="${esc(href)}">${esc(label)}</a>`
    : `<button type="button" ${shared} data-review-act="${act}" data-review-row="${esc(row.url)}"${busy ? ' aria-disabled="true"' : ''}>${esc(label)}</button>`;
}

function yourReviewRow(row, near) {
  const view = reviewView(reviewOf(row), row, Date.now(), reviewPresses.get(prKey(row)));
  return `<li class="prs-row prs-row-own prs-row-review" data-review="${view.id}">${statusHtml({ ...view, id: `review-${view.id}` })}
    <div class="prs-row-body">${rowTitle(row)}
      ${meta([...boardFields(row, ['repo', 'author', 'size', 'ticket']), ...relations(row, near), ...boardFields(row, ['checks']), zerohandsSignal(row),
        row.mergeable === 'CONFLICTING' ? signal('fail', 'Conflict', icon('conflict')) : ''])}
      ${view.error ? `<p class="prs-row-error">${esc(view.error)}</p>` : ''}</div>
    ${rowLinks(row, view.buttons.map(button => reviewButton(row, button)).join(''))}</li>`;
}

const rowOf = url => pagePullRequests().find(row => row.url === url);

function setReviewPress(row, press) {
  if (press) reviewPresses.set(prKey(row), press);
  else reviewPresses.delete(prKey(row));
  renderDashboard();
}

// Posts the approval of exactly the review and commit the row shows. The
// server refuses it when either has changed since.
async function approveReview(row) {
  const run = reviewOf(row);
  setReviewPress(row, { state: 'approving', run });
  try {
    await postJson(`/runs/${encodeURIComponent(run.runId)}/pr-review-post`, { event: 'APPROVE', digest: run.digest, commit: run.commit });
    setReviewPress(row, { state: 'approved', run, at: Date.now() });
    announce(`Approved ${prRef(row)}.`);
  } catch (error) {
    setReviewPress(row, { error: error.message, run });
    announce(`Could not approve ${prRef(row)}. ${error.message}`);
    // Newer commits are the likely reason, and only GitHub knows of them yet.
    startRefresh();
  }
}

// Starts the review again on the model it had, less any tick that was refused.
async function retryReview(row) {
  const run = reviewOf(row);
  setReviewPress(row, { state: 'starting', run });
  try {
    await queueReviews({ ...run.launch, urls: [row.url] });
    setReviewPress(row, null);
    announce(`Starting the review of ${prRef(row)} again.`);
  } catch (error) {
    setReviewPress(row, { error: error.message, run });
  }
}

function pressReview(button) {
  const row = rowOf(button.dataset.reviewRow);
  if (!row || !reviewOf(row) || button.getAttribute('aria-disabled') === 'true') return;
  if (button.dataset.reviewAct === 'approve') approveReview(row);
  else if (button.dataset.reviewAct === 'retry') retryReview(row);
  else openBatchDialog([row], button);
}

// Asks the server to start each review. It queues them, so leaving the page stops none.
async function queueReviews(body) {
  const result = await postJson('/api/prs/review-batch', body);
  if (snapshot) snapshot.reviewRuns = result.reviewRuns || snapshot.reviewRuns;
  for (const url of body.urls) ticked.delete(url);
  // A read already on its way would draw the rows as they were.
  request?.abort();
  request = null;
  renderDashboard();
  refreshDashboard();
  return result;
}

// A conflicting PR in an Orc project leads with its conflict run when one is
// going, else with New conversation holding the prompt that resolves it.
function conflictButton(row, status, ref) {
  if (status.id !== 'conflict' || !row.conflictPrompt || !rowProject(row)) return '';
  if (row.conflictRun) {
    return `<a class="prs-start" data-lead="true" href="#${esc(encodeURIComponent(row.conflictRun))}" aria-label="Open the conflict run for ${ref}" data-focus-key="next:${esc(row.url)}">Open conflict run</a>`;
  }
  return `<a class="prs-start" data-lead="true" href="#new" data-conflict-draft="${esc(row.url)}" aria-label="${esc(status.text)} for ${ref}" title="Start a run that resolves it" data-focus-key="next:${esc(row.url)}">${esc(status.text)}</a>`;
}

// Puts the row's conflict prompt in New conversation, on its project.
function openConflictDraft(link) {
  const row = (snapshot?.sections || []).flatMap(section => section.items || [])
    .find(item => item.url === link.dataset.conflictDraft);
  if (!row?.conflictPrompt) return;
  prefillNewConversation(row.conflictPrompt, null, null, rowProject(row) || null);
  location.hash = 'new';
}

function nextButtons(row, status) {
  const ref = esc(prRef(row));
  const conflict = conflictButton(row, status, ref);
  const run = row.orcRun?.runId
    ? `<a class="prs-start" href="#${esc(encodeURIComponent(row.orcRun.runId))}" aria-label="Open run ${esc(row.orcRun.title || row.orcRun.runId)}" data-focus-key="open-run:${esc(row.url)}">Open run</a>`
    : '';
  return conflict + run;
}

function ownRow(row, near, doNext = false) {
  const status = ownStatus(row);
  const updated = shortAge(row.updatedAt);
  const run = row.orcRun?.runId
    ? `<a class="prs-run" href="#${esc(encodeURIComponent(row.orcRun.runId))}" aria-label="Orc run: ${esc(row.orcRun.title || row.orcRun.runId)}" data-focus-key="run:${esc(row.url)}">Orc run</a>`
    : '';
  const signals = ownSignals(row, status);
  // The conflict signal names the base branch, so the tag above it does not.
  const shown = status.id === 'conflict' ? { ...status, detail: '' } : status;
  return `<li class="prs-row prs-row-own" data-status="${status.id}">${statusHtml(shown)}
    <div class="prs-row-body">${rowTitle(row)}
      ${meta([...boardFields(row, ['repo', 'author', 'size', 'ticket']), ...relations(row, near), updated ? `updated ${updated} ago` : '', run])}
      ${signals}</div>
    ${rowLinks(row, doNext ? nextButtons(row, status) : '')}</li>`;
}

const nextRow = (row, near) => ownRow(row, near, true);
// A review you owe, or a post nobody has picked up, shown as the team list shows it.
const unpickedRow = (row, near) => reviewRow(row, near, { team: true });

// One line says each fact about your PR once: a reason the server gives
// (row.actionReasons) lends its fuller wording to the signal for the same
// fact, and a reason with no signal of its own, such as a bot's review, joins
// the line after them.
function ownSignals(row, status) {
  const reasons = row.actionReasons || [];
  // GitHub's own list of who asked for changes; an empty one means nobody is named.
  const requesters = Array.isArray(row.changesRequestedBy) ? row.changesRequestedBy.map(reviewerName)
    : reasons.filter(reason => reason.kind === 'changes').map(reason => reason.label);
  const changes = row.reviewStatus === 'changes_requested';
  const review = changes
    ? signal('fail', esc(requesters.length ? `Changes requested by ${requesters.join(', ')}` : 'Changes requested'))
    : row.isDraft ? '' : reviewSignal(row);
  const conflict = reasons.find(reason => reason.kind === 'conflict')?.label || `Conflicts with ${row.baseRef || 'its base branch'}`;
  const named = new Set(changes ? requesters : []);
  const feedback = reasons.filter(reason => reason.kind === 'feedback' && (reason.bot || !named.has(reason.label)))
    .map(reason => zerohandsFeedback(reason) ? zerohandsSignal(row)
      : signal('active', esc(reason.bot ? `${reason.label} reviewed` : `Comments from ${reason.label}`), icon('reply')));
  const signals = [row.isDraft && status.id !== 'draft' ? signal('neutral', 'Draft') : '', ...boardFields(row, ['checks']), review,
    row.mergeable === 'CONFLICTING' ? signal('fail', esc(conflict), icon('conflict')) : '', ...feedback,
    reasons.some(zerohandsFeedback) ? '' : zerohandsSignal(row),
    row.isDraft ? '' : slackSignal(row)].join('');
  if (!signals) return '';
  return `<p class="prs-signals">${reasons.length ? '<span class="sr-only">Why it needs you: </span>' : ''}${signals}</p>`;
}

// Runs cancelled from Ready to open, by run id: `cancelling` while Orc
// answers, then `cancelled` with what happened to its agent. The row keeps its
// place and says so until the next poll drops the run, so the page never jumps.
const cancels = new Map();

// The Ship gate holds Open PR with every check that decides whether it is
// offered, so the row links there rather than repeating them.
function readyToOpenActions(run, cancel) {
  const id = esc(run.runId);
  const name = esc(run.title || run.runId);
  if (cancel?.state === 'cancelled') {
    return `<div class="prs-row-actions">
    <a class="settings-btn-inline prs-link-btn" href="#${esc(encodeURIComponent(run.runId))}" aria-label="Open the cancelled run ${name}" data-focus-key="cancel:${id}">Open run</a></div>`;
  }
  const busy = cancel?.state === 'cancelling';
  const gate = `#${encodeURIComponent(run.runId)}${run.gate ? `/${run.gate.split('/').map(encodeURIComponent).join('/')}` : ''}`;
  const open = busy
    ? `<button type="button" class="settings-btn-inline prs-link-btn" disabled>Open PR…</button>`
    : `<a class="settings-btn-inline prs-link-btn" href="${esc(gate)}" aria-label="Open the Ship gate for ${name}" data-focus-key="gate:${id}">Open PR…</a>`;
  const cancelButton = busy
    ? `<button type="button" class="settings-btn-inline prs-link-btn prs-cancel-run" aria-disabled="true" aria-label="Cancelling run ${name}" data-focus-key="cancel:${id}"><span class="status-spinner" aria-hidden="true"></span>Cancelling…</button>`
    : `<button type="button" class="settings-btn-inline prs-link-btn prs-cancel-run" data-cancel-run="${id}" aria-label="Cancel run ${name}" data-focus-key="cancel:${id}">Cancel run</button>`;
  return `<div class="prs-row-actions">
    ${open}
    ${cancelButton}</div>`;
}

const CANCEL_DETAIL = { closed: 'agent stopped', stopped: 'session interrupted' };

function readyToOpenStatus(cancel) {
  if (cancel?.state === 'cancelling') return { id: 'cancelling', tone: 'warn', text: 'Cancelling…', detail: 'Stopping its agent' };
  if (cancel?.state === 'cancelled') {
    return { id: 'cancelled', tone: 'neutral', text: 'Cancelled', detail: ['just now', CANCEL_DETAIL[cancel.outcome]].filter(Boolean).join(' · ') };
  }
  return { id: 'open', tone: 'ok', text: 'Ready to open', detail: 'At the Ship gate' };
}

function readyToOpenRow(run) {
  const cancel = cancels.get(run.runId);
  const updated = cancel ? '' : shortAge(run.updatedAt);
  return `<li class="prs-row prs-row-own prs-row-open"${cancel ? ` data-cancel="${cancel.state}"` : ''}>${statusHtml(readyToOpenStatus(cancel))}
    <div class="prs-row-body"><a class="prs-row-title" href="#${esc(encodeURIComponent(run.runId))}" data-focus-key="open:${esc(run.runId)}">${esc(run.title || run.runId)}</a>
      ${meta([run.project ? esc(run.project) : '', run.branch ? `<span class="prs-ref">${esc(run.branch)}</span>` : '', updated ? `updated ${updated} ago` : ''])}</div>
    ${readyToOpenActions(run, cancel)}</li>`;
}

// Focus stays on the row's own button and the page does not scroll, so a
// cancel never moves you from where you were.
function settleCancelFocus(runId) {
  if (!active || mode !== 'dashboard') return;
  const key = `cancel:${runId}`;
  const target = [...document.querySelectorAll('#pr-manager-view [data-focus-key]')].find(node => node.dataset.focusKey === key);
  target?.focus({ preventScroll: true });
}

function setCancel(runId, cancel) {
  if (cancel) cancels.set(runId, cancel);
  else cancels.delete(runId);
  renderDashboard();
  // While the dialog is open it keeps focus; only the settled row takes it.
  if (cancel?.state === 'cancelled') settleCancelFocus(runId);
}

function cancelReadyRun(runId) {
  openCancel(runId, {
    onCancelling: id => setCancel(id, { state: 'cancelling' }),
    onFailed: id => setCancel(id, null),
    onCancelled: (id, { closed, stopped } = {}) => setCancel(id, { state: 'cancelled', outcome: closed ? 'closed' : stopped ? 'stopped' : '' }),
  });
}

function reviewedStatus(row) {
  const { repliedAt, pushedAt, reRequestedAt } = row.reviewActivity || {};
  if (reRequestedAt) return { id: 'rereview', tone: 'gate', text: 'Re-review requested', detail: `${shortAge(reRequestedAt)} ago` };
  if (repliedAt) return { id: 'replied', tone: 'gate', text: 'Author replied', detail: pushedAt ? 'and pushed new commits' : `${shortAge(repliedAt)} ago` };
  if (pushedAt) return { id: 'pushed', tone: 'gate', text: 'New commits', detail: `${shortAge(pushedAt)} ago` };
  return { id: 'author', tone: 'neutral', text: 'Waiting on author' };
}

function reviewedRow(row, near) {
  if (reviewOf(row)) return yourReviewRow(row, near);
  const status = reviewedStatus(row);
  const reviewed = shortAge(row.reviewActivity?.reviewedAt);
  return `<li class="prs-row prs-row-own prs-row-reviewed">${statusHtml(status)}
    <div class="prs-row-body">${rowTitle(row)}
      ${meta([...boardFields(row, ['repo', 'author']), reviewed ? `you reviewed ${reviewed} ago` : '', ...boardFields(row, ['size', 'ticket']), ...relations(row, near), ...boardFields(row, ['checks']), zerohandsSignal(row)])}</div>
    ${rowLinks(row)}</li>`;
}

// The list a pull request was archived from, by the name its tab has now.
function archivedFrom(id) {
  const entry = (pendingLists || currentLists()).find(item => item.id === id);
  return entry ? listName(entry) : '';
}

function archivedRow({ row, entry }) {
  const ago = shortAge(entry.at);
  const from = archivedFrom(entry.from);
  const when = ago ? `archived ${ago} ago` : 'archived just now';
  const unarchive = `<button type="button" class="settings-btn-inline prs-link-btn" data-unarchive="${esc(row.url)}" aria-label="Unarchive ${esc(prRef(row))}" data-focus-key="unarchive:${esc(row.url)}">Unarchive</button>`;
  return `<li class="prs-row prs-row-own prs-row-archived">${statusHtml({ id: 'archived', tone: 'neutral', text: 'Archived', detail: 'quiet since you archived it' })}
    <div class="prs-row-body">${rowTitle(row)}
      ${meta([...boardFields(row, ['repo', 'author']), from ? `${when} from ${esc(from)}` : when])}</div>
    <div class="prs-row-links">${unarchive}${githubLink(row)}</div></li>`;
}

const EMPTY_ART = {
  clear: '<path d="M10 19h20v9a9 9 0 0 1-9 9h-2a9 9 0 0 1-9-9z"/><path d="M30 22h2.5a4 4 0 0 1 0 8H29.6"/><path d="M15.5 13c0-3 3-3 3-6M22.5 13c0-3 3-3 3-6"/>',
  watch: '<circle cx="13" cy="28" r="7.5"/><circle cx="31" cy="28" r="7.5"/><path d="M20.5 27h3M6.5 24 10 10.5h5.5l1.2 10.5M37.5 24 34 10.5h-5.5l-1.2 10.5"/>',
  search: '<circle cx="19" cy="19" r="11"/><path d="m27.5 27.5 9 9M14.5 19h9"/>',
};

function emptyHtml(text, hint = '', art = '') {
  const drawing = art
    ? `<svg class="prs-empty-art" width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EMPTY_ART[art]}</svg>`
    : '';
  return `<p class="prs-empty">${drawing}<span>${text}${hint ? `<span class="prs-empty-hint">${hint}</span>` : ''}</span></p>`;
}

function statusText() {
  if (loadError) return 'Could not load pull requests. What you see is from the last update. Try Refresh.';
  if (!snapshot || (snapshot.refreshing && !snapshot.fetchedAt)) return 'Loading pull requests…';
  if (snapshot.refreshing) return 'Refreshing…';
  if (!snapshot.fetchedAt) return 'Not loaded yet. Try Refresh.';
  return slackOn() ? updatedText(snapshot.github?.fetchedAt || snapshot.fetchedAt, 'GitHub') : updatedText(snapshot.fetchedAt);
}

// Signed in, Orc reads Slack every few minutes, so an hour means it stopped.
const SLACK_STALE_MS = 3600000;

function slackStale() {
  if (!slackOn() || !snapshot?.fetchedAt) return false;
  const ms = elapsedMs(snapshot.slack?.fetchedAt);
  return ms === null || ms > SLACK_STALE_MS;
}

function slackAgeHtml() {
  const since = sinceText(snapshot.slack?.fetchedAt);
  const text = since ? `Slack last read ${since}` : 'Slack not read yet';
  return `<span class="prs-source prs-slack-age"${slackStale() ? ' data-stale' : ''}>${SLACK_MARK_SVG}${text}</span>`;
}

function channelNames(pr) {
  if (pr?.slack?.channel) return `#${esc(pr.slack.channel)}`;
  const channels = pr ? pr.slackChannels || [pr.slackChannel].filter(Boolean) : snapshot?.slack?.channels;
  const names = channels?.length ? channels : [snapshot?.slack?.channel || 'eng-review-requests'];
  return NAME_LIST.format(names.map(name => `#${esc(name)}`));
}

function sourcesText() {
  if (!snapshot) return '';
  const days = snapshot.slack?.lookbackDays;
  const scope = snapshot.repoScope ? ` · ${esc(scopeSummaryText(snapshot.repoScope))}` : '';
  if (!slackOn()) return ` · From <span class="prs-source">${GITHUB_MARK_SVG}GitHub</span>${scope}`;
  return ` · ${slackAgeHtml()} · ${channelNames()}${days ? `, last ${plural(days, 'day')}` : ''}${scope}`;
}

function renderStatus() {
  const status = $('prs-status');
  if (!status) return;
  const text = statusText();
  if (status.textContent !== text) status.textContent = text;
  status.dataset.error = String(loadError);
  replaceHtml($('prs-sources'), sourcesText());
  $('prs-refresh')?.setAttribute('aria-disabled', String(!!snapshot?.refreshing));
}

function renderNotices() {
  const notices = [];
  for (const [name, source] of [['GitHub', snapshot?.github], ['Slack', snapshot?.slack]]) {
    if (source && source.ok === false) notices.push(`<strong>${name}:</strong> ${esc(source.error || `${name} could not be read.`)}`);
  }
  for (const notice of snapshot?.notices || []) notices.push(esc(notice));
  replaceHtml($('prs-notices'), notices.map(text => `<li>${icon('warn')}<span>${text}</span></li>`).join('') + slackStaleNotice());
}

function slackStaleNotice() {
  if (!slackStale()) return '';
  const read = snapshot.slack?.fetchedAt;
  const when = read ? new Date(read).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
  const lead = read ? `Slack hasn’t been read since ${esc(when)}, so lists from Slack are missing newer posts.`
    : 'Slack hasn’t been read yet, so lists from Slack are empty.';
  const signedOut = snapshot.slack?.signedIn === false;
  const why = signedOut ? ' Orc isn’t signed in to Slack, so Refresh only reads GitHub.' : '';
  const reading = !!snapshot.refreshing;
  return `<li class="prs-slack-stale">${icon('warn')}<span>${lead}${why}</span>
    <span class="prs-notice-actions"><button type="button" id="prs-read-slack" class="settings-btn-inline prs-notice-primary"${reading ? ' aria-disabled="true"' : ''}>${reading ? 'Reading Slack…' : 'Read Slack now'}</button>${signedOut ? '<a class="settings-btn-inline" href="#settings/integrations">Sign in to Slack</a>' : ''}</span></li>`;
}

// Check now from Settings, Integrations: one read of every review channel,
// through Claude Code while Orc is signed out of Slack.
async function readSlackNow(button) {
  if (button.getAttribute('aria-disabled') === 'true') return;
  button.setAttribute('aria-disabled', 'true');
  button.textContent = 'Reading Slack…';
  try {
    const response = await fetch('/api/integrations/slack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'check' }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Try again.');
  } catch (error) {
    if (!active || mode !== 'dashboard') return;
    showToast(`Could not read Slack. ${error.message}`);
    button.setAttribute('aria-disabled', 'false');
    button.textContent = 'Read Slack now';
    return;
  }
  announce('Reading Slack…');
  if (snapshot) snapshot.refreshing = true;
  request?.abort();
  request = null;
  refreshDashboard();
}

// Review all starts a review of each row that can have one. It leads while
// nobody has picked some of them up, and then the rows' own buttons go quiet.
function waitingGroup(id, shape, title, hint, rows, render = reviewRow, sorted = false) {
  const open = rows.filter(canReview);
  const label = reviewAllLabel(open.length);
  const led = !!label && open.some(isUnpicked);
  const all = label ? `<button type="button" class="prs-start"${led ? ' data-lead="true"' : ''} data-review-all="${esc(open.map(row => row.url).join(' '))}" aria-label="${esc(`${label}: ${title}`)}" data-focus-key="review-all:${id}">${label}</button>` : '';
  return `<section class="prs-sub" aria-label="${esc(title)}"><div class="prs-sub-head"><h4 id="${id}" tabindex="-1" data-focus-key="group:${id}">${shape ? shaped(shape, '', 'prs-sub-mark') : ''}${esc(title)} <span class="prs-count">${rows.length}</span></h4>${all}</div>
    ${hint ? `<p class="prs-hint">${hint}</p>` : ''}<ul class="prs-rows">${rowsHtml(rows, (row, near) => render(row, near, { led }), sorted)}</ul></section>`;
}

// Your reviews come first in every list that would hold them: as a group of
// their own where the list has groups, else as its first rows.
function yourReviewsGroup(listId, rows) {
  return rows.length ? waitingGroup(`prs-yours-${listId}`, '', 'Your reviews', '', rows, yourReviewRow) : '';
}

function flatRowsHtml(rows, render, sorted = false) {
  const { yours, rest } = splitReviews(rows, reviewOf);
  return `<ul class="prs-rows">${rowsHtml(yours, render, true)}${rowsHtml(rest, render, sorted)}</ul>`;
}

// Your team's posts by who has them: nobody yet, you, then a colleague. A
// stack stays together, under the group of its most urgent PR.
const TEAM_GROUPS = [['prs-group-unpicked', 'Not picked up yet'], ['prs-group-yours', 'Picked up by you'], ['prs-group-others', 'With someone else']];

function teamGroupsHtml(all) {
  const { yours, rest: rows } = splitReviews(all, reviewOf);
  const rank = row => (isUnpicked(row) ? 0 : row.slack.byYou ? 1 : 2);
  const stacks = new Map();
  for (const row of rows) if (row.group) stacks.set(row.group.id, Math.min(stacks.get(row.group.id) ?? 2, rank(row)));
  const groupOf = row => (row.group ? stacks.get(row.group.id) : rank(row));
  const render = (row, near, { led }) => reviewRow(row, near, { team: true, led });
  return yourReviewsGroup('team-reviews', yours) + TEAM_GROUPS.map(([id, title], index) => {
    const members = rows.filter(row => groupOf(row) === index);
    return members.length ? waitingGroup(id, '', title, '', members, render) : '';
  }).join('');
}

function matchesRunQuery(run) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [run.title, run.project, run.branch, run.runId].filter(Boolean).join('\n').toLowerCase();
  return terms.every(term => haystack.includes(term));
}

// Every pull request on the page once, for the menu's counts and the dialog's.
function pagePullRequests() {
  if (!snapshot) return [];
  return uniqueRows([...(snapshot.sections || []).map(section => section.items || []),
    snapshot.waiting || [], snapshot.posted || [], snapshot.stale || [], snapshot.reviewed || []]);
}

// Every pull request Orc follows, for your own lists: the ones the page has,
// each once.
const allPullRequests = pagePullRequests;

function setFilters(next, { announceCount = true } = {}) {
  filters = normalizeFilters(next);
  writeFilters(storage(), filters);
  renderDashboard();
  if (announceCount) {
    const shown = pagePullRequests().filter(keepRow).length;
    announce(`${plural(shown, 'pull request')} shown`);
  }
}

function menuItemHtml(key, option, role = 'menuitemcheckbox') {
  const count = option.count === undefined ? '' : `<small>${option.count}</small>`;
  return `<button type="button" role="${role}" aria-checked="${option.on}" data-filter-key="${key}" data-filter-value="${esc(option.value)}" data-focus-key="filter:${key}:${esc(option.value)}" tabindex="-1">
    <span class="prs-tick">${option.on ? icon('tick') : ''}</span><span class="prs-menu-text">${esc(option.label)}</span>${count}</button>`;
}

function filterMenuHtml() {
  const options = menuOptions(pagePullRequests(), filters, snapshot?.viewer?.login);
  const group = (id, label, items, role) => (items.length
    ? `<div role="group" aria-labelledby="prs-menu-${id}"><h3 class="prs-menu-label" id="prs-menu-${id}">${label}</h3>${items.map(option => menuItemHtml(id, option, role)).join('')}</div><div class="prs-menu-sep" role="separator"></div>`
    : '');
  return MENU_GROUPS.map(({ id, label }) => group(id, label, options[id])).join('')
    + group('updated', 'Last updated', options.updated, 'menuitemradio')
    + '<button type="button" role="menuitem" data-advanced-search data-focus-key="filter:advanced" tabindex="-1"><span class="prs-tick"></span><span class="prs-menu-text">Advanced search…</span></button>';
}

function chipsHtml() {
  const list = chips(filters, snapshot?.viewer?.login);
  if (!list.length) return '';
  return list.map((chip, index) => `<span class="prs-chip"><em>${esc(chip.group)}</em>${esc(chip.label)}<button type="button" class="prs-chip-x" data-chip="${index}" data-focus-key="chip:${esc(chip.group)}:${esc(chip.label)}" aria-label="Remove ${esc(chip.group)}: ${esc(chip.label)}" title="Remove">${icon('fail')}</button></span>`).join('')
    + '<button type="button" class="prs-clear-filters" data-clear-filters data-focus-key="clear-filters">Clear filters</button>';
}

function renderFilterControls() {
  const total = activeCount(filters);
  const badge = $('prs-filter-count');
  if (!badge) return;
  badge.hidden = !total;
  badge.textContent = total || '';
  $('prs-filters').setAttribute('aria-label', total ? `Filters, ${plural(total, 'filter')} applied` : 'Filters');
  const applied = $('prs-applied');
  applied.hidden = !total;
  replaceHtml(applied, chipsHtml());
  if (!$('prs-filter-menu').hidden) replaceHtml($('prs-filter-menu'), filterMenuHtml());
}

const menuItems = () => [...$('prs-filter-menu').querySelectorAll('[role^="menuitem"]')];

function openFilterMenu(focusLast = false) {
  const menu = $('prs-filter-menu');
  replaceHtml(menu, filterMenuHtml());
  menu.hidden = false;
  $('prs-filters').setAttribute('aria-expanded', 'true');
  const items = menuItems();
  (focusLast ? items.at(-1) : items[0])?.focus();
}

function closeFilterMenu({ refocus = false } = {}) {
  const menu = $('prs-filter-menu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  $('prs-filters').setAttribute('aria-expanded', 'false');
  if (refocus) $('prs-filters').focus();
}

// Ticking an option keeps the menu open, so you can pick several in a row.
function pickFilterOption(item) {
  setFilters(toggled(filters, item.dataset.filterKey, item.dataset.filterValue));
}

function removeChip(index) {
  const chip = chips(filters, snapshot?.viewer?.login)[index];
  if (!chip) return;
  const buttons = [...$('prs-applied').querySelectorAll('button')];
  setFilters(without(filters, chip.remove));
  // Focus moves to the chip that took this one's place, else Clear filters,
  // else back to Filters once nothing is left.
  const next = [...$('prs-applied').querySelectorAll('button')][Math.min(index, buttons.length - 2)];
  (activeCount(filters) && next ? next : $('prs-filters')).focus();
}

function filterMenuKeydown(event) {
  const items = menuItems();
  const at = items.indexOf(document.activeElement);
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step) items[(at + step + items.length) % items.length].focus();
  else if (event.key === 'Home') items[0].focus();
  else if (event.key === 'End') items.at(-1).focus();
  else if (event.key === 'Escape') closeFilterMenu({ refocus: true });
  else if (event.key === 'Tab') closeFilterMenu();
  else return;
  if (event.key !== 'Tab') event.preventDefault();
  event.stopPropagation();
}

// Advanced search: a dialog on the page's body, made once. It starts from what
// is applied, counts the matches as you type, and applies only on Search.
const ADVANCED_TEXT = ADVANCED_FIELDS.map(field => field.id);
let advancedDialog = null;

function advancedDraft() {
  const form = advancedDialog.querySelector('form');
  const advanced = {};
  for (const id of [...ADVANCED_TEXT, 'from', 'to']) advanced[id] = form.elements[id].value;
  return normalizeFilters({ ...filters, advanced });
}

function countAdvanced() {
  const draft = advancedDraft();
  const context = filterContext();
  const matches = pagePullRequests().filter(row => matchesQuery(row) && matchesFilters(row, draft, context)).length;
  advancedDialog.querySelector('[data-advanced-count]').textContent = `${plural(matches, 'pull request')} ${matches === 1 ? 'matches' : 'match'}`;
}

function datalistHtml(id, values) {
  return `<datalist id="${id}">${[...new Set(values)].sort().map(value => `<option value="${esc(value)}"></option>`).join('')}</datalist>`;
}

function advancedFormHtml() {
  const rows = pagePullRequests();
  const lists = {
    repo: datalistHtml('prs-advanced-repos', rows.map(row => row.repo).filter(Boolean)),
    author: datalistHtml('prs-advanced-authors', rows.map(row => row.author).filter(Boolean)),
  };
  const field = ({ id, label, placeholder }) => `<label class="prs-advanced-field"><span>${label}</span>
      <input type="text" name="${id}" value="${esc(filters.advanced[id])}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false"${lists[id] ? ` list="prs-advanced-${id === 'repo' ? 'repos' : 'authors'}"` : ''}></label>`;
  return `<form class="prs-advanced" novalidate>
    <p class="prs-advanced-lead">Fill in any of these. A pull request must match every one you fill in.</p>
    ${ADVANCED_FIELDS.map(field).join('')}
    <div class="prs-advanced-field" role="group" aria-labelledby="prs-advanced-dates"><span id="prs-advanced-dates">Last updated</span>
      <span class="prs-advanced-range"><input type="date" name="from" value="${esc(filters.advanced.from)}" aria-label="Updated on or after">to<input type="date" name="to" value="${esc(filters.advanced.to)}" aria-label="Updated on or before"></span></div>
    ${lists.repo}${lists.author}<button type="submit" hidden></button>
  </form>
  <div slot="footer" class="prs-advanced-foot"><span class="prs-advanced-count" data-advanced-count role="status"></span>
    <orc-button variant="secondary" data-advanced-clear>Clear</orc-button><orc-button variant="primary" data-advanced-apply>Search</orc-button></div>`;
}

function applyAdvanced() {
  const draft = advancedDraft();
  advancedDialog.close();
  setFilters(draft);
}

function openAdvancedSearch() {
  closeFilterMenu();
  if (!advancedDialog) {
    advancedDialog = document.createElement('orc-dialog');
    advancedDialog.id = 'prs-advanced-dialog';
    advancedDialog.className = 'prs-advanced-dialog';
    advancedDialog.setAttribute('heading', 'Advanced search');
    document.body.append(advancedDialog);
    advancedDialog.addEventListener('input', countAdvanced);
    advancedDialog.addEventListener('submit', event => {
      event.preventDefault();
      applyAdvanced();
    });
    advancedDialog.addEventListener('click', event => {
      if (event.target.closest('[data-advanced-apply]')) applyAdvanced();
      else if (event.target.closest('[data-advanced-clear]')) {
        const form = advancedDialog.querySelector('form');
        for (const id of [...ADVANCED_TEXT, 'from', 'to']) form.elements[id].value = '';
        countAdvanced();
        form.elements[ADVANCED_TEXT[0]].focus();
      }
    });
    // It opened from the menu, which is gone, so focus goes back to Filters.
    advancedDialog.addEventListener('close', () => {
      if (active && (!document.activeElement || document.activeElement === document.body)) $('prs-filters')?.focus();
    });
  }
  advancedDialog.innerHTML = advancedFormHtml();
  countAdvanced();
  advancedDialog.show();
  requestAnimationFrame(() => advancedDialog.querySelector('input')?.focus());
}

const filterContext = () => ({ viewer: snapshot?.viewer?.login || '' });
const filtering = () => activeCount(filters) > 0;
const keepRow = row => matchesQuery(row) && matchesFilters(row, filters, filterContext());
const keepRun = run => matchesRunQuery(run) && matchesRunFilters(run, filters);

// Every list's rows, kept by `keep` (a pull request) and `keepRuns` (a run
// waiting to open its PR), then narrowed by each list's own filters. The page
// draws one pass with the search and your filters, and counts another with
// the search alone to say what the filters hide. A list of your own draws
// from every pull request Orc follows.
function collectLists(keepIn, keepRuns, { team, splitActions, usesTeamList, entries }) {
  const context = filterContext();
  const archived = currentArchive();
  const keep = row => !archivedEntry(row, archived) && keepIn(row);
  const own = new Map(entries.map(entry => [entry.id, listFilters(entry)]));
  const narrow = (id, base = keep) => {
    const rule = own.get(id);
    return rule && activeCount(rule) ? row => base(row) && matchesFilters(row, rule, context) : base;
  };
  const narrowRuns = id => {
    const rule = own.get(id);
    return rule && activeCount(rule) ? run => keepRuns(run) && matchesRunFilters(run, rule, context) : keepRuns;
  };
  const sections = (snapshot.sections || []).map(section => ({ ...section, items: section.items || [] }));
  // Do next's own filters pick what it takes. What they leave stays in the
  // list it would be in without Do next: your other pull requests, or
  // Waiting on authors.
  const doNext = entries.some(entry => entry.id === 'now');
  const nowRule = own.get('now');
  const forNow = row => !nowRule || !activeCount(nowRule) || matchesFilters(row, nowRule, context);
  const top = id => ((splitActions && sections.find(section => section.id === id))?.items || []).filter(row => keep(row) && forNow(row));

  // Do next leads with what one click finishes: your PRs that can merge now,
  // then your reviews that wait on you. Then what blocks you most: your PRs
  // that need a fix or an answer, runs ready to open, reviews an author came
  // back on, reviews you owe, approved PRs whose checks still run, then
  // reviews of yours gone quiet.
  const mergeable = row => ownStatus(row).id === 'ready';
  const chasing = row => splitActions && ownStatus(row).id === 'chase' && forNow(row);
  const others = sections.flatMap(section => {
    if (!splitActions || !TOP_SECTIONS.includes(section.id)) return [section];
    const left = section.items.filter(row => !forNow(row));
    return left.length ? [{ ...section, items: left }] : [];
  });
  const backFromNow = row => reviewedStatus(row).tone === 'gate' && doNext && forNow(row);
  const reviewed = (snapshot.reviewed || []).filter(narrow('reviewed'));
  // Reviews you owe: those GitHub asked of you and posts you picked up in
  // Slack, until you review them, oldest first. Do next takes them from the
  // lists that would otherwise hold them.
  const reviewedByYou = new Set((snapshot.reviewed || []).map(row => row.url));
  const owes = row => !row.isDraft && !isMine(row) && !reviewedByYou.has(row.url)
    && (row.reviewRequestedFromYou || (!!row.slack?.byYou && row.slack.state === 'picked-up'));
  const owed = doNext ? uniqueRows([snapshot.waiting || [], snapshot.posted || []])
    .filter(row => keep(row) && forNow(row) && owes(row))
    .sort((a, b) => String(a.waitingSince || '').localeCompare(String(b.waitingSince || ''))) : [];
  // One with a review of yours also keeps its place in its own list, where you started it.
  const inNow = new Set(owed.filter(row => !reviewOf(row)).map(row => row.url));
  const yours = doNext ? splitReviews(pagePullRequests().filter(row => waitsOnYou(reviewOf(row)) && keep(row) && forNow(row)), reviewOf).yours : [];
  const inYours = new Set(yours.map(row => row.url));
  const isOwed = new Set(owed.map(row => row.url));
  // A team post waits on a reviewer only once it is out of draft.
  const teamRows = team ? (snapshot.posted || []).filter(narrow('team-reviews', row => tagged(row, team) && !row.isDraft
    && !inNow.has(row.url) && keep(row))) : [];
  // A row shows once: a team post stays in the team list, marked when it is
  // also requested from you.
  const inTeam = new Set(usesTeamList ? teamRows.map(row => row.url) : []);
  const waiting = (snapshot.waiting || []).filter(narrow('waiting', row => !inTeam.has(row.url) && !inNow.has(row.url) && keep(row)));
  const keepOwn = narrow('own');
  const lists = {
    ready: top('ready').filter(mergeable),
    yours,
    action: top('needs-action'),
    opening: (snapshot.readyToOpen || []).filter(narrowRuns('now')),
    rereview: (snapshot.reviewed || []).filter(row => keep(row) && backFromNow(row) && !inYours.has(row.url)),
    owed: owed.filter(row => !inYours.has(row.url)),
    approved: top('ready').filter(row => !mergeable(row)),
    chase: others.flatMap(section => section.items.filter(row => keep(row) && chasing(row))),
    // Last in Do next: others' review posts for your team or All that nobody
    // has picked up in Slack yet.
    unpicked: doNext ? (snapshot.posted || []).filter(row => keep(row) && forNow(row) && !isMine(row) && !row.isDraft
      && !isOwed.has(row.url) && !inYours.has(row.url) && row.slack?.state === 'waiting' && (tagged(row, 'All') || (!!team && tagged(row, team)))) : [],
    quiet: reviewed.filter(row => !backFromNow(row)),
    stale: (snapshot.stale || []).filter(narrow('stale')),
    team: teamRows,
    requested: waiting.filter(row => row.reviewRequestedFromYou),
    open: waiting.filter(row => !row.reviewRequestedFromYou && tagged(row, 'All')),
    rest: others.map(section => ({ ...section, items: section.items.filter(row => keepOwn(row) && !chasing(row)) }))
      .filter(section => section.items.length),
    custom: {},
    // For each list that follows a Slack tag or channel, how many drafts it
    // has: what its Show drafts toggle on the page adds or takes away.
    drafts: {},
  };
  const everything = allPullRequests();
  for (const entry of entries) {
    if (isDefault(entry.id)) continue;
    // A list that picks Slack tags or channels lists review requests:
    // others' open pull requests, as the team list does, never your own, and
    // drafts only while its Show drafts is on. One that picks you as author
    // lists your own pull requests from those channels instead.
    if (!listsReviewRequests(listFilters(entry), context.viewer)) {
      lists.custom[entry.id] = sortRows(everything.filter(narrow(entry.id)), entry.sort);
      continue;
    }
    const matching = everything.filter(row => !isMine(row)).filter(narrow(entry.id));
    lists.drafts[entry.id] = matching.filter(row => row.isDraft).length;
    lists.custom[entry.id] = sortRows(entry.drafts === true ? matching : matching.filter(row => !row.isDraft), entry.sort);
  }
  lists.counts = {
    now: lists.ready.length + lists.yours.length + lists.action.length + lists.opening.length + lists.rereview.length + lists.owed.length + lists.approved.length + lists.chase.length + lists.unpicked.length,
    stale: lists.stale.length,
    'team-reviews': lists.team.length,
    waiting: lists.requested.length + lists.open.length,
    reviewed: lists.quiet.length,
    own: lists.rest.reduce((sum, section) => sum + section.items.length, 0),
  };
  for (const [id, rows] of Object.entries(lists.custom)) lists.counts[id] = rows.length;
  return lists;
}

// Below a list your filters cut short, how much they hide. A list they empty
// says so in place of its usual empty note.
function hiddenNote(count, label) {
  return count ? `<p class="prs-hidden-note">${count} more in ${label} ${count === 1 ? 'is' : 'are'} hidden by your filters.</p>` : '';
}

function filteredEmpty(count, label) {
  return emptyHtml(`Nothing in ${label} matches your filters.`, ` ${count} ${count === 1 ? 'is' : 'are'} hidden by them.`, 'search');
}

// A list's line under the tabs: what you wrote, else the line Orc gives it.
// Left empty, no line shows.
function descriptionHtml(entry, orcLine = '') {
  if (typeof entry?.description !== 'string') return orcLine ? `<p class="prs-hint prs-list-description">${orcLine}</p>` : '';
  return entry.description ? `<p class="prs-hint prs-list-description">${esc(entry.description)}</p>` : '';
}

// A list of your own shows any pull request in the way its kind is shown elsewhere.
function isMine(row) {
  const me = (snapshot?.viewer?.login || '').toLowerCase();
  return !!me && String(row.author || '').toLowerCase() === me;
}

function anyRow(row, near, { led = false } = {}) {
  if (isMine(row)) return ownRow(row, near);
  return row.waitingSince ? reviewRow(row, near, { led }) : reviewedRow(row, near);
}

// When a pull request was asked about: its first Slack post, else when it opened.
const postedAt = row => row.slack?.postedAt || row.createdAt || row.updatedAt || '';

// A list of your own in its order: recently updated first, or by the age of
// its post. Stacked PRs posted at the same moment take the stack's order:
// its top first when the newest post leads, its base first when the oldest does.
function sortRows(rows, sort) {
  const by = sort ? postedAt : row => row.updatedAt || '';
  const sign = sort === 'oldest' ? 1 : -1;
  const position = row => row.group?.position ?? 0;
  return [...rows].sort((a, b) => sign * (String(by(a)).localeCompare(String(by(b))) || position(a) - position(b)));
}

// The team a pull request's author is in: typed in Settings, else read from
// the tag they post their own pull requests under in Slack.
function authorTeam(row) {
  return snapshot?.team?.members?.[String(row.author || '').toLowerCase()]?.team || '';
}

// A list of your own split into groups, each in the list's order. Group by
// team follows the typed teams' order, then the rest by name, and those Orc
// cannot place come last.
function customGroups(entry, rows) {
  if (entry.group === 'pickup') {
    return [{ key: 'needs', title: 'Needs picking up', rows: rows.filter(isUnpicked) },
      { key: 'picked', title: 'Picked up', rows: rows.filter(row => !isUnpicked(row)) }];
  }
  const order = snapshot?.team?.order || [];
  const groups = order.map((name, index) => ({ key: `team-${index}`, title: name, rows: rows.filter(row => sameTag(authorTeam(row), name)) }));
  groups.push({ key: 'no-team', title: 'No team yet', hint: 'Set their team in Settings, Board settings, Slack.',
    rows: rows.filter(row => !order.some(name => sameTag(authorTeam(row), name))) });
  return groups;
}

// Someone else's pull request in a grouped list shows its Slack state, as the team list does.
function groupedRow(row, near, { led }) {
  return isMine(row) || !row.waitingSince ? anyRow(row, near) : reviewRow(row, near, { team: true, led });
}

// Under a list that follows a Slack tag or channel, a quiet line that
// shows or hides its drafts in place, the way the filters' note reads. It
// stays away while there are no drafts to show and none are shown.
function draftsNoteHtml(entry, count) {
  if (count === undefined || (!count && entry.drafts !== true)) return '';
  const on = entry.drafts === true;
  const said = on ? `Showing ${plural(count, 'draft')}.` : `${plural(count, 'draft')} hidden.`;
  return `<p class="prs-hidden-note prs-drafts-note">${said}<button type="button" class="prs-clear-filters" data-drafts-toggle="${esc(entry.id)}" aria-pressed="${on}" data-focus-key="drafts:${esc(entry.id)}">${on ? 'Hide drafts' : 'Show drafts'}</button></p>`;
}

// Show or Hide drafts under a Slack tag list: saved at once, the list redrawn.
function toggleDrafts(id) {
  const now = pendingLists || currentLists();
  const entry = now.find(item => item.id === id);
  if (!entry) return;
  const drafts = entry.drafts !== true;
  saveLists(arrangeList(now, id, { ...entry, drafts }), `${drafts ? 'Showing' : 'Hiding'} drafts in ${entry.name || id}.`);
}

function customListHtml(entry, rows) {
  const sorted = !!entry.sort;
  if (!entry.group) return flatRowsHtml(rows, anyRow, sorted);
  const { yours, rest } = splitReviews(rows, reviewOf);
  return yourReviewsGroup(entry.id, yours) + customGroups(entry, rest).filter(group => group.rows.length)
    .map(group => waitingGroup(`prs-${entry.id}-${group.key}`, '', group.title, group.hint ? esc(group.hint) : '', group.rows, groupedRow, sorted)).join('');
}

function renderDashboard() {
  if (!active || mode !== 'dashboard' || shellKind !== 'dashboard') return;
  renderStatus();
  if (!snapshot) return;
  renderNotices();
  renderFilterControls();
  const entries = pendingLists || currentLists();
  syncListShell([...entries, { id: ARCHIVED_TAB }]);
  const onTab = document.activeElement?.parentElement === $('prs-tabs') && document.activeElement.matches('.prs-tab');
  const loading = snapshot.refreshing && !snapshot.fetchedAt;
  const searching = !!query.trim();
  const narrowed = filtering();
  const team = selectedTeam();
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const usesList = id => byId.has(id) && (!DEFAULT_LISTS[id]?.slack || slackOn());
  const tab = id => $(`prs-${id}-title`);
  const count = (id, title, total) => {
    const { shape, icon: mark, tone } = listLook(byId.get(id));
    // An empty list's mark goes quiet.
    tab(id).dataset.tone = total ? tone : 'neutral';
    tab(id).innerHTML = `${shaped(shape, icon(mark), 'prs-section-mark')}${title} <span class="prs-count">${total}</span>`;
  };

  // A configured prManager.sections without the default ids gives Do next
  // none of your own PRs, so they all stay in your own list.
  const splitActions = !snapshot.customSections && usesList('now');
  if ($('prs-team-pick')) replaceHtml($('prs-team-pick'), teamPickHtml(team));
  const options = { team, splitActions, usesTeamList: usesList('team-reviews'), entries };
  const lists = collectLists(keepRow, keepRun, options);
  const searched = narrowed ? collectLists(matchesQuery, matchesRunQuery, options).counts : lists.counts;
  const hidden = id => searched[id] - lists.counts[id];
  const orcLabels = {
    'team-reviews': team ? `${esc(team)} reviews` : DEFAULT_LISTS['team-reviews'].label,
    own: splitActions ? 'Your other pull requests' : DEFAULT_LISTS.own.label,
  };
  const labels = Object.fromEntries(entries.map(entry => [entry.id, entry.name ? esc(entry.name) : orcLabels[entry.id] || esc(listName(entry))]));
  // What a list shows with no rows: what your filters hide, else what your
  // search found nothing for, else its own quiet note.
  const empty = (id, searchText, quiet) => (hidden(id) ? filteredEmpty(hidden(id), labels[id])
    : searching ? emptyHtml(searchText, '', 'search') : quiet);
  // A line you wrote shows even over an empty list; Orc's own lines only over rows.
  const fill = (id, html, emptied, orcLine = '', foot = '') => {
    if (!byId.has(id)) return;
    const entry = byId.get(id);
    const line = descriptionHtml(entry, orcLine);
    const yours = typeof entry.description === 'string' ? line : '';
    replaceHtml($(`prs-${id}`), (lists.counts[id] ? line + html + hiddenNote(hidden(id), labels[id]) : yours + emptied) + foot);
  };
  for (const entry of entries) count(entry.id, labels[entry.id], lists.counts[entry.id]);

  fill('now', `<ul class="prs-rows">${rowsHtml(lists.ready, nextRow)}${rowsHtml(lists.yours, yourReviewRow, true)}${rowsHtml(lists.action, nextRow)}${lists.opening.map(readyToOpenRow).join('')}${rowsHtml(lists.rereview, reviewedRow)}${rowsHtml(lists.owed, unpickedRow)}${rowsHtml(lists.approved, nextRow)}${rowsHtml(lists.chase, nextRow)}${rowsHtml(lists.unpicked, unpickedRow)}</ul>`,
    loading ? '' : empty('now', 'Nothing that needs you matches your search.',
      emptyHtml('Nothing needs you right now.', ' No merges, conflicts, new feedback, runs to open, re-reviews, reviews you owe, quiet reviews to chase or review posts to pick up.', 'clear')));

  const days = snapshot.slack?.lookbackDays;
  const checked = ` Checked ${channelNames()}${days ? ` for the last ${plural(days, 'day')}` : ''}`;
  const slack = slackOn();
  fill('stale', flatRowsHtml(lists.stale, staleRow),
    loading ? '' : empty('stale', 'No stale Slack posts match your search.',
      emptyHtml('No stale review posts.', `${checked}: every post from 4+ days ago has a 👀 or ✅.`, 'clear')),
    `Posted in ${channelNames()} 4+ days ago with no 👀 or ✅ yet, oldest first. Every team, yours included.`);

  fill('team-reviews', teamGroupsHtml(lists.team),
    loading ? '' : !team ? emptyHtml('Pick your team to list its review requests here.', '', 'watch')
      : empty('team-reviews', `No ${esc(team)} review requests match your search.`, emptyHtml(`No open ${esc(team)} review requests.`, `${checked}.`, 'watch')),
    `Posted in ${channelNames()}. Oldest first in each group.`);

  const { yours, rest: unreviewed } = splitReviews([...lists.requested, ...lists.open], reviewOf);
  const requested = unreviewed.filter(row => row.reviewRequestedFromYou);
  const open = unreviewed.filter(row => !row.reviewRequestedFromYou);
  fill('waiting', yourReviewsGroup('waiting', yours) + (requested.length ? waitingGroup('prs-group-requested', 'bubble', 'Requested from you', '', requested) : '')
      + (open.length ? waitingGroup('prs-group-queue', 'ticket', 'Open to all', `Tagged All in ${channelNames()} and not picked up yet, oldest first.`, open) : ''),
    loading ? '' : empty('waiting', 'No waiting pull requests match your search.',
      emptyHtml('Nothing waiting for a reviewer.', slack ? `${checked} and your GitHub review requests.` : ' Checked your GitHub review requests.', 'watch')));

  fill('reviewed', flatRowsHtml(lists.quiet, reviewedRow),
    empty('reviewed', 'No reviewed pull requests match your search.', emptyHtml('No reviews waiting on authors.', '', 'clear')));

  fill('own', lists.rest.map(section => `<section class="prs-sub" aria-label="${esc(section.title)}"><h4${section.id ? ` id="prs-own-${esc(section.id)}" tabindex="-1" data-focus-key="group:own-${esc(section.id)}"` : ''}>${esc(section.title)} <span class="prs-count">${section.items.length}</span></h4>
        <ul class="prs-rows">${rowsHtml(section.items, ownRow)}</ul></section>`).join(''),
    empty('own', `None of your ${splitActions ? 'other ' : ''}pull requests match your search.`, emptyHtml('No open pull requests here.', '', 'clear')));

  for (const [id, rows] of Object.entries(lists.custom)) {
    fill(id, customListHtml(byId.get(id), rows),
      loading ? '' : empty(id, `Nothing in ${labels[id]} matches your search.`,
        emptyHtml('Nothing matches this list right now.', ' Right-click its tab to edit its filters.', 'clear')),
      '', loading ? '' : draftsNoteHtml(byId.get(id), lists.drafts[id]));
  }

  // Your other pull requests and Waiting on authors leave the page when
  // empty, unless a search or a filter emptied them.
  const available = entries.map(entry => entry.id).filter(usesList);
  const quietWhenEmpty = ['own', 'reviewed'];
  const ownFilters = id => activeCount(listFilters(byId.get(id))) > 0;
  const visible = available.filter(id => searching || narrowed || ownFilters(id) || !quietWhenEmpty.includes(id) || lists.counts[id] !== 0);
  if (!visible.length && available.length) visible.push(available[0]);
  for (const entry of entries) tab(entry.id).hidden = !visible.includes(entry.id);

  // Archived sits last, and only while something is archived.
  const archived = archivedRows(allPullRequests(), currentArchive());
  const shownArchived = archived.filter(item => keepRow(item.row));
  tab(ARCHIVED_TAB).dataset.tone = 'neutral';
  tab(ARCHIVED_TAB).innerHTML = `${icon('archive')}Archived <span class="prs-count">${shownArchived.length}</span>`;
  tab(ARCHIVED_TAB).hidden = !archived.length;
  // Only what your filters hide: a search that finds nothing says so itself.
  const archivedHidden = archived.filter(item => matchesQuery(item.row)).length - shownArchived.length;
  replaceHtml($(`prs-${ARCHIVED_TAB}`), shownArchived.length
    ? `<ul class="prs-rows">${shownArchived.map(archivedRow).join('')}</ul>${hiddenNote(archivedHidden, 'Archived')}
      <p class="prs-hidden-note">A new comment, review, push or Slack post sends a pull request back to its list.</p>`
    : !archived.length ? '' : searching ? emptyHtml('Nothing archived matches your search.', '', 'search') : filteredEmpty(archivedHidden, 'Archived'));
  $('prs-no-lists').textContent = entries.length
    ? 'Your lists need Slack. Connect Slack, or add a list from Settings, New list.'
    : 'You have no lists. Add one from Settings, New list.';
  $('prs-no-lists').hidden = !!visible.length;
  $('prs-panels').hidden = !visible.length && !archived.length;
  renderTicked();
  showTab(onTab);
}

function renderTicked() {
  const rows = tickedRows();
  // Only what ticks can start stays ticked: a merged PR or a new draft drops out.
  if (rows.length !== ticked.size) {
    ticked.clear();
    for (const row of rows) ticked.add(row.url);
  }
  $('prs-panels').toggleAttribute('data-ticking', !!rows.length);
  // Emptied before it hides, so focus inside it moves to the page's heading.
  replaceHtml($('prs-ticked'), rows.length ? `<span role="status">${rows.length} ticked</span><button type="button" class="prs-clear-filters" data-clear-ticks data-focus-key="clear-ticks">Clear</button>
    <button type="button" class="prs-primary" data-review-ticked data-focus-key="review-ticked">${rows.length > REVIEW_BATCH_MAX ? reviewAllLabel(rows.length) : `Review ${rows.length}`}</button>` : '');
  $('prs-ticked').hidden = !rows.length;
}

function clearTicks() {
  ticked.clear();
  renderDashboard();
}

function schedule() {
  clearTimeout(timer);
  if (!active || mode !== 'dashboard' || document.hidden) return;
  timer = setTimeout(refreshDashboard, pollMs());
}

function pollMs() {
  const states = new Set(Object.values(snapshot?.reviewRuns || {}).map(run => run.state));
  if (snapshot?.refreshing || states.has('queued') || states.has('starting')) return REFRESHING_POLL_MS;
  return states.has('reviewing') ? REVIEWING_POLL_MS : IDLE_POLL_MS;
}

function mountDashboardShell() {
  const view = $('pr-manager-view');
  const keepHeadingFocus = !document.activeElement || document.activeElement === document.body || view.contains(document.activeElement);
  delete view.dataset.onboarding;
  view.innerHTML = dashboardShell();
  shellKind = 'dashboard';
  $('prs-search').value = query;
  if (keepHeadingFocus) $('pr-manager-title')?.focus();
}

async function refreshDashboard() {
  if (!active || mode !== 'dashboard' || document.hidden || request) return;
  clearTimeout(timer);
  const controller = new AbortController();
  request = controller;
  const deadline = setTimeout(() => controller.abort(), 15000);
  const epoch = listsEpoch;
  const archiveAt = archiveEpoch;
  try {
    const response = await fetch('/api/prs', { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Pull requests request failed');
    const data = await response.json();
    if (request === controller) {
      if ((epoch !== listsEpoch || savingLists) && snapshot) data.boardLists = snapshot.boardLists;
      if ((archiveAt !== archiveEpoch || savingArchive) && snapshot) data.archived = snapshot.archived;
      snapshot = data;
      settleReviewPresses();
      loadError = false;
      renderPluginSettingsCard();
      if (data.onboardingComplete === false || openOnboardingNext) {
        request = null;
        openOnboarding();
        return;
      }
      if (shellKind !== 'dashboard') mountDashboardShell();
      renderDashboard();
    }
  } catch {
    if (request === controller) {
      loadError = true;
      if (shellKind !== 'dashboard') mountDashboardShell();
      renderStatus();
    }
  } finally {
    clearTimeout(deadline);
    if (request === controller) {
      request = null;
      schedule();
    }
  }
}

async function startRefresh() {
  const button = $('prs-refresh');
  if (!button || button.getAttribute('aria-disabled') === 'true') return;
  button.setAttribute('aria-disabled', 'true');
  $('prs-status').textContent = 'Refreshing…';
  try {
    const response = await fetch('/api/prs/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Try again.');
  } catch (error) {
    if (!active || mode !== 'dashboard') return;
    $('prs-status').textContent = `Could not start a refresh. ${error.message}`;
    $('prs-status').dataset.error = 'true';
    button.setAttribute('aria-disabled', 'false');
    return;
  }
  if (snapshot) snapshot.refreshing = true;
  request?.abort();
  request = null;
  refreshDashboard();
}

function showDashboard() {
  const view = $('pr-manager-view');
  delete view.dataset.onboarding;
  closeSetup();
  detail = null;
  mode = 'dashboard';
  if (openOnboardingNext && snapshot) return openOnboarding();
  if (snapshot && snapshot.onboardingComplete !== false) {
    if (shellKind !== 'dashboard') mountDashboardShell();
    renderDashboard();
  } else if (shellKind !== 'loading') {
    view.innerHTML = loadingShell();
    shellKind = 'loading';
  }
  refreshDashboard();
}

function closeSetup() {
  disposeSetup?.();
  disposeSetup = null;
}

function openOnboarding() {
  if (!snapshot) {
    openOnboardingNext = true;
    refreshDashboard();
    return;
  }
  openOnboardingNext = false;
  clearTimeout(timer);
  request?.abort();
  request = null;
  closeSetup();
  releaseFrames();
  mode = shellKind = 'onboarding';
  const view = $('pr-manager-view');
  view.dataset.onboarding = 'true';
  disposeSetup = mountBoardSetup(view, snapshot, {
    crest: shaped('blob', icon('pr'), 'prs-crest'),
    preview: previewRow,
    rows: allPullRequests,
    // What the list would hold with your search and Filters set aside.
    count: (entries, id) => collectLists(() => true, () => true, {
      team: selectedTeam(), splitActions: !snapshot.customSections && entries.some(entry => entry.id === 'now'),
      usesTeamList: entries.some(entry => entry.id === 'team-reviews'), entries,
    }).counts[id] || 0,
    saved(data) {
      closeSetup();
      snapshot = data;
      loadError = false;
      renderPluginSettingsCard();
      mode = 'dashboard';
      mountDashboardShell();
      renderDashboard();
      $('pr-manager-title')?.focus();
      announce('Pull request settings saved.');
      schedule();
    },
    cancel() {
      showDashboard();
      $('prs-settings')?.focus();
    },
  });
}

function themeCss() {
  const probe = document.createElement('span');
  $('pr-manager-view').append(probe);
  const tokens = FRAME_TOKENS.map(token => {
    probe.style.color = `var(${token})`;
    return `${token}: ${getComputedStyle(probe).color};`;
  }).join(' ');
  probe.remove();
  const root = getComputedStyle(document.documentElement);
  const sans = getComputedStyle(document.body).fontFamily;
  const mono = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  return `:root { color-scheme: ${root.colorScheme || 'light dark'}; ${tokens} --mono: ${mono}; }
html, body { margin: 0; background: var(--panel); overflow: hidden; }
body { padding: 0; color: var(--text); font: 14px/1.6 ${sans}; overflow-wrap: anywhere; }
body > :first-child { margin-top: 0; } body > :last-child { margin-bottom: 0; }
a { color: var(--accent-text); }
h1, h2, h3, h4, h5, h6 { color: var(--heading); line-height: 1.3; margin: 1.3em 0 .5em; }
h1 { font-size: 20px; } h2 { font-size: 17px; } h3 { font-size: 15px; } h4, h5, h6 { font-size: 14px; }
h1, h2 { padding-bottom: 6px; border-bottom: 1px solid var(--border); }
p, ul, ol, dl, blockquote, pre, table, details { margin: 0 0 12px; }
img, video { max-width: 100%; height: auto; border-radius: 6px; }
code, kbd, samp { font-family: var(--mono); font-size: 12.5px; background: var(--code); border-radius: 4px; padding: 1px 4px; }
pre { font-family: var(--mono); font-size: 12.5px; line-height: 1.6; background: var(--code); border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; overflow: auto; }
pre code { background: none; padding: 0; border-radius: 0; }
table { border-collapse: collapse; display: block; max-width: 100%; overflow-x: auto; }
th, td { border: 1px solid var(--border); padding: 4px 8px; text-align: left; vertical-align: top; }
th { background: var(--bg); color: var(--heading); }
blockquote { margin-left: 0; padding-left: 12px; border-left: 3px solid var(--border); color: var(--muted-strong); }
hr { border: 0; border-top: 1px solid var(--border); }
summary { cursor: var(--orc-cursor-pointer, pointer); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
ul.contains-task-list { list-style: none; padding-left: 4px; }`;
}

function frameDoc(bodyHtml, css = '') {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${DESCRIPTION_CSP}"><base target="_blank"><style>${themeCss()}${css}</style></head><body>${bodyHtml}</body></html>`;
}

// Same-origin without scripts lets this parent measure the document; a
// sandboxed frame cannot report its own height.
function fitFrame(frame) {
  const doc = frame.contentDocument;
  if (!doc?.body) return;
  const fit = () => { frame.style.height = `${doc.documentElement.scrollHeight}px`; };
  fit();
  frames.get(frame)?.observer?.disconnect();
  const observer = new ResizeObserver(fit);
  observer.observe(doc.body);
  frames.set(frame, { ...frames.get(frame), observer });
  doc.addEventListener('load', fit, true);
}

function mountFrame(host, title, render) {
  const frame = document.createElement('iframe');
  frame.className = 'prs-description';
  frame.title = title;
  frame.setAttribute('sandbox', DESCRIPTION_SANDBOX);
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.addEventListener('load', () => fitFrame(frame));
  frames.set(frame, { render });
  frame.srcdoc = render();
  host.replaceChildren(frame);
}

function releaseFrames() {
  for (const { observer } of frames.values()) observer?.disconnect();
  frames.clear();
}

function mountDescription(host, bodyHtml) {
  if (!String(bodyHtml || '').trim()) {
    host.innerHTML = emptyHtml('No description.');
    return;
  }
  mountFrame(host, 'Pull request description', () => frameDoc(bodyHtml));
}

const TIMELINE_CSS = `
html, body { background: var(--bg); }
.tl { list-style: none; margin: 0; padding: 0; position: relative; }
.tl::before { content: ""; position: absolute; top: 4px; bottom: 4px; left: 15px; width: 2px; background: var(--border); }
.tl-item { position: relative; margin: 0; padding: 0 0 18px 46px; }
.tl-item:last-child { padding-bottom: 0; }
.tl-avatar { position: absolute; left: 0; top: 0; width: 32px; height: 32px; border-radius: 50%; background: var(--chip); }
.tl-avatar, .mini { display: inline-grid; place-items: center; object-fit: cover; color: var(--muted-strong); font-size: 12px; font-weight: 600; text-transform: uppercase; }
.mini { width: 20px; height: 20px; border-radius: 50%; background: var(--chip); font-size: 11px; flex-shrink: 0; }
.badge { position: absolute; left: 3px; top: 0; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--chip); color: var(--muted-strong); box-shadow: 0 0 0 3px var(--bg); }
[data-tone="ok"] > .badge { background: var(--green); color: var(--panel); }
[data-tone="fail"] > .badge { background: var(--red); color: var(--panel); }
[data-tone="merged"] > .badge { background: var(--purple); color: var(--panel); }
.badge svg { display: block; }
.tl-line { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; min-height: 22px; margin: 0; font-size: 13px; line-height: 1.45; color: var(--muted-strong); }
.who { color: var(--heading); font-weight: 600; }
a.when { color: var(--muted-strong); text-decoration: none; white-space: nowrap; }
a.when:hover { color: var(--accent-text); text-decoration: underline; }
.pill { display: inline-block; font-size: 11px; font-weight: 600; line-height: 1.5; border-radius: 999px; padding: 0 7px; border: 1px solid var(--border); color: var(--muted-strong); white-space: nowrap; }
.pill[data-tone="ok"] { color: var(--green-text); border-color: color-mix(in srgb, var(--green) 45%, transparent); }
.pill[data-tone="warn"] { color: var(--yellow-text); border-color: color-mix(in srgb, var(--yellow) 45%, transparent); }
.box { border: 1px solid var(--border); border-radius: 8px; background: var(--panel); overflow: hidden; }
.tl-event > .box, .tl-event > .thread { margin-top: 8px; }
.detail { color: var(--heading); font-weight: 500; }
.box-head { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; margin: 0; padding: 7px 12px; font-size: 13px; color: var(--muted-strong); background: var(--bg); border-bottom: 1px solid var(--border); }
.box-body { padding: 10px 12px; }
.box-body > :first-child { margin-top: 0; }
.box-body > :last-child, .thread-comment > :last-child { margin-bottom: 0; }
.no-body { margin: 0; color: var(--muted-strong); font-style: italic; }
.minimized > summary { color: var(--muted-strong); font-size: 13px; }
.minimized[open] > summary { margin-bottom: 8px; }
.thread { border: 1px solid var(--border); border-radius: 8px; overflow: hidden; margin: 0; }
.thread > summary { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 7px 12px; background: var(--bg); font-size: 12.5px; list-style: none; }
.thread > summary::-webkit-details-marker { display: none; }
.thread > summary::before { content: ""; width: 6px; height: 6px; border: solid var(--muted-strong); border-width: 0 1.5px 1.5px 0; transform: rotate(-45deg); margin: 0 2px 0 -1px; transition: transform .12s; }
.thread[open] > summary::before { transform: rotate(45deg); }
.thread[open] > summary { border-bottom: 1px solid var(--border); }
.path { font-family: var(--mono); font-size: 12px; color: var(--heading); }
.line-no, .count { color: var(--muted-strong); }
.count { margin-left: auto; }
.hunk { margin: 0; padding: 6px 0; border: 0; border-radius: 0; border-bottom: 1px solid var(--border); font-size: 12px; line-height: 1.5; }
.hunk code { display: inline-block; min-width: 100%; }
.hunk span { display: block; padding: 0 12px; white-space: pre; }
.hunk .add { background: color-mix(in srgb, var(--green) 16%, transparent); }
.hunk .del { background: color-mix(in srgb, var(--red) 16%, transparent); }
.thread-comments { list-style: none; margin: 0; padding: 0; }
.thread-comment { padding: 10px 12px; }
.thread-comment + .thread-comment { border-top: 1px solid color-mix(in srgb, var(--border) 60%, transparent); }
.thread-comment > .tl-line { margin-bottom: 6px; }
.thread-foot { margin: 0; padding: 7px 12px; font-size: 12.5px; color: var(--muted-strong); border-top: 1px solid var(--border); background: var(--bg); }
.commits { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 3px; font-size: 13px; }
.commits li { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.commits .headline { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text); }
.commits a { font-family: var(--mono); font-size: 12px; color: var(--muted-strong); text-decoration: none; }
.commits a:hover { color: var(--accent-text); text-decoration: underline; }
.tl-gap { padding-top: 2px; }
.tl-gap a { display: inline-block; font-size: 13px; font-weight: 600; padding: 4px 12px; border: 1px dashed var(--border); border-radius: 999px; background: var(--panel); text-decoration: none; }
.tl-gap a:hover { border-color: var(--accent); }
@media (max-width: 520px) {
  .tl::before { left: 11px; }
  .tl-item { padding-left: 34px; }
  .tl-avatar { width: 24px; height: 24px; }
  .badge { left: 1px; }
}`;

function safeUrl(url) {
  return /^https:\/\//i.test(String(url || '')) ? String(url) : '';
}

function safeWebUrl(url) {
  const value = String(url || '').trim();
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? value : '';
  } catch {
    return '';
  }
}

function avatar(actor, size) {
  const login = actor?.login || 'ghost';
  const cls = size === 'large' ? 'tl-avatar' : 'mini';
  const src = safeUrl(actor?.avatarUrl);
  return src ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy">` : `<span class="${cls}" aria-hidden="true">${esc(login[0])}</span>`;
}

function who(actor) {
  const login = actor?.login || 'ghost';
  return `<strong class="who">${esc(login)}</strong>${actor?.bot ? ' <span class="pill">bot</span>' : ''}`;
}

function when(iso, url) {
  const age = shortAge(iso);
  if (!age) return '';
  const time = `<time datetime="${esc(iso)}" title="${esc(new Date(iso).toLocaleString())}">${age} ago</time>`;
  const href = safeUrl(url);
  return href ? `<a class="when" href="${esc(href)}">${time}</a>` : `<span class="when">${time}</span>`;
}

function commentBody(item) {
  const body = String(item.bodyHtml || '').trim() ? item.bodyHtml : '<p class="no-body">No description provided.</p>';
  if (!item.minimized) return body;
  const reason = item.minimized === 'hidden' ? 'hidden' : `marked as ${esc(item.minimized)}`;
  return `<details class="minimized"><summary>This comment was ${reason}.</summary>${body}</details>`;
}

function hunkHtml(hunk) {
  const lines = String(hunk || '').split('\n').filter(line => line.length);
  if (!lines.length) return '';
  const rows = lines.map(line => {
    const kind = line[0] === '+' ? ' class="add"' : line[0] === '-' ? ' class="del"' : '';
    return `<span${kind}>${esc(line)}</span>`;
  }).join('');
  return `<pre class="hunk"><code>${rows}</code></pre>`;
}

function threadHtml(thread) {
  const comments = thread.comments || [];
  const labels = [
    Number.isFinite(thread.line) ? `<span class="line-no">line ${thread.line}</span>` : '',
    thread.outdated ? '<span class="pill" data-tone="warn">Outdated</span>' : '',
    thread.resolved ? '<span class="pill" data-tone="ok">Resolved</span>' : '',
  ].join('');
  const items = comments.map(comment => `<li class="thread-comment">
      <p class="tl-line">${avatar(comment.author)}${who(comment.author)}${when(comment.createdAt, comment.url)}</p>${commentBody(comment)}</li>`).join('');
  const resolvedBy = thread.resolved && thread.resolvedBy
    ? `<p class="thread-foot"><strong class="who">${esc(thread.resolvedBy)}</strong> marked this conversation as resolved.</p>` : '';
  return `<details class="thread"${thread.resolved ? '' : ' open'}>
    <summary><span class="path">${esc(thread.path || 'File')}</span>${labels}<span class="count">${plural(comments.length, 'comment')}</span></summary>
    ${hunkHtml(thread.diffHunk)}<ol class="thread-comments">${items}</ol>${resolvedBy}</details>`;
}

function timelineEntry(tone, mark, line, rest = '') {
  return `<li class="tl-item tl-event" data-tone="${tone}"><span class="badge">${icon(mark)}</span><p class="tl-line">${line}</p>${rest}</li>`;
}

function commitsHtml(item) {
  const commits = item.commits || [];
  const authors = [...new Set(commits.map(commit => commit.author).filter(Boolean))];
  const lead = authors.length ? `<strong class="who">${esc(nameList(authors))}</strong><span>added ${plural(commits.length, 'commit')}</span>` : `<span>${plural(commits.length, 'commit')}</span>`;
  const rows = commits.map(commit => {
    const href = safeUrl(commit.url);
    const sha = esc(commit.shortOid || String(commit.oid || '').slice(0, 7));
    return `<li><span class="headline">${esc(commit.headline || '')}</span>${href ? `<a href="${esc(href)}">${sha}</a>` : `<code>${sha}</code>`}</li>`;
  }).join('');
  return timelineEntry('neutral', 'commit', `${lead}${when(item.createdAt)}`, `<ul class="commits">${rows}</ul>`);
}

function eventHtml(item) {
  const [tone, mark, verb] = TIMELINE_EVENTS[item.event] || ['neutral', 'neutral', 'updated this pull request'];
  const requested = item.event === 'review-requested';
  const detail = requested && item.detail ? reviewerName(item.detail) : item.detail;
  const text = detail ? `${verb} <span class="detail">${esc(detail)}</span>` : requested ? 'requested a review' : verb;
  return timelineEntry(tone, mark, `${avatar(item.actor)}${who(item.actor)}<span>${text}</span>${when(item.createdAt)}`);
}

function reviewHtml(item) {
  const [tone, mark, verb] = TIMELINE_REVIEWS[item.state] || ['neutral', 'reply', 'reviewed'];
  const body = String(item.bodyHtml || '').trim() ? `<div class="box"><div class="box-body">${item.bodyHtml}</div></div>` : '';
  return timelineEntry(tone, mark, `${avatar(item.author)}${who(item.author)}<span>${verb}</span>${when(item.createdAt, item.url)}`,
    body + (item.threads || []).map(threadHtml).join(''));
}

function timelineItemHtml(item, pr) {
  if (item.kind === 'comment') {
    return `<li class="tl-item">${avatar(item.author, 'large')}<article class="box">
      <p class="box-head">${who(item.author)}<span>commented</span>${when(item.createdAt, item.url)}</p>
      <div class="box-body">${commentBody(item)}</div></article></li>`;
  }
  if (item.kind === 'review') return reviewHtml(item);
  if (item.kind === 'thread') {
    const first = item.comments?.[0];
    return timelineEntry('neutral', 'reply', `${avatar(first?.author)}${who(first?.author)}<span>commented on a file</span>${when(item.createdAt, first?.url)}`, threadHtml(item));
  }
  if (item.kind === 'commits') return commitsHtml(item);
  if (item.kind === 'event') return eventHtml(item);
  if (item.kind === 'gap' && item.count > 0) {
    return `<li class="tl-item tl-gap"><a href="${esc(pr.url)}">${plural(item.count, 'more item')} on GitHub</a></li>`;
  }
  return '';
}

function conversationDoc(pr) {
  const items = pr.conversation.map(item => timelineItemHtml(item, pr)).join('');
  return frameDoc(`<ol class="tl">${items}</ol>`, TIMELINE_CSS);
}

function mountConversation(host, pr) {
  if (!Array.isArray(pr.conversation) || !pr.conversation.length) {
    host.innerHTML = emptyHtml('No comments or activity yet.');
    return;
  }
  mountFrame(host, 'Pull request conversation', () => conversationDoc(pr));
}

// Like review_status in pr_manager.py: a comment after an approval or a
// change request does not replace it, and the author's own replies are not reviews.
function latestReviews(pr) {
  const author = String(pr.author || '').toLowerCase();
  const latest = new Map();
  for (const review of [...(pr.reviews || [])].sort((a, b) => String(a.submittedAt).localeCompare(String(b.submittedAt)))) {
    if (!review.author || review.author.toLowerCase() === author) continue;
    if (DECISIVE_REVIEWS.has(review.state) || !DECISIVE_REVIEWS.has(latest.get(review.author)?.state)) latest.set(review.author, review);
  }
  return latest;
}

function reviewersHtml(pr) {
  const latest = latestReviews(pr);
  const rows = [...latest.values()].map(review => {
    const [text, tone] = REVIEW_STATES[review.state] || [String(review.state || 'Reviewed'), 'neutral'];
    const age = shortAge(review.submittedAt);
    return `<li><span class="prs-person">${esc(review.author)}</span> ${pill(esc(text), tone)}${age ? `<span class="prs-when">${age} ago</span>` : ''}</li>`;
  });
  for (const login of pr.requestedReviewers || []) {
    if (!latest.has(login)) rows.push(`<li><span class="prs-person">${esc(reviewerName(login))}</span> ${pill('Requested', 'warn')}</li>`);
  }
  return rows.length ? `<ul class="prs-list">${rows.join('')}</ul>` : emptyHtml('No reviewers yet.');
}

function checkRows(pr) {
  return (pr.checks || []).map(check => {
    const state = String(check.state || '').toUpperCase();
    const [text, tone] = CHECK_STATES[state] || [state ? state[0] + state.slice(1).toLowerCase().replace(/_/g, ' ') : 'Unknown', 'neutral'];
    return { ...check, text, tone };
  }).sort((a, b) => CHECK_ORDER[a.tone] - CHECK_ORDER[b.tone]);
}

function checkItem(check) {
  const href = safeWebUrl(check.url);
  const name = href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(check.name)}</a>` : `<span>${esc(check.name)}</span>`;
  return `<li>${pill(esc(check.text), check.tone)} ${name}</li>`;
}

function checksHtml(pr) {
  const checks = checkRows(pr);
  if (!checks.length) return emptyHtml('No checks reported.');
  const passed = checks.filter(check => check.tone === 'ok');
  const rest = checks.filter(check => check.tone !== 'ok');
  if (passed.length <= PASSED_CHECKS_SHOWN || !rest.length) return `<ul class="prs-list">${checks.map(checkItem).join('')}</ul>`;
  return `<ul class="prs-list">${rest.map(checkItem).join('')}</ul>
    <orc-accordion class="prs-more" label="Show ${plural(passed.length, 'passed check')}"><ul class="prs-list">${passed.map(checkItem).join('')}</ul></orc-accordion>`;
}

function checksSummary(pr) {
  const checks = checkRows(pr);
  if (!checks.length) return ['neutral', 'No checks reported'];
  const count = tone => checks.filter(check => check.tone === tone).length;
  const failed = count('fail');
  const running = count('active');
  const passed = count('ok');
  const parts = [failed && `${failed} failing`, count('warn') && `${count('warn')} need action`, running && `${running} running`, passed && `${passed} passed`].filter(Boolean);
  const tone = failed ? 'fail' : count('warn') ? 'warn' : running ? 'active' : passed ? 'ok' : 'neutral';
  if (pr.checkStatus === 'failure' && !failed) return ['fail', ['GitHub reports a failure', ...parts].join(', ')];
  if (tone === 'ok' && passed === checks.length) return ['ok', passed === 1 ? 'Passed' : `All ${passed} passed`];
  return [tone, parts.join(', ') || plural(checks.length, 'check')];
}

function reviewsSummary(pr) {
  const latest = [...latestReviews(pr).values()];
  const by = state => latest.filter(review => review.state === state).map(review => review.author);
  const changes = by('CHANGES_REQUESTED');
  const approved = by('APPROVED');
  const pending = (pr.requestedReviewers || []).filter(login => !latest.some(review => review.author === login)).map(reviewerName);
  if (changes.length) return ['fail', `Changes requested by ${nameList(changes)}`];
  if (approved.length) return ['ok', `Approved by ${nameList(approved)}`];
  if (pending.length) return ['neutral', `Waiting on ${nameList(pending)}`];
  if (by('COMMENTED').length) return ['neutral', `Comments from ${nameList(by('COMMENTED'))}`];
  return ['neutral', 'No reviewers yet'];
}

function mergeSummary(pr) {
  if (pr.state === 'MERGED') return ['merged', 'Merged', 'merged'];
  if (pr.state === 'CLOSED') return ['fail', 'Closed without merging'];
  if (pr.isDraft) return ['neutral', 'Draft, not ready to merge'];
  if (pr.mergeable === 'CONFLICTING') return ['fail', `Conflicts with ${pr.baseRef || 'the base branch'}`, 'conflict'];
  if (pr.mergeable === 'MERGEABLE') return ['ok', `No conflicts with ${pr.baseRef || 'the base branch'}`];
  return ['neutral', 'Not checked by GitHub yet'];
}

function slackSummary(slack) {
  if (!slack) return ['neutral', 'Not posted', ''];
  const posted = shortAge(slack.postedAt);
  const [tone, text, mark] = SLACK_STATES[slack.state] || ['neutral', 'Posted', ''];
  const stateText = slack.state === 'waiting' ? notPickedUp(posted) : text;
  return [slack.state === 'waiting' && elapsedMs(slack.postedAt) >= DAY_MS ? 'warn' : tone, stateText, mark];
}

function headline(pr) {
  if (pr.state === 'MERGED') return { tone: 'merged', text: 'Merged', mark: 'merged' };
  if (pr.state === 'CLOSED') return { tone: 'fail', text: 'Closed without merging' };
  if (isOwn(pr.author, pr.viewer?.login)) return ownStatus(pr);
  if (pr.reviewRequestedFromYou) return { tone: 'gate', text: 'Your review is requested', detail: pr.waitingSince ? `waiting ${shortAge(pr.waitingSince)}` : '' };
  if (pr.waitingSince) {
    const waited = shortAge(pr.waitingSince);
    return { tone: elapsedMs(pr.waitingSince) >= DAY_MS ? 'warn' : 'neutral', text: 'Waiting for a reviewer', detail: waited ? `for ${waited}` : '' };
  }
  return null;
}

function overviewHtml(pr) {
  const [slackTone, stateText, stateMark] = slackSummary(pr.slack);
  const [slackText, slackMark] = slackFaces(pr.slack, stateText, stateMark);
  const cells = [
    ['Checks', ...checksSummary(pr)],
    ['Reviews', ...reviewsSummary(pr)],
    ['Merge', ...mergeSummary(pr)],
    ...(pr.slackShown === false ? [] : [['Slack', slackTone, slackText, slackMark]]),
  ].map(([label, tone, text, mark]) => {
    const glyph = typeof mark === 'string' && ICON_PATHS[mark] ? icon(mark) : mark || icon(tone);
    return `<div class="prs-overview-item" data-tone="${tone}"><dt>${label}</dt><dd>${glyph}<span>${esc(text)}</span></dd></div>`;
  }).join('');
  const head = headline(pr);
  const lead = head ? `<p class="prs-headline" data-tone="${head.tone}">${icon(head.mark || head.tone)}<strong>${esc(head.text)}</strong>${head.detail ? `<span>${esc(head.detail)}</span>` : ''}</p>` : '';
  return `<section class="prs-overview" aria-labelledby="prs-overview-title"><h3 id="prs-overview-title" class="sr-only">Status</h3>${lead}<dl>${cells}</dl></section>`;
}

function slackHtml(slack) {
  if (!slack) return emptyHtml('Not posted in Slack.');
  const posted = shortAge(slack.postedAt);
  const reactions = (slack.reactions || []).map(reaction => `${esc(reaction.name)} ×${esc(String(reaction.count))}`).join(', ');
  const [tone, text, mark] = SLACK_STATES[slack.state] || ['neutral', 'Posted', ''];
  return `<dl class="prs-facts">
      <dt>Tag</dt><dd>${esc(slack.tag || 'None')}</dd>
      ${slack.channel ? `<dt>Channel</dt><dd>#${esc(slack.channel)}</dd>` : ''}
      <dt>Posted by</dt><dd>${esc(slack.postedBy || 'Unknown')}${posted ? `, ${posted} ago` : ''}</dd>
      <dt>Reactions</dt><dd>${reactions || 'None'}</dd>
      <dt>State</dt><dd>${signal(tone, esc(slackBy(slack) ? `${text} ${slackBy(slack)}` : text), emoji(mark))}</dd></dl>
    ${slack.permalink ? `<p><a class="prs-external" href="${esc(slack.permalink)}" target="_blank" rel="noopener noreferrer">Open in Slack</a></p>` : ''}`;
}

function detailMetaHtml(pr) {
  const opened = shortAge(pr.createdAt);
  const facts = [
    pr.author ? `by <span class="prs-person">${esc(pr.author)}</span>` : '',
    pr.headRef ? `<code>${esc(pr.headRef)}</code> → <code>${esc(pr.baseRef || '')}</code>` : '',
    diffStat(pr),
    Number.isFinite(pr.changedFiles) ? plural(pr.changedFiles, 'file') : '',
    Number.isFinite(pr.commits) ? plural(pr.commits, 'commit') : '',
    opened ? `opened ${opened} ago` : '',
  ].filter(Boolean).join(' · ');
  return `<p class="prs-detail-facts">${facts}</p>`;
}

function detailRefHtml(pr) {
  const state = pr.isDraft && pr.state === 'OPEN' ? pill('Draft', 'neutral') : pill(...(STATE_LABELS[pr.state] || ['Open', 'ok']));
  const labels = (pr.labels || []).map(label => `<span class="prs-label">${esc(label.name)}</span>`).join('');
  return `<span class="prs-ref">${esc(prRef(pr))}</span>${state}${ticketChip(pr.ticket)}${zerohandsSignal(pr)}${labels}`;
}

const MERGE_LABELS = { MERGE: 'Merge', SQUASH: 'Squash and merge', REBASE: 'Rebase and merge' };

// Only your own pull requests get a merge button: someone else's merges on GitHub.
function mergeHtml(pr) {
  if (pr.state !== 'OPEN' || !pr.merge || !isOwn(pr.author, pr.viewer?.login)) return '';
  const { available, reason, method } = pr.merge;
  return `<button type="button" id="prs-merge" class="settings-btn-inline prs-link-btn" aria-describedby="prs-merge-note"${available ? '' : ' disabled'}>${esc(MERGE_LABELS[method] || 'Merge')}</button>
      <p id="prs-merge-note" class="prs-review-note" role="status">${available ? '' : esc(reason || '')}</p>`;
}

// A PR that conflicts with its base leads with the one thing to do about it,
// when Orc has a project to start the run in. Once that run is going the same
// button opens it, so a second click never starts a second run.
function conflictHtml(pr, review) {
  if (pr.state !== 'OPEN' || pr.mergeable !== 'CONFLICTING' || !review.available) return '';
  if (pr.conflictRun) return `<a id="prs-conflict" class="prs-primary" href="#${esc(encodeURIComponent(pr.conflictRun))}">Open conflict run</a>`;
  return `<button type="button" id="prs-conflict" class="prs-primary" aria-describedby="prs-conflict-note">Resolve the conflict</button>`;
}

function renderDetail() {
  const pr = detail;
  releaseFrames();
  $('pr-manager-title').textContent = pr.title || prRef(pr);
  $('prs-detail-ref').innerHTML = detailRefHtml(pr);
  $('prs-detail-meta').innerHTML = detailMetaHtml(pr);
  const review = pr.review || { available: false, reason: 'Review locally is not available for this pull request.' };
  const run = pr.orcRun?.runId
    ? `<a class="settings-btn-inline prs-link-btn" href="#${esc(encodeURIComponent(pr.orcRun.runId))}">Open Orc run</a>` : '';
  const conflict = conflictHtml(pr, review);
  // Only one button on the page takes the filled style.
  const reviewClass = conflict ? 'settings-btn-inline prs-link-btn' : 'prs-primary';
  $('prs-detail-body').innerHTML = `<div class="prs-actions">${conflict}
      ${review.available
    ? `<a id="prs-review" class="${reviewClass}" href="${esc(reviewHash(pr))}" data-review-url="${esc(pr.url)}">Review in Orc</a>`
    : '<button type="button" id="prs-review" class="prs-primary" aria-describedby="prs-review-note" disabled>Review in Orc</button>'}
      <a class="settings-btn-inline prs-link-btn" href="${esc(pr.url)}" target="_blank" rel="noopener noreferrer">Open on GitHub</a>${run}
      ${conflict && !pr.conflictRun ? '<p id="prs-conflict-note" class="prs-review-note" role="status"></p>' : ''}
      <p id="prs-review-note" class="prs-review-note" role="status">${review.available ? '' : esc(review.reason || '')}</p>
      ${mergeHtml(pr)}</div>
    ${overviewHtml(pr)}
    <div class="prs-detail-grid">
      <div class="prs-main">
        <section class="prs-panel prs-panel-description" aria-labelledby="prs-description-title"><h3 id="prs-description-title">Description</h3><div id="prs-description"></div></section>
        <section class="prs-conversation" aria-labelledby="prs-conversation-title"><h3 id="prs-conversation-title">Conversation</h3><div id="prs-conversation"></div></section>
      </div>
      <div class="prs-aside">
        <section class="prs-panel" aria-labelledby="prs-reviewers-title"><h3 id="prs-reviewers-title">Reviewers</h3>${reviewersHtml(pr)}</section>
        <section class="prs-panel" aria-labelledby="prs-checks-title"><h3 id="prs-checks-title">Checks</h3>${checksHtml(pr)}</section>
        ${pr.slackShown === false ? '' : `<section class="prs-panel" aria-labelledby="prs-slack-title"><h3 id="prs-slack-title">Slack post</h3>${slackHtml(pr.slack)}</section>`}
      </div></div>`;
  mountDescription($('prs-description'), pr.bodyHtml);
  mountConversation($('prs-conversation'), pr);
}

function renderDetailError(message, retry) {
  $('prs-detail-meta').innerHTML = '';
  $('prs-detail-body').innerHTML = `<p class="prs-error" role="alert">${esc(message)}</p>${retry ? '<button type="button" id="prs-retry" class="settings-btn-inline">Retry</button>' : ''}`;
}

function parseDetailPath(segments) {
  const [owner, repo, number, ...extra] = segments.map(part => {
    try { return decodeURIComponent(part); } catch { return ''; }
  });
  const review = extra.length === 1 && extra[0] === 'review';
  if (!owner || !repo || !/^\d+$/.test(number || '') || (extra.length && !review)) return null;
  return { owner, repo, number, review, url: `https://github.com/${owner}/${repo}/pull/${number}` };
}

async function loadDetail() {
  const target = parseDetailPath(detailPath.split('/').slice(1));
  if (!target) return renderDetailError('Pull request not found.', false);
  $('prs-detail-body').innerHTML = '<p class="prs-note" role="status">Loading pull request…</p>';
  const controller = new AbortController();
  request = controller;
  try {
    const response = await fetch(`/api/prs/pr?url=${encodeURIComponent(target.url)}`, { signal: controller.signal, cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (request !== controller) return;
    if (response.status === 404) return renderDetailError('Pull request not found.', false);
    if (!response.ok) return renderDetailError(data.error || 'Could not load the pull request.', true);
    detail = { url: target.url, repo: `${target.owner}/${target.repo}`, number: Number(target.number), ...data };
    renderDetail();
  } catch {
    if (request === controller) renderDetailError('Could not reach Orc to load the pull request.', true);
  } finally {
    if (request === controller) request = null;
  }
}

function showDetail(path) {
  mode = 'detail';
  shellKind = 'detail';
  closeSetup();
  detailPath = path;
  detail = null;
  releaseFrames();
  const view = $('pr-manager-view');
  delete view.dataset.onboarding;
  const target = parseDetailPath(path.split('/').slice(1));
  const ref = target ? `${target.owner}/${target.repo}#${target.number}` : 'Pull request';
  view.innerHTML = `<div class="prs-wrap prs-detail"><a class="prs-back" href="#prs"><span aria-hidden="true">←</span> Pull requests</a>
    <header class="prs-detail-head"><p id="prs-detail-ref" class="prs-detail-ref"><span class="prs-ref">${esc(ref)}</span></p><h2 id="pr-manager-title" tabindex="-1">${esc(ref)}</h2><div id="prs-detail-meta"></div></header>
    <div id="prs-detail-body"></div></div>`;
  loadDetail();
}

// ---- Review in Orc: one dialog over the page you are on ----
// Pick the model, tick what else to do, and Start review does it all: your
// eyes on the Slack post, you as a reviewer on GitHub, then the review. A
// task only runs when you press Start review, so nothing reaches Slack or
// GitHub before you ask. The same dialog starts several reviews at once.
const REVIEW_TASKS = ['eyes', 'reviewer'];
const TASK_TEXT = {
  eyes: { endpoint: '/api/prs/eyes', working: 'Adding your 👀 in Slack…', done: 'Your 👀 are on the post.' },
  reviewer: { endpoint: '/api/prs/reviewer', working: 'Asking GitHub…', done: 'You are a reviewer on GitHub.' },
};
const STARTING_TEXT = 'Preparing a review checkout…';

// What Start review sets going, in the order it happens: the apps are what
// you need soonest, so they come before the review and the QA steps.
const startOrder = apps => `<ol class="prs-step-order" aria-label="What starts, in order">${
  [apps > 1 ? `${apps} apps running` : 'App running', 'Code review', 'QA steps'].map((label, index) => `<li><span><i aria-hidden="true">${index + 1}</i>${label}</span></li>`).join('')}</ol>`;

// The pull requests this one links to, or that link to it, that Start review
// can bring up beside it. Ticked by default when they can start.
const linkedPulls = pr => pr?.linked?.items || [];
const startableLinked = pr => linkedPulls(pr).filter(pull => pull.start?.available);
const tickedLinked = () => startableLinked(reviewSetup?.pr).filter(pull => reviewSetup.picked.has(pull.url));

function linkedWhy(pull) {
  if (!pull.start?.available) {
    const add = pull.start?.addProject ? ` <a href="#settings/projects/projects">Add it</a>` : '';
    return `${esc(pull.start?.reason || "Orc can't start it.")}${add}`;
  }
  return pull.via === 'linking' ? 'Links to this pull request' : 'Linked in the description';
}

// One pull request in the dialog's list: its box, what it is, and a few words
// beside it. `fixed` is the one the dialog is about, and `off` one that can't start.
function pickRowHtml(pull, { fixed = false, off = false, why }) {
  const ref = `${pull.repo}#${pull.number}`;
  const checked = fixed || (!off && reviewSetup.picked.has(pull.url));
  const label = fixed ? `${ref}, this pull request` : off ? `${ref} can't start` : `Start ${ref}`;
  const id = esc(`prs-pick-${ref}`);
  const title = fixed || off ? `<span class="prs-linked-title">${esc(pull.title || '')}</span>` : `<label class="prs-linked-title" for="${id}">${esc(pull.title || '')}</label>`;
  return `<li${off ? ' data-off' : ''}><input type="checkbox" id="${id}" class="prs-linked-tick"${checked ? ' checked' : ''}${fixed || off ? ' disabled' : ` data-pick-url="${esc(pull.url)}"`} aria-label="${esc(label)}">
    <span class="prs-linked-what"><a class="prs-ref" href="${esc(prHash(pull))}">${esc(ref)}</a>${title}</span><span class="prs-linked-why">${why}</span></li>`;
}

function linkedListHtml(pr) {
  const pulls = linkedPulls(pr);
  if (!pulls.length) {
    return pr.linked?.error ? `<p class="prs-review-note" data-error="true">Orc could not read the linked pull requests: ${esc(pr.linked.error)}</p>` : '';
  }
  return `<ul class="prs-linked" aria-label="Pull requests that start together">${pickRowHtml(pr, { fixed: true, why: 'This pull request' })}${
    pulls.map(pull => pickRowHtml(pull, { off: !pull.start?.available, why: linkedWhy(pull) })).join('')}</ul>`;
}

const reviewTask = (label, { done = false, post = '' } = {}) => ({ ticked: true, state: done ? 'done' : 'open', error: '', label, post });
const REVIEWER_LABEL = 'Assign yourself as a reviewer on GitHub';

// The tasks this pull request has a use for: no Slack post (or Slack off)
// leaves out the eyes, and your own PR leaves out the reviewer. One already
// done says so in place of its box.
function reviewTasks(pr) {
  const viewer = String(pr.viewer?.login || '').toLowerCase();
  const asked = !!viewer && (pr.requestedReviewers || []).some(login => login.toLowerCase() === viewer);
  const tasks = {};
  if (pr.slack && pr.slackShown !== false) tasks.eyes = reviewTask(`Put your 👀 on the post in ${channelNames(pr)}`, { done: pr.slack.byYou, post: pr.slack.permalink });
  if (!isOwn(pr.author, viewer)) tasks.reviewer = reviewTask(REVIEWER_LABEL, { done: asked });
  return tasks;
}

// The same tasks for several, each there while a picked one still needs it.
function batchTasks(rows, before = {}) {
  const tasks = {};
  if (slackOn() && rows.some(row => row.slack && !row.slack.byYou)) tasks.eyes = before.eyes || reviewTask(rows.length > 1 ? 'Put your 👀 on their posts in Slack' : 'Put your 👀 on the post in Slack');
  if (rows.some(row => !row.reviewRequestedFromYou)) tasks.reviewer = before.reviewer || reviewTask(REVIEWER_LABEL);
  return tasks;
}

function taskHtml(id) {
  const task = reviewSetup.tasks[id];
  const logo = `<span class="prs-review-logo${id === 'reviewer' ? ' is-github' : ''}">${id === 'eyes' ? SLACK_MARK_SVG : GITHUB_MARK_SVG}</span>`;
  const post = task.post ? `<a class="prs-review-post" href="${esc(task.post)}" target="_blank" rel="noopener noreferrer">Open the post</a>` : '';
  const note = task.error || (task.state === 'working' ? TASK_TEXT[id].working : '');
  const noteHtml = `<span class="prs-review-note" role="status" data-error="${task.error ? 'true' : 'false'}">${esc(note)}</span>`;
  if (task.state === 'done') {
    return `<li class="prs-review-task" data-task="${id}" data-state="done"><span class="prs-review-done">${icon('ok')}</span>${logo}<span class="prs-review-label">${esc(TASK_TEXT[id].done)}</span>${post}</li>`;
  }
  return `<li class="prs-review-task" data-task="${id}" data-state="${task.state}"><label class="prs-review-check"><input type="checkbox" data-review-task="${id}"${task.ticked ? ' checked' : ''}>${logo}<span class="prs-review-label">${task.label}</span></label>${post}${noteHtml}</li>`;
}

// The card both dialogs share: the model, the tasks, the pull requests, and
// the one button that starts it all. `can` is false when there is nothing to start.
function reviewCardHtml({ can, model, list, foot, start, status }) {
  const { tasks, starting, error } = reviewSetup;
  const ids = REVIEW_TASKS.filter(id => tasks[id]);
  const busy = starting || ids.some(id => tasks[id].state === 'working');
  const inert = busy ? ' inert' : '';
  const label = busy ? '<span class="plan-start-ring" aria-hidden="true"></span>Starting…' : start;
  return `<div class="prs-review-card"${busy ? ' data-busy' : ''}>
      ${model ? `<div class="prs-review-model"${inert}><orc-model-picker id="prs-review-model" floating></orc-model-picker><orc-effort-slider id="prs-review-effort"></orc-effort-slider></div>` : ''}
      ${ids.length ? `<ul class="prs-review-tasks" aria-label="Also do"${inert}>${ids.map(taskHtml).join('')}</ul>` : ''}
      ${list ? `<div${inert}>${list}</div>` : ''}
      <div class="prs-review-foot">${foot}
        <button type="button" id="prs-review-start" class="prs-primary"${can ? '' : ' disabled'}${busy ? ' aria-disabled="true"' : ''} aria-describedby="prs-review-status">${label}</button></div>
      <p id="prs-review-status" class="prs-review-note" role="status" data-error="${error ? 'true' : 'false'}"${starting ? ' data-working' : ''}>${esc(error || status)}</p>
    </div>`;
}

const reviewFacts = pr => `<span class="prs-ref">${esc(prRef(pr))}</span> · ${[esc(pr.author || 'unknown'), diffStat(pr)].filter(Boolean).join(' · ')}`;

function reviewBodyHtml() {
  const { pr, starting } = reviewSetup;
  const { available, reason = '' } = pr.review || { available: false, reason: 'Review locally is not available for this pull request.' };
  return `<p class="prs-review-facts">${reviewFacts(pr)}</p>
    ${reviewCardHtml({
      can: available, model: available, list: available ? linkedListHtml(pr) : '',
      foot: available ? startOrder(1 + tickedLinked().length) : '', start: 'Start review',
      status: starting ? STARTING_TEXT : available ? '' : reason,
    })}
    <p class="prs-review-links"><a href="${esc(prHash(pr))}" data-review-close>Read the pull request</a> · <a href="${esc(pr.url)}" target="_blank" rel="noopener noreferrer">Open on GitHub</a></p>`;
}

const pickedRows = setup => setup.rows.filter(row => setup.picked.has(row.url));

function batchBodyHtml() {
  const { rows } = reviewSetup;
  const count = pickedRows(reviewSetup).length;
  return `<p class="prs-review-facts">${rows.length > 1 ? 'One model reviews them all. They start in turn while you stay on the list.' : reviewFacts(rows[0])}</p>
    ${reviewCardHtml({
      can: count > 0, model: true,
      list: rows.length > 1 ? `<ul class="prs-linked" aria-label="Pull requests to review">${rows.map(row => pickRowHtml(row, { why: esc(row.author || '') })).join('')}</ul>` : '',
      foot: `<p class="prs-review-note prs-review-app">No app starts until you press Start in ${count > 1 ? "a review's" : 'its'} QA window.</p>`,
      start: count > 1 ? `Start ${count} reviews` : 'Start review',
      status: count ? '' : 'Tick at least one pull request.',
    })}`;
}

function paintReviewModel() {
  const picker = $('prs-review-model');
  if (!picker || !reviewSetup) return;
  const state = reviewSetup.selection.snapshot();
  picker.selection = state;
  $('prs-review-effort').selection = state;
  $('prs-review-effort').hidden = !state.takesEffort;
}

// Draws the dialog again, keeping focus on the control that had it.
function renderReviewDialog() {
  const dialog = reviewSetup?.dialog;
  if (!dialog) return;
  const focused = document.activeElement;
  const key = focused?.dataset?.reviewTask ? `[data-review-task="${focused.dataset.reviewTask}"]`
    : focused?.dataset?.pickUrl ? `[data-pick-url="${CSS.escape(focused.dataset.pickUrl)}"]`
      : focused?.id === 'prs-review-start' ? '#prs-review-start' : '';
  const { rows, pr = rows[0] } = reviewSetup;
  dialog.setAttribute('heading', rows?.length > 1 ? `Review ${rows.length} pull requests` : `Review: ${pr.title || prRef(pr)}`);
  dialog.querySelector('.prs-review-body').innerHTML = rows ? batchBodyHtml() : reviewBodyHtml();
  paintReviewModel();
  if (key) dialog.querySelector(key)?.focus({ preventScroll: true });
}

// The default comes from Settings → General → Pull request reviews. The picks
// stay in the dialog: reviewing one PR with another model changes neither that
// default nor what the composer remembers as your usual model.
async function loadReviewSelection(setup) {
  const data = await fetchConfigData().catch(cachedConfigData);
  setup.selection = await createStandaloneSelection(prReviewChoice(data?.config?.ui));
}

async function postJson(endpoint, body) {
  const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'That did not work. Try again.');
  return result;
}

// Slack, then GitHub, then the review. A task that fails stops the rest, so
// the review never starts with a step half done; its tick stays, and Start
// review again carries on from it. Tasks already done are not sent again.
async function startReview() {
  const setup = reviewSetup;
  if (!setup || setup.starting || !setup.pr.review?.available) return;
  const live = () => active && reviewSetup === setup;
  setup.error = '';
  for (const id of REVIEW_TASKS) {
    const task = setup.tasks[id];
    if (!task || !task.ticked || task.state === 'done') continue;
    Object.assign(task, { state: 'working', error: '' });
    if (live()) renderReviewDialog();
    try {
      await postJson(TASK_TEXT[id].endpoint, { url: setup.pr.url });
      task.state = 'done';
      // Closing the dialog stops the rest: nothing more is sent once you leave it.
      if (!live()) return;
    } catch (error) {
      Object.assign(task, { state: 'open', error: error.message });
      if (live()) {
        renderReviewDialog();
        setup.dialog.querySelector(`[data-review-task="${id}"]`)?.focus({ preventScroll: true });
      }
      return;
    }
  }
  if (!live()) return;
  setup.starting = true;
  renderReviewDialog();
  try {
    const { agent, model, effort } = setup.selection.value;
    const linked = tickedLinked().map(pull => pull.url);
    const result = await postJson('/api/prs/review', { url: setup.pr.url, agent, model, effort, ...(linked.length ? { linked } : {}) });
    if (!result.runId) throw new Error('That did not work. Try again.');
    if (!live()) return;
    setup.dialog.close();
    location.hash = result.runId;
  } catch (error) {
    Object.assign(setup, { starting: false, error: error.message });
    if (live()) renderReviewDialog();
  }
}

// Hands the picked reviews to the server and leaves you on the list.
async function startBatch() {
  const setup = reviewSetup;
  const rows = pickedRows(setup);
  if (setup.starting || !rows.length) return;
  const wants = id => !!setup.tasks[id]?.ticked;
  Object.assign(setup, { starting: true, error: '' });
  renderReviewDialog();
  try {
    const { agent, model, effort } = setup.selection.value;
    const { queued } = await queueReviews({ urls: rows.map(row => row.url), agent, model, effort, eyes: wants('eyes'), reviewer: wants('reviewer') });
    if (!active) return;
    announce(`Starting ${plural(queued.length, 'review')}.`);
    if (reviewSetup !== setup) return;
    // The button that opened this may be gone, and your reviews are where to look next.
    setup.opener = document.querySelector('[role="tabpanel"]:not([hidden]) [id^="prs-yours-"]') || $('pr-manager-title');
    setup.dialog.close();
  } catch (error) {
    Object.assign(setup, { starting: false, error: error.message });
    if (active && reviewSetup === setup) renderReviewDialog();
  }
}

function closeReviewDialog() {
  reviewSetup?.dialog?.close();
}

function wireReviewDialog(dialog) {
  dialog.addEventListener('change', event => {
    const target = event.target;
    const setup = reviewSetup;
    if (!setup) return;
    if (target.dataset?.reviewTask) {
      const task = setup.tasks[target.dataset.reviewTask];
      Object.assign(task, { ticked: target.checked, error: '' });
      renderReviewDialog();
    } else if (target.dataset?.pickUrl) {
      if (target.checked) setup.picked.add(target.dataset.pickUrl);
      else setup.picked.delete(target.dataset.pickUrl);
      if (setup.rows) setup.tasks = batchTasks(pickedRows(setup), setup.tasks);
      renderReviewDialog();
    } else if (target.id === 'prs-review-model') {
      const { agent, model } = target.choice;
      setup.selection.choose({ agent });
      if (model) setup.selection.choose({ model });
      paintReviewModel();
    } else if (target.id === 'prs-review-effort') {
      setup.selection.choose({ effort: target.value });
      paintReviewModel();
    }
  });
  dialog.addEventListener('click', event => {
    if (event.target.closest('#prs-review-start')?.getAttribute('aria-disabled') === 'true') return;
    if (event.target.closest('#prs-review-start')) (reviewSetup?.rows ? startBatch : startReview)();
    else if (event.target.closest('#prs-review-retry')) loadReviewDialog(reviewSetup);
    // A link to a page inside Orc leaves the dialog behind it.
    else if (event.target.closest('a[data-review-close], a.prs-ref, a[href^="#settings"]')) closeReviewDialog();
  });
}

async function loadReviewDialog(setup) {
  const body = setup.dialog.querySelector('.prs-review-body');
  body.innerHTML = '<p class="prs-note" role="status">Loading pull request…</p>';
  try {
    const response = await fetch(`/api/prs/pr?url=${encodeURIComponent(setup.url)}`, { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (reviewSetup !== setup) return;
    if (!response.ok) {
      const message = response.status === 404 ? 'Pull request not found.' : data.error || 'Could not load the pull request.';
      body.innerHTML = `<p class="prs-error" role="alert">${esc(message)}</p>${response.status === 404 ? '' : '<button type="button" id="prs-review-retry" class="settings-btn-inline">Retry</button>'}`;
      return;
    }
    await setup.selected;
    if (reviewSetup !== setup) return;
    const [, repo, number] = setup.url.match(/github\.com\/(.+)\/pull\/(\d+)/) || [];
    showReviewPr(setup, { url: setup.url, repo, number: Number(number), ...data });
  } catch {
    if (reviewSetup === setup) body.innerHTML = '<p class="prs-error" role="alert">Could not reach Orc to load the pull request.</p><button type="button" id="prs-review-retry" class="settings-btn-inline">Retry</button>';
  }
}

function showReviewPr(setup, pr) {
  Object.assign(setup, {
    pr, tasks: reviewTasks(pr), starting: false, error: '',
    // Every linked pull request that can start is ticked until you untick it.
    picked: new Set(startableLinked(pr).map(pull => pull.url)),
  });
  presentReviewDialog(setup);
}

function presentReviewDialog(setup) {
  renderReviewDialog();
  requestAnimationFrame(() => {
    if (reviewSetup === setup) (setup.dialog.querySelector('#prs-review-start:not([disabled])') || setup.dialog.querySelector('.prs-review-links a'))?.focus({ preventScroll: true });
  });
}

// Puts an empty review dialog over the page you are on, for `setup` to fill.
function mountReviewDialog(setup, heading, note) {
  closeReviewDialog();
  const dialog = document.createElement('orc-dialog');
  dialog.className = 'prs-review-dialog';
  dialog.setAttribute('heading', heading);
  dialog.innerHTML = `<div class="prs-review-body"><p class="prs-note" role="status">${note}</p></div>`;
  document.body.append(dialog);
  Object.assign(setup, { dialog, selection: null, tasks: {}, picked: new Set(), starting: false, error: '', ...setup });
  reviewSetup = setup;
  wireReviewDialog(dialog);
  dialog.addEventListener('close', () => {
    if (reviewSetup === setup) reviewSetup = null;
    dialog.remove();
    // The list may have redrawn under the dialog, so the row's own key finds its new link.
    const key = setup.opener?.dataset.focusKey;
    // It can be in two lists, so it is the one in the open list.
    const back = setup.opener?.isConnected ? setup.opener : key ? [...document.querySelectorAll(`[data-focus-key="${CSS.escape(key)}"]`)].find(el => el.offsetParent) : null;
    if (active && back && (!document.activeElement || document.activeElement === document.body)) back.focus({ preventScroll: true });
  }, { once: true });
  dialog.show();
  setup.selected = loadReviewSelection(setup);
}

// Opens Review in Orc for `url`. `pr` is the pull request when the page
// already read it; otherwise the dialog reads it.
function openReviewDialog(url, pr = null, opener = null) {
  const setup = { url, opener };
  mountReviewDialog(setup, 'Review in Orc', 'Loading pull request…');
  if (pr) setup.selected.then(() => { if (reviewSetup === setup) showReviewPr(setup, pr); });
  else loadReviewDialog(setup);
}

// Opens the same dialog for several rows of the list, all ticked. The rows
// know all it shows, so nothing is read first.
function openBatchDialog(all, opener) {
  const rows = all.filter(row => !isMine(row)).slice(0, REVIEW_BATCH_MAX);
  if (!rows.length) return;
  const setup = { rows, opener, picked: new Set(rows.map(row => row.url)), tasks: batchTasks(rows) };
  mountReviewDialog(setup, 'Review in Orc', 'Loading your models…');
  setup.selected.then(() => { if (reviewSetup === setup) presentReviewDialog(setup); });
}

async function startMerge(button) {
  if (mergePending || button.disabled || !detail?.merge) return;
  const pr = detail;
  const label = MERGE_LABELS[pr.merge.method] || 'Merge';
  // A stacked PR's base landed, so its merge goes to main: Orc points it there first.
  const { into } = pr.merge;
  const first = into && into !== pr.baseRef ? `\n\n${pr.baseRef} is already on ${into}, so this points the pull request at ${into} first.` : '';
  if (!window.confirm(`${label} ${prRef(pr)} into ${into || 'its base branch'} on GitHub?${first}`)) return;
  const path = detailPath;
  const note = $('prs-merge-note');
  mergePending = true;
  button.setAttribute('aria-disabled', 'true');
  note.dataset.error = 'false';
  note.textContent = 'Merging on GitHub…';
  try {
    const response = await fetch('/api/prs/merge', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: pr.url, headOid: pr.merge.headOid, base: into }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Could not merge the pull request. Try again.');
    if (active && detailPath === path) loadDetail();
  } catch (error) {
    if (active && detailPath === path && note.isConnected) {
      note.textContent = error.message;
      note.dataset.error = 'true';
    }
  } finally {
    mergePending = false;
    button.removeAttribute('aria-disabled');
  }
}

// Starts the conflict run on the composer's own agent and model, then opens it.
async function startConflictRun(button) {
  if (conflictPending || !detail) return;
  const pr = detail;
  const path = detailPath;
  const note = $('prs-conflict-note');
  conflictPending = true;
  button.setAttribute('aria-disabled', 'true');
  note.dataset.error = 'false';
  note.textContent = 'Starting the conflict run…';
  try {
    const selection = createLaunchSelection();
    selection.open();
    const { agent, model, effort } = selection.value;
    const response = await fetch('/api/prs/resolve-conflict', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: pr.url, agent, model, effort }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.runId) throw new Error(result.error || 'Could not start the conflict run. Try again.');
    if (active && detailPath === path) location.hash = result.runId;
  } catch (error) {
    if (active && detailPath === path && note.isConnected) {
      note.textContent = error.message;
      note.dataset.error = 'true';
    }
  } finally {
    conflictPending = false;
    button.removeAttribute('aria-disabled');
  }
}

function wireView(view) {
  if (wired) return;
  wired = true;
  // error does not bubble, so it is caught on its way down.
  view.addEventListener('error', event => {
    if (event.target.matches?.('.prs-logo img')) logoFailed(event.target);
  }, true);
  view.addEventListener('input', event => {
    if (event.target.id === 'prs-search') {
      query = event.target.value;
      renderDashboard();
      return;
    }
  });
  view.addEventListener('change', event => {
    const target = event.target;
    if (target.id === 'prs-team') {
      writeStore(TEAM_KEY, target.value);
      renderDashboard();
      return;
    }
    if (target.dataset?.tickReview) {
      if (target.checked) ticked.add(target.dataset.tickReview);
      else ticked.delete(target.dataset.tickReview);
      renderDashboard();
    }
  });
  view.addEventListener('click', event => {
    const reviewLink = event.target.closest('a[data-review-url]');
    if (reviewLink && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      openReviewDialog(reviewLink.dataset.reviewUrl, detail?.url === reviewLink.dataset.reviewUrl ? detail : null, reviewLink);
      return;
    }
    const draft = event.target.closest('a[data-conflict-draft]');
    if (draft && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      event.preventDefault();
      openConflictDraft(draft);
      return;
    }
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'prs-refresh') startRefresh();
    else if (button.id === 'prs-read-slack') readSlackNow(button);
    else if (button.id === 'prs-settings') {
      if (listMenu && !listMenu.hidden && listMenuFor === 'settings') closeListMenu();
      else openSettingsMenu(button);
    }
    else if (button.id === 'prs-retry') loadDetail();
    else if (button.id === 'prs-merge') startMerge(button);
    else if (button.id === 'prs-conflict') startConflictRun(button);
    else if (button.dataset.cancelRun) cancelReadyRun(button.dataset.cancelRun);
    else if (button.dataset.archive) setArchived(button.dataset.archive, true, button.closest('[role="tabpanel"]')?.id.replace(/^prs-panel-/, '') || '', button);
    else if (button.dataset.unarchive) setArchived(button.dataset.unarchive, false, '', button);
    else if (button.dataset.reviewAct) pressReview(button);
    else if (button.dataset.reviewAll) openBatchDialog(button.dataset.reviewAll.split(' ').map(rowOf).filter(Boolean), button);
    else if ('reviewTicked' in button.dataset) openBatchDialog(tickedRows(), button);
    else if ('clearTicks' in button.dataset) clearTicks();
    else if (button.dataset.draftsToggle) toggleDrafts(button.dataset.draftsToggle);
    else if (button.dataset.tab) pickTab(button);
    else if (button.id === 'prs-filters') {
      if ($('prs-filter-menu').hidden) openFilterMenu();
      else closeFilterMenu();
    } else if (button.dataset.filterKey) pickFilterOption(button);
    else if ('advancedSearch' in button.dataset) openAdvancedSearch();
    else if (button.dataset.chip) removeChip(Number(button.dataset.chip));
    else if ('clearFilters' in button.dataset) {
      setFilters(emptyFilters());
      $('prs-filters').focus();
    }
  });
  // Right-click a tab, or hold it on a phone, for its menu. Drag a tab to move it.
  const tabSelector = '#prs-tabs > .prs-tab';
  view.addEventListener('contextmenu', event => {
    const tab = event.target.closest?.(tabSelector);
    if (!tab || mode !== 'dashboard') return;
    event.preventDefault();
    openListMenu(tab, event.clientX, event.clientY);
  });
  bindLongPress(view, tabSelector, tab => openListMenu(tab));
  bindDragReorder(view, tabSelector, {
    axis: 'x',
    idOf: tab => tab.dataset.tab,
    drop(id, before) {
      // Archived is no list of yours, so it stays last.
      if (id === ARCHIVED_TAB) return;
      const lists = pendingLists || currentLists();
      const moved = placeBefore(lists, id, before);
      if (moved.map(entry => entry.id).join() === lists.map(entry => entry.id).join()) return;
      saveLists(moved, `Moved ${tabName($(`prs-${id}-title`))}.`);
    },
  });
  // A press anywhere outside the Filters menu and its button closes it.
  document.addEventListener('pointerdown', event => {
    if (active && !event.target.closest?.('.prs-filters')) closeFilterMenu();
  }, true);
  // WebKit leaves focus where it was when an option is clicked, so Escape
  // from anywhere on the page closes an open menu too.
  document.addEventListener('keydown', event => {
    if (!active || event.key !== 'Escape' || $('prs-filter-menu')?.hidden !== false) return;
    event.preventDefault();
    closeFilterMenu({ refocus: true });
  });
  // Arrows, Home and End move between the tabs that are showing and open the one they reach.
  view.addEventListener('keydown', event => {
    if (event.target.closest?.('#prs-filter-menu')) {
      filterMenuKeydown(event);
      return;
    }
    if (event.target.id === 'prs-filters' && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      openFilterMenu(event.key === 'ArrowUp');
      return;
    }
    if (event.target.getAttribute?.('role') !== 'tab') return;
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      openListMenu(event.target);
      return;
    }
    const tabs = visibleTabs();
    const at = tabs.indexOf(event.target);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    pickTab(tabs[(next + tabs.length) % tabs.length]);
  });
}

function renderPluginSettingsCard() {
  if (!settingsSlot || !settingsSlot.isConnected) return;
  const slack = snapshot?.slack;
  const slackText = !snapshot ? 'Loading…' : snapshot.onboardingComplete === false ? 'Not set up'
    : slack?.enabled === false ? 'Off' : slackBlocked(slack) || 'On';
  settingsSlot.innerHTML = `<div class="prs-plugin-settings">
    <p><strong>Repositories:</strong> ${esc(scopeSummaryText(snapshot?.repoScope))}<br><strong>Slack:</strong> ${esc(slackText)}</p>
    <button type="button" class="settings-btn-inline" data-prs-configure>Configure</button>
  </div>`;
  settingsSlot.querySelector('[data-prs-configure]')?.addEventListener('click', () => {
    openOnboardingNext = true;
    location.hash = 'prs';
  });
}

export function showPrManager(hash = '#prs') {
  ensureReviewPickers();
  const path = String(hash || 'prs').replace(/^#/, '') || 'prs';
  window.orcCloseContentFind?.();
  document.querySelectorAll('.run').forEach(el => el.classList.remove('active'));
  for (const id of SIBLING_VIEWS) {
    const el = $(id);
    if (el) el.hidden = true;
  }
  const view = $('pr-manager-view');
  if (!view) return;
  wireView(view);
  view.hidden = false;
  active = true;
  clearTimeout(timer);
  request?.abort();
  request = null;
  const review = parseDetailPath(path.split('/').slice(1));
  if (review?.review) {
    // An old /review link opens the dialog over the list, which keeps its own address.
    history.replaceState(null, '', '#prs');
    showDashboard();
    $('pr-manager-title')?.focus();
    openReviewDialog(review.url);
    return;
  }
  closeReviewDialog();
  if (path.includes('/')) showDetail(path);
  else showDashboard();
  $('pr-manager-title')?.focus();
}

export function hidePrManager() {
  active = false;
  closeListMenu();
  clearTimeout(timer);
  closeSetup();
  closeReviewDialog();
  request?.abort();
  request = null;
  releaseFrames();
  const view = $('pr-manager-view');
  if (view) view.hidden = true;
}

const isPrHash = hash => hash === '#prs' || hash.startsWith('#prs/');

export async function activate({ signal, base, commands, settings, view: registerView }) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'pr-manager.css';
  style.dataset.prManagerStyle = '';
  await new Promise(resolve => {
    style.addEventListener('load', resolve, { once: true });
    style.addEventListener('error', resolve, { once: true });
    signal.addEventListener('abort', resolve, { once: true });
    document.head.append(style);
  });
  if (signal.aborted) {
    style.remove();
    return () => {};
  }

  const section = document.createElement('section');
  section.id = 'pr-manager-view';
  section.setAttribute('aria-labelledby', 'pr-manager-title');
  section.hidden = true;
  if ($('servers-view')) $('servers-view').after(section);
  else $('settings-view').before(section);

  const button = document.createElement('orc-icon-button');
  button.id = 'prs-btn';
  button.setAttribute('href', '#prs');
  button.setAttribute('label', 'Pull requests');
  button.dataset.caption = 'PRs';
  button.setAttribute('size', 'compact');
  button.innerHTML = SIDEBAR_PR_ICON;
  if ($('servers-btn')) $('servers-btn').after(button);
  else $('sidebar-footer')?.append(button);

  commands(() => [{
    label: 'Open pull requests',
    sub: 'Your open PRs and team review requests from GitHub and Slack',
    action: () => { location.hash = 'prs'; },
  }]);

  settings(slot => {
    settingsSlot = slot;
    renderPluginSettingsCard();
    if (!snapshot) {
      fetch('/api/prs', { signal, cache: 'no-store' })
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (data && !snapshot) {
            snapshot = data;
            renderPluginSettingsCard();
          }
        })
        .catch(() => {});
    }
  });

  registerView({ hash: 'prs', subroutes: true, show: showPrManager, hide: hidePrManager });

  document.addEventListener('visibilitychange', () => {
    clearTimeout(timer);
    if (active && mode === 'dashboard' && !document.hidden) refreshDashboard();
  }, { signal });
  window.addEventListener('pagehide', hidePrManager, { signal });
  window.addEventListener('pageshow', event => {
    if (event.persisted && isPrHash(location.hash)) showPrManager(location.hash);
  }, { signal });
  const themeObserver = new MutationObserver(() => {
    if (!active || mode !== 'detail') return;
    for (const [frame, { render }] of frames) if (frame.isConnected) frame.srcdoc = render();
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return () => {
    hidePrManager();
    themeObserver.disconnect();
    section.remove();
    button.remove();
    style.remove();
    wired = false;
    mode = null;
    shellKind = null;
    snapshot = null;
    loadError = false;
    detailPath = null;
    detail = null;
    reviewSetup = null;
    ticked.clear();
    reviewPresses.clear();
    openOnboardingNext = false;
    settingsSlot = null;
    if (isPrHash(location.hash)) location.hash = 'new';
  };
}
