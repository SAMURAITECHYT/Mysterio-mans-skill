import type { Db } from '@contentskills/db';
import { startTestDatabase } from '@contentskills/db/testing';
import { sceneKey, windowsOf } from '@contentskills/engine/scenes';
import { sealSecret } from '@contentskills/shared';
import { createMemoryStorage, storageKey, type MemoryStorage } from '@contentskills/storage';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PipelineCommand } from '../src/commands';
import { pipelineEnv, type RunCommand } from '../src/run-command';
import { commandsFor, isQuickKind } from '../src/commands';
import { runJob, timingsReport, type FirstVideoReport, type JobDeps } from '../src/run-job';

const USER = '7b0b6a7e-5d1c-4a0e-9a53-0d6c3a1f2b10';
let db: Db;
let storage: MemoryStorage;
let pipelineDir: string;
let projectId: string;
/** What the fake pipeline was asked to run, and what it saw on disk. */
let ran: { command: PipelineCommand; env: Record<string, string>; seen: Record<string, string | null> }[] = [];
let behaviour: (dir: string) => number = () => 0;

const runCommand: RunCommand = async (command, { pipelineDir: root, onOutput, env = {} }) => {
  const dir = join(root, 'projects/video');
  const read = (path: string) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null);
  ran.push({
    command,
    env,
    seen: {
      settings: env.CONTENTSKILLS_SETTINGS ? read(env.CONTENTSKILLS_SETTINGS.replace(`${root}/`, '')) : null,
      style: read('style/profile.json'),
      review: read('projects/video/review.json'),
      spec: read('projects/video/template-spec.json'),
      storyboard: read('projects/video/storyboard.json'),
      approval: read('projects/video/approval.json'),
      asset: read('projects/video/assets/photo.jpg'),
      brandTheme: read('library/themes/my-brand/theme.json'),
      brandPiece: read('library/themes/my-brand/overlays/pieces/card.js'),
    },
  });
  onOutput(`\n— Combine\nrendering ${root}/projects/video/out/cut.mp4\n`);
  return behaviour(dir);
};

const deps = (): JobDeps => ({ db, storage, pipelineDir, cacheDir: join(pipelineDir, '.worker-cache'), runCommand, builtinThemes: new Set(['glass']), log: { info: () => {}, error: () => {} } });

async function queueJob(kind: 'make' | 'stills' | 'footage' | 'trim' | 'patch' | 'template' | 'clip' | 'style' | 'graphics' | 'preview' | 'thumbnails', input: Record<string, unknown> = {}) {
  await db.updateTable('jobs').set({ status: 'failed' }).where('status', 'in', ['queued', 'running']).execute();
  const project = await db.selectFrom('projects').select(['revision', 'storyboard', 'plan']).where('id', '=', projectId).executeTakeFirstOrThrow();
  // As the API does on every save: the storyboard of this revision, kept for the job to run.
  await db
    .insertInto('project_revisions')
    .values({ project_id: projectId, revision: project.revision, storyboard: JSON.stringify(project.storyboard), plan: project.plan ? JSON.stringify(project.plan) : null, source: 'api' })
    .onConflict((conflict) => conflict.columns(['project_id', 'revision']).doUpdateSet({ storyboard: JSON.stringify(project.storyboard), plan: project.plan ? JSON.stringify(project.plan) : null }))
    .execute();
  const job = await db.insertInto('jobs').values({ owner_id: USER, project_id: projectId, kind, revision: project.revision, input: JSON.stringify(input) }).returning('id').executeTakeFirstOrThrow();
  ran = [];
  return job.id;
}
const jobRow = (id: string) => db.selectFrom('jobs').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

beforeAll(async () => {
  ({ db } = await startTestDatabase());
  storage = createMemoryStorage();
  // A stand-in for the pipeline checkout: one built-in theme with one piece.
  pipelineDir = mkdtempSync(join(tmpdir(), 'pipeline-'));
  mkdirSync(join(pipelineDir, 'library/themes/glass/overlays/pieces'), { recursive: true });
  writeFileSync(join(pipelineDir, 'library/themes/glass/theme.json'), JSON.stringify({ id: 'glass', title: 'Glass', colors: { azure: '#3D7BFF', mint: '#6FE3C4' }, look: { accent: '#3D7BFF', head: 'Inter Tight' }, fonts: { head: 'Inter Tight', mono: 'DM Mono' } }));
  writeFileSync(join(pipelineDir, 'library/themes/glass/overlays/pieces/card.js'), 'export const piece = 1;');

  await db.insertInto('users').values({ id: USER, email: 'a@example.com' }).execute();
  await db.insertInto('themes').values({ owner_id: USER, slug: 'my-brand', title: 'My brand', extends: 'glass', manifest: JSON.stringify({ colors: { azure: '#FF0066' }, look: { accent: '#FF0066' }, fonts: { head: 'Sora' } }) }).execute();
  const project = await db
    .insertInto('projects')
    .values({ owner_id: USER, name: 'video', storyboard: JSON.stringify({ title: 'Hi', theme: 'my-brand', shots: [] }) })
    .returning('id')
    .executeTakeFirstOrThrow();
  projectId = project.id;

  const key = storageKey(USER, projectId, 'assets/photo.jpg');
  storage.put(key, 'the photo');
  await db.insertInto('files').values({ owner_id: USER, project_id: projectId, path: 'assets/photo.jpg', role: 'upload', storage_key: key, status: 'ready' }).execute();
});

afterAll(async () => {
  await db.destroy();
  rmSync(pipelineDir, { recursive: true, force: true });
});

