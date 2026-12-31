// The second page of Add project, only after a free folder has been previewed.
// Nothing here creates a repository or starts a run. The last button submits
// one snapshot to project-create, including the repo we actually checked.
import { $, focusControl } from './core.js';
import { githubFields } from './github-fields.js';
import { SITE_MARKS } from './agent-marks.js';

const STEPS = {
  repository: 'Repository', readme: 'Visual README', deploy: 'Hosting', database: 'Database',
  openGraph: 'Open Graph image', favicon: 'Favicon',
};
const HOSTS = [
  ['ask', 'Ask in Chat', 'Compare hosts once Orc knows what you’re building.'],
  ['cloudflare', 'Cloudflare', 'Static sites or Workers, with D1 and other built-in storage.'],
  ['vercel', 'Vercel', 'Web apps with preview deployments, especially Next.js.'],
  ['netlify', 'Netlify', 'Static sites, forms and serverless functions.'],
  ['custom', 'Other host', 'Name the host and Orc will work out the setup with you.'],
];
const DATABASES = [
  ['ask', 'Ask in Chat', 'Orc will suggest a fit only if your project needs a database.'],
  ['neon', 'Neon', 'Hosted Postgres with branches for testing.'],
  ['supabase', 'Supabase', 'Postgres with authentication and file storage.'],
  ['d1', 'Cloudflare D1', 'A managed SQL database for Workers.'],
  ['sqlite', 'SQLite', 'A local file without a database server.'],
];
const VISIBILITY = {
  private: ['Private', 'Only people with access can see the repository.'],
  later: ['Public later', 'Starts private. Orc prepares it for public readers but never changes visibility for you.'],
  public: ['Public now', 'Anyone can see the repository and its first commit as soon as you create it.'],
};
const LAYOUTS = {
  showcase: ['Showcase', 'A wide banner, a one-line pitch and a demo or screenshot.'],
  gallery: ['Gallery', 'A pair of screenshots per row with short captions.'],
  compact: ['Compact', 'One sentence, one image and a quick start.'],
};

