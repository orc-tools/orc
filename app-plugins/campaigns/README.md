# Projects

Every repository you work in is a project, and each project has a page of its
own: its home, with its logo, its name and a button in the sidebar when you
want one. Projects is part of Orc and cannot be turned off.

Open **Projects** from the sidebar, or press `⌘K` and type the project's name.

## Build a project's page

A project without a page opens on a sky with its own pictures and words going
past, and one sentence that already says a whole page: what it is for, what it
shows and how it looks. Press **Build the page**, or press a part of the
sentence to change it first. The one model you pick beside the button builds
the page. It starts on the newest Opus at high effort.

The build is one turn of your own Claude Code or Codex. It reads the project
and never changes it. Orc hands it screenshots from the project's runs, images
from its README and docs, and what Orc knows about its runs, features, commits
and sprint. You can leave while it works: Orc tells you when the page is ready.

**Edit page** opens a box to change anything about it, with **Undo**. The menu
beside **New run** has **Start the page over**, which Undo brings back too.

## Logo, name, sidebar and sprint

**Project settings**, in the same menu, has them all:

- **Logo:** the project's own icon, an image from its folder or a file of
  yours. It shows wherever Orc shows the project.
- **Name:** the name in Orc. The folder keeps its own.
- **Show in the sidebar** gives the project a button in Orc's sidebar.
- **Show your team's Linear sprint** adds a **Sprint** tab: what to pick up
  next, then the sprint's issues by state or by Linear project. The team is
  the one whose running sprint holds most of your open issues, so everyone
  sees their own. The menu at the top picks another. It needs a Linear key
  under Settings → Account → Secrets.

**Features** holds the project's named pieces of work, each with its runs,
brief and deadline. They can come from Linear projects.

## Bring something you already have

Tell your agent, in the project: "migrate this over to a project in Orc". The
`project-pages` skill shows it how to move a dashboard, a local web app or a
plugin's screens, and it puts the page in place with `orc-project`:

```bash
orc-project guide                    # what a page is made of and what it can do
orc-project publish page/ --note "The release board, moved over."
orc-project set --sidebar on --logo logo.png
```

`orc-project --help` lists the rest. Undo brings back the page a published one
replaced.

An Orc plugin that has screens for a project keeps them: it names the
project's folder in its `viewGroup` calls ([the plugin guide](../README.md)),
and those screens become the project's home, with its name, logo and menu over
them.

## Where a page lives and what it can reach

Each page has a folder under `~/.orc/project-pages/`, on this computer.
`project_pages.py` lists what is in it, and `page-guide.md` is what the
page's builder is told.

A page runs in the same sandbox as a vault's (`ui/page_frame.py`): no network,
no access to Orc or to other pages, and links that ask before they open a new
site. Orc gives it the project's live data and the text of up to 12 project
files it names in `data.json`. Dot files, files whose name says they hold a
secret and anything outside the project stay unread. It can ask Orc for two
things, both from your own click: a new conversation with text filled in for
you to send, and a change to itself.
