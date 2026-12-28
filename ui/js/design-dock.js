// Figma beside the running app: what the Design tab puts in the QA browser when
// its Built side is switched to Real app. The bench draws Figma and the rulers
// round the app, and the app's own page (js/qa-inspector-agent.js) outlines and
// measures the same pair, so a part picked on either side is picked on both.
// The verdict stays the run's last check.
import { qaInPlace } from './qa-launch.js';
import { createBench } from './design-bench.js';
import { isOffLine, isSettled, verdictOf } from './design-talk.js';
import { safe } from './figma-actions.js';

// The Built side's switch, the same in the tab and beside the app.
const choice = (value, text, on) => `<button type="button" data-built="${value}" aria-pressed="${on}">${text}</button>`;
export const realAppHtml = app => `<div class="fd-seg" role="group" aria-label="What the built side shows">
    ${choice('picture', 'Picture', !app)}${choice('app', 'Real app', app)}</div>`;

function verdictHtml({ status, detail, lines }) {
  const [tone, says] = verdictOf(status);
  // Comments are the tab's to settle, so the line keeps to the measurements
  // unless they are what stands in the way.
  const parts = String(detail || '').split(' · ');
  const measured = parts.filter(part => !/\bcomments?\b/.test(part));
  const alone = status === 'fail' && !lines.some(line => isOffLine(line) && line.kind !== 'eye' && !isSettled(line));
  return `<p class="fd-verdict"><b class="${tone}">${says}</b>${safe((alone || !measured.length ? parts : measured).join(', '))}</p>`;
}

export async function mountDesignDock({ slot, signal, app, runId, slug, line }) {
  slot.setAttribute('aria-label', 'Design');
  slot.innerHTML = `<div class="fd fd-dock"><header class="fd-dock-top"><div class="fd-verdict-slot"></div>${realAppHtml(true)}</header>
    <p class="fd-note-line" role="status" hidden></p><section class="fd-stage"></section></div>`;
  const root = slot.firstElementChild;
  const note = root.querySelector('.fd-note-line');
  let frame = null;
  let origin = null;
  let placed = false;   // the page has said where the frame is, or that it is not there

  root.addEventListener('click', event => {
    if (event.target.closest('[data-built="picture"]')) qaInPlace()?.hide();
  }, { signal });

  const response = await fetch(`/api/figma/runs/${encodeURIComponent(runId)}/design`, { cache: 'no-store', signal });
  const body = await response.json().catch(() => null);
  frame = response.ok && body?.frames?.find(entry => entry.slug === slug);
  if (!frame?.built) throw new Error('The design could not be read from this run.');

  const bench = createBench(root.querySelector('.fd-stage'), {
    runId, signal, sides: ['figma'], keep: `${runId}:app`,
    onAim: (from, to) => app.tell({ type: 'aim', from, to }),
    onAlt: down => app.tell({ type: 'alt', down }),
    onGuides: guides => app.tell({ type: 'guides', ...guides }),
    onPan: (x, y) => app.tell({ type: 'scroll', x, y }),
    onLine: key => bench.revealComment(key),
  });
  bench.rule(app.edge);
  await bench.setFrames([frame]);
  if (signal.aborted) return null;
  bench.setLines({ lines: frame.lines.filter(entry => entry.kind === 'comment' && !isSettled(entry)).map((entry, index) => ({ ...entry, number: index + 1 })) });
  root.querySelector('.fd-verdict-slot').innerHTML = `<h2>${safe(frame.name)}</h2>${verdictHtml(frame)}`;
  if (line) bench.selectLine(line);

  function drawNote() {
    const from = 'Measurements here are from the last check.';
    let text = '';
    if (app.showing()) {
      if (!app.measurable()) text = `The running page can be measured in Orc.app. ${from}`;
      else if (placed && !origin) text = `${frame.name} is not on this page. Go to where it shows to measure it. ${from}`;
      else if (origin && bench.changedSince()) text = 'The app has changed since the last check, so the verdict may be out of date.';
    }
    note.hidden = !text;
    if (note.textContent !== text) note.textContent = text;
  }

  function changed() {
    if (app.showing()) bench.follow({ origin, ...app.size() });
    drawNote();
  }

  app.setDesign({ root: frame.nodeId, layers: frame.built.layers, guides: bench.guides() });
  return {
    changed,
    onDesign(message) {
      if (message.event === 'place') {
        origin = message.origin;
        placed = true;
        if (!origin) bench.setLive(null);
      } else if (message.event === 'layers') {
        bench.setLive(Object.keys(message.boxes).length ? message.boxes : null);
        // A page that loaded again has forgotten the pair.
        const [from, to] = bench.aim();
        if (from) app.tell({ type: 'aim', from, to });
      } else if (message.event === 'aim') bench.pick(message.from, message.to);
      else if (message.event === 'alt') bench.setAlt(message.down);
    },
  };
}
