import { announce, esc } from './core.js';

// The images Orc shows (staged_images.TYPES in ui/staged_images.py), for the
// pickers that take nothing else. The others take any file.
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/bmp,image/avif';
export const ATTACH_LABEL = 'Attach files';
export const ATTACH_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/></svg>';

// The files a box of the shared attachment tray (ATTACHMENTS_JS in ui/serve.py)
// holds, as the paths its uploads were staged at.
export const trayImages = field => window.orcTextareaAttachments?.(field) || [];

// Holds the boxes inside `container` to `max` attachments each, however they
// come: pasted, dropped, or picked with a paperclip (`attach`). `fieldFor(event)`
// is the box an event is for, or null; `holder` names it in the message.
export function limitTrayImages(container, { max, fieldFor, holder, noun = 'attachments' }) {
  const roomFor = (field, files) => {
    const room = max - trayImages(field).length;
    if (files.length > room) announce(`${holder} holds at most ${max} ${noun}`);
    return [...files].slice(0, Math.max(0, room));
  };
  const attach = (field, files) => {
    const fit = roomFor(field, files);
    if (fit.length) window.orcAttachFiles?.(field, fit);
  };
  const overLimit = event => {
    const field = fieldFor(event);
    const items = [...(event.clipboardData?.items || event.dataTransfer?.items || [])]
      .filter(item => item.kind === 'file');
    if (!field || !items.length || items.length <= max - trayImages(field).length) return;
    // Captured before the shared paste and drop handlers, which take them all.
    event.preventDefault();
    event.stopImmediatePropagation();
    attach(field, event.dataTransfer?.files || items.map(item => item.getAsFile()).filter(Boolean));
  };
  container.addEventListener('paste', overLimit, true);
  container.addEventListener('drop', overLimit, true);
  return { attach };
}

