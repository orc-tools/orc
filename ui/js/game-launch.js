import { preloadLiveStream } from './assets-stream-player.js';
import { captureFps, isLiveSession } from './assets-streams.js';

// Shared by the standalone Ship bar and the app-wide command palette.
export async function gameCatalog(runId) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/streams/catalog`, { cache: 'no-store' });
  if (!response.ok || response.headers.has('X-Orc-Link-Offline')) throw new Error('Cannot reach the game host. Reconnect and try again.');
  const catalog = await response.json();
  if (catalog.error) throw new Error(catalog.error);
  return catalog;
}

export function botTarget(launch, targets) {
  // Older launches only name the scene. Accept a title match only when unique.
  const matches = targets.filter(target => target.liveBot === true && (launch.streamTarget
    ? target.id === launch.streamTarget : target.title === launch.title));
  return matches.length === 1 ? matches[0].id : null;
}

export async function playGame(runId, launch) {
  const response = await fetch(`/runs/${encodeURIComponent(runId)}/worktree-launch`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ command: launch.command }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Could not start ${launch.title}.`);
  return { type: 'orc-open-terminal-tab', runId, index: result.terminalTab,
    herdrTab: result.herdrTab, warning: result.warning, launchTitle: launch.title };
}

export async function openBotViewer(runId, target, catalog) {
  const selected = Number(sessionStorage.getItem('orcCaptureFps:' + runId));
  if (window === window.top) preloadLiveStream();
  const session = await requestStream(runId, target, captureFps(catalog.defaults, selected), true);
  if (!session.liveOnly || !isLiveSession(session, runId, target)) throw new Error('The game host could not start a live bot.');
  window.top.document.dispatchEvent(new CustomEvent('orc-watch-session', { detail: session }));
  window.top.location.href = `/#${encodeURIComponent(runId)}/__game_assets__`;
}

export async function requestStream(runId, target, fps, liveOnly = false) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/streams/start`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target, fps, ...(liveOnly && { liveOnly: true }) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.session) throw new Error(data?.error || 'Could not start stream.');
  return data.session;
}
