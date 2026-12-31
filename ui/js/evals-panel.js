import { LABELS, esc, externalizeLinks, fileUrl, highlightSeverity, keepRecent, resolveRelativeUrls, runState, runs, stateText, styleTldrs, versionedFileUrl } from './core.js';
import { bindModelIcons } from './agent-marks.js';
import { evalsPodiumHtml } from './evals-podium.js';
import { countedRing } from './counted-ring.js';
import { artifactHtml } from './markdown-render.js';
import { EVALS_REPORT, evalsCancelOffer, evalsPickOffer, evalsPickOfferHtml, evalsPickWinnerHtml, publishedLocalEval, siteRunLinks } from './evals-state.js';
export { EVALS_REPORT, evalsPickOffer, evalsPickOfferHtml, evalsPickWinnerHtml };

export function evalsCandidatesHtml(meta, runList) {
  const evals = meta.evals || {};
  const byIndex = new Map((evals.children || []).map(child => [child.index, child]));
  const rows = (evals.candidates || []).map(candidate => {
    const child = byIndex.get(candidate.index) || {};
    const run = child.childRunId && runList.find(entry => entry.id === child.childRunId);
    // The report names the child's recorded status, so the table does too.
    const state = child.state === 'failed' ? { key: 'cancelled', label: 'Launch failed', detail: child.error || '' }
      : run ? { ...runState(run.meta, run.files), detail: run.meta?.status || '' }
      : { key: 'working', label: 'Starting', detail: '' };
    const name = run ? `<a href="#${encodeURIComponent(run.id)}">${esc(run.meta?.title || run.id)}</a>`
      : `<span>${esc(child.childRunId || 'Not started yet')}</span>`;
    const phase = run?.meta?.phase ? esc(run.meta.phase) : '—';
    // The shared prompt heads the table; a candidate given another shows its own.
    const ownPrompt = candidate.prompt ? `<span class="evals-detail evals-own-prompt" title="${esc(candidate.prompt)}">${esc(candidate.prompt)}</span>` : '';
    const label = candidate.label || child.label || '';
    return `<tr><th scope="row">${esc(label)}${ownPrompt}</th><td>${name}</td>`
      + `<td>${phase}</td><td><span class="state-tag state-${state.key}">${esc(stateText(state))}</span>`
      + `${state.detail ? ` <span class="evals-detail">${esc(state.detail)}</span>` : ''}`
      + `${run ? evalsRowActionsHtml(run, label, evals.pick) : ''}</td></tr>`;
  }).join('');
  return `<section class="evals-panel" aria-labelledby="evals-panel-title">
    <h2 id="evals-panel-title">Candidate runs</h2>
    <p class="evals-prompt">${esc(evals.prompt || '')}</p>
    <table class="evals-table"><thead><tr><th scope="col">Candidate</th><th scope="col">Run</th>`
    + `<th scope="col">Phase</th><th scope="col">Status</th></tr></thead><tbody>${rows}</tbody></table>
  </section>`;
}

// A candidate stopped at one of these gates waits on you (EVALS_OPEN_GATE_PHASES
// in serve.py), so it has not settled.
const GATE_NAMES = { clarification: 'Clarification', plan: 'Plan', planning: 'Plan' };
const atOpenGate = meta => meta?.status === 'awaiting-gate' && Object.hasOwn(GATE_NAMES, meta.phase || '');
const atShip = meta => meta?.status === 'awaiting-gate' && ['ship', 'ship-review'].includes(meta.phase);

// What a reader can do from a candidate's row: open its gate, or pick it and
// open its Ship. Pick delivers as the Ship bar's lead action does (a merge, or
// the PR where the project ships by PR), so a queued merge or a picked
// sibling leaves only Open Ship.
export function evalsRowActionsHtml(run, label, pick) {
  const gate = evalsGateHtml(run, label);
  if (gate) return `<div class="evals-row-actions">${gate}</div>`;
  if (!atShip(run.meta)) return '';
  return `<div class="evals-row-actions">${evalsPickHtml(run, label, pick)}${evalsShipLinkHtml(run, label)}</div>`;
}

function evalsGateHtml(run, label) {
  const meta = run.meta || {};
  return atOpenGate(meta) ? `<a class="evals-action" href="#${encodeURIComponent(run.id)}" aria-label="${esc(`Answer ${label}'s ${GATE_NAMES[meta.phase]} gate`)}">Answer gate</a>` : '';
}

// Picked, Pick as winner, or nothing once the merge is queued or another
// candidate was picked. `variant` is the verdict's primary or a row's ghost.
function evalsPickHtml(run, label, pick, variant = 'ghost') {
  const meta = run.meta || {};
  // Picked stays once the pick lands and the candidate leaves Ship.
  if (pick?.childRunId === run.id) return '<span class="evals-picked">Picked</span>';
  if (!atShip(meta) || pick || meta.mergeQueued || meta.remote === true) return '';
  // <orc-button> keeps its button in a shadow root and names it by its
  // text, so the candidate rides along unseen.
  return `<orc-button variant="${variant}" size="compact" data-evals-pick="${esc(run.id)}">Pick<span class="sr-only"> ${esc(label)}</span> as winner</orc-button>`;
}

function evalsShipLinkHtml(run, label) {
  const href = `#${encodeURIComponent(run.id)}`;
  const ship = (run.files || []).some(file => file.path === 'pr-body.md') ? `${href}/pr-body.md` : href;
  return `<a class="evals-action is-quiet" href="${ship}" aria-label="${esc(`Open ${label}'s Ship`)}">Open Ship</a>`;
}

const listed = names => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || '');

