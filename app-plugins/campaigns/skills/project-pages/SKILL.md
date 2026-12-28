---
name: project-pages
description: >
  Gives a project its own page in Orc, and moves what someone already uses for a project (an HTML dashboard, a local web app, a status file, a script's output, an Orc plugin's screens) into Orc's Projects. Use when the user asks to migrate something to a project, to make a project page or dashboard in Orc, or to set a project's logo, sidebar button or Linear sprint there. For one piece of work inside a project use the campaigns skill, and for a personal page that is not about one project use the vaults skill.
---

# Project pages

Every project in Orc has one page of its own, under Projects. It is the project's home: the user opens it to see where the project stands and starts work from it. The page is one HTML file that Orc shows in a sandbox and feeds with live data, and an edit box on it lets the user have it changed later.

`orc-project` puts a page in place and sets how the project shows. Run it in the project's folder, or name that folder with `--project`.

## Move something into a project

1. Learn what the user has before you design anything. Read its source, open it, and list everything it shows, where each of those comes from, and everything the user does with it. This list is what you check the result against.
2. Choose how it moves. An Orc plugin with screens of its own keeps them: see "A plugin's screens" and skip the steps below. Anything else becomes the project's page.
3. Run `orc-project guide` and follow it. It says how a page's folder is laid out, what data the page gets and what makes a good one. Make that folder outside the project, so the project stays as it was.
4. Keep what the user knows by heart: its words, the order of its parts, its look. Leave behind what was only there because of the old tool. Write both in `PAGE-BRIEF.md`, which later changes to the page keep to.
5. Give everything on your list its place:
   - Runs, pull requests, features, commits and the Linear sprint are in `orcProject.live` and stay current by themselves. The old code that fetched them goes.
   - A file in the project is named under `files` in `data.json`.
   - The page has no network. Figures from a script, a database or a service go to a JSON file in the project, written by a script there, and the page reads that file. Ask the user what should run the script, such as an Orc automation.
   - A button that runs a command or starts work calls `orcProject.compose(text)`, which opens a conversation with that request filled in.
   - What the user ticks, sorts or types is kept in `localStorage`.
6. Open a copy of the page in a browser with a stand-in `window.orcProject` that holds data of the shape the guide gives. Look at it in light and in dark, at 1200 and at 390 pixels wide.
7. Publish it: `orc-project publish <folder> --note "<one line for the user on what this page is>"`. Orc shows it within half a minute, and Undo in the page's menu brings back the page it replaced.
8. Choose how the project shows: `orc-project set --sidebar on --logo <square.png>`, and `--sprint on` for a tab with the active Linear sprint of the user's team. The user changes its name in the page's menu, under Project settings.
9. Tell the user the address the command prints, what moved, and each thing on your list that did not, with the reason. Leave the old version where it is and say so.

Keep keys, tokens and customers' data out of the page and out of the files it names.

## A plugin's screens

Name the project's folder in the plugin's `viewGroup` calls:

```js
viewGroup({ id, buttonId, caption, icon, tab, project: { folders: ['/full/path/to/the/project'], sprint: true } });
```

`folders` holds the full path the project has on this computer. When the plugin finds that folder later, pass it to `update({ project })` on what `viewGroup` returned. `sprint: true` starts the project with its Sprint tab; leave it out for none. The screens keep their addresses. Orc opens them as the project's home, puts the project's name, menu and other tabs in the bar over them, and lets the user pick its logo and whether its button is in the sidebar.

## Change a page that is there

`orc-project show` prints where the page is. Copy its folder, change the copy and publish that, so Undo keeps working.
