import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Value } from 'typebox/value';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { localTools } from '../src/tools';
import type { ToolContext } from '../src/tools/tool';

const edit = localTools.find((tool) => tool.name === 'contentskills_edit_clip')!;
const add = localTools.find((tool) => tool.name === 'contentskills_add_graphics')!;
const ok = <T>(data: T) => ({ ok: true as const, data });
const job = (kind: string, log: string) => ({ id: kind, kind, project: 'p', status: 'succeeded', step: null, error: null, outputs: [], log });

/** An API that records what it is asked, with the first project name taken. */
function fakeApi(calls: unknown[][], graphics: { status?: string; error?: string } = {}) {
  let creates = 0;
  const cut = '98s -> 4.5s, 2 scenes, in 1.6 s\n1. 0.0s, words 0-3: Add some sirens.\n2. 2.0s, words 4-7: Add some charts.\nRemoved (repeated take): "x"';
  return {
    projects: { create: async (request: { body: { name: string } }) => (calls.push(['create', request.body.name]), creates++ === 0 ? { ok: false as const, error: { code: 'project_name_taken', message: 'taken' } } : ok({})) },
    files: {
      createUpload: async (request: { body: { path: string; contentType: string } }) => (calls.push(['upload', request.body.path, request.body.contentType]), ok({ file: { id: 'f1' }, upload: { url: 'http://upload.test/take', method: 'PUT', headers: {} } })),
      completeUpload: async () => (calls.push(['complete']), ok({})),
    },
    jobs: {
      start: async (request: { body: { kind: string; raw?: string; spec?: unknown } }) => {
        calls.push(['start', request.body.kind, request.body.raw ?? request.body.spec]);
        if (request.body.kind === 'draft') return ok(job('draft', cut));
        return ok({ ...job('graphics', '2 scenes, 2 graphics (1 with a card), 3 effects, 1 transitions.'), status: graphics.status ?? 'succeeded', error: graphics.error ?? null });
      },
      get: async () => ok(job('draft', '')),
    },
    library: {
      listItems: async (request: { params: { slug: string; category: string } }) =>
        ok({ category: {}, items: request.params.category === 'sfx' ? [{ id: 'siren', name: 'Siren', description: null }] : [{ id: request.params.category === 'effects' ? 'cop_lights' : 'coin_rain', name: 'x', description: 'Lights strobe across the person. Options: color.' }] }),
      listTemplates: async () => ok({ templates: [{ id: 'talking-head', inputs: { scenes: 'The plan, written by reading the whole transcript.', word: 'one huge word', effect: 'a full-frame effect by name', accent: 'a colour', request: 'their words' } }] }),
    },
  };
}
const context = (calls: unknown[][], graphics?: { status?: string; error?: string }) => ({ api: fakeApi(calls, graphics), webUrl: 'http://web.test' }) as unknown as ToolContext;

