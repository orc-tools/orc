import { showToast } from './core.js';

// Which models the picker hides, and which it pins to the top of their agent's
// list. Both are saved on the host and shared by every picker on the page.
const marks = { hidden: [], pinned: [] };
const MARKS = {
  hidden: { route: '/api/model-visibility', failed: 'Model visibility could not be saved. Try again.' },
  pinned: { route: '/api/model-pin', failed: 'The pinned model could not be saved. Try again.' },
};
let pending;
let refreshedAt = 0;
let queue = Promise.resolve();
let revision = 0;
let upgrades = [];
// Whether something saved still uses the old model: a star, a Swarm profile or
// a place (a default model kept elsewhere, such as the one reviews start on).
export const upgradeIsSaved = offer => Boolean(offer.pinned || offer.presets.length || offer.places?.length);
export const modelUpgrades = () => upgrades.filter(item => !modelIsHidden(item.agent, item.target));
const listeners = new Set();
// The new models whose pop-up was closed, on any device. The host keeps the
// list. One closed here also waits in this browser until the host lists it, so
// a close made offline is sent again with a later catalog read.
const closedCards = new Map();
const UNSENT_KEY = 'orc.model-cards.unsent';
const cardKey = ({ agent, target }) => JSON.stringify([agent, target]);
const addClosed = cards => { for (const card of Array.isArray(cards) ? cards : []) closedCards.set(cardKey(card), card); };
function unsentCards() {
  try {
    const saved = JSON.parse(localStorage.getItem(UNSENT_KEY));
    return Array.isArray(saved) ? saved.filter(card => card?.agent && card.target) : [];
  } catch { return []; }
}
function keepUnsent(cards) {
  try { localStorage.setItem(UNSENT_KEY, JSON.stringify(cards)); } catch {}
}
export const modelCardClosed = card => closedCards.has(cardKey(card));
addClosed(unsentCards());
const firstSeen = new Map();
const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;
export const modelIsNew = (agent, model) => {
  const since = firstSeen.get(agent)?.get(model);
  return Boolean(since && Date.now() - since < NEW_FOR_MS);
};

// The first nonempty list for each provider is a baseline. Remember IDs even
// across sign-outs and incomplete results so a returning model isn't new.
function recordModels(models, baseline = false) {
  const arrivals = [];
  for (const [agent, rows] of Object.entries(models)) {
    if (!Array.isArray(rows) || !rows.length) continue;
    const seen = firstSeen.get(agent) || new Map();
    const established = seen.size > 0 && !baseline;
    for (const { id } of rows) {
      if (!id || id === 'default' || seen.has(id)) continue;
      const fresh = established && !modelIsHidden(agent, id);
      seen.set(id, fresh ? Date.now() : 0);
      if (fresh) arrivals.push({ agent, target: id });
    }
    firstSeen.set(agent, seen);
  }
  return arrivals;
}
try {
  const saved = JSON.parse(localStorage.getItem('orcModelCatalog'));
  if (saved?.models && typeof saved.models === 'object') globalThis.ORC_DISCOVERED_MODELS = saved.models;
  for (const mark of Object.keys(marks)) if (Array.isArray(saved?.[mark])) marks[mark] = saved[mark];
  for (const [agent, times] of Object.entries(saved?.firstSeen || {})) {
    firstSeen.set(agent, new Map(Object.entries(times)));
  }
  recordModels(saved?.models || {}, true);
  // Favourites became pins, which the host keeps.
  localStorage.removeItem('orcNewConvFavourites');
} catch {}
const remember = () => {
  try {
    const times = Object.fromEntries(Array.from(firstSeen, ([agent, seen]) => [agent, Object.fromEntries(seen)]));
    localStorage.setItem('orcModelCatalog', JSON.stringify({ models: globalThis.ORC_DISCOVERED_MODELS || {}, firstSeen: times, ...marks }));
  } catch {}
};
const notify = (arrivals = []) => listeners.forEach(listener => listener(arrivals));
const has = (mark, agent, model) => marks[mark].some(entry => entry.agent === agent && entry.model === model);
export const modelIsHidden = (agent, model) => has('hidden', agent, model);
export const modelIsPinned = (agent, model) => has('pinned', agent, model);
export const subscribeModelCatalog = listener => { listeners.add(listener); return () => listeners.delete(listener); };
globalThis.addEventListener?.('orc-plugins-changed', () => { refreshedAt = 0; });