// Why a candidate that has not settled is still out, said of one and of several.
function unsettledReason(meta) {
  if (atOpenGate(meta)) return [`is waiting at its ${GATE_NAMES[meta.phase]} gate`, `are waiting at their ${GATE_NAMES[meta.phase]} gates`];
  return meta ? ['is still running', 'are still running'] : ['has not started', 'have not started'];
}

// `runList` names where each unsettled candidate is. Judge now asks for the
// report once two have settled and another has not; the report says which
// it left out.
export function evalsWaitingHtml(evals = {}, runList = []) {
  const byIndex = new Map((evals.children || []).map(child => [child.index, child]));
  const candidates = (evals.candidates || []).map(candidate => {
    const child = byIndex.get(candidate.index);
    const { meta } = (child?.childRunId && runList.find(entry => entry.id === child.childRunId)) || {};
    return { label: candidate.label || child?.label || 'A candidate', reason: unsettledReason(meta),
      state: child?.state === 'failed' ? 'failed' : child?.settledAt ? 'done' : meta && !atOpenGate(meta) ? 'working' : 'waiting' };
  });
  const out = candidates.filter(({ state }) => state === 'working' || state === 'waiting');
  const settled = candidates.length - out.length;
  let mark, title, detail;
  const mix = evals.synthesis;
  if (mix && !evals.reportRequestedAt && ['reviewing', 'ready'].includes(mix.state)) {
    mark = '<span class="status-spinner" aria-hidden="true"></span>';
    title = '<strong>Comparing the originals</strong>';
    detail = 'The judge is choosing a starting point and which ideas to keep for the combined build.';
  } else if (evals.reportRequestedAt) {
    mark = '<span class="status-spinner" aria-hidden="true"></span>';
    title = '<strong>Writing the comparison report</strong>';
    detail = `${evals.judgedEarly ? `It leaves out ${listed((evals.judgedEarly.leftOut || []).map(entry => entry.label))}. ` : ''}It appears here when it is ready.`;
  } else {
    mark = countedRing(state => candidates.filter(candidate => candidate.state === state).length);
    title = `<strong>${settled} of ${candidates.length}</strong> candidates settled`;
    detail = [...new Set(out.map(({ reason }) => reason[0]))].map(one => {
      const those = out.filter(({ reason }) => reason[0] === one);
      return `${listed(those.map(({ label }) => label))} ${those[0].reason[those.length > 1 ? 1 : 0]}.`;
    }).join(' ') || 'The comparison report is next.';
  }
  if (mix?.state === 'waiting') detail += ' One combined build follows the originals.';
  if (mix?.state === 'building' && !evals.reportRequestedAt) {
    const lead = evals.candidates.find(row => row.index === mix.lead);
    detail = [lead && `Combining ideas from the originals, starting with ${lead.label}.`, detail].filter(Boolean).join(' ');
  }
  if (mix?.state === 'skipped') detail = `Combined build skipped. ${mix.reason}`;
  if (mix?.state === 'building' && evals.reportRequestedAt) {
    title = '<strong>Comparing all candidates</strong>';
    detail = 'The judge checks the same tests and criteria for every implementation.';
  }
  if (evals.reportRequestError && evals.reportRequestedAt) {
    mark = '';
    title = '<strong>Could not start the comparison</strong>';
    detail = 'Ask for the report in Chat to try again.';
  }
  const judge = !mix && !evals.reportRequestedAt && settled >= 2 && out.length
    ? `<orc-button class="evals-judge" variant="ghost" size="compact" data-evals-judge title="${esc(`Leaves out: ${out.map(({ label, reason }) => `${label} ${reason[0]}`).join('; ')}`)}">Judge the ${settled} now</orc-button>` : '';
  return `<div class="wait-line evals-waiting">${mark}<div role="status"><p>${title}</p><p>${esc(detail)}</p></div>${judge}</div>`;
}

// A report's Diff size cell ("5 files, +2 / -9") as a file count and coloured
// line counts. Any other wording returns null and stays as written.
const FILE_ICON = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M4 1.75h5l3.25 3.25v9.25H4z"/><path d="M9 1.75V5h3.25"/></svg>';
export function evalsDiffHtml(text) {
  const match = /^(\d+) files?,?\s*\+(\d+)\s*\/?\s*[-−–](\d+)$/.exec(String(text).trim());
  if (!match) return null;
  const [, files, added, removed] = match;
  const label = `${files} ${files === '1' ? 'file' : 'files'} changed, ${added} added, ${removed} removed`;
  return `<span class="evals-diff" role="img" aria-label="${label}" title="${label}">${FILE_ICON}${files}`
    + ` <span class="diff-stat-add">+${added}</span> <span class="diff-stat-del">−${removed}</span></span>`;
}

// A report's Checks cell ("4/4 passed", "0/1") as a tick when every check that
// ran passed, else a cross, beside the count. Other wording returns null.
const TICK_ICON = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.25 3.25L13 4.75"/></svg>';
const CROSS_ICON = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
export function evalsChecksHtml(text) {
  const match = /^(\d+)\s*\/\s*(\d+)(?:\s+pass(?:ed|ing)?)?$/i.exec(String(text).trim());
  if (!match) return null;
  const [passed, ran] = [Number(match[1]), Number(match[2])];
  const ok = ran > 0 && passed === ran;
  const label = `${passed} of ${ran} ${ran === 1 ? 'check' : 'checks'} passed`;
  return `<span class="evals-checks evals-checks-${ok ? 'pass' : 'fail'}" role="img" aria-label="${label}" title="${label}">`
    + `${ok ? TICK_ICON : CROSS_ICON}${passed}/${ran}</span>`;
}

