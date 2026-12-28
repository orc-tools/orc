// The GitHub CLI's (gh) sign-in and check, for Settings → Account and any
// dialog that needs GitHub.
export async function postGithubCliAction(action) {
  const response = await fetch('/api/integrations/github', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `GitHub CLI action failed (${response.status}).`);
  return data;
}
