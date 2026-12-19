import type { ScenePlan as ScenePlanView } from '@contentskills/api-schema';
import { nextScene, sceneOfSection, sectionOfScene, SCENES_A_CALL, WORKING_FOR_MS, WRITING_FOR_MS, type PlannedScene, type ScenePlan } from '@contentskills/shared';

type JsonObject = Record<string, unknown>;

/** The scenes a storyboard has, by number: its `scene-<n>` sections. Empty before the cut is laid down. */
export const scenesOf = (storyboard: JsonObject): number[] =>
  (Array.isArray(storyboard.sections) ? (storyboard.sections as { id?: unknown }[]) : []).flatMap((section) => sceneOfSection(String(section?.id)) ?? []);

export const scenesSent = (spec: JsonObject): number[] => (Array.isArray(spec.only) ? spec.only.map(Number) : []);

/** The first of these scenes the video does not have. Null when all are there, or when its scenes are not known yet. */
export function unknownScene(storyboard: JsonObject, wanted: number[]): { scene: number; scenes: number } | null {
  const there = scenesOf(storyboard);
  const scene = there.length > 0 ? wanted.find((number) => !there.includes(number)) : undefined;
  return scene === undefined ? null : { scene, scenes: Math.max(...there) };
}

const EMPTY: ScenePlan = { look: {}, scenes: [], current: null, touchedAt: '' };
const inOrder = (scenes: PlannedScene[]) => [...scenes].sort((a, b) => a.scene - b.scene);

function withLook(plan: ScenePlan, look: JsonObject): ScenePlan {
  const next = { ...plan.look, ...look };
  const changed = Object.keys(look).some((key) => JSON.stringify(plan.look[key]) !== JSON.stringify(look[key]));
  // Words of the request only decide how much goes on where nothing else says so; they change no colour.
  return changed ? { ...plan, look: next, relook: plan.relook || Object.keys(look).some((key) => key !== 'request') } : plan;
}

/**
 * The plan with these ideas in it. Only the scenes named change: an agent that changes one idea does not lose the rest. An
 * empty idea says that nothing goes on that scene after all. What is done stays done.
 */
export function withIdeas(plan: ScenePlan | null, input: { scenes: { scene: number; idea: string }[]; look?: JsonObject }, at: string): ScenePlan {
  const base = withLook(plan ?? EMPTY, input.look ?? {});
  const ideas = new Map(input.scenes.map((entry) => [entry.scene, entry.idea.trim()]));
  const kept = base.scenes.filter((entry) => ideas.get(entry.scene) !== '' || entry.state !== 'waiting').map((entry) => ({ ...entry, idea: ideas.get(entry.scene) ?? entry.idea }));
  // A scene that was filled in as "only the speaker" and now gets an idea has its graphics still to come.
  const reopened = kept.map((entry) => (entry.entries.length === 0 && entry.state === 'ready' && ideas.get(entry.scene) ? { ...entry, state: 'waiting' as const } : entry));
  const fresh = [...ideas].filter(([scene, idea]) => idea !== '' && !kept.some((entry) => entry.scene === scene)).map(([scene, idea]) => ({ scene, idea, state: 'waiting' as const, problems: [], entries: [] }));
  const next = { ...base, scenes: inOrder([...reopened, ...fresh]), touchedAt: at };
  return { ...next, current: nextScene(next) };
}

/** The graphic an entry holds, in words, for a scene that was sent without an idea. */
function ideaOf(entries: JsonObject[]): string {
  const of = ({ scene: _scene, says: _says, until: _until, sound: _sound, ...graphic }: JsonObject) => {
    const [kind, value] = Object.entries(graphic)[0] ?? [];
    const words = typeof value === 'string' ? value : Array.isArray(value) && typeof value[0] === 'string' ? value[0] : '';
    return kind ? `${kind}${words ? ` “${words}”` : ''}` : '';
  };
  return entries.map(of).filter(Boolean).join(', ').slice(0, 80);
}

