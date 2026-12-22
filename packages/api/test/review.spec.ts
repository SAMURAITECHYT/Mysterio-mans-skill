import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import faceless from '../../engine/test/fixtures/faceless-ai-voice.storyboard.json' with { type: 'json' };
import talkingHead from '../../engine/test/fixtures/talking-head.storyboard.json' with { type: 'json' };
import { sign, startHarness, USER_A, USER_B, type Harness } from './harness';

let h: Harness;
let api: Harness['api'];
let userA: string;
const params = { name: 'video' };

beforeAll(async () => {
  h = await startHarness();
  api = h.api;
  userA = await sign(USER_A);
  h.as(userA);
  await api.projects.create({ body: { name: 'video', storyboard: faceless as Record<string, unknown> } });
});
afterAll(() => h.close());

describe('review notes', () => {
  it('numbers notes m1, m2, … and never reuses a number', async () => {
    const first = await api.marks.add({ params, body: { start: 18.2337, end: 20.4, note: '  make this chart bigger ' } });
    expect(first).toMatchObject({ ok: true, data: { id: 'm1', start: 18.234, end: 20.4, note: 'make this chart bigger', kind: 'change', status: 'open', stage: 'video', reply: '', shots: [] } });
    const second = await api.marks.add({ params, body: { start: 0, end: 1, note: 'too slow', stage: 'storyboard', section: 'hook', kind: 'question' } });
    expect(second.ok && second.data.id).toBe('m2');

    expect((await api.marks.remove({ params: { ...params, id: 'm2' } })).ok).toBe(true);
    const third = await api.marks.add({ params, body: { start: 1, end: 2, note: 'again' } });
    expect(third.ok && third.data.id).toBe('m3');
    const listed = await api.marks.list({ params });
    expect(listed.ok && listed.data.marks.map((mark) => mark.id)).toEqual(['m1', 'm3']);
  });

  it('tells the list of videos how many notes are waiting, and stops counting one once it is done', async () => {
    const waiting = async () => {
      const listed = await api.projects.list();
      return listed.ok ? listed.data.projects.find((project) => project.name === params.name)?.activity : undefined;
    };
    const before = (await waiting())!.openNotes;
    const added = await api.marks.add({ params, body: { start: 1, end: 2, note: 'count me' } });
    if (!added.ok) throw new Error(added.error.message);
    expect(await api.marks.add({ params, body: { start: 1, end: 2, note: 'love this', kind: 'keep' } })).toMatchObject({ ok: true, data: { kind: 'keep', status: 'done' } });
    expect(await waiting()).toMatchObject({ openNotes: before + 1, working: false });
    await api.marks.update({ params: { ...params, id: added.data.id }, body: { status: 'done' } });
    expect((await waiting())!.openNotes).toBe(before);
    const one = await api.projects.get({ params });
    expect(one.ok && one.data.activity.openNotes).toBe(before);
  });

  it('keeps screenshots with a note, and only from the project’s screenshot folder', async () => {
    const withShot = await api.marks.add({ params, body: { start: 4, end: 5, note: 'this frame', shots: ['review-shots/4.20s-1.jpg', 'review-shots/4.20s-1.jpg'] } });
    expect(withShot).toMatchObject({ ok: true, data: { shots: ['review-shots/4.20s-1.jpg'] } });
    expect((await api.marks.add({ params, body: { start: 4, end: 5, note: 'x', shots: ['out/cut.mp4'] } })).status).toBe(400);
    expect((await api.marks.add({ params, body: { start: 4, end: 5, note: 'x', shots: ['review-shots/../../secret.jpg'] } })).status).toBe(400);
    const upload = await api.files.createUpload({ params, body: { path: 'review-shots/4.20s-1.jpg', contentType: 'image/jpeg' } });
    expect(upload.ok).toBe(true);
    if (withShot.ok) await api.marks.remove({ params: { ...params, id: withShot.data.id } });
  });

  it('refuses a range that ends before it starts, and an empty note', async () => {
    expect(await api.marks.add({ params, body: { start: 5, end: 5, note: 'x' } })).toMatchObject({ status: 422, error: { code: 'mark_invalid' } });
    expect((await api.marks.add({ params, body: { start: 1, end: 2, note: '   ' } })).status).toBe(422);
    expect((await api.marks.update({ params: { ...params, id: 'm1' }, body: { end: 3 } })).status).toBe(422);
  });

  it('lets the agent answer and resolve a note', async () => {
    const updated = await api.marks.update({ params: { ...params, id: 'm1' }, body: { status: 'done', reply: 'Chart is 40% bigger.' } });
    expect(updated).toMatchObject({ ok: true, data: { status: 'done', reply: 'Chart is 40% bigger.', note: 'make this chart bigger' } });
    expect((await api.marks.update({ params: { ...params, id: 'm99' }, body: { status: 'done' } })).status).toBe(404);
  });

  it('keeps notes private to the project’s owner', async () => {
    h.as(await sign(USER_B));
    expect((await api.marks.list({ params })).status).toBe(404);
    expect((await api.marks.add({ params, body: { start: 1, end: 2, note: 'hi' } })).status).toBe(404);
    expect((await api.marks.update({ params: { ...params, id: 'm1' }, body: { reply: 'x' } })).status).toBe(404);
    expect((await api.marks.remove({ params: { ...params, id: 'm1' } })).status).toBe(404);
    h.as(userA);
  });
});