describe('a render job', () => {
  it('gives the pipeline the project from the database and storage, runs it, and keeps what it made', async () => {
    behaviour = (dir) => {
      mkdirSync(join(dir, 'out/review'), { recursive: true });
      mkdirSync(join(dir, '.cache/frames'), { recursive: true });
      writeFileSync(join(dir, 'out/review/01-hook.jpg'), 'a still');
      writeFileSync(join(dir, 'out/.make.lock'), 'lock');
      writeFileSync(join(dir, '.cache/frames/f1.jpg'), 'frame');
      return 0;
    };
    const id = await queueJob('stills');
    await runJob(deps(), id);

    expect(ran.map((entry) => `${entry.command.script} ${entry.command.args.join(' ')}`)).toEqual(['stills.mjs video']);
    expect(JSON.parse(ran[0]!.seen.storyboard!)).toEqual({ title: 'Hi', theme: 'my-brand', shots: [] });
    expect(ran[0]!.seen.asset).toBe('the photo');
    // Not approved, so the pipeline is given no approval and would refuse a final make.
    expect(ran[0]!.seen.approval).toBeNull();

    const job = await jobRow(id);
    expect(job).toMatchObject({ status: 'succeeded', error: null, step: null, result: { files: ['out/review/01-hook.jpg'] } });
    // Paths on the worker's own disk are not shown to the user.
    expect(job.log).toContain('rendering out/cut.mp4');
    expect(job.log).not.toContain(pipelineDir);

    // The still is in storage and recorded; the upload was not re-uploaded; scratch was not kept.
    expect(storage.read(storageKey(USER, projectId, 'out/review/01-hook.jpg'))?.toString()).toBe('a still');
    const files = await db.selectFrom('files').select(['path', 'role']).where('project_id', '=', projectId).orderBy('path').execute();
    expect(files).toEqual([{ path: 'assets/photo.jpg', role: 'upload' }, { path: 'out/review/01-hook.jpg', role: 'output' }]);
    expect(storage.keys().some((key) => key.includes('.cache') || key.includes('.make.lock') || key.endsWith('storyboard.json'))).toBe(false);
  });

  it('ends the log with how long each step took, only where that is asked for', async () => {
    behaviour = () => 0;
    const plain = await queueJob('stills');
    await runJob(deps(), plain);
    expect((await jobRow(plain)).log).not.toContain('— Timings');

    const timed = await queueJob('stills');
    await runJob({ ...deps(), timings: true }, timed);
    const lines = (await jobRow(timed)).log!.split('— Timings\n')[1]!.trimEnd().split('\n').map((line) => line.trim().replace(/^[\d.]+ s {2}/, ''));
    // The wait, the worker's own steps and the stage the pipeline announced ("— Combine"), in order.
    expect(lines).toEqual(['waited in line', 'Getting the project ready', expect.any(String), 'Combine', 'Saving what was made', 'in all']);

    expect(timingsReport([{ name: 'Narrate', at: 1000 }, { name: 'Combine', at: 3500 }], 9500, 250)).toBe('\n— Timings\n   0.3 s  waited in line\n   2.5 s  Narrate\n   6.0 s  Combine\n   8.5 s  in all\n');
  });

  it('draws the user’s own theme: the parent’s pieces with their colours, gone again afterwards', async () => {
    const theme = JSON.parse(ran[0]!.seen.brandTheme!);
    expect(theme).toMatchObject({ id: 'my-brand', title: 'My brand', colors: { azure: '#FF0066', mint: '#6FE3C4' }, look: { accent: '#FF0066', head: 'Inter Tight' }, fonts: { head: 'Sora', mono: 'DM Mono' } });
    expect(ran[0]!.seen.brandPiece).toBe('export const piece = 1;');

    expect(readdirSync(join(pipelineDir, 'library/themes'))).toEqual(['glass']);
    expect(existsSync(join(pipelineDir, 'projects/video'))).toBe(false);
    // The frame cache is kept on this machine for the project's next job.
    expect(existsSync(join(pipelineDir, '.worker-cache', projectId, 'frames/f1.jpg'))).toBe(true);
  });

  it('hands an approved storyboard’s sign-off to the pipeline, and marks the first video as made', async () => {
    await db.updateTable('projects').set({ approved_revision: 1, approved_at: new Date() }).where('id', '=', projectId).execute();
    behaviour = (dir) => {
      // Earlier outputs and the frame cache are back in place for this job.
      if (!existsSync(join(dir, 'out/review/01-hook.jpg')) || !existsSync(join(dir, '.cache/frames/f1.jpg'))) return 9;
      writeFileSync(join(dir, 'out/cut.mp4'), 'the video');
      return 0;
    };
    const id = await queueJob('make');
    await runJob(deps(), id);

    const approval = JSON.parse(ran[0]!.seen.approval!);
    expect(approval.storyboard).toBe(createHash('sha256').update(ran[0]!.seen.storyboard!).digest('hex'));
    expect(await jobRow(id)).toMatchObject({ status: 'succeeded', result: { files: ['out/cut.mp4'] } });
    const project = await db.selectFrom('projects').select('made_at').where('id', '=', projectId).executeTakeFirstOrThrow();
    expect(project.made_at).not.toBeNull();
  });

  it('keeps the video and says why when the pipeline fails', async () => {
    behaviour = (dir) => {
      writeFileSync(join(dir, 'out/cut.mp4'), 'a video that failed its quality check');
      return 1;
    };
    const id = await queueJob('make');
    await runJob(deps(), id);
    const job = await jobRow(id);
    expect(job.status).toBe('failed');
    expect(job.error).toContain('rendering out/cut.mp4');
    // The video that was there before this make is kept beside the new one, as an earlier version.
    expect(job.result).toEqual({ files: ['out/cut-v1.mp4', 'out/cut.mp4'] });
    expect(storage.read(storageKey(USER, projectId, 'out/cut.mp4'))?.toString()).toBe('a video that failed its quality check');
    // The video exists, so the project counts as made even though the check failed.
    expect((await db.selectFrom('projects').select('made_at').where('id', '=', projectId).executeTakeFirstOrThrow()).made_at).not.toBeNull();
  });

  it('saves a storyboard the job rewrote as a new revision, unless the user edited it meanwhile', async () => {
    behaviour = (dir) => {
      writeFileSync(join(dir, 'storyboard.json'), JSON.stringify({ title: 'Starter', theme: 'glass', footage: { file: 'footage.mp4' } }));
      return 0;
    };
    await runJob(deps(), await queueJob('footage'));
    let project = await db.selectFrom('projects').select(['revision', 'storyboard']).where('id', '=', projectId).executeTakeFirstOrThrow();
    expect(project).toMatchObject({ revision: 2, storyboard: { title: 'Starter' } });
    const history = await db.selectFrom('project_revisions').select(['revision', 'source']).where('project_id', '=', projectId).where('source', '=', 'worker').execute();
    expect(history).toEqual([{ revision: 2, source: 'worker' }]);

    behaviour = (dir) => {
      writeFileSync(join(dir, 'storyboard.json'), JSON.stringify({ title: 'From the job' }));
      return 0;
    };
    const id = await queueJob('footage');
    const racing: RunCommand = async (command, options) => {
      await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'From the user' }), revision: 3 }).where('id', '=', projectId).execute();
      return runCommand(command, options);
    };
    await runJob({ ...deps(), runCommand: racing }, id);
    project = await db.selectFrom('projects').select(['revision', 'storyboard']).where('id', '=', projectId).executeTakeFirstOrThrow();
    expect(project).toMatchObject({ revision: 3, storyboard: { title: 'From the user' } });
  });

  it('leaves a project with no storyboard without a file, so the pipeline writes its starter one', async () => {
    await db.updateTable('projects').set({ storyboard: '{}', revision: 10 }).where('id', '=', projectId).execute();
    behaviour = (dir) => {
      if (existsSync(join(dir, 'storyboard.json'))) return 7;
      writeFileSync(join(dir, 'storyboard.json'), JSON.stringify({ title: 'video', theme: 'glass', footage: { file: 'footage.mp4' } }));
      return 0;
    };
    const id = await queueJob('footage');
    await runJob(deps(), id);
    expect((await jobRow(id)).status).toBe('succeeded');
    const project = await db.selectFrom('projects').select(['revision', 'storyboard']).where('id', '=', projectId).executeTakeFirstOrThrow();
    expect(project).toMatchObject({ revision: 11, storyboard: { title: 'video', footage: { file: 'footage.mp4' } } });
  });

  it('gives the pipeline the owner’s settings and style for the job only', async () => {
    await db.updateTable('users').set({ settings: JSON.stringify({ me: { handle: 'ada' } }), style: JSON.stringify({ colors: { accent: '#FFD23F' } }) }).where('id', '=', USER).execute();
    behaviour = () => 0;
    await runJob(deps(), await queueJob('stills'));
    expect(JSON.parse(ran[0]!.seen.settings!)).toEqual({ me: { handle: 'ada' } });
    expect(JSON.parse(ran[0]!.seen.style!)).toEqual({ colors: { accent: '#FFD23F' } });
    // Neither is left behind for the next user's job on this machine.
    expect(existsSync(ran[0]!.env.CONTENTSKILLS_SETTINGS!)).toBe(false);
    expect(existsSync(join(pipelineDir, 'style/profile.json'))).toBe(false);
  });

  it('hands the user’s notes to the pipeline and carries back what a trim or patch did to them', async () => {
    await db.insertInto('review_marks').values([
      { project_id: projectId, number: 1, start_seconds: 10, end_seconds: 12, note: 'bigger chart' },
      { project_id: projectId, number: 2, start_seconds: 20, end_seconds: 22, note: 'cut this' },
    ]).execute();
    behaviour = (dir) => {
      const review = JSON.parse(readFileSync(join(dir, 'review.json'), 'utf8'));
      review.marks[0].status = 'done';
      review.marks[0].reply = 'made it bigger';
      review.marks[1].start = 18.5;
      review.marks[1].end = 20.5;
      // A job must not be able to invent a note or break one.
      review.marks.push({ id: 'm9', start: 1, end: 2, note: 'made up' }, { id: 'm1', start: 5, end: 1 });
      writeFileSync(join(dir, 'review.json'), JSON.stringify(review));
      return 0;
    };
    await runJob(deps(), await queueJob('trim', { cuts: [{ start: 3.2, end: 3.45 }, { start: 12, end: 12.2 }] }));

    expect(ran[0]!.command).toMatchObject({ script: 'trim.mjs', args: ['video', '--cut', '3.2-3.45,12-12.2'] });
    expect(JSON.parse(ran[0]!.seen.review!).marks.map((mark: { id: string; note: string }) => [mark.id, mark.note])).toEqual([['m1', 'bigger chart'], ['m2', 'cut this']]);
    const marks = await db.selectFrom('review_marks').select(['number', 'status', 'reply', 'start_seconds', 'end_seconds']).where('project_id', '=', projectId).orderBy('number').execute();
    expect(marks).toEqual([
      { number: 1, status: 'done', reply: 'made it bigger', start_seconds: 10, end_seconds: 12 },
      { number: 2, status: 'open', reply: '', start_seconds: 18.5, end_seconds: 20.5 },
    ]);
    // review.json is the database's, not a project file.
    expect(storage.keys().some((key) => key.endsWith('review.json'))).toBe(false);
  });

  it('runs the other pipeline commands with the arguments they take', async () => {
    behaviour = () => 0;
    await runJob(deps(), await queueJob('patch', { section: 'hook', label: 'bigger chart', marks: ['m1', 'm2'] }));
    expect(ran[0]!.command.args).toEqual(['video', 'hook', '--label', 'bigger chart', '--marks', 'm1,m2']);

    await runJob(deps(), await queueJob('template', { template: 'watchlist', spec: { title: 'Five videos', items: [] } }));
    expect(ran[0]!.command).toMatchObject({ script: 'template.mjs', args: ['watchlist', 'projects/video/template-spec.json', 'video'] });
    expect(JSON.parse(ran[0]!.seen.spec!)).toEqual({ title: 'Five videos', items: [] });
    expect(storage.keys().some((key) => key.endsWith('template-spec.json'))).toBe(false);
  });

  it('keeps a shortlist of thumbnail frames, and no frame of the longer one it replaces', async () => {
    /** Stands in for thumbnails.mjs: a new folder in place of the old one, with this many frames. */
    const shortlist = (frames: number) => (dir: string) => {
      rmSync(join(dir, 'out/thumbnails'), { recursive: true, force: true });
      mkdirSync(join(dir, 'out/thumbnails'), { recursive: true });
      for (let n = 1; n <= frames; n++) writeFileSync(join(dir, `out/thumbnails/0${n}.jpg`), `frame ${n} of ${frames}`);
      writeFileSync(join(dir, 'out/thumbnails/sheet.jpg'), `sheet of ${frames}`);
      writeFileSync(join(dir, 'out/thumbnails/thumbnails.json'), JSON.stringify({ frames }));
      return 0;
    };
    const stored = async () => (await db.selectFrom('files').select('path').where('project_id', '=', projectId).where('path', 'like', 'out/thumbnails/%').orderBy('path').execute()).map((file) => file.path.slice('out/thumbnails/'.length));
    const inStorage = () => storage.keys().filter((key) => key.includes('/out/thumbnails/')).map((key) => key.split('/').pop()).sort();
    const others = async () => (await db.selectFrom('files').select('path').where('project_id', '=', projectId).where('path', 'not like', 'out/thumbnails/%').orderBy('path').execute()).map((file) => file.path);

    behaviour = shortlist(3);
    const first = await queueJob('thumbnails', { count: 12 });
    await runJob(deps(), first);
    expect(ran.map((entry) => `${entry.command.script} ${entry.command.args.join(' ')}`)).toEqual(['thumbnails.mjs video --count 12']);
    expect(await jobRow(first)).toMatchObject({ status: 'succeeded', result: { files: ['01.jpg', '02.jpg', '03.jpg', 'sheet.jpg', 'thumbnails.json'].map((name) => `out/thumbnails/${name}`) } });
    expect(await stored()).toEqual(['01.jpg', '02.jpg', '03.jpg', 'sheet.jpg', 'thumbnails.json']);
    const before = await others();

    // Fewer frames the second time: number 3 of the first run must not be offered as a frame of this one.
    behaviour = shortlist(2);
    const second = await queueJob('thumbnails', { count: 4 });
    await runJob(deps(), second);
    expect((await jobRow(second)).result).toEqual({ files: ['01.jpg', '02.jpg', 'sheet.jpg', 'thumbnails.json'].map((name) => `out/thumbnails/${name}`) });
    expect(await stored()).toEqual(['01.jpg', '02.jpg', 'sheet.jpg', 'thumbnails.json']);
    expect(inStorage()).toEqual(['01.jpg', '02.jpg', 'sheet.jpg', 'thumbnails.json']);
    expect(await storage.readText(storageKey(USER, projectId, 'out/thumbnails/01.jpg'))).toBe('frame 1 of 2');
    // Nothing else of the project goes with it.
    expect(await others()).toEqual(before);

    // A run that fails, whatever it left of the folder, leaves the stored shortlist alone.
    behaviour = (dir) => (rmSync(join(dir, 'out/thumbnails'), { recursive: true, force: true }), 1);
    await runJob(deps(), await queueJob('thumbnails'));
    expect(await stored()).toEqual(['01.jpg', '02.jpg', 'sheet.jpg', 'thumbnails.json']);
  });

  it('captures a page and measures a reel, keeping the measured style in the project', async () => {
    behaviour = () => 0;
    await runJob(deps(), await queueJob('clip', { url: 'https://example.com/a', source: 'nature', quotes: ['the key sentence'] }));
    expect(ran[0]!.command).toMatchObject({ script: 'clip.mjs', args: ['video', 'https://example.com/a', '--name', 'nature', '--quote', 'the key sentence'] });

    behaviour = () => {
      mkdirSync(join(pipelineDir, 'style/references/measured'), { recursive: true });
      writeFileSync(join(pipelineDir, 'style/references/measured/style.json'), '{"pace":{"cutsPerMinute":40}}');
      return 0;
    };
    const id = await queueJob('style', { reel: 'assets/reel.mp4' });
    await runJob(deps(), id);
    expect(ran[0]!.command.args).toEqual(['from', 'projects/video/assets/reel.mp4', '--name', 'measured']);
    expect((await jobRow(id)).result).toEqual({ files: ['style-reference/style.json'] });
    expect(existsSync(join(pipelineDir, 'style/references/measured'))).toBe(false);
  });

  it('gives the pipeline the owner’s own ElevenLabs key, and only for a job that uses that voice', async () => {
    const secretsKey = Buffer.alloc(32, 9).toString('base64');
    await db.insertInto('user_secrets').values({ user_id: USER, name: 'elevenlabs', sealed: sealSecret('el-user-key-1234', secretsKey), hint: '1234' }).execute();
    behaviour = () => 0;
    const withKey = { ...deps(), secretsKey };
    await runJob(withKey, await queueJob('stills'));
    expect(ran[0]!.env.ELEVENLABS_API_KEY).toBeUndefined();

    await db.updateTable('users').set({ settings: JSON.stringify({ voice: { provider: 'elevenlabs' } }) }).where('id', '=', USER).execute();
    await runJob(withKey, await queueJob('stills'));
    expect(ran[0]!.env.ELEVENLABS_API_KEY).toBe('el-user-key-1234');

    // A worker holding a different sealing key cannot open it, and passes nothing on.
    await runJob({ ...deps(), secretsKey: Buffer.alloc(32, 1).toString('base64') }, await queueJob('stills'));
    expect(ran[0]!.env.ELEVENLABS_API_KEY).toBeUndefined();
    await db.updateTable('users').set({ settings: '{}' }).where('id', '=', USER).execute();
  });

  it('puts the theme’s own font, piece and shader where the renderer and the checker look for them', async () => {
    const theme = await db.selectFrom('themes').select('id').where('slug', '=', 'my-brand').executeTakeFirstOrThrow();
    const add = async (kind: 'font' | 'piece' | 'shader', category: string, itemId: string, fileName: string, meta: object, body: string, status: 'ready' | 'pending' = 'ready') => {
      const key = `users/${USER}/themes/${theme.id}/${category}/${fileName}`;
      storage.put(key, body);
      await db.insertInto('theme_files').values({ theme_id: theme.id, owner_id: USER, kind, category, item_id: itemId, name: kind === 'font' ? 'Sora' : 'My card', meta: JSON.stringify(meta), file_name: fileName, storage_key: key, status }).execute();
    };
    await add('font', 'fonts', 'sora', 'Sora-Variable.ttf', { family: 'Sora', weights: [100, 800] }, 'font bytes');
    await add('piece', 'overlays', 'my-card', 'my-card.js', {}, 'export const mine = 1;');
    await add('piece', 'overlays', 'unfinished', 'unfinished.js', {}, 'x', 'pending');
    await add('shader', 'transitions', 'ink_wipe', 'ink_wipe.glsl', {}, 'vec3 transition(vec2 uv) { return getB(uv); } // """ \'\'\' not python');
    writeFileSync(join(pipelineDir, 'library/themes/glass/overlays/catalog.json'), JSON.stringify({ id: 'overlays', items: [{ id: 'card', piece: 'overlays/card' }] }));
    mkdirSync(join(pipelineDir, 'library/themes/glass/transitions'), { recursive: true });
    writeFileSync(join(pipelineDir, 'library/themes/glass/transitions/theme_transitions.py'), "HELPERS = '// helpers\\n'\nPIXEL = {'own': HELPERS + 'vec3 transition(vec2 uv) { return getA(uv); }'}\n");
    await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'Hi', theme: 'my-brand', shots: [] }) }).where('id', '=', projectId).execute();

    let seen: Record<string, string | null> = {};
    const enginePath = join(pipelineDir, 'engine-copy.py');
    behaviour = () => {
      // Keep a copy of the generated engine file with its shader beside it, to run after the job has cleaned up.
      mkdirSync(join(pipelineDir, 'custom'), { recursive: true });
      writeFileSync(enginePath, readFileSync(join(pipelineDir, 'library/themes/my-brand/transitions/theme_transitions.py')));
      writeFileSync(join(pipelineDir, 'custom/ink_wipe.glsl'), readFileSync(join(pipelineDir, 'library/themes/my-brand/transitions/custom/ink_wipe.glsl')));
      const read = (path: string) => (existsSync(join(pipelineDir, 'library/themes/my-brand', path)) ? readFileSync(join(pipelineDir, 'library/themes/my-brand', path), 'utf8') : null);
      seen = {
        glsl: read('transitions/custom/ink_wipe.glsl'),
        engine: read('transitions/theme_transitions.py'),
        transitions: read('transitions/catalog.json'),
        font: read('fonts/files/Sora-Variable.ttf'),
        fonts: read('fonts/catalog.json'),
        piece: read('overlays/pieces/my-card.js'),
        overlays: read('overlays/catalog.json'),
        pending: read('overlays/pieces/unfinished.js'),
      };
      return 0;
    };
    await runJob(deps(), await queueJob('stills'));

    expect(seen.font).toBe('font bytes');
    expect(JSON.parse(seen.fonts!).items).toEqual([{ id: 'sora', family: 'Sora', file: 'files/Sora-Variable.ttf', group: 'Yours', weights: [100, 800] }]);
    expect(seen.piece).toBe('export const mine = 1;');
    expect(JSON.parse(seen.overlays!).items.map((item: { piece: string }) => item.piece)).toEqual(['overlays/card', 'overlays/my-card']);
    expect(seen.pending).toBeNull();

    // The shader stays a file of its own; the engine's Python gains only a fixed loader, never the user's text.
    expect(seen.glsl).toContain('vec3 transition(vec2 uv)');
    expect(seen.engine).toContain("PIXEL = {'own'");
    expect(seen.engine).toContain(".glob('*.glsl')");
    expect(seen.engine).not.toContain('not python');
    expect(JSON.parse(seen.transitions!).items).toEqual([{ id: 'ink_wipe', name: 'My card', group: 'Yours', description: '' }]);
    // The loader really gives the engine both the parent's transition and the user's, with the theme's helpers.
    const python = spawnSync('python3', ['-c', `import runpy,sys,json; m=runpy.run_path(sys.argv[1]); print(json.dumps(m['PIXEL']))`, enginePath], { encoding: 'utf8' });
    if (python.status === 0) {
      const pixel = JSON.parse(python.stdout) as Record<string, string>;
      expect(Object.keys(pixel)).toEqual(['own', 'ink_wipe']);
      expect(pixel.ink_wipe).toMatch(/^\/\/ helpers\nvec3 transition/);
    }
    // The built-in theme it was copied from is untouched.
    expect(JSON.parse(readFileSync(join(pipelineDir, 'library/themes/glass/overlays/catalog.json'), 'utf8')).items).toHaveLength(1);
    expect(readFileSync(join(pipelineDir, 'library/themes/glass/transitions/theme_transitions.py'), 'utf8')).not.toContain('glob');
  });

  it('leaves out the theme’s own files that would run inside the pipeline itself, unless this worker allows them', async () => {
    const theme = await db.selectFrom('themes').select('id').where('slug', '=', 'my-brand').executeTakeFirstOrThrow();
    // Rows as a service that allowed them would have stored them.
    const add = async (kind: 'captions' | 'effects', itemId: string, fileName: string, body: string) => {
      const key = `users/${USER}/themes/${theme.id}/${kind}/${fileName}`;
      storage.put(key, body);
      await db.insertInto('theme_files').values({ theme_id: theme.id, owner_id: USER, kind, category: kind, item_id: itemId, name: kind, meta: JSON.stringify({ items: [] }), file_name: fileName, storage_key: key, status: 'ready' }).execute();
    };
    await add('captions', 'styles', 'styles.js', 'export const styles = [{id: "mine"}]; // the user’s');
    await add('effects', 'theme_effects', 'theme_effects.py', 'EFFECTS = {}  # the user’s');
    mkdirSync(join(pipelineDir, 'library/themes/glass/captions'), { recursive: true });
    writeFileSync(join(pipelineDir, 'library/themes/glass/captions/styles.js'), 'export const styles = [{id: "box"}]; // the parent’s');
    await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'Hi', theme: 'my-brand', shots: [] }) }).where('id', '=', projectId).execute();

    let seen: { captions: string | null; effects: string | null } = { captions: null, effects: null };
    behaviour = () => {
      const read = (path: string) => (existsSync(join(pipelineDir, 'library/themes/my-brand', path)) ? readFileSync(join(pipelineDir, 'library/themes/my-brand', path), 'utf8') : null);
      seen = { captions: read('captions/styles.js'), effects: read('effects/theme_effects.py') };
      return 0;
    };

    // The pipeline imports captions/styles.js and runs theme_effects.py in its own process: it is given the parent's.
    await runJob(deps(), await queueJob('stills'));
    expect(seen.captions).toContain('the parent’s');
    expect(seen.effects).toBeNull();

    // On a person's own computer, or where every job runs alone, they are the theme's.
    await runJob({ ...deps(), allowThemePython: true }, await queueJob('stills'));
    expect(seen.captions).toContain('the user’s');
    expect(seen.effects).toContain('the user’s');

    await db.deleteFrom('theme_files').where('theme_id', '=', theme.id).where('kind', 'in', ['captions', 'effects']).execute();
  });

  it('lists the theme’s own caption styles in the folder’s catalog, in place of the parent’s, so the pipeline’s checker knows them', async () => {
    const theme = await db.selectFrom('themes').select('id').where('slug', '=', 'my-brand').executeTakeFirstOrThrow();
    const key = `users/${USER}/themes/${theme.id}/captions/styles.js`;
    storage.put(key, 'export const styles = [{id: "marker-slip"}, {id: "marker-box"}];');
    const items = [{ id: 'marker-slip', name: 'Marker slip' }, { id: 'marker-box', name: 'Marker box', backed: true }];
    await db.insertInto('theme_files').values({ theme_id: theme.id, owner_id: USER, kind: 'captions', category: 'captions', item_id: 'styles', name: 'Captions', meta: JSON.stringify({ items }), file_name: 'styles.js', storage_key: key, status: 'ready' }).execute();
    mkdirSync(join(pipelineDir, 'library/themes/glass/captions'), { recursive: true });
    writeFileSync(join(pipelineDir, 'library/themes/glass/captions/catalog.json'), JSON.stringify({ id: 'captions', title: 'Captions', items: [{ id: 'box' }], retired: [{ id: 'old-box' }] }));
    await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'Hi', theme: 'my-brand', shots: [] }) }).where('id', '=', projectId).execute();

    let seen: { items: { id: string; backed?: boolean }[]; retired?: { id: string }[] } = { items: [] };
    behaviour = () => {
      seen = JSON.parse(readFileSync(join(pipelineDir, 'library/themes/my-brand/captions/catalog.json'), 'utf8')) as typeof seen;
      return 0;
    };
    await runJob({ ...deps(), allowThemePython: true }, await queueJob('stills'));
    expect(seen.items.map(({ id, backed }) => ({ id, backed }))).toEqual([{ id: 'marker-slip', backed: undefined }, { id: 'marker-box', backed: true }]);
    expect(seen.retired).toEqual([]);

    // Where the file itself is not written out, the parent's file and the parent's list go together.
    await runJob(deps(), await queueJob('stills'));
    expect(seen.items).toEqual([{ id: 'box' }]);

    await db.deleteFrom('theme_files').where('theme_id', '=', theme.id).where('kind', '=', 'captions').execute();
  });

  it('runs the storyboard the job was started on, not one saved afterwards', async () => {
    await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'Checked', theme: 'glass', shots: [] }), revision: 40 }).where('id', '=', projectId).execute();
    behaviour = () => 0;
    const id = await queueJob('stills');
    // Saved after the job was accepted: never checked for this job, so it must not be what runs.
    await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'Swapped in', theme: '../../projects/video/assets/t', shots: [] }), revision: 41 }).where('id', '=', projectId).execute();
    await runJob(deps(), id);
    expect(JSON.parse(ran[0]!.seen.storyboard!)).toEqual({ title: 'Checked', theme: 'glass', shots: [] });
    expect((await jobRow(id)).status).toBe('succeeded');
  });

  it('refuses a theme name that is a path, whatever the job', async () => {
    await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'x', theme: '../../projects/video/assets/t', shots: [] }), revision: 50 }).where('id', '=', projectId).execute();
    const id = await queueJob('footage');
    await runJob(deps(), id);
    expect(ran).toEqual([]);
    expect(await jobRow(id)).toMatchObject({ status: 'failed' });
    expect((await jobRow(id)).error).toContain('is not a theme name');

    // The same for a single piece that borrows a "theme".
    await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'x', theme: 'glass', overlays: [{ piece: 'overlays/card', theme: '/etc' }] }), revision: 51 }).where('id', '=', projectId).execute();
    const second = await queueJob('stills');
    await runJob(deps(), second);
    expect((await jobRow(second)).status).toBe('failed');
  });

  it('never lets a plan take the name of a file the worker writes', async () => {
    for (const [revision, plan] of [[60, 'approval.json'], [61, 'storyboard.json'], [62, 'review.json']] as const) {
      await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'x', theme: 'glass', plan, shots: [] }), plan: JSON.stringify({ storyboard: 'forged', beats: [] }), revision, approved_revision: null, made_at: null }).where('id', '=', projectId).execute();
      let seen: Record<string, string | null> = {};
      behaviour = (dir) => {
        const read = (name: string) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8') : null);
        seen = { approval: read('approval.json'), storyboard: read('storyboard.json'), plan: read('plan.json') };
        return 0;
      };
      await runJob(deps(), await queueJob('stills'));
      // Not approved, so there is no approval record; the storyboard is the storyboard; the plan went to plan.json.
      expect(seen.approval, plan).toBeNull();
      expect(JSON.parse(seen.storyboard!).title, plan).toBe('x');
      expect(JSON.parse(seen.plan!).storyboard, plan).toBe('forged');
    }
    await db.updateTable('projects').set({ plan: null }).where('id', '=', projectId).execute();
  });

  it('clears away what a crashed job left behind before the next user’s job', async () => {
    // Left by a worker that died: another user's theme folder under the same name, their project, their style.
    mkdirSync(join(pipelineDir, 'library/themes/my-brand/overlays/pieces'), { recursive: true });
    writeFileSync(join(pipelineDir, 'library/themes/my-brand/theme.json'), JSON.stringify({ id: 'my-brand', colors: { azure: '#000000' } }));
    writeFileSync(join(pipelineDir, 'library/themes/my-brand/overlays/pieces/card.js'), 'export const someoneElses = 1;');
    mkdirSync(join(pipelineDir, 'projects/their-project'), { recursive: true });
    mkdirSync(join(pipelineDir, 'style'), { recursive: true });
    writeFileSync(join(pipelineDir, 'style/profile.json'), '{"theirs":true}');
    await db.updateTable('users').set({ style: null }).where('id', '=', USER).execute();
    await db.updateTable('projects').set({ storyboard: JSON.stringify({ title: 'Hi', theme: 'my-brand', shots: [] }), revision: 70 }).where('id', '=', projectId).execute();

    behaviour = () => 0;
    await runJob(deps(), await queueJob('stills'));
    expect(JSON.parse(ran[0]!.seen.brandTheme!).colors.azure).toBe('#FF0066'); // this user's theme, rebuilt
    expect(ran[0]!.seen.brandPiece).toBe('export const piece = 1;');
    expect(ran[0]!.seen.style).toBeNull();
    expect(existsSync(join(pipelineDir, 'projects/their-project'))).toBe(false);
  });

  it('cleans up after itself when getting the project ready fails', async () => {
    const failing = { ...storage, downloadTo: async () => { throw new Error('storage is down'); } } as unknown as MemoryStorage;
    const id = await queueJob('stills');
    await runJob({ ...deps(), storage: failing }, id);
    expect((await jobRow(id)).status).toBe('failed');
    expect(existsSync(join(pipelineDir, 'projects/video'))).toBe(false);
    expect(readdirSync(join(pipelineDir, 'library/themes'))).toEqual(['glass']);
    expect(readdirSync(join(pipelineDir, 'projects')).filter((name) => name.startsWith('.settings'))).toEqual([]);
  });

  it('runs a job once, even if the queue delivers it twice', async () => {
    behaviour = () => 0;
    const id = await queueJob('stills');
    await runJob(deps(), id);
    await runJob(deps(), id);
    expect(ran).toHaveLength(1);
  });

  it('reports a crash without leaking its cause, and never leaves the job running', async () => {
    const id = await queueJob('stills');
    await runJob({ ...deps(), runCommand: async () => { throw new Error('ENOENT /secret/path'); } }, id);
    const job = await jobRow(id);
    expect(job.status).toBe('failed');
    expect(job.error).not.toContain('secret');
  });

  it('reports a project’s first video once, as made or failed, and no other job', async () => {
    const reports: FirstVideoReport[] = [];
    const reporting = { ...deps(), reportFirstVideo: async (report: FirstVideoReport) => void reports.push(report) };
    const run = async (kind: 'make' | 'stills', exitCode: number | 'crash', video: string | null, input = {}) => {
      behaviour = (dir) => {
        if (video) writeFileSync(join(dir, 'out/cut.mp4'), video);
        if (exitCode === 'crash') throw new Error('crashed');
        return exitCode;
      };
      await runJob(reporting, await queueJob(kind, input));
      return reports.splice(0);
    };
    const report = (outcome: FirstVideoReport['outcome'], isDraft = false) => [{ outcome, ownerId: USER, projectId, isDraft }];
    const forgetVideo = () => db.updateTable('projects').set({ made_at: null }).where('id', '=', projectId).execute();

    await forgetVideo();
    expect(await run('stills', 1, null)).toEqual([]);
    expect(await run('make', 1, null)).toEqual(report('failed'));
    expect(await run('make', 'crash', null)).toEqual(report('failed'));
    expect(await run('make', 0, 'first video', { scale: 0.5 })).toEqual(report('created', true));
    expect(await run('make', 0, 'made again')).toEqual([]);
    expect(await run('make', 1, null)).toEqual([]);

    // A video that fails its quality check is still a video the user can watch.
    await forgetVideo();
    expect(await run('make', 1, 'not good enough')).toEqual(report('created'));
  });
});

