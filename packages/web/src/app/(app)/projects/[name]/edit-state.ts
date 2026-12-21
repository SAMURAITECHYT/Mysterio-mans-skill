import type { Job, Mark } from '@contentskills/api-schema';

/**
 * What one note is doing: saved for later, on its way to an agent that reads the notes itself, handed over but not started,
 * with the agent, changed but not on screen yet, back from the agent, or stuck.
 */
export type EditState = 'todo' | 'queued' | 'sent' | 'editing' | 'saved' | 'loading' | 'ready' | 'failed';

/**
 * Whether the agent has started on a note it was sent: a re-make of the note's shot (or of the whole video) was
 * started after the note was handed over. Agents write their reply only once the note is done, so without this a
 * shot already re-made would still read "Not picked up yet" while the agent checks it.
 */
export function workedOn(mark: Mark, jobs: readonly Job[]): boolean {
  if (mark.status !== 'in-progress') return false;
  const sent = Date.parse(mark.updatedAt);
  return jobs.some((job) => (job.kind === 'make' || ((job.kind === 'patch' || job.kind === 'preview') && job.section === mark.section)) && Date.parse(job.createdAt) >= sent);
}

/**
 * Whether a shot's new picture is on its way to the screen, before the video is made: the shot is in the video (`filled`),
 * the picture does not show it as it will be (`visible`: its drawn effects are of an earlier storyboard, or not there), and
 * those effects are being drawn or will be without anyone asking (`drawing`). Without the last nothing brings them: a
 * storyboard that was saved with no scene sent again leaves them as they are until the user asks ("Load now"), and a
 * change that is finished is not loading.
 */
export const pictureComing = (id: string, { filled, visible, drawing }: { filled: readonly string[]; visible: ReadonlySet<string> | null; drawing: boolean }): boolean =>
  drawing && visible !== null && filled.includes(id) && !visible.has(id);

/**
 * An instruction's state, from the note and the jobs on its shot. A note handed to the agent is "in-progress"
 * until the agent marks it done; a re-make of its shot that failed meanwhile shows as failed. Sending only copies
 * the request, so until a job runs on the shot, one has run on it since the note was sent (`worked`), or the agent
 * writes back, nothing is being edited: it is waiting.
 * A done note while the storyboard is newer than the video is in the storyboard only: there is nothing new to review yet.
 * While the agent fills in the scenes it reads the notes itself (`listening`): a saved note is on its way to it, and one it
 * was handed is being fixed. A done note on a shot whose new picture is on its way to the screen (`loading`, as
 * `pictureComing` says) is not there to watch yet.
 */
export function editState(mark: Mark, shot: 'working' | 'failed' | null, videoBehind = false, worked = false, listening = false, loading = false): EditState {
  if (mark.status === 'done') return shot === 'working' ? 'editing' : loading ? 'loading' : videoBehind ? 'saved' : 'ready';
  if (mark.status === 'in-progress') return shot === 'failed' ? 'failed' : shot === 'working' || mark.reply || worked || listening ? 'editing' : 'sent';
  return shot === 'working' ? 'editing' : listening ? 'queued' : 'todo';
}
