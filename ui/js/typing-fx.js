// Typing effects for the fun modes. Each mode registers a typing(at) hook with
// ui/js/fun-modes.js; this module works out where the caret went after an
// edit and hands the painted mode:
//   at.x, at.y     the caret, in viewport pixels
//   at.kind        'char', 'space', 'delete' or 'paste'
//   at.data        what was typed, for 'char'
//   at.streak      edits in quick succession, 1 for the first
//   at.fieldRect   the field's viewport rect, for effects along its edges
//   at.topEdge     { left, width }: the straight run of the top edge between
//                  the rounded corners of the composer (or the field), for
//                  effects that travel along it; one that stops on a corner
//                  stands proud of the curve and squares it off
//   at.spawn(className, text, place)
//                  adds one piece on the field's top edge above the caret, or
//                  wherever place's --x and --y say, and returns null once
//                  the layer is full
// Every theme, the swamp included, also heats the composer being typed in:
// --typing-heat on .newconv-prompt runs from 0 at 20 words a minute to 1 at
// 120, five edits to a word, and back to 0 once the streak ends. Each theme's
// stylesheet turns it into its own border and glow. The swamp has no hook, so
// heat is all it draws.
// Reduced motion, Reduce animations and forced colours draw nothing at all: they hide the layers
// while pieces would still pile up, and the stylesheets ignore the heat there.

import { funModeTyping, paintedFunMode } from './fun-modes.js';
import { animationsOff } from './motion.js';

// Pieces remove themselves when their animation ends, which never happens
// while animations are suppressed, as in print, so cap the pile.
const TYPING_PIECE_CAP = 80;
// The outer edge of the layer's clip path, past any viewport, since path()
// takes no percentages.
const TYPING_CLIP_FAR = 100000;
const TYPING_STREAK_GAP_MS = 700;
// index.html's --typing-heat transition, plus a frame or two.
const TYPING_HEAT_FADE_MS = 1100;
const TYPING_TEXT_INPUTS = new Set(['text', 'search', 'url', 'email', 'tel']);
// Laying out more text than this within a single paragraph before the caret costs more than the effect is worth.
const TYPING_MEASURE_LIMIT = 5000;
const TYPING_MIRRORED = [
  'boxSizing', 'width', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderStyle', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'fontFamily', 'fontSize',
  'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontFeatureSettings', 'lineHeight',
  'letterSpacing', 'wordSpacing', 'tabSize', 'textAlign', 'textIndent', 'textTransform', 'direction',
];

let typingStreak = 0;
let typingLastAt = -Infinity;
let typingStreakStart = 0;
let typingCalm = null;
let typingHotComposer = null;
let typingCooling = 0;
let typingRaf = 0;
let pendingEdits = [];
// composer -> the timer that ends its beat once the heat has faded
const typingFading = new Map();
const composerHeat = new WeakMap();
const layerClipPath = new WeakMap();

let cachedField = null;
let cachedFieldMetrics = null;
let cachedFrame = null;
let cachedFrameRadii = null;
let typingObserver = null;
let canvasContext = undefined;

let mirrorField = null;
let mirrorMetrics = null;
let mirrorScrolling = null;
let mirrorText = null;
let mirrorMarker = null;

function invalidateTypingCaches() {
  cachedField = null;
  cachedFieldMetrics = null;
  cachedFrame = null;
  cachedFrameRadii = null;
}

function observeTypingElements(field, frame) {
  if (typeof ResizeObserver !== 'function') return;
  if (!typingObserver) typingObserver = new ResizeObserver(invalidateTypingCaches);
  typingObserver.disconnect();
  if (field && typeof field.nodeType === 'number') typingObserver.observe(field);
  if (frame && frame !== field && typeof frame.nodeType === 'number') typingObserver.observe(frame);
}

function getCanvasContext() {
  if (canvasContext !== undefined) return canvasContext;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    canvasContext = ctx && typeof ctx.measureText === 'function' ? ctx : null;
  } catch {
    canvasContext = null;
  }
  return canvasContext;
}

