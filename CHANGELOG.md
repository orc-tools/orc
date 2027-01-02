# Public Orc releases

This distribution contains Orc's end-user runtime and curated coding skills.
Private development run names and development history are not published.

Each release is a `## v<version>` section, newest first, written and reviewed
by the publisher before it goes out. A release bundles every change since the
one before.

## v4.253.0 (2027-01-02)

- Calendar now opens on the day: your meetings in order, the gaps between them, the next meeting and its flashcard. Join no longer sends twice, and Calendar says so when a day can't load.
- Figma and the build can be compared full screen, part by part. Orc reads how each layer looks and matches it with the built page, and a damaged frame file no longer stops the Design tab from opening.
- Work launched from Chat through Amp now returns to Ship with proof that it was merged locally. You can swipe left on a finished Amp thread to archive it, and finished Amp tasks are grouped in Chat.
- Orc Connect lets invited people in with one sign-in, and allowed GitHub members can create an account without an email. Wi-Fi pairing certificates now work on iPhones, and a damaged one is reported on its card.
- A chat can control the runs it opened on a linked computer. You can see receipts from linked computers and turn them off on any one of them.
- Opened runs in Chat fit on one line, with whole project and computer names. On phones, long statuses are shortened ahead of the computer name.
- Opus 5.6 is now the default Opus model.
- Alpenglow's lake now shows a rippling reflection of the landscape, and the scenery follows your Home animation setting.
- Vault chats start with the vault's own model, Create waits while Orc finds the project, and vaults are ordered by when they last changed. Connecting Cloudflare D1 asks you to sign in again and tells you when access is missing.
- Syncing is safer. Orc no longer saves partial edits to records it can't read, keeps edited items when something is deleted, and recovers replaced stores. Calendar feeds are protected.
- Update news now sits on the Orc icon. The review comments card can be folded down to its heading.
- When a screen can't load, Orc now says what failed and keeps trying. A retry that fails the same way shows the failure again.
- One refill of an account's usage is now acknowledged on all your linked computers.
- The Run on button and a phone's active runs line now name the computer, and the Datadog icon shows in the More menu. The composer shows only the selected effort beside the slider.
- Smaller fixes: the run title stays readable on a small phone held sideways, text no longer flickers when you switch between Chat and QA, and undo on a sticky note no longer fails on one that is being deleted. Swipes in the sidebar also behave better with a mouse.

## v4.240.0 (2026-12-31)

- Vaults and Projects are now one Vaults screen. Each vault is drawn as a clear plastic folder that opens into its page, and a project is a board you fill by asking its own chat, with linked repos. Plugins can keep a folder there, and Link Arcade keeps one of your newest saves.
- Review replies can be read, edited and skipped in the round card. A skipped reply keeps its draft for later, and a push stops if a skip did not save.
- Linked computers can do more. Chat offers to clone a missing linked project and then resumes the blocked launch, and you can pick a linked computer to build a settled plan. Ship when done goes to that computer.
- Orc warns you before you start or ship a run ahead of one it should follow. Runs hear how the runs they opened are going, and Chat lists those runs as rows under the reply.
- Test it for me now runs live, with Take control and Resume. The QA tab also gets the run header's room, keeps the QA walkthrough, and asks how to QA a run first. Notifications and dialogs show over the QA browser, and its pop-ups open in their own window.
- The Design tab shows a count of open comments. Its list is now numbered, lists each real difference once, skips size changes that only differ on paper, and has Swipe.
- File links in Chat open on GitHub when the file is not checked out. Any HTML page that cannot open falls back to GitHub too.
- You can stop individual running apps from the Servers menu.
- Runback and Calipers are built in, Hive and Link Arcade are published, and Orc Forge and Runestone Live are removed. Your phone gets normal dictation back.
- Orc Connect can recover its tunnel on Mac and Windows without depending on Tailscale. It restores authorised tunnels and tells you when a connection fails.
- Setup can offer a one-time deployment of your latest pushed merge.
- The Swarm page can reset a single model override from its own row.
- The comparison slider can copy both labelled pictures at once.
- Walkthroughs explain when their pictures are outdated and can ask the agent to refresh them.
- The sidebar says Up for review once a run's PR is posted in Slack, and In review once it is picked up on GitHub.
- Pull request pages show a run's related links at the top. Repeated and skipped checks fold together, and pictures from private repositories load.
- Notion docs a run created are listed and previewed in Assets.
- An automation button can open a terminal with a command.
- The Waiting questions and review comments card can be minimised. The usage pop-out moved from the sidebar into the row tooltip, and the Paste log button is gone from the new conversation tray.
- Many smaller fixes, including: sent messages kept through reloads, Amp runs selected when you open a thread from an alert, and swipes between runs counting every time on the Mac.

