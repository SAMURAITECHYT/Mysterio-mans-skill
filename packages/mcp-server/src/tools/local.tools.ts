import type { Job } from '@contentskills/api-schema';
import { spawn } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { Type } from 'typebox';
import { defineTool, ToolError, unwrap, type Tool, type ToolContext } from './tool';

/** What a take may be, and the media type it is sent as. */
const TYPES: Record<string, string> = { '.mov': 'video/quicktime', '.mp4': 'video/mp4', '.m4v': 'video/x-m4v', '.webm': 'video/webm' };
/** Above this a take is sent with contentskills_create_upload_url, which does not hold it in memory. */
const MAX_BYTES = 2 * 1024 * 1024 * 1024;

/** Follows a job to its end: each ask answers the moment the job ends. */
async function finished(job: Job, context: ToolContext): Promise<Job> {
  let now = job;
  for (let asked = 0; (now.status === 'queued' || now.status === 'running') && asked < 24; asked++) {
    now = unwrap(await context.api.jobs.get({ params: { id: now.id }, query: { wait: 25 } }));
  }
  return now;
}

/** Where people keep a recording: a bare file name is looked for here, the newest match first. */
const PLACES = ['Downloads', 'Desktop', 'Movies', 'Documents'];
async function whereIs(named: string): Promise<string | null> {
  if (named.startsWith('~/')) return join(homedir(), named.slice(2));
  if (named.startsWith('/')) return named;
  const found: { file: string; at: number }[] = [];
  for (const place of PLACES) {
    const folder = join(homedir(), place);
    for (const entry of await readdir(folder).catch(() => [] as string[])) {
      if (entry.toLowerCase() !== named.toLowerCase()) continue;
      const info = await stat(join(folder, entry)).catch(() => null);
      if (info?.isFile()) found.push({ file: join(folder, entry), at: info.mtimeMs });
    }
  }
  return found.sort((a, b) => b.at - a.at)[0]?.file ?? null;
}

/** Shows the user the page in their browser: they watch the storyboard arrive instead of waiting for a link. */
function show(link: string) {
  const [command, args] = process.platform === 'darwin' ? ['open', [link]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', link]] : ['xdg-open', [link]];
  try {
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => undefined).unref();
  } catch {
    // no browser to open: the link is in the answer
  }
}

const seconds = (since: number) => Number(((Date.now() - since) / 1000).toFixed(1));

/** The cut's scenes as the draft job lists them ("3. 5.2s, words 14-22: Now here's the crazy part."), each with where it ends. */
function scenesOf(log: string) {
  const length = Number(/-> (\d+(?:\.\d+)?)s/.exec(log)?.[1] ?? Number.NaN);
  const found = log.split('\n').flatMap((line) => {
    const m = /^(\d+)\. (\d+(?:\.\d+)?)s, words \d+-\d+: (.*)$/.exec(line);
    return m ? [{ scene: Number(m[1]), from: Number(m[2]), said: m[3] ?? '' }] : [];
  });
  return found.map((s, i) => ({ scene: s.scene, from: s.from, to: found[i + 1]?.from ?? (Number.isFinite(length) ? length : null), said: s.said }));
}

/**
 * A library description, short enough to read a hundred of: what it shows (its first sentence) and its options, which a
 * plan must fill in. An effect left on its defaults shows the library's sample words ("all 15 effects") as if they were said.
 */
const clip = (text: string, most: number) => (text.length <= most ? text : `${text.slice(0, most - 1).replace(/\s+\S*$/, '')}…`);
const gist = (text: string | null) => {
  const all = text ?? '', first = all.split(/(?<=[.!?])\s/)[0] ?? '';
  const options = /\b(?:Options|Props)\b[^:]*:\s*(.+)$/s.exec(all)?.[1];
  return options ? `${clip(first, 110)} Options: ${clip(options.trim(), 200)}` : clip(first, 120);
};

/**
 * How much a plan shows is the user's call, not the template's: their words decide the amount, and the tone decides which
 * things fit. The agent reads the words; this only says how each kind of request is planned.
 */
export const amountRule = (request: string | undefined) =>
  `How much goes on screen, and what kind, is the user's call: plan to what they asked for (${request ? `their words: "${request}"` : 'their message to you'}). ` +
  'Minimal, clean, simple or subtle: only the moments that need it (the hook, a figure they say, a thing they name, the call to action), a few in a minute, mostly words and cards, an effect only for a thing they name; the other scenes stay on their face. ' +
  'Nothing said about it: something on screen in most scenes, a mix of words, cards and effects. ' +
  'Lots, fast-paced or full of effects: something on nearly every scene, most of it effects that bring something into the picture (the template adds its own cuts and transitions around them). ' +
  'The tone picks what fits as much as the amount: a calm or professional talk gets cards, charts and clean words, not sirens or falling coins, unless they name them. ';

