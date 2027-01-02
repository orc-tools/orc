# Amp

Orc shows Amp when the Amp CLI on the host has a signed-in account or an
`AMP_API_KEY`. Run `amp login` in a terminal to connect for the first time.
Open **Settings → Account → Amp** on the host to add or switch accounts,
sign out and control thread visibility. Signing out of the
last account hides Amp unless the host still has an API key.

A run happens on a computer or on Amp, never half on each. Amp does the
building and the checks. Orc then writes the pull request here.

## Send a whole run to Amp

Choose **Run on → Amp**, check the model and effort, then **Send to Amp**.
Codex models also have the **Fast** toggle, which starts the thread with
`--fast`. Amp bills it at a higher rate. Turning off **Offer Fast mode** in
Settings → Account & devices → Codex hides it here too. **Use Fast mode by
default** starts each Codex thread on Amp with Fast selected. You can turn
it off for one thread before sending.
Orc checks that Amp matches the configured Git origin, then starts
one detached thread with `amp -ox`, the prompt and the files you attached.
Choose **No project** for a standalone task when there’s no GitHub owner
restriction. Amp keeps working if Orc closes.
Your local edits stay here.

Orc adds a short note to the prompt, which the thread's screen hides. It asks
Amp to commit on its own branch, run the checks, push nothing and end with a
report: the branch, its last commit and each check that passed.

If a send is unconfirmed, check your Amp threads before sending again. Orc
keeps the draft and never retries automatically.

Amp stays chosen, with its model and effort, across sends and reloads until you
choose a computer in **Run on**.

## Work sent from Chat

A confirmed project task sent with `orc-start-run --agent amp` belongs to the
chat that sent it. The opened-runs card and `orc-start-run --list` show it
even before a run exists. With the host server running, Orc checks a single
task about every three minutes. It rotates through up to four tasks at a
time, sharing list pages and spacing checks according to how many reads
they used. Of 48 automatic reads per account per rolling hour, Orc budgets
40 for checks and keeps eight for bringing finished work back. **Refresh
delayed** means Orc will retry automatically. Sign in with the sending account and keep
**Show your Amp threads** on. Only an exact launch receipt replay can link
an older task to a chat.

If Amp opened its own PR, Orc checks GitHub for the project's original
repository and target branch. A commit on the PR must match the commit Orc
copied from the thread or carry that exact thread's `Amp-Thread-ID` trailer.
A link in a reply can help find the PR. A mention in the PR description
cannot confirm it. **Merged**, **Closed without merging** and **Archived
in Amp** move to the finished list. The opening chat gets one notice.
If GitHub finds no match at archive time, Orc checks again after delays of
five minutes, one hour and one day. A later **Merged** result updates the
card without another Amp read or chat notification.

If a task leaves the active list, Orc checks the sending account's list
including archives within the same read limit. **Not listed in Amp** means
Orc could not confirm an archive. **Open in Amp** opens the thread on
ampcode.com in a new tab. These checks never change a thread or a PR.

Orc reports questions, failures and missing reports to Chat. Approvals stay
in Amp. A passing report starts Write PR automatically and updates the same
run on later fixes. Orc checks for a matching GitHub PR first. The run tests
the combined result locally and stops at Ship. Ask the chat to merge the
batch in order if that's what you want. It waits for each landing and checks
the next change against the new target. A changed target needs fresh proof.
The opening chat can use the thread ID or link for `orc-run show`, `merge`,
`retry-merge` and `resolve-merge`. Normal project delivery rules apply.

Fix integration problems in the run. Ask explicitly to send a failure back
to the same Amp thread. If delivery is unknown, check the thread before
taking further action. Never repeat the send on a timeout.

## When Amp finishes