## v4.207.0 (2026-12-28)

- Gallery lets you look back through past runs by their pictures. It is one wall of pictures, each project has a timeline, and it can include linked computers and Amp results.
- Before and after pictures show in Chat and in the pull request beside it, with a slider to compare them. The slider is now on by default, and a merged run's pictures can be browsed one at a time.
- Home is more useful. Recent merges show once each with their pictures and can be dragged into the chat as references. You can favourite runs by searching, add a merge picture to your draft, edit saved prompt buttons with optional drafting help, and switch Home sections on or off in settings.
- Sticky notes and reminders now live in Home itself, and your existing ones carry over.
- On desktop you can swipe a run left in the sidebar to settle it. Search, filter and New run now share one bar, and you can reset the navigation icons and their order from the context menu, with undo.
- Linked computers work together more. Activity and Year in Review combine them, each login is listed once in usage, merge alerts and bonus resets are shared, and new runs go to the computer you picked. Your model and effort choice stays when you switch.
- Synced data is now encrypted by default when you're signed in to Orc Connect. You can manage your encryption key under Account & devices in Settings.
- Amp pops up what's ready or needs you and shows its progress among your runs. Finished threads offer shipping, a report and archiving, and the agent's suggestions arrive as quick replies. Whole notification cards are clickable.
- Automations that fail now say what went wrong and offer Fix it, Try again and Dismiss.
- Themes: preview any theme in light and dark with one button, with prompt and chat previews that play. Sporelight, Lantern Festival and Silent Night are retired, and your colour preferences are kept.
- Evals shows the winning model on a podium beside the verdict, and the Evals sidebar now matches the Runs sidebar.
- On your phone you can dictate silently, then tap again to edit the live transcript.
- A swarm task can now wait for the tasks it needs before it starts.
- Notification pop-ups now appear at the top right, clear of the bell. About Orc offers Restart when the window needs a reload, and a new version and updates popover sits on the rail.
- Pull request summaries now lead with results and the steps you can see. Ship keeps one independent review report through repairs and retries, and says where the rule is when automatic delivery stops.
- Setting up Orc on a headless Linux machine is now guided by the installer.
- On phones, the draft and Build stay clear of the keyboard, and the runs drawer stays open when you switch computers.
- Smaller fixes: the focused task border and composer edge stay visible at any zoom, the Alpenglow theme has an orc driver in the merge send-off, the asleep page is redesigned, and the Orc Rewind plugin, Gallery Rewind and the Home widgets plugin are removed.

## Theme changes

| Old | New | What to edit |
|---|---|---|
| `.factory-label`, `.factory-label-name`, `.factory-label-meta`, `.factory-label-effort`, `.is-main`, `[data-retired]` | `contributes.theme.townlet` | In API 4, Agents draws a Townlet world. Remove station label rules and use `.factory-main` or `.factory-agent` to style roster rows. |
| `--factory-stage-bg` | Townlet world | Set the ground colour in the world’s day and night palettes. |
| `.factory-recenter`, `.factory-zoom` | — | Remove these rules. Townlet handles the camera and zoom gestures. |
| `#radio-now` | — | Radio is no longer part of Orc, so its now-playing strip never shows. Remove `#radio-now` rules from your theme. |

## v3.1019.0 (2026-12-22)

