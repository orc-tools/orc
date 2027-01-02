# Link Arcade

Link Arcade is a folder on the **Vaults** page, there from the start. Open it
there or from the command palette, or press its pin to keep it in the sidebar.
The library is shared across projects on this computer.

Don't want it? Choose **Remove from Vaults** in the folder's menu. That switches
Link Arcade off and keeps your saves on this computer. To bring it back with
everything in it, choose **Link Arcade** under **New vault → Start from a
template**. The switch in **Settings → Plugins** does the same.

## Save something before you lose it

Press ⌘V (Ctrl+V on Windows) on **All saves**. No need to click a box first.
Paste links one per line, a screenshot, files or a note. You can also drag
things in. When you're typing in search, chat or a form, paste stays there.

Orc saves the address first, then tries to fetch a preview from the public
HTTPS site without signing in. It recognises the same X post across share links.
To save a moment from a post, open the card, paste a screenshot and choose
**Save changes**. The screenshot becomes its cover and the original link still
opens the post.

YouTube videos, Shorts and live links get a thumbnail, title and channel name
from YouTube when available. Orc keeps the original link, including its start
time. When you open Link Arcade, it also checks older YouTube saves that lack
a cover. Your own title and pasted cover stay in place.

## Posts come with their pictures

A saved X or Twitter post shows its photo, video still or linked page's picture,
with the author underneath. A post that is only words gets its author's banner.
X's own preview has no pictures, so Orc asks [FxEmbed](https://github.com/FxEmbed/FxEmbed),
a free public service, and downloads the pictures from X. FxEmbed sees which
posts you save and this computer's address, but not your notes or boards. If it
can't answer, Orc keeps the words from X and tries again next time you open Link
Arcade. Posts you saved earlier get their pictures the same way.

Orc keeps a copy of each file. Its usual limits apply: 10 MB for images,
200 MB for video and 50 MB for audio or other files. Open a save to watch a
clip, read a Markdown preview, download the original or note why you kept it.

## Make a board for a project or idea

Choose **New board** in the header, name it and press **Enter**. Paste straight
onto the board or choose from your library. Everything stays in **All saves**,
so the same reference can belong to several boards. Each board has its own chat.

## Try a sequence

In **All saves**, use **+** to pick saves in order, then **Add to board**.
Choose an existing board or create one from your picks. Drag frames or use
the arrows on a card. A caption belongs to that shot. The title, cover and
note follow the save into every board that uses it.

Choose **Present** and use ← and → to step through the shots. **Copy brief**
puts the sequence, captions, notes and sources on the clipboard as Markdown.
Removing a frame leaves the original in **All saves**. Deleting a save there
removes it from every board.

## Talk it through

Try “Make a 15-second teaser from these. Hold the jump until the
last shot.” Review the suggestion beside your version. **Apply sequence**
changes the order and captions only when you ask. **Undo sequence** restores
the previous cut until you edit the frames again, even after a reload.

Choose the model under the message box. It lists every model Orc offers on
this computer, from Claude Code, Codex and Gemini, and uses that agent's own
sign-in. Orc remembers the choice, and each reply names the model that wrote it.

Sending a message includes the current board or your picks (up to 40 saves).
With nothing picked in **All saves**, it uses the 40 most recent saves. The
model gets titles, excerpts, notes, captions, source addresses without query
strings, and the last eight exchanges. Claude and Codex also get up to six
stills. Gemini works from the text alone: it can only open pictures with a tool
that can read any of your files, so Orc keeps that off. No model can play
clips, browse or edit your files. Collecting and storyboarding work without chat.

Orc keeps the library, files and the last 40 exchanges of each conversation
in `~/.orc/link-arcade/`. Back up that folder to keep them.

## Use one library on your computers

Sync is optional. Each computer keeps its own files for offline use. While
Orc is running, Link Arcade sends changes after you save and checks for other
changes every minute. It retries after a connection failure,
and waits for a burst of new saves to settle. Chats, suggested
sequences and Undo stay on this computer.

1. In the local Orc app, open **Link Arcade → Sync**. Check the account shown.
   If it is paused or disconnected, use **Settings → Account & devices →
   Cloudflare**. Cloudflare may charge for [R2 storage and requests](https://developers.cloudflare.com/r2/pricing/).
2. On the first computer, approve **Create private bucket**. This uses an
   existing Wrangler 4.176.0 sign-in for the same account when Orc can verify
   it. Otherwise follow **Set up in dashboard** to enable R2 and create the
   named empty Standard bucket. Leave the public development URL off, leave
   custom domains empty and keep lifecycle rules off this bucket.
3. Create an [R2 token](https://developers.cloudflare.com/r2/api/tokens/) with
   **Object Read & Write** limited to that bucket. Enter its access key ID and
   secret access key only in the local dialog. Check the totals before
   **Upload and sync**. Orc stores the keys in this computer’s credential
   store. The Cloudflare sign-in alone does not grant storage access.
4. On each additional computer choose **Join existing library**. Copy the bucket
   name and library ID from **Sync** on the first computer. Create separate
   bucket-scoped keys for this computer, review both transfer directions and
   choose **Merge and sync**.

Open **Sync** to see pending work, retry, or choose which version to keep when
two edits collide. Cancel leaves the choices open. Removing a frame leaves
its save alone. Deleting a save or board removes it everywhere once synced.
You can restore it in **Recently deleted** for 30 days after the deletion
syncs. Restore missing saves before restoring a board. Expired files can then
be permanently removed. Keep a separate backup of anything irreplaceable.

Before combining libraries, Orc preserves the original local library and its
files under `~/.orc/link-arcade/backups/before-sync-*/`. These copies stay
local and do not expire with Recently deleted. To disconnect one computer,
choose **Stop sync**. It keeps both libraries and forgets that computer’s
keys. Revoke its token in Cloudflare separately. Pausing keeps the keys.