describe('several jobs asked of one video', () => {
  it('runs them one after another, and leaves one alone while another is running', async () => {
    behaviour = () => 0;
    const first = await queueJob('stills');
    const insert = async (kind: 'stills' | 'make') => (await db.insertInto('jobs').values({ owner_id: USER, project_id: projectId, kind, revision: (await db.selectFrom('jobs').select('revision').where('id', '=', first).executeTakeFirstOrThrow()).revision, input: '{}' }).returning('id').executeTakeFirstOrThrow()).id;
    const second = await insert('stills');
    const third = await insert('stills');
    ran = [];

    // The queue delivers the newest first; it finds the project free, runs, and then takes the ones waiting.
    await runJob(deps(), third);
    expect(ran).toHaveLength(3);
    const rows = await db.selectFrom('jobs').select(['id', 'status']).where('id', 'in', [first, second, third]).execute();
    expect(rows.every((row) => row.status === 'succeeded')).toBe(true);

    // While one is running (on another worker, say), a second is not started here.
    const running = await insert('stills');
    await db.updateTable('jobs').set({ status: 'running', started_at: new Date(), heartbeat_at: new Date() }).where('id', '=', running).execute();
    const waits = await insert('stills');
    ran = [];
    await runJob(deps(), waits);
    expect(ran).toHaveLength(0);
    expect((await jobRow(waits)).status).toBe('queued');
    await db.updateTable('jobs').set({ status: 'failed' }).where('id', 'in', [running, waits]).execute();
  });

  it('where jobs run in several lines, hands the next one waiting to its own line instead of running it here', async () => {
    behaviour = () => 0;
    const first = await queueJob('stills');
    const waiting = (await db.insertInto('jobs').values({ owner_id: USER, project_id: projectId, kind: 'make', revision: (await jobRow(first)).revision, input: '{}' }).returning('id').executeTakeFirstOrThrow()).id;
    ran = [];
    const handed: string[] = [];

    await runJob({ ...deps(), handOff: async (jobId) => void handed.push(jobId) }, first);
    expect(ran).toHaveLength(1);
    expect(handed).toEqual([waiting]);
    expect((await jobRow(waiting)).status).toBe('queued');
    await db.updateTable('jobs').set({ status: 'failed' }).where('id', '=', waiting).execute();
  });
});

