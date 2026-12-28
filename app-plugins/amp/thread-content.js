import { esc } from '/js/core.js';

const chevron = '<svg class="chat-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

// Amp writes a file fence with comments around the lines each note explains.
// A final note can also run to the end of the file fence.
function fileBlock(file, language, text) {
  const details = element('details', 'chat-details amp-file');
  details.open = true;
  const summary = element('summary', '');
  summary.innerHTML = chevron;
  summary.append(element('code', '', file));
  details.append(summary);
  function code(chunk) {
    if (!chunk) return;
    const pre = element('pre', '');
    const body = element('code', '');
    for (const line of chunk.split('\n')) {
      const tone = language === 'diff' && (line.startsWith('@@') ? 'hunk' : ({ '+': 'add', '-': 'del' })[line[0]]);
      if (body.childNodes.length) body.append('\n');
      body.append(element('span', tone ? 'chat-diff-' + tone : '', line));
    }
    pre.append(body);
    details.append(pre);
  }
  const notes = /^[ \t]*(\/\/|#)[ \t]+@annotation[ \t]+(.+)\n([\s\S]*?)(?:\n[ \t]*\1[ \t]+@endannotation[ \t]*(?:\n|$)|(?![\s\S]))/gm;
  let start = 0;
  for (const note of text.matchAll(notes)) {
    code(text.slice(start, note.index).replace(/\n$/, ''));
    details.append(element('div', 'amp-note', note[2]));
    code(note[3]);
    start = note.index + note[0].length;
  }
  code(text.slice(start));
  return details;
}

function externalLink(url, label) {
  const link = element('a', '', label);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function mediaCard(item, items, thread) {
  const { src, label, kind } = item;
  const picture = kind === 'image';
  const card = element('div', 'chat-image amp-media');
  const frame = element(picture ? 'button' : 'div', 'chat-image-frame');
  const caption = element('span', 'chat-image-caption', label);
  card.append(frame, caption);
  function unavailable() {
    item.failed = true;
    const fallback = element('span', 'amp-unavailable', 'Preview unavailable. ');
    fallback.append(externalLink(thread, 'Open in Amp'));
    frame.replaceWith(fallback);
  }
  if (!src) {
    unavailable();
    return card;
  }
  const media = element(picture ? 'img' : kind, '');
  frame.append(media);
  if (picture) {
    frame.type = 'button';
    frame.setAttribute('aria-label', 'Enlarge ' + label);
    media.alt = label;
    media.loading = 'lazy';
    const loading = element('span', 'pending-status', 'Loading image…');
    frame.append(loading);
    media.onload = () => loading.remove();
    frame.onclick = () => {
      const images = items.filter(entry => entry.kind === 'image' && !entry.failed);
      window.postMessage({ type: 'orc-lightbox', i: images.indexOf(item),
        items: images.map(({ src, label }) => ({ src, label, alt: label, set: -1 })) }, location.origin);
    };
  } else {
    media.controls = true;
    media.playsInline = true;
    media.preload = 'none';
    media.setAttribute('aria-label', label);
  }
  media.onerror = unavailable;
  media.src = src;
  return card;
}

function gallery(layout, items, thread) {
  const carousel = layout === 'carousel' && items.length > 1;
  const group = element('div', 'amp-gallery ' + (carousel ? 'amp-carousel' : 'chat-image-gallery'));
  group.dataset.cols = String(layout === 'side-by-side' ? 2 : Math.min(items.length, 3));
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', layout === 'side-by-side' ? 'Side by side' : 'Gallery');
  const cards = items.map(item => mediaCard(item, items, thread));
  group.append(...cards);
  if (!carousel) return group;

  const controls = element('div', 'amp-paging');
  controls.innerHTML = `<button type="button" aria-label="Previous slide">${chevron}</button>
    <span aria-live="polite" aria-atomic="true"></span>
    <button type="button" aria-label="Next slide">${chevron}</button>`;
  group.append(controls);
  let current = 0;
  function show(index) {
    const old = cards[current];
    const refocus = old.contains(document.activeElement);
    old.querySelector('video, audio')?.pause();
    current = (index + cards.length) % cards.length;
    cards.forEach((card, i) => { card.hidden = i !== current; });
    const counter = controls.querySelector('span');
    counter.textContent = `${current + 1} / ${cards.length}`;
    counter.setAttribute('aria-label', `${items[current].label}, ${current + 1} of ${cards.length}`);
    if (refocus) cards[current].querySelector('button, video, audio, a')?.focus({ preventScroll: true });
  }
  show(0);
  controls.firstElementChild.onclick = () => show(current - 1);
  controls.lastElementChild.onclick = () => show(current + 1);
  group.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches('video, audio')) return;
    const delta = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    show(current + delta);
  };
  let touch;
  group.ontouchstart = event => {
    touch = event.touches.length === 1 && !event.target.closest('video, audio, .amp-paging') && event.touches[0];
  };
  group.ontouchend = event => {
    if (!touch) return;
    const dx = event.changedTouches[0].clientX - touch.clientX;
    const dy = event.changedTouches[0].clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > Math.max(40, Math.abs(dy) * 1.5)) show(current + (dx < 0 ? 1 : -1));
  };
  return group;
}