/**
 * Takes in the entries sent for some scenes, and gives back the spec of their job: those scenes, everything sent so far (a
 * scene's neighbours decide where effects may go) and the look. The first scenes sent bring along those with no graphics,
 * so that the cuts and effects of the look reach them too; a changed look brings along every scene that is done.
 */
export function withScenes(plan: ScenePlan | null, spec: JsonObject, there: number[], at: string): { plan: ScenePlan; spec: JsonObject } {
  const { only: _only, scenes: sent, relook: _relook, ...look } = spec;
  const named = scenesSent(spec);
  const entries = (Array.isArray(sent) ? sent : []).filter((entry): entry is JsonObject => typeof entry === 'object' && entry !== null);
  const base = withLook(plan ?? EMPTY, look);
  if (named.length === 0) {
    return { plan: { ...base, relook: false, touchedAt: at }, spec: { ...base.look, only: [], scenes: [] } };
  }
  const known = new Set(base.scenes.map((entry) => entry.scene));
  const bare = there.filter((scene) => !known.has(scene) && !named.includes(scene));
  const relook = base.relook === true;
  const again = relook ? base.scenes.filter((entry) => entry.state !== 'waiting' && !named.includes(entry.scene) && (there.length === 0 || there.includes(entry.scene))).map((entry) => entry.scene) : [];
  const filled = [...new Set([...named, ...bare, ...again])];
  const scenes = inOrder([
    ...base.scenes.map((entry) => {
      const own = entries.filter((graphic) => Number(graphic.scene) === entry.scene);
      return named.includes(entry.scene) ? { ...entry, idea: entry.idea || ideaOf(own), state: 'waiting' as const, problems: [], entries: own } : again.includes(entry.scene) ? { ...entry, state: 'waiting' as const } : entry;
    }),
    ...filled
      .filter((scene) => !known.has(scene))
      .map((scene) => {
        const own = entries.filter((graphic) => Number(graphic.scene) === scene);
        return { scene, idea: ideaOf(own), state: 'waiting' as const, problems: [], entries: own };
      }),
  ]);
  const next: ScenePlan = { ...base, relook: false, scenes, current: named[0] ?? null, touchedAt: at };
  return { plan: next, spec: { ...next.look, only: filled, ...(relook ? { relook: true } : {}), scenes: scenes.flatMap((entry) => (entry.entries.length > 0 ? entry.entries : filled.includes(entry.scene) ? [{ scene: entry.scene }] : [])) } };
}

/** The plan as the editor shows it: every scene of the video with what is planned for it and how far it is. */
export function viewOfPlan(plan: ScenePlan, there: number[], filling: number[], now: number): ScenePlanView | null {
  if (there.length === 0) return null;
  const planned = plan.scenes.length > 0;
  const active = filling.length > 0 || now - Date.parse(plan.touchedAt) < WORKING_FOR_MS;
  // What the agent is writing now, while it was heard from lately: the scene the plan stands on, alone until one scene is in
  // (the first is sent by itself, to have something to watch), and after that the scenes of its next call, which it sends together.
  const current = plan.current;
  const begun = plan.scenes.some((entry) => entry.state !== 'waiting');
  const ahead = current === null || now - Date.parse(plan.touchedAt) >= WRITING_FOR_MS ? [] : plan.scenes.filter((entry) => entry.state === 'waiting' && entry.scene >= current && there.includes(entry.scene)).map((entry) => entry.scene);
  const written = ahead.slice(0, begun ? SCENES_A_CALL : 1);
  return {
    planned,
    active,
    scenes: there.map((scene) => {
      const entry = plan.scenes.find((one) => one.scene === scene);
      const state = entry?.state ?? (planned ? 'ready' : 'waiting');
      const working = state === 'waiting' && planned && (filling.includes(scene) || written.includes(scene));
      return { scene, section: sectionOfScene(scene), idea: entry?.idea ?? '', state: working ? 'working' : state, problems: entry?.problems ?? [] };
    }),
  };
}
