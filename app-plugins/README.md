# Orc application plugins

These are executable, trusted application packages managed by `orc-app-plugin`,
which owns their installation, enablement, and command/skill links.
There is no marketplace or sandbox: plugin code has your permissions.

## Installation choices in Settings

Each switch in the Plugin hub uses the local registry to add, enable or disable
a tool. Turning one off keeps its files. With **Settings sync** on, choose
**Same plugins on all my computers** in **Settings → Plugins** to share choices.
Only reviewed public tool IDs in the release catalog qualify. Git, linked and
private packages stay local to this computer under Settings sync.
A tool cannot opt itself in via its manifest. The only optional shared values
are the Amp email suggestion and Linear workspace. No package code or general
plugin configuration travels with the choice.

## Install and manage

From an installed Orc, or using `bin/orc-app-plugin` in this checkout:

```sh
orc-app-plugin list
orc-app-plugin add jellyfish
orc-app-plugin disable jellyfish
orc-app-plugin enable jellyfish
orc-app-plugin remove jellyfish
orc-app-plugin install /absolute/path/to/package
orc-app-plugin install --git "$GIT_SOURCE" --ref "$COMMIT" --subdir path/to/package
orc-app-plugin install --git git@github.com:owner/repo.git --branch orc-plugin [--subdir path/to/package] [--follow]
orc-app-plugin follow example        # or: pin example
orc-app-plugin update example
orc-app-plugin git-check
orc-app-plugin new /absolute/path/to/new-theme
orc-app-plugin check /absolute/path/to/package
orc-app-plugin link /absolute/path/to/theme
```

