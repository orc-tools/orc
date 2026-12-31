// The theme creator (#new-theme): three steps over the whole window that say
// what a theme should look like and include, then start the run that builds it.
import { $, esc, holdInert, repeatPressGuard, toast } from './core.js';
import { fetchConfigData } from './config-data.js';
import { launchAttempts } from './launch-attempts.js';
import { agentAccountsMap } from './launch-options.js';
import { createLaunchSelection } from './launch-selection.js';
import { confirmLaunchUpgrades } from './model-upgrades.js';
import { mountPlanBuilds } from './plan-builds.js';
import { ATTACH_ICON, IMAGE_ACCEPT, promptComposerHtml, trayImages } from './prompt-composer.js';
import { matchingRunDescription, showRepeatPrompt } from './repeat-prompt.js';
import { newRequestId } from './request-id.js';
import { baseTheme, isThemePlugin, mountThemePreviews, themeFrameHtml, themeName, themeShowable } from './theme-preview.js';
import { themePrompt } from './theme-prompt.js';

const DRAFT_KEY = 'orcThemeCreatorDraft';
const STEPS = ['The look', 'What it includes', 'Build it'];
const LAST = STEPS.length - 1;
const EMPTY = { look: '', images: [], base: '', sendOffs: true, scene: false, notes: '', build: null, step: 0 };

const TICK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const PLUS = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const CLOSE = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

let session = null;

const storedDraft = () => {
  try { return localStorage.getItem(DRAFT_KEY); } catch { return null; }
};
const saveDraft = draft => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch {} };
// A draft from another version, or one cut short, falls back field by field.
function readDraft() {
  let saved;
  try { saved = JSON.parse(storedDraft()); } catch {}
  const draft = { ...EMPTY };
  for (const key of Object.keys(EMPTY)) {
    const value = saved?.[key];
    if (key === 'build' ? value && typeof value === 'object' : typeof value === typeof EMPTY[key]) draft[key] = value;
  }
  draft.images = Array.isArray(draft.images) ? draft.images.filter(path => typeof path === 'string') : [];
  draft.step = [0, 1, 2].includes(draft.step) && hasLook(draft) ? draft.step : 0;
  return draft;
}
const hasLook = draft => Boolean(draft.look.trim() || draft.images.length);

// A picture added or removed as the creator closed still reaches the saved
// answers, and the creator itself when it is open again by then.
window.addEventListener('orc:late-attachment', ({ detail: { key, reference, added } }) => {
  if (key !== 'id:theme-creator-look') return;
  const draft = readDraft();
  draft.images = draft.images.filter(path => path !== reference).concat(added ? reference : []);
  saveDraft(draft);
  const look = $('theme-creator-look');
  if (!look) return;
  if (!added) { window.orcForgetAttachment?.(look, reference); return; }
  window.orcRestoreAttachments?.(look, draft.images);
  if (trayImages(look).length) look.dispatchEvent(new Event('input', { bubbles: true }));
});

const shownThemes = () => (window.ORC_APP_PLUGINS?.plugins || []).filter(plugin => isThemePlugin(plugin) && themeShowable(plugin));

const baseCardHtml = (value, name, screen, attributes = '') => `<label class="tc-theme"${attributes}>
    <input type="radio" name="theme-creator-base" value="${esc(value)}">
    ${screen}
    <span class="tc-theme-name"><span>${esc(name)}</span>${TICK}</span>
  </label>`;

const includeHtml = ({ field, title, text, label, picture, alt }) => `<section class="tc-include" data-tc-include="${field}">
    <div>
      <h3>${title}</h3>
      <p>${text}</p>
      <orc-switch data-tc-switch="${field}" label="${label}"></orc-switch>
    </div>
    <img src="/assets/theme-creator/${picture}.webp" alt="${alt}" width="680" height="380">
  </section>`;