// A report's figures, read from the words the skill asks the judge for:
// "4.6", "41m" or "4m 15s", "1.2M" or "412k", "$2.84". Anything else, such
// as "unknown", reads as null.
export function evalsFigure(column, text) {
  const value = String(text).trim();
  if (column === 'score') {
    const match = /^(\d+(?:\.\d+)?)(?:\s*\/\s*5)?$/.exec(value);
    return match ? Number(match[1]) : null;
  }
  if (column === 'time') {
    const parts = [...value.matchAll(/(\d+(?:\.\d+)?)\s*(h|m|s)\b/g)];
    if (!parts.length || value.replace(/(\d+(?:\.\d+)?)\s*(h|m|s)\b/g, '').trim()) return null;
    return parts.reduce((sum, [, amount, unit]) => sum + Number(amount) * { h: 3600, m: 60, s: 1 }[unit], 0);
  }
  if (column === 'tokens') {
    const match = /^(\d[\d,]*(?:\.\d+)?)\s*([km])?$/i.exec(value);
    return match ? Number(match[1].replaceAll(',', '')) * ({ k: 1e3, m: 1e6 }[match[2]?.toLowerCase()] || 1) : null;
  }
  if (column === 'cost') {
    const match = /^\$\s*(\d[\d,]*(?:\.\d+)?)$/.exec(value);
    return match ? Number(match[1].replaceAll(',', '')) : null;
  }
  return null;
}

// The report's scoreboard table, read once from the rendered report and taken
// out of it: the board draws it again, ranked and live.
export function takeEvalsScoreboard(root) {
  const table = [...root.querySelectorAll('table')].find(each => {
    const heads = [...(each.tHead?.rows[0]?.cells || [])].map(cell => cell.textContent.trim().toLowerCase());
    return heads.includes('candidate') && heads.includes('score');
  });
  if (!table) return null;
  const heads = [...table.tHead.rows[0].cells].map(cell => cell.textContent.trim());
  const at = heads.findIndex(head => head.toLowerCase() === 'candidate');
  const rows = [...(table.tBodies[0]?.rows || [])].map(row => {
    const cells = [...row.cells];
    const link = cells[at]?.querySelector('a[href^="#"]')?.getAttribute('href') || '';
    let id = '';
    try { id = decodeURIComponent(link.slice(1).split('/')[0]); } catch { /* a malformed link names no run */ }
    return { id, label: cells[at]?.textContent.trim() || '', html: cells.map(cell => cell.innerHTML), text: cells.map(cell => cell.textContent.trim()) };
  });
  table.remove();
  return { heads, rows };
}

// Lifts the report's first heading and its TL;DR lines out of the rendered
// report, so the page can lead with them above the board.
export function takeEvalsLead(root) {
  const heading = root.querySelector(':scope > h1');
  const title = heading ? heading.innerHTML : '';
  heading?.remove();
  const tldr = [...root.querySelectorAll(':scope > p')].filter(each => /^\s*TL;DR:/.test(each.textContent));
  for (const each of tldr) {
    // The label is the first words, inside <strong> or not.
    const walker = document.createTreeWalker(each, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue.trim()) continue;
      node.nodeValue = node.nodeValue.replace(/^\s*TL;DR:\s*/, '');
      if (!node.nodeValue && node.parentNode !== each && !node.parentNode.textContent) node.parentNode.remove();
      break;
    }
  }
  const summary = tldr.map(each => each.innerHTML.trim()).join(' ');
  for (const each of tldr) each.remove();
  return { title, summary };
}

// One row per candidate: the report's row for it when there is one (matched
// by its run link, else by a label no other candidate shares), then any
// candidate the report left out, and any report row that names no candidate.
function evalsBoardRows(scoreboard, evals, runList, winner) {
  const children = evals.children || [];
  const candidates = new Map((evals.candidates || []).map(candidate => [candidate.index, candidate]));
  const labelOf = child => child.label || candidates.get(child.index)?.label || child.childRunId || 'A candidate';
  const heads = (scoreboard?.heads || []).map(head => head.toLowerCase());
  const taken = new Set();
  const rows = (scoreboard?.rows || []).map(row => {
    let child = row.id && children.find(each => each.childRunId === row.id);
    if (!child) {
      const named = children.filter(each => labelOf(each) === row.label);
      child = named.length === 1 ? named[0] : null;
    }
    if (child && taken.has(child.index)) child = null;
    if (child) taken.add(child.index);
    return { child, row };
  });
  for (const child of children) if (!taken.has(child.index)) rows.push({ child, row: null });
  const entries = rows.map(({ child, row }) => {
    const candidate = child && candidates.get(child.index);
    const run = child?.childRunId ? runList.find(entry => entry.id === child.childRunId) : null;
    const cell = name => (row ? heads.indexOf(name) : -1);
    const score = row && cell('score') >= 0 ? evalsFigure('score', row.text[cell('score')]) : null;
    return {
      child, row,
      label: child ? labelOf(child) : row.label,
      run, model: candidate?.model || run?.meta?.launchModel, agent: candidate?.agent || run?.meta?.harness,
      ownPrompt: candidate?.prompt || '',
      score,
      isWinner: winner != null && child?.index === winner,
    };
  });
  // The judge's winner leads even with a lower mean. A stable sort keeps report
  // order within ties. A blank score has no place in the table.
  entries.sort((a, b) => (b.isWinner - a.isWinner) || ((b.score ?? -1) - (a.score ?? -1)));
  let place = 0;
  entries.forEach((entry, at) => {
    if (entry.score !== entries[at - 1]?.score) place = at + 1;
    entry.place = entry.isWinner ? 1 : entry.score == null ? null : place;
  });
  return entries;
}

