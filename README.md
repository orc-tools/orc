<p align="center">
  <img src="docs/readme/hero.jpg" alt="Orc: prompt in, pull request out. A run's plan, chat and pull request." width="100%">
</p>

<p align="center"><strong>Give it a prompt. Get back a tested pull request.</strong></p>

<p align="center">Orc plans, builds and proves your change on your Mac or Windows PC, using Claude Code or Codex.<br>Nothing ships until you click.</p>

<p align="center"><a href="#install">Install</a> &nbsp;·&nbsp; <a href="#how-it-works">How it works</a> &nbsp;·&nbsp; <a href="#one-orc-many-outfits">Themes</a></p>

## How it works

![1. Ask: type a prompt or paste a ticket](docs/readme/step-1-ask.jpg)

![2. Plan: read a short plan, comment on it, then start the build](docs/readme/step-2-plan.jpg)

![3. Build: Orc branches a worktree, writes the code and proves it](docs/readme/step-3-build.jpg)

![4. Ship: read the PR with before-and-after shots, then one click to open, merge or push it](docs/readme/step-4-ship.jpg)

A clear request goes straight from Ask to Build. Orc stops with a plan when there is a choice for you to make, or when you ask for one.

Every run keeps its plan, proof and decisions as files you can read later.

## One orc, many outfits

![The same run in Swamp, Jellyfish, Orbit and Synthwave](docs/readme/themes.jpg)

<p align="center">
  <img src="app-plugins/swamp/icon.png" alt="Swamp" title="Swamp" width="54" height="54">
  <img src="app-plugins/jellyfish/icon.png" alt="Jellyfish" title="Jellyfish" width="54" height="54">
  <img src="app-plugins/synthwave/icon.png" alt="Synthwave" title="Synthwave" width="54" height="54">
  <img src="app-plugins/hotel/icon.png" alt="Hotel" title="Hotel" width="54" height="54">
  <img src="app-plugins/orbit/icon.png" alt="Orbit" title="Orbit" width="54" height="54">
  <img src="app-plugins/phosphor/icon.png" alt="Phosphor" title="Phosphor" width="54" height="54">
  <img src="app-plugins/aero/icon.png" alt="Vista Aero" title="Vista Aero" width="54" height="54">
  <img src="app-plugins/dino/icon.png" alt="Dino" title="Dino" width="54" height="54">
  <img src="app-plugins/upside-down/icon.png" alt="Upside Down" title="Upside Down" width="54" height="54">
</p>

<p align="center"><sub>Every theme has a day and a night.</sub></p>

## One run, many models

![Swarm settings with model and effort choices for each role](docs/readme/orchestrate.jpg)

With Orchestrate on, a run's lead plans the work and hands out the tasks. Run
a cable from each job to a model and set how hard it may think. A job left
unplugged is the lead's call.

## Try it in the QA browser

![The QA browser: a change's test steps on the left, the running app on the right](docs/readme/qa-browser.jpg)

The steps to test sit beside the running app. Open each page, run its commands,
mark it pass or fail, and attach a screenshot. Stuck? Ask the orc in the corner.

## Plug in more

![Three plugins: Calendar, Vaults and Pull requests](docs/readme/plugins.jpg)

<table>
  <tr><td><img src="app-plugins/pull-requests/icon.png" alt="" width="32" height="32"></td><td><b>Pull requests</b></td><td>Your PRs and the reviews waiting on you, in one list.</td></tr>
  <tr><td><img src="app-plugins/vaults/icon.png" alt="" width="32" height="32"></td><td><b>Vaults</b></td><td>Pages for goals, wins or anything else, that can rebuild themselves.</td></tr>
  <tr><td><img src="app-plugins/calendar/icon.png" alt="" width="32" height="32"></td><td><b>Calendar</b></td><td>Your meetings from iCal addresses, beside your runs.</td></tr>
  <tr><td><img src="app-plugins/mcp-client/icon.png" alt="" width="32" height="32"></td><td><b>MCP client</b></td><td>Connect to any MCP server and try its tools.</td></tr>

</table>

There are more in Settings → Plugins. Turn each one on or off when you like.

## Install

**For the desktop app you need** macOS or Windows 11 (22H2 or later), a few GB of free disk space,
and a paid Claude or ChatGPT account. Orc Installer sets up everything else.

**macOS:** run Orc Installer. Or, with Git installed, download `install.sh` from
this repository and run `bash install.sh`. It ends with the command that opens
Orc.

**Windows:** extract the zip for your processor and open **Orc Installer.exe**.

The first time Orc opens, it signs you in to your account and asks which
project to work on.

### Headless Linux

Connect over SSH as the user who will run Orc. You need Bash, curl, Git,
ssh-keygen and ps. Install OpenSSL too if you want to link computers.

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/orc-tools/orc/main/install.sh | bash -s -- --headless'
```

Orc starts in the background and shows how to sign in. Answer **y** to link
a trusted computer now, or run `orc link` later. [Set up an agent, add a
project and connect over a private network](docs/headless.md).

<details>
<summary><b>Full Windows setup and linked computers</b></summary>

**Windows:** extract the zip for your processor and open **Orc Installer.exe**.
Say which AI account you have and choose **Install Orc**. It sets up Ubuntu first
if you need it: create your Ubuntu user when it asks, and reopen the installer
after any restart. From then on, open **Orc** from Start. Closing the window
leaves Orc in the system tray.

To run prompts on another computer, choose **Set up linked computers** under
**Options** in the Windows installer. Computers signed in to the same Orc
Connect account then link by themselves on the same network. Without an account,
turn on **Link with my other computers** in Settings on each one and pair them.
Pick the computer from the machine switcher. Each one keeps its own files,
sign-ins and agents.

</details>

<details>
<summary><b>Updates</b></summary>

Orc checks this repository for a new release about once an hour while it is
running, and on each `orc-ui open`, and installs what it finds. Installs follow
the `stable` branch. To get every release instead, set `ORC_CHANNEL=main`
before you first install from a terminal. A `git clone` of this repository
works too: run `bash install.sh` inside it, and it follows the branch you
cloned.

The hourly check asks `updates.orc.tools`, which answers from this
repository's release listing and counts roughly how many installs check each
day. It sends nothing else: no ID, only the Orc version in the request's user
agent. If it can't be reached, Orc asks GitHub directly.

A copy unpacked from an archive can't update itself. Install it again with
the latest Orc Installer to turn updates on.

</details>

<details>
<summary><b>Uninstall</b></summary>

Run `~/.orc/src/install.sh --uninstall`. It removes Orc and leaves your runs
and settings in `~/.orc`. Delete that folder too if you want them gone.

</details>

## Licence

Orc is released under the MIT licence; see `LICENSE`. The open-source
packages it bundles keep their own licences, listed in
`THIRD_PARTY_NOTICES.md`.
