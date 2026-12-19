import type { Db } from '@contentskills/db';
import { startTestDatabase } from '@contentskills/db/testing';
import { createMemoryStorage, storageKey } from '@contentskills/storage';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunCommand } from '../src/run-command';
import { runJob, type JobDeps } from '../src/run-job';

const USER = '7b0b6a7e-5d1c-4a0e-9a53-0d6c3a1f2b10';
let db: Db;
let pipelineDir: string;
let projectId: string;
const storage = createMemoryStorage();
let seen: { script: string; args: string[]; video: string } | null = null;
let pictures = 3;

/** Stands in for instant.mjs: reads the take and writes what it writes. */
const runCommand: RunCommand = async (command, { onOutput }) => {
  const [video, out] = command.args as [string, string];
  seen = { script: command.script, args: command.args, video: readFileSync(video, 'utf8') };
  if (pictures === 0) {
    onOutput('No speech was heard in this recording.\n');
    return 1;
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'words.json'), '{"words":[]}');
  writeFileSync(join(out, 'draft.json'), JSON.stringify({ source: video.split('/').pop() }));
  for (let n = 1; n <= pictures; n++) writeFileSync(join(out, `0${n}.jpg`), `picture ${n}`);
  writeFileSync(join(out, '.plan.json'), '{}');
  return 0;
};
const deps = (more: Partial<JobDeps> = {}): JobDeps => ({ db, storage, pipelineDir, cacheDir: join(pipelineDir, '.cache'), builtinThemes: new Set(), runCommand, log: { info: () => {}, error: () => {} }, ...more });
const put = async (path: string, text: string) => {
  const key = storageKey(USER, projectId, path);
  storage.put(key, text);
  const values = { status: 'ready' as const, bytes: text.length, updated_at: new Date() };
  await db.insertInto('files').values({ owner_id: USER, project_id: projectId, path, role: 'upload', storage_key: key, content_type: 'video/mp4', ...values }).onConflict((c) => c.columns(['project_id', 'path']).doUpdateSet(values)).execute();
};
const draft = async (input: Record<string, unknown> = {}, more?: Partial<JobDeps>) => {
  const { id } = await db.insertInto('jobs').values({ owner_id: USER, project_id: projectId, kind: 'draft', revision: 1, input: JSON.stringify({ raw: 'raw/take.mp4', ...input }) }).returning('id').executeTakeFirstOrThrow();
  await runJob(deps(more), id);
  return db.selectFrom('jobs').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
};
const kept = async () => (await db.selectFrom('files').select('path').where('project_id', '=', projectId).where('path', 'like', 'out/draft/%').orderBy('path').execute()).map((row) => row.path.slice('out/draft/'.length));

beforeAll(async () => {
  ({ db } = await startTestDatabase());
  pipelineDir = mkdtempSync(join(tmpdir(), 'pipeline-'));
  await db.insertInto('users').values({ id: USER, email: 'a@example.com' }).execute();
  projectId = (await db.insertInto('projects').values({ owner_id: USER, name: 'clip', storyboard: '{}' }).returning('id').executeTakeFirstOrThrow()).id;
  await put('raw/take.mp4', 'the take');
  await put('assets/huge.mp4', 'not needed');
});
afterAll(async () => {
  await db.destroy();
  rmSync(pipelineDir, { recursive: true, force: true });
});

describe('a draft job', () => {
  it('keeps the cut and its pictures, and leaves the run folder another job may be using alone', async () => {
    // Another video being made right now.
    mkdirSync(join(pipelineDir, 'projects/other'), { recursive: true });
    const job = await draft();
    expect(job).toMatchObject({ status: 'succeeded', error: null });
    expect(seen).toMatchObject({ script: 'instant.mjs', video: 'the take' });
    expect(seen!.args).not.toContain('--words');
    expect(await kept()).toEqual(['01.jpg', '02.jpg', '03.jpg', 'draft.json', 'words.json']);
    expect(existsSync(join(pipelineDir, 'projects/other'))).toBe(true);
  });

  it('uses the words again for another cut of the same take, and leaves no picture of the longer one', async () => {
    pictures = 2;
    await draft({ drop: '3-5' });
    expect(seen!.args).toEqual(expect.arrayContaining(['--words', '--drop', '3-5']));
    expect(await kept()).toEqual(['01.jpg', '02.jpg', 'draft.json', 'words.json']);
  });

  it('hears a take again when another was uploaded under the same name', async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    await put('raw/take.mp4', 'a new take');
    await draft();
    expect(seen).toMatchObject({ video: 'a new take' });
    expect(seen!.args).not.toContain('--words');
  });

  it('reads the recording where it is kept on one computer, without copying it', async () => {
    const file = join(pipelineDir, 'take.mp4');
    writeFileSync(file, 'in place');
    await draft({}, { localFile: () => file });
    expect(seen!.args[0]).toBe(file);
  });

  it('hears the take as English, with no language argument, when none was chosen', async () => {
    await draft();
    expect(seen!.args).not.toContain('--language');
  });

  it('hears the take in the language saved in the owner’s settings', async () => {
    await db.updateTable('users').set({ settings: JSON.stringify({ me: { name: 'Ana', language: 'pt-BR' } }) }).where('id', '=', USER).execute();
    await draft();
    expect(seen!.args).toEqual(expect.arrayContaining(['--language', 'pt-BR']));
    expect(seen!.args[seen!.args.indexOf('--language') + 1]).toBe('pt-BR');
  });

  it('lets the storyboard’s own language come before the saved one', async () => {
    await db.insertInto('project_revisions').values({ project_id: projectId, revision: 1, storyboard: JSON.stringify({ title: 'Clip', language: 'es-MX' }), source: 'api' }).execute();
    await draft();
    expect(seen!.args[seen!.args.indexOf('--language') + 1]).toBe('es-MX');
    await db.deleteFrom('project_revisions').where('project_id', '=', projectId).execute();
  });

  it('never passes on a language that is not a code: no flag, no path, no word', async () => {
    for (const language of ['--precut', '../../etc', 'pt_br', 'portuguese', 'zz-ZZ', '-x', 'pt-BR\n--words', 7]) {
      await db.updateTable('users').set({ settings: JSON.stringify({ me: { language } }) }).where('id', '=', USER).execute();
      await draft();
      expect(seen!.args).not.toContain('--language');
      expect(seen!.args.filter((arg) => typeof arg !== 'string' || arg === String(language))).toEqual([]);
    }
    await db.updateTable('users').set({ settings: '{}' }).where('id', '=', USER).execute();
  });

  it('fails in the pipeline’s own words, and keeps the draft there was', async () => {
    pictures = 0;
    expect(await draft()).toMatchObject({ status: 'failed', error: 'No speech was heard in this recording.' });
    expect(await kept()).toContain('draft.json');
  });
});
