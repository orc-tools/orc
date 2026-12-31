<p align="center">
  <img src="docs/readme/hero.jpg" alt="Orc: prompt in, pull request out. A run's plan, chat and pull request." width="100%">
</p>

<p align="center"><strong>Give it a prompt. Get back a tested pull request.</strong></p>

<p align="center">Orc builds and tests your change on your Mac or Windows PC using Claude Code, Codex or Gemini.<br>Review before shipping or authorize delivery up front.</p>

<p align="center"><a href="#install">Install</a> &nbsp;·&nbsp; <a href="#how-it-works">How it works</a> &nbsp;·&nbsp; <a href="#one-orc-many-outfits">Themes</a></p>

## How it works

![1. Ask: type a prompt or paste a ticket](docs/readme/step-1-ask.jpg)

![2. Plan: read a short plan, comment on it, then start the build](docs/readme/step-2-plan.jpg)

![3. Build: Orc branches a worktree, writes the code and proves it](docs/readme/step-3-build.jpg)

![4. Ship: read the PR with before-and-after shots, then one click to open, merge or push it](docs/readme/step-4-ship.jpg)

**Build** starts a clear change straight away and waits at Ship. Orc pauses for a plan when you need to choose or ask for one. **Build & ship** authorizes the displayed action in advance. Depending on the project, that can open a PR, merge locally, or merge and push.

Return to a run to read the conversation, review its checks or follow up.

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

In **Settings → Swarm**, pick models for planning, coordinating and writing
code. Expand the worker settings to assign jobs such as testing and review.
Choose the profile in the model picker. To compare independent builds instead,
choose **Select multiple** and **Run evals**. You pick the result to ship.

## Try it in the QA browser

![The QA browser: a change's test steps on the left, the running app on the right](docs/readme/qa-browser.jpg)

Open **QA** to try the steps beside the running app or review saved pictures
and checks. Mark a step pass or fail and attach a screenshot. **Test it for me**
lets Claude Code try unchecked steps, including their commands and requests.
Review the steps before starting it. Orc keeps its results separate from yours.

## Plug in more

![Three plugins: Calendar, Vaults and Pull requests](docs/readme/plugins.jpg)

<table>
  <tr><td><img src="app-plugins/pull-requests/icon.png" alt="" width="32" height="32"></td><td><b>Pull requests</b></td><td>Your PRs and the reviews waiting on you, in one list.</td></tr>
  <tr><td><img src="app-plugins/vaults/icon.png" alt="" width="32" height="32"></td><td><b>Vaults</b></td><td>One place for anything you keep together: a page you describe, a chat, a board, runs and notes.</td></tr>
  <tr><td><img src="app-plugins/calendar/icon.png" alt="" width="32" height="32"></td><td><b>Calendar</b></td><td>Your meetings from iCal addresses, beside your runs.</td></tr>
  <tr><td><img src="app-plugins/mcp-client/icon.png" alt="" width="32" height="32"></td><td><b>MCP client</b></td><td>Connect to any MCP server and try its tools.</td></tr>

</table>

There are more in Settings → Plugins. Turn each one on or off when you like.

## Install

For the desktop app you need macOS 12 or later or Windows 11 (22H2 or later)
and a few GB of free disk space. Orc Installer offers Claude Code and Codex
for supported Claude and ChatGPT plans. You can also install Google's
Antigravity CLI (`agy`) separately and sign in to use Gemini.

**macOS:** run Orc Installer. Or, with Git installed, download `install.sh` from
this repository and run `bash install.sh`. It ends with the command that opens
Orc.

**Windows:** extract the zip for your processor and open **Orc Installer.exe**.

When Orc first opens, sign in to an agent and add a project. You can choose
**Skip for now** and finish setup in **Settings → Account & devices → Agents**
and **Projects**. A separate Orc Connect account is optional.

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
**Options** in the Windows installer. Confirm each computer under **Account &
devices → Computers & phones** on the same Orc Connect account. They then link
by themselves on the same network. Without an account,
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

The app also checks the release list about once an hour. With **Automatic
updates** on, it installs an offered release when no run is working. Orc
Installer checks this option by default on a new install and keeps your
choice on upgrades. Turning it off doesn't stop the branch check above.

The release list check asks `updates.orc.tools`, which answers from this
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
