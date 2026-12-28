// Facts about one element, read from the page it is on: its short name, a
// selector that finds it again, and the style rules that apply to it. Pointing
// at part of Orc (js/feedback-point.js) imports this file. The QA browser's
// inspector (js/qa-inspector.js) puts it in front of its agent as plain text,
// inside the page under test, so it may import nothing and hold function
// declarations only.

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