function getFieldMetrics(field) {
  if (field === cachedField && cachedFieldMetrics) return cachedFieldMetrics;
  const style = getComputedStyle(field);
  const mirrored = {};
  for (const name of TYPING_MIRRORED) mirrored[name] = style[name];
  const fontSize = parseFloat(style.fontSize) || 14;
  const rawLineHeight = style.lineHeight;
  const lineHeight = !rawLineHeight || rawLineHeight === 'normal'
    ? fontSize * 1.2
    : (parseFloat(rawLineHeight) || fontSize * 1.2);
  const letterSpacing = !style.letterSpacing || style.letterSpacing === 'normal'
    ? 0 : (parseFloat(style.letterSpacing) || 0);
  const wordSpacing = !style.wordSpacing || style.wordSpacing === 'normal'
    ? 0 : (parseFloat(style.wordSpacing) || 0);
  const tabSize = Math.max(1, parseFloat(style.tabSize) || 8);
  const textTransform = style.textTransform || 'none';
  const direction = style.direction || 'ltr';
  const textAlign = style.textAlign || 'start';
  const fontVariant = style.fontVariant || 'normal';
  const fontFeatureSettings = style.fontFeatureSettings || 'normal';
  const textIndent = parseFloat(style.textIndent) || 0;
  const stretch = style.fontStretch && style.fontStretch !== 'normal' ? style.fontStretch + ' ' : '';
  const font = style.font || (style.fontFamily
    ? `${style.fontStyle || 'normal'} ${style.fontWeight || '400'} ${stretch}${style.fontSize || '14px'} ${style.fontFamily}`
    : '');
  const canCanvas = Boolean(font)
    && direction !== 'rtl'
    && (textAlign === 'start' || textAlign === 'left' || textAlign === '')
    && (fontVariant === 'normal' || fontVariant === '')
    && (fontFeatureSettings === 'normal' || fontFeatureSettings === '')
    && textIndent === 0
    && Boolean(getCanvasContext());

  cachedField = field;
  cachedFieldMetrics = {
    mirrored,
    paddingLeft: parseFloat(style.paddingLeft) || 0,
    paddingRight: parseFloat(style.paddingRight) || 0,
    paddingTop: parseFloat(style.paddingTop) || 0,
    borderLeft: parseFloat(style.borderLeftWidth) || 0,
    borderRight: parseFloat(style.borderRightWidth) || 0,
    borderTop: parseFloat(style.borderTopWidth) || 0,
    lineHeight,
    letterSpacing,
    wordSpacing,
    tabSize,
    textTransform,
    font,
    canCanvas,
  };
  return cachedFieldMetrics;
}

function getFrameRadii(frame) {
  if (frame === cachedFrame && cachedFrameRadii) return cachedFrameRadii;
  const style = getComputedStyle(frame);
  cachedFrame = frame;
  cachedFrameRadii = {
    tl: parseFloat(style.borderTopLeftRadius) || 0,
    tr: parseFloat(style.borderTopRightRadius) || 0,
    br: parseFloat(style.borderBottomRightRadius) || 0,
    bl: parseFloat(style.borderBottomLeftRadius) || 0,
  };
  return cachedFrameRadii;
}

// A field inside a design-system host, such as <orc-input type="password">,
// reaches the document retargeted to the host; composedPath has the real one.
function typingField(event) {
  const field = event.composedPath ? event.composedPath()[0] : event.target;
  if (!field || field.nodeType !== 1) return null;
  // xterm's hidden helper textarea follows its own cursor, not a caret.
  if (field.tagName === 'TEXTAREA') return field.classList.contains('xterm-helper-textarea') ? null : field;
  if (field.tagName === 'INPUT') return TYPING_TEXT_INPUTS.has(field.type) ? field : null;
  return field.isContentEditable ? field : null;
}