A plugin installed with `--branch` remembers its repository and branch. It stays
on the commit it installed (pinned) until you run `update`, or, with `--follow` or
`follow`, Orc installs each new commit on the branch: it checks when Orc starts and
about once an hour (`git-check` checks now). A pinned copy says how many commits
are newer and links to the diff on GitHub. Git uses the sign-in this machine
already has (the GitHub CLI's credential helper, or SSH) and never prompts. A
failed check or update keeps the working copy and shows why on the plugin's card
in Settings → Plugins, where Install… → From Git… installs one the same way. A Git
plugin does not follow Orc's own releases. If you accept an organization's
offer in **Settings → Plugins**, Orc installs only the commit approved through
Orc Connect, even if the branch moves.

`new` scaffolds a self-contained no-code theme (`orc-plugin.json`, `theme.css` with
day/night/auto palettes and component shape tokens, and `favicon.svg`) ready to
check, link, or screenshot with `orc-shot agent --theme /absolute/path/to/new-theme`.
`check` holds a package to what Orc promises themes ([THEMING.md](THEMING.md)):
missing palette tokens, the contrast floors, and any token, hook or page module
Orc does not promise. It exits 1 while something is wrong. `link` is for working
on a theme: Orc reads the folder in place instead of pinning a copy, and open
windows pick up a saved edit within a few seconds. Only themes, with an optional
`frontend` or `components`, can be linked; `remove` unlinks one and leaves the folder alone.

The Themes page (`#themes`) shows each theme by two pictures of Orc in it, the prompt
screen and a chat, and uses one when you press Use. They come from the theme's own
`pictures` folder, where `orc-shot theme-pictures --theme <folder>` puts them by day
and by night with a small copy of the icon. Add `--motion` to record the same screens
as looping WebPs. Once present, the loops refresh with the stills. Recording needs
`img2webp` and either `ffmpeg` or `magick`. Take the pictures again after a change
to how the theme looks. The folder can be a Git checkout: `orc-shot` photographs its files as they
are, committed or not, and leaves out what Git ignores. A theme without them shows as a small model of Orc's window painted with
its `theme.css`, and `check` says what is missing without failing. One of Orc's own
themes can be on the page before it is installed, and Use installs it. A theme from
outside Orc shows once it is installed. Settings → Appearance switches each theme on
and off; one switched off leaves the page and the command palette and keeps its files.

Installs say whether a package runs code. A theme of CSS, pictures and declarative
manifest fields (`favicon`, `announce`, `backdrop`) is
**no code**; anything with a `scene`, `components`, `frontend` or other
contribution **runs code** with your permissions, and installing one from outside
Orc prints a warning. Settings → Plugins labels packages from outside Orc the same way.

`GIT_SOURCE` must be an explicit HTTPS/SSH URL or absolute local Git repository.
Use existing Git authentication, never a URL containing credentials. Git installs
resolve a commit and copy only its package subdirectory. They run no repository
hooks, submodules, install scripts or builds. Explicit local/external installs are
pinned copies; reinstall explicitly to update. Build generated assets before installing.
Bundled packages instead use the selected immutable Orc release: upgrading Orc
updates their code, and rolling Orc back restores it. Installed/disabled/available
choices and the selected theme survive both operations. External packages
do not follow Orc upgrades. There is no separate bundled-plugin update action.
Disable external packages with frontend/backend entrypoints before replacing their code;
an attempted live replacement fails without changing the working revision.
Wait for pending cleanup in Settings before enabling the replacement.

`--home /absolute/disposable/home` goes **before** the action and isolates state.
`--expected-revision N` rejects a stale mutation; `list` returns the revision.
Removal keeps user data and pinned revisions, and never stops an independently
started service or deletes a worktree. Foreign command/skill files are refused.

First launch offers the bundled catalog; Settings manages both that catalog and
explicitly installed external packages. Swamp is required so there is always a
real fallback; Projects and Automations are required because they are part of Orc.
A required package without a theme has no row in Settings → Plugins. A required package is switched on at startup even where an older Orc had it off. A fresh unattended installation can select optional packages with
`./install.sh --plugins=jellyfish` (empty `--plugins=` selects only the required packages).
Without that flag, a fresh shell install enables required packages, public
themes and packages marked `onByDefault`. So does the graphical installer. Its
theme choice sets which one Orc uses.

After setup, Orc enables new public themes once, without switching the active
theme. The registry remembers IDs in `catalogSeen` so themes you skipped,
disabled or removed stay off. Other new optional plugins stay off unless
you choose them or they qualify for adoption below.
On the first upgrade from a registry without catalog history,
Orc records the current catalog without installing previously omitted optional
plugins. Custom packages outside the bundled catalog still use the explicit
install command above.

An older Orc did switch new bundled plugins on. Rex came on that way, so the
registry switches it off once where that is how it came on (it is listed in
`upgradeAdopted` but sets no adoption flag) and records it in
`unaskedAdoptionsUndone`, so switching it back on sticks.

A bundled package that takes over behaviour core used to have sets
`"adoptOnUpgrade": true`. A registry that finished setup before the package
existed installs and enables it once, the next time Orc starts or installs, so
the behaviour keeps working without a manual step, along with any missing
dependencies; a disabled dependency stays disabled and blocks adoption until
enabled. The registry records each
adopted id in `upgradeAdopted`, so a later disable or removal sticks. A fresh
default setup and an explicit `--plugins` choice record every
such package without enabling the ones left out.
`orc-app-plugin adopt` runs the same step by hand.

An optional package that sets `"onByDefault": true` is included in a fresh
install, from the shell or the graphical installer, where its platform is
supported.
The installer's Plugins step does not offer it, and `./install.sh
--plugins=…` installs only the optional packages it names. For example,
[QA browser](qa-browser/orc-plugin.json) sets both `onByDefault` and
`adoptOnUpgrade`, so older installations get it once too. Turning it off
afterwards sticks. A required package is always on and takes no
`onByDefault`.

A package that only some machines were using sets `"adoptOnUpgradeIf"` to a
home-relative file under `.orc/` instead. It is off for a new install; a machine where that file
exists (and is not empty) gets it installed and enabled once, recorded in
`upgradeAdopted` like the rest.

Subscription usage was a bundled plugin and is now part of Orc: the sidebar
allowance rows and the Usage card that opens Settings → Account, whose Show in
sidebar switch hides the rows. Sticky notes and Reminders are also now part of
Orc: Chat reminders and alerts stay baked in, and the home-screen toggles live
in the bottom-right Home screen settings popover (preserving enabled state on
upgrade). The first start of a release without a retired package drops its old
registry record, as it does for the retired MSN theme.

The bundled **MCP server** package (`app-plugins/mcp`) is opt-in and off by
default. It owns `orc-mcp`, the isolated Python MCP SDK runtime, LAN-only HTTP
access, OAuth consent, and static tokens, and supplies `connect_bot_provider()` for the optional private
Connect endpoint.
Core keeps the operation catalog (`ui/operations.py`) and bridge credential
check (`ui/bridge_credential.py`), and answers the bridge only while `mcp` is
enabled.

## Templates from a plugin

An enabled package's backend service may bring templates. Orc asks each time it
shows or uses one, so they come and go with the package. What somebody already
made from one is theirs and stays. A template that is not whole is left out.

- `vault_templates()` returns a list of finished pages for New vault, each
  `{id, label, name, purpose, guide, folder, cover, fact}`. `folder` is an
  absolute path that holds `body.html`, `style.css` and `brief.md`. `cover` is a
  picture in the package and `fact` a few words for the shelf; both are optional.
- `automation_templates()` returns `{name: bundle}`, each shaped like the
  `orc-automations.json` in an exported zip. Its optional `gallery` holds the
  `mark`, `timing`, `needs` and `description` that the page of templates shows,
  beside the first banner in the bundle. A name one of Orc's own examples has
  (`prep`, `ci`, `linear`, `goals`, `review` or `webhook`) is not shown there.

## Package contract, API 2

Installer output is concise; it prints the full log's location, and
`--verbose` streams details. No redirected input waits for a terminal prompt.

## Package contract, API 4

Each directory has `orc-plugin.json`. A minimal theme is:

```json
{
  "apiVersion": 4,
  "id": "paper",
  "name": "Paper",
  "version": "1.0.0",
  "description": "A quiet paper palette",
  "contributes": {
    "theme": {"id": "paper", "label": "Paper", "css": "theme.css", "added": "2026-12-23"}
  }
}
```

Its `theme.css` sets the palette by day, and by night twice: once for Dark, once
for Auto at night.

```css
:root[data-paper] {
  --bg: #faf8ef; --panel: #fffdf5; --border: #b9b29c; --text: #30362c; --heading: #1d211a;
  --muted: #6f6a5a; --accent: #2f5d8a; --accent-soft: #e8e2cc; --chip: #ece6d2; --code: #f1ecdc;
  --green: #3f6b2e; --yellow: #7a5a12; --red: #a8323f; --purple: #6a4a8a; --cyan: #1f6466; --orange: #8f4f1c;
}
:root[data-paper][data-theme="dark"] {
  --bg: #1c1b17; --panel: #22211c; --border: #4a463b; --text: #d8d3c4; --heading: #f1ecdc;
  --muted: #8a8472; --accent: #8fb6dc; --accent-soft: #2e2c24; --chip: #2e2c24; --code: #26241e;
  --green: #9cc77f; --yellow: #d9b866; --red: #ec8a8a; --purple: #bfa3dc; --cyan: #82c4c0; --orange: #e8a06a;
}
@media (prefers-color-scheme: dark) {
  :root[data-paper]:not([data-theme="light"]) { /* the same night tokens */ }
}
```

A token left out comes from Swamp. [THEMING.md](THEMING.md) lists every token and
hook Orc promises, with Swamp's values; anything of your own starts with the theme
id (`--paper-ink`, `.paper-cloud`). The host loads enabled styles before paint and
synchronizes the selected theme with artifact frames. Looking through the Themes page
loads no theme's styles and saves nothing; Use does both.

`apiVersion` is the version of that promise. A release that removes or renames a
token, hook or kit export raises it and lists each change under **Theme changes**
in its notes. Orc loads packages made for older versions and refuses packages
made for newer versions. Run `orc-app-plugin check <folder>` for compatibility
guidance.

Opening or leaving a separate screen (Settings, Activity, Calendar, Server logs and so on)
plays a View Transition: the screen being left shrinks back into a blur and fades
over the next one, as the open run does when you settle it. The docked sidebar is
on both screens, so it stays still while the rest of the page blurs. Moves between
runs, project home and the Assistant stay instant. While it runs, `<html>` carries
`data-view-transition` naming the destination (`settings`, `activity`, `run`, …)
and `--orc-view-x`, `--orc-view-y` (where it started, such as the clicked control)
and `--orc-view-r` (the distance from there to the farthest corner). Every theme
shares the blur, so leave `::view-transition` and its layers alone. Reduced motion
skips it entirely.

A package may set a top-level `icon` (a PNG in the package) for its plugin hub row; a theme's own `icon` serves when it has none.

Optional theme fields: `added` (the day the theme first shipped, such as `2026-12-23`:
the Themes page marks it New for a month from then and never shows the date; `new`
writes today's), `description`, `icon` (PNG), `gary` and `sheila` (the
theme portraits, 512 px PNG cutouts on a transparent background, with Orc's own pair as a fallback),
`favicon` (relative SVG/PNG/ICO or
`data:image/...`), `announce` (string or `{on, off}`), `backdrop` (`{svg}` or
`{gradient, opacity, blendMode}`), `components`
(ES module default-exporting optional `{runRow, statusLamp, tabBar, sidebarHead, emptyState}`
built with `el()` from `/js/theme-components.js`), `scene` (ES module), `tokens`
(generator input). A `terminal` entry is still
accepted and no longer loaded: the maximised terminal opens with the screen change
every theme shares. So are a `sound` entry, since switching themes plays nothing, and a
`radio` entry, since Radio is no longer part of Orc.
Animated `frontend.js` modules can build on `defineFunMode(spec)` from
`/js/fun-modes.js` instead of re-implementing storage, favicon restore and
press/trail loops. Give it `homeLayerId` and `buildHomeLayer` to keep a layer
of the theme's own on the new-run screen, under the composer and the notes:
Orc lays it again each time that screen is rebuilt.

Over that layer a theme can stand a living world, a WebGPU scene that shows the
project's runs happening (see Dino). Build it out of that painting: while
nothing happens it should look like the Home it covers, and each run and merge
adds to that. Pass your painted layer, with an `id` of its own, to `createWorld`
from `world.js` in the scene kit, with the `projectSessions` and current project
that `extendProjectComposer` gives you, and a `grow()` that builds the scene;
the comment above `createWorld` lists what the scene answers to. A scene that
shows every computer's runs at once, as the bundled ones do, takes its list from
`followRuns`, which also keeps the line that counts them. `openGpu` gives a
send-off the same graphics chip on the same terms, and `daylight()` tells a
scene whether it is day. Notes, buttons and the prompt lie over a scene, so
answer only a press or a move whose target matches `OPEN_GROUND`.

Orc's side decides when the world exists. It needs a real WebGPU adapter, a Home
wider than 700px and motion allowed, and calls your `today()` wherever it cannot
run. One that fails or is too slow for the chip is not tried again until the page
is loaded again. It draws at full rate while something moves and 20 times a
second otherwise. When Home closes, or has been hidden for 30 seconds, it keeps
what `save()` returns and lets the graphics chip go. The merges the reader
missed, or left before they could be seen, arrive as one event when they come
back.

### Agents map

Declare `"townlet": "townlet/world.js"` inside `contributes.theme` to draw
your own world in Agents. The module’s default export is a Townlet world
description or a function that receives `color` and returns that description.
Use `color('--accent')` to read a theme colour. For a complete example, see
[Basics](basics/townlet/world.js). Orc handles the live agent data, selection,
camera and job tickets. A theme without a world uses its colours on the
default Townlet map. The optional world runs code with the user’s permissions.

### Scene modules

Scene modules import three.js and Orc's scene engines from the scene kit at
`/theme-kit/4/` (`three.js`, `stage.js`, `party.js`, `factory.js`,
`factory-layout.js`, `world.js` and Swamp's `swamp.js`), so an outside scene is a plain ES module
with no build step; THEMING.md lists what each promises. Frontend
modules may import the page modules THEMING.md lists, and only those exports.
Scene modules default-export an object with `look` and constructors (`yeet` and `pr`);
constructors return `{canvas, render(time), dispose()}`, with
`masksPage: true` from one that hides itself behind the page (see `createPageMask` below), so the
host does not also cut its usual window in the canvas as the page opens. See the
existing packages for the choreography arguments: a constructor gets `(container, title,
word)`, where `word` is what the host says over the scene. A look with `plain: true` (Basics)
takes the plain choreography in `ui/js/scene-poses.js`: the page parts down a straight seam,
and the host's own word stays hidden, so the scene draws `word` itself. Set
`drawsWord: true` on the look to draw the supplied caption while keeping the usual
paper movements, as Phosphor does. A cast posed from keyframes that throws sprites
about (Uwu's kitty) takes `keyframes`, `sample`, `particles` and `spray` from
`ui/yeet/cast.js`. One that moves its hands along point tracks and bursts into solid
flecks (Christmas's snowman, Spooky's ghost) takes `keysV`, `createFlecks`, `fling` and
`contactShadow` from the same module, and one with jointed limbs (the snowman's arms,
Spooky's skeletons, Upside Down's kid) bends each with `bendLimb`. One that comes through the
page itself (Upside Down's monster) takes `createPageMask` and `screenPoint` from `ui/yeet/tear.js`:
the mask is the host's two papers as a sheet that draws nothing, so the scene shows only where
they have parted, and its `edge` says where a torn edge is on screen for a hand to hold.
`node app-plugins/build.mjs` builds the kit into `ui/vendor/theme-kit/` and each
bundled scene from `build.scene` into the manifest's `contributes.theme.scene`,
with its imports of three, `ui/yeet` and Swamp's scene pointed at the kit, so a
bundle carries only the theme's own code.

A scene module may also export `factory(container, options)`, the floor of a
run's Factory tab; a theme without one gets Swamp's. The bundled themes build it
with `createFactory(container, skin, options)` from `ui/yeet/factory.js` and keep
the skin in `factory.js` beside the scene. Orc loads that file directly for its
own scene builds, so its default export must work as a browser module without
the send-off bundle. The floor is flat SVG, tipped back a
little so a round platform shows as an ellipse with a short side below it. The
engine owns the data, layout and choreography: the run's own agent is the hall
in the middle, and each subagent and Orchestrate worker gets a platform in the
rings round it (`slotPosition` in `factory-layout.js`), the sides and the front
first, joined to the hall by a curved path. The path to a station still at work
is the bright one. Only what the run really handed over moves along them: blips
run out to a station each time its agent is given instructions, more for a
bigger hand-off; a finished job's crate pops up, rides the path back into the
hall and is counted as it lands, followed by blips for the size of the result;
and an Orchestrate worker's crate waits on its platform until the main agent has
taken the result. A station whose agent has finished or been stopped stands lit
a few seconds more, then is decommissioned: whoever works it leaves, its lamp
goes out, its path is taken up and it turns to its empty look, greyer the
longer ago its agent closed (a day brings the most). It keeps its place until
the floor is full and a newcomer needs it; the oldest decommissioned station
makes way first. A floor that opens on a run already shows its closed agents'
stations decommissioned. A failed station stays lit, ringed in `--red`. The
advisor the main agent asks reads on its own platform beside the hall while it
reads, pages drifting to it along a dotted way; its answer goes back as a light.
Picking a piece zooms the floor in on it, and dragging, the wheel and the
corner buttons pan and zoom it.

A skin is an object of optional parts; a part the skin leaves out, or one that
draws no SVG (a skin made for the old three.js floor), comes from `stock`. Each
part returns SVG markup, drawn about its own spot on the floor at 0,0 with y
down the screen, in CSS pixels at the floor's own scale: a station's top is
about 34 by 18 (`STATION_RIM`) with a side about 9 deep, and the hall's about 92
by 44 (`HALL_RIM`). Each builder receives a kit: the resolved `palette` (plain
CSS colours), `mode`, `reducedMotion`, `color(keyOrColour)`, `n(number)` (to a
tenth) and shape helpers that return markup: `disc({rx, ry, side, top, wall,
rim, rimWidth, dash, shadow})` (a round platform and its shadow), `slab({rx, ry,
side, top, left, right, rim, rimWidth, dash, shadow})` (a square one turned to
a diamond), `cube({size, height, color, x, y})` (a box seen from its corner),
`shadow(rx, ry, y)`, and the advisor's `books({x, y})` and `openBook()`. A
colour is a palette key or a CSS colour. `createKit(skin, {mode})` builds the
same kit outside a page, for tests.

- `palette: {light, dark}` sets CSS colours by name. The engine reads
  `ground` (the floor's colour, which it sets as `--factory-stage-bg`),
  `shadow`, `post` (a lamp's post), `crate`, `blip`, `page`, `pageEdge`,
  `link` (the advisor's dotted way), `light` (its answer), `ring` (a picked
  piece), `ruin`, `ruinEdge`, `off` (an unlit bulb), `cloud` (under a cloud
  agent's platform) and the lamp colours `busy`, `ok`, `fail`, `queued`,
  `idle` and `wait`. Keys left out come from the theme's tokens; other keys are
  the skin's own. Values are strings. `backdrop(kit)` may return a CSS
  background to stand the floor on instead of the plain `ground`, such as the
  theme's own sky.
- `ground(kit)` returns `{tile: {width, height, svg}}`, one tile of the
  ground's decoration, laid as a pattern under the whole map so every run's
  town shares it; keep it sparse and seamless.
- `hall(kit)` returns `{svg, creature, creatureScale, lamps, label, rim,
  front}`: `creature` (`[x, y]`) is where the main agent's creature stands
  (1.5 times its size unless `creatureScale` says otherwise), `lamps` the feet
  of the lamp posts the engine lights in the main agent's state, `label` how
  far above the hall's spot its label hangs, `rim` its top's `{rx, ry}` for
  paths, picking and the ring, and `front` markup laid over the creature.
- `station(kit, kind, spot)` returns `{svg, creature, lamp, job, label,
  queuedLabel, rim, front}`, where `job` is where an uncollected result's crate
  waits. `kind` is `subagent` or `worker`, and `spot` is `{slot, side, ring,
  index}`: where the station stands and how many of its kind came before it, so
  a skin can draw each one differently. A queued station stands faint with
  nobody at it.
- `creature(kit, kind, spot)` returns markup for whoever works there, about 22
  across, with `kind` `main`, `advisor`, `worker` or `subagent` (`spot` is null
  for the first two).
- A hall, station or advisor can reserve space for a face or tool with
  `labelClear: [x, y, width, height]`. Give the box's bottom centre relative
  to the platform. The floor scales the box and steers labels around it.
- `ruin(kit, kind, spot)` returns `{svg, lamp}`, the decommissioned station's
  empty look; the engine adds an unlit lamp.
- `advisor(kit)` returns `{svg, creature, creatureScale, lamp, page, label,
  rim, front}` for the advisor's own platform; `page` is where pages land.
- `crate(kit)`, `blip(kit, direction)` (`down` for instructions, `up` for a
  result's bytes) and `page(kit)` return markup for what travels; `path(kit)`
  returns the path's stroke layers, bottom first: `[{color, width, dash,
  opacity, cap}]` (`cap` is a `stroke-linecap`, round by default). A skin with
  `mirror: true` draws its crate and blips facing right, and the engine turns
  them to face the way they travel.
- `work(kit, kind, hall)` returns markup laid over the hall while the main
  agent does that kind of work: `think`, `read` (reading and searching),
  `edit` or `run` (commands and other tools). `hall` is what the skin's own
  `hall` returned, drawn about the hall's spot. Each kind is the theme's own
  picture of that work, such as Swamp's steam off the cauldron for `run`, and
  every one moves (see Motion below); the hall shows at most one at a time and
  none while the agent is not working.
- `pile(kit, hall)` returns `{svg, from, step, places}`: the ground the main
  agent's pile stands on, drawn about its own middle and reaching no more
  than 52 across and 18 up or down from it, standing free of the hall.
  Whatever stands on that ground, its pieces and any frame they hang or
  stand in, keeps to the stack's own pyramid (`pileReach` in
  `ui/yeet/factory-layout.js`): 49.5 either way just above the ground,
  narrowing to 27.5 at 52 high and nothing above that; `from`
  (where each piece leaves the hall, from the hall's spot); and either `step`
  (`[across, up]` between pieces in rows of 8, 7, 6, 5 and 4, each filled
  from the middle out) or `places` (30 `[x, y]` spots from the pile's middle,
  bottom row first). The engine stands the pile behind the hall on the right,
  where no path of the first ten stations runs, and leaves it off a judge's
  floor, whose candidates stand there. The pile gains a piece for every ten
  tool calls the main agent finishes, 30 at most.
- `piece(kit, failed)` returns markup for one piece of the pile, its foot at
  0,0, about 11 across: something from the theme's world, never the crate
  results ride in. `failed` marks one standing for a call that failed, in the
  theme's red. `kit.failureMark({x, y, fill, ink})` puts a contrasting cross
  on a red disc centred at `[0, -5]` by default. Use `fill: null` to draw
  just the cross on a red part of the object. Keep it clear of the row above.

Motion is the engine's: it moves things with `transform` and `opacity` and
writes nothing on a frame where nothing moves. A skin marks the parts that move
while a piece works with the classes `ff-bob` (the default for creatures),
`ff-glow`, `ff-pulse` and `ff-rise`, and for the hall's work also `ff-puff`
(rises, swells and fades, like steam), `ff-fall` (drops in from above-left and
fades), `ff-flick` (flashes and shrinks, like a spark), `ff-spin` (turns about
its own middle), `ff-sway` (rocks about its own foot), `ff-blink` (switches
dim and bright) and `ff-drift` (sways side to side). They never run with
reduced motion; an inline `animation-delay` staggers one and an inline
`animation-duration` slows it. A moving part carries no `transform` of its
own, which its animation would replace: place it with a `<g>` around it. Draw with plain shapes and solid fills:
no filters, SMIL, text, pictures, ids or links, so floors never clash and
WebKit never repaints for a filter. `tests/test-factory-skins.js` holds every
bundled skin to this.

For pre-rendered parts like the Bricks crew, declare `sheets` on the skin.
Each entry maps a name to `[new URL('./file.webp', import.meta.url), width, height]`
in source pixels. Use a nested `<svg data-ff-sheet="name">` with a `viewBox`
for the crop and `overflow="hidden"`. The floor inserts the same-origin WebP
when it builds the part. Keep moving pieces separate. A skin may supply
`lamp(kit)` with the signal colour inherited as its fill and a station may
return `failure` markup to show in place of the default red ring.

A fitted `layout` can supply station `slots` as pairs of coordinates, an
`advisor` point, a `pallet` point and a `hall` box including the pallet.
The `workshop` and `station` boxes mark the areas that nameplates must
leave clear. `frame`, `compact` and `solo` take the options of `fitView`.
With `belts`, cargo runs behind the models and the advisor has a belt too.
For a crane, the pile supplies `hoist` with a `pin` point, cable `color` and
`hook` markup relative to the foot of each brick. The hoist returns to
`from` between lifts. See `bricks/factory.js` for the complete example.

For creatures with moving joints, set `articulated: true` on the skin.
The body stays planted. On the moving parts use an animation such as
`animation: dino-blink 4.8s var(--ff-motion)`. The floor supplies the easing,
repetition and stagger only while the creature works with motion enabled.
Leave out the fallback so the animation stops when the variable goes away.

Every run's floor is a town on one map. When the Factory moves to another run,
the view slides over the shared ground from the town being left to the one
ahead, which fills in as its feed lands.

The sidebar's Settled shelf, closed as a tab at the foot of the run list and
open as a drawer over it, takes its shape from tokens a theme may set:
`--settled-shelf-radius`, `--settled-shelf-border-width`,
`--settled-shelf-border-color`, `--settled-shelf-bg` and
`--settled-shelf-shadow`, with `--settled-head-justify` placing the label
(`flex-start` by default). Orbit makes the shelf a planet's horizon with them.
The closed shelf spans the sidebar from edge to edge, clear of the list's
scrollbar, and the list ends where it begins however tall a theme makes it.

A skin's `backdrop`, or else its `ground`, sets `--factory-stage-bg`, the
backdrop behind the floor.
`orc-shot factory --theme <id> --gif` captures a delivery in progress (in this
checkout). Swamp's palette generator remains `bin/orc-theme --write`.

Other supported contributions:

- `frontend`: ES module exporting `activate({signal, base, commands, status, accounts, settings, view, viewGroup, folder, runTab, mainTab, assetsExplorer, feedbackNote, setupMcp, threads})`.
  Return a disposal function. Own and remove all DOM, timers, audio, observers,
  channels and listeners. Abortable work uses `signal`. `commands(read)` supplies
  palette entries; `status(value)` supplies a sidebar status.
  `view({hash, subroutes, wide, sidebar, show, hide})` registers a top-level screen with the existing
  router and View Transitions; pass `subroutes: true` when `#<hash>/…` paths belong
  to the same screen, and `show(hash)` receives the routed hash (see Pull requests).
  Orc hides whatever else fills the main area before it calls `show`, so the
  package only shows its own element there and hides it in `hide`.
  `wide: true` gives the screen the whole window beside the navigation rail: the
  run list folds while it is open and comes back as it was when the reader leaves.
  A function gets the routed hash and answers for each of the screen's addresses.
  If `#<plugin-id>` and its subroutes all open that wide screen, set `"wideView": true`
  at the top level of `orc-plugin.json` so direct links start folded before `view` runs.
  `sidebar` (`{id, title, element, closeLabel}` or a function returning it) mounts
  the screen's own list into the shared sidebar shell under `#sidebar-head` and
  above `#sidebar-usage`, keeping the header, machine switcher and collapse
  controls in place (see Evals).
  The package owns its navigation, DOM and styles;
  its disposal must hide the screen and navigate away if it is open (see Calendar).
  `viewGroup({id, buttonId, badgeId, caption, ariaLabel, icon, tab})` joins a
  shared sidebar footer button with other views under the same group `id`. When
  only one registered tab is visible, the footer button opens it directly with
  no tab bar; when two or more are visible, Orc renders a top tab strip above
  the active screen and returns `{update({visible, keep, badge, label})}`.
  `folder({hue, chroma, draw(host, {mode, signal})})` gives a package with a
  screen its own folder on the Vaults page, which lists no plugin without one.
  `hue` and `chroma` (OKLCH, `.118` by default) colour the clear plastic. `draw`
  fills `host`, an element 860px wide that Orc shrinks to the folder and nobody
  can press. It may be async. It runs when the folder comes near the screen and
  again only when `mode` turns `light` or `dark`; `signal` then aborts, as it
  does when the package stops. While `host` is empty, or if `draw` throws, the
  folder shows a line pattern.
  It returns `{update({status: {tone, text}, count, updatedAt})}` for the tab,
  the words at the end of the pocket and the ISO time the page sorts by. A
  `tone` of `gate` means the user is needed and `work` means something is
  running. `status` may be a function, for words that depend on the time. To
  change the picture between draws, keep `host` and change it. Call it as
  `folder?.(…)` in a package that also runs on an older Orc.
  `"vault": true` at the top level of `orc-plugin.json` lets such a package come
  and go like a vault: its folder's menu has **Remove from Vaults**, which
  switches it off and keeps its data, and while it is off **New vault → Start
  from a template** lists it by its name and description, switches it on and
  opens it. Leave out `viewGroup`, so its sidebar button is the user's pin (see
  Link Arcade).
  `threads(agent, list)` puts conversations the package's agent keeps outside Orc
  in the run list, each on a card that carries the agent's mark and opens its
  `url` in a new window. Pass `{openInView: true}` as the third argument after registering
  a view with subroutes to open `#<view>/<thread id>` instead. Keep the original URL for deduplication. Call it with the whole list each time, and with `[]` to
  take the cards out. A thread is `{id, url, title, place, project, messages,
  startedAt, updatedAt}`: `project` is a local checkout's path, or empty to show
  `place` instead. A run whose `threadLink` has the same `url` keeps its own row,
  and a thread older than a week rests on the Settled shelf (see Amp). A `source`
  with `waiting` (`{label, all, open, visible, warning}`) also lists threads with
  a `preview` above this computer's runs.
  `openPluginWindow({id, page, view})` from `/js/desktop-windows.js` gives a page
  that the package's backend serves under `/api/<plugin id>/` a borderless window
  of its own. The page fills it to the edges. Its top 28 pixels drag the window,
  and the window's buttons show there while the pointer is over it, so keep
  controls out of that strip. The window can move to another display, and it is back in its
  place after Orc restarts. The page's title names it, its links open in Orc, and
  once it answers 404 the window closes. A linked computer's Orc and a Windows app
  from before plugin windows show the plugin's view (`#<view>`, or `#<id>` when
  left out) in a normal Orc window instead, and a browser gets a popup. A page
  that loads `/theme-prepaint.js`, as `ui/qa.html` does, wears Orc's theme and mode from its first paint.
  A package reads the run list as `runs` from `/js/core.js` and redraws on the
  `orc:runs` event, which `document` receives after every change to that list
  (see Calendar's meeting flashcards).
  If the package also supplies a theme, its frontend starts with the app
  whenever the manifest declares another contribution such as `buildGuides`.
  Selecting the theme loads its styles and components without starting the
  frontend again. Packages with just `theme` and `frontend` load on first use.
  `assetsExplorer({label, title, itemsLabel, hash, action, when})` registers a project's standalone Assets Explorer link for a run's **Assets** tab when unchanged stream targets are hidden. Pass `hash` or `action(run)` and an optional synchronous `when(run)` predicate; `itemsLabel` names the hidden items (for example `"cutscenes and playthroughs"`).
  `feedbackNote({sub, mount, multiple})` replaces the note box that Cmd+K's Give Orc
  feedback opens for the part you point at. `sub` is the command's second line.
  `mount(host, point)` draws the box and returns its cleanup; `point.target`
  describes that part and `point.close()` ends pointing. An optional
  `picked(target)` hears of every pick, and an optional `write()` puts Just write
  in the bar. A click moves the draft to the new part. Set `multiple: true`
  to let Command-click (Ctrl-click on Windows and Linux) add or remove a part
  and Shift-click extend the selection across visible neighboring parts.
  On touchscreens, taps add or remove parts without a keyboard.
  Read `point.targets` when sending for all selected parts in order. The last
  one is `point.target`. Removing the last part hides the box and keeps the draft.
  For a file limit, mount `point.pictureChoices.node` in the note and call
  `point.pictureChoices.show(blobs)` to offer individual checkboxes. Send a
  picture only when `point.pictureChoices.includes(blob)` is true.
  `runTab({id, label, icon, when, mount, beside})` adds a tab to a run's own
  row. With `beside: true` it goes in the side panel instead, after Files, where
  it stays open next to Chat, and follows the user to other runs that offer it
  until they close it or pick another tab. Use a lowercase slug unique within the package, a short
  label, an optional SVG element and an optional synchronous `when(run)`
  predicate. Orc evaluates it on run changes. `mount({run, slot, signal,
  draftChat})` fills the slot when selected and can return a cleanup function
  or a promise of one. Listen for `orc:runs` for updates while open. The
  signal aborts on deselection, close, run change or disable. Use
  `draftChat(text)` on a click to append an editable request, keeping the
  existing draft and attachments. It returns false if Chat is unavailable
  or the tab closed. The user sends the request.
  `mainTab({id, label, when, opens, mount})` adds a tab to a run's own row,
  beside Chat and QA. `mount({run, slot, signal})` fills it when it is opened,
  and can return `{update(run)}`, which Orc calls when the run changes instead
  of mounting the tab again. A run that the optional
  synchronous `opens(run)` predicate accepts opens on this tab, in place of
  Chat or its plan, whenever a link names no other.

  Call `await setupMcp({project: run.meta.mainRepoPath, urls, signal})` only
  on request. Supply fixed server addresses from the package. The optional
  MCP client checks project and global servers by HTTP address, ignoring
  trailing slashes. Handle the returned `status` as follows.

  - `disabled` means the user can enable MCP client in Settings → Plugins.
    `local-only` means to finish setup on the host.
  - `choose` means multiple addresses matched or none of several matched.
    Ask the user to choose, then call again with just that URL.
  - For a missing server Orc opens Add server with the URL filled in and
    asks which agents should receive it. `cancelled` leaves setup. Orc
    checks the saved address again before starting sign-in.
  - `signing-in` opens browser authorization. When the user returns, call
    with `checkOnly: true` to read local state without adding or signing in.
    This reports `missing` or `configured` for one address.
  - `configured` and `signing-in` include `url`, `project`, `server`, `signIn`
    and `notice`. Verify access separately using the returned project and
    server with the MCP client's `POST /api/mcp-client/act`. A saved sign-in
    can expire. Use `signIn: true` to start it again on request. Catch errors
    and keep local results available.

  `extendChatComposer(render)` from `/js/chat.js` adds buttons to a run's Chat
  composer, left of the microphone. `render({runId, mode, meta, slot,
  setStatus, setPlanStart, showAutoMerge})` runs when Chat mounts and whenever
  the run's mode, phase or status changes; the package owns its elements in
  `slot`, gives a toggle the pressed look with the `is-active` class, and
  `setStatus(text, tone, action)` keeps a line under the prompt until it passes
  `''`, ending in a link for an optional `{label, about, run}` action. A
  package that starts the build once a plan is ready passes
  `setPlanStart(true)` so Chat's Planning bar says the build will start
  automatically. Pass `setPlanStart(false, true)` when the user still has to
  start the build but it will ship automatically. `setPlanStart(false)` clears
  both notices. `showAutoMerge(enabled)` is
  for Ship when done (`ui/js/ship-when-done.js`): it draws that flip's badge at
  once and returns `{id, takeBack}`. The returned function unregisters.
  `extendChatBanners(render)` from `/js/chat.js` adds cards above a run's Chat
  composer. `render({runId, agent, meta, data, slot, onSettled, askAgent,
  agentAsked})` runs when Chat draws; the package owns its elements in `slot`
  and may return `{waitingOnYou: true}` while a card waits on the user.
  `askAgent(text, [usageId, usageLabel])` sends the run's agent a message and
  resolves to `''`, or to why it was not sent; it is `null` when the run cannot
  take work. `agentAsked(matches)` says whether a message whose text `matches`
  is on its way, queued or being worked on. The returned function unregisters
  (see Secrets).
  A package's own `<textarea data-orc-attach>` takes pasted and dropped files
  of any kind, as New run does, and with `data-orc-attach="images"` only pictures.
  `data-orc-attach-drop` on the card around it takes a drop anywhere there.
  `trayImages(field)` from `/js/prompt-composer.js` lists what it holds.
  `extendCheckRows(plugin, render)` from `/js/run-checks.js` draws more under
  a check the package reports, under Checks in Pull request.
  Core asks each enabled backend's `check_details(run_dir, rows)` for a dict
  keyed by check id; a row it names gets `details` with `plugin` set to the
  package's id, and `render({runId, check})` returns escaped markup for it.
  The returned function unregisters.
  `/js/quiet.js` is when Orc keeps quiet. The package that knows when you
  are busy gives its whole list of times with
  `setQuietTimes([{ start, end, reason }])`, in epoch milliseconds, and an
  empty list on disposal (see Calendar's `meeting-quiet.js`); a second such
  package would replace the first's list. Sound effects stop while a time is
  on. A package that makes sound of its own or speaks up asks `quietNow()`,
  which answers `{ reason, until }` or null, at the moment it would do so,
  since a hidden page's timers run late. It redraws on the `orc:quiet` event,
  which `document` receives when the times change and as each starts and ends.
  `extendPlanTools(id, render)` from `/js/plan-page.js` adds controls to a
  plan page. `render({runId, meta, layout, own, actions, intro, tools, work})` runs
  after every paint of a plan and when its `planning.pluginData` changes.
  It gets the `.plan-actions` row beside the plan's title, `.plan-intro`
  above the document (append here to stay outside the text a note can
  anchor to; `null` in Design), its `.plan-tools` row of links in that same
  row beside Share (`null` when it has none) and `.plan-work`, a strip under
  the intro that takes no room while it is empty (in Design, the panel beside
  the picture); the package
  marks what it adds with `data-plan-extension="<id>"`, which a repaint
  drops. The returned function unregisters and removes that package's nodes.
  `"pairedSwitch": false` in a manifest keeps a paired browser from turning
  the package on or off.
  `"keywords": ["Grok Bot"]` lists other names people search for. ⌘K, Settings
  search and the Plugin hub's search find the package by them.
  `"platforms": ["darwin"]` limits a package to the listed `sys.platform`
  values (`darwin`, `linux`, `win32`); other systems hide it and refuse to
  install, enable, or adopt it. Orc on Windows runs in WSL and accepts both
  `linux` and `win32` packages.
  `accounts(mount)` adds a card to Settings → Accounts, after GitHub: core
  calls `mount(card)` with an empty `.settings-card` element each time it draws
  that tab, and `mount` fills it and may return a cleanup function. Core runs
  the cleanup and removes the card when Settings redraws or the package is
  disabled. The page's "Jump to" list names the card by its `.settings-label`
  legend. While the card needs something from the user, set `data-section-need`
  on it to a sentence saying what: its entry gets a yellow dot, with the
  sentence as its tooltip. Actions that change the host, such as signing a CLI in, belong in
  the package's `backend` and should refuse anything but Orc on the host
  (`handler._secret_entry_local()`).
  A link to `#settings/<tab>/<key>` opens that tab scrolled to and focused on
  the element carrying `data-settings-anchor="<key>"`, which may be drawn after
  the tab. Core's own account rows use `<provider>:<folder>`, such as
  `claude:.claude-two` (see the gear in Subscription usage's tooltip). `window`
  receives `orc:account-sign-in` when a sign-in or reconnect there finishes.
  `settings(mount)` registers a dedicated settings screen at `#settings/plugin/<id>`,
  opened by the cog on an enabled plugin's hub row and by `Open <Name> settings`
  in the command palette. Only this Mac can open it, unless
  `settings(mount, {paired: true})` also opens it to a signed-in paired
  browser, whose saves the backend then accepts by checking
  `handler._signed_in_device()`. It
  receives an empty element and may return cleanup,
  which runs on navigation, redraw or disable. The hub never mounts the form.
  For tools that need local setup, pass `settings(mount, {setup})` with
  `setup` an object holding `needed`, `label` and `hint`. The hub opens the
  screen on first install and when enabling an unfinished tool. Set
  `setup.openOnEnable` to show an automatically detected choice on enable. While
  `needed` is true the row links to setup with that label and hint, and
  the palette omits its settings shortcut. Dispatch `orc-plugin-setup`
  on window when readiness changes.
  The screen heads the card with the package's icon, name and description, so
  the card needs no title of its own. `settings(mount, {wide: true})` gives a
  screen that is an editor, not a form, the page's full width.
  The card sits inside Settings' own form,
  and HTML drops a `<form>` nested in another: save from a button's click and
  the field's Enter key instead (see Calendar). Native inputs inside
  `.settings-field` get the Settings field style.
  Unchanged plugin refreshes preserve the mounted input. Dispose secret inputs
  on cleanup; never serialize them through host config or browser storage (see Calendar).
  Use `/api/config` with `baseMtime`
  for conflict-aware configuration saves; preserve fields the package does not own.
- `backend`: Python module exporting `activate(context)` returning a service
  with `handle(handler, method, path)` and `deactivate()`. Return true from
  `handle` only after answering. Deactivation returns true when work is drained;
  false reports Stopping and blocks new requests until Apply completes. A
  backend with nothing to stop may leave `deactivate()` out. Context
  includes `home`, `root`, `is_enabled`, `allow_network`, `read_secret`,
  `themes`, which returns the enabled theme ids each time it is called, and
  `owns_native_app`, true only on the instance behind Orc.app. `read_config()`
  returns `(config, broken)`; treat the config as read-only. `update_config(transform)`
  rewrites config.json as `transform(copy)` under the Settings write lock and
  raises `OSError` when it cannot. `add_project(path)` adds a folder to the
  user's projects, as Add project does, and returns `(result, status)` with its
  `key` (see Evals). `run_factory(run_id)`, `run_waterfall(run_id)`
  and `year_usage(year)` answer as `/api/runs/<id>/factory`, `/api/runs/<id>/waterfall`
  and `/api/year-in-review/usage` do. The first two read transcripts, so ask for a
  few runs at a time. `settled_runs()` is `{run id: when it was settled}`, and
  `listed_runs()` is every run as the sidebar last had it: `id`, `meta`, `mtime`
  and whether it is `settled`.
  A backend starts on its first request, and at server start on the main
  desktop instance (Stay awake keeps the Mac or PC awake from then on).
  Check `is_enabled()` before scheduling work; previews must respect
  `allow_network`. Existing origin/LAN gates still apply. Response handlers may
  run concurrently; the host retains a service until its admitted handlers finish.
  An optional `resume()` may return true to safely resume that same instance and
  revision after disablement. Without it, work must drain before reactivation;
  it is never used to replace one revision with another.
  A backend may also define `watch_tick()`, which the server's watch loop
  calls every tick (not on previews) while the package is enabled; an error is
  printed and never stops the loop or another package.
  A backend that saves a default model may define `model_places(config)`, so
  Orc's "Opus 5.6 is here" prompt can offer to move it. It returns
  `model_upgrades.place(id, label, agent, key, value, field)` rows: `key` is the
  setting's path in config.json, `value` the setting with its defaults filled in
  and `field` the entry that holds the model. It only reads `config`. For a
  model kept in the plugin's own store, return
  `model_upgrades.stored_place(id, label, agent, model, save, items)` instead:
  `save(old, new)` moves it, and leaves anything no longer on `old` alone. Rows
  with one `id` share a tick box that names their `items`, such as each vault.
  When Orc picks the model itself, ask `model_defaults.default(agent, model)`
  rather than writing an id. `tests/test_model_inventory.py` lists every place.
  A backend may define `usage(refresh)` to add rows to Subscription usage. It
  returns a list of `{provider, label, status, windows, checkedAt}` rows, where
  `provider` is a lowercase id other than `claude`, `codex` or `agy`, `windows`
  holds `{label, remainingPercent, resetsAt}` with the first one shown in the
  sidebar, and optional `credits` (`{remaining, limit}` as whole numbers),
  `plan`, `email`, `message` and `stale` fill in the card and tooltip. Give one
  later window `"sidebar": True` to draw it to the right of the first.
  `balance` is prepaid money as it should read, such as `"$25.64"`: the card
  and tooltip show it, and so does the sidebar when the row has no window. A
  row has no renewal day. Settings → Account & devices gives each row a Show
  switch, on by default, that hides it from the sidebar (`ui.hiddenUsage`). Return `[]` when there is nothing to show and check
  `allow_network` first. The usage card asks every minute and waits for every
  plugin's answer, so cache what a slow service reports. A row with a malformed
  window is left out.
  A backend may define `sign_ins()` to list what it signs Orc in to, so a run's
  step can wait for one (`ui/sign_ins.py`). It returns
  `{connection, name, signed_in}` rows: `connection` is one lowercase word, such
  as `slack`, or an MCP server's address, `name` is what the user calls it, and
  `signed_in()` says whether the sign-in works now, after renewing one that ran
  out. Orc calls that on a thread of its own, so it may wait on the service, and
  counts one that raises as signed out. Optional `names` and `pages` are the other
  names and the settings screens a step's title may mention, and `needs_page` says
  that a title has to mention one, because Orc signs in to that service elsewhere
  too. Call the `sign_in_finished()` context function once the user has signed in,
  and the steps that waited tick straight away.
  A backend may also define `deployment_observations(repo, slug)` to supply
  `{"deployments": [...], "liveUrl": "..."}` rows (with `commit`, `url`, `label`,
  `production`, optional `ref` and `verified`) for delivery status tracking, and
  `deploy_providers()` returning `{repo: {"label", "argv", "liveUrl"}}` to
  register automatic post-merge deploy trackers when a project sets no
  `deployCommand`. A tracker can limit automatic tracking with
  `"branchFilter": {"provider": "cloudflare", "productionBranch": "web", "rules": [{"include": ["web"], "exclude": []}]}`.
  A branch qualifies if any rule includes it without excluding it. Patterns
  are case-sensitive globs. The optional `productionBranch` labels watches.
  A combined tracker can supply a `fallback` tracker with its own `label`,
  `argv` and `liveUrl` for branches the filtered provider skips.
  A tracker for one site may add `provider` (such as `"cloudflare"`), `site`
  (its name) and `detailsUrl` (its page at the provider), which Chat's deploy
  card shows. `"onRequest": true` keeps merges from running it: only a deploy
  the user asks for in Chat, or Retry deploy, does. The command's environment
  names the run (`ORC_DEPLOY_RUN_ID`, `ORC_DEPLOY_TITLE`) and what queued it
  (`ORC_DEPLOY_VIA`). When two plugins register the same project, a tracker
  without `provider` wins, since it follows the whole project, and an
  `onRequest` one comes last. The `ask_deploy(run_id)` context function queues
  the deploy a user asked for and returns why it cannot, or None.
  A backend that can put a new site live for Ship when done defines
  `first_deploy_target()`, returning `{"state": "ready", "account": {"id",
  "name"}}`, `{"state": "connect"}` or `{"state": "off"}`, and
  `deploy_first(repo, account_id)`, which registers the project's tracker for
  the merge that follows and returns `{}` or `{"error"}`. With no account it
  drops a first deploy that has not happened.
- `externalService`: passive cleanup evidence, not a launch or uninstall hook.
  `files` lists home-relative presence markers; `pidFiles` lists home-relative
  JSON files containing a positive integer `pid`; `stopCommand` is an argument
  array beginning with a package-relative executable; optional `startCommand`
  has the same shape. The host probes presence/liveness and displays the stop
  command. It runs the two commands only when an Orc upgrade replaces a pinned
  package with the copy its release ships: stop, wait for the markers to clear,
  install, then start the new copy if it had been running. Retained
  records keep recovery instructions after removal/restart without importing
  disabled code. Missing markers or an exited PID clear the pending display;
  malformed/unreadable evidence remains pending. A new revision is refused while
  the previous external service remains; the same revision may be re-enabled.
- `harness`: an agent core launches beside Claude and Codex, as
  `{"id", "label", "module"}`. See Harness packages below.
- `turnPolicy`: a package-relative Python module. Its `guidance(config_dir, meta)`
  returns instructions for the current run, or an empty string when they
  do not apply. Enabled packages can contribute guidance outside the viewer.
- `startChoice`: a way to start a run, listed after **Build & ship** in the
  composer's Build menu, as `{"name", "line", "verb", "busy"}` with one line of text each.
  `name` is the choice, the Start button and the run's tag in the run list;
  `line` says under it what it does; `verb` ends "press Enter to"; and `busy`
  stands where a plan run says Planning. Orc starts a plan run with the choice
  in its meta as `startChoice: {"plugin", "name", "busy"}`. Its tag shows
  the enabled package's icon when it has one. Scope the package's `turnPolicy`
  to `meta.startChoice.plugin`. It can extend or replace the usual planning
  instructions until the user asks to build; `orc-plan-ready` and `orc-plan-start` then
  start the build as they do for any plan. With `"design": true` the composer
  asks which models draw, from one up: the run's `designConfig` holds them and
  its agent can hand a design to each. An Orc older than this contribution
  refuses a package that declares it.
  The start choice's `turnPolicy` may also define `check_plan(plan, brief)`.
  `orc-plan-ready`, including `--check`, passes both Markdown strings to it.
  Raise `ValueError` with what to fix, or return a small JSON summary for
  `extendPlanTools` to read from `meta.planning.pluginData`. Each published
  revision replaces that summary. Turning the package off skips its check.
- `commands`: mapping of executable command names to package-relative files.
- `railsHelpers`: package-relative JSON provider configuration for repository
  identities, a command, browser script and run MCP identity. Core contains no
  company behavior.
- `pullRequestReviewer`: a bot that reviews pull requests in a GitHub Actions
  workflow, as `{"repository": "<owner>/<repo>", "workflow", "login"}`. A run
  of `workflow` in `repository` titled `Review <owner>/<repo>#<n>` reviews that
  PR and posts its verdict as a review by an account whose login starts with
  `login`. The Pull request panel shows that review's state; the first enabled
  package's reviewer wins, and with none the panel shows no reviewer row. An
  optional `requestComment` (one line, such as `/zerohands review`) adds a
  Request review button to the PR comments tab, which posts that line on the
  PR as the person who clicks it.
- `reviewRoutes`: pairs Slack review channels with existing GitHub labels for
  specific repositories. For example, `{"acme/web": [{"team":"Oak","channel":"oak-prs","githubLabel":"team: oak","linearPrefixes":["ACR"]},{"team":"All","channel":"reviews","githubLabel":"all"}]}`.
  The first enabled plugin naming the repository wins. Give each team a unique
  label and, optionally, unique uppercase Linear prefixes. With Linear enabled,
  an unambiguous ticket prefix takes priority over the author's team. The PR
  card's pencil explains the suggestion and lets the author choose another
  configured label without changing the Slack channel or message. `No label`
  leaves GitHub alone for this draft, even if the author switches teams.
  Otherwise, picking a new audience restores that team's label. The Zerohands
  pop-up offers the recommendation and `All`. Only pressing Post or a pop-up
  action applies the selected label, then posts to
  Slack. A GitHub failure stops the post. Retrying after a Slack failure keeps
  the existing label. These routes do not change PR creation or repository bots.
- `pullRequestRelay`: a relay that tells Orc the moment a pull request
  changes on GitHub, as `{"url": "wss://<host>/<path>"}` (`ws://` only to
  `127.0.0.1` or `localhost`, for a relay under test). A GitHub webhook feeds
  the relay; Orc, on the instance behind Orc.app and while GitHub is on under
  Integrations, keeps one WebSocket open to it (`ui/pr_relay.py`). The first
  enabled package's relay wins. The upgrade request carries
  `Authorization: Bearer <the person's gh token>`; the relay answers 401 or
  403 to refuse someone, and Orc tries again an hour later. Each message is a
  text frame of JSON, and only `{"type": "pr", "repo": "owner/name",
  "number": 123}` means anything: a nudge with no PR content. Orc drops what
  it cached about that PR, reads it again with the person's own `gh`, and
  pushes `pr-changed` to open pages, so the run's Pull request panel, Ship
  gate, Zerohands row and needs-you cards move within a couple of seconds
  (`pr_changed` in `ui/serve.py`). Orc sends the text frame `ping` every 30
  seconds and expects `pong`, drops a connection silent for 90 seconds, and
  reconnects with a growing wait; close code 4401 or 4403 refuses the person
  as 401 and 403 do. Polling carries on underneath, so a relay that is down
  only makes Orc slower. An Orc older than this contribution refuses a
  package that declares it.
- `qaBrowser`: buttons and a page script for the QA window's browser, as
  `{"hosts": [...], "script": "<file>.js", "buttons": [{"id", "label"}]}`.
  `hosts` are host names where `*` stands for part of one label
  (`*.example.test`, `example-*.localhost`). On a page whose host matches, the
  toolbar shows each button. In Orc.app the script runs on every such page, at
  document end, in a content world of its own that the page's scripts cannot
  reach; it gets `orcQa.button(id, handler)`, and a press calls `handler({
  center })` (the button's middle in px from the page's left edge), which
  returns whether its panel is now open. A plain browser tab shows the app in
  an iframe Orc cannot script, so it shows no buttons.
- `qaWindow`: package-relative ES module (`.js`) exporting
  `activateQaWindow(host)` for the QA window (`/qa/<run-id>`), loaded while the
  package is enabled. `host` provides `{ runId, root, rail, pane, tabs, base,
  getData, getStep, selectStep, reload, announce, onRender, updateCutouts }`,
  where `tabs.openCustom({ id, label, element, dispose, focus })` opens a custom
  inspector tab in the QA pane.
- `qaAccess` maps a lowercase GitHub origin to an installed Node ES module,
  for example `{"allsafe/mail": "access.mjs"}`. Opening QA runs the matching
  plugin checks on the local worktree. See [QA access checks](#qa-access-checks).
- `qaSetupFixes`: known reasons a run's app setup stops, as a list of
  `{"id", "match", "reason", "explain", "command"}`. When an orc-devd process
  stops on an error, Orc reads the end of its log and the first fix whose
  `match` (a Python regular expression) is found there names the failure in
  the QA window: `reason` as the heading, `explain` below it, and `command`
  with **Run it**. The command is one line, runs in the person's login shell
  outside the QA sandbox, and only when they press Run it; Orc runs the
  command the plugin named, never text the page sends. When it exits with 0,
  Orc starts the app again. A failure no fix matches still shows its log lines.
- `buildGuides` maps lowercase GitHub repositories to package files, such as
  `{"acme/shop": "guides/build.md"}`. Orc reads the enabled guides at the
  start of Build and reviews the final diff against them before Ship. Give
  concrete advice, including where to put any local findings for your tab.
  Findings are advisory and grant no network or delivery permission.
  Run `orc-app-plugin build-guides --repo <checkout>` to list matching paths.
- `reviewProvider` selects a local Python reviewer for builds, branch reviews
  and pull request reviews. The first enabled provider in plugin ID order wins.
  Disable it to return to the next provider or the built-in review. The
  separate GitHub Actions integration is `pullRequestReviewer`.

  Set `"contributes": {"reviewProvider": "review.py"}` in the manifest.
  Like other executable plugins this runs with your permissions. Install only
  code you trust. Orc passes local configuration and runtime paths to the
  reviewer process and excludes session tokens and unrelated account variables.
  Keep the analysis local and read-only. Never post, push, edit
  a checkout or start another agent. This example spots a focused JS test.

  ```python
  from review_provider import lines

  def review(request):
      findings = []
      for path, patch in request["changes"].items():
          if not path.endswith(".spec.js"):
              continue
          for number, added, text in lines(patch):
              if added and text.lstrip().startswith("test.only("):
                  findings.append({"file": path, "line": number, "title": "Focused test",
                                   "blocking": True, "evidence": "test.only skips the other tests.",
                                   "fix": "Remove .only and run the suite for this change."})
      return {"summary": f"Found {len(findings)} focused tests.", "findings": findings}
  ```

  The input has `mode` (`build` or `review`), `repo`, `project`, `configDir`
  and `runDir` as paths, `base` and `head` as commit IDs, and `changes`
  mapping relative file names to unified patches. Builds review the committed
  `branch` layer. Standalone reviews call the provider once per changed
  `layer` in order (`branch`, `staged`, `unstaged`, `untracked`). Use
  `request["readSource"](path)` for the bytes on the new side of that layer.
  It returns `None` for unavailable source, links and files over 8 MB. A file
  on disk may differ from the one in the commit or index. Detected renames
  use the destination path. A pure rename has no added lines. Orc captures
  each layer's findings and suggestions before calling the provider again.

  Report the line in the diff, the trigger, its effect and a fix. By default
  line numbers refer to the new file and a blocker must point to an addition.
  For a deletion, use `lines(patch, side="old")` to get the original line
  number, a boolean marking removed lines and the line text. Include
  `"side": "old"` in the finding and cite a removed line. This also works
  for a deleted file. Unchanged context cannot block a build. Raise
  `review_provider.NoReviewableChanges()` if there is no supported text to
  inspect. In standalone reviews Orc marks that layer incomplete and keeps
  the other layers' findings. Orc suppresses plugin diagnostics and exception messages because
  they can contain source or feedback. It checks that the scope is still
  current and derives the verdict itself. After the process exits, a build
  check verifies the saved report against its digest, provider and commit
  before recording a pass. An optional `focus` list can suggest up to three checks
  for the reviewer. Suggestions stay in the report and never count as completed
  tests or blocking findings.

  If a file fails to parse, list its changed path in `incomplete` and return
  the findings from the rest of the change. Blockers still fail the build
  check. Otherwise the check records the incomplete analysis and skips the
  verdict. A partial layer cannot claim semantic coverage.

  A provider can also define `review_topics(request)` to guide Orc's
  independent session. It runs in a separate local process with `configDir`,
  `runDir`, `project`, `requirements`, `ticket`, `changedFiles` and the
  first 160,000 characters of `diff`. The frozen requirements and ticket
  are separate strings, empty when absent. Return up to three distinct keys from
  [REVIEW_QUESTIONS](../ui/review_provider.py) in priority order. For
  example, `["state", "reliability"]` adds questions about interrupted writes,
  stale requests and recovery. Only Orc's fixed question text goes into the
  independent prompt. Invalid output or a timeout leaves the ordinary
  independent pass in place. The reviewer still examines the entire change.

  A provider that examines the entire layer for correctness against the
  requirements can return `"coverage": "semantic"`. Leave that field out for
  linters, pattern checks and partial analysis. In managed sessions Orc combines
  the provider's findings with the independent review of that scope. Exact
  duplicates keep the independent ID.

  `orc-local-review init` and `round` return `providerReview` with a standard
  review draft when there is an independent pass or the provider performed a
  semantic review on every layer. Otherwise they return `providerAdvice`
  without a verdict. Complete the built-in review before publishing in that
  case. Verify findings, explain dismissals
  and include required checks before publishing. `orc-local-review evaluate --run-dir
  <dir>` repeats just the analysis. An unavailable provider leaves the
  built-in review in place. During Build, `orc-check project` runs it in
  a separate process as an every-push check, even in a local-only repo.
  A blocker fails the check. An unavailable review shows as skipped. The
  result covers only this checkout, commit and plugin version. View log on
  the check opens the full advice even for a pass. Verification,
  posting and Ship still follow the ordinary Orc rules.
- `projectChecks` maps lowercase GitHub repositories to the checks their
  branches need before a push:

  ```json
  {"projectChecks": {"acme/shop": [
    {"id": "shop-lint", "label": "Lint", "command": "shop-check",
     "args": ["lint", "{checkout}"], "when": "every-push"},
    {"id": "shop-review", "label": "Review", "command": "shop-check",
     "args": ["review", "--run-dir", "{runDir}"], "when": "first-push", "timeoutMinutes": 30}
  ]}}
  ```

  `command` is one the same package contributes under `commands`. It runs in the
  checkout; `args` may name `{checkout}` and `{runDir}`. `when` is `every-push`
  (it must have run at the commit being pushed) or `first-push` (once, at any
  commit of the branch; feedback rounds never repeat it). Agents run both after
  the last commit. When a `first-push` check is slow, have the package's build
  guide ask for `orc-check project --when first-push --wait 0` as soon as one
  commit holds the whole change, so it runs beside the tests. `timeoutMinutes`
  is 1 to 120, 10 when left out. `id` and `label` name the check's row in the run.
  `orc-check project --run-dir <dir>` runs what is due side by side and records
  it. The checks run on in their own process; a call waits up to 50 seconds, so
  it is run again until it exits 0. A check must leave tracked files as it found
  them, or its result counts for no commit. Exit 0 passes and exit 1 fails, with the last lines of output as the row's
  detail. Exit 2, a command that cannot start and a timeout are skips: the check
  could not run here, so it never holds the push. Ship review and a feedback
  round's push card stay shut until each check passes, is skipped, or failed and
  is answered with `orc-check fail <id> --on-main` or `--accept "<why>"`. The
  person's own push is never refused. An Orc older than this contribution
  refuses a package that names it.
- `qaGregGuides`: Markdown guides that teach Greg, the QA window's chat, to set
  up test data for one repository, as `{"owner/repo": "path/in/package.md"}`,
  matched on the change's GitHub origin. Orc adds the guide to Greg's
  instructions in that repository's QA windows. Greg offers what it describes
  as **Set up** cards: a command he writes runs only when the person presses
  Do it, in the QA sandbox in the change's checkout, which reaches localhost
  and writes only to its own scratch folder. A setup with `"secret": "NAME"`
  saves its last printed line to Secrets under that name, and the window's
  Terminal tabs and later setups get it as `$NAME`. Say in the guide which
  commands make a team, turn on a feature, add a user or make an API key, and
  which line to print last.
- `sendOffs`: retired; send-offs are built into Orc (`ui/js/send-offs.js`) and
  toggled in Settings → Appearance under Reduce animations, playing silent
  scenes for merges and PRs only. While Reduce animations or the system's
  reduced motion is on, the switch is greyed out and no scene plays. Existing
  manifests declaring `sendOffs` still validate without being loaded.
- `worktreeServers`: retired; automatic dev servers are built into Orc
  (`ui/worktree_servers.py`) and set per project under Settings → the project →
  Runs & workspace → Live dev server. Existing manifests declaring
  `worktreeServers` still validate without being loaded.
- `skills`: package-relative directories containing `SKILL.md`. Enabled packages
  get owned links in `~/.agents/skills`, `~/.claude/skills`, configured
  `CLAUDE_CONFIG_DIR/skills`, and `.claude-*` accounts containing `.claude.json`.
  Recorded ownership lets disable/remove clean those links even after the
  environment changes; foreign files and links are never replaced.

Paths must stay inside the package. Symlinks, special files, local `.git`, `.env`,
`node_modules` and bytecode caches are refused. IDs are lowercase kebab-case.
External packages cannot shadow bundled IDs, core commands or another theme.
Theme IDs cannot use host attributes: `theme`, `fun-mode`, `orc-embedded`,
`orc-questions-only`, `orc-actions-loading`, or `pwa-offline`.
Required-package policy is reserved for the bundled catalog. Disabled code is
not imported or served. Desired enablement, runtime draining, selected theme and
audio playback are separate states; read Settings' error/details before retrying.

Inside this checkout, `bin/orc-theme-surface` holds Orc to the promise: it fails
when a promised token, hook or export disappears, when a bundled theme reaches past
the surface, when THEMING.md is stale (`--write` rewrites it), or when a promise
dropped since the last public release has no "Theme changes" entry in
`distribution/CHANGELOG.md`. `bin/orc-pack` refuses a public export in that last
case; after a release goes out, `--mark-published` records its surface.

### Harness packages

A `harness` contribution adds an agent beside Claude and Codex. Core imports
its Python `module` only while the package is enabled, as a package rooted at
the package directory, and asks it about its agent: launch argv and prompts
(`turn_argv`, `launch_prompt`, `turn_prompt`, `check_launch`), its permission,
effort and fast tables (`PERMISSION_MODES`, `EFFORT_LEVELS`, `FAST_ARGS`), its
session and transcript (`session_id`, `before_turn`, `sync_transcript`),
`thread_link`, `set_archived`, `follow_up`, orchestration
(`orchestration_provider`, `orchestration_args`), bot modes and an `ASSISTANT`
turn runner. Each is optional; core skips what a harness lacks. External
harnesses use the same contract.

The manifest entry carries what the browser needs without importing Python:
`label`, an SVG `mark`, `modes` (`{id, agent, model, label}`, each a core
model the harness runs), `effortModes` (the modes that take an effort, with
optional `effortLevels` on the harness or mode narrowing the slider stops and `effortNotice` for the rest), `cloud` (`{githubOwnersConfig?, projectsConfig?}` for a harness
that takes whole runs in its own cloud: Orc reads its old runs and offers it as
a run destination and a project's default machine, but never launches a turn on
it; `projectsConfig` names the config key holding where it is offered — `"all"`,
a project path list, `{"orgs": [...]}`, or omitted for none — configured on the
plugin's settings page), `reviews: false` when local review cannot run on it,
and `projectSettings`
(`{hint, fields}`) for a card of project toggles. With the package disabled
none of these render, core refuses the agent with "<Label> needs the <Name>
plugin. Enable it in Settings → Plugins.", and its existing runs stay readable
as history.

#### Agents that own their runs

Add `externalRun` to a harness when the agent manages its own work. Orc
shows it in the project composer with one fixed model and the usual star.
The agent owns execution and delivery. Orc creates no worktree or Ship gate.
For example, this harness offers a cloud build and a review that runs
locally unless the prompt links a pull request.

```json
{
  "id": "relay", "label": "Relay", "module": "agent.py",
  "modes": [{"id": "fixed", "label": "Opus 5.5"}],
  "externalRun": {
    "actions": [
      {"id": "build", "label": "Build", "description": "Build the linked ticket"},
      {"id": "review", "label": "Review", "description": "Review a PR or branch", "cloudRequiresPr": true}
    ],
    "cloudLabel": "GitHub Actions", "defaultCloud": true,
    "attachmentHint": "Attach the file to the ticket.",
    "placeholder": "Link a ticket or paste a PR link",
    "caption": "builds and reviews"
  }
}
```

The first action is the default. Omit `cloudLabel` for local execution only.
Orc refuses attachments before starting. The Python module exports
`external_run(operation, request)`. Every request carries `project` (the
configured project path), `action`, `model`, `cloud` and `prompt`.

* For `validate`, check setup and inputs without starting work. Return
  normally or raise `ValueError` with instructions safe to show in the composer.
* For `start`, `poll` and `answer`, the request also carries `runId`, `runDir`
  and `state` (initially an empty dictionary). Only `answer` carries the
  user's plain text in `answer`. Polls must be safe to repeat after a restart.
* Return a dictionary with `status` set to `working`, `needs-you`, `ready`
  or `failed`. Optional fields are a JSON object `state` for the next call,
  a `title`, a Chat `message` and an HTTPS `url` for the result. Keep secrets
  out of these fields and errors. A `needs-you` response requires a question
  in `message`. Orc pauses polling until the user answers in Chat.
  If a poll raises an exception Orc retries it with the last saved state.
  Report a permanent failure with `status: "failed"`. If Orc exits during
  a start or an answer, it warns in Chat before anyone repeats the request.

An action can also set its own `defaultCloud`, over the agent's, and a
`cloudHint` that the cloud switch adds to its hint. Orc keeps the switch
separately for each action.

##### Conversations

Add `"conversation": true` to an action whose agent keeps talking: it shows
its steps as they happen, takes messages while it works, and rests between
turns until the user settles the run. Every request for it, `validate`
included, carries `conversation: True`. An older Orc never sends that, so
refuse in `validate` when it is missing.

A conversation has no `poll` or `answer`. Each operation runs on its own
thread, so `message`, `stop` and `close` can arrive while another call is
still following a turn. Every request carries the last saved `state`.

* `start` begins the first turn from `prompt`. `message` sends the text in
  `message`, mid-turn or between turns, and may be the first call after a
  restart or a `close`. Hold each call open until its turn ends and return
  `status: "idle"`. When another open call already follows the turn that takes
  the message, return `working` at once. Return `failed` only when the
  conversation cannot go on. The optional `message`, `title`, `url` and
  `state` work as above.
* `resume` follows a turn that a restart of Orc cut off. Return `idle` when
  nothing runs any more. Orc also calls it when the last open call
  returned `working`, which leaves none to report the end.
* `stop` asks the agent to end the turn. The call that follows the turn still
  reports the end. Its return value is ignored.
* `close` comes when the user settles or cancels the run. End the process and
  clean up. Save what a later `message` needs, since the user can come back.
  It can come twice.

An exception from `start`, `message` or `resume` ends the turn, not the
conversation, as long as `state` was saved. A `ValueError`'s text shows in
Chat, so keep it safe to read. If Orc exits before a message's call returns or
reports anything, Chat warns that the agent may not have it.

`request["update"](items=[], state=None, title=None)` reports progress from any
thread. It returns `False` once Orc has stopped listening. A new `state` is on
disk when it returns: save what `resume` needs before you send the first
prompt. Each item has an `id` and a `kind`, and an item sent again under the
same `id` changes only the fields it names. Orc marks where turns end and
finishes steps left running.

| `kind` | Fields |
| --- | --- |
| `assistant`, `thinking` | `text`: the whole text so far, as Markdown |
| `tool` | `category` (`command`, `read`, `edit`, `search`, `web`, `agent`, `mcp`, `skill` or `other`), `title`, `status` (`running`, `done` or `error`), optional `name`, `detail` and `output` |
| `notice` | `text`, `tone` (`info` or `error`) |

## QA access checks

An enabled `qaAccess` module runs with plugin permissions on the computer
running QA. Use only disposable fixtures in the run's local development
database. Check the environment before writing. Never change a customer
team, use saved credentials or take an identity from the tested page.
Orc selects the plugin by checkout origin. The QA client supplies only
selection IDs and a root-relative path. It cannot supply a login URL,
module path, SAML identity or existing team record.

Export these arrays from the module. IDs use lowercase letters, digits,
hyphens and underscores. Each plan and account has its own ID.

```js
export const plans = [{ id: 'free', label: 'Free' }, { id: 'enterprise', label: 'Enterprise', sso: true }];
export const accounts = [{ id: 'mina', name: 'Mina Patel', role: 'Viewer' }];
export const checks = [{
  id: 'read', title: 'Open the inbox as a viewer', why: 'Only editors can report mail.',
  files: ['app/mail/**'], pages: ['/inbox/**'], path: '/inbox',
  plan: 'enterprise', account: 'mina', sso: true,
  expect: 'allow', expected: 'The inbox opens without a Report button.',
  visible: [{ selector: 'h1', label: 'Inbox' }], hidden: [{ selector: '#report', label: 'Report' }],
}];
```

A changed file or QA page matching a glob selects the check. Without
`path` Orc uses the first matching page. Checks need `expect` (`allow` or
`deny`) and a written `expected` result. Leave exploratory cases in the
manual checklist. A denial check can request `sso: true` on an ineligible
plan to test the app's refusal. Orc never configures SAML on that plan.

Export these functions. Each receives one object. Use `block(reason)`
with a short, safe explanation for missing setup. Keep credentials and
personal data out of labels, observations, URLs and errors. Reserve stdout
for the runner and bound any subprocess or network waits.

1. `prepare({ runId, checkout, origin, owner, plan, accounts, idp, block })`
   creates a team and test identities, tagged with the random `owner`.
   Return `{ owner, label, ... }`. Other fixture data stays in memory.
   For a team URL under a worktree such as `mail-qa.localhost`, return a
   single `subdomain` label. Orc reuses the team for that plan and sign-in
   mode. Every visit gets a new browser context.
2. `destination(args)` optionally returns the equivalent local path on
   the fixture. Visit arguments include the setup fields plus `team`,
   `account`, `sso`, `path` and `check` (null for **Test as**). The visit
   `origin` includes the team's subdomain.
3. For eligible test SSO, `prepare` gets `idp: { issuer, ssoUrl, certificate }`
   to configure on the new team. Otherwise `idp` is null. Export
   `identity(args)` returning `{ audience, acs, nameId, attributes }`. Use
   the app's exact issuer, an absolute callback on the team origin, a test
   email address and optional flat attributes. Orc handles a SAML 2.0
   Redirect or POST request in the test tab and posts the signed response
   with the original RelayState. The key stays in the runner.
4. `signIn({ page, ...args })` drives the Playwright page through the app
   and waits for the result. Use the real SSO entry point when `sso` is
   true, including for an expected refusal. Let the app choose the return
   page. Ordinary visits can use a local test login.
5. `observe({ page, ...args })` waits for the page to settle, verifies
   the test identity or an explicit refusal and returns
   `{ access: 'allow' | 'deny', actual }`. Orc checks the outcome, the
   full return URL on success, the SSO callback and any visibility rules.
6. `cleanup({ ...setup, team })` removes only data tagged with this owner.
   Make cleanup safe to repeat and handle a null team after partial setup.
   QA calls it on close, finish, inactivity and revision changes.

Orc keeps the current revision's results, notes and separate `setupMs`
and `checkMs` timings in `qa/access.json`. Reopening reuses those results.
**Run again** repeats one check. **Open as** and **Test as** launch an
isolated Chromium window. These operations use the local Playwright runtime
and OpenSSL for SSO, without an agent call.

## Prompts for agents

> Create a theme package in app-plugins using API 1 and the Paper example. Keep
> its palette, assets and scene code in the package, and use only what THEMING.md
> promises. Do not add a core theme-name table. Run orc-app-plugin check, then prove
> install/disable/fallback using a disposable home and orc-shot.

> Add a trusted application plugin with frontend activation and disposal. Read
> app-plugins/calendar for lifecycle examples. Exercise enable, disable and re-enable,
> asserting that owned listeners, polling and audio stop. Do not access accounts.

> Extend an external package through the same manifest and registry as bundled
> packages. Test a local Git/subdirectory install and unknown-link refusal with
> disposable fixtures. Never opt in from source presence or legacy environment.

### Vaults

The required **Vaults** package is the Vaults screen: small pages you build by
describing them, one purpose each, such as your goals, a wins board or a prep
card for your next meeting. A model writes a vault's page when you ask and when
one of its automations runs, and each vault keeps notes and a `SOUL.md` behind
its page. Agents read those and propose additions that wait for your approval.
A plugin that brings a `folder` sits beside the vaults, and either can be pinned
to the sidebar. Any other plugin with a screen is pinned from **Settings →
Appearance → Sidebar navigation**. See [its README](vaults/README.md).

The required **Vault work** package (`campaigns`) has no screen. It keeps what
each vault links and runs: its board, chats, repos, runs, decisions and Linear
projects. See [its README](campaigns/README.md). The pages on a board are drawn
in the frame a vault's own page has, `ui/page_frame.py`.

Its backend starts a build as a headless Claude turn through core's
`headless_session`, and runs automations from a thread that ticks only where
the context's `run_schedules()` says this server runs schedules. Core hands
it the day's meetings as `calendar_meetings()`, which asks the Calendar
package and returns None while that is off. Outside the server's plugin
runtime, core reads the package's `vault_store.py` through
`app_plugins.enabled_module`, which returns None while the package cannot
load.

### Evals

The bundled **Evals** package is the page where every eval stays. Launching,
judging and picking a winner belong to core (`skills/_shared/evals.md`); the
package only reads what they leave in each run's folder, so an eval from before
it was installed is listed too.

`eval_report.py` turns those runs into a list, a report for each eval and the
standings over all of them. It scores what was recorded and says "not measured"
for the rest: the judge's marks, checks that failed before they passed
(`fails` in `checks.json`), time, cost, a Figma match, and the pictures, clips
and pages each candidate made. A candidate's page opens from its own branch, in
a sandbox that cannot reach Orc.

**Run the benchmark** (`eval_bench.py`) gives each model the same four jobs in
`practice/`, a small shop that Orc copies to `~/.orc/evals/practice-shop`:
build a feature, write tests, find ten planted bugs and match a design. A
thread measures each candidate against `answers/` once it stops, without asking
a model. To change a job, change its document, its answer and its entry in
`eval_bench.py` together, then run `tests/test_evals_plugin.py`: the answer key
must score 100 on every job.

`eval_page.py` keeps how each page is arranged and its chat, in
`evals/page.json` in the eval's run folder. The chat is one Claude call with no
tools. It can move, hide and add sections, and the page fills in every number
itself. `eval_advice.py` compares a report with the user's Swarm profiles and
suggests a change only for a clear lead, or for the same quality at clearly
less money. The page offers to test a model the week it arrives, and
`window.orcTestModel` opens the same dialog from the model's own notice.

### Hive

The bundled **Hive** package ([worlds](orc-hive/worlds/README.md)) draws every
run in the list as a district of a town, with a board of what Orc uses. It
opens from the sidebar or in a window of its own, only on the computer that
runs Orc. It is on by default, and switching it off sticks.

### iPhone simulator

The bundled [iPhone simulator](ios-simulator/README.md) package puts a live
Xcode simulator in the side panel, next to Chat, in every run on an iOS app. It
works only in Orc on the Mac that runs the simulator. It is on by default there,
and switching it off sticks.

### Link Arcade

The bundled [Link Arcade](link-arcade/README.md) package keeps links,
pictures, clips and notes in one library and arranges them on boards. It is on
by default as a folder on the Vaults page, and removing it there or switching it
off sticks. Its optional sync uses a private Cloudflare R2 bucket
of the user's own.

### Figma

Figma verification belongs to core.
Automations can still read a file's comments through the `figma` provider.
The run's Design tab and `orc-figma` use the same files under `figma/` in the run.

### Orc Connect

Orc Connect belongs to core. Connect the host in **Settings → Account & devices
→ Computers & phones**. The vault plugin gets its private phone URL only while
the host is online. [MCP clients](../docs/mcp.md#connect-a-bot-with-orc-connect)
need their own authorization, separate from phone approval.

### Datadog

[Datadog](datadog/README.md) finds Rails requests and Sidekiq jobs for Orc
projects and watches new releases for regressions.
It compares APM counters, reads supporting evidence through Datadog MCP and
links a failing Ruby line to a merged Orc run when Git confirms the match.
The initial seven-day replay is quiet. Turn on notifications from the dashboard.

### Amp

[Amp](amp/README.md) is built in. Sign in with the Amp CLI or set
`AMP_API_KEY` on the host to see **Run on → Amp** and **Amp runs**.
Manage accounts, project access and thread visibility in **Settings → Account → Amp**.

### ElevenLabs

The bundled **ElevenLabs** package adds an ElevenLabs row to Subscription usage
showing verified Codex MCP access and API key credits connected via
`ELEVENLABS_API_KEY`. Existing installs keep their selection.

### Feedback recording

The bundled [Feedback recording](feedback-recording/README.md) package records
a window, a Zoom or Slack call, or a voice note while you test, and turns what
you said into suggested runs. Window and call recording need the Windows or Mac desktop app; any browser can record a voice
note. It is off until switched on, and its Feedback button joins the sidebar.

### Postgres

The bundled **Postgres** package is a Postgres client: quick start lists the
databases on this Mac, saved connections are tabs marked Local, Staging or
Production, and each browses tables and runs SQL. It is off until switched on.
Another plugin offers databases by defining `postgres_databases()` on its
backend; core gathers them through the context's `offered_databases()`, which
asks every enabled package (`collect_by_package` in `ui/app_plugins.py`).
See [its README](postgres/README.md).

### Linear conflict checks

The bundled **Linear conflict checks** package is the switch for everything
Orc does with Linear, and it is off until switched on. While it is on, a
Build's turn asks the agent for `skills/_shared/linear-review.md`, and
`orc-check` opens the review's window and draws its **Linear conflicts** row.
Runs and pull requests also show the Linear tickets they belong to. While it
is off, none of that happens or shows, on old runs too. The code stays in core
(`ui/linear_review.py`, `ui/run_pull_request.py`) and asks
`linear_review.enabled()`. The package's own `backend.py` keeps the one
setting, the Linear workspace for ticket links
(`linearConflictChecks.workspace` in `config.json`), on its settings page.

### Skills

Skills (`ui/skills_api.py`, `ui/skills_store.py`, `bin/orc-skills`, `skills/orc-skills/`) is built into Orc. It manages user and project agent skills from the Skills tab of Settings (`#settings/skills`; old `#skills` and `#settings/plugin/skills-manager` links land there), keeping one canonical copy in `~/.orc/skills-manager/store` and atomic symlinks across Carbon (`~/.gemini/config/skills`), Codex (`~/.codex/skills`), Shared (`~/.agents/skills`), every active Claude Code login (`~/.claude/skills` and `~/.claude-*/skills`), and attached Orc projects. Paste a GitHub, `skills.sh`, `npx skills add`, raw `SKILL.md` or local path anywhere on that tab to add a skill, remove one with its row's bin (Undo is in the toast), repair drift or diverged edits across logins, and check or pull upstream updates on a daily schedule.

### Files browser

Files browser (`ui/files_browser_api.py`, `ui/file_actions.py`, `ui/js/files-panel.js`) is built into Orc. It backs the Files tab of the run side panel and configures editor and custom-script actions under Settings → General (`#settings/general/file-actions`).

## Tracking deployments from GitHub Actions

An enabled plugin can declare `contributes.githubDeploymentWorkflows` for an exact lowercase GitHub repository. Orc selects `defaultBranch` or `otherBranch` after a push, or `dispatch` when the caller supplies a manually dispatched run ID. Each trigger is optional.

```json
{
  "githubDeploymentWorkflows": {
    "example/site": {
      "defaultBranch": {
        "workflow": "release.yml",
        "environment": "production",
        "deployJob": "Publish",
        "skippedJob": "Release gate",
        "supersededStep": "Move traffic"
      }
    }
  }
}
```

`deployJob` matches the final segment of the GitHub job name, including jobs inside reusable workflows. The optional `skippedJob` matches a whole job name. A successful deploy job with the optional `supersededStep` skipped counts as superseded. Orc stops checking active watches when the plugin is disabled or multiple enabled plugins claim the repository.