// The best (lowest) figure in a column, when two or more rows have one and
// they differ: the fastest and the cheapest.
function bestOf(values) {
  const known = values.filter(value => value != null);
  if (known.length < 2) return null;
  const least = Math.min(...known);
  return least < Math.max(...known) ? least : null;
}
function mostOf(values) {
  const known = values.filter(value => value != null);
  if (known.length < 2) return null;
  const most = Math.max(...known);
  return most > Math.min(...known) ? most : null;
}

const LOWER_IS_BETTER = ['time', 'tokens', 'cost'];
const SPELLED_OUT_UNKNOWN = /^(unknown|—|-|n\/a|none)$/i;

function evalsStateHtml(entry) {
  if (entry.child?.state === 'failed') return '<span class="evals-state state-cancelled">Launch failed</span>';
  if (!entry.run) return '';
  const state = runState(entry.run.meta, entry.run.files);
  return `<span class="evals-state state-${state.key}">${esc(stateText(state))}</span>`;
}

// The ranked board: rank, candidate and score bar first, then the report's
// other columns, with Outcome showing where each candidate is now. Pick as
// winner sits on each row ready to ship, but the winner's own is in the
// verdict above.
export function evalsBoardHtml(scoreboard, evals, rows, verdict) {
  const heads = scoreboard?.heads || [];
  const lower = heads.map(head => head.toLowerCase());
  const columns = heads.map((head, at) => ({ head, name: lower[at], at }))
    .filter(column => !['candidate', 'score'].includes(column.name));
  const common = verdict?.commonTests;
  const checks = columns.find(column => column.name === 'checks');
  if (common && checks) checks.head = 'Shared tests';
  if (!columns.some(column => column.name === 'outcome')) columns.unshift({ head: 'Outcome', name: 'outcome', at: -1 });
  const best = Object.fromEntries(LOWER_IS_BETTER.map(name => {
    const at = lower.indexOf(name);
    return [name, at < 0 ? null : bestOf(rows.map(entry => (entry.row ? evalsFigure(name, entry.row.text[at]) : null)))];
  }));
  const body = rows.map(entry => {
    const { isWinner, label } = entry;
    const name = entry.run ? `<a href="#${encodeURIComponent(entry.run.id)}">${esc(label)}</a>` : (entry.row ? entry.row.html[lower.indexOf('candidate')] : esc(label));
    const own = entry.ownPrompt ? `<span class="evals-detail evals-own-prompt" title="${esc(entry.ownPrompt)}">${esc(entry.ownPrompt)}</span>` : '';
    const candidate = `<th scope="row"><span class="evals-rank">${entry.score == null ? '' : entry.place}</span>${name}`
      + `${isWinner ? '<span class="evals-winner-tag">Winner</span>' : ''}${own}</th>`;
    const score = entry.score == null
      ? `<td><span class="evals-unknown">${entry.row ? esc(entry.row.text[lower.indexOf('score')] || 'unknown') : 'Not judged'}</span></td>`
      : `<td><span class="evals-score-cell"><span class="evals-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, entry.score * 20))}%"></i></span><b>${esc(entry.row.text[lower.indexOf('score')])}</b></span></td>`;
    const cells = columns.map(column => {
      const text = entry.row && column.at >= 0 ? entry.row.text[column.at] : '';
      if (column.name === 'outcome') {
        const now = evalsStateHtml(entry);
        return `<td class="evals-outcome">${now || (text ? entry.row.html[column.at] : '<span class="evals-unknown">—</span>')}</td>`;
      }
      if (common && column === checks) {
        const result = common.find(item => item.index === entry.child?.index);
        const summary = result?.ran && result.ran === result.total ? evalsChecksHtml(`${result.passed}/${result.ran}`) : null;
        return `<td>${summary || '<span class="evals-unknown">Incomplete</span>'}</td>`;
      }
      if (!entry.row || column.at < 0) return '<td><span class="evals-unknown">—</span></td>';
      if (SPELLED_OUT_UNKNOWN.test(text)) return `<td><span class="evals-unknown">${esc(text)}</span></td>`;
      const compact = EVALS_COMPACT[column.name]?.(text);
      const figure = LOWER_IS_BETTER.includes(column.name) ? evalsFigure(column.name, text) : null;
      const html = compact || entry.row.html[column.at];
      return `<td>${figure != null && figure === best[column.name] ? `<span class="evals-best">${html}</span>` : html}</td>`;
    }).join('');
    const showsPick = !(verdict && isWinner);
    const actions = entry.run ? (evalsGateHtml(entry.run, label) || (showsPick ? evalsPickHtml(entry.run, label, evals.pick) : '')) : '';
    return `<tr${isWinner ? ' class="is-winner"' : ''}>${candidate}${score}${cells}<td class="evals-board-actions">${actions}</td></tr>`;
  }).join('');
  return `<div class="evals-scroll"><table class="evals-board"><thead><tr><th scope="col">Candidate</th><th scope="col">Score</th>`
    + `${columns.map(column => `<th scope="col">${esc(column.head)}</th>`).join('')}<th scope="col"><span class="sr-only">Actions</span></th></tr></thead>`
    + `<tbody>${body}</tbody></table></div>`;
}

function winnerHeading(label) {
  const split = label.indexOf(' · ');
  const name = split < 0 ? esc(label)
    : `<span class="evals-model-name">${esc(label.slice(0, split))}</span><span class="evals-separator"> · </span>${esc(label.slice(split + 3))}`;
  return `${name} wins`;
}

