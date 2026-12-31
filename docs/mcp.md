# MCP setup and use

`orc-mcp` connects MCP clients and network bots to the running Orc app's shared
operation catalog. It uses the official Python SDK, pinned to `mcp==2.3.0`, for
MCP 2026-07-28 with 2025-11-25 compatibility, and exposes Orc operations as MCP
tools.

`orc-mcp` belongs to the bundled **MCP server** plugin in `app-plugins/mcp`. It
is opt-in: turn it on in **Settings → Plugins** or with `orc-app-plugin add mcp`.
While the plugin is off, `orc-mcp` is unlinked and Orc answers `/api/mcp/operations`
with `404`. Turning the plugin off preserves existing OAuth grants, static
tokens, and client registrations so turning it back on resumes them.

In **Settings → Plugins → MCP server**, choose **Grok Bot** for a chat example
or **Claude Code** or **Codex** for a terminal example. In a new local session,
type `/mcp` and look for `orc`. If it's missing, **Orc isn’t listed?** has the
setup command for that client. Once connected, try **First question**:
“Which Orc runs are waiting for my approval?”

## Set up stdio

1. Turn on **MCP server** in **Settings → Plugins** (or run `orc-app-plugin add mcp`)
   and ensure the Orc app is running on loopback port `4173` (or `--orc-port`).
2. Enabling **MCP server** installs its isolated Python dependencies into
   `~/.orc/mcp/venv` and registers `orc-mcp` with any detected Claude Code and
   Codex CLIs once. Existing registrations are kept unless they point at a
   missing binary.
3. To install dependencies or register clients manually, run:

   ```bash
   orc-mcp setup --clients auto
   ```

   Pass `--clients codex`, `--clients claude`, `--clients both`, or
   `--clients none` to pick explicitly. Registrations point at
   `~/.local/bin/orc-mcp` so Orc updates do not break saved client configs.

For other local MCP clients, configure stdio:

```json
{
  "mcpServers": {
    "orc": {
      "command": "orc-mcp",
      "args": []
    }
  }
}
```

`orc-mcp` defaults to stdio and reserves stdout for MCP messages. Local process
ownership grants stdio authority; by default all four scopes are enabled. To
restrict scopes for stdio:

```json
{
  "mcpServers": {
    "orc": {
      "command": "orc-mcp",
      "args": ["--scope", "orc:read", "--orc-port", "4173"]
    }
  }
}
```

## Network access

With the plugin on and the computer connected through **Orc Connect**, the
default Connect address is `https://mcp-<id>.orc.tools/mcp`. The
address answers from the internet, but a client gets no access until you approve
it on this computer. To keep the server off Connect, turn off **Orc Connect**
under **MCP server → Network**, or **Private MCP** under **Account & devices**.
They are the same setting, and an off survives signing out.

**Local network**, in the same place, starts off. It also listens on the
machine's private IPv4 LAN address at `http://<lan-ip>:4174/mcp`, for clients
that can't use Orc Connect. Use it only on a network you trust: HTTP carries
tokens and operation data unencrypted. Both can run at once, and each keeps its
own approvals and tokens.

## Connect a bot with Orc Connect

1. On the host, sign in to **Orc Connect** under **Settings → Account & devices**.
   Choose **Connect this computer** if it isn't already online.
2. Choose **Copy connection prompt** under **MCP server → Grok Bot** or
   **Computers & phones → MCP clients**. Orc turns on the MCP server plugin
   and Connect access if either is off.
3. Paste the prompt into your bot, such as Grok Bot. Open its sign-in link within
   five minutes. Keep the browser page open and compare its number with the one
   where you copied the prompt. Check the return address, as the client supplies
   its own name.
4. Select only the requested permissions you need and choose **Approve**.
   Read access includes conversations. To start runs, also allow write access.
   Choose **Deny** for any unexpected request. **Revoke** ends that client's grants
   on this computer, including refresh tokens.

