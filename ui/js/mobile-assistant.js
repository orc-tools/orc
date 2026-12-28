import './account-toggle.js';
import { accountChoices, effortLabel } from './launch-options.js';
import { launchRequest, matchingOptions } from './launch-request.js';
import { effortControlState } from './launch-selection.js';
import { launchLaptops, phoneDraftBridge, waitForLaunchLaptops } from './linked-runs.js';
import { cancelDictation } from './secondary-screens.js';
import { focusPhonePrompt } from './phone-shell.js';
import { personaImgHtml } from './persona.js';
import { reducedMotion } from './motion.js';

// A plugin can take the idle Runestone. Dictation keeps its own microphone,
// including the next tap when it has a question or a draft to confirm.
let conversationProvider, refreshProvider;
export function provideMobileConversation(mount) {
  conversationProvider = mount;
  refreshProvider?.();
  return () => {
    if (conversationProvider !== mount) return;
    conversationProvider = null;
    refreshProvider?.();
  };
}

// A partial can ask the recognizer to finish, never to start a run. Only a
// final utterance at the end of the draft can give that instruction.
const startCommand = /(?:^|\s)start (?:the |this )?run[.!]*$/i;
function asksToStart(words, draft) {
  if (!startCommand.test(words) || !draft.endsWith(words)) return false;
  // A pause can become a comma or split “do not” and “start run” across takes.
  // Check the words before the command without changing the draft.
  const before = draft.replace(startCommand, '').replace(/[^\p{L}\p{N}'’]+/gu, ' ');
  return !/\b(?:(?:not|never|don['’]?t)(?:\s+\w+){0,2}|no|say|says|called|label|labell?ed|to)\s*$/i.test(before);
}

export function mountMobileAssistant(view, selection, { current, context, switchTo, start }) {
  const prompt = view.querySelector('#nc-prompt');
  const mic = view.querySelector('.prompt-dictate');
  const assistant = view.querySelector('.nc-assistant');
  assistant.innerHTML = `
    <button type="button" class="nc-orb" aria-label="Dictate prompt" aria-describedby="nc-voice-status">
      <span class="nc-orb-art" aria-hidden="true">
        ${personaImgHtml('gary', 170)}
        <span class="nc-orb-wave"><i></i><i></i><i></i><i></i><i></i></span>
      </span>
      <svg class="nc-orb-mic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true">
        <rect x="8.5" y="2" width="7" height="13" rx="3.5"/><path d="M5 10v1.5a7 7 0 0 0 14 0V10M12 19v3"/>
      </svg>
    </button>
    <div class="nc-voice-caption">
      <div id="nc-voice-status" role="status" aria-atomic="true"></div>
      <div class="nc-voice-transcript" dir="auto"></div>
      <div class="nc-voice-choices"></div>
    </div>
    <button type="button" class="nc-voice-type" aria-controls="nc-prompt">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="3"/>
        <path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8"/>
        <path class="nc-voice-down" d="m9 21 3 2 3-2"/>
      </svg>
      <span></span>
    </button>`;
  const orb = assistant.querySelector('.nc-orb');
  const art = orb.querySelector('.nc-orb-art');
  const face = art.querySelector('img');
  // The same image gets a new source on theme changes and reconnects.
  const showFace = () => { art.hidden = !face.naturalWidth; };
  face.addEventListener('load', showFace);
  face.addEventListener('error', showFace);
  showFace();
  const bars = orb.querySelectorAll('.nc-orb-wave i');
  const levels = Array(bars.length).fill(0);
  const status = assistant.querySelector('#nc-voice-status');
  const transcript = assistant.querySelector('.nc-voice-transcript');
  const choices = assistant.querySelector('.nc-voice-choices');
  const type = assistant.querySelector('.nc-voice-type');
  const actions = view.querySelector('.nc-actions');
  const send = view.querySelector('#nc-send');
  const active = () => !view.hidden && assistant.getClientRects().length && !prompt.disabled && !prompt.readOnly;
  let phase = 'idle', question, pendingSend, ready, revision = 0;
  let recording, stopTimer, fade;
  let conversation, resting = false, writing = false;
  let changedChoices = false;
  // Typing that began while this loaded keeps its keyboard and caret.
  let editing = prompt.closest('.newconv-prompt').matches(':focus-within');

  function releaseConversation() {
    conversation?.dispose();
    conversation = null;
  }
  function syncConversation() {
    if (!resting || !assistant.hasAttribute('data-voice-only')) return releaseConversation();
    conversation ??= conversationProvider?.({
      assistant, prompt, mic, send, current, context, optionsFor, choose,
      controls: () => selection.controlState,
      meter: level => level ? speech({ state: 'level', level }) : clearMeter(),
      write(text) {
        writing = true;
        try { write(text); } finally { writing = false; }
      },
      start: () => active() && !context().local && !send.disabled && start({ voice: true }),
    });
  }

  // The editor owns the only draft. Its read-only preview follows speech and
  // restored drafts, without opening the keyboard or hiding attached context.
  function syncDraft() {
    // An undefined force would toggle voice-only on each edit without a mic.
    const canFold = Boolean(mic || conversationProvider) && !context().local && !window.orcTextareaUploading?.(prompt);
    const folded = canFold && !editing;
    assistant.toggleAttribute('data-voice-only', folded);
    syncConversation();
    type.hidden = !canFold;
    type.setAttribute('aria-expanded', String(!folded));
    if (folded && type.parentElement !== assistant) assistant.append(type);
    if (!folded && type.parentElement !== actions) actions.prepend(type);
    type.lastElementChild.classList.toggle('sr-only', !folded);
    const label = !folded ? 'Hide editor' : prompt.value.trim() ? 'Edit draft' : 'Type instead';
    if (type.lastElementChild.textContent !== label) type.lastElementChild.textContent = label;
    const preview = folded ? prompt.value.trim() : '';
    if (transcript.textContent !== preview) {
      transcript.textContent = preview;
      transcript.scrollTop = transcript.scrollHeight;
    }
  }
  function edit(open) {
    editing = open;
    syncDraft();
  }
  type.addEventListener('click', () => {
    const open = !editing;
    if (open) cancelDictation(prompt);
    edit(open);
    if (open) focusPhonePrompt(prompt);
    else orb.focus();
  });

  function show(line, items = [], { voiceOnly = false } = {}) {
    resting = false;
    releaseConversation();
    status.parentElement.toggleAttribute('data-voice-hint', voiceOnly);
    status.textContent = line;
    if (items.length) prompt.blur();
    choices.replaceChildren(...items.map(({ label, pick }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', pick);
      return button;
    }));
  }
  function reset() {
    revision++;
    question = ready = pendingSend = null;
    show('Tap to talk', [], { voiceOnly: true });
    resting = phase === 'idle';
    syncConversation();
  }
  function clear() {
    if (phase !== 'idle' || conversation?.active) return;
    if (changedChoices) {
      changedChoices = false;
      selection.clearDraftChoices();
    }
    // The composer also calls clear on a refresh of an already empty draft.
    // Leave a mounted provider's connection status and retry message intact.
    if (!conversation) reset();
  }
  function write(text) {
    if (text === prompt.value) return;
    prompt.value = text;
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
  }
  prompt.addEventListener('input', () => { if (phase === 'idle' && !writing) reset(); });
  view.addEventListener('change', event => {
    if (event.target.closest?.('.nc-startbar-config')) reset();
  });
  window.addEventListener('hashchange', reset);
  orb.addEventListener('click', () => {
    if (!active()) return;
    if (conversation) conversation.toggle();
    else mic?.click();
  });
  // Both Gary and the editor use this microphone. Capture the draft
  // before dictation starts, so a spoken answer can leave it intact.
  mic?.addEventListener('click', event => {
    if (!active()) return;
    if (phase === 'preparing') {
      event.stopImmediatePropagation();
      return cancelDictation(prompt);
    }
    if (phase !== 'idle') return;
    resting = false;
    releaseConversation();
    recording = { text: prompt.value, question };
    if (question) prompt.setSelectionRange(prompt.value.length, prompt.value.length);
  }, { capture: true });

  function clearMeter() {
    clearTimeout(fade);
    levels.fill(0);
    orb.style.removeProperty('--voice-level');
    bars.forEach(bar => bar.style.removeProperty('--peak'));
  }

  function speech({ state, result, requested, text, level, message }) {
    // Lazy binding paints an initial idle state before it replays the tap.
    if (state === 'idle' && phase === 'idle' && !result && !message) return;
    if (state !== 'idle' && !active()) return;
    if (state === 'level' || state === 'partial') {
      if (state === 'partial') {
        clearTimeout(stopTimer);
        if (recording && typeof text === 'string' && asksToStart(text.trim(), prompt.value.trimEnd())) stopTimer = setTimeout(() => {
          if (phase === 'recording' && active()) mic.click();
        }, 650);
      }
      if (assistant.hasAttribute('data-voice-only') && !reducedMotion()) {
        const strength = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0.55;
        orb.style.setProperty('--voice-level', strength);
        // Blend in the latest sample so the whole wave reacts on the first syllable.
        levels.pop();
        levels.unshift(strength);
        bars.forEach((bar, i) => bar.style.setProperty('--peak', .7 * levels[i] + .3 * strength));
        clearTimeout(fade);
        fade = setTimeout(clearMeter, 190);
      }
      return;
    }
    clearTimeout(stopTimer);
    if (phase === 'recording') clearMeter();
    phase = assistant.dataset.phase = state;
    orb.setAttribute('aria-label', state === 'idle' ? 'Dictate prompt' : 'Finish dictation');
    if (state === 'recording') return show(assistant.hasAttribute('data-voice-only')
      ? 'Listening… Say “start run” or tap to review.' : 'Listening… Tap the mic to finish.');
    if (state !== 'idle') return show(state === 'transcribing' ? 'Finishing…' : 'Getting ready…');
    const take = recording, sending = pendingSend;
    pendingSend = recording = null;
    if (!take || !result || requested) {
      reset();
      if (!result && message) show(message);
      return;
    }
    if (result.unconfirmed) {
      if (take.question) write(take.text);
      return show('Check the transcript before sending.');
    }
    const words = result.text.trim();
    const command = asksToStart(words, prompt.value.trimEnd());
    const launch = sending || command ? { ...sending, voice: true } : null;
    if (take.question) {
      const { kind, options, answer, retry } = take.question;
      const reply = (command ? words.replace(startCommand, '') : words).replace(/^use /i, '').replace(/[,!.]+$/, '');
      const matches = matchingOptions(kind, reply, options);
      write(take.text);
      if (/^current (?:model|account|computer|effort)$/i.test(reply) && reply.toLowerCase().endsWith(kind)) return answer(null, launch);
      return matches.length === 1 ? answer(matches[0], launch) : retry();
    }
    if (command) write(prompt.value.trimEnd().replace(startCommand, '').replace(/[,]$/, '').trimEnd());
    check(launch, true);
  }

  function optionsFor(kind) {
    if (kind === 'computer') return launchLaptops.length ? launchLaptops : [current()];
    if (kind === 'model') return selection.offeredModels;
    const controls = selection.controlState;
    if (kind === 'effort') {
      const levels = controls.takesEffort ? effortControlState(controls.effort, controls.ultraAvailable, controls.effortLevels).options
        : controls.fixedEffort ? [[controls.fixedEffort]] : [];
      return levels.map(([effort]) => ({ effort, label: effortLabel(effort) }));
    }
    return accountChoices(controls.accounts, view.querySelector('#nc-account').names, controls.agent);
  }

  function choose(kind, option) {
    if (kind === 'model' || selection.controlState[kind] !== option[kind]) {
      changedChoices = true;
      selection.chooseForDraft(option);
    }
    const state = selection.controlState;
    return (kind === 'effort' && state.fixedEffort || state[kind]) === option[kind]
      && (kind !== 'model' || state.agent === option.agent);
  }

  async function check(launch = null, spoken = false, answers = {}) {
    const draft = prompt.value;
    const ticket = ++revision;
    const valid = () => ticket === revision && active() && prompt.value === draft && phase === 'idle';
    if (!valid()) return;
    if (ready === draft && launch) return start(launch);
    question = null;
    const { task, terms, review } = launchRequest(draft, selection.offeredModels, optionsFor('computer'), optionsFor('account'), launch?.voice);
    if (review) return show('I’m not sure which settings to use. Put them at the end or check them before starting.');
    if (terms.computer) await waitForLaunchLaptops();
    if (!valid()) return;
    for (const kind of ['computer', 'model', 'effort', 'account']) {
      // Each computer has its own models and accounts, so the controls are
      // read only once it has settled.
      const wanted = terms[kind];
      if (!wanted || answers[kind] === null) continue;
      const options = optionsFor(kind);
      const candidates = wanted.map(words => matchingOptions(kind, words, options));
      const matches = answers[kind] ? options.filter(item => kind === 'computer' ? item.id === answers[kind].id
        : item[kind] === answers[kind][kind] && item.agent === answers[kind].agent)
        : options.filter(item => candidates.every(group => group.includes(item)));
      if (matches.length !== 1) {
        const offered = matches.length ? matches : options;
        const answer = (item, next = null) => check(next, spoken, { ...answers, [kind]: item });
        question = { kind, options: offered, answer, retry: () => check(null, spoken, answers) };
        const line = matches.length ? `Which ${kind} did you mean?` : `I couldn’t match “${wanted.join(' and ')}”. Which ${kind}?`;
        const showAgent = kind === 'model' && offered.some(item => item.agent !== offered[0].agent);
        const buttons = offered.map(item => ({ label: showAgent ? `${item.label} · ${item.provider}` : item.label || item.name,
          pick: () => answer(item) }));
        show(line, [...buttons, { label: `Use current ${kind}`, pick: () => answer(null) },
          { label: 'Keep as text', pick: () => { clear(); ready = draft; show('Ready to send as written.'); } }]);
        return;
      }
      const [option] = matches;
      if (kind === 'computer') {
        if (option.id === current().id) continue;
        if (option.asleep || !option.href) return show(`${option.name} is unavailable. Wake it or change the computer.`);
        if (option.connect) {
          const { origin, local } = context();
          if (local) return show('This draft has files or links tied to this computer. Remove them before switching.');
          const text = [task,
            ...(terms.model || []).map(value => `using model ${value}`),
            ...(terms.effort || []).map(value => `with ${value}`),
            ...(terms.account || []).map(value => `using ${value}`),
          ].join(' ');
          const pick = async () => {
            if (!valid()) return;
            show(`Switching to ${option.name}…`);
            try {
              if (phoneDraftBridge) {
                const carried = await phoneDraftBridge.postMessage({ action: 'carry', text, href: option.href,
                  project: origin?.name || '', launchKey: origin?.launchKey || '' });
                if (!carried) throw new Error();
              } else await navigator.clipboard.writeText(text);
              if (!valid()) return;
              const url = new URL(option.href);
              if (phoneDraftBridge) url.searchParams.set('orc-phone-draft', '1');
              url.hash = 'new';
              location.assign(url.href);
            } catch { if (valid()) show(`Couldn’t switch to ${option.name}. Your draft is here.`); }
          };
          return show(phoneDraftBridge ? `Take this draft to ${option.name}? Review it there before starting.`
            : `Copy this text and paste it on ${option.name}.`, [{ label: phoneDraftBridge ? `Continue on ${option.name}` : 'Copy and switch', pick }]);
        }
        show(`Checking ${option.name}…`);
        await switchTo(option);
        if (!valid()) return;
        if (current().id !== option.id) return show(`Choose a project on ${option.name} first.`);
      } else if (!choose(kind, option)) return show(`Check the ${kind} before starting.`);
    }
    if (Object.keys(terms).length) write(task);
    ready = prompt.value;
    if (launch && !send.disabled && start(launch)) return;
    if (!task) return show('What would you like to do?');
    if (launch?.voice) return show('Check the settings in the editor before starting.');
    const { agent, model, effort, takesEffort, account, accounts } = selection.controlState;
    const name = selection.offeredModels.find(item => item.agent === agent && item.model === model)?.label;
    const summary = [name, takesEffort && effortLabel(effort), accounts.length > 1 && optionsFor('account').find(item => item.account === account)?.label,
      terms.computer && current().name].filter(Boolean).join(' · ');
    show([summary, 'Tap and say “start run”'].filter(Boolean).join('\n'), [], { voiceOnly: true });
  }

  refreshProvider = () => { releaseConversation(); syncDraft(); };
  syncDraft();
  reset();
  return { active, speech, clear, edit, syncDraft, review: () => check(null, true), submit(options) {
    if (phase === 'idle') return check(options);
    if (phase === 'recording' || phase === 'transcribing') {
      pendingSend = options;
      if (phase === 'recording') mic.click();
    }
  } };
}