export function evalsVerdictHtml(verdict, evals, rows, cancelOffer) {
  const winner = rows.find(entry => entry.isWinner);
  const { child, label, run } = winner || {};
  const picked = child?.childRunId && evals.pick?.childRunId === child.childRunId;
  let actions = run && !picked ? evalsPickHtml(run, label, evals.pick, 'primary') : '';
  if (run && atShip(run.meta)) actions += evalsShipLinkHtml(run, label);
  const count = cancelOffer?.others.length;
  const keep = count && cancelOffer.winner.id !== child?.childRunId
    ? `<p id="evals-keep">Orc will keep <strong>${esc(cancelOffer.winner.label)}</strong>.</p>` : '';
  if (count) {
    actions += `<orc-button class="danger" variant="ghost" size="compact" data-evals-cancel-others${keep ? ' aria-describedby="evals-keep"' : ''}>`
      + `Cancel the other ${count === 1 ? 'candidate' : count}</orc-button>`;
  }
  const controls = actions ? `<div class="evals-verdict-actions">${actions}</div>` : '';
  const reason = `<p>${esc(verdict.reason || '')}</p>${keep}`;
  const title = `<h2 id="evals-verdict-title">${winner ? winnerHeading(label) : 'No clear winner'}</h2>`;
  const section = '<section class="evals-verdict" aria-labelledby="evals-verdict-title">';
  if (!winner) return `${section}<div>${title}${reason}</div>${controls}</section>`;

  // Even without a Score column a named winner gets the top step.
  const stands = rows.filter(entry => entry.child);
  const status = picked ? `<span class="evals-picked">${TICK_ICON}Picked</span>` : '';
  return `${section}<div class="evals-result">
    <div class="evals-winner">${title}${status}</div>
    ${evalsPodiumHtml(stands, winner)}
    <div class="evals-reason">${reason}${controls}</div>
  </div></section>`;
}

const DIMENSION_NAMES = { asked: 'Did what was asked', correctness: 'Correctness and proof', scope: 'Scope', quality: 'Code quality', ui: 'UI evidence' };
const EVIDENCE_OPEN_MAX = 64;
const evidenceOpen = new Map(); // parent run id -> "index:dimension"