describe('the shot a note is on', () => {
  // A talking-head video whose storyboard names no sections: its shots are the stretches between cuts, numbered in order.
  const story = structuredClone(talkingHead) as Record<string, unknown> & { footage: Record<string, unknown>; layouts: { at: number }[] };
  delete story.sections;
  story.footage.uncut = true;
  const shotsOf = async (name: string) => {
    const one = await api.projects.get({ params: { name } });
    if (!one.ok) throw new Error(one.error.message);
    return one.data.sections;
  };
  const noteOf = async (name: string, id: string) => {
    const listed = await api.marks.list({ params: { name } });
    if (!listed.ok) throw new Error(listed.error.message);
    return listed.data.marks.find((mark) => mark.id === id)!;
  };

  it('is the shot at the note’s time when shots are only numbered and the cuts before it change', async () => {
    const numbered = { name: 'numbered' };
    await api.projects.create({ body: { name: 'numbered', storyboard: story } });
    const before = await shotsOf('numbered');
    const shot = before.at(-2)!;
    expect(shot.id).toBe(`s${String(before.length - 1).padStart(2, '0')}`);
    const added = await api.marks.add({ params: numbered, body: { start: shot.start, end: shot.end, note: 'a blooper here', section: shot.id } });
    if (!added.ok) throw new Error(added.error.message);

    // An edit takes out the first change of layout, and with it a cut: every shot after it is numbered one lower.
    const first = Math.min(...story.layouts.map((layout) => layout.at).filter((at) => at > 0));
    await api.projects.saveStoryboard({ params: numbered, body: { storyboard: { ...story, layouts: story.layouts.filter((layout) => layout.at !== first) } } });
    const after = await shotsOf('numbered');
    expect(after.length).toBe(before.length - 1);
    // The id the note was written on is now the last shot's; the note is still on its own stretch of the video.
    expect(after.at(-1)!.id).toBe(shot.id);
    const now = after.find((entry) => entry.start === shot.start && entry.end === shot.end)!;
    expect(now.id).not.toBe(shot.id);

    expect(await noteOf('numbered', added.data.id)).toMatchObject({ section: now.id, start: shot.start, end: shot.end });
    // Handing the note to the agent names the same shot, so the request asks for the right one to be re-made.
    expect(await api.marks.update({ params: { ...numbered, id: added.data.id }, body: { status: 'in-progress' } })).toMatchObject({ ok: true, data: { section: now.id } });
  });

  it('follows the note through a trim, and puts a note whose stretch was cut out at the cut', async () => {
    const trimmed = { name: 'trimmed' };
    const cutAt = (duration: number, at: number[]) => ({ footage: { file: 'footage.mp4', duration, uncut: true }, transitions: at.map((t) => ({ at: t, name: 'cut' })) });
    await api.projects.create({ body: { name: 'trimmed', storyboard: cutAt(15, [3, 6, 9, 12]) } });
    const gone = await api.marks.add({ params: trimmed, body: { start: 3, end: 6, note: 'cut this', section: 's02' } });
    const kept = await api.marks.add({ params: trimmed, body: { start: 9, end: 12, note: 'a blooper here', section: 's04' } });
    if (!gone.ok || !kept.ok) throw new Error('the notes were not saved');

    // What a trim of 3–6 s leaves (pipeline/trim.mjs, carried back by the worker): the storyboard and both notes on the
    // new timeline, each still holding the id it was written on.
    await api.projects.saveStoryboard({ params: trimmed, body: { storyboard: cutAt(12, [3, 6, 9]) } });
    const project = await h.db.selectFrom('projects').select('id').where('name', '=', 'trimmed').executeTakeFirstOrThrow();
    const moveTo = (id: string, start: number, end: number) =>
      h.db.updateTable('review_marks').set({ start_seconds: start, end_seconds: end }).where('project_id', '=', project.id).where('number', '=', Number(id.slice(1))).execute();
    await moveTo(kept.data.id, 6, 9);
    await moveTo(gone.data.id, 3, 3.05);
    expect((await h.db.selectFrom('review_marks').select('section').where('project_id', '=', project.id).orderBy('number').execute()).map((row) => row.section)).toEqual(['s02', 's04']);

    // "s04" is now the shot that was fifth; the note is on the third. The note that was on the removed shot is where it was cut.
    expect(await noteOf('trimmed', kept.data.id)).toMatchObject({ section: 's03', start: 6, end: 9 });
    expect(await noteOf('trimmed', gone.data.id)).toMatchObject({ section: 's02', start: 3, end: 3.05 });
  });

  it('keeps an id that is a name, and a note on the storyboard, where they were put', async () => {
    const named = { name: 'named' };
    await api.projects.create({ body: { name: 'named', storyboard: { ...story, sections: talkingHead.sections } } });
    const [hook, , fixed] = talkingHead.sections;
    // The storyboard names its sections: a note on "hook" stays on it wherever its time points, until "hook" is gone.
    const onName = await api.marks.add({ params: named, body: { start: fixed!.start, end: fixed!.end, note: 'louder', section: hook!.id } });
    const onGone = await api.marks.add({ params: named, body: { start: fixed!.start, end: fixed!.end, note: 'slower', section: 'removed-since' } });
    const onBoard = await api.marks.add({ params: named, body: { start: 0, end: 1, note: 'another picture', stage: 'storyboard', section: fixed!.id } });
    const unplaced = await api.marks.add({ params: named, body: { start: fixed!.start, end: fixed!.end, note: 'about all of it' } });
    expect(onName).toMatchObject({ ok: true, data: { section: hook!.id } });
    expect(onGone).toMatchObject({ ok: true, data: { section: fixed!.id } });
    expect(onBoard).toMatchObject({ ok: true, data: { section: fixed!.id } });
    expect(unplaced).toMatchObject({ ok: true, data: { section: '' } });
  });
});