describe('what each job runs', () => {
  const run = (kind: Parameters<typeof commandsFor>[0], input: Record<string, unknown>) => commandsFor(kind, { project: 'video', input, theme: 'glass' }).map((command) => `${command.script} ${command.args.join(' ')}`);

  it('passes the open-source commands’ own flags, and only as separate arguments', () => {
    expect(run('make', { noCache: true, qaWarn: true, scale: 0.5 })).toEqual(['make.mjs video --scale 0.5 --qa-warn --no-cache']);
    expect(run('cut', { raw: 'raw/take.mp4', gap: 0.2, padEnd: 0.3, tight: 70, lufs: -16, drop: '12-15', sounds: '12.3-12.9,40-40.6' })).toEqual(['cut.mjs video projects/video/raw/take.mp4 --gap 0.2 --pad-end 0.3 --tight 70 --lufs -16 --drop 12-15 --sounds 12.3-12.9,40-40.6']);
    expect(run('cut', { relevel: true, lufs: -14 })).toEqual(['cut.mjs video --relevel --lufs -14']);
    expect(run('footage', { uncut: true, video: 'raw/edited.mp4' })).toEqual(['footage.mjs video projects/video/raw/edited.mp4 --theme glass --uncut']);
    expect(run('voice', { recording: 'voice/take.wav', shots: ['hook', 'two'], accept: ['three'], list: true })).toEqual(['voice.mjs video --from projects/video/voice/take.wav --shot hook,two --accept three --list']);
    expect(run('frames', { mode: 'run', from: 3, to: 6 })).toEqual(['frames.mjs video --from 3 --to 6 --fps 6']);
    expect(run('lean', { from: 2, to: 9, noSound: true })).toEqual(['lean-make.mjs video --from 2 --to 9 --no-sound']);
    expect(run('transcribe', { file: 'raw/take.mp4' })).toEqual(['transcribe.mjs projects/video/raw/take.mp4 projects/video/transcript-take.json']);
    expect(run('transcribe', { file: 'footage.mp4', replaceWords: true })).toEqual(['transcribe.mjs projects/video/footage.mp4 projects/video/words.json']);
    expect(run('qa', { preview: true })).toEqual(['qa.mjs video --preview']);
    // A value that is not what the flag takes is left out, never passed on.
    expect(run('voice', { recording: 'voice/take.wav', shots: ['a', '--list'] })).toEqual(['voice.mjs video --from projects/video/voice/take.wav']);
    expect(run('cut', { raw: 'raw/take.mp4', gap: '--list' })).toEqual(['cut.mjs video projects/video/raw/take.mp4']);
  });

  it('picks thumbnail frames with the pipeline’s own command, in the line for short jobs', () => {
    expect(run('thumbnails', {})).toEqual(['thumbnails.mjs video']);
    expect(run('thumbnails', { count: 8 })).toEqual(['thumbnails.mjs video --count 8']);
    // Only a whole number the command takes is passed on.
    for (const count of [3, 25, 8.5, '8', '--count', null]) expect(run('thumbnails', { count }), String(count)).toEqual(['thumbnails.mjs video']);
    // Seconds of work on a video that is already made: it does not wait behind another project's long job.
    expect(isQuickKind('thumbnails')).toBe(true);
    expect(isQuickKind('make')).toBe(false);
  });
});

