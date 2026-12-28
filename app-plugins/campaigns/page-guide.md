# A project's page in Orc

Orc gives each of the user's projects one page of its own. It is the project's home: the user opens it to see where the project stands, decides what to do next and starts it from there. It is a working screen they return to many times a day, so everything on it is about this project and worth its place.

## The folder

- `page/index.html` is the page. Keep all of it in that one file, with its CSS and JavaScript inline. It runs with no network: no modules, no fetch, and no scripts, styles, fonts or images from other sites. Orc shows it again each time the file changes.
- `page/pictures/` holds the pictures and clips the page shows, by relative address, such as `pictures/home.png`. PNG, JPEG, GIF, WebP, AVIF, SVG, MP4 and WebM work, up to 8 MB each.
- `page/data.json` names the project files the page uses. Orc copies the ones under `pictures` beside the page and gives it the text of the ones under `files` (see Live data): `{"pictures": {"pictures/home.png": "docs/img/home.png"}, "files": ["docs/ROADMAP.md", "progress.json"]}`.
- `PAGE-BRIEF.md` is how the user wants this page. Read it before you change the page, and record there what they tell you that later changes must keep to.

The project itself is in its own folder, given to you by its full path. Read it to learn what the project is. Leave everything in it as it is: only the page is yours to change.

## Before you design

Look at the project the way a new designer on it would: its README, what it does and for whom, its own colours and type if it has an interface, and its pictures. Open the pictures you are given. They show you what this project looks like.

Then choose the one idea that carries this page, taken from what the project is: a departures board for a release tool, a wall of screens for a design system, a river map for a rafting game. The top of the page is that idea, working with real data. Two projects should never end up with the same page in other colours.

## What a good page does

- The first screen answers three things without scrolling: what needs the user, what is moving, and what to pick up next. Each leads straight to the thing itself.
- It is dense enough to work from and quiet enough to scan. Size and position say what matters most. Leave out introductions, slogans and headings that only name the project, as Orc already shows its logo and name above the page.
- Anything that changes comes from live data or a project file, drawn when the page opens and again when the data changes, so the page is right tomorrow without a rebuild. Text you write into the page is for what stays true.
- Every number, name and date is real. Where there is nothing to show yet, say in one line what will appear there.
- Avoid what makes generated pages look alike: rows of identical cards, gradient text, purple to blue gradients, frosted glass, emoji for icons, and a coloured stripe down the side of a box.
- It fits a wide desktop window and a phone 390 pixels wide, with nothing cut off and no sideways scrolling.
- Controls are real buttons and links, reachable by keyboard with a visible focus, and text keeps a contrast of at least 4.5 to 1.
- Motion is short and means something. Under `prefers-reduced-motion: reduce` the page holds still.

## Light and dark

Orc puts `data-orc-mode="light"` or `data-orc-mode="dark"` on the page's `<html>` before it paints, and changes it when the user switches. Put the page's colours in custom properties under `:root[data-orc-mode="light"]` and `:root[data-orc-mode="dark"]`, with `color-scheme` to match, and design both.

## Live data: `window.orcProject`

`orcProject.live` holds what Orc knows about the project now. `orcProject.onLive(fn)` calls `fn(live)` at once and after each change, so draw from there:

```js
orcProject.onLive(live => draw(live));
```

- `live.project`: `{name, path, branch}`.
- `live.runs`: the project's runs in Orc, newest first, up to 40. Each is `{id, title, state, label, href, at, pr, feature}`. `state` is `needs-you`, `working`, `ready` (waiting to ship), `merged`, `done` or `failed`; `label` is that state in words; `at` is an ISO time; `pr` is `{number, url}` or null; `feature` is a feature's id or null.
- `live.features`: named pieces of work, soonest deadline first. Each is `{id, name, href, done, total, unit, finished, deadline}`, where `unit` is `issues` or `runs` and `deadline` is `YYYY-MM-DD` or null.
- `live.sprint`: the user's Linear sprint, or null while the project does not show one. `{team, name, startsAt, endsAt, done, total, columns, next}`. `columns` are the sprint's states in order, each `{name, type, issues}`; an issue is `{id, title, url, priority, estimate, assignee, mine, project, state, blockedBy}`, where `priority` runs from 1 for urgent to 4 for low with 0 for none, and `blockedBy` names the open issues it waits for; `next` lists up to 5 issues for the user to pick up, best first, each with a `why`.
- `live.commits`: the last 12 commits, `{subject, author, at}`.
- `live.files`: the text of each project file named under `files` in `page/data.json`, by its path. Name up to 12 text files the page needs, such as a roadmap, a changelog or a JSON file a script keeps up to date. A page gets the first 96 KB of each, so keep a JSON file under that.

## What the page can do

- Link to a run or a feature with its `href`. Links to websites are plain `<a href>` links; Orc asks the user before it opens a new site.
- `orcProject.compose(text)` opens a new conversation in this project with `text` filled in, for the user to send. Use it for the page's actions, such as "Fix the oldest failing check" or "Draft the release notes for 2.4".
- `orcProject.ask(text)` asks for a change to this page.
- Call both only from the user's own click or key press, and show the `error` when the answer's `ok` is false: `const {ok, error} = await orcProject.compose(text)`.
- `localStorage` works and is kept with the page: use it for what the user ticks, sorts or folds away.
- Forms never submit in the page: act on the button's click and the field's Enter key.
