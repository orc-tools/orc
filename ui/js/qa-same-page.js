// The same path on a different checkout, without switching QA sessions.
// A remote browser's loopback belongs to a different computer.
export const localPreviews = () => window.ORC_INSTANCE?.remote === false
  && !window.ORC_INSTANCE.linkView && !window.ORC_LINK_VIEW;

// Only forward plain route segments and known navigation values. In particular,
// never move userinfo, a free-text query, a signed URL or an OAuth fragment.
const sensitive = /(?:^|[-_])(?:auth|oauth2?|sso|saml|login|signin|sign-in|logout|invite|invitation|reset|password|secret|token|key|session|magic|verify|verification|callback|confirm|activation|unsubscribe|signed|blob|share|credential|recovery|impersonate|bearer|otp)s?(?:[-_]|$)/i;
const sections = /^(?:overview|details|settings|activity|history|comments|issues|files|design|code|preview|edit|list|grid)$/;

function pageFrom(raw) {
  const value = raw.trim();
  if (!/^(?:https?:\/\/[^/]|\/(?!\/))/i.test(value) || /[\\\s]/.test(value) || value.length > 8192) return null;
  let url;
  try { url = new URL(value, 'https://path.invalid'); } catch { return null; }
  const path = url.pathname;
  if (path.includes('//') || !/^\/[a-z0-9/_-]*$/i.test(path) || path.split('/').some(part =>
    sensitive.test(part) || /[a-z0-9]{17}/i.test(part) || /[A-Z]/.test(part) && /[a-z]/.test(part) && /\d/.test(part))) return null;
  const query = new URLSearchParams();
  for (const [key, val] of url.searchParams) {
    if ((key === 'page' && /^[1-9]\d{0,3}$/.test(val)) || (['tab', 'view'].includes(key) && sections.test(val))) query.set(key, val);
  }
  const hash = sections.test(url.hash.slice(1)) || /^#(?:section|comment|issue)-\d{1,9}$/.test(url.hash) ? url.hash : '';
  const route = path + (query.toString() ? '?' + query : '') + hash;
  return { route, origin: value.startsWith('/') ? null : url.origin,
    removed: Boolean(url.username || url.password || route !== path + url.search + url.hash) };
}

function serverUrl(row) {
  if (!row?.server || row.pending || row.controls?.pending || row.exists === false) return null;
  const { url, port } = row.server;
  if (!/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)(?::\d{1,5})?\/?$/i.test(url)) return null;
  let root;
  try { root = new URL(url); } catch { return null; }
  const number = Number(root.port || (root.protocol === 'https:' ? 443 : 80));
  if (!number || number === Number(location.port || (location.protocol === 'https:' ? 443 : 80)) || number === window.ORC_INSTANCE?.port) return null;
  // Orc reports a live named devd host with no port, never infer one from a branch.
  if (port !== number && !(port === null && root.hostname.endsWith('.localhost'))) return null;
  return root;
}

// Cookies ignore ports. Give each ordinary localhost preview its own loopback
// name, even on the third jump. Keep the QA run's own origin for the way back.
function destination(root, qa, page) {
  const target = new URL(root);
  if (root.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(root.hostname) && root.origin !== qa?.appOrigin) {
    target.hostname = `p${root.port || 80}.localhost`;
  }
  for (const origin of [qa?.origin, page.origin]) {
    if (origin && origin !== target.origin && new URL(origin).hostname === target.hostname) return null;
  }
  return target;
}

function choices(projects, qa, page) {
  const all = [];
  for (const project of projects) {
    if (project.hidden) continue;
    for (const row of [project.main, ...project.worktrees]) {
      const root = serverUrl(row);
      if (!root) continue;
      const target = destination(root, qa, page);
      if (target) all.push({ project, row, root, target });
    }
  }
  const owner = qa && projects.find(p => p.worktrees.some(w => w.run?.id === qa.runId));
  const source = qa?.appOrigin || page.origin;
  const known = owner || all.find(item => item.root.origin === source || item.target.origin === source)?.project;
  if (qa && !known) return [];
  const results = [];
  for (const { project, row, root, target } of all) {
    if (known && project !== known) continue;
    if (qa && (root.origin === qa.origin || target.origin === qa.origin) && page.route === qa.page?.route) continue;
    const main = row === project.main;
    const branch = row.branch || (main ? 'main' : row.run?.id);
    const here = qa && row.run?.id === qa.runId;
    const name = main ? 'Main' : here ? 'This run' : row.run?.title || branch;
    const id = JSON.stringify([project.key, row.path, row.run?.id, row.branch, root.origin, target.origin]);
    const url = target.origin + page.route;
    const choice = { id, project, name, branch, target, main, url };
    if (here) results.unshift(choice);
    else results.push(choice);
  }
  return results;
}