describe('notes and approval', () => {
  it('will not take an approval while the user’s own storyboard notes are unanswered', async () => {
    await api.projects.create({ body: { name: 'noted', storyboard: faceless as Record<string, unknown> } });
    const noted = { name: 'noted' };
    const note = await api.marks.add({ params: noted, body: { start: 0, end: 1, note: 'too slow', stage: 'storyboard', section: 'hook' } });
    expect(await api.projects.approve({ params: noted, body: { revision: 1 } })).toMatchObject({ status: 409, error: { code: 'open_notes' } });
    // A note on the finished video does not hold up a storyboard sign-off; an answered one does not either.
    await api.marks.update({ params: { ...noted, id: note.ok ? note.data.id : '' }, body: { status: 'done' } });
    await api.marks.add({ params: noted, body: { start: 1, end: 2, note: 'later', stage: 'video' } });
    expect((await api.projects.approve({ params: noted, body: { revision: 1 } })).ok).toBe(true);
  });
});

describe('settings and style', () => {
  it('lays the user’s settings over the defaults, key by key', async () => {
    const before = await api.settings.get();
    expect(before).toMatchObject({ ok: true, data: { own: {}, merged: { me: { handle: 'yourhandle' }, audio: { voiceLufs: -14 }, voice: { provider: 'kokoro' } } } });

    const saved = await api.settings.update({ body: { own: { me: { name: 'Ada', handle: 'ada' }, audio: { voiceLufs: -13 } } } });
    if (!saved.ok) throw new Error(saved.error.message);
    const merged = saved.data.merged as { me: Record<string, string>; audio: { voiceLufs: number; truePeak: number } };
    expect(merged.me).toMatchObject({ name: 'Ada', handle: 'ada', role: 'Creator' });
    expect(merged.audio).toMatchObject({ voiceLufs: -13, truePeak: -1.5 });
    expect(saved.data.own).toEqual({ me: { name: 'Ada', handle: 'ada' }, audio: { voiceLufs: -13 } });
  });

  it('refuses settings that are not settings, saying which', async () => {
    const bad = await api.settings.update({ body: { own: { audio: { voiceLufs: 'loud' }, secrets: { key: 1 }, voice: { provider: 'siri' } } } });
    expect(bad).toMatchObject({ status: 422, error: { code: 'settings_invalid' } });
    const message = !bad.ok ? bad.error.message : '';
    expect(message).toContain('"audio.voiceLufs" must be a number');
    expect(message).toContain('"secrets" is not a setting');
    // A style profile put under settings would be stored and never used; it is refused, so the agent uses the style tool.
    expect((await api.settings.update({ body: { own: { style: { colors: { accent: '#FFD23F' } } } } })).status).toBe(422);
    expect(message).toContain('"voice.provider" is one of');
  });

  it('stores, validates and removes a style profile, one per user', async () => {
    expect(await api.settings.getStyle()).toMatchObject({ ok: true, data: { style: null } });
    expect((await api.settings.updateStyle({ body: { style: { colors: { accent: 'yellow' } } } })).status).toBe(422);
    const style = { name: 'Clean dark', colors: { accent: '#FFD23F' }, prefs: [{ note: 'no emoji', date: '2026-12-01' }] };
    expect(await api.settings.updateStyle({ body: { style } })).toMatchObject({ ok: true, data: { style } });

    h.as(await sign(USER_B));
    expect(await api.settings.getStyle()).toMatchObject({ ok: true, data: { style: null } });
    h.as(userA);
    expect(await api.settings.updateStyle({ body: { style: null } })).toMatchObject({ ok: true, data: { style: null } });
  });
});

