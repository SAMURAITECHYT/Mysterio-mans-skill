'use client';

import type { Job, Project } from '@contentskills/api-schema';
import { Alert, Button, Card, Group, List, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, unwrap } from '@/lib/api';
import { graphicsIn, ScenePanel } from './scene-plan';
import { clock, MakeBar, SceneStrip, useStoryboardNotes } from './stage';
import { StoryboardPlayer, type PlayerHandle } from './storyboard-player';
import { useJobs } from './use-jobs';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Loose = Record<string, any>;

export interface Scene {
  id: string;
  /** What is said in it. */
  line: string;
  /** For a talking-head video: the section's name, shown above the words. */
  title?: string;
  pieces: string[];
  /** For a talking-head video: the effects on the clip that start in it. */
  effects: string[];
  /** Where it falls in the video, when that is known. */
  start: number;
  end: number;
  /** For a video from a script: how many options the scene's picture holds side by side, and which one is chosen. */
  options?: number;
  pick?: number;
}

/** A scene's picture shows every option side by side: where to hold it so the chosen one is what shows. */
const chosenOption = (scene: Scene | undefined) => (scene?.options && scene.options > 1 ? { objectPosition: `${((scene.pick ?? 0) / (scene.options - 1)) * 100}% 50%` } : undefined);

/** The scenes a person reviews: each shot of a faceless video, or each section of a talking-head one. */
export function scenesOf(project: Project): Scene[] {
  const storyboard = project.storyboard as Loose;
  if (project.kind === 'shots') {
    // Authored JSON: anything may be missing or the wrong shape, and this page is where that gets fixed.
    return (Array.isArray(storyboard.shots) ? storyboard.shots : []).map((entry: unknown, index: number) => {
      const shot: Loose = entry && typeof entry === 'object' ? (entry as Loose) : {};
      const candidates: unknown[] = Array.isArray(shot.candidates) ? shot.candidates : [];
      const pick = typeof shot.pick === 'number' && shot.pick >= 0 && shot.pick < candidates.length ? shot.pick : 0;
      const picked = candidates[pick];
      const candidate: Loose = picked && typeof picked === 'object' ? (picked as Loose) : {};
      const pieces = [candidate.background, candidate.visual, ...[candidate.overlay].flat()].map((slot: Loose | undefined) => slot?.piece).filter((piece): piece is string => typeof piece === 'string');
      const id = String(shot.id ?? index + 1);
      const section = project.sections.find((entry) => entry.shots?.includes(id));
      return { id, line: String(shot.narration ?? ''), pieces, effects: [], start: section?.start ?? 0, end: section?.end ?? 1, options: candidates.length, pick };
    });
  }
  const words = project.lanes.find((lane) => lane.id === 'words')?.items ?? [];
  return project.sections.map((section) => ({
    id: section.id,
    title: section.title,
    // The words spoken in the section, as the open-source page shows them.
    line: words
      .filter((word) => word.start >= section.start - 0.01 && word.start < section.end)
      .map((word) => word.label)
      .join(' '),
    start: section.start,
    end: section.end,
    pieces: (Array.isArray(storyboard.overlays) ? storyboard.overlays : [])
      .filter((overlay: Loose | null) => overlay && typeof overlay.piece === 'string' && overlay.start >= section.start - 0.01 && overlay.start < section.end)
      .map((overlay: Loose) => overlay.piece),
    effects: (Array.isArray(storyboard.effects) ? storyboard.effects : [])
      .filter((effect: Loose | null) => effect && typeof effect.name === 'string' && effect.at >= section.start - 0.01 && effect.at < section.end)
      .map((effect: Loose) => effect.name),
  }));
}

/** What a scene adds to the picture, in plain words: its graphics, then its effects, each once. */
export const editsOf = (scene: Scene) => [...new Set([...scene.pieces.map((piece) => piece.split('/').pop() ?? piece), ...scene.effects])].map((name) => name.replace(/[-_]/g, ' '));

/** Copies text for the user to paste into their agent's chat, and says so. */
async function copyForAgent(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    notifications.show({ message: 'Copied' });
  } catch {
    // No clipboard access: show it to copy by hand.
    notifications.show({ title: 'Send this to your agent', message: text, autoClose: false });
  }
}

/**
 * The storyboard of every video but a talking-head clip cut on this page (that one is the draft page): the same stage.
 * On top the live picture, with the full sound, and beside it the scene that is clicked, with its plan and its notes;
 * under it the scenes as a strip, one drawn frame each; one bar at the bottom that approves and makes the video.
 */
