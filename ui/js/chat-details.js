import { detailsTag } from './details-tag.js';

// Match a complete block before consuming any text. A streamed reply may
// still be missing its closing line, and examples in fences are literal.
function tokenizer(source) {
  const header = /^ {0,3}<details\b[^>\n]*>[ \t]*(?:\n?[ \t]*<summary>[^\n]*?<\/summary>[ \t]*)?\n/i.exec(source);
  if (!header) return;
  const tag = detailsTag(header[0]);
  if (!tag?.open) return;
  const start = header[0].length;
  let fence = '';
  let depth = 1;
  for (const match of source.slice(start).matchAll(/^ {0,3}(\S[^\n]*)/gm)) {
    const line = match[1].trimEnd();
    if (fence) {
      if (line.startsWith(fence) && !line.slice(fence.length).replaceAll(fence[0], '')) fence = '';
      continue;
    }
    fence = /^(?:`{3,}|~{3,})/.exec(line)?.[0] || '';
    if (/^<details\b/i.test(line)) depth++;
    if (!/^<\/details>$/i.test(line) || --depth) continue;
    const end = start + match.index;
    return {
      type: 'chatDetails', raw: source.slice(0, end + match[0].length),
      summary: tag.summary, expanded: /^\s*<details\s+open\b/i.test(header[0]),
      tokens: this.lexer.blockTokens(source.slice(start, end)),
    };
  }
}

export function chatDetailsExtension(escape, chevron) {
  return {
    name: 'chatDetails', level: 'block', tokenizer,
    renderer({ summary, expanded, tokens }) {
      const recap = /^quick-recap:\s*/i.exec(summary);
      const title = recap ? '<strong>Quick recap</strong>' + escape(summary.slice(recap[0].length)) : escape(summary);
      return `<details class="chat-details"${expanded ? ' open' : ''}><summary><span>${title}</span>${chevron}</summary>${this.parser.parse(tokens)}</details>`;
    },
  };
}