describe('writing skills and the brand brief', () => {
  it('serves the playbooks, written for this service', async () => {
    const listed = await api.library.listSkills();
    expect(listed.ok && listed.data.skills.map((skill) => skill.id)).toEqual(expect.arrayContaining(['brand-brief', 'content-coach', 'post-writer', 'post-grader', 'viral-hooks', 'repurpose', 'post-scheduler', 'make-video', 'quality-check', 'generate', 'personal-brand-os', 'setup', 'video-rules', 'building-a-theme', 'reference', 'automate-instagram', 'automate-youtube', 'automate-linkedin', 'automate-facebook', 'automate-twitter']));
    // This repository's own skills/ are the ones served: they name the service's tools themselves.
    expect(listed.ok && listed.data.skills.find((skill) => skill.id === 'make-video')).toMatchObject({ ported: true });
    const brand = await api.library.getSkill({ params: { id: 'personal-brand-os' } });
    // The local viewer's scripts are left out; its reference pages come along.
    expect(brand.ok && brand.data.files.map((file) => file.path).some((path) => path.startsWith('scripts/'))).toBe(false);
    expect(brand.ok && brand.data.files.map((file) => file.path)).toContain('references/style-engine.md');
    const hooks = await api.library.getSkill({ params: { id: 'viral-hooks' } });
    expect(hooks.ok && hooks.data.body).toContain('100 proven hook frameworks');
    expect((await api.library.getSkill({ params: { id: 'nope' } })).status).toBe(404);
  });

  it('keeps reference styles by name, makes one the profile, and lets a storyboard name one', async () => {
    const style = { name: 'Reel look', theme: 'minimal', fonts: { display: 'Inter', text: 'Inter' }, pace: { cutsPerSecond: 0.5 } };
    expect((await api.settings.saveNamedStyle({ params: { name: 'profile' }, body: { style } })).status).toBe(400);
    expect((await api.settings.saveNamedStyle({ params: { name: 'Not A Name' }, body: { style } })).status).toBe(400);
    expect(await api.settings.saveNamedStyle({ params: { name: 'reel-look' }, body: { style: { ...style, todo: 'fill in fonts' } } })).toMatchObject({ ok: true });
    // As measured it is not finished: it cannot become the profile yet.
    expect(await api.settings.useStyle({ params: { name: 'reel-look' } })).toMatchObject({ status: 422, error: { message: expect.stringContaining('"todo"') } });
    await api.settings.saveNamedStyle({ params: { name: 'reel-look' }, body: { style } });
    await api.settings.updateStyle({ body: { style: { name: 'Old', prefs: [{ note: 'bigger captions' }] } } });
    expect(await api.settings.useStyle({ params: { name: 'reel-look' } })).toMatchObject({ ok: true, data: { style: { name: 'Reel look', prefs: [{ note: 'bigger captions' }] } } });

    // A storyboard that names it passes the check; one that names a style nobody has does not.
    const named = await api.projects.saveStoryboard({ params, body: { storyboard: { ...(faceless as Record<string, unknown>), style: 'reel-look' } } });
    expect(named.ok && named.data.check.problems.some((problem) => problem.includes('style'))).toBe(false);
    const missing = await api.projects.saveStoryboard({ params, body: { storyboard: { ...(faceless as Record<string, unknown>), style: 'no-such' } } });
    expect(missing.ok && missing.data.check.problems.join(' ')).toContain('style "no-such" does not exist (the user\'s reference styles: reel-look)');
    await api.projects.saveStoryboard({ params, body: { storyboard: faceless as Record<string, unknown> } });

    const mine = await sign(USER_B);
    h.as(mine);
    expect(await api.settings.listStyles()).toMatchObject({ ok: true, data: { styles: {} } });
    expect((await api.settings.useStyle({ params: { name: 'reel-look' } })).status).toBe(404);
    h.as(userA);
    expect((await api.settings.deleteNamedStyle({ params: { name: 'reel-look' } })).ok).toBe(true);
    await api.settings.updateStyle({ body: { style: null } });
  });

  it('keeps one brand brief per user', async () => {
    expect(await api.settings.getBrandBrief()).toMatchObject({ ok: true, data: { brief: null } });
    expect(await api.settings.updateBrandBrief({ body: { brief: '# Acme\nWe sell anvils.' } })).toMatchObject({ ok: true, data: { brief: '# Acme\nWe sell anvils.' } });
    h.as(await sign(USER_B));
    expect(await api.settings.getBrandBrief()).toMatchObject({ ok: true, data: { brief: null } });
    h.as(userA);
    expect(await api.settings.updateBrandBrief({ body: { brief: '  ' } })).toMatchObject({ ok: true, data: { brief: null } });
  });
});

