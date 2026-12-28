import { afterFirstPaint, showToast, toast } from './core.js';
import { agentMarkHtml, bindModelIcons, modelAgent, modelGlyph, modelIconHtml } from './agent-marks.js';
import { loadStyle } from './lazy-css.js';
import { cachedConfigData, fetchConfigData } from './config-data.js';
import { pluginEnabled } from './harnesses.js';
import { knownAgentLabel, launchEffortLevels, launchFastChoice, launchTakesEffort, ncSupportsUltra } from './launch-options.js';
import { effortControlState, knownLaunchModel, launchModels } from './launch-selection.js';
import { onLiveEvent } from './live-events.js';
import { closeModelCard, modelCardClosed, modelCardsClosed, modelUpgrades, refreshModelCatalog, saveModelUpgrade, subscribeModelCatalog, syncModelCatalog, upgradeIsSaved } from './model-catalog.js';
import { JOBS } from './orchestrate-routes.js';
import { applyUiConfig } from './panel-navigation.js';

// The card open or already shown on this page for each new model, with the
// upgrade it offers, if any. One card speaks for every older model that could
// move to the new one.
const notices = new Map();
const cardOf = ({ agent, target }) => JSON.stringify([agent, target]);
const key = offer => JSON.stringify([offer.agent, offer.model, offer.target]);
const label = (agent, model) => knownLaunchModel(agent, model)?.[1] || model;
const matches = (choice, offer) => choice?.agent === offer.agent && choice.model === offer.model;
const listed = items => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(items);
let reviewing = false;

// Closing a card is the host's to remember (closeModelCard). This browser only
// counts how often it showed each one: a card nobody touches stops after it
// times out, or after two showings that a reload cut short, as when a phone
// opens Orc for a moment.
const SHOWINGS_KEY = 'orc.model-cards.showings';
const MOST_SHOWINGS = 2;
function readSaved(name, fallback) {
  try { return JSON.parse(localStorage.getItem(name)) || fallback; } catch { return fallback; }
}
const showings = card => readSaved(SHOWINGS_KEY, {})[cardOf(card)] || 0;
function setShowings(card, count) {
  const all = { ...readSaved(SHOWINGS_KEY, {}), [cardOf(card)]: count };
  try { localStorage.setItem(SHOWINGS_KEY, JSON.stringify(all)); } catch {}
}
// A card in a hidden window has not been shown until somebody looks.
function countShowing(card) {
  if (!document.hidden) { setShowings(card, showings(card) + 1); return; }
  document.addEventListener('visibilitychange', () => countShowing(card), { once: true });
}
// Upgrades this browser showed before the host kept closes. Nothing adds to it.
const shownBefore = offer => [].concat(readSaved('orc.model-upgrades.shown', [])).includes(key(offer));

