# Make a world for Hive

Agents and Hive share the painted theme's Townlet world. Point `contributes.theme.townlet` in the theme manifest to `townlet/world.js` inside its own package. The loader uses the theme colours for a package without a world. The Hive plugin stays independent of the theme packages.

See `app-plugins/swamp/townlet/world.js` for a finished world. The reef lives in `app-plugins/jellyfish/townlet/world.js`. For the drawing kit, see `docs/worlds.md` in Townlet's checkout and the illustrations in `.github/guide/plot.jpg` and `.github/guide/kit.jpg`.

## The file

```js
export default {
  around: 'land',
  air: { day: 'dust', night: 'sparks' },
  day: { ground: '#c98f5a', water: '#8d5a3c', wall: '#ead7b0', roof: ['#6f9a45', '#c4713a'], accent: '#e2694a' },
  night: { light: '#ffb45e' },
  parts: {
    landmark(kit) { /* … */ },
    hall(kit, { level, busy, state }) { /* … */ },
  },
};
```

It is what Townlet's `defineWorld` takes, with three differences:

- **Export the description.** Orc supplies the theme id and calls `defineWorld`.
- **Leave out `panel`, `ink`, `muted` and the colours of the states.** Hive takes them from the theme and makes sure they can be read on the board. Name one yourself only when it does not show on your ground, or looks like another state: Swamp has a pale `planning`, because a plan got lost on the mud, and Orbit has its own `working`, because its theme has one blue for Building and In review. Set it under `day` and under `night`. A plan that is see-through takes its outline from `day`, even at night.
- **It can be a function of the theme's colours.** `export default color => ({ day: { accent: color('--accent') } })` gets any of the theme's CSS colours as `'#rrggbb'`. Hive calls it again when the mode or the accent changes. Use it for a world in one accent, such as Basics. A world with colours of its own does not need it.

Paint whatever stands for a state in the colour of that state: `'reviewing'` for the beam of the tower, `'waiting'` for the signal, `'ready'` for the bunting, `'done'` for the flag, `'failed'` for the barrier around a ruin. Then the town, the labels and the board always agree. A site that is being cleared has a `ruin` too, so draw the barrier and its red light only when `state === 'failed'`.

Pictures and other scripts can stand beside `world.js` (`.js`, `.webp`, `.png`, `.jpg` and `.svg`). Fonts, JSON and 3D models are not served.

## What stands for what

| A run that | Is called | And shows |
| --- | --- | --- |
| is being planned | Planning | `site` and the plan of its `hall` |
| is being built | Building | `hall`, `works` |
| works on something without a branch | Working | `hall` |
| is in review | In review | `hall`, `tower` |
| waits for an answer | Needs you | `hall`, `signal` |
| waits to be shipped, or has a plan or a review ready | Ready to ship, Plan ready, Review ready | `hall`, `bunting` |
| merges right now, or deploys as only a thread of Amp does | Merging, Deploying | `hall`, `works` |
| merged or finished | Merged today, Done | `hall`, `flag` |
| failed | Failed | `ruin` |
| rests, is paused, was stopped or handed on its work | Your turn, Paused, Stopped, Started | `hall`, and nobody is busy |
| waits for its turn | Queued | `site` |
| is over | Clearing the site | `ruin`, while the clearing crew takes it down |

- **A run that waits for an answer or failed brings a storm**, over its computer's island or, with one computer, over its own plot. Hive draws the storm, in the colour of `'waiting'` or `'failed'`. Check with `hive-storms` that your colours still show in the rain.
- **A hall grows with the tokens its run has used.** It gets its next level at 2, 8, 25 and 75 million.
- **Everyone who works on a run has a `home`**: its agent, then its subagents and reviewers, six at most.
- **The `landmark` stands in Old Town**, and each run that merged today leaves a `keepsake` around it. It is the part people see most, so give it the theme's own characters.

## The island of Amp

Whoever is signed in to Amp gets one more island beside the computers, for the threads that Orc did not start. Amp has no theme, so the island has a world of its own in `worlds/amp/`. It is called Nimbus: a cloud that floats over the sea, with a craft for each thread, a galaxy at its heart and the moon behind it. A rainbow leads up to it, where the other islands have a bridge.

- **It is no theme's world.** `amp.js` turns the rows of `/api/amp-threads` into places, and `islands.js` puts the cloud on the map. The states wear the viewer's colours, so they agree with the labels.
- **A craft says how its thread stands.** A balloon, an airship or a boat flies and glows while Amp works, and rests in pale colours while nobody does. One that needs an answer is always an orange balloon with a question mark. One that is ready has garlands, comets circle one that merges or deploys, and a thunderstorm hangs over the wreck of one that failed. A craft is larger from 8, 20, 45 and 90 messages on.
- **The berths lie in staggered rows**, six more at a time and 18 at most, so a label comes in the gap of the row in front. New threads take the berths in front first, and whoever needs an answer goes before the others.
- **Everything up there is drawn `ALOFT`**: 9 units up, and as much nearer to the viewer. On the screen it stays where Townlet puts its labels. Townlet's own crew stays below, out of sight, so whoever is at work has a pilot in the craft.
- **Townlet's storm stays away from it**, because that one stands on the sea and would be inside the cloud. The name of the island still turns into the sign that says how many threads need you or failed.
- **The cloud is one skin around several hundred puffs** (`cloud.js`). Making it stops the page for about a quarter of a second on a Mac, so each of its three sizes is made once. Its triangles are left out where nobody can see them.

