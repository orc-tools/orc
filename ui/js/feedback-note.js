// The note box everyone gets from Give Orc feedback, unless a package draws its
// own. It borrows the feedback form's own fields (js/feedback.js), so the words,
// the email and the screenshots are one draft wherever they are typed, and adds
// pictures of the selected parts and one line about them.
import { $ } from './core.js';
import { lendForm, openFeedback } from './feedback.js';
import { bindDictation } from './secondary-screens.js';
import { themeName } from './theme-preview.js';
import { screenName } from './usage-tracking.js';

const LINE_RESERVE = 200;
const BOX_HTML = `
  <div class="newconv-prompt feedback-note" data-part="composer">
    <footer>
      <span>Goes to Orc’s creator</span>
      <div class="nc-actions"></div>
    </footer>
  </div>`;
const PICTURE_HTML = `
  <button type="button" aria-label="Enlarge the picture"></button>
  <span></span>
  <orc-button size="compact" variant="ghost">Preview</orc-button>
  <orc-button size="compact" variant="ghost"></orc-button>`;

// A theme somebody made or installed can be named after anything, so only the
// ones that come with Orc are named.
function themeLabel(id) {
  if (!id) return 'Orc’s own theme';
  const plugin = (window.ORC_APP_PLUGINS?.plugins || []).find(found => found.contributes?.theme?.id === id);
  return plugin?.bundled ? themeName(plugin) : 'Another theme';
}

// What is sent about the part: never its text, a run, a project or a path.
function aboutLine(targets) {
  const { theme, mode, window: { width, height } } = targets.at(-1);
  const names = targets.map(target => target.name).join(', ');
  return `About: ${names} · ${screenName()} · ${themeLabel(theme)}, ${mode} · ${width} × ${height}`;
}

// The box on screen, or null.
let shown = null;

async function picked(target, targets) {
  const box = shown;
  box.targets = targets;
  box.show([]);
  const pictures = await Promise.all(targets.map(part => part.picture));
  if (shown === box && box.targets === targets) box.show(pictures.filter(Boolean), true);
}

function mount(host, point) {
  host.innerHTML = BOX_HTML;
  const frame = host.firstElementChild;
  const form = $('feedback-form');
  const area = $('feedback-message');
  const send = $('feedback-send');
  const sentence = $('feedback-sent');
  const actions = send.parentElement;
  const before = { label: area.getAttribute('aria-label'), placeholder: area.placeholder, max: area.maxLength, rows: area.rows, sentence: sentence.textContent };

  const row = document.createElement('div');
  row.className = 'feedback-picture';
  row.innerHTML = PICTURE_HTML;
  const [enlarge, caption, preview, toggle] = row.children;
  const choices = point.pictureChoices;
  let pictures = [];
  let media = [];
  const release = () => media.forEach(item => URL.revokeObjectURL(item.src));
  // Off once removed, for the next part pointed at too.
  let wanted = true;
  const includedPictures = () => wanted ? pictures.filter(choices.includes) : [];
  const previews = () => media.filter((_, i) => choices.includes(pictures[i]));

  const paint = () => {
    const count = includedPictures().length;
    const several = count > 1;
    row.hidden = !pictures.length;
    choices.node.hidden = !wanted || !choices.node.childElementCount;
    enlarge.hidden = !count || !choices.node.hidden;
    preview.hidden = !count || choices.node.hidden;
    enlarge.setAttribute('aria-label', several ? 'Enlarge the pictures' : 'Enlarge the picture');
    caption.textContent = count ? (several ? `${count} pictures` : 'Picture of this spot') : 'No picture';
    toggle.textContent = wanted ? 'Remove' : (pictures.length > 1 ? 'Add pictures' : 'Add picture');
    if (!choices.node.hidden) toggle.textContent = 'Remove all pictures';
    const line = aboutLine(shown.targets);
    area.maxLength = Math.max(0, before.max - Math.max(LINE_RESERVE, line.length) - 2);
    const included = count ? (several ? 'the pictures, ' : 'the picture, ') : '';
    sentence.textContent = `Sends your note, ${included}anything attached, your email if given, your Orc version and “${line}”. Nothing else, and only when you press Send.`;
  };
  choices.node.addEventListener('change', paint);
  shown = {
    show(blobs, tried = false) {
      this.pending = !tried;
      release();
      pictures = blobs;
      media = blobs.map(blob => ({ src: URL.createObjectURL(blob), alt: 'Picture of this spot', kind: 'image' }));
      enlarge.replaceChildren(...media.map(({ src }) => Object.assign(new Image(), { src, alt: '' })));
      area.placeholder = tried && !blobs.length ? 'What’s off? Paste a screenshot if it helps.' : 'What’s off?';
      paint();
    },
  };
  const previewPictures = () => window.orcOpenMediaLightbox?.(previews());
  enlarge.addEventListener('click', previewPictures);
  preview.addEventListener('click', previewPictures);
  toggle.addEventListener('click', () => { wanted = !wanted; paint(); });

  area.setAttribute('aria-label', 'What’s off?');
  area.rows = 2;
  frame.prepend(form);
  form.querySelector('.feedback-box').after(row, choices.node);
  frame.querySelector('.nc-actions').append(send);
  const stopDictation = bindDictation(area, { owner: () => 'feedback-note' });
  const giveBack = lendForm({
    close: point.close,
    choosePictures() { choices.show(pictures); paint(); },
    // Read at the press, so what goes is what the box showed.
    about: () => ({ line: aboutLine(shown.targets), pictures: includedPictures(), pending: wanted && shown.pending }),
  });

  return () => {
    stopDictation?.();
    giveBack();
    shown = null;
    release();
    row.remove();
    choices.node.removeEventListener('change', paint);
    choices.node.remove();
    area.setAttribute('aria-label', before.label);
    area.placeholder = before.placeholder;
    area.maxLength = before.max;
    area.rows = before.rows;
    sentence.textContent = before.sentence;
    $('feedback-dialog').prepend(form);
    actions.append(send);
  };
}

export const everyonesNote = { multiple: true, mount, picked, write: openFeedback };
