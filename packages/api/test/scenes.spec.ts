import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ScenePlan } from '@contentskills/shared';
import { sign, startHarness, USER_A, USER_B, type Harness } from './harness';

/** A video that is filled in one scene at a time: planned whole, sent scene by scene, and watched meanwhile. */
let h: Harness;
let api: Harness['api'];
let userA: string;
const params = { name: 'take' };
const board = {
  title: 'Take',
  theme: 'modern',
  captions: 'heavy',
  footage: { file: 'footage.mp4', duration: 12, uncut: true },
  layouts: [{ at: 0, to: 'full', ramp: 0 }],
  sections: [1, 2, 3].map((n) => ({ id: `scene-${n}`, title: `Scene ${n}`, job: 'say', start: (n - 1) * 4, end: n * 4 })),
  template: { id: 'talking-head', graphics: 0 },
};

const end = (status: 'succeeded' | 'failed' = 'succeeded') => h.db.updateTable('jobs').set({ status, finished_at: new Date() }).where('status', 'in', ['queued', 'running']).execute();
const stored = async () => (await h.db.selectFrom('projects').select('scene_plan').where('name', '=', 'take').executeTakeFirstOrThrow()).scene_plan as unknown as ScenePlan;
const specOfNewest = async () => (await h.db.selectFrom('jobs').select('input').orderBy('created_at', 'desc').limit(1).executeTakeFirstOrThrow()).input.spec as Record<string, unknown>;
const states = async () => {
  const project = await api.projects.get({ params });
  if (!project.ok) throw new Error(project.error.message);
  return project.data.scenePlan?.scenes.map((scene) => `${scene.scene} ${scene.state} ${scene.idea}`.trim());
};

beforeAll(async () => {
  h = await startHarness();
  api = h.api;
  h.as((userA = await sign(USER_A)));
  await api.projects.create({ body: { name: 'take', storyboard: {} } });
  const { id } = await h.db.selectFrom('projects').select('id').where('name', '=', 'take').executeTakeFirstOrThrow();
  await h.db.insertInto('files').values({ owner_id: USER_A, project_id: id, path: 'out/draft/draft.json', role: 'output', storage_key: 'take/draft.json', content_type: 'application/json', bytes: 1, status: 'ready' }).execute();
});
afterAll(() => h.close());

