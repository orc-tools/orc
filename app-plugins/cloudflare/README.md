# Cloudflare

Connects one Cloudflare account to Orc, shows each deploy of its sites in the
run's Chat, and can deploy a site after each merge. Bundled, and off until
turned on in Settings → Plugins.

## Start here for any Cloudflare task

Start in Settings → Plugins → Cloudflare, including when the plugin is off.
Ask Chat which account, Worker, branch and deploy owner apply. Agents start
with `orc-cloudflare sites` and `orc-cloudflare status`. Use `orc-cloudflare log`
for Workers Builds and the run's deploy log for local commands. Redact errors
before sharing. Deploy and Retry can publish. Require explicit permission and
check the current build, live version and any migration state before retrying.

If the account, trigger or site is unclear, pause before writing. Explain gaps
such as DNS, Access, Pages, secrets, new Workers, rollback or database work.
Use the project's approved procedure with the minimum permissions. Never
ask for a token in Chat or add a second deploy or migration step.

## Connecting

The settings button beside the plugin's switch opens its page, where
**Connect Cloudflare** opens Cloudflare's own page
(OAuth with PKCE, no secret). Orc renews the tokens and keeps them in Keychain
on Mac or the Windows credential store on Windows. Disconnect ends the sign-in
at Cloudflare and forgets which sites deploy. Connect and manage Cloudflare
on the computer running Orc.

Orc asks for these scopes:

| Scope | For |
| --- | --- |
| `account-settings.read` | the account's name |
| `workers-scripts.metadata_read`, `workers-ci.read` | sites, builds and build logs |
| `workers-scripts.edit`, `workers-ci.write` | deploying, and starting a build you ask for |
| `workers-routes.write`, `zone.read` | the addresses Wrangler publishes with a deploy |

## Registering Orc with Cloudflare

The sign-in needs an OAuth client in a Cloudflare account. `CLIENT_ID` in
`cloudflare_link.py` ships with Orc; while it is empty the card asks for a
client ID instead. In the Cloudflare dashboard, under Manage account → OAuth
clients, create a client with:

- response type Code
- grant types Authorization Code and Refresh Token. Refresh Token is what adds
  `offline_access`, so there is no such tick to look for. Without it Orc still
  connects, and the sign-in lasts about an hour
- token authentication None (PKCE)
- redirect URL `http://127.0.0.1:4173/api/cloudflare/callback`
- exactly the scopes above. The form shows them as ticks: Workers **Metadata
  Read** and **Edit**, Workers CI **Read** and **Edit**, Workers Routes
  **Edit**, Account Settings **Read** and Zone **Read**

A new client works only for members of the account that made it, so the browser
must be signed in to Cloudflare as one of them. Making it public lets anyone
connect, and cannot be undone.

Cloudflare's page can show an error or a 404 without telling Orc. The card says
what to check while it waits, and **Change client ID** brings the set-up steps
back. If Orc restarts part-way through a sign-in, the card says to try again.

The client only says which app is asking. Each person who connects signs in to
Cloudflare themselves and approves access to their own account, and their
tokens stay on their own computer. Nobody reaches the client owner's account.

## Which sites

A project matches a Worker by the `name` in its Wrangler configuration (at the
root or one folder down), or by the GitHub repository Cloudflare builds.

- **Cloudflare builds it from GitHub.** Orc only follows the build a push
  started. Retry deploy, or asking in Chat, starts a new build.
- **Anything else** gets a **Deploy after merge** switch, which starts off. On,
  Orc deploys from the project's checkout once a merge reaches origin: it
  installs packages when there are none or the lock file has changed, runs the
  `build` script when there is one, then `wrangler deploy` with the run's title
  as the deploy's message. Off, it deploys only when asked in Chat.

A project's own Deploy after merge command always wins. Another plugin
that tracks deploys leaves each site this one follows to it.

Pages projects, new sites, DNS and rollbacks are not covered.

## Move an existing merge command

In a local terminal outside an agent session, from the configured checkout,
run `orc-cloudflare preview --project .`. It compares the current and proposed
owners and lists the same ordered steps and remaining operator work. It
checks local files, Git and saved connection metadata without running the
procedure. Confirm the live account, project credentials and CI triggers.

Only the owner should run `orc-cloudflare adopt --project .`. Read the
comparison and type the requested phrase. Orc checks the Worker and Git
triggers again and switches only an idle, clean main checkout at origin/main.
The next merge uses the existing queue. Nothing publishes during the switch.
Use `orc-cloudflare undo --project .` to restore the old command, including
after reconnecting to the same account. Undo also checks for competing Git builds and does not
roll back an upload or database change.

The three supported procedures use the project's login environment. Orc
pins the connected account and never supplies plugin OAuth to the scripts.
Switching and releasing require a local Wrangler installation that reports
the account and required scopes through `whoami --json`. Connect uses a
cached Wrangler 4.176.0. If a reviewed release fails, check the live version
and migration state. Only then may the owner request another attempt with
`orc-cloudflare deploy --run-id ID --reconciled` from a local terminal.

- Listening applies remote D1 migrations before the client build and Worker
  publish. Its own Wrangler sign-in needs D1 permission.
- Spymaster uses the existing Unity build, asset checks, frozen install,
  typechecks, tests and logged upload on the equipped computer.
- Orc Connect uses only its guarded helper. The operator still owns schema
  changes. See the [Connect release instructions](../../docs/orc-connect.md#deploy-after-merge).

Keep Git builds and on-request projects as they are. A changed procedure,
account or trigger requires a new review. Resolve the conflict before undo
and adoption. Never use the standard Wrangler deploy to bypass a refusal.

## For agents

`orc-cloudflare sites|status|log|deploy` asks Orc's server; the skill in
`skills/orc-cloudflare` says when. Agents never see a token.