// The judge's 1 to 5 on each rubric dimension, in the board's order. Each
// score is a button that opens the judge's line of evidence under its row.
export function evalsScoresHtml(verdict, ranked, open = '') {
  const judged = new Map((verdict.candidates || []).map(entry => [entry.index, entry.scores || {}]));
  const rows = ranked.filter(entry => entry.child && judged.has(entry.child.index));
  if (!rows.length) return '';
  const dims = Object.keys(DIMENSION_NAMES).filter(dim => rows.some(entry => judged.get(entry.child.index)[dim]));
  const numeric = dim => rows.map(entry => {
    const score = judged.get(entry.child.index)[dim]?.score;
    return typeof score === 'number' ? score : null;
  });
  const best = Object.fromEntries(dims.map(dim => [dim, mostOf(numeric(dim))]));
  const body = rows.map(entry => {
    const scores = judged.get(entry.child.index);
    const isWinner = entry.child.index === verdict.winner;
    let opened = null;
    const cells = dims.map(dim => {
      const given = scores[dim];
      if (!given) return '<td><span class="evals-unknown">—</span></td>';
      const key = `${entry.child.index}:${dim}`;
      const known = typeof given.score === 'number';
      if (key === open) opened = { dim, given };
      const pips = known ? `<span class="evals-pips" aria-hidden="true">${[1, 2, 3, 4, 5].map(at => `<i${at <= given.score ? ' class="on"' : ''}></i>`).join('')}</span>` : '';
      const value = known ? `<span${given.score === best[dim] ? ' class="evals-best"' : ''}>${given.score}</span>` : '<span class="evals-unknown">unknown</span>';
      const name = `${entry.label}, ${DIMENSION_NAMES[dim]}: ${known ? `${given.score} of 5` : 'unknown'}`;
      return `<td><button type="button" class="evals-score" data-evals-score="${esc(key)}" aria-expanded="${key === open}"`
        + `${key === open ? ' aria-controls="evals-evidence"' : ''} aria-label="${esc(name)}">${pips}${value}</button></td>`;
    }).join('');
    const row = `<tr${isWinner ? ' class="is-winner"' : ''}><th scope="row">${esc(entry.label)}</th>${cells}</tr>`;
    return opened ? `${row}<tr class="evals-evidence-row"><td colspan="${dims.length + 1}" id="evals-evidence">`
      + `<strong>${esc(DIMENSION_NAMES[opened.dim])}</strong> ${esc(opened.given.evidence || '')}</td></tr>` : row;
  }).join('');
  return `<h2 id="evals-scores-title">How the judge scored them</h2>`
    + `<div class="evals-scroll"><table class="evals-scores" aria-labelledby="evals-scores-title"><thead><tr><th scope="col">Candidate</th>`
    + `${dims.map(dim => `<th scope="col">${esc(DIMENSION_NAMES[dim])}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`
    + `<p class="evals-note">Scores are 1 to 5, judged blind. Choose a score to read why.</p>`;
}

// The top of a published report: its heading, the prompt, the verdict (or an
// older report's TL;DR), the ranked board and the judge's scores. It repaints
// on every poll, apart from the report below it, so a candidate's state and
// its Pick as winner stay current while the reader's place in the report
// stays put.
function evalsLeadHtml(lead, run) {
  const evals = run.meta?.evals || {};
  const verdict = evals.verdict && typeof evals.verdict === 'object' ? evals.verdict : null;
  const rows = evalsBoardRows(lead.scoreboard, evals, runs, verdict?.winner);
  const { title, summary } = lead.taken || {};
  const heading = title ? `<h1>${title}</h1>` : '';
  const top = publishedLocalEval(run.meta) ? `<div class="evals-heading">${heading}
    <div class="evals-row-actions">${siteRunLinks(run.id, runs, 'evals-action')}
      <orc-button variant="ghost" size="compact" data-evals-site="${esc(run.id)}">Make a site</orc-button></div></div>` : heading;
  return `${top}${evals.prompt ? `<p class="evals-prompt">${esc(evals.prompt)}</p>` : ''}`
    + `${verdict ? evalsVerdictHtml(verdict, evals, rows, evalsCancelOffer(run, runs)) : (summary ? `<p class="evals-summary">${summary}</p>` : '')}`
    + evalsBoardHtml(lead.scoreboard, evals, rows, verdict)
    + `${verdict ? evalsScoresHtml(verdict, rows, evidenceOpen.get(run.id)) : ''}`;
}

// What a repaint can focus again: the same score, pick, or link.
function focusKey(element) {
  for (const name of ['data-evals-score', 'data-evals-pick', 'data-evals-cancel-others', 'data-evals-site']) {
    if (element.hasAttribute(name)) return `[${name}="${CSS.escape(element.getAttribute(name))}"]`;
  }
  return element.matches('a[href]') ? `a[href="${CSS.escape(element.getAttribute('href'))}"]` : '';
}

function scrollerOf(element) {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement;
}

function paintEvalsLead(lead, run) {
  if (lead.dataset.loaded !== lead.dataset.url) return;
  const html = evalsLeadHtml(lead, run);
  if (lead.dataset.html === html) return;
  const focused = lead.contains(document.activeElement) ? focusKey(document.activeElement) : '';
  // WebKit has no scroll anchoring, so a reader below the lead would jump by
  // however much it grew or shrank.
  const scroller = lead.dataset.html ? scrollerOf(lead) : null;
  const below = scroller && lead.getBoundingClientRect().bottom < (scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top);
  const height = lead.offsetHeight;
  lead.innerHTML = lead.dataset.html = html;
  lead.syncIcons();
  if (below) scroller.scrollTop += lead.offsetHeight - height;
  // The heading and TL;DR come from the report, so their links get its treatment.
  resolveRelativeUrls(lead, run.id, EVALS_REPORT);
  externalizeLinks(lead);
  if (focused) lead.querySelector(focused)?.focus();
}

const EVALS_COMPACT = { checks: evalsChecksHtml, 'diff size': evalsDiffHtml };
export function mountEvalsPage(run, host, onAction) {
  host.innerHTML = '<article class="md evals-page"><div class="evals-report"><div class="evals-lead"></div><div class="evals-report-body"></div></div>'
    + '<div class="evals-progress"></div><div></div><div class="evals-compare-host"></div></article>';
  const page = host.firstElementChild;
  page.dataset.run = run.id;
  const [report, progress, candidates] = page.children;
  const lead = report.firstElementChild;
  lead.syncIcons = bindModelIcons(lead);
  for (const part of [lead, progress, candidates]) part.addEventListener('click', onAction);
  lead.addEventListener('click', event => {
    const score = event.target.closest('[data-evals-score]');
    if (!score) return;
    const id = page.dataset.run;
    const key = score.dataset.evalsScore;
    keepRecent(evidenceOpen, id, evidenceOpen.get(id) === key ? '' : key, EVIDENCE_OPEN_MAX);
    paintEvalsLead(lead, runs.find(entry => entry.id === id) || run);
  });
  return updateEvalsPage(run, page);
}

export async function updateEvalsPage(run, page) {
  const [report, progress, live, compare] = page.children;
  const [lead, body] = report.children;
  const published = run.files.some(file => file.path === EVALS_REPORT);
  // Once the report is out, its board lists the candidates instead.
  const table = published && lead.dataset.url ? '' : evalsCandidatesHtml(run.meta || {}, runs);
  if (live.dataset.html !== table) live.innerHTML = live.dataset.html = table;
  renderEvalsCompare(compare, run);
  report.hidden = !published;
  progress.hidden = published;
  if (!published) {
    delete lead.dataset.url;
    delete lead.dataset.loaded;
    // Repainted only when it changes, so a poll keeps focus on Judge now.
    const waiting = evalsWaitingHtml(run.meta?.evals, runs);
    if (progress.dataset.html !== waiting) progress.innerHTML = progress.dataset.html = waiting;
    return;
  }
  const url = versionedFileUrl(run.id, EVALS_REPORT);
  if (lead.dataset.url === url) {
    paintEvalsLead(lead, run);
    return;
  }
  lead.dataset.url = url;
  const text = await fetch(url).then(response => response.ok ? response.text() : null).catch(() => null);
  if (lead.dataset.url !== url || !lead.isConnected) return;
  if (text === null || typeof marked === 'undefined') {
    delete lead.dataset.url;
    delete lead.dataset.loaded;
    lead.innerHTML = lead.dataset.html = '';
    body.innerHTML = `<p role="status">Couldn't load the ${esc(LABELS[EVALS_REPORT])}. Trying again…</p>`;
    return;
  }
  body.innerHTML = artifactHtml(text);
  lead.scoreboard = takeEvalsScoreboard(body);
  lead.taken = takeEvalsLead(body);
  lead.dataset.loaded = url;
  resolveRelativeUrls(body, run.id, EVALS_REPORT);
  externalizeLinks(body);
  highlightSeverity(body);
  styleTldrs(body);
  window.orcUpgradeCallouts?.(body);
  window.orcMountCodeCopy?.(body);
  const current = runs.find(entry => entry.id === run.id) || run;
  paintEvalsLead(lead, current);
  // The candidates table gives way to the board now the report has loaded.
  live.innerHTML = live.dataset.html = '';
}

