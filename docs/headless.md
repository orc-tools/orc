# Run Orc without its window

On Linux outside WSL, run Orc in the background without opening a window.
Use a terminal or link another computer running Orc. The local page is still
at <http://127.0.0.1:4173/>. For WSL, use Orc Installer on Windows instead.

## Quick start over SSH

Copy the **Headless Linux** command from the public GitHub README and run it
as your usual user. It downloads the installer, checks the stable release
signature and installs into your home directory. To inspect the script first,
download `install.sh` from the main branch and run `bash install.sh --headless`.

Orc starts, checks your accounts and offers to [link your computer](#link-it-with-your-computer).
If you answer **y**, continue at step 2 there. Enter skips linking, as does
running without a terminal. You can always run `orc status` and `orc link` later.
If the shell cannot find Orc, run `export PATH="$HOME/.local/bin:$PATH"`.

## Set up the machine

1. Install what Orc needs: git, bash, curl, ssh-keygen, ps and, to link computers, openssl.
   The installer names anything that is missing, and downloads its own Python
   when the machine has none that is new enough.

   ```bash
   sudo apt install git curl procps openssh-client openssl   # Debian, Ubuntu
   ```

2. Skip this step after quick start. For a manual install from the private
   development checkout, first install Node.js and run `pnpm install --frozen-lockfile`
   to provide esbuild. Public releases already include the compiled UI. From
   either checkout, run:

   ```bash
   ./install.sh
   orc start
   ```

   Check `orc status` for startup at boot. Orc uses a systemd user service
   with lingering so it can start before login. If systemd refuses, follow
   the `loginctl enable-linger` instruction from `orc start` and start it
   again. Without systemd, arrange to run `orc start` at boot.
3. Run `orc status` to see your accounts and how to sign in. You only need
   one. If Orc finds no agent, run the install and sign-in commands it shows
   for **Claude** (Claude Code) or **ChatGPT** (Codex). Over SSH, open the
   sign-in address on a device with a browser, then finish in the terminal.
   For Gemini, Orc looks for Google's separately installed Antigravity CLI (`agy`).

   If the installer changed your `PATH`, reopen the shell and run `orc restart`
   so Orc can find the app. Run `orc status` again to check your sign-in and
   see whether Git needs your name or email.
4. In a project folder, run `orc projects add .`. If it has no Git history,
   Orc asks before saving the first version locally. You can also give a path:

   ```bash
   orc projects add ~/projects/another
   ```

   GitHub is optional. To clone instead, install the [GitHub CLI](https://cli.github.com/),
   sign in and choose an existing destination folder:

   ```bash
   gh auth login
   mkdir -p ~/projects
   orc projects clone owner/name --into ~/projects
   ```

## Link it with your computer

1. On the headless machine, run `orc link`. It prints its address and waits.
2. On your computer, open **Settings → Account & devices → Linked laptops**,
   turn on **Link with my other computers**, choose **Link by address** and enter
   that address.
3. The terminal prints a code. Type it on your computer.

The computer list marks this machine as **headless**. Open it to see its
runs, read plans, answer questions and ship changes. The composer's **Run on**
choice carries across projects and reloads. Orc matches checkouts by Git
remote. If the chosen computer is asleep or doesn't have a matching copy,
choose another computer or project before sending.

Your computer has to reach the machine on port 4177, over your network or a
private one such as a VPN. A linked computer can use this one's Orc fully, so
link only computers you trust. `orc unlink <computer>` ends a link.

## Work from a terminal

```bash
cd ~/projects/web
orc run "Fix the login redirect"    # writes a plan. --build starts building at once
orc runs                            # what is working, and what needs you
orc chat fix-the-login              # follow it, reply, and answer its questions
orc show fix-the-login --plan
orc build fix-the-login
orc show fix-the-login --diff
orc ship fix-the-login              # merge it, or open its pull request
```

Replace `fix-the-login` with the name from `orc runs` or a unique part of the
run ID. For existing runs on a linked computer, use `orc runs --on mini` or
`orc chat <run> --on mini`.
For a new run, `orc run` picks the computer from project and computer history.

Unlike the desktop composer, `orc run` **plans by default**. Use `--build`
for a direct build or `--review` to review a PR link. A link alone doesn't
select review in the terminal. Add `--chat` to follow the new run immediately.
For a plan with several steps, `orc build <run> --each` starts separate runs
and `orc build <run> --step 2` selects the second step. Dependent steps wait
for the earlier runs to reach Ship.

**`orc ship` acts immediately.** If a PR feedback round is ready, it handles
that round first, which can push fixes and post replies. Otherwise it requests
a merge where offered. `orc ship <run> --pr` chooses the PR path instead:
open a PR or push to the linked one. Orc also uses that path when the project
doesn't offer a merge.

| To | Run |
| --- | --- |
| Send a message without following the run | `orc send <run> "Use the old route too"` |
| Answer its questions, or give it the secret it asks for | `orc answer <run>` |
| Authorize automatic delivery of a build | `orc run --build --ship-when-done "Fix the login redirect"` or `orc build <run> --ship-when-done` |
| Change automatic delivery on an existing run | `orc ship-when-done on <run>` or `orc ship-when-done off <run>` |
| Stop what its agent is doing | `orc interrupt <run>` |
| Hold a run, then carry on | `orc pause <run>`, `orc resume <run>` |
| Cancel a run, or bring it back | `orc cancel <run>`, `orc restore <run>` |
| Tick off a step it left for you | `orc tick <run>` |
| Take a finished run out of the list | `orc settle <run>` |
| Save a key your runs need | `orc secrets set STRIPE_API_KEY` |
| Read or change the everyday settings | `orc settings`, `orc settings powerMode low` |

`orc --help` lists the rest. `--json` on the commands that list or show things
is for scripts. For what only a page can do, such as a QA walkthrough, open the
machine from a linked computer.

These commands act as you. A run's agent can list and read runs with them, and
cannot start, answer or ship one.

## Good to know

- **Stop it** with `orc stop`, which also stops it starting with the machine.
  `orc start --headed` goes back to running Orc the usual way and opens its page.
- **Updates** follow the installed source. Public Git installs check their
  release branch about once an hour. A copy unpacked without Git metadata
  needs a fresh install to update.
- **Secrets are files** that only your user can read, in `~/.orc/credentials`. A
  machine with no desktop has no keychain to unlock.
- **Remove it** with `./install.sh --uninstall`. Your runs and settings stay in
  `~/.orc`.