// Code that sets a value and fires a plain Event('input') has no inputType,
// so it draws nothing.
function typingKind(inputType, data) {
  if (!inputType) return null;
  // Committing an IME composition or a dead-key accent replaces the composed
  // text; insertCompositionText has already drawn each keystroke as a 'char'.
  if (inputType === 'deleteCompositionText' || inputType === 'insertFromComposition') return null;
  // Enter draws nothing: in a composer it starts the run or sends the message.
  if (inputType === 'insertLineBreak' || inputType === 'insertParagraph') return null;
  // A paste the page rewrites arrives as one insertText of the whole text.
  if (inputType.startsWith('insertFrom') || (inputType === 'insertText' && data?.length > 1)) return 'paste';
  if (inputType.startsWith('delete')) return 'delete';
  if (inputType.startsWith('insert')) return data === ' ' ? 'space' : 'char';
  return null;
}

function typingMirror() {
  let mirror = document.getElementById('typing-fx-mirror');
  if (!mirror) {
    mirror = document.createElement('div');
    mirror.id = 'typing-fx-mirror';
    mirror.setAttribute('aria-hidden', 'true');
    document.body.append(mirror);
    mirrorField = null;
    mirrorText = null;
    mirrorMarker = null;
  }
  return mirror;
}

function applyTextTransform(text, transform) {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') return text.replace(/\b\p{L}/gu, ch => ch.toUpperCase());
  return text;
}

function measureRun(ctx, text, metrics) {
  if (!text) return 0;
  if (ctx.font !== metrics.font) ctx.font = metrics.font;
  const hasNativeSpacing = 'letterSpacing' in ctx;
  if (hasNativeSpacing) {
    ctx.letterSpacing = metrics.letterSpacing ? metrics.letterSpacing + 'px' : '0px';
    ctx.wordSpacing = metrics.wordSpacing ? metrics.wordSpacing + 'px' : '0px';
  }
  const measureSegment = seg => {
    if (!seg) return 0;
    let w = ctx.measureText(seg).width;
    if (!hasNativeSpacing) {
      if (metrics.letterSpacing) w += Math.max(0, Array.from(seg).length - 1) * metrics.letterSpacing;
      if (metrics.wordSpacing) {
        let spaces = 0;
        for (let i = 0; i < seg.length; i++) if (seg[i] === ' ') spaces++;
        w += spaces * metrics.wordSpacing;
      }
    }
    return w;
  };
  if (!text.includes('\t')) return measureSegment(text);
  const tabPx = metrics.tabSize * measureSegment(' ');
  const parts = text.split('\t');
  let width = 0;
  for (let i = 0; i < parts.length; i++) {
    width += measureSegment(parts[i]);
    if (i < parts.length - 1 && tabPx > 0) {
      width = Math.max((Math.floor(width / tabPx) + 1) * tabPx, width + 1e-6);
    }
  }
  return width;
}

