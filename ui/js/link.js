// orc-ui: linked laptops (/api/link). The header switch moves this window
// between the laptops' Orcs, the code dialog shows a pairing code another
// laptop asked for, and the banner holds what waits for a sleeping laptop.
// The Settings card pairs and unlinks. /api/link always answers from this
// laptop's side, so the same calls work from any window.

import { $, announce, esc, isOtherComputerWindow, labelMenuTrigger, lastActiveRunId, needsAttention, runs, showToast, setSidebarOpen } from './core.js';
import { paintedFunMode } from './fun-modes.js';
import { newRequestId } from './request-id.js';
import { inboxUnread } from './workspace-notifications.js';
import { pluginStatuses } from './app-plugins.js';
import { cliCompatStatuses, paintCliCompatChecked } from './cli-compat.js';
import { desktopUpdateStatuses, updateWaitedTooLong } from './desktop-update.js';
import { openContextComposer } from './panel-navigation.js';
import { syncConflictContext, syncConflictOf, syncConflictText } from './sync-conflict.js';
import { shortcutMatches } from './shortcuts.js';
import { LOCAL_ONLY_HINT, laptopArrival, laptopMenuLive, refreshLaptopMenu, viewedInboxUnread, LAPTOP_ICON, markLinkedLaptopsChecked, openLaptop, registerLinkModeSetter, updateCurrentLaptopId, updateLinkRunListMode, updateLaptops } from './linked-runs.js';
import { captureSidebarSwitchState, isSettledByHand, restoreSeparateSidebarState, saveSeparateSidebarState, sidebarRunTitle, sidebarRunUnread } from './filters.js';
import { leaveForLaptop, resetLaptopSwitch } from './laptop-switch.js';

const LINK_POLL_MS = 10000;
const LINK_PAIRING_POLL_MS = 3000;
// The server keeps tunnels dialled ahead for about 15s after each warm.
const LINK_WARM_MS = 10000;
const link = { status: null, checked: false, timer: 0, found: [], pairing: null, editing: null, warmedAt: 0, warmed: {}, syncErrors: {}, unlinking: null };

// TESTABLE: link view model
// A switched window can load this script from a newer Orc than the laptop
// answering /api/link, whose status then has one `peer` and no `peers`.
function linkPeers(status) {
  return status?.peers || (status?.peer ? [status.peer] : []);
}

function linkSamePeer(a, b) {
  return !!a && !!b && (a === b || a.id === b.id);
}

function linkShownPeer(status) {
  if (status?.viewing !== 'peer') return null;
  const peers = linkPeers(status);
  return peers.find(peer => linkSamePeer(peer, status.peer)) || peers[0] || null;
}

