// Shared GitHub CLI (gh) status fetcher and sign-in/check actions for
// #welcome and Settings → Integrations.

export const GITHUB_CLI_GUIDE = 'https://cli.github.com';

let githubSnapshot = null;

export function githubCliSnapshot() {
  return githubSnapshot;
}

export function githubCliState(github) {
  if (!github) return 'checking';
  if (!github.installed) return 'missing';
  if (github.login) return 'ready';
  if (github.signingIn) return 'signingIn';
  return 'signin';
}

export function githubCliInstallCommand(github) {
  return github?.install?.command || 'brew install gh';
}

function publishGithubCli(github) {
  githubSnapshot = github || null;
  document.dispatchEvent(new CustomEvent('orc:github-cli', { detail: githubSnapshot }));
  return githubSnapshot;
}

export async function loadGithubCli(refresh = false) {
  const response = await fetch(`/api/integrations${refresh ? '?refresh=1' : ''}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Couldn’t check GitHub CLI (${response.status}).`);
  const data = await response.json();
  return publishGithubCli(data?.github || null);
}

export async function postGithubCliAction(action) {
  const response = await fetch('/api/integrations/github', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `GitHub CLI action failed (${response.status}).`);
  publishGithubCli(data?.github || null);
  return data;
}
