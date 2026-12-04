// Pure helpers and shared in-memory cache for matching a run's diff images
// against images embedded in its PR body (local draft or GitHub description).
// Kept free of imports and DOM access so Node unit tests import it directly.

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const BLANK_LINE = /\r?\n[ \t]*\r?\n/;
const LINK_REF_DEF = /^[ \t]{0,3}\[([^\]]+)\]:[ \t]*(?:<([^>\n]+)>|([^\s]+))/gm;
const INLINE_IMAGE = /!\[(?:\\.|[^\]\\])*\]\(\s*(?:<([^>\n]+)>|((?:\\.|[^()\s]|\([^()]*\))+))(?:\s+(?:"[^\n]*?"|'[^\n]*?'|\([^\n]*?\)))?\s*\)/g;
const REF_IMAGE = /!\[((?:\\.|[^\]\\])*)\]\[([^\]]*)\]/g;
const SHORTCUT_IMAGE = /!\[((?:\\.|[^\]\\])+)\](?!\s*[\[(])/g;
const RAW_IMG_TAG = /<img\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const HTML_ATTR = /\b([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
const GITHUB_PR_URL = /^https:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/pull\/\d+(?:[/?#]|$)/i;
const MD_ESCAPE = /\\([\\`*_{}[\]()#+\-.!])/g;

const HTML_ENTITIES = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
};

function decodeHtmlAttr(value) {
  return String(value || '').replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity) => {
    const lower = entity.toLowerCase();
    if (lower in HTML_ENTITIES) return HTML_ENTITIES[lower];
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    return full;
  });
}

function unescapeMarkdownDest(dest) {
  return String(dest || '').replace(MD_ESCAPE, '$1');
}

function normalizeRefLabel(label) {
  return String(label || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function safeDecodeURIComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function stripFencedCode(text) {
  const lines = String(text ?? '').split(/(\r?\n)/);
  const kept = [];
  let fence = null;
  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i];
    const ending = lines[i + 1] || '';
    if (!fence) {
      const match = FENCE_OPEN.exec(line);
      if (match && (match[1][0] === '~' || !match[2].includes('`'))) {
        fence = [match[1][0], match[1].length];
        kept.push(ending);
        continue;
      }
      kept.push(line, ending);
    } else {
      const [char, length] = fence;
      const closeRe = new RegExp(`^ {0,3}${char}{${length},}[ \\t]*$`);
      if (closeRe.test(line)) fence = null;
      kept.push(ending);
    }
  }
  return kept.join('');
}

export function stripCodeAndComments(text) {
  const stripped = stripFencedCode(text);
  const out = [];
  let index = 0;
  const length = stripped.length;
  while (index < length) {
    if (stripped.startsWith('<!--', index)) {
      const end = stripped.indexOf('-->', index + 4);
      if (end !== -1) {
        const chunk = stripped.slice(index, end + 3);
        out.push(chunk.replace(/[^\n]/g, ' '));
        index = end + 3;
        continue;
      }
    }
    if (stripped[index] === '`') {
      let ticks = index;
      while (ticks < length && stripped[ticks] === '`') ticks++;
      const runLen = ticks - index;
      BLANK_LINE.lastIndex = ticks;
      const tail = stripped.slice(ticks);
      const blankMatch = BLANK_LINE.exec(tail);
      const limit = blankMatch ? ticks + blankMatch.index : length;
      let probe = ticks;
      let closed = -1;
      while (probe < limit) {
        if (stripped[probe] === '`') {
          let endTicks = probe;
          while (endTicks < limit && stripped[endTicks] === '`') endTicks++;
          if (endTicks - probe === runLen) {
            closed = endTicks;
            break;
          }
          probe = endTicks;
        } else {
          probe++;
        }
      }
      if (closed !== -1) {
        out.push(stripped.slice(index, closed).replace(/[^\n]/g, ' '));
        index = closed;
        continue;
      }
      out.push(stripped.slice(index, ticks));
      index = ticks;
      continue;
    }
    out.push(stripped[index]);
    index++;
  }
  return out.join('');
}

export function prBodyImageSources(markdown) {
  const stripped = stripCodeAndComments(markdown);
  const refs = new Map();
  for (const match of stripped.matchAll(LINK_REF_DEF)) {
    const key = normalizeRefLabel(match[1]);
    const target = match[2] ?? unescapeMarkdownDest(match[3]);
    if (key && target && !refs.has(key)) refs.set(key, target);
  }
  const sources = [];
  for (const match of stripped.matchAll(INLINE_IMAGE)) {
    const target = match[1] ?? unescapeMarkdownDest(match[2]);
    if (target) sources.push(target);
  }
  for (const match of stripped.matchAll(REF_IMAGE)) {
    const key = normalizeRefLabel(match[2] || match[1]);
    const target = refs.get(key);
    if (target) sources.push(target);
  }
  for (const match of stripped.matchAll(SHORTCUT_IMAGE)) {
    const key = normalizeRefLabel(match[1]);
    const target = refs.get(key);
    if (target) sources.push(target);
  }
  for (const match of stripped.matchAll(RAW_IMG_TAG)) {
    for (const attr of match[1].matchAll(HTML_ATTR)) {
      if (attr[1].toLowerCase() !== 'src') continue;
      const src = decodeHtmlAttr(attr[2] ?? attr[3] ?? attr[4] ?? '').trim();
      if (src) sources.push(src);
    }
  }
  return sources;
}

export function githubRepoFromPrUrl(prUrl) {
  const match = GITHUB_PR_URL.exec(String(prUrl || '').trim());
  if (!match) return null;
  return { owner: match[1].toLowerCase(), repo: match[2].toLowerCase() };
}

export function normalizeRepoPath(raw) {
  const base = String(raw || '').trim().split(/[?#]/)[0];
  if (!base) return null;
  const decoded = safeDecodeURIComponent(base).replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = [];
  for (const part of decoded.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!segments.length) return null;
      segments.pop();
    } else {
      segments.push(part);
    }
  }
  return segments.length ? segments.join('/') : null;
}

function parseRepoEntries(repos, prUrls) {
  const list = [];
  const seen = new Set();
  const add = entry => {
    if (!entry?.owner || !entry?.repo) return;
    const owner = String(entry.owner).toLowerCase();
    const repo = String(entry.repo).toLowerCase();
    const key = `${owner}/${repo}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ owner, repo });
  };
  for (const item of repos) {
    if (typeof item === 'string') {
      const parts = item.trim().split('/').filter(Boolean);
      if (parts.length === 2) add({ owner: parts[0], repo: parts[1] });
    } else if (item && typeof item === 'object') {
      add(item);
    }
  }
  for (const url of prUrls) add(githubRepoFromPrUrl(url));
  return list;
}

function githubImageRepoPath(rawUrl, knownRepos, repoNameSet, sortedBranches) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  let owner, repo, rest;
  if (host === 'raw.githubusercontent.com') {
    if (parts.length < 4) return null;
    [owner, repo, ...rest] = parts;
  } else if (host === 'github.com' || host === 'www.github.com') {
    if (parts.length < 5 || (parts[2] !== 'blob' && parts[2] !== 'raw')) return null;
    [owner, repo, , ...rest] = parts;
  } else {
    return null;
  }
  const ownerLower = owner.toLowerCase();
  const repoLower = repo.toLowerCase();
  if (knownRepos.length > 0) {
    if (!knownRepos.some(entry => entry.owner === ownerLower && entry.repo === repoLower)) return null;
  } else if (repoNameSet.size > 0) {
    if (!repoNameSet.has(repoLower)) return null;
  } else {
    return null;
  }
  let refAndPath = rest.map(safeDecodeURIComponent).join('/');
  refAndPath = refAndPath.replace(/^refs\/(?:heads|tags)\//, '');
  let rel = null;
  for (const branch of sortedBranches) {
    if (refAndPath.startsWith(`${branch}/`)) {
      rel = refAndPath.slice(branch.length + 1);
      break;
    }
  }
  if (rel === null) {
    const slash = refAndPath.indexOf('/');
    if (slash <= 0) return null;
    rel = refAndPath.slice(slash + 1);
  }
  return normalizeRepoPath(rel);
}

export function prBodyDiffImagePaths(markdown, {
  prUrls = [], repos = [], branches = [], repoPaths = [], repoNames = [],
} = {}) {
  const knownRepos = parseRepoEntries(repos, prUrls);
  const sortedBranches = [...new Set(branches.filter(b => typeof b === 'string' && b.trim()).map(b => b.trim().replace(/^refs\/(?:heads|tags)\//, '')))]
    .sort((a, b) => b.length - a.length);
  const repoNameSet = new Set(repoNames.filter(n => typeof n === 'string' && n.trim()).map(n => n.trim().toLowerCase()));
  const roots = [...new Set(repoPaths.filter(p => typeof p === 'string' && p.trim())
    .map(p => p.trim().replace(/\\/g, '/').replace(/\/+$/, '')))].sort((a, b) => b.length - a.length);

  const result = new Set();
  for (const raw of prBodyImageSources(markdown)) {
    const trimmed = String(raw || '').trim();
    if (!trimmed || trimmed.startsWith('#') || /^(?:data|javascript|mailto|blob):/i.test(trimmed)) continue;
    let resolved = null;
    if (/^https?:/i.test(trimmed)) {
      resolved = githubImageRepoPath(trimmed, knownRepos, repoNameSet, sortedBranches);
    } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
      continue;
    } else if (trimmed.startsWith('/')) {
      const normalizedAbs = trimmed.replace(/\\/g, '/');
      const root = roots.find(r => normalizedAbs === r || normalizedAbs.startsWith(`${r}/`));
      if (root) {
        const sub = normalizedAbs.slice(root.length + 1);
        resolved = normalizeRepoPath(sub);
      } else {
        resolved = normalizeRepoPath(normalizedAbs);
      }
    } else {
      resolved = normalizeRepoPath(trimmed);
    }
    if (resolved) result.add(resolved);
  }
  return result;
}

export function isDiffImageAsset(asset) {
  return Boolean(asset && asset.media === 'image' && !asset.removed && !asset.runFolder && !asset.mockup && !asset.planRun);
}

export function assetsOnlyInPrBody(assets, prBodyImages) {
  if (!Array.isArray(assets) || !assets.length) return false;
  if (!(prBodyImages instanceof Set) || !prBodyImages.size) return false;
  return assets.every(asset => {
    if (!isDiffImageAsset(asset)) return false;
    const normalized = normalizeRepoPath(asset.path);
    return normalized !== null && prBodyImages.has(normalized);
  });
}

// Single top-level state object: test_ui_modules.py treats top-level bindings as app-wide.
const prBodyCache = {
  local: new Map(),
  github: new Map(),
  listeners: new Set(),
};

export function onPrBodyChange(fn) {
  prBodyCache.listeners.add(fn);
  return () => prBodyCache.listeners.delete(fn);
}

export function rememberLocalPrBody(runId, path, text, size, { edited = false } = {}) {
  if (!runId || !path) return;
  const key = `${runId}\0${path}`;
  const prev = prBodyCache.local.get(key);
  const nextText = String(text ?? '');
  const next = {
    text: nextText,
    size: size ?? prev?.size ?? null,
    fetchedSize: edited ? (prev?.fetchedSize ?? null) : (size ?? null),
    editedSize: edited ? (size ?? null) : (prev?.editedSize ?? null),
  };
  prBodyCache.local.set(key, next);
  if (!prev || prev.text !== next.text) {
    prBodyCache.listeners.forEach(fn => fn(runId));
  }
}

export function getRememberedLocalPrBody(runId, path) {
  if (!runId || !path) return null;
  return prBodyCache.local.get(`${runId}\0${path}`) || null;
}

export function rememberGithubPrBody(runId, url, detail) {
  if (!runId || !url) return;
  const key = `${runId}\0${url}`;
  const prev = prBodyCache.github.get(key);
  const next = {
    body: String(detail?.body ?? ''),
    headBranch: detail?.headBranch || '',
    baseBranch: detail?.baseBranch || '',
    repository: detail?.repository || '',
  };
  prBodyCache.github.set(key, next);
  if (!prev || prev.body !== next.body || prev.headBranch !== next.headBranch
      || prev.baseBranch !== next.baseBranch || prev.repository !== next.repository) {
    prBodyCache.listeners.forEach(fn => fn(runId));
  }
}

export function getRememberedGithubPrBody(runId, url) {
  if (!runId || !url) return null;
  return prBodyCache.github.get(`${runId}\0${url}`) || null;
}

export function clearPrBodyCache(runId) {
  if (runId == null) {
    prBodyCache.local.clear();
    prBodyCache.github.clear();
    return;
  }
  const prefix = `${runId}\0`;
  for (const key of [...prBodyCache.local.keys()]) {
    if (key.startsWith(prefix)) prBodyCache.local.delete(key);
  }
  for (const key of [...prBodyCache.github.keys()]) {
    if (key.startsWith(prefix)) prBodyCache.github.delete(key);
  }
}