function linkNames(names) {
  return names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function linkPeerHref(status, peer) {
  if (status.remote) return (peer.switchUrl === undefined ? status.switchUrl : peer.switchUrl) || '';
  const port = peer.viewPort === undefined ? status.viewPort : peer.viewPort;
  return port ? `http://127.0.0.1:${port}/` : '';
}

// Each Mac has a separate address and checks its own device approvals.
const LINK_UPDATE_FOR_PHONE = name => `Wake ${name} and check its connection in Account & devices`;

// With one linked laptop and no runList mode the badge flips between the two.
// Otherwise it opens `menu`, with per-laptop sidebar eye toggles in Combined
// mode and a Run list mode switch on local windows.
export function linkSwitchModel(status, all = false) {
  const peers = linkPeers(status);
  const canLock = !status?.remote && typeof status?.localOnly === 'boolean';
  if (canLock && status.localOnly) {
    return { text: status.selfName, label: `${status.selfName}, other computers hidden`, localOnly: true,
      menu: [], onPeer: false, asleep: false };
  }
  if (!peers.length) return null;
  const shownPeer = linkShownPeer(status);
  const shown = shownPeer ? shownPeer.name : status.selfName;
  const asleep = !!shownPeer && !shownPeer.online;
  const selfHref = status.remote ? status.selfUrl || '' : `http://127.0.0.1:${status.localPort}/`;
  const hasMode = status.runList === 'combined' || status.runList === 'separate';
  const combined = status.runList === 'combined';
  const showMode = hasMode && !status.remote;
  if (!all && !canLock && !showMode && peers.length === 1) {
    const peer = peers[0];
    const other = shownPeer ? status.selfName : peer.name;
    const otherAsleep = !shownPeer && !peer.online;
    const href = shownPeer ? selfHref : linkPeerHref(status, peer);
    const switchTo = href || !status.remote
      ? `Switch to ${other}${otherAsleep ? ', asleep, to see what it last sent' : ''}`
      : LINK_UPDATE_FOR_PHONE(other);
    return {
      text: asleep ? `${shown} · asleep` : shown,
      label: `Showing ${shown}${asleep ? ', asleep' : ''}. ${switchTo}`,
      href,
      asleep,
      onPeer: !!shownPeer,
      busy: { text: `${other}…`, label: `Opening ${other}` },
      to: { name: other, asleep: otherAsleep, hasCache: shownPeer ? true : peer.hasCache },
      warm: !shownPeer && !!peer.online,
    };
  }
  const validIds = new Set(['self', ...peers.map(peer => peer.id)]);
  const rawHidden = combined && Array.isArray(status.hiddenLaptops)
    ? [...new Set(status.hiddenLaptops.filter(id => validIds.has(id)))]
    : [];
  const hiddenSet = rawHidden.length < validIds.size ? new Set(rawHidden) : new Set();
  const visibleCount = validIds.size - hiddenSet.size;
  const showVisibility = combined && !status.remote;
  const hasHidden = combined && hiddenSet.size > 0;
  const row = (id, name, current, sleeping, href, hasCache = true, peerId = null, lastSeen = 0) => {
    const hidden = hiddenSet.has(id);
    return {
      id, peerId: peerId || (id === 'self' ? status.selfId || null : id), name, current, asleep: sleeping, href, hasCache,
      note: id === 'self' ? (canLock ? 'this computer' : 'this laptop') : sleeping ? 'asleep' : '',
      hint: status.remote && !href && !current ? LINK_UPDATE_FOR_PHONE(name) : '',
      busy: { text: `${name}…`, label: `Opening ${name}` },
      warm: id !== 'self' && !current && !sleeping && !!href,
      ...(sleeping && lastSeen ? { lastSeen: lastSeen * 1000 } : {}),
      ...(combined ? { hidden, canHide: showVisibility && (hidden || visibleCount > 1) } : {}),
    };
  };
  return {
    text: asleep ? `${shown} · asleep` : shown,
    label: `Showing ${shown}${asleep ? ', asleep' : ''}${hasHidden ? ` (${hiddenSet.size} hidden in sidebar)` : ''}. Switch to another laptop`,
    href: '',
    asleep,
    onPeer: !!shownPeer,
    busy: null,
    warm: false,
    ...(canLock ? { localOnly: false, selfName: status.selfName } : {}),
    ...(hasMode ? { mode: status.runList, showMode, showVisibility, hasHidden } : {}),
    menu: [row('self', status.selfName, !shownPeer, false, selfHref, true, status.selfId || null),
      ...peers.map(peer => row(peer.id, peer.name, linkSamePeer(peer, shownPeer), !peer.online, linkPeerHref(status, peer), peer.hasCache, peer.id, peer.lastSeen))],
  };
}

// The banner shows on a switched window while its laptop sleeps, and on any
// window while anything waits to send.
export function linkBannerModel(status) {
  const peers = linkPeers(status);
  if (!peers.length) return null;
  const queue = status.queue || [];
  const shown = linkShownPeer(status);
  const asleep = !!shown && !shown.online;
  if (!asleep && !queue.length) return null;
  const waiting = [...new Set(queue.map(item => item.peerName).filter(Boolean))];
  const names = waiting.length ? waiting : [(shown || peers[0]).name];
  const only = names.length === 1 ? peers.find(peer => peer.name === names[0]) || shown || peers[0] : null;
  return {
    asleep,
    title: asleep ? `${shown.name} is asleep` : `Waiting to send to ${linkNames(names)}`,
    note: asleep
      ? `You're seeing what ${shown.name} last sent, read-only. Messages, question answers and new runs wait here and send when it wakes.`
      : only ? `${only.name} is ${only.online ? 'back. These send in a moment' : 'asleep. These send when it wakes'}.`
        : 'Each one sends when its laptop is awake.',
    items: queue.map(item => ({ ...item, failed: item.state === 'failed', to: names.length > 1 ? item.peerName : '' })),
  };
}

export function linkStatusText(status) {
  if (!status) return 'Couldn’t read the linked laptops.';
  if (!status.eligible) return 'Only the Orc that runs Orc.app can link laptops.';
  if (status.error) return status.error;
  const peers = linkPeers(status);
  if (peers.length && !status.enabled) return 'Off. Your linked computers are paused until you turn this on.';
  if (peers.length) {
    const machines = linkMachinesModel(status);
    return `Linked with ${linkNames(peers.map(peer => peer.name))}.${machines?.needsAction ? ` ${machines.summary}` : ''}`;
  }
  if (!status.enabled) {
    return status.account?.signedIn ? `Off. Turn this on to link the computers signed in as ${status.account.login}.`
      : 'Off. Sign in to Orc Connect to link your computers, or turn this on to pair with a code.';
  }
  return 'On. Your other laptops can find this Orc. To pair from here, find it below.';
}

export function linkAccountText(status) {
  const account = status?.account;
  if (!account || !status.eligible || !status.enabled) return '';
  if (account.state === 'error') return `Couldn’t check this account’s other computers. ${account.error}`;
  if (!account.signedIn) return 'To link computers, sign in to the same Orc Connect account on each one and choose Connect this computer in Account & devices.';
  if (account.state === 'unsupported') return account.error;
  if (account.via === 'connect') return `Computers confirmed in Orc Connect as ${account.login} link when they share a network.`;
  return `Computers signed in to GitHub as ${account.login} link on their own when they share a network.`;
}


const LINK_VIA = { connect: 'Linked through Orc Connect', github: 'Linked through your GitHub account' };

export function linkFoundAction(orc) {
  if (orc.linked) return { note: 'Already linked', label: '', action: '' };
  if (orc.account && orc.offerCode) {
    return {
      note: 'Account not confirmed yet',
      label: `Link ${orc.name}`,
      action: 'account',
      fallbackLabel: 'Pair with code',
      fallbackAction: 'code',
    };
  }
  if (orc.account) return { note: 'On your account', label: `Link ${orc.name}`, action: 'account' };
  return { note: orc.host, label: `Pair with ${orc.name}`, action: 'code' };
}

const linkPlural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Every fix is the same sync: fetch and merge GitHub, push, then install.
const LINK_SYNC_ACTION = 'Sync';

// One laptop's badge: where its Orc stands and what Sync will do about it.
// `older` says the linked comparison found this laptop behind the other one.
// `otherCheckout` is the other laptop's checkout, whose unpushed commits no
// sync here can fetch.
function linkMachineState(checkout, name, other, older, different, otherCheckout) {
  if (!checkout) {
    return { tone: 'warn', badge: older ? `Older than ${other}` : 'Unknown',
      todo: `${name} runs an Orc too old to report its checkout. It updates itself once GitHub has the newer Orc; if it doesn't, run /push-and-pull in its Orc project.`,
      action: null };
  }
  const sync = checkout.sync;
  if (sync?.state === 'running') return { tone: 'busy', badge: 'Syncing…', todo: 'Merging with GitHub, pushing, then installing.', action: null };
  if (checkout.merging) return { tone: 'bad', badge: 'Merge in progress', todo: 'Finish or abort the merge in its Orc checkout, then sync.', action: null };
  if (!checkout.onBranch) return { tone: 'bad', badge: `Not on ${checkout.branch || 'main'}`, todo: `Switch its Orc checkout back to ${checkout.branch || 'main'}, then sync.`, action: null };
  if (checkout.dirty) return { tone: 'bad', badge: 'Uncommitted changes', todo: 'Commit or stash the changes in its Orc checkout, then sync.', action: null };
  const ahead = checkout.ahead || 0;
  const behind = checkout.behind || 0;
  if (ahead && behind) {
    return { tone: 'warn', badge: 'Out of step with GitHub',
      todo: `${linkPlural(ahead, 'commit')} here aren't on GitHub, and GitHub has ${linkPlural(behind, 'commit')} this checkout doesn't.${syncConflictOf(sync?.conflict) ? '' : ' Sync merges both, pushes, and installs.'}`,
      action: LINK_SYNC_ACTION };
  }
  if (behind) return { tone: 'warn', badge: `${behind} behind GitHub`, todo: 'GitHub has a newer Orc. Sync pulls it and installs it.', action: LINK_SYNC_ACTION };
  if (ahead) {
    const them = ahead === 1 ? 'it' : 'them';
    return { tone: 'warn', badge: `${ahead} not on GitHub`,
      todo: `${linkPlural(ahead, 'commit')} here ${ahead === 1 ? "isn't" : "aren't"} on GitHub. Sync pulls anything new, then pushes ${them} so ${other} can pull ${them}.`,
      action: LINK_SYNC_ACTION };
  }
  const uninstalled = checkout.installed && checkout.head && checkout.installed !== checkout.head;
  if (uninstalled && checkout.update === 'pending' && !updateWaitedTooLong(checkout.waitingSince)) {
    return { tone: 'ok', badge: 'Update waiting', todo: 'It installs once nobody has used Orc for a minute. Sync installs it now.', action: LINK_SYNC_ACTION };
  }
  if (uninstalled && ['pending', 'failed', 'blocked'].includes(checkout.update)) {
    return { tone: 'warn', badge: 'Not installed',
      todo: checkout.update === 'failed' ? `The last install failed: ${checkout.updateReason}` : 'Its checkout has a newer Orc than the one running. Sync installs it.',
      action: LINK_SYNC_ACTION };
  }
  const unshared = otherCheckout?.ahead || 0;
  if ((older || different) && unshared) {
    return { tone: 'ok', badge: 'Matches GitHub',
      todo: `${other} has ${linkPlural(unshared, 'commit')} GitHub doesn't. Sync ${other} to share them.`, action: null };
  }
  if (older) return { tone: 'warn', badge: `Older than ${other}`, todo: `GitHub may have ${other}'s Orc by now. Sync to pull it.`, action: LINK_SYNC_ACTION };
  if (different) return { tone: 'warn', badge: 'Different version', todo: 'Matches its last look at GitHub. Sync to check again.', action: LINK_SYNC_ACTION };
  return { tone: 'ok', badge: 'Up to date', todo: '', action: null };
}

export function linkMachinesModel(status, shownOnly = false) {
  const sync = status?.versionSync;
  if (!sync) return null;
  const rows = sync.peers || (status.peer?.online
    ? [{ id: status.peer.id, name: status.peer.name, commit: sync.peerCommit, relation: sync.relation, checkout: sync.peer }]
    : []);
  if (!rows.length) return null;
  const newer = rows.find(row => row.relation === 'behind');
  const compared = newer || rows.find(row => row.relation === 'different') || rows[0];
  const self = {
    key: 'self', target: 'self', name: status.selfName, other: compared.name,
    commit: sync.selfCommit, checkout: sync.self, otherCheckout: compared.checkout,
    older: !!newer, different: rows.some(row => row.relation === 'different'),
  };
  const peers = rows.map(row => ({
    key: row.id === undefined ? 'peer' : `peer:${row.id}`, target: 'peer', peer: row.id, name: row.name,
    other: status.selfName, commit: row.commit, checkout: row.checkout, otherCheckout: sync.self,
    older: row.relation === 'ahead', different: row.relation === 'different',
  }));
  const shownPeer = linkShownPeer(status);
  const first = shownPeer ? peers.find(machine => machine.peer === shownPeer.id) : self;
  if (!first && shownOnly) return null;
  const ordered = first ? [first, ...[self, ...peers].filter(machine => machine !== first)] : [self, ...peers];
  const machines = (shownOnly ? ordered.slice(0, 1) : ordered).map(machine => {
    const state = linkMachineState(machine.checkout, machine.name, machine.other, machine.older, machine.different, machine.otherCheckout);
    const last = machine.checkout?.sync;
    const stopped = last && ['skipped', 'failed'].includes(last.state) && state.tone !== 'busy';
    const conflict = stopped ? syncConflictOf(last.conflict) : null;
    const note = conflict ? syncConflictText(conflict) : stopped ? `Last sync didn't finish: ${last.reason}` : '';
    return {
      key: machine.key, target: machine.target, peer: machine.peer, name: machine.name, shown: machine === first,
      commit: (machine.commit || '').slice(0, 7), ...state, note,
      // The fix runs on the laptop that has the conflict, so only its own window offers it.
      conflict: machine === first ? conflict : null,
    };
  });
  const open = machines.filter(machine => machine.tone !== 'ok');
  const all = machines.length === 2 ? 'Both' : 'All';
  return {
    machines,
    needsAction: open.length > 0,
    busy: machines.some(machine => machine.tone === 'busy'),
    summary: shownOnly && machines[0].tone === 'busy' ? `${machines[0].name} is syncing with GitHub.`
      : !open.length ? (shownOnly ? `${machines[0].name} matches GitHub.` : `${all} laptops run the same Orc as GitHub.`)
      : open.length === 1 ? `${open[0].name} needs ${open[0].action ? 'a sync' : 'attention'}.`
        : open.length === machines.length ? `${all} laptops need a sync.` : `${open.length} laptops need a sync.`,
  };
}

// Settings shows one card per laptop, this one first: whether it is awake and
// how it was linked, its Orc version and the one thing that fixes it, and any
// note about its last sync or update. Asleep laptops report no version.
export function linkLaptopCards(status) {
  const peers = linkPeers(status);
  if (!peers.length) return [];
  const machines = linkMachinesModel(status)?.machines || [];
  const version = machine => ({
    machine: machine?.target || '', key: machine?.key || '', tone: machine?.tone || 'off', badge: machine?.badge || '',
    commit: machine?.commit || '', todo: machine?.todo || '', action: machine?.action || null, conflict: machine?.conflict || null,
    notes: machine?.note ? [{ text: machine.note, error: true }] : [],
  });
  const self = version(machines.find(machine => machine.target === 'self'));
  const update = status.update;
  if (update?.state === 'updated') self.notes.push({ text: `Updated to match ${status.peer?.name || 'the other laptop'}.`, error: false });
  if (update?.state === 'skipped') self.notes.push({ text: `Didn't update: ${update.reason}`, error: false });
  const peerMachine = peer => machines.find(machine => machine.target === 'peer'
    && (machine.peer === peer.id || (machine.peer === undefined && peers.length === 1)));
  return [
    { ...self, name: status.selfName, tag: 'this laptop', detail: '', unlink: null },
    ...peers.map(peer => ({
      ...version(peerMachine(peer)), name: peer.name, tag: '', unlink: peer.id ?? '',
      detail: `${status.enabled === false ? 'Paused' : peer.online ? 'Awake' : 'Asleep'} · ${LINK_VIA[peer.via] || 'Linked with a pairing code'}`,
      unlinkWarning: `This deletes everything copied from ${peer.name} and drops anything still waiting to send to it. Each laptop keeps what lives on it. ${peer.name} stays unlinked until you link it again from Find Orcs on this Wi-Fi.`,
    })),
  ];
}

export function linkWarningModel(status, contributions = []) {
  const machines = linkMachinesModel(status, true);
  const versions = !!machines && (machines.needsAction || machines.busy);
  const notInstalled = machines?.machines[0]?.badge === 'Not installed';
  const conflicted = machines?.machines[0]?.conflict;
  contributions = contributions.filter(row => !(notInstalled && row.sameAsNotInstalled) && !(conflicted && row.conflict));
  const open = contributions.filter(row => row.needsAction || row.busy);
  if (!versions && !open.length) return null;
  const parts = [];
  if (versions) parts.push(machines.summary);
  parts.push(...open.map(row => row.summary));
  const pluginsOnly = !open.some(row => row.sameAsNotInstalled || row.attention);
  return {
    machines: versions ? machines : null,
    contributions,
    title: versions ? 'Sync status for this window' : pluginsOnly ? 'Plugin sync' : 'Needs attention',
    label: `${parts.join(' ')} ${versions ? 'Show the sync status for this window.' : pluginsOnly ? 'Show plugin sync details.' : 'Show what needs attention.'}`,
  };
}
// END TESTABLE: link view model

async function linkCall(path, body) {
  const early = path === '' && body === undefined && globalThis.orcTakeLaptopRead?.('/api/link');
  const response = (early && await early) || await fetch(`/api/link${path}`, body === undefined
    ? { cache: 'no-store', headers: path === '' && !isOtherComputerWindow()
      ? { 'X-Orc-System-Mode': matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' } : {} }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Orc could not do that (status ${response.status}).`);
    if (data.code) error.code = data.code;
    throw error;
  }
  return data;
}

function displayNames(status) {
  if (!status || !linkPeers(status).length) return status;
  const peers = linkPeers(status).map(peer => ({
    ...peer, original: peer.original || peer.name, name: peer.alias || peer.name,
  }));
  const queue = status.queue?.map(item => ({
    ...item, peerName: peers.find(peer => peer.id === item.peer)?.name || item.peerName,
  }));
  return { ...status, peers, queue, peer: peers.find(peer => linkSamePeer(peer, status.peer)) || peers[0],
    original: status.original || status.selfName, selfName: status.selfAlias || status.selfName };
}

// Keep reports in order when a notification is read as soon as it arrives.
let inboxWindow;
let reporting = Promise.resolve();
function reportInbox() {
  if (isOtherComputerWindow() || !linkPeers(link.status).length || (!inboxUnread && !inboxWindow)) return;
  inboxWindow ??= newRequestId().replaceAll('-', '');
  const body = { window: inboxWindow, unread: inboxUnread };
  if (!inboxUnread) inboxWindow = null;
  reporting = reporting.then(() => linkCall('/inbox', body)).catch(() => {});
}

let refreshRevision = 0;
async function linkRefresh() {
  clearTimeout(link.timer);
  const revision = ++refreshRevision;
  const status = await linkCall('').catch(() => link.status);
  if (revision !== refreshRevision) return;
  link.status = status;
  link.checked = true;
  linkRender();
  reportInbox();
  const pairing = link.status?.enabled && !linkPeers(link.status).length;
  const syncing = linkMachinesModel(link.status)?.busy;
  link.timer = setTimeout(linkRefresh, pairing || syncing ? LINK_PAIRING_POLL_MS : LINK_POLL_MS);
}

const EYE_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16.4 16.4 0 0 1-2.9 3.8M6.5 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.7-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

function currentWindowLaptopId() {
  const shown = linkShownPeer(link.status);
  return shown ? shown.id : 'self';
}

function linkRender() {
  link.status = displayNames(link.status);
  const localOnly = !link.status?.remote && link.status?.localOnly === true;
  if (localOnly && link.status.viewing === 'peer') {
    window.location.replace(`http://127.0.0.1:${link.status.localPort}/`);
    return;
  }
  const currentId = link.status ? currentWindowLaptopId() : null;
  if (currentId) updateCurrentLaptopId(currentId);
  const hasMode = link.status?.runList === 'combined' || link.status?.runList === 'separate';
  const combined = !localOnly && link.status?.runList === 'combined';
  updateLinkRunListMode(linkPeers(link.status).length && hasMode && !link.status?.remote ? link.status.runList : null, localOnly);
  const destinations = linkSwitchModel(link.status, true)?.menu || [];
  if (link.status?.connect) {
    for (const item of destinations) item.connect = true;
  }
  updateLaptops(combined ? destinations : [], destinations);
  if (link.checked) {
    if (!combined && !localOnly) restoreSeparateSidebarState(currentId || 'self');
    markLinkedLaptopsChecked();
  }
  linkRenderSwitch();
  refreshLaptopMenu(linkMenu?.open);
  linkRenderVersionWarning();
  linkRenderIncoming();
  linkRenderBanner();
  linkRenderSettings();
}



function linkMachineHeadHtml(name, tag, badge, commit) {
  return `<div class="orc-machine-head">
        <span class="orc-machine-name">${LAPTOP_ICON}<span translate="no">${esc(name)}</span>${tag ? ` <small>${esc(tag)}</small>` : ''}</span>
        ${badge ? `<span class="orc-machine-badge">${esc(badge)}</span>` : ''}
        ${commit ? `<code class="orc-machine-commit" translate="no" title="Installed Orc">${esc(commit)}</code>` : ''}
      </div>`;
}

function linkSyncErrorHtml(key, action) {
  return action && link.syncErrors[key] ? `<p class="orc-machine-note" role="alert">${esc(link.syncErrors[key])}</p>` : '';
}

function linkSyncButtonsHtml({ key, action, conflict }) {
  return (conflict ? `<button type="button" class="settings-btn-inline" data-sync-fix="${esc(key)}">Fix with Orc</button>` : '')
    + (action ? `<button type="button" class="settings-btn-inline" data-link-sync="${esc(key)}">${esc(action)}</button>` : '');
}

function linkMachinesHtml(model, contributions = []) {
  const extra = contributions.map(row => row.html).join('');
  if (!model) {
    return `<ul class="orc-machines">${extra}</ul>`;
  }
  return `<p class="orc-versions-summary">${esc(model.summary)}</p>
    <ul class="orc-machines">${model.machines.map(machine => `<li class="orc-machine is-${machine.tone}" data-link-machine="${machine.target}"${machine.peer ? ` data-link-peer="${esc(machine.peer)}"` : ''}>
      ${linkMachineHeadHtml(machine.name, machine.shown ? 'this window' : '', machine.badge, machine.commit)}
      ${machine.todo ? `<p class="orc-machine-todo">${esc(machine.todo)}</p>` : ''}
      ${machine.note ? `<p class="orc-machine-note">${esc(machine.note)}</p>` : ''}
      ${linkSyncErrorHtml(machine.key, machine.action)}
      ${machine.action || machine.conflict ? `<div class="orc-machine-actions">${linkSyncButtonsHtml(machine)}</div>` : ''}
    </li>`).join('')}${extra}</ul>`;
}

function linkLaptopsHtml(cards) {
  return cards.map(card => {
    const confirming = card.unlink !== null && link.unlinking === card.unlink;
    const unlink = card.unlink === null ? ''
      : `<button type="button" class="settings-btn-inline danger link-laptop-unlink" data-link-unlink="${esc(card.unlink)}">${confirming ? `Yes, unlink ${esc(card.name)}` : `Unlink ${esc(card.name)}…`}</button>${confirming ? '<button type="button" class="settings-btn-inline" data-link-unlink-cancel>Keep linked</button>' : ''}`;
    const target = card.unlink ?? 'self';
    const self = target === 'self';
    const peer = linkPeers(link.status).find(item => item.id === target);
    const original = self ? link.status.original : peer?.original;
    const alias = self ? link.status.selfAlias : peer?.alias;
    const editing = link.aliasTarget === target;
    const edit = link.status.runList && target && !confirming
      ? `<button type="button" class="settings-btn-inline" data-link-alias="${esc(target)}" aria-label="${alias ? 'Edit' : 'Add'} alias for ${esc(original)}">${alias ? 'Edit' : 'Add'} alias</button>` : '';
    const actions = editing ? '' : edit + linkSyncButtonsHtml(card) + unlink;
    return `<li class="orc-machine link-laptop is-${card.tone}"${card.machine ? ` data-link-machine="${card.machine}"` : ''}>
      <div class="link-name">
        <div>${linkMachineHeadHtml(card.name, card.tag, card.badge, card.commit)}
        ${alias ? `<p class="link-laptop-note">Original name · ${esc(original)}</p>` : ''}</div>
        ${self && !editing ? edit : ''}
      </div>
      ${card.detail ? `<p class="link-laptop-detail">${esc(card.detail)}</p>` : ''}
      ${card.todo ? `<p class="orc-machine-todo">${esc(card.todo)}</p>` : ''}
      ${card.notes.map(note => `<p class="${note.error ? 'orc-machine-note' : 'link-laptop-note'}">${esc(note.text)}</p>`).join('')}
      ${confirming ? `<p class="link-laptop-warning">${esc(card.unlinkWarning)}</p>` : ''}
      ${linkSyncErrorHtml(card.key, card.action)}
      ${editing ? `<label class="settings-field link-alias"><span>Alias in Orc</span>
        <orc-input id="link-alias" type="text" maxlength="40" value="${esc(alias || '')}" aria-label="Alias in Orc" aria-describedby="link-alias-hint"></orc-input>
        <span id="link-alias-hint">Only on this computer. Leave blank to use ${esc(original)}.</span></label>
        <div class="lan-actions"><button class="settings-btn-inline" type="button" data-alias-save>Save</button>
        <button type="button" class="settings-btn-inline" data-alias-cancel>Cancel</button></div>` : ''}
      ${actions && (!self || card.action || card.conflict) ? `<div class="lan-actions">${self ? linkSyncButtonsHtml(card) : actions}</div>` : ''}
    </li>`;
  }).join('');
}

// Re-rendering on every poll would drop focus from a button mid-click, and a
// repaint puts it back on the same control.
function linkPaint(element, html) {
  if (!element || element.dataset.html === html) return;
  const focused = element.contains(document.activeElement) ? document.activeElement : null;
  const key = focused && [...focused.attributes].find(attribute => attribute.name.startsWith('data-'));
  element.innerHTML = html;
  element.dataset.html = html;
  if (key) element.querySelector(`[${key.name}="${CSS.escape(key.value)}"]`)?.focus();
}

function linkRenderVersionWarning() {
  const warning = $('orc-version-warning');
  const model = linkMachinesModel(link.status);
  link.syncErrors = Object.fromEntries(Object.entries(link.syncErrors)
    .filter(([key]) => model?.machines.some(machine => machine.key === key && machine.action)));
  if (!warning) return;
  const shown = linkWarningModel(link.status, [...desktopUpdateStatuses(), ...cliCompatStatuses(), ...pluginStatuses()]);
  warning.hidden = !shown;
  if (!shown) {
    linkVersionsOpen(false);
    return;
  }
  warning.setAttribute('aria-label', shown.label);
  $('orc-versions-title').textContent = shown.title;
  linkPaint($('orc-versions-body'), linkMachinesHtml(shown.machines, shown.contributions));
  paintCliCompatChecked();
}

function linkVersionsOpen(open) {
  const panel = $('orc-versions');
  const warning = $('orc-version-warning');
  if (!panel || !warning) return;
  if (open) $('dev-servers-badge')?.setAttribute('aria-expanded', 'false');
  panel.hidden = !open;
  warning.setAttribute('aria-expanded', String(open));
}

// Fix with Orc: New conversation in the Orc project, carrying the conflict.
function linkFixClick(event) {
  const key = event.target.closest('[data-sync-fix]')?.dataset.syncFix;
  if (!key) return;
  const conflict = key === 'update' ? desktopUpdateStatuses()[0]?.conflict
    : linkMachinesModel(link.status)?.machines.find(machine => machine.key === key)?.conflict;
  if (!conflict) return;
  linkVersionsOpen(false);
  setSidebarOpen(false);
  openContextComposer(syncConflictContext(conflict), conflict.repo);
}

async function linkSyncClick(event) {
  const button = event.target.closest('[data-link-sync]');
  if (!button) return;
  const key = button.dataset.linkSync;
  const [target, peer] = key.split(':');
  const name = target === 'peer'
    ? (linkPeers(link.status).find(laptop => laptop.id === peer) || link.status?.peer)?.name
    : link.status?.selfName;
  const list = button.closest('[data-html]');
  delete link.syncErrors[key];
  button.disabled = true;
  try {
    link.status = await linkCall('/sync-orc', peer ? { target, peer } : { target });
    announce(`Syncing ${name} with GitHub.`);
  } catch (error) {
    link.syncErrors[key] = error.message;
    button.disabled = false;
    linkRender();
    list?.querySelector(`[data-link-sync="${CSS.escape(key)}"]`)?.focus();
    return;
  }
  linkRefresh();
}


function linkRenderSwitch() {
  const button = $('link-switch');
  if (!button) return;
  const model = linkSwitchModel(link.status);
  const menu = $('link-menu');
  button.hidden = !model || !!model.menu;
  if (menu) menu.hidden = !model?.menu;
  if (!model) return;
  if (model.menu) return linkRenderMenu(menu, model);
  button.textContent = model.text;
  button.setAttribute('aria-label', model.label);
  button.title = model.label;
  button.classList.toggle('is-asleep', model.asleep);
  button.classList.toggle('is-peer', model.onPeer);
  button.classList.remove('is-switching');
  button.removeAttribute('aria-busy');
  button.dataset.href = model.href;
}

function laptopIndicator(laptop) {
  if (laptop.asleep) return null;
  const live = laptop.current ? { rows: runs, inboxUnread: inboxUnread || viewedInboxUnread } : laptopMenuLive(laptop.id);
  if (!live) return null;
  const titles = [];
  for (const run of live.rows) {
    const { id, meta } = run;
    if (!meta || meta.status === 'cancelled' || (laptop.current && isSettledByHand(id))) continue;
    if (needsAttention(meta) || meta.pendingQuestion?.questions?.some(question => question.replyState !== 'sending')) {
      return { input: true, label: 'Needs input' };
    }
    if (meta.unread && sidebarRunUnread(run, live.rows, laptop.current ? lastActiveRunId : null)) {
      titles.push(sidebarRunTitle(run));
    }
  }
  const reasons = [];
  if (titles.length) {
    const names = titles.length > 3 ? `${titles[0]} and ${titles.length - 1} more` : linkNames(titles);
    reasons.push(`Unread ${titles.length === 1 ? 'run' : 'runs'}: ${names}`);
  }
  if (live.inboxUnread) reasons.push('Unread Inbox notifications');
  return reasons.length ? { input: false, label: reasons.join(' · ') } : null;
}

function paintLaptopIndicators() {
  if (!linkMenu?.open) return;
  for (const laptop of linkSwitchModel(link.status)?.menu || []) {
    const button = linkMenuItems.querySelector(`[data-link-laptop="${CSS.escape(laptop.id)}"]`);
    if (!button) continue;
    const indicator = laptopIndicator(laptop);
    if (indicator) button.title = indicator.label;
    else button.removeAttribute('title');
    linkPaint(button.querySelector('.link-menu-indicator'), indicator
      ? `<span class="link-menu-${indicator.input ? 'input' : 'unread'}" role="img" aria-label="${esc(indicator.label)}">${indicator.input ? '!' : ''}</span>`
      : '');
  }
}

function localOnlySwitch(model) {
  if (model.localOnly === undefined) return '';
  const hint = model.localOnly ? 'Turn off to switch computers again.'
    : model.onPeer ? `Switch back to ${esc(model.selfName)} and show only its runs.` : `Show only runs from ${esc(model.selfName)}.`;
  return `${model.localOnly ? '' : '<div class="link-menu-sep" role="separator"></div>'}<button type="button" role="menuitemcheckbox" data-link-local-only aria-checked="${model.localOnly}"
      aria-labelledby="link-local-label" aria-describedby="link-local-hint">
    <span id="link-local-label">Hide other computers</span>
    <span class="menu-switch-track" aria-hidden="true"></span>
    <small id="link-local-hint">${hint}</small>
  </button>`;
}

function linkRenderMenu(menu, model) {
  if (!menu) return;
  labelMenuTrigger(menu, model.label);
  menu.classList.toggle('is-asleep', model.asleep);
  menu.classList.toggle('is-peer', model.onPeer);
  menu.classList.toggle('has-hidden', !!model.hasHidden);
  menu.classList.remove('is-switching');
  menu.removeAttribute('aria-busy');
  const dot = menu.querySelector('.link-menu-dot');
  if (dot) dot.hidden = !model.hasHidden;
  const lock = menu.querySelector('.link-local-lock');
  if (lock) lock.hidden = !model.localOnly;
  $('link-menu-shown').textContent = model.text;
  const rowsHtml = model.menu.map(laptop => {
    const hidden = !!laptop.hidden;
    const visLabel = !laptop.canHide
      ? `Keep at least one laptop visible`
      : hidden ? `Show ${laptop.name} runs in sidebar` : `Hide ${laptop.name} runs from sidebar`;
    const visBtn = model.showVisibility
      ? `<button type="button" class="link-menu-vis" data-link-hide="${esc(laptop.id)}" aria-pressed="${hidden}" aria-label="${esc(visLabel)}" title="${esc(visLabel)}"${laptop.canHide ? '' : ' disabled'}>${hidden ? EYE_OFF_ICON : EYE_ICON}</button>`
      : '';
    return `<div class="link-menu-row${hidden ? ' is-hidden' : ''}"><button type="button" role="menuitemradio" aria-checked="${laptop.current}" data-link-laptop="${esc(laptop.id)}">
      <span class="link-menu-name" translate="no">${esc(laptop.name)}</span><span class="link-menu-indicator"></span>${laptop.note ? `<span class="link-menu-note">${esc(laptop.note)}</span>` : ''}
    </button>${visBtn}</div>`;
  }).join('');
  const modeHtml = model.showMode
    ? `<div class="link-menu-sep" role="separator"></div>
      <div class="link-menu-label" id="link-menu-mode-label">Run list</div>
      <div role="group" aria-labelledby="link-menu-mode-label">
        <button type="button" role="menuitemradio" aria-checked="${model.mode === 'combined'}" data-link-mode="combined"><span class="link-menu-name">Combined</span></button>
        <button type="button" role="menuitemradio" aria-checked="${model.mode === 'separate'}" data-link-mode="separate"><span class="link-menu-name">Separate</span></button>
      </div>`
    : '';
  const bodyHtml = model.showMode
    ? `<div role="group" aria-label="Laptops">${rowsHtml}</div>${modeHtml}`
    : rowsHtml;
  linkPaint($('link-menu-items'), bodyHtml + localOnlySwitch(model));
  paintLaptopIndicators();
  // <orc-menu> counts its items on slotchange, and filling this slotted div
  // fires none, so its "No actions available" note would stay up under them.
  menu.syncItems?.();
}

function linkMenuLaptop(event) {
  const item = event.target.closest?.('[data-link-laptop]');
  return item ? linkSwitchModel(link.status)?.menu?.find(laptop => laptop.id === item.dataset.linkLaptop) : null;
}

function linkMenuWarm(event) {
  if (link.status?.remote) return;
  const laptop = linkMenuLaptop(event);
  if (!laptop?.warm || Date.now() - (link.warmed[laptop.id] || 0) < LINK_WARM_MS) return;
  link.warmed[laptop.id] = Date.now();
  linkCall('/warm', { peer: laptop.id }).catch(() => {});
}

function linkMenuPick(event) {
  switchLaptop(linkMenuLaptop(event));
}

function switchLaptop(laptop) {
  if (!laptop || laptop.current) return;
  if (!laptop.href) {
    if (laptop.hint) showToast(laptop.hint);
    return;
  }
  if (link.status?.remote) {
    location.assign(laptop.href);
    return;
  }
  const seamless = link.status?.runList === 'combined';
  if (seamless && laptop.id) {
    openLaptop(laptop.id, '', { list: captureSidebarSwitchState() });
    return;
  }
  saveSeparateSidebarState(currentWindowLaptopId());
  const badge = linkSwitchModel(link.status)?.menu ? $('link-menu') : $('link-switch');
  if (badge === $('link-menu')) {
    $('link-menu-shown').textContent = laptop.busy.text;
    badge.setAttribute('trigger-label', laptop.busy.label);
  } else {
    badge.textContent = laptop.busy.text;
    badge.setAttribute('aria-label', laptop.busy.label);
    badge.title = laptop.busy.label;
  }
  badge.classList.add('is-switching');
  badge.setAttribute('aria-busy', 'true');
  leaveForLaptop({ from: currentWindowLaptopId(), name: laptop.name, asleep: laptop.asleep, href: laptop.href, hasCache: laptop.hasCache, seamless, putBadgeBack: linkRenderSwitch });
}

function computerPreview(row) {
  const saved = row.id === 'self' ? link.status.selfAppearance : linkPeers(link.status).find(peer => peer.id === row.id)?.appearance;
  const appearance = row.current && (row.id === 'self' || !saved)
    ? { theme: paintedFunMode(), mode: document.documentElement.dataset.theme }
    : saved;
  const mode = appearance?.mode;
  const screen = document.createElement('span');
  screen.className = 'computer-picker-preview';
  if (appearance && /^[a-z0-9-]+$/.test(appearance.theme)) {
    const fallback = document.createElement('span');
    fallback.textContent = appearance.theme.replaceAll('-', ' ');
    screen.append(fallback);
    if (!['light', 'dark'].includes(mode)) return screen;
    const image = document.createElement('img');
    image.alt = '';
    image.addEventListener('error', () => image.remove(), { once: true });
    image.src = `/assets/computer-previews/${appearance.theme}-home-${mode}.webp`;
    image.addEventListener('load', () => fallback.remove(), { once: true });
    screen.append(image);
  }
  return screen;
}

function openComputerPicker() {
  const dialog = $('computer-picker');
  const model = linkSwitchModel(link.status, true);
  if (!dialog || dialog.open) return;
  if (model?.localOnly) return showToast(LOCAL_ONLY_HINT);
  if (!model?.menu.length) return showToast('No other computers are linked.');
  const rows = model.menu;
  const middle = Math.floor(rows.length / 2);
  const first = (rows.findIndex(row => row.current) - middle + rows.length) % rows.length;
  const ordered = rows.slice(first).concat(rows.slice(0, first));
  const choices = dialog.querySelector('.computer-picker-choices');
  choices.replaceChildren();
  const buttons = ordered.map(row => {
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span');
    name.textContent = row.name;
    name.translate = false;
    button.append(computerPreview(row), name);
    if (row.current) button.setAttribute('aria-current', 'true');
    const state = [row.current && 'Current', row.asleep && 'Asleep'].filter(Boolean).join(' · ');
    if (state) {
      const note = document.createElement('small');
      note.textContent = state;
      button.append(note);
    }
    button.onclick = () => {
      dialog.close();
      const latest = linkSwitchModel(link.status, true)?.menu.find(item => item.id === row.id);
      switchLaptop(latest);
    };
    choices.append(button);
    return button;
  });
  dialog.onkeydown = event => {
    const index = buttons.indexOf(document.activeElement);
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      buttons[(index + (event.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length].focus();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
    event.stopPropagation();
  };
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  dialog.showModal();
  buttons[middle].focus();
  buttons[middle].scrollIntoView({ block: 'nearest', inline: 'center' });
}

function linkWarm() {
  if (link.status?.remote) return;
  if (!linkSwitchModel(link.status)?.warm || Date.now() - link.warmedAt < LINK_WARM_MS) return;
  link.warmedAt = Date.now();
  linkCall('/warm', {}).catch(() => {});
}

function linkRenderIncoming() {
  const dialog = $('link-code-dialog');
  if (!dialog) return;
  const incoming = link.status?.viewing === 'self' ? link.status?.incoming : null;
  if (!incoming) {
    if (dialog.open) dialog.close();
    return;
  }
  dialog.setAttribute('heading', `${incoming.from} wants to link`);
  $('link-code-from').textContent = `Type this code on ${incoming.from} to link it with this Orc.`;
  $('link-code-value').textContent = incoming.code;
  if (!dialog.open) dialog.show();
}

function linkRenderBanner() {
  let banner = $('link-banner');
  const model = linkBannerModel(link.status);
  if (!model) {
    if (banner) banner.hidden = true;
    return;
  }
  if (!banner) {
    banner = document.createElement('section');
    banner.id = 'link-banner';
    banner.setAttribute('aria-labelledby', 'link-banner-title');
    document.querySelector('main')?.prepend(banner);
    banner.addEventListener('click', linkBannerClick);
  }
  if (banner.contains(document.activeElement) && link.editing) return;
  banner.hidden = false;
  banner.classList.toggle('is-asleep', model.asleep);
  banner.innerHTML = `<h2 id="link-banner-title">${esc(model.title)}</h2>
    <p>${esc(model.note)}</p>
    ${model.items.length ? `<ul class="link-queue" aria-label="Waiting to send">${model.items.map(item => `<li data-link-item="${esc(item.id)}">
      <span class="link-queue-label">${esc(item.label)}${item.to ? ` on <span translate="no">${esc(item.to)}</span>` : ''}${item.failed ? ' <strong>· not sent</strong>' : ' · waiting to send'}</span>
      ${item.text != null ? (link.editing === item.id
        ? `<textarea class="link-queue-edit" aria-label="Edit ${esc(item.label)}">${esc(item.text)}</textarea>`
        : `<span class="link-queue-text">${esc(item.text)}</span>`) : ''}
      ${item.failed && item.error ? `<span class="link-queue-error">${esc(item.error)}</span>` : ''}
      <span class="link-queue-actions">
        ${item.text != null ? `<button type="button" class="settings-btn-inline" data-link-action="${link.editing === item.id ? 'save' : 'edit'}">${link.editing === item.id ? 'Save' : 'Edit'}</button>` : ''}
        <button type="button" class="settings-btn-inline" data-link-action="delete">Delete</button>
      </span></li>`).join('')}</ul>` : ''}`;
}

async function linkBannerClick(event) {
  const button = event.target.closest('[data-link-action]');
  if (!button) return;
  const row = button.closest('[data-link-item]');
  const id = row.dataset.linkItem;
  const action = button.dataset.linkAction;
  if (action === 'edit') {
    link.editing = id;
    linkRenderBanner();
    $('link-banner').querySelector(`[data-link-item="${CSS.escape(id)}"] textarea`)?.focus();
    return;
  }
  try {
    if (action === 'save') {
      link.status = await linkCall(`/queue/${id}/edit`, { text: row.querySelector('textarea').value });
      link.editing = null;
      announce('Saved. It still waits to send.');
    } else {
      link.status = await linkCall(`/queue/${id}/delete`, {});
      if (link.editing === id) link.editing = null;
      announce('Deleted. It won’t be sent.');
    }
  } catch (error) {
    announce(error.message);
  }
  linkRender();
}

// ---------- Settings card ----------

export function linkSettingsHtml() {
  return `<div class="settings-card" id="link-card" data-settings-anchor="linked-laptops" data-section-icon="laptop">
    <fieldset class="settings-fieldset lan-settings" aria-describedby="link-status">
      <legend class="settings-label">Linked laptops</legend>
      <p class="settings-hint">Open the Orcs on your other computers while they share a network with this one. The badge at the top switches this window between them.</p>
      <orc-switch class="settings-check cp-power" id="set-link" label="Link with my other computers"></orc-switch>
      <p class="settings-note" id="link-status" role="status" aria-live="polite">Checking the linked laptops…</p>
      <div class="settings-field" id="link-run-list" hidden>
        <span>Run list</span>
        <orc-segmented id="link-mode" label="Run list" value="combined">
          <button type="button" value="combined">Combined (default)</button>
          <button type="button" value="separate">Separate</button>
        </orc-segmented>
        <p class="settings-hint">See runs from all linked laptops in one list. Choose Separate to view one laptop at a time.</p>
      </div>
      <ul id="link-laptops" class="orc-machines link-laptops" aria-label="Linked laptops"></ul>
      <section id="link-pair" class="link-pair" aria-labelledby="link-pair-title" hidden>
        <h3 id="link-pair-title" class="link-pair-title">Link a laptop</h3>
        <p class="settings-note" id="link-account" hidden></p>
        <button type="button" id="link-find" class="settings-btn-inline">Find Orcs on this Wi-Fi</button>
        <ul id="link-found" class="link-found" aria-label="Orcs on this Wi-Fi"></ul>
        <div id="link-confirm" class="link-confirm" hidden>
          <p class="settings-hint" id="link-confirm-hint"></p>
          <label class="settings-field"><span>Code shown on the other laptop</span>
            <orc-input type="text" id="link-code" autocomplete="off" aria-label="Code shown on the other laptop"></orc-input>
          </label>
          <label class="settings-field"><span>Name this laptop</span>
            <orc-input type="text" id="link-self-name" aria-label="Name this laptop" placeholder="Personal"></orc-input>
          </label>
          <label class="settings-field"><span>Name the other laptop</span>
            <orc-input type="text" id="link-peer-name" aria-label="Name the other laptop" placeholder="Work"></orc-input>
          </label>
          <div class="lan-actions">
            <button type="button" id="link-confirm-go" class="settings-btn-inline">Link laptops</button>
            <button type="button" id="link-confirm-cancel" class="settings-btn-inline">Cancel</button>
          </div>
        </div>
      </section>
      <p class="settings-note" id="link-action-status" role="status"></p>
    </fieldset>
  </div>`;
}

function linkRenderSettings() {
  const note = $('link-status');
  if (!note) return;
  const status = link.status;
  const peers = linkPeers(status);
  note.textContent = linkStatusText(status);
  note.className = `settings-note${status?.error ? ' error' : status?.enabled && peers.some(peer => peer.online) ? ' ok' : ''}`;
  const account = linkAccountText(status);
  $('link-account').hidden = !account;
  $('link-account').textContent = account;
  $('link-account').className = `settings-note${['unsupported', 'error'].includes(status?.account?.state) ? ' error' : ''}`;
  const toggle = $('set-link');
  if (toggle && document.activeElement !== toggle) toggle.checked = !!status?.enabled;
  // The switch has no disabled property of its own, only the attribute.
  if (toggle) toggle.toggleAttribute('disabled', !status?.eligible);
  $('link-pair').hidden = !(status?.enabled && status.viewing === 'self');
  $('link-pair-title').textContent = peers.length ? 'Link another laptop' : 'Link a laptop';
  if (!peers.some(peer => (peer.id ?? '') === link.unlinking)) link.unlinking = null;
  $('link-run-list').hidden = !peers.length || !status?.runList || !!status.localOnly;
  if (status?.runList && $('link-mode').value !== status.runList) $('link-mode').value = status.runList;
  if (link.aliasTarget && $('link-alias') && (link.aliasTarget === 'self' || peers.some(peer => peer.id === link.aliasTarget))) return;
  linkPaint($('link-laptops'), linkLaptopsHtml(linkLaptopCards(status)));
}

function linkRenderFound() {
  const list = $('link-found');
  if (!list) return;
  list.innerHTML = link.found.length
    ? link.found.map((orc, index) => {
      const offer = linkFoundAction(orc);
      const buttons = [
        offer.action ? `<button type="button" class="settings-btn-inline" data-link-pick="${index}" data-link-via="${esc(offer.action)}">${esc(offer.label)}</button>` : '',
        offer.fallbackAction ? `<button type="button" class="settings-btn-inline" data-link-pick="${index}" data-link-via="${esc(offer.fallbackAction)}">${esc(offer.fallbackLabel)}</button>` : '',
      ].filter(Boolean).join('');
      return `<li><span class="link-found-name"><span translate="no">${esc(orc.name)}</span> <span class="settings-note">${esc(offer.note)}</span></span>
        ${buttons ? (offer.fallbackAction ? `<span class="lan-actions">${buttons}</span>` : buttons) : ''}</li>`;
    }).join('')
    : '<li class="settings-note">No other Orc found. Turn on “Link with my other computers” on it, then look again.</li>';
}

function linkSetActionStatus(status, text, isError = false) {
  status.className = isError ? 'settings-note error' : 'settings-note';
  status.textContent = text;
}

async function linkFind(status) {
  linkSetActionStatus(status, 'Looking for Orcs on this Wi-Fi…');
  try {
    link.found = (await linkCall('/discover')).found || [];
    linkSetActionStatus(status, '');
  } catch (error) {
    link.found = [];
    linkSetActionStatus(status, error.message, true);
  }
  linkRenderFound();
}

async function saveDisplay(change) {
  const statusEl = $('link-action-status');
  try {
    const previousMode = link.status?.runList;
    const status = await linkCall('/display', change);
    ++refreshRevision;
    clearTimeout(link.timer);
    link.timer = setTimeout(linkRefresh, LINK_POLL_MS);
    link.status = status;
    link.aliasTarget = null;
    if (statusEl) linkSetActionStatus(statusEl, '');
    linkRender();
    if (change.runList && change.runList !== previousMode && status.viewing === 'peer') {
      window.dispatchEvent(new Event('orc-link-mode-changed'));
    }
    return true;
  } catch (error) {
    if (statusEl && change.localOnly === undefined) linkSetActionStatus(statusEl, error.message, true);
    else showToast(error.message);
    linkRenderSettings();
    return false;
  }
}

async function linkSettingsClick(event) {
  const status = $('link-action-status');
  const alias = event.target.closest('[data-link-alias]');
  if (alias) {
    link.aliasTarget = alias.dataset.linkAlias;
    link.unlinking = null;
    linkSetActionStatus(status, '');
    linkPaint($('link-laptops'), linkLaptopsHtml(linkLaptopCards(link.status)));
    $('link-alias').focus();
    return;
  }
  const save = event.target.closest('[data-alias-save]');
  if (save || event.target.closest('[data-alias-cancel]')) {
    const target = link.aliasTarget;
    if (save && !await saveDisplay({ target, alias: $('link-alias').value })) return;
    link.aliasTarget = null;
    linkSetActionStatus(status, '');
    linkRenderSettings();
    $('link-laptops').querySelector(`[data-link-alias="${CSS.escape(target)}"]`)?.focus();
    return;
  }
  if (event.target.closest('#link-find')) return linkFind(status);
  const pick = event.target.closest('[data-link-pick]');
  if (pick) {
    const orc = link.found[Number(pick.dataset.linkPick)];
    const via = pick.dataset.linkVia || linkFoundAction(orc).action;
    if (via === 'account') {
      linkSetActionStatus(status, `Linking with ${orc.name}…`);
      try {
        link.status = await linkCall('/link-account', { host: orc.host, port: orc.port, fp: orc.fp });
      } catch (error) {
        linkSetActionStatus(status, error.message, true);
        if (error.code === 'peer_untrusted' && !orc.offerCode) {
          link.found = link.found.map(found => (found === orc ? { ...found, offerCode: true } : found));
          linkRenderFound();
        }
        return;
      }
      linkSetActionStatus(status, `Linked with ${orc.name}. Use the badge at the top to switch.`);
      link.found = link.found.map(found => (found === orc ? { ...found, linked: true, offerCode: false } : found));
      linkRenderFound();
      linkRender();
      return;
    }
    linkSetActionStatus(status, `Asking ${orc.name} for a code…`);
    try {
      await linkCall('/request-code', { host: orc.host, port: orc.port, name: link.status?.original || link.status?.selfName || '' });
    } catch (error) {
      linkSetActionStatus(status, error.message, true);
      return;
    }
    link.pairing = orc;
    linkSetActionStatus(status, '');
    $('link-confirm').hidden = false;
    $('link-confirm-hint').textContent = `${orc.name} now shows a code. Type it here and name both laptops.`;
    $('link-self-name').value = link.status?.original || link.status?.selfName || '';
    $('link-peer-name').value = orc.name;
    $('link-code').focus();
    return;
  }
  if (event.target.closest('#link-confirm-cancel')) {
    link.pairing = null;
    $('link-confirm').hidden = true;
    return;
  }
  if (event.target.closest('#link-confirm-go') && link.pairing) {
    linkSetActionStatus(status, 'Linking…');
    const name = $('link-peer-name').value;
    try {
      link.status = await linkCall('/confirm', {
        host: link.pairing.host, port: link.pairing.port, code: $('link-code').value,
        name: $('link-self-name').value, peerName: name,
      });
    } catch (error) {
      linkSetActionStatus(status, error.message, true);
      return;
    }
    const paired = link.pairing;
    link.pairing = null;
    link.found = link.found.map(found => (found === paired ? { ...found, linked: true, offerCode: false } : found));
    $('link-confirm').hidden = true;
    linkSetActionStatus(status, `Linked with ${name.trim()}. Use the badge at the top to switch.`);
    linkRenderFound();
    linkRender();
    return;
  }
  if (event.target.closest('[data-link-unlink-cancel]')) {
    const key = link.unlinking;
    link.unlinking = null;
    linkRenderSettings();
    $('link-laptops').querySelector(`[data-link-unlink="${CSS.escape(key ?? '')}"]`)?.focus();
    return;
  }
  const unlink = event.target.closest('[data-link-unlink]');
  if (unlink) {
    const key = unlink.dataset.linkUnlink;
    const id = key || undefined;
    const peer = linkPeers(link.status).find(laptop => (laptop.id ?? '') === key);
    const name = peer?.name || 'the other laptop';
    if (link.unlinking !== key || !peer) {
      link.unlinking = key;
      linkSetActionStatus(status, '');
      linkRenderSettings();
      $('link-laptops').querySelector(`[data-link-unlink="${CSS.escape(key)}"]`)?.focus();
      return;
    }
    try {
      const result = await linkCall('/unlink', id === undefined ? {} : { peer: id });
      link.status = result;
      linkSetActionStatus(status, `Unlinked ${name}. ${result.dropped ? `Dropped ${result.dropped} unsent item${result.dropped === 1 ? '' : 's'}.` : 'Nothing was waiting to send.'}`);
    } catch (error) {
      linkSetActionStatus(status, error.message, true);
    }
    link.unlinking = null;
    link.found = [];
    linkRenderFound();
    linkRender();
  }
}

export function wireLinkSettings() {
  const card = $('link-card');
  if (!card) return;
  link.aliasTarget = null;
  $('link-mode').addEventListener('change', event => saveDisplay({ runList: event.target.value }));
  card.addEventListener('keydown', event => {
    if (event.target.id !== 'link-alias' || !['Enter', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    card.querySelector(event.key === 'Enter' ? '[data-alias-save]' : '[data-alias-cancel]').click();
  });
  card.addEventListener('click', linkSettingsClick);
  card.addEventListener('click', linkSyncClick);
  card.addEventListener('click', linkFixClick);
  $('set-link').addEventListener('change', async event => {
    try {
      link.status = await linkCall('/enable', { enabled: event.target.checked });
    } catch (error) {
      $('link-action-status').textContent = error.message;
    }
    linkRefresh();
  });
  linkRenderSettings();
  linkRefresh();
}

// Whether the first look at the links has come back, so the badge is final.
export const linkChecked = () => link.checked;

// ---------- boot ----------

const versionWarning = $('orc-version-warning');
const versionPanel = $('orc-versions');
versionWarning?.addEventListener('click', () => linkVersionsOpen(versionPanel.hidden));
versionPanel?.addEventListener('click', linkSyncClick);
versionPanel?.addEventListener('click', linkFixClick);
window.addEventListener('orc-plugin-status', linkRenderVersionWarning);
window.addEventListener('orc-desktop-update', linkRenderVersionWarning);
window.addEventListener('orc-cli-compat', linkRenderVersionWarning);
linkRenderVersionWarning();
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !versionPanel || versionPanel.hidden) return;
  event.stopPropagation();
  linkVersionsOpen(false);
  versionWarning.focus();
}, true);
document.addEventListener('pointerdown', event => {
  if (versionPanel && !versionPanel.hidden && !versionPanel.contains(event.target) && !versionWarning.contains(event.target)) {
    linkVersionsOpen(false);
  }
});

async function linkMenuItemClick(event) {
  if (event.target.closest?.('[data-link-local-only]')) {
    const model = linkSwitchModel(link.status);
    if (model?.localOnly === undefined || link.savingLock) return;
    link.savingLock = true;
    const localOnly = !model.localOnly;
    if (await saveDisplay({ localOnly })) {
      announce(localOnly ? 'Hide other computers' : 'Computer switching enabled');
      try { localStorage.setItem('orc.linkChanged', String(Date.now())); } catch {}
    }
    link.savingLock = false;
    return;
  }
  const toggle = event.target.closest?.('[data-link-hide]');
  if (toggle) {
    // Run on the slotted container so preventDefault/stopPropagation fires
    // before <orc-menu>'s own click listener closes the menu.
    event.preventDefault();
    event.stopPropagation();
    if (toggle.disabled) return;
    const id = toggle.dataset.linkHide;
    const laptop = linkSwitchModel(link.status)?.menu?.find(entry => entry.id === id);
    if (!laptop || !laptop.canHide) return;
    const nextHidden = !laptop.hidden;
    if (await saveDisplay({ target: id, hidden: nextHidden })) {
      announce(`${laptop.name} ${nextHidden ? 'hidden from' : 'shown in'} sidebar`);
    }
    return;
  }
  const modeBtn = event.target.closest?.('[data-link-mode]');
  if (modeBtn) {
    const mode = modeBtn.dataset.linkMode;
    if (mode !== link.status?.runList && await saveDisplay({ runList: mode })) {
      announce(`Run list: ${mode === 'combined' ? 'Combined' : 'Separate'}`);
    }
  }
}

let linkMenuPointer = null;

function linkMenuFocusItem(item) {
  const menu = $('link-menu');
  if (!menu?.open || !item || item.disabled || item.getAttribute('aria-disabled') === 'true') return;
  for (const entry of menu.querySelectorAll('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')) {
    entry.tabIndex = entry === item ? 0 : -1;
  }
  item.focus({ preventScroll: true });
}

function linkMenuPointerMove(event) {
  if (event.pointerType === 'touch') return;
  const point = { x: event.clientX, y: event.clientY };
  const samePoint = linkMenuPointer && linkMenuPointer.x === point.x && linkMenuPointer.y === point.y;
  linkMenuPointer = point;
  if (samePoint) return;
  const item = event.target.closest?.('button[role="menuitemradio"], [data-link-local-only]');
  if (!item || item === document.activeElement) return;
  linkMenuFocusItem(item);
}

const linkMenu = $('link-menu');
const linkMenuItems = $('link-menu-items');
registerLinkModeSetter(async mode => {
  if (mode !== link.status?.runList && await saveDisplay({ runList: mode })) {
    announce(`Run list: ${mode === 'combined' ? 'Combined' : 'Separate'}`);
  }
});
linkMenuItems?.addEventListener('click', linkMenuItemClick);
linkMenuItems?.addEventListener('pointermove', linkMenuPointerMove);
linkMenu?.addEventListener('click', linkMenuPick);
linkMenu?.addEventListener('open', () => {
  refreshLaptopMenu(true);
  paintLaptopIndicators();
});
linkMenu?.addEventListener('close', () => {
  linkMenuPointer = null;
  refreshLaptopMenu(false);
});
document.addEventListener('orc:inbox-unread', reportInbox);
for (const type of ['orc:runs', 'orc:settled-changed', 'orc:linked-runs', 'orc:laptop-menu', 'orc:inbox-unread']) {
  document.addEventListener(type, paintLaptopIndicators);
}
for (const type of ['pointerover', 'focusin']) linkMenu?.addEventListener(type, linkMenuWarm);

if ($('link-switch')) {
  const button = $('link-switch');
  // Each laptop uses a different port, so bring the source ID across on
  // arrival and keep it through reloads in this tab.
  let previous = window.orcLaptopArrival?.from;
  const remember = id => {
    if (typeof id !== 'string' || !id) return;
    previous = id;
    try { sessionStorage.setItem('orc.previousLaptop', id); } catch {}
  };
  if (previous) remember(previous);
  else {
    try { previous = sessionStorage.getItem('orc.previousLaptop'); } catch {}
  }
  laptopArrival?.then(payload => remember(payload?.from));
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || !shortcutMatches('switch-computer', event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat && !document.documentElement.dataset.laptopSwitch) openComputerPicker();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || !shortcutMatches('previous-laptop', event)) return;
    const model = linkSwitchModel(link.status);
    if (!model) return;
    event.preventDefault();
    if (event.repeat || document.documentElement.dataset.laptopSwitch) return;
    if (model.localOnly) return showToast(LOCAL_ONLY_HINT);
    if (!model.menu) return button.click();
    const others = model.menu.filter(item => !item.current && item.href);
    const target = others.find(item => item.id === previous)
      || others.find(item => !item.asleep) || others[0];
    if (target) switchLaptop(target);
  });
  for (const type of ['pointerenter', 'focus', 'pointerdown']) button.addEventListener(type, linkWarm);
  button.addEventListener('click', () => {
    const model = linkSwitchModel(link.status, true);
    switchLaptop(model?.menu.find(laptop => !laptop.current));
  });
  // Back from the other laptop restores this page as it was left, mid-switch.
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    resetLaptopSwitch();
    linkRefresh();
  });
  $('link-code-cancel')?.addEventListener('click', async () => {
    $('link-code-dialog').close();
    try { await linkCall('/cancel-incoming', {}); } catch {}
  });
  const url = new URL(location.href);
  if (url.searchParams.has('orc-local-only')) {
    url.searchParams.delete('orc-local-only');
    history.replaceState(history.state, '', url);
    showToast(LOCAL_ONLY_HINT);
  }
  window.addEventListener('storage', event => {
    if (event.key === 'orc.linkChanged') linkRefresh();
  });
  linkRefresh();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) linkRefresh(); });
}