- Automations: build an automation by dragging blocks into place. Automations can also send laid-out notifications with their own words and buttons, which show in pop-ups and the bell, and pressing a button runs the next step.
- Chat turns the replies an agent offers into buttons you can press instead of typing.
- Pull request reviews are easier to run. From a pop-up over any run, you can ask for a review, nudge reviewers in Slack and merge. You can edit the nudge message in Settings, and Orc works out the next step each PR is waiting for.
- A new Design tab shows your Figma design beside the running app, with rulers, guides and measuring. You can sign in to Figma from Orc, and Orc finds design links on tickets and PRs and checks the build against the design within 1px.
- The Pull requests page shows your own reviews first, with Approve on the row, and can start several reviews at once.
- A PR that has settled comes back to life when someone comments on it, including comments left with an approval.
- Compare models for a plan from beside the plan picker, or compare a settled plan from Chat with the planner as judge. The plan page's start panel now has an effort slider.
- Sidebar usage joins each account's limits into one battery that fills by what's left, with a switch for each plugin. Amp now reports what your signed-in account has left, and Orc tells you when Claude resets can't be checked.
- Plugins can run their own checks before every push, and a plugin can offer setup when you install it and later in Settings.
- Terminal: send a command's output straight to the message box, and hold several pasted lines at a run's prompt.
- Sticky notes: undo the last new, moved or deleted note with ⌘Z. You can drag New reminder onto the board like a note, and reminders now say when they're due in friendly words, with the exact time on hover.
- Follow a Zerohands review inside the PR card, with its steps and what the reviewers found early.
- The run list shows the agent on plan steps waiting to start, counts the runs a waiting step is waiting on, and carries the waiting review and its plan. The Stack health card hides once every run in the plan has finished.
- Find send-offs in ⌘K, including character animations.
- Dino and Bricks now count working runs across all your linked computers.
- Smaller fixes: chat opens at the last message on a phone in Safari, the deploy log fills a phone screen, the conversation stays still when a card above the message box repaints, Amp runs open their switcher on the right model, and model upgrade cards appear once instead of after every update.

## v3.989.0 (2026-12-22)

- Dino's Home is now a living valley with a volcano, rivers for your runs, lava and a rex you can pet. Bricks has a bigger workshop that grows with your project's runs, with little rooms opening as the crew grows.
- New theme creator: build a theme from a full-screen, three-step wizard.
- Cloudflare: connect your Cloudflare account and deploy its sites from Orc. The deploy card names the site and shows a live badge, and the plugin has its own settings page.
- Chat now shows what a run is doing in one banner above the reply box, with background tasks and what Swarm workers used. The Swarm appears as a single line joined to the reply box, and its side panel can be resized.
- The PR card shows when a PR is approved and lets you merge from it. You can switch between the current draft and full saved review rounds, and review approval and risk now come from GitHub labels.
- Automations is now part of Orc and on for everyone. You can also run your own Bash, Python or TypeScript script as a step.
- Orc offers to upgrade your saved models to newer ones, covering favourites, Swarm profiles, new runs, automations and the PR reviewer. Opus 5.6 and Sonnet 5.6 now run through Amp, and Amp and ElevenLabs are now public bundled plugins.
- Projects is now part of Orc, with a Projects list, features on project home, and folders. You can create local Git projects from Welcome in a default folder, and Orc asks for your Git identity before local builds if it's missing.
- Orc Connect: it now comes first in Settings with a live picture of your devices. Computers signed in to the same account link automatically. Pairing uses a two-digit number and phone approval, and owners can allow GitHub organizations or single accounts. Organizations can also offer a plugin to their verified members.
- Settings is split into sections with a jump list. Zoom Orc with ⌘+, ⌘− and ⌘0, with a badge showing the size.
- Sidebar usage can show five-hour usage next to weekly, and Fable's allowance is shown separately for Claude accounts. Claude reset redemption is available, with an opt-in for automatic reset.
- You can switch between a run and QA in one Orc window, and choose what to test from a page beside your runs.
- Swarm profiles can have an Implementer that writes the code. Plugin pages can take the full width of Orc.
- Home asks where to run when a project's default machine is unavailable. A sync conflict opens in a new conversation with Fix with Orc, and Orc rebuilds generated files when a sync conflicts in them.
- You can mention Slack people from Ask for review's message box, and Ask for review is hidden on merged PRs. Installed external agents can now run and answer through Chat.
- Pilot has been removed, and Stay awake is now macOS only. Windows messages no longer mention the Mac, Finder or Keychain. Many smaller fixes to chat, phone layouts, search, sidebar, dialogs and model pickers.

## v3.460.0 (2026-12-17)

