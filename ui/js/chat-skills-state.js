import { esc } from './core.js';
import { hasLinearBadge, sentLinearLinks } from './linear-issues.js';

// Trailing sentence punctuation is not part of the name: "run /orc:review."
export const COMMAND = /(?<=^|\s)\/([\w:.-]*\w)(?=[.,!?;:)]*(?:\s|$))/g;

// Plugin skills are named `orc:review`, but people type `orc-review`.
export const foldSkill = text => text.toLowerCase().replaceAll(':', '-');

export function findSkill(skills, name) {
  if (!skills || !name) return null;
  const exact = skills.find(skill => skill.name === name);
  if (exact) return exact;
  const folded = skills.filter(skill => foldSkill(skill.name) === foldSkill(name));
  return folded.length === 1 ? folded[0] : null;
}

// Wraps each command in already-escaped text that names a known skill.
export function skillRefsHtml(html, lookup) {
  return html.replace(COMMAND, (command, name) => {
    const skill = lookup(name);
    return skill ? `<span class="chat-skill-ref" data-skill-ref="${esc(skill.name)}" tabindex="0">${command}</span>` : command;
  });
}

let chatSkillsMod = null;
let chatSkillsLoading = null;
function loadChatSkills() {
  return chatSkillsMod ? Promise.resolve(chatSkillsMod) : (chatSkillsLoading ??= import('./chat-skills.js').then(
    mod => { chatSkillsMod = mod; return mod; },
    err => { chatSkillsLoading = null; throw err; },
  ));
}

export function bindSkillRefs(root, lookup) {
  if (chatSkillsMod) {
    chatSkillsMod.bindSkillRefs(root, lookup);
    return;
  }
  const ac = new AbortController();
  const trigger = event => {
    const ref = event.target?.closest?.('[data-skill-ref]');
    if (!ref) return;
    ac.abort();
    loadChatSkills().then(mod => {
      if (!root.isConnected) return;
      mod.bindSkillRefs(root, lookup);
      if (ref.isConnected) {
        ref.dispatchEvent(event.type === 'pointerover'
          ? new PointerEvent('pointerover', { bubbles: true })
          : new FocusEvent('focusin', { bubbles: true }));
      }
    }).catch(() => {});
  };
  root.addEventListener('pointerover', trigger, { signal: ac.signal });
  root.addEventListener('focusin', trigger, { signal: ac.signal });
}

export function bindChatSkills(area, source, options = {}) {
  if (chatSkillsMod) return chatSkillsMod.bindChatSkills(area, source, options);

  area.setAttribute('role', 'combobox');
  area.setAttribute('aria-autocomplete', 'list');
  area.setAttribute('aria-expanded', 'false');

  const findsSkills = options.skills !== false;
  let real = null;
  let realKeydown = null;
  let disposed = false;
  let preloadRequested = false;
  let refreshRequested = false;
  const stubLive = new AbortController();
  const keydownLive = new AbortController();

  // Register synchronously at call time so Escape/Enter/Tab intercept before
  // bindPromptComposer's keydown listener even when chat-skills.js loads lazily.
  area.addEventListener('keydown', event => realKeydown?.(event), { signal: keydownLive.signal });

  const ensure = () => {
    if (disposed) return Promise.resolve(null);
    if (real) return Promise.resolve(real);
    return loadChatSkills().then(mod => {
      if (disposed) return null;
      if (!real) {
        stubLive.abort();
        real = mod.bindChatSkills(area, source, { ...options, registerKeydown: fn => { realKeydown = fn; } });
        if (preloadRequested) real.preload();
        if (refreshRequested) real.refresh();
      }
      return real;
    });
  };

  const wake = event => {
    if (event.type === 'focus' && !/(?:^|\s)[/@]/.test(area.value) && !area.value) {
      ensure().catch(() => {});
      return;
    }
    ensure().then(inv => {
      if (inv && (event.type === 'input' || event.type === 'focus' || document.activeElement === area)) {
        inv.refresh();
      }
    }).catch(() => {});
  };

  for (const type of ['focus', 'input', 'keydown', 'paste']) {
    area.addEventListener(type, wake, { signal: stubLive.signal });
  }

  const invocation = async draft => {
    if (real) return real(draft);
    // A Linear badge needs no picker to turn back into its link.
    if (!/(?:^|\s)[/@]/.test(draft || '') && (!findsSkills || !/\/[\w:.-]*\w/.test(draft || ''))) return sentLinearLinks(draft);
    const inv = await ensure();
    return inv ? inv(draft) : draft;
  };
  invocation.dispose = () => {
    disposed = true;
    stubLive.abort();
    keydownLive.abort();
    real?.dispose();
  };
  invocation.refresh = () => {
    if (real) real.refresh();
    else refreshRequested = true;
  };
  invocation.mentions = draft => (real ? real.mentions(draft) : sentLinearLinks(draft));
  invocation.skill = name => (real ? real.skill(name) : null);
  invocation.preload = () => {
    if (real) real.preload();
    else {
      preloadRequested = true;
      ensure().catch(() => {});
    }
  };
  // A restored draft paints its pills straight away.
  if (/(?:^|\s)[/@]/.test(area.value) || hasLinearBadge(area.value)) ensure().catch(() => {});
  return invocation;
}
