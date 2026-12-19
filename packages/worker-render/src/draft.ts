import type { JobsTable } from '@contentskills/db';
import { languageProblem } from '@contentskills/engine/language';
import { storageKey } from '@contentskills/storage';
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Selectable } from 'kysely';
import { precutDir, type JobDeps } from './run-job';

const RAW = /^raw\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,120}$/;
const WORDS = /^[0-9]{1,5}(-[0-9]{1,5})?(,[0-9]{1,5}(-[0-9]{1,5})?){0,199}$/;
/** Where a project keeps its draft; pipeline/graphics.mjs reads it from there. */
const FOLDER = 'out/draft';
const MADE = /^(draft\.json|words\.json|grid\.jpg|\d{2,3}\.jpg)$/;
const typeOf = (name: string) => (name.endsWith('.json') ? 'application/json' : 'image/jpeg');

/**
 * The instant first draft of a raw take (pipeline/instant.mjs). It must answer in seconds, so it fetches only the take,
 * never the whole project, and works in a scratch folder of its own: it can run while another video is being made.
 */
export async function runDraftJob(
  deps: JobDeps,
  job: Selectable<JobsTable> & { project_id: string },
  finish: (status: 'succeeded' | 'failed', fields: { error?: string | null; files?: string[]; log?: string }) => Promise<unknown>,
): Promise<void> {
  const { db, storage } = deps;
  const { raw, drop, keep } = job.input as { raw?: unknown; drop?: unknown; keep?: unknown };
  if (typeof raw !== 'string' || !RAW.test(raw)) return void (await finish('failed', { error: 'This draft names no uploaded recording.' }));
  const flags = [['--drop', drop], ['--keep', keep]].flatMap(([flag, value]) => (typeof value === 'string' && WORDS.test(value) ? [flag as string, value] : []));

  const scratch = await mkdtemp(join(tmpdir(), 'contentskills-draft-'));
  let output = '';
  const beat = setInterval(() => void db.updateTable('jobs').set({ heartbeat_at: new Date() }).where('id', '=', job.id).execute().catch(() => undefined), 10_000);
  try {
    await db.updateTable('jobs').set({ step: 'Cutting mistakes and silences' }).where('id', '=', job.id).execute();
    const before = await db
      .selectFrom('files')
      .select(['id', 'path', 'storage_key', 'updated_at'])
      .where('project_id', '=', job.project_id)
      .where('status', '=', 'ready')
      .where((eb) => eb.or([eb('path', '=', raw), eb('path', 'like', `${FOLDER}/%`)]))
      .execute();
    const at = (path: string) => before.find((row) => row.path === path);
    const take = at(raw);
    if (!take) return void (await finish('failed', { error: `There is no file at ${raw} in this project any more.` }));
    const fetched = async (row: { storage_key: string }, name: string) => {
      const file = join(scratch, name);
      await storage.downloadTo(row.storage_key, file);
      return file;
    };
    let video = deps.localFile?.(take.storage_key);
    // On the user's own computer the recording stays where it is, so the cut this draft describes is started at once,
    // in the background: the user most likely approves it, and the graphics job then finds the footage made.
    const ahead = video ? ['--precut', precutDir(deps.cacheDir, job.project_id)] : [];
    if (!video) {
      await mkdir(join(scratch, 'raw'));
      video = await fetched(take, raw);
    }
    // The words of an earlier draft of this very recording are used again: then another cut takes a second.
    const [heard, earlier] = [at(`${FOLDER}/words.json`), at(`${FOLDER}/draft.json`)];
    const sameTake = async () => {
      try {
        return (JSON.parse((await storage.readText(earlier!.storage_key)) ?? '') as { source?: unknown }).source === raw.slice('raw/'.length);
      } catch {
        return false;
      }
    };
    const reuse = heard && earlier && new Date(heard.updated_at) > new Date(take.updated_at) && (await sameTake()) ? ['--words', await fetched(heard, 'heard.json')] : [];

    // The language the take is spoken in, when one was chosen: the storyboard's "language" (of the revision the job was
    // started on), else the one the owner saved in their settings (me.language). A draft has no run folder and so no
    // settings file of its own: the language goes along as an argument, and only a code the checker accepts becomes one.
    // Nothing chosen: no argument, and the take is heard as English, exactly as before.
    const [revision, owner] = await Promise.all([
      db.selectFrom('project_revisions').select('storyboard').where('project_id', '=', job.project_id).where('revision', '=', job.revision).executeTakeFirst(),
      db.selectFrom('users').select('settings').where('id', '=', job.owner_id).executeTakeFirst(),
    ]);
    const chosen = [(revision?.storyboard as { language?: unknown } | undefined)?.language, (owner?.settings as { me?: { language?: unknown } } | undefined)?.me?.language]
      .map((code) => (typeof code === 'string' ? code.trim() : ''))
      .find((code) => code !== '' && languageProblem(code) === null);
    const spoken = chosen ? ['--language', chosen] : [];

    const out = join(scratch, 'out');
    const exitCode = await deps.runCommand(
      { label: 'Cutting mistakes and silences', script: 'instant.mjs', args: [video, out, ...reuse, ...spoken, ...flags, ...ahead] },
      { pipelineDir: deps.pipelineDir, timeoutMs: deps.commandTimeoutMs, onOutput: (chunk) => (output += chunk) },
    );
    const log = output.split(`${scratch}/`).join('').split(`${deps.pipelineDir}/`).join('').split(video).join(raw).slice(-8000);
    const names = (await readdir(out).catch(() => [] as string[])).filter((name) => MADE.test(name)).sort();
    if (exitCode !== 0 || !names.includes('draft.json')) {
      return void (await finish('failed', { log, error: log.trim().split('\n').slice(-6).join('\n') || 'The recording could not be cut.' }));
    }

    const rows = await Promise.all(
      names.map(async (name) => {
        const path = `${FOLDER}/${name}`;
        const key = storageKey(job.owner_id, job.project_id, path);
        await storage.uploadFrom(key, join(out, name), typeOf(name));
        return { owner_id: job.owner_id, project_id: job.project_id, path, role: 'output' as const, storage_key: key, content_type: typeOf(name), bytes: (await stat(join(out, name))).size, status: 'ready' as const };
      }),
    );
    await db
      .insertInto('files')
      .values(rows)
      .onConflict((conflict) => conflict.columns(['project_id', 'path']).doUpdateSet((eb) => ({ content_type: eb.ref('excluded.content_type'), bytes: eb.ref('excluded.bytes'), status: 'ready', updated_at: new Date() })))
      .execute();
    // A shorter cut leaves no picture of the longer one behind.
    const stale = before.filter((row) => row.path !== raw && !rows.some((made) => made.path === row.path));
    if (stale.length > 0) {
      await storage.remove(stale.map((row) => row.storage_key));
      await db.deleteFrom('files').where('project_id', '=', job.project_id).where('id', 'in', stale.map((row) => row.id)).execute();
    }
    await finish('succeeded', { files: rows.map((row) => row.path), log });
    deps.log.info({ jobId: job.id, kind: job.kind, files: rows.length }, 'job finished');
  } catch (error) {
    deps.log.error({ err: error, jobId: job.id }, 'draft job crashed');
    await finish('failed', { error: 'The draft could not be made. Try again; if it keeps failing, the service has a problem.', log: output.slice(-2000) });
  } finally {
    clearInterval(beat);
    await rm(scratch, { recursive: true, force: true }).catch(() => undefined);
  }
}