// Cards another device closed. Closes only ever add up, so a late answer
// never brings a card back.
export function modelCardsClosed(cards) {
  const before = closedCards.size;
  addClosed(cards);
  if (closedCards.size > before) notify();
}

async function sendClosed({ agent, target }) {
  try {
    const response = await fetch('/api/model-card-close', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agent, target }),
    });
    if (response.ok) {
      const { closed } = await response.json();
      settleClosed(closed);
      modelCardsClosed(closed);
    } else if (response.status === 400) {
      // The host will never take this one, so only this browser keeps it.
      keepUnsent(unsentCards().filter(card => cardKey(card) !== cardKey({ agent, target })));
    }
  } catch { /* It waits for the next catalog read. */ }
}

// What the host now lists no longer has to be sent; answers with the rest.
function settleClosed(cards) {
  const listed = new Set((Array.isArray(cards) ? cards : []).map(cardKey));
  const waiting = unsentCards();
  const left = waiting.filter(card => !listed.has(cardKey(card)));
  if (left.length < waiting.length) keepUnsent(left);
  return left;
}

export function closeModelCard({ agent, target }) {
  const card = { agent, target };
  if (modelCardClosed(card)) return;
  addClosed([card]);
  keepUnsent([...unsentCards(), card]);
  sendClosed(card);
}

export function syncModelCatalog() {
  if (pending) return pending;
  if (Date.now() - refreshedAt < 300_000) return Promise.resolve();
  const asked = revision;
  pending = fetch('/api/model-catalog').then(async response => {
    if (!response.ok) return;
    const data = await response.json();
    if (!data.models || typeof data.models !== 'object' || !Array.isArray(data.hidden)) return;
    refreshedAt = Date.now();
    globalThis.ORC_DISCOVERED_MODELS = data.models;
    // A toggle made while this was in flight is newer than the answer.
    if (asked === revision) {
      marks.hidden = data.hidden;
      if (Array.isArray(data.pinned)) marks.pinned = data.pinned;
      upgrades = Array.isArray(data.upgrades) ? data.upgrades : [];
    }
    addClosed(data.closed);
    settleClosed(data.closed).forEach(sendClosed);
    const arrivals = recordModels(data.models);
    remember();
    notify(arrivals);
  }).catch(() => {}).finally(() => { pending = null; });
  return pending;
}

// Serialize upgrades with star clicks. A slow catalog read must not put a
// declined offer back or restore the pin that just moved.
export function saveModelUpgrade(choice) {
  revision += 1;
  const save = queue.then(async () => {
    const response = await fetch('/api/model-upgrade', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(choice),
    });
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.pinned)) {
      // After a 500 some of the choice may be saved, so ask what is left.
      refreshModelCatalog();
      throw new Error(data.error || 'Could not save the model choice. Try again.');
    }
    revision += 1;
    marks.pinned = data.pinned;
    const { offer } = choice;
    const declined = choice.dismiss || choice.pin !== offer.pinned || choice.presets.length !== offer.presets.length
      || choice.places.length !== (offer.places || []).length;
    // Moving the star doesn't change a plain model already selected in a draft.
    // Keep the launch warning for it, without the references we just moved.
    upgrades = upgrades.flatMap(item => {
      if (item.agent !== offer.agent || item.model !== offer.model) return [item];
      return declined ? [] : [{ ...item, pinned: false, presets: [], places: [] }];
    });
    // Before the notice below, which would offer the next older model its turn.
    if (choice.dismiss) closeModelCard(offer);
    remember();
    notify();
    return data.rules;
  });
  queue = save.catch(() => {});
  return save;
}

export async function refreshModelCatalog() {
  await pending;
  refreshedAt = 0;
  return syncModelCatalog();
}

function toggleMark(mark, agent, model) {
  revision += 1;
  queue = queue.then(async () => {
    const response = await fetch(MARKS[mark].route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent, model, [mark]: !has(mark, agent, model) }),
    });
    if (!response.ok) throw new Error('save failed');
    const data = await response.json();
    if (!Array.isArray(data[mark])) throw new Error('invalid answer');
    marks[mark] = data[mark];
    remember();
    notify();
    if (upgrades.length || (mark === 'hidden' && !modelIsHidden(agent, model))) refreshModelCatalog();
  }).catch(() => { showToast(MARKS[mark].failed); });
  return queue;
}

export const toggleModelVisibility = (agent, model) => toggleMark('hidden', agent, model);
export const toggleModelPin = (agent, model) => toggleMark('pinned', agent, model);
