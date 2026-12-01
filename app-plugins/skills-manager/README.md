# Skills (`skills-manager`)

One-stop skill management for Orc across every agent harness and account on your Mac.

Skills is part of Orc: the package is `required`, so it is always on, it has no row under Settings → Plugins, and it cannot be switched off. Its screen is the **Skills** tab of Settings, between Appearance and Account & devices. The package stays a package so its backend, `orc-skills` command and agent skill keep their own folder.

## What It Manages

Skills manager keeps a canonical copy of each managed skill at `~/.orc/skills-manager/store/<slug>` and maintains atomic symlinks across your active agent directories:

- **Carbon (Gemini / Antigravity)** — `~/.gemini/config/skills`
- **Codex** — `~/.codex/skills`
- **Shared `.agents`** — `~/.agents/skills`
- **Every Claude Code login** — `~/.claude/skills` plus any `~/.claude-*/skills` accounts configured in Orc
- **Project repositories** — `<repo>/.agents/skills` and `<repo>/.claude/skills` when attached to specific Orc projects

Skills contributed by Orc's own application plugins (`ownedLinks` in `~/.orc/app-plugins.json`) are shown read-only with their owning plugin badge so they are never clobbered.

## The screen

`#settings/skills` (old `#skills` links land there) opens on one line: how many skills, linked into how many harnesses and projects, with **Add a skill** beside it. Below it you pick the **harnesses you care about** (`settings.defaultTargets`) as chips; the rest sit dashed under **Hidden**. A hidden harness is never linked into, never removed from and never flagged. Until you choose, Skills cares about the harnesses that already hold one of your skills (all of them on a Mac with none yet).

When anything needs tidying, a box says how many skills and what **Sync all** does about them: it links what is missing, removes duplicate links, keeps the newest of any copies that differ and applies upstream updates. It offers one **Undo** that puts back every link, copy and registry entry it touched. Nothing is ever deleted: replaced copies go to `~/.orc/skills-manager/.trash/`, along with each fix's undo record.

The list has a **Needs tidying** section and an **All good** section, filtered by All, Global or Project and a search. Each row says its state in words ("Missing in .agents", "Two different copies", "Twice in Codex", "Update ready", "In all 4"), and a skill that needs tidying carries its own fix (Link, Update, Remove duplicate or Keep newest, with the same Undo) and **Ignore**, which keeps that skill off your plate until its problem changes; the foot of the list counts ignored skills and shows them. Codex reads `~/.agents/skills` as well as its own folder, so when `.agents` holds the link Codex needs none of its own, and a second link in `~/.codex/skills` is a duplicate. A chip beside each name says where the skill lives; its menu moves a global skill into one project (its global links go), adds a project while keeping it global, or moves it back. The whole row opens the skill. The defaults (new Claude logins, update checks and Check now) open from **Defaults** at the foot of the list.

A skill's own page holds the per-harness detail: its crest, its `SKILL.md` with the front matter as a table, where it is linked in each harness and project, its upstream source, and Remove, which removes at once and offers Undo. When copies have diverged, the page shows them side by side, global copies and a project's own copy alike, says where each lives, when it was edited and which is newest, and marks the lines only one of them has. **Keep only this** keeps that copy where it is and removes the skill from the other places: on a project's card it removes the global copy, on the global card it removes the project's. **Use this in both** puts that copy in every place. A project's folder stays a real folder in its working tree; Orc never commits or pushes it. Either press backs up what it removes or replaces and offers one Undo.

## Features

- **Paste Anywhere to Install**: Paste a GitHub repo/tree/blob URL, `skills.sh` URL, `npx skills add ...` snippet, `owner/repo` shorthand, raw `SKILL.md` link, or local folder path anywhere on the Skills tab (or into the top quick-add bar). Multi-skill repositories open a skill picker so you can install one or all of them.
- **Harnesses You Care About**: Pick the harnesses global skills link into; the rest are left exactly as they are. Per skill you can still customize harnesses, pause it, attach it to projects, and edit `SKILL.md` inline.
- **Sync All with One Undo**: One press links what is missing, removes duplicates, keeps the newest of differing copies (the store, a harness or a project copy, whichever is newest) and applies updates. Undo restores every path and registry entry it changed; the record lives in the trash folder.
- **Per-Row Fixes and Ignore**: Link, Update, Remove duplicate or Keep newest one skill at a time, each undoable. Ignore quiets a skill until its problem changes.
- **Codex Duplicates via `.agents`**: Codex reads `~/.agents/skills`, so its own link is not needed when `.agents` has one; extra copies in `~/.codex/skills` count as duplicates.
- **Daily Auto-Checks & One-Click Updates**: Checks upstream Git repositories and raw URLs on a configurable schedule (`daily` by default, `6h`, `weekly`, or `manual`). A skill with local edits is skipped by Sync all and updated only from its own row.

## CLI

Orc links `orc-skills` into `~/.local/bin/orc-skills`:

```bash
orc-skills list
orc-skills add owner/repo
orc-skills sync --all
orc-skills tidy            # what Sync all would fix, per skill
orc-skills tidy --apply    # run it; prints an undo token
orc-skills keep zh-qa rails   # keep the rails project's copy, remove the global one
orc-skills keep zh-qa global --everywhere
orc-skills undo <token>
orc-skills check-updates
orc-skills update --all
```
