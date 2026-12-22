// The QA browser's element inspector, inside the page under test.
//
// Orc.app runs this file in a content world of its own in the browser pane
// (app/main.swift, `inspectorWorld`): it shares the page's elements but not its
// globals, so the page's own scripts never see it, and it adds nothing to the
// page. It finds elements, reads their styles and reports where they are; the
// app draws the highlight over the pane, and the QA window (js/qa-inspector.js)
// draws the panel, labels, pins and note box.
//
// Commands come in through `__orcInspector.command({type, ...})`; what happens
// goes out as `{event, ...}` messages to the `orcQaInspector` handler that
// exists only in this world. The showcase and tests, which show the app in a
// plain frame, set `__orcInspectorFrame` before running this file, and then
// both go through postMessage with the QA window above the frame.
(() => {
  'use strict';
  if (globalThis.__orcInspector) return;

  const viaParent = globalThis.__orcInspectorFrame === true && window.parent !== window;
  const send = message => {
    try {
      if (viaParent) window.parent.postMessage({ orcInspector: 'event', message }, '*');
      else globalThis.webkit?.messageHandlers?.orcQaInspector?.postMessage(message);
    } catch {}
  };

  // ---------- nodes ----------

  const ids = new WeakMap();
  const nodes = new Map();
  let lastId = 0;
  function idOf(element) {
    let id = ids.get(element);
    if (!id) {
      id = 'n' + (++lastId);
      ids.set(element, id);
      nodes.set(id, new WeakRef(element));
    }
    return id;
  }
  function byId(id) {
    const element = typeof id === 'string' ? nodes.get(id)?.deref() : null;
    return element && element.isConnected ? element : null;
  }

  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
  const clip = (text, max) => (text.length > max ? text.slice(0, max - 1) + '…' : text);
  const tagOf = element => element.localName || element.nodeName.toLowerCase();

  // One element as the tree shows it: its tag, attributes, short text and how
  // many elements it holds.
  function summary(element) {
    const attrs = [];
    for (const attr of Array.from(element.attributes || []).slice(0, 12)) attrs.push([attr.name, clip(attr.value, 120)]);
    const children = element.children ? element.children.length : 0;
    let text = null;
    if (!children) {
      const own = (element.textContent || '').replace(/\s+/g, ' ').trim();
      if (own) text = clip(own, 80);
    }
    return { node: idOf(element), tag: tagOf(element), attrs, text, childCount: children, empty: VOID.has(tagOf(element)) };
  }

  const childSummaries = element => Array.from(element.children || [], summary);

  function ancestors(element) {
    const chain = [];
    for (let at = element; at && at.nodeType === 1; at = at.parentElement) chain.unshift(at);
    return chain;
  }

  // The short name a label or the path bar shows: tag, id and up to three classes.
  function shortName(element) {
    let name = tagOf(element);
    if (element.id) name += '#' + element.id;
    const classes = Array.from(element.classList || []).slice(0, 3);
    if (classes.length) name += '.' + classes.join('.');
    return name;
  }

  // A selector that finds this element and no other, as short as the page allows.
  function uniqueSelector(element) {
    const unique = selector => {
      try { return document.querySelectorAll(selector).length === 1 && document.querySelector(selector) === element; } catch { return false; }
    };
    if (element.id && unique('#' + CSS.escape(element.id))) return '#' + CSS.escape(element.id);
    for (const attr of ['data-testid', 'data-test', 'data-qa', 'data-action', 'name', 'aria-label']) {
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

  // ---------- colours, names and roles ----------

  function rgba(value) {
    const match = /(?:rgba?\(|color\(srgb\s+)([^)]+)\)/.exec(value || '');
    if (!match) return null;
    const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (parts.length < 3 || parts.slice(0, 3).some(Number.isNaN)) return null;
    const scale = match[0].startsWith('color') ? 255 : 1;
    const channel = index => Math.min(255, Math.max(0, parts[index] * scale));
    return { r: channel(0), g: channel(1), b: channel(2), a: parts.length > 3 && !Number.isNaN(parts[3]) ? parts[3] : 1 };
  }
  const hex = color => '#' + [color.r, color.g, color.b].map(part => Math.round(part).toString(16).padStart(2, '0')).join('').toUpperCase();
  const blend = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a), a: 1,
  });

  // The colours behind an element: its own background and its ancestors',
  // laid on white. A gradient counts as each of its colour stops, so contrast
  // can be judged against the worst of them; any other image is not read.
  function backgroundsOf(element) {
    const layers = [];
    let stops = null;
    for (let at = element; at && at.nodeType === 1; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (!stops && /gradient\(/.test(style.backgroundImage)) {
        const found = (style.backgroundImage.match(/(?:rgba?\(|color\(srgb\s+)[^)]+\)/g) || []).map(rgba).filter(Boolean);
        if (found.length) {
          stops = { at: layers.length, colors: found };
          if (found.every(color => color.a >= 1)) break;
        }
      }
      const color = rgba(style.backgroundColor);
      if (color && color.a > 0) {
        layers.push(color);
        if (color.a >= 1) break;
      }
    }
    const lay = list => list.reduceRight((under, top) => blend(top, under), { r: 255, g: 255, b: 255, a: 1 });
    if (!stops) return [lay(layers)];
    // The gradient sits over the colours found below it and under those above.
    const above = layers.slice(0, stops.at), below = lay(layers.slice(stops.at));
    return stops.colors.map(stop => lay([...above, blend(stop, below)]));
  }

  function luminance(color) {
    const channel = value => {
      const part = value / 255;
      return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  }
  function contrast(front, back) {
    const [light, dark] = [luminance(front), luminance(back)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  }

  const ROLES = {
    a: element => (element.hasAttribute('href') ? 'link' : null), button: () => 'button', nav: () => 'navigation',
    main: () => 'main', header: () => 'banner', footer: () => 'contentinfo', aside: () => 'complementary',
    form: () => 'form', ul: () => 'list', ol: () => 'list', li: () => 'listitem', table: () => 'table',
    img: element => (element.getAttribute('alt') === '' ? 'presentation' : 'img'), textarea: () => 'textbox',
    select: () => 'combobox', h1: () => 'heading', h2: () => 'heading', h3: () => 'heading', h4: () => 'heading',
    h5: () => 'heading', h6: () => 'heading', dialog: () => 'dialog', article: () => 'article', section: () => 'region',
    input: element => ({ checkbox: 'checkbox', radio: 'radio', range: 'slider', button: 'button', submit: 'button',
      reset: 'button', search: 'searchbox' })[element.type] || 'textbox',
  };
  function roleOf(element) {
    const explicit = element.getAttribute('role');
    if (explicit) return explicit.split(/\s+/)[0];
    return ROLES[tagOf(element)]?.(element) || null;
  }

  function nameOf(element) {
    const label = element.getAttribute('aria-label');
    if (label?.trim()) return clip(label.trim(), 80);
    const labelledBy = element.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
      if (text) return clip(text, 80);
    }
    if (element.id && element.labels?.length) {
      const text = Array.from(element.labels, node => node.textContent).join(' ').replace(/\s+/g, ' ').trim();
      if (text) return clip(text, 80);
    }
    for (const attr of ['alt', 'title', 'placeholder']) {
      const value = element.getAttribute(attr);
      if (value?.trim()) return clip(value.trim(), 80);
    }
    const text = (element.innerText ?? element.textContent ?? '').replace(/\s+/g, ' ').trim();
    return text ? clip(text, 80) : null;
  }

  function focusable(element) {
    if (element.disabled || element.closest?.('[inert]')) return false;
    if (element.tabIndex >= 0) return true;
    return false;
  }

  const px = value => Math.round(parseFloat(value) || 0);
  const round = value => Math.round(value * 10) / 10;

  // What the label beside a hovered element says.
  function tip(element) {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const color = rgba(style.color);
    const backs = backgroundsOf(element);
    const hasText = Array.from(element.childNodes).some(node => node.nodeType === 3 && node.textContent.trim());
    let ratio = null;
    let back = backs[0];
    if (hasText && color) {
      // Against a gradient, the stop the text reads worst on.
      for (const under of backs) {
        const value = contrast(blend(color, under), under);
        if (ratio == null || value < ratio) { ratio = value; back = under; }
      }
      ratio = Math.round(ratio * 10) / 10;
    }
    const size = parseFloat(style.fontSize) || 0;
    const weight = parseInt(style.fontWeight, 10) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const family = style.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    return {
      node: idOf(element), name: shortName(element),
      width: round(rect.width), height: round(rect.height),
      color: color ? hex(color) : null, background: hex(back), gradient: backs.length > 1,
      font: `${weight} ${round(size)}px ${family}`,
      contrast: ratio, contrastPasses: ratio == null ? null : ratio >= (large ? 3 : 4.5),
      label: nameOf(element), role: roleOf(element), focusable: focusable(element),
    };
  }

  // ---------- styles ----------

  // Specificity as [ids, classes, types] of one simple selector list item.
  function specificity(selector) {
    let text = selector.replace(/:(?:not|is|has)\(([^)]*)\)/g, ' $1 ').replace(/:where\([^)]*\)/g, '');
    const count = regex => { const found = text.match(regex); text = text.replace(regex, ' '); return found ? found.length : 0; };
    const ids_ = count(/#[\w-]+/g);
    const classes = count(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+(?:\([^)]*\))?/g);
    const types = count(/::?[\w-]+|(?:^|[\s>+~(])[a-zA-Z][\w-]*/g);
    return [ids_, classes, types];
  }
  const compareSpec = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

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

  const sourceName = sheet => {
    if (!sheet.href) return 'page <style>';
    try { return new URL(sheet.href).pathname.split('/').filter(Boolean).pop() || sheet.href; } catch { return sheet.href; }
  };

  // The rules that apply to an element, most specific first, each declaration
  // marked when a stronger one wins over it. Another site's stylesheet cannot
  // be read, so it only counts towards Computed.
  function rulesFor(element) {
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
        selector: clip(rule.selector, 160), source: rule.source, inline: Boolean(rule.inline),
        decls: rule.decls.slice(0, 60).map(decl => ({
          name: decl.name, value: clip(decl.value, 200), important: decl.important,
          overridden: winner.get(decl.name)?.decl !== decl,
        })),
      })),
      unreadable,
    };
  }

  const COMPUTED = [
    'display', 'position', 'box-sizing', 'width', 'height', 'margin', 'padding', 'border', 'border-radius',
    'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing',
    'text-align', 'text-transform', 'opacity', 'visibility', 'overflow', 'z-index', 'flex-direction',
    'justify-content', 'align-items', 'gap', 'grid-template-columns', 'box-shadow', 'transform', 'cursor',
  ];
  function computedFor(element) {
    const style = getComputedStyle(element);
    return COMPUTED.map(name => ({ name, value: clip(style.getPropertyValue(name) || '', 200) }))
      .filter(item => item.value !== '');
  }

  function boxModel(element) {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const sides = prefix => ['top', 'right', 'bottom', 'left'].map(side => px(style.getPropertyValue(`${prefix}-${side}${prefix === 'border' ? '-width' : ''}`)));
    const margin = sides('margin'), border = sides('border'), padding = sides('padding');
    return {
      margin, border, padding,
      width: round(Math.max(0, rect.width - border[1] - border[3] - padding[1] - padding[3])),
      height: round(Math.max(0, rect.height - border[0] - border[2] - padding[0] - padding[2])),
    };
  }

  function details(element) {
    const chain = ancestors(element);
    const children = {};
    for (const at of chain) children[idOf(at)] = childSummaries(at);
    const styles = rulesFor(element);
    return {
      node: idOf(element), selector: uniqueSelector(element), tip: tip(element),
      root: summary(document.documentElement), path: chain.map(at => ({ node: idOf(at), name: shortName(at) })),
      children, rules: styles.rules, unreadable: styles.unreadable, computed: computedFor(element), box: boxModel(element),
    };
  }

  // ---------- geometry ----------

  const rectOf = rect => ({ x: round(rect.left), y: round(rect.top), width: round(rect.width), height: round(rect.height) });

  // A ring between two rectangles as up to four boxes, so translucent fills
  // never lie on top of each other.
  function ring(outer, inner, fill) {
    const boxes = [];
    const add = (x, y, width, height) => { if (width > 0.5 && height > 0.5) boxes.push({ kind: 'box', fill, x: round(x), y: round(y), width: round(width), height: round(height) }); };
    add(outer.x, outer.y, outer.width, inner.y - outer.y);
    add(outer.x, inner.y + inner.height, outer.width, outer.y + outer.height - inner.y - inner.height);
    add(outer.x, inner.y, inner.x - outer.x, inner.height);
    add(inner.x + inner.width, inner.y, outer.x + outer.width - inner.x - inner.width, inner.height);
    return boxes;
  }

  function boxShapes(element) {
    const rect = element.getBoundingClientRect();
    const box = boxModel(element);
    const borderBox = { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
    const grow = (base, by, sign) => ({
      x: base.x - by[3] * sign, y: base.y - by[0] * sign,
      width: base.width + (by[1] + by[3]) * sign, height: base.height + (by[0] + by[2]) * sign,
    });
    const marginBox = grow(borderBox, box.margin, 1);
    const paddingBox = grow(borderBox, box.border, -1);
    const contentBox = grow(paddingBox, box.padding, -1);
    return [
      ...ring(marginBox, borderBox, 'margin'),
      ...ring(borderBox, paddingBox, 'border'),
      ...ring(paddingBox, contentBox, 'padding'),
      ...(contentBox.width > 0 && contentBox.height > 0 ? [{ kind: 'box', fill: 'content', ...rectOf({ left: contentBox.x, top: contentBox.y, width: contentBox.width, height: contentBox.height }) }] : []),
    ];
  }

  const outline = (element, dashed = false) => ({ kind: 'outline', dashed, ...rectOf(element.getBoundingClientRect()) });

  // Figma's measuring: the gap between the picked element and another, or
  // from it to each edge of one that holds it. Labels sit at each line's middle.
  function measure(from, to) {
    const box = element => { const rect = element.getBoundingClientRect(); return { x: rect.left, y: rect.top, width: rect.width, height: rect.height }; };
    const relation = to.contains(from) ? 'inside' : from.contains(to) ? 'around' : null;
    // js/measure-gaps.js runs just before this file.
    // eslint-disable-next-line no-undef
    return gapLines(box(from), box(to), relation).map(line => ({
      kind: 'line', x1: round(line.x1), y1: round(line.y1), x2: round(line.x2), y2: round(line.y2), label: String(Math.round(line.value)),
    }));
  }

  // ---------- state ----------

  const state = {
    mode: 'off',       // off | idle (panel open) | pick | annotate
    selected: null,    // the picked element
    hovered: null,     // under the pointer while picking or annotating
    marked: null,      // highlighted from the panel's tree, or the element a note is being written on
    measuring: null,   // the element measured to while ⌥ is held
    pins: [],          // [{id, selector}] notes on this page
    to: null,          // the second element of a pair being compared with its design
  };

  // ---------- beside a design ----------

  // While the page sits beside its design, each layer's element is found by its
  // selector, so the same two parts can be measured on both sides.
  let design = null;   // { root, layers: {id: selector}, guides: {x, y} }
  let layerIds = new WeakMap();
  let layersStale = false;
  let lastLayers = '';
  let lastPlace = '';
  let lastAim = '';

  function find(selector) {
    try { return selector ? document.querySelector(selector) : null; } catch { return null; }
  }
  const designRoot = () => (design ? find(design.layers[design.root]) : null);

  function placeIn(root, element) {
    const at = root.getBoundingClientRect(), rect = element.getBoundingClientRect();
    return { x: round(rect.left - at.left), y: round(rect.top - at.top), width: round(rect.width), height: round(rect.height) };
  }

  // The layer of an element, or of the one it fills.
  function partOf(root, element) {
    if (!element?.isConnected) return null;
    const box = placeIn(root, element);
    let layer = null;
    for (let at = element; at && !layer; at = at.parentElement) {
      if (JSON.stringify(placeIn(root, at)) !== JSON.stringify(box)) break;
      layer = layerIds.get(at) || null;
    }
    return { layer, name: nameOf(element) || shortName(element), box };
  }

  function postDesign() {
    const root = designRoot();
    if (layersStale) {
      layersStale = false;
      layerIds = new WeakMap();
      const boxes = {};
      for (const [id, selector] of root ? Object.entries(design.layers) : []) {
        const element = find(selector);
        if (!element) continue;
        layerIds.set(element, id);
        boxes[id] = placeIn(root, element);
      }
      const key = JSON.stringify(boxes);
      if (key !== lastLayers) {
        lastLayers = key;
        send({ event: 'layers', boxes });
      }
    }
    const corner = root?.getBoundingClientRect();
    const origin = corner ? { x: round(corner.left), y: round(corner.top) } : null;
    const place = JSON.stringify(origin);
    if (place !== lastPlace) {
      lastPlace = place;
      send({ event: 'place', origin });
    }
    if (!root) return;
    const aim = { from: partOf(root, state.selected), to: partOf(root, state.measuring || state.to) };
    const key = JSON.stringify(aim);
    if (key === lastAim) return;
    lastAim = key;
    // A pair picked in the design comes back to it as nothing new.
    if (aimedHere) send({ event: 'aim', ...aim });
  }
  let aimedHere = false;

  function guideLines() {
    const corner = design && designRoot()?.getBoundingClientRect();
    if (!corner) return [];
    return [
      ...design.guides.x.map(x => ({ kind: 'line', x1: round(corner.left + x), x2: round(corner.left + x), y1: 0, y2: innerHeight })),
      ...design.guides.y.map(y => ({ kind: 'line', x1: 0, x2: innerWidth, y1: round(corner.top + y), y2: round(corner.top + y) })),
    ];
  }

  let lastOverlay = '';
  function postOverlay() {
    let shapes = [];
    let labels = [];
    const message = { event: 'overlay' };
    if (state.mode === 'annotate') {
      const target = state.marked?.isConnected ? state.marked : state.hovered;
      if (target?.isConnected) {
        const rect = rectOf(target.getBoundingClientRect());
        if (target === state.marked) message.anchor = { node: idOf(target), rect };
        const radius = px(getComputedStyle(target).borderTopLeftRadius);
        shapes.push({ kind: 'outline', x: rect.x - 3, y: rect.y - 3, width: rect.width + 6, height: rect.height + 6, radius: radius + 3 });
      }
    } else if (state.mode !== 'off') {
      const selected = state.selected?.isConnected ? state.selected : null;
      const against = state.measuring || state.to;
      const measuring = against?.isConnected ? against : null;
      if (selected && measuring && measuring !== selected) {
        const lines = measure(selected, measuring);
        shapes = [outline(measuring, true), outline(selected), ...lines.map(({ label, ...line }) => line)];
        const rect = selected.getBoundingClientRect();
        labels = [
          { kind: 'size', x: round(rect.right + 6), y: round(rect.top + rect.height / 2), text: `${Math.round(rect.width)} × ${Math.round(rect.height)}` },
          ...lines.map(line => ({ kind: 'gap', x: round((line.x1 + line.x2) / 2), y: round((line.y1 + line.y2) / 2), vertical: line.x1 === line.x2, text: line.label })),
        ];
      } else {
        const focus = state.marked?.isConnected ? state.marked : state.hovered?.isConnected ? state.hovered : null;
        if (focus) shapes = design ? [outline(focus)] : boxShapes(focus);
        if (selected && selected !== focus) shapes.push(outline(selected));
      }
    }
    message.shapes = [...guideLines(), ...shapes];
    message.labels = labels;
    const key = JSON.stringify(message);
    if (key === lastOverlay) return;
    lastOverlay = key;
    send(message);
  }

  let lastPins = '';
  function postPins() {
    const pins = state.pins.map(pin => {
      let element = null;
      try { element = document.querySelector(pin.selector); } catch {}
      if (!element) return { id: pin.id, missing: true };
      const rect = element.getBoundingClientRect();
      return { id: pin.id, x: round(rect.right), y: round(rect.top), visible: rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth };
    });
    const key = JSON.stringify(pins);
    if (key === lastPins) return;
    lastPins = key;
    send({ event: 'pins', pins });
  }

  let framePending = false;
  function refresh() {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(() => {
      framePending = false;
      postOverlay();
      if (state.pins.length || lastPins !== '') postPins();
      if (hoverPending) postHover();
      if (design) postDesign();
    });
  }

  let lastHover = null;
  let hoverPending = false;
  function postHover() {
    hoverPending = false;
    const element = state.mode === 'pick' && !design && state.hovered?.isConnected && !state.measuring ? state.hovered : null;
    if (!element) {
      if (lastHover !== null) send({ event: 'hover', node: null });
      lastHover = null;
      return;
    }
    const message = { event: 'hover', node: idOf(element), tip: tip(element), rect: rectOf(element.getBoundingClientRect()) };
    const key = JSON.stringify(message);
    if (key === lastHover) return;
    lastHover = key;
    send(message);
  }

  // ---------- the pointer ----------

  const picking = () => state.mode === 'pick' || state.mode === 'annotate';
  const target = event => {
    const element = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    return element && element !== document ? element : null;
  };

  function onMove(event) {
    if (state.mode === 'off') return;
    const element = target(event);
    const measuring = event.altKey && state.selected?.isConnected && element && element !== state.selected ? element : null;
    const hovered = picking() ? element : null;
    if (measuring === state.measuring && hovered === state.hovered) return;
    if (measuring !== state.measuring) aimedHere = true;
    state.measuring = measuring;
    state.hovered = hovered;
    hoverPending = true;
    refresh();
  }

  function swallow(event) {
    if (!picking()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function onClick(event) {
    if (!picking()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const element = target(event);
    if (!element) return;
    if (state.mode === 'pick' && design) {
      // Picking goes on, as on the design: ⌥ picks the pair's second part.
      aimedHere = true;
      const second = event.altKey && state.selected?.isConnected && element !== state.selected;
      if (second) state.to = element;
      else {
        state.selected = element === state.selected && !state.to ? null : element;
        state.to = null;
      }
      state.measuring = null;
      refresh();
    } else if (state.mode === 'pick') {
      state.selected = element;
      state.hovered = null;
      state.measuring = null;
      state.mode = 'idle';
      hoverPending = true;
      refresh();
      send({ event: 'pick', details: details(element) });
    } else {
      state.marked = element;
      refresh();
      send({
        event: 'annotate', node: idOf(element), selector: uniqueSelector(element), label: nameOf(element),
        name: shortName(element), rect: rectOf(element.getBoundingClientRect()),
        page: location.pathname + location.search + location.hash,
      });
    }
  }

  function stopMeasuring() {
    if (!state.measuring) return;
    state.measuring = null;
    refresh();
  }

  // Beside a design ⌥ measures to what is already under the pointer. Either
  // side can have the keyboard, so each tells the other about the key.
  function altBesideDesign(down) {
    if (!down) return stopMeasuring();
    if (!picking() || !state.selected || !state.hovered || state.hovered === state.selected || state.measuring) return;
    aimedHere = true;
    state.measuring = state.hovered;
    refresh();
  }

  function onKey(event) {
    if (event.key === 'Alt' && design) {
      if (event.repeat) return;
      altBesideDesign(event.type === 'keydown');
      send({ event: 'alt', down: event.type === 'keydown' });
      return;
    }
    if (event.key === 'Alt' && state.selected) {
      if (event.type === 'keyup') stopMeasuring();
      return;
    }
    if (event.type === 'keydown' && event.key === 'Escape' && picking()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      send({ event: 'escape' });
    }
  }

  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu']) {
    window.addEventListener(type, swallow, true);
  }
  window.addEventListener('click', onClick, true);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  window.addEventListener('scroll', refresh, true);
  // The key can come up while something else has the keyboard.
  window.addEventListener('blur', stopMeasuring);
  const moved = () => { layersStale = true; refresh(); };
  window.addEventListener('resize', moved);
  // A picture or a stylesheet that arrives late moves what is below it.
  window.addEventListener('load', moved, true);
  document.addEventListener('mouseleave', () => {
    if (!state.hovered && !state.measuring) return;
    state.hovered = null;
    state.measuring = null;
    hoverPending = true;
    refresh();
  });

  // The tree follows the page: a change tells the QA window to ask again.
  let changeTimer = null;
  const watch = new MutationObserver(() => {
    if (state.mode === 'off' && !state.pins.length && !design) return;
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => {
      if (state.selected && !state.selected.isConnected) state.selected = null;
      if (state.to && !state.to.isConnected) state.to = null;
      moved();
      if (state.mode !== 'off') send({ event: 'changed' });
    }, 250);
  });
  const observe = () => watch.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  // Orc.app runs this when the document is parsed; a script run sooner waits.
  if (document.documentElement) observe();
  else document.addEventListener('readystatechange', observe, { once: true });

  // ---------- commands ----------

  function command(input) {
    const cmd = input && typeof input === 'object' ? input : {};
    switch (cmd.type) {
      case 'ready':
        reportPage(true);
        return null;
      case 'mode': {
        const mode = ['off', 'idle', 'pick', 'annotate'].includes(cmd.mode) ? cmd.mode : 'off';
        state.mode = mode;
        state.hovered = null;
        state.measuring = null;
        if (mode === 'off') { state.selected = null; state.to = null; state.marked = null; }
        if (mode !== 'annotate') state.marked = null;
        hoverPending = true;
        refresh();
        return { mode };
      }
      case 'select': {
        const element = byId(cmd.node);
        if (!element) return null;
        state.selected = element;
        if (state.mode === 'off') state.mode = 'idle';
        refresh();
        return details(element);
      }
      case 'details':
        return state.selected?.isConnected ? details(state.selected) : null;
      case 'mark':
        state.marked = byId(cmd.node);
        refresh();
        return Boolean(state.marked);
      case 'children': {
        const element = byId(cmd.node);
        return element ? childSummaries(element) : null;
      }
      case 'pins':
        state.pins = Array.isArray(cmd.notes) ? cmd.notes.filter(note => note && typeof note.id === 'string' && typeof note.selector === 'string').slice(0, 40) : [];
        lastPins = '';
        postPins();
        return state.pins.length;
      case 'reveal': {
        let element = null;
        try { element = document.querySelector(cmd.selector); } catch {}
        if (!element) return false;
        element.scrollIntoView({ block: 'center', inline: 'nearest' });
        refresh();
        return true;
      }
      // The design this page sits beside, or null for none.
      case 'design': {
        const layers = cmd.layers && typeof cmd.layers === 'object' ? cmd.layers : null;
        const guides = axis => (Array.isArray(cmd.guides?.[axis]) ? cmd.guides[axis].filter(Number.isFinite).slice(0, 20) : []);
        design = layers ? { root: cmd.root, layers, guides: { x: guides('x'), y: guides('y') } } : null;
        lastLayers = lastPlace = lastAim = '';
        layersStale = true;
        aimedHere = false;
        if (!design) state.to = null;
        refresh();
        return Boolean(designRoot());
      }
      case 'guides':
        if (!design) return null;
        for (const axis of ['x', 'y']) design.guides[axis] = (Array.isArray(cmd[axis]) ? cmd[axis] : []).filter(Number.isFinite).slice(0, 20);
        refresh();
        return true;
      // The pair picked in the design, by layer.
      case 'aim':
        if (!design) return null;
        aimedHere = false;
        state.selected = find(design.layers[cmd.from]);
        state.to = state.selected && find(design.layers[cmd.to]);
        state.measuring = null;
        refresh();
        return Boolean(state.selected);
      case 'alt':
        if (design) altBesideDesign(Boolean(cmd.down));
        return null;
      case 'scroll':
        if (Number.isFinite(cmd.x) && Number.isFinite(cmd.y)) window.scrollBy({ left: cmd.x, top: cmd.y, behavior: 'instant' });
        return null;
      case 'rect': {
        const element = byId(cmd.node);
        return element ? rectOf(element.getBoundingClientRect()) : null;
      }
      default:
        return null;
    }
  }

  globalThis.__orcInspector = { command };
  if (viaParent) {
    window.addEventListener('message', event => {
      const data = event.data;
      if (event.source !== window.parent || data?.orcInspector !== 'command') return;
      let result = null, error = null;
      try { result = command(data.command); } catch (failure) { error = String(failure?.message || failure); }
      send(error ? { event: 'reply', id: data.id, error } : { event: 'reply', id: data.id, result });
    });
  }
  let lastPage;
  function reportPage(force = false) {
    const page = location.pathname + location.search + location.hash;
    if (force !== true && page === lastPage) return;
    lastPage = page;
    send({ event: 'ready', page });
  }
  // In WKWebView the page calls history in a different script world.
  if (window.navigation) window.navigation.addEventListener('currententrychange', reportPage);
  else setInterval(reportPage, 400);
  window.addEventListener('popstate', reportPage);
  window.addEventListener('hashchange', reportPage);
  reportPage();
})();