const viewHtml = () => `<header class="tc-top">
    <button type="button" class="tc-close" data-tc-close>${CLOSE}Close</button>
    <h1 id="theme-creator-name">Create a theme</h1>
    <ol class="tc-trail" aria-label="Steps">${STEPS.map(step => `<li><span class="tc-dot">${TICK}</span><span>${step}</span></li>`).join('')}</ol>
  </header>
  <div class="tc-body" data-tc-body>
    <section class="tc-step" data-tc-step aria-labelledby="tc-look-title">
      <h2 id="tc-look-title" tabindex="-1">What should it look like?</h2>
      <p class="tc-lead" id="tc-look-lead">A place, a mood, a few colours. Pictures help.</p>
      <div class="tc-look" data-orc-attach-drop>
        <textarea id="theme-creator-look" rows="2" aria-labelledby="tc-look-title" aria-describedby="tc-look-lead" placeholder="A rainy side street at night, wet neon and paper lanterns…"></textarea>
        <button type="button" class="tc-add" data-tc-add>${ATTACH_ICON}Add pictures</button>
        <input type="file" accept="${IMAGE_ACCEPT}" multiple hidden data-tc-files>
      </div>
      <fieldset class="tc-bases">
        <legend>Start from</legend>
        <p class="tc-hint">Pick a theme to build something similar, or start from scratch.</p>
        <div class="tc-grid" data-tc-grid></div>
      </fieldset>
    </section>
    <section class="tc-step" data-tc-step aria-labelledby="tc-include-title" hidden>
      <h2 id="tc-include-title" tabindex="-1">What should it include?</h2>
      <p class="tc-lead">Colours, type and an icon always come with it. These two take the run longer.</p>
      ${includeHtml({ field: 'sendOffs', title: 'Send-offs', label: 'Include send-offs', picture: 'send-offs',
    text: 'Full-screen scenes with orcs dressed for your theme, played when you merge or open a PR if send-offs are on in Settings. Shown: Alpenglow’s merge.',
    alt: 'An orc waves from a red steam train crossing a viaduct under a full moon' })}
      ${includeHtml({ field: 'scene', title: 'Agent scene on the new prompt screen', label: 'Add an agent scene', picture: 'agent-scene',
    text: 'A scene under the prompt box that grows as agents start work and reacts to what they do, like the Bricks workshop shown here.',
    alt: 'A brick-built workshop where small orcs work at benches' })}
    </section>
    <section class="tc-step" data-tc-step aria-labelledby="tc-build-title" hidden>
      <h2 id="tc-build-title" tabindex="-1">Ready to build</h2>
      <p class="tc-lead">Orc starts a run, opens its chat and builds the theme there.</p>
      <dl class="tc-summary" data-tc-summary></dl>
      <h3>Anything else?</h3>
      <p class="tc-hint">Notes for the run are optional. It starts on the model you last used.</p>
      <div class="nc-startbar tc-composer">${promptComposerHtml({ id: 'tc-notes', label: 'Notes', rows: 3, placeholder: 'Keep the sidebar plain, no emoji…',
    footer: '<div class="tc-model" data-tc-model></div>' })}</div>
      <div class="tc-repeat" data-tc-repeat></div>
      <p class="tc-repeat-hint"><span class="nc-repeat-hint" role="status"></span></p>
    </section>
  </div>
  <footer class="tc-foot">
    <span class="tc-count" data-tc-count></span>
    <p class="tc-status" role="status" data-tc-status></p>
    <orc-button variant="secondary" data-tc-back>Back</orc-button>
    <orc-button variant="primary" data-tc-next>Next</orc-button>
  </footer>`;