describe('contentskills_edit_clip', () => {
  let folder: string;
  const realFetch = globalThis.fetch;
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'edit-clip-'));
    await writeFile(join(folder, 'My Take.MOV'), 'not really a video');
    globalThis.fetch = (async () => new Response('{}', { status: 200 })) as typeof fetch;
  });
  afterAll(async () => {
    globalThis.fetch = realFetch;
    await rm(folder, { recursive: true, force: true });
  });

  it('takes only a full path to a video', () => {
    for (const file of ['folder/take.mov', '../take.mov', '-rf.mov', '.hidden.mov', '/tmp/notes.txt', '/tmp/x.mov\n']) expect(Value.Check(edit.input, { file })).toBe(false);
    for (const file of ['/Users/me/Downloads/TEST_EDIT.MOV', '~/Downloads/take.mp4', 'TEST_EDIT.MOV']) expect(Value.Check(edit.input, { file })).toBe(true);
  });

  it('says so when the file is not there', async () => {
    await expect(edit.run({ file: join(folder, 'missing.mov') }, context([]))).rejects.toThrow(/There is no video at/);
  });

  it('cuts the take, then hands back every scene as said and what can go on screen, for the agent to plan', async () => {
    const calls: unknown[][] = [];
    const result = (await edit.run({ file: join(folder, 'My Take.MOV'), accent: '#89CFF0', open: false }, context(calls))) as {
      project: string; link: string; status: string; next: string; look: unknown;
      scenes: { scene: number; from: number; to: number | null; said: string }[];
      plan: { entry: string; kinds: Record<string, string>; effects: string[]; sounds: string[] };
    };
    expect(calls[0]).toEqual(['create', 'my-take']);
    expect(String(calls[1]![1])).toMatch(/^my-take-[a-z0-9]{1,5}$/); // the name was taken: another is tried
    expect(calls.slice(2)).toEqual([['upload', 'raw/take.mov', 'video/quicktime'], ['complete'], ['start', 'draft', 'raw/take.mov']]); // no graphics before a plan
    expect(result.status).toBe('cut ready: plan the graphics');
    expect(result.link).toBe(`http://web.test/projects/${result.project}`);
    expect(result.scenes).toEqual([{ scene: 1, from: 0, to: 2, said: 'Add some sirens.' }, { scene: 2, from: 2, to: 4.5, said: 'Add some charts.' }]);
    expect(result.look).toEqual({ theme: 'modern', accent: '#89CFF0' });
    expect(result.plan.entry).toMatch(/whole transcript/);
    expect(Object.keys(result.plan.kinds)).toEqual(['word', 'effect']); // the look is not an entry
    expect(result.plan.effects).toEqual(['cop_lights: Lights strobe across the person. Options: color.', 'coin_rain: Lights strobe across the person. Options: color.', 'coin_rain: Lights strobe across the person. Options: color.']); // what to fill in, not the samples
    expect(result.plan.sounds).toEqual(['siren']);
    expect(result.next).toContain(`contentskills_add_graphics with "name": "${result.project}"`);
  });

  it('carries the user’s own words in the look; the template reads the theme from them when no field names one', async () => {
    const request = 'fast paced graphics, modern theme font, baby blue as main accent colors, lots of full screen visual effects';
    const result = (await edit.run({ file: join(folder, 'My Take.MOV'), request, open: false }, context([]))) as { look: unknown; next: string };
    expect(result.look).toEqual({ request });
    // The plan is made to what they asked for: their own words go into the instruction, not a fixed amount.
    expect(result.next).toContain(`their words: "${request}"`);
    const quiet = (await edit.run({ file: join(folder, 'My Take.MOV'), request: 'keep it minimal', open: false }, context([]))) as { next: string };
    expect(quiet.next).toContain('their words: "keep it minimal"');
    expect(quiet.next).toMatch(/Minimal, clean, simple or subtle: only the moments that need it/);
    expect(Value.Check(edit.input, { file: 'take.mov', request: 'line one\u0000' })).toBe(false);
    expect(Value.Check(edit.input, { file: 'take.mov', pace: 'frantic' })).toBe(false);
  });

  it('with "auto", the template picks the graphics from the words, with no plan', async () => {
    const calls: unknown[][] = [];
    const result = (await edit.run({ file: join(folder, 'My Take.MOV'), accent: '#89CFF0', graphics: 'auto', open: false }, context(calls))) as { status: string; next: string };
    expect(calls.at(-1)).toEqual(['start', 'graphics', { theme: 'modern', accent: '#89CFF0' }]);
    expect(result.status).toBe('storyboard ready');
    expect(result.next).toContain('stop');
  });

  it('stops after the cut when no graphics are wanted', async () => {
    const calls: unknown[][] = [];
    const result = (await edit.run({ file: join(folder, 'My Take.MOV'), graphics: false, open: false }, context(calls))) as { status: string };
    expect(result.status).toBe('cut ready');
    expect(calls.some((call) => call[1] === 'graphics')).toBe(false);
  });
});

describe('contentskills_add_graphics', () => {
  const plan = [{ scene: 1, says: 'sirens', effect: 'cop_lights', sound: 'siren' }, { scene: 2, says: 'charts', chart: { items: [['A', 2], ['B', 5]], figures: false } }];

  it('builds the storyboard from the plan and the look, as one spec', async () => {
    const calls: unknown[][] = [];
    const result = (await add.run({ name: 'my-take', theme: 'modern', accent: '#89CFF0', scenes: plan }, context(calls))) as { status: string; graphics: string[]; next: string };
    expect(calls).toEqual([['start', 'graphics', { theme: 'modern', accent: '#89CFF0', scenes: plan }]]);
    expect(result.status).toBe('storyboard ready');
    expect(result.graphics).toEqual(['2 scenes, 2 graphics (1 with a card), 3 effects, 1 transitions.']);
    expect(result.next).toContain('http://web.test/projects/my-take');
  });

  it('says which entry is wrong, so the agent fixes it and calls again', async () => {
    const error = 'scenes[0]: there is no effect "sirens" in modern or the shared library.';
    const result = (await add.run({ name: 'my-take', scenes: [{ scene: 1, effect: 'sirens' }] }, context([], { status: 'failed', error }))) as { status: string; error: string; next: string };
    expect([result.status, result.error]).toEqual(['the plan has a problem', error]);
    expect(result.next).toMatch(/call contentskills_add_graphics again with the whole plan/);
  });

  it('takes a plan only for a project name, and at least one entry', () => {
    expect(Value.Check(add.input, { name: '../x', scenes: plan })).toBe(false);
    expect(Value.Check(add.input, { name: 'my-take', scenes: [] })).toBe(false);
    expect(Value.Check(add.input, { name: 'my-take', scenes: [{ says: 'x' }] })).toBe(false);
    expect(Value.Check(add.input, { name: 'my-take', scenes: plan, request: 'x\u0007' })).toBe(false);
  });
});