function measureCaretCanvas(field, fieldRect, metrics, value, lineStart, paragraph, multiline) {
  const ctx = getCanvasContext();
  const transformed = paragraph ? applyTextTransform(paragraph, metrics.textTransform) : '';
  let currentWidth = 0;
  let wrappedLines = 0;

  if (transformed) {
    if (!multiline) {
      currentWidth = measureRun(ctx, transformed, metrics);
    } else {
      const clientW = field.clientWidth > 0
        ? field.clientWidth
        : (fieldRect.width - metrics.borderLeft - metrics.borderRight);
      const contentWidth = Math.max(0, clientW - metrics.paddingLeft - metrics.paddingRight);
      const fullWidth = measureRun(ctx, transformed, metrics);
      if (fullWidth <= contentWidth || contentWidth <= 0) {
        currentWidth = fullWidth;
      } else {
        const tokens = transformed.match(/[^\s]+|\s+/g) || [];
        let currentLine = '';
        let pendingWrap = false;
        for (const token of tokens) {
          if (/^\s+$/.test(token)) {
            const candidate = currentLine + token;
            const candidateW = measureRun(ctx, candidate, metrics);
            if (candidateW <= contentWidth) {
              currentLine = candidate;
              currentWidth = candidateW;
              pendingWrap = false;
            } else {
              currentWidth = contentWidth;
              pendingWrap = true;
            }
            continue;
          }
          if (pendingWrap) {
            wrappedLines++;
            currentLine = '';
            currentWidth = 0;
            pendingWrap = false;
          } else if (currentLine !== '' && measureRun(ctx, currentLine + token, metrics) > contentWidth) {
            wrappedLines++;
            currentLine = '';
            currentWidth = 0;
          }
          const candidate = currentLine + token;
          const candidateW = measureRun(ctx, candidate, metrics);
          if (candidateW <= contentWidth) {
            currentLine = candidate;
            currentWidth = candidateW;
          } else {
            const chars = Array.from(token);
            let start = 0;
            while (start < chars.length) {
              let lo = 1;
              let hi = chars.length - start;
              let best = 1;
              while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                const slice = chars.slice(start, start + mid).join('');
                if (measureRun(ctx, slice, metrics) <= contentWidth) {
                  best = mid;
                  lo = mid + 1;
                } else {
                  hi = mid - 1;
                }
              }
              const chunk = chars.slice(start, start + best).join('');
              start += best;
              if (start < chars.length) {
                wrappedLines++;
                currentLine = '';
                currentWidth = 0;
              } else {
                currentLine = chunk;
                currentWidth = measureRun(ctx, chunk, metrics);
              }
            }
          }
        }
      }
    }
  }

  const rawX = fieldRect.left + metrics.borderLeft + metrics.paddingLeft + currentWidth - field.scrollLeft;
  const x = Math.min(Math.max(rawX, fieldRect.left), fieldRect.right);
  return {
    x,
    getY() {
      if (!multiline) return fieldRect.top + fieldRect.height / 2;
      let hardLines = 0;
      for (let i = 0; i < lineStart; i++) if (value[i] === '\n') hardLines++;
      const rawY = fieldRect.top + metrics.borderTop + metrics.paddingTop
        + (hardLines + wrappedLines + 0.5) * metrics.lineHeight - field.scrollTop;
      return Math.min(Math.max(rawY, fieldRect.top), fieldRect.bottom);
    },
  };
}

function measureCaretMirror(field, fieldRect, metrics, value, lineStart, paragraph, multiline) {
  const scrolling = multiline && field.scrollHeight > field.clientHeight;
  const mirror = typingMirror();
  if (mirrorField !== field || mirrorMetrics !== metrics || mirrorScrolling !== scrolling) {
    for (const name of TYPING_MIRRORED) mirror.style[name] = metrics.mirrored[name];
    mirror.style.whiteSpace = multiline ? 'pre-wrap' : 'pre';
    mirror.style.overflowWrap = multiline ? 'break-word' : 'normal';
    mirror.style.overflowY = scrolling ? 'scroll' : 'hidden';
    mirrorField = field;
    mirrorMetrics = metrics;
    mirrorScrolling = scrolling;
  }
  if (!mirrorMarker) {
    mirrorMarker = document.createElement('span');
    mirrorMarker.textContent = '\u200b';
  }
  let markerRect;
  if (typeof document.createTextNode === 'function') {
    if (!mirrorText) mirrorText = document.createTextNode('');
    mirrorText.data = paragraph;
    if (mirrorText.parentNode !== mirror || mirrorMarker.parentNode !== mirror) {
      mirror.textContent = '';
      mirror.append(mirrorText, mirrorMarker);
    }
    markerRect = mirrorMarker.getBoundingClientRect();
    // DOM copies of the page, such as the send-offs' copyPage, would carry what was typed.
    mirrorText.data = '';
  } else {
    mirror.textContent = paragraph;
    mirror.append(mirrorMarker);
    markerRect = mirrorMarker.getBoundingClientRect();
    mirror.textContent = '';
  }
  const rawX = fieldRect.left + markerRect.left - field.scrollLeft;
  const x = Math.min(Math.max(rawX, fieldRect.left), fieldRect.right);
  return {
    x,
    getY() {
      if (!multiline) return fieldRect.top + fieldRect.height / 2;
      let hardLines = 0;
      for (let i = 0; i < lineStart; i++) if (value[i] === '\n') hardLines++;
      const rawY = fieldRect.top + markerRect.top + hardLines * metrics.lineHeight
        - field.scrollTop + markerRect.height / 2;
      return Math.min(Math.max(rawY, fieldRect.top), fieldRect.bottom);
    },
  };
}

