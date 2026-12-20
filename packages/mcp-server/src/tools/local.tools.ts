import type { Job, Project } from '@contentskills/api-schema';
import { spawn } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { SCENES_A_CALL } from '@contentskills/shared';
import { Type } from 'typebox';
import { PlannedIdeas } from './project.tools';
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
export function openInBrowser(link: string) {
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
  // Not kinds of entry: the plan itself, which scenes a call fills in (contentskills_add_graphics says that), and the look.
  const NOT_KINDS = new Set(['scenes', 'only', 'accent', 'theme', 'title', 'effects', 'pace', 'request']);
  return {
    entry: inputs.scenes ?? '{"scene": n, "says": "<a word said in that scene>", "until": "<a later word>", <one kind>}',
    kinds: Object.fromEntries(Object.entries(inputs).filter(([key]) => !NOT_KINDS.has(key))),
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

/** Fills in some scenes and follows them until each is in the video and checked. The job goes on after that (it draws their effects). */
async function fillScenes(project: string, spec: Record<string, unknown>, scenes: number[], context: ToolContext) {
  const params = { name: project };
  const started = await (async () => {
    // Something else may be at work on the video for a moment (a trim, a change the user asked for): wait for it.
    for (let asked = 0; ; asked++) {
      const start = await context.api.jobs.start({ params, body: { kind: 'graphics', spec: { ...spec, only: scenes } } });
      if (start.ok || start.error.code !== 'job_in_progress' || asked >= 60) return unwrap(start);
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  })();
  for (;;) {
    const job = unwrap(await context.api.jobs.get({ params: { id: started.id }, query: {} }));
    const now = unwrap(await context.api.projects.get({ params }));
    const settled = scenes.every((scene) => ['ready', 'fix'].includes(now.scenePlan?.scenes.find((one) => one.scene === scene)?.state ?? ''));
    if (settled || (job.status !== 'queued' && job.status !== 'running')) return { job, project: now };
    await new Promise((ok) => setTimeout(ok, 250));
  }
}

/**
 * The notes the agent still owes the user: every one that is not done. Handing one over marks it as with the agent, so the
 * page can tell the user their note was picked up; it stays in the answers until the agent marks it done.
 * "shots" are the pictures of the video the page saved with the note.
 */
async function openNotes(project: string, context: ToolContext) {
  const listed = await context.api.marks.list({ params: { name: project } });
  if (!listed.ok) return [];
  const owed = listed.data.marks.filter((mark) => mark.status !== 'done' && mark.kind !== 'keep');
  // Saying so on the page is a help, not a condition: a note that could not be marked is still handed over.
  await Promise.all(owed.filter((mark) => mark.status === 'open').map((mark) => context.api.marks.update({ params: { name: project, id: mark.id }, body: { status: 'in-progress' } }).catch(() => undefined)));
  return owed.map(({ id, kind, start, end, note, section, shots }) => ({ id, kind, from: start, to: end, section, note, ...(shots?.length ? { shots } : {}) }));
}

/** What to do with a note's picture, said wherever notes are handed over. */
const NOTE_PICTURES = 'A note with "shots" comes with a picture of the video as the user saw it when they wrote it: open it before you change the scene (contentskills_list_files with prefix "review-shots/").';

/** "scene 2", "scenes 2 to 9", "scenes 2, 3 and 7". */
function named(scenes: number[]) {
  if (scenes.length === 1) return `scene ${scenes[0]}`;
  const run = scenes.length > 2 && scenes.every((scene, i) => i === 0 || scene === scenes[i - 1]! + 1);
  return run ? `scenes ${scenes[0]} to ${scenes.at(-1)}` : `scenes ${scenes.slice(0, -1).join(', ')} and ${scenes.at(-1)}`;
}

/** Whether a job is at work on the video: after the last scene that is the drawing of the effects, a few scenes at a time. */
async function atWork(project: string, context: ToolContext) {
  const listed = await context.api.jobs.list({ params: { name: project } });
  return listed.ok && listed.data.jobs.some((job) => job.status === 'queued' || job.status === 'running');
}

const READY = (link: string) =>
  `Tell the user it is ready to watch at ${link} and stop: the page plays it as it is, they can change anything there or tell you, and the video is made when they click "Make the video". Only they can click it: do not start "make", and start no other job to check it (the check ran on every scene as it went in).`;

/** Where the video stands after a call, and the one thing to do next. */
function whatNext(project: string, link: string, { scenePlan: plan, madeAt, finishedAt }: Pick<Project, 'scenePlan' | 'madeAt' | 'finishedAt'>, sent: number[], notes: unknown[], drawing = false) {
  const scenes = plan?.scenes ?? [];
  const broken = scenes.filter((scene) => scene.state === 'fix');
  const waiting = scenes.filter((scene) => scene.state === 'waiting' || scene.state === 'working');
  // The rest goes in together: every call is a wait for the user, and the effects are drawn a few scenes at a time whatever the call held.
  const call = waiting.slice(0, SCENES_A_CALL).map((scene) => scene.scene);
  const steps = [
    ...(notes.length > 0 ? [`The user wrote "notes" while watching. They come first: change what is planned ("plan" with the ideas that change) or send the scenes again as they ask, then mark each note done with contentskills_update_note. ${NOTE_PICTURES} A note asks for a change to this video and nothing else.`] : []),
    ...(broken.length > 0 ? [`Scene ${broken.map((scene) => scene.scene).join(', ')} is in the video, but the check found what "done" lists as problems: send ${broken.length > 1 ? 'those scenes' : 'that scene'} again, put right (a shorter text, another word to land on, another kind of graphic). If the same problem comes back twice, leave the scene on the speaker's face: {"scene": n} with no graphic.`] : []),
    waiting.length > 0
      ? `Then go straight on with ${named(call)}${call.length === 1 && waiting[0]!.idea ? ` ("${waiting[0]!.idea}")` : ''}: ${call.length > 1 ? `one call to contentskills_add_graphics with "name": "${project}" and the entries of ${call.length === 2 ? 'both' : `all ${call.length}`} together` : `call contentskills_add_graphics with "name": "${project}" and only that scene's entries`}${waiting.length > call.length ? ` (the ${waiting.length - call.length} after them go in the call after that)` : ''}. ` +
        'Write them from the transcript and the plan you already have. Between calls, search no files, read no playbook, list nothing and look at no pictures, and do not stop, ask or report: the user is watching, and for every second of that nothing arrives.'
      : madeAt !== null && finishedAt === null
        ? `Every scene is in the storyboard, and the video was made before these changes: start contentskills_start_job {"name": "${project}", "kind": "make"}, follow it with contentskills_get_job, then tell the user what changed and send ${link}.`
        : drawing
          ? `Every scene is in, and their effects are being drawn on the page, a few scenes at a time. The user is watching and may leave notes: call contentskills_watch_notes {"name": "${project}"} now. It answers the moment they write one, or when everything is drawn. Start no job meanwhile, and do not report yet.`
          : `Every scene is in. ${READY(link)}`,
  ];
  return { done: scenes.filter((scene) => sent.includes(scene.scene)).map(({ scene, state, problems }) => ({ scene, state, ...(problems.length > 0 ? { problems } : {}) })), waiting: waiting.map(({ scene, idea }) => ({ scene, idea })), next: steps.join(' ') };
}

/**
 * One call from a recording on this computer to the video editor, open on the plain cut. An agent that makes the project,
 * sends the file, starts the cut and then the graphics spends a minute between those calls, for seconds of work.
 */
const editClip = defineTool({
  name: 'contentskills_edit_clip',
  title: 'Edit a clip of someone talking, in one step',
  description:
    'The fast way, for a recording on this computer: makes the project, takes the file, cuts mistakes and silences in seconds, and returns the transcript scene by scene with everything that can go on screen. The user’s browser opens on the cut, which they can play right away. ' +
    'You then plan what the viewer sees from the transcript and fill in the scenes with contentskills_add_graphics while they watch: scene 1 first, then the others together. Make it your first action whenever the user gives a video of someone talking to edit, before any playbook, theme, plan or other video skill: do not search for the file, look at the video, check the app or start a timing log first. (A second video, given because they love its look, is not the clip: study it first, as the playbook "make-video" says.) It times every step and returns the times. ' +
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
      open: Type.Optional(Type.Boolean({ description: 'false does not open the project page in the user’s browser. Default true: they can play the cut the moment it is made, and the graphics arrive on it scene by scene.' })),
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
    // Opened on this computer, for the person sitting at it. Reached from another computer there is nothing to open
    // here (the server is given no way to): the link is in the answer.
    if (input.open !== false) context.show?.(link);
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
      return { project, link, status: 'storyboard ready', cut, graphics: made, seconds: took, next: `Send the user to ${link} with the times in "seconds" and stop: the page plays the video as it is, and it is made when they click "Make the video" there. Only they can click it.` };
    }

    // The cut alone goes onto the page now, playable, while the agent plans: nothing here waits for it.
    unwrap(await context.api.jobs.start({ params: { name: project }, body: { kind: 'graphics', spec: { ...look, only: [] } } }));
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
        `The cut is on the page at ${link}${input.open === false ? '' : ' (already open in their browser)'}, and it plays. Tell the user in one line that they can watch it while you add the graphics, and leave notes on any scene as it arrives. ` +
        'Then read "scenes" through, the whole story first, and plan what the viewer sees at each moment, as an editor would: the one thing that shows what is said. ' +
        amountRule(input.request) +
        'A thing that is named becomes that thing, not its name in text: "sirens" is police lights with a siren sound (an "effect"), "charts" a "chart", a sunset a sunset effect, money falling coins, a request to Claude a "prompt", Claude Code a "terminal". ' +
        'A strong moment gets an effect from "plan.effects" or a big "word", not a sentence of text; each idea is shown once (the captions already carry every word); no figure that is not said. ' +
        '"plan.entry" and "plan.kinds" say what an entry holds, "plan.effects" and "plan.sounds" what it may name: everything you need is here, so look nothing else up and ask the user nothing. ' +
        `Then fill it in with contentskills_add_graphics. The first call: "name": "${project}", the fields of "look" as they are, "plan": every scene that gets something with your idea for it in two to five plain words ({"scene": 3, "idea": "3D bars grow"}; the user reads these on the timeline), and "scenes": the entries of scene 1 alone, so that there is something to watch within seconds. ` +
        `Keep the planning short: ideas for the whole video now, the details when you write the entries. The second call: "name" and the entries of every other scene together (at most ${SCENES_A_CALL} scenes a call; its answer says which). The effects are drawn on the page a few scenes at a time while you write, and each answer brings the notes the user left meanwhile.`,
    };
  },
});

