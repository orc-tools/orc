# A page on a project's board

A project in Orc is a board the user lays out: notes, lists, tables, pictures, runs and linked repos. A page is a piece of that board for what those cannot show, such as a chart, a map or a small tool. It sits among the other pieces at the size the user gives it, so everything on it is worth its place and it repeats nothing the board already has beside it.

## The folder

- `page/index.html` is the page. Keep all of it in that one file, with its CSS and JavaScript inline. It runs with no network: no modules, no fetch, and no scripts, styles, fonts or images from other sites. Orc shows it again each time the file changes.
- `page/pictures/` holds the pictures and clips the page shows, by relative address, such as `pictures/home.png`. PNG, JPEG, GIF, WebP, AVIF, SVG, MP4 and WebM work, up to 8 MB each.
- `page/data.json` names files of the project's linked repos whose text the page uses (see Live data): `{"files": ["docs/ROADMAP.md", "progress.json"]}`.
- `PAGE-BRIEF.md` is how the user wants this page. Read it before you change the page, and record there what they tell you that later changes must keep to.

The linked repos are references. Read them to learn what the project is, and leave everything in them as it is.

## Before you design

Read the board, and look at the project the way a new designer on it would: what it is for, its own colours and type if it has an interface, and its pictures.

Then choose the one idea that carries this page, taken from what the project is: a departures board for a release tool, a wall of screens for a design system, a river map for a rafting game. The top of the page is that idea, working with real data.

## What a good page does

- What it is for shows without scrolling at the size it has on the board.
- It is dense enough to work from and quiet enough to scan. Size and position say what matters most. Leave out introductions, slogans and headings that only name the project, as the board already shows them above the page.
- Anything that changes comes from live data or a project file, drawn when the page opens and again when the data changes, so the page is right tomorrow without a rebuild. Text you write into the page is for what stays true.
- Every number, name and date is real. Where there is nothing to show yet, say in one line what will appear there.
- Avoid what makes generated pages look alike: rows of identical cards, gradient text, purple to blue gradients, frosted glass, emoji for icons, and a coloured stripe down the side of a box.
- It fits any width from 340 pixels up, as the user resizes the piece, with nothing cut off and no sideways scrolling.
- Controls are real buttons and links, reachable by keyboard with a visible focus, and text keeps a contrast of at least 4.5 to 1.
- Motion is short and means something. Under `prefers-reduced-motion: reduce` the page holds still.

## Light and dark

Orc puts `data-orc-mode="light"` or `data-orc-mode="dark"` on the page's `<html>` before it paints, and changes it when the user switches. Put the page's colours in custom properties under `:root[data-orc-mode="light"]` and `:root[data-orc-mode="dark"]`, with `color-scheme` to match, and design both.

## Live data: `window.orcProject`

`orcProject.live` holds what Orc knows about the project now. `orcProject.onLive(fn)` calls `fn(live)` at once and after each change, so draw from there:

```js
orcProject.onLive(live => draw(live));
```

- `live.project`: `{name, repos, branch}`. `repos` are the names of the linked repos, and `branch` is the one checked out in the first.
- `live.runs`: the project's runs in Orc, newest first, up to 40. Each is `{id, title, state, label, href, at, repo, pr}`. `state` is `needs-you`, `working`, `ready` (waiting to ship), `merged`, `done` or `failed`; `label` is that state in words; `at` is an ISO time; `repo` is the folder it works in, or empty; `pr` is `{number, url}` or null.
- `live.sprint`: the user's Linear sprint, or null while the project does not show one. `{team, name, startsAt, endsAt, done, total, columns, next}`. `columns` are the sprint's states in order, each `{name, type, issues}`; an issue is `{id, title, url, priority, estimate, assignee, mine, project, state, blockedBy}`, where `priority` runs from 1 for urgent to 4 for low with 0 for none, and `blockedBy` names the open issues it waits for; `next` lists up to 5 issues for the user to pick up, best first, each with a `why`.
- `live.commits`: the last 12 commits of the first linked repo, `{subject, author, at}`.
- `live.files`: the text of each file named under `files` in `page/data.json`, by its path, from the first linked repo that has it. Name up to 12 text files the page needs, such as a roadmap, a changelog or a JSON file a script keeps up to date. A page gets the first 96 KB of each, so keep a JSON file under that.

## What the page can do

- Link to a run with its `href`. Links to websites are plain `<a href>` links; Orc asks the user before it opens a new site.
- `orcProject.compose(text)` puts `text` in the project's chat for the user to send. Use it for the page's actions, such as "Fix the oldest failing check" or "Draft the release notes for 2.4".
- `orcProject.ask(text)` does the same for a change to this page, and names the page for you.
- Call both only from the user's own click or key press, and show the `error` when the answer's `ok` is false: `const {ok, error} = await orcProject.compose(text)`.
- `localStorage` works and is kept with the page: use it for what the user ticks, sorts or folds away.
- Forms never submit in the page: act on the button's click and the field's Enter key.
