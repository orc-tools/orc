// The rows, switches and buttons Orc Connect's screens share, and how a
// control behaves while its change is on the way: it stays where you put it,
// locks so it can't be pressed twice, and says what is happening, then how it
// went, beside itself.
import { announce, esc } from './dom-text.js';

// How long a request is on screen before a press can answer it.
export const PRESS_AFTER_MS = 500;

export function drawPhoneQr(image, url) {
  return import('/vendor/orc-qr.min.js').then(mod => {
    const code = (mod.default || mod)(0, 'M');
    code.addData(url);
    code.make();
    image.src = code.createDataURL(6, 24);
  }).catch(() => { image.alt = 'Couldn’t draw the QR code. Try again.'; });
}

export function timeText(seconds) {
  return seconds ? new Date(typeof seconds === 'string' ? seconds : seconds * 1000).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }) : '';
}

export const clockText = seconds => new Date(seconds * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// tone is on, wait, bad or nothing. The words carry the state and the lamp repeats it.
export const connectState = (text, tone = '') => `<span class="connect-state"${tone ? ` data-tone="${tone}"` : ''}>${esc(text)}</span>`;

// A note's words, after the spinner while its change is on the way.
const noteText = (text, tone) => `${tone === 'busy' ? '<span class="status-spinner" aria-hidden="true"></span>' : ''}${esc(text)}`;

// One person, device or request: its name and state, what is known about it, then what can be done.
export function connectRow({ name, state = '', facts = [], error = '', extra = '', actions = '' }) {
  const known = facts.filter(Boolean).map(esc).join(' · ');
  return `<li class="device-row"><div class="device-row-text">
      <span class="device-row-title"><span class="device-name">${esc(name)}</span>${state}</span>
      ${known ? `<span class="settings-hint">${known}</span>` : ''}
      ${error ? `<span class="settings-note error">${esc(error)}</span>` : ''}
    </div>${extra}${actions ? `<div class="connect-row-actions">${actions}</div>` : ''}</li>`;
}
export const connectList = rows => `<ul class="device-list" role="list">${rows.join('')}</ul>`;

const partOf = node => node.closest('[data-part]')?.dataset.part;
const keyOf = ({ dataset }) => dataset.id ? `${dataset.action}:${dataset.id}` : dataset.action;

export class ConnectSurface {
  host = null;
  repaint = () => {};
  #pending = new Map();
  #notes = new Map();
  #painted = new WeakMap();
  #refocus = null;

  // A redrawn page mounts a new host, which shows what the last one was still waiting for.
  attach(host, repaint) {
    this.host = host;
    this.repaint = repaint;
  }

  pending(action) {
    return this.#pending.has(action);
  }

  button(action, label, { id = '', name = '', busy = '', primary = false, submit = false, locked = false } = {}) {
    const pending = this.#pending.get(id ? `${action}:${id}` : action);
    // Approve and Deny answer one request, so neither can follow the other.
    const waiting = locked || pending || (id && [...this.#pending.keys()].some(key => key.endsWith(`:${id}`)));
    return `<button type="${submit ? 'submit' : 'button'}" class="settings-btn-inline${primary ? ' connect-primary' : ''}" data-action="${esc(action)}"${id ? ` data-id="${esc(String(id))}"` : ''}${name ? ` aria-label="${esc(`${label} ${name}`)}"` : ''}${busy ? ` data-busy="${esc(busy)}"` : ''}${waiting ? ' disabled' : ''}>${esc(pending && busy ? busy : label)}</button>`;
  }

  // `hint` says what the switch does, and the line under it what it is doing now.
  switch(action, label, on, hint = '') {
    const pending = this.#pending.get(action);
    return `<div class="connect-setting"><orc-switch class="settings-check" data-action="${esc(action)}" label="${esc(label)}"${hint ? ` description="${esc(hint)}"` : ''}${(pending ? pending.on : on) ? ' checked' : ''}${pending ? ' disabled' : ''}></orc-switch>
      ${hint ? `<p class="settings-hint" aria-hidden="true">${esc(hint)}</p>` : ''}${this.note(action)}</div>`;
  }

  note(at, error = '') {
    const { text = '', tone = '' } = this.#notes.get(at) || { text: error || '', tone: error ? 'error' : '' };
    return `<p class="settings-note connect-note" data-note="${esc(at)}" data-tone="${tone}"${text ? '' : ' hidden'}>${noteText(text, tone)}</p>`;
  }

  say(at, text, tone = '') {
    if (text) this.#notes.set(at, { text, tone });
    else this.#notes.delete(at);
    const line = this.host?.querySelector(`[data-note="${CSS.escape(at)}"]`);
    if (line) {
      line.innerHTML = noteText(text, tone);
      line.dataset.tone = tone;
      line.hidden = !text;
    }
    if (text) announce(text);
  }

  // Runs one change. `at` names the note that reports it, `doing` and `done`
  // are its words, `failed` runs before an error shows, and work resolves once the server has answered.
  async run(control, work, { at = keyOf(control), doing = '', done = '', tone = 'ok', failed = () => {} } = {}) {
    const key = keyOf(control);
    if (this.#pending.has(key)) return false;
    const part = partOf(control);
    if (document.activeElement === control) this.#refocus = { part, key };
    this.#pending.set(key, { on: control.checked });
    // orc-switch reads the attribute alone: it has no disabled property.
    control.toggleAttribute('disabled', true);
    this.say(at, doing, 'busy');
    this.repaint({ adopt: control.localName === 'orc-switch' && part });
    let outcome = ['', ''];
    try {
      const said = await work();
      outcome = [typeof said === 'string' ? said : done, tone];
      return true;
    } catch (error) {
      await failed(error);
      outcome = [error.message, 'error'];
      return false;
    } finally {
      this.#pending.delete(key);
      if (control.isConnected) control.toggleAttribute('disabled', false);
      this.say(at, ...outcome);
      this.repaint({ force: part });
    }
  }

  // Writes one part of the page when it changed. `adopt` names the part whose
  // control already shows the change, so a switch finishes its slide, and
  // `force` the part a finished change left behind.
  paint(part, html, { adopt, force } = {}) {
    if (!part) return;
    const { part: name } = part.dataset;
    const changed = force === name || this.#painted.get(part) !== html;
    this.#painted.set(part, html);
    if (changed && adopt !== name) {
      const active = part.contains(document.activeElement) ? document.activeElement : null;
      if (active) this.#refocus = { part: name, key: active.dataset.action ? keyOf(active) : '' };
      part.innerHTML = html;
    }
    const lost = !document.activeElement || document.activeElement === document.body;
    if (this.#refocus?.part === name && lost) this.#focus(part);
  }

  #focus(part) {
    const same = [...part.querySelectorAll('[data-action]')].find(control => keyOf(control) === this.#refocus.key);
    if (same?.hasAttribute('disabled')) return;
    // The row went with its answer, so carry on from the heading above it.
    const target = same || part.querySelector('[tabindex="-1"]');
    this.#refocus = null;
    target?.focus({ preventScroll: true });
  }
}