// Only the server's attachment index supplies sources. The Markdown, including
// Amp's file paths and preview fragments, cannot name a local file or action.
function attachment(message, href, text) {
  const item = message.media?.[href.split('#')[0]];
  if (!item || !['image', 'video', 'audio'].includes(item.kind)) return null;
  return { ...item, label: text || (item.kind === 'image' ? 'Image' : 'Recording') };
}

function assistant(row, message, thread) {
  // Sanitize the prose first. Build controls in the resulting DOM without
  // extending the HTML permissions of any message.
  const slots = [];
  const slot = build => `<span title="amp-${slots.push(build) - 1}"></span>`;
  const markdown = new window.marked.Marked({
    extensions: [{
      name: 'ampGallery', level: 'block',
      start(src) { return src.indexOf(':::gallery'); },
      tokenizer(src) {
        if (!src.startsWith(':::gallery')) return;
        const block = /^:::gallery[ \t]+(carousel|grid|side-by-side)[ \t]*\n([\s\S]*?)^:::[ \t]*(?:\n|$)/m.exec(src);
        if (!block || block.index !== 0) return;
        const tokens = this.lexer.inlineTokens(block[2]).filter(t => t.raw.trim());
        if (!tokens.length || tokens.some(t => t.type !== 'image')) return;
        const items = tokens.map(t => attachment(message, t.href, t.text) || { label: t.text || 'Attachment' });
        return { type: 'ampGallery', raw: block[0], layout: block[1], items };
      },
      renderer(token) { return slot(() => gallery(token.layout, token.items, thread)); },
    }],
    renderer: {
      html: token => esc(token.text),
      image(token) {
        const item = attachment(message, token.href, token.text);
        if (item) return slot(() => mediaCard(item, [item], thread));
        if (/^https:\/\/ampcode\.com\/artifacts\/[\w-]+(?:\?version=[\w-]+)?$/.test(token.href)) {
          return slot(() => externalLink(token.href, token.text || 'Open artifact'));
        }
        if (token.href === 'amp-terminal:') return slot(() => externalLink(thread, token.text || 'Open terminal in Amp'));
        return esc(token.text);
      },
      code(token) {
        const file = /^\{\s*\.([\w#+-]+)\s+file="([^"\n]+)"\s*\}$/.exec(token.lang || '');
        return file ? slot(() => fileBlock(file[2], file[1], token.text)) : false;
      },
      link(token) {
        const text = this.parser.parseInline(token.tokens);
        return /^https?:\/\//i.test(token.href) && !token.tokens.some(t => t.type === 'image')
          ? `<a href="${esc(token.href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text;
      },
    },
  });
  row.innerHTML = window.orcSafeHtml(markdown.parse(message.text));
  for (const place of row.querySelectorAll('span[title^="amp-"]')) {
    const parent = place.parentElement;
    const target = parent.matches('p') && parent.childNodes.length === 1 ? parent : place;
    target.replaceWith(slots[Number(place.title.slice(4))]());
  }
}

export function messageElement(message, thread) {
  const user = message.role === 'user';
  const row = element('div', user ? 'chat-row-user' : 'chat-md');
  if (user) {
    if (message.text) row.append(element('div', 'chat-bubble', message.text));
  } else {
    try { assistant(row, message, thread); }
    catch {
      row.className = 'amp-plain';
      row.textContent = message.text;
    }
  }
  const images = message.images?.map((url, i) => attachment(message, url, 'Attachment ' + (i + 1))).filter(Boolean);
  if (images?.length) row.append(gallery('grid', images, thread));
  return row;
}
