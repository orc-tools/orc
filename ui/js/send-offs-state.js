export const SEND_OFFS_ENABLED_KEY = 'orcSendOffsEnabled';
const SEND_OFFS_CHANGED = 'orc-send-offs-changed';

let onDisabledHook = null;
export function setSendOffsDisabledHook(fn) {
  onDisabledHook = fn;
}

function readSendOffsEnabled() {
  try { return localStorage.getItem(SEND_OFFS_ENABLED_KEY) === '1'; }
  catch { return false; }
}

export const sendOffsEnabled = () => readSendOffsEnabled();

export function onSendOffsChange(listener, { signal } = {}) {
  window.addEventListener(SEND_OFFS_CHANGED, listener, { signal });
}

export function setSendOffsEnabled(enabled) {
  const on = Boolean(enabled);
  const was = sendOffsEnabled();
  try {
    if (on) localStorage.setItem(SEND_OFFS_ENABLED_KEY, '1');
    else localStorage.removeItem(SEND_OFFS_ENABLED_KEY);
  } catch {}
  if (!on) onDisabledHook?.();
  if (on !== was) window.dispatchEvent(new Event(SEND_OFFS_CHANGED));
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', event => {
    if (event.key !== SEND_OFFS_ENABLED_KEY) return;
    if (!sendOffsEnabled()) onDisabledHook?.();
    window.dispatchEvent(new Event(SEND_OFFS_CHANGED));
  });
}
