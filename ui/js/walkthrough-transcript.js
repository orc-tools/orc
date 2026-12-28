import { attachmentUrl } from './chat-timeline.js';
import { escapeHtml as esc, inlineMarkdown } from './qa-step-text.js';

// Walkthrough answers are read-only. Render the same exchange in the step
// and its Chat badge, without treating model output as links or actions.
export function walkthroughTranscript(rows, preview) {
  return rows.map((row, index) => {
    const previous = rows[index - 1]?.pictures;
    const images = row.pictures || [];
    const repeated = images.length === previous?.length && images.every((image, i) => image.path === previous[i].path);
    const pictures = repeated ? [] : images.map(({ path, label }) => {
      const url = attachmentUrl(path);
      return preview && url ? preview(url, label) : esc(label);
    });
    const feedback = row.kind === 'feedback';
    const answer = feedback ? '' : row.pending ? '<p class="tour-wait">Answering…</p>'
      : row.error ? `<p class="tour-error">${esc(row.error)}</p>` : `<p>${inlineMarkdown(row.answer)}</p>`;
    return `<article class="tour-exchange">
      <div class="tour-user">${feedback ? '<strong>Feedback</strong>' : ''}
        ${row.quote ? `<blockquote>${esc(row.quote)}</blockquote>` : ''}<p>${esc(row.text)}</p>
        ${pictures.length && !preview ? `<small>${pictures.join(' · ')}</small>` : ''}</div>
      ${pictures.length && preview ? `<div class="chat-image-gallery">${pictures.join('')}</div>` : ''}${answer}
    </article>`;
  }).join('');
}