describe('capturing a page and measuring a reel', () => {
  it('captures only a public web page', async () => {
    const clip = (url: string) => api.jobs.start({ params, body: { kind: 'clip', url, source: 'news' } });
    for (const url of ['http://127.0.0.1:4000/health', 'http://169.254.169.254/latest/meta-data/', 'https://internal.example/x']) {
      const refused = await clip(url);
      expect(refused.status, url).toBe(422);
    }
    expect((await api.jobs.start({ params, body: { kind: 'clip', url: 'file:///etc/passwd' } })).status).toBe(400);
    expect((await api.jobs.start({ params, body: { kind: 'clip', url: 'https://news.example/a', quotes: ['--selector'] } })).status).toBe(400);
    expect(await clip('https://news.example/article')).toMatchObject({ ok: true, data: { kind: 'clip' } });
    await h.db.updateTable('jobs').set({ status: 'failed' }).where('status', '=', 'queued').execute();
  });

  it('measures a reel only once it is uploaded', async () => {
    expect((await api.jobs.start({ params, body: { kind: 'style', reel: 'assets/reel.mp4' } })).status).toBe(422);
  });
});

describe('templates and the editing jobs', () => {
  it('lists the templates with what each takes', async () => {
    const listed = await api.library.listTemplates();
    if (!listed.ok) throw new Error(listed.error.message);
    expect(listed.data.templates.map((template) => template.id).sort()).toEqual(['article-clips', 'chatgpt-visual-codes', 'compare-videos', 'green-screen-talking-head', 'pointer-bad-good-great', 'pointer-paid-free', 'reaction-demo', 'talking-head', 'video-effects-showcase', 'watchlist']);
    const watchlist = listed.data.templates.find((template) => template.id === 'watchlist')!;
    expect(watchlist.kind).toBe('storyboard');
    expect(Object.keys(watchlist.inputs)).toContain('items');
    expect(watchlist.example).toBeTruthy();
  });

  it('builds from a template only with a spec that stays inside the project', async () => {
    await api.projects.create({ body: { name: 'list' } });
    const start = (body: Record<string, unknown>) => api.jobs.start({ params: { name: 'list' }, body: { kind: 'template', ...body } as never });
    expect((await start({ template: 'nope', spec: {} })).status).toBe(422);
    expect((await start({ template: 'watchlist' })).status).toBe(422);
    for (const video of ['/etc/passwd', '../../projects/other/edit/clean.mp4', 'assets/../../x.mp4', 'file:///etc/hosts']) {
      const refused = await start({ template: 'watchlist', spec: { video, items: [] } });
      expect(refused.status, video).toBe(422);
      expect(!refused.ok && refused.error.message).toContain('outside the project');
    }
    const ok = await start({ template: 'watchlist', spec: { video: 'edit/clean.mp4', items: [{ thumbnail: 'assets/01.jpg' }] } });
    expect(ok).toMatchObject({ ok: true, data: { kind: 'template', status: 'queued' } });
  });

  it('lets a template capture public pages, and no others', async () => {
    await api.projects.create({ body: { name: 'receipts' } });
    const start = (source: Record<string, unknown>, video = 'raw/take.mp4') =>
      api.jobs.start({ params: { name: 'receipts' }, body: { kind: 'template', template: 'article-clips', spec: { video, sources: { page: source }, beats: [] } } as never });
    const inside = await start({ url: 'http://169.254.169.254/latest/meta-data' });
    expect(inside.status).toBe(422);
    expect(!inside.ok && inside.error.message).toContain('cannot be captured');
    // A web address is only a page to capture: it never stands in for a file, and "url" never names one.
    for (const refused of [await start({ picture: 'https://news.example/shot.png' }), await start({ url: 'file:///etc/hosts' }), await start({ url: 'https://news.example/story' }, 'https://news.example/take.mp4')]) {
      expect(refused.status).toBe(422);
      expect(!refused.ok && refused.error.message).toContain('outside the project');
    }
    const many = await api.jobs.start({ params: { name: 'receipts' }, body: { kind: 'template', template: 'article-clips', spec: { sources: Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`p${i}`, { url: `https://news.example/${i}` }])) } } as never });
    expect(!many.ok && many.error.message).toContain('at most 24');
    expect(await start({ url: 'https://news.example/story' })).toMatchObject({ ok: true, data: { kind: 'template', status: 'queued' } });
  });

  it('checks a storyboard’s style against the user’s profile', async () => {
    const styled = { ...(faceless as Record<string, unknown>), style: 'profile' };
    const before = await api.projects.create({ body: { name: 'styled', storyboard: styled } });
    expect(before.ok && before.data.check.problems[0]).toContain('no style profile yet');
    await api.settings.updateStyle({ body: { style: { fonts: { display: 'Sora' } } } });
    const after = await api.projects.get({ params: { name: 'styled' } });
    expect(after.ok && after.data.check.problems).toEqual([]);
    await api.settings.updateStyle({ body: { style: null } });
  });

  it('previews a section and narrates without approval, and lists a cut before making it', async () => {
    await h.db.updateTable('jobs').set({ status: 'failed' }).where('status', '=', 'queued').execute();
    const run = async (name: string, body: Record<string, unknown>) => {
      const started = await api.jobs.start({ params: { name }, body: body as never });
      await h.db.updateTable('jobs').set({ status: 'failed' }).where('status', '=', 'queued').execute();
      return started;
    };
    expect((await run('video', { kind: 'preview' })).status).toBe(422);
    expect(await run('video', { kind: 'preview', section: 'hook' })).toMatchObject({ ok: true });
    expect(await run('video', { kind: 'voice' })).toMatchObject({ ok: true });
    expect((await run('video', { kind: 'frames' })).status).toBe(422); // a faceless project uses stills
    expect((await run('video', { kind: 'cut', raw: 'raw/take.mp4', drop: '12-15;rm -rf' })).status).toBe(400);

    const started = await run('list', { kind: 'template', template: 'watchlist', spec: { items: [] } });
    expect(started.ok).toBe(true);
    const stored = await h.db.selectFrom('jobs').select('input').where('kind', '=', 'preview').executeTakeFirstOrThrow();
    expect(stored.input).toEqual({ section: 'hook' });
  });

  it('patches, trims and undoes only a finished talking-head video', async () => {
    const story = structuredClone(talkingHead) as Record<string, unknown> & { footage: Record<string, unknown> };
    story.footage.uncut = true;
    await api.projects.create({ body: { name: 'talk', storyboard: story } });
    const talk = { name: 'talk' };
    const trim = () => api.jobs.start({ params: talk, body: { kind: 'trim', cuts: [{ start: 3.2, end: 3.45 }] } });

    const early = await trim();
    expect(early.status).toBe(422);
    expect(!early.ok && early.error.message).toContain('Make the video first');
    expect((await api.jobs.start({ params, body: { kind: 'patch', section: 'hook' } })).status).toBe(422); // a faceless project

    await api.projects.approve({ params: talk, body: { revision: 1 } });
    await h.db.updateTable('projects').set({ made_at: new Date() }).where('name', '=', 'talk').execute();
    // Straight after the first video, before any edit, it already counts as made.
    const fresh = await api.projects.get({ params: talk });
    expect(fresh).toMatchObject({ ok: true, data: { approval: { state: 'approved' } } });
    expect(fresh.ok && fresh.data.madeAt).toBeTruthy();
    expect((await api.jobs.start({ params: talk, body: { kind: 'undo' } })).ok).toBe(true);
    await h.db.updateTable('jobs').set({ status: 'failed' }).where('status', '=', 'queued').execute();
    await api.projects.saveStoryboard({ params: talk, body: { storyboard: { ...story, title: 'Edited' } } });

    expect((await api.jobs.start({ params: talk, body: { kind: 'trim' } })).status).toBe(422);
    expect((await api.jobs.start({ params: talk, body: { kind: 'trim', cuts: [{ start: 4, end: 3 }] } })).status).toBe(422);
    expect((await api.jobs.start({ params: talk, body: { kind: 'patch', section: '--no-cache' } })).status).toBe(400);
    const patched = await api.jobs.start({ params: talk, body: { kind: 'patch', section: 'hook', label: 'bigger title', marks: ['m1'] } });
    expect(patched).toMatchObject({ ok: true, data: { kind: 'patch', status: 'queued' } });
    const stored = await h.db.selectFrom('jobs').select('input').where('id', '=', patched.ok ? patched.data.id : '').executeTakeFirstOrThrow();
    expect(stored.input).toEqual({ section: 'hook', label: 'bigger title', marks: ['m1'] });
  });
});
