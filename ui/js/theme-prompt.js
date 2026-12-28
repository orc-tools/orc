// What the theme creator's run is told, from the answers given on its screen.

// Where a theme's own files are on this computer. Orc's themes are read from
// the running release; one from outside Orc from the folder or copy it uses.
export function themeFolder(plugin) {
  if (plugin.linked) return plugin.linked;
  if (plugin.bundled) return `~/.orc/runtime/current/${plugin.private ? 'private' : 'app-plugins'}/${plugin.id}`;
  return `~/.orc/app-plugins/${plugin.id}/${plugin.digest}`;
}

const SEND_OFFS_ON = `Include send-offs, the silent full-screen scenes Orc plays when I merge or open a PR:
- Write scene.js and name it as scene in contributes.theme. Its default export has look, yeet (plays on a merge) and pr (plays on Open PR). "Scene modules" in the README below says what each returns. Import three.js and the stage helpers from /theme-kit/4/, so it needs no build step.
- Orc owns the timing: SCENES in ~/.orc/runtime/current/ui/js/scene-poses.js says when the page tears open, when the act lands and when the scene ends. Every frame depends only on the time render(time) is given.
- Read scene.js in ~/.orc/runtime/current/app-plugins/alpenglow (drawn on a 2D canvas) and swamp (three.js) for two ways to do it. Give this theme acts of its own that suit the look, a different one for each.
- Star Gary and Sheila, Orc's two orcs, dressed for this theme. Make gary.png and sheila.png to match, each a 512×512 PNG cutout on a transparent background, and name them in contributes.theme. Start from Orc's own pair in ~/.orc/runtime/current/assets/persona/ so they stay the same two characters. If you cannot make images well, leave both fields out and say so in your report.
- Look at both with \`orc-shot send-offs-theme yeet --theme ~/.orc/custom-plugins/<id> --gif\` and fix what looks wrong.
- Send-offs play only while they are on in Settings → Appearance. Tell me so in your report.`;

const SEND_OFFS_OFF = 'Do not add send-offs: no scene module, and no gary or sheila pictures.';

const SCENE_ON = `Include an agent scene on the new prompt screen, under the prompt box:
- Mount it from frontend.js with extendProjectComposer from /js/activity.js. Read app-plugins/bricks/frontend.js and workshop.js in ~/.orc/runtime/current for how Bricks does it.
- It starts small and grows with the project's sessions. projectSessions(path, {workingOnly: true}) gives the ones working now. Listen for orc:runs and orc:settled-changed on the document, so it reacts as agents start, work and finish.
- Mount it when the theme is painted and dispose of it when another theme is, through defineFunMode's onPaint.
- Draw a still version when reducedMotion() is true, and keep it clear of the prompt box at phone width.`;

const SCENE_OFF = 'Do not add an agent scene to the new prompt screen.';

const NO_CODE = 'With neither of those, this is a no-code theme: do not add a frontend, scene or components module.';

// `base` is the plugin to build something similar to, or null to start from
// scratch. `withPictures` adds the attached pictures' lines to the look.
export function themePrompt({ look, base = null, sendOffs, scene, notes }, withPictures = text => text) {
  const extra = notes.trim();
  return [
    `Make me a custom Orc theme as its own application plugin.

## The look

${withPictures(look.trim() || 'Take the look from the attached pictures.')}`,
    base && `## Start from ${base.contributes.theme.label || base.name}

Build something similar in spirit to the ${base.contributes.theme.label || base.name} theme. Its files are in ${themeFolder(base)}. Read them for how it sets its palette, shapes and details. Give the new theme its own id and its own art: do not copy that theme's pictures.`,
    `## What to include

${[sendOffs ? SEND_OFFS_ON : SEND_OFFS_OFF, scene ? SCENE_ON : SCENE_OFF, !sendOffs && !scene && NO_CODE].filter(Boolean).join('\n\n')}`,
    `## How to build it

Read ~/.orc/runtime/current/app-plugins/THEMING.md, which lists every token and hook Orc promises a theme, and the Package contract (API 4) in ~/.orc/runtime/current/app-plugins/README.md.

1. Pick a lowercase kebab-case id that no theme in \`orc-app-plugin list\` uses.
2. Run \`orc-app-plugin new ~/.orc/custom-plugins/<id> --id <id> --name "<Name>"\`. It writes a package that already passes the check.
3. Set the palette by day and by night in theme.css, then the type and shapes. Name anything of your own --<id>-….
4. Add icon.png, a 256×256 square icon, and name it as icon in contributes.theme.
5. Run \`orc-app-plugin check ~/.orc/custom-plugins/<id>\` and fix every ✗ line.
6. Look at it with \`orc-shot agent --theme ~/.orc/custom-plugins/<id>\` in light and dark, and fix what looks wrong.
7. Take its pictures for the Themes page with \`orc-shot theme-pictures --theme ~/.orc/custom-plugins/<id>\`, and look at them in its pictures folder. Take them again after any change to how it looks. With no \`orc-shot\` on this computer, leave them out: the page then draws a small model of Orc instead.
8. Run \`orc-app-plugin link ~/.orc/custom-plugins/<id>\`. It then appears on the Themes page.

Keep the package outside any repository. Do not switch Orc to the new theme.`,
    extra && `## Notes from me

${extra}`,
  ].filter(Boolean).join('\n\n');
}