On an orb thread started outside Orc, **Ship with Amp** drafts a message asking
the agent to use its [ship prompt](https://ampcode.com/docs/orbs/shipping).
Review or edit it, then press **Send**. This may push directly to the base branch.
Check Amp’s reply for the result. For the exact Changes menu, use **Open in Amp**.

On a project thread sent from the composer, use **Write PR** below. If Amp finished
without a report, **Request report** drafts a follow-up asking for the commits
and checks Orc needs. Suggested replies on finished work also open as drafts.

In **Amp runs**, swipe left on a finished remote thread or choose **Archive**
in its chat. Confirm to hide the thread in Amp and Orc. You can restore it in Amp.

## Bring it back as a pull request

A thread Orc sent says **Running**, then **Ready**, in the run list. Open it and
press **Write PR**. Orc then:

1. Copies Amp's commits here with `amp sync --apply <thread> --checkout`, inside
   a throwaway clone, and checks them against the report.
2. Keeps them under `refs/orc/amp/<thread>` and starts a run in a plain worktree
   of its own at that commit, with no server or setup, whatever the project's
   worktree setting. Your checkout and branches do not move.
3. Has your default agent write the PR body, then stops at Ship, which shows
   the checks Amp reports. Nothing is pushed until you press Ship.

For composer launches, ask for fixes in the thread. When Amp finishes them the button
says **Update PR**, and adds the new commits to the same run. Merge conflicts
are fixed here, as for any run.

Write PR says what is missing when Amp left a failing check, no commits,
uncommitted files or no report. Threads started outside Orc have no Write PR.
A merged run takes no more commits: send Amp a new run.

**What is left.** While Amp is signed in, or `AMP_API_KEY` is set, Orc
adds an Amp row to the usage list at the foot of the sidebar and to **Other
allowances** in Settings → Account. Automatic checks run at most once every five
minutes. If Amp reports its hourly limit, Orc pauses checks for that account
for an hour, including manual refreshes.

- A tier or subscription shows two batteries: **Agent**, then **Orbs**.
- Amp Free shows one, for the day.
- Prepaid credits with neither show as an amount, such as "$25.64 left".
- A failed check keeps the last figures, marked Stale with their age. An enterprise-paid
  workspace has no allowance to show.

`amp usage` prints sentences and no JSON, so `amp_usage.py` matches them line by
line and ignores any it does not know. The formats it knows come from published
examples. The figures are Amp's own allowance: a thread in Claude Code mode
spends your linked Claude subscription instead. Settings → Account → Sidebar usage →
**Show Amp** hides the sidebar row.

**Amp runs** shows unanswered questions and approvals, including rooms
you started in Amp. **Next question** moves to another room you can answer here and keeps
your draft and reading position. On a phone, tap the count to switch rooms.
**New since your last visit** marks the first new reply on this device.
Opening a room leaves it on the list until Amp confirms the answer.

**Pop-ups.** When you are elsewhere in Orc, a pop-up says that an Amp room is
ready, has a question, needs approval, failed or replied. For finished work, choose
**Open thread** to review it and write or update the PR. Each stays until you close it or open the room, except a
plain reply, which goes after ten seconds. The bell lists them all. Orc looks at
least every minute while its window shows, and every 22 seconds while a room is
at work. A hidden window catches up when you come back to it. What was already
finished the first time stays quiet, and so does anything older than a day.
Turn them off with **Amp is ready or needs you** in Settings → Sounds → Alerts.

**All rooms.** Choose **Amp runs** from the computer menu above the
sidebar, even with no linked computers. Orc checks the signed-in account’s
unarchived threads with `amp threads list --json` and looks for live work with
`amp top --stream-jsonl`. Idle, replied, stopped and failed threads stay
in **Amp runs** for seven days after their last update. Older ones move to
**Settled**. They stay searchable and return to the list when work resumes. Use **Show
more** or search to fetch older pages. Orc runs that use Amp keep their own rows
in the computer lists. Choose a computer to return to its list.

Orc reads up to eight conversations per refreshed page with `amp threads
export`, rotating through rooms and rechecking pending questions. A long list
can take several refreshes. A warning appears if a question cannot be refreshed.
**Running** changes to **Merging** or **Deploying** when Amp reports
that step. Questions marked **Needs you** and work **Ready** for a PR stay in
the list. Choose a suggested answer to a pending question to send it immediately, or type your own
answer and press **Send reply**. Clear any draft before choosing a suggestion.
Use **Open in Amp** for protected approvals.

Remote threads accept replies through
`amp threads continue <id> -ox` on CLIs that support remote continuation.
This sends a message to the original executor and can start work there.
Local threads stay read-only.
If the acknowledgement is lost, check the refreshed conversation before
retrying. Orc never retries a message on its own. A card names
the thread's project, else its folder, or **Amp orb** when it ran in Amp's
cloud. Orc refreshes the list about once a minute, more often while you view it.
**Show your Amp threads** in **Settings → Account → Amp** turns all of it off, saved
as `"ampThreads": false` in `~/.orc/config.json`. It is on otherwise. When Amp
gives no list, the reason shows under that switch.

**Pictures and clips.** In an Amp conversation, use the arrows or swipe to
move through a carousel. Open a picture to zoom or compare it with others in
the same gallery. Videos and audio have their own playback controls. Select a
file name to fold its code and notes.

Orc reads only Amp attachments from visible messages with `amp files get`.
It checks the account and thread before serving media to a signed-in device.
Pictures use temporary files. Orc keeps the last clip for up to 90 seconds
for seeking. Chat's size limits apply (10 MB per image, 50 MB per audio clip
and 200 MB per video). If a preview is unavailable, use **Open in Amp**.

