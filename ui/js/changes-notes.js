// A pull request can show several local descriptions, or the screenshots
// alone while the first description is being written. Keep each note with
// the file it came from, but send them all in one request to this run.
import { PR_BODY_RE } from './core.js';
import { mountDocumentNotes, planNoteImagePath } from './plan-notes.js';
import { agentWorking, isReadOnlyRun, shipMergingLabel } from './run-presentation.js';
import { PR_BODY_LOCKED_STATUSES, prBodyPaths } from './pr-panel-state.js';
import { caretBounds } from './chat-skills.js';
import { chatTabAvailable } from './chat-timeline.js';
import { CHAT_KEY, chatBox, followDraft, notesAttachmentKey, readChatDraft, readChatState, saveChatDraft, sendFromBox } from './chat.js';
import { runProject } from './filters.js';
import { refresh } from './panel-navigation.js';
import { openRowOf } from './changes-sections.js';
import { QUOTE_LIMIT } from './plan-notes-model.js';

const MANIFEST = 'shots/manifest.json';
const onChanges = key => key === 'pr-body.md' || PR_BODY_RE.test(key) || key === MANIFEST;

function pictureName(image) {
  const name = image.closest('.changes-screen')?.querySelector('h3')?.textContent;
  const side = image.closest('figure')?.querySelector('figcaption strong')?.textContent;
  if (!name || !side) return (image.alt || 'Screenshot').slice(0, QUOTE_LIMIT);
  return `${name.slice(0, QUOTE_LIMIT - side.length - 3)} · ${side}`;
}

// Published pictures sometimes come through the GitHub asset proxy. Name the
// original picture without copying a signed query string into a note.
function picturePath(image, id) {
  const path = planNoteImagePath(image.src, id);
  if (path) return path;
  const url = new URL(image.src);
  const remote = url.pathname.endsWith('/pull-request/asset') ? url.searchParams.get('src') : null;
  const source = remote?.startsWith('https://github.com/user-attachments/') ? new URL(remote) : url;
  return source.pathname.slice(1);
}

// WebKit can leave the active end of a selection offscreen after a
// keyboard resize or when a check refresh restores its reply.
export function revealChangesCaret(field) {
  if (!field || field.scrollHeight <= field.clientHeight) return;
  const offset = field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd;
  if (offset === field.value.length) {
    field.scrollTop = field.scrollHeight;
    return;
  }
  const caret = caretBounds(field, offset);
  const y = caret.top - field.getBoundingClientRect().top - field.clientTop;
  if (y < 0) field.scrollTop += y;
  else if (y + caret.height > field.clientHeight) field.scrollTop += y + caret.height - field.clientHeight;
}

export function mountChangesNotes(root, live, run, state, changed, onFeedback) {
  const { id } = run;
  const dock = document.createElement('div');
  dock.id = 'changes-notes';
  root.querySelector('#run-pr-footer').before(dock);
  // Watch the panel: a draft that already hit its height limit may not resize.
  const keyboard = new ResizeObserver(() => {
    if (!document.documentElement.hasAttribute('data-phone-keyboard')) return;
    revealChangesCaret(dock.querySelector('textarea:focus'));
  });
  keyboard.observe(root);
  // The Annotate button scrolls away with the description, so the box says it
  // is on, and ends it.
  const hint = document.createElement('p');
  hint.className = 'changes-notes-hint';
  hint.innerHTML = 'Choose any text or picture to add a note <button type="button">Done</button>';
  hint.hidden = true;
  hint.lastElementChild.addEventListener('click', () => {
    notes.annotate(false);
    live.querySelector('[data-annotate]:not([hidden], [data-waiting])')?.focus({ preventScroll: true });
  });
  let current = run;
  let primary;
  let readFor = '';
  const openedShots = new Set();
  const config = {
    // The message box is Chat's, for the same conversation.
    box: () => ({ ...chatBox(current), working: agentWorking(current.meta) }),
    draft: { read: () => readChatDraft(id), save: (text, attachments) => saveChatDraft(id, text, attachments), follow: followDraft },
    attachmentKey: notesAttachmentKey(id),
    chatHash: `#${encodeURIComponent(id)}/${CHAT_KEY}`,
    projectName() {
      const project = runProject(current);
      return project.key === 'other' ? '' : project.label;
    },
    send: (prompt, skillInvocation, told) => sendFromBox(current, prompt, { from: 'Pull request', skillInvocation, ...told }),
    refresh: () => refresh({ force: true }),
    onFeedback,
    // The descriptions' own Annotate buttons, drawn again with each of them.
    onAnnotate(offered, on, waiting) {
      for (const button of live.querySelectorAll('[data-annotate]')) {
        button.hidden = !offered && !waiting;
        button.toggleAttribute('data-waiting', waiting);
        button.setAttribute('aria-pressed', String(on));
      }
      hint.hidden = !on;
    },
    regions: () => [...live.querySelectorAll('.pr-body-host .md, .pr-content > .changes-pictures')],
    keep: note => onChanges(note?.artifact?.key),
    keyOf: node => node?.closest('[data-body]')?.dataset.body || primary,
    artifact(key) {
      return { key, label: 'Changes', component: 'Changes', sourcePath: key,
        phaseOwner: key === MANIFEST ? 'build' : 'recap' };
    },
    openRow: openRowOf,
    showPictures(on) {
      // Each description of a run with several has its own.
      const shots = [...live.querySelectorAll('.changes-row[data-row="screenshots"]')];
      const owner = row => row.closest('[data-body]')?.dataset.body || primary;
      if (!on) {
        // Fold only what the notes opened. A redraw replaces the rows, so remember their descriptions.
        shots.forEach(row => { if (openedShots.has(owner(row))) row.open = false; });
        return void openedShots.clear();
      }
      const reading = shots.find(row => row.open);
      const before = reading?.getBoundingClientRect().top;
      const closed = shots.filter(row => !row.open);
      closed.forEach(row => { openedShots.add(owner(row)); openRowOf(row); });
      if (reading) live.closest('#run-pr-body').scrollTop += reading.getBoundingClientRect().top - before;
      else closed[0]?.scrollIntoView({ block: 'start' });
    },
    pictureName,
    picturePath: image => picturePath(image, id),
  };
  const notes = mountDocumentNotes({ root, dock, runId: id, changes: config,
    meta: () => current.meta, source: key => state.editors.get(key)?.text || '', changed });
  dock.prepend(hint);
  return {
    update(next, ready = false) {
      current = next;
      const meta = next.meta;
      const readable = !live.hidden && !state.editing && !state.preDraft && !state.switching;
      primary = prBodyPaths(next)[0] || (next.files.some(file => file.path === MANIFEST) ? MANIFEST : null);
      const enabled = Boolean(readable && primary && chatTabAvailable(next) && !isReadOnlyRun(meta)
        && !PR_BODY_LOCKED_STATUSES.includes(meta.status) && !shipMergingLabel(meta));
      dock.toggleAttribute('data-away', !readable);
      if (ready) notes.indexPictures();
      const key = [meta.phase, meta.status, meta.updatedAt].join('/');
      notes.update({ enabled, key });
      // What a reply does next, and the model, come from the conversation.
      const reads = `${key}/${agentWorking(meta)}`;
      if (enabled && readFor !== reads) {
        readFor = reads;
        readChatState(id).then(fresh => {
          if (fresh) notes.paint();
          else if (readFor === reads) readFor = '';
        });
      }
      if (ready) notes.paint();
    },
    annotate: () => notes.annotate(!notes.annotating),
    destroy() {
      keyboard.disconnect();
      notes.destroy();
      dock.remove();
    },
  };
}
