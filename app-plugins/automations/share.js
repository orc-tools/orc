// The window that exports automations as a zip: what somebody else is asked for, what is sent, and the vault behind them.
import { esc } from '/js/core.js';
import { askAutomations } from '/js/laid-out-notice.js';
import { toast } from '/js/toast.js';
import { listed } from './offer.js';
import { fold } from './rules.js';

const POLL_MS = 4000;
// The cleaned page as it will arrive. It can't run, load or send anything from here.
const LOCKED = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">';

function save(name, body) {
  const link = document.createElement('a'), bytes = Uint8Array.from(atob(body), letter => letter.charCodeAt(0));
  link.href = URL.createObjectURL(new Blob([bytes], {type:'application/zip'}));
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

const tick = (attrs, on, words, small = '', off = false) =>
  `<label class="share-tick"><input type="checkbox" ${attrs} ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${words}${small ? `<small>${small}</small>` : ''}</span></label>`;

function vaultHtml({slug, name, ready, page, clean}, included, approved) {
  const head = tick(`data-vault="${esc(slug)}"`, included, `Include the page of ${esc(name)}`,
    ready ? 'It’s still the template Orc makes, so nothing of yours is in it.' : !page ? 'This vault has no page yet, so there is nothing to include.'
      : 'Never its notes. A run takes anything personal out of a copy, and you look at it before it’s saved.', !ready && !page);
  if (!included || ready) return head;
  const run = clean && `<a href="#${esc(clean.run)}" target="_blank" rel="noopener">Open the run</a>`;
  const again = '<orc-button variant="ghost" size="compact" data-clean="' + esc(slug) + '">';
  if (!clean) return `${head}<div class="share-clean">${again}Clean a copy</orc-button></div>`;
  if (clean.state === 'working') return `${head}<div class="share-clean"><p role="status">A run is cleaning a copy of the page. This window can stay open or be closed. ${run}</p></div>`;
  if (clean.state === 'stopped') return `${head}<div class="share-clean"><p>The run stopped before it had a clean page. ${run}</p>${again}Clean it again</orc-button></div>`;
  return `${head}<div class="share-clean"><iframe class="share-page" title="The cleaned page" sandbox="" srcdoc="${esc(LOCKED + clean.page)}"></iframe>
    ${clean.still.length ? `<p class="share-still">The page still says ${listed(clean.still.map(one => `“${esc(one)}”`))}. Clean it again, or leave it out.</p>` : ''}
    ${clean.look.length ? `<p>Check that these are fine to share:</p><ul class="share-look">${clean.look.map(one => `<li>${esc(one)}</li>`).join('')}</ul>` : ''}
    <details class="share-words" data-fold="files ${esc(slug)}"><summary>${fold}Read ${Object.keys(clean.files).length === 1 ? 'the file' : `the ${Object.keys(clean.files).length} files`} behind it</summary>${
      Object.entries(clean.files).map(([path, text]) => `<h4>${esc(path)}</h4><pre tabindex="0">${esc(text)}</pre>`).join('')}</details>
    ${clean.still.length ? '' : tick(`data-approve="${esc(clean.seal)}"`, approved.has(clean.seal), 'I’ve looked at this page and it’s fine to share')}
    <div class="share-row">${again}Clean it again</orc-button>${run}</div></div>`;
}

let open = null;
export async function openShare(rules, chosen, signal) {
  open?.close();
  const dialog = open = document.createElement('orc-dialog'), turn = new AbortController();
  dialog.className = 'share-dialog';
  dialog.setAttribute('heading', 'Export automations');
  dialog.innerHTML = `<div class="share"><p>Makes a zip that a colleague drops on Orc to add these to theirs.</p>
    <fieldset class="share-group"><legend>Automations</legend><div data-rules></div></fieldset><div class="share" data-body><p role="status">Looking for what is yours…</p></div></div>
    <p class="share-note" role="alert" data-note hidden></p>
    <div slot="footer" class="share-actions"><orc-button variant="ghost" data-share="close">Cancel</orc-button><orc-button variant="primary" data-share="save" disabled>Save zip</orc-button></div>`;
  const find = selector => dialog.querySelector(selector), saving = find('[data-share=save]');
  const ids = new Set(chosen), keep = new Set(), vaults = new Set(), approved = new Set();
  let found = null, asked = 0, timer, busy = false;
  const say = words => { find('[data-note]').textContent = words; find('[data-note]').hidden = !words; };
  const chosenNow = () => ({ids:[...ids], keep:[...keep], vaults:[...vaults]});
  signal.addEventListener('abort', () => dialog.close(), {signal:turn.signal});
  dialog.addEventListener('close', () => {
    turn.abort();
    clearTimeout(timer);
    dialog.remove();
    if (open === dialog) open = null;
  }, {once:true});

  // The vaults that go in and still wait for a clean copy, or for a look at it.
  const waits = () => found.vaults.some(({slug, ready, clean}) => vaults.has(slug) && !ready && !(clean?.state === 'ready' && !clean.still.length && approved.has(clean.seal)));
  const settle = () => saving.toggleAttribute('disabled', busy || !found || waits());
  function draw() {
    const at = dialog.contains(document.activeElement) && document.activeElement.closest('[data-spot]')?.dataset.spot, unfolded = [...dialog.querySelectorAll('.share-words[open]')].map(one => one.dataset.fold);
    const linked = new Set(found?.automations.filter(rule => rule.linked).map(rule => rule.id));
    find('[data-rules]').innerHTML = rules.map(({id, title}) => tick(`data-rule="${esc(id)}" data-spot="rule ${esc(id)}"`, ids.has(id) || linked.has(id), esc(title),
      linked.has(id) ? 'Goes too, because a button in another one starts it.' : '', linked.has(id))).join('');
    if (found) {
      find('[data-body]').innerHTML = `${found.asks.length ? `<fieldset class="share-group"><legend>They’re asked for their own</legend><p class="share-small">Yours stays here. Tick one to send it as it is.</p>
        ${found.asks.map(({key, label, value, kept, used}) => tick(`data-keep="${esc(key)}" data-spot="keep ${esc(key)}"`, kept, `${esc(label)}: <strong>${esc(value)}</strong>`,
          `${kept ? 'Sent as it is' : 'Not sent'}. Used in ${esc(listed(used))}.`)).join('')}</fieldset>` : ''}
        ${found.vaults.length ? `<fieldset class="share-group"><legend>Vault</legend><p class="share-small">The zip always says how to make ${found.vaults.length === 1 ? 'the vault' : 'the vaults'}, and Orc offers to.</p>${
          found.vaults.map(vault => vaultHtml(vault, vaults.has(vault.slug), approved)).join('')}</fieldset>` : ''}
        ${found.left.length ? `<div><p>Left out:</p><ul class="share-look">${found.left.map(one => `<li>${esc(one)}</li>`).join('')}</ul></div>` : ''}
        <details class="share-words" data-fold="words"><summary>${fold}Read the ${found.words.length === 1 ? 'words' : `${found.words.length} pieces of text`} that go in</summary><ul>${found.words.map(one => `<li>${esc(one)}</li>`).join('')}</ul></details>`;
    }
    for (const one of dialog.querySelectorAll('.share-words')) one.open = unfolded.includes(one.dataset.fold);
    if (at) dialog.querySelector(`[data-spot="${CSS.escape(at)}"]`)?.focus({preventScroll:true});
    settle();
  }
  // `again` is a look by itself at a run under way, which leaves the window alone while nothing has changed.
  async function look(again = false) {
    const now = ++asked;
    clearTimeout(timer);
    if (!ids.size) {
      found = null;
      find('[data-body]').innerHTML = '';
      draw();
      return;
    }
    try {
      const next = await askAutomations('share', chosenNow());
      if (now !== asked || !dialog.open) return;
      const same = again && JSON.stringify(next) === JSON.stringify(found);
      found = next;
      if (!same) draw();
      say('');
    } catch (error) {
      if (now !== asked || !dialog.open) return;
      found = null;
      find('[data-body]').innerHTML = '';
      draw();
      say(error.message);
    }
    if (found?.vaults.some(({slug, clean}) => vaults.has(slug) && clean?.state === 'working')) timer = setTimeout(() => look(true), POLL_MS);
  }
  dialog.addEventListener('change', ({target}) => {
    const {rule, keep:key, vault, approve} = target.dataset;
    const [set, one] = rule ? [ids, rule] : key ? [keep, key] : vault ? [vaults, vault] : approve ? [approved, approve] : [];
    if (!set) return;
    if (target.checked) set.add(one);
    else set.delete(one);
    if (approve) { settle(); return; }
    saving.toggleAttribute('disabled', true);
    look();
  });
  dialog.addEventListener('click', async event => {
    const act = event.target.closest('[data-share], [data-clean]');
    if (!act || act.hasAttribute('disabled') || busy) return;
    if (act.dataset.share === 'close') { dialog.close(); return; }
    const label = act.textContent;
    busy = true;
    act.toggleAttribute('disabled', true);
    say('');
    try {
      if (act.dataset.clean) {
        act.textContent = 'Starting…';
        await askAutomations('clean', {...chosenNow(), slug:act.dataset.clean});
        await look();
      } else {
        act.textContent = 'Saving…';
        const {name, body} = await askAutomations('export', {...chosenNow(), approved:[...approved], title:found.automations[0].title});
        save(name, body);
        dialog.close();
        toast(`Saved ${name}`, {tone:'success', description:'Send it to a colleague. They drop it anywhere on Orc.'});
      }
    } catch (error) { say(error.message); }
    busy = false;
    act.textContent = label;
    act.removeAttribute('disabled');
    settle();
  });
  document.body.append(dialog);
  draw();
  dialog.show();
  await look();
}
