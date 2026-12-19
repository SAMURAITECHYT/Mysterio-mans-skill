import type { Job } from '@contentskills/api-schema';
import type { SeenScenes } from './live-player';
import { redrawsEffects } from './use-jobs';

/**
 * The scenes that are in the video and seen as they will be. "In the video" alone is not enough to call a scene ready: its
 * effects are drawn after it is filled in, and until then the picture shows only the speaker. While the picture is of an
 * earlier version of the storyboard, only what was seen before still counts: what it shows of a newer scene is not known yet.
 */
export function scenesSeen(before: ReadonlySet<string> | null, filled: readonly string[], seen: SeenScenes | null, revision: number): ReadonlySet<string> | null {
  if (!seen) return before;
  const there = seen.revision === revision ? (id: string) => !seen.missing.includes(id) : (id: string) => before?.has(id) === true;
  const next = new Set(filled.filter(there));
  return before && before.size === next.size && [...next].every((id) => before.has(id)) ? before : next;
}

/** Whether the effects of some scenes are being drawn at this moment. */
export const drawsEffects = (job: Job | null): boolean => job !== null && (redrawsEffects(job) || (job.kind === 'graphics' && job.step === 'Drawing the effects'));
