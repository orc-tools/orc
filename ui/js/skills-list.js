// The Skills list as HTML text: the harnesses you care about, and a plain
// list of skills, each saying its state in words and carrying its own fix.
// No DOM, so tests/test-skills-manager-ui.js can run it in a bare VM beside
// model.js.
import { esc } from './core.js';
import { caredTargets, goodWords, skillTone, syncBadgeMeta, tidyMeta, whereLabel } from './skills-model.js';

export const ICON_ATTRS = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const CHEVRON_ICON = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2.5L6.5 5 4 7.5"/></svg>';
const CARET_ICON = '<svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4l2.5 2.5L7.5 4"/></svg>';

// Skills is a tab of Settings: the list is `#settings/skills` and a skill's
// page sits under it.
export const SKILLS_HASH = 'settings/skills';
export const skillHash = slug => `#${SKILLS_HASH}/${encodeURIComponent(slug)}`;

// A section shows this many rows until its "more" is pressed or a search
// narrows the list. One row over the limit is shown rather than "1 more".
export const ROW_LIMIT = 6;

export function skillTagsHtml(skill, { scopeTag = false } = {}) {
  const badge = syncBadgeMeta(skill);
  const source = skill.source || {};
  return [
    `<span class="skills-tag${badge.tone ? ` is-${badge.tone}` : ''}">${esc(badge.label)}</span>`,
    scopeTag && skill.scope === 'project' ? '<span class="skills-tag">Project</span>' : '',
    skill.targetMode === 'custom' ? '<span class="skills-tag">Custom targets</span>' : '',
    source.locallyModified ? '<span class="skills-tag" title="SKILL.md has local edits in Orc; Sync all skips its update to protect your changes">Local edits</span>' : '',
    source.updateAvailable ? `<span class="skills-tag is-update" title="${esc(source.remoteSummary || 'Upstream update ready')}">Update ready</span>` : '',
  ].join('');
}

// The harnesses you care about, pressed, then the hidden ones. Pressing one
// moves it to the other group.
export function harnessChipsHtml(targets, { manage = false, busyKey = '' } = {}) {
  const all = Array.isArray(targets) ? targets : [];
  if (!all.length) return '';
  const cared = new Set(caredTargets(all).map(t => t.id));
  const chip = target => {
    const on = cared.has(target.id);
    const tip = `${target.displayPath || target.label}: press to ${on ? 'hide' : 'show'}`;
    return `<button type="button" class="skills-harness" data-act="care" data-target="${esc(target.id)}" aria-pressed="${on}" title="${esc(tip)}" ${!manage || busyKey === 'care' ? 'disabled' : ''}>${esc(target.shortLabel || target.label)}</button>`;
  };
  const shown = all.filter(t => cared.has(t.id)).map(chip).join('');
  const hidden = all.filter(t => !cared.has(t.id)).map(chip).join('');
  return `<div class="skills-care" role="group" aria-label="Harnesses you care about">
    <span class="skills-care-label">Harnesses you care about</span>${shown || '<span class="skills-care-label">None</span>'}
    ${hidden ? `<span class="skills-care-label is-gap">Hidden</span>${hidden}` : ''}
  </div>`;
}

// The menu under a skill's chip: global, or one project, or global and a
// project as well, which is a second step listing the projects.
export function whereMenuHtml(skill, step, projects = []) {
  const attached = new Set((skill.projects || []).map(p => p.projectId));
  const item = (label, to, checked = null) => {
    const role = checked === null ? 'menuitem' : 'menuitemradio';
    const state = checked === null ? '' : ` aria-checked="${checked}"`;
    return `<button type="button" class="skills-menu-item" role="${role}"${state} data-act="move" data-slug="${esc(skill.slug)}" data-to="${esc(to)}">${esc(label)}</button>`;
  };
  const name = skill.name || skill.slug;
  if (step === 'add') {
    const free = projects.filter(p => !attached.has(p.id));
    return `<div class="skills-menu" role="menu" aria-label="${esc(`Add ${name} to a project`)}">
      <p class="skills-menu-head">Keep global and add to</p>
      ${free.map(p => item(p.name, `add:${p.id}`)).join('') || '<p class="skills-menu-head">It is in every project already.</p>'}
      <button type="button" class="skills-menu-item is-sep" role="menuitem" data-act="where-step" data-slug="${esc(skill.slug)}" data-step="">Back</button>
    </div>`;
  }
  const isGlobal = skill.scope !== 'project';
  const only = !isGlobal && attached.size === 1 ? [...attached][0] : '';
  return `<div class="skills-menu" role="menu" aria-label="${esc(`Where ${name} lives`)}">
    <p class="skills-menu-head">Where it lives</p>
    ${item('Global, in every harness you care about', 'global', isGlobal && !attached.size)}
    ${projects.map(p => item(`${only === p.id ? 'Only in' : 'Move to'} ${p.name}`, `project:${p.id}`, only === p.id)).join('')}
    ${isGlobal && projects.length ? `<button type="button" class="skills-menu-item is-sep" role="menuitem" data-act="where-step" data-slug="${esc(skill.slug)}" data-step="add">Keep global and add to a project…</button>` : ''}
  </div>`;
}

