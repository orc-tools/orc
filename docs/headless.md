# Run Orc without its window

On a Linux machine Orc can run in the background, with no window and no browser.
You work with it from a terminal, or from Orc on another computer that you link
it to. It does everything Orc does elsewhere: the page is still there at
<http://127.0.0.1:4173/>, and nobody has to open it.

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

2. Skip this step after quick start. For a manual install from a checkout, run:

   ```bash
   ./install.sh
   orc start
   ```

   Where systemd runs, Orc now starts with the machine, before anyone logs in,
   and comes back within a minute if it stops. Elsewhere it runs until the
   machine restarts, so have the machine run `orc start` when it boots.
3. Install Claude Code or Codex, run `orc restart`, then `orc status`. It says
   what is signed out and gives the command to sign in. Those commands work over
   SSH: they print an address to open on any device.
4. Add your projects:

   ```bash
   orc projects clone owner/name --into ~/projects
   orc projects add ~/projects/another
   ```

## Link it with your computer

1. On the headless machine, run `orc link`. It prints its address and waits.
2. On your computer, open **Settings → Account & devices → Linked laptops**,
   turn on **Link with my other computers**, choose **Link by address** and enter
   that address.
3. The terminal prints a code. Type it on your computer.

The computer list marks this machine as **headless**. Open it to see its
runs, read plans, answer questions and ship changes. Choose it in **Run on**
and start a run to remember it for that project while it is available.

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

Name a run by the start of its ID. To work with existing runs on a linked
computer, use `orc runs --on mini` or `orc chat <run> --on mini`.
The `orc run` command picks the computer automatically.

| To | Run |
| --- | --- |
| Send a message without following the run | `orc send <run> "Use the old route too"` |
| Answer its questions, or give it the secret it asks for | `orc answer <run>` |
| Let it merge or open its pull request by itself | `orc ship-when-done on <run>` |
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
- **It updates itself**, as Orc does everywhere, and deletes versions nothing has
  used for two days.
- **Secrets are files** that only your user can read, in `~/.orc/credentials`. A
  machine with no desktop has no keychain to unlock.
- **Remove it** with `./install.sh --uninstall`. Your runs and settings stay in
  `~/.orc`.