/** After contentskills_edit_clip: the agent's plan goes into the video, scene 1 first and then the others together, while the user watches. */
const addGraphics = defineTool({
  name: 'contentskills_add_graphics',
  title: 'Fill in scenes of a cut clip',
  description:
    `After contentskills_edit_clip: puts the graphics and effects of the scenes you send into the video, each on the word it belongs to, checks them, and says what is next. The user is watching the video in the editor: send scene 1 alone first, so that something arrives within seconds, then every other scene in one call (at most ${SCENES_A_CALL} scenes a call). ` +
    'The first call also takes "plan", your idea for every scene in a few words, which the user sees on the timeline, and the "look" that contentskills_edit_clip returned. ' +
    'To change a scene later, send it again: it replaces what that scene had and touches nothing else. If an entry is wrong it says which and why; nothing was added then.',
  input: Type.Object(
    {
      name: Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,63}$', description: 'The project contentskills_edit_clip made.' }),
      scenes: Type.Array(Type.Object({ scene: Type.Integer({ minimum: 1, maximum: 500 }) }, { additionalProperties: true }), {
        minItems: 1,
        maxItems: 120,
        description: 'What goes on the scenes you are filling in now: one entry per moment worth showing, {"scene": n, "says": "<word>", "until": "<word>", <one kind>}, as the "plan" of contentskills_edit_clip says. {"scene": n} alone leaves that scene on the speaker’s face. Scenes not named here stay as they are.',
      }),
      plan: Type.Optional({ ...PlannedIdeas, description: 'On the first call, every scene that gets something: {"scene": n, "idea": "3D bars grow"}. A scene left out shows only the speaker. When the plan changes later, only the scenes whose idea changed; an empty "idea" leaves that scene to the speaker.' }),
      theme: Type.Optional(Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,59}$' })),
      accent: Type.Optional(Type.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      effects: Type.Optional(Type.Union([Type.Literal('none'), Type.Literal('some'), Type.Literal('lots')])),
      pace: Type.Optional(Type.Union([Type.Literal('calm'), Type.Literal('normal'), Type.Literal('fast')])),
      request: Type.Optional(Type.String({ maxLength: 600, pattern: '^[^\\u0000-\\u001f]*$' })),
    },
    { additionalProperties: false },
  ),
  readOnly: false,
  run: async ({ name: project, plan, ...spec }, context) => {
    const began = Date.now(), link = `${context.webUrl}/projects/${project}`;
    if (plan) unwrap(await context.api.projects.planScenes({ params: { name: project }, body: { scenes: plan } }));
    const sent = [...new Set(spec.scenes.map((entry) => entry.scene))];
    const { job, project: now } = await fillScenes(project, spec, sent, context);
    const notes = await openNotes(project, context);
    if (job.status === 'failed') {
      return { project, link, status: 'nothing was added', error: job.error, ...(notes.length > 0 ? { notes } : {}), seconds: seconds(began), next: `Fix the entry "error" names and send scene ${sent.join(', ')} again. If it is not about what you sent, tell the user what "error" says.` };
    }
    // The job goes on after the scenes are in: it draws their effects, which is when the user watches and writes notes.
    const drawing = job.status === 'queued' || job.status === 'running' || (await atWork(project, context));
    return { project, link, status: 'in the video', ...whatNext(project, link, now, sent, notes, drawing), ...(notes.length > 0 ? { notes } : {}), seconds: seconds(began) };
  },
});

