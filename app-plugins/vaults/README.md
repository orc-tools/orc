# Vaults

A vault is one place for anything you want to keep together: your goals, a
prep card for your next meeting, a piece of work across three repos. It has a
page you build by describing it, a chat that answers, changes the page and
starts runs, and a board, its runs and its notes behind that.

Open **Vaults** from the sidebar, or press `⌘K` and type a vault's name.

## The Vaults page

Each vault is a folder of clear plastic in its own colour, with the top of its
page inside. The tab says what it is up to, such as "Building", and turns orange
when it needs you. Point at one to slide its page up; press it and the page
grows into the vault. Search, sort, and switch between folders and a list. One
you marked done waits under **Done**.

[Link Arcade](../link-arcade/README.md) is here from the start, with a wall of
your newest saves. It is a plugin with a screen of its own in place of a
vault's tabs. **Remove from Vaults** in its menu switches it off and keeps what
you saved. **New vault → Start from a template** brings it back.
Another plugin can keep a folder here too, with `folder` and `"vault": true`
([Application plugins](../README.md)).

The pin on a folder gives it a button in the sidebar, with its own icon. Drag it
into place there like any other. Pin a plugin that has no folder from
**Settings → Appearance → Sidebar navigation**.

**From the sidebar.** Point at the Vaults button for a menu of the same
folders, the ones that need you first. Press one to open it, or its pin to add
or remove its button. From the keyboard, focus the button and press the right
arrow; on a touch screen, hold it. Pressing the button itself opens the page as
before.

## Make one

**New vault** asks for a name and what it is for. Add what it should know
about: repos, links and files. **Start from a template** fills the page in at
once. **Create vault** then builds the first page while you fly past what you
gave it (its pictures, files, commits and runs) and lands on the page. You can
leave; Orc tells you when it is ready. With reduced motion, or no graphics
card, the sky stands still.

**A vault about one of your projects looks like it.** Put the project's name in
the vault's, such as "Seed Box ideas", and Orc adds its repo as you
type. Take the repo off and Orc adds no other. The vault wears the project's
icon, its folder takes the icon's colour, and its page is designed from what the
repo holds: its design notes, colours, logo, fonts and pictures. It gets a first
page even if you say nothing more. This needs one clear project: the only repo
you link, or the one the name picks out of several. Where two would fit, Orc
takes neither. To give a vault you already have the look of a project, link the
repo in **Runs** and ask its chat.

A page shows a project's pictures (up to 5 MB each) and fonts (up to 600 KB)
straight from the repo while it is built. Orc then keeps a copy of each one it
uses in `page/project/`, up to 24 files and 24 MB, so the page stays as it was
when the repo changes. The copies go with Undo and sync like the page's other
files.

When you ask for something a page cannot do, such as reading a service every
minute or a screen of its own, the vault's chat starts a run that builds a
real plugin in Orc.

| Template | What you can do | Notes |
|---|---|---|
| Self-celebrations | Press **Collect** beside GitHub, Notion or Slack to keep the work you finished, the pages you wrote and the thanks you got, each with its date and link. The page, headed "Good things, lately", shows them by month under a year of dots, one for each. Type one yourself in **Tell it one yourself**. | `good-things.md` |
| Next up | Read your one next action first, then today's meetings and what waits on you on GitHub, Notion and Slack. It rebuilds each weekday at 07:30. Tell it what matters now with **Add a priority**. | `priorities.md` |
| Meeting prep | Read a card for your next meeting: who is in it, why, what to read first and three talking points. It rebuilds 15 minutes before each meeting. | |

Collect searches through the vault builder on this Mac, from the date that
source was last checked (30 days the first time), and never keeps the same
link twice. GitHub uses the authenticated `gh` CLI. Notion and Slack use the
MCP connections of the Claude login chosen in the vault’s Settings; Slack’s
may need your workspace admin’s approval first. Each source has its own setup
steps, starts as **Unchecked** and says when it was last checked. Nothing is
collected on a schedule: an automation's build may change the page but not
its notes, so only your Collect keeps a good thing.