- Campaigns is a new plugin for running a set of related runs together, with a New split button that can start from Linear, plus notifications and Automations support.
- Pull request board: archive a PR until something new happens on it, filter by Slack channel, type a tag or channel to add it, tag a review channel's untagged posts with a team, and use Find from my runs to tick the repositories you've worked in. To action now ends with your team's posts, and All shows posts nobody has picked up.
- The PR card in chat can be minimized, and Address feedback is now a split button with a Fix everything choice. Fixed review threads are resolved after Orc replies to them, and a review's Review tab shows the author's PR description, folded.
- Chat shows one PR status card in place of the stack of separate PR event cards.
- Orc now stays in sync with a plugin's pull request relay, so PR updates show up live.
- Integrations can now send signed webhooks when runs finish, and Automations can run webhook actions with a JSON composer, sample request and test button.
- Stalled runs are now spotted automatically. Orc tries to recover them once, and you get Unstick and Continue buttons.
- Every agent now supports multiple accounts, including Codex, with pickers to switch between them.
- Queue mode has a setting for how many runs go at once, and the composer lets you queue a run or start it right now.
- Persistent runs accept custom time limits in whole minutes, and the plan page's Builds with row offers the time limit too. Persistent runs can also split a mission into parallel lanes and hand off automatically when a long chat is compacted.
- Pasting a PR link into the composer now offers Review, with Plan first if you want to keep it as a reference.
- The MCP server is back as a public plugin, reachable over your local network or Tailscale, and a new Show owner code command in the palette copies its code.
- The notification bell lets you mark rows read or unread and remove them. GitHub alerts quote the comment, and a review and its comments arrive as one alert. Vaults tell you when a page is ready or a proposal is waiting.
- Slack settings now have a Reactions section where you choose the picked-up and done reactions, and an approved review offers Add ✅ in Slack.
- Vaults stay in the order you made them, and you can drag them to reorder.
- Downloads now save to your Downloads folder and stay in the bell with Show in Finder.
- Assets Explorer plays local songs, film cues and score previews, and you can download the original preview video on Mac.
- Chat shows images in an inline gallery with a lightbox, and agent recaps appear as collapsible sections.
- Merging is faster. Projects can add a .orc-merge.json file for generated files, and merge conflicts in queued runs are fixed ahead of time.
- New runs set up faster through a pool of ready worktrees.
- The Git plugin card now keeps a log of each update and the commits it brought in.
- Follow-up steps link themselves to existing and queued runs.
- Codex runs now default to Astra 6.3.
- On Windows, Orc now shows that it's starting, or why it couldn't, instead of an empty window.
- Smaller fixes: a clicked unread run clears its badge at once, the Queue pill jumps to Run mode settings, hidden windows stay silent, a plan remembers your Start choices, local run folder links open in Finder, pushing to a PR no longer waits on GitHub's rate limits, Gemini and Codex sign-outs are handled more cleanly, and a published review's Chat takes messages again.

## v3.401.0 (2026-12-14)

- New Silent Night theme: frosted composers, a candlelit fir with twinkling lights, drifting snow beside working chats, and snowy woods in light mode on project home.
- The QA browser got much bigger: open it from a picker, type any web address, inspect, measure and annotate elements with notes that go to the agent, and run QA from phones, remote browsers and linked laptops.
- QA can now reproduce a bug in an isolated session, compare recorded reproductions, share the recipe in a PR, and check access using local SAML sign-in.
- Design mode now lets you choose how many variants to make and how different they are, and can mix models. Design runs say Designing and carry a Design tag in the sidebar.
- Evals now live in the start menu, and the composer remembers your Design and Evals choices between launches.
- Run chat now follows cloud deployments, and the Deployed card links to the script, branch and commit on GitHub. Deploy settings show the provider in plain words.
- Choose where a project merges separately from how it ships.
- Unread marks now appear on finished runs and follow-up replies, with a new Finished sound. A new notifications inbox gathers run alerts, Vaults and drafts in one place.
- Orchestrate now has one Implementer in place of separate Lead and Implementation routes, and picture jobs can be sent to an Images helper, shown as hand-offs in chat.
- You can connect Gemini from its Account card in Settings, and Antigravity tool steps now read properly in Chat.
- Tailscale users can open localhost links from another device through a new forwarding option in Settings. You can also manage the host's GitHub sign-in from a phone or another computer.
- Plan pages now take inline notes with section badges and a docked review bar. An agent's own plan shows as a Planned step in chat.
- Linear conflict checks are now an opt-in plugin. Radio has been removed, and your saved music is kept.
- Pull request alerts are shared between the PR board and the sidebar and update faster.
- Codex's Persistent effort now offers a time limit, and the Factory shows Persistent runs with an hourglass, the time limit and compactions. Factory halls in every theme now draw the work and finished piles.
- Panels and the sidebar now slide smoothly. The Pull request tab stays hidden until there is a PR, and Run settings link straight to the current project. Detach from parent is now in the run menu and palette.
- Plus many smaller fixes to cancelled runs, merge recovery, worktree handoffs, the sidebar, phone layouts, split buttons and theme cursors.

