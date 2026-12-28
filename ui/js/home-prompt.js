import { onReducedMotionChange, reducedMotion } from './motion.js';
import { homePref, onHomePrefsChange, setHomePref } from './home-prefs.js';
import { loadStyle } from './lazy-css.js';
import { PHONE_MEDIA } from './layout-media.js';
import { mediaKind } from './chat-timeline.js';
import { replacePromptRange, trayImages } from './prompt-composer.js';
import { esc, GEAR_ICON, isOtherComputerWindow } from './core.js';
import { homeMedia } from './home-media.js';
import { closeIcon, homeIcon } from './run-pictures.js';
import { homeActionIcon, mountHomeActions } from './home-actions.js';

const historyIcon = homeActionIcon('history');

function read(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}

function homeSettings(root, getWorking, { onSectionChange } = {}) {
  const controls = document.createElement('div');
  controls.className = 'home-controls';
  controls.innerHTML = `<button type="button" aria-expanded="false" aria-controls="home-settings" aria-label="Home screen settings">${GEAR_ICON}</button>
    <section id="home-settings" role="dialog" aria-label="Home screen" hidden>
      <header><strong>Home screen</strong><button type="button" aria-label="Close settings">${closeIcon}</button></header>
      <label>Suggested actions<input type="checkbox" role="switch" data-home-pref="homeSuggestedActions"></label>
      <label>Recently merged<input type="checkbox" role="switch" data-home-pref="homeRecentlyMerged"></label>
      <label>Sticky notes<input type="checkbox" role="switch" data-home-pref="homeStickyNotes"></label>
      <label>Reminders<input type="checkbox" role="switch" data-home-pref="homeReminders"></label>
      <hr class="home-settings-divider">
      <label>Enable animation<input type="checkbox" role="switch" data-home-motion="animation"></label>
      <label><span>Dynamic homepage<small>Show more fireflies and mist as more runs start.</small></span>
        <input type="checkbox" role="switch" aria-label="Dynamic homepage" data-home-motion="dynamic"></label>
    </section>`;
  root.append(controls);
  const [gear, close] = controls.querySelectorAll('button');
  const animate = controls.querySelector('[data-home-motion="animation"]');
  const dynamic = controls.querySelector('[data-home-motion="dynamic"]');
  const sectionSwitches = [...controls.querySelectorAll('[data-home-pref]')];
  const card = controls.querySelector('section');
  let animation = read('orcHomeAnimation', 'on') === 'on';
  // Start everyone on once, then remember new opt-outs.
  const dynamicKey = 'orcHomeDynamicV2';
  dynamic.checked = read(dynamicKey, 'on') === 'on';

  function syncSections() {
    for (const input of sectionSwitches) {
      input.checked = homePref(input.dataset.homePref);
    }
    onSectionChange?.();
  }
  for (const input of sectionSwitches) {
    input.onchange = () => setHomePref(input.dataset.homePref, input.checked);
  }
  onHomePrefsChange(syncSections);
  syncSections();

  function density() {
    if (!dynamic.checked) {
      delete root.dataset.homeDensity;
      return;
    }
    const working = getWorking();
    if (working) root.dataset.homeDensity = Math.min(3, Math.ceil(working.length / 2));
    else root.dataset.homeDensity ??= '0';
  }
  function updateMotion() {
    animate.disabled = reducedMotion();
    animate.checked = !animate.disabled && animation;
    animate.parentElement.title = animate.disabled ? 'Motion is reduced in Orc or system settings.' : '';
    root.toggleAttribute('data-home-still', !animate.checked);
    density();
  }
  animate.onchange = () => {
    animation = animate.checked;
    write('orcHomeAnimation', animation ? 'on' : 'off');
    updateMotion();
  };
  dynamic.onchange = () => {
    write(dynamicKey, dynamic.checked ? 'on' : 'off');
    density();
  };
  onReducedMotionChange(updateMotion);
  updateMotion();

  const open = (show, focus = true) => {
    card.hidden = !show;
    gear.setAttribute('aria-expanded', show);
    if (focus) (show ? close : gear).focus({ preventScroll: true });
  };
  gear.onclick = () => open(card.hidden);
  close.onclick = () => open(false);
  controls.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !card.hidden) {
      event.preventDefault();
      event.stopPropagation();
      open(false);
    }
  });
  const dismiss = event => {
    if (!card.hidden && !controls.contains(event.target)) open(false, false);
  };
  document.addEventListener('pointerdown', dismiss, true);
  document.addEventListener('focusin', dismiss, true);
  return density;
}

