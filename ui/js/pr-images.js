// A private repository's pictures only load for a signed-in github.com
// session, which Orc's page never has, so Orc's server reads them with gh's
// token. ui/run_pull_request.py (_asset_request_url) accepts the same links.
const ATTACHMENT_RE = /^https:\/\/github\.com\/user-attachments\/assets\/[0-9a-fA-F-]{36}$/;
const REPO_IMAGE_RE = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:blob|raw)\/(?:[\w.@+~-]|%20|\/)+\.(?:png|jpe?g|gif|webp)(?:\?raw=(?:true|1))?$/i;

// Whether `src` is a GitHub attachment, or a picture committed to the
// repository of the pull request at `prUrl`.
export function isPrImage(src, prUrl) {
  if (ATTACHMENT_RE.test(src)) return true;
  const repository = REPO_IMAGE_RE.exec(src)?.[1].toLowerCase();
  return !!repository && !src.includes('..') && String(prUrl || '').toLowerCase().startsWith(`https://github.com/${repository}/pull/`);
}

// `src` read through `endpoint`, or as it is when anyone can load it.
export function prImageUrl(src, prUrl, endpoint) {
  return isPrImage(src, prUrl) ? `${endpoint}?${new URLSearchParams({ url: prUrl, src })}` : src;
}
