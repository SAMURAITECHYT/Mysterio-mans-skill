/**
 * What goes on each scene of a video that is filled in scene by scene, and how far it is. Kept beside the storyboard:
 * the agent writes the ideas for the whole video first, then sends scene 1, then the others together; the worker says when a scene is done.
 */
export interface PlannedScene {
  /** The scene's number: its section is `scene-<n>`. */
  scene: number;
  /** What the viewer will see, in a few words, for the timeline. */
  idea: string;
  /** `fix`: it is in the video, and the check found something on it that has to be put right. */
  state: 'waiting' | 'ready' | 'fix';
  /** What the check found, each with its fix. A `ready` scene may still have small ones. */
  problems: string[];
  /** The graphics that were sent for it, as the talking-head template takes them. */
  entries: Record<string, unknown>[];
}

export interface ScenePlan {
  /** The look and how much goes on screen, as the template's spec has them: theme, accent, effects, request … */
  look: Record<string, unknown>;
  /** The look was changed after scenes were built with another: the next job takes it over for all of them. */
  relook?: boolean;
  scenes: PlannedScene[];
  /** The scene being worked on, and since when: what is not touched for a while is not being worked on any more. */
  current: number | null;
  touchedAt: string;
}

export const sectionOfScene = (scene: number) => `scene-${scene}`;
export const sceneOfSection = (id: string): number | null => (/^scene-([1-9][0-9]{0,2})$/.test(id) ? Number(id.slice(6)) : null);

/** The next scene with nothing on it yet, from the first one on. */
export const nextScene = (plan: ScenePlan): number | null => plan.scenes.find((scene) => scene.state === 'waiting')?.scene ?? null;

/** The plan after a job has put these scenes in: what its check found decides whether each is ready. */
export function scenesFilled(plan: ScenePlan, scenes: number[], found: Record<string, { level?: string; msg?: string; fix?: string }[]>, at: string): ScenePlan {
  const next: ScenePlan = {
    ...plan,
    touchedAt: at,
    scenes: plan.scenes.map((entry) => {
      if (!scenes.includes(entry.scene)) return entry;
      const issues = found[sectionOfScene(entry.scene)] ?? [];
      return {
        ...entry,
        state: issues.some((issue) => issue.level === 'FAIL') ? ('fix' as const) : ('ready' as const),
        problems: issues.map((issue) => `${issue.msg ?? 'Something is wrong here'}${issue.fix ? `. Fix: ${issue.fix}` : ''}`.slice(0, 600)),
      };
    }),
  };
  return { ...next, current: nextScene(next) };
}

/** An agent counts as at work on a video for this long after it last touched the plan; after that, it has gone. */
export const WORKING_FOR_MS = 10 * 60_000;

/** How many scenes an agent sends in one call, after the first: more would be a long wait with nothing arriving. */
export const SCENES_A_CALL = 12;

/**
 * For this long after the plan was last touched, the scenes of the next call count as being written. Writing a call takes
 * well under a minute: an agent that has sent nothing for longer is doing something else, and the page must not say
 * "Working…" on a scene nobody is working on.
 */
export const WRITING_FOR_MS = 90_000;