// Keep native Undo and the composer's input handlers for sizing, mentions and draft saves.
export function replacePromptRange(prompt, start, end, text) {
  prompt.focus({ preventScroll: true });
  prompt.setSelectionRange(start, end);
  if (!document.execCommand('insertText', false, text)) {
    prompt.setRangeText(text, start, end, 'end');
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

// .nc-beam is the travelling border beam, which project-home.css draws.
export function promptComposerHtml({ id, label = 'Prompt', footer = '', rows = 6, placeholder = 'Describe the task…' }) {
  return '<div class="newconv-prompt" data-part="composer"><textarea id="' + esc(id) + '" rows="' + rows
    + '" placeholder="' + esc(placeholder) + '" aria-label="' + esc(label)
    + '"></textarea><footer>' + footer + '</footer><span class="nc-beam" aria-hidden="true"></span></div>';
}

// The composer shows typed list markers as • so a list reads as one while
// drafting; senders pass the text through here so agents and the chat
// transcript still receive a Markdown list.
// Where dictation says what it is doing: after the model and Side chat, so
// neither moves, or before the microphone in a bar with no model.
export function placeDictationProgress(surface, actions, progress) {
  const info = surface.querySelector('.chat-composer-info');
  const before = info?.querySelector(':scope > .chat-side-toggle') || info?.querySelector(':scope > :not(.chat-status)');
  if (before) before.after(progress);
  else (info || actions).prepend(progress);
}

export function composerText(value) {
  return value.replace(/^([ \t]*)• /gm, '$1- ');
}

export function bulletEdit(value, start, end, key, shift = false) {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  if (key === ' ') {
    if (start !== end || !/^[ \t]*[-*+]$/.test(value.slice(lineStart, start))) return null;
    return { from: start - 1, to: start, text: '• ', caret: start + 1 };
  }
  const lineEnd = value.indexOf('\n', start);
  const line = value.slice(lineStart, lineEnd < 0 ? value.length : lineEnd);
  const bullet = line.match(/^([ \t]*)(?:([-*+•])|(\d+)([.)])) (.*)/);
  if (!bullet) return null;
  if (key === 'Tab') {
    if (start !== end) return null;
    const removed = shift ? (bullet[1].startsWith('\t') ? 1 : Math.min(2, bullet[1].length)) : 0;
    if (shift && !removed) return null;
    const text = shift ? '' : '  ';
    return { from: lineStart, to: lineStart + removed, text, caret: Math.max(lineStart, start + text.length - removed) };
  }
  if (key !== 'Enter' || start !== end) return null;
  if (!bullet[5].trim()) return { from: lineStart, to: lineStart + line.length, text: '', caret: lineStart };
  const text = '\n' + bullet[1] + (bullet[2] || Number(bullet[3]) + 1 + bullet[4]) + ' ';
  return { from: start, to: end, text, caret: start + text.length };
}

const growState = new WeakMap();

// Holding the box's height while the composer collapses to be measured stops
// the timeline growing for that instant: WebKit clamps its scroll to fit and
// never restores it, so each keystroke would drop the view off the latest message.
export function autoGrow(prompt, { maxHeight } = {}) {
  const maxH = Math.round(maxHeight ?? window.innerHeight * 0.4);
  const value = prompt.value || '';
  if (!value) {
    if (prompt.style.height) prompt.style.height = '';
    // An empty composer uses the stylesheet's height. Its next edit must
    // measure anyway, so avoid forcing layout while mounting a whole Chat.
    growState.delete(prompt);
    return;
  }
  const prev = growState.get(prompt);
  const width = prompt.clientWidth;
  if (prev && width > 0 && prev.width === width && prev.maxH === maxH
      && value.length >= prev.len && prompt.style.height) {
    const sh = prompt.scrollHeight;
    if (sh > prompt.clientHeight) {
      prompt.style.height = `${Math.min(sh, maxH)}px`;
    }
    prev.len = value.length;
    return;
  }
  const box = prompt.parentElement;
  box.style.minHeight = `${box.offsetHeight}px`;
  prompt.style.height = 'auto';
  prompt.style.height = `${Math.min(prompt.scrollHeight, maxH)}px`;
  box.style.minHeight = '';
  growState.set(prompt, { len: value.length, width, maxH });
}

export function bindPromptComposer(area) {
  area.addEventListener('keydown', event => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || area.disabled || area.readOnly) return;
    const edit = bulletEdit(area.value, area.selectionStart, area.selectionEnd, event.key, event.shiftKey);
    if (!edit) return;
    event.preventDefault();
    area.setRangeText(edit.text, edit.from, edit.to, 'end');
    area.setSelectionRange(edit.caret, edit.caret);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // The shell marks a pointer focus on the composer's wrapper; only a real
  // focus move clears it, so a later Tab back in shows the keyboard ring.
  area.addEventListener('blur', () => {
    if (document.hasFocus()) delete area.closest('.newconv-prompt')?.dataset.suppressFocusRing;
  });

  const keyboard = () => document.documentElement.hasAttribute('data-phone-keyboard');
  const landscape = matchMedia('(min-width: 550px) and (max-height: 500px) and (pointer: coarse)');
  // WebKit keeps the old scroll position when the draft shrinks to one line.
  // Reveal the tapped line once, then leave scrolling to the reader.
  area.addEventListener('focus', () => {
    if (!landscape.matches || keyboard() || !area.value) return;
    const opening = new ResizeObserver(() => {
      if (!keyboard()) return;
      opening.disconnect();
      if (!landscape.matches || area.scrollHeight <= area.clientHeight) return;
      const at = area.selectionStart;
      if (at !== area.selectionEnd || at === area.value.length) return;
      // Keep the rest of the word for wrapping. Measure inside the mirror:
      // on iOS its viewport coordinates include the keyboard's pan.
      const style = getComputedStyle(area);
      const mirror = document.createElement('div');
      mirror.style.cssText = `position: fixed; visibility: hidden; width: ${area.clientWidth}px`;
      for (const key of ['boxSizing', 'font', 'lineHeight', 'letterSpacing', 'tabSize', 'paddingInline', 'whiteSpace', 'overflowWrap']) {
        mirror.style[key] = style[key];
      }
      const rest = document.createElement('span');
      rest.textContent = area.value.slice(at);
      mirror.append(area.value.slice(0, at), rest);
      document.body.append(mirror);
      const line = parseFloat(style.lineHeight);
      const top = Math.round(rest.offsetTop / line) * line;
      mirror.remove();
      if (top < area.scrollTop) area.scrollTop = top;
      else if (top + line > area.scrollTop + area.clientHeight) area.scrollTop = top + line - area.clientHeight;
    });
    opening.observe(area);
    area.addEventListener('blur', () => opening.disconnect(), { once: true });
  });

  // Tapping the arrow opens the menu before WebKit puts the panned page
  // back. Chat can report its scroll reset even after the editor resizes.
  // Dismiss on a scroll that moves the button from its restored position.
  const split = area.closest('.newconv-prompt')?.querySelector('#chat-send-options, #nc-start');
  split?.addEventListener('open', () => {
    if (!keyboard() || !landscape.matches) return;
    let anchor;
    const hold = event => {
      if (event.detail?.reason !== 'scroll' || keyboard()) return;
      const { top, left } = split.getBoundingClientRect();
      if (!anchor || (Math.abs(top - anchor.top) < 1 && Math.abs(left - anchor.left) < 1)) event.preventDefault();
    };
    // A long draft grows again after the width changes. Follow the button
    // without refocusing the first menu item or crossing the safe inset.
    const layout = new ResizeObserver(() => {
      if (keyboard()) return;
      anchor = split.getBoundingClientRect();
      split.menu.floatingLayer?.update();
      const panel = split.menu.menu;
      panel.style.left = `${Math.max(8, anchor.right - panel.offsetWidth)}px`;
    });
    layout.observe(area);
    split.addEventListener('cancel', hold);
    split.addEventListener('close', () => {
      layout.disconnect();
      split.removeEventListener('cancel', hold);
    }, { once: true });
  });
}
