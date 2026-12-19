import { json, type Db, type JobsTable } from '@contentskills/db';
import { fillScenes, toDraw } from '@contentskills/engine/scenes';
import { scenesFilled, sectionOfScene, type ScenePlan } from '@contentskills/shared';
import type { Selectable } from 'kysely';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Workspace } from './workspace';

/** What a "graphics" job fills in: some scenes of a storyboard that is there (`only` in its spec), not the whole of it. */
export interface SceneFill {
  scenes: number[];
  /** The look changed with it: theme, caption style and colours are taken over too. */
  relook: boolean;
}

export function sceneFillOf(job: Pick<Selectable<JobsTable>, 'kind' | 'input'>): SceneFill | null {
  const spec = job.kind === 'graphics' ? (job.input.spec as { only?: unknown; relook?: unknown } | undefined) : undefined;
  return Array.isArray(spec?.only) ? { scenes: spec.only.map(Number).filter(Number.isInteger), relook: spec.relook === true } : null;
}

type Storyboard = Record<string, unknown>;
const hasScenes = (storyboard: Storyboard) => Array.isArray(storyboard.sections) && storyboard.sections.length > 0;

/**
 * The storyboard as it is now with this job's scenes in it. The user may have changed another scene while the job ran: that
 * stays, and so does what this job made. Null when the scenes are no longer where they were (the video was trimmed or cut again).
 */
export function onto(latest: Storyboard, built: Storyboard, fill: SceneFill): Storyboard | null {
  if (!hasScenes(latest)) return built;
  if (fill.scenes.length === 0) return latest;
  return fillScenes(latest, built, fill.scenes.map(sectionOfScene), { look: fill.relook });
}

const SCENE_ID = /^scene-[0-9]{1,3}$/;
const readJson = async <T>(file: string): Promise<T | null> => JSON.parse(await readFile(file, 'utf8').catch(() => 'null')) as T | null;

/** Writes down that these scenes are in, with what the check found on each. */
export async function recordFill(db: Db, projectId: string, workspace: Workspace, fill: SceneFill): Promise<void> {
  const found = (await readJson<Record<string, { level?: string; msg?: string; fix?: string }[]>>(join(workspace.dir, 'out/scene-check.json'))) ?? {};
  await db.transaction().execute(async (trx) => {
    const row = await trx.selectFrom('projects').select('scene_plan').where('id', '=', projectId).forUpdate().executeTakeFirst();
    if (!row?.scene_plan) return;
    const next = scenesFilled(row.scene_plan as unknown as ScenePlan, fill.scenes, found, new Date().toISOString());
    await trx.updateTable('projects').set({ scene_plan: json(next as unknown as Record<string, unknown>) }).where('id', '=', projectId).execute();
  });
}

/** The scenes whose kept clip is not there or is of an earlier version, after the user changed something. */
export async function scenesOutOfDate(workspace: Workspace): Promise<string[]> {
  const storyboard = await readJson<Parameters<typeof toDraw>[0]>(join(workspace.dir, 'storyboard.json'));
  if (!storyboard) return [];
  const ids = (Array.isArray(storyboard.sections) ? (storyboard.sections as { id?: unknown }[]) : []).map((section) => String(section.id)).filter((id) => SCENE_ID.test(id));
  const keys = new Map(await Promise.all(ids.map(async (id) => [id, (await readJson<{ key?: string }>(join(workspace.dir, 'out/sections', `${id}.json`)))?.key] as const)));
  return toDraw(storyboard, [], (id) => keys.get(id)).filter((id) => SCENE_ID.test(id));
}

/** How much of the video one drawing pass takes on, and how many scenes at most. */
export const PASS_SECONDS = 12;
export const PASS_SCENES = 4;

/**
 * The scenes to draw, as the passes they are drawn in. Drawn one by one, a short scene leaves most of the machine idle
 * (its work does not fill the cores, and each starts the browsers and the compositors again); drawn all at once, nothing is
 * seen until everything is. So a pass takes a few: scenes until it holds PASS_SECONDS of video or PASS_SCENES scenes. While
 * no scene of the video is drawn yet (`first`), the first pass is one scene alone, so that there is something to watch as
 * soon as can be.
 */
export function drawingPasses(ids: string[], seconds: (id: string) => number, first = true): string[][] {
  const passes: string[][] = [];
  let held = 0;
  for (const id of ids) {
    const last = passes.at(-1);
    const length = seconds(id);
    if (!last || (first && passes.length === 1) || last.length >= PASS_SCENES || held + length > PASS_SECONDS) {
      passes.push([id]);
      held = length;
    } else {
      last.push(id);
      held += length;
    }
  }
  return passes;
}

/** How long each scene of the storyboard lasts. One that is not found counts as a pass of its own. */
export async function sceneSeconds(workspace: Workspace): Promise<(id: string) => number> {
  const storyboard = await readJson<{ sections?: { id?: unknown; start?: unknown; end?: unknown }[] }>(join(workspace.dir, 'storyboard.json'));
  const lengths = new Map((Array.isArray(storyboard?.sections) ? storyboard.sections : []).map((section) => [String(section.id), Number(section.end) - Number(section.start)]));
  return (id) => {
    const length = lengths.get(id);
    return length !== undefined && length > 0 ? length : PASS_SECONDS;
  };
}

/** The scenes of this video that have been drawn before: their clips are among the project's files. */
export async function scenesDrawn(workspace: Workspace): Promise<Set<string>> {
  const files = await readdir(join(workspace.dir, 'out/sections')).catch(() => [] as string[]);
  return new Set(files.filter((name) => name.endsWith('.mp4') && SCENE_ID.test(name.slice(0, -4))).map((name) => name.slice(0, -4)));
}

/**
 * The order scenes are drawn in. First the ones somebody is waiting to see: a scene with a note on it, and a scene that
 * was drawn before and was sent again just now (a change). Then the others as the video runs, whatever order they came
 * in: the user watches from the start, and the last scenes of a call must not be drawn before the first of the one before.
 */
export function drawingOrder(ids: string[], waitedFor: (id: string) => boolean): string[] {
  const number = (id: string) => Number(id.slice(6));
  return [...ids.filter(waitedFor), ...ids.filter((id) => !waitedFor(id)).sort((a, b) => number(a) - number(b))];
}

/** The scenes whose effects and transitions have to be drawn to be seen (the live player leaves them out), in order. */
export async function scenesToDraw(workspace: Workspace): Promise<string[]> {
  const list = (await readJson<unknown>(join(workspace.dir, 'out/scene-draw.json'))) ?? [];
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string' && SCENE_ID.test(id)) : [];
}