// The chip beside a skill's name says where it lives; on the Mac its menu
// moves the skill into a project or back.
function whereHtml(skill, { manage, menu, projects }) {
  const label = whereLabel(skill);
  if (!label) return '';
  if (!manage) return `<span class="skills-where">${esc(label)}</span>`;
  const open = menu.slug === skill.slug;
  return `<span class="skills-where-wrap">
    <button type="button" class="skills-where" id="skills-where-${esc(skill.slug)}" data-act="where-menu" data-slug="${esc(skill.slug)}" aria-haspopup="menu" aria-expanded="${open}" aria-label="${esc(`${skill.name || skill.slug}: ${label}. Move it`)}">${esc(label)}${CARET_ICON}</button>
    ${open ? whereMenuHtml(skill, menu.step, projects) : ''}
  </span>`;
}

function actionHtml(skill, { manage, busyKey, ignoredRow }) {
  if (!manage || skill.kind === 'orc-plugin') return '';
  const name = skill.name || skill.slug;
  const ignoring = busyKey === `ignore:${skill.slug}` ? 'disabled' : '';
  if (ignoredRow) {
    return `<button type="button" class="skills-link-btn" data-act="ignore" data-slug="${esc(skill.slug)}" data-ignored="0" aria-label="${esc(`Stop ignoring ${name}`)}" ${ignoring}>Stop ignoring</button>`;
  }
  const meta = tidyMeta(skill);
  if (!meta) return '';
  const busy = busyKey === `tidy:${skill.slug}`;
  return `<button type="button" class="settings-btn-inline skills-row-btn" data-act="tidy" data-slug="${esc(skill.slug)}" data-kind="${esc(meta.kind)}" aria-label="${esc(`${meta.button} ${name}`)}" ${busy || busyKey === 'sync-all' ? 'disabled' : ''}>${busy ? 'Working…' : esc(meta.button)}</button><button type="button" class="skills-link-btn" data-act="ignore" data-slug="${esc(skill.slug)}" data-ignored="1" aria-label="${esc(`Ignore ${name}`)}" ${ignoring}>Ignore</button>`;
}

// The whole row opens the skill, and its name is the link the keyboard
// reaches. Its state is in words; a skill that needs tidying carries its fix.
function rowHtml(skill, index, options) {
  const meta = tidyMeta(skill, options.targets);
  const name = skill.name || skill.slug;
  const description = skill.description || '';
  const tone = meta && !options.ignoredRow ? ` is-${meta.tone}` : '';
  const words = meta ? meta.text : goodWords(skill, options.targets);
  const toggle = options.manage && skill.kind !== 'orc-plugin'
    ? `<orc-switch id="skills-enable-${esc(skill.slug)}" data-enable-skill="${esc(skill.slug)}" aria-label="${esc(`Enable ${name}`)}"${skill.enabled === false ? '' : ' checked'}${options.busyKey ? ' disabled' : ''}></orc-switch>`
    : '';
  return `<li class="skills-row is-${skillTone(skill)}" data-skill="${esc(skill.slug)}" data-act="open-skill" style="--skills-i:${index}">
    <div class="skills-row-skill">
      <div class="skills-headline">
        <a class="skills-row-name" href="${skillHash(skill.slug)}">${esc(name)}</a>
        ${whereHtml(skill, options)}
      </div>
      <p class="skills-row-desc${description ? '' : ' is-empty'}"${description ? ` title="${esc(description)}"` : ''}>${esc(description || 'No description in SKILL.md')}</p>
    </div>
    <span class="skills-state${tone}">${esc(words)}</span>
    <div class="skills-row-act">${actionHtml(skill, options)}${toggle}<span class="skills-row-open" aria-hidden="true">${CHEVRON_ICON}</span></div>
  </li>`;
}

function sectionHtml({ id, title, skills, start, options, expanded, limit }) {
  if (!skills.length) return '';
  const cut = limit && !expanded && skills.length > ROW_LIMIT + 1 ? ROW_LIMIT : skills.length;
  const shown = skills.slice(0, cut);
  if (cut < skills.length && options.lastToggledSlug) {
    const toggled = skills.findIndex(skill => skill.slug === options.lastToggledSlug);
    if (toggled >= cut) shown.push(skills[toggled]);
  }
  const rows = shown.map((skill, index) => rowHtml(skill, start + index, options)).join('');
  const more = skills.length - shown.length;
  return `<div class="skills-section is-${id}">
    <h3 class="skills-section-head" id="skills-section-${id}">${esc(title)}<span class="skills-section-n">${skills.length}</span></h3>
    <ul class="skills-rows" aria-labelledby="skills-section-${id}">${rows}</ul>
    ${more ? `<button type="button" class="skills-more" data-act="more" data-section="${id}">${more} more</button>` : ''}
  </div>`;
}

// `sections` is listSections(): the skills that need tidying, the ones with
// nothing to do and, when shown, the ones you ignored.
export function skillListHtml({ sections = {}, targets = [], projects = [], manage = false, busyKey = '', menu = {}, expanded = new Set(), lastToggledSlug = '', showIgnored = false, searching = false } = {}) {
  const options = { targets, projects, manage, busyKey, lastToggledSlug, menu: menu || {} };
  const groups = [
    { id: 'tidy', title: 'Needs tidying', skills: sections.tidy || [] },
    { id: 'good', title: 'All good', skills: sections.good || [] },
    ...(showIgnored ? [{ id: 'ignored', title: 'Ignored', skills: sections.ignored || [], ignoredRow: true }] : []),
  ];
  let start = 0;
  const html = groups.map(group => {
    const out = sectionHtml({
      ...group,
      start,
      options: { ...options, ignoredRow: Boolean(group.ignoredRow) },
      expanded: expanded.has(group.id),
      limit: !searching,
    });
    start += group.skills.length;
    return out;
  }).join('');
  return html ? `<section class="skills-listbox" aria-label="Skills">${html}</section>` : '';
}