## v3.314.0 (2026-12-09)

- Merge to branch: send a run to any branch, not only the default. Pick from recent branches or choose Ask every time, and pin a merge branch per project.
- A new Postgres plugin lets you browse tables, run read-only SQL queries and get started quickly with a connection.
- A published PR review can now take another round in the same run, and Address feedback is offered on every re-review. Orc refuses a round if a commit rewrote the pushed branch.
- The PR board has many new options: filter by Slack tag, group by team or pickup, search GitHub to add a repository to a list, and export or import your board setup to share it.
- Start review now also starts the pull requests that a description links to, and Chat shows one PR card per reviewer.
- Slack sign-in now lives in an opt-in Slack plugin, and the PR board tells you when its Slack data is out of date.
- Cancelling a run on the PR board now happens in place with a Cancelling… state, without the page jumping.
- "Did you know" shortcut tips now appear in notifications.
- Vaults: you can send messages while a page is building. They wait in a queue that you can edit or remove, and each vault keeps its own draft.
- Chat: failed-push cards can be dismissed, repeats are folded together, and they clear once a push works. The changed-files card is gone from Chat.
- QA: a run can be tested together with a linked run from another repository, a package's own dev server is used when a project has none saved, Rails test commands work in the sandbox, and step text you drag-select can be copied.
- Runs open in their final layout, and a hidden run pane no longer halves the project home.
- Diff review is more polished, with clearer file headers and jump picker, no empty scrollbar under files that fit, and a PR number on Your review that links to GitHub.
- Orc starts faster, and background GitHub checks no longer use up the hourly rate limit.
- Fixes: calendar automute applies only to meetings you accepted, `.orcclip` files play as audio, and sandboxed HTML pages load their images over Tailscale.
- More fixes: Open on GitHub finds a review checkout's branch, review runs no longer show a Plan tab, a PR link with a short review ask starts a single review run, and PR body length limits are now guidance rather than a blocker.

## v3.290.0 (2026-12-06)

- Focus mode is new: open it from the command palette and it uses your saved accent colour.
- The QA window has a new API tab that finds requests from OpenAPI, Bruno and Postman files so you can try them right there.
- Chat now has an outline of a long conversation's turns, with a control to jump to any turn.
- You can move Orc's t3code conversations into Orc, where they appear as settled runs.
- Review diffs have a file jump list and show how many files you have marked Viewed.
- Press Cmd+B on the agent screen to switch between Build and Plan mode.
- Orc now warns you before you settle a run that still has a terminal open, and cancelled runs have a Settle button in their banner.
- Open image and video links in the Assets explorer, and see the HTML pages of a plan run linked in the run header.
- Server logs, Activity and the side panel now explain what you are looking at when they are empty, and a project with no MCP servers asks for a URL and shows which servers Global has.
- New installs turn on automatic updates by default.
- Orc starts and runs more smoothly, with faster loading, quicker merge handling and smoother character animations.
- Fixes: terminal buttons work when Rex is off, a terminal keeps the size Rex.app gave it until you type in Orc's panel, the logo, project icons and usage come back after Orc restarts, usage keeps refreshing after a clock change, the Claude account switcher badge stays still, and several small layout fixes.

## v3.276.0 (2026-12-04)

