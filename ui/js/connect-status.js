// What Orc knows about this machine's Connect account, shared by Settings,
// Swarm, the pairing prompt and Connect Admin. Only the machine Orc
// runs on can read it: the server answers 403 to everything else.

let snapshot;
let owner = false;
// Reads are numbered in the order they were asked for: the last one shown, and
// the last one asked for before a change was saved.
let asked = 0;
let shown = 0;
let changed = 0;
export const cloudAccountStatus = () => snapshot;
// One failed read says nothing about who is signed in, so it changes nothing here.
export const connectOwner = () => owner;

export async function connectApi(path = '', body) {
  const response = await fetch('/api/connect' + path, body === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Connect could not finish (${response.status}).`);
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

export function publishCloud(status, read = 0) {
  if (!read) changed = asked;
  shown = read || asked;
  snapshot = status;
  if (!status.unavailable || status.hostOnly) owner = Boolean(status.signedIn && status.owner);
  document.dispatchEvent(new CustomEvent('orc:cloud-account', { detail: status }));
  return status;
}

export async function loadCloud() {
  const read = ++asked;
  let status;
  try { status = await connectApi(); } catch (error) {
    status = { hostOnly: error.status === 403, unavailable: true, error: error.message };
  }
  // A change was saved meanwhile, so this may be how things were before it.
  if (read <= changed) return loadCloud();
  return read > shown ? publishCloud(status, read) : snapshot;
}

export async function syncSwarmProfiles() {
  return publishCloud(await connectApi('/sync-now', {}));
}