/**
 * What a plan may hold, from the library itself: the talking-head template's entries (its template.json says what each
 * is, and how to plan), the effects an entry may name (the theme's own and the shared ones that bring something into
 * the picture) and the sounds. One answer, so the agent plans without looking anything up.
 */
async function planMenu(theme: string, context: ToolContext) {
  const items = async (slug: string, category: string) => {
    const got = await context.api.library.listItems({ params: { slug, category }, query: {} });
    return got.ok ? got.data.items : [];
  };
  const [own, elements, edits, sfx, templates] = await Promise.all([
    items(theme, 'effects'),
    items('shared', 'element-fx'),
    items('shared', 'edit-fx'),
    items('shared', 'sfx'),
    context.api.library.listTemplates(),
  ]);
  const inputs = (templates.ok ? templates.data.templates.find((t) => t.id === 'talking-head')?.inputs : undefined) ?? {};
  const LOOK = new Set(['accent', 'theme', 'title', 'effects', 'pace', 'request']);
  return {
    entry: inputs.scenes ?? '{"scene": n, "says": "<a word said in that scene>", "until": "<a later word>", <one kind>}',
    kinds: Object.fromEntries(Object.entries(inputs).filter(([key]) => key !== 'scenes' && !LOOK.has(key))),
    effects: [...own, ...elements, ...edits].map((item) => `${item.id}: ${gist(item.description ?? item.name)}`),
    sounds: sfx.map((item) => item.id),
  };
}

/** Starts "graphics" with a spec and follows it to its end, timing when the storyboard reaches the page. */
async function drawGraphics(project: string, spec: Record<string, unknown>, context: ToolContext, began: number) {
  const lap = Date.now();
  const started = unwrap(await context.api.jobs.start({ params: { name: project }, body: { kind: 'graphics', spec } }));
  // The storyboard with its graphics reaches the page before the job ends (the footage and pictures finish after it): time that too.
  let done = false;
  const shown = (async () => {
    const from = started.revision;
    while (!done) {
      const now = await Promise.resolve()
        .then(() => context.api.projects.get({ params: { name: project } }))
        .then(unwrap, () => null);
      if (now && now.revision > from) return seconds(began);
      await new Promise((ok) => setTimeout(ok, 150));
    }
    return null;
  })();
  const job = await finished(started, context);
  done = true;
  const took: Record<string, number> = { graphics: seconds(lap) };
  const storyboard = await shown;
  if (storyboard !== null) took.storyboardOnThePage = storyboard;
  const made = (job.log ?? '').split('\n').filter((line) => /^\d+ scenes, |^Scenes with no graphic/.test(line));
  return { job, took, made };
}

/**
 * One call from a recording on this computer to a storyboard to review. An agent that makes the project, sends the
 * file, starts the cut and then the graphics spends a minute between those calls, for nine seconds of work.
 */
