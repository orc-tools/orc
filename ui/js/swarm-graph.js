// Replay is a read-only projection of the board. It never posts or wakes a worker.
import { esc } from './core.js';

export function swarmBee(handle) {
  const colors = ['purple', 'accent', 'yellow', 'cyan', 'orange'];
  const hash = Array.from(handle).reduce((value, char) => (value * 37 + char.charCodeAt(0)) >>> 0, 0);
  const tint = handle === 'coordinator' ? 'orange' : colors[hash % colors.length];
  return `<svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true" class="swarm-bee-${tint}" shape-rendering="crispEdges">
    <path fill="var(--heading)" d="M7 2h4v2h2v3H9V5H7zM15 2h4v3h-2v2h-4V4h2z"/>
    <path fill="currentColor" d="M4 6h13v2h2v2h2v2h-2v2h-2v2H5v-2H3v-2H1V9h2V8h1z"/>
    <path fill="var(--panel)" d="M5 9h2v3H5zM9 6h2v10H9zM14 6h2v10h-2z"/>
    <path fill="var(--heading)" opacity=".5" d="M4 6h5v2H4zM11 7h3v2h-3z"/>
  </svg>`;
}

export function swarmFrame(posts, cursor, members, hideInactive) {
  const index = cursor === null ? posts.length - 1 : posts.findIndex(p => p.id === cursor);
  const post = posts[index];
  const edges = new Map();
  const names = new Set();
  for (const item of posts.slice(0, index + 1)) {
    names.add(item.author);
    for (const name of item.mentions) {
      names.add(name);
      const key = `${item.author}:${name}`;
      const edge = edges.get(key) || { from: item.author, to: name, count: 0 };
      edge.count++;
      edge.selected = item.id === post.id;
      edges.set(key, edge);
    }
  }
  if (!hideInactive) for (const member of members) names.add(member.handle);
  const handles = [...names];
  if (names.has('coordinator')) {
    handles.splice(handles.indexOf('coordinator'), 1);
    handles.unshift('coordinator');
  }
  return { index, post, edges: [...edges.values()], handles };
}

