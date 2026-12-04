import { LABELS, esc, externalizeLinks, fileUrl, highlightSeverity, keepRecent, resolveRelativeUrls, runState, runs, stateText, styleTldrs, versionedFileUrl } from './core.js';
import { artifactHtml } from './markdown-render.js';
import { evalsParentOf } from './evals-family.js';

export const EVALS_REPORT = 'evals-report.md';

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
const atShip = meta => meta?.status === 'awaiting-gate' && meta.phase === 'ship';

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

// Why a candidate that has not settled is still out, in words.
function unsettledReason(meta) {
  if (atOpenGate(meta)) return `is waiting at its ${GATE_NAMES[meta.phase]} gate`;
  return meta ? 'is still running' : 'has not started';
}

// `runList` names where each unsettled candidate is. Judge now asks for the
// report once two have settled and another has not; the report says which
// it left out.
export function evalsWaitingHtml(evals = {}, runList = []) {
  const candidates = evals.candidates || [];
  const total = candidates.length;
  const byIndex = new Map((evals.children || []).map(child => [child.index, child]));
  const settledChild = child => Boolean(child?.settledAt || child?.state === 'failed');
  const settled = candidates.filter(candidate => settledChild(byIndex.get(candidate.index))).length;
  const out = candidates.filter(candidate => !settledChild(byIndex.get(candidate.index))).map(candidate => {
    const id = byIndex.get(candidate.index)?.childRunId;
    const run = id && runList.find(entry => entry.id === id);
    return `${candidate.label || byIndex.get(candidate.index)?.label || 'A candidate'} ${unsettledReason(run?.meta)}`;
  });
  const early = evals.judgedEarly;
  let title, detail;
  if (evals.reportRequestedAt) {
    title = 'Writing the comparison report';
    detail = early ? `Judging the settled candidates now. It leaves out ${(early.leftOut || []).map(entry => entry.label).join(', ')}.`
      : 'Every candidate has settled. The report appears here when it is ready.';
  } else {
    title = 'Running candidates';
    detail = `${settled} of ${total} settled.${out.length === 1 ? ` ${out[0]}.` : ' The comparison report appears here once all have.'}`;
  }
  const judge = !evals.reportRequestedAt && settled >= 2 && out.length
    ? `<orc-button class="evals-judge" variant="ghost" size="compact" data-evals-judge title="${esc(`Leaves out: ${out.join('; ')}`)}">Judge the ${settled} now</orc-button>` : '';
  return `<div class="evals-waiting">
    <div class="evals-waiting-text" role="status"><p class="evals-waiting-title"><span class="evals-spinner" aria-hidden="true"></span>${esc(title)}</p>
    <p class="evals-note">${esc(detail)}</p></div>${judge}
    <div class="evals-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>
  </div>`;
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
function evalsBoardRows(scoreboard, evals, runList) {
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
  return rows.map(({ child, row }) => {
    const cell = name => (row ? heads.indexOf(name) : -1);
    const score = row && cell('score') >= 0 ? evalsFigure('score', row.text[cell('score')]) : null;
    return {
      child, row,
      label: child ? labelOf(child) : row.label,
      run: child?.childRunId ? runList.find(entry => entry.id === child.childRunId) : null,
      ownPrompt: child ? candidates.get(child.index)?.prompt || '' : '',
      score,
    };
  });
}

// The judge's winner first, since the verdict weighs more than the mean, then
// by score in the report's order; a candidate with no score goes last.
function rankEvalsRows(rows, winner) {
  const order = new Map(rows.map((row, at) => [row, at]));
  const isWinner = row => winner != null && row.child?.index === winner;
  return rows.sort((a, b) => (isWinner(b) - isWinner(a))
    || ((b.score ?? -1) - (a.score ?? -1)) || (order.get(a) - order.get(b)));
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
export function evalsBoardHtml(scoreboard, evals, runList, verdict) {
  const winner = verdict?.winner ?? null;
  const rows = rankEvalsRows(evalsBoardRows(scoreboard, evals, runList), winner);
  const heads = scoreboard?.heads || [];
  const lower = heads.map(head => head.toLowerCase());
  const columns = heads.map((head, at) => ({ head, name: lower[at], at }))
    .filter(column => !['candidate', 'score'].includes(column.name));
  if (!columns.some(column => column.name === 'outcome')) columns.unshift({ head: 'Outcome', name: 'outcome', at: -1 });
  const best = Object.fromEntries(LOWER_IS_BETTER.map(name => {
    const at = lower.indexOf(name);
    return [name, at < 0 ? null : bestOf(rows.map(entry => (entry.row ? evalsFigure(name, entry.row.text[at]) : null)))];
  }));
  let rank = 0;
  let last = null;
  const body = rows.map((entry, at) => {
    if (entry.score != null && entry.score !== last) rank = at + 1;
    last = entry.score;
    const isWinner = winner != null && entry.child?.index === winner;
    const label = entry.label;
    const name = entry.run ? `<a href="#${encodeURIComponent(entry.run.id)}">${esc(label)}</a>` : (entry.row ? entry.row.html[lower.indexOf('candidate')] : esc(label));
    const own = entry.ownPrompt ? `<span class="evals-detail evals-own-prompt" title="${esc(entry.ownPrompt)}">${esc(entry.ownPrompt)}</span>` : '';
    const candidate = `<th scope="row"><span class="evals-rank">${entry.score == null ? '' : rank}</span>${name}`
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

// The verdict: the winner as the heading, the judge's one reason, and Pick
// as winner beside it, or Picked once it is.
export function evalsVerdictHtml(verdict, evals, runList) {
  const child = verdict.winner == null ? null : (evals.children || []).find(each => each.index === verdict.winner);
  const label = child?.label || (evals.candidates || []).find(each => each.index === verdict.winner)?.label || child?.childRunId || 'A candidate';
  const run = child?.childRunId && runList.find(entry => entry.id === child.childRunId);
  const title = child ? `${label} wins` : 'No clear winner';
  const actions = run ? `${evalsPickHtml(run, label, evals.pick, 'primary')}${atShip(run.meta) ? evalsShipLinkHtml(run, label) : ''}` : '';
  return `<section class="evals-verdict" aria-labelledby="evals-verdict-title"><div>`
    + `<h2 id="evals-verdict-title">${esc(title)}</h2><p>${esc(verdict.reason || '')}</p></div>`
    + `${actions ? `<div class="evals-verdict-actions">${actions}</div>` : ''}</section>`;
}

const DIMENSION_NAMES = { asked: 'Did what was asked', correctness: 'Correctness and proof', scope: 'Scope', quality: 'Code quality', ui: 'UI evidence' };
const EVIDENCE_OPEN_MAX = 64;
const evidenceOpen = new Map(); // parent run id -> "index:dimension"

// The judge's 1 to 5 on each rubric dimension, in the board's order. Each
// score is a button that opens the judge's line of evidence under its row.
export function evalsScoresHtml(verdict, evals, runList, scoreboard, open = '') {
  const judged = new Map((verdict.candidates || []).map(entry => [entry.index, entry.scores || {}]));
  const rows = rankEvalsRows(evalsBoardRows(scoreboard, evals, runList), verdict.winner)
    .filter(entry => entry.child && judged.has(entry.child.index));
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
  const { title, summary } = lead.taken || {};
  return `${title ? `<h1>${title}</h1>` : ''}${evals.prompt ? `<p class="evals-prompt">${esc(evals.prompt)}</p>` : ''}`
    + `${verdict ? evalsVerdictHtml(verdict, evals, runs) : (summary ? `<p class="evals-summary">${summary}</p>` : '')}`
    + evalsBoardHtml(lead.scoreboard, evals, runs, verdict)
    + `${verdict ? evalsScoresHtml(verdict, evals, runs, lead.scoreboard, evidenceOpen.get(run.id)) : ''}`;
}

// What a repaint can focus again: the same score, pick, or link.
function focusKey(element) {
  for (const name of ['data-evals-score', 'data-evals-pick']) {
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
  if (facts.loading) return '<p class="evals-note" role="status">Loading the diff…</p>';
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
  if (facts.loading) return '<p class="evals-note" role="status">Loading screenshots…</p>';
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
  const selected = options.find(option => option.run.id === choice?.child)
    || options.find(hasPatch) || options[0];
  const facts = factsFor(selected.run);
  const view = choice?.view === 'shots' ? 'shots' : 'diff';
  const pick = `<orc-segmented class="evals-compare-pick" label="Candidate to compare" value="${esc(selected.run.id)}">${options.map(option =>
    `<button type="button" value="${esc(option.run.id)}"${hasPatch(option) ? '' : ' data-empty'}>${esc(option.label)}</button>`).join('')}</orc-segmented>`;
  const shotsLabel = facts.shots.length ? `Screenshots · ${facts.shots.length}` : 'Screenshots';
  const tabs = `<orc-segmented class="evals-compare-view" label="Show" value="${view}"><button type="button" value="diff">Diff</button><button type="button" value="shots">${shotsLabel}</button></orc-segmented>`;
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

const FINISHED = ['complete', 'merged', 'merged-to-parent', 'cancelled'];

// The judge's mean on its known dimensions, as the report's Score is, or null.
function judgedScore(verdict, index) {
  const scores = (verdict?.candidates || []).find(entry => entry.index === index)?.scores || {};
  const known = Object.values(scores).map(entry => entry?.score).filter(score => typeof score === 'number');
  return known.length ? Math.round(known.reduce((sum, score) => sum + score, 0) / known.length * 10) / 10 : null;
}

// Merging one candidate picks it. Null unless `runId` is a candidate of an
// eval here with other candidates still open. Each candidate carries the
// judge's score, when there is one, and where it is now, for the dialog.
export function evalsPickOffer(runId, runList) {
  const parent = evalsParentOf(runId, runList);
  if (!parent) return null;
  const verdict = parent.meta.evals.verdict;
  const candidates = parent.meta.evals.children.flatMap(child => {
    const run = runList.find(entry => entry.id === child.childRunId);
    return run ? [{ id: run.id, label: child.label || run.meta?.title || run.id, meta: run.meta || {}, files: run.files || [],
      score: judgedScore(verdict, child.index) }] : [];
  });
  const strip = ({ id, label, score, meta, files }) => {
    const state = runState(meta, files);
    return { id, label, score, state: { key: state.key, text: stateText(state) } };
  };
  const winner = candidates.find(candidate => candidate.id === runId);
  const others = candidates.filter(candidate => candidate.id !== runId
    && !FINISHED.includes(candidate.meta.status) && candidate.meta.remote !== true);
  if (!winner || !others.length) return null;
  return { winner: strip(winner), others: others.map(strip),
    reason: `${winner.label} was picked instead (${winner.id})`.slice(0, 500) };
}

// The dialog's picture of a pick: the candidate that ships, with what its Ship
// does, then each one it cancels with where it is now, then the reason each
// records. A score bar sits on each row when the judge scored it.
function pickScoreHtml(score) {
  if (typeof score !== 'number') return '';
  return `<span class="evals-score-cell evals-pick-score" aria-label="${esc(`Scored ${score} of 5`)}"><span class="evals-bar" aria-hidden="true">`
    + `<i style="width:${Math.max(0, Math.min(100, score * 20))}%"></i></span><b>${esc(String(score))}</b></span>`;
}
function evalsPickPlanHtml(offer, { did, then }) {
  const others = offer.others || [];
  const one = others.length === 1;
  const ship = `<div class="evals-pick-row is-ship"><span class="evals-pick-icon">${TICK_ICON}</span>`
    + `<span class="evals-pick-what"><strong>${esc(offer.winner.label)}</strong><span class="evals-pick-note">${did}</span></span>`
    + `${pickScoreHtml(offer.winner.score)}</div>`;
  if (!others.length) return ship;
  const rows = others.map(other => `<li class="evals-pick-row is-cancel"><span class="evals-pick-icon">${CROSS_ICON}</span>`
    + `<span class="evals-pick-what"><a href="#${encodeURIComponent(other.id)}">${esc(other.label)}</a>`
    + `${other.state?.text ? `<span class="evals-pick-note"><span class="state-${esc(other.state.key)}">${esc(other.state.text)}</span></span>` : ''}</span>`
    + `${pickScoreHtml(other.score)}</li>`).join('');
  return `${ship}<p class="evals-pick-then">${then(one)}</p><ul class="evals-pick-others">${rows}</ul>`
    + `<p class="settings-hint">Cancelling records the reason "${esc(offer.reason)}" on ${one ? 'it' : 'each'}.</p>`;
}

export function evalsPickOfferHtml(offer) {
  return evalsPickPlanHtml(offer, { did: 'You merged it.', then: one => `${one ? 'This candidate is' : 'These candidates are'} still open:` });
}

// What Pick as winner does, said before it does it. `shipAction` is the
// project's, as the candidate's Ship bar shows it.
export function evalsPickWinnerHtml(offer, shipAction) {
  const push = shipAction === 'merge-and-push' || shipAction === 'yeet';
  const did = shipAction === 'pr' ? 'Orc opens its pull request, as its Ship bar would.'
    : `Orc merges it to main${push ? ' and pushes it' : ''}, as its Ship bar would.`;
  return evalsPickPlanHtml(offer, { did, then: one => `Then it cancels ${one ? 'the candidate' : 'the candidates'} still open:` });
}