describe('scene by scene', () => {
  it('lays down the cut alone first, and the scenes wait for a plan', async () => {
    expect((await api.jobs.start({ params, body: { kind: 'graphics', spec: { theme: 'modern', effects: 'lots', only: [] } } })).ok).toBe(true);
    expect(await specOfNewest()).toEqual({ theme: 'modern', effects: 'lots', only: [], scenes: [] });
    expect(await states()).toBeUndefined();
    await end();
    await h.db.updateTable('projects').set({ storyboard: JSON.stringify(board) }).where('name', '=', 'take').execute();
    const project = await api.projects.get({ params });
    expect(project.ok && project.data.scenePlan).toMatchObject({ planned: false, active: true, scenes: [{ state: 'waiting' }, { state: 'waiting' }, { state: 'waiting' }] });
  });

  it('shows the idea of each scene, and which one is being worked on', async () => {
    expect((await api.projects.planScenes({ params, body: { scenes: [{ scene: 2, idea: '3D bars grow' }, { scene: 1, idea: 'Big title' }] } })).ok).toBe(true);
    expect(await states()).toEqual(['1 working Big title', '2 waiting 3D bars grow', '3 ready']);
    expect(await api.projects.planScenes({ params, body: { scenes: [{ scene: 9, idea: 'x' }] } })).toMatchObject({ status: 422, error: { code: 'no_such_scene', message: expect.stringContaining('1 to 3') } });
  });

  it('changes only the scenes that are named, and takes an empty idea as nothing on that scene', async () => {
    await api.projects.planScenes({ params, body: { scenes: [{ scene: 2, idea: 'Bars' }] } });
    expect(await states()).toEqual(['1 working Big title', '2 waiting Bars', '3 ready']);
    await api.projects.planScenes({ params, body: { scenes: [{ scene: 1, idea: '' }] } });
    expect(await states()).toEqual(['1 ready', '2 working Bars', '3 ready']);
    await api.projects.planScenes({ params, body: { scenes: [{ scene: 1, idea: 'Big title' }, { scene: 2, idea: '3D bars grow' }] } });
    expect(await states()).toEqual(['1 working Big title', '2 waiting 3D bars grow', '3 ready']);
  });

  it('keeps what was sent, so the next job knows its neighbours, and brings along the scenes with nothing on them once', async () => {
    const title = { scene: 1, text: ['HELLO'] }, bars = { scene: 2, chart: { items: [['A', 1]] } };
    expect((await api.jobs.start({ params, body: { kind: 'graphics', spec: { only: [1], scenes: [title] } } })).ok).toBe(true);
    expect(await specOfNewest()).toEqual({ theme: 'modern', effects: 'lots', only: [1, 3], scenes: [title, { scene: 3 }] });
    // The next one may wait in line; a whole new storyboard may not.
    expect((await api.jobs.start({ params, body: { kind: 'graphics', spec: { only: [2], scenes: [bars] } } })).ok).toBe(true);
    expect(await specOfNewest()).toEqual({ theme: 'modern', effects: 'lots', only: [2], scenes: [title, bars] });
    expect((await api.jobs.start({ params, body: { kind: 'graphics', spec: {} } })).status).toBe(409);
    expect(await states()).toEqual(['1 working Big title', '2 working 3D bars grow', '3 working']);
    await end();
  });

  it('draws the effects again after the user changed something, also while a scene is being filled in', async () => {
    const before = await stored();
    expect((await api.jobs.start({ params, body: { kind: 'graphics', spec: { only: [] } } })).ok).toBe(true);
    expect((await api.jobs.start({ params, body: { kind: 'preview', section: 'scene-1' } })).status).toBe(409);
    expect((await api.jobs.start({ params, body: { kind: 'preview', effects: true } })).ok).toBe(true);
    await end();
    // It is the user's own change: the agent is not said to be at work because of it.
    await h.db.updateTable('projects').set({ scene_plan: JSON.stringify({ ...before, touchedAt: '2026-01-01T00:00:00.000Z' }) }).where('name', '=', 'take').execute();
    expect((await api.jobs.start({ params, body: { kind: 'preview', effects: true } })).ok).toBe(true);
    const project = await api.projects.get({ params });
    expect(project.ok && project.data.scenePlan?.active).toBe(false);
    await end();
    await h.db.updateTable('projects').set({ scene_plan: JSON.stringify(before) }).where('name', '=', 'take').execute();
  });

  it('says "working" only on the scenes the agent is writing now, and on none once it has gone quiet', async () => {
    const before = await stored();
    const plan = (touchedAt: string, first: 'ready' | 'waiting'): ScenePlan => ({ ...before, current: first === 'ready' ? 2 : 1, touchedAt, scenes: [1, 2, 3].map((scene) => ({ scene, idea: `Idea ${scene}`, state: scene === 1 ? first : 'waiting', problems: [], entries: [] })) });
    const put = (next: ScenePlan) => h.db.updateTable('projects').set({ scene_plan: JSON.stringify(next) }).where('name', '=', 'take').execute();
    const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
    // The first scene goes in alone; the others follow together in one call, so they are written together.
    await put(plan(ago(5), 'waiting'));
    expect(await states()).toEqual(['1 working Idea 1', '2 waiting Idea 2', '3 waiting Idea 3']);
    await put(plan(ago(5), 'ready'));
    expect(await states()).toEqual(['1 ready Idea 1', '2 working Idea 2', '3 working Idea 3']);
    // Two minutes with nothing from the agent: it is doing something else, and no scene is being worked on.
    await put(plan(ago(120), 'ready'));
    expect(await states()).toEqual(['1 ready Idea 1', '2 waiting Idea 2', '3 waiting Idea 3']);
    const project = await api.projects.get({ params });
    expect(project.ok && project.data.scenePlan?.active).toBe(true); // it may still come back for the user's notes
    await put(before);
  });

  it('builds the scenes that are done again when the look changes', async () => {
    await h.db.updateTable('projects').set({ scene_plan: JSON.stringify({ ...(await stored()), scenes: (await stored()).scenes.map((scene) => ({ ...scene, state: scene.scene === 2 ? 'waiting' : 'ready' })) }) }).where('name', '=', 'take').execute();
    await api.projects.planScenes({ params, body: { scenes: [{ scene: 1, idea: 'Big title' }, { scene: 2, idea: 'Bars' }], look: { accent: '#FF0000' } } });
    expect((await api.jobs.start({ params, body: { kind: 'graphics', spec: { only: [2], scenes: [{ scene: 2, word: 'BARS' }] } } })).ok).toBe(true);
    const spec = await specOfNewest();
    expect(spec).toMatchObject({ accent: '#FF0000', relook: true });
    expect([...(spec.only as number[])].sort()).toEqual([1, 2, 3]);
    await end();
  });

  it('refuses a scene that is not there, and a list that is none', async () => {
    expect(await api.jobs.start({ params, body: { kind: 'graphics', spec: { only: [7], scenes: [] } } })).toMatchObject({ status: 422, error: { message: expect.stringContaining('no scene 7') } });
    expect((await api.jobs.start({ params, body: { kind: 'graphics', spec: { only: ['1; rm'], scenes: [] } } })).status).toBe(422);
  });

  it('stops saying "working" when nobody has touched it for a while', async () => {
    await h.db.updateTable('projects').set({ scene_plan: JSON.stringify({ look: {}, current: 1, touchedAt: new Date(Date.now() - 3_600_000).toISOString(), scenes: [{ scene: 1, idea: 'Title', state: 'waiting', problems: [], entries: [] }] }) }).where('name', '=', 'take').execute();
    expect((await states())?.[0]).toBe('1 waiting Title');
  });

  it('is nobody else’s to plan or fill in', async () => {
    h.as(await sign(USER_B));
    expect((await api.projects.planScenes({ params, body: { scenes: [{ scene: 1, idea: 'x' }] } })).status).toBe(404);
    expect((await api.jobs.start({ params, body: { kind: 'graphics', spec: { only: [1], scenes: [] } } })).status).toBe(404);
    h.as(userA);
  });

  it('lets the user ask for the video while the effects of a scene are still being drawn', async () => {
    await api.jobs.start({ params, body: { kind: 'graphics', spec: { only: [1], scenes: [{ scene: 1, word: 'HI' }] } } });
    expect(await api.jobs.start({ params, body: { kind: 'make' } })).toMatchObject({ status: 409, error: { code: 'approval_required', message: expect.stringContaining('Make the video') } });
    const project = await api.projects.get({ params });
    if (!project.ok) throw new Error(project.error.message);
    expect(project.data.check.problems).toEqual([]);
    expect((await api.projects.approve({ params, body: { revision: project.data.revision } })).ok).toBe(true);
    expect((await api.jobs.start({ params, body: { kind: 'make' } })).ok).toBe(true);
  });
});
