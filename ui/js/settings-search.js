// orc-ui: Settings fuzzy search (⌘F / Ctrl+F and Settings header trigger)
// with instant in-memory matching, typo tolerance, and live visual previews.

import { defaultCostCurrency, validCostCurrency } from './currency.js';
import { $, announce, esc, powerModeOf, POWER_MODES, RUN_MODE_LABEL, themeMode } from './core.js';
import { canOpenPluginSettings, configurablePlugins, hubPlugin, pluginOn } from './app-plugins.js';
import { pluginEnabled } from './harnesses.js';
import { qaBrowserEnabled } from './qa-launch.js';
import { modelLabel, prPushActionLabel, prPushActions } from './run-presentation.js';
import { effortLabel, offersPermissionSwitch, permissionPreference, prReviewChoice, QA_CHAT_EFFORTS, qaChatChoice } from './launch-options.js';
import { connectOwner } from './connect-status.js';
import { paintedFunMode, savedFunMode } from './fun-modes.js';
import { animationsOff, reducedMotion } from './motion.js';
import { sendOffsEnabled } from './send-offs-state.js';
import { automuteDuringMeetings, meetingCalendarConnected, quietNow } from './quiet.js';
import {
  CONNECT_ADMIN_TAB, PERMISSION_OPTIONS, SETTINGS_TABS, STARTED_RUN_KEY, STARTED_RUN_OPTIONS, startedRunOption,
  branchExample,
  defaultShipAction,
  mergedRepoEntry,
  prPushActionOf,
  projectGeneratedFiles,
  projectName,
  projectRunsAtOnce,
  projectShipSummary,
  requestSettingsSpotlight,
  revealSettingsAnchor,
  settingsData,
  shipActionLabel,
} from './settings.js';
import { isPluginUsage, usageHidden, usageName, usageSnapshot } from './provider-usage.js';
import { SHORTCUT_GROUPS, shortcutIsCustom, shownShortcutKeys, shortcutKeyLabel } from './shortcuts.js';
import { NO_SOUND, SOUND_EVENTS, allSounds, eventSound, soundVolume } from './sound.js';
import { secretStoreName } from './platform.js';
import { themeDescription, themeListed, themeName, themePictures } from './theme-preview.js';

export const SETTINGS_SEARCH_ICON_MAP = {
  general: SETTINGS_TABS.find(tab => tab.id === 'general')?.icon || '',
  projects: SETTINGS_TABS.find(tab => tab.id === 'projects')?.icon || '',
  appearance: SETTINGS_TABS.find(tab => tab.id === 'appearance')?.icon || '',
  sounds: SETTINGS_TABS.find(tab => tab.id === 'sounds')?.icon || '',
  skills: SETTINGS_TABS.find(tab => tab.id === 'skills')?.icon || '',
  orchestrate: SETTINGS_TABS.find(tab => tab.id === 'orchestrate')?.icon || '',
  integrations: SETTINGS_TABS.find(tab => tab.id === 'integrations')?.icon || '',
  account: SETTINGS_TABS.find(tab => tab.id === 'account')?.icon || '',
  instructions: SETTINGS_TABS.find(tab => tab.id === 'instructions')?.icon || '',
  plugins: SETTINGS_TABS.find(tab => tab.id === 'plugins')?.icon || '',
  devices: '<rect x="3" y="5" width="12" height="9" rx="1.5"/><path d="M2 17h10"/><rect x="15.5" y="9" width="5.5" height="10" rx="1.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 14h8"/>',
  sunMoon: '<path d="M12 3a6.5 6.5 0 0 0 9 9A9 9 0 1 1 12 3Z"/>',
  volume: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3M19 4l2 2"/>',
  branch: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M6 8.5v7M18 8.5c0 4-3 5-12 5"/>',
  bolt: '<path d="M13 2 4.5 13h6l-1.5 9L19.5 11h-6Z"/>',
  shield: '<path d="M12 3 5 6v5.5c0 4.5 3 8 7 9.5 4-1.5 7-5 7-9.5V6Z"/>',
  gauge: '<path d="M4.5 16.5a8 8 0 1 1 15 0"/><path d="m12 12 4-4"/><circle cx="12" cy="14" r="1.5"/>',
  motion: '<path d="M4 12h4l2.5-6 3 12 2.5-6H20"/>',
};

const SETTINGS_SEARCH_SECTION_ORDER = [
  'general', 'projects', 'appearance', 'sounds', 'skills', 'orchestrate', 'integrations', 'account', 'connect-admin', 'instructions', 'plugins',
];

const SETTINGS_SEARCH_SUGGESTIONS = ['Sounds', 'Shortcuts', 'Dark mode', 'Linked laptops', 'Ship action'];

// TESTABLE: settings-search fuzzy matcher
function settingsSearchWordBoundary(text, index) {
  if (index <= 0) return true;
  return !/[\p{L}\p{N}]/u.test(text[index - 1]);
}

// Settings allows at most two edits. Skip matching letters and branch only at
// a mismatch, so we never need a distance table or more than two nested calls.
function settingsSearchDamerau(a, b, budget, i = 0, j = 0) {
  if (Math.abs((a.length - i) - (b.length - j)) > budget) return budget + 1;
  while (i < a.length && a[i] === b[j]) { i++; j++; }
  if (i === a.length || j === b.length) return (a.length - i) + (b.length - j);
  if (!budget) return 1;

  const swap = a[i] === b[j + 1] && a[i + 1] === b[j];
  return 1 + Math.min(
    settingsSearchDamerau(a, b, budget - 1, i + 1, j + 1),
    settingsSearchDamerau(a, b, budget - 1, i + 1, j),
    settingsSearchDamerau(a, b, budget - 1, i, j + 1),
    swap ? settingsSearchDamerau(a, b, budget - 1, i + 2, j + 2) : budget,
  );
}

function settingsSearchCompactRanges(indices) {
  if (!indices || !indices.length) return [];
  const sorted = [...new Set(indices)].sort((a, b) => a - b);
  const ranges = [];
  let start = sorted[0];
  let end = sorted[0] + 1;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end) {
      end++;
    } else {
      ranges.push([start, end]);
      start = sorted[i];
      end = sorted[i] + 1;
    }
  }
  ranges.push([start, end]);
  return ranges;
}

function settingsSearchSubsequence(lower, token) {
  const tLen = token.length;
  const sLen = lower.length;
  if (!tLen || tLen > sLen) return null;

  let best = null;

  // 1. Single-word subsequence: match dropped letters within one word (e.g. "sond" -> "sounds").
  const wordRe = /[\p{L}\p{N}]+/gu;
  let wm;
  while ((wm = wordRe.exec(lower)) !== null) {
    const word = wm[0];
    const base = wm.index;
    if (word.length < tLen) continue;
    for (let start = word.indexOf(token[0]); start !== -1; start = word.indexOf(token[0], start + 1)) {
      const indices = [base + start];
      let cursor = start + 1;
      let ok = true;
      for (let ti = 1; ti < tLen; ti++) {
        const found = word.indexOf(token[ti], cursor);
        if (found === -1) { ok = false; break; }
        indices.push(base + found);
        cursor = found + 1;
      }
      if (!ok) continue;
      let consecutive = 0;
      let gaps = 0;
      for (let i = 1; i < indices.length; i++) {
        const gap = indices[i] - indices[i - 1] - 1;
        if (gap === 0) consecutive++;
        else gaps += gap;
      }
      if (gaps > Math.max(tLen, 4)) continue;
      const score = 74 + (start === 0 ? 12 : 0) + consecutive * 8 - gaps * 5 - Math.min(8, Math.floor(base / 6));
      if (!best || score > best.score) {
        best = { score, ranges: settingsSearchCompactRanges(indices) };
      }
    }
  }

  // 2. Multi-word prefix/acronym match: every jump across whitespace must land on a word start
  //    (e.g. "ks" -> "Keyboard shortcuts", "evso" -> "Event sounds"), never mid-word scatter.
  const words = [];
  wordRe.lastIndex = 0;
  while ((wm = wordRe.exec(lower)) !== null) {
    words.push({ text: wm[0], start: wm.index });
  }
  if (words.length >= 2 && tLen >= 2) {
    for (let wi = 0; wi < words.length; wi++) {
      if (words[wi].text[0] !== token[0]) continue;
      const indices = [words[wi].start];
      let wCur = wi;
      let cCur = 1;
      let ti = 1;
      let crossedWords = 0;
      let ok = true;
      while (ti < tLen) {
        const ch = token[ti];
        if (cCur < words[wCur].text.length && words[wCur].text[cCur] === ch) {
          indices.push(words[wCur].start + cCur);
          cCur++;
          ti++;
          continue;
        }
        let nextW = -1;
        for (let probe = wCur + 1; probe < Math.min(words.length, wCur + 3); probe++) {
          if (words[probe].text[0] === ch) { nextW = probe; break; }
        }
        if (nextW === -1) { ok = false; break; }
        crossedWords += nextW - wCur;
        wCur = nextW;
        indices.push(words[wCur].start);
        cCur = 1;
        ti++;
      }
      if (ok && crossedWords > 0) {
        const score = 70 + (wi === 0 ? 8 : 0) - (crossedWords - 1) * 4;
        if (!best || score > best.score) {
          best = { score, ranges: settingsSearchCompactRanges(indices) };
        }
      }
    }
  }

  return best;
}

function settingsSearchTypoMatch(lower, token) {
  const tLen = token.length;
  if (tLen < 3) return null;
  const maxDist = tLen >= 6 ? 2 : 1;
  let best = null;
  const wordRe = /[\p{L}\p{N}]+/gu;
  let match;
  while ((match = wordRe.exec(lower)) !== null) {
    const word = match[0];
    const start = match.index;
    if (word.length < 2) continue;
    // Compare against the full word and against a prefix of the word when typing.
    let dist = settingsSearchDamerau(token, word, maxDist);
    let end = start + word.length;
    if (word.length > tLen) {
      const prefix = word.slice(0, tLen);
      const pDist = settingsSearchDamerau(token, prefix, maxDist);
      if (pDist < dist) {
        dist = pDist;
        end = start + tLen;
      }
      if (word.length >= tLen + 1) {
        const wider = word.slice(0, tLen + 1);
        const wDist = settingsSearchDamerau(token, wider, maxDist);
        if (wDist < dist) {
          dist = wDist;
          end = start + tLen + 1;
        }
      }
    }
    if (dist <= maxDist) {
      // Avoid matching a 3-letter token to a completely unrelated 2-letter word on edit distance 1.
      if (tLen === 3 && dist === 1 && word[0] !== token[0] && word[word.length - 1] !== token[tLen - 1]) continue;
      const score = (dist === 1 ? 52 : 38)
        + (word[0] === token[0] ? 6 : 0)
        - Math.min(8, Math.floor(start / 6));
      if (!best || score > best.score) {
        best = { score, ranges: [[start, end]] };
      }
    }
  }
  return best;
}

export function settingsFuzzyMatch(text, rawToken) {
  const source = String(text || '');
  const token = String(rawToken || '').trim().toLowerCase();
  if (!source || !token) return null;
  const lower = source.toLowerCase();

  // 1. Exact substring match (preferring start-of-string, then word boundary).
  let bestExact = -1;
  let bestExactScore = -1;
  for (let idx = lower.indexOf(token); idx !== -1; idx = lower.indexOf(token, idx + 1)) {
    const atStart = idx === 0;
    const atWord = settingsSearchWordBoundary(lower, idx);
    const wholeWord = atWord && (idx + token.length === lower.length || !/[\p{L}\p{N}]/u.test(lower[idx + token.length]));
    const score = atStart ? (wholeWord ? 130 : 120) : atWord ? (wholeWord ? 112 : 104) : 88;
    if (score > bestExactScore) {
      bestExactScore = score;
      bestExact = idx;
      if (atStart) break;
    }
  }
  if (bestExact >= 0) {
    return { score: bestExactScore, ranges: [[bestExact, bestExact + token.length]], kind: 'exact' };
  }

  // 2. Subsequence match (handles dropped letters like "sond" -> "sound").
  const sub = settingsSearchSubsequence(lower, token);
  if (sub && sub.score > 20) {
    return { score: sub.score, ranges: sub.ranges, kind: 'subsequence' };
  }

  // 3. Edit-distance typo match (handles transpositions/substitutions like "suond", "tehme").
  const typo = settingsSearchTypoMatch(lower, token);
  if (typo) {
    return { score: typo.score, ranges: typo.ranges, kind: 'typo' };
  }

  return null;
}

