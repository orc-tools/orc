import { back, e, icon, relative } from './rules.js';

export const diffHtml = diff => `<pre>${diff.split('\n').map(line =>
  `<span class="${line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : ''}">${e(line)}</span>`).join('')}</pre>`;

function repair(row) {
  const event = row.event;
  const title = row.pushed ? 'Fix pushed' : row.stale ? 'Checks changed' : row.verified ? 'CI fix ready' : 'CI investigation';
  const canPush = row.verified && !event.fork && !row.pushed && !row.stale && !row.dismissed;
  return `<article><header class="head"><h2><i class="dot"></i>${title} for ${e(event.repo)} #${event.number}</h2>
    <span>CI failed ${relative(event.jobs?.[0]?.at || row.at)}</span></header>
    <div class="summary"><p>${e(row.result)}</p>
    <div class="proof">${row.verified ? `<strong class="good">${icon('ran')} Verified locally</strong>
      <span>Passed on base · Failed on <code>${e(event.sha.slice(0,7))}</code></span>` : e(row.classification)}</div>
    ${(row.proof || []).map(proof => `<details><summary>${e(proof.argv.join(' '))}</summary>
      ${['base','before','after'].filter(key => proof[key]).map(key => `<strong>${key} · ${e(proof[key].verdict)}</strong><pre>${e(proof[key].output)}</pre>`).join('')}</details>`).join('')}</div>
    ${row.diff ? `<details class="patch" open><summary>Inspect fix <code>${e(row.commit.slice(0,7))}</code></summary>${diffHtml(row.diff)}</details>` : ''}
    ${canPush ? `<footer><button class="primary" data-act="push" data-rule="${e(row.rule)}" data-event="${e(row.id)}" data-commit="${e(row.commit)}">
      ${event.main ? 'Push fix branch' : 'Push fix to #' + event.number}</button><span>Pushes <code>${e(row.commit.slice(0,7))}</code> to <code>${e(row.target)}</code>. Orc keeps watching CI.</span></footer>` : ''}
    ${event.fork ? '<footer>Push is unavailable for a fork.</footer>' : ''}</article>`;
}

function evidence(row) {
  const {comment, status, check, latest, reason} = row;
  const failed = status === 'reproduced';
  const video = latest?.video;
  const draft = failed ? 'I can still reproduce this on the latest revision. ' : 'Could you clarify how this change addresses my concern? ';
  return `<li><span class="${failed ? 'alive' : 'notice'}">${failed ? 'Still reproducible' : 'Needs judgement'}</span>
    <p>${e(comment.text)}${reason ? `<small>${e(reason)}</small>` : ''}</p>
    <div class="reply">
    ${video ? `<details><summary>Replay video</summary><video controls preload="none" src="/api/automations/media/${e(video)}"></video></details>` : ''}
    ${check ? `<details><summary>View check and evidence</summary><pre>${e(check.code)}\n${e(latest.output)}</pre></details>` : ''}
    <details><summary>Draft follow-up</summary><textarea aria-label="Follow-up draft">${e(draft + comment.text)}</textarea></details>
    </div></li>`;
}

function review(row) {
  const {event, checks, files} = row;
  const outstanding = checks.filter(c => c.status !== 'fixed');
  const fail = outstanding.filter(c => c.status === 'reproduced').length;
  const tests = checks.filter(c => c.check);
  return `<article><header class="head"><h2><i class="dot"></i>${event.requested ? 'Re-review requested' : 'Review checks'} on ${e(event.repo)} #${event.number}</h2>
    <span>${e(event.author)} · ${relative(row.at)}</span></header>
    <div class="summary"><p class="totals"><strong class="good">${e(row.result)}</strong><span>${fail} still reproducible</span>
    <span>${outstanding.length - fail} need judgement</span></p></div>
    <ul class="concerns">${outstanding.map(evidence).join('')}</ul>
    <footer class="review-foot">
      ${row.reviewed ? `<details class="changes"><summary>${files.length} files changed since your review</summary>
        <ul>${files.map(f => `<li><code>${e(f)}</code></li>`).join('')}</ul>
        <a class="link" target="_blank" rel="noopener" href="${e(event.url)}/files/${e(row.reviewed)}..${e(event.sha)}">View new changes</a></details>` : ''}
      ${row.qa ? `<button data-act="qa" data-rule="${e(row.rule)}" data-event="${e(row.id)}">Open local QA</button>` : ''}
      ${tests.length ? `<details class="changes"><summary>Propose a regression test</summary>
        ${tests.map(c => `<p>${e(c.comment.text)}</p><pre>${e(c.check.code)}</pre>
          <button data-act="regression" data-rule="${e(row.rule)}" data-event="${e(row.id)}" data-index="${checks.indexOf(c)}">Start test proposal</button>`).join('')}</details>` : ''}
    </footer></article>`;
}

export function decisions(data, id) {
  const rows = data.rules.flatMap(r => r.history.filter(h => (id ? h.id === id : h.needs) && (h.checks || h.classification)));
  return `<div class="stage decisions">${back}${rows.map(row => row.checks ? review(row) : repair(row)).join('') ||
    '<p>No pending PR decisions.</p>'}</div>`;
}