describe('the pipeline’s environment', () => {
  it('never includes the worker’s database or storage secrets', () => {
    const env = pipelineEnv({ PATH: '/bin', HOME: '/home/w', SUPABASE_DB_SECRET_KEY: 's', SUPABASE_DB_POSTGRES_URL: 'p', REDIS_URL: 'r', CONTENTSKILLS_JOBS: '2', ELEVENLABS_API_KEY: 'k' });
    expect(env).toEqual({ PATH: '/bin', HOME: '/home/w', CONTENTSKILLS_JOBS: '2' });
  });
});

describe('filling in one scene', () => {
  const section = (n: number) => ({ id: `scene-${n}`, title: `Scene ${n}`, start: (n - 1) * 4, end: n * 4 });
  const graphic = (start: number, text: string) => ({ start, end: start + 1, piece: 'captions/x', props: { text } });
  const board = (overlays: object[], more: object = {}) => ({ title: 'Take', theme: 'glass', footage: { file: 'footage.mp4', duration: 8 }, layouts: [{ at: 0, to: 'full', ramp: 0 }], overlays, captionTrack: [], sections: [section(1), section(2)], ...more });
  const plan = { look: {}, current: 1, touchedAt: '2026-12-01T00:00:00.000Z', scenes: [1, 2].map((scene) => ({ scene, idea: `Idea ${scene}`, state: 'waiting', problems: [], entries: [] })) };
  const project = () => db.selectFrom('projects').select(['storyboard', 'revision', 'scene_plan']).where('id', '=', projectId).executeTakeFirstOrThrow();
  const texts = async () => ((await project()).storyboard.overlays as { props: { text: string } }[]).map((overlay) => overlay.props.text);
  const reset = () => db.updateTable('projects').set({ storyboard: JSON.stringify(board([])), scene_plan: JSON.stringify(plan) }).where('id', '=', projectId).execute();
  /** The user changes the storyboard while the job runs. */
  const meanwhile: { change: (() => Promise<unknown>) | null } = { change: null };
  const withUser: RunCommand = async (command, options) => {
    const code = await runCommand(command, options);
    await meanwhile.change?.();
    meanwhile.change = null;
    return code;
  };
  const fills = (found: object, draw: string[] = []) => (dir: string) => {
    if (ran.at(-1)!.command.script !== 'graphics.mjs') return 0;
    mkdirSync(join(dir, 'out'), { recursive: true });
    writeFileSync(join(dir, 'storyboard.json'), JSON.stringify(board([graphic(5, 'from the job')])));
    writeFileSync(join(dir, 'out/scene-check.json'), JSON.stringify(found));
    writeFileSync(join(dir, 'out/scene-draw.json'), JSON.stringify(draw));
    return 0;
  };

  it('puts its scene into the storyboard the user changed meanwhile, and keeps their change', async () => {
    await reset();
    behaviour = fills({ 'scene-2': [] });
    const id = await queueJob('graphics', { spec: { only: [2], scenes: [] } });
    const { revision } = await project();
    meanwhile.change = () => db.updateTable('projects').set({ storyboard: JSON.stringify(board([graphic(1, 'from the user')], { title: 'Theirs' })), revision: revision + 1 }).where('id', '=', projectId).execute();
    await runJob({ ...deps(), runCommand: withUser }, id);
    expect((await jobRow(id)).status).toBe('succeeded');
    expect(await texts()).toEqual(['from the user', 'from the job']);
    expect(await project()).toMatchObject({ revision: revision + 2, storyboard: { title: 'Theirs' }, scene_plan: { current: 1, scenes: [{ state: 'waiting' }, { state: 'ready' }] } });
  });

  it('says what the check found, and which scene is next', async () => {
    await reset();
    behaviour = fills({ 'scene-2': [{ level: 'FAIL', msg: 'captions on the face', fix: 'move them' }] });
    await runJob(deps(), await queueJob('graphics', { spec: { only: [2], scenes: [] } }));
    expect((await project()).scene_plan).toMatchObject({ current: 1, scenes: [{ state: 'waiting' }, { state: 'fix', problems: ['captions on the face. Fix: move them'] }] });
  });

  it('asks for the scene again when the video was trimmed under it', async () => {
    await reset();
    behaviour = fills({ 'scene-2': [] });
    const id = await queueJob('graphics', { spec: { only: [2], scenes: [] } });
    const { revision } = await project();
    meanwhile.change = () => db.updateTable('projects').set({ storyboard: JSON.stringify(board([], { sections: [{ ...section(1), end: 3 }, { ...section(2), start: 3, end: 7 }] })), revision: revision + 1 }).where('id', '=', projectId).execute();
    await runJob({ ...deps(), runCommand: withUser }, id);
    expect(await jobRow(id)).toMatchObject({ status: 'failed', error: expect.stringContaining('send this one once more') });
    expect(await texts()).toEqual([]);
    expect((await project()).scene_plan).toMatchObject({ scenes: [{ state: 'waiting' }, { state: 'waiting' }] });
  });

  it('draws the effects afterwards, unless something is waiting', async () => {
    await reset();
    behaviour = fills({}, ['scene-2', '../x', 'scene-1']);
    await runJob(deps(), await queueJob('graphics', { spec: { only: [2], scenes: [] } }));
    // As the video runs, whatever order they came in; the first alone, so that there is something to watch soon.
    expect(ran.map(({ command }) => `${command.script} ${command.args.slice(1).join(' ')}`).slice(1)).toEqual(['make.mjs --section scene-1 --scale 1', 'make.mjs --section scene-2 --scale 1']);

    await reset();
    const id = await queueJob('graphics', { spec: { only: [2], scenes: [] } });
    const { revision } = await project();
    await db.insertInto('jobs').values({ owner_id: USER, project_id: projectId, kind: 'make', revision, input: '{}' }).execute();
    const handed: string[] = [];
    await runJob({ ...deps(), handOff: async (next) => void handed.push(next) }, id);
    expect(ran.map(({ command }) => command.script)).toEqual(['graphics.mjs']);
    expect(handed).toHaveLength(1);
  });

  it('draws a few scenes in one pass once there is something to watch: a scene with a note or a change first', async () => {
    const drawn = () => ran.map(({ command }) => `${command.script} ${command.args.slice(1).join(' ')}`).slice(1);
    const clip = async (scene: number) => {
      const path = `out/sections/scene-${scene}.mp4`, key = storageKey(USER, projectId, path);
      storage.put(key, 'a clip');
      await db.insertInto('files').values({ owner_id: USER, project_id: projectId, path, role: 'output', storage_key: key, status: 'ready' }).execute();
    };
    const again = async () => {
      await reset();
      behaviour = fills({}, ['scene-2', 'scene-1']);
      await runJob(deps(), await queueJob('graphics', { spec: { only: [2], scenes: [] } }));
      return drawn();
    };
    await clip(1);
    expect(await again()).toEqual(['make.mjs --section scene-1,scene-2 --scale 1']);
    // The user wrote a note on scene 2: it is the one they are looking at.
    await db.insertInto('review_marks').values({ project_id: projectId, number: 91, section: 'scene-2', start_seconds: 5, end_seconds: 6, note: 'bigger' }).execute();
    expect(await again()).toEqual(['make.mjs --section scene-2,scene-1 --scale 1']);
    await db.deleteFrom('review_marks').where('project_id', '=', projectId).where('number', '=', 91).execute();
    // Scene 2 was drawn before and is sent again: a change somebody asked for.
    await clip(2);
    expect(await again()).toEqual(['make.mjs --section scene-2,scene-1 --scale 1']);
    await db.deleteFrom('files').where('project_id', '=', projectId).where('path', 'like', 'out/sections/scene-%.mp4').execute();
  });

  it('draws again only the scenes the user changed since', async () => {
    const effect = (at: number) => ({ at, effect: 'sunset', seconds: 1 });
    const storyboard = board([], { effects: [effect(1), effect(5)] });
    await reset();
    await db.updateTable('projects').set({ storyboard: JSON.stringify(storyboard) }).where('id', '=', projectId).execute();
    for (const [id, from] of [['scene-1', storyboard], ['scene-2', board([graphic(5, 'since deleted')], { effects: [effect(1), effect(5)] })]] as const) {
      const window = windowsOf(storyboard, [id])![0]!;
      const path = `out/sections/${id}.json`, key = storageKey(USER, projectId, path);
      storage.put(key, JSON.stringify({ key: sceneKey(from, window) }));
      await db.insertInto('files').values({ owner_id: USER, project_id: projectId, path, role: 'output', storage_key: key, status: 'ready' }).execute();
    }
    behaviour = () => 0;
    await runJob(deps(), await queueJob('preview', { effects: true }));
    expect(ran.map(({ command }) => `${command.script} ${command.args.slice(1).join(' ')}`)).toEqual(['make.mjs --section scene-2 --scale 1']);
  });

  /** A drawing during which the agent sends its next scene. It ends by itself after `ms`, or when it is stopped. */
  const drawsWhileNextSceneArrives = async (ms: number, nextSceneWaitsMs?: number) => {
    await reset();
    behaviour = fills({}, ['scene-2', 'scene-1']);
    const id = await queueJob('graphics', { spec: { only: [2], scenes: [] } });
    const { revision } = await project();
    const ended: string[] = [];
    const slow: RunCommand = async (command, options) => {
      if (command.script !== 'make.mjs') return runCommand(command, options);
      await db.insertInto('jobs').values({ owner_id: USER, project_id: projectId, kind: 'graphics', revision, input: JSON.stringify({ spec: { only: [1], scenes: [] } }) }).execute();
      return new Promise((resolve) => {
        const done = setTimeout(() => (ended.push('finished'), resolve(0)), ms);
        options.signal?.addEventListener('abort', () => (clearTimeout(done), ended.push('stopped'), resolve(1)));
      });
    };
    const handed: string[] = [];
    await runJob({ ...deps(), ...(nextSceneWaitsMs ? { nextSceneWaitsMs } : {}), runCommand: slow, handOff: async (next) => void handed.push(next) }, id);
    expect((await jobRow(id)).status).toBe('succeeded');
    expect(handed).toHaveLength(1);
    return ended;
  };

  it('finishes the scene it is drawing when the agent’s next scene is what waits, then hands over to it', async () => {
    expect(await drawsWhileNextSceneArrives(900)).toEqual(['finished']);
  });

  it('does not keep the next scene waiting for a drawing that takes too long', async () => {
    expect(await drawsWhileNextSceneArrives(20_000, 400)).toEqual(['stopped']);
  });

  it('stops a drawing as soon as something else is asked for, and hands over to it', async () => {
    await reset();
    behaviour = fills({}, ['scene-2', 'scene-1']);
    const id = await queueJob('graphics', { spec: { only: [2], scenes: [] } });
    const { revision } = await project();
    let drawings = 0;
    const slow: RunCommand = async (command, options) => {
      if (command.script !== 'make.mjs') return runCommand(command, options);
      drawings++;
      await db.insertInto('jobs').values({ owner_id: USER, project_id: projectId, kind: 'graphics', revision, input: '{}' }).execute();
      // A drawing that would go on for ever: only being stopped ends it.
      return new Promise((resolve) => options.signal?.addEventListener('abort', () => resolve(1)));
    };
    const handed: string[] = [];
    await runJob({ ...deps(), runCommand: slow, handOff: async (next) => void handed.push(next) }, id);
    expect(drawings).toBe(1);
    expect((await jobRow(id)).status).toBe('succeeded');
    expect(handed).toHaveLength(1);
  });
});
