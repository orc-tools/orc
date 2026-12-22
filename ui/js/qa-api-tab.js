// The QA window's API tab: every request the app's spec and collection files
// describe, under plain names, sent from a form. The same client fills the
// pane for an `api` QA step, already set to the step's request.
//
// Secret values never reach this page: a sign-in header names a secret in
// Orc's Secrets and the server fills it in when it sends.

import { secretStoreName } from './platform.js';

const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const SHORT = { DELETE: 'DEL', OPTIONS: 'OPT', PATCH: 'PATCH' };
const MODEL_KEY = 'orc-qa-api-draft-model';
const CHEVRON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
const CHEVRON_RIGHT = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4"/></svg>';
const SEARCH = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2L13.5 13.5"/></svg>';

function readModel() {
  // Before Draft offered families it saved a release, such as claude-haiku-5-5.
  try { return (localStorage.getItem(MODEL_KEY) || '').replace(/^claude-([a-z]+)-.*$/, '$1'); } catch { return ''; }
}
function saveModel(model) {
  try { localStorage.setItem(MODEL_KEY, model); } catch {}
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
function size(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// A path template's {names}, in order.
const pathNames = path => [...String(path || '').matchAll(/\{([^}/]+)\}/g)].map(match => match[1]);

// Does `path` (a real address) fit `template` (with {params})? Answers the
// values it fills in, or null.
export function matchPath(template, path) {
  const names = pathNames(template);
  const pattern = '^' + template.split(/\{[^}/]+\}/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([^/]+)') + '/?$';
  const match = new RegExp(pattern).exec(path);
  if (!match) return null;
  const values = {};
  names.forEach((name, index) => {
    let value;
    try { value = decodeURIComponent(match[index + 1]); } catch { value = match[index + 1]; }
    // An unfilled {name} is still a blank to fill, not the value "{name}".
    values[name] = /^\{[^}]*\}$/.test(value) ? '' : value;
  });
  return values;
}

// A body field as typed, turned into the JSON value its type asks for.
export function fieldValue(text, type) {
  if (type === 'integer' || type === 'number') {
    const number = Number(text);
    return text.trim() !== '' && Number.isFinite(number) ? number : text;
  }
  if (type === 'boolean') return text === 'true' ? true : text === 'false' ? false : text;
  if (type === 'object' || type === 'array') {
    try { return JSON.parse(text); } catch { return text; }
  }
  return text;
}

// Pretty JSON, with keys, strings and other values marked for colour.
export function highlightJson(text) {
  let html = '';
  let last = 0;
  const token = /"(?:\\.|[^"\\])*"(\s*:)?|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b|\btrue\b|\bfalse\b|\bnull\b/g;
  for (const match of text.matchAll(token)) {
    html += escapeHtml(text.slice(last, match.index));
    const word = match[0];
    if (match[1] !== undefined) html += `<span class="k">${escapeHtml(word.slice(0, word.length - match[1].length))}</span>${escapeHtml(match[1])}`;
    else html += `<span class="${word.startsWith('"') ? 's' : 'n'}">${escapeHtml(word)}</span>`;
    last = match.index + word.length;
  }
  return html + escapeHtml(text.slice(last));
}