function settingsSearchMergeRanges(ranges) {
  if (!ranges || !ranges.length) return [];
  const sorted = ranges
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (!sorted.length) return [];
  const merged = [[sorted[0][0], sorted[0][1]]];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    const last = merged[merged.length - 1];
    if (s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}

export function settingsHighlightHtml(text, ranges) {
  const source = String(text || '');
  const merged = settingsSearchMergeRanges(ranges);
  if (!merged.length) return esc(source);
  let out = '';
  let pos = 0;
  for (const [start, end] of merged) {
    const s = Math.max(pos, Math.min(source.length, start));
    const e = Math.max(s, Math.min(source.length, end));
    if (s > pos) out += esc(source.slice(pos, s));
    if (e > s) out += `<mark>${esc(source.slice(s, e))}</mark>`;
    pos = e;
  }
  if (pos < source.length) out += esc(source.slice(pos));
  return out;
}

export function searchSettingsIndex(items, rawQuery) {
  const list = Array.isArray(items) ? items : [];
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) {
    const visible = list.filter(item => !item.hiddenWhenEmpty);
    const groupMap = new Map();
    for (const item of visible) {
      if (!groupMap.has(item.section)) {
        groupMap.set(item.section, {
          section: item.section,
          label: item.sectionLabel,
          hits: [],
        });
      }
      groupMap.get(item.section).hits.push({
        item,
        score: 0,
        titleRanges: [],
        snippetRanges: [],
      });
    }
    const groups = [...groupMap.values()].sort((a, b) => {
      const ai = SETTINGS_SEARCH_SECTION_ORDER.indexOf(a.section);
      const bi = SETTINGS_SEARCH_SECTION_ORDER.indexOf(b.section);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
    const flatHits = groups.flatMap(g => g.hits);
    return { query: '', groups, flatHits, totalMatches: list.length, totalIndexed: list.length };
  }

  const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
  const scored = [];
  for (let index = 0; index < list.length; index++) {
    const item = list[index];
    let totalScore = 0;
    let matchedAll = true;
    const titleRanges = [];
    const snippetRanges = [];

    for (const token of tokens) {
      const titleHit = settingsFuzzyMatch(item.title, token);
      const snippetHit = settingsFuzzyMatch(item.snippet, token);
      const sectionHit = settingsFuzzyMatch(item.sectionLabel, token);
      const controlsHit = item.controlsText ? settingsFuzzyMatch(item.controlsText, token) : null;
      let keywordBest = null;
      if (Array.isArray(item.keywords)) {
        for (const kw of item.keywords) {
          const hit = settingsFuzzyMatch(kw, token);
          if (hit && (!keywordBest || hit.score > keywordBest.score)) keywordBest = hit;
        }
      }

      const candidates = [
        titleHit && titleHit.score * 4.0,
        keywordBest && keywordBest.score * 2.4,
        controlsHit && controlsHit.score * 2.2,
        snippetHit && snippetHit.score * 1.9,
        sectionHit && sectionHit.score * 1.4,
      ].filter(v => typeof v === 'number');

      if (!candidates.length) {
        matchedAll = false;
        break;
      }

      // Strongest field drives score, with a small bonus when multiple fields confirm it.
      const bestField = Math.max(...candidates);
      totalScore += bestField + Math.min(20, (candidates.length - 1) * 6);
      if (titleHit) titleRanges.push(...titleHit.ranges);
      if (snippetHit) snippetRanges.push(...snippetHit.ranges);
    }

    if (!matchedAll) continue;
    // Slight tie-break boost for primary cards over nested sub-items when scores tie.
    const primaryBoost = item.hiddenWhenEmpty ? 0 : 8;
    scored.push({
      item,
      index,
      score: totalScore + primaryBoost,
      titleRanges: settingsSearchMergeRanges(titleRanges),
      snippetRanges: settingsSearchMergeRanges(snippetRanges),
    });
  }

  // Group hits by section; sort hits within each group by score desc, and groups by best hit score desc.
  const groupMap = new Map();
  for (const hit of scored) {
    const key = hit.item.section;
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        section: key,
        label: hit.item.sectionLabel,
        bestScore: hit.score,
        hits: [],
      });
    }
    const group = groupMap.get(key);
    if (hit.score > group.bestScore) group.bestScore = hit.score;
    group.hits.push(hit);
  }
  const groups = [...groupMap.values()].sort((a, b) => {
    if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
    const ai = SETTINGS_SEARCH_SECTION_ORDER.indexOf(a.section);
    const bi = SETTINGS_SEARCH_SECTION_ORDER.indexOf(b.section);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
  for (const group of groups) {
    group.hits.sort((a, b) => b.score - a.score || a.index - b.index);
  }
  const flatHits = groups.flatMap(g => g.hits);
  return {
    query: trimmed,
    groups,
    flatHits,
    totalMatches: flatHits.length,
    totalIndexed: list.length,
  };
}
// END TESTABLE: settings-search fuzzy matcher

// ---------- Live Settings Index ----------

function settingsSearchArchiveLabel(days) {
  if (days === false) return 'Never';
  if (days === 1) return 'After 1 day';
  const count = Number.isInteger(days) && days > 0 ? days : 7;
  return `${count} days${count === 7 ? ' (default)' : ''}`;
}

function settingsSearchModeLabel(mode) {
  return mode === 'dark' ? 'Dark' : mode === 'light' ? 'Light' : 'System';
}

function settingsSearchReadDomText(selector) {
  if (typeof document === 'undefined') return '';
  return document.querySelector(selector)?.textContent?.trim() || '';
}

function settingsSearchPluginState(stateOverride) {
  if (stateOverride !== undefined) return stateOverride;
  return globalThis.ORC_APP_PLUGINS || { plugins: [], canManage: true, canSwitch: true };
}

export function buildSettingsIndex(overrides = {}) {
  const data = overrides.settingsData ?? settingsData ?? {};
  const config = data.config || {};
  const ui = config.ui || {};
  const branch = config.branch || {};
  const repos = config.repos || {};
  const projects = Array.isArray(data.projects) ? data.projects : [];
  const pluginState = settingsSearchPluginState(overrides.pluginState);
  const allPlugins = Array.isArray(pluginState?.plugins) ? pluginState.plugins : [];
  const toolPlugins = allPlugins.filter(hubPlugin);
  const themePlugins = allPlugins.filter(plugin => Boolean(plugin.contributes?.theme));

  const soundsOn = ui.sounds !== false;
  const volume = overrides.volume ?? Math.round(soundVolume() * 100);
  const quiet = overrides.quiet !== undefined ? overrides.quiet : quietNow();
  const automute = overrides.automute ?? automuteDuringMeetings();
  const offerFast = ui.offerFastMode !== false;
  const permDefault = permissionPreference(ui.permissionDefault);
  const permission = PERMISSION_OPTIONS.find(option => option.value === permDefault);
  const offerPerm = offersPermissionSwitch(ui);
  const startedRun = startedRunOption(ui);
  const costIn = validCostCurrency(ui.costCurrency) || defaultCostCurrency();
  const runMode = powerModeOf(ui);
  const runModeLabel = POWER_MODES.find(mode => mode.value === runMode)?.label || 'Standard';
  const archiveLabel = settingsSearchArchiveLabel(ui.archiveSettledAssetsDays);
  const branchPrefix = branch.prefix || 'orc';
  const qaChat = qaChatChoice(ui);
  const qaChatModelText = modelLabel(qaChat.model);
  const qaChatEffort = qaChat.effort;
  const qaChatEffortLabel = QA_CHAT_EFFORTS.find(([value]) => value === qaChatEffort)[1];
  const prReview = prReviewChoice(ui);
  const prReviewModelText = modelLabel(prReview.model);
  const prReviewEffortLabel = effortLabel(prReview.effort);
  const shipDefault = defaultShipAction(config);
  const shipDefaultLabel = shipActionLabel(shipDefault);
  const prPushLabel = prPushActionLabel(prPushActionOf(config));
  const showUsage = ui.showUsage !== false;
  // Each plugin reporting an allowance has its own switch, such as Show Amp.
  const usagePlugins = (usageSnapshot().providers || []).filter(isPluginUsage)
    .map(row => ({ provider: row.provider, label: `Show ${usageName(row)}`, shown: !usageHidden(row) }));
  const reduceMotion = overrides.animationsOff ?? animationsOff();
  const sendOffs = overrides.sendOffs ?? sendOffsEnabled();
  const currentThemeMode = overrides.themeMode ?? themeMode ?? 'system';
  const activeThemeId = overrides.activeThemeId ?? (savedFunMode() || paintedFunMode() || 'swamp');
  const activeThemePlugin = themePlugins.find(p => p.contributes.theme.id === activeThemeId);
  const activeThemeName = activeThemePlugin ? themeName(activeThemePlugin) : activeThemeId;
  const themesPreview = {
    kind: 'themes-gallery',
    legend: 'Themes',
    activeName: activeThemeName,
    themes: themePlugins.slice(0, 4).map(p => ({
      name: themeName(p),
      inUse: p.contributes.theme.id === activeThemeId,
      installed: Boolean(p.installed && p.enabled),
    })),
  };

  const shortcutGroups = Object.entries(SHORTCUT_GROUPS).map(([group, commands]) => ({
    kind: 'shortcuts',
    legend: 'Keyboard shortcuts',
    group,
    rows: commands.map(({ id, label, note }) => ({
      id, label, note, keys: shownShortcutKeys(id).map(shortcutKeyLabel), custom: shortcutIsCustom(id),
    })),
  }));
  const shortcutRows = shortcutGroups.flatMap(group => group.rows);
  const customShortcutCount = shortcutRows.filter(row => row.custom).length;
  // Alerts plays Input is needed for an answered question run, so a search for
  // that event lands on the row whose sound it uses.
  const soundAlso = { attention: 'Question answered' };
  const soundRows = SOUND_EVENTS.map(ev => {
    const chosenId = eventSound(ev.id, ui.eventSounds);
    const chosenObj = allSounds().find(s => s.id === chosenId);
    const chosenLabel = chosenId === NO_SOUND ? 'No sound' : (chosenObj?.label || chosenId);
    return { ...ev, chosenId, chosenLabel, active: chosenId !== NO_SOUND, also: soundAlso[ev.id] || '' };
  });
  const customSoundCount = allSounds().filter(s => s.custom).length;

  const shipOverrides = projects
    .map(p => ({ name: projectName(p), key: p.key || p.path, action: projectShipSummary(mergedRepoEntry(repos, p.configKey || p.key || p.path), shipDefault) }))
    .filter(row => row.action);

  const items = [
    // ---- General ----
    {
      id: 'general-permissions',
      section: 'general',
      sectionLabel: 'General',
      title: 'Permissions',
      snippet: 'Default permission mode (Skip checks or Auto) and composer switch',
      pill: permission.label,
      pillTone: 'accent',
      keywords: ['permissions', 'bypass', 'skip checks', 'auto', 'approve', 'safety', 'confirm', 'yolo', 'trust', 'sandbox'],
      controlsText: 'Permissions Default Skip checks Auto Permissions in the composer Offer the permissions switch',
      icon: SETTINGS_SEARCH_ICON_MAP.shield,
      href: '#settings/general/permissions',
      anchor: 'permissions',
      tab: 'general',
      jumpNote: 'Jumps straight to General and highlights Permissions.',
      openLabel: 'Open in General →',
      preview: {
        kind: 'permissions',
        legend: 'Permissions',
        value: permission.value,
        hint: permission.hint,
        offerSwitch: offerPerm,
      },
    },
    {
      id: 'general-new-runs',
      section: 'general',
      sectionLabel: 'General',
      title: 'New runs',
      snippet: 'Choose whether starting a run opens its Chat or keeps the composer open',
      pill: startedRun.value === 'background' ? 'Background' : startedRun.label,
      pillTone: 'accent',
      keywords: ['new runs', 'background', 'open', 'start', 'launch', 'composer', 'focus', 'chat', 'started run'],
      controlsText: 'When a run starts Open it Send to background',
      icon: SETTINGS_SEARCH_ICON_MAP.general,
      href: '#settings/general/new-runs',
      anchor: 'new-runs',
      tab: 'general',
      jumpNote: 'Jumps straight to General and highlights When a run starts.',
      openLabel: 'Open in General →',
      preview: {
        kind: 'segmented-card',
        legend: 'New runs',
        fieldLabel: 'When a run starts',
        options: STARTED_RUN_OPTIONS,
        value: startedRun.value,
        hint: `${startedRun.hint} ${STARTED_RUN_KEY} does the other one, once.`,
      },
    },
    {
      id: 'general-costs',
      section: 'general',
      sectionLabel: 'General',
      title: 'Costs',
      snippet: 'Show every cost in US dollars or pounds, converted at the day’s rate',
      pill: costIn === 'gbp' ? 'Pounds' : 'Dollars',
      pillTone: 'accent',
      keywords: ['costs', 'currency', 'pounds', 'dollars', 'gbp', 'usd', 'sterling', '£', '$', 'price', 'spend', 'exchange rate', 'show costs in'],
      controlsText: 'Show costs in Dollars ($) Pounds (£)',
      icon: SETTINGS_SEARCH_ICON_MAP.general,
      href: '#settings/general/costs',
      anchor: 'costs',
      tab: 'general',
      jumpNote: 'Jumps straight to General and highlights Show costs in.',
      openLabel: 'Open in General →',
      preview: {
        kind: 'segmented-card',
        legend: 'Costs',
        fieldLabel: 'Show costs in',
        options: [
          { value: 'usd', label: 'Dollars ($)' },
          { value: 'gbp', label: 'Pounds (£)' },
        ],
        value: costIn,
        hint: 'Costs are at API prices. Pounds use a rate Orc fetches once a day.',
      },
    },
    {
      id: 'general-performance',
      section: 'general',
      sectionLabel: 'General',
      title: RUN_MODE_LABEL,
      snippet: 'Standard or Queue mode, and how many runs work at once',
      pill: runModeLabel,
      pillTone: runMode === 'low' ? 'accent' : 'green',
      keywords: ['performance', 'run mode', 'queue mode', 'only queue build runs', 'runs working at once', 'batches', 'concurrency', 'queue size', 'at a time', 'standard', 'low power', 'parallel', 'battery', 'workers', 'cpu', 'slow'],
      controlsText: `${RUN_MODE_LABEL} Standard Queue mode Runs working at once Only queue build runs`,
      icon: SETTINGS_SEARCH_ICON_MAP.gauge,
      href: '#settings/general/run-mode',
      anchor: 'run-mode',
      tab: 'general',
      jumpNote: 'Jumps straight to General and highlights Run mode.',
      openLabel: 'Open in General →',
      preview: {
        kind: 'performance',
        legend: RUN_MODE_LABEL,
        runMode,
      },
    },
    {
      id: 'general-storage',
      section: 'general',
      sectionLabel: 'General',
      title: 'Storage',
      snippet: 'The space Orc uses and when it warns, settled runs’ cleanup, and data export',
      pill: archiveLabel,
      pillTone: 'muted',
      keywords: ['storage', 'bin', 'trash', 'archive', 'cleanup', 'clean up', 'auto clean', 'free up', 'disk', 'space', 'size', 'full', 'gb', 'warn', 'limit', 'old versions', 'releases', 'logs', 'screenshots', 'settled', 'export', 'backup', 'zip'],
      controlsText: `Space Orc uses Warn me at Auto clean Move settled runs’ big files to the Bin ${archiveLabel} Export data`,
      icon: SETTINGS_SEARCH_ICON_MAP.gauge,
      href: '#settings/general/storage-usage',
      anchor: 'storage-usage',
      tab: 'general',
      jumpNote: 'Opens Storage in General.',
      openLabel: 'Open in General →',
      preview: {
        kind: 'storage',
        legend: 'Storage',
        archiveLabel,
      },
    },
    {
      id: 'general-shortcuts',
      section: 'general',
      sectionLabel: 'General',
      title: 'Keyboard shortcuts',
      snippet: 'Change shortcuts in the browser and Orc.app',
      pill: customShortcutCount ? `${customShortcutCount} custom` : `${shortcutRows.length} commands`,
      pillTone: customShortcutCount ? 'accent' : 'muted',
      keywords: ['keyboard', 'shortcuts', 'keybind', 'keybinding', 'keybinds', 'hotkey', 'hotkeys', 'binding', 'keys', 'remap', 'rebind', 'reset', 'cmd', 'ctrl'],
      controlsText: shortcutRows.map(row => `${row.label} ${row.keys.join(' / ') || 'None'}`).join(' '),
      icon: SETTINGS_SEARCH_ICON_MAP.keyboard,
      href: '#settings/general/shortcuts',
      anchor: 'shortcuts',
      tab: 'general',
      jumpNote: 'Opens Keyboard shortcuts in General.',
      openLabel: 'Open in General →',
      preview: shortcutGroups[0],
    },
    {
      id: 'general-file-actions',
      section: 'general',
      sectionLabel: 'General',
      title: 'File actions',
      snippet: 'Choose which editors or custom scripts open files from the Files panel and chat links',
      pill: '',
      pillTone: 'muted',
      keywords: ['file actions', 'files browser', 'files', 'editor', 'editors', 'open in', 'neovim', 'vscode', 'cursor', 'zed', 'textedit', 'custom script', 'filepath'],
      controlsText: 'File actions Script placeholders Add an app or a script Make default Save actions Discard changes',
      icon: SETTINGS_SEARCH_ICON_MAP.general,
      href: '#settings/general/file-actions',
      anchor: 'file-actions',
      tab: 'general',
      jumpNote: 'Opens File actions in General.',
      openLabel: 'Open in General →',
      preview: {
        kind: 'tab-summary',
        legend: 'File actions',
        hint: 'Open a checkout or selected file on the computer that owns the run with an editor preset or custom shell script.',
        button: 'Open File actions',
      },
    },

    // ---- Projects ----
    {
      id: 'projects-list',
      section: 'projects',
      sectionLabel: 'Projects',
      title: 'Projects',
      snippet: 'Add repositories, open per-project settings, or reorder the sidebar list',
      pill: projects.length ? `${projects.length} project${projects.length === 1 ? '' : 's'}` : '',
      pillTone: 'muted',
      keywords: ['projects', 'repo', 'repos', 'repository', 'folder', 'workspace', 'order', 'reorder', 'add repo', 'add project', 'default project location', 'new project folder'],
      controlsText: 'Search projects Reorder Add repo',
      icon: SETTINGS_SEARCH_ICON_MAP.projects,
      href: '#settings/projects/projects',
      anchor: 'projects',
      tab: 'projects',
      jumpNote: 'Jumps straight to Projects and highlights the Projects list.',
      openLabel: 'Open in Projects →',
      preview: {
        kind: 'projects-list',
        legend: 'Projects',
        projects: projects.slice(0, 4).map(p => ({
          name: projectName(p),
          path: p.path,
          runCount: Number(p.runCount) || 0,
        })),
        total: projects.length,
      },
    },
    {
      id: 'projects-ship-action',
      section: 'projects',
      sectionLabel: 'Projects',
      title: 'Ship action',
      snippet: 'Default delivery button and PR push behaviour across your projects',
      pill: shipDefaultLabel,
      pillTone: 'accent',
      keywords: ['ship', 'ship action', 'auto merge', 'merge', 'push', 'pr', 'pull request', 'yeet', 'main', 'delivery', 'default', 'merge into', 'branch',
        'push comments', 'push commits', 're-review', 'review comments', 'replies', 'git'],
      controlsText: `Ship action ${shipDefaultLabel} Open PR Merge and push Yeet it (merge, push and settle) Merge to main Have their own Push to a PR ${prPushLabel} Push everything & re-review Push comments & commits Push commits Branch prefix`,
      icon: SETTINGS_SEARCH_ICON_MAP.projects,
      href: '#settings/projects/ship-action',
      anchor: 'ship-action',
      tab: 'projects',
      jumpNote: 'Jumps straight to Projects and highlights Git & delivery defaults.',
      openLabel: 'Open in Projects →',
      preview: {
        kind: 'ship-action',
        legend: 'Git & delivery defaults',
        defaultLabel: shipDefaultLabel,
        prPush: prPushActionOf(config),
        branchPrefix,
        overrides: shipOverrides,
      },
    },
    {
      id: 'projects-branch',
      section: 'projects',
      sectionLabel: 'Projects',
      title: 'Branch',
      snippet: 'Default prefix for run git branch names',
      pill: `${branchPrefix}/`,
      pillTone: 'accent',
      keywords: ['branch', 'git', 'prefix', 'naming', 'slug', 'ticket', 'checkout'],
      controlsText: `Branch prefix ${branchExample(branchPrefix)}`,
      icon: SETTINGS_SEARCH_ICON_MAP.branch,
      href: '#settings/projects/branch',
      anchor: 'branch',
      tab: 'projects',
      jumpNote: 'Jumps straight to Projects and highlights Branch prefix.',
      openLabel: 'Open in Projects →',
      preview: {
        kind: 'branch',
        legend: 'Branch',
        prefix: branchPrefix,
      },
    },

    // ---- Appearance ----
    {
      id: 'appearance-color-scheme',
      section: 'appearance',
      sectionLabel: 'Appearance',
      title: 'Light & dark mode',
      snippet: 'Switch Orc between System, Light, and Dark colour schemes',
      pill: settingsSearchModeLabel(currentThemeMode),
      pillTone: 'accent',
      keywords: ['dark', 'dark mode', 'light', 'light mode', 'night', 'day', 'appearance', 'visuals', 'system', 'color scheme', 'colour scheme', 'moon', 'sun', 'toggle'],
      controlsText: 'Colour scheme System Light Dark mode',
      icon: SETTINGS_SEARCH_ICON_MAP.sunMoon,
      href: '#settings/appearance/appearance',
      anchor: 'appearance',
      tab: 'appearance',
      jumpNote: 'Jumps straight to Appearance and highlights Colour scheme.',
      openLabel: 'Open in Appearance →',
      preview: {
        kind: 'appearance',
        legend: 'Appearance',
        mode: currentThemeMode,
      },
    },
    {
      id: 'appearance-motion',
      section: 'appearance',
      sectionLabel: 'Appearance',
      title: 'Motion & visuals',
      snippet: 'Reduce animations and enable silent send-offs',
      pill: reduceMotion ? 'Reduced' : sendOffs ? 'Send-offs on' : 'Motion on',
      pillTone: reduceMotion ? 'accent' : 'green',
      keywords: ['motion', 'visuals', 'appearance', 'send-offs', 'send offs', 'send-off', 'yeet', 'animations', 'reduce animations', 'disable animations', 'reduced motion', 'fireflies', 'particles', 'a11y', 'accessibility', 'still', 'static', 'cpu', 'battery'],
      controlsText: 'Reduce animations Send-offs',
      icon: SETTINGS_SEARCH_ICON_MAP.motion,
      href: '#settings/appearance/motion',
      anchor: 'motion',
      tab: 'appearance',
      jumpNote: 'Jumps straight to Appearance and highlights Motion & visuals.',
      openLabel: 'Open in Appearance →',
      preview: {
        kind: 'motion',
        legend: 'Motion & visuals',
        reduceMotion,
        sendOffs,
      },
    },
    {
      id: 'appearance-themes',
      section: 'appearance',
      sectionLabel: 'Appearance',
      title: 'Themes',
      snippet: 'See each theme full screen and pick one, or make your own',
      pill: activeThemeName,
      pillTone: 'green',
      keywords: ['theme', 'themes', 'visuals', 'skin', 'style', 'look', 'colors', 'colours', 'palette', 'appearance', 'gallery', 'fun mode', 'generate theme'],
      controlsText: themePlugins.map(themeName).join(' '),
      icon: SETTINGS_SEARCH_ICON_MAP.appearance,
      href: '#themes',
      tab: 'appearance',
      jumpNote: 'Opens the Themes page on the theme you use.',
      openLabel: 'Open Themes →',
      preview: themesPreview,
    },
    {
      id: 'appearance-theme-list',
      section: 'appearance',
      sectionLabel: 'Appearance',
      title: 'Switch themes on and off',
      snippet: 'Choose which themes the Themes page and the command palette list',
      pill: `${themePlugins.filter(pluginOn).length} on`,
      pillTone: 'muted',
      keywords: ['theme', 'themes', 'hide theme', 'show theme', 'remove theme', 'install theme', 'refresh themes', 'disable'],
      icon: SETTINGS_SEARCH_ICON_MAP.appearance,
      href: '#settings/appearance/themes',
      anchor: 'themes',
      tab: 'appearance',
      jumpNote: 'Jumps straight to Appearance and highlights Themes.',
      openLabel: 'Open in Appearance →',
      preview: themesPreview,
    },

    // ---- Sounds ----
    {
      id: 'sounds-sound-effects',
      section: 'sounds',
      sectionLabel: 'Sounds',
      title: 'Sound effects',
      snippet: 'Master toggle and browser volume for sounds and chimes',
      pill: `${soundsOn ? 'On' : 'Off'} · ${volume}%`,
      pillTone: soundsOn ? 'green' : 'muted',
      keywords: ['sound', 'sounds', 'sound effects', 'mute', 'unmute', 'silence', 'volume', 'audio', 'quiet', 'loud', 'noise', 'chime', 'voice', 'speaker', 'slider'],
      controlsText: `Sound effects Volume ${volume}%`,
      icon: SETTINGS_SEARCH_ICON_MAP.volume,
      href: '#settings/sounds/sound-effects',
      anchor: 'sound-effects',
      tab: 'sounds',
      jumpNote: 'Jumps straight to Sounds and highlights Sound effects.',
      openLabel: 'Open in Sounds →',
      preview: {
        kind: 'sound-effects',
        legend: 'Sound effects',
        enabled: soundsOn,
        volume,
        quietMeeting: quiet?.reason === 'meeting',
      },
    },
    {
      id: 'sounds-automute',
      section: 'sounds',
      sectionLabel: 'Sounds',
      title: 'Automute during meetings',
      snippet: 'No sound while a meeting on your calendar is on',
      pill: automute ? 'On' : 'Off',
      pillTone: automute ? 'green' : 'muted',
      keywords: ['automute', 'auto mute', 'meeting', 'meetings', 'calendar', 'quiet', 'mute', 'unmute', 'snooze', 'silence', 'dnd', 'do not disturb', 'sound', 'sounds'],
      controlsText: 'Automute during meetings',
      icon: SETTINGS_SEARCH_ICON_MAP.calendar,
      href: '#settings/sounds/sound-effects',
      anchor: 'sound-effects',
      tab: 'sounds',
      jumpNote: 'Jumps straight to Sounds and highlights Sound, where the switch sits beside the volume.',
      openLabel: 'Open in Sounds →',
      preview: {
        kind: 'automute',
        legend: 'Sound effects',
        connected: allPlugins.some(plugin => plugin.id === 'calendar' && pluginOn(plugin)) && meetingCalendarConnected(),
        enabled: automute,
        quietMeeting: quiet?.reason === 'meeting',
      },
    },
    {
      id: 'sounds-event-sounds',
      section: 'sounds',
      sectionLabel: 'Sounds',
      title: 'Event sounds',
      snippet: 'Choose the sound each run event plays, or add your own file',
      pill: '',
      pillTone: 'green',
      keywords: ['sound', 'sounds', 'event sounds', 'chime', 'fanfare', 'alert', 'notification', 'ringtone', 'audio', 'wav', 'mp3', 'custom sound', 'clip', 'ready', 'merged', 'plan', 'input', 'waiting', 'question', 'answered', 'your turn', 'flashcard', 'play'],
      controlsText: soundRows.map(r => `${r.label} ${r.chosenLabel} ${r.hint}`).join(' ') + ' Add a sound file',
      icon: SETTINGS_SEARCH_ICON_MAP.sounds,
      href: '#settings/sounds/event-sounds',
      anchor: 'event-sounds',
      tab: 'sounds',
      jumpNote: 'Jumps straight to Sounds and highlights the sounds in Alerts.',
      openLabel: 'Open in Sounds →',
      preview: {
        kind: 'event-sounds',
        legend: 'Alerts',
        rows: soundRows,
        customCount: customSoundCount,
      },
    },

    {
      id: 'sounds-notifications',
      section: 'sounds', sectionLabel: 'Sounds', title: 'Notifications',
      snippet: 'Choose alerts for runs, reviews and vaults, linked computers and signed-in iPhones',
      pill: '', pillTone: 'green', icon: SETTINGS_SEARCH_ICON_MAP.sounds,
      keywords: ['notification', 'pop-up', 'alerts', 'push', 'linked computers', 'machines', 'devices', 'vaults', 'iphone', 'phone', 'hold', 'at your computer', 'away', 'review', 'pull request', 'fix everything', 'address feedback'],
      controlsText: 'Plan is ready Input is needed Question answered Ready to merge Merged Finished without merging Review planned or fixes ready Vault is ready Vault proposal waiting Pop-up Hold phone alerts while you’re at your computer',
      href: '#settings/sounds/notifications', anchor: 'notifications', tab: 'sounds',
      jumpNote: 'Jumps to Alerts in Sounds.', openLabel: 'Open in Sounds →',
      preview: { kind: 'switch-card', legend: 'Alerts', control: 'set-alert-phone', switchLabel: 'Also send these alerts to signed-in iPhones',
        checked: ui.eventAlerts?.phone === true, lit: ui.eventAlerts?.phone === true,
        hint: 'Choose which automation alerts each vault sends in its Automations settings.' },
    },

    // ---- Skills ----
    // Search finds the tab; the skills in it are its own list's to filter.
    {
      id: 'skills-tab',
      section: 'skills',
      sectionLabel: 'Skills',
      title: 'Skills',
      snippet: 'Add, sync, update and remove agent skills across Carbon, Codex, .agents, every Claude login and your projects',
      pill: '',
      pillTone: 'muted',
      keywords: ['skills', 'skill', 'skills manager', 'agent skills', 'SKILL.md', 'remove skill', 'delete skill', 'install skill', 'sync skills', 'update skills', 'fix skills', 'merv', 'skills wizard', 'harness', 'claude skills', 'codex skills', 'orc-skills'],
      controlsText: 'Add a skill Fix my skills Check updates Remove Default global harnesses',
      icon: SETTINGS_SEARCH_ICON_MAP.skills,
      href: '#settings/skills',
      anchor: null,
      tab: 'skills',
      jumpNote: 'Opens the Skills tab.',
      openLabel: 'Open Skills →',
      preview: {
        kind: 'tab-summary',
        legend: 'Skills',
        hint: 'One copy of each skill, linked into every harness. Merv fixes and updates them all in one press; each row has Sync, Update and a bin that removes it at once, with Undo.',
        button: 'Open Skills',
      },
    },

    // ---- Swarm ----
    // Search finds the tab; its profiles and roles are its own to show.
    {
      id: 'orchestrate-tab',
      section: 'orchestrate',
      sectionLabel: 'Swarm',
      title: 'Swarm',
      snippet: 'Choose an Orchestrator, Implementer and optional Reviewer',
      pill: '',
      pillTone: 'muted',
      keywords: ['swarm', 'profiles', 'profile', 'orchestrate', 'orchestration', 'routes', 'route board', 'presets', 'preset', 'multi-agent', 'workers', 'delegate', 'delegation', 'lead', 'implementer', 'implementation', 'helpers', 'research', 'review', 'design', 'images', 'pictures', 'nano banana', 'image generation', 'test', 'effort', 'orc-routes'],
      controlsText: 'New profile Export Import Orchestrator Implementer Reviewer Model overrides Reset Planner Coordinator Worker models Research Design Images Test General Effort',
      icon: SETTINGS_SEARCH_ICON_MAP.orchestrate,
      href: '#settings/orchestrate',
      anchor: null,
      tab: 'orchestrate',
      jumpNote: 'Opens the Swarm tab.',
      openLabel: 'Open Swarm →',
      preview: {
        kind: 'tab-summary',
        legend: 'Swarm',
        hint: 'The Orchestrator plans and reviews. The Implementer writes and tests the code. Add a Reviewer for an independent check.',
        button: 'Open Swarm',
      },
    },

    // ---- Integrations ----
    {
      id: 'integrations-webhooks', section: 'integrations', sectionLabel: 'Integrations', title: 'Webhooks',
      snippet: 'Send run updates to an HTTP endpoint', pill: '', pillTone: 'muted',
      keywords: ['webhook', 'notifications', 'automation', 'hmac', 'completed', 'failed', 'merged', 'attention'],
      controlsText: 'Add webhook', icon: SETTINGS_SEARCH_ICON_MAP.integrations,
      href: '#settings/integrations/webhooks', anchor: 'webhooks', tab: 'integrations',
      jumpNote: 'Highlights Webhooks in Integrations.', openLabel: 'Open in Integrations →',
      preview: { kind: 'tab-summary', legend: 'Webhooks', hint: 'Send run updates as JSON.', button: 'Open Integrations' },
    },
    {
      id: 'integrations-slack',
      section: 'integrations',
      sectionLabel: 'Integrations',
      title: 'Slack',
      snippet: 'Read Slack for review requests in the background, and when Orc last read it',
      pill: '',
      pillTone: 'muted',
      keywords: ['slack', 'integrations', 'integration', 'mcp', 'review requests', 'channel', 'background', 'automatic'],
      controlsText: 'Read Slack for review requests',
      icon: SETTINGS_SEARCH_ICON_MAP.integrations,
      href: '#settings/integrations/slack',
      anchor: 'slack',
      tab: 'integrations',
      jumpNote: 'Jumps straight to Integrations and highlights the Slack card.',
      openLabel: 'Open in Integrations →',
      preview: {
        kind: 'tab-summary',
        legend: 'Slack',
        hint: 'Reads your review channels for pull request links. Off stops the background reads; signing in is in the Slack plugin’s settings.',
        button: 'Open Integrations',
      },
    },
    {
      id: 'integrations-notion',
      section: 'integrations',
      sectionLabel: 'Integrations',
      title: 'Notion',
      snippet: 'Which vault automations read Notion, when they run and when they last ran',
      pill: '',
      pillTone: 'muted',
      keywords: ['notion', 'integrations', 'integration', 'vaults', 'vault', 'automations', 'docs', 'background', 'automatic'],
      controlsText: 'Let vault automations read Notion When Last ran Runs, past day',
      icon: SETTINGS_SEARCH_ICON_MAP.integrations,
      href: '#settings/integrations/notion',
      anchor: 'notion',
      tab: 'integrations',
      jumpNote: 'Jumps straight to Integrations and highlights the Notion card.',
      openLabel: 'Open in Integrations →',
      preview: {
        kind: 'tab-summary',
        legend: 'Notion',
        hint: 'Vault automations read Notion through Claude Code. Off, they run without Notion’s tools.',
        button: 'Open Integrations',
      },
    },

    // ---- Account & devices ----
    {
      id: 'account-usage',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'Usage',
      snippet: 'Track Claude, Codex, and Gemini allowances and toggle sidebar meters',
      pill: showUsage ? 'In sidebar' : 'Hidden',
      pillTone: showUsage ? 'green' : 'muted',
      keywords: ['usage', 'quota', 'limit', 'allowance', 'billing', 'credits', 'sidebar', 'claude', 'codex', 'gemini', 'reset', 'renewal', 'meter'],
      controlsText: `Show usage in sidebar Show 5-hour limits 5h ${usagePlugins.map(plugin => plugin.label).join(' ')} Check everything again usage windows plan renewal day`,
      icon: SETTINGS_SEARCH_ICON_MAP.account,
      href: '#settings/account/usage',
      anchor: 'usage',
      tab: 'account',
      jumpNote: 'Jumps straight to Account & devices and highlights the Sidebar usage card.',
      openLabel: 'Open in Account & devices →',
      preview: {
        kind: 'usage',
        legend: 'Usage',
        showInSidebar: showUsage,
        showFiveHourLimits: ui.showFiveHourLimits !== false,
        plugins: usagePlugins,
      },
    },
    {
      id: 'account-github',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'GitHub',
      snippet: 'GitHub CLI, pull request alerts, and background activity',
      pill: '',
      pillTone: 'accent',
      keywords: ['github', 'gh', 'cli', 'pull requests', 'reviews', 'checks', 'alerts', 'activity', 'calls', 'background', 'poll', 'login'],
      controlsText: 'Keep pull requests and statuses up to date GitHub App instant alerts',
      icon: SETTINGS_SEARCH_ICON_MAP.account,
      href: '#settings/account/github',
      anchor: 'github',
      tab: 'account',
      jumpNote: 'Jumps straight to Account & devices and highlights the GitHub card.',
      openLabel: 'Open in Account & devices →',
      preview: {
        kind: 'status-card',
        legend: 'GitHub',
        status: 'GitHub CLI',
        hint: 'The CLI handles repositories and pull requests.',
        actions: ['GitHub CLI'],
      },
    },
    {
      id: 'account-cloudflare',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'Cloudflare',
      snippet: 'Connect Cloudflare, follow builds and choose which sites deploy after a merge',
      keywords: ['cloudflare', 'workers', 'deploy', 'builds', 'sites', 'oauth', 'sign in'],
      controlsText: 'Connect Cloudflare Disconnect Deploy after merge',
      icon: SETTINGS_SEARCH_ICON_MAP.account,
      href: '#settings/account/cloudflare',
      anchor: 'cloudflare',
      tab: 'account',
      jumpNote: 'Opens the Cloudflare card in Account & devices.',
      openLabel: 'Open in Account & devices →',
      preview: { kind: 'status-card', legend: 'Cloudflare', status: 'Sites and builds',
        hint: 'Follow builds in Chat and choose which sites deploy after a merge.', actions: ['Connect Cloudflare'] },
    },
    {
      id: 'account-figma',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'Figma',
      snippet: 'Compare a linked frame with the build and review open comments before Ship',
      keywords: ['figma', 'design', 'final pass', 'oauth', 'sign in', 'login', 'claude code', 'codex', 'frame', 'comments', 'mockup', 'services', 'integrations'],
      controlsText: 'Connect Figma Connect again Connected Not connected',
      icon: SETTINGS_SEARCH_ICON_MAP.account,
      href: '#settings/account/figma',
      anchor: 'figma',
      tab: 'account',
      jumpNote: 'Opens the Figma card under Services in Account & devices.',
      openLabel: 'Open in Account & devices →',
      preview: { kind: 'status-card', legend: 'Figma', status: 'Claude Code and Codex',
        hint: 'Approve Figma in your browser once for each login you use.', actions: ['Connect Figma'] },
    },
    {
      id: 'account-fast-mode',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'Codex Fast mode',
      snippet: 'Offer Fast mode or use it by default for new Codex runs',
      pill: !offerFast ? 'Off' : ui.defaultFastMode === true ? 'Default' : 'Offered',
      pillTone: offerFast ? 'green' : 'muted',
      keywords: ['fast', 'speed', 'ultrafast', 'quick', 'billing', 'rate', 'composer', 'model', 'codex', 'offer fast mode', 'use fast mode by default'],
      controlsText: 'Offer Fast mode Use Fast mode by default',
      icon: SETTINGS_SEARCH_ICON_MAP.bolt,
      href: '#settings/account/fast-mode',
      anchor: 'fast-mode',
      tab: 'account',
      jumpNote: 'Highlights Fast mode under Codex in Account & devices.',
      openLabel: 'Open in Account & devices →',
      preview: {
        kind: 'switch-card',
        legend: 'Codex',
        lit: offerFast,
        control: 'set-offer-fast',
        switchLabel: 'Offer Fast mode',
        checked: offerFast,
        byDefault: ui.defaultFastMode === true,
        hint: 'Codex replies faster and uses more of your plan.',
      },
    },
    {
      id: 'account-agents',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'Agents',
      snippet: 'Sign in to Claude Code, Codex and Gemini, see what each login has left, or add a second subscription',
      pill: '',
      pillTone: 'accent',
      keywords: ['agents', 'claude', 'claude code', 'codex', 'openai', 'anthropic', 'gemini', 'antigravity', 'agy', 'google', 'login', 'sign in', 'subscription', 'account', 'auth', 'reconnect'],
      controlsText: 'Add a Claude subscription Check everything again Sign in Rename Reconnect Disconnect Sign out How to install agy Claude Code Codex Gemini',
      icon: SETTINGS_SEARCH_ICON_MAP.account,
      href: '#settings/account/agents',
      anchor: 'agents',
      tab: 'account',
      jumpNote: 'Jumps straight to Account & devices and highlights your logins.',
      openLabel: 'Open in Account & devices →',
      preview: {
        kind: 'status-card',
        legend: 'Agents',
        status: 'One card per login',
        hint: 'Each login has one card under its agent: who it is, what it has left and what you can do with it. Your runs use these logins, and you can add a second Claude plan.',
        actions: ['Add a Claude subscription', 'Check everything again'],
      },
    },
    {
      id: 'account-cli-compat',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'Agent CLI compatibility',
      snippet: 'See each agent CLI\'s version and whether it, and its newest release, works with Orc',
      pill: '',
      pillTone: 'muted',
      keywords: ['cli', 'compatibility', 'compat', 'version', 'update', 'breaks', 'claude', 'codex', 'check', 'harness'],
      controlsText: 'Agent CLI compatibility Works with Orc Breaks Orc Update needed Check everything again',
      icon: SETTINGS_SEARCH_ICON_MAP.account,
      href: '#settings/account/cli-compat',
      anchor: 'cli-compat',
      tab: 'account',
      jumpNote: 'Jumps straight to Account & devices and highlights Claude Code, whose heading carries its CLI check.',
      openLabel: 'Open in Account & devices →',
      preview: {
        kind: 'status-card',
        legend: 'Agent CLI compatibility',
        status: settingsSearchReadDomText('[data-login-agent="claude"] [data-login-cli]') || 'Checked every 6 hours',
        hint: 'Each agent\'s heading shows its CLI version and whether it, and its newest release, still works the way Orc drives it.',
        actions: ['Check everything again'],
      },
    },
    {
      id: 'account-secrets',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'Secrets',
      snippet: 'Save API keys and tokens in your local credential store; agents never see values',
      pill: '',
      pillTone: 'muted',
      keywords: ['secrets', 'api key', 'token', 'keychain', 'credential', 'password', 'orc-secret'],
      controlsText: `Secrets Name Value Save to ${secretStoreName()} Delete`,
      icon: SETTINGS_SEARCH_ICON_MAP.account,
      href: '#settings/account/secrets',
      anchor: 'secrets',
      tab: 'account',
      jumpNote: 'Jumps straight to Account & devices and highlights the Secrets card.',
      openLabel: 'Open in Account & devices →',
      preview: {
        kind: 'status-card',
        legend: 'Secrets',
        status: 'Stored in your local credential store',
        hint: 'Agents read saved secrets by name and ask for missing ones in Chat.',
        actions: [`Save to ${secretStoreName()}`],
      },
    },
    {
      id: 'account-connect',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'Orc Connect',
      snippet: 'Pair a phone or computer on the same Wi-Fi, or sign in for access from anywhere',
      pill: '',
      pillTone: 'muted',
      keywords: ['devices', 'connected devices', 'sessions', 'sign out', 'revoke', 'phone', 'browser', 'computer', 'machine', 'pair', 'wifi', 'wi-fi', 'qr', 'iphone', 'android'],
      controlsText: 'Orc Connect Computers and phones Connect this computer Computer code Add computer Remote access Localhost previews Private MCP Phone notifications Public plan links Settings sync Sync the main copy of agent instructions Sync now Share usage details',
      icon: SETTINGS_SEARCH_ICON_MAP.devices,
      href: '#settings/account/connect',
      anchor: 'connect',
      tab: 'account',
      jumpNote: 'Jumps straight to Account & devices and highlights Orc Connect.',
      openLabel: 'Open in Account & devices →',
      preview: {
        kind: 'status-card',
        legend: 'Orc Connect',
        status: 'Account and approved devices',
        hint: 'Use the same Wi-Fi without an account. Access from anywhere is invite only.',
        actions: ['Pair a phone', 'Sign in to Orc Connect'],
      },
    },
    ...configurablePlugins(pluginState).filter(plugin => plugin.settingsTab).map(({ name, description, settingsTab: tab }) => ({
      id: tab.id, section: tab.id, sectionLabel: tab.label, title: name, snippet: description,
      keywords: tab.keywords, icon: tab.icon, href: `#settings/${tab.id}`, tab: tab.id,
      jumpNote: `Opens ${tab.label}.`, openLabel: `Open ${tab.label} →`,
      preview: { kind: 'status-card', legend: tab.label, status: name, hint: description, actions: [] },
    })),
    ...(connectOwner() ? [{
      id: 'connect-admin',
      section: 'connect-admin',
      sectionLabel: CONNECT_ADMIN_TAB.label,
      title: 'Connect Admin',
      snippet: 'People, invitations and access rules for everyone on your Connect service',
      pill: '',
      pillTone: 'muted',
      keywords: ['owner', 'members', 'access requests', 'invite', 'revoke access', 'suspend', 'github organization', 'github account', 'github username', 'allow someone', 'email requests', 'active users'],
      controlsText: 'Overview People Invitations Access rules Approve Decline Withdraw Allowed on GitHub Email requests',
      icon: CONNECT_ADMIN_TAB.icon,
      href: '#settings/connect-admin',
      anchor: null,
      tab: 'connect-admin',
      jumpNote: 'Opens Connect Admin.',
      openLabel: 'Open Connect Admin →',
      preview: {
        kind: 'status-card',
        legend: 'Connect Admin',
        status: 'Affects everyone on this Connect service',
        hint: 'See who is connected, answer requests and choose who can join.',
        actions: ['Open Connect Admin'],
      },
    }] : []),
    {
      id: 'account-linked-laptops',
      section: 'account',
      sectionLabel: 'Account & devices',
      title: 'Linked laptops',
      snippet: 'Link Orcs on your other laptops over Wi-Fi to switch windows between them',
      pill: '',
      pillTone: 'muted',
      keywords: ['run list', 'combined', 'separate', 'alias', 'rename', 'linked laptops', 'laptop', 'mac', 'link', 'pair', 'wifi', 'wi-fi', 'machine', 'computer', 'switch', 'sync', 'headless', 'server', 'address', 'chats', 'control', 'merge', 'permission'],
      controlsText: 'Link with my other computers Let their chats control runs they opened here Find Orcs on this Wi-Fi',
      icon: SETTINGS_SEARCH_ICON_MAP.devices,
      href: '#settings/account/linked-laptops',
      anchor: 'linked-laptops',
      tab: 'account',
      jumpNote: 'Opens Wi-Fi pairing in Orc Connect.',
      openLabel: 'Open in Account & devices →',
      preview: {
        kind: 'status-card',
        legend: 'Linked laptops',
        status: settingsSearchReadDomText('#link-status') || 'Wi-Fi laptop linking',
        hint: 'Link this Orc with the Orcs on your other laptops over the same Wi-Fi.',
        actions: ['Find Orcs on this Wi-Fi'],
      },
    },

    // ---- Instructions ----
    {
      id: 'instructions-main',
      section: 'instructions',
      sectionLabel: 'Instructions',
      title: 'Instructions',
      snippet: 'Keep one main copy (~/.orc/instructions/AGENTS.md) and sync it across accounts',
      pill: '',
      pillTone: 'accent',
      keywords: ['instructions', 'agent instructions', 'main copy', 'agents.md', 'claude.md', 'gemini.md', 'prompt', 'rules', 'sync', 'backups', 'claude', 'codex', 'antigravity'],
      controlsText: 'Main copy ~/.orc/instructions/AGENTS.md Save Revert Accounts Sync Replace edited copies Compare Use as main Kept separate',
      icon: SETTINGS_SEARCH_ICON_MAP.instructions,
      href: '#settings/instructions/main-copy',
      anchor: 'main-copy',
      tab: 'instructions',
      jumpNote: 'Jumps straight to Instructions and highlights the Main copy editor.',
      openLabel: 'Open in Instructions →',
      preview: {
        kind: 'status-card',
        legend: 'Main copy',
        status: '~/.orc/instructions/AGENTS.md',
        hint: 'Edit one main copy of your agent instructions and sync it into each Claude login’s CLAUDE.md, Codex’s AGENTS.md and Antigravity’s GEMINI.md.',
        actions: ['Save', 'Sync'],
      },
    },
    {
      id: 'instructions-accounts',
      section: 'instructions',
      sectionLabel: 'Instructions',
      title: 'Synced accounts',
      snippet: 'Compare, adopt, keep separate, or sync CLAUDE.md, AGENTS.md and GEMINI.md per account',
      pill: '',
      pillTone: 'muted',
      keywords: ['instructions', 'accounts', 'sync', 'claude.md', 'agents.md', 'gemini.md', 'claude', 'codex', 'antigravity', 'compare', 'diff', 'replace edited copies', 'use as main', 'kept separate', 'backup'],
      controlsText: 'Accounts Replace edited copies Sync Replace with main Use as main Compare Kept separate',
      icon: SETTINGS_SEARCH_ICON_MAP.instructions,
      href: '#settings/instructions/accounts',
      anchor: 'accounts',
      tab: 'instructions',
      hiddenWhenEmpty: true,
      jumpNote: 'Jumps straight to Instructions and highlights your synced accounts.',
      openLabel: 'Open in Instructions →',
      preview: {
        kind: 'status-card',
        legend: 'Accounts',
        status: 'CLAUDE.md · AGENTS.md · GEMINI.md',
        hint: 'See which accounts match the main copy, compare edits, adopt an account’s copy, or keep an account separate.',
        actions: ['Replace edited copies', 'Sync'],
      },
    },

    // ---- Plugins ----
    ...(pluginEnabled('pull-requests') ? [{
      id: 'plugin-settings-pr-review',
      section: 'plugins',
      sectionLabel: 'Plugins',
      title: 'Review in Orc',
      snippet: 'The model and effort Review in Orc starts on',
      pill: prReviewModelText,
      pillTone: 'accent',
      keywords: ['pull request reviews', 'pull request', 'pr', 'review', 'reviewer', 'code review', 'default reviewer', 'model', 'effort'],
      controlsText: `Review model ${prReviewModelText} Review effort ${prReviewEffortLabel}`,
      icon: SETTINGS_SEARCH_ICON_MAP.general,
      href: '#settings/plugin/pull-requests/pr-review',
      anchor: 'pr-review',
      tab: 'plugins',
      jumpNote: 'Opens the Pull requests plugin’s settings.',
      openLabel: 'Open Pull requests →',
      preview: {
        kind: 'default-model',
        legend: 'Review in Orc',
        label: 'Review model',
        model: prReviewModelText,
        efforts: [[prReview.effort, prReviewEffortLabel]],
        effort: prReview.effort,
        hint: 'What Review in Orc starts on.',
      },
    }] : []),
    ...(qaBrowserEnabled() ? [{
      id: 'plugin-settings-qa-window',
      section: 'plugins',
      sectionLabel: 'Plugins',
      title: 'Chat with Greg',
      snippet: 'The model and effort Greg answers on in the QA browser',
      pill: qaChatEffortLabel,
      pillTone: 'accent',
      keywords: ['qa window', 'qa', 'greg', 'chat model', 'chat', 'model', 'effort', 'claude', 'sonnet', 'test', 'pull request'],
      controlsText: `Chat model ${qaChatModelText} ${QA_CHAT_EFFORTS.map(([, label]) => label).join(' ')}`,
      icon: SETTINGS_SEARCH_ICON_MAP.general,
      href: '#settings/plugin/qa-browser/qa-window',
      anchor: 'qa-window',
      tab: 'plugins',
      jumpNote: 'Opens the QA browser plugin’s settings.',
      openLabel: 'Open QA browser →',
      preview: {
        kind: 'default-model',
        legend: 'Chat with Greg',
        label: 'Chat model',
        model: qaChatModelText,
        efforts: QA_CHAT_EFFORTS,
        effort: qaChatEffort,
        hint: 'You can pick another for one session from the chat itself.',
      },
    }, {
      id: 'plugin-settings-auto-qa',
      section: 'plugins',
      sectionLabel: 'Plugins',
      title: 'Auto-QA',
      snippet: 'What the QA browser records in the background, and how it is attached to a pull request',
      pill: '',
      pillTone: 'muted',
      keywords: ['auto-qa', 'qa director', 'walkthrough', 'recording', 'record', 'break-it', 'qa', 'captions', 'gif', 'mp4', 'pull request'],
      controlsText: 'Record pull request reviews in the background Record my runs at Ship in the background Run Break-It after full walkthroughs Show the pointer and captions in recordings Recording size Desktop Phone PR attachment GIF MP4',
      icon: SETTINGS_SEARCH_ICON_MAP.general,
      href: '#settings/plugin/qa-browser/auto-qa',
      anchor: 'auto-qa',
      tab: 'plugins',
      jumpNote: 'Opens the QA browser plugin’s settings.',
      openLabel: 'Open QA browser →',
      preview: {
        kind: 'tab-summary',
        legend: 'Auto-QA',
        hint: 'Records walkthroughs of pull requests and your own runs in the background.',
        button: 'Open Auto-QA',
      },
    }] : []),
    {
      id: 'plugins-hub',
      section: 'plugins',
      sectionLabel: 'Plugins',
      title: 'Plugin hub',
      snippet: 'Turn Orc’s tools on or off, here or on all your computers',
      pill: toolPlugins.length ? `${toolPlugins.filter(p => p.installed && p.enabled).length} on` : '',
      pillTone: 'green',
      keywords: ['plugins', 'plugin hub', 'extensions', 'addons', 'packages', 'install', 'tools', 'enable', 'disable', 'this machine', 'everywhere', 'settings sync'],
      controlsText: 'Same plugins on all my computers All computers Only this computer Set on each computer Search plugins Refresh plugins Install from zip Install from Git drag a plugin zip',
      icon: SETTINGS_SEARCH_ICON_MAP.plugins,
      href: '#settings/plugins/plugin-hub',
      anchor: 'plugin-hub',
      tab: 'plugins',
      jumpNote: 'Jumps straight to Plugins and highlights the Plugin hub.',
      openLabel: 'Open in Plugins →',
      preview: {
        kind: 'plugins-hub',
        legend: 'Plugin hub',
        plugins: toolPlugins.slice(0, 4).map(p => ({
          name: p.name,
          on: Boolean(p.installed && p.enabled),
          configurable: canOpenPluginSettings(p, pluginState),
        })),
        total: toolPlugins.length,
      },
    },
  ];

  // ---- Individual Keyboard Shortcuts (searchable directly, hidden in empty state) ----
  for (const preview of shortcutGroups) {
    for (const { id, label, note, keys, custom } of preview.rows) {
      items.push({
        id: `shortcut-${id}`,
        section: 'general',
        sectionLabel: 'General',
        title: label,
        snippet: note || `${preview.group} shortcut`,
        pill: keys.join(' or ') || 'None',
        pillTone: custom ? 'accent' : 'muted',
        keywords: ['shortcut', 'shortcuts', 'keybind', 'keybinding', 'hotkey', 'keyboard', preview.group, id.replace(/-/g, ' '), ...keys],
        controlsText: `${label} ${keys.join(' ') || 'unbound'}`,
        icon: SETTINGS_SEARCH_ICON_MAP.keyboard,
        href: `#settings/general/shortcut-${encodeURIComponent(id)}`,
        anchor: `shortcut-${id}`,
        tab: 'general',
        hiddenWhenEmpty: true,
        jumpNote: `Jumps straight to General → Keyboard shortcuts and highlights “${label}”.`,
        openLabel: 'Open shortcut →',
        preview: { ...preview, highlightId: id },
      });
    }
  }

  // ---- Individual Projects ----
  for (const project of projects) {
    const key = project.key || project.path;
    const name = projectName(project);
    const entry = mergedRepoEntry(repos, project.configKey || key);
    const shipOverride = projectShipSummary(entry, shipDefault);
    const worktree = entry.worktree === false ? 'Off' : entry.worktree === true ? 'On' : 'Default (on)';
    const attribution = entry.attribution !== false;
    const runsAtOnce = projectRunsAtOnce(entry);
    const genRules = projectGeneratedFiles(entry);
    const runCount = Number(project.runCount) || 0;
    items.push({
      id: `project-${key}`,
      section: 'projects',
      sectionLabel: 'Projects',
      title: name,
      snippet: `${project.path} · ${shipOverride || `Default (${shipDefaultLabel})`}`,
      pill: runCount ? `${runCount} run${runCount === 1 ? '' : 's'}` : '',
      pillTone: 'muted',
      keywords: [name, project.path, 'project', 'repo', 'worktree', 'generated files', 'deploy after merge', 'deploy command', 'attribution', 'pr body', 'delete project', 'run queue', 'ship action'],
      controlsText: `${name} ${project.path} ${shipOverride} Delivery Worktree Agent files Run queue Generated files Deploy after merge Live deployment Live URL GitHub environment Delete project`,
      icon: SETTINGS_SEARCH_ICON_MAP.projects,
      href: `#settings/project/${encodeURIComponent(key)}`,
      anchor: null,
      tab: null,
      hiddenWhenEmpty: projects.length > 4,
      jumpNote: `Opens the dedicated settings page for ${name}.`,
      openLabel: 'Open project →',
      preview: {
        kind: 'project-detail',
        legend: name,
        path: project.path,
        runCount,
        shipAction: shipOverride || `Default (${shipDefaultLabel})`,
        worktree,
        attribution,
        runsAtOnce: runsAtOnce ? `${runsAtOnce} at a time` : 'No limit',
        generatedCount: genRules.length,
      },
    });
  }

  // ---- Individual Plugins (tools) ----
  for (const plugin of toolPlugins) {
    const isOn = Boolean(plugin.installed && plugin.enabled);
    const configurable = canOpenPluginSettings(plugin, pluginState);
    const href = configurable
      ? `#settings/plugin/${encodeURIComponent(plugin.id)}`
      : `#settings/plugins/plugin-${encodeURIComponent(plugin.id)}`;
    const icon = plugin.id === 'calendar' ? SETTINGS_SEARCH_ICON_MAP.calendar : SETTINGS_SEARCH_ICON_MAP.plugins;

    items.push({
      id: `plugin-${plugin.id}`,
      section: 'plugins',
      sectionLabel: 'Plugins',
      title: plugin.name,
      snippet: plugin.description || (isOn ? 'Enabled plugin' : 'Available plugin'),
      pill: plugin.required ? 'Built in' : isOn ? 'Enabled' : 'Off',
      pillTone: isOn ? 'green' : 'muted',
      keywords: ['plugin', 'plugins', plugin.id, plugin.id.replace(/-/g, ' '), plugin.name, ...(plugin.keywords || [])],
      controlsText: `${plugin.name} ${plugin.description || ''}`,
      icon,
      href,
      anchor: configurable ? null : `plugin-${plugin.id}`,
      tab: configurable ? null : 'plugins',
      hiddenWhenEmpty: true,
      jumpNote: configurable
        ? `Opens the dedicated settings page for ${plugin.name}.`
        : `Jumps to Plugins and highlights ${plugin.name}.`,
      openLabel: configurable ? `Open ${plugin.name} →` : 'Open in Plugins →',
      preview: {
        kind: 'plugin-detail',
        legend: 'Plugin',
        name: plugin.name,
        description: plugin.description || '',
        enabled: isOn,
        configurable,
        version: plugin.version || '',
        iconUrl: plugin.icon && plugin.base && isOn ? plugin.base + plugin.icon : '',
      },
    });
  }

  // ---- Individual Themes ----
  for (const plugin of themePlugins) {
    const theme = plugin.contributes.theme;
    const name = themeName(plugin);
    const description = themeDescription(plugin);
    const icon = plugin.icon || theme.icon;
    const inUse = theme.id === activeThemeId;
    const installed = Boolean(plugin.installed && plugin.enabled);
    const showable = installed || plugin.bundled;
    // A theme switched off is not on the Themes page, so it opens the list that
    // switches it on.
    const listed = themeListed(plugin);
    const pill = inUse ? 'In use' : installed ? 'Installed' : listed ? 'Available' : 'Off';
    const hasSound = Boolean(theme.sound || plugin.bundled);
    const snippet = hasSound
      ? `Theme colours, scene and custom sound pack${description ? ` — ${description}` : ''}`
      : (description || 'Visual theme for Orc');
    items.push({
      id: `theme-${theme.id}`,
      section: 'appearance',
      sectionLabel: 'Appearance',
      title: name,
      snippet,
      pill,
      pillTone: inUse ? 'green' : installed ? 'accent' : 'muted',
      keywords: ['theme', 'themes', 'visuals', 'appearance', 'skin', 'look', 'colours', 'colors', 'scene', 'sound', 'sound pack', theme.id, name],
      controlsText: `${name} ${description}`,
      icon: SETTINGS_SEARCH_ICON_MAP.appearance,
      ...(listed ? {
        href: `#themes/${encodeURIComponent(theme.id)}`,
        jumpNote: `Opens the Themes page on ${name}.`,
        openLabel: 'Open Themes →',
      } : {
        href: '#settings/appearance/themes',
        anchor: 'themes',
        jumpNote: `${name} is off. Opens the list that switches it on.`,
        openLabel: 'Open in Appearance →',
      }),
      tab: 'appearance',
      hiddenWhenEmpty: true,
      preview: {
        kind: 'theme-card',
        legend: name,
        themeId: theme.id,
        name,
        description: description || 'Theme colours, scene and custom sound pack.',
        inUse,
        installed,
        pill,
        iconUrl: icon && plugin.base && showable ? plugin.base + icon : '',
        picture: showable && themePictures(plugin, document.documentElement.dataset.theme)[0],
      },
    });
  }

  return items;
}

// ---------- Live Visual Preview Renderer ----------

function settingsSearchRowMatchesQuery(text, query) {
  if (!query) return false;
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.some(token => settingsFuzzyMatch(text, token));
}

function card(legend, body, { lampTone = 'signal' } = {}) {
  return `
    <div class="ss-mini-card">
      <div class="ss-mini-legend"><span class="ss-mini-lamp ss-mini-lamp-${lampTone}"></span>${esc(legend)}</div>
      ${body}
    </div>`;
}
export { card as searchPreviewCardHtml };

export function renderSettingPreviewHtml(item, query = '', toggle) {
  const p = item?.preview;
  if (!p) return '';

  // Settings search shows a miniature. The command palette supplies live controls.
  const previewSwitch = toggle || ((id, label, checked) => `
    <div class="ss-fake-switch${checked ? ' on' : ''}">
      <span>${esc(label)}</span>
      <span class="ss-switch-track"><span class="ss-switch-thumb"></span></span>
    </div>`);
  const segments = (options, value) => `<div class="ss-fake-segmented">${options.map(opt =>
    `<span class="ss-fake-seg${opt.value === value ? ' active' : ''}">${esc(opt.label)}</span>`).join('')}</div>`;

  if (p.kind === 'event-sounds') {
    const spotlightId = p.rows.find(r => query && settingsSearchRowMatchesQuery(`${r.label} ${r.chosenLabel} ${r.hint} ${r.also || ''}`, query))?.id
      || p.rows.find(r => r.active)?.id
      || p.rows[0]?.id;
    const rowsHtml = p.rows.map(r => `
      <div class="ss-sound-row${r.id === spotlightId ? ' spotlight' : ''}">
        <div class="ss-sound-label">${esc(r.label)}</div>
        <div class="ss-sound-ctrl">
          <span class="ss-fake-select${r.active ? ' set' : ''}"><span>${esc(r.chosenLabel)}</span><span aria-hidden="true">▾</span></span>
          <span class="ss-fake-btn${r.active ? '' : ' dim'}">Play</span>
        </div>
        <div class="ss-sound-sub">${esc(r.hint.replace(/\.$/, ''))}</div>
      </div>`).join('');
    return card(p.legend, `
      <p class="ss-mini-hint">What Orc does when a run reaches each point. Choosing a sound plays it.</p>
      <div class="ss-sound-grid">${rowsHtml}</div>
      <div class="ss-mini-custom">
        <span>${p.customCount ? `${p.customCount} custom clip${p.customCount === 1 ? '' : 's'} in ~/.orc/sounds` : 'Custom clips in ~/.orc/sounds'}</span>
        <span class="ss-fake-btn">Add a sound file…</span>
      </div>`);
  }

  if (p.kind === 'sound-effects') {
    const level = Math.max(0, Math.min(100, Number(p.volume) || 0));
    return card(p.legend, `
      ${previewSwitch('set-sounds', 'Sound effects', p.enabled)}
      <div class="ss-fake-volume">
        <span class="ss-fake-volume-label">Volume</span>
        <span class="ss-fake-fader" style="--ss-level: ${(level / 100).toFixed(2)}"></span>
        <span class="ss-fake-volume-val">${level}%</span>
      </div>
      <p class="ss-mini-hint">${p.quietMeeting
        ? 'Muted while a meeting is on (Automute during meetings).'
        : 'Master toggle and browser volume for chimes and events.'}</p>`, { lampTone: p.enabled ? 'on' : 'idle' });
  }

  if (p.kind === 'automute') {
    const unavailable = toggle && !p.connected;
    return card(p.legend, `
      ${previewSwitch('set-automute', 'Automute during meetings', p.enabled && !unavailable, unavailable)}
      <p class="ss-mini-hint">${unavailable ? 'Connect a calendar so Orc knows when you’re in a meeting.' : p.quietMeeting
        ? 'Muted now: a meeting is on. Point at the orc in the top left to unmute.'
        : 'No sound while a meeting on your calendar is on.'}</p>`, { lampTone: p.enabled && !unavailable ? 'on' : 'idle' });
  }

  if (p.kind === 'motion') {
    const held = toggle && reducedMotion();
    return card(p.legend, `
      ${previewSwitch('set-animations-off', 'Reduce animations', p.reduceMotion)}
      ${previewSwitch('set-send-offs', 'Send-offs', p.sendOffs && !held, held)}
      <p class="ss-mini-hint">${held ? 'Send-offs stay off while motion is reduced.' : 'Saved in this browser only. Controls animations and silent send-offs.'}</p>`, { lampTone: p.sendOffs && !held ? 'on' : 'idle' });
  }

  if (p.kind === 'tab-summary') {
    return card(p.legend, `
      <p class="ss-mini-hint">${esc(p.hint)}</p>
      <div class="ss-mini-custom"><span></span><span class="ss-fake-btn">${esc(p.button)}</span></div>`, { lampTone: 'on' });
  }

  if (p.kind === 'switch-card') {
    return card(p.legend, `
      ${previewSwitch(p.control, p.switchLabel, p.checked)}
      <p class="ss-mini-hint">${esc(p.hint)}</p>
      ${toggle && p.control === 'set-offer-fast' ? toggle('set-default-fast', 'Use Fast mode by default', p.byDefault, !p.checked) : ''}`, { lampTone: p.lit ? 'on' : 'idle' });
  }

  if (p.kind === 'segmented-card') {
    return card(p.legend, `
      <div class="ss-mini-field-label">${esc(p.fieldLabel)}</div>
      ${segments(p.options, p.value)}
      <p class="ss-mini-hint">${esc(p.hint)}</p>`);
  }

  if (p.kind === 'permissions') {
    return card(p.legend, `
      <div class="ss-mini-field-label">Default</div>
      ${segments(PERMISSION_OPTIONS, p.value)}
      ${previewSwitch('set-offer-permissions', 'Permissions switch in the composer', p.offerSwitch)}
      <p class="ss-mini-hint">${esc(p.hint)}</p>`);
  }

  if (p.kind === 'performance') {
    return card(p.legend, `
      <div class="ss-mini-field-label">${esc(RUN_MODE_LABEL)}</div>
      ${segments(POWER_MODES, p.runMode)}
      <p class="ss-mini-hint">Controls how many runs work at once.</p>`);
  }

  if (p.kind === 'storage') {
    return card(p.legend, `
      <div class="ss-mini-field-label">Settled runs’ big files</div>
      <span class="ss-fake-select set"><span>${esc(p.archiveLabel)}</span><span aria-hidden="true">▾</span></span>
      <p class="ss-mini-hint">Controls when large run files move to the Bin.</p>`);
  }

  if (p.kind === 'branch') {
    return card(p.legend, `
      <div class="ss-mini-field-label">Branch prefix</div>
      <div class="ss-fake-input">${esc(p.prefix)}</div>
      <p class="ss-mini-hint">Example: <code>${esc(branchExample(p.prefix))}</code></p>`);
  }

  if (p.kind === 'default-model') {
    return card(p.legend, `
      <div class="ss-mini-field-label">${esc(p.label)}</div>
      <span class="ss-fake-select set"><span>${esc(p.model)}</span><span aria-hidden="true">▾</span></span>
      <div class="ss-fake-segmented">${p.efforts.map(([value, label]) =>
        `<span class="ss-fake-seg${value === p.effort ? ' active' : ''}">${label}</span>`).join('')}
      </div>
      <p class="ss-mini-hint">${esc(p.hint)}</p>`);
  }

  if (p.kind === 'shortcuts') {
    const rowsHtml = p.rows.map(row => `
      <div class="ss-shortcut-row${row.id === p.highlightId ? ' spotlight' : ''}">
        <span class="ss-shortcut-label">${esc(row.label)}</span>
        <span class="ss-shortcut-keys">${row.keys.length
          ? row.keys.map(k => `<kbd>${esc(k)}</kbd>`).join('<span class="ss-shortcut-or">or</span>')
          : '<span class="ss-shortcut-or">None</span>'}</span>
      </div>`).join('');
    return card(p.legend, `
      <div class="settings-subblock-title">${esc(p.group)}</div>
      <div class="ss-shortcut-list">${rowsHtml}</div>
      <div class="ss-mini-custom">
        <span>Select a shortcut to change its keys.</span>
        <span class="ss-fake-btn">Reset all</span>
      </div>`);
  }

  if (p.kind === 'ship-action') {
    const overrideNote = p.overrides.length
      ? `${p.overrides.length} project${p.overrides.length === 1 ? ' has its' : 's have their'} own.`
      : 'Every project uses this, new ones too.';
    return card(p.legend, `
      <div class="ss-mini-field-label">Ship action</div>
      <span class="ss-fake-select set"><span>${esc(p.defaultLabel)}</span><span aria-hidden="true">▾</span></span>
      <p class="ss-mini-hint">${esc(overrideNote)}</p>
      <div class="ss-mini-field-label">Push to a PR</div>
      <div class="ss-fake-segmented">${prPushActions().map(action =>
        `<span class="ss-fake-seg${action.value === p.prPush ? ' active' : ''}">${esc(action.label)}</span>`).join('')}
      </div>
      <div class="ss-mini-field-label">Branch prefix</div>
      <div class="ss-fake-input">${esc(p.branchPrefix)}</div>`);
  }

  if (p.kind === 'projects-list') {
    const rowsHtml = p.projects.length
      ? p.projects.map(proj => `
          <div class="ss-kv-row">
            <span class="ss-kv-name">${esc(proj.name)}</span>
            <span class="ss-kv-val">${proj.runCount ? `${proj.runCount} run${proj.runCount === 1 ? '' : 's'}` : 'No runs yet'}</span>
          </div>`).join('')
      : '<p class="ss-mini-hint">No projects configured yet. Add a repository path in Projects.</p>';
    return card(p.legend, `
      <div class="ss-kv-list">${rowsHtml}</div>
      <div class="ss-mini-custom">
        <span>${p.total} project${p.total === 1 ? '' : 's'} registered</span>
        <span class="ss-fake-btn">Add repo</span>
      </div>`);
  }

  if (p.kind === 'project-detail') {
    return card(p.legend, `
      <div class="ss-mini-path">${esc(p.path)}</div>
      <div class="ss-kv-list">
        <div class="ss-kv-row"><span class="ss-kv-name">Ship action</span><span class="ss-kv-val set">${esc(p.shipAction)}</span></div>
        <div class="ss-kv-row"><span class="ss-kv-name">Managed worktree</span><span class="ss-kv-val">${esc(p.worktree)}</span></div>
        <div class="ss-kv-row"><span class="ss-kv-name">Agent attributions</span><span class="ss-kv-val">${p.attribution ? 'On' : 'Off'}</span></div>
        <div class="ss-kv-row"><span class="ss-kv-name">Run queue</span><span class="ss-kv-val">${esc(p.runsAtOnce)}</span></div>
      </div>`);
  }

  if (p.kind === 'plugins-hub') {
    const rowsHtml = p.plugins.length
      ? p.plugins.map(pl => `
          <div class="ss-kv-row">
            <span class="ss-kv-name">${esc(pl.name)}</span>
            <span class="ss-pill ${pl.on ? 'ss-pill-green' : 'ss-pill-muted'}">${pl.on ? 'On' : 'Off'}</span>
          </div>`).join('')
      : '<p class="ss-mini-hint">Manage installed and bundled plugins.</p>';
    return card(p.legend, `
      <p class="ss-mini-hint">One switch each, and one for all your computers</p>
      <div class="ss-kv-list">${rowsHtml}</div>
      <div class="ss-mini-custom">
        <span>${p.total} plugin${p.total === 1 ? '' : 's'} available</span>
        <span class="ss-fake-btn">Refresh plugins</span>
      </div>`);
  }

  if (p.kind === 'plugin-detail') {
    return card(p.legend, `
      <div class="ss-entity-head">
        ${p.iconUrl ? `<img class="ss-entity-icon" src="${esc(p.iconUrl)}" alt="" width="34" height="34">` : ''}
        <div class="ss-entity-meta">
          <div class="ss-entity-title">${esc(p.name)}</div>
          <div class="ss-entity-badges">
            <span class="ss-pill ${p.enabled ? 'ss-pill-green' : 'ss-pill-muted'}">${p.enabled ? 'Enabled' : 'Off'}</span>
            ${p.version ? `<span class="ss-entity-ver">v${esc(p.version)}</span>` : ''}
          </div>
        </div>
      </div>
      <p class="ss-mini-hint">${esc(p.description)}</p>
      <div class="ss-mini-custom">
        <span>${p.configurable ? 'Has dedicated plugin settings' : 'Turn it on or off in Plugin hub'}</span>
        <span class="ss-fake-btn">${p.configurable ? 'Configure' : 'Plugin hub'}</span>
      </div>`, { lampTone: p.enabled ? 'on' : 'idle' });
  }

  if (p.kind === 'appearance') {
    return card(p.legend, `
      <div class="ss-mini-field-label">Colour scheme</div>
      <div class="ss-fake-segmented">
        <span class="ss-fake-seg${p.mode === 'system' ? ' active' : ''}">System</span>
        <span class="ss-fake-seg${p.mode === 'light' ? ' active' : ''}">Light</span>
        <span class="ss-fake-seg${p.mode === 'dark' ? ' active' : ''}">Dark</span>
      </div>
      <p class="ss-mini-hint">Click the sun/moon icon in the Settings header to cycle between System, Light, and Dark.</p>`);
  }

  if (p.kind === 'themes-gallery') {
    const chips = p.themes.map(t => `
      <div class="ss-theme-tile${t.inUse ? ' spotlight' : ''}">
        <span class="ss-theme-tile-name">${esc(t.name)}</span>
        <span class="ss-pill ${t.inUse ? 'ss-pill-green' : 'ss-pill-muted'}">${t.inUse ? 'In use' : t.installed ? 'Installed' : 'Available'}</span>
      </div>`).join('');
    return card(p.legend, `
      <p class="ss-mini-hint">Active theme: <strong>${esc(p.activeName)}</strong></p>
      <div class="ss-theme-tiles">${chips}</div>`);
  }

  if (p.kind === 'theme-card') {
    return card(p.legend, `
      ${p.picture ? `<img class="ss-theme-picture" src="${esc(p.picture)}" alt="">` : ''}
      <div class="ss-entity-head">
        ${p.iconUrl ? `<img class="ss-entity-icon" src="${esc(p.iconUrl)}" alt="" width="34" height="34">` : ''}
        <div class="ss-entity-meta">
          <div class="ss-entity-title">${esc(p.name)}</div>
          <div class="ss-entity-badges">
            <span class="ss-pill ${p.inUse ? 'ss-pill-green' : p.installed ? 'ss-pill-accent' : 'ss-pill-muted'}">${esc(p.pill)}</span>
          </div>
        </div>
      </div>
      <p class="ss-mini-hint">${esc(p.description)}</p>
      <div class="ss-mini-custom">
        <span>Theme colours, scene &amp; sound pack</span>
        <span class="ss-fake-btn">${p.inUse ? 'Active' : `Use ${esc(p.name)}`}</span>
      </div>`, { lampTone: p.inUse ? 'on' : 'signal' });
  }

  if (p.kind === 'usage') {
    return card(p.legend, `
      ${previewSwitch('set-show-usage', 'Show usage in sidebar', p.showInSidebar)}
      ${previewSwitch('set-five-hour-limits', 'Show 5-hour limits', p.showFiveHourLimits, !p.showInSidebar)}
      ${p.plugins.map(plugin => previewSwitch(`set-show-usage-${plugin.provider}`, plugin.label, plugin.shown, !p.showInSidebar)).join('')}
      <p class="ss-mini-hint">Each login's card shows what it has left: weekly and 5-hour allowances across Claude, Codex, and Gemini.</p>`, { lampTone: p.showInSidebar ? 'on' : 'idle' });
  }

  return card(p.legend, `
    <div class="ss-status-row"><span class="ss-mini-lamp ss-mini-lamp-signal"></span><span>${esc(p.status)}</span></div>
    <p class="ss-mini-hint">${esc(p.hint)}</p>
    ${Array.isArray(p.actions) && p.actions.length
      ? `<div class="ss-mini-actions">${p.actions.map(a => `<span class="ss-fake-btn">${esc(a)}</span>`).join('')}</div>`
      : ''}`);
}

// ---------- Modal Controller ----------

const settingsSearchDialog = $('settings-search');
const settingsSearchInput = $('settings-search-input');
const settingsSearchCount = $('settings-search-count');
const settingsSearchClear = $('settings-search-clear');
const settingsSearchResults = $('settings-search-results');
const settingsSearchPreview = $('settings-search-preview');

// The command palette can load this shared code before the dialog's own
// import settles. Until then, leave its loading message and live query alone.
let settingsSearchItems;
let settingsSearchResult = { query: '', groups: [], flatHits: [], totalMatches: 0, totalIndexed: 0 };
let settingsSearchActiveIndex = 0;
let settingsSearchPointerPos = null;

// Both searches leave the page behind the results. The palette's theme
// pickers are the exception: the page itself is the preview there.
for (const dialog of [settingsSearchDialog, $('cmdk')]) {
  if (!dialog?.shadowRoot) continue;
  const style = document.createElement('style');
  style.textContent = `
    :host(:not([theme-preview])) dialog::backdrop {
      background: rgba(11, 13, 15, 0.66);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
    }
    :host([theme-preview]) dialog::backdrop { background: transparent; }
    dialog {
      box-shadow: var(--float-shadow), 0 0 0 1px color-mix(in srgb, var(--green) 16%, transparent);
    }
  `;
  dialog.shadowRoot.append(style);
}

export function searchHitIconHtml(icon, picture) {
  return `<span class="settings-search-hit-icon" aria-hidden="true">
    ${picture || `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>`}
  </span>`;
}

export function searchPreviewFooterHtml(description, action) {
  return `<div class="settings-search-preview-foot">
    <span class="settings-search-preview-desc">${esc(description)}</span>
    ${action}
  </div>`;
}

export function searchPreviewHtml({ path, canvas, description, action, interactive = false }) {
  return `
    <div class="settings-search-preview-head">
      <div class="settings-search-preview-path">
        ${path.slice(0, -1).map(part => `<span>${esc(part)}</span><span aria-hidden="true">›</span>`).join('')}
        <strong>${esc(path.at(-1))}</strong>
      </div>
      <span class="settings-search-preview-tag">Live preview</span>
    </div>
    <div class="settings-search-preview-canvas"${interactive ? '' : ' aria-hidden="true"'}>${canvas}</div>
    ${searchPreviewFooterHtml(description, action)}`;
}

function settingsSearchRenderPreview() {
  if (!settingsSearchPreview) return;
  settingsSearchPreview.scrollTop = 0;
  const hit = settingsSearchResult.flatHits[settingsSearchActiveIndex];
  if (!hit) {
    settingsSearchPreview.innerHTML = `
      <div class="settings-search-preview-empty">
        <p>Type a setting name, control, shortcut, project, plugin, or theme to preview it here.</p>
      </div>`;
    return;
  }
  const { item } = hit;
  settingsSearchPreview.innerHTML = searchPreviewHtml({
    path: ['Settings', item.sectionLabel, item.title],
    canvas: renderSettingPreviewHtml(item, settingsSearchResult.query),
    description: item.jumpNote,
    action: `<a class="settings-search-open-link" href="${esc(item.href)}" data-settings-search-open="${esc(item.id)}">${esc(item.openLabel)}</a>`,
  });
}

function settingsSearchSyncActive({ scroll = false } = {}) {
  if (!settingsSearchResults) return;
  const nodes = [...settingsSearchResults.querySelectorAll('.settings-search-hit')];
  let activeEl = null;
  nodes.forEach((node, idx) => {
    const active = idx === settingsSearchActiveIndex;
    node.classList.toggle('active', active);
    node.setAttribute('aria-selected', String(active));
    if (active) activeEl = node;
  });
  if (settingsSearchInput) {
    if (activeEl?.id) settingsSearchInput.setAttribute('aria-activedescendant', activeEl.id);
    else settingsSearchInput.removeAttribute('aria-activedescendant');
  }
  if (scroll && activeEl) activeEl.scrollIntoView({ block: 'nearest' });
  settingsSearchRenderPreview();
}

function settingsSearchRenderResults() {
  if (!settingsSearchResults || !settingsSearchCount || !settingsSearchClear) return;
  const { query, groups, flatHits, totalMatches, totalIndexed } = settingsSearchResult;
  settingsSearchClear.hidden = !query;
  settingsSearchCount.textContent = query
    ? (totalMatches === 1 ? '1 match' : `${totalMatches} matches`)
    : `${totalIndexed} settings`;

  if (!flatHits.length) {
    settingsSearchActiveIndex = -1;
    settingsSearchResults.innerHTML = `
      <div class="settings-search-empty">
        <p>No settings match “${esc(query)}”.</p>
        <div class="settings-search-suggestions">
          ${SETTINGS_SEARCH_SUGGESTIONS.map(term =>
            `<button type="button" class="settings-search-suggestion" data-settings-search-suggest="${esc(term)}">${esc(term)}</button>`).join('')}
        </div>
      </div>`;
    settingsSearchSyncActive();
    return;
  }

  let flatIdx = 0;
  settingsSearchResults.innerHTML = groups.map(group => `
    <div class="settings-search-group" role="group" aria-label="${esc(group.label)}">
      <div class="settings-search-group-label">${esc(group.label)}</div>
      ${group.hits.map(hit => {
        const idx = flatIdx++;
        const { item } = hit;
        const active = idx === settingsSearchActiveIndex;
        const pillHtml = item.pill
          ? `<span class="settings-search-pill settings-search-pill-${esc(item.pillTone || 'muted')}">${esc(item.pill)}</span>`
          : '';
        return `<a class="settings-search-hit${active ? ' active' : ''}" id="settings-search-opt-${idx}" role="option" aria-selected="${active}" tabindex="-1" href="${esc(item.href)}" data-hit-index="${idx}">
          ${searchHitIconHtml(item.icon)}
          <span class="settings-search-hit-main">
            <span class="settings-search-hit-title"><span>${settingsHighlightHtml(item.title, hit.titleRanges)}</span>${pillHtml}</span>
            <span class="settings-search-hit-snippet">${settingsHighlightHtml(item.snippet, hit.snippetRanges)}</span>
          </span>
          <span class="settings-search-hit-enter" aria-hidden="true">↵</span>
        </a>`;
      }).join('')}
    </div>`).join('');
  settingsSearchSyncActive();
}

function settingsSearchUpdateQuery(value, { refresh = false } = {}) {
  // Typing starts at the top. A plugin refresh can reorder the results
  // between ArrowDown and Enter, so keep the same setting in the same spot.
  const active = refresh && settingsSearchResult.flatHits[settingsSearchActiveIndex];
  const activeTop = () => settingsSearchResults.querySelector('.settings-search-hit.active').getBoundingClientRect().top;
  const top = active && activeTop();
  const previewTop = active && settingsSearchPreview?.scrollTop;
  settingsSearchResult = searchSettingsIndex(settingsSearchItems, value);
  const index = active ? settingsSearchResult.flatHits.findIndex(hit => hit.item.id === active.item.id) : -1;
  settingsSearchActiveIndex = Math.max(0, index);
  settingsSearchRenderResults();
  if (index < 0) settingsSearchResults.scrollTop = 0;
  else {
    settingsSearchResults.scrollTop += activeTop() - top;
    if (settingsSearchPreview) settingsSearchPreview.scrollTop = previewTop;
  }
}

function settingsSearchJumpTo(item) {
  if (!item) return;
  settingsSearchDialog.open = false;
  openSettingItem(item);
}

// Opens a setting from the index and highlights it, from this search or from
// the command palette.
export function openSettingItem(item) {
  if (item.anchor) requestSettingsSpotlight(item.anchor);
  const currentHash = location.hash || '#settings';
  if (currentHash === item.href) {
    revealSettingsAnchor();
  } else {
    location.hash = item.href;
  }
  announce(`Opened ${item.title}`);
}

export function showSettingsResults(entered = false) {
  settingsSearchItems = buildSettingsIndex();
  settingsSearchPointerPos = null;
  settingsSearchUpdateQuery(settingsSearchInput.value);
  if (entered) settingsSearchJumpTo(settingsSearchResult.flatHits[settingsSearchActiveIndex]?.item);
}

settingsSearchInput?.addEventListener('input', () => {
  if (settingsSearchItems) settingsSearchUpdateQuery(settingsSearchInput.value);
});

settingsSearchInput?.addEventListener('keydown', event => {
  if (event.isComposing) return;
  const count = settingsSearchResult.flatHits.length;
  const ctrlMove = event.ctrlKey && (event.key === 'n' || event.key === 'p');
  if (count && (ctrlMove || event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    const step = event.key === 'ArrowDown' || event.key === 'n' ? 1 : -1;
    settingsSearchActiveIndex = (settingsSearchActiveIndex + step + count) % count;
    settingsSearchSyncActive({ scroll: true });
    return;
  }
  if (event.key === 'Home' && count) {
    event.preventDefault();
    settingsSearchActiveIndex = 0;
    settingsSearchSyncActive({ scroll: true });
    return;
  }
  if (event.key === 'End' && count) {
    event.preventDefault();
    settingsSearchActiveIndex = count - 1;
    settingsSearchSyncActive({ scroll: true });
    return;
  }
  if (event.key === 'Enter') {
    const hit = settingsSearchResult.flatHits[settingsSearchActiveIndex];
    if (!hit) return;
    event.preventDefault();
    settingsSearchJumpTo(hit.item);
  }
});

settingsSearchClear?.addEventListener('click', () => {
  settingsSearchInput.value = '';
  settingsSearchUpdateQuery('');
  settingsSearchInput.focus();
});

settingsSearchResults?.addEventListener('pointermove', event => {
  const moved = settingsSearchPointerPos
    ? event.clientX !== settingsSearchPointerPos.x || event.clientY !== settingsSearchPointerPos.y
    : true;
  settingsSearchPointerPos = { x: event.clientX, y: event.clientY };
  if (!moved) return;
  const hitEl = event.target.closest?.('.settings-search-hit');
  if (!hitEl) return;
  const idx = Number(hitEl.dataset.hitIndex);
  if (Number.isInteger(idx) && idx !== settingsSearchActiveIndex) {
    settingsSearchActiveIndex = idx;
    settingsSearchSyncActive();
  }
});

settingsSearchResults?.addEventListener('click', event => {
  const suggest = event.target.closest?.('[data-settings-search-suggest]');
  if (suggest) {
    settingsSearchInput.value = suggest.dataset.settingsSearchSuggest;
    settingsSearchUpdateQuery(settingsSearchInput.value);
    settingsSearchInput.focus();
    return;
  }
  const hitEl = event.target.closest?.('.settings-search-hit');
  if (!hitEl) return;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const hit = settingsSearchResult.flatHits[Number(hitEl.dataset.hitIndex)];
  if (hit) settingsSearchJumpTo(hit.item);
});

settingsSearchPreview?.addEventListener('click', event => {
  const openLink = event.target.closest?.('[data-settings-search-open]');
  if (!openLink) return;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const hit = settingsSearchResult.flatHits[settingsSearchActiveIndex];
  if (hit) settingsSearchJumpTo(hit.item);
});

window.addEventListener('orc-plugins-changed', () => {
  if (!settingsSearchDialog?.open || !settingsSearchItems) return;
  settingsSearchItems = buildSettingsIndex();
  settingsSearchUpdateQuery(settingsSearchInput.value, { refresh: true });
});
