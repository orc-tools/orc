export const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Inline Markdown limited to **bold** and `code`; everything else is escaped.
export function inlineMarkdown(text) {
  return String(text ?? '').split('`').map((part, index, parts) => {
    if (index % 2 === 1 && index < parts.length - 1) return `<code class="mono">${escapeHtml(part)}</code>`;
    const raw = index % 2 === 1 ? '`' + part : part;
    return escapeHtml(raw).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  }).join('');
}
