// The vault helpers that both Orc's Vaults screen (page.js) and a
// vault's standalone app (vault-app.js) use. Nothing here touches Orc.

// TESTABLE: vault helpers
const VAULT_SOUL_LIMIT = 8192;
const VAULT_NOTE_LIMIT = 262144;
function vaultByteLength(text) {
  return new TextEncoder().encode(String(text ?? '')).length;
}
function vaultCountLabel(bytes, limit) {
  return `${bytes.toLocaleString('en-US')} / ${limit.toLocaleString('en-US')} bytes${bytes > limit ? ' — too long' : ''}`;
}
// The server decodes the whole path, so each part is encoded on its own and the slashes stay.
function vaultNoteUrl(slug, path) {
  return `/api/vaults/${encodeURIComponent(slug)}/notes/${String(path).split('/').map(encodeURIComponent).join('/')}`;
}
function vaultNotePath(value) {
  const path = String(value ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (!path) return '';
  return /\.(md|txt)$/i.test(path) ? path : `${path}.md`;
}
function vaultSizeLabel(size) {
  const bytes = Number(size) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
// A vault keeps one colour for life: its slug never changes, its name can.
function vaultHue(slug) {
  let hash = 0;
  for (const char of String(slug ?? '')) hash = (hash * 31 + char.codePointAt(0)) % 360;
  return hash;
}
// The hue, in OKLCH, that a picture's pixels (RGBA, as a canvas gives them)
// show most of, or null when next to nothing in it has a colour.
function vaultPictureHue(pixels) {
  const light = value => (value <= 10 ? value / 255 / 12.92 : ((value / 255 + .055) / 1.055) ** 2.4);
  const bands = Array.from({ length: 24 }, () => ({ chroma: 0, a: 0, b: 0 }));
  let seen = 0;
  for (let at = 0; at < pixels.length; at += 4) {
    if (pixels[at + 3] < 128) continue;
    const [red, green, blue] = [light(pixels[at]), light(pixels[at + 1]), light(pixels[at + 2])];
    const l = Math.cbrt(.4122214708 * red + .5363325363 * green + .0514459929 * blue);
    const m = Math.cbrt(.2119034982 * red + .6806995451 * green + .1073969566 * blue);
    const s = Math.cbrt(.0883024619 * red + .2817188376 * green + .6299787005 * blue);
    const a = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, b = .0259040371 * l + .7827717662 * m - .808675766 * s;
    const band = bands[Math.floor(((Math.atan2(b, a) / Math.PI + 2) % 2) * 12) % 24];
    seen += 1;
    band.chroma += Math.hypot(a, b);
    band.a += a;
    band.b += b;
  }
  const most = bands.reduce((best, band) => (band.chroma > best.chroma ? band : best));
  return most.chroma > seen * .01 ? Math.round((Math.atan2(most.b, most.a) * 180 / Math.PI + 360) % 360) % 360 : null;
}
// A tiny note still shows a sliver, so no listed note has an empty bar.
function vaultMeterPercent(size, largest) {
  const bytes = Number(size) || 0;
  const most = Number(largest) || 0;
  if (bytes <= 0 || most <= 0) return 0;
  return Math.max(4, Math.min(100, Math.round((bytes / most) * 100)));
}
// A tool the page's builder was refused or allowed, in words:
// mcp__claude_ai_Notion__search is "Notion: search".
function vaultToolLabel(tool) {
  const name = String(tool ?? '');
  if (name === 'WebSearch') return 'Web search';
  if (name === 'WebFetch') return 'Reading web pages';
  const match = /^mcp__(.+?)__(.+)$/.exec(name);
  if (!match) return name;
  const words = text => text.replace(/^claude_ai_/, '').split(/[_-]+/).filter(Boolean).join(' ');
  return `${words(match[1])}: ${words(match[2]).toLowerCase()}`;
}
// Who started a build, as the line under the box names them.
function vaultBuildSource(build) {
  if (build?.source === 'automation') return build.title ? `“${build.title}”` : 'An automation';
  if (build?.source === 'entries') return 'An approved entry';
  return '';
}
// The page is shown through the frame Orc wraps it in, which keeps it from
// going anywhere else. The address changes with the page's version, so each
// of a build's saves loads afresh, and carries Orc's mode, which the page
// paints in from the start.
function vaultPageUrl(slug, version, mode) {
  const shown = mode === 'light' || mode === 'dark' ? `&mode=${mode}` : '';
  return `/api/vaults/${encodeURIComponent(slug)}/frame?v=${encodeURIComponent(version ?? '')}${shown}`;
}
// Orc's mode, light or dark: the one the document wears (Orc's shell always
// sets data-theme to it), else the one saved for this browser (`saved`, from
// the orcTheme key), else the system's.
function vaultMode(theme, saved, systemDark) {
  if (theme === 'light' || theme === 'dark') return theme;
  if (saved === 'light' || saved === 'dark') return saved;
  return systemDark ? 'dark' : 'light';
}
// A link a page asked Orc to open, when it is one Orc may open: a web
// address on another site. `own` is Orc's own origin.
function vaultLink(href, own) {
  let url;
  try { url = new URL(String(href ?? '')); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.origin === own || url.href.length > 2000 || url.username || url.password) return null;
  return { href: url.href, host: url.hostname.toLowerCase(), label: `${url.hostname}${url.pathname === '/' ? '' : url.pathname}` };
}
// Whether a page's link to `host` may open without asking: the user chose
// that site, or a site it sits under, for this page.
function vaultTrustsLink(host, sites) {
  return (sites || []).some(site => host === site || String(host).endsWith(`.${site}`));
}
function vaultBuildEndedLine(build) {
  if (build?.outcome === 'completed') return build.reply || 'The page is built.';
  return build?.error ? `The build stopped: ${build.error}` : 'The build stopped.';
}
// The vault's own address on a phone: Orc's private Orc Connect address with
// the vault's path, or '' while phone access is off.
function vaultPermalink(phoneUrl, slug) {
  if (!phoneUrl || !slug) return '';
  try { return new URL(`vault/${encodeURIComponent(slug)}`, phoneUrl).href; } catch { return ''; }
}
// A page can hold its own box, through the orcVault bridge Orc gives it (see
// page-script.js). This is what it is sent: whether it is building,
// and the conversation so far, oldest first, with an ask in flight last.
const VAULT_PAGE_TURNS = 6;
const VAULT_PAGE_ASK_MAX = 8000;
// The pictures and videos a turn carried. Orc's own chat shows each from
// Orc's attachments folder, by its full path (or, from before, its place in
// the page). A page sees only those kept beside it, by their place in it.
const vaultPaths = list => (Array.isArray(list) ? list.filter(path => typeof path === 'string' && path) : []);
const vaultTurnAttachments = (item, inOrc) => (inOrc ? vaultPaths(item?.attachments)
  : [...vaultPaths(item?.attachments).filter(path => !path.startsWith('/')), ...vaultPaths(item?.placed)]);
// What the user sent while a build ran, oldest first, as the server keeps it.
function vaultQueue(detail) {
  const queue = detail?.build?.queue;
  return Array.isArray(queue) ? queue.filter(item => item && typeof item.id === 'string' && typeof item.prompt === 'string') : [];
}
function vaultPageState(detail, error = '', { inOrc = false } = {}) {
  const build = detail?.build || {};
  const building = build.state === 'building';
  const history = Array.isArray(detail?.history) ? detail.history.slice(-VAULT_PAGE_TURNS) : [];
  const turns = history.map(item => {
    const failed = item?.outcome !== 'completed';
    return { asked: String(item?.prompt || ''), from: vaultBuildSource(item), at: item?.at || '',
      reply: failed ? vaultBuildEndedLine(item) : item.reply || 'Done.', failed, pending: false,
      attachments: vaultTurnAttachments(item, inOrc) };
  });
  if (building) {
    turns.push({ asked: String(build.prompt || ''), from: vaultBuildSource(build), at: build.startedAt || '', reply: '', failed: false, pending: true,
      attachments: vaultTurnAttachments(build, inOrc) });
  }
  // Orc's own chat lists what waits above its box; a page hears it as the
  // conversation's last turns, each with the id orcVault.unqueue takes. The
  // reply says it waits, so a page that knows nothing of queues says so too.
  const held = build.queueError;
  const queued = inOrc ? [] : vaultQueue(detail).map(item => ({ id: item.id, asked: item.prompt, from: '', at: item.at || '',
    reply: held ? `Not started: ${held}` : 'Waiting its turn.',
    failed: Boolean(held), pending: false, queued: true, attachments: vaultTurnAttachments(item, false) }));
  return {
    building, activity: building ? build.activity || 'Working' : '',
    turns: [...turns.slice(-VAULT_PAGE_TURNS), ...queued], error: String(error || ''),
  };
}
// What a page's message asks of Orc: {ask: text}, {compose: item's id},
// {unqueue: waiting message's id}, {stop: true} or {ready: true}, or null for anything else. An ask is trimmed
// and must say something; one too long to build is {tooLong: true}, so the page hears why. An ask
// carries the id its answer goes back with, when the page gave one.
// What a page saved about itself: its changes, text under names (null
// clears one), or null when the message holds none.
function vaultPageStore(data) {
  const changes = data && typeof data === 'object' ? data.orcVaultStore : null;
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return null;
  const clean = {};
  for (const [key, value] of Object.entries(changes)) {
    if (typeof value === 'string' || value === null) clean[key] = value;
  }
  return Object.keys(clean).length ? clean : null;
}
function vaultPageRequest(data) {
  if (!data || typeof data !== 'object') return null;
  if (typeof data.orcVaultAsk === 'string') {
    const text = data.orcVaultAsk.trim();
    const id = Number.isInteger(data.orcVaultAskId) ? { id: data.orcVaultAskId } : {};
    if (!text) return null;
    return text.length <= VAULT_PAGE_ASK_MAX ? { ask: text, ...id } : { tooLong: true, ...id };
  }
  if (typeof data.orcVaultCompose === 'string') {
    return { compose: data.orcVaultCompose, ...(Number.isInteger(data.orcVaultAskId) ? { id: data.orcVaultAskId } : {}) };
  }
  if (typeof data.orcVaultUnqueue === 'string') {
    return { unqueue: data.orcVaultUnqueue, ...(Number.isInteger(data.orcVaultAskId) ? { id: data.orcVaultAskId } : {}) };
  }
  if (data.orcVaultStop === true) return { stop: true };
  if (data.orcVaultReady === true) return { ready: true };
  return null;
}
// Whether an ask from the page comes from the user's own click or key in
// it: the browser counts a gesture as fresh, and for as long as a gesture
// stays fresh Orc itself saw no click or key and the page has been on show.
// So the page's script cannot borrow one made in Orc (the click that opened
// the vault), and a page that just loaded cannot borrow the click that
// rebuilt it, which would build again and again.
const VAULT_GESTURE_MS = 5000;
const VAULT_PAGE_TOO_LONG = `That message is over ${VAULT_PAGE_ASK_MAX.toLocaleString('en-GB')} characters, so Orc can't build it. Shorten it and send it again.`;
// How long a page's ask waits for Orc to finish taking the last one before
// it is turned down.
const VAULT_PAGE_WAIT_MS = 30000;
// Orc's answer to a page's ask, sent back with the id the ask came with: an
// error turns it down.
function vaultPageAnswer(id, error = '') {
  return { orcVaultAnswer: { id, ok: !error, error: error || '' } };
}
function vaultPageGesture({ active, sinceOrcInput, sinceShown }) {
  return !!active && Number(sinceOrcInput) > VAULT_GESTURE_MS && Number(sinceShown) > VAULT_GESTURE_MS;
}
// Opens New conversation filled in for one of the page's live items, in a
// window of its own so the vault stays on screen; the user still starts it
// there. `post` asks Orc for the item's prompt. A browser opens a window only
// while the press is fresh, so it opens at once, empty, and is sent on once
// Orc has answered.
// Returns the error to tell the page, or '' and the address no window opened on.
async function vaultCompose(item, { post, openNative, open = () => window.open('', '_blank') }) {
  const opened = openNative ? null : open();
  const result = await post(item);
  const { project, prompt } = result.data;
  const id = `vault-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let error = result.ok && typeof prompt === 'string' ? '' : result.data.error || 'Orc could not open New run. Try again.';
  if (!error) {
    try {
      const { NEW_CONV_HANDOFF_KEY } = await import('/js/qa-dev-server.js');
      localStorage.setItem(NEW_CONV_HANDOFF_KEY, JSON.stringify({ id, project: project || '', prompt }));
    } catch { error = 'Orc could not hand this to New run. Try again.'; }
  }
  if (error) {
    opened?.close();
    return { error, blocked: '' };
  }
  const url = `/#new?handoff=${encodeURIComponent(id)}`;
  if (openNative) openNative(url);
  else if (opened) opened.location.replace(url);
  else return { error: VAULT_COMPOSE_BLOCKED, blocked: url };
  return { error: '', blocked: '' };
}
const VAULT_COMPOSE_BLOCKED = 'Your browser stopped the new window. Press Open where Orc asks about it.';
const VAULT_COMPOSE_PRESS = 'Orc opens a conversation only straight after you press a button in this page. Wait a few seconds and press it again.';
// What the box held when the user last left this vault, kept per vault on
// this browser so moving away and back does not lose it.
const vaultDraftKey = slug => `orcVaultDraft:${slug}`;
function vaultReadDraft(slug) {
  try { return localStorage.getItem(vaultDraftKey(slug)) || ''; } catch { return ''; }
}
function vaultKeepDraft(slug, text) {
  try {
    if (text) localStorage.setItem(vaultDraftKey(slug), text);
    else localStorage.removeItem(vaultDraftKey(slug));
  } catch {}
}
// END TESTABLE: vault helpers

export {
  VAULT_NOTE_LIMIT, VAULT_SOUL_LIMIT, vaultBuildSource, vaultByteLength, vaultCountLabel, vaultHue, vaultLink, vaultMeterPercent, vaultMode, vaultNotePath, vaultNoteUrl, vaultPageUrl, vaultPictureHue, vaultSizeLabel, vaultToolLabel,
  vaultBuildEndedLine, vaultPageGesture, vaultPageRequest, vaultPageState, vaultPageStore, vaultPermalink, vaultTrustsLink,
  VAULT_PAGE_TOO_LONG, VAULT_PAGE_WAIT_MS, vaultPageAnswer, VAULT_COMPOSE_PRESS, vaultCompose, vaultKeepDraft, vaultQueue, vaultReadDraft,
};