**Finding Orc threads in Amp.** Every thread Orc starts gets the label `orc` and
a title like **Orc · Harbour lights**. Search Amp for `label:orc` to see them
together.

## Models and effort

**Opus 5.6, Sonnet 5.6 and Opus 5.5** run in `claude-code` mode, on the Claude
subscription linked to Amp, each pinned with `--features model:<model>`. The
newest CLI's own model table lacks the first two, so Orc names them
`anthropic/claude-opus-5-6` and `anthropic/claude-sonnet-5-6` and starts them in
that mode. Opus 5.6 is the default, and Opus 5.5 is `claude-code` itself. Every
other model is a mode Amp names, as `provider/model`. Amp runs it on the subscription or key
you linked for that provider, else on its own billing:

- Claude: `anthropic/claude-sonnet-5-5`, `anthropic/claude-fable-5-2`,
  `anthropic/claude-haiku-5-5`.
- GPT: `openai/gpt-6.2-sol`, `openai/gpt-6.3-astra`, `openai/gpt-6.2-astra`,
  `openai/gpt-6.1-sol`, `openai/gpt-6-astra`, `openai/gpt-6-luna`,
  `openai/gpt-6.1-terra`.

The manifest (`orc-plugin.json`) holds that list, and the launch modes are read
from it.

**Effort** is Low to Max in every mode, and is fixed when the thread starts. A
`provider/model` mode takes it as `--effort <level>`. Claude Code mode refuses
`--effort`, so it goes in the thread feature `effort:<level>`. Both record the
requested setting, not proof of how much the model thinks.

**Signed out.** Amp would print a sign-in link and wait for a browser nobody
sees, so Orc checks `amp account list --json` before it sends and, with no
saved account and no `AMP_API_KEY`, asks you to run `amp login`.

Rechecked on 2026-12-21 with Amp CLI `0.0.1797883240-geaeb9e`
(`@ampcode/cli`), signed out in an empty `HOME`, so no thread was started and no
model was called: `--help` lists `--mode`, `--effort`, `--features` and the
flags above, `--effort` with `-m claude-code` fails with "The --effort flag
requires a model", and its model table gives low to max for every model above.
Being in that table does not prove an account can use a model. On 2026-12-22,
one real turn each on Opus 5.6 and Sonnet 5.6 in Claude Code mode answered from
the linked subscription on CLI `0.0.1794254441-g4541a6`, and each thread's
export named its model.

The daily compatibility check reads the newest CLI's help for every command and
flag Orc passes: sending, `projects`, `threads`, `files get`, `top`, `sync`, `account` and `usage`.

## Where Amp is offered

While connected, Amp appears in **Run on** for every project, including
projects added later. Orc ignores older `ampProjects` selections. Connecting
does not send a run or change its destination.

Set `ampGithubOwners` in `~/.orc/config.json`, for example `["example"]`, to
the GitHub accounts or organizations that have the Amp GitHub app installed.
A project outside them, including one with no GitHub `origin`, cannot be
sent and says why. Leave it unset to skip this check.

## Runs from before

Orc used to run its own steps on this computer with each turn going to Amp
(**Run with Amp**). That is gone, and those runs stay readable: Chat shows them
from `.headless/amp-transcript.jsonl`, even after sign-out. To carry one
on, pick Claude or Codex in its chat's model menu. A saved Amp choice, ticket,
eval candidate or Orchestrate route from then runs the same model on this
computer.
