'use client';

import type { Job, Mark, Project } from '@contentskills/api-schema';
import { ActionIcon, Button, Card, Group, Modal, Portal, Select, Skeleton, Slider, Stack, Text, Textarea, Tooltip } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, unwrap } from '@/lib/api';
import { clock } from '@/lib/clock';
import { projectKeys } from '@/lib/queries/projects';
import { setReviewFocus } from '@/lib/review-focus';
import { saveLink } from '@/lib/save-link';
import { fixNowLabel, handToAgent, noteRequest, sceneToFill, sendingTo } from './agent-request';
import { pictureComing } from './edit-state';
import { Edits, shotName } from './edits';
import { LivePlayer, type DrawnClip, type LiveHandle, type LiveState, type SeenScenes } from './live-player';
import { MakeVideo, scenesLeft } from './make-video';
import { isActive, jobKeys } from '@/lib/queries/jobs';
import { marksQuery } from './notes';
import { SceneClip } from './scene-clip';
import { drawsEffects, scenesSeen } from './scene-seen';
import { jobWords, useJobs } from './use-jobs';
import { sameItem, type TimelineItem } from './timeline-items';
import { useTimelineDelete } from './use-timeline-delete';

/** What is being written about one shot and not yet sent: kept per shot, so switching shots loses nothing. */
type Draft = { note: string; range: { start: number; end: number } | null; pin: { blob: Blob; preview: string; at: number } | null; pinOff: boolean };
const EMPTY: Draft = { note: '', range: null, pin: null, pinOff: false };

const ROWS_KEY = 'cs-review-rows';
const SPEEDS = ['1', '1.5', '2', '0.5'];
const TICK_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
const overlaps = (item: { start: number; end: number }, span: { start: number; end: number }) => item.start < span.end - 0.01 && item.end > span.start + 0.01;

/** Puts items that overlap in time on rows of their own, as the open-source timeline does. */
function stack<T extends { start: number; end: number }>(items: T[], most = 4): { rows: number; placed: (T & { row: number })[] } {
  const ends: number[] = [];
  const placed = [...items]
    .sort((a, b) => a.start - b.start)
    .map((item) => {
      let row = ends.findIndex((end) => end <= item.start + 0.01);
      if (row < 0) row = ends.length < most ? ends.length : ends.indexOf(Math.min(...ends));
      ends[row] = item.end;
      return { ...item, row };
    });
  return { rows: Math.max(1, ends.length), placed };
}

const onMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** One row of the timeline: a name in the gutter, then the track, which is as wide as the zoom makes it. */
function Row({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="cs-row">
      <b>{label}</b>
      {children}
    </div>
  );
}