// Compare: one candidate at a time, its own diff.patch or its screenshots
// from shots/manifest.json, with the file and check counts of its Ship
// evidence. Read from each child, as the judge's facts exist only once the
// report starts.
const COMPARE_PATCH_BYTES = 512 * 1024;
const COMPARE_LINES = 400;
const COMPARE_CHOICE_MAX = 64;
const COMPARE_DATA_MAX = 32;
const compareChoice = new Map(); // parent run id -> { child, view }
const compareData = new Map(); // child run id -> { key, patch, shots, checks }

// A unified diff as files, each with its lines (hunk headers kept) and
// counts. `complete` is false when the text stopped mid-patch.
export function evalsPatchFiles(text) {
  const files = [];
  let file = null;
  let hunk = false;
  for (const line of String(text).split('\n')) {
    const head = /^diff --git a\/.* b\/(.*)$/.exec(line);
    if (head) {
      file = { path: head[1], additions: 0, deletions: 0, lines: [] };
      files.push(file);
      hunk = false;
    } else if (!file) {
      continue;
    } else if (line.startsWith('@@')) {
      hunk = true;
      file.lines.push({ kind: 'hunk', text: line });
    } else if (hunk && line.startsWith('+')) {
      file.additions += 1;
      file.lines.push({ kind: 'add', text: line });
    } else if (hunk && line.startsWith('-')) {
      file.deletions += 1;
      file.lines.push({ kind: 'del', text: line });
    } else if (hunk && (line.startsWith(' ') || line === '')) {
      file.lines.push({ kind: 'context', text: line });
    } else if (!hunk && line.startsWith('Binary files')) {
      file.binary = true;
    }
  }
  for (const each of files) {
    while (each.lines.at(-1)?.kind === 'context' && !each.lines.at(-1).text) each.lines.pop();
  }
  return files;
}

// Passed over ran, from the Build proof in delivery-authority.json.
export function evalsProofChecks(authority) {
  const commands = (Array.isArray(authority?.buildProof) ? authority.buildProof : [])
    .flatMap(entry => (Array.isArray(entry?.commands) ? entry.commands : []));
  if (!commands.length) return null;
  const passed = commands.filter(command => command?.status === 'pass' || command?.exitCode === 0).length;
  return { passed, ran: commands.length };
}

// The pictures a candidate captured: each flow's after shot, with its before
// when it has one, in the manifest's order.
export function evalsShots(manifest) {
  const shots = Array.isArray(manifest) ? manifest : manifest?.shots;
  if (!Array.isArray(shots)) return [];
  return shots.filter(shot => typeof shot?.after === 'string').map(shot => ({
    flow: typeof shot.flow === 'string' ? shot.flow : (typeof shot.view === 'string' ? shot.view : ''),
    after: `shots/${shot.after}`,
    before: typeof shot.before === 'string' ? `shots/${shot.before}` : null,
  }));
}

const fileKey = (run, path) => {
  const file = (run.files || []).find(entry => entry.path === path);
  return file ? `${file.size}:${file.mtime || ''}` : '';
};

// Fetches a candidate's diff, shots and proof once per change of those files,
// then repaints `host` through `redraw`.
function compareFacts(run, redraw) {
  const key = ['diff.patch', 'shots/manifest.json', 'delivery-authority.json'].map(path => fileKey(run, path)).join('|');
  const known = compareData.get(run.id);
  if (known?.key === key) {
    keepRecent(compareData, run.id, known, COMPARE_DATA_MAX);
    return known;
  }
  const entry = { key, loading: true, patch: null, truncated: false, shots: [], checks: null };
  keepRecent(compareData, run.id, entry, COMPARE_DATA_MAX);
  const has = path => (run.files || []).some(file => file.path === path);
  const read = (path, parse, headers) => (has(path)
    ? fetch(fileUrl(run.id, path), headers ? { headers } : undefined).then(response => (response.ok ? parse(response) : null)).catch(() => null)
    : Promise.resolve(null));
  Promise.all([
    read('diff.patch', async response => ({ text: await response.text(), partial: response.status === 206 }), { Range: `bytes=0-${COMPARE_PATCH_BYTES - 1}` }),
    read('shots/manifest.json', response => response.json()),
    read('delivery-authority.json', response => response.json()),
  ]).then(([patch, manifest, authority]) => {
    if (compareData.get(run.id) !== entry) return;
    if (patch) {
      entry.patch = evalsPatchFiles(patch.text);
      entry.truncated = patch.partial;
    }
    entry.shots = evalsShots(manifest);
    entry.checks = evalsProofChecks(authority);
    entry.loading = false;
    redraw();
  });
  return entry;
}