export function mountHomePrompt(root, { getWorking, changed, edit }) {
  loadStyle('/home-prompt.css');
  const query = selector => root.querySelector(selector);
  const prompt = query('#nc-prompt');
  query('.nc-tray').insertAdjacentHTML('afterend', `<div class="home-actions"></div>
    <div class="home-message" role="status" hidden></div>
    <section class="home-media" aria-label="Recently merged" hidden></section>`);
  prompt.insertAdjacentHTML('beforebegin', '<div class="home-context" hidden></div>');
  const context = query('.home-context'), actions = query('.home-actions');
  const note = query('.home-message');
  const message = text => { note.textContent = text; note.hidden = !text; };
  let project = '', galleryProject = '', request;
  let summary = [], expanded = false;
  const composer = query('.newconv-prompt');
  const media = homeMedia(query('.home-media'), {
    prompt, changed: paintContext, message,
    dragEnded: () => composer.classList.remove('is-home-ref-drop'),
  });
  const canDropRef = () => media.dragging && root.hasAttribute('data-prompt-first') && !prompt.disabled
    && !prompt.readOnly && !root.hasAttribute('data-design') && !root.hasAttribute('data-qa');
  const showRefDrop = event => {
    if (!canDropRef()) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    composer.classList.add('is-home-ref-drop');
  };
  composer.addEventListener('dragenter', showRefDrop);
  composer.addEventListener('dragover', showRefDrop);
  composer.addEventListener('dragleave', event => {
    if (!composer.contains(event.relatedTarget)) composer.classList.remove('is-home-ref-drop');
  });
  composer.addEventListener('drop', event => {
    if (!canDropRef()) return;
    event.preventDefault();
    event.stopPropagation();
    media.drop();
  });
  function paintContext() {
    const selected = media.selected;
    context.hidden = !summary.length && !selected.length;
    context.replaceChildren();
    function chip(label, content, open, remove) {
      const wrapper = document.createElement('span');
      wrapper.innerHTML = `<button type="button" data-track="Inspect prompt context">${content}<span>${esc(label)}</span></button>
        <button type="button" data-track="Remove prompt context" aria-label="Remove ${esc(label)}">${closeIcon}</button>`;
      wrapper.firstElementChild.onclick = open;
      wrapper.lastElementChild.onclick = () => {
        remove();
        prompt.focus({ preventScroll: true });
      };
      context.append(wrapper);
      return wrapper.firstElementChild;
    }
    if (summary.length) {
      const button = chip('Past chats', historyIcon, () => {
        expanded = !expanded;
        list.hidden = !expanded;
        button.setAttribute('aria-expanded', expanded);
      }, () => { summary = []; paintContext(); });
      button.setAttribute('aria-expanded', expanded);
    }
    for (const item of selected) {
      const picture = item.poster || (!item.video && item.url);
      const button = chip(item.replaced ? item.title + ' (changed)' : item.title,
        picture ? `<img src="${esc(picture)}" alt="">` : item.video ? homeIcon('M6 4L20 12 6 20Z') : '',
        event => media.preview(item, event.currentTarget), () => media.remove(item));
      button.disabled = !item.url;
    }
    const list = document.createElement('ul');
    list.innerHTML = summary.map(text => `<li>${esc(text)}</li>`).join('');
    list.hidden = !expanded || !summary.length;
    context.append(list);
    changed();
  }

  function prepare(text, recordUse) {
    if (prompt.readOnly || prompt.disabled) return;
    edit();
    prompt.focus();
    const draft = prompt.value;
    if (draft === text || draft.startsWith(text + '\n\n')) return;
    const prefix = text + '\n\n';
    replacePromptRange(prompt, 0, 0, prefix);
    if (prompt.value !== draft) recordUse();
    prompt.setSelectionRange(prompt.value.length, prompt.value.length);
  }

  function available(kind) {
    if (kind === 'history') return Boolean(project) && !isOtherComputerWindow();
    if (kind === 'similar') return Boolean(project);
    return true;
  }

  function cancelHistory() {
    if (request || note.querySelector('[data-use-summary]')) message('');
    request?.abort();
    request = null;
    actions.querySelector('[aria-busy]')?.removeAttribute('aria-busy');
  }

  async function runHistory(action, button, recordUse) {
    if (!project || request) return;
    const controller = request = new AbortController();
    message('Looking for repeated requests in this project…');
    button.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch('/api/home/patterns', { method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ repo: project }) });
      const data = await response.json();
      if (request !== controller) return;
      if (!response.ok) throw new Error(data.error);
      if (!data.summary?.length) return message('No repeated requests found in this project yet.');
      note.hidden = false;
      note.innerHTML = `<strong>Repeated requests in this project</strong>
        <ul>${data.summary.map(text => `<li>${esc(text)}</li>`).join('')}</ul>
        <button type="button" data-use-summary>Use summary</button><button type="button">Dismiss</button>`;
      const [accept, dismiss] = note.querySelectorAll('button');
      accept.onclick = () => {
        if (!note.contains(accept)) return;
        summary = data.summary;
        expanded = false;
        message('');
        paintContext();
        prepare(action.prompt, recordUse);
      };
      dismiss.onclick = () => { message(''); button.focus(); };
      if (document.activeElement === button) accept.focus();
    } catch (error) {
      if (request === controller) message(error.message || 'Could not read past requests. Try again.');
    } finally {
      if (request === controller) {
        request = null;
        button.removeAttribute('aria-busy');
      }
    }
  }

  const quickActions = mountHomeActions(actions, {
    root, prompt, available, message, onHistoryRemoved: cancelHistory,
    onTrigger(action, button, recordUse) {
      if (action.builtIn === 'history') {
        runHistory(action, button, recordUse);
        return;
      }
      if (action.builtIn === 'similar') {
        if (!media.selected.length && !trayImages(prompt).some(path => mediaKind(path) === 'image')) {
          message('Add a reference from a recent merge first.');
          query('.home-tile figcaption button:not([hidden])')?.focus();
          return;
        }
      }
      message('');
      prepare(action.prompt, recordUse);
    },
  });

  function reset() {
    cancelHistory();
    quickActions.closeOverlays();
    message('');
    media.endDrag();
    query('.home-preview')?.close();
    const hadContext = summary.length || media.selected.length;
    summary = [];
    media.restore();
    if (hadContext) paintContext();
  }
  // Only the live manifest supplies preview URLs, including after reload.
  const identity = ({ runId, path, title, version }) => ({ runId, path, title, version });
  const assistant = query('.nc-assistant');
  const phone = matchMedia(PHONE_MEDIA);
  function display() {
    // While speech has folded away the editor, keep the screen focused on voice.
    const voiceOnly = phone.matches && assistant.matches('[data-voice-only]:not([hidden])');
    const promptFirst = !voiceOnly && Boolean(project || root.hasAttribute('data-remote-home'));
    if (root.hasAttribute('data-prompt-first') === promptFirst) return;
    root.toggleAttribute('data-prompt-first', promptFirst);
    changed();
  }
  new MutationObserver(display).observe(assistant, { attributeFilter: ['hidden', 'data-voice-only'] });
  phone.addEventListener('change', display);
  function applySectionVisibility() {
    const showActions = homePref('homeSuggestedActions');
    const showMedia = homePref('homeRecentlyMerged');
    root.toggleAttribute('data-home-hide-actions', !showActions);
    root.toggleAttribute('data-home-hide-media', !showMedia);
    if (!showActions) {
      quickActions.closeOverlays();
      cancelHistory();
    }
    if (!showMedia) query('.home-preview')?.close();
  }
  const updateDensity = homeSettings(root, getWorking, { onSectionChange: applySectionVisibility });

  return {
    registerLibrary: quickActions.registerLibrary,
    update({ repo, remote, gallery, runs }) {
      if (project !== repo || galleryProject !== gallery) {
        galleryProject = gallery;
        project = repo;
        reset();
        quickActions.refresh();
      }
      root.toggleAttribute('data-remote-home', remote);
      display();
      updateDensity();
      media.update(gallery || '', gallery ? runs : []);
    },
    get material() {
      const selected = media.selected.map(identity);
      return (summary.length || selected.length) ? { project, summary, selected } : null;
    },
    restore(saved) {
      if (!saved || !project || saved.project !== project || !Array.isArray(saved.summary)
          || !Array.isArray(saved.selected) || !saved.summary.every(text => typeof text === 'string')
          || !saved.selected.every(item => item && typeof item.title === 'string' && Array.isArray(item.version))) return;
      summary = saved.summary;
      media.restore(saved.selected.map(identity));
      paintContext();
    },
    reset,
  };
}
