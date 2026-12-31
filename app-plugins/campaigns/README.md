# Vault work

What is behind each [vault](../vaults/README.md) besides its page: the board,
the runs, the linked repos and the decisions. It was the Projects screen, and
before that campaigns, which is why its folder, commands and addresses still
say so. It is part of Orc and cannot be turned off.

## The board

Each thing on a board is a piece: a note, a list, a table, a picture, a page,
the vault's runs or its linked repos. Drag a piece to move it and drag its
corner to resize it. Double-click a note, a list or a table to change it.
Scroll to move around the board, and pinch or use the buttons at its corner to
zoom.

**The chat** at the foot of the board does the rest. Ask it to add or change a
piece, to answer from the linked repos, or to start a run. It is an ordinary
Orc chat, so it runs on the model you pick, and a vault can have several.
Fold it away when you want the board to yourself.

**Undo** brings back what a change to the board replaced, whoever made it.

## Runs, notes and repos

- **Runs** lists the vault's runs. One started from the vault or from its
  chat joins by itself, and so does one from an issue of a Linear project you
  link there.
- **Notes** holds the vault's context, decisions and diagrams. Every run of
  the vault is given them.
- **Linked repos** are references: the chat reads them, and a page can show
  their files. Linking one changes nothing in it.

**Name and icon**, in the menu at the end of the bar, also turns on a tab for
your team's Linear sprint (it needs a Linear key under Settings → Account →
Secrets).

## Projects from before

Each project is a vault now, with its name, repos, board, runs and notes. Its
old address opens that vault on the same tab, and its page is one piece on the
board as it was.

## From a terminal

```bash
orc-project list                                   # every vault and its id
orc-project add note --project tidy-shed --text "Measure the shelf"
orc-project guide                                  # what a page is made of
orc-project publish page/ --project tidy-shed --title "Shelf plan"
```

`orc-project --help` lists the rest, and the `project-pages` skill shows an
agent how to move something you already have onto a board.

## Where it is kept and what a page can reach

A vault's record is a folder under `~/.orc/campaigns/`: `board.json` holds its pieces
(`board.py`). Its pages and logo are under `~/.orc/project-pages/`
(`project_pages.py`), and `page-guide.md` is what an agent that makes a page is
told. With Orc Connect, boards and notes follow you to your other computers;
pictures and pages stay on the one they were added on.

A page runs in the same sandbox as a vault's (`ui/page_frame.py`): no network,
no access to Orc or to other pages, and links that ask before they open a new
site. Orc gives it the vault's live data and the text of up to 12 files it
names from the linked repos. Dot files, files whose name says they hold a
secret and anything outside those repos stay unread. It can put words in the
vault's chat, from your own click, and you send them.