/** A small line icon, in the colour of the text around it. */
function Icon({ d }: { d: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

// A shot's state on the strip, in words anyone reads at a glance.
const PLAN_WORDS = { waiting: 'Waiting', working: 'Working…', ready: 'Ready', fix: 'Fixing…' } as const;

/** Asks people often make of a shot: what the chip says, and the note it writes. */
const IDEAS = [
  ['Make text bigger', 'Make the text bigger'],
  ['Swap graphic', 'Swap this graphic for a different one'],
  ['Trim pause', 'Trim the pause in this shot'],
] as const;

type Standing = { tone: 'run' | 'wait' | 'ok' | 'fail'; lead?: string; title: string; help: string; ready: number; draw?: true };

/**
 * Where the edit stands, as a title and one line: what is ready, and what the user can do about it now.
 * `unseen` is how many scenes are in the video with graphics that are not on screen yet (null until the picture has said),
 * `drawing` whether those are on their way, and `notes` how many of the user's notes the agent has and has not finished.
 * `lead` is what the agent is doing and `title` the count beside it, which the banner sets apart.
 */
function standing({ project, job, failed, unseen, drawing, notes }: { project: Project; job: Job | null; failed: string | null; unseen: number | null; drawing: boolean; notes: number }): Standing | null {
  const plan = project.scenePlan;
  const { left, all } = scenesLeft(project);
  const ready = Math.max(0, all - left - (unseen ?? 0));
  const shots = (n: number) => `${n} shot${n === 1 ? '' : 's'}`;
  const said = (tone: Standing['tone'], title: string, help: string, lead?: string): Standing => ({ tone, title, help, ready, ...(lead ? { lead } : {}) });
  const count = `${ready} of ${shots(all)} ready`;
  // A note the agent has comes first: it is what the user is waiting to hear about.
  const meanwhile = notes > 0 ? `Your agent has your note${notes === 1 ? '' : 's'} and fixes ${notes === 1 ? 'that shot' : 'those shots'} next.` : 'Click any shot below to request an edit while it finishes.';
  if (failed) return said('fail', 'Could not make the video', failed);
  if (!plan) return null;
  if (!plan.planned)
    return plan.active
      ? said('run', 'Agent picking graphics', 'Preview the cut while it chooses what goes on each shot.')
      : said('wait', 'No graphics yet', 'Ask your agent to add them, or click Make the video to export the cut as it is.');
  if (left > 0)
    return plan.active
      ? said('run', count, meanwhile, 'Agent adding graphics')
      : said('wait', `Agent stopped at ${all - left} of ${shots(all)}`, 'Ask it to continue, or click Make the video to export it as it is.');
  if (unseen)
    return drawing
      ? said('run', count, meanwhile, 'Agent rendering graphics')
      : { ...said('wait', `${shots(unseen)} not loaded here`, 'Click Load now to preview their graphics. The export has them either way.'), draw: true };
  if (job?.kind === 'graphics' && !drawsEffects(job)) return said('run', 'Agent updating graphics', notes > 0 ? meanwhile : 'Preview the video while it works.');
  return said('ok', unseen === null ? 'Every shot has its graphics' : all === 1 ? 'Your shot is ready' : `All ${all} shots ready`, 'Preview your video, request any tweaks below, or click Make the video to export.');
}

/** That, over the editor: dark while the agent works, a white card when it rests, with the three steps to a video beside it. */
function EditProgress({ said, project, onDraw }: { said: Standing; project: Project; onDraw: () => void }) {
  const plan = project.scenePlan;
  const all = scenesLeft(project).all;
  const done = said.tone === 'ok';
  return (
    <div className="cs-standing" data-tone={said.tone} role="status">
      <span className="cs-standing-mark" aria-hidden>
        {said.tone === 'run' ? <i className="cs-spin" /> : done ? '✓' : '!'}
      </span>
      <div className="cs-standing-words">
        <b>
          {said.lead ? (
            <>
              {said.lead}: <em>{said.title}</em>
            </>
          ) : (
            said.title
          )}
        </b>
        <span>{said.help}</span>
      </div>
      {said.draw && (
        <Button size="compact-sm" variant="default" style={{ flexShrink: 0 }} onClick={onDraw}>
          Load now
        </Button>
      )}
      {/* The way to a video in three marks, so "now" has a before and an after. They are not buttons: the one that makes the video is in the page's header. */}
      {plan && said.tone !== 'fail' && (
        <ol className="cs-standing-steps" aria-label="The steps to your video">
          <li data-step="done">1. Cut</li>
          <li data-step={done ? 'done' : 'now'}>2. Graphics{!done && plan.planned ? ` ${said.ready}/${all}` : ''}</li>
          <li data-step={done ? 'now' : 'next'}>3. Export</li>
        </ol>
      )}
      {said.tone === 'run' && <i className="cs-standing-bar" style={{ width: `${plan?.planned && all > 0 ? Math.round((said.ready / all) * 100) : 0}%` }} aria-hidden />}
    </div>
  );
}

/**
 * The video editor. Before the video is made it plays the storyboard live, as it is at that moment, so the graphics can be
 * watched arriving scene by scene; after, it plays the video. Either way: watch it, choose a shot and say what should change
 * there, and follow every instruction's state while it keeps playing.
 */
export function ReviewMode({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const jobs = useJobs(project.name);
  const video = useRef<HTMLVideoElement>(null);
  const place = useRef<{ path: string; at: number } | null>(null);
  const [time, setTime] = useState(0);
  // The chosen shot is state of its own, not where the playhead is: a draft stays on its shot while the video plays on.
  const [selected, setSelected] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [playing, setPlaying] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const livePlayer = useRef<LiveHandle>(null);
  const [liveState, setLiveState] = useState<LiveState>('loading');
  const [muted, setMuted] = useState(false);
  // Cuts marked but not yet made: several can be marked across the video and made in one go, as on the open-source page.
  const [cuts, setCuts] = useState<{ start: number; end: number }[]>([]);
  const [confirmingTrim, trimModal] = useDisclosure(false);
  const [confirmingFinish, finishModal] = useDisclosure(false);
  /** Which video is on screen: the latest, or an earlier version kept beside it. */
  const [version, setVersion] = useState('latest');
  const [zoom, setZoom] = useState(1);
  const noteBox = useRef<HTMLTextAreaElement>(null);

  const marks = useQuery(marksQuery(project.name));
  const duration = project.duration ?? 0;
  /** Nothing is made yet, and there is a storyboard to play in its place. */
  const live = project.madeAt === null && project.sections.length > 0 && duration > 0;
  const files = useQuery({
    queryKey: ['projects', 'one', project.name, 'video', jobs.latest('make')?.id, jobs.latest('patch')?.id, jobs.latest('trim')?.id, jobs.latest('undo')?.id, ...(live ? [jobs.latest('graphics')?.id] : [])],
    queryFn: async () => (await unwrap(api.files.list({ params: { name: project.name }, query: { prefix: 'out/' } }))).files,
    staleTime: 20 * 60 * 1000,
    placeholderData: live ? keepPreviousData : undefined,
  });
  // The scenes whose effects were drawn: they arrive one by one while a job runs.
  const drawn = useQuery({
    queryKey: ['projects', 'one', project.name, 'drawn', jobs.list[0]?.id, jobs.active === null],
    queryFn: async () => (await unwrap(api.files.list({ params: { name: project.name }, query: { prefix: 'out/sections/' } }))).files,
    enabled: live,
    placeholderData: keepPreviousData,
    refetchInterval: jobs.active ? 2500 : false,
  });
  const clips = useMemo<DrawnClip[]>(
    () =>
      (drawn.data ?? []).flatMap((file) => {
        const id = /^out\/sections\/([a-z0-9-]+)\.json$/.exec(file.path)?.[1];
        const clip = id && drawn.data?.find((other) => other.path === `out/sections/${id}.mp4`);
        return id && clip ? [{ id, version: `${clip.updatedAt} ${file.updatedAt}` }] : [];
      }),
    [drawn.data],
  );
  // What the picture on screen says it shows, and from that the scenes that are seen as they will be.
  const [seen, setSeen] = useState<SeenScenes | null>(null);
  const [visible, setVisible] = useState<ReadonlySet<string> | null>(null);
  const filled = (project.scenePlan?.planned ? project.scenePlan.scenes : []).filter((scene) => scene.state === 'ready' || scene.state === 'fix').map((scene) => scene.section);
  const filledList = filled.join(' ');
  useEffect(() => setVisible((before) => scenesSeen(before, filledList.split(' ').filter(Boolean), seen, project.revision)), [filledList, seen, project.revision]);
  const unseen = live && visible ? filled.filter((id) => !visible.has(id)).length : 0;
  /** Effects are being drawn, or will be without anyone asking: the agent is still sending scenes, or the last clips are being fetched. */
  const drawingNow = jobs.list.some((job) => isActive(job) && drawsEffects(job));
  const drawing = drawingNow || jobs.active?.kind === 'graphics' || drawn.isPlaceholderData || (seen !== null && seen.revision !== project.revision);
  const drawEffects = () => jobs.start.mutate({ kind: 'preview', effects: true });
  const versions = useMemo(
    () =>
      (files.data ?? [])
        .filter((file) => /^out\/cut-v\d+\.mp4$/.test(file.path) && file.url)
        .sort((a, b) => Number(b.path.match(/\d+/)?.[0]) - Number(a.path.match(/\d+/)?.[0])),
    [files.data],
  );
  const earlier = version === 'latest' ? null : (versions.find((file) => file.path === version) ?? null);
  const source = earlier ?? (project.finishedAt ? files.data?.find((file) => file.path === 'out/final.mp4') : null) ?? files.data?.find((file) => file.path === 'out/cut.mp4');
  const sheet = files.data?.find((file) => file.path === 'out/qa.png');

  const [rows, setRowsState] = useState(false);
  // "Show graphics, captions and sound" is remembered between visits, as on the open-source page.
  useEffect(() => setRowsState(globalThis.localStorage?.getItem(ROWS_KEY) === '1'), []);
  const setRows = (next: boolean) => {
    setRowsState(next);
    globalThis.localStorage?.setItem(ROWS_KEY, next ? '1' : '0');
  };
  // What is chosen on the detail rows, to delete it. It stays chosen when the rest of the video changes around it.
  const [picked, setPicked] = useState<{ item: TimelineItem; lane: string; revision: number } | null>(null);
  // The effects of a scene are a drawn clip, which no longer fits once something on it changed: it is drawn again, a moment
  // after the last change. When that is refused the video is busy, and the next scene the agent sends draws it too.
  const redraw = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(redraw.current), []);
  const redrawAround = (item: TimelineItem) => {
    const touched = project.sections.filter((entry) => entry.start < item.end + 0.5 && entry.end > item.start - 0.5);
    if (!live || !touched.some((entry) => clips.some((clip) => clip.id === entry.id))) return;
    clearTimeout(redraw.current);
    redraw.current = setTimeout(() => {
      void api.jobs.start({ params: { name: project.name }, body: { kind: 'preview', effects: true } }).then(() => queryClient.invalidateQueries({ queryKey: jobKeys.list(project.name) }));
    }, 1200);
  };
  const timeline = useTimelineDelete(project, jobs, earlier !== null, redrawAround);
  const pickedItem = rows && picked ? sameItem(project, picked.lane, picked.item, picked.revision) : undefined;
  const deletePicked = () => {
    if (picked && pickedItem) timeline.remove(pickedItem, picked.lane);
  };
  // A press anywhere else lets go of it, except on the video: watching the moment first is part of deciding.
  useEffect(() => {
    if (!picked) return;
    const onPress = (event: PointerEvent) => {
      if (!(event.target as HTMLElement | null)?.closest('.cs-lane button, .cs-picked, .cs-edit-stage')) setPicked(null);
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [picked]);
  const drag = useRef<number | null>(null);
  const [speed, setSpeed] = useState('1');
  const [loop, setLoop] = useState(false);
  const history = useQuery({
    queryKey: ['projects', 'one', project.name, 'history', jobs.latest('patch')?.id, jobs.latest('trim')?.id, jobs.latest('undo')?.id],
    queryFn: () => unwrap(api.projects.history({ params: { name: project.name } })),
    enabled: project.kind === 'footage',
  });
  const fps = Number((project.storyboard as { fps?: unknown }).fps) || 30;

  useEffect(() => {
    if (video.current) video.current.playbackRate = Number(speed);
  }, [speed, files.data, source?.path]);

  const shotAt = (seconds: number) => project.sections.find((candidate) => seconds >= candidate.start - 0.001 && seconds < candidate.end) ?? project.sections.at(-1) ?? null;
  const playingShot = shotAt(time);
  const section = project.sections.find((candidate) => candidate.id === selected) ?? playingShot;
  const key = section?.id ?? '_';
  const draft = drafts[key] ?? EMPTY;
  const note = draft.note;
  const range = draft.range;
  const patch = (next: Partial<Draft>, id = key) => setDrafts((current) => ({ ...current, [id]: { ...(current[id] ?? EMPTY), ...next } }));
  const setRange = (next: { start: number; end: number } | null) => patch({ range: next });
  const span = range ?? (section ? { start: section.start, end: section.end } : { start: 0, end: Math.max(1, duration) });
  /**
   * The agent reads the notes itself: between its calls while scenes are left, and after the last one for as long as their
   * effects are being drawn (it waits for notes then: contentskills_watch_notes).
   */
  const listening = live && project.scenePlan?.active === true && (scenesLeft(project).left > 0 || drawingNow);
  // Play counts from the moment the button is there: a press while the live picture still loads starts it once it can.
  const canPlay = live ? liveState !== 'failed' : Boolean(source?.url);
  const seek = (seconds: number) => {
    if (live) livePlayer.current?.seek(seconds);
    else if (video.current) video.current.currentTime = seconds;
    setTime(seconds);
  };
  const play = () => (live ? livePlayer.current?.play() : void video.current?.play());
  const pause = () => (live ? livePlayer.current?.pause() : video.current?.pause());
  const selectShot = (entry: Project['sections'][number], at = entry.start) => {
    setSelected(entry.id);
    seek(at);
  };
  const toggle = () => ((live ? playing : video.current?.paused === false) ? pause() : play());
  /** Where the live picture is, as it moves. */
  const onLiveTime = (at: number, moving: boolean) => {
    if (moving && loop && range && (at >= range.end || at < range.start - 0.05)) return livePlayer.current?.seek(range.start);
    // Once made, the video carries on from here.
    place.current = { path: 'out/cut.mp4', at };
    setTime(at);
    setPlaying(moving);
    if (!moving && playing && loop && !range && at >= duration - 0.05) livePlayer.current?.play(); // from the start again
  };
  // The chosen shot follows the playhead, unless something is being written: then it stays put until the user moves it.
  const playingId = playingShot?.id ?? null;
  useEffect(() => {
    if (!playingId || playingId === selected) return;
    if ((drafts[selected ?? '']?.note ?? '').trim() || document.activeElement === noteBox.current) return;
    setSelected(playingId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playingId]);

  // The frame on screen, as a picture: pinned to a draft when the user starts typing, and sent with the instruction.
  const grab = async (): Promise<Draft['pin']> => {
    const element = video.current;
    if (!element || !element.videoWidth) return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(element.videoWidth / 2);
    canvas.height = Math.round(element.videoHeight / 2);
    try {
      canvas.getContext('2d')?.drawImage(element, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
      return blob ? { blob, preview: URL.createObjectURL(blob), at: element.currentTime } : null;
    } catch {
      return null;
    }
  };
  const pinFrame = async (id = key) => {
    const pin = await grab();
    if (!pin) return;
    setDrafts((current) => {
      const old = current[id]?.pin;
      if (old) URL.revokeObjectURL(old.preview);
      return { ...current, [id]: { ...(current[id] ?? EMPTY), pin, pinOff: false } };
    });
  };
  const type = (text: string) => {
    patch({ note: text });
    if (text.trim() && !draft.note.trim() && !draft.pin && !draft.pinOff) void pinFrame(key);
  };

  // While the editor is open the page gives it the room, and the page's "more" menu carries what is rarely needed.
  const downloadName = `${(project.title ?? project.name).replace(/[^\w .-]+/g, '').trim() || project.name}.mp4`;
  useLayoutEffect(() => {
    setReviewFocus({ download: source?.url ? { url: source.url, name: downloadName } : null, sheet: sheet?.url ?? null });
  }, [source?.url, sheet?.url, downloadName]);
  useLayoutEffect(() => () => setReviewFocus(null), []);
  // A pinned frame's preview is a link the browser holds open: let every one go when the editor closes.
  const draftsNow = useRef(drafts);
  draftsNow.current = drafts;
  useEffect(
    () => () => {
      for (const draft of Object.values(draftsNow.current)) if (draft.pin) URL.revokeObjectURL(draft.pin.preview);
    },
    [],
  );

  // The open-source review page's keys: space plays, the arrows step a frame (with shift, a second),
  // up and down move between scenes while the focus is on the timeline (elsewhere they scroll the page), M writes a
  // note, L loops, Esc clears the range. Backspace or Delete deletes what is chosen on the detail rows, and the usual undo
  // keys bring it back. A key pressed on a button, a link, a slider, a tab or a menu item is that control's.
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = (event) => {
    const target = event.target as HTMLElement | null;
    const typing = Boolean(target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable));
    const inDialog = Boolean(target?.closest('[role="dialog"]'));
    if (!typing && !inDialog && !event.shiftKey && !event.altKey) {
      const command = event.metaKey || event.ctrlKey;
      if (command && event.key.toLowerCase() === 'z' && timeline.canUndo) {
        event.preventDefault();
        timeline.undo();
        return;
      }
      if (!command && (event.key === 'Backspace' || event.key === 'Delete')) {
        if (pickedItem) {
          event.preventDefault();
          if (!event.repeat) deletePicked();
        } else if (target?.closest('.cs-lane button:not([aria-pressed])')) {
          notifications.show({ message: 'This cannot be deleted on its own. To take out words, cut that part of the video; for anything else, write a note.' });
        }
        return;
      }
    }
    if (event.key === 'Escape') {
      if (pickedItem && !typing) {
        setPicked(null);
        return;
      }
      setRange(null);
      if (typing) target?.blur();
      return;
    }
    if ((live ? !canPlay : !video.current) || typing || event.metaKey || event.ctrlKey || event.altKey) return;
    const at = live ? time : (video.current?.currentTime ?? 0);
    const index = project.sections.findIndex((candidate) => at >= candidate.start - 0.001 && at < candidate.end);
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (!target?.closest('.cs-zoom')) return;
      const next = project.sections[Math.max(0, Math.min(project.sections.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))];
      if (!next) return;
      event.preventDefault();
      selectShot(next);
      return;
    }
    // Space plays and pauses wherever the focus is, as in any editor: after a click on a scene, a note or a button
    // the focus is on that control, and the video itself would otherwise toggle a second time (its own key). Enter
    // still presses a focused button. Only a tab, a menu or a list keeps its own space. The timeline's ruler and the bar
    // under the video are sliders that do nothing with space, and a click to jump leaves the focus on them: space plays.
    if (event.key === ' ') {
      // A dialog over the editor keeps its own keys.
      if (target?.closest('[role="dialog"]')) return;
      if (target?.closest('[role="tab"], [role="menuitem"], [role="option"], [role="listbox"], [role="combobox"]')) return;
      // On the video itself the browser's own controls already play and pause on space: doing it here too undoes it.
      if (target && target === video.current) return;
      event.preventDefault();
      if (!event.repeat) toggle();
      return;
    }
    if (target?.closest('button, a, [role="slider"], [role="tab"], [role="menuitem"]')) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      pause();
      seek(Math.max(0, at + (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 1 : 1 / fps)));
    } else if (event.key === 'm' || event.key === 'M') {
      event.preventDefault();
      pause();
      noteBox.current?.focus();
    } else if (event.key === 'l' || event.key === 'L') {
      setLoop((current) => !current);
    }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event);
    globalThis.addEventListener('keydown', onKey);
    return () => globalThis.removeEventListener('keydown', onKey);
  }, []);

  // "Fix now" is for this note alone. While the agent fills in the scenes it reads the notes itself, so saving it is enough;
  // otherwise the note is marked as handed over and a request for it is copied. "Add note" only saves it, to send several
  // together. Either way the pinned frame goes with the note and the shot's draft is cleared.
  const add = useMutation({
    mutationFn: async ({ kind, fix }: { kind: Mark['kind']; fix: boolean }) => {
      const id = key;
      const held = draft;
      const where = span;
      const pictures: string[] = [];
      // Every instruction carries a picture of what was on screen, so the agent sees what the user saw: the frame pinned
      // while typing, or failing that the frame showing now. Only a frame the user removed on purpose is left out.
      const frame = held.pin ?? (held.pinOff ? null : await grab());
      if (frame) {
        // The picture is a help, not a condition: if it cannot be saved the instruction is still saved.
        try {
          const path = `review-shots/${frame.at.toFixed(2)}s-${Date.now()}.jpg`;
          const { file, upload } = await unwrap(api.files.createUpload({ params: { name: project.name }, body: { path, contentType: 'image/jpeg' } }));
          const sent = await fetch(upload.url, { method: upload.method, headers: upload.headers, body: frame.blob });
          if (!sent.ok) throw new Error('upload refused');
          await unwrap(api.files.completeUpload({ params: { name: project.name, id: file.id } }));
          pictures.push(path);
        } catch {
          notifications.show({ color: 'yellow', message: 'The frame could not be attached, so this instruction was saved without its picture.' });
        }
        if (frame !== held.pin) URL.revokeObjectURL(frame.preview);
      }
      const text = held.note.trim() || (kind === 'cut' ? 'Remove this part' : '');
      const mark = await unwrap(api.marks.add({ params: { name: project.name }, body: { note: text, kind, stage: 'video', section: section?.id ?? '', start: where.start, end: where.end, shots: pictures } }));
      const request = fix && !listening ? noteRequest(project.name, mark, { footage: project.kind === 'footage', made: project.madeAt !== null, scene: sceneToFill(project, mark.section) }) : null;
      if (request) await unwrap(api.marks.update({ params: { name: project.name, id: mark.id }, body: { status: 'in-progress' } }));
      return { id, sent: held.note, request };
    },
    onSuccess: async ({ id, sent, request }) => {
      setDrafts((current) => {
        const next = { ...current };
        const draft = next[id];
        if (draft?.pin) URL.revokeObjectURL(draft.pin.preview);
        // What was typed while this one was being saved is the start of the next instruction: keep it.
        const more = draft && draft.note !== sent ? (draft.note.startsWith(sent) ? draft.note.slice(sent.length).trimStart() : draft.note) : '';
        if (draft && more) next[id] = { ...draft, note: more, pin: null };
        else delete next[id];
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: marksQuery(project.name).queryKey });
      if (request) return handToAgent(request, 'Your note', undefined, { project: project.name });
      notifications.show({ id: 'note-saved', message: listening ? 'Sent to your agent. It fixes this shot next: nothing else to do.' : 'Note saved. Add more, then send them all to your agent.' });
    },
    onError: (error) => notifications.show({ color: 'red', message: error.message }),
  });
  const setFinal = useMutation({
    mutationFn: (finished: boolean) => unwrap(finished ? api.projects.finish({ params: { name: project.name }, body: earlier ? { file: earlier.path } : {} }) : api.projects.reopen({ params: { name: project.name } })),
    onSuccess: (next) => {
      queryClient.setQueryData(projectKeys.one(project.name), next);
      notifications.show({ message: next.finishedAt ? 'Finished. This version is kept as it is.' : 'Reopened.' });
      setVersion('latest');
      void files.refetch();
    },
    onError: (error) => notifications.show({ color: 'red', message: error.message }),
  });

  /** Where on the timeline a pointer is, in seconds. */
  const timeAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((event.clientX - box.left) / box.width) * duration));
  };

  const markCut = (start: number, end: number) =>
    setCuts((current) => {
      // Cuts that touch become one.
      const all = [...current, { start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100 }].sort((a, b) => a.start - b.start);
      const merged: { start: number; end: number }[] = [];
      for (const cut of all) {
        const last = merged.at(-1);
        if (last && cut.start <= last.end + 0.02) last.end = Math.max(last.end, cut.end);
        else merged.push({ ...cut });
      }
      return merged.slice(0, 20);
    });
  const cutSeconds = cuts.reduce((sum, cut) => sum + (cut.end - cut.start), 0);
  // Stills of each section, when the scenes have been drawn: the timeline shows them behind the names.
  // A talking-head video has one still a section (out/review/02-<section>.jpg). A faceless one has one a shot
  // (out/review/05-<shot>.jpg), numbered over the whole video, and a section holds several shots: it shows its first.
  const shotOrder = project.sections.flatMap((entry) => entry.shots ?? []);
  const thumbOf = (index: number, id: string) => {
    const first = project.sections[index]?.shots?.[0];
    const [number, name] = first ? [shotOrder.indexOf(first), first] : [index, id];
    const exact = `out/review/${String(number + 1).padStart(2, '0')}-${name}.jpg`;
    // Numbered otherwise (stills drawn before shots were added or moved): the still of that name is still the nearest picture.
    const found = files.data?.find((file) => file.path === exact) ?? files.data?.find((file) => file.path.replace(/^out\/review\/\d+/, '') === `-${name}.jpg`);
    if (found?.url) return found.url;
    // Not drawn yet: the plain picture of that sentence, from the cut.
    const scene = /^scene-(\d+)$/.exec(id)?.[1];
    return (scene && files.data?.find((file) => file.path === `out/draft/${scene.padStart(2, '0')}.jpg`)?.url) || null;
  };
  // What is happening to one section: being re-made now, or its last change failed.
  // A whole-video make re-makes every section.
  const stateOf = (id: string): 'working' | 'failed' | null => {
    if (jobs.active?.section === id || jobs.active?.kind === 'make') return 'working';
    const last = jobs.list.find((job) => job.section === id && (job.kind === 'patch' || job.kind === 'preview'));
    return last?.status === 'failed' && last.kind === 'patch' ? 'failed' : null;
  };

  // Notes left on the storyboard are about what is played here until the video is made.
  const videoMarks = (marks.data ?? []).filter((mark) => mark.stage === 'video' || live);
  const open = videoMarks.filter((mark) => mark.status !== 'done' && mark.kind !== 'keep');
  // What the selection holds: the words spoken there.
  const lane = (id: string) => project.lanes.find((entry) => entry.id === id)?.items.filter((item) => overlaps(item, span)) ?? [];
  const said = lane('words').map((item) => item.label).join(' ');
  const onScreen = [...new Set([...lane('graphics'), ...lane('layouts'), ...lane('effects'), ...lane('transitions')].map((item) => item.label))];
  const shotNumber = section ? project.sections.indexOf(section) + 1 : 0;
  const tick = TICK_STEPS.find((step) => duration / step <= 12 * zoom) ?? 600;
  const pct = (seconds: number) => `${(seconds / duration) * 100}%`;
  const canTrim = project.kind === 'footage' && !project.finishedAt && !jobs.busy && section !== null && !earlier;

  const submit = (kind: Mark['kind'], fix = false) => {
    if (!add.isPending) add.mutate({ kind, fix });
  };
  // Full screen brings the browser's own controls with it, and gives them back on the way out.
  const fullScreen = () => {
    if (live) return void stage.current?.requestFullscreen().catch(() => undefined);
    const element = video.current;
    if (!element) return;
    element.controls = true;
    const leave = () => {
      if (document.fullscreenElement === element) return;
      element.controls = false;
      document.removeEventListener('fullscreenchange', leave);
    };
    document.addEventListener('fullscreenchange', leave);
    void element.requestFullscreen().catch(leave);
  };

  /** Where the edit stands, said in the banner; the button that makes the video waits, quiet, until it says every shot is ready. */
  const stands = live
    ? standing({
        project,
        job: jobs.active,
        unseen: visible ? unseen : null,
        drawing,
        notes: listening ? open.length : 0,
        failed: jobs.list.find((job) => job.kind === 'make')?.status === 'failed' ? (jobs.latest('make')?.error ?? 'try again') : null,
      })
    : null;

  return (
    <Stack gap="md" className="cs-review">
      {/* What acts on the whole video sits in the page's one slim header; the rest is in its "more" menu. */}
      <Portal target="#cs-project-actions">
        <Group justify="flex-end" gap="xs" wrap="nowrap">
          {versions.length > 0 && !project.finishedAt && (
            <Select
              aria-label="Which version to watch"
              size="xs"
              w={180}
              allowDeselect={false}
              value={version}
              onChange={(value) => value && setVersion(value)}
              data={[{ value: 'latest', label: 'Watching: latest' }, ...versions.map((file) => ({ value: file.path, label: `Earlier: version ${file.path.match(/\d+/)?.[0]}` }))]}
            />
          )}
          {project.madeAt === null ? (
            <MakeVideo project={project} jobs={jobs} notes={open.length} hold={stands?.tone === 'run' || stands?.tone === 'wait'} />
          ) : (
          <Button
            size="compact-md"
            className="cs-b1 cs-act"
            variant={project.finishedAt ? 'default' : 'filled'}
            loading={setFinal.isPending}
            title={project.finishedAt ? undefined : 'Marks this version as the finished one. You can reopen it.'}
            onClick={() => (project.finishedAt ? setFinal.mutate(false) : open.length > 0 || earlier ? finishModal.open() : setFinal.mutate(true))}
          >
            {project.finishedAt ? 'Reopen video' : 'Finish video ✓'}
          </Button>
          )}
          {/* In plain sight, not in the "more" menu: it is what people come here for. */}
          {source?.url && (
            <Button size="compact-md" className="cs-b1 cs-save" component="a" href={saveLink(source.url, downloadName)} download={downloadName}>
              Download video
            </Button>
          )}
        </Group>
      </Portal>

      {/* The video, what to say about the chosen shot, and every instruction with its state: side by side, always in view. */}
      <div className="cs-edit">
        {/* Beside the picture, over the note box and the list: the picture keeps its size, and the eye lands here next. */}
        {stands && <EditProgress said={stands} project={project} onDraw={drawEffects} />}
        <div className="cs-edit-stage">
          <div className="cs-phone" ref={stage}>
            {live ? (
              <LivePlayer
                ref={livePlayer}
                project={project}
                clips={clips}
                speed={Number(speed)}
                muted={muted}
                onState={setLiveState}
                onTime={onLiveTime}
                onScenes={setSeen}
                onPress={toggle}
                // Without a live picture, the drawn one of the scene is what there is.
                // eslint-disable-next-line @next/next/no-img-element
                fallback={section && thumbOf(shotNumber - 1, section.id) ? <img src={thumbOf(shotNumber - 1, section.id) ?? undefined} alt={section.title} /> : null}
              />
            ) : files.isPending ? (
              <Skeleton h="100%" />
            ) : source?.url ? (
              <video
                ref={video}
                key={source.path}
                src={source.url}
                crossOrigin="anonymous"
                playsInline
                muted={muted}
                loop={loop && !range}
                preload="metadata"
                aria-label="The video"
                onClick={(event) => {
                  if (!event.currentTarget.controls) toggle();
                }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                // A new link to the same video (a job started or ended) loads it again: carry on from where it was.
                onLoadedMetadata={(event) => {
                  const element = event.currentTarget;
                  const was = place.current;
                  if (was?.path !== source.path || element.currentTime > 0 || was.at >= element.duration) return;
                  element.currentTime = was.at;
                  if (playing) element.play().catch((error: unknown) => error instanceof DOMException && error.name === 'AbortError' ? undefined : setPlaying(false)); // aborted: another new link, which plays it
                }}
                onTimeUpdate={(event) => {
                  if (event.currentTarget.readyState === 0) return; // being loaded again: 0:00 is not where the viewer is
                  const at = event.currentTarget.currentTime;
                  place.current = { path: source.path, at };
                  // With a range marked, Loop plays that range over.
                  if (loop && range && (at >= range.end || at < range.start - 0.05)) event.currentTarget.currentTime = range.start;
                  // A stretch marked to be cut is skipped, so the video plays as it will be.
                  // Cuts are marked on the latest video; an earlier version has its own timing and plays whole.
                  const skipped = earlier ? undefined : cuts.find((cut) => at >= cut.start && at < cut.end - 0.03);
                  if (skipped && !event.currentTarget.paused) event.currentTarget.currentTime = skipped.end;
                  setTime(at);
                }}
              />
            ) : (
              <Stack align="center" justify="center" h="100%" p="lg" gap="xs" style={{ position: 'absolute', inset: 0 }}>
                <Text c="var(--cs-on-stage)" size="sm" ta="center">
                  {files.isError
                    ? 'The video could not be loaded.'
                    : project.madeAt === null
                      ? project.check.problems.length > 0 && Object.keys(project.storyboard).length > 0
                        ? `Your agent has something to fix before this can play: ${project.check.problems[0]}`
                        : jobs.active
                          ? `${jobWords(jobs.active)}. It plays here in a moment.`
                          : 'There is nothing to play yet. It appears here as soon as your agent has made a start.'
                      : 'The video could not be found. Make it again from the storyboard.'}
                </Text>
                {files.isError && (
                  <Button size="compact-sm" variant="default" onClick={() => void files.refetch()}>
                    Try again
                  </Button>
                )}
              </Stack>
            )}
            {live && playing && liveState === 'loading' && (
              <div className="cs-live-note" role="status">
                <i className="cs-spin" aria-hidden />
                Loading your video. It will play in a moment.
              </div>
            )}
            {/* The picture leaves out effects that are not drawn yet: without a word it looks as if there were none. */}
            {live && playingShot && seen?.missing.includes(playingShot.id) && (
              <div className="cs-live-note">
                {drawing && <i className="cs-spin" aria-hidden />}
                {drawing ? `Rendering graphics for Shot ${project.sections.findIndex((entry) => entry.id === playingShot.id) + 1}…` : 'The graphics for this shot are not loaded here yet'}
              </div>
            )}
          </div>
          {/* A thin line under the picture to see and move where the video is. */}
          <Slider className="cs-scrub" aria-label="Position in the video" size={3} thumbSize={11} color="var(--cs-brand)" label={null} min={0} max={Math.max(0.1, duration)} step={0.01} value={Math.min(time, duration)} onChange={seek} disabled={!canPlay} />
          {/* One row of playback controls, and no second set drawn over the picture. */}
          <Group gap={2} className="cs-edit-controls">
            <ActionIcon size="md" variant="subtle" color="dark" aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause (Space)' : 'Play (Space)'} disabled={!canPlay} onClick={toggle}>
              <Icon d={playing ? 'M8 5v14M16 5v14' : 'M8 5v14l11-7z'} />
            </ActionIcon>
            <ActionIcon size="sm" variant="subtle" color="gray" className="cs-step" aria-label="Back one frame" title="Back one frame (←)" onClick={() => seek(Math.max(0, time - 1 / fps))}>
              <Icon d="M15 6l-6 6 6 6" />
            </ActionIcon>
            <ActionIcon size="sm" variant="subtle" color="gray" className="cs-step" aria-label="Forward one frame" title="Forward one frame (→)" onClick={() => seek(time + 1 / fps)}>
              <Icon d="M9 6l6 6-6 6" />
            </ActionIcon>
            <ActionIcon size="sm" variant={loop ? 'light' : 'subtle'} color={loop ? 'dark' : 'gray'} aria-pressed={loop} aria-label={range ? 'Loop the marked range' : 'Loop the video'} title={range ? 'Play the marked range over and over (L)' : 'Play the video over and over (L)'} onClick={() => setLoop(!loop)}>
              ↻
            </ActionIcon>
            {/* One press moves to the next speed, so the control is a single small button. */}
            <Button size="compact-xs" variant="subtle" color="gray" px={5} className="cs-speed" aria-label={`Playback speed ${speed}×. Press to change it.`} title="Playback speed" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? '1')}>
              {speed}×
            </Button>
            <Text className="cs-count" size="xs" mx="auto" style={{ whiteSpace: 'nowrap' }} title={earlier ? 'An earlier version' : undefined}>
              {clock(time)} / {clock(duration)}
            </Text>
            <ActionIcon size="sm" variant="subtle" color="gray" aria-pressed={muted} aria-label={muted ? 'Turn the sound on' : 'Turn the sound off'} title={muted ? 'Turn the sound on' : 'Turn the sound off'} onClick={() => setMuted(!muted)}>
              <Icon d={muted ? 'M5 10v4h3l4 4V6l-4 4zM16 9.5l5 5M21 9.5l-5 5' : 'M5 10v4h3l4 4V6l-4 4zM16 9a4 4 0 0 1 0 6'} />
            </ActionIcon>
            <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Full screen" title="Full screen" disabled={!canPlay} onClick={fullScreen}>
              <Icon d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </ActionIcon>
          </Group>
        </div>

        <div className="cs-edit-composer">
          <div>
            <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
              <Text fw={700} fz={19} lh={1.25} style={{ minWidth: 0 }}>
                {section ? (
                  <>
                    Shot {shotNumber} <span className="cs-shot-kind">· {shotName(section)}</span>
                  </>
                ) : (
                  'Whole video'
                )}
              </Text>
              <span className="cs-time-chip">
                {clock(span.start)} – {clock(span.end)}
                {range ? ' · part of this shot' : ''}
              </span>
            </Group>
            {/* If anything is said there, the words tell the user which moment this is better than a label would. */}
            {said && (
              <Text size="sm" c="dimmed" mt={4} lineClamp={2} title={said}>
                “{said.trim().replace(/[,;:]$/, '')}”
              </Text>
            )}
          </div>
          <div className="cs-note-box">
            <Textarea
              ref={noteBox}
              variant="unstyled"
              aria-label="What should change in this shot?"
              placeholder="What should change here? e.g. make this chart bigger"
              autosize
              minRows={3}
              maxRows={8}
              maxLength={2000}
              value={note}
              onChange={(event) => type(event.currentTarget.value)}
              onKeyDown={(event) => {
                // ⌘↵ = Fix now.
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && note.trim()) {
                  event.preventDefault();
                  submit('change', true);
                }
              }}
            />
            {/* The frame that was on screen when the typing began goes with the instruction, so "this" has a picture. */}
            {draft.pin ? (
              <div className="cs-pin">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={draft.pin.preview} alt={`The frame at ${clock(draft.pin.at)}, pinned to this edit`} />
                <div style={{ minWidth: 0 }}>
                  <Text size="xs" c="dimmed">
                    This picture of the video at {clock(draft.pin.at)} goes with your note
                  </Text>
                  <Group gap={4} mt={2}>
                    <Button size="compact-xs" className="cs-ghost" variant="default" title="Pin the frame on screen now instead" onClick={() => void pinFrame()}>
                      Replace
                    </Button>
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      color="gray"
                      onClick={() => {
                        if (draft.pin) URL.revokeObjectURL(draft.pin.preview);
                        patch({ pin: null, pinOff: true });
                      }}
                    >
                      Remove
                    </Button>
                  </Group>
                </div>
              </div>
            ) : (
              note.trim() &&
              source?.url && (
                <Button size="compact-xs" variant="subtle" color="gray" w="fit-content" onClick={() => void pinFrame()}>
                  + Add a picture of the video
                </Button>
              )
            )}
            {/* Drawn right to left, so the button that sends is last in the row and first with the keyboard. */}
            <Group gap="xs" className="cs-note-actions">
              <Button
                variant="filled"
                className="cs-go cs-b1"
                leftSection={<span aria-hidden>✦</span>}
                // Once there is something to save, the button says how to save it without leaving the keyboard.
                rightSection={note.trim() ? <kbd className="cs-keys">{onMac() ? '⌘↵' : 'Ctrl ↵'}</kbd> : undefined}
                loading={add.isPending && add.variables?.kind === 'change' && add.variables.fix}
                disabled={!note.trim() || add.isPending}
                title={listening ? 'Sends this note to your agent. It fixes this shot next.' : sendingTo() ? `Saves this note and sends a request for it alone to ${sendingTo()}.` : 'Saves this note and copies a request for it alone, to paste into your agent’s chat. Nothing starts until you paste it.'}
                onClick={() => submit('change', true)}
              >
                {fixNowLabel(listening)}
              </Button>
              {/* While the agent reads the notes itself there is nothing to collect and send. */}
              {!listening && (
                <Button
                  className="cs-b1"
                  variant="subtle"
                  color="gray"
                  loading={add.isPending && add.variables?.kind === 'change' && !add.variables.fix}
                  disabled={!note.trim() || add.isPending}
                  title="Saves this note for later. Add as many as you like, then send them to your agent together."
                  onClick={() => submit('change')}
                >
                  Add note
                </Button>
              )}
            </Group>
          </div>

          {/* A few things people ask for, one press away: it writes the note, and they send it. */}
          <Group gap={6} className="cs-try">
            <Text size="sm" c="dimmed" mr={2}>
              Try
            </Text>
            {IDEAS.map(([label, words]) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  type(words);
                  noteBox.current?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </Group>

          <div className="cs-more-rows">
          <details className="cs-more">
            <summary>
              <span>Adjust range</span>
              <small>
                {clock(span.start)} – {clock(span.end)}
              </small>
            </summary>
            <Text size="xs" c="dimmed" mb={6}>
              Feedback is about the whole shot unless you mark a part: play to a moment and set where it starts or ends.
            </Text>
            <Group gap={6}>
              <Button size="compact-sm" variant="default" onClick={() => setRange({ start: Math.max(0, Math.min(time, span.end - 0.1)), end: range?.end ?? span.end })}>
                Start at {clock(time)}
              </Button>
              <Button size="compact-sm" variant="default" onClick={() => setRange({ start: range?.start ?? span.start, end: Math.max(time, span.start + 0.1) })}>
                End at {clock(time)}
              </Button>
              {range && (
                <Button size="compact-sm" variant="subtle" color="gray" onClick={() => setRange(null)}>
                  Whole shot
                </Button>
              )}
            </Group>
            {/* Asking for a part to go needs no words. */}
            <Button
              mt={8}
              size="compact-sm"
              variant="subtle"
              color="red"
              w="fit-content"
              leftSection={<Icon d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 11v5M13.5 11v5" />}
              loading={add.isPending && add.variables?.kind === 'cut'}
              disabled={span.end <= span.start || add.isPending}
              title="Saves a note to remove this stretch. Nothing is cut until your agent has the notes."
              onClick={() => submit('cut')}
            >
              Remove {clock(span.start)} – {clock(span.end)}
            </Button>
          </details>
          {section && (
            <details className="cs-more">
              <summary>
                <span>Transcript and details</span>
              </summary>
              <Text size="sm">{section.title}</Text>
              {said && (
                <Text size="sm" c="dimmed" mt={4}>
                  <b>What was said:</b> {said}
                </Text>
              )}
              {onScreen.length > 0 && (
                <Text size="sm" c="dimmed" mt={4}>
                  <b>On screen:</b> {onScreen.join(', ')}
                </Text>
              )}
            </details>
          )}
          </div>
        </div>

        <Edits
          project={project}
          marks={videoMarks}
          loading={marks.isPending}
          failed={marks.isError}
          onRetry={() => void marks.refetch()}
          selected={section?.id ?? null}
          shotState={stateOf}
          jobs={jobs.list}
          videoBehind={!live && timeline.videoBehind}
          listening={listening}
          shotLoading={(id) => live && pictureComing(id, { filled, visible, drawing })}
          // Before the video is made, the line over the editor says what the worker is doing.
          working={jobs.active && !(live && project.scenePlan) ? jobWords(jobs.active) : null}
          emphasis={!note.trim()}
          onSelect={selectShot}
          onReview={(mark) => {
            const home = project.sections.find((entry) => entry.id === mark.section);
            if (home) setSelected(home.id);
            seek(mark.start);
            play();
          }}
        />
      </div>

      {project.sections.length > 0 && duration > 0 && (
        <div className="cs-shots">
          <Group justify="space-between" mb={6} className="cs-shots-head">
            <Group gap={8} align="baseline">
              <Text fw={700}>Shots</Text>
              <Text size="xs" c="dimmed" className="cs-count">
                {project.sections.length} · {clock(duration)}
              </Text>
              {pickedItem && (
                <Group gap={6} wrap="nowrap" className="cs-picked">
                  <Text size="xs" truncate>
                    <b>{pickedItem.label}</b> · {clock(pickedItem.start)}
                  </Text>
                  <Button
                    size="compact-sm"
                    className="cs-b3"
                    variant="default"
                    loading={timeline.pending}
                    disabled={timeline.refusal !== null}
                    title={timeline.refusal ?? 'Deletes it from the video (Backspace or Delete). You can undo it.'}
                    rightSection={<kbd className="cs-keys">⌫</kbd>}
                    onClick={deletePicked}
                  >
                    Delete
                  </Button>
                </Group>
              )}
            </Group>
            <Group gap={6}>
              {/* Trimming a shot to where the video is paused is always one click away; zoom comes with the detail rows. */}
              {project.kind === 'footage' && !live && (
                <>
                  <Button size="compact-sm" className="cs-b3 cs-ghost" variant="default" disabled={!canTrim || !playingShot || time - playingShot.start < 0.1} title="Cut the shot that is playing from its start to where the video is now" onClick={() => playingShot && markCut(playingShot.start, time)}>
                    ✂ Cut up to here
                  </Button>
                  <Button size="compact-sm" className="cs-b3 cs-ghost" variant="default" disabled={!canTrim || !playingShot || playingShot.end - time < 0.1} title="Cut the shot that is playing from where the video is now to its end" onClick={() => playingShot && markCut(time, playingShot.end)}>
                    ✂ Cut from here
                  </Button>
                </>
              )}
              {rows && (
                <>
                  <Text size="xs" c="dimmed">
                    Zoom
                  </Text>
                  <Slider aria-label="Zoom the timeline" w={110} size="sm" min={1} max={8} step={0.5} value={zoom} onChange={setZoom} label={(value) => `${value}×`} />
                </>
              )}
              <Tooltip
                multiline
                w={300}
                label={
                  <>
                    Space: play or pause · ← →: one frame (Shift: one second)
                    <br />
                    ↑ ↓: shots (on the strip) · M: write · L: loop · Esc: whole shot
                    <br />
                    Drag on the ruler to mark a part of the video.
                    <br />
                    Under “More detail”, click a graphic, effect or sound to choose it. ⌫: delete it · {onMac() ? '⌘Z' : 'Ctrl Z'}: undo
                    <br />“{fixNowLabel(listening)}” is for one note, “{sendingTo() ? 'Send notes to my agent' : 'Copy notes for my agent'}” for all of them: {sendingTo() ? `each sends one request to ${sendingTo()}.` : 'each copies one request to paste into your agent’s chat.'}
                  </>
                }
              >
                <ActionIcon size="sm" variant="default" aria-label="Keyboard shortcuts" visibleFrom="sm">
                  ?
                </ActionIcon>
              </Tooltip>
              <Button size="compact-sm" className="cs-b3 cs-ghost" variant="default" aria-pressed={rows} title="Show or hide zoom and the graphics, captions and sound under each shot" onClick={() => setRows(!rows)}>
                {rows ? 'Less detail' : 'More detail'}
              </Button>
            </Group>
          </Group>
          {/* Row names are only needed once the graphics, captions and sound rows are open. */}
          <div className="cs-zoom" data-plain={!rows || project.lanes.length === 0 || undefined}>
            <div style={{ width: `${zoom * 100}%` }}>
              <Row>
                <div
                  className="cs-ruler"
                  role="slider"
                  tabIndex={0}
                  aria-label="Timeline: drag to mark a range for a note, arrow keys to move"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(duration)}
                  aria-valuenow={Math.round(time)}
                  aria-valuetext={clock(time)}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                    event.preventDefault();
                    event.stopPropagation();
                    seek(Math.max(0, Math.min(duration, time + (event.key === 'ArrowRight' ? 1 : -1))));
                  }}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    drag.current = timeAt(event);
                    seek(drag.current);
                  }}
                  onPointerMove={(event) => {
                    if (drag.current === null) return;
                    const at = timeAt(event);
                    if (Math.abs(at - drag.current) > 0.15) setRange({ start: Math.min(at, drag.current), end: Math.max(at, drag.current) });
                  }}
                  onPointerUp={() => (drag.current = null)}
                  onPointerCancel={() => (drag.current = null)}
                >
                  {Array.from({ length: Math.floor(duration / tick) + 1 }, (_, index) => index * tick).map((at) => (
                    <em key={at} style={{ left: pct(at) }}>
                      {clock(at).replace(/\.0$/, '')}
                    </em>
                  ))}
                  {range && <i style={{ left: pct(range.start), width: pct(range.end - range.start) }} />}
                  {cuts.map((cut) => (
                    <s key={cut.start} style={{ left: pct(cut.start), width: pct(cut.end - cut.start) }} />
                  ))}
                  <div className="cs-playhead" style={{ left: pct(Math.min(duration, time)) }} />
                </div>
              </Row>
              {rows && videoMarks.length > 0 && (
                <Row label="Edits">
                  <div className="cs-marks">
                    {videoMarks.map((mark) => (
                      <button
                        key={mark.id}
                        type="button"
                        data-done={mark.status === 'done' || undefined}
                        aria-label={`${mark.note} (${mark.status === 'done' ? 'done' : 'open'})`}
                        title={`${mark.note} (${clock(mark.start)} – ${clock(mark.end)})`}
                        style={{ left: pct(mark.start), width: `max(6px, ${pct(Math.max(0, mark.end - mark.start))})` }}
                        onClick={() => {
                          setRange({ start: mark.start, end: mark.end });
                          seek(mark.start);
                        }}
                      />
                    ))}
                  </div>
                </Row>
              )}
              <Row>
                <div className="cs-timeline">
                  {project.sections.map((entry) => {
                    const waiting = open.filter((mark) => mark.section === entry.id).length;
                    const thumb = thumbOf(project.sections.indexOf(entry), entry.id);
                    const planned = live ? project.scenePlan?.scenes.find((scene) => scene.section === entry.id) : undefined;
                    const plan = project.scenePlan?.planned ? planned?.state : undefined;
                    // Once every scene is in, the strip is a plain strip again.
                    const filledIn = plan === 'fix' && !project.scenePlan?.active ? 'ready' : plan;
                    // In the video is not the same as seen: with effects still to be drawn it is not ready yet.
                    const state = filledIn === 'ready' && visible && !visible.has(entry.id) ? 'drawing' : (filledIn ?? stateOf(entry.id));
                    const settled = state === 'ready' && (!visible || (unseen === 0 && scenesLeft(project).left === 0));
                    const begins = visible?.has(entry.id) ? seen?.begins[entry.id] : undefined;
                    const clip = begins === undefined ? undefined : drawn.data?.find((file) => file.path === `out/sections/${entry.id}.mp4`);
                    const idea = planned?.idea;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        style={{ flex: `${Math.max(0.01, entry.end - entry.start)} 0 0` }}
                        data-current={entry.id === section?.id || undefined}
                        data-state={state ?? undefined}
                        title={[entry.title, idea && `On screen: ${idea}`, state === 'drawing' && 'The graphics for this shot are still loading', ...(planned?.problems ?? [])].filter(Boolean).join('\n')}
                        onClick={(event) => {
                          // A click lands on the moment under the pointer, as on the ruler above; the keyboard (no pointer) goes to the shot's start.
                          const box = event.currentTarget.getBoundingClientRect();
                          const across = event.detail === 0 || box.width === 0 ? 0 : Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
                          selectShot(entry, Math.min(entry.start + across * (entry.end - entry.start), Math.max(entry.start, entry.end - 0.02)));
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {thumb && <img src={thumb} alt="" loading="lazy" />}
                        {/* Late in the scene, when its effects have arrived. */}
                        {clip?.url && begins !== undefined && <SceneClip key={clip.updatedAt} url={clip.url} at={entry.start + 0.8 * (entry.end - entry.start) - begins} />}
                        {state && !settled && (
                          <span data-busy={state === 'working' || (state === 'drawing' && drawing) || undefined}>
                            {(state === 'working' || (state === 'drawing' && drawing)) && <i className="cs-spin" aria-hidden />}
                            <em>{state === 'drawing' ? (drawingNow ? 'Loading…' : drawing ? 'Up next' : 'Not loaded') : plan ? PLAN_WORDS[state as keyof typeof PLAN_WORDS] : state === 'working' ? 'Changing…' : 'Did not work'}</em>
                          </span>
                        )}
                        <b>
                          {project.sections.indexOf(entry) + 1} · {idea || shotName(entry)}
                        </b>
                        {waiting > 0 && <u title={`${waiting} edit${waiting === 1 ? '' : 's'} waiting on this shot`}>{waiting}</u>}
                      </button>
                    );
                  })}
                  <div className="cs-playhead" style={{ left: pct(Math.min(duration, time)) }} />
                </div>
              </Row>
              {rows &&
                project.lanes.map((entry) => {
                  const { rows: height, placed } = stack(entry.items);
                  return (
                    <Row key={entry.id} label={entry.label}>
                      <div className="cs-lane" style={{ height: height * 22 + 2 }}>
                        {placed.map((item, index) => (
                          <button
                            // Not its place alone: when one is deleted the next takes its place, and would take its focus too.
                            key={`${item.ref ?? index}:${item.start}`}
                            type="button"
                            aria-pressed={item.ref ? item.ref === pickedItem?.ref : undefined}
                            title={`${item.label}${item.detail ? ` · ${item.detail}` : ''} (${clock(item.start)} – ${clock(item.end)})${item.ref ? ' · ⌫ deletes it' : ''} · double-click to mark it`}
                            style={{ left: pct(item.start), width: `max(3px, ${pct(item.end - item.start)})`, top: 2 + item.row * 22 }}
                            onClick={() => {
                              seek(item.start);
                              setPicked(item.ref ? { item, lane: entry.id, revision: project.revision } : null);
                            }}
                            onDoubleClick={() => setRange({ start: item.start, end: Math.max(item.end, item.start + 0.1) })}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </Row>
                  );
                })}
            </div>
          </div>
          {timeline.waiting && !live && !project.finishedAt && (
            <Group gap="xs" mt={8}>
              <Text size="sm">{timeline.making ? 'Updating the video with your changes. You can keep watching.' : timeline.failed ? 'The video could not be updated with your changes. Try again, or ask your agent to look at it.' : 'Your changes to the timeline are saved, but not in the video yet.'}</Text>
              {!timeline.making && (
                <Button size="compact-sm" disabled={jobs.busy} loading={jobs.start.isPending && jobs.start.variables?.kind === 'make'} title={jobs.busy ? 'Available when the change being made now is done' : 'Makes the video again with all your changes'} onClick={() => jobs.start.mutate({ kind: 'make', qaWarn: true })}>
                  Update the video
                </Button>
              )}
            </Group>
          )}
          {cuts.length > 0 && (
            <Group gap="xs" mt={8}>
              <Text size="sm">
                {cuts.length} cut{cuts.length === 1 ? '' : 's'} marked ({cutSeconds.toFixed(1)} s). The video plays without them.
              </Text>
              <Button size="compact-sm" disabled={jobs.busy} onClick={trimModal.open}>
                Make the cut{cuts.length === 1 ? '' : 's'}
              </Button>
              <Button size="compact-sm" variant="default" onClick={() => setCuts([])}>
                Clear
              </Button>
            </Group>
          )}
        </div>
      )}

      {project.kind === 'footage' && history.data && (history.data.changes.length > 0 || history.data.versions.length > 0) && (
        <Card>
          <Stack gap="sm">
            <div className="cs-kicker">Changes made</div>
            {history.data.changes.map((change, index) => (
              <Group key={change.id} justify="space-between" wrap="nowrap">
                <Text size="sm" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <b>{change.section}</b> {change.label && `· ${change.label}`}{' '}
                  <Text span size="xs" c="dimmed">
                    {clock(change.start)} – {clock(change.end)}
                  </Text>
                </Text>
                <Button size="compact-sm" variant="default" disabled={jobs.busy || Boolean(project.finishedAt)} onClick={() => jobs.start.mutate({ kind: 'undo', change: index === 0 ? 'last' : change.id })}>
                  Undo
                </Button>
              </Group>
            ))}
            {versions.length > 0 && (
              <Text size="sm" c="dimmed">
                {versions.length} earlier version{versions.length === 1 ? ' is' : 's are'} kept. Choose one under “Watching” at the top to see it again.
              </Text>
            )}
          </Stack>
        </Card>
      )}

      <Modal opened={confirmingFinish} onClose={finishModal.close} title="Finish this video?">
        <Stack>
          <Text size="sm">
            {earlier ? `You are watching version ${earlier.path.match(/\d+/)?.[0]}, not the latest: this is the one that will be kept as the finished video. ` : ''}
            {open.length > 0 ? `${open.length} edit${open.length === 1 ? ' is' : 's are'} still waiting and will not be applied. ` : ''}
            You can reopen it later.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={finishModal.close}>
              Keep reviewing
            </Button>
            <Button
              loading={setFinal.isPending}
              onClick={() => {
                setFinal.mutate(true);
                finishModal.close();
              }}
            >
              Finish video ✓
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal opened={confirmingTrim} onClose={trimModal.close} title={cuts.length === 1 ? 'Cut this stretch out?' : `Cut these ${cuts.length} stretches out?`}>
        <Stack>
          <Text size="sm">
            {cuts.map((cut) => `${clock(cut.start)} to ${clock(cut.end)}`).join(', ')} ({cutSeconds.toFixed(1)} seconds in all) will be removed from the video. Graphics, captions and your notes move with it. The video before the cut is kept.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={trimModal.close}>
              Keep it
            </Button>
            <Button
              loading={jobs.start.isPending}
              onClick={() => {
                if (cuts.length > 0) jobs.start.mutate({ kind: 'trim', cuts }, { onSuccess: () => setCuts([]) });
                trimModal.close();
              }}
            >
              Cut it out
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