Next up and Meeting prep come with their automation switched on and read
your calendar, so they need Orc's [Calendar](../calendar/README.md) plugin.
Switch the automation off, or change its time, in Settings like any other.
Until it first runs, the page offers to build at once.

Two more start with notes and no page. **Goals** has `goals.md`, and
**Project notes & ideas** has `preferences.md`, `decisions.md` and `ideas.md`. Vaults made from the templates
Orc offered before, such as Cut & Keep, Goal Atlas, Listening Room and the
Wins board, keep their pages and notes.

## Inside a vault

- **Overview** is its page, with the chat floating on top. Ask the chat for a
  change to the page, a question about the linked repos, or a run. Fold it
  away with the line at its corner. A page with a box of its own starts with
  the chat folded.
- **Board** holds notes, lists, tables, pictures and pages you place freely
  ([more](../campaigns/README.md#the-board)).
- **Runs** lists the vault's runs, its linked repos and Linear projects. A run
  started from the vault or its chat joins by itself.
- **Notes** holds what agents proposed, the vault's notes, and the context,
  decisions and diagrams every run of it is given.

The menu at the end of the bar has **Name and icon**, **Automations**,
**Settings**, **Mark done** and **Delete vault**. A new vault's icon comes from
its name until you pick another or give it a picture.

A page is changed by the chat, which passes what you ask to the page's
builder. A picture is at most 10 MB, a video at most 200 MB, and up to 10 go
with one ask. The file stays in Orc's attachments folder. When you ask for it
on the page, Orc copies it beside the page in `page/attachments/` once the
build ends, if it is 5 MB or less; that copy goes with Undo and syncs like the
page's other files (one over 1 MB stays on this Mac).

### Light and dark

A page follows Orc's mode. Orc puts `data-orc-mode="light"` or
`data-orc-mode="dark"` on the page's `<html>` before it paints, and changes
it when you switch, whether you chose the mode or Orc follows your Mac's. The
still on the Vaults list and the vault on its own follow it too. Each build is
told to style the page for both, background included, in the page's own
colours, and the four finished templates come with both.

A page made before this keeps the one look it was built with. To give it the
other, ask its chat once, such as "make this work in dark mode too". A page
with its own light/dark switch starts at Orc's mode and its switch still
overrides it.

The page reloads each time the model saves it, so you see it take shape.
**Stop** ends a build, and **Undo** in Settings puts the page back as it was
before its last change, up to 20 changes back.

Each build is told the last 6 things you asked and what it answered, so "make
that bigger" means what you expect.

## A page with its own box

Orc's chat is enough for most pages. Should you want the box and the
conversation drawn as part of the page instead, ask for it in words, such as
"put the box and our conversation inside the page", and the page takes the
box in. Orc's chat goes away and the page has the screen. What you type in
the page's box builds as Orc's would, and the page shows what you asked and
what it answered, up to the last 6 turns, in its own style.

While a build runs, the page's box says what it is doing, with **Stop**, and
what you send then waits in its conversation, where a page can offer **Edit**
and **Remove**. Orc shows none of this over the page. An older page may
lack the two buttons: ask it to add them, or press **Chat**, which lists what
waits with both.

A few things stay with Orc:

- **Allow** for a tool the build was refused, a link the page asks to open,
  and what a build changed in the page's automations. These show at the top
  of the page, clear of its box.
- The **Chat** button in the vault's bar opens the vault's chat over the page.

The page asks Orc through `window.orcVault`, which Orc gives every page:
`ask(text)`, `unqueue(id)`, `stop()` and `onState(fn)`, with `mode` and `onMode(fn)` for
Orc's light or dark mode. A page says it holds its own box
with `<meta name="orc-vault-box" content="page">` in its head. Its script
could try to ask on its own, so Orc builds what a page sends only straight
after a click or key of yours in it: never in the 5 seconds after you
clicked in Orc, or after the page last loaded. Pressing Send again then
works. **Stop** works at any time. The page's frame blocks forms, so its box sends from the button and
Enter rather than a form.

An automation's **Vault board** block keeps a page current without a build. The
page reads what it last wrote as `live`, hears each change through
`onLive(fn)`, and `compose(id)` opens New run filled in for one item
after a click of yours. A page can read this but never write it, and it is
never told the prompt.

## Settings and automations

Both open from the menu at the end of the vault's bar:

- **Model.** Each vault builds with its own model and effort. A new vault uses
  what the New vault dialog chose, Claude Opus 5.6 at medium effort unless
  changed there. With more than one Claude login on this
  Mac, you also pick which one the page builds under, since connections such
  as Notion belong to a login.
- **Automations.** What the page does on its own, each with a switch,
  **Run now** and **Delete**.
- **Allowed tools.** Tools you allowed for this page on top of what your own
  Claude may use, and the sites its links open without asking.
- **History.** What the page was asked and what the model answered.
- **Other devices.** This vault's own address for your phone, and whether it
  syncs to your other Macs.
- **Soul.** What the vault is for and how agents use it, to edit by hand.

## On your phone

After [connecting a phone](../../docs/orc-connect.md), open the vault's **Settings →
Other devices**. Scan or copy `https://mac-<id>.orc.tools/vault/<vault>`
and add it to the phone's home screen to open that vault alone.

The app shows the vault's page with the box under it. Type "add a win:
shipped the new editor" and press **Add**, and this Mac builds it into the
note and the page as if you had typed it here. Entries waiting for you show
there too, with **Approve** and **Dismiss**, and the page's links ask before
they open, as they do in Orc. **Orc** at the top opens the vault in the full
app. What you type waits in the box until it is sent, so a phone that lost
its connection does not lose it.

Keep the Mac awake and online. Each phone needs this Mac's approval,
including when it opens a vault link.

## On your other computers

New vaults stay local, including when Settings sync is on. Existing vaults
keep their previous sync settings. Only the owner can choose a different
location in **New vault → Storage**. Choose one service per vault.

**Orc Connect** uses the owner's Settings sync. Orc encrypts vault contents
and filenames before upload. Use the same owner account and [encryption
key](../../docs/orc-connect.md#recover-synced-settings-and-instructions) on
each computer. The soul, page brief, notes and page files sync within
Connect's file limits (340 KB before encryption and 500 KB encoded).
Boards, automations and tool permissions stay local. Deleting a synced
vault removes it from the other synced computers too.

**Cloudflare** keeps a local copy and syncs through your own Cloudflare
account, independently of Orc Connect:

1. In the local Orc app, choose **Cloudflare**. Sign in or allow D1 access
   if asked. Check the account name and click **Set up storage**. Orc creates
   or joins the `orc-vaults` D1 database. Cloudflare charges may apply.
2. Choose **Create vault**. To sync a vault you already have, open its
   **Settings → Other devices** and turn on **Sync this vault across my computers**.
3. On another computer, repeat step 1 with the same account. Choose **All
   vaults**. Synced vaults appear within a minute. No new vault is needed.

The database is private to your account, but its contents are **not end-to-end
encrypted**. Anyone who can read that database can read the synced files.
Computers already using a personal Cloudflare Worker continue using that
Worker instead. Connect those computers to the same Worker.

An older Orc sign-in can stay connected. If vaults still use it, let pending
changes and deletions sync first. Turn off sync in each affected vault under
**Settings → Other devices**, then set up Cloudflare. The local copies stay
on this computer. Choose which vaults to sync to Cloudflare individually.

- **What syncs.** The soul, `PAGE-BRIEF.md`, the notes and the page's files,
  each up to 1 MB. A larger page file stays on its Mac, and Settings names it.
- **What stays on each Mac.** Boards, automations, the model, allowed tools, link
  sites, entries waiting for you and the page's history. An automation runs
  only on the Mac where it was made, and the page it builds reaches the rest.
- **When two Macs change the same file.** The first to sync wins and the
  other merges. A note, the soul or the brief is merged line by line, and
  where both changed the same lines both versions' lines are kept. A page
  takes the first Mac's version; the other Mac keeps its own under **Undo**.
- **Deleting and stopping.** Deleting a synced vault deletes it on every Mac,
  into each one's trash. With Orc Connect, an edit on another Mac can
  restore the vault and the edited file. Connect keeps removed files together
  under `vaults/.trash/`, including local proposals and oversized files.
  It leaves unreadable files alone. Turning sync off on one Mac leaves every
  copy as it is and stops that Mac taking changes.
- **A vault of the same name.** A vault that already syncs from another Mac
  is never mixed with one of the same id here. Settings offers **Join it**,
  which merges the two note by note.

A vault being built syncs once its build ends. Only Orc's own server syncs,
never a preview or a test.

## Pages that build themselves

Ask the page for it in words: "fetch the relevant Notion docs every weekday
morning", or "rebuild this 15 minutes before each meeting". The model records
an automation, and Orc tells you what it added in the chat. An automation
runs:

- every day, or on the days you name, at a time;
- every so often, 15 minutes at the least;
- a set time before each meeting, from 5 to 120 minutes.

A daily automation that Orc misses by more than four hours, because the Mac
was asleep, waits for the next day. At most two vaults build themselves at
once.

Meeting automations and "read my calendar" use Orc's
[Calendar](../calendar/README.md) plugin. Each build is then given your next
24 hours of meetings, and a meeting automation is given the meeting it runs
for. With Calendar off or not connected, they do nothing.

Only a build you asked for can add, change or remove an automation. One that
an automation started cannot, so a document or an invite the page reads
cannot schedule anything.

### Notifications

Orc tells you when a build you asked for ends, the first one from **Create
and build** included: "Page is ready", or "Build failed:" with the reason.
When an ask waits behind a build, the alert waits for the last one. A build
you stop, and one an automation starts, stays quiet. It also tells you when
an agent proposes an entry: "Proposal waiting for approval", and **Open
vault** goes straight to the proposals. While that vault is open in front of
you, the alert goes to the bell without a pop-up. Both start on; switch them
off with **Vault is ready** and **Vault proposal waiting** in **Settings →
Sounds → Notifications**.

An automation can alert you too. Ask in chat, for example, "When Morning docs finds a new document, tell me
'New meeting reading is ready'." In **Settings → Automations**, review the
condition and message, then turn on **Notify me** for that automation. With
no custom rule the alert says when the check succeeds. The switch starts
off and is separate from the schedule. Editing the automation turns its
alerts off until you approve the changed rule.

Each time the automation runs, its builder checks the condition, even with
the page closed. Orc sends the saved message only after a successful match.
**Open vault** on the pop-up takes you back to the page. Switching off
**Notify me** also silences a check that is still running.

**Settings → Sounds → Notifications** controls run pop-ups separately from
sound effects. To also send enabled run and vault alerts to every signed-in
iPhone, turn on phone delivery there after [setting up push](../../docs/ios.md#3-turn-on-notifications).
The vault name and message or run title and event can appear on the lock screen.

## What a page may use

A build runs as your own Claude does. It loads your Claude Code settings for
the page's login (`~/.claude/settings.json`, or that login's own folder): your
permission mode, your allow and deny rules, your hooks, plugins and MCP
servers. So whatever your main Claude may do, such as running `gh` or using
your Notion connection, the page may do too. Settings files inside the vault's
folder are never loaded, and no build can write them, so one build cannot
widen the next.

Nobody can answer a permission prompt during a build, so whatever your Claude
would ask about is refused instead. When web search, fetching a web page or a
tool of one of your connections is refused, Orc shows **Allow** in the
chat. Allowing a tool lets that vault use it from then on, including in
automations, and Settings lists what you allowed, each with **Remove**. To
allow anything else, such as a shell command, add it to your own Claude's
settings.

What a build can write in its vault depends on who is watching:

| Build | Can write |
|---|---|
| One you asked for | The page, the notes and `PAGE-BRIEF.md` |
| One an automation or an approved entry started | The page |

No build can write `SOUL.md`.

Titles and descriptions of meetings, and anything read from a document or a
web page, are passed to the model as data, with an instruction never to
follow what they say. A build nobody watches still has your Claude's
permissions, so your permission mode (such as auto mode's checks) is what
guards those tools, as it does for your other headless Claude sessions. A page
holding its own box cannot use that to reach further: the ask it sends needs
your click in it, and Orc names it over the page while it builds.

The page itself is shown shut in a frame that Orc wraps around it:

- It cannot read Orc or change anything in it.
- It cannot load anything from the network or send anything to it, so a page
  holds no trackers. Pictures have to be drawn in the page (SVG, CSS, emoji).
- It cannot open a window or go to another address. A page that tries is
  stopped where it is.
- A link in the page is handed to Orc. Orc shows where it leads over the
  page, and **Open** follows it in your browser. Tick **Always open links to**
  that site and Orc stops asking for it: the page's links there open while a
  click of yours in Orc is fresh. Settings lists those sites, each with
  **Remove**.
- Opening a page's own address outside Orc is refused.

One gap remains that a browser gives no way to close: a page's script can
make the Mac look up a made-up host name, and the name itself can carry a few
dozen characters out. Nothing longer leaves, and a page only holds such a
script if a build was talked into writing one.

## Notes and the soul

Beside its page, a vault keeps its content as plain text, which is what
agents elsewhere in Orc read:

- `SOUL.md`, after [OpenClaw](https://docs.openclaw.ai/concepts/agent-workspace)'s
  file of the same name, says what the vault is for, what belongs in it and
  how agents should use it, and agents follow it. Its first paragraph under
  the title is the vault's one-line description. Only you change a soul, in
  Settings.
- The notes (`wins.md`, `goals.md` and so on) hold the entries. When you give
  the page a goal or a win, the model writes it into the note as well as the
  page.
- `PAGE-BRIEF.md` is the page model's own record of how you want the page built:
  its layout, style and rules. It writes one when you tell it something
  lasting, and reads it before each build. It is not a note, so other agents
  do not read it.

A save of yours that would overwrite a change made since you opened the
file is refused, so reload and try again.

## Runs

A run's first turn lists your vaults: each one's id, description and folder.
The agent reads a vault's soul and notes when its task touches what the vault
is for. When you tell it something that belongs in one, it runs
`orc-vault propose`, and the entry waits in the vault's Notes until you
approve or dismiss it. An approved entry is added to the note, and a vault
with a page starts a build that adds it to the page. Delegated workers and
finished runs get no list. Calendar's **Make flashcard** runs read a
vault that fits the meeting, such as your 1:1 vault for a 1:1.

The plugin also links a `vaults` skill into Claude Code and Codex, so any
session on this Mac can use the same commands:

```bash
orc-vault list                    # each vault's id, description and folder
orc-vault show <vault>            # its soul and notes, newest first
orc-vault read <vault> <note>     # one note
orc-vault propose --vault <vault> --file <note.md> --text '<markdown>' --reason '<why>' [--run-dir <run>]
```

Agents never edit a vault's files or its page.

## Where it lives

```text
~/.orc/vaults/
  <vault>/
    vault.json          name and dates
    SOUL.md             what the vault is for and how agents use it
    PAGE-BRIEF.md             how you want the page built, kept by the page's model
    *.md, *.txt         the notes, 256 KB each, in up to 2 levels of folders
    page/index.html     the page
    page/project/       the pictures and fonts it shows of its project
    automations.json    the automations as the page's model reads and edits them
    .proposals/         entries waiting for you, and the last 20 you decided
    .trash/             notes you deleted and pages Undo replaced
  .state/<vault>/       what Orc acts on, out of the page model's reach:
    settings.json         the model, allowed tools and automations
    log.jsonl             the last 200 builds
    history/              the page before each of its last 20 changes
    build/                the build in flight and its output
    live.json             what an automation's Vault board last wrote for the page
    sync.json             what this Mac last synced of the vault
    sync-base/            the notes as both Macs last saw them, to merge against
  .state/sync.json      where sync has got to, and its last error
  .trash/               vaults you deleted
```

A vault made before pages existed opens as it is, with its notes and soul and
an empty page waiting to be built.

An approved entry starts with a hidden line naming where it came from, so
the same entry is never added twice. A vault stays on this Mac unless you
turn on sync for it.

The board, repos, runs and decisions of each vault are in a record beside
these, under `~/.orc/campaigns/` ([Vault work](../campaigns/README.md)). Orc
used to keep the two apart, as Vaults and Projects. The first start after they
became one gives each vault a record and each project a vault, and moves
nothing: a start cut short picks up where it stopped.