// Local marks keep the user's provider choices off third-party servers. Neon
// uses its site icon; Vercel, Netlify, Supabase and SQLite are from Simple Icons.
const MARKS = {
  ask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M21 11a9 9 0 0 1-9 9 11 11 0 0 1-4-.8L3 21l1.4-5.2A9 9 0 1 1 21 11Z"/><path d="M7 10h10M7 14h6"/></svg>',
  custom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>',
  cloudflare: SITE_MARKS.cloudflare[1],
  d1: SITE_MARKS.cloudflare[1],
  vercel: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 1.608 12 20.784H0Z"/></svg>',
  netlify: '<svg viewBox="0 0 24 24" fill="#05bdbb"><path d="M6.49 19.04h-.23L5.13 17.9v-.23l1.73-1.71h1.2l.15.15v1.2L6.5 19.04ZM5.13 6.31V6.1l1.13-1.13h.23L8.2 6.68v1.2l-.15.15h-1.2L5.13 6.31Zm9.96 9.09h-1.65l-.14-.13v-3.83c0-.68-.27-1.2-1.1-1.23-.42 0-.9 0-1.43.02l-.07.08v4.96l-.14.14H8.9l-.13-.14V8.73l.13-.14h3.7a2.6 2.6 0 0 1 2.61 2.6v4.08l-.13.14Zm-8.37-2.44H.14L0 12.82v-1.64l.14-.14h6.58l.14.14v1.64l-.14.14Zm17.14 0h-6.58l-.14-.14v-1.64l.14-.14h6.58l.14.14v1.64l-.14.14ZM11.05 6.55V1.64l.14-.14h1.65l.14.14v4.9l-.14.14h-1.65l-.14-.13Zm0 15.81v-4.9l.14-.14h1.65l.14.13v4.91l-.14.14h-1.65l-.14-.14Z"/></svg>',
  neon: '<svg viewBox="0 0 180 180" fill="#37c38f"><path d="M162 17.5406V162.5L105.812 113.897V162.5H18V17.5L162 17.5406ZM35.6515 144.901H88.1606V75.278L144.349 124.843V35.1348L35.6515 35.1037V144.901Z"/></svg>',
  supabase: '<svg viewBox="0 0 24 24" fill="#3ecf8e"><path d="M11.9 1.036c-.015-.986-1.26-1.41-1.874-.637L.764 12.05C-.33 13.427.65 15.455 2.409 15.455h9.579l.113 7.51c.014.985 1.259 1.408 1.873.636l9.262-11.653c1.093-1.375.113-3.403-1.645-3.403h-9.642z"/></svg>',
  sqlite: '<svg viewBox="0 0 24 24" fill="#3495d1"><path d="M21.678.521c-1.032-.92-2.28-.55-3.513.544a8.71 8.71 0 0 0-.547.535c-2.109 2.237-4.066 6.38-4.674 9.544.237.48.422 1.093.544 1.561a13.044 13.044 0 0 1 .164.703s-.019-.071-.096-.296l-.05-.146a1.689 1.689 0 0 0-.033-.08c-.138-.32-.518-.995-.686-1.289-.143.423-.27.818-.376 1.176.484.884.778 2.4.778 2.4s-.025-.099-.147-.442c-.107-.303-.644-1.244-.772-1.464-.217.804-.304 1.346-.226 1.478.152.256.296.698.422 1.186.286 1.1.485 2.44.485 2.44l.017.224a22.41 22.41 0 0 0 .056 2.748c.095 1.146.273 2.13.5 2.657l.155-.084c-.334-1.038-.47-2.399-.41-3.967.09-2.398.642-5.29 1.661-8.304 1.723-4.55 4.113-8.201 6.3-9.945-1.993 1.8-4.692 7.63-5.5 9.788-.904 2.416-1.545 4.684-1.931 6.857.666-2.037 2.821-2.912 2.821-2.912s1.057-1.304 2.292-3.166c-.74.169-1.955.458-2.362.629-.6.251-.762.337-.762.337s1.945-1.184 3.613-1.72C21.695 7.9 24.195 2.767 21.678.521m-18.573.543A1.842 1.842 0 0 0 1.27 2.9v16.608a1.84 1.84 0 0 0 1.835 1.834h9.418a22.953 22.953 0 0 1-.052-2.707c-.006-.062-.011-.141-.016-.2a27.01 27.01 0 0 0-.473-2.378c-.121-.47-.275-.898-.369-1.057-.116-.197-.098-.31-.097-.432 0-.12.015-.245.037-.386a9.98 9.98 0 0 1 .234-1.045l.217-.028c-.017-.035-.014-.065-.031-.097l-.041-.381a32.8 32.8 0 0 1 .382-1.194l.2-.019c-.008-.016-.01-.038-.018-.053l-.043-.316c.63-3.28 2.587-7.443 4.8-9.791.066-.069.133-.128.198-.194Z"/></svg>',
};

// Use real Orc images to show the layout before a new project has any of its own.
const LOGO = '<img alt="" src="/pwa/icon-180.png">';
const HOME = '<img alt="" src="/assets/computer-previews/alpenglow-home-dark.webp">';
const BANNER = '<img alt="" class="wizard-banner" src="/assets/theme-creator/send-offs.webp">';
function readmeExample(layout) {
  const gallery = `<figure>${HOME}<figcaption>Start with a prompt</figcaption></figure>
    <figure>${BANNER}<figcaption>Celebrate each ship</figcaption></figure>`;
  return `<div class="wizard-readme" data-layout="${layout}" aria-hidden="true">
    ${layout === 'showcase' ? BANNER : ''}
    <p><strong>Orc</strong> turns a prompt into a tested pull request.</p>
    ${layout === 'gallery' ? `<div>${gallery}</div>` : HOME}
    ${layout === 'compact' ? '<code>orc start</code>' : ''}
  </div>`;
}