// The request as a shell command. A secret shows as $NAME, never its value.
export function curlCommand(request, origin) {
  const quote = text => `'${String(text).replace(/'/g, `'\\''`)}'`;
  const parts = ['curl'];
  if (request.method !== 'GET') parts.push('-X', request.method);
  parts.push(quote((origin || 'http://localhost') + request.url));
  for (const header of request.headers) {
    if (header.secret) {
      // Everything from the spec stays inside single quotes, where the shell
      // runs nothing; only the variable itself is spliced in, double-quoted.
      const variable = `'"$${header.secret.replace(/[^A-Za-z0-9_]/g, '_')}"'`;
      const [before, after = ''] = (header.value || '{{secret}}').split('{{secret}}');
      parts.push('-H', quote(`${header.name}: ${before}`).slice(0, -1) + variable + quote(after).slice(1));
    } else parts.push('-H', quote(`${header.name}: ${header.value || ''}`));
  }
  if (request.body?.text) {
    if (request.body.contentType) parts.push('-H', quote('Content-Type: ' + request.body.contentType));
    parts.push('--data', quote(request.body.text));
  }
  return parts.join(' ');
}

export function createApiClient({ runId, chip = false }) {
  const element = document.createElement('div');
  element.className = 'qa-api';
  element.innerHTML = `<div class="qa-toolbar">
      ${chip ? '<span class="qa-kind api">API</span>' : ''}
      <div class="qa-url mono api-address">
        <select class="api-method-pick" aria-label="Method">${METHODS.map(method => `<option>${method}</option>`).join('')}</select>
        <span class="api-host"></span>
        <input class="api-path" aria-label="Path" spellcheck="false" autocomplete="off" placeholder="/path">
      </div>
      <div class="api-target" role="group" aria-label="Send to">
        <button type="button" data-target="pr" aria-pressed="true">This PR</button><button type="button" data-target="main" aria-pressed="false">Main</button>
      </div>
      <button type="button" class="qa-btn primary" data-act="send">Send</button>
    </div>
    <div class="api-askbar">
      <form class="api-ask">
        <input class="api-ask-field" aria-label="Describe a request" placeholder="Say what you want, such as the newest reports for one client" autocomplete="off">
        <select class="api-model" aria-label="Draft with"></select>
        <button type="submit" class="qa-btn">Draft</button>
      </form>
      <p class="api-filled" aria-live="polite"></p>
    </div>
    <div class="api-main">
      <nav class="api-list" aria-label="Requests">
        <label class="api-find">${SEARCH}<input type="search" aria-label="Search requests" autocomplete="off"></label>
        <p class="api-from"></p>
        <ul class="api-groups"></ul>
        <div class="api-folder"></div>
      </nav>
      <div class="api-work"></div>
    </div>`;
  const toolbar = element.querySelector('.qa-toolbar');
  const methodPick = element.querySelector('.api-method-pick');
  const hostLabel = element.querySelector('.api-host');
  const pathInput = element.querySelector('.api-path');
  const targetGroup = element.querySelector('.api-target');
  const sendButton = toolbar.querySelector('[data-act="send"]');
  const askForm = element.querySelector('.api-ask');
  const askField = element.querySelector('.api-ask-field');
  const modelPick = element.querySelector('.api-model');
  const draftButton = askForm.querySelector('button');
  const filledLine = element.querySelector('.api-filled');
  const findInput = element.querySelector('.api-find input');
  const fromLine = element.querySelector('.api-from');
  const groupList = element.querySelector('.api-groups');
  const folderBox = element.querySelector('.api-folder');
  const work = element.querySelector('.api-work');

  const state = {
    catalog: null, loadError: '', loadedAt: 0, loading: null,
    request: null, method: 'GET', path: '', pathValues: {}, query: [], headers: [], fields: [],
    fieldValues: {}, bodyText: '', bodyMode: 'fields', contentType: 'application/json',
    tab: 'params', target: 'pr', response: null, sending: false,
    search: '', only: null, open: new Set(), drafting: false, filled: '', filledError: false,
    adding: null, changing: null, folderEditing: false, folderError: '', stepKey: null, pending: null,
  };

  const requests = () => (state.catalog?.groups || []).flatMap(group => group.requests);
  const byId = id => requests().find(request => request.id === id);
  const savedSecret = name => (state.catalog?.secrets || []).includes(name);

  // ---------- the catalog ----------

  async function load(force) {
    if (state.loading) return state.loading;
    if (!force && state.catalog && Date.now() - state.loadedAt < 60000) return null;
    state.loading = (async () => {
      try {
        const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/qa/api`, { cache: 'no-store' });
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
        state.catalog = payload;
        state.loadedAt = Date.now();
        state.loadError = '';
        if (state.request) state.request = byId(state.request.id) || state.request;
        if (state.pending) { const pending = state.pending; state.pending = null; applyStep(pending); }
        else if (!state.request && !state.path) {
          const first = requests()[0];
          if (first) choose(first, false);
        }
      } catch (error) {
        state.loadError = `Orc could not read this project's API files. ${error.message || ''}`.trim();
      } finally {
        state.loading = null;
        render();
      }
    })();
    return state.loading;
  }

  async function post(body) {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/qa/api`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error || `That did not work (HTTP ${response.status}).`);
    return payload;
  }

  // ---------- the form ----------

  function choose(request, focus = true) {
    state.request = request;
    state.method = request.method;
    state.path = request.path;
    state.pathValues = {};
    for (const param of request.params || []) if (param.in === 'path') state.pathValues[param.name] = param.example || '';
    for (const name of pathNames(request.path)) if (!(name in state.pathValues)) state.pathValues[name] = '';
    state.query = (request.params || []).filter(param => param.in === 'query').map(param => ({
      name: param.name, value: '', enabled: true, required: param.required, description: param.description,
      example: param.example, enum: param.enum, known: true,
    }));
    state.headers = (request.headers || []).map(header => ({
      name: header.name, value: header.value || '', secret: header.secret || null, enabled: true,
      required: header.required, description: header.description, known: true,
    }));
    const body = request.body;
    state.contentType = body?.contentType || 'application/json';
    state.fields = body?.fields || [];
    state.fieldValues = {};
    state.bodyText = body?.example || '';
    state.bodyMode = state.fields.length ? 'fields' : 'json';
    state.tab = state.tab === 'body' && !body ? 'params' : state.tab;
    state.response = null;
    state.open.add(request.group);
    state.changing = state.adding = null;
    render();
    if (focus) work.querySelector('input:not([disabled])')?.focus();
  }

  // A request typed by hand: whatever path the address now holds.
  function custom(method, path) {
    state.request = null;
    state.method = method;
    state.path = path;
    state.pathValues = Object.fromEntries(pathNames(path).map(name => [name, '']));
    state.fields = [];
    state.fieldValues = {};
    state.bodyText = '';
    state.bodyMode = 'json';
    state.contentType = 'application/json';
    state.response = null;
  }

  function filledPath() {
    return state.path.replace(/\{([^}/]+)\}/g, (whole, name) => state.pathValues[name] ? encodeURIComponent(state.pathValues[name]) : whole);
  }

  function queryString() {
    const pairs = state.query.filter(row => row.enabled && row.name && row.value !== '');
    return pairs.length ? '?' + pairs.map(row => `${encodeURIComponent(row.name)}=${encodeURIComponent(row.value)}`).join('&') : '';
  }

  function bodyPayload() {
    if (['GET', 'HEAD'].includes(state.method)) return null;
    if (state.bodyMode === 'json') return state.bodyText.trim() ? { text: state.bodyText, contentType: state.contentType } : null;
    if (!state.fields.length) return null;
    const value = {};
    for (const field of state.fields) {
      const text = state.fieldValues[field.name];
      if (text !== undefined && text !== '') value[field.name] = fieldValue(text, field.type);
    }
    if (!Object.keys(value).length) return null;
    if (state.contentType === 'application/x-www-form-urlencoded') {
      return { text: new URLSearchParams(Object.entries(value).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])).toString(), contentType: state.contentType };
    }
    return { text: JSON.stringify(value, null, 2), contentType: 'application/json' };
  }

  function requestPayload() {
    return {
      action: 'send', target: state.target, method: state.method, path: state.path, pathParams: state.pathValues,
      // Only filled params go, as the address shows: an empty `?limit=` is
      // an answer of its own in many apps.
      query: state.query.filter(row => row.name && row.value !== '').map(({ name, value, enabled }) => ({ name, value, enabled })),
      headers: state.headers.filter(row => row.name).map(({ name, value, secret, enabled }) => ({ name, value, secret, enabled })),
      body: bodyPayload(),
    };
  }

  function syncAddress() {
    methodPick.value = state.method;
    // A select is as wide as its longest option; this one reads as the word.
    methodPick.style.width = `calc(${state.method.length}ch + 9px)`;
    hostLabel.textContent = (state.catalog?.targets?.[state.target]?.origin || '').replace(/^https?:\/\//, '');
    hostLabel.hidden = !hostLabel.textContent;
    if (document.activeElement !== pathInput) pathInput.value = filledPath() + queryString();
    for (const button of targetGroup.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.target === state.target));
    sendButton.disabled = state.sending || !state.path;
    sendButton.textContent = state.sending ? 'Sending…' : 'Send';
  }

  // The address typed by hand: its query fills the Params rows, and a path
  // that no longer fits the chosen request makes a request of its own.
  function readAddress() {
    const typed = pathInput.value.trim();
    if (!typed) return syncAddress();
    const [rawPath, rawQuery = ''] = typed.split(/\?(.*)/s);
    const path = rawPath.startsWith('/') ? rawPath : '/' + rawPath;
    if (path !== filledPath()) {
      const values = state.request && matchPath(state.request.path, path);
      if (values) state.pathValues = values;
      else {
        const match = requests().find(request => request.method === state.method && matchPath(request.path, path));
        if (match) { choose(match, false); state.pathValues = matchPath(match.path, path); }
        else custom(state.method, path);
      }
    }
    const seen = new Set();
    for (const [name, value] of new URLSearchParams(rawQuery)) {
      seen.add(name);
      const row = state.query.find(item => item.name === name);
      if (row) Object.assign(row, { value, enabled: true });
      else state.query.push({ name, value, enabled: true });
    }
    for (const row of state.query) if (!seen.has(row.name) && row.value !== '') row.value = '';
    render();
  }

  // ---------- an API step ----------

  function applyStep(api) {
    // A step may carry its query in the path as well as in `query`.
    const [path, inline = ''] = api.path.split(/\?(.*)/s);
    const query = { ...Object.fromEntries(new URLSearchParams(inline)), ...(api.query || {}) };
    const match = requests().find(request => request.method === api.method && matchPath(request.path, path));
    if (match) {
      choose(match, false);
      state.pathValues = matchPath(match.path, path);
    } else {
      custom(api.method, path);
      state.query = [];
      state.headers = [];
    }
    for (const [name, value] of Object.entries(query)) {
      const row = state.query.find(item => item.name === name);
      if (row) row.value = String(value);
      else state.query.push({ name, value: String(value), enabled: true });
    }
    if (api.body !== undefined) {
      const fields = new Set(state.fields.map(field => field.name));
      if (api.body && typeof api.body === 'object' && !Array.isArray(api.body) && Object.keys(api.body).every(key => fields.has(key))) {
        state.bodyMode = 'fields';
        state.fieldValues = Object.fromEntries(Object.entries(api.body).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
      } else {
        state.bodyMode = 'json';
        state.bodyText = typeof api.body === 'string' ? api.body : JSON.stringify(api.body, null, 2);
      }
    }
    state.tab = api.body !== undefined ? 'body' : 'params';
    state.filled = '';
    render();
  }

  // Shows a step's request, unless this step is already open: then what the
  // tester changed stays.
  function show(step) {
    const key = step.id + ':' + step.hash;
    if (state.stepKey === key) return;
    state.stepKey = key;
    if (!step.api) return;
    if (state.catalog) applyStep(step.api);
    else state.pending = step.api;
    load();
  }

  // ---------- Send ----------

  async function send() {
    readAddressIfFocused();
    if (state.sending || !state.path) return;
    const missing = state.headers.find(row => row.enabled && row.secret && !savedSecret(row.secret));
    if (missing) {
      state.tab = 'headers';
      state.response = { error: `${missing.secret} is not in your Secrets yet. Add it, or untick ${missing.name}.` };
      return render();
    }
    let payload;
    try { payload = requestPayload(); } catch (error) { state.response = { error: error.message }; return render(); }
    state.sending = true;
    state.response = null;
    render();
    try {
      state.response = await post(payload);
    } catch (error) {
      state.response = { error: error.message };
    } finally {
      state.sending = false;
      render();
    }
  }

  function readAddressIfFocused() {
    if (document.activeElement === pathInput) readAddress();
  }

  // ---------- Draft ----------

  async function draft() {
    const text = askField.value.trim();
    if (!text || state.drafting) return;
    state.drafting = true;
    state.filled = 'Drafting…';
    state.filledError = false;
    render();
    try {
      const result = await post({ action: 'draft', text, model: modelPick.value });
      const request = result.request && byId(result.request);
      if (request) {
        choose(request, false);
        for (const [name, value] of Object.entries(result.params || {})) {
          if (name in state.pathValues) state.pathValues[name] = value;
          const row = state.query.find(item => item.name === name);
          if (row) row.value = value;
        }
        if (result.body && Object.keys(result.body).length) {
          state.bodyMode = 'fields';
          state.fieldValues = Object.fromEntries(Object.entries(result.body).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
          state.tab = 'body';
        }
        const names = [...Object.keys(result.params || {}), ...Object.keys(result.body || {})];
        const list = names.map(name => `<span class="mono">${escapeHtml(name)}</span>`);
        const joined = list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list.at(-1) : list[0];
        state.filled = `Drafted <b>${escapeHtml(request.name)}</b>${joined ? ' with ' + joined : ''}. Nothing is sent until you press Send.`;
        state.only = result.candidates.length > 1 ? result.candidates : null;
      } else {
        state.only = result.candidates;
        state.filled = `${plural(result.candidates.length, 'request')} could fit. Pick one from the list.`;
      }
    } catch (error) {
      state.filled = escapeHtml(error.message);
      state.filledError = true;
    } finally {
      state.drafting = false;
      render();
    }
  }

  // ---------- rendering ----------

  function renderModels() {
    const models = state.catalog?.models || [];
    if (!models.length || modelPick.options.length === models.length) return;
    const saved = readModel();
    modelPick.innerHTML = models.map(model => `<option value="${escapeHtml(model.id)}">${escapeHtml(model.label)}</option>`).join('');
    modelPick.value = models.some(model => model.id === saved) ? saved : models[0].id;
  }

  function renderList() {
    const catalog = state.catalog;
    const all = requests();
    findInput.placeholder = `Search ${plural(all.length, 'request')}`;
    const sources = catalog?.sources || [];
    const errors = catalog?.errors || [];
    let from = '';
    if (state.loadError) from = `<span class="bad">${escapeHtml(state.loadError)}</span>`;
    else if (!catalog) from = 'Reading this project\'s API files…';
    else if (!sources.length) from = 'No OpenAPI, Bruno or Postman files in this checkout. Type a path above, or add a folder of collections below.';
    else if (sources.length === 1) from = `Read from <span class="mono">${escapeHtml(sources[0].path)}</span>.`;
    else from = `Read from ${plural(sources.length, 'file')}: ${sources.slice(0, 3).map(source => `<span class="mono">${escapeHtml(source.path)}</span>`).join(', ')}${sources.length > 3 ? ' and more' : ''}.`;
    if (errors.length) from += ` <span class="bad" title="${escapeHtml(errors.map(error => `${error.path}: ${error.message}`).join('\n'))}">${plural(errors.length, 'file')} could not be read.</span>`;
    fromLine.innerHTML = from;
    const words = state.search.toLowerCase().split(/\s+/).filter(Boolean);
    const fits = request => (!state.only || state.only.includes(request.id))
      && words.every(word => `${request.name} ${request.path} ${request.method} ${request.group}`.toLowerCase().includes(word));
    const filtering = Boolean(words.length || state.only);
    const groups = (catalog?.groups || []).map(group => ({ ...group, shown: group.requests.filter(fits) })).filter(group => group.shown.length);
    if (!state.open.size && groups[0]) state.open.add(groups[0].name);
    groupList.innerHTML = groups.map(group => {
      const open = filtering || state.open.has(group.name);
      return `<li><button type="button" class="api-group" data-group="${escapeHtml(group.name)}" aria-expanded="${open}">${open ? CHEVRON : CHEVRON_RIGHT}<span class="api-group-name">${escapeHtml(group.name)}</span><span class="api-count">${filtering ? group.shown.length : group.requests.length}</span></button>
        ${open ? `<ul class="api-reqs">${group.shown.map(request => `<li><button type="button" class="api-req${request.id === state.request?.id ? ' on' : ''}" data-request="${escapeHtml(request.id)}"${request.id === state.request?.id ? ' aria-current="true"' : ''} title="${escapeHtml(request.method + ' ' + request.path)}"><span class="api-method">${escapeHtml(SHORT[request.method] || request.method)}</span><span class="api-req-name">${escapeHtml(request.name)}</span></button></li>`).join('')}</ul>` : ''}</li>`;
    }).join('') + (state.only ? `<li><button type="button" class="qa-inline-link api-showall" data-act="show-all">Show every request</button></li>` : '')
      + (catalog && all.length && !groups.length ? '<li class="api-none">Nothing matches.</li>' : '');
    renderFolder();
  }

  function renderFolder() {
    const folder = state.catalog?.folder;
    if (!state.catalog) { folderBox.innerHTML = ''; return; }
    if (state.folderEditing) {
      folderBox.innerHTML = `<form class="api-folder-form" data-form="folder">
        <label>A folder of collections, such as a clone of a shared Bruno repo
          <input class="mono" name="folder" data-keep="folder" value="${escapeHtml(folder?.path || '')}" placeholder="~/Projects/api-requests" spellcheck="false" autocomplete="off"></label>
        <div><button type="submit" class="qa-btn">Save</button><button type="button" class="qa-btn quiet" data-act="folder-cancel">Cancel</button>${folder ? '<button type="button" class="qa-btn quiet" data-act="folder-clear">Remove</button>' : ''}</div>
        ${state.folderError ? `<p class="qa-error">${escapeHtml(state.folderError)}</p>` : ''}</form>`;
      return;
    }
    folderBox.innerHTML = folder
      ? `<p class="api-from">Also reads <span class="mono">${escapeHtml(folder.path)}</span>${folder.missing ? ' <span class="bad">, which is not on this computer</span>' : ''}. <button type="button" class="qa-inline-link" data-act="folder-edit">Change</button></p>`
      : '<p class="api-from"><button type="button" class="qa-inline-link" data-act="folder-edit">Add a folder of collections</button></p>';
  }

  function inputHtml(attrs, value, filled) {
    return `<input class="api-input mono${filled ? ' filled' : ''}" ${attrs} value="${escapeHtml(value)}" spellcheck="false" autocomplete="off">`;
  }

  function paramsHtml() {
    const rows = [];
    for (const name of pathNames(state.path)) {
      const param = state.request?.params?.find(item => item.name === name && item.in === 'path');
      rows.push(`<label class="mono" for="${id('path-' + name)}">${escapeHtml(name)}</label>${inputHtml(`id="${id('path-' + name)}" data-path-param="${escapeHtml(name)}" placeholder="${escapeHtml(param?.example || name)}"`, state.pathValues[name] || '', Boolean(state.pathValues[name]))}<small>Required. In the path.${param?.description ? ' ' + escapeHtml(param.description) : ''}</small>`);
    }
    state.query.forEach((row, index) => {
      const hint = [row.required ? 'Required.' : '', row.description || '', row.enum?.length ? 'One of ' + row.enum.slice(0, 6).join(', ') + '.' : ''].filter(Boolean).join(' ');
      rows.push(`<label class="mono" for="${id('q-' + index)}">${escapeHtml(row.name)}</label>${inputHtml(`id="${id('q-' + index)}" data-query="${index}" placeholder="${escapeHtml(row.example || '')}"${row.enum?.length ? ` list="${id('enum-' + index)}"` : ''}`, row.value, row.value !== '')}${row.enum?.length ? `<datalist id="${id('enum-' + index)}">${row.enum.map(value => `<option value="${escapeHtml(value)}">`).join('')}</datalist>` : ''}<small>${escapeHtml(hint)}</small>`);
    });
    rows.push(`${inputHtml(`aria-label="New query parameter name" data-new-query placeholder="Name"`, '', false)}<span class="api-input-hint">Type a name to add a parameter.</span><small></small>`);
    return `<div class="api-fields">${rows.join('')}</div>`;
  }

  const tick = (on, label, attrs) => `<input type="checkbox" class="api-tick" ${attrs} aria-label="${escapeHtml(label)}"${on ? ' checked' : ''}>`;

  function headerHint(row, index) {
    if (!row.enabled) return 'Not sent with this request.';
    if (state.changing === index) return '';
    if (row.secret && savedSecret(row.secret)) return `From your Secrets. <button type="button" class="qa-inline-link" data-act="change-secret" data-row="${index}">Change</button>`;
    if (row.secret) {
      const env = (state.catalog?.envFiles || []).find(file => file.names.includes(row.secret));
      return `Not in your Secrets yet. ${env ? `<button type="button" class="qa-inline-link" data-act="import-env" data-row="${index}" data-path="${escapeHtml(env.path)}">Copy it from ${escapeHtml(env.path.split('/').pop())}</button> or ` : ''}<button type="button" class="qa-inline-link" data-act="add-secret" data-row="${index}">${env ? 'type it' : 'Add it'}</button>`;
    }
    const saved = state.catalog?.secrets || [];
    return escapeHtml(row.description || '') + (saved.length ? ` <button type="button" class="qa-inline-link" data-act="change-secret" data-row="${index}">Use a secret</button>` : '');
  }

  function headerValue(row, index) {
    if (state.changing === index) {
      const saved = state.catalog?.secrets || [];
      return `<select class="api-input" data-secret-pick="${index}" aria-label="Fill ${escapeHtml(row.name)} from">
        <option value="">Type a value</option>${saved.map(name => `<option${name === row.secret ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('')}</select>`;
    }
    if (row.secret) {
      return `<div class="api-input api-secret-value"><span class="api-secret">${escapeHtml(row.secret)}</span><span aria-hidden="true">••••••••</span></div>`;
    }
    return inputHtml(`data-header-value="${index}" aria-label="${escapeHtml(row.name || 'Header')} value" placeholder="Value"`, row.value, false);
  }

  function headersHtml() {
    const rows = state.headers.map((row, index) => `<div class="api-hrow${row.enabled ? '' : ' off'}">
        ${tick(row.enabled, `Send ${row.name || 'this header'}`, `data-header-tick="${index}"`)}
        ${inputHtml(`data-header-name="${index}" aria-label="Header name" placeholder="Header"`, row.name, false)}
        ${headerValue(row, index)}
        <small>${headerHint(row, index)}</small></div>
        ${state.adding === index ? `<form class="api-addsecret" data-form="secret" data-row="${index}">
          <label>${escapeHtml(row.secret)}<input type="password" class="api-input mono" name="value" data-keep="secret" autocomplete="off" aria-label="Value of ${escapeHtml(row.secret)}"></label>
          <button type="submit" class="qa-btn">Save to Secrets</button><button type="button" class="qa-btn quiet" data-act="cancel-secret">Cancel</button>
          <small>Kept in the ${secretStoreName()}. Every project and run can use it.</small></form>` : ''}`).join('');
    return `<div class="api-hrows">${rows}<div class="api-hrow">${tick(false, 'New header', 'disabled')}${inputHtml('data-new-header aria-label="New header name" placeholder="Header"', '', false)}<div class="api-input api-blank">Value</div><small></small></div></div>`;
  }

  function bodyHtml() {
    if (['GET', 'HEAD'].includes(state.method)) return `<p class="api-quiet">A ${state.method} request has no body.</p>`;
    const switcher = `<div class="api-bodybar"><span>Sent as <span class="mono">${escapeHtml(state.bodyMode === 'json' ? 'application/json' : state.contentType)}</span></span>
      <div class="api-target" role="group" aria-label="Edit the body as"><button type="button" data-body-mode="fields" aria-pressed="${state.bodyMode === 'fields'}"${state.fields.length ? '' : ' disabled'}>Fields</button><button type="button" data-body-mode="json" aria-pressed="${state.bodyMode === 'json'}">JSON</button></div></div>`;
    if (state.bodyMode === 'json') return `${switcher}<textarea class="api-json mono" data-body-text spellcheck="false" aria-label="Request body">${escapeHtml(state.bodyText)}</textarea>`;
    return `${switcher}<div class="api-fields">${state.fields.map((field, index) => {
      const value = state.fieldValues[field.name] ?? '';
      const hint = [field.required ? 'Required.' : '', field.description || '', field.type && field.type !== 'string' ? `A ${field.type}.` : ''].filter(Boolean).join(' ');
      return `<label class="mono" for="${id('f-' + index)}">${escapeHtml(field.name)}</label>${inputHtml(`id="${id('f-' + index)}" data-field="${escapeHtml(field.name)}" placeholder="${escapeHtml(field.example || '')}"`, value, value !== '')}<small>${escapeHtml(hint)}</small>`;
    }).join('')}</div>`;
  }

  function answerHtml() {
    const response = state.response;
    if (state.sending) return '<div class="api-answer-head"><h3>Response</h3><span>Sending…</span></div><pre class="api-answer none">Waiting for the app to answer.</pre>';
    if (!response) return '<div class="api-answer-head"><h3>Response</h3><span>Not sent yet</span><button type="button" class="qa-inline-link" data-act="curl">Copy as curl</button></div><pre class="api-answer none">Press Send to see the answer here.</pre>';
    if (response.error) return `<div class="api-answer-head"><h3>Response</h3><b class="bad">Not sent</b><button type="button" class="qa-inline-link" data-act="curl">Copy as curl</button></div><pre class="api-answer none">${escapeHtml(response.error)}</pre>`;
    const ok = response.status < 400;
    const body = response.body || '';
    return `<div class="api-answer-head"><h3>Response</h3><b class="${ok ? 'ok' : 'bad'}">${escapeHtml(response.status)} ${escapeHtml(response.reason || '')}</b><span>${escapeHtml(response.ms)} ms</span><span>${size(response.bytes || 0)}${response.truncated ? ', cut short' : ''}</span><button type="button" class="qa-inline-link" data-act="curl">Copy as curl</button></div>
      <pre class="api-answer mono" tabindex="0" aria-label="Response body">${body ? (response.json ? highlightJson(body) : escapeHtml(body)) : '<span class="api-quiet">No body.</span>'}</pre>`;
  }

  const prefix = 'api-' + Math.random().toString(36).slice(2, 8) + '-';
  const id = name => prefix + name.replace(/[^A-Za-z0-9_-]/g, '_');

  function renderWork() {
    const request = state.request;
    const pathCount = pathNames(state.path).length;
    const paramCount = pathCount + state.query.length;
    const sent = state.headers.filter(row => row.enabled && row.name).length;
    const headerCount = state.headers.length ? (sent === state.headers.length ? String(sent) : `${sent} of ${state.headers.length}`) : '';
    const bodyCount = state.fields.length && state.bodyMode === 'fields' ? String(state.fields.length) : '';
    const tabButton = (key, label, count) => `<button type="button" role="tab" data-tab="${key}" aria-selected="${state.tab === key}">${label}${count ? `<span>${escapeHtml(count)}</span>` : ''}</button>`;
    const title = request ? `<div class="api-title"><h2>${escapeHtml(request.name)}</h2>${request.description ? `<p>${escapeHtml(request.description)}</p>` : ''}</div>`
      : `<div class="api-title"><h2>${state.path ? 'Your own request' : 'Pick a request'}</h2><p>${state.path ? 'Not in this project\'s API files.' : 'Choose one from the list, type a path above, or say what you want.'}</p></div>`;
    const keepScroll = work.querySelector('.api-answer')?.scrollTop || 0;
    work.innerHTML = `${title}
      <div class="api-tabs" role="tablist">${tabButton('params', 'Params', paramCount ? String(paramCount) : '')}${tabButton('headers', 'Headers', headerCount)}${tabButton('body', 'Body', bodyCount)}</div>
      <div class="api-tabpanel" role="tabpanel">${state.tab === 'headers' ? headersHtml() : state.tab === 'body' ? bodyHtml() : paramsHtml()}</div>
      ${answerHtml()}`;
    const answer = work.querySelector('.api-answer');
    if (answer && state.response && !state.sending) answer.scrollTop = keepScroll;
  }

  function render() {
    const focused = document.activeElement;
    const restore = focused && element.contains(focused) && focused !== pathInput && focused !== askField && focused !== findInput
      ? { selector: focusSelector(focused), start: focused.selectionStart, end: focused.selectionEnd } : null;
    // A Send or Draft that finishes while the person types a folder or a
    // secret rebuilds those forms; what they typed carries over.
    const typed = [...element.querySelectorAll('[data-keep]')].map(input => [input.dataset.keep, input.value]);
    renderModels();
    renderList();
    renderWork();
    syncAddress();
    filledLine.innerHTML = state.filled;
    filledLine.classList.toggle('bad', state.filledError);
    filledLine.hidden = !state.filled;
    draftButton.disabled = state.drafting || !requests().length;
    draftButton.textContent = state.drafting ? 'Drafting…' : 'Draft';
    for (const [key, value] of typed) {
      const input = element.querySelector(`[data-keep="${key}"]`);
      if (input) input.value = value;
    }
    if (restore?.selector) {
      const again = element.querySelector(restore.selector);
      if (again) {
        again.focus();
        try { if (restore.start != null) again.setSelectionRange(restore.start, restore.end); } catch {}
      }
    }
  }

  function focusSelector(node) {
    for (const key of ['request', 'group', 'tab', 'query', 'pathParam', 'field', 'headerName', 'headerValue', 'headerTick', 'bodyMode', 'secretPick', 'keep']) {
      if (node.dataset?.[key] !== undefined) return `[data-${key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${CSS.escape(node.dataset[key])}"]`;
    }
    if (node.dataset?.act) return `[data-act="${CSS.escape(node.dataset.act)}"]`;
    if (node.hasAttribute?.('data-new-query')) return '[data-new-query]';
    if (node.hasAttribute?.('data-new-header')) return '[data-new-header]';
    if (node.hasAttribute?.('data-body-text')) return '[data-body-text]';
    return null;
  }

  // ---------- events ----------

  methodPick.onchange = () => {
    readAddressIfFocused();
    const match = requests().find(request => request.method === methodPick.value && matchPath(request.path, filledPath()));
    if (match) {
      const values = matchPath(match.path, filledPath());
      choose(match, false);
      state.pathValues = values;
    } else {
      const path = state.path;
      custom(methodPick.value, path);
    }
    render();
  };
  pathInput.addEventListener('change', readAddress);
  pathInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); readAddress(); send(); }
    if (event.key === 'Escape') { pathInput.value = filledPath() + queryString(); pathInput.blur(); }
  });
  targetGroup.onclick = event => {
    const button = event.target.closest('[data-target]');
    if (!button) return;
    state.target = button.dataset.target;
    syncAddress();
  };
  sendButton.onclick = send;
  askForm.onsubmit = event => { event.preventDefault(); draft(); };
  modelPick.onchange = () => saveModel(modelPick.value);
  findInput.addEventListener('input', () => { state.search = findInput.value; renderList(); });
  findInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      const first = groupList.querySelector('[data-request]');
      if (first) { event.preventDefault(); choose(byId(first.dataset.request)); }
    }
  });

  element.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); send(); }
  });

  groupList.onclick = event => {
    const group = event.target.closest('[data-group]');
    const request = event.target.closest('[data-request]');
    if (request) return choose(byId(request.dataset.request));
    if (group) {
      const name = group.dataset.group;
      if (state.open.has(name)) state.open.delete(name); else state.open.add(name);
      renderList();
      groupList.querySelector(`[data-group="${CSS.escape(name)}"]`)?.focus();
    }
    if (event.target.closest('[data-act="show-all"]')) { state.only = null; renderList(); findInput.focus(); }
  };

  folderBox.addEventListener('click', event => {
    const act = event.target.closest('[data-act]')?.dataset.act;
    if (act === 'folder-edit') { state.folderEditing = true; state.folderError = ''; renderFolder(); folderBox.querySelector('input')?.focus(); }
    if (act === 'folder-cancel') { state.folderEditing = false; renderFolder(); }
    if (act === 'folder-clear') saveFolder('');
  });
  folderBox.addEventListener('submit', event => {
    event.preventDefault();
    saveFolder(event.target.elements.folder.value);
  });

  async function saveFolder(path) {
    try {
      const catalog = await post({ action: 'folder', path });
      state.catalog = catalog;
      state.loadedAt = Date.now();
      state.folderEditing = false;
      state.folderError = '';
      render();
    } catch (error) {
      state.folderError = error.message;
      renderFolder();
    }
  }

  work.addEventListener('input', event => {
    const target = event.target;
    const data = target.dataset;
    if (data.pathParam !== undefined) state.pathValues[data.pathParam] = target.value;
    else if (data.query !== undefined) state.query[+data.query].value = target.value;
    else if (data.field !== undefined) state.fieldValues[data.field] = target.value;
    else if (data.headerName !== undefined) state.headers[+data.headerName].name = target.value;
    else if (data.headerValue !== undefined) state.headers[+data.headerValue].value = target.value;
    else if (data.bodyText !== undefined) state.bodyText = target.value;
    else return;
    if (target.classList.contains('api-input') && data.headerName === undefined && data.headerValue === undefined) target.classList.toggle('filled', target.value !== '');
    syncAddress();
  });
  // A name typed in the empty last row makes a row of its own, and the
  // cursor moves on to its value.
  work.addEventListener('change', event => {
    const target = event.target;
    const name = target.value?.trim();
    if (target.hasAttribute('data-new-query') && name) {
      state.query.push({ name, value: '', enabled: true });
      render();
      work.querySelector(`[data-query="${state.query.length - 1}"]`)?.focus();
    } else if (target.hasAttribute('data-new-header') && name) {
      state.headers.push({ name, value: '', secret: null, enabled: true });
      render();
      work.querySelector(`[data-header-value="${state.headers.length - 1}"]`)?.focus();
    } else if (target.dataset.headerTick !== undefined) {
      state.headers[+target.dataset.headerTick].enabled = target.checked;
      render();
    } else if (target.dataset.secretPick !== undefined) {
      const row = state.headers[+target.dataset.secretPick];
      if (target.value) {
        if (!row.secret) row.value = '';
        row.secret = target.value;
      } else {
        row.secret = null;
        row.value = '';
      }
      state.changing = null;
      render();
    }
  });

  work.addEventListener('click', event => {
    const control = event.target.closest('button');
    if (!control) return;
    if (control.dataset.tab) {
      state.tab = control.dataset.tab;
      render();
      work.querySelector(`[data-tab="${state.tab}"]`)?.focus();
      return;
    }
    if (control.dataset.bodyMode) {
      const mode = control.dataset.bodyMode;
      if (mode === state.bodyMode) return;
      if (mode === 'json') {
        const body = bodyPayload();
        state.bodyText = body?.contentType === 'application/json' ? body.text : state.bodyText || '{\n  \n}';
      } else {
        try {
          const value = JSON.parse(state.bodyText || '{}');
          if (value && typeof value === 'object' && !Array.isArray(value)) {
            state.fieldValues = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
          }
        } catch {}
      }
      state.bodyMode = mode;
      return render();
    }
    const act = control.dataset.act;
    const index = Number(control.dataset.row);
    if (act === 'curl') copyCurl(control);
    else if (act === 'change-secret') { state.changing = index; render(); work.querySelector('[data-secret-pick]')?.focus(); }
    else if (act === 'add-secret') { state.adding = index; render(); work.querySelector('.api-addsecret input')?.focus(); }
    else if (act === 'cancel-secret') { state.adding = null; render(); }
    else if (act === 'import-env') importEnv(index, control.dataset.path);
  });

  work.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    if (form.dataset.form !== 'secret') return;
    const row = state.headers[+form.dataset.row];
    const value = form.elements.value.value;
    if (!value) return;
    try {
      const response = await fetch('/api/secrets', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: row.secret, value }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
      state.adding = null;
      await load(true);
    } catch (error) {
      state.response = { error: `Orc could not save ${row.secret}. ${error.message}` };
      render();
    }
  });

  async function importEnv(index, path) {
    const row = state.headers[index];
    try {
      await post({ action: 'import-env', path, name: row.secret });
      await load(true);
    } catch (error) {
      state.response = { error: error.message };
      render();
    }
  }

  async function copyCurl(control) {
    let payload;
    try { payload = requestPayload(); } catch { return; }
    const command = curlCommand({
      method: payload.method, url: filledPath() + queryString(),
      headers: payload.headers.filter(header => header.enabled), body: payload.body,
    }, state.catalog?.targets?.[state.target]?.origin);
    try {
      await navigator.clipboard.writeText(command);
      control.textContent = 'Copied';
    } catch {
      control.textContent = 'Could not copy';
    }
    setTimeout(() => { if (control.isConnected) control.textContent = 'Copy as curl'; }, 1600);
  }

  render();
  load();
  return {
    element, toolbar, show,
    refresh: () => load(),
    focus: () => (state.request ? sendButton : findInput).focus(),
    dispose() {},
  };
}