// A textarea or input never says where its caret is, so measure the text on the
// current paragraph up to the caret off-DOM with Canvas 2D, falling back to a
// hidden mirror for RTL, non-left alignment, or test fakes without Canvas.
function typingCaret(field, fieldRect, metrics, end) {
  const fallback = {
    x: fieldRect.left + Math.min(24, fieldRect.width / 2),
    getY: () => fieldRect.top + fieldRect.height / 2,
  };
  if (field.isContentEditable) {
    const selection = document.getSelection();
    const rect = selection && selection.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null;
    return rect && rect.height
      ? { x: rect.right, getY: () => rect.top + rect.height / 2 }
      : fallback;
  }
  const value = field.value;
  const multiline = field.tagName === 'TEXTAREA';
  const lineStart = multiline && end > 0 ? value.lastIndexOf('\n', end - 1) + 1 : 0;
  const paragraph = value.slice(lineStart, end);
  if (paragraph.length > TYPING_MEASURE_LIMIT) return fallback;
  if (metrics.canCanvas) {
    return measureCaretCanvas(field, fieldRect, metrics, value, lineStart, paragraph, multiline);
  }
  return measureCaretMirror(field, fieldRect, metrics, value, lineStart, paragraph, multiline);
}

function typingLayer(id) {
  let layer = document.getElementById(id);
  if (!layer) {
    layer = document.createElement('div');
    layer.id = id;
    layer.className = 'typing-fx';
    layer.setAttribute('aria-hidden', 'true');
    if (id === 'typing-fx-top') layer.setAttribute('popover', 'manual');
    layer.addEventListener('animationend', event => {
      const piece = event.target;
      if (!piece || piece.parentNode !== layer) return;
      piece.remove();
      if (id === 'typing-fx-top' && !layer.children.length && layer.matches(':popover-open')) layer.hidePopover();
    });
    document.body.append(layer);
  }
  return layer;
}

// A modal dialog or open popover sits in the top layer, above every z-index,
// so effects for a field inside one go to a popover layer of their own. It is
// raised above the newest dialog only when empty, which restarts nothing, and
// it closes again once empty, so it never covers a dialog or toast for longer
// than one effect.
function targetPieceLayer(raised) {
  if (!raised) return typingLayer('typing-fx');
  const top = typingLayer('typing-fx-top');
  return top.showPopover ? top : typingLayer('typing-fx');
}

function raisePieceLayer(layer) {
  if (layer.id !== 'typing-fx-top' || !layer.showPopover || layer.children.length) return;
  if (layer.matches(':popover-open')) layer.hidePopover();
  layer.showPopover();
}

function typingFrame(rect, rawRadii) {
  // CSS draws a radius past half the box no bigger than half, and a larger
  // arc in the clip path would cross the opposite edge.
  const clamp = raw => Math.min(raw, rect.width / 2, rect.height / 2);
  return {
    rect,
    tl: clamp(rawRadii.tl),
    tr: clamp(rawRadii.tr),
    br: clamp(rawRadii.br),
    bl: clamp(rawRadii.bl),
  };
}

