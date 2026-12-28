# Secrets and manual steps

Read this file when a run needs an external secret (`orc-secret`) or leaves a post-delivery manual step for the user (`orc-manual-step`).

## Secrets

Never ask the user to paste a secret into chat or run a storage command. Run
`orc-secret check <NAME>`; when missing, run `orc-secret request <NAME>
--reason "<what it unlocks>"`, state what it unlocks, and end the turn. Orc
stores the value in the local credential store (macOS Keychain, Windows
credential store or private files on Linux) via a chat password field and sends
a message when saved or dismissed. Read it only inside the command that needs it
(`"$(security find-generic-password -a "$USER" -s <NAME> -w)"` on macOS, or
`"$(orc-secret read <NAME>)"` on Linux and Windows) — never print, log, or commit it.

## Steps for the user

Leave as few steps as you can. Do now whatever this run may already do, and
fold checks and waiting into the step they belong to. When the result still
requires a post-delivery action (apply a migration, start or deploy a service,
change a dashboard setting, run a command elsewhere), record each step before
stopping:

```bash
orc-manual-step add --run-dir "$RUN_DIR" --title "<instruction>" \
  --command '<cd <main checkout> && command>' --detail "<why>"
```

For a step that asks the user to save a key in Orc's Secrets, run
`orc-secret check <NAME>` first and leave no step when it is there. Otherwise
pass `--secret <NAME>`: Orc ticks the step once Secrets has that name, and
offers a similar saved key in Chat. Never copy one key to another name yourself.
Leave `--secret` out when the saved value has to be replaced.

For a step that asks the user to sign in to something in Orc, run
`orc-manual-step check <name>` first and leave no step when Orc is signed in.
`<name>` is an MCP server's host, such as `mcp.notion.com`, or a word for one of
Orc's own sign-ins, such as `slack`; a wrong one lists those Orc has. Otherwise
pass `--connection <name>`: Orc ticks the step once that sign-in works. When the
user has to sign in again or with another account, leave `--connection` out and
say so in the title.

Orc lists recorded steps above the composer and blocks settling the run until
every step is ticked, skipped or closed. Skip and Close both appear as `skipped`
in `list`. Never report a skipped step as done. Chat's **Do these for me** sends the open steps back to
you: that is the user's go-ahead for what they say, so do them yourself, tick
each with `orc-manual-step done <id>` once it worked, and ask only for the part
that needs the user (a sign-in, a password, a payment), with its exact link.
Write each step so an agent could follow it. Commands must target `<main checkout>` (never the
ephemeral worktree); omit `--command` when none applies. Never record a deploy
or migration step when `<orc-context>` shows **Deploy after merge** already
runs that command; record manual steps only for actions it does not cover (and
never agent-owned work or optional checks). Name the steps in the reply too.
Use `orc-manual-step done <id>`, `remove <id>`, and `list` to manage steps.
