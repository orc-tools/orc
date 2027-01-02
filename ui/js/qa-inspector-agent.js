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
//
// The inspector vendor bundle, measure-gaps.js and element-facts.js run first.
(() => {
  'use strict';
  if (globalThis.__orcInspector) return;
  // eslint-disable-next-line no-undef
  const facts = { boxOf, clipText, drawnFont, isDrawn, lookOf, nameOf, rulesFor, shortName, tagOf, uniqueSelector, wordsBoxOf };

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

  // One element as the tree shows it: its tag, attributes, short text and how
  // many elements it holds.
  function summary(element) {
    const attrs = [];
    for (const attr of Array.from(element.attributes || []).slice(0, 12)) attrs.push([attr.name, facts.clipText(attr.value, 120)]);
    const children = element.children ? element.children.length : 0;
    let text = null;
    if (!children) {
      const own = (element.textContent || '').replace(/\s+/g, ' ').trim();
      if (own) text = facts.clipText(own, 80);
    }
    return { node: idOf(element), tag: facts.tagOf(element), attrs, text, childCount: children, empty: VOID.has(facts.tagOf(element)) };
  }

  const childSummaries = element => Array.from(element.children || [], summary);

  function ancestors(element) {
    const chain = [];
    for (let at = element; at && at.nodeType === 1; at = at.parentElement) chain.unshift(at);
    return chain;
  }

  // ---------- colours, names and roles ----------

  // Convert computed CSS colours to sRGB before compositing. Clip out-of-gamut
  // channels, but keep the full precision until the tooltip formats them.
  const { rgb, formatHex, wcagContrast, audit } = globalThis.orcInspectorTools;
  const channel = value => Math.min(1, Math.max(0, value ?? 0));
  function rgba(value) {
    const color = rgb(value);
    if (!color) return null;
    return { mode: 'rgb', r: channel(color.r), g: channel(color.g), b: channel(color.b), a: color.alpha ?? 1 };
  }
  const hex = color => formatHex(color).toUpperCase();
  const blend = (top, under) => ({
    mode: 'rgb',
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
        const found = (style.backgroundImage.match(/\b(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch)|color)\([^)]+\)/gi) || []).map(rgba).filter(Boolean);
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
    const lay = list => list.reduceRight((under, top) => blend(top, under), { mode: 'rgb', r: 1, g: 1, b: 1, a: 1 });
    if (!stops) return [lay(layers)];
    // The gradient sits over the colours found below it and under those above.
    const above = layers.slice(0, stops.at), below = lay(layers.slice(stops.at));
    return stops.colors.map(stop => lay([...above, blend(stop, below)]));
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
    return ROLES[facts.tagOf(element)]?.(element) || null;
  }

  function focusable(element) {
    if (element.disabled || element.closest?.('[inert]')) return false;
    if (element.tabIndex >= 0) return true;
    return false;
  }

  const px = value => Math.round(parseFloat(value) || 0);
  const round = value => Math.round(value * 10) / 10;
  const hasWords = element => Array.from(element.childNodes).some(node => node.nodeType === 3 && node.textContent.trim());

  // What the label beside a hovered element says.
  function tip(element) {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const color = rgba(style.color);
    const backs = backgroundsOf(element);
    let ratio = null;
    let back = backs[0];
    if (hasWords(element) && color) {
      // Against a gradient, the stop the text reads worst on.
      for (const under of backs) {
        const value = wcagContrast(blend(color, under), under);
        if (ratio == null || value < ratio) { ratio = value; back = under; }
      }
    }
    const size = parseFloat(style.fontSize) || 0;
    const weight = parseInt(style.fontWeight, 10) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const family = style.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    return {
      node: idOf(element), name: facts.shortName(element),
      width: round(rect.width), height: round(rect.height),
      color: color ? hex(color) : null, background: hex(back), gradient: backs.length > 1,
      font: `${weight} ${round(size)}px ${family}`,
      contrast: ratio, contrastPasses: ratio == null ? null : ratio >= (large ? 3 : 4.5),
      label: facts.nameOf(element), role: roleOf(element), focusable: focusable(element),
    };
  }

  // ---------- styles ----------

  const COMPUTED = [
    'display', 'position', 'box-sizing', 'width', 'height', 'margin', 'padding', 'border', 'border-radius',
    'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing',
    'text-align', 'text-transform', 'opacity', 'visibility', 'overflow', 'z-index', 'flex-direction',
    'justify-content', 'align-items', 'gap', 'grid-template-columns', 'box-shadow', 'transform', 'cursor',
  ];
  function computedFor(element) {
    const style = getComputedStyle(element);
    return COMPUTED.map(name => ({ name, value: facts.clipText(style.getPropertyValue(name) || '', 200) }))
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
    const styles = facts.rulesFor(element);
    return {
      node: idOf(element), selector: facts.uniqueSelector(element), tip: tip(element),
      root: summary(document.documentElement), path: chain.map(at => ({ node: idOf(at), name: facts.shortName(at) })),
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
    pointer: null,     // {x, y} of the pointer while picking
  };

  // ---------- beside a design ----------

  // While the page sits beside its design, each layer's element is found by its
  // selector, so the same two parts can be measured on both sides. `words` are the
  // layers that are only the words in what is found. The design keeps what is picked
  // and measured, so both sides say the same, and `shown` is what it says to draw
  // here. `picks` are the nodes picked here that it has no layer for, and `alt` is
  // whether it was last told that the key is down.
  let design = null;   // { root, layers: {id: selector}, words: Set, guides: {x, y}, shown, picks, alt }
  let layerIds = new WeakMap();
  let wordIds = new WeakMap();
  let fonts = new Map();
  let layersStale = false;
  let lastLayers = '';
  let lastPlace = '';
  let lastPoint = 'null';

  function find(selector) {
    try { return selector ? document.querySelector(selector) : null; } catch { return null; }
  }
  const designRoot = () => (design ? find(design.layers[design.root]) : null);

  // A box as the check measures it, from the frame's corner (figma/measure.cjs).
  function placeIn(root, box) {
    const at = root.getBoundingClientRect();
    return { x: round(box.x - at.left), y: round(box.y - at.top), width: round(box.width), height: round(box.height) };
  }
  function fontOf(families) {
    if (!fonts.has(families)) fonts.set(families, facts.drawnFont(families));
    return fonts.get(families);
  }

  // What a person sees at an element, as the design's side picks its own parts
  // (partFor() in design-parts.js): one that only holds others gives way to the
  // one it is in, and an icon to its button.
  const DRAWS = new Set(['img', 'svg', 'canvas', 'video', 'input', 'textarea', 'select', 'button', 'hr']);
  function seenAt(element) {
    if (!design || !element) return element;
    const icon = element.closest('svg'), button = icon?.closest('button, a');
    let at = button && !layerIds.has(icon) && !button.textContent.trim() ? button : icon || element;
    while (at.parentElement && !layerIds.has(at) && !DRAWS.has(facts.tagOf(at)) && !hasWords(at) && !facts.isDrawn(facts.lookOf(at))) at = at.parentElement;
    return at;
  }

  // The layer of an element, or of the one it fills, and of the words in it.
  function partOf(root, element) {
    const box = placeIn(root, facts.boxOf(element));
    let layer = null;
    for (let at = element; at && !layer; at = at.parentElement) {
      if (JSON.stringify(placeIn(root, facts.boxOf(at))) !== JSON.stringify(box)) break;
      layer = layerIds.get(at) || null;
    }
    return { layer, words: wordIds.get(element) || null, name: facts.shortName(element), box, ...(!layer && { look: facts.lookOf(element, fontOf) }) };
  }

  // What is under the pointer, and where in the frame that is.
  function pointed(root) {
    const { pointer, hovered } = state;
    if (!root || !pointer || state.mode !== 'pick' || !hovered?.isConnected) return null;
    const corner = root.getBoundingClientRect();
    return { node: idOf(hovered), x: round(pointer.x - corner.left), y: round(pointer.y - corner.top), part: partOf(root, hovered) };
  }

  function postDesign() {
    const root = designRoot();
    if (layersStale) {
      layersStale = false;
      layerIds = new WeakMap();
      wordIds = new WeakMap();
      fonts = new Map();
      const boxes = {};
      for (const [id, selector] of root ? Object.entries(design.layers) : []) {
        const element = find(selector);
        if (!element) continue;
        const box = facts.boxOf(element), words = design.words.has(id);
        (words ? wordIds : layerIds).set(element, id);
        boxes[id] = { ...placeIn(root, box), look: facts.lookOf(element, fontOf), ...(words && { words: placeIn(root, facts.wordsBoxOf(element) || box) }) };
      }
      for (const id of root ? design.picks : []) {
        const element = byId(id);
        if (element) boxes[id] = { ...placeIn(root, facts.boxOf(element)), look: facts.lookOf(element, fontOf) };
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
    const at = pointed(root), point = JSON.stringify(at);
    if (point === lastPoint) return;
    lastPoint = point;
    send({ event: 'point', at });
  }

  // While ⌥ is held the design measures to what is under the pointer. Either
  // side can have the keyboard, and a move says whether the key is down.
  function tellAlt(down) {
    if (!design || design.alt === down) return;
    design.alt = down;
    send({ event: 'alt', down });
  }

  function guideLines() {
    const corner = design && designRoot()?.getBoundingClientRect();
    if (!corner) return [];
    return [
      ...design.guides.x.map(x => ({ kind: 'line', x1: round(corner.left + x), x2: round(corner.left + x), y1: 0, y2: innerHeight })),
      ...design.guides.y.map(y => ({ kind: 'line', x1: 0, x2: innerWidth, y1: round(corner.top + y), y2: round(corner.top + y) })),
    ];
  }

  // What the design says to draw, from the corner of its frame: what is picked or
  // measured, and what there is to say about the part pointed at on either side. That
  // is only an outline until the design has caught up with the pointer.
  function shownShapes(focus) {
    const { shown } = design, corner = shown && designRoot()?.getBoundingClientRect();
    const caught = Boolean(corner) && shown.node === (focus ? idOf(focus) : null);
    const said = corner ? [shown.kept, ...(caught ? [shown.now] : [])] : [];
    const place = mark => Object.fromEntries(Object.entries(mark).map(([name, value]) => [name,
      /^x\d?$/.test(name) ? round(value - shown.left + corner.left) : /^y\d?$/.test(name) ? round(value - shown.top + corner.top) : value]));
    return { shapes: [...(focus && !caught ? [outline(focus)] : []), ...said.flatMap(({ shapes }) => shapes).map(place)],
      labels: said.flatMap(({ labels }) => labels).map(place) };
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
    } else if (design && state.mode !== 'off') {
      ({ shapes, labels } = shownShapes(state.hovered?.isConnected ? state.hovered : null));
    } else if (state.mode !== 'off') {
      const selected = state.selected?.isConnected ? state.selected : null;
      const measuring = state.measuring?.isConnected ? state.measuring : null;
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
        if (focus) shapes = boxShapes(focus);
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
    const element = seenAt(target(event));
    const measuring = event.altKey && state.selected?.isConnected && element && element !== state.selected ? element : null;
    const hovered = picking() ? element : null;
    state.pointer = { x: event.clientX, y: event.clientY };
    tellAlt(event.altKey);
    if (measuring === state.measuring && hovered === state.hovered) {
      if (design) refresh();
      return;
    }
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
    const element = seenAt(target(event));
    if (!element) return;
    if (state.mode === 'pick' && design) {
      // Picking goes on, as on the design, which decides what the press picks.
      state.hovered = element;
      state.pointer = { x: event.clientX, y: event.clientY };
      const at = pointed(designRoot());
      if (!at) return;
      const pick = at.part.layer ? null : at.node;
      design.picks = event.altKey ? [design.picks[0], pick] : [pick];
      send({ event: 'press', alt: event.altKey, at });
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
        event: 'annotate', node: idOf(element), selector: facts.uniqueSelector(element), label: facts.nameOf(element),
        name: facts.shortName(element), rect: rectOf(element.getBoundingClientRect()),
        page: location.pathname + location.search + location.hash,
      });
    }
  }

  function stopMeasuring() {
    if (!state.measuring) return;
    state.measuring = null;
    refresh();
  }

  function onKey(event) {
    if (event.key === 'Alt' && design) return void tellAlt(event.type === 'keydown');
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
  // What scrolls inside the page moves its parts about in the frame.
  window.addEventListener('scroll', event => { refresh(); if (design && event.target !== document) settle(); }, true);
  // The key can come up while something else has the keyboard.
  window.addEventListener('blur', () => { stopMeasuring(); tellAlt(false); });
  const moved = () => { layersStale = true; refresh(); };
  window.addEventListener('resize', moved);
  // A picture, a font or a stylesheet that arrives late moves what is below it.
  window.addEventListener('load', moved, true);
  document.fonts?.addEventListener('loadingdone', moved);
  // Out of a part and into none is out of the page: WebKit tells the document no
  // more than that.
  window.addEventListener('mouseout', event => {
    if (event.relatedTarget || (!state.hovered && !state.measuring)) return;
    state.hovered = null;
    state.measuring = null;
    state.pointer = null;
    hoverPending = true;
    refresh();
  }, true);

  // The tree follows the page: a change tells the QA window to ask again.
  let changeTimer = null;
  function settle() {
    if (state.mode === 'off' && !state.pins.length && !design) return;
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => {
      if (state.selected && !state.selected.isConnected) state.selected = null;
      moved();
      if (state.mode !== 'off') send({ event: 'changed' });
    }, 250);
  }
  const watch = new MutationObserver(settle);
  const observe = () => watch.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  // Orc.app runs this when the document is parsed; a script run sooner waits.
  if (document.documentElement) observe();
  else document.addEventListener('readystatechange', observe, { once: true });

  // ---------- commands ----------

  // Keep DOM references in this world. Only send enough to identify and
  // inspect each finding, never axe's HTML excerpts or the full page report.
  async function auditPage() {
    const { violations, incomplete } = await audit();
    const issues = [];
    let total = 0;
    for (const rule of violations) {
      total += rule.nodes.length;
      for (const { element, target, impact } of rule.nodes) {
        if (issues.length >= 100) break;
        issues.push({ node: element ? idOf(element) : null, selector: facts.clipText(target.flat().join(' › '), 200),
          impact, help: rule.help });
      }
    }
    return { issues, total, incomplete: incomplete.length };
  }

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
        if (mode === 'off') { state.selected = null; state.marked = null; }
        if (mode !== 'annotate') state.marked = null;
        hoverPending = true;
        refresh();
        return { mode };
      }
      case 'audit':
        return auditPage();
      case 'select': {
        const element = byId(cmd.node);
        if (!element) return null;
        if (cmd.reveal) element.scrollIntoView({ block: 'center', inline: 'nearest' });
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
        design = layers ? { root: cmd.root, layers, words: new Set(Array.isArray(cmd.words) ? cmd.words : []), guides: { x: guides('x'), y: guides('y') }, shown: null, picks: [], alt: false } : null;
        lastLayers = lastPlace = '';
        layersStale = true;
        lastPoint = 'null';
        // The design keeps what is picked beside it.
        state.selected = state.measuring = null;
        refresh();
        return Boolean(designRoot());
      }
      case 'guides':
        if (!design) return null;
        for (const axis of ['x', 'y']) design.guides[axis] = (Array.isArray(cmd[axis]) ? cmd[axis] : []).filter(Number.isFinite).slice(0, 20);
        refresh();
        return true;
      // What the design says to draw here.
      case 'show':
        if (!design) return null;
        design.shown = cmd.shown;
        refresh();
        return true;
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
    window.addEventListener('message', async event => {
      const data = event.data;
      if (event.source !== window.parent || data?.orcInspector !== 'command') return;
      let result = null, error = null;
      try { result = await command(data.command); } catch (failure) { error = String(failure?.message || failure); }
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