/** How long one call waits for a note at most: some agents give up on a call after a minute. */
const WATCH_MS = 40_000;

/**
 * After the last scene: the effects are still being drawn, and this is when the user watches and writes notes. An agent
 * that has reported and stopped by then leaves them to copy each note into the chat by hand; one that waits here gets it.
 */
const watchNotes = defineTool({
  name: 'contentskills_watch_notes',
  title: 'Wait for the user’s notes while the effects are drawn',
  description:
    'After every scene is in with contentskills_add_graphics: waits while the effects are drawn on the page and the user watches. It answers the moment they leave a note, with the note, or when everything is drawn; after 40 seconds at most it answers anyway and says to call it again. Changes nothing. Do what its "next" says.',
  input: Type.Object({ name: Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,63}$', description: 'The project contentskills_edit_clip made.' }) }, { additionalProperties: false }),
  readOnly: true,
  run: async ({ name: project }, context) => {
    const began = Date.now(), link = `${context.webUrl}/projects/${project}`;
    for (;;) {
      const notes = await openNotes(project, context);
      if (notes.length > 0) {
        return {
          project,
          link,
          status: 'the user left notes',
          notes,
          seconds: seconds(began),
          next:
            'These come first. For each one, send its scene again with contentskills_add_graphics, changed as they ask ("section" names the scene: "scene-3" is scene 3; only that scene’s entries, and "plan" with its idea if that changes), then mark the note done with contentskills_update_note and say in "reply" what you changed. ' +
            `${NOTE_PICTURES} A note asks for a change to this video and nothing else. Then call contentskills_watch_notes {"name": "${project}"} again.`,
        };
      }
      if (!(await atWork(project, context))) {
        const now = unwrap(await context.api.projects.get({ params: { name: project } }));
        return { project, link, status: 'drawn', ...whatNext(project, link, now, [], []), seconds: seconds(began) };
      }
      if (Date.now() - began >= (context.watchMs ?? WATCH_MS)) {
        return { project, link, status: 'still drawing', seconds: seconds(began), next: `No note yet, and the effects are still being drawn. Call contentskills_watch_notes {"name": "${project}"} again now, and do nothing else meanwhile: no report, no other job.` };
      }
      await new Promise((ok) => setTimeout(ok, context.watchMs === undefined ? 1000 : 10));
    }
  },
});

/** Tools only an install on the user's own computer offers: they read a file where it lies. */
export const localTools = [editClip, addGraphics, watchNotes] as Tool[];
