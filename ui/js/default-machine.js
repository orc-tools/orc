// A computer advertises its last deliberate choice. Older peers report one per project.
export function lastChosenComputer(catalogs) {
  let latest = 0;
  let chosen;
  for (const { computer, projects } of catalogs) {
    for (const project of projects) {
      const stamp = project?.lastPicked;
      if (Number.isFinite(stamp) && stamp > latest) {
        latest = stamp;
        chosen = computer;
      }
    }
  }
  return chosen;
}

// Run history distinguishes checkouts only within the chosen computer.
export function latestProjectCopy(copies, preferredId) {
  return copies.filter(copy => !copy.unavailable && !copy.computer.asleep && !copy.computer.connect)
    .sort((a, b) => Number(b.computer.id === preferredId) - Number(a.computer.id === preferredId)
      || Number(Boolean(b.computer.current)) - Number(Boolean(a.computer.current))
      || String(a.computer.id).localeCompare(String(b.computer.id))
      || (b.project.lastRun || 0) - (a.project.lastRun || 0))[0];
}

// Find the matching cloud harness mode for a local (agent, model) pair, or null.
export function cloudModeForSelection(harness, agent, model) {
  const modes = Array.isArray(harness?.modes) ? harness.modes : [];
  if (!modes.length) return null;
  if (agent === harness.id) {
    return modes.find(mode => mode.id === model) || modes[0] || null;
  }
  if (model) {
    return modes.find(mode => mode.agent === agent && mode.model === model) || null;
  }
  if (agent) {
    return modes.find(mode => mode.agent === agent) || null;
  }
  return modes[0] || null;
}

export function sortSwitchProjectRows(rows) {
  return [...rows].sort((a, b) =>
    (b.lastRun || 0) - (a.lastRun || 0)
    || a.label.localeCompare(b.label)
    || a.optionKey.localeCompare(b.optionKey));
}
