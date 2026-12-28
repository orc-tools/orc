import { esc } from './core.js';
import { outsideMarkdownHtml } from './user-markdown.js';

// A reviewer's comment as Orc draws it wherever it is quoted: the PR card
// (chat-pr-card.js) and Answer mode (answer-mode.js).

// Text with its `code` spans set as code, the way GitHub shows a comment.
const inlineCodeHtml = text => esc(String(text)).replace(/`([^`\n]+)`/g, '<code>$1</code>');

export function plainParagraphsHtml(text) {
  return String(text).trim().split(/\n{2,}/).map(part => `<p>${inlineCodeHtml(part).replace(/\n/g, '<br>')}</p>`).join('');
}

// An agent's reply or a reviewer's comment reads as Markdown, through the safe
// reader for text that is not Orc's own; what you typed stays exactly as typed.
export const outsideReplyHtml = text => outsideMarkdownHtml(text, { newTab: true }) ?? plainParagraphsHtml(text);

// GitHub hides HTML comments, such as a review bot's finding markers, but
// shows them as written inside code.
const withoutHtmlComments = text => String(text ?? '').split(/(```[\s\S]*?(?:```|$)|`[^`\n]+`)/)
  .map((part, index) => index % 2 ? part : part.replace(/<!--[\s\S]*?(?:-->|$)/g, '')).join('').trim();

export const commentBodyHtml = text => outsideReplyHtml(withoutHtmlComments(text));

// Why Orc raises a comment it drafted: what is wrong, what it proposes, and
// how it knows. '' for a comment with neither fix nor proof, such as one from
// before drafts had them, or one you asked for.
export function commentWhyHtml(problem, { fix, proof }) {
  if (!fix && !proof) return '';
  const known = proof && (proof.kind === 'ran' ? `Orc ran it: ${proof.text}`
    : `Orc read the code, and ran nothing${proof.text ? `: ${proof.text}` : '.'}`);
  const rows = [['Problem', problem], ['Proposed', fix], ['Proof', known]].filter(([, text]) => text);
  return `<dl class="comment-why">${rows.map(([name, text]) => `<dt>${name}</dt><dd>${plainParagraphsHtml(text)}</dd>`).join('')}</dl>`;
}

// The code a comment is on, one line a row, with what it added and removed.
export function commentHunkHtml(diffHunk, cls) {
  if (!diffHunk) return '';
  return `<pre class="${cls}" aria-label="The code the comment is on">${diffHunk.split('\n').map(line => {
    const kind = line.startsWith('+') ? ' class="is-add"' : line.startsWith('-') ? ' class="is-del"' : '';
    return `<span${kind}>${esc(line) || ' '}</span>`;
  }).join('')}</pre>`;
}

// "assistant.rb:1599", or '' for a comment on the whole PR.
export const commentPlace = ({ path, line }) => (path ? `${path.split('/').pop()}${line ? `:${line}` : ''}` : '');