// A short team fits in a diamond. Longer rosters grow down two sides
// instead of shrinking the labels as the swarm grows.
function drawFrame({ edges, handles, post }) {
  const height = 326 + Math.max(0, Math.ceil((handles.length - 4) / 2)) * 66;
  const nodes = new Map();
  const pills = handles.map((name, i) => {
    const last = i === handles.length - 1 && handles.length !== 3;
    const side = i === 0 || last ? 0 : i % 2 ? -1 : 1;
    const w = Math.min(204, 43 + name.length * 8.5);
    const x = 250 + side * (234 - w / 2);
    const y = i === 0 ? (handles.length === 1 ? 163 : 36) : last ? height - 39
      : 36 + Math.ceil(i / 2) * (height - 75) / (Math.ceil((handles.length - 2) / 2) + 1);
    nodes.set(name, { x, y, w });
    const label = name.length > 17 ? name.slice(0, 16) + '…' : name;
    const lit = post.mentions.length && (post.author === name || post.mentions.includes(name));
    return `<g transform="translate(${x} ${y})" class="swarm-node${lit ? ' is-selected' : ''}">
      <title>${esc(name)}</title>
      <rect x="${-w/2}" y="-17" width="${w}" height="34" rx="17"/>
      <g transform="translate(${9-w/2} -9)">${swarmBee(name)}</g>
      <text x="12" y="5">${esc(label)}</text>
    </g>`;
  });
  const arrows = edges.map(({ from, to, count, selected }) => {
    const a = nodes.get(from);
    const b = nodes.get(to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const bend = Math.min(32, length / 7);
    const cx = (a.x + b.x) / 2 + bend * dy / length;
    const cy = (a.y + b.y) / 2 - bend * dx / length;
    // Intersect the ray toward the curve control point with each pill.
    function end(node) {
      const scale = 1 / Math.max(Math.abs(cx - node.x) / (node.w / 2 + 4), Math.abs(cy - node.y) / 21);
      return [node.x + (cx - node.x) * scale, node.y + (cy - node.y) * scale];
    }
    const [x1,y1] = from === to ? [a.x - 12, a.y - 18] : end(a);
    const [x2,y2] = from === to ? [a.x + 12, a.y - 18] : end(b);
    const curve = from === to ? `C${x1-22} ${y1-20} ${x2+22} ${y2-20}` : `Q${cx} ${cy}`;
    const weight = Math.min(7, 1.7 * Math.sqrt(count)) + (selected ? .8 : 0);
    const labelX = (x1 + x2 + 2 * cx) / 4 + (Math.abs(dx) < 8 ? 12 : 0);
    const labelY = from === to ? a.y - 24 : (y1 + y2 + 2 * cy) / 4 - 7;
    return `<g class="swarm-edge${selected ? ' is-selected' : ''}">
      <path d="M${x1} ${y1} ${curve} ${x2} ${y2}" stroke-width="${weight}" marker-end="url(#swarm-${selected ? 'selected' : 'arrow'})"/>
      ${count > 1 ? `<text x="${labelX}" y="${labelY}">${count}</text>` : ''}
    </g>`;
  });
  const description = edges.map(edge => `${edge.from} to ${edge.to}, ${edge.count}`).join('. ');
  return `<svg class="swarm-diagram${handles.length <= 4 ? ' is-compact' : ''}" viewBox="0 0 500 ${height}" role="img" aria-label="${esc(description || 'No mentions yet')}">
    <defs>${['arrow', 'selected'].map(key => `<marker id="swarm-${key}" markerWidth="9" markerHeight="9" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 9 4 0 8z"/></marker>`).join('')}</defs>
    ${arrows.join('')}${pills.join('')}
  </svg>`;
}

const playIcon = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2v12l10-6z"/></svg>';
const pauseIcon = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2h3v12H4zM9 2h3v12H9z"/></svg>';

export function mountSwarmGraph(pane, { signal, caption, onReveal }) {
  pane.innerHTML = `
    <div class="swarm-player">
      <button type="button" data-first aria-label="Beginning"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2 2h2v12H2zM13 2 5 8l8 6z"/></svg></button>
      <button type="button" data-prev aria-label="Previous post"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m10 3-5 5 5 5"/></svg></button>
      <button type="button" data-play aria-label="Play">${playIcon}</button>
      <button type="button" data-next aria-label="Next post"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m6 3 5 5-5 5"/></svg></button>
      <input type="range" min="1" value="1" aria-label="Replay position">
      <button type="button" data-live>Live</button>
    </div>
    <div class="swarm-options">
      <span data-position role="status"></span>
      <label><input type="checkbox" data-hide-inactive checked> Hide inactive</label>
      <orc-select aria-label="Replay speed" value="1"></orc-select>
    </div>
    <div data-history class="swarm-history" hidden></div>
    <div data-frame></div>
    <div class="swarm-legend">
      <span><svg width="24" height="8"><path d="M0 4h22" stroke="var(--accent)" stroke-width="2"/><circle cx="12" cy="4" r="3.5" fill="var(--accent)"/></svg>Selected post</span>
      <span><svg width="24" height="8"><path d="M0 4h21" stroke="var(--muted)" stroke-width="3" marker-end="url(#swarm-arrow)"/></svg>Thicker arrows mean more mentions</span>
    </div>
    <div class="swarm-caption"></div>`;
  const find = selector => pane.querySelector(selector);
  const play = find('[data-play]');
  const slider = find('[type="range"]');
  const hide = find('[data-hide-inactive]');
  const speed = find('orc-select');
  speed.replaceChildren(...[.5, 1, 2, 4].map(n => new Option(`${n}×`, String(n), n === 1, n === 1)));
  speed.value = '1';
  speed.syncCustomSelect?.();
  let posts = [];
  let members = [];
  let loaded = false;
  let cursor = null;
  let timer = 0;
  let lastFrame = '';
  let lastPost = null;
  let index = -1;

  function stopMotion() {
    for (const dot of pane.querySelectorAll('.swarm-flight')) {
      for (const animation of dot.getAnimations()) animation.cancel();
    }
  }

  function pause() {
    clearInterval(timer);
    timer = 0;
    stopMotion();
  }

  function trace({ edges, post }, incoming) {
    const paths = new Map();
    const moving = !document.documentElement.hasAttribute('data-animations-off')
      && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dotOn = (path, distance) => {
      const point = path.getPointAtLength(distance);
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '5');
      dot.setAttribute('transform', `translate(${point.x} ${point.y})`);
      dot.classList.add('swarm-flight');
      path.parentElement.append(dot);
      return dot;
    };
    // A poll can bring several posts. Each gets one trip per recipient, even
    // when two of them travel the same arrow. Only the selected marker stays.
    const steps = moving && post.id !== lastPost ? [...incoming, post] : [];
    pane.querySelectorAll('.swarm-edge path').forEach((path, i) => {
      const edge = edges[i];
      paths.set(`${edge.from}:${edge.to}`, path);
      if (edge.selected && !steps.length) dotOn(path, path.getTotalLength() / 2);
    });
    steps.forEach((item, index) => {
      for (const recipient of item.mentions) {
        const path = paths.get(`${item.author}:${recipient}`);
        const length = path.getTotalLength();
        const dot = dotOn(path, length / 2);
        const frames = Array.from({ length: 25 }, (_, i) => {
          const { x, y } = path.getPointAtLength(length * i / 24);
          return { transform: `translate(${x}px, ${y}px)` };
        });
        const flight = dot.animate(frames, {
          duration: 850 / Number(speed.value || 1), delay: index * Math.min(160, 1000 / steps.length), fill: 'backwards',
        });
        if (item !== post) {
          flight.onfinish = flight.oncancel = () => dot.remove();
        }
      }
    });
  }

  function render(incoming = []) {
    const frame = swarmFrame(posts, cursor, members, hide.checked);
    const { post } = frame;
    index = frame.index;
    const expired = cursor !== null && !post;
    if (expired) pause();
    slider.max = String(Math.max(posts.length, 1));
    slider.value = String(index + 1);
    slider.disabled = posts.length < 2;
    find('[data-first]').disabled = !posts.length || index === 0;
    find('[data-prev]').disabled = index <= 0;
    find('[data-next]').disabled = index >= posts.length - 1;
    play.disabled = posts.length < 2;
    const label = timer ? 'Pause' : 'Play';
    if (play.getAttribute('aria-label') !== label) {
      play.setAttribute('aria-label', label);
      play.innerHTML = timer ? pauseIcon : playIcon;
    }
    find('[data-live]').setAttribute('aria-pressed', String(cursor === null));
    const history = find('[data-history]');
    history.hidden = !posts.length || posts[0].seq === 1;
    history.textContent = history.hidden ? '' : `Saved history starts at #${posts[0].seq}.`;
    const position = find('[data-position]');
    const status = post ? `<strong>Post ${index + 1} of ${posts.length}</strong> · ${timer ? 'Playing' : cursor === null ? 'Live' : 'Paused'}`
      : expired ? 'Post no longer saved. Jump to Live.' : loaded ? 'No posts to replay yet.' : 'Loading board…';
    if (position.innerHTML !== status) position.innerHTML = status;
    const key = JSON.stringify([frame.handles, frame.edges, post?.id, post?.text, post?.seq]);
    if (key === lastFrame) return;
    stopMotion();
    lastFrame = key;
    find('[data-frame]').innerHTML = post ? drawFrame(frame) : '';
    find('.swarm-caption').innerHTML = post ? caption(post) : '';
    find('.swarm-legend').hidden = !post;
    if (post) trace(frame, incoming);
    lastPost = post?.id;
  }

  function seek(i) {
    pause();
    cursor = posts[i]?.id ?? null;
    render();
  }

  function start() {
    pause();
    if (index < 0 || index >= posts.length - 1) cursor = posts[0].id;
    timer = setInterval(() => {
      cursor = posts[index + 1]?.id ?? cursor;
      if (index + 1 >= posts.length - 1) pause();
      render();
    }, 1400 / Number(speed.value || 1));
    render();
  }

  find('[data-first]').addEventListener('click', () => seek(0), { signal });
  find('[data-prev]').addEventListener('click', () => seek(index - 1), { signal });
  find('[data-next]').addEventListener('click', () => seek(index + 1), { signal });
  find('[data-live]').addEventListener('click', () => seek(-1), { signal });
  play.addEventListener('click', () => timer ? seek(index) : start(), { signal });
  slider.addEventListener('input', () => seek(Number(slider.value) - 1), { signal });
  speed.addEventListener('change', () => { if (timer) start(); }, { signal });
  hide.addEventListener('change', () => render(), { signal });
  find('.swarm-caption').addEventListener('click', event => {
    if (event.target.closest('[data-reveal]') && posts[index]) {
      cursor = posts[index].id;
      onReveal(cursor);
    }
  }, { signal });
  return {
    pause,
    update(next, roster, ready) {
      const previous = cursor === null ? next.findIndex(item => item.id === lastPost) : -1;
      posts = next;
      members = roster;
      loaded = ready;
      render(previous < 0 ? [] : next.slice(previous + 1, -1));
    },
  };
}
