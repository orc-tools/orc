import { apiJson } from './qa-director-player.js';
import { bindStalePictures, STALE_PICTURES, staleReason } from './walkthrough-stale.js';
import { mediaSource, pullPictures, slidePicture, walkthroughSlides } from './qa-launch.js';
import { recording } from './qa-tab.js';
import { bindWalkthroughChat } from './qa-walkthrough-chat.js';
import { SLIDER_BUTTON, chooseSlider, mountSlide, sliderChosen, slideSteps } from './picture-slide.js';
import { loadPictures } from './pr-about.js';

export function openWalkthrough(run, trigger) {
  if (document.querySelector('dialog.qa-tour')) return;
  const picture = trigger?.dataset.walkthroughPicture;
  let compare = sliderChosen();
  const origin = trigger?.closest('.chat-outcome, #run-pr-body') || document;
  const dialog = document.createElement('dialog');
  dialog.className = 'run-qa qa-tour';
  dialog.setAttribute('aria-label', 'Walkthrough');
  dialog.innerHTML = `<header>
      <h2 tabindex="-1" aria-live="polite">Loading walkthrough…</h2>${STALE_PICTURES}${SLIDER_BUTTON}
      <button data-discuss aria-expanded="false" aria-controls="tour-chat" hidden>Comment</button>
      <button data-close aria-label="Close"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M5 15L15 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></header>
    <div class="tour-body"><section class="stage"><div class="proof"></div></section>
      <aside id="tour-chat" aria-label="Picture chat" hidden></aside></div>
    <footer hidden><button data-back>Back</button><nav aria-label="Walkthrough slides"></nav><button data-next>Next</button></footer>`;
  document.body.append(dialog);
  dialog.showModal();
  const get = selector => dialog.querySelector(selector);
  const proof = get('.proof'), toggle = get('.slide-compare');
  const stage = get('.stage');
  const warning = bindStalePictures(dialog, run.id);
  const isBackdrop = target => target === dialog || target === stage || target === proof;
  let outsidePress = null;
  toggle.setAttribute('aria-pressed', String(compare));
  let index = -1, slides = [], slider, mark;
  const seen = new Set();
  const showDiscussion = bindWalkthroughChat(dialog, run.id, active => {
    toggle.disabled = active;
    slider?.point(active);
  });
  const source = file => file && mediaSource(run, file);

  function show(next) {
    if (next === index || next < 0 || !slides.length) return;
    if (next >= slides.length) return dialog.close();
    slider?.destroy();
    slider = null;
    index = next;
    const slide = slides[index], { title, pair, file, clip } = slide;
    get('h2').textContent = title;
    warning.show(staleReason(run, pair));
    toggle.hidden = !pair?.before || !pair.after;
    if (clip) proof.innerHTML = recording(run, clip);
    else {
      const mounted = slider = mountSlide(proof, {
        compare, before: source(pair?.before), after: source(pair ? pair.after : file),
        label: pair?.new ? 'New' : pair ? 'After' : slide.label, animate: !seen.has(index),
      });
      mounted.ready.then(both => { if (slider === mounted) toggle.hidden = !both; });
    }
    seen.add(index);
    showDiscussion(slide, index + 1);
    get(':scope > footer').hidden = false;
    get('[data-back]').style.visibility = index ? 'visible' : 'hidden';
    get('[data-next]').textContent = index + 1 === slides.length ? 'Done' : 'Next';
    mark(index);
    get('h2').focus({ preventScroll: true });
  }

  async function load() {
    const pr = run.meta.review?.prUrl || run.meta.qa?.pr?.url;
    try {
      const [data, images] = await Promise.all([
        apiJson(`/api/runs/${encodeURIComponent(run.id)}/qa/summary`),
        pr ? loadPictures(run.id, pr) : [],
      ]);
      if (!dialog.open) return;
      slides = walkthroughSlides(data, pullPictures(run.id, pr, images));
      if (!slides.length) {
        get('h2').textContent = 'No pictures or recordings available';
        return;
      }
      mark = slideSteps(get('nav'), slides.map(({ title }) => title));
      show(picture ? Math.max(0, slides.findIndex(slide => slidePicture(slide) === picture)) : 0);
    } catch (error) {
      if (!dialog.open) return;
      get('h2').textContent = 'Could not load the walkthrough';
      proof.innerHTML = '<button class="go" data-retry-load>Try again</button>';
      proof.firstChild.title = error.message;
    }
  }

  dialog.onkeydown = event => {
    event.stopPropagation();
    slider?.stop();
    if (event.target.closest('video,textarea,input') || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      if (!event.repeat) show(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  };
  dialog.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey || proof.classList.contains('pointing') || !isBackdrop(event.target)) {
      outsidePress = null;
      return;
    }
    outsidePress = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      slop: event.pointerType === 'touch' ? 10 : 6,
    };
  });
  dialog.addEventListener('pointermove', event => {
    if (outsidePress && event.pointerId === outsidePress.id
      && Math.hypot(event.clientX - outsidePress.x, event.clientY - outsidePress.y) > outsidePress.slop) {
      outsidePress = null;
    }
  });
  dialog.addEventListener('pointercancel', () => { outsidePress = null; });
  dialog.onclick = event => {
    const button = event.target.closest('button');
    if (!button) {
      const press = outsidePress;
      outsidePress = null;
      if (!press || event.detail === 0 || event.ctrlKey || proof.classList.contains('pointing') || !isBackdrop(event.target)) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= press.slop) dialog.close();
      return;
    }
    outsidePress = null;
    if (button.matches('[data-close]')) dialog.close();
    else if (button === toggle) {
      compare = !compare;
      chooseSlider(compare);
      toggle.setAttribute('aria-pressed', String(compare));
      slider.compare(compare);
    }
    else if (button.matches('[data-retry-load]')) { button.disabled = true; load(); }
    else if (button.matches('[data-goto]')) show(Number(button.dataset.goto));
    else if (button.matches('[data-next]')) show(index + 1);
    else if (button.matches('[data-back]')) show(index - 1);
    else if (button.matches('[data-discuss]')) slider?.stop();
  };
  dialog.onclose = () => {
    warning.destroy();
    slider?.destroy();
    dialog.remove();
    document.dispatchEvent(new CustomEvent('orc:walkthrough-closed', { detail: {
      run: run.id, picture: slides[index] && slidePicture(slides[index]), compare } }));
    // Chat and Pull request can both have a button for the same run. Restore
    // the one that opened the dialog, even if its description repainted.
    const button = trigger?.isConnected ? trigger
      : (picture && origin.querySelector(`.changes-tour-strip [data-walkthrough-picture="${CSS.escape(picture)}"]`))
        || origin.querySelector(`button[data-walkthrough="${CSS.escape(run.id)}"]`);
    if (button?.getClientRects().length) button.focus({ preventScroll: true });
  };
  load();
}
