import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Value } from 'typebox/value';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { localTools } from '../src/tools';
import type { ToolContext } from '../src/tools/tool';

const edit = localTools.find((tool) => tool.name === 'contentskills_edit_clip')!;
const add = localTools.find((tool) => tool.name === 'contentskills_add_graphics')!;
const watch = localTools.find((tool) => tool.name === 'contentskills_watch_notes')!;
const ok = <T>(data: T) => ({ ok: true as const, data });
const job = (kind: string, log: string) => ({ id: kind, kind, project: 'p', status: 'succeeded', step: null, error: null, outputs: [], log });

type Scene = { scene: number; idea: string; state: string; problems: string[] };
interface Graphics {
  status?: string;
  error?: string;
  /** The scenes as the project has them after the job. */
  scenes?: Scene[];
  notes?: object[];
  madeAt?: string;
  /** How often a start is refused because something else is at work on the video. */
  busy?: number;
  /** How many times the project's jobs are asked for while one is still drawing the effects. */
  drawing?: number;
  /** The user writes `notes` only after they were asked for this many times. */
  notesAfter?: number;
}
/** An API that records what it is asked, with the first project name taken. */
function fakeApi(calls: unknown[][], graphics: Graphics = {}) {
  let creates = 0;
  let busy = graphics.busy ?? 0;
  let drawing = graphics.drawing ?? 0;
  let quiet = graphics.notesAfter ?? 0;
  const drawn = () => ({ ...job('graphics', '2 scenes, 2 graphics (1 with a card), 3 effects, 1 transitions.'), status: graphics.status ?? 'succeeded', error: graphics.error ?? null });
  const cut = '98s -> 4.5s, 2 scenes, in 1.6 s\n1. 0.0s, words 0-3: Add some sirens.\n2. 2.0s, words 4-7: Add some charts.\nRemoved (repeated take): "x"';
  return {
    marks: {
      list: async () => ok({ marks: quiet-- > 0 ? [] : (graphics.notes ?? []) }),
      update: async (request: { params: { id: string }; body: { status?: string } }) => (calls.push(['note', request.params.id, request.body.status]), ok({})),
    },
    projects: {
      get: async () => ok({ revision: 2, madeAt: graphics.madeAt ?? null, finishedAt: null, scenePlan: { planned: true, active: true, scenes: graphics.scenes ?? [] } }),
      planScenes: async (request: { body: { scenes: unknown } }) => (calls.push(['plan', request.body.scenes]), ok({})),
      create: async (request: { body: { name: string } }) => (calls.push(['create', request.body.name]), creates++ === 0 ? { ok: false as const, error: { code: 'project_name_taken', message: 'taken' } } : ok({})),
    },
    files: {
      createUpload: async (request: { body: { path: string; contentType: string } }) => (calls.push(['upload', request.body.path, request.body.contentType]), ok({ file: { id: 'f1' }, upload: { url: 'http://upload.test/take', method: 'PUT', headers: {} } })),
      completeUpload: async () => (calls.push(['complete']), ok({})),
    },
    jobs: {
      start: async (request: { body: { kind: string; raw?: string; spec?: unknown } }) => {
        if (busy-- > 0) return { ok: false as const, error: { code: 'job_in_progress', message: 'busy' } };
        calls.push(['start', request.body.kind, request.body.raw ?? request.body.spec]);
        if (request.body.kind === 'draft') return ok(job('draft', cut));
        return ok(drawn());
      },
      get: async () => ok(drawn()),
      list: async () => ok({ jobs: drawing-- > 0 ? [{ ...drawn(), status: 'running' }] : [drawn()] }),
    },
    library: {
      listItems: async (request: { params: { slug: string; category: string } }) =>
        ok({ category: {}, items: request.params.category === 'sfx' ? [{ id: 'siren', name: 'Siren', description: null }] : [{ id: request.params.category === 'effects' ? 'cop_lights' : 'coin_rain', name: 'x', description: 'Lights strobe across the person. Options: color.' }] }),
      listTemplates: async () => ok({ templates: [{ id: 'talking-head', inputs: { scenes: 'The plan, written by reading the whole transcript.', word: 'one huge word', effect: 'a full-frame effect by name', only: 'scene by scene', accent: 'a colour', request: 'their words' } }] }),
    },
  };
}
const context = (calls: unknown[][], graphics?: Graphics) => ({ api: fakeApi(calls, graphics), webUrl: 'http://web.test', watchMs: 60 }) as unknown as ToolContext;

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

  it('opens the project page with what the server was given, and opens nothing when it was given nothing', async () => {
    const opened: string[] = [];
    const atThisComputer = { ...context([]), show: (link: string) => void opened.push(link) } as ToolContext;
    const shown = (await edit.run({ file: join(folder, 'My Take.MOV'), graphics: false }, atThisComputer)) as { link: string };
    expect(opened).toEqual([shown.link]);
    await edit.run({ file: join(folder, 'My Take.MOV'), graphics: false, open: false }, atThisComputer);
    expect(opened).toHaveLength(1);
    // Reached from another computer the server has no way to open a window: asking for one changes nothing.
    const fromElsewhere = (await edit.run({ file: join(folder, 'My Take.MOV'), graphics: false, open: true }, context([]))) as { link: string; status: string };
    expect(fromElsewhere.status).toBe('cut ready');
    expect(fromElsewhere.link).toMatch(/^http:\/\/web\.test\/projects\//);
    expect(opened).toHaveLength(1);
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
    expect(calls.slice(2)).toEqual([['upload', 'raw/take.mov', 'video/quicktime'], ['complete'], ['start', 'draft', 'raw/take.mov'], ['start', 'graphics', { theme: 'modern', accent: '#89CFF0', only: [] }]]); // the cut alone, to watch while the agent plans
    expect(result.status).toBe('cut ready: plan the graphics');
    expect(result.link).toBe(`http://web.test/projects/${result.project}`);
    expect(result.scenes).toEqual([{ scene: 1, from: 0, to: 2, said: 'Add some sirens.' }, { scene: 2, from: 2, to: 4.5, said: 'Add some charts.' }]);
    expect(result.look).toEqual({ theme: 'modern', accent: '#89CFF0' });
    expect(result.plan.entry).toMatch(/whole transcript/);
    expect(Object.keys(result.plan.kinds)).toEqual(['word', 'effect']); // the look and "only" are not kinds of entry
    expect(result.plan.effects).toEqual(['cop_lights: Lights strobe across the person. Options: color.', 'coin_rain: Lights strobe across the person. Options: color.', 'coin_rain: Lights strobe across the person. Options: color.']); // what to fill in, not the samples
    expect(result.plan.sounds).toEqual(['siren']);
    expect(result.next).toContain(`contentskills_add_graphics. The first call: "name": "${result.project}"`);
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

  const scene = (n: number, state: string, problems: string[] = []): Scene => ({ scene: n, idea: `Idea ${n}`, state, problems });
  type Answer = { status: string; next: string; done: object[]; waiting: object[]; notes?: object[]; error?: string };

  it('fills in only the scenes it was sent, says the plan first, and names the next scene', async () => {
    const calls: unknown[][] = [], ideas = [{ scene: 1, idea: 'Police lights' }, { scene: 2, idea: 'Bars grow' }], first = [plan[0]!];
    const result = (await add.run({ name: 'my-take', theme: 'modern', plan: ideas, scenes: first }, context(calls, { scenes: [scene(1, 'ready'), scene(2, 'working'), scene(3, 'ready')] }))) as Answer;
    expect(calls).toEqual([['plan', ideas], ['start', 'graphics', { theme: 'modern', scenes: first, only: [1] }]]);
    expect(result).toMatchObject({ status: 'in the video', done: [{ scene: 1, state: 'ready' }], waiting: [{ scene: 2, idea: 'Idea 2' }] });
    expect(result.next).toContain('scene 2 ("Idea 2")');
    expect(result.next).not.toContain('Make the video');
  });

  it('puts what the check found and what the user wrote before the next scene', async () => {
    const note = { id: 'm1', kind: 'change', status: 'open', start: 1, end: 2, note: 'bigger', section: 'scene-1' };
    const result = (await add.run({ name: 'my-take', scenes: [{ scene: 1, word: 'HI' }] }, context([], { scenes: [scene(1, 'fix', ['captions on the face. Fix: move them']), scene(2, 'waiting')], notes: [note, { ...note, id: 'm2', status: 'done' }] }))) as Answer;
    expect(result.done).toEqual([{ scene: 1, state: 'fix', problems: ['captions on the face. Fix: move them'] }]);
    expect(result.notes).toEqual([{ id: 'm1', kind: 'change', from: 1, to: 2, section: 'scene-1', note: 'bigger' }]);
    expect(result.next.indexOf('notes')).toBeLessThan(result.next.indexOf('Scene 1 is in the video, but'));
    expect(result.next.indexOf('Scene 1 is in the video, but')).toBeLessThan(result.next.indexOf('scene 2'));
  });

  it('leaves making the video to the user when every scene is in', async () => {
    const calls: unknown[][] = [];
    const result = (await add.run({ name: 'my-take', scenes: plan }, context(calls, { scenes: [scene(1, 'ready'), scene(2, 'ready')] }))) as Answer;
    expect(calls).toEqual([['start', 'graphics', { scenes: plan, only: [1, 2] }]]);
    expect(result.next).toMatch(/http:\/\/web\.test\/projects\/my-take and stop.*Only they can click it: do not start "make"/);
  });

  it('asks for every scene that is left in one call, twelve at most', async () => {
    const few = (await add.run({ name: 'my-take', scenes: [{ scene: 1, word: 'HI' }] }, context([], { scenes: [scene(1, 'ready'), scene(2, 'working'), scene(3, 'waiting'), scene(4, 'waiting')] }))) as Answer;
    expect(few.next).toContain('scenes 2 to 4: one call to contentskills_add_graphics with "name": "my-take" and the entries of all 3 together.');
    expect(few.next).toContain('search no files');
    const many = (await add.run({ name: 'my-take', scenes: [{ scene: 1, word: 'HI' }] }, context([], { scenes: [scene(1, 'ready'), ...Array.from({ length: 14 }, (_, i) => scene(i + 2, 'waiting'))] }))) as Answer;
    expect(many.next).toContain('scenes 2 to 13');
    expect(many.next).toContain('all 12 together (the 2 after them go in the call after that)');
    const apart = (await add.run({ name: 'my-take', scenes: [{ scene: 1, word: 'HI' }] }, context([], { scenes: [scene(1, 'ready'), scene(2, 'waiting'), scene(3, 'ready'), scene(5, 'waiting')] }))) as Answer;
    expect(apart.next).toContain('scenes 2 and 5: one call to contentskills_add_graphics with "name": "my-take" and the entries of both together.');
  });

  it('has the agent wait for notes while the effects of the last scenes are drawn', async () => {
    const result = (await add.run({ name: 'my-take', scenes: plan }, context([], { scenes: [scene(1, 'ready'), scene(2, 'ready')], drawing: 1 }))) as Answer;
    expect(result.next).toContain('call contentskills_watch_notes {"name": "my-take"} now');
    expect(result.next).not.toContain('ready to watch');
  });

  it('has a video that was made before brought up to date', async () => {
    const result = (await add.run({ name: 'my-take', scenes: [{ scene: 2, word: 'HI' }] }, context([], { scenes: [scene(1, 'ready'), scene(2, 'ready')], madeAt: '2026-01-01T00:00:00.000Z' }))) as Answer;
    expect(result.next).toContain('"kind": "make"');
  });

  it('waits for what else is at work on the video', async () => {
    const calls: unknown[][] = [];
    await add.run({ name: 'my-take', scenes: [{ scene: 1, word: 'HI' }] }, context(calls, { scenes: [scene(1, 'ready')], busy: 1 }));
    expect(calls).toHaveLength(1);
  });

  it('says which entry is wrong, so the agent fixes it and calls again', async () => {
    const error = 'scenes[0]: there is no effect "sirens" in modern or the shared library.';
    const result = (await add.run({ name: 'my-take', scenes: [{ scene: 1, effect: 'sirens' }] }, context([], { status: 'failed', error, scenes: [scene(1, 'waiting')] }))) as Answer;
    expect([result.status, result.error]).toEqual(['nothing was added', error]);
    expect(result.next).toMatch(/send scene 1 again/);
  });

  it('takes a plan only for a project name, and at least one entry', () => {
    expect(Value.Check(add.input, { name: '../x', scenes: plan })).toBe(false);
    expect(Value.Check(add.input, { name: 'my-take', scenes: [] })).toBe(false);
    expect(Value.Check(add.input, { name: 'my-take', scenes: [{ says: 'x' }] })).toBe(false);
    expect(Value.Check(add.input, { name: 'my-take', scenes: plan, request: 'x\u0007' })).toBe(false);
  });
});

describe('contentskills_watch_notes', () => {
  const scene = (n: number, state: string): Scene => ({ scene: n, idea: `Idea ${n}`, state, problems: [] });
  const note = { id: 'm1', kind: 'change', status: 'open', start: 5, end: 6, note: 'make the word red', section: 'scene-2' };
  type Answer = { status: string; next: string; notes?: object[] };

  it('answers with a note the moment the user leaves one, and has the agent come back after it', async () => {
    const result = (await watch.run({ name: 'my-take' }, context([], { scenes: [scene(1, 'ready'), scene(2, 'ready')], notes: [note], notesAfter: 2, drawing: 99 }))) as Answer;
    expect(result.status).toBe('the user left notes');
    expect(result.notes).toEqual([{ id: 'm1', kind: 'change', from: 5, to: 6, section: 'scene-2', note: 'make the word red' }]);
    expect(result.next).toMatch(/contentskills_add_graphics.*contentskills_update_note.*call contentskills_watch_notes \{"name": "my-take"\} again/);
  });

  it('marks a note as with the agent when it hands it over, so the page can say it was picked up', async () => {
    const calls: unknown[][] = [];
    await watch.run({ name: 'my-take' }, context(calls, { scenes: [scene(1, 'ready'), scene(2, 'ready')], notes: [note], drawing: 99 }));
    expect(calls.filter(([what]) => what === 'note')).toEqual([['note', 'm1', 'in-progress']]);
  });

  it('keeps handing over a note the agent has but did not finish, with the picture the user saw', async () => {
    const calls: unknown[][] = [];
    const held = { ...note, status: 'in-progress', shots: ['review-shots/5.20s-1.jpg'] };
    const result = (await watch.run({ name: 'my-take' }, context(calls, { scenes: [scene(1, 'ready'), scene(2, 'ready')], notes: [held, { ...note, id: 'm2', status: 'done' }], drawing: 99 }))) as Answer;
    expect(result.notes).toEqual([{ id: 'm1', kind: 'change', from: 5, to: 6, section: 'scene-2', note: 'make the word red', shots: ['review-shots/5.20s-1.jpg'] }]);
    expect(result.next).toContain('review-shots/');
    // It was marked before: nothing to mark again.
    expect(calls.filter(([what]) => what === 'note')).toEqual([]);
  });

  it('says to call again while the effects are still being drawn and nothing was written', async () => {
    const result = (await watch.run({ name: 'my-take' }, context([], { scenes: [scene(1, 'ready')], drawing: 99 }))) as Answer;
    expect(result.status).toBe('still drawing');
    expect(result.next).toContain('contentskills_watch_notes {"name": "my-take"} again now');
  });

  it('sends the user to the page when everything is drawn, and leaves making the video to them', async () => {
    const result = (await watch.run({ name: 'my-take' }, context([], { scenes: [scene(1, 'ready'), scene(2, 'ready')], drawing: 2 }))) as Answer;
    expect(result.status).toBe('drawn');
    expect(result.next).toMatch(/ready to watch at http:\/\/web\.test\/projects\/my-take and stop.*do not start "make"/);
  });

  it('takes only a project name', () => {
    expect(Value.Check(watch.input, { name: '../x' })).toBe(false);
    expect(Value.Check(watch.input, { name: 'my-take', scenes: [] })).toBe(false);
    expect(Value.Check(watch.input, { name: 'my-take' })).toBe(true);
  });
});
