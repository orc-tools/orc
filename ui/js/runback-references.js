import { CHAT_KEY, connectedRunRoute, inAppHash, plainRunId } from './core.js';
import { linkedId, runLinkOwner } from './linked-runs.js';
import { resolvePrUrls } from './pr-badge.js';

export const AMP = /^T-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TICKET = /^[a-z][a-z0-9]{0,15}-[1-9]\d*$/i;
const amp = id => ({ id: id.toLowerCase(), label: `Amp ${id.slice(2, 10)}…${id.slice(-6)}` });
const github = (repo, number) => ({ id: `${repo.toLowerCase()}#${number}`, short: `#${number}`, label: `${repo}#${number}` });
const linear = (team, key) => ({ id: `linear:${team.toLowerCase()}/${key.toUpperCase()}`,
  short: key.toUpperCase(), label: `${team}/${key.toUpperCase()}` });
const note = id => ({ id: `note:${id}`, short: id.toUpperCase(), label: `Note ${id.toUpperCase()}` });
const orc = (owner, id) => ({ id: `orc:${owner}:${id}`, label: id });

function link(url) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return;
  const pull = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull|issues)\/([1-9]\d*)(?:[/?#]|$)/i.exec(url);
  if (pull) return github(pull[1], pull[2]);
  const issue = /^https:\/\/linear\.app\/([\w-]+)\/issue\/([a-z][a-z0-9]*-[1-9]\d*)(?:[/?#]|$)/i.exec(url);
  if (issue) return linear(issue[1], issue[2]);
  const thread = /^https:\/\/ampcode\.com\/threads\/([^/?#]+)/i.exec(url);
  if (thread && AMP.test(thread[1])) return amp(thread[1]);
  const slack = /^https:\/\/([\w-]+)\.slack\.com\/archives\/([a-z0-9]+)\/p(\d+)(?:[/?#]|$)/i.exec(url);
  if (slack) return { id: `slack:${slack.slice(1).join('/').toLowerCase()}`, label: `${slack[1]} · ${slack[2]}/p${slack[3]}` };
  const hash = inAppHash(url);
  if (!hash) return;
  const ticket = /^#tickets\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(hash);
  if (ticket) return note(ticket[1]);
  const route = connectedRunRoute(hash);
  const id = plainRunId(route?.hash || hash);
  if (!id) return;
  const device = route && runLinkOwner(route.owner);
  return orc(!route || device?.current ? '' : device?.id || route.owner, id);
}

// Read a Slack or Markdown link once, by its target. Never match the label,
// numbers in a query string, or a ticket-shaped fragment of an unrelated URL.
export function references(text) {
  const found = new Map();
  const plain = text.replace(/<(https?:\/\/[^|>\s]+)\|[^>\n]*>/gi, ' $1 ')
    .replace(/\[[^\[\]\n]*\]\((https?:\/\/[^)\s]+)\)/gi, ' $1 ');
  for (const token of plain.split(/[\s<>`|]+/)) {
    if (!/[#:/-]/.test(token) || token.length > 8192) continue;
    const word = token.replace(/^[([{"'*_~@]+|[\])}"'*,;:.!?~_]+$/g, '');
    const pull = /^([\w.-]+\/[\w.-]+)#([1-9]\d*)$/.exec(word);
    let ref;
    if (pull) ref = github(pull[1], pull[2]);
    else if (AMP.test(word)) ref = amp(word);
    else if (TICKET.test(word) || /^#[1-9]\d*$/.test(word)) ref = { id: word.toUpperCase(), label: word.toUpperCase() };
    else ref = link(word);
    if (ref) found.set(ref.id, ref);
  }
  return [...found.values()];
}

// Every hit retains the *full* identity even for shorthand like #42. Only an
// explicit unscoped query can look across workspaces, notes or repositories.
export function destinations(query, devices, threads, extra) {
  const wanted = new Set(query.map(ref => ref.id));
  const matches = [], owned = new Set();
  function visit(row, computer) {
    const meta = row.meta || {};
    const hits = new Map(), keys = new Set();
    function add(ref, mention = false) {
      if (!ref) return;
      if (wanted.has(ref.id)) keys.add(ref.id);
      else if (!wanted.has(ref.short)) return;
      if (wanted.has(ref.short)) keys.add(ref.short);
      if (!hits.has(ref.id)) hits.set(ref.id, { ...ref, mention });
    }
    if (row.thread) {
      if (!row.thread.href?.startsWith('#') || !AMP.test(row.id) || owned.has(amp(row.id).id)) return;
      add(amp(row.id));
    } else {
      add(orc(row.owner || '', row.originalId || row.id));
      for (const url of resolvePrUrls(meta).urls) add(link(url));
      add(link(meta.sourcePrUrl));
      add(link(meta.sourceUrl));
      for (const post of meta.slackReviewPosts || []) add(link(post?.permalink));
      const ticket = link(meta.linearTicket?.url);
      const key = meta.linearTicket?.ref || (meta.source === 'linear' && meta.sourceRef);
      if (ticket) add(ticket);
      else if (TICKET.test(key)) add({ id: key.toUpperCase(), label: `${key.toUpperCase()} (key only)` });
      for (const thread of [meta.ampThread, meta.threadLink]) {
        const ref = AMP.test(thread?.id) ? amp(thread.id) : link(thread?.url);
        if (ref) { owned.add(ref.id); add(ref); }
      }
      if (!row.owner) {
        for (const id of extra?.notes?.[row.id] || []) add(note(id));
        for (const url of extra?.links?.[row.id] || []) add(link(url), true);
      }
    }
    if (!hits.size) return;
    const id = row.owner ? linkedId(computer.peerId || computer.id, row.originalId) : row.id;
    const href = row.thread?.href || `#${encodeURIComponent(id)}/${CHAT_KEY}`;
    const refs = [...hits.values()];
    matches.push({ row, computer, href, refs, keys, direct: refs.filter(ref => !ref.mention).length });
  }
  for (const { computer, rows } of devices) for (const row of rows) visit(row, computer);
  // Amp also lists runs it started. The owning Orc chat wins over its mirror.
  for (const row of threads) visit(row);
  return matches.sort((a, b) => b.direct - a.direct || b.keys.size - a.keys.size || b.row.mtime - a.row.mtime);
}