- Orc now fits tablets, phones held sideways and big monitors.
- Orc is faster: it starts up, loads and switches runs more quickly, Claude replies and mid-turn messages get going sooner, and it does less background work while keeping the screen up to date live.
- Chat now scrolls more smoothly and holds your reading place.
- A run can now wait for another run to merge and then resume by itself.
- You can now choose to let Orc install new releases by itself.
- New Give feedback button in the sidebar lets you send feedback, with screenshots and recordings.
- Each dev server's logs can now be read live, including from a stopped server's panel, and one Servers chip in the run header gathers apps, MCP and logs.
- The plan page has a new Ship when done switch beside Start work.
- You can now find runs by what was said in their chat and by title words in any order, and a run keeps each session's chat when it switches model or account.
- Open a run's HTML document in place of QA, and right-click one the run added to rename or delete it before it merges.
- The ⌘K command palette now covers more actions, including Show phone QR code for pairing your phone, and matches settings more precisely.
- Push everything & re-review now leads the push button on pull requests, and Chat shows each review round's push and the re-review that follows.
- Stale screenshots are now retaken and the pull request body updated with each push.
- A local review waiting to ship can now be checked again after its branch moves, and failed checks run again the next time.
- Merging is more reliable: the queue no longer gets stuck when the main branch moves or a conflict comes up, and you can close a run or remove it from the queue after a conflict fix is released.
- A failed deploy now has a Fix it button that asks the run's agent to fix it, and the Deploy card says when a deploy finished.
- You can now skip a step left for you without marking it done, and steps for after delivery now line up with Deploy after merge.
- A run started in the wrong project now moves itself instead of opening a second run.
- Active terminals now stay alive and reconnect when Orc restarts.
- Review comments in Chat now display as formatted Markdown, and the ready-to-post review card has a cleaner three-line layout with tidier spacing and wrapping.
- Follow-ups and forks now let you pick Plan or Build.
- Following up on an answered run with no project now continues it as a run that changes no project.
- Activity now shows the last 7 days by default.
- Running fixes for pull request comments are now clearly shown, and the "You chose" label displays properly in WebKit.
- The Answer tab no longer appears when Chat already shows the answer, and the Assets tab is hidden when a pull request only changes images in its description.
- Update PR body is now hidden when the live pull request already matches, and Orc checks the pull request again soon if it couldn't read it.
- Orc now suggests running gh auth login only when GitHub's command-line tool says you're signed out.
- On phones, runs now open on Chat, and browser dictation no longer hangs or loses words.
- The Account tab in Settings now packs its cards more neatly, and the Upside Down theme's characters have a fresh look and livelier animation.
- Pressing Plan with an empty message box now asks you for a task, and a started run's prompt no longer reappears there after Orc restarts.
- Fixed assorted smaller problems, including new bundled plugins turning on after an upgrade, leftover background processes, Convert to Claude artifact being unable to publish a plan, long turns cutting off during checks, and various display glitches in Chat, Settings and the run list.

## v3.243.0 (2026-12-01)

- Review a pull request from its card in Chat: write your note there and post it, with posting turned off where GitHub would refuse it. A short Your review card and a GitHub-style Your review tab show what you wrote, and the recap now opens in the side panel.
- New Address feedback button on pull request review cards in Chat.
- Orc now shows which way a run that needs you is in the run list, with a cue at the edge of the list. Jumping to a run lands on the whole row and keeps it in view.
- Mute sound and Unmute sound are now in the command palette, and a new Automute during meetings setting mutes Orc for you, with a dozing orc logo to tap to unmute.
- Open this page in your browser from the command palette (⌘K).
- A finished run can now start new work from its chat, and a done run that a follow-up reopens works beside the queue.
- Add run badges and @ run search to the message boxes on the plan page.
- Starting a plan's build keeps it in the same run after question rounds, and a plan built in its own run keeps its plan date in the run list.
- Developer tools now open Web Inspector in its own window in the QA window.
- Queue numbers now appear only on runs that are in line for a turn, and a queued message's bubble stays in place when Orc sends it.
- Plan step names keep their full label when short, and long repository labels shorten first. Setting and pull request cards show their times in the left gutter.
- Smoother drawing and idle performance across the bundled themes, and a split button's arrow now uses the theme's primary colour.
- Small fixes: right-clicking a run no longer selects its title, right-click menus lose the empty gap before labels, and the chat can be shrunk by clicking its header in vaults.
- The pushed review card drops the commit hash and matches the padding and corners of the cards around it.

## v3.231.0 (2026-12-01)