// One tick box can stand for several saved models, such as every vault: it
// names the first few and counts the rest.
const NAMED_ITEMS = 3;
const placeText = ({ label: name, items = [] }) => {
  if (!items.length) return name;
  const more = items.length - NAMED_ITEMS;
  return `${name} · ${items.slice(0, NAMED_ITEMS).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
};

// Where the old model is still saved, for the notice. Places are named while
// they are all there is and few enough to read at a glance.
function whereSaved({ pinned, presets, places = [] }) {
  const groups = [pinned && 'starred models', presets.length && 'Swarm profiles'].filter(Boolean);
  if (!groups.length && places.length <= 2) return `for ${listed(places.map(place => place.label))}`;
  return `in your ${listed([...groups, ...(places.length ? [groups.length ? 'other default models' : 'default models'] : [])])}`;
}

// Catalogs tell us what this account can use, not when it launched or
// which article announced it. Link to the provider's own release history.
const RELEASE_NOTES = new Map([
  ['claude', 'https://platform.claude.com/docs/en/release-notes/overview'],
  ['codex', 'https://help.openai.com/en/articles/9624314-model-release-notes'],
  ['gemini', 'https://ai.google.dev/gemini-api/docs/changelog'],
]);

function releaseArt(provider, target) {
  const art = document.createElement('span');
  art.className = 'release-art';
  art.setAttribute('aria-hidden', 'true');
  const glyph = modelGlyph(target);
  art.innerHTML = `${modelIconHtml(glyph, provider)}${glyph ? agentMarkHtml(provider) : ''}
    <svg class="release-sparks" viewBox="0 0 80 80" fill="currentColor">
      <path d="M10 6Q11 14 18 15Q11 16 10 24Q9 16 2 15Q9 14 10 6M70 13Q71 18 75 19Q71 20 70 25Q69 20 65 19Q69 18 70 13M7 54Q8 59 12 60Q8 61 7 66Q6 61 2 60Q6 59 7 54"/>
    </svg>`;
  bindModelIcons(art)();
  return art;
}

function announceRelease(release) {
  const { agent, target, model } = release;
  const provider = modelAgent(target, agent);
  const href = RELEASE_NOTES.get(provider);
  const actions = [];
  let description = `Now available in the ${knownAgentLabel(agent)} model picker.`;
  if (model) {
    const id = key(release);
    description = `Switch from ${label(agent, model)} ${whereSaved(release)}?`;
    // The review takes the card back once it opens, so its answer is what counts.
    actions.push({ label: 'Review update', dismiss: false, onClick: card => {
      const current = modelUpgrades().find(item => key(item) === id);
      if (current) review(current);
      else card.dismiss();
    } });
  }
  if (pluginEnabled('evals')) {
    actions.push({ label: model ? 'Test it first' : 'Test it',
      onClick: () => window.orcTestModel?.({ agent, model: target }, model ? { agent, model } : null) });
  }
  if (href) actions.push({ label: 'Release notes', href, dismiss: false });
  const notice = toast(`${label(agent, target)} is here`, {
    kind: 'model', icon: releaseArt(provider, target), description, actions,
    onDismiss: reason => {
      if (reason === 'user') closeModelCard(release);
      else if (reason === 'timeout') setShowings(release, MOST_SHOWINGS);
    },
  });
  notices.set(cardOf(release), { notice, offer: model ? key(release) : null });
  countShowing(release);
}

const mayAnnounce = card => !notices.has(cardOf(card)) && !modelCardClosed(card) && showings(card) < MOST_SHOWINGS;

export function startModelUpgrades() {
  subscribeModelCatalog(async arrivals => {
    if (arrivals.length || modelUpgrades().some(upgradeIsSaved)) {
      await loadStyle('/model-upgrades.css');
    }
    const saved = modelUpgrades().filter(upgradeIsSaved);
    for (const [id, { notice, offer }] of notices) {
      const [agent, target] = JSON.parse(id);
      if (modelCardClosed({ agent, target })) notice.dismiss();
      else if (offer && !saved.some(item => key(item) === offer)) {
        notice.dismiss();
        notices.delete(id);
      }
    }
    if (arrivals.length) {
      const offered = launchModels();
      for (const arrival of arrivals) {
        const { agent, target } = arrival;
        if (!offered[agent]?.some(([id]) => id === target)) continue;
        if (saved.some(item => item.agent === agent && item.target === target)) continue;
        if (mayAnnounce(arrival)) announceRelease(arrival);
      }
    }
    for (const offer of saved) {
      if (mayAnnounce(offer) && !shownBefore(offer)) announceRelease(offer);
    }
  });
  onLiveEvent('model-cards', ({ closed }) => modelCardsClosed(closed));
  // A window that slept with a card open may have missed it closing elsewhere.
  onLiveEvent('state', ({ reopened }) => {
    if (reopened && [...notices.values()].some(({ notice }) => notice.element?.isConnected)) refreshModelCatalog();
  });
  afterFirstPaint(syncModelCatalog);
  window.addEventListener('focus', syncModelCatalog);
  // The catalog coalesces reads and caches them for five minutes. Keep
  // long-lived foreground windows current even if the picker stays closed.
  const refresh = () => { if (!document.hidden) syncModelCatalog(); };
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, 60_000);
}

function ask(offer, starting, activePreset) {
  const { agent, model, target } = offer;
  const previous = label(agent, model);
  const next = label(agent, target);
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'model-upgrade-dialog';
  dialog.setAttribute('label', `Switch to ${next}?`);
  dialog.innerHTML = `
    <div class="release-header" slot="description">
      <div><h2></h2><div class="release-source"><span></span></div></div>
    </div>
    <p class="model-upgrade-prompt"></p>
    <div class="model-upgrade-choices"></div>
    <p class="model-upgrade-note">Choose “Keep current” and Orc won’t suggest this update when you start a run.</p>
    <div id="model-upgrade-actions" slot="footer">
      <orc-button variant="ghost" size="compact" autofocus>Keep current</orc-button>
      <orc-button variant="primary" size="compact">Update</orc-button>
    </div>`;
  const provider = modelAgent(target, agent);
  dialog.querySelector('.release-header').prepend(releaseArt(provider, target));
  dialog.querySelector('h2').textContent = `${next} is here`;
  const source = dialog.querySelector('.release-source');
  source.firstElementChild.textContent = knownAgentLabel(agent);
  const href = RELEASE_NOTES.get(provider);
  if (href) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = 'Release notes';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    source.append(link);
  }
  dialog.querySelector('.model-upgrade-prompt').textContent = starting
    ? `Switch this run from ${previous}${upgradeIsSaved(offer) ? ' and update the selected items' : ''}?`
    : `Choose where to replace ${previous}.`;
  const list = dialog.querySelector('.model-upgrade-choices');
  const add = (text, required = false) => {
    const box = document.createElement('orc-checkbox');
    box.setAttribute('label', text);
    box.setAttribute('checked', '');
    box.toggleAttribute('disabled', required);
    list.append(box);
    return box;
  };
  const pin = offer.pinned && add('Starred model');
  const presets = offer.presets.map(({ id, name, jobs }) => {
    const roles = JOBS.filter(job => jobs.includes(job.id)).map(job => job.name).join(', ');
    return { id, box: add(`${name} · ${roles}${id === activePreset ? ' (this run)' : ''}`, id === activePreset) };
  });
  const places = (offer.places || []).map(place => ({ id: place.id, box: add(placeText(place)) }));
  const chosen = items => items.filter(item => item.box.checked).map(item => item.id);
  const [keep, update] = dialog.querySelectorAll('orc-button');
  if (starting) {
    keep.textContent = 'Start with current';
    update.textContent = 'Update and start';
    dialog.querySelector('.model-upgrade-note').textContent = 'Start with the current model and Orc won’t suggest this update again.';
  }
  list.onchange = () => {
    update.disabled = !starting && !pin?.checked && ![...presets, ...places].some(item => item.box.checked);
  };
  return new Promise(resolve => {
    let choice = null;
    keep.onclick = () => {
      choice = { offer, pin: false, presets: [], places: [], dismiss: true };
      dialog.close();
    };
    update.onclick = () => {
      choice = { offer, pin: Boolean(pin?.checked), presets: chosen(presets), places: chosen(places), dismiss: false };
      dialog.close();
    };
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(choice);
    }, { once: true });
    document.body.append(dialog);
    dialog.show();
  });
}

// The page and an open Settings hold the models a choice just moved.
function placesMoved() {
  fetchConfigData({ fresh: true }).then(({ config }) => {
    applyUiConfig(config);
    window.dispatchEvent(new CustomEvent('orc-model-places-updated'));
  }).catch(() => {});
}

async function review(offer, starting = false, activePreset = null) {
  if (reviewing) return null;
  reviewing = true;
  notices.get(cardOf(offer))?.notice.dismiss();
  let choice = null;
  try {
    await loadStyle('/model-upgrades.css');
    choice = await ask(offer, starting, activePreset);
    if (!choice) {
      // Cancelling a start says nothing about the update.
      if (!starting) closeModelCard(offer);
      return null;
    }
    // A save that fails brings the card back after a reload, and one that works
    // leaves it free for another older model.
    setShowings(offer, 0);
    const rules = await saveModelUpgrade(choice);
    if (rules) window.dispatchEvent(new CustomEvent('orc-model-routes-updated', { detail: rules }));
    if (choice.places.length) placesMoved();
    if (!starting && !choice.dismiss) toast('Saved models updated', { tone: 'success' });
    return choice;
  } catch (error) {
    // A failed save can still have moved some of them.
    if (choice?.places.length) placesMoved();
    showToast(error.message || 'Could not save the model choice. Try again.');
    return null;
  } finally {
    reviewing = false;
  }
}

function replaceModel(choice, target) {
  const capabilities = cachedConfigData()?.launchEffort;
  choice.model = target;
  choice.fast = launchFastChoice(choice);
  if (!launchTakesEffort(choice)) delete choice.effort;
  else if (choice.effort) {
    choice.effort = effortControlState(choice.effort, ncSupportsUltra(capabilities, choice.agent, target),
      launchEffortLevels(capabilities, choice.agent, target)).value;
  }
  if (choice.effort !== 'persistent') delete choice.timeLimitHours;
}

export async function confirmLaunchUpgrades(request, activePreset, current) {
  // An explicit comparison must keep the exact models being compared.
  if (request.evals) return true;
  // Discovery runs when the page opens and regains focus. A slow CLI
  // must never hold up a launch while we have no confirmed suggestion.
  syncModelCatalog();
  const choices = [request, request.plannerLaunch, ...(request.design?.variants || [])].filter(Boolean);
  // Match the original choices once. Configured replacements can themselves
  // have successors, and this launch must use exactly what the user accepted.
  const prompts = modelUpgrades().map(offer => ({ offer, affected: choices.filter(choice => matches(choice, offer)) }));
  for (const { offer, affected } of prompts) {
    if (!affected.length && !offer.presets.some(preset => preset.id === activePreset)) continue;
    if (!current()) return false;
    const decision = await review(offer, true, activePreset);
    if (!decision) return false;
    if (!decision.dismiss) affected.forEach(choice => replaceModel(choice, offer.target));
  }
  return current();
}
