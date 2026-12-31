// Notion's Markdown as the Markdown Orc draws. Notion adds its own tags for
// callouts, columns, toggles, tables and mentions, and indents what is inside
// them with tabs, which plain Markdown would read as a code block. Whatever is
// not known here stays in the text, where the renderer shows it as written.

const CONTAINERS = 'callout|columns|column|details|toggle|synced_block|synced_block_reference|p';
const WRAPPER_START = new RegExp(`^<(${CONTAINERS})(\\s[^>]*)?>$`);
const WRAPPER_END = new RegExp(`^</(${CONTAINERS})>$`);
const CODE_FENCE = /^\s*(`{3,}|~{3,})/;
const LIST_ITEM = /^(?:[-*+]|\d+[.)])\s/;
const BLOCK_ATTRS = /\s*\{(?:\s*[a-z_-]+="[^"]*")+\s*\}\s*$/;

const attribute = (attrs, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(attrs || '')?.[1] || '';
const linkText = text => text.replace(/<[^>]*>/g, '').replace(/([[\]])/g, '\\$1').trim();

function reference(tag, attrs, inner) {
  if (tag === 'mention-date') return [attribute(attrs, 'start'), attribute(attrs, 'end')].filter(Boolean).join(' – ');
  const url = attribute(attrs, 'url');
  const person = tag === 'mention-user' || url.startsWith('user:');
  const text = linkText(inner || '') || (person ? 'someone' : 'Notion page');
  if (person) return `@${text}`;
  return /^https:\/\/[^\s()]+$/.test(url) ? `[${text}](${url})` : text;
}

// Changes the text around inline code and leaves the code as it was typed.
function aroundCode(text, change) {
  const codes = [];
  const masked = text.replace(/(?<!`)(`+)(?!`)(.*?)(?<!`)\1(?!`)/g, code => `\uE000${codes.push(code) - 1}\uE000`);
  return change(masked).replace(/\uE000(\d+)\uE000/g, (mark, at) => codes[at] ?? mark);
}

const inlineMarks = line => aroundCode(line, text => text
    .replace(/<(mention(?:-[a-z-]+)?|page|database|folder)(\s[^>]*?)?(?:\/>|>(.*?)<\/\1>)/g,
      (_, tag, attrs, inner) => reference(tag, attrs, inner))
    .replace(/<\/?span(?:\s[^>]*)?>/g, '')
    .replace(/<(?:empty-block|table_of_contents)(?:\s[^>]*)?\/>/g, '')
    .replace(BLOCK_ATTRS, ''));

function tableLines(source) {
  const rows = [...source.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) =>
    [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(([, cell]) =>
      inlineMarks(cell.trim()).replace(/\s*\n\s*/g, '<br>').replace(/(?<!\\)\|/g, '\\|')));
  const width = Math.max(0, ...rows.map(row => row.length));
  if (!width) return [];
  const line = cells => `| ${Array.from({ length: width }, (_, i) => cells[i] || ' ').join(' | ')} |`;
  return ['', line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line), ''];
}

// Every tag that wraps blocks gets a line of its own, so a callout written on
// one line reads as one written over several.
const WRAPPER = `</?(?:${CONTAINERS})(?:\\s[^>]*)?>`;
const splitWrappers = line => aroundCode(line, text => text.replace(/<summary>(.*?)<\/summary>/g, '\n**$1**\n')
  .replace(new RegExp(WRAPPER, 'g'), '\n$&\n')).split('\n').filter(part => part.trim());

export function notionMarkdown(text) {
  const out = [];
  const open = [];
  let fence = '';
  let list = false;
  let rows = null;
  const push = line => out.push((open.filter(tag => tag === 'callout').map(() => '> ').join('') + line).trimEnd());
  // A line inside `open` containers is indented by up to that many tabs.
  const dedent = line => line.replace(new RegExp(`^\\t{0,${open.length}}`), '');

  for (const raw of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const mark = CODE_FENCE.exec(raw)?.[1];
    if (fence) {
      push(dedent(raw));
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && raw.trim() === mark) fence = '';
      continue;
    }
    if (rows || /^\s*<table[\s>]/.test(raw)) {
      (rows ||= []).push(raw);
      if (raw.includes('</table>')) {
        tableLines(rows.join('\n')).forEach(push);
        rows = null;
      }
      continue;
    }
    if (mark) {
      fence = mark;
      push(list ? dedent(raw) : raw.trimStart());
      continue;
    }
    if (!raw.trim()) {
      push('');
      continue;
    }
    for (const part of splitWrappers(raw)) {
      const start = WRAPPER_START.exec(part.trim());
      const end = WRAPPER_END.exec(part.trim());
      if (start) {
        push('');
        open.push(start[1]);
        const icon = start[1] === 'callout' && attribute(start[2], 'icon');
        // An icon stored as a picture has no character to show.
        if (icon && !/[/:]/.test(icon)) push(icon);
        list = false;
        continue;
      }
      if (/^\*\*.*\*\*$/.test(part) && raw.includes('<summary>')) {
        push(inlineMarks(part));
        push('');
        continue;
      }
      if (end) {
        const at = open.lastIndexOf(end[1]);
        if (at >= 0) open.length = at;
        push('');
        list = false;
        continue;
      }
      const line = dedent(part);
      const body = line.trimStart();
      // Tabs nest a list. Anywhere else they only say what the block is under.
      if (LIST_ITEM.test(body)) list = true;
      else if (line === body) list = false;
      push(inlineMarks(list ? line : body));
    }
  }
  // A table cut off before its end is still worth reading.
  if (rows) out.push(...rows);
  return out.join('\n');
}