- Start runs with "No project" for one-off chores. It's also offered last in Switch project, and Evals and Ship when done are hidden for these runs.
- Start work on a plan now builds the whole plan in the plan's own run, so the plan and its build live together in the run list and Plan tab.
- Orc can now open plan, build and review runs for you, nested under the run that asked for them.
- Attach pictures and videos in a vault's chat and in its first change, and builds use them. You can also drop files anywhere on the chat.
- Paste, drop or attach images when answering a question.
- Pull requests lists can be renamed, reordered, filtered and deleted, and New list now lives in the Settings menu.
- When two copies of a skill differ, you can pick the winning copy, global or project.
- Storage warns you when Orc's own files grow too large, and can clean up old versions. Settings also has Optimize on each Space Orc uses row to draft a clean-up chat.
- Ship now finds a branch's open PR and offers Push to PR, including PRs opened outside Orc.
- Push to PR is now split into both push choices, with a menu in the PR comments bar and Chat.
- Runs now branch at their first code edit, and closing a run without changes works with Orchestrate on.
- A "Do next" conflict button opens New conversation ready to resolve the conflict.
- Hover over the notes handoff badge in chat to preview the note message.
- The Input is needed sound now plays for answered question runs.
- PR descriptions keep QA seed data in a collapsed section, shown properly in Orc's PR views.
- Smaller fixes: the composer's calm rim during the Basics settle, the Ship when done button hidden on finished runs, plan notes keeping their rows whole with earlier revisions open, the push test notification opening the app, and no accent stripe on the selected MCP row.

## Theme changes

| Old | New | What to edit |
|---|---|---|
| `#merge-selection-bar` | — | Removed the sidebar multi-select merge bar; remove `#merge-selection-bar` rules from your theme. |

## v3.217.0 (2026-11-29)

- Composer's Plan button now has a menu to choose Plan first or Build now, and its colours follow your theme.
- Merged runs now read "Merged" in purple on the done bar, sidebar and header, and you can start follow-up fixes on a merged run.
- Search now looks inside runs: prompts, files and changed paths show up under title matches in the sidebar and Cmd+K, and sidebar search opens matching plans.
- First run is friendlier: Welcome leads with agents and adding a project, Browse… picks a project folder in the Mac and Windows apps, and project name search finds checkouts one folder deeper.
- The Factory floor is redrawn flat in every theme, and its nodes show tokens, time and cost for the run.
- Gemini now shows live tokens and estimated costs. Codex and Gemini models are hidden from the model picker, and signed-out Codex from sidebar usage, until you sign in.
- Skills: a calmer list with harness chips, Sync all with Undo, and you can pause and resume a skill from its row.
- Plans: plan builds are named after their plan, answered revisions stay on the plan and its build, ready plans open straight to the Plan tab, and the run list shows "Plan ready".
- Repeating a prompt in the composer now offers a choice, and the notice names the matching run.
- Evals reports have a full run page with the verdict first, a ranked board and the judge's scores. The Evals panel lets you compare candidates, judge now, pick a winner and reuse saved lineups.
- Ship send-offs now play when delivery really starts, such as Merged and PR opened, instead of on click.
- Right-click menu on Assets rows to open, reveal, copy path, rename or delete. Clips from Chat and Ship open in Assets, and playback no longer jumps to the next clip.
- The Servers page draws projects as stacks on a floor, with pinned projects in front.
- Export to Notion is simpler, with a choice of MCP session or API token, and the plan Share menu has export choices.
- Calendar now uses read-only iCal with a numbered setup guide; Google sign-in and event editing are gone.
- Install plugins from one pasted Git link, using HTTPS or SSH, with clear errors when it fails.
- You can hide a failed check from Chat's checks card, and drag the sidebar's bottom buttons into your own order.
- Answer mode lets you pick "Something else", and "Your turn" badges are now warm yellow.
- Save a project's Deploy after merge command, and the sidebar now says "Ready to merge".
- Settings section tabs show arrows when some are hidden, Basics run tabs have a sliding hover highlight, and new sounds were added: brush sweep, cuckoo call and power down.
- Many small fixes: queued merge conflicts stay out of Needs you, chat scrolling stays put when switching runs or when a live turn folds, sidebar scroll jumps are gone, menus stay open during background scrolling, and the app waits longer for a slow server start.
- The installer keeps your saved theme on reinstall, uses a four-step update, and caps the Mac app cache at five builds.

## v3.157.0 (2026-11-27)