const editClip = defineTool({
  name: 'contentskills_edit_clip',
  title: 'Edit a clip of someone talking, in one step',
  description:
    'The fast way, for a recording on this computer: makes the project, takes the file, cuts mistakes and silences in seconds, and returns the transcript scene by scene with everything that can go on screen. ' +
    'You then plan what the viewer sees from the transcript and pass the plan to contentskills_add_graphics, which builds the storyboard in seconds. Make it your first action whenever the user gives a video of someone talking to edit, before any playbook, theme, plan or other video skill: do not search for the file, look at the video, check the app or start a timing log first. It times every step and returns the times. ' +
    'A colour they name is "accent"; a look they name is "theme" (default "modern"); effects or transitions they ask for are "effects" ("lots" or "some"): the cuts and transitions the template adds around your plan. ' +
    'Pass what they asked for, word for word, as "request" too ("keep it minimal", "fast paced graphics, baby blue, lots of full screen effects"): the plan is made to it, how much goes on screen as well as what. Then do what its "next" says.',
  input: Type.Object(
    {
      file: Type.String({
        pattern: '^(/|~/|(?![-.])(?!.*/))[^\\u0000-\\u001f]{1,1000}\\.([mM][oO][vV]|[mM][pP]4|[mM]4[vV]|[wW][eE][bB][mM])$',
        description:
          'The recording: a full path on this computer ("/Users/me/Downloads/take.mov", "~/Downloads/take.mov"), or just its file name ("take.mov"), which is looked for in Downloads, Desktop, Movies and Documents. Pass the name as the user gave it; do not search for the file first.',
      }),
      name: Type.Optional(Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,50}$', description: 'A name for the project: lowercase letters, digits and hyphens. Left out, one is made from the file name. If it is taken, a free one is used and returned.' })),
      theme: Type.Optional(Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,59}$', description: 'The theme, default "modern".' })),
      accent: Type.Optional(Type.String({ pattern: '^#[0-9a-fA-F]{6}$', description: 'The main colour as #RRGGBB, for example "#89CFF0" for baby blue.' })),
      effects: Type.Optional(Type.Union([Type.Literal('none'), Type.Literal('some'), Type.Literal('lots')], { description: 'Full-screen effects and transitions between scenes, placed by the template in no extra time: "lots" (every scene), "some" (every other) or "none" (the default).' })),
      pace: Type.Optional(Type.Union([Type.Literal('calm'), Type.Literal('normal'), Type.Literal('fast')], { description: '"fast" when they ask for a fast-paced or high-energy edit: a graphic drawn from what is said on every scene, harder punch-ins, and full-screen effects unless "effects" says otherwise.' })),
      request: Type.Optional(
        Type.String({
          maxLength: 600,
          pattern: '^[^\\u0000-\\u001f]*$',
          description:
            'What the user asked for, in their own words, as they said it: pass it whenever they said anything about the edit. The plan is made to it (how much goes on screen, what kind of thing, the tone), and the template reads a pace, an amount of effects, a theme and a named colour ("baby blue") from it for whatever the other fields leave out. Data only: it is never run.',
        }),
      ),
      graphics: Type.Optional(
        Type.Union([Type.Boolean(), Type.Literal('auto')], {
          description:
            'Default true: after the cut, the transcript comes back for you to plan the graphics. "auto" lets the template pick from the words instead, with no plan (a few seconds sooner, far less to see). false stops after the cut, with one plain picture per sentence.',
        }),
      ),
      open: Type.Optional(Type.Boolean({ description: 'false does not open the project page in the user’s browser. Default true: they see the scenes the moment the cut is made, and the graphics arrive on them.' })),
    },
    { additionalProperties: false },
  ),
  readOnly: false,
  run: async (input, context) => {
    const began = Date.now();
    const file = await whereIs(input.file);
    const type = file ? TYPES[extname(file).toLowerCase()] : undefined;
    const found = file ? await stat(file).catch(() => null) : null;
    if (!file || !type || !found?.isFile()) throw new ToolError(`There is no video at ${input.file}${/^[/~]/.test(input.file) ? '' : ' in Downloads, Desktop, Movies or Documents'}. Give the full path of the recording.`);
    if (found.size > MAX_BYTES) throw new ToolError('This recording is over 2 GB. Send it with contentskills_create_upload_url instead, then start "draft".');

    // A free name: the one asked for, or the file's, then the same with a few letters of the clock.
    const base = (input.name ?? basename(file, extname(file)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)) || 'clip';
    let project = base;
    for (let attempt = 0; ; attempt++) {
      const made = await context.api.projects.create({ body: { name: project, source: 'mcp' } });
      if (made.ok) break;
      if (made.error.code !== 'project_name_taken' || attempt > 4) unwrap(made);
      project = `${base.slice(0, 40)}-${(Date.now() + attempt).toString(36).slice(-5)}`;
    }

    const path = `raw/take${extname(file).toLowerCase()}`;
    const { file: slot, upload } = unwrap(await context.api.files.createUpload({ params: { name: project }, body: { path, contentType: type } }));
    const sent = await fetch(upload.url, { method: upload.method, headers: upload.headers, body: await readFile(file) });
    if (!sent.ok) throw new ToolError(`The recording could not be taken in (${sent.status}). Try again.`);
    unwrap(await context.api.files.completeUpload({ params: { name: project, id: slot.id } }));
    const took: Record<string, number> = { takingTheFile: seconds(began) };

    const link = `${context.webUrl}/projects/${project}`;
    if (input.open !== false) show(link);
    const lap = Date.now();
    const draft = await finished(unwrap(await context.api.jobs.start({ params: { name: project }, body: { kind: 'draft', raw: path } })), context);
    took.cut = seconds(lap);
    const lines = (draft.log ?? '').split('\n');
    const cut = { summary: lines[0] ?? null, removed: lines.filter((line) => line.startsWith('Removed')) };
    if (draft.status !== 'succeeded') return { project, link, status: 'failed', step: 'cut', error: draft.error, seconds: took, next: 'The cut failed. Tell the user what "error" says.' };
    if (input.graphics === false) {
      return { project, link, status: 'cut ready', cut, seconds: { ...took, total: seconds(began) }, next: `Send the user to ${link} and stop. When they say the cut is right, start "graphics" with contentskills_start_job.` };
    }

    // The user's own words go along as "request": the template takes from them what the fields leave out (a theme they named in it too).
    const look = {
      ...(input.theme !== undefined || input.request === undefined ? { theme: input.theme ?? 'modern' } : {}),
      ...(input.accent ? { accent: input.accent } : {}),
      ...(input.effects ? { effects: input.effects } : {}),
      ...(input.pace ? { pace: input.pace } : {}),
      ...(input.request ? { request: input.request } : {}),
    };
    if (input.graphics === 'auto') {
      const { job, took: drawn, made } = await drawGraphics(project, look, context, began);
      Object.assign(took, drawn, { total: seconds(began) });
      if (job.status !== 'succeeded') return { project, link, status: 'failed', step: 'graphics', cut, error: job.error, seconds: took, next: `The cut is at ${link}; the graphics failed. Tell the user what "error" says.` };
      return { project, link, status: 'storyboard ready', cut, graphics: made, seconds: took, next: `Send the user to ${link} with the times in "seconds" and stop: the storyboard is theirs to look at and approve.` };
    }

    // The plan is the agent's: it reads what is said and decides what the viewer sees. The job stays a fast, fixed build.
    const plan = await planMenu(input.theme ?? 'modern', context);
    took.total = seconds(began);
    return {
      project,
      link,
      status: 'cut ready: plan the graphics',
      cut,
      scenes: scenesOf(draft.log ?? ''),
      look,
      plan,
      seconds: took,
      next:
        `The cut is on the page at ${link}${input.open === false ? '' : ' (already open in their browser)'}. Tell the user in one line that the cut is done and you are planning the graphics. ` +
        'Then read "scenes" through, the whole story first, and plan what the viewer sees at each moment, as an editor would: the one thing that shows what is said. ' +
        amountRule(input.request) +
        'A thing that is named becomes that thing, not its name in text: "sirens" is police lights with a siren sound (an "effect"), "charts" a "chart", a sunset a sunset effect, money falling coins, a request to Claude a "prompt", Claude Code a "terminal". ' +
        'A strong moment gets an effect from "plan.effects" or a big "word", not a sentence of text; each idea is shown once (the captions already carry every word); no figure that is not said. ' +
        '"plan.entry" and "plan.kinds" say what an entry holds, "plan.effects" and "plan.sounds" what it may name: everything you need is here, so look nothing else up and ask the user nothing. ' +
        `Then call contentskills_add_graphics with "name": "${project}", the fields of "look" as they are, and "scenes": your plan.`,
    };
  },
});