export function StoryboardMode({ project }: { project: Project }) {
  const jobs = useJobs(project.name);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const player = useRef<PlayerHandle>(null);
  const strip = useRef<HTMLDivElement>(null);
  const scenes = scenesOf(project);
  const { noted } = useStoryboardNotes(project.name);
  const stills = useQuery({
    queryKey: ['projects', 'one', project.name, 'stills'],
    queryFn: async () => (await unwrap(api.files.list({ params: { name: project.name }, query: { prefix: 'out/review/' } }))).files,
    refetchInterval: jobs.active ? 4000 : 20_000,
  });
  // out/review/03-skip.jpg is the still of shot "skip".
  const stillOf = (sceneId: string) => stills.data?.find((file) => new RegExp(`/\\d+-${sceneId.replace(/[^a-z0-9-]/gi, '')}\\.jpg$`).test(file.path))?.url ?? null;

  const { problems } = project.check;
  const valid = problems.length === 0;
  const footage = project.kind === 'footage';
  const selected = scenes[current];
  const picture = selected ? stillOf(selected.id) : null;

  // The pictures are part of the storyboard: a valid one draws them without being asked, once for each version of it,
  // when it has none yet or when the ones it has were drawn from an older version (the agent saved a change).
  const drawKind = project.kind === 'shots' ? 'stills' : 'frames';
  const undrawn = valid && scenes.length > 0 && stills.isSuccess && !scenes.some((scene) => stillOf(scene.id));
  // The scene pictures are the files out/review/NN-<scene>.jpg; a frames job of chosen moments writes others.
  const drewScenes = (job: Job) => job.status === 'succeeded' && job.outputs.some((file) => /^out\/review\/\d+-[^/]+\.jpg$/.test(file.path));
  const drawnAt = jobs.list.find((job) => job.kind === drawKind && drewScenes(job))?.revision ?? null;
  const outdated = valid && scenes.length > 0 && stills.isSuccess && !undrawn && drawnAt !== null && drawnAt < project.revision;
  // Tried already for this version: it drew them, or it failed (asking again would only stop the same way). A failed
  // frames job of chosen moments does not count: it still leaves its frames in out/frames/, and draws no scenes.
  const tried = jobs.list.some(
    (job) =>
      job.kind === drawKind &&
      job.revision === project.revision &&
      (drewScenes(job) || (job.status === 'failed' && !job.outputs.some((file) => file.path.startsWith('out/frames/')))),
  );
  const asked = useRef<number | null>(null);
  const { mutate: startJob } = jobs.start;
  const draw = () => startJob(drawKind === 'stills' ? { kind: 'stills' } : { kind: 'frames', mode: 'scenes' });
  useEffect(() => {
    if (!(undrawn || outdated) || !jobs.loaded || jobs.busy || tried || asked.current === project.revision) return;
    asked.current = project.revision;
    startJob(drawKind === 'stills' ? { kind: 'stills' } : { kind: 'frames', mode: 'scenes' });
  }, [undrawn, outdated, jobs.loaded, jobs.busy, tried, project.revision, drawKind, startJob]);

  const made = jobs.latest('make');
  const failure = !jobs.active && made?.status === 'failed' ? ((made.error ?? '').split('\n').find((line) => /FAIL|Error|failed/i.test(line)) ?? 'It stopped before finishing.').trim().slice(0, 220) : null;
  const end = scenes.at(-1)?.end ?? 0;
  const pick = (index: number) => {
    setCurrent(index);
    const scene = scenes[index];
    if (scene) player.current?.watch(scene.id, scene.start);
  };

  const phone = (
    <div className="cs-phone">
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt={`Scene ${current + 1}`} style={chosenOption(selected)} />
      ) : (
        <Stack align="center" justify="center" h="100%" p="lg" gap="xs" style={{ position: 'absolute', inset: 0 }}>
          <Text c="var(--cs-on-stage)" size="sm" ta="center">
            {stills.isError ? 'The pictures could not be loaded.' : scenes.length === 0 ? 'No scenes yet.' : jobs.active ? 'Drawing this scene…' : 'This scene has not been drawn yet.'}
          </Text>
          {stills.isError && (
            <Button size="compact-sm" variant="default" onClick={() => void stills.refetch()}>
              Try again
            </Button>
          )}
        </Stack>
      )}
    </div>
  );

  return (
    <>
      {!valid && (
        <Alert color="yellow" title={`${problems.length} thing${problems.length === 1 ? '' : 's'} to fix before this can be approved`} mb="lg">
          <List size="sm" spacing={6}>
            {problems.map((problem, index) => (
              <List.Item key={index} style={{ overflowWrap: 'anywhere' }}>
                {problem}
              </List.Item>
            ))}
          </List>
          <Text size="sm" mt="sm" c="dimmed">
            Ask your agent to fix these. This page updates when it saves.
          </Text>
          <Button size="compact-sm" variant="default" mt="xs" onClick={() => void copyForAgent(problems.join('\n'))}>
            Copy these for my agent
          </Button>
        </Alert>
      )}

      {scenes.length === 0 ? (
        <Card>
          <Text fw={600}>This storyboard is empty</Text>
          <Text size="sm" c="dimmed">
            Ask your agent to write it. It will appear here as it saves.
          </Text>
        </Card>
      ) : (
        <Stack gap="md" className="cs-stage-page">
          <div className="cs-stage">
            <div className="cs-stage-player">
              {valid ? (
                <StoryboardPlayer
                  ref={player}
                  project={project}
                  compact
                  fallback={phone}
                  onPlaying={setPlaying}
                  // While it plays, the scene on screen is the one marked in the strip.
                  onTime={(seconds, sceneId) => {
                    const at = sceneId ? scenes.findIndex((scene) => scene.id === sceneId) : scenes.findIndex((scene) => seconds >= scene.start - 0.001 && seconds < scene.end);
                    if (at >= 0 && (sceneId || footage)) setCurrent(at);
                    const scene = scenes[at];
                    if (scene) strip.current?.style.setProperty('--cs-scene-progress', String(Math.min(1, Math.max(0, (seconds - scene.start) / Math.max(0.01, scene.end - scene.start)))));
                  }}
                />
              ) : (
                phone
              )}
            </div>
            {selected && <ScenePanel project={project} scene={selected} number={current + 1} line={selected.line} at={footage ? clock(selected.start) : ''} planned={footage ? undefined : editsOf(selected)} />}
          </div>
          <Stack gap="xs">
            <Group justify="space-between" align="flex-start">
              <div>
                <Text fw={700}>Your storyboard · {scenes.length} scenes</Text>
                <Text size="sm" c="dimmed">
                  {stills.isError
                    ? 'The pictures could not be loaded.'
                    : undrawn
                      ? jobs.active
                        ? 'Drawing one frame per scene…'
                        : 'One frame per scene, with the graphics planned for it. Not drawn yet.'
                      : outdated
                        ? jobs.active
                          ? 'The storyboard has changed since these were drawn. Drawing them again…'
                          : 'The storyboard has changed since these were drawn.'
                        : 'Click any scene to play it, see what is on it, or leave a note. Nothing is made until you approve.'}
                </Text>
              </div>
              {stills.isError ? (
                <Button size="compact-sm" variant="default" onClick={() => void stills.refetch()}>
                  Try again
                </Button>
              ) : (
                <Button
                  size="compact-sm"
                  variant="default"
                  disabled={!valid || jobs.busy}
                  loading={jobs.start.isPending && (jobs.start.variables?.kind === 'stills' || (jobs.start.variables?.kind === 'frames' && jobs.start.variables.mode === 'scenes'))}
                  onClick={draw}
                >
                  {undrawn ? 'Draw the frames' : 'Draw again'}
                </Button>
              )}
            </Group>
            <SceneStrip
              ref={strip}
              strip
              current={current}
              playing={playing}
              onPick={pick}
              scenes={scenes.map((scene) => ({
                key: scene.id,
                at: footage ? scene.start : undefined,
                text: scene.line || scene.title || 'No words',
                picture: stillOf(scene.id),
                style: chosenOption(scene),
                noted: noted.has(scene.id),
                planned: footage ? graphicsIn(project.storyboard, scene.start, scene.end).length > 0 : scene.pieces.length > 0,
              }))}
            />
          </Stack>
        </Stack>
      )}

      {/* The video can be asked for while the scenes are only waiting to be drawn or being drawn: it takes its turn after them. */}
      <MakeBar project={project} jobs={jobs} failure={failure} end={end} quick={!footage} blocked={Boolean(jobs.active && !['frames', 'stills', 'sketch'].includes(jobs.active.kind))} />
    </>
  );
}