// The layer never draws over the frame, so what is being typed stays readable.
// The hole takes the frame's rounded corners, so a piece passing a corner is
// cut along the curve rather than a square.
function frameClipPath(frame) {
  const { rect: { left: l, top: t, right: r, bottom: b }, tl, tr, br, bl } = frame;
  return `path(evenodd, "M0 0H${TYPING_CLIP_FAR}V${TYPING_CLIP_FAR}H0Z`
    + `M${l + tl} ${t}H${r - tr}A${tr} ${tr} 0 0 1 ${r} ${t + tr}V${b - br}A${br} ${br} 0 0 1 ${r - br} ${b}`
    + `H${l + bl}A${bl} ${bl} 0 0 1 ${l} ${b - bl}V${t + tl}A${tl} ${tl} 0 0 1 ${l + tl} ${t}Z")`;
}

function typingTopEdge(fieldRect, { tl, tr }) {
  const left = Math.min(tl, fieldRect.width / 2);
  const right = Math.min(tr, fieldRect.width / 2);
  return { left: fieldRect.left + left, width: fieldRect.width - left - right };
}

// data-typing-hot runs the composer's beat (see index.html's --typing-pulse).
// The heat fades over a second and the beat shows through it, so the mark
// outlasts the heat by that long.
function typingBeat(composer, hot) {
  if (hot) {
    clearTimeout(typingFading.get(composer));
    typingFading.delete(composer);
    if (!composer.hasAttribute('data-typing-hot')) composer.setAttribute('data-typing-hot', '');
  } else if (composer.hasAttribute('data-typing-hot') && !typingFading.has(composer)) {
    typingFading.set(composer, setTimeout(() => {
      typingFading.delete(composer);
      composer.removeAttribute('data-typing-hot');
    }, TYPING_HEAT_FADE_MS));
  }
}

function setComposerHeat(composer, value) {
  if (composerHeat.get(composer) === value) return;
  composerHeat.set(composer, value);
  composer.style.setProperty('--typing-heat', value);
}

function typingCool() {
  const composer = typingHotComposer;
  typingHotComposer = null;
  if (!composer) return;
  setComposerHeat(composer, '0');
  typingBeat(composer, false);
}

// The piece layer is clipped around the field, so the composer itself
// carries the heat. Fields outside a composer stay cold. It cools after the
// streak gap, so the border stays hot exactly as long as the streak.
function typingHeat(field, wpm) {
  const composer = field.closest('.newconv-prompt');
  if (!composer) return;
  clearTimeout(typingCooling);
  if (composer !== typingHotComposer) typingCool();
  typingHotComposer = composer;
  const heat = Math.min(Math.max((wpm - 20) / 100, 0), 1);
  setComposerHeat(composer, String(Math.round(heat * 100) / 100));
  // Every pulsing theme clamps --typing-beat to 0 at or below heat = 0.5 (70 WPM).
  typingBeat(composer, heat > 0.5);
  typingCooling = setTimeout(typingCool, TYPING_STREAK_GAP_MS);
}