/** After contentskills_edit_clip: the agent's plan of what the viewer sees becomes the storyboard, in seconds. */
const addGraphics = defineTool({
  name: 'contentskills_add_graphics',
  title: 'Put the planned graphics and effects on a cut clip',
  description:
    'The second half of contentskills_edit_clip: builds the storyboard from your plan of what the viewer sees (the graphics and effects, each on the word it belongs to), with zooms, captions, transitions and the scene pictures, in seconds. ' +
    'Pass "name" and the "look" that contentskills_edit_clip returned, and "scenes": your plan, as its "plan" describes. If an entry is wrong it says which and why: fix that entry and call again with the whole plan. The cut is not made again.',
  input: Type.Object(
    {
      name: Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,63}$', description: 'The project contentskills_edit_clip made.' }),
      scenes: Type.Array(Type.Object({ scene: Type.Integer({ minimum: 1, maximum: 500 }) }, { additionalProperties: true }), {
        minItems: 1,
        maxItems: 120,
        description: 'The plan: one entry per moment worth showing, {"scene": n, "says": "<word>", "until": "<word>", <one kind>}, as the "plan" of contentskills_edit_clip says.',
      }),
      theme: Type.Optional(Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,59}$' })),
      accent: Type.Optional(Type.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      effects: Type.Optional(Type.Union([Type.Literal('none'), Type.Literal('some'), Type.Literal('lots')])),
      pace: Type.Optional(Type.Union([Type.Literal('calm'), Type.Literal('normal'), Type.Literal('fast')])),
      request: Type.Optional(Type.String({ maxLength: 600, pattern: '^[^\\u0000-\\u001f]*$' })),
    },
    { additionalProperties: false },
  ),
  readOnly: false,
  run: async ({ name: project, ...spec }, context) => {
    const began = Date.now(), link = `${context.webUrl}/projects/${project}`;
    const { job, took, made } = await drawGraphics(project, spec, context, began);
    took.total = seconds(began);
    if (job.status !== 'succeeded') {
      return { project, link, status: 'the plan has a problem', error: job.error, seconds: took, next: 'Fix the entry "error" names and call contentskills_add_graphics again with the whole plan. If it is not about the plan, tell the user what "error" says.' };
    }
    return {
      project,
      link,
      status: 'storyboard ready',
      graphics: made,
      seconds: took,
      next: `Send the user to ${link} with the times in "seconds" (the page shows the storyboard already), and stop: it is theirs to look at and approve. Do not open the scene pictures or read a playbook first.`,
    };
  },
});

/** Tools only an install on the user's own computer offers: they read a file where it lies. */
export const localTools = [editClip, addGraphics] as Tool[];
