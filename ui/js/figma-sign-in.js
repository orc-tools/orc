// One login's Figma sign-in in words, the same in Settings, Chat's card and the
// Design tab: a tone, what it is, and what to do about it.
export function signInWords({ state, error, canConnect = true }) {
  if (state === 'connected') return { tone: 'ok', label: 'Connected', error };
  if (state === 'waiting') return { tone: 'warn', label: 'Waiting for your browser', note: 'Approve it in the browser window that opened.' };
  if (state === 'terminal') return { tone: 'warn', label: 'Waiting for Terminal', note: 'Sign in to Figma in the Terminal window that opened.' };
  if (state === 'failed') return { tone: 'warn', label: 'Not connected', error: error || 'Figma did not finish signing in. Try again.' };
  if (state === 'lapsed') return { tone: 'warn', label: 'Signed out', note: 'Figma asked this login to sign in again.', error };
  if (!canConnect) return { tone: 'muted', label: 'Set up in the agent', note: 'Add Figma’s server to this agent yourself.' };
  return { tone: 'muted', label: 'Not connected' };
}