- New Integrations section in Settings for Slack, GitHub and Notion, with a switch for each. Orc now reads Slack with its own sign-in and checks it every 3 minutes.
- Costs can now be shown in pounds or dollars, and Year in review follows your choice. Factory tickets are calmer, with a kind tag, one row of facts and a cost for each subagent and worker.
- Merge queue: when a queued run will hit a conflict, you can see the steps ahead of it and press Resolve now to prepare the fix early.
- Vaults: new Self-celebrations, Next up and Meeting prep templates. Pages follow Orc's light and dark mode, and the New vault dialog lets you pick the model, effort and login.
- Plugins can be installed from a Git branch, pinned or following it. In Cmd+K you can add a plugin by pasting its Git URL.
- PR comments are planned on their own tab before fixing starts. Comments a push fixed get a 👍, and Push follows your comments and commits setting. The done bar can update the PR body, and the PR body opens as soon as it is written.
- Plans: start any one step of a split plan from its row, and the start panel stays still from Ready to Building. A plan's step runs now appear beneath it in the sidebar.
- Answer mode has a compact questions card, and a lone question can be answered right in Chat.
- The Servers page now leads with what needs your attention.
- Sidebar run statuses are clearer and the list scrolls to show the whole open run. Status grouping is gone.
- Phone improvements: the composer controls fit in three rows, and the done card, login cards and subagent counts are tidier. Installer actions stay visible, and the side panel tabs sit on one scrolling row.
- You can open every linked laptop from your phone through the one that is connected.
- Dictation shows its progress inside the composer bar and finishes before the draft is sent.
- Find tints every match in a pane and counts matches in folded diff files. Logs and plain-text run files open in a full-screen view.
- Smaller touches: Ship when done explains how a run ends, the side panel button shows lines added and removed, animations can be toggled from the command palette, and the Assets tab opens pictures full screen. Composer icon buttons have tooltips, and the model pill shows which model leads.
- Text is easier to read in many places, including QA, Settings search, sidebar badges, PR code in day mode and the cancelled and error states.
- Orc feels faster, with quicker run lists, sidebar scrolling and queued follow-ups.

## v3.104.0 (2026-11-26)

- Improved queue mode UX
- Made installing private packages easier
- Show advisors in factories
- Allow question runs to generate images as part of its answer

## v3.85.0 (2026-11-25)

- UX Improvements
- Updated Claude Code/Codex CLI compatibility.
- Improved QA browser

## v3.62.0 (2026-11-24)

- Orc is public: install it on Mac, Windows or Windows on Arm.

## v3.0.0

- Initial public release.

## Theme changes

| Old | New | What to edit |
|---|---|---|
| `.run-activity` | — | Removed the run-header activity badge; remove `.run-activity` rules from your theme. |
| `.activity-link` | — | Removed with `.run-activity`; remove `.activity-link` rules from your theme. |
| `.queue-open` | — | Removed from the run header with `.run-activity`; remove `.queue-open` rules from your theme. |
| `terminal` scene module | — | The maximised terminal now opens with the screen change every theme shares, so a theme's `terminal` module is no longer loaded. The manifest entry is still accepted; remove it and the module. |
| `stagePiece`, `stageRandom` from `/js/terminal-stage.js` | — | Removed with terminal scenes; drop the import with your `terminal` module. |
| `.stage-fx-…` | — | Removed with terminal scenes; remove `stage-fx-` rules from your theme. |
| Factory skin of three.js parts (`floor`, `hall`, `station`, `carrier`, `view`, `layout`, …) passed to `createFactory` | Flat SVG parts (`ground`, `hall`, `station`, `creature`, `ruin`, `advisor`, `crate`, `blip`, `page`, `path`) | The Factory floor is now flat SVG, tipped back a little. Each part returns SVG markup drawn about its own spot; README.md lists them. A skin of three.js parts gets the stock floor, as long as its scene module imports nothing removed below; one that imports `createLayout`, `paintedCamera`, `HALL` or `DOOR` fails to load, its other scenes with it. |
| `DOOR`, `HALL` from `/theme-kit/<api>/factory-layout.js` | `HALL_RIM`, `STATION_RIM`, `TILT` | The hall stands at the floor's origin and has no door; size a hall or station drawing with the rims. |
| `createLayout` from `/theme-kit/<api>/factory-layout.js` | `slotPosition` | Stations stand in rings round the hall and a skin no longer reshapes them; read where a station stands with `slotPosition(slot)`. |
| `paintedCamera` from `/theme-kit/<api>/factory-layout.js` | — | A painted floor is no longer drawn; draw the floor's parts as SVG instead. |