export function showThemeCreator({ cameFrom, openChat }) {
  // The router can run again under an open creator; it stays as it is.
  if (session) return;
  const view = $('theme-creator-view');
  const controller = new AbortController();
  const { signal } = controller;
  const draft = readDraft();
  view.innerHTML = viewHtml();
  view.hidden = false;
  document.body.classList.add('theme-creator-open');
  holdInert('theme-creator', [document.querySelector('main'), $('run-diff')]);

  const q = selector => view.querySelector(selector);
  const look = $('theme-creator-look');
  const notes = $('tc-notes');
  const grid = q('[data-tc-grid]');
  const next = q('[data-tc-next]');
  const back = q('[data-tc-back]');
  const status = q('[data-tc-status]');
  const steps = [...view.querySelectorAll('[data-tc-step]')];
  const previews = mountThemePreviews(grid, signal);
  let builds = null;
  let sending = false;
  let closeRepeat = null;

  const save = () => saveDraft(draft);
  const say = (text = '', failed = false) => {
    status.textContent = text;
    status.classList.toggle('error', failed);
  };
  const pickedBase = () => shownThemes().find(plugin => plugin.id === draft.base) || null;

  const syncButtons = () => {
    back.hidden = draft.step === 0;
    back.toggleAttribute('disabled', sending);
    next.textContent = draft.step === LAST ? 'Build my theme' : 'Next';
    next.toggleAttribute('disabled', sending || !hasLook(draft) || Boolean(closeRepeat)
      || (draft.step === LAST && (!builds?.ready || Boolean(builds.blocker))));
  };

  let gridKey = null;
  const drawGrid = () => {
    const themes = shownThemes();
    const key = JSON.stringify(themes.map(plugin => [plugin.id, plugin.digest]));
    if (key !== gridKey) {
      gridKey = key;
      const focused = grid.contains(document.activeElement);
      const base = baseTheme(themes);
      grid.innerHTML = baseCardHtml('', 'From scratch', `<span class="theme-card-screen tc-blank">${PLUS}</span>`)
        + themes.map(plugin => baseCardHtml(plugin.id, themeName(plugin),
          `<span class="theme-card-screen" data-theme-screen>${themeFrameHtml()}</span>`, ` data-theme-card="${esc(plugin.id)}"`)).join('');
      for (const plugin of themes) previews.show(grid.querySelector(`[data-theme-card="${CSS.escape(plugin.id)}"]`), plugin, base);
      previews.fit();
      grid.querySelector(`input[value="${CSS.escape(pickedBase()?.id || '')}"]`).checked = true;
      if (focused) grid.querySelector('input:checked').focus({ preventScroll: true });
    }
  };

  const drawSummary = () => {
    const base = pickedBase();
    const count = draft.images.length;
    const pictures = count ? `${count} ${count === 1 ? 'picture' : 'pictures'}` : '';
    const text = draft.look.trim();
    const includes = draft.sendOffs
      ? `Send-offs${draft.scene ? ' and an agent scene' : ', no agent scene'}`
      : draft.scene ? 'An agent scene, no send-offs' : 'Colours, type and an icon only';
    const rows = [
      ['Look', `${text ? `<span class="tc-summary-look">${esc(text)}</span>` : ''}${pictures ? `<span>${text ? 'and ' : ''}${pictures}</span>` : ''}`, 0],
      [base ? 'Similar to' : 'Start from', base ? esc(themeName(base)) : 'Scratch', 0],
      ['Includes', includes, 1],
    ];
    q('[data-tc-summary]').innerHTML = rows.map(([name, value, step]) => `<div><dt>${name}</dt><dd>${value}</dd>
      <dd class="tc-summary-change"><button type="button" data-tc-go="${step}" aria-label="Change ${name.toLowerCase()}">Change</button></dd></div>`).join('');
  };

  // The composer's last choice, as the run settings mountPlanBuilds starts from.
  const mountModels = async () => {
    if (builds) return;
    let config;
    try { config = await fetchConfigData(); } catch {
      if (!signal.aborted) say('Orc could not load your models. Close this and open it again; your answers are kept.', true);
      return;
    }
    if (signal.aborted || builds) return;
    const last = createLaunchSelection({ capabilities: config.launchEffort || {}, accounts: agentAccountsMap(config) });
    const { agent, model, effort, fast } = last.value;
    builds = mountPlanBuilds(q('[data-tc-model]'), {
      meta: { harness: agent, launchModel: model, launchEffort: effort, launchFast: fast, agentAccount: last.account,
        orchestrationPreset: last.orchestration ? last.selectedPreset : null },
      draft: draft.build, labelId: 'tc-model-row', label: 'Model', bar: true, followProfile: true,
      onPick: choice => { closeRepeat?.(); draft.build = choice; save(); syncButtons(); },
    });
    syncButtons();
  };

  const drawStep = () => {
    steps.forEach((step, index) => { step.hidden = index !== draft.step; });
    view.querySelectorAll('.tc-trail li').forEach((item, index) => {
      item.dataset.state = index < draft.step ? 'done' : index === draft.step ? 'now' : 'next';
      if (index === draft.step) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
    });
    q('[data-tc-count]').textContent = `Step ${draft.step + 1} of ${STEPS.length}`;
    if (draft.step === LAST) { drawSummary(); mountModels(); }
    syncButtons();
  };
  const focusStep = () => steps[draft.step].querySelector('h2').focus({ preventScroll: true });
  const go = step => {
    closeRepeat?.();
    say();
    draft.step = step;
    save();
    drawStep();
    q('[data-tc-body]').scrollTop = 0;
    focusStep();
  };
  const close = () => { location.hash = cameFrom || 'settings/visuals'; };

  const launchRequest = () => {
    const { orchestrationPreset, ...choices } = builds.choices();
    const preset = orchestrationPreset && orchestrationPreset !== 'automatic' ? orchestrationPreset : null;
    return {
      // No project: the run works in its own folder, and starts building at once.
      repo: '', mode: 'orc', launchAction: 'start', prReview: false, repeatPolicy: 'ask', requestId: newRequestId(),
      ...choices, orchestration: Boolean(preset && choices.orchestration), ...preset && { orchestrationPreset: preset },
      prompt: themePrompt({ ...draft, base: pickedBase() }, text => window.orcAppendAttachmentReferences?.(text, look) ?? text),
    };
  };

  const setSending = on => {
    sending = on;
    q('[data-tc-body]').inert = on;
    syncButtons();
  };
  // Sends `request` and returns what stopped it, or '' once a run has it.
  const send = async request => {
    const sent = storedDraft();
    const attempt = await launchAttempts.start(request, { text: request.prompt, attachments: [], tickets: [], source: 'theme' });
    if (attempt.state === 'repeat') {
      if (!signal.aborted) {
        setSending(false);   // The offer takes focus, which an inert body refuses.
        offerRepeat(request, attempt.response.runId);
      }
      return '';
    }
    if (!attempt.runId || attempt.state === 'failed') {
      const error = attempt.error || 'Orc did not start the run. Try again.';
      if (signal.aborted) toast(error, { tone: 'error', actions: [{ label: 'Open theme creator', onClick: () => { location.hash = 'new-theme'; } }] });
      return error;
    }
    if (storedDraft() === sent) { try { localStorage.removeItem(DRAFT_KEY); } catch {} }
    if (signal.aborted) {
      toast('Your theme is being built.', { actions: [{ label: 'Open chat', onClick: () => openChat(attempt.runId) }] });
      return '';
    }
    window.orcClearAttachments?.(look);
    openChat(attempt.runId);
    return '';
  };
  const offerRepeat = (request, runId) => {
    closeRepeat?.();
    say();
    const dismiss = showRepeatPrompt({
      box: q('[data-tc-repeat]'), runId, ...matchingRunDescription(runId), editLabel: 'Change answers',
      close: focus => { closeRepeat?.(); if (focus) notes.focus(); },
      confirm: async () => {
        setSending(true);
        const error = await send({ ...request, repeatOf: runId, requestId: newRequestId() });
        if (!signal.aborted) setSending(false);
        return error;
      },
    });
    closeRepeat = () => { closeRepeat = null; dismiss(); syncButtons(); };
    q('[data-tc-repeat]').scrollIntoView({ block: 'nearest' });
    syncButtons();
  };
  const build = async () => {
    setSending(true);
    say('Starting the run…');
    let error = '';
    try {
      if (await window.orcWaitForAttachments?.(look) === false) {
        error = 'A picture did not upload. Remove it or add it again, then try once more.';
        return;
      }
      if (signal.aborted) return;
      const request = launchRequest();
      if (!await confirmLaunchUpgrades(request, request.orchestrationPreset || null, () => !signal.aborted)) return;
      error = await send(request);
    } catch (reason) {
      error = reason.message || 'Orc did not start the run. Try again.';
    } finally {
      if (!signal.aborted) {
        setSending(false);
        say(error, Boolean(error));
      }
    }
  };

  const repeatedStep = repeatPressGuard(view, signal);
  view.addEventListener('click', event => {
    const target = event.target.closest('button, orc-button');
    if (!target || target.hasAttribute('disabled')) return;
    // Next becomes Build in place. A double-click belongs to the step it
    // started on. Don't launch or leave Enter pointing at the new button.
    if ((target === next || target === back) && repeatedStep(event)) return focusStep();
    if (target.matches('[data-tc-close]')) close();
    else if (target.matches('[data-tc-back]')) go(draft.step - 1);
    else if (target.matches('[data-tc-next]')) { if (draft.step === LAST) build(); else go(draft.step + 1); }
    else if (target.matches('[data-tc-go]')) go(Number(target.dataset.tcGo));
    else if (target.matches('[data-tc-add]')) q('[data-tc-files]').click();
  }, { signal });
  // The attachment tray fires input on its field as pictures come and go.
  look.addEventListener('input', () => {
    draft.look = look.value;
    draft.images = trayImages(look);
    save();
    syncButtons();
  }, { signal });
  notes.addEventListener('input', () => { closeRepeat?.(); draft.notes = notes.value; save(); }, { signal });
  view.addEventListener('change', event => {
    const field = event.target;
    if (field.matches('[data-tc-files]')) {
      window.orcAttachFiles?.(look, [...field.files]);
      field.value = '';
    } else if (field.name === 'theme-creator-base') {
      draft.base = field.value;
      save();
    } else if (field.matches('[data-tc-switch]')) {
      draft[field.dataset.tcSwitch] = field.checked;
      field.closest('[data-tc-include]').toggleAttribute('data-off', !field.checked);
      save();
    }
  }, { signal });
  view.addEventListener('plan-builds-ready', syncButtons, { signal });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || sending || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    close();
  }, { signal });
  window.addEventListener('orc-plugins-changed', drawGrid, { signal });

  look.value = draft.look;
  notes.value = draft.notes;
  window.orcRestoreAttachments?.(look, draft.images);
  for (const field of view.querySelectorAll('[data-tc-switch]')) {
    const on = draft[field.dataset.tcSwitch];
    field.checked = on;
    field.closest('[data-tc-include]').toggleAttribute('data-off', !on);
  }
  drawGrid();
  drawStep();
  if (draft.step === 0) look.focus({ preventScroll: true });
  else steps[draft.step].querySelector('h2').focus({ preventScroll: true });
  session = {
    end() {
      controller.abort();
      closeRepeat?.();
      builds?.destroy();
    },
  };
}

export function hideThemeCreator() {
  if (!session) return;
  session.end();
  session = null;
  const view = $('theme-creator-view');
  view.hidden = true;
  view.replaceChildren();
  document.body.classList.remove('theme-creator-open');
  holdInert('theme-creator');
}
