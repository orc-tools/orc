// Build clues from recognised parts. Never fall back to a message, a URL,
// the text after an exception, or the first few lines of an unknown log.
const exception = /\b(?:(?:ActiveRecord|ActiveSupport|ActionController|ActionView|ActionDispatch|PG|Net|Redis|Errno|Faraday|Rack)(?:::[A-Z]\w{1,39}){1,3}|(?:System\.)?(?:NullReference|InvalidOperation|ArgumentNull|IndexOutOfRange|TaskCanceled|Timeout)Exception|(?:NoMethod|Runtime|Argument|Name|Load|Key|Index|Standard|Type|Range|Reference|Syntax|Eval|URI|Aggregate|Network|Abort|Timeout|ChunkLoad|Axios|DOM|Attribute|Value|Import|FileNotFound|Permission|Connection|Assertion|ZeroDivision)Error|DOMException)\b/;
const network = /\b(?:ECONN(?:RESET|REFUSED|ABORTED)|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|EAI_AGAIN|EPIPE|EADDRINUSE|EACCES|ENOENT|ENOSPC|ERR_(?:NETWORK|CONNECTION_RESET|CONNECTION_REFUSED|TIMED_OUT|BAD_RESPONSE|FAILED|NAME_NOT_RESOLVED|BLOCKED_BY_CLIENT)|UND_ERR_CONNECT_TIMEOUT)\b/g;
const symptoms = [
  /\b(?:failed to fetch|fetch failed|network request failed|load failed)\b/i,
  /\b(?:(?:undefined|null) is not an object|can't find variable|unexpected token|invalid json|hydration failed)\b/i,
  /\b(?:connection refused|connection reset by peer|(?:request |connection |execution )?timed out|gateway timeout|upstream timeout)\b/i,
  /\b(?:permission denied|access denied|too many requests|rate limit exceeded|maximum call stack size exceeded|out of memory|deadlock detected|duplicate key value violates unique constraint)\b/i,
  /\b(?:invalid access to (?:property or key|property|index)|invalid call|nonexistent function|null instance)\b/i,
];

// A mention of an error in a question, a link or a lone file:line isn't a
// reason to interrupt paste. Look for log syntax, not just a clue word.
const logMarkers = [
  /(?:^[ \t]*|\| |\bUncaught (?:\(in promise\) )?|\bCaused by: )[\w.:]*(?:Error|Exception)(?::| ?\()/m,
  /^[ \t]*(?:(?:ActiveRecord|ActionController|PG|Net|Errno)::|Traceback \(most recent call last\))/m,
  /^[ \t]*(?:(?:at |from |File ")[^\r\n]{0,512}(?:\.\w+:\d+|:\d+:\d+|", line \d+)|[\w.]+@https?:\/\/\S+:\d+|\S+\.rb:\d+:in )/m,
  /\b(?:Started (?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) "?\/|Processing by [\w:]+Controller#|Completed [45]\d\d\b)/,
  /(?:\bHTTP\/\d(?:\.\d)?"?|^[ \t]*(?:HTTP|(?:GET|POST|PUT|PATCH|DELETE) (?:\/|https?:\/\/)\S+)) [45]\d\d\b/m,
  /^[ \t]*(?:\[?(?:ERROR|FATAL|WARN)\]?[ :]|\[?\d{4}-\d\d-\d\d[T ][\d:.]+[^\r\n]{0,80}\b(?:ERROR|FATAL|WARN|INFO|DEBUG)\b)/m,
];

export function looksLikeLog(text) {
  const log = text.replace(/\x1b\[[0-9;]*m/g, '');
  if (logMarkers.some(pattern => pattern.test(log))) return true;
  if (/^[ \t]*\{/m.test(log)) {
    if (/"(?:stack|exception|error)"\s*:\s*(?:"[^"]|\{|\[)|"status(?:_?code)?"\s*:\s*"?[45]\d\d\b|"(?:level|severity)"\s*:\s*"(?:error|fatal|warn|info|debug)"/i.test(log)) return true;
    if (/"(?:message|msg)"\s*:/.test(log) && exception.test(log)) return true;
  }
  if (!/[\r\n]/.test(log)) return false;
  const frames = /^[ \t]*\S+\.(?:rb|[cm]?[jt]sx?|vue|py):\d+\b/gm;
  return /(?:^|[\s,])(?:level=(?:error|warn|fatal)|status[=:][ \t]*[45]\d\d)\b|\.(?:rb|[cm]?[jt]sx?|vue|py):\d+:\d+\b/i.test(log)
    || (frames.test(log) && frames.test(log))
    || (/\b(?:customer|user|tenant|account|org|parameters|authorization|cookie)\b["']?\s*[:=]/i.test(log) && (exception.test(log) || !!log.match(network)));
}

// Collect hints across this paste only. A later customer label can identify
// a tenant in an earlier controller, method or file name. Never put these
// values into a regex, the DOM, storage, or the result returned to the UI.
function customerMask(text) {
  const names = new Set();
  function remember(value) {
    const words = value.toLowerCase().match(/[a-z0-9]+/g) || [];
    for (const word of [...words, words.join('')]) if (word.length >= 2 || /^\d$/.test(word)) names.add(word);
  }
  // Allow a multi-word name but stop before the next key in `user=... tenant=...`.
  const fields = /\b(?:(?:customer|client|tenant|account|org(?:ani[sz]ation)?|company|workspace|team|user|contact|owner|first|last|full)[_. -]?(?:id|name|slug|email|domain)?|name|subdomain|email|login)\b["']?\s*(?:=>?|:)\s*["']?([\w.-]{1,80}(?:[ \t]+(?![\w.-]+[ \t]*[:=])[\w.-]{1,40}){0,3})/gi;
  for (const [, value] of text.matchAll(fields)) remember(value);
  // JSON also nests identifiers under e.g. user: { id, name }.
  for (const [, value] of text.matchAll(/["'](?:id|slug)["']\s*(?:=>|:)\s*["']?([\w-]{1,80})/gi)) remember(value);
  for (const [, value] of text.matchAll(/\/(?:customers|orgs|organi[sz]ations|tenants|accounts|workspaces|users|home)\/([\w.-]{1,80})(?=[/?#\s"']|$)/gi)) {
    // app/users/page.ts is a source file, not a customer called page or ts.
    if (!/\.(?:rb|erb|[cm]?[jt]sx?|vue|svelte|gd|cs|py|swift)$/i.test(value)) remember(value);
  }
  for (const [, user, host] of text.matchAll(/(?:([\w.+-]{1,64})@|https?:\/\/)([\w.-]{1,180})\.[a-z]{2,}\b/gi)) {
    if (user) remember(user);
    for (const part of host.split('.')) if (!/^(?:www|app|cdn|api)$/i.test(part)) remember(part);
  }
  return value => value.replace(/[a-z0-9]+/gi, word => {
    if (names.has(word.toLowerCase())) return '[customer]';
    // Match the same label in Northwind, NorthWindEditor and northwind_editor.
    const parts = word.match(/[A-Z]+(?=[A-Z][a-z]|\d|$)|[A-Z]?[a-z]+|\d+/g);
    for (let i = 0; i < parts.length; i++) {
      for (let n = Math.min(4, parts.length - i); n > 0; n--) {
        if (!names.has(parts.slice(i, i + n).join('').toLowerCase())) continue;
        parts.splice(i, n, '[customer]');
        break;
      }
    }
    return parts.join('');
  });
}

// Show where a clue came from without trying to blacklist everything that
// might occur in free text. Keep only its words, a little log grammar and
// the separators between them. No raw JSON record or message is disclosed.
function maskedLine(source, clue) {
  const allowed = new Set(clue.replaceAll('[customer]', '').match(/\w+/g));
  let result = '', end = 0;
  for (const match of source.matchAll(/\w+/g)) {
    const word = match[0];
    if (!allowed.has(word) && !/^(?:Started|Processing|by|as|JSON|HTML|Completed|status|in|for|at|from|line|reading|properties|of|nil|NilClass|Internal|Server|Error|Gateway|Timeout|Bad|Request)$/.test(word)) continue;
    const gap = source.slice(end, match.index);
    result += (/^[ .:'"`()#/!?=,-]{0,12}$/.test(gap) ? gap : ' … ') + word;
    end = match.index + word.length;
  }
  const tail = source.slice(end);
  return result.trim() + (/^[.'"`):!?]{0,8}$/.test(tail) ? tail : ' …');
}

// Only short, code-shaped identifiers, never long IDs, keys or phone numbers.
const codeName = name => name && !/(?:\d(?:[-_. ]?\d){4}|[a-f0-9]{12}|gh[pousr]_|github_pat|\bsk[-_]|AKIA|xox\w-|eyJ|token|secret|password|api[_-]?key)/i.test(name);

function failure(line, mask) {
  const type = line.match(exception)?.[0];
  const code = line.match(network)?.find(value => !type?.endsWith(`::${value}`));
  const method = line.match(/\bundefined method [`'"]([a-zA-Z_]\w{0,39}[!?=]?)['"]( for nil\b)?/);
  const read = line.match(/\bCannot read (?:properties of (undefined|null)(?: \(reading ['"]([\w$]{1,40})['"]\))?|property ['"]([\w$]{1,40})['"] of (undefined|null))/i);
  const missing = line.match(/(?:^|\s)([a-zA-Z_$][\w$]{0,39}) (is not (?:a function|defined|a constructor))\b/);
  let detail;
  if (method) {
    detail = 'undefined method' + (codeName(method[1]) ? ` ${mask(method[1])}` : '') + (method[2] || '');
  } else if (read) {
    const property = read[2] || read[3];
    detail = `Cannot read ${codeName(property) ? mask(property) : 'property'} of ${read[1] || read[4]}`;
  } else if (missing && type) {
    detail = codeName(missing[1]) ? `${mask(missing[1])} ${missing[2]}` : missing[2];
  } else {
    for (const symptom of symptoms) {
      detail = line.match(symptom)?.[0];
      if (detail) break;
    }
  }
  // JSON error.name can be a standard error, not a person's name. Only a
  // namespaced exception includes an arbitrary identifier.
  const name = codeName(type) && type.replace(/::\w+/g, mask);
  const clue = [name, code, detail].filter(Boolean).join(' · ');
  return clue && (/\bcaused by:?\s/i.test(line) ? 'Caused by ' : '') + clue;
}

function frame(line, mask) {
  if (/(?:node_modules|vendor\/bundle|\/gems\/|node:internal|site-packages|\/vendor\/|\/\.pnpm\/|\b(?:customer|email|contact|account|user)\s*[:=])/i.test(line)) return;
  // A browser frame can end in file.ts?signature=...:line:column. Strip
  // authority, query and fragment before looking for a relative source path.
  const path = line.replaceAll('\\', '/').replace(/https?:\/\/[^/\s)]+/gi, '')
    .replace(/[?#][^\s)]*?(?=:\d{1,7}(?::\d{1,6})?(?:[\s)]|$)|[\s)]|$)/g, '');
  const match = path.match(/(?:^|[\s"'(/])((?:(?:app|lib|src|ui|scripts|Scripts|components|pages|spec|test)\/(?:[\w-]{1,36}\/){0,5})?[\w-]{1,52}(?:\.[\w-]{1,20}){0,2}\.(?:rb|erb|[cm]?[jt]sx?|vue|svelte|gd|cs|py|swift))(?::(?:line )?|", line )(\d{1,7})(:\d{1,6})?(?=[:\s,)'"\]]|$)/);
  if (!match) return;
  const [, file, row, column = ''] = match;
  const masked = mask(file);
  if (!codeName(masked)) return;
  const method = path.match(/:in [`'](?:block in )?([a-zA-Z_]\w{0,39}[!?]?)'/)?.[1];
  return `${masked}:${row}${column}` + (codeName(method) ? ` in ${mask(method)}` : '');
}

function request(line, mask) {
  const action = line.match(/\bProcessing by ((?:[A-Z]\w{0,24}::){0,4}[A-Z]\w{0,36}Controller#[a-z_]\w{0,30})\b/);
  if (action && codeName(action[1])) return mask(action[1]);
  // A successful access log can still have a 500 byte response or take
  // 404 ms. For an unlabelled code only accept the slot after the URL.
  const [, method, afterUrl] = line.match(/\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b(?:\s+"?(?:\/|https?:\/\/)\S*\s+([45]\d\d)\b)?/) || [];
  const status = line.match(/(?:^|[\s,"{])(?:Completed|HTTP(?:\/\d(?:\.\d)?)?"?|status(?:[_. -]?code)?"?|response)\s*(?:[:=]\s*)?"?([45]\d\d)\b/i)?.[1]
    || afterUrl || line.match(/\b([45]\d\d) (?:Bad Request|Unauthorized|Forbidden|Not Found|Too Many Requests|Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout)\b/i)?.[1];
  if (status) {
    const time = line.match(/\b(?:in |duration[=: ]+)(\d{1,6}(?:\.\d{1,3})?\s*(?:ms|s))\b/i)?.[1];
    return [method, `HTTP ${status}`, time].filter(Boolean).join(' · ');
  }
  if (method && /\bStarted /.test(line)) return method;
}

// Read the usual fields of a JSON log record, never its arbitrary context.
function messages(line) {
  if (line.startsWith('{')) {
    try {
      const { message, msg, error, stack, exception, status, statusCode, status_code, method } = JSON.parse(line);
      const fields = [message, msg, stack, error, error?.name, error?.message, error?.stack,
        exception, exception?.class, exception?.message, exception?.backtrace];
      const code = status || statusCode || status_code;
      if (/^[45]\d\d$/.test(code)) fields.push(`${method || ''} status=${code}`);
      return fields.flat().filter(value => typeof value === 'string').flatMap(value => value.split(/\r?\n/));
    } catch { /* A formatted or incomplete record may still have a trace. */ }
  }
  return [line];
}

export function sift(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  const mask = customerMask(text);
  const matches = new Map();
  let skipped = 0, keyBlock = false;
  function keep(clue, line, rank, source) {
    if (!clue) return;
    const found = matches.get(clue);
    if (found) {
      if (found.last !== line) found.count++;
      found.last = line;
    } else matches.set(clue, { clue, line, last: line, count: 1, rank, source });
  }
  for (const [i, raw] of lines.entries()) {
    if (/-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY-----/.test(raw)) keyBlock = true;
    if (keyBlock) {
      if (/-----END [A-Z0-9 ]{0,40}PRIVATE KEY-----/.test(raw)) keyBlock = false;
      continue;
    }
    if (raw.length > 8192) { skipped++; continue; }
    for (const line of messages(raw.trim().replace(/\x1b\[[0-9;]*m/g, ''))) {
      if (!line || /(?:^|[\s"'{,])(?:Authorization|(?:Set-)?Cookie|Parameters|X-Api-Key|Password|Secret|Token|Access[_-]?Token)["']?\s*[:=]|\bBearer\s/i.test(line)) continue;
      keep(failure(line, mask), i + 1, 0, line);
      const http = request(line, mask);
      keep(http, i + 1, http?.includes('HTTP ') ? 1 : http?.includes('#') ? 2 : 4, line);
      keep(frame(line, mask), i + 1, 3, line);
    }
  }
  // Give a late cause and failed response room even after a long backtrace.
  // Restore paste order rather than implying the lines are one request.
  const clues = [...matches.values()].sort((a, b) => a.rank - b.rank).slice(0, 10).sort((a, b) => a.line - b.line)
    .map(({ clue, line, count, source }) => ({ clue, line, count, source: maskedLine(source, clue) }));
  return { lineCount: lines.length, clues, skipped, omitted: matches.size - clues.length };
}
