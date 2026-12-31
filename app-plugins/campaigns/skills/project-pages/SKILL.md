---
name: project-pages
description: >
  Changes a vault in Orc: makes one, asks for a change to its page, puts notes, lists, tables, pictures and pages on its board, links repos to it, and moves what someone already uses (an HTML dashboard, a local web app, a status file, a script's output) onto a board. Use when the user asks to make or change a vault (or a project, as they were called) in Orc, to add or track something on one, to move something to one, or to set its logo, sidebar button or Linear sprint. For the context and decisions its runs are given use the campaigns skill, and to read a vault's notes or propose an entry use the vaults skill.
---

# Vaults and their boards

A vault in Orc holds anything the user wants to keep together. It opens on a page of its own, and beside that has a board. Repos can be linked to it as references, and it needs none. The board's pieces are notes, lists, tables, pictures, pages, the vault's runs and its linked repos, each placed and sized freely. The user drags and resizes them, and the vault's chat adds and changes them.

`orc-project` does the same from a terminal, from when vaults were projects. `orc-project list` prints each vault's id, which `--project` takes.

## Change its page

The page has a builder of its own. Hand it what the user asked for: `orc-project ask-page "<change>" --project <id>`. Never edit the page's files.

## Change a board

1. `orc-project board --project <id>` prints every piece with its id. Change a piece that already covers what is asked, and leave the places and sizes the user chose.
2. Pick the plainest piece that does the job. `orc-project add note --project <id> --title "..." --text "..."` takes Markdown; a list takes one `--item` a line, a table one `--row` a row with its cells split by `|`, and a picture a `--file`.
3. `orc-project change <piece> --project <id>` takes the same fields, `orc-project tick <piece> <item> --project <id>` ticks one item of a list, and `orc-project remove <piece> --project <id>` takes a piece away. The user can undo each of them.

Make a vault with `orc-project create "<name>" --brief "<what it is for>"`, and link a repo with `orc-project link <folder> --project <id>`.

## Move something onto a board

1. Learn what the user has before you design anything. Read its source, open it, and list everything it shows, where each of those comes from, and everything the user does with it. This list is what you check the result against.
2. Give what a note, a list, a table or a picture can hold a piece of its own. Only what is left becomes a page.
3. Run `orc-project guide` and follow it. It says how a page's folder is laid out, what data the page gets and what makes a good one. Make that folder outside the linked repos, so they stay as they were.
4. Keep what the user knows by heart: its words, the order of its parts, its look. Leave behind what was only there because of the old tool. Write both in `PAGE-BRIEF.md`, which later changes to the page keep to.
5. Give everything on your list its place:
   - Runs, pull requests, commits and the Linear sprint are in `orcProject.live` and stay current by themselves. The old code that fetched them goes.
   - A file in a linked repo is named under `files` in `data.json`.
   - The page has no network. Figures from a script, a database or a service go to a JSON file in a linked repo, written by a script there, and the page reads that file. Ask the user what should run the script, such as an Orc automation.
   - A button that runs a command or starts work calls `orcProject.compose(text)`, which puts that request in the vault's chat.
   - What the user ticks, sorts or types is kept in `localStorage`.
6. Open a copy of the page in a browser with a stand-in `window.orcProject` that holds data of the shape the guide gives. Look at it in light and in dark, at 1180 and at 390 pixels wide.
7. Publish it: `orc-project publish <folder> --project <id> --title "<name>"`. It shows on the board within half a minute.
8. Tell the user what moved, and each thing on your list that did not, with the reason. Leave the old version where it is and say so.

Keep keys, tokens and customers' data off the board and out of the files a page names.

## Change a page that is there

`orc-project board --project <id>` prints each page's folder. Copy it, change the copy and publish that with `--piece <piece>`, so Undo keeps working. A piece that shows another vault's page is changed by that page's builder: `orc-project ask-page <piece> "<change>" --project <id>`.

## How a vault shows

`orc-project set --project <id> --sidebar on --logo <square.png>` gives it a button in the sidebar and a logo, and `--sprint on` a tab with the active Linear sprint of the user's team.
