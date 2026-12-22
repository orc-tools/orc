// Catalog and start responses can also describe a finished, saved take.
export function isLiveSession(session, runId, targetId = session?.target) {
  return Boolean(session?.sessionId && session.runId === runId && session.target === targetId
    && !session.cached && (session.state === 'starting' || session.state === 'live'));
}

export function captureFps(defaults, selected) {
  const options = defaults?.fpsOptions || [defaults?.fps || 30];
  if (options.includes(selected)) return selected;
  if (options.includes(60)) return 60;
  return options.includes(defaults?.fps) ? defaults.fps : options[0] || 30;
}