function compareDiffHtml(facts, run) {
  if (facts.loading) return '<p class="evals-note is-waiting" role="status">Loading the diff…</p>';
  if (!facts.patch) return `<p class="evals-note">No diff yet. A candidate publishes its diff when it reaches Ship.</p>`;
  if (!facts.patch.length) return '<p class="evals-note">This candidate changed no files.</p>';
  let budget = COMPARE_LINES;
  const cards = facts.patch.map(file => {
    const shown = file.lines.slice(0, Math.max(budget, 0));
    budget -= shown.length;
    const rest = file.lines.length - shown.length;
    const lines = shown.map(line => `<span class="evals-line is-${line.kind}">${esc(line.text) || ' '}</span>`).join('');
    const body = file.binary ? '<p class="evals-note">Binary file.</p>'
      : `${lines ? `<pre>${lines}</pre>` : ''}${rest ? `<p class="evals-note">${rest} more ${rest === 1 ? 'line' : 'lines'}</p>` : ''}`;
    return `<div class="evals-file"><div class="evals-file-head"><span class="evals-file-path">${esc(file.path)}</span>`
      + `<span class="evals-file-stat"><span class="diff-stat-add">+${file.additions}</span> <span class="diff-stat-del">−${file.deletions}</span></span></div>${body}</div>`;
  }).join('');
  const total = facts.patch.reduce((sum, file) => sum + file.lines.length, 0);
  const cut = facts.truncated || total > COMPARE_LINES;
  const more = cut ? `<p class="evals-note">Showing the start of this diff. <a href="#${encodeURIComponent(run.id)}">Open the candidate</a> for all of it.</p>` : '';
  return cards + more;
}

function compareShotsHtml(facts, runId) {
  if (facts.loading) return '<p class="evals-note is-waiting" role="status">Loading screenshots…</p>';
  if (!facts.shots.length) return '<p class="evals-note">This candidate saved no screenshots.</p>';
  return `<div class="evals-shots">${facts.shots.map(shot => `<figure class="evals-shot">`
    + `<a href="${esc(fileUrl(runId, shot.after))}" target="_blank" rel="noopener"><img src="${esc(fileUrl(runId, shot.after))}" alt="${esc(shot.flow ? `After: ${shot.flow}` : 'After')}" loading="lazy"></a>`
    + `${shot.flow ? `<figcaption>${esc(shot.flow)}</figcaption>` : ''}</figure>`).join('')}</div>`;
}

export function evalsCompareHtml(parent, runList, choice, factsFor) {
  const evals = parent.meta?.evals || {};
  const options = (evals.children || []).flatMap(child => {
    const run = child.childRunId && runList.find(entry => entry.id === child.childRunId);
    return run ? [{ run, label: child.label || run.meta?.title || run.id }] : [];
  });
  if (!options.length) return '';
  const hasPatch = option => (option.run.files || []).some(file => file.path === 'diff.patch');
  const winner = evals.children.find(child => child.index === evals.verdict?.winner);
  const selected = options.find(option => option.run.id === choice?.child)
    || options.find(option => option.run.id === winner?.childRunId)
    || options.find(hasPatch) || options[0];
  const facts = factsFor(selected.run);
  const view = choice?.view === 'diff' ? 'diff' : 'shots';
  const pick = `<orc-segmented class="evals-compare-pick" label="Candidate to compare" value="${esc(selected.run.id)}">${options.map(option =>
    `<button type="button" value="${esc(option.run.id)}"${hasPatch(option) ? '' : ' data-empty'}>${esc(option.label)}</button>`).join('')}</orc-segmented>`;
  const shotsLabel = facts.shots.length ? `Screenshots · ${facts.shots.length}` : 'Screenshots';
  const tabs = `<orc-segmented class="evals-compare-view" label="Show" value="${view}"><button type="button" value="shots">${shotsLabel}</button><button type="button" value="diff">Diff</button></orc-segmented>`;
  const totals = facts.patch?.length ? evalsDiffHtml(`${facts.patch.length} files, +${facts.patch.reduce((sum, file) => sum + file.additions, 0)} / -${facts.patch.reduce((sum, file) => sum + file.deletions, 0)}`) : '';
  const checks = facts.checks ? evalsChecksHtml(`${facts.checks.passed}/${facts.checks.ran}`) : '';
  const summary = [totals, checks].filter(Boolean).join('<span aria-hidden="true">·</span>');
  return `<section class="evals-compare" aria-labelledby="evals-compare-title">
    <div class="evals-compare-head"><h2 id="evals-compare-title">Compare</h2>${pick}</div>
    <div class="evals-compare-bar">${tabs}<span class="evals-compare-facts">${summary}</span></div>
    <div class="evals-compare-body">${view === 'shots' ? compareShotsHtml(facts, selected.run.id) : compareDiffHtml(facts, selected.run)}</div>
  </section>`;
}

function renderEvalsCompare(host, parent) {
  if (!host.dataset.wired) {
    host.dataset.wired = '1';
    // <orc-segmented> reports its pick as a change with the value in detail.
    host.addEventListener('change', event => {
      const value = event.detail?.value;
      if (!value) return;
      const id = host.dataset.run;
      const choice = { ...compareChoice.get(id) };
      if (event.target.closest('.evals-compare-pick')) choice.child = value;
      else if (event.target.closest('.evals-compare-view')) choice.view = value;
      else return;
      keepRecent(compareChoice, id, choice, COMPARE_CHOICE_MAX);
      host.paintCompare(true);
    });
  }
  host.dataset.run = parent.id;
  const paint = force => {
    const current = runs.find(run => run.id === host.dataset.run) || parent;
    const html = evalsCompareHtml(current, runs, compareChoice.get(current.id), run => compareFacts(run, () => paint(false)));
    if (!force && host.dataset.html === html) return;
    // Keep the reader's place and the focused segment through a repaint.
    const focused = host.contains(document.activeElement) && document.activeElement.closest('orc-segmented')?.className;
    host.innerHTML = host.dataset.html = html;
    if (focused) host.querySelector(`orc-segmented.${focused.split(' ')[0]}`)?.shadowRoot?.querySelector('[role="radio"][aria-checked="true"]')?.focus();
  };
  host.paintCompare = paint;
  paint(false);
}

