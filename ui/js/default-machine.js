// Shared normalization and matching for a project's Default machine setting.
// Mirrors default_machine() in ui/project_settings.py.

const MAX_MACHINE_ID = 128;
const MAX_MACHINE_NAME = 120;

function cleanToken(value, limit) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (!text || text.length > limit || /[\u0000-\u001f]/.test(text)) return '';
  return text;
}

export function normalizeDefaultMachine(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.kind === 'computer') {
    const id = cleanToken(raw.id, MAX_MACHINE_ID);
    if (!id) return null;
    const name = cleanToken(raw.name, MAX_MACHINE_NAME) || id;
    return { kind: 'computer', id, name };
  }
  if (raw.kind === 'cloud') {
    const harness = cleanToken(raw.harness, MAX_MACHINE_ID);
    if (!harness) return null;
    const label = cleanToken(raw.label, MAX_MACHINE_NAME) || harness;
    const hostId = cleanToken(raw.hostId, MAX_MACHINE_ID);
    const hostName = cleanToken(raw.hostName, MAX_MACHINE_NAME);
    return {
      kind: 'cloud',
      harness,
      label,
      ...(hostId ? { hostId } : {}),
      ...(hostName ? { hostName } : {}),
    };
  }
  return null;
}

export function projectDefaultMachine(entry) {
  return normalizeDefaultMachine(entry?.defaultMachine);
}

export function writeProjectDefaultMachine(base, choice) {
  if (!base || typeof base !== 'object') return;
  const normalized = normalizeDefaultMachine(choice);
  if (normalized) base.defaultMachine = normalized;
  else delete base.defaultMachine;
}

export function encodeDefaultMachine(choice) {
  const normalized = normalizeDefaultMachine(choice);
  return normalized ? JSON.stringify(normalized) : '';
}

export function decodeDefaultMachine(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    return normalizeDefaultMachine(JSON.parse(value));
  } catch {
    return null;
  }
}

export function defaultMachineTargetId(choice) {
  if (!choice || typeof choice !== 'object') return '';
  if (choice.kind === 'cloud') return choice.hostId || '';
  if (choice.kind === 'computer') return choice.id || '';
  return '';
}

export function defaultMachineIsLocal(choice, selfId = null) {
  const target = defaultMachineTargetId(choice);
  if (!target || target === 'self') return true;
  return Boolean(selfId && target === selfId);
}

export function defaultMachineMatchesComputer(choice, computer, selfId = null) {
  if (!choice || !computer) return false;
  const target = defaultMachineTargetId(choice);
  if (!target || target === 'self') return Boolean(computer.current);
  if (computer.peerId && computer.peerId === target) return true;
  if (computer.id === target) return true;
  if (computer.current && selfId && target === selfId) return true;
  return false;
}

export function defaultMachineSame(a, b) {
  const left = normalizeDefaultMachine(a);
  const right = normalizeDefaultMachine(b);
  if (!left && !right) return true;
  if (!left || !right || left.kind !== right.kind) return false;
  if (left.kind === 'computer') return left.id === right.id;
  return left.harness === right.harness && (left.hostId || '') === (right.hostId || '');
}

export function defaultMachineLabel(choice, laptops = [], selfId = null) {
  const normalized = normalizeDefaultMachine(choice);
  if (!normalized) return '';
  if (normalized.kind === 'cloud') return normalized.label || normalized.harness;
  const matched = Array.isArray(laptops)
    ? laptops.find(item => defaultMachineMatchesComputer(normalized, item, selfId))
    : null;
  return matched?.name || normalized.name || normalized.id;
}

export function defaultMachineHostLabel(choice, laptops = [], selfId = null, selfName = '') {
  const normalized = normalizeDefaultMachine(choice);
  if (!normalized || normalized.kind !== 'cloud') return '';
  const matched = Array.isArray(laptops)
    ? laptops.find(item => defaultMachineMatchesComputer(normalized, item, selfId))
    : null;
  return matched?.name || normalized.hostName || (defaultMachineIsLocal(normalized, selfId) ? selfName : '') || 'this computer';
}

export function defaultMachineHintText(choice, { laptops = [], selfId = null, selfName = '', unavailable = '' } = {}) {
  const normalized = normalizeDefaultMachine(choice);
  if (!normalized) {
    return 'Choose where new runs start for this project. Ask each time opens the computer picker when a project is on more than one computer.';
  }
  if (unavailable) {
    return `${unavailable} Choose “Ask each time” to clear the default.`;
  }
  if (normalized.kind === 'cloud') {
    const host = defaultMachineHostLabel(normalized, laptops, selfId, selfName);
    return `New runs use ${normalized.label} on ${host}. Choose “Ask each time” to clear the default.`;
  }
  const target = defaultMachineLabel(normalized, laptops, selfId);
  return `New runs use ${target}. Choose “Ask each time” to clear the default.`;
}

// Resolve a saved defaultMachine entry for a project path from config.repos.
export function defaultMachineForPath(config, projectPath, normFn = value => String(value || '')) {
  const repos = config?.repos;
  if (!repos || typeof repos !== 'object' || !projectPath) return null;
  const target = normFn(projectPath);
  const merged = {};
  for (const [key, value] of Object.entries(repos)) {
    if (value && typeof value === 'object' && normFn(key) === target) {
      Object.assign(merged, value);
    }
  }
  return projectDefaultMachine(merged);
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

// Where a run can go when the project's default machine cannot take it: the
// project's other reachable copies, this computer first. A cloud default that
// failed still leaves its own computer free to run without the cloud.
export function defaultMachineFallbacks(copies, choice, { selfId = null, localOnly = false } = {}) {
  return copies
    .filter(({ computer, unavailable }) => computer.current
      || (!localOnly && !unavailable && !computer.asleep && !computer.connect))
    .filter(({ computer }) => choice?.kind !== 'computer' || !defaultMachineMatchesComputer(choice, computer, selfId))
    .sort((a, b) => Number(Boolean(b.computer.current)) - Number(Boolean(a.computer.current)));
}

export function sortSwitchProjectRows(rows) {
  return [...rows].sort((a, b) =>
    (b.lastRun || 0) - (a.lastRun || 0)
    || a.label.localeCompare(b.label)
    || a.optionKey.localeCompare(b.optionKey));
}