function providers(item, question, choices, note, picked) {
  const selected = picked?.startsWith('custom:') ? 'custom' : !picked || picked === 'off' ? 'ask' : picked;
  return `<section id="wizard-${item}" hidden>
    <h3>${question}</h3><p>${note}</p>
    <div class="wizard-options" role="radiogroup" aria-label="${STEPS[item]}">
      ${choices.map(([value, name, desc]) => `<div class="wizard-option">
        <label>
          <input type="radio" name="${item}" value="${value}" ${selected === value ? 'checked' : ''}>
          <span class="wizard-mark" aria-hidden="true">${MARKS[value]}</span>
          <span><strong>${name}</strong><span>${desc}</span></span>
        </label>
        ${value === 'custom' ? `<input id="wizard-host" type="text" maxlength="64" autocomplete="off" spellcheck="false"
          aria-label="Hosting provider name" aria-describedby="wizard-host-error" placeholder="Fly.io, Railway, AWS Amplify…">
          <p id="wizard-host-error" class="error" role="alert" hidden>Enter a provider name, like Fly.io, without a URL or commands.</p>` : ''}
      </div>`).join('')}
    </div>
  </section>`;
}

export function projectWizard(target, draft, say) {
  const root = $('project-wizard');
  const confirm = $('add-project-confirm');
  const skip = $('project-skip');
  const destination = $('project-destination');
  const items = Object.keys(STEPS);
  // Missing = still to decide, true = accepted, false = deliberately skipped.
  const answers = new Map(draft?.answers);
  let active = 0;
  let reviewFrom = 0;
  const saved = draft?.setup || {};
  const local = draft && !draft.github;
  root.innerHTML = `
    <div class="wizard-menu">
      <nav aria-label="Project setup">${items.map(item => `
        <button type="button" class="settings-search-hit" data-step="${item}" aria-controls="wizard-${item}">
          <span class="wizard-number" aria-hidden="true"></span>
          <span class="settings-search-hit-main">
            <span class="settings-search-hit-title">${STEPS[item]}</span>
            <span class="settings-search-hit-snippet"></span>
          </span>
        </button>`).join('')}</nav>
      <p>Reopen a finished step here to change your answer.</p>
    </div>
    <div class="settings-search-preview">
      <p id="wizard-step"></p>
      <section id="wizard-repository">
        <h3>Where should the code live?</h3>
        <orc-segmented id="wizard-place" label="Save project to" value="${local ? 'local' : 'github'}">
          <button type="button" value="github">GitHub</button><button type="button" value="local">This computer</button>
        </orc-segmented>
        <div id="wizard-github" class="orc-gh-body"></div>
        <p id="wizard-privacy"></p>
        <orc-checkbox id="wizard-attribution" label="Allow agent attributions" ${saved.attribution ? 'checked' : ''}></orc-checkbox>
        <p>This lets Claude Code add its name to commits and pull requests. Other agents use their own settings.</p>
      </section>
      <section id="wizard-readme" hidden>
        <h3>What should readers see first?</h3>
        <orc-segmented id="wizard-layout" label="README layout" value="${saved.readme in LAYOUTS ? saved.readme : 'showcase'}">
          ${Object.entries(LAYOUTS).map(([value, [label]]) => `<button type="button" value="${value}">${label}</button>`).join('')}
        </orc-segmented>
        <p id="wizard-readme-note"></p>
        <div class="settings-search-preview-canvas" id="wizard-example"></div>
        <p class="settings-search-preview-desc">Your README will use your project’s images.</p>
      </section>
      ${providers('deploy', 'Where do you want to deploy?', HOSTS,
        'Orc asks before publishing or creating a service.', saved.deploy)}
      ${providers('database', 'Which database should it use?', DATABASES,
        'This preference won’t create an account or start a paid plan.', saved.database)}
      <section id="wizard-openGraph" hidden>
        <h3>What shows when you share a link?</h3>
        <p>For a website, Orc will create a 1200 × 630 image and add the metadata that shows it in messages and social posts.</p>
        <div class="settings-search-preview-canvas" aria-hidden="true">
          <div class="wizard-share">${BANNER}<strong>Orc</strong>Turn a prompt into a tested pull request.</div>
        </div>
        <p class="settings-search-preview-desc">Example link preview. Orc skips this for non-web projects.</p>
      </section>
      <section id="wizard-favicon" hidden>
        <h3>How will people find the tab?</h3>
        <p>For a website, Orc will make a matching icon, link it and check that it’s recognisable at tab size.</p>
        <div class="settings-search-preview-canvas" aria-hidden="true">
          <div class="wizard-browser"><div>${LOGO} Orc</div>${HOME}</div>
        </div>
        <p class="settings-search-preview-desc">Example browser tab. Orc skips this for non-web projects.</p>
      </section>
      <section id="wizard-review" hidden>
        <h3>Review setup</h3>
        <p>Orc saves these choices with the project. Chat shows what’s left to do.</p>
        <div>${items.map(item => `<div class="wizard-summary">
          <strong>${STEPS[item]}</strong>
          <div><span></span>${item === 'repository' ? '<small></small>' : ''}</div>
          <button type="button" aria-label="Edit ${STEPS[item]}">Edit</button>
        </div>`).join('')}</div>
        <p id="wizard-review-privacy"></p>
      </section>
    </div>`;

  const rows = [...root.querySelector('nav').children];
  const preview = root.querySelector('.settings-search-preview');
  const panels = [...preview.querySelectorAll('section')];
  const summary = [...root.querySelectorAll('.wizard-summary')];
  const place = $('wizard-place');
  const layout = $('wizard-layout');
  const host = $('wizard-host');
  const custom = root.querySelector('input[value="custom"]');
  if (saved.deploy?.startsWith('custom:')) host.value = saved.deploy.slice(7);
  const error = document.createElement('p');
  error.className = 'settings-note error';
  error.setAttribute('role', 'alert');
  const github = githubFields(document, {
    names: [{ label: 'Repository name', value: draft?.github?.name || target.suggestedName || target.name }],
    picked: { owner: draft?.github?.owner, private: saved.visibility !== 'public', visibility: saved.visibility },
    visibilityLabel: 'Who should see it?', allowLater: true, changed: sync,
    say(message) { error.textContent = message; },
  });
  $('wizard-github').append(github.node, github.help, error);
  const remote = () => place.value === 'github';
  const provider = item => root.querySelector(`input[name="${item}"]:checked`).value;

  // On wider screens the preview scrolls independently of the dialog body.
  // Reveal the field when the keyboard shrinks that pane, not on every pan.
  const keyboardLayout = new ResizeObserver(() => {
    if (!document.documentElement.hasAttribute('data-phone-keyboard')) return;
    const field = document.activeElement;
    if (!preview.contains(field) || !field.matches('input[type="text"]')) return;
    const bounds = preview.getBoundingClientRect();
    const box = field.getBoundingClientRect();
    if (box.bottom > bounds.bottom - 6) preview.scrollTop += box.bottom - bounds.bottom + 6;
    else if (box.top < bounds.top + 6) preview.scrollTop += box.top - bounds.top - 6;
  });
  keyboardLayout.observe(preview);

  function sync() {
    if (root.inert) return;
    const item = items[active];
    const visibility = remote() ? github.visibility.value : 'private';
    const [label, description] = VISIBILITY[visibility];
    $('wizard-github').hidden = !remote();
    $('wizard-privacy').textContent = remote()
      ? `${description} Orc uses your GitHub no-reply address to keep your personal email out of commit history.`
      : 'Orc creates a local Git repository using your Git name and email. Nothing goes to GitHub.';
    const named = host.value.trim();
    const invalid = custom.checked && !/^[\p{L}\p{N}][\p{L}\p{N}_ .+()-]{0,63}$/u.test(named);
    $('wizard-host-error').hidden = !invalid || !host.value;
    host.setAttribute('aria-invalid', String(invalid));
    const values = {
      repository: remote() ? `${label} on GitHub` : 'This computer', readme: LAYOUTS[layout.value][0],
      deploy: custom.checked ? named : HOSTS.find(([value]) => value === provider('deploy'))[1],
      database: DATABASES.find(([value]) => value === provider('database'))[1],
      openGraph: 'Web only', favicon: 'Web only',
    };
    rows.forEach((row, i) => {
      const key = items[i];
      const decided = answers.has(key);
      const skipped = answers.get(key) === false;
      const value = skipped ? 'Skipped' : values[key];
      row.disabled = i !== active && !decided;
      row.querySelector('.wizard-number').textContent = i === active || !decided ? i + 1 : skipped ? '−' : '✓';
      row.querySelector('.settings-search-hit-snippet').textContent = decided && i !== active ? value : '';
      row.setAttribute('aria-label', `${i + 1}. ${STEPS[key]}${decided ? `, ${value}` : ''}`);
      summary[i].querySelector('span').textContent = value;
    });
    summary[0].querySelector('small').textContent = `Claude attribution ${$('wizard-attribution').checked ? 'on' : 'off'} · ${remote() ? 'GitHub no-reply email' : 'Local Git email'}`;
    $('wizard-review-privacy').textContent = remote() ? description : $('wizard-privacy').textContent;
    $('wizard-readme-note').textContent = `${LAYOUTS[layout.value][1]} ${visibility === 'private'
      ? 'Keep setup notes handy for your team.' : 'Write for first-time visitors and keep private details out.'}`;
    const example = $('wizard-example');
    if (!panels[1].hidden && example.firstElementChild?.dataset.layout !== layout.value) {
      example.innerHTML = readmeExample(layout.value);
    }
    const { owner, names } = github.answer();
    destination.textContent = !remote() ? target.path : owner ? `${owner}/${names[0]}` : 'GitHub';
    destination.title = destination.textContent;
    destination.hidden = false;
    const checking = remote() && !github.usable();
    skip.hidden = !item || (!active && (checking || items.slice(1).every(key => answers.has(key))));
    confirm.disabled = item === 'repository' ? checking && !github.next() : item === 'deploy' && invalid;
    if (!item) {
      confirm.textContent = !remote() ? 'Create locally' : checking ? 'Review repository'
        : `Create ${visibility === 'public' ? 'public' : 'private'} repo`;
      return;
    }
    const action = {
      repository: (remote() && github.next()) || 'Continue',
      readme: `Use ${values.readme}`,
      deploy: custom.checked ? 'Use this host' : provider('deploy') === 'ask' ? 'Ask in Chat' : `Use ${values.deploy}`,
      database: provider('database') === 'ask' ? 'Ask in Chat' : provider('database') === 'd1' ? 'Use D1' : `Use ${values.database}`,
      openGraph: 'Add link image', favicon: 'Add favicon',
    };
    confirm.textContent = action[item];
    if (!checking) confirm.insertAdjacentHTML('beforeend', '<kbd aria-hidden="true">↵</kbd>');
  }

  function select(index) {
    active = index;
    const item = items[index];
    root.toggleAttribute('data-review', !item);
    $('wizard-step').textContent = item ? `${STEPS[item]} · ${index + 1} of ${items.length}` : '';
    panels.forEach((panel, i) => { panel.hidden = i !== index; });
    rows.forEach((row, i) => {
      row.classList.toggle('active', i === index);
      if (i === index) row.setAttribute('aria-current', 'step');
      else row.removeAttribute('aria-current');
    });
    if (item) {
      const names = { repository: 'optional steps', readme: 'README', deploy: 'hosting', database: 'database', openGraph: 'image', favicon: 'favicon' };
      skip.innerHTML = `Skip ${names[item]}<kbd aria-hidden="true">S</kbd>`;
    }
    say('');
    sync();
    preview.scrollTop = 0;
    root.parentElement.shadowRoot.querySelector('[part="body"]').scrollTop = 0;
    const heading = panels[index].querySelector('h3');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }

  function decide(include) {
    answers.set(items[active], include);
    const pending = items.findIndex(item => !answers.has(item));
    if (pending < 0) reviewFrom = active;
    select(pending < 0 ? items.length : pending);
  }

  function answer() {
    const { owner, names } = github.answer();
    const setup = {
      visibility: remote() ? github.visibility.value : 'private', attribution: $('wizard-attribution').checked,
      readme: layout.value, deploy: custom.checked ? `custom:${host.value.trim()}` : provider('deploy'),
      database: provider('database'), openGraph: true, favicon: true,
    };
    answers.forEach((include, item) => {
      if (!include) setup[item] = typeof setup[item] === 'boolean' ? false : 'off';
    });
    return remote() ? { setup, github: { owner, name: names[0] } } : { setup };
  }

  rows.forEach((row, i) => { row.onclick = summary[i].querySelector('button').onclick = () => select(i); });
  host.oninput = host.onclick = () => {
    custom.checked = true;
    answers.delete('deploy');
    sync();
  };
  // macOS WebKit doesn't focus a clicked radio. Keep Enter in the wizard.
  root.querySelectorAll('.wizard-option input[type="radio"]').forEach(radio => {
    radio.onclick = () => (radio === custom ? host : radio).focus();
  });
  // Forward this click ourselves: some WebKit versions focus the labelled
  // radio *after* its click handler, stealing focus from the text field.
  custom.closest('label').onclick = event => {
    if (event.target === custom) return;
    event.preventDefault();
    custom.click();
  };
  // Text fields already update on input. Redrawing the footer on blur can
  // replace the button under the pointer between mousedown and click.
  $('orc-gh-name').oninput = () => answers.delete('repository');
  root.onchange = event => {
    if (event.target.matches('input[type="text"]')) return;
    answers.delete(items[active]);
    say('');
    sync();
  };
  skip.onclick = () => {
    if (skip.hidden) return;
    if (active) return decide(false);
    // Keep the chosen destination and any answers from before Back. Review
    // still requires a separate press to create anything.
    for (const key of items.slice(1)) if (!answers.has(key)) answers.set(key, false);
    decide(true);
  };
  root.onkeydown = event => {
    if (!items[active] || event.isComposing || event.defaultPrevented || event.metaKey || event.ctrlKey
        || event.altKey || event.shiftKey || event.target.closest('orc-select, orc-checkbox, button')) return;
    const key = event.key;
    if (key === 'Enter' || (key.toLowerCase() === 's' && !skip.hidden && !event.target.matches('input[type="text"]'))) {
      event.preventDefault();
      if (!event.repeat) (key === 'Enter' ? confirm : skip).click();
    } else if (event.target.matches('h3') && key === 'ArrowRight') {
      event.preventDefault();
      focusControl(panels[active].querySelector('orc-segmented, input:checked'));
    }
  };
  select(0);
  github.load();

  return {
    sync, answer,
    draft: () => ({ name: target.name, ...answer(), answers }),
    back() {
      if (!active) return false;
      select(active === items.length ? reviewFrom : active - 1);
      return true;
    },
    advance() {
      // Enter only advances questions. Creating needs a separate click on review.
      if (active === items.length) {
        if (!remote() || github.usable()) return true;
        select(0);
      } else if (!active && remote() && !github.usable()) {
        if (github.next()) {
          confirm.disabled = true;
          github.takeNext();
        }
      } else decide(true);
      return false;
    },
    stop() {
      keyboardLayout.disconnect();
      github.stop();
      root.onchange = root.onkeydown = skip.onclick = null;
      skip.hidden = destination.hidden = true;
      root.replaceChildren();
    },
  };
}