`hive-amp`, `hive-amp-busy` and `hive-amp-full` show it with 6, 11 and 18 threads. `hive-amp-details` opens the details of one, and `hive-amp-islands` has three linked computers beside it.

## Look at it

`orc-webkit` opens made-up runs in the Mac's own WebKit, off screen. This is one picture:

```bash
orc-webkit hive-states --theme dino --mode light --wait .townlet \
  --js 'await hive.advance(6); return hive.town.inspect()' --out .amp/in/states-day.png
```

| View | What it shows | Seconds for `advance` |
| --- | --- | --- |
| `hive-states` | One run in every state. Start here. | 6 |
| `hive-halls` | Every kind of hall at every level and as a plan, for a world with up to three kinds | 6 |
| `hive-quiet`, `hive-busy`, `hive-full` | 4, 20 and 40 runs | 6 |
| `hive-clearing` | The clearing crew takes down three runs | 24, or 8 to see it arrive |
| `hive-empty` | Old Town by itself, with seven keepsakes | 6 |
| `hive-details` | The details beside the town. Open them with `hive.town.focus('swallowed-errors')`. | 6 |
| `hive-islands`, `hive-storms` | Three computers with one and with two storms, in real time: use `--pause 4000` instead of `advance` | |
| `hive` | Hive in Orc, with the runs of the fixture world. It has no `advance`: use `--wait '#orc-hive-view .townlet' --pause 6000`. | |

`--mode light` is the day and `--mode dark` is the night. In `--js`:

- `await hive.advance(24)` lets 24 seconds go by at once.
- `hive.close(0.4, 0.55, 3)` goes three times closer to a point of the picture and hides the names. The point runs from 0 to 1 across and down, so take it from the whole picture first.
- `hive.town.inspect()` says how much is drawn.

**Read what it prints.** A file that does not load, a colour that does not exist and a part that throws all show as `page: console.error`, and the default world stands in for them. A town that looks fine can still be missing your part.

This makes the picture and the GIF for the pull request:

```bash
orc-shot hive-busy --world mr-robot --theme dino --mode dark --gif --run-dir "$RUN_DIR"
```

## What makes it good

Draw a part, look at it by day and by night, fix what is off, and only then draw the next one. This order works well: colours, `ground`, `hall`, `landmark`, `home`, `worker`, `signal`, `tower`, `works`, then the rest.

- **Read the theme first**: `theme.css`, `scene.js` and `factory.js` in its folder under `app-plugins/`. Bring back its characters, its buildings and its light. Nobody should take it for Swamp in other colours.
- **It is read from across the room.** A state needs an outline of its own. Colour comes second. Whatever is thinner than 0.03 disappears.
- **Two or three kinds of hall are enough.** Choose with `kit.pick([0, 1, 2])` before you use any other chance in `hall`. Then `hive-halls` shows all of them, and a plan is the plan of the hall that it becomes.
- **Give each kind a plan of its own.** Townlet can draw the finished hall see-through, but by day that is a tangle of thin lines. Start `hall` with `if (state === 'planning') return solid(kit, plans[kind])`, and draw a few bold lines with `/js/townlet-draft.js`: `crate` for a box, `gabled` for a roof, `blown` for something round, `patch` for a door or a window and `draft` for everything else. Keep the outline and one or two things that give the hall away, such as its door or its sign. On pale ground, give them walls of dark `glass`.
- **Give each surface a height of its own.** Two shades at exactly one height streak where they cross. A step of 0.002 is enough, and for patches on the ground `dapple` from `/js/townlet-ground.js` takes it.
- **Put doors, windows and faces on `+z` and `+x`.** To look straight at the viewer, turn something by `Math.PI / 4`.
- **By night the lamps make the picture.** One `kit.light` on each lit side of a busy hall and a small one at each home that is awake are enough. Keep the signal the brightest. Where the lamps have nearly the colour of a state, light work in its own colour: Orbit's lamps are cyan, so a building glowed like a review.
- **By day a see-through part shows least.** Look at the beam of the tower and the smoke on your ground.
- **A label can hide the top of a tower.** Repeat its colour further down, such as in the windows along its stairs.
- **Use `kit.random`, never `Math.random`**, and no clock. A place looks the same after a reload.
- **Stay calm.** Things that move take seconds, not moments. It runs all day at the edge of someone's eye.

## Before you ship it

1. `bin/test tests/e2e/orc-hive.spec.js` passes. It draws every world and fails when one prints an error, or needs more than 550 draw calls or a million triangles for `hive-full`. `inspect()` gives you both numbers earlier.
2. Open pictures of `hive-states`, `hive-halls`, `hive-quiet`, `hive-busy` and `hive-clearing`, by day and by night. Fix what looks wrong.
3. In `hive-states` you can name all seven states without reading a label. Look at planning, working, reviewing and waiting beside the same four of another world: that shows which one is weak.
