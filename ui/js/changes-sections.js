// Only the reading copy puts results and steps first. The editor, Copy and
// GitHub keep the Markdown's order.
const WARNING_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.4v.1"/></svg>';

export const isPictureHeading = node => node?.matches('h1,h2,h3,h4') &&
  /^(screenshots?|before and after|pictures)$/i.test(node.textContent.trim());
const isGallery = node => node.nodeType === Node.ELEMENT_NODE && node.matches('.changes-pictures');

const SECTIONS = [
  ['try', /^(how to (try|test) it|how to test|qa( steps)?|test plan)$/i],
  ['limitations', /^(known )?limitations$/i],
  ['checks', /^(checks|verification|self-verification)$/i],
  ['related', /^related fixes$/i],
];
const ROW_ORDER = ['checks', 'limitations', 'try', 'screenshots'];

const isHeading = node => node.nodeType === Node.ELEMENT_NODE && node.matches('h1, h2, h3, h4');
const nameOf = heading => heading.textContent.trim().replace(/\s*:$/, '');
const kindOf = heading => isPictureHeading(heading) ? 'screenshots'
  : SECTIONS.find(([, words]) => words.test(nameOf(heading)))?.[0];
const rank = heading => Number(heading.tagName[1]);

export const isSectionHeading = heading => Boolean(kindOf(heading));

function textBlock(className = '') {
  const node = document.createElement('div');
  node.className = `md ${className}`.trim();
  return node;
}

function readingSection(id, name) {
  if (id === 'try') {
    const card = document.createElement('section');
    card.className = 'changes-try';
    card.dataset.row = id;
    const title = document.createElement('h3');
    title.textContent = name;
    card.append(title, textBlock());
    return card;
  }
  const node = document.createElement('orc-accordion');
  node.className = 'changes-row';
  node.dataset.row = id;
  node.setAttribute('heading-level', '3');
  node.innerHTML = '<span class="changes-row-head" slot="summary"><span class="changes-row-name"></span></span>';
  node.querySelector('.changes-row-name').textContent = name;
  node.append(textBlock());
  return node;
}

const contentOf = node => node.querySelector(':scope > .md');

function firstSentence(content) {
  const block = content.querySelector('p, li, td, pre') || content;
  const words = block.textContent.replace(/\s+/g, ' ').trim();
  return /^.+?[.!?](?=\s|$)/.exec(words)?.[0] || words;
}

function describeResult(node) {
  const warning = node.dataset.row === 'limitations';
  if (!warning && node.dataset.row !== 'checks') return;
  const point = firstSentence(contentOf(node));
  if (!point) return;
  const head = node.querySelector('.changes-row-head');
  head.querySelector('.changes-row-name').classList.add('sr-only');
  if (warning) head.insertAdjacentHTML('beforeend', WARNING_ICON);
  const preview = document.createElement('span');
  preview.className = 'changes-row-preview';
  preview.textContent = point;
  head.append(' ', preview);
}

// `opened` holds the rows the reader has open, by description and section,
// because every rewrite of the description draws them again.
export const rowKey = node => {
  const host = node.closest('.pr-body-host');
  return `${host.dataset.body || host.dataset.published || ''}:${node.dataset.row}`;
};
const reopen = (node, opened) => node.toggleAttribute('open', opened.has(rowKey(node)));

export function rememberRow(node, opened) {
  const key = rowKey(node);
  if (node.open) opened.add(key);
  else opened.delete(key);
}

// Splits a rendered description into its open parts and its rows. Returns
// null, and changes nothing, when it has none of the sections Orc knows or
// when folding them would leave nothing to read.
export function foldSections(host, opened) {
  const source = contentOf(host);
  const nodes = source ? [...source.children] : [];
  const known = nodes.filter(node => isHeading(node) && kindOf(node));
  const opening = nodes.slice(0, nodes.indexOf(known[0]));
  const readable = known.some(heading => kindOf(heading) === 'try')
    || opening.some(node => !isHeading(node) && !isGallery(node) && node.textContent.trim());
  if (!known.length || !readable) return null;
  const level = Math.min(...known.map(rank));
  const lead = textBlock('changes-lead');
  const sections = [];
  const sectionText = (id, name) => {
    let section = sections.find(item => item.dataset.row === id);
    if (!section) sections.push(section = readingSection(id, name));
    return contentOf(section);
  };
  let into = lead;
  let described = false;
  // Steps can sit inside another section. Their peers start their own rows.
  let deepest = level;
  for (const node of [...source.childNodes]) {
    const kind = isHeading(node) && kindOf(node);
    if (isHeading(node) && (rank(node) <= deepest || kind === 'try')) {
      if (kind === 'try' || rank(node) < deepest) deepest = Math.max(level, rank(node));
      const name = nameOf(node);
      // With nothing said yet, the first section is the description.
      if (!kind && !described) into = lead;
      else {
        into = sectionText(kind || name.toLowerCase(), name);
        if (kind === 'try') {
          into.previousElementSibling.replaceChildren(...node.childNodes);
          continue;
        }
        // The row's name cannot hold a link, so a linked heading stays inside.
        if (!node.querySelector('a')) continue;
      }
    } else if (into === lead && isGallery(node)) {
      if (isPictureHeading(lead.lastElementChild)) lead.lastElementChild.remove();
      sectionText('screenshots', 'Screenshots').append(node);
      continue;
    } else if (into === lead && node.textContent.trim()) described = true;
    into.append(node);
  }
  const place = node => (ROW_ORDER.indexOf(node.dataset.row) + 1) || ROW_ORDER.length + 1;
  const rows = document.createElement('div');
  rows.className = 'changes-rows';
  rows.append(...sections.sort((a, b) => place(a) - place(b)));
  source.replaceWith(lead, rows);
  for (const node of sections) {
    if (node.dataset.row === 'try') continue;
    describeResult(node);
    reopen(node, opened);
  }
  return rows;
}

// Pictures the description never mentioned arrive with the run's evidence.
// Keep them in the same place as a written Screenshots section.
export function foldPictures(host, opened) {
  const rows = host.querySelector(':scope > .changes-rows');
  if (!rows) return;
  const loose = host.querySelectorAll(':scope > .changes-lead > .changes-pictures');
  let shots = rows.querySelector(':scope > [data-row="screenshots"]');
  if (loose.length && !shots) {
    shots = readingSection('screenshots', 'Screenshots');
    const firstExtra = [...rows.children].find(node => node.dataset.row && !ROW_ORDER.includes(node.dataset.row));
    rows.insertBefore(shots, firstExtra || null);
    reopen(shots, opened);
  }
  if (!shots) return;
  contentOf(shots).append(...loose);
}

// A note or Annotate can need something inside a closed row. It opens at once,
// so whatever scrolls to it next measures the final layout.
export function openRowOf(node) {
  const closed = node?.closest('.changes-row:not([open])');
  if (closed) {
    closed.setAttribute('no-motion', '');
    closed.open = true;
    closed.removeAttribute('no-motion');
  }
  node?.closest('[data-section-body="verification"][hidden]')?.previousElementSibling.click();
}
