// Sends what the reader wants changed about a finished plan, from the plan's
// own page (plan-notes.js) and from the pop-up that brings the plan to another
// run (run-prompts.js). Notes are artifact feedback on the planning page, kept
// by the server (skills/_shared/artifact-feedback.md).
import { forgetUndoGroup } from './undo-history.js';
import { NOTES_ARTIFACT, NOTES_SOURCE, planNoteAnchor, planSavedNotes } from './plan-notes-model.js';
import { syncPlanRevision } from './plan-starts.js';

export async function planDigest(source) {
  try {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
    return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  } catch { return '0'.repeat(64); }   // The server reads the plan and works out its own.
}

const plan = { key: NOTES_ARTIFACT, label: 'Plan', sourcePath: NOTES_SOURCE, phaseOwner: 'planning' };

export const documentNoteDraft = async (source, anchor, body, images = [], artifact = plan) => ({
  kind: 'artifact', body, anchor, ...(images.length ? { images } : {}),
  artifact: { ...artifact, viewPath: artifact.key, digest: await planDigest(source),
    version: 'latest', sourcePaths: [artifact.sourcePath] },
});

// The group of ⌘Z steps for notes taken out of a plan's tray.
export const planNotesUndo = runId => `plan-notes:${runId}`;

// One request about a plan's notes. Returns Orc's reply, with `error` in words
// and the `status` when it refused.
export async function postPlanNote(runId, action, body) {
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const reply = await response.json().catch(() => null) || {};
    return response.ok ? reply : { ...reply, status: response.status, error: reply.error || `the server answered ${response.status}` };
  } catch { return { error: 'Orc could not be reached' }; }
}

// Sends `body` as a note on the whole plan, with every note already waiting on
// it, as Revise plan on the page does. Nothing of it stays behind when Orc
// refuses, so the words can be sent again.
export async function revisePlan(runId, source, body) {
  const kept = await postPlanNote(runId, 'artifact-feedback-draft',
    { action: 'create', draft: await documentNoteDraft(source, planNoteAnchor(source, 0, '', []), body) });
  if (kept.error) return kept;
  const { id } = kept.draft;
  let waiting = [];
  try {
    waiting = planSavedNotes(await (await fetch(`/runs/${encodeURIComponent(runId)}/artifact-feedback`, { cache: 'no-store' })).json());
  } catch { /* This note still goes. */ }
  const sent = await postPlanNote(runId, 'artifact-feedback-submit', { draftIds: [...new Set([...waiting.map(note => note.id), id])] });
  if (sent.error) await postPlanNote(runId, 'artifact-feedback-draft', { action: 'delete', draftId: id });
  else {
    // Sending ends what Undo could put back in the tray.
    forgetUndoGroup(planNotesUndo(runId));
    syncPlanRevision(runId, true);
  }
  return sent;
}
