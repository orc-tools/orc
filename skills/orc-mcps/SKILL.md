---
name: orc-mcps
description: Register, inspect, preview, sync, and undo MCP servers across Antigravity/Gemini, all Claude Code accounts, and all Codex accounts via orc-mcps with explicit manual approval before applying.
---

# MCP server manager

Orc's MCP manager keeps one canonical store at `~/.orc/mcp-manager/registry.json` (`0600`) and translates each server cleanly into every detected harness and account:

- **Antigravity / Gemini**: `~/.gemini/config/mcp_config.json` (`mcpServers`)
- **Claude Code accounts**: `~/.claude.json` and every `~/.claude-*/.claude.json` login (`mcpServers`)
- **Codex accounts**: `~/.codex/config.toml` and every `~/.codex-*/config.toml` login (`[mcp_servers.<name>]`)

## Commands

```bash
orc-mcps list [--json]
orc-mcps show <name> [--json]
orc-mcps add <name> --command <cmd> [--arg <arg> ...] [--env KEY=VAL ...] [--target <id> ...] [--replace]
orc-mcps add <name> --url <url> [--transport http|sse] [--header "Name: Value" ...] [--target <id> ...] [--replace]
orc-mcps import <name> [--from <target-id>] [--replace]
orc-mcps sync [<name> | --all] [--target <id> ...] [--prefer <store|target-id>] [--apply]
orc-mcps remove <name> [--target <id> ...] [--keep-store] [--apply]
orc-mcps undo <token>
```

## Required approval workflow

Whenever the user asks to add, update, sync, or remove an MCP server:

1. **Register or inspect first (no harness writes):** Run `orc-mcps add ...` (or `orc-mcps import <name>`) to save the server in Orc's canonical store. This does not modify any harness config.
2. **Preview targets:** Run `orc-mcps sync <name>` (or `orc-mcps remove <name>`) without `--apply` to inspect the exact per-target plan (`ADD`, `UPDATE`, `CONFLICT`, `SKIP`, `NOOP`).
3. **Ask for manual approval:** Show the user the target plan — including any skipped incompatible transports (such as legacy SSE on Antigravity/Gemini or Codex) or diverged local configs — and wait for explicit confirmation before running `--apply`.
4. **Apply and report undo token:** Only after the user approves, run `orc-mcps sync <name> --apply` (with `--target` or `--prefer` if the user chose them) and report the resulting `orc-mcps undo <token>` command.

## Safety Rules

- Never pass `--apply` without the user's explicit approval of the previewed target plan.
- Never overwrite diverged local edits on a target without asking whether to pass `--prefer store` or `--prefer <target-id>`.
- Secret environment variable values and literal auth headers are masked in previews; prefer `${ENV_VAR}` references where supported.
- Every `--apply` backs up modified harness configs and Orc's registry under `~/.orc/mcp-manager/backups/<token>/` so `orc-mcps undo <token>` restores the exact previous state.