function flushTypingFx() {
  typingRaf = 0;
  if (!pendingEdits.length) return;
  const batch = pendingEdits;
  pendingEdits = [];

  const typing = funModeTyping(paintedFunMode());
  const measuredFields = new Map();
  const frameQueue = [];

  // Phase 1: reads and off-DOM measurements before any style or DOM writes.
  if (typing) {
    for (const edit of batch) {
      const { field } = edit;
      if (field.isConnected === false) continue;
      let info = measuredFields.get(field);
      if (!info) {
        const fieldRect = field.getBoundingClientRect();
        if (!fieldRect.width || !fieldRect.height) {
          measuredFields.set(field, null);
          continue;
        }
        const frameEl = field.closest('.newconv-prompt') || field;
        const frameRect = frameEl === field ? fieldRect : frameEl.getBoundingClientRect();
        const needObserve = field !== cachedField || frameEl !== cachedFrame;
        const metrics = getFieldMetrics(field);
        const rawRadii = getFrameRadii(frameEl);
        if (needObserve) observeTypingElements(field, frameEl);
        const frame = typingFrame(frameRect, rawRadii);
        info = { fieldRect, metrics, frame, topEdge: typingTopEdge(fieldRect, frame) };
        measuredFields.set(field, info);
      }
      if (!info) continue;

      const { fieldRect, metrics, frame, topEdge } = info;
      const layer = targetPieceLayer(edit.raised);
      let entry = frameQueue.find(item => item.layer === layer);
      if (!entry) {
        entry = { layer, raised: edit.raised, clipPath: frameClipPath(frame), pieces: [], live: layer.children.length };
        frameQueue.push(entry);
      } else {
        entry.clipPath = frameClipPath(frame);
        entry.raised ||= edit.raised;
      }

      let caret = null;
      const getCaret = () => (caret ||= typingCaret(field, fieldRect, metrics, edit.end));
      const spawn = (className, text, place = {}) => {
        if (entry.live >= TYPING_PIECE_CAP) return null;
        entry.live++;
        const piece = document.createElement('span');
        piece.className = className;
        piece.textContent = text;
        const props = {
          '--x': place['--x'] !== undefined ? place['--x'] : getCaret().x + 'px',
          '--y': place['--y'] !== undefined ? place['--y'] : fieldRect.top + 'px',
          ...place,
        };
        for (const [name, value] of Object.entries(props)) piece.style.setProperty(name, value);
        entry.pieces.push(piece);
        return piece;
      };

      typing({
        get x() { return getCaret().x; },
        get y() { return getCaret().getY(); },
        kind: edit.kind,
        data: edit.data,
        streak: edit.streak,
        fieldRect,
        topEdge,
        spawn,
      });
    }
  }

  // Phase 2: writes (composer heat, popover raise, clip-path, batched piece append).
  for (const edit of batch) {
    if (edit.field.isConnected === false) continue;
    typingHeat(edit.field, edit.wpm);
  }
  for (const entry of frameQueue) {
    if (!entry.pieces.length) continue;
    if (entry.raised) raisePieceLayer(entry.layer);
    if (layerClipPath.get(entry.layer) !== entry.clipPath) {
      layerClipPath.set(entry.layer, entry.clipPath);
      entry.layer.style.setProperty('clip-path', entry.clipPath);
    }
    entry.layer.append(...entry.pieces);
  }
}

function typingFx(event) {
  if (!event.isTrusted || typingCalm?.matches || animationsOff()) return;
  const kind = typingKind(event.inputType, event.data);
  const field = kind && typingField(event);
  if (!field) return;
  typingStreak = event.timeStamp - typingLastAt < TYPING_STREAK_GAP_MS ? typingStreak + 1 : 1;
  typingLastAt = event.timeStamp;
  if (typingStreak === 1) typingStreakStart = event.timeStamp;
  const minutes = (event.timeStamp - typingStreakStart) / 60000;
  const wpm = minutes > 0 ? Math.round((typingStreak - 1) / 5 / minutes) : 0;
  clearTimeout(typingCooling);
  const path = event.composedPath ? event.composedPath() : [];
  const raised = path.some(node => (node.tagName === 'DIALOG' && node.open)
    || (node.hasAttribute?.('popover') && node.matches(':popover-open')));
  const end = field.isContentEditable ? 0 : (field.selectionEnd ?? field.value.length);
  pendingEdits.push({
    field,
    kind,
    data: event.data || '',
    streak: typingStreak,
    wpm,
    raised,
    end,
  });
  if (!typingRaf) typingRaf = requestAnimationFrame(flushTypingFx);
}

let typingFxStarted = false;

export function startTypingFx(initialEvent = null) {
  if (!typingFxStarted) {
    typingFxStarted = true;
    typingCalm = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('orc-theme-painted', invalidateTypingCaches);
      window.addEventListener('resize', invalidateTypingCaches);
    }
    document.addEventListener('input', typingFx, { capture: true, passive: true });
  }
  if (initialEvent) typingFx(initialEvent);
}
