// Facts about one element, read from the page it is on: its short name, a
// selector that finds it again, how it looks and the style rules that apply to
// it. Pointing at part of Orc (js/feedback-point.js) imports this file, and so
// does the Design tab for Figma's side (js/design-parts.js). The QA browser's
// inspector (js/qa-inspector.js) and `orc-figma check` (figma/measure.cjs) put it
// inside the page under test as plain text, so it may import nothing and hold
// function declarations only.

export function clipText(text, max) {
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

export function tagOf(element) {
  return element.localName || element.nodeName.toLowerCase();
}

// The short name a label or the path bar shows: tag, id and up to three classes.
export function shortName(element) {
  let name = tagOf(element);
  if (element.id) name += '#' + element.id;
  const classes = Array.from(element.classList || []).slice(0, 3);
  if (classes.length) name += '.' + classes.join('.');
  return name;
}

// A selector that finds this element and no other, as short as the page allows.
export function uniqueSelector(element) {
  const unique = selector => {
    try { return document.querySelectorAll(selector).length === 1 && document.querySelector(selector) === element; } catch { return false; }
  };
  if (element.id && unique('#' + CSS.escape(element.id))) return '#' + CSS.escape(element.id);
  for (const attr of ['data-testid', 'data-test', 'data-qa', 'data-id', 'data-action', 'name', 'aria-label']) {
    const value = element.getAttribute?.(attr);
    if (value && value.length <= 80) {
      const selector = `${tagOf(element)}[${attr}="${CSS.escape(value)}"]`;
      if (unique(selector)) return selector;
    }
  }
  const parts = [];
  for (let at = element; at && at.nodeType === 1 && at !== document.documentElement; at = at.parentElement) {
    let part = tagOf(at);
    if (at.id && unique('#' + CSS.escape(at.id))) {
      parts.unshift('#' + CSS.escape(at.id));
      break;
    }
    // A list row that names its item, which its place in the list does not.
    const item = at !== element && at.getAttribute('data-id');
    const row = item && `${part}[data-id="${CSS.escape(item)}"]`;
    if (row && unique(row)) {
      const selector = [row, ...parts].join(' > ');
      if (unique(selector)) return selector;
    }
    const classes = Array.from(at.classList || []).slice(0, 3).map(name => '.' + CSS.escape(name)).join('');
    part += classes;
    // The classes alone may already single it out; a position only when not.
    const plain = [part, ...parts].join(' > ');
    if (unique(plain)) return plain;
    const parent = at.parentElement;
    if (parent) {
      const same = Array.from(parent.children).filter(child => child.localName === at.localName);
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(at) + 1})`;
    }
    parts.unshift(part);
    const selector = parts.join(' > ');
    if (unique(selector)) return selector;
  }
  return parts.join(' > ') || tagOf(element);
}

export function nameOf(element) {
  const label = element.getAttribute('aria-label');
  if (label?.trim()) return clipText(label.trim(), 80);
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
    if (text) return clipText(text, 80);
  }
  if (element.id && element.labels?.length) {
    const text = Array.from(element.labels, node => node.textContent).join(' ').replace(/\s+/g, ' ').trim();
    if (text) return clipText(text, 80);
  }
  for (const attr of ['alt', 'title', 'placeholder']) {
    const value = element.getAttribute(attr);
    if (value?.trim()) return clipText(value.trim(), 80);
  }
  const text = (element.innerText ?? element.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text ? clipText(text, 80) : null;
}

// Where an element is on screen. Words in a line of text are only as tall as
// their letters there, and a design gives them the height of their lines.
export function boxOf(element) {
  const { x, y, width, height } = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const leading = parseFloat(style.lineHeight), edged = parseFloat(style.paddingTop) || parseFloat(style.borderTopWidth);
  if (style.display !== 'inline' || edged || !leading || !height || !element.textContent.trim()) return { x, y, width, height };
  const letters = element.getClientRects()[0].height;
  return { x, y: y - (leading - letters) / 2, width, height: height + leading - letters };
}

// A colour as [red, green, blue, alpha], whatever the page wrote it as.
export function rgbaOf(color) {
  const plain = /^rgba?\(([^)]*)\)$/.exec(color || '');
  if (plain) {
    const parts = plain[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (parts.length >= 3 && parts.every(Number.isFinite)) return [...parts.slice(0, 3).map(Math.round), parts[3] ?? 1];
  }
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!paint) return [0, 0, 0, 0];
  paint.canvas.width = paint.canvas.height = 1;
  paint.fillStyle = 'rgba(0, 0, 0, 0)';
  paint.fillStyle = color;
  paint.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = paint.getImageData(0, 0, 1, 1).data;
  return [red, green, blue, Math.round(alpha / 2.55) / 100];
}

// The element whose own words are all the words in this one, or null when it has
// none or they are in several places. A button's label is one; a card is not.
export function wordsIn(element) {
  if (/^(input|textarea|select)$/.test(element.localName)) return element;
  let at = element;
  for (;;) {
    const nodes = Array.from(at.childNodes).filter(node => (node.nodeType === 3 || node.nodeType === 1) && node.textContent.trim());
    if (!nodes.length) return null;
    if (nodes.some(node => node.nodeType === 3)) return at;
    if (nodes.length > 1) return null;
    [at] = nodes;
  }
}

// Where the words are in an element that also draws a box round them, such as a
// button: a design has those as two parts. Null when the element is only words.
export function wordsBoxOf(element) {
  const own = Array.from(element.childNodes).filter(node => node.nodeType === 3 && node.textContent.trim());
  if (!own.length) return null;
  const range = document.createRange();
  if (own.length === 1) range.selectNode(own[0]); else range.selectNodeContents(element);
  const words = range.getBoundingClientRect(), box = element.getBoundingClientRect(), style = getComputedStyle(element);
  if (!words.width || !words.height) return null;
  const boxed = ['paddingTop', 'paddingLeft', 'borderTopWidth', 'borderLeftWidth'].some(name => parseFloat(style[name]))
    || rgbaOf(style.backgroundColor)[3] || style.backgroundImage !== 'none';
  const leading = parseFloat(style.lineHeight) || words.height;
  const letters = range.getClientRects()[0].height, height = words.height + leading - letters;
  if (!boxed && box.height <= height + 2) return null;
  return { x: words.x, y: words.y - (leading - letters) / 2, width: words.width, height };
}

// The first family of a list the page can really draw with. One that never
// loaded draws as wide as the plain fonts behind it.
export function drawnFont(families) {
  const paint = document.createElement('canvas').getContext('2d');
  const names = (families || '').split(',').map(name => name.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
  const wide = (name, behind) => { paint.font = `40px ${name ? `"${name}", ` : ''}${behind}`; return paint.measureText('mmmMWWli10Qg@&').width; };
  const plain = /^(system-ui|-apple-system|blinkmacsystemfont|ui-[a-z-]+|sans-serif|serif|monospace|cursive|fantasy)$/i;
  return (paint && names.find(name => plain.test(name) || ['monospace', 'serif'].some(behind => wide(name, behind) !== wide('', behind)))) || names[0] || '';
}

// How an element looks, as the browser worked it out, so the same part of a
// design can be read the same way and set beside it. `fontOf` says which font of
// its list to name.
export function lookOf(element, fontOf) {
  const style = getComputedStyle(element);
  const px = value => Math.round(parseFloat(value) * 10) / 10 || 0;
  const sides = ['Top', 'Right', 'Bottom', 'Left'];
  const { width, height } = element.getBoundingClientRect();
  const round = corner => {
    const set = style[`border${corner}Radius`].split(' ')[0];
    return Math.min(set.endsWith('%') ? Math.round(parseFloat(set) * width / 10) / 10 : px(set), Math.round(Math.min(width, height) * 5) / 10);
  };
  const border = sides.map(side => px(style[`border${side}Width`]));
  const look = {
    padding: sides.map(side => px(style[`padding${side}`])),
    border, line: rgbaOf(style[`border${sides[Math.max(0, border.findIndex(Boolean))]}Color`]),
    corners: ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(round),
    fill: rgbaOf(style.backgroundColor),
    picture: style.backgroundImage !== 'none',
    shadow: style.boxShadow === 'none' ? '' : style.boxShadow,
    opacity: Number(style.opacity),
  };
  if (/flex|grid/.test(style.display)) {
    const down = style.display.includes('grid') ? style.gridTemplateColumns.split(' ').length < 2 : style.flexDirection.startsWith('column');
    look.gap = px(down ? style.rowGap : style.columnGap);
    look.down = down;
  }
  const words = wordsIn(element);
  if (words) {
    const type = words === element ? style : getComputedStyle(words);
    look.type = {
      font: fontOf ? fontOf(type.fontFamily) : type.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''),
      size: px(type.fontSize), weight: Number(type.fontWeight) || 400, leading: px(type.lineHeight),
      spacing: Math.round(parseFloat(type.letterSpacing) * 100) / 100 || 0, color: rgbaOf(type.color),
      italic: type.fontStyle !== 'normal', under: type.textDecorationLine === 'none' ? '' : type.textDecorationLine,
    };
  }
  return look;
}

// Whether there is a box to see in a look, not only what is in it.
export function isDrawn(look) {
  return Boolean(look && (look.fill[3] > 0.02 || look.picture || look.shadow || look.border.some(Boolean)));
}

// Specificity as [ids, classes, types] of one simple selector list item.
function specificity(selector) {
  let text = selector.replace(/:(?:not|is|has)\(([^)]*)\)/g, ' $1 ').replace(/:where\([^)]*\)/g, '');
  const count = regex => { const found = text.match(regex); text = text.replace(regex, ' '); return found ? found.length : 0; };
  const ids_ = count(/#[\w-]+/g);
  const classes = count(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+(?:\([^)]*\))?/g);
  const types = count(/::?[\w-]+|(?:^|[\s>+~(])[a-zA-Z][\w-]*/g);
  return [ids_, classes, types];
}
function compareSpec(a, b) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function splitTop(text, separator) {
  const parts = [];
  let depth = 0, quote = null, start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) { if (char === quote && text[index - 1] !== '\\') quote = null; continue; }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (char === separator && depth === 0) { parts.push(text.slice(start, index)); start = index + 1; }
  }
  parts.push(text.slice(start));
  return parts.map(part => part.trim()).filter(Boolean);
}

function declarations(style) {
  return splitTop(style.cssText || '', ';').map(item => {
    const colon = item.indexOf(':');
    if (colon < 1) return null;
    let value = item.slice(colon + 1).trim();
    const important = /!\s*important$/i.test(value);
    if (important) value = value.replace(/!\s*important$/i, '').trim();
    return { name: item.slice(0, colon).trim().toLowerCase(), value, important };
  }).filter(Boolean);
}

function sourceName(sheet) {
  if (!sheet.href) return 'page <style>';
  try { return new URL(sheet.href).pathname.split('/').filter(Boolean).pop() || sheet.href; } catch { return sheet.href; }
}

// The rules that apply to an element, most specific first, each declaration
// marked when a stronger one wins over it. Another site's stylesheet cannot
// be read, so it only counts towards Computed.
export function rulesFor(element) {
  const found = [];
  let order = 0;
  let unreadable = 0;
  const visit = (rules, source) => {
    for (const rule of rules) {
      order++;
      if (rule instanceof CSSStyleRule) {
        let matching = null;
        for (const selector of splitTop(rule.selectorText || '', ',')) {
          try {
            if (element.matches(selector)) {
              const spec = specificity(selector);
              if (!matching || compareSpec(spec, matching.spec) > 0) matching = { selector, spec };
            }
          } catch {}
        }
        if (matching) {
          const decls = declarations(rule.style);
          if (decls.length) found.push({ selector: matching.selector, source, spec: matching.spec, order, decls });
        }
        if (rule.cssRules?.length) visit(rule.cssRules, source);
      } else if (rule.cssRules) {
        if (rule.media && !matchMedia(rule.media.mediaText || 'all').matches) continue;
        if (typeof CSSSupportsRule !== 'undefined' && rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText)) continue;
        visit(rule.cssRules, source);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.disabled) continue;
    if (sheet.media?.mediaText && !matchMedia(sheet.media.mediaText).matches) continue;
    let rules;
    try { rules = sheet.cssRules; } catch { unreadable++; continue; }
    visit(rules, sourceName(sheet));
  }
  for (const sheet of Array.from(document.adoptedStyleSheets || [])) {
    try { visit(sheet.cssRules, 'adopted'); } catch {}
  }
  found.sort((a, b) => compareSpec(b.spec, a.spec) || b.order - a.order);
  const inline = element.getAttribute('style') ? declarations(element.style) : [];
  const list = [{ selector: 'element.style', source: null, inline: true, decls: inline }, ...found];
  // The winner of each property: important beats normal, then inline, then
  // specificity, then the later rule.
  const winner = new Map();
  const rank = (rule, decl) => [decl.important ? 1 : 0, rule.inline ? 1 : 0, ...(rule.spec || [0, 0, 0]), rule.order || 1e9];
  const better = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
  for (const rule of list) {
    for (const decl of rule.decls) {
      const current = winner.get(decl.name);
      if (!current || better(rank(rule, decl), current.rank)) winner.set(decl.name, { decl, rank: rank(rule, decl) });
    }
  }
  return {
    rules: list.filter(rule => rule.inline || rule.decls.length).slice(0, 40).map(rule => ({
      selector: clipText(rule.selector, 160), source: rule.source, inline: Boolean(rule.inline),
      decls: rule.decls.slice(0, 60).map(decl => ({
        name: decl.name, value: clipText(decl.value, 200), important: decl.important,
        overridden: winner.get(decl.name)?.decl !== decl,
      })),
    })),
    unreadable,
  };
}