const icon = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
  <path d="M7 16H3V3h13v4M11 10h10v11H9v-3M5 13h10m-3-3 3 3-3 3"/></svg>`;

// The palette focuses the same field in QA. Only outside QA does it need
// its own input, and an explicit project choice for an unrecognized site.
export function openSamePage(qa) {
  if (!localPreviews() || document.getElementById('same-page')) return;
  if (!qa) {
    const address = document.querySelector('.qa-url input[role="combobox"]');
    if (address?.getClientRects().length) return address.focus();
  } else {
    qa.page = pageFrom(qa.shown);
  }
  const panel = document.createElement(qa ? 'div' : 'dialog');
  panel.id = 'same-page';
  panel.className = qa ? 'qa-switch-menu' : 'qa-pick';
  panel.innerHTML = `<div class="qa-pick-body" id="same-page-list" role="listbox" aria-label="Open this page on"></div>
    <div class="qa-pick-hints" role="status"></div>`;
  const list = panel.querySelector('.qa-pick-body');
  const hint = panel.querySelector('[role=status]');
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let projects, error, checking;
  let rows = [];
  let active = -1;
  let page = qa?.page;
  let input = qa?.input;
  function place() {
    if (!input.getClientRects().length) return close();
    const box = input.parentElement.getBoundingClientRect();
    panel.style.width = box.width + 'px';
    const below = innerHeight - box.bottom - 14;
    const above = box.top - 14;
    const up = below < panel.scrollHeight && above > below;
    panel.style.maxHeight = Math.min(360, up ? above : below) + 'px';
    panel.style.top = (up ? box.top - panel.offsetHeight - 6 : box.bottom + 6) + 'px';
    panel.style.left = Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8)) + 'px';
    qa.updateCutouts();
  }
  function close() {
    lifetime.abort();
    input.readOnly = false;
    input.removeAttribute('aria-activedescendant');
    input.removeAttribute('aria-controls');
    input.setAttribute('aria-expanded', 'false');
    if (!qa) panel.close();
    panel.remove();
    if (qa) qa.updateCutouts();
    else window.dispatchEvent(new Event('resize'));
  }
  function highlight(index, scroll = false) {
    active = index;
    input.removeAttribute('aria-activedescendant');
    for (const [i, node] of Array.from(list.querySelectorAll('[role=option]')).entries()) {
      node.classList.toggle('is-active', i === index);
      node.setAttribute('aria-selected', String(i === index));
      if (i === index) {
        input.setAttribute('aria-activedescendant', node.id);
        if (scroll) node.scrollIntoView({ block: 'nearest' });
      }
    }
  }
  function draw(message = '') {
    list.replaceChildren();
    rows = projects && page ? choices(projects, qa, page) : [];
    if (page?.removed && (!qa || rows.length)) {
      const notice = document.createElement('p');
      notice.className = 'qa-pick-note';
      notice.textContent = qa ? 'Branch previews use only ' + page.route : 'Removed private or unknown link details.';
      list.append(notice);
    }
    let previous;
    rows.forEach((row, index) => {
      if (row.project !== previous) {
        const group = document.createElement('div');
        group.className = 'qa-pick-group';
        group.textContent = qa ? 'Open this page on' : row.project.name;
        list.append(group);
        previous = row.project;
      }
      const option = document.createElement('div');
      option.className = 'qa-pick-opt is-run';
      option.id = 'same-page-' + index;
      option.setAttribute('role', 'option');
      option.dataset.track = 'Open same page';
      option.innerHTML = '<span class="qa-pick-label"></span><span class="qa-pick-desc"></span>';
      option.firstChild.textContent = row.name;
      const branch = row.branch?.toLowerCase() !== row.name?.toLowerCase() && row.branch;
      option.lastChild.textContent = [branch, row.target.host].filter(Boolean).join(' · ');
      option.title = row.url;
      if (qa) {
        const action = document.createElement('span');
        action.className = 'qa-pick-action';
        action.textContent = qa.tabs.pageAt(row.url) ? 'Switch to tab' : 'New tab';
        option.append(action);
      } else option.onpointermove = () => { if (active !== index) highlight(index); };
      option.onclick = () => choose(row);
      list.append(option);
    });
    if (!rows.length) {
      const note = document.createElement('p');
      note.className = 'qa-pick-note';
      if (error) note.textContent = error;
      else if (page === null) note.textContent = 'Branch previews need a plain page path.';
      else if (!page) note.textContent = 'Paste a link or enter a path to try it on a local branch.';
      else if (!projects) note.textContent = 'Finding running versions…';
      else note.textContent = 'No other local version is running.';
      list.append(note);
    }
    highlight(!qa && !message && rows.length && rows.every(row => row.project === rows[0].project) ? 0 : -1);
    hint.textContent = message || (qa ? '' : rows.length
      ? '↑ ↓ to choose · Enter to open in your browser' : 'Only the page path and known view options travel.');
    if (qa) place();
  }
  async function servers() {
    const response = await fetch('/api/servers', { cache: 'no-store', signal });
    if (!response.ok) throw new Error();
    return (await response.json()).projects;
  }
  function failed() {
    if (signal.aborted) return;
    error = 'Couldn’t check running branches. Reopen to try again.';
    projects = [];
    draw();
  }
  async function choose(row) {
    if (checking || !row || !localPreviews() || signal.aborted) return;
    checking = true;
    input.readOnly = true;
    panel.setAttribute('aria-busy', 'true');
    hint.textContent = 'Checking that the server is still running…';
    try {
      projects = await servers();
      if (signal.aborted || !localPreviews() || !input.getClientRects().length) return;
      const match = choices(projects, qa, page).find(item => item.id === row.id);
      if (!match) return draw('That server changed. Choose a running version again.');
      close();
      if (qa) {
        input.blur();
        qa.tabs.reveal('Browser', { path: match.url, preview: match.main ? 'Main' : match.branch });
      } else window.open(match.url, '_blank', 'noopener,noreferrer');
    } catch {
      failed();
    } finally {
      checking = false;
      if (!signal.aborted) input.readOnly = false;
      panel.removeAttribute('aria-busy');
    }
  }
  if (qa) {
    panel.dataset.qaCutout = '';
    panel.dataset.qaCutoutRadius = '10';
    qa.pane.append(panel);
    // Keep focus on Address through mousedown, or QA restores its original URL.
    panel.onmousedown = event => { if (event.button === 0) event.preventDefault(); };
    input.addEventListener('blur', close, { signal });
    window.addEventListener('resize', place, { signal });
    const resize = new ResizeObserver(place);
    resize.observe(input.parentElement);
    resize.observe(panel);
    signal.addEventListener('abort', () => resize.disconnect());
  } else {
    panel.setAttribute('aria-label', 'Same page');
    panel.insertAdjacentHTML('afterbegin', `<div class="qa-pick-field">${icon}
      <input autofocus type="text" role="combobox" aria-label="Page to open" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste a bug link or /path">
      <button type="button" aria-label="Close" data-track="Close same page">×</button></div>`);
    input = panel.querySelector('input');
    input.onpaste = event => {
      event.preventDefault();
      event.stopPropagation();
      if (checking) return;
      page = pageFrom(event.clipboardData.getData('text/plain'));
      input.value = page?.route || '';
      draw();
    };
    panel.querySelector('button').onclick = close;
    panel.oncancel = event => { event.preventDefault(); close(); };
    panel.onpointerdown = event => { if (event.target === panel) close(); };
    panel.onclose = () => { if (panel.isConnected) close(); };
    document.body.append(panel);
    panel.showModal();
    window.dispatchEvent(new Event('resize'));
  }
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'true');
  input.addEventListener('input', event => {
    // QA omits the default scheme when editing the current host.
    const value = qa && input.value.startsWith(qa.host + '/')
      ? qa.origin + input.value.slice(qa.host.length) : input.value;
    page = value ? pageFrom(value) : undefined;
    if (!qa && page && event.data?.length > 1) input.value = page.route;
    draw();
  }, { signal });
  // Keep normal address editing, Escape and Enter in QA. Only an explicit
  // keyboard selection (never a hover or a late server result) owns Enter.
  input.addEventListener('keydown', event => {
    if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (event.key === 'Enter' && (checking || rows[active])) choose(rows[active]);
    else if (rows.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      const next = event.key === 'ArrowDown' ? active + 1 : active > 0 ? active - 1 : rows.length - 1;
      highlight(next % rows.length, true);
    } else {
      if (qa && active !== -1 && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) highlight(-1);
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { signal, capture: true });
  window.addEventListener('hashchange', close, { signal });
  draw();
  servers().then(data => { if (!signal.aborted) { projects = data; draw(); } }).catch(failed);
}