For manual setup, use the address shown under **MCP server → Network**. This
route has its own MCP authentication. A phone approval gives no MCP permissions.
To remove a bot's access, use **Revoke** under **Computers & phones → MCP
clients** on the host. Disconnecting a phone doesn't revoke a bot.

LAN and Connect require OAuth consent or a revocable token. Outside the five-minute pairing window, OAuth uses an owner code.

- **Owner consent:** Press **⌘K** (**Ctrl+K**) and choose **Show owner code**,
  click **Show owner code** beside the client's address in plugin settings, or run
  `orc-mcp auth code --state-dir <dir>` to mint a one-time code good for five
  minutes, and approve only the scopes the client needs (`orc:read`,
  `orc:write`, `orc:deliver`, `orc:admin`).
- **Static tokens:** For bots that cannot complete OAuth, create a token on the
  host:

  ```bash
  orc-mcp token create --name my-bot --scopes orc:read,orc:write --state-dir ~/.orc/mcp/lan
  ```

  The database stores a hash. Orc writes the bearer token to
  `~/.orc/mcp/tokens/my-bot.token` with read and write access for your user
  only (mode `0600`). Tokens expire after 90 days by default. Set a shorter
  lifetime with `--expires 12h` or `--expires 7d` when creating one.
  Use `orc-mcp token list` or `orc-mcp token revoke my-bot` with the same
  `--state-dir`. Revoking the token also removes its file.

The example targets LAN. Connect has a separate directory,
`~/.orc/mcp/connect/mcp-<id>.orc.tools`. Without `--state-dir`, token commands
prefer an enabled LAN listener, then a registered Connect host, then
`~/.orc/mcp`. Specify the directory when both are running. `orc-mcp auth
revoke --state-dir <dir>` revokes all grants and tokens for that endpoint.

For custom deployments behind your own reverse proxy or manual TLS listener,
`orc-mcp http` accepts `--lan`, `--host`, `--port`, `--public-url`,
`--ssl-certfile`, and `--ssl-keyfile`. Non-loopback manual binds without `--lan`
require TLS (`--ssl-certfile`, `--ssl-keyfile`) and an `https://` `--public-url`.

## Choose a linked computer

Connect to one computer at its usual LAN or Orc Connect address. Keep it
awake while using the connection. Enable the MCP server plugin on each
computer you want to reach. Only the computer you connect to needs a network
MCP listener.

1. Call `computers.list` with `{}` and `orc:read` access. It returns the
   connected computer (`self`) and its direct links with an ID, name and
   `available` flag based on the latest link heartbeat.
2. Pass the chosen ID to any other tool, for example
   `runs.list({"computerId":"0123456789abcdef"})`. Use the same ID for
   follow-up calls such as `runs.get`. Omitting it always selects `self`.

If a plugin is disabled here, its tools require the ID of a linked computer
that has it enabled. For a run still starting, pass its `launchId` and the
same `computerId` to `launches.get` to check progress.

The connection's existing permissions apply on each linked computer. Orc
checks the operation on both ends and sends it over the authenticated link.
The receiving computer uses its own projects, sessions and runs. It cannot
forward the call to another computer.

A sleeping computer, an older Orc without this feature or a disabled plugin
makes that destination unavailable. Orc never queues the call or tries it
on another computer. If a connection drops during a write, check the
destination before repeating it.

## Operations and authority

Use the client's MCP tool list to see what it can call. `orc-mcp` reads the
running app's catalog at `/api/mcp/operations` over its local bridge.
[`mcp-operations.json`](mcp-operations.json) is a reference snapshot. Editing
it doesn't add a tool or grant access.

Tool discovery filters by granted scopes. Orc checks permissions again when
the client calls a tool, including permissions required by particular arguments.
For example, starting a build requires `orc:write`; requesting automatic
delivery with `launchAction: "ship"` also requires `orc:deliver`. The same
run-state and delivery checks apply as in the app.
