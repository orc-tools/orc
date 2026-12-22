# Amp

Amp lives in the bundled **Amp** application plugin (`app-plugins/amp`), so
everything here needs the Amp plugin enabled in Settings → Plugins. Existing
installs keep their selection.
With the plugin off, Orc offers Amp in no picker, setting or toggle, refuses
an Amp launch, assistant or orchestration with a message that says to enable
the plugin, and the assistant defaults to Claude. Chat still shows an
existing Amp run from its gathered `.headless/amp-transcript.jsonl`. The
plugin also adds an **Amp** card to Settings → Account that shows who the
Amp CLI is signed in as (`amp account list --json`) and runs `amp login` in a
Terminal window or `amp logout`, from Orc on the host only.

**What is left.** While Amp is signed in, or `AMP_API_KEY` is set, the plugin
adds an Amp row to the usage list at the foot of the sidebar and to **Other
allowances** in Settings → Account. It reads `amp usage` at most once a minute:

- A tier or subscription shows two batteries: **Agent**, then **Orbs**.
- Amp Free shows one, for the day.
- Prepaid credits with neither show as an amount, such as "$25.64 left".
- A failed check keeps the last figures, marked Stale. An enterprise-paid
  workspace has no allowance to show.

`amp usage` prints sentences and no JSON, so `amp_usage.py` matches them line by
line and ignores any it does not know. The formats it knows come from published
examples. The figures are Amp's own allowance: a turn in Claude Code mode spends
your linked Claude subscription instead. Settings → Account → Sidebar usage →
**Show Amp** hides the sidebar row.

The composer's **Run with Amp** cloud toggle chooses execution independently
of the model picker. Off uses Claude Code or Codex; on keeps the selected model
and runs it through Amp. Saved Amp choices, tickets and presets
restore the same model with the cloud toggle on. Cloud setups are labelled **Amp** in eval candidates. A project Amp cannot reach blocks
launch with a reason instead of silently switching execution.

Amp runs each turn as
`amp -x --stream-json -m <mode> --dangerously-allow-all
--no-archive-after-execute --no-ide --no-notifications`. Later turns use
`amp threads continue <T-id>` with the same flags, apart from `--effort`.

**Opus 5.6, Sonnet 5.6 and Opus 5.5** run in `claude-code` mode, on the Claude
subscription linked to Amp, each pinned with `--features model:<model>`. The
newest CLI's own model table lacks the first two, so Orc names them
`anthropic/claude-opus-5-6` and `anthropic/claude-sonnet-5-6` and starts them in
that mode. Opus 5.5 is `claude-code` itself, and the default. Every other model
is a mode Amp names, as `provider/model`. Amp runs it on the subscription or key
you linked for that provider, else on its own billing:

- Claude: `anthropic/claude-sonnet-5-5`, `anthropic/claude-fable-5-2`,
  `anthropic/claude-haiku-5-5`.
- GPT: `openai/gpt-6.2-sol`, `openai/gpt-6.3-astra`, `openai/gpt-6.2-astra`,
  `openai/gpt-6.1-sol`, `openai/gpt-6-astra`, `openai/gpt-6-luna`,
  `openai/gpt-6.1-terra`.

The manifest (`orc-plugin.json`) holds that list, and the launch modes are read
from it.

**Effort** is Low to Max in every mode, and is fixed when the run starts. A
`provider/model` mode passes it as `--effort <level>` on the first turn only,
since Amp sets it only on a new thread. Claude Code mode refuses `--effort`, so
it goes in the thread feature `effort:<level>`. Both record the requested
setting, not proof of how much the model thinks. Codex's Ultra becomes Max on
Amp, both from the composer and when a launch is routed there.

**Signed out.** `amp -x` then prints a sign-in link and waits for a browser
nobody sees, so Orc checks `amp account list --json` before each turn and, with
no saved account and no `AMP_API_KEY`, refuses it with the message to sign in
under Settings → Account. If the account list cannot be read, the turn starts
and Amp reports its own trouble.

Rechecked on 2026-12-21 with Amp CLI `0.0.1797883240-geaeb9e`
(`@ampcode/cli`), signed out in an empty `HOME`, so no thread was started and no
model was called: `--help` lists `--mode`, `--effort`, `--features` and the
flags above, `--effort` with `-m claude-code` fails with "The --effort flag
requires a model", and its model table gives low to max for every model above.
Being in that table does not prove an account can use a model. On 2026-12-22,
one real turn each on Opus 5.6 and Sonnet 5.6 in Claude Code mode answered from
the linked subscription on CLI `0.0.1794254441-g4541a6`, and each thread's
export named its model.

Runs started in Amp's retired `medium` and `high` modes keep them on later
turns, but new launches cannot pick them. **Fast** works in
every Amp mode and joins the `--features` value
(`fast,model:claude-opus-5-5,effort:high`).
Local review does not support Amp yet; session rescue supports Amp as both
source and replacement harness.

**Orchestrate** works on Amp. Every turn of an orchestrated Amp run passes
`--mcp-config` with the run's `orc-orchestrator` server, and its workers run on
Amp too, in the Amp mode the coordinator picks (Claude Code mode, on Claude
Opus 5.5, by default).

Amp runs only in the projects picked in Amp's plugin settings (**Settings →
Plugins → Amp settings**, `/#settings/plugin/amp`): **All**, **Projects**
(searchable per-project list), **GitHub orgs** (repositories whose GitHub
`origin` owner matches a picked org or user), or **None**. The choice is saved
as `ampProjects` in `~/.orc/config.json`: `"all"`, a list of project paths,
`{"orgs": ["ecorp"]}`, or omitted for none. For a project outside that scope,
the composer has no Run with Amp toggle and no Amp evals
candidates. A saved Amp choice or an Amp ticket launches the same model on this
machine there, and the saved agent stays as it was. Amp runs build locally on
this Mac by default.

Set `ampGithubOwners` in `~/.orc/config.json`, for example `["example"]`, to
the GitHub accounts or organizations that have the Amp GitHub app installed.
For a picked project outside them, including one with no GitHub `origin`,
the composer greys out Run with Amp with the reason and blocks Start until it
is turned off. Leave it unset to skip this check.

Amp runs its own tools, so Orc's Claude hooks never fire in it. Each turn's
prompt starts with an `<orc-context>` block carrying what those hooks would
add: run adoption on the first turn, or the worker binding for a delegated
worker, the delegation policy or the run's Orchestrate instructions, High
power and the agent-browser note. Chat hides that block. Amp keeps its
threads on ampcode.com, so Orc gathers every turn's stream into
`.headless/amp-transcript.jsonl`, which outlives turn pruning and is what Chat
reads. Tests point `ORC_HEADLESS_AMP_BIN` at a fake.
