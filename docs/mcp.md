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

## Private network access

Enable **Settings → Plugins → MCP server** on the host. Use **LAN only** to
listen on the machine's private IPv4 LAN address at `http://<lan-ip>:4174/mcp`.
This allows loopback and the local subnet, with a /24 fallback.

For remote access, enable **Allow remote access to this machine** and **Private MCP**
under **Account & devices**. Use the Connect address shown in the MCP plugin,
`https://mcp-<id>.orc.tools/mcp`. This route has its own MCP authentication.
A phone approval gives no MCP permissions. Choose one listener on port 4174.
[Orc Connect](orc-connect.md) explains upgrades and revocation.

Both options require OAuth consent or a revocable token.

- **Owner consent:** Press **⌘K** (**Ctrl+K**) and choose **Show owner code**,
  click **Show owner code** in plugin settings, or run
  `orc-mcp auth code --state-dir <dir>` to mint a one-time code good for five
  minutes, and approve only the scopes the client needs (`orc:read`,
  `orc:write`, `orc:deliver`, `orc:admin`).
- **Static tokens:** For bots that cannot complete OAuth, create a token on the
  host:

  ```bash
  orc-mcp token create --name my-bot --scopes orc:read,orc:write --state-dir ~/.orc/mcp/lan
  ```

  Orc stores only a hash and writes the token once to `~/.orc/mcp/lan/tokens/my-bot.token`
  (or `~/.orc/mcp/connect/<host>/tokens/` for Connect). Use
  `orc-mcp token list` and `orc-mcp token revoke my-bot` with the same
  `--state-dir` to inspect or revoke tokens, or `orc-mcp auth revoke` to revoke
  all OAuth grants and static tokens.

For custom deployments behind your own reverse proxy or manual TLS listener,
`orc-mcp http` accepts `--lan`, `--host`, `--port`, `--public-url`,
`--ssl-certfile`, and `--ssl-keyfile`. Non-loopback manual binds without `--lan`
require TLS (`--ssl-certfile`, `--ssl-keyfile`) and an `https://` `--public-url`.

## Operations and authority

Clients discover live tools from `docs/mcp-operations.json`, covering runs,
plans, gates, tasks, tickets, projects, pull requests, servers, skills, usage,
Queue mode and run scheduling, everyday settings, themes, models, search,
Orchestrate rules, instructions, bundled plugins, storage, and merge queue while
enforcing Orc's run-state and delivery guards. Tool
discovery filters to the caller's granted scopes and every call verifies scope
requirements and host/origin boundaries before executing.
