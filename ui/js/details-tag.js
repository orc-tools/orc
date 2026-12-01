// A PR body's collapsed section is raw HTML that GitHub draws as a disclosure:
// `<details>` with an optional `<summary>` on its first lines, and `</details>`
// after the Markdown it hides. Neither of Orc's Markdown views draws raw HTML,
// so both read the tags here and draw them themselves.
const DETAILS_OPEN = /^<details(?:\s+open(?:=(?:""|"open"))?)?\s*>\s*(?:<summary>([\s\S]*?)<\/summary>)?$/i;
const DETAILS_CLOSE = /^<\/details>$/i;

// { open: true, summary } for an opening tag, { open: false } for a closing
// one, or null for any other HTML. The summary is plain text, tags removed.
export function detailsTag(raw) {
  const source = String(raw ?? '').trim();
  if (DETAILS_CLOSE.test(source)) return { open: false };
  const match = DETAILS_OPEN.exec(source);
  if (!match) return null;
  const summary = (match[1] ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  return { open: true, summary: summary || 'Details' };
}
