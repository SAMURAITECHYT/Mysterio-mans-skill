'use client';

import type { Project } from '@contentskills/api-schema';
import { Anchor, Button, Card, Group, Skeleton, Stack, Text } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, useEffect } from 'react';
import { safeName, UploadButton } from '@/components/upload-button';
import { api, unwrap } from '@/lib/api';
import { graphicsRequest, handToAgent, sendingTo } from './agent-request';
import { CutPlayer, type CutPlayerHandle } from './cut-player';
import { graphicsIn, ScenePanel } from './scene-plan';
import { clock, MakeBar, SceneStrip, useStoryboardNotes } from './stage';
import { scenesOf } from './storyboard-mode';
import { jobWords, useJobs } from './use-jobs';

/** out/draft/draft.json, as pipeline/instant.py writes it. */
interface Draft {
  id: string;
  source: string;
  duration: { before: number; after: number };
  segments: { in: number; out: number }[];
  scenes: { at: number; end: number; text: string; picture?: string }[];
  removed: { text: string; reason: string }[];
}

/**
 * The page of a video that has no storyboard yet: the clip with its mistakes and silences out, as one plain picture per
 * sentence, seconds after it was dropped in. Nothing is drawn over the pictures. A click plays the cut from there.
 * When the cut is right the user asks for graphics. The storyboard of a talking-head video stays this page until the video
 * is made: the same plain pictures, each with a line saying what will go on it, and one place to change the scene that is
 * clicked. Nothing is rendered for it; the graphics are drawn once, when the video is made.
 */
export function DraftMode({ project }: { project: Project }) {
  const { name } = project;
  const queryClient = useQueryClient();
  const jobs = useJobs(name);
  const player = useRef<CutPlayerHandle>(null);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const last = jobs.latest('draft');
  const draft = useQuery({
    queryKey: ['projects', 'one', name, 'draft', last?.id],
    enabled: jobs.loaded,
    // Its links are good for an hour. Not fetched again on a whim: that would restart the clip that is playing.
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { files } = await unwrap(api.files.list({ params: { name }, query: {} }));
      const ready = files.filter((file) => file.status === 'ready');
      const urlOf = (path: string) => ready.find((file) => file.path === path)?.url ?? null;
      const takes = ready.filter((file) => file.path.startsWith('raw/')).map((file) => file.path);
      const index = urlOf('out/draft/draft.json');
      if (!index) return { takes, cut: null };
      const response = await fetch(index);
      if (!response.ok) throw new Error('The draft could not be read.');
      const cut = (await response.json()) as Draft;
      return { takes, cut: { ...cut, video: urlOf(`raw/${cut.source}`), pictures: cut.scenes.map((scene) => (scene.picture ? urlOf(`out/draft/${scene.picture}`) : null)) } };
    },
  });

  // A recording that is here but was never cut (the agent or the Details page uploaded it) is drafted without being asked.
  const { mutate: start } = jobs.start;
  const asked = useRef(false);
  const take = draft.data && !draft.data.cut ? draft.data.takes[0] : undefined;
  useEffect(() => {
    if (!take || asked.current || jobs.busy || last) return;
    asked.current = true;
    start({ kind: 'draft', raw: take });
  }, [take, jobs.busy, last, start]);

  const cut = draft.data?.cut ?? null;
  const drafting = jobs.active?.kind === 'draft';
  const graphics = jobs.latest('graphics');
  const failure = jobs.active ? null : last?.status === 'failed' ? last : graphics?.status === 'failed' ? graphics : null;

  // The storyboard, once there is one: each picture is matched to the scene it falls in by its time, so a scene split or
  // joined later still finds its picture.
  const planned = Object.keys(project.storyboard).length > 0;
  const scenes = planned ? scenesOf(project) : [];
  const sceneAt = (at: number) => scenes.find((scene) => at >= scene.start - 0.05 && at < scene.end) ?? scenes.findLast((scene) => scene.start <= at) ?? scenes[0];
  // The scenes the user has left a note on, open or answered, so the strip shows which are flagged.
  const { noted } = useStoryboardNotes(name, planned);
  // What went wrong last, in a line: the make, else the cut or its graphics.
  const made = jobs.latest('make');
  const stopped = jobs.active ? null : made?.status === 'failed' ? made : failure;
  const stoppedLine = stopped ? ((stopped.error ?? '').split('\n').filter(Boolean).pop() ?? 'It stopped before finishing.').slice(0, 220) : null;

  if (draft.isError) {
    return (
      <Card>
        <Text fw={600}>The draft could not be loaded.</Text>
        <Button size="compact-sm" variant="default" mt="xs" onClick={() => void draft.refetch()}>
          Try again
        </Button>
      </Card>
    );
  }

  const upload = (
    <UploadButton
      variant={cut || take ? 'default' : 'filled'}
      multiple={false}
      accept="video/*"
      maxMegabytes={1500}
      begin={async (file) => {
        const { file: record, upload: target } = await unwrap(api.files.createUpload({ params: { name }, body: { path: `raw/${safeName(file.name)}`, contentType: file.type || 'application/octet-stream' } }));
        return { id: record.id, upload: target };
      }}
      confirm={async (id) => {
        const file = await unwrap(api.files.completeUpload({ params: { name, id } }));
        asked.current = true;
        await jobs.start.mutateAsync({ kind: 'draft', raw: file.path });
      }}
      onDone={() => void queryClient.invalidateQueries({ queryKey: ['projects', 'one', name] })}
    >
      {cut || take ? 'Use another clip' : 'Add a clip of you talking'}
    </UploadButton>
  );

  if (!cut) {
    return (
      <Card>
        <Stack gap="sm" align="flex-start">
          {draft.isPending ? (
            <Skeleton h={60} />
          ) : jobs.active ? (
            <>
              <Text fw={700}>{jobWords(jobs.active)}…</Text>
              <div className="cs-progress" style={{ width: 'min(100%, 420px)' }}>
                <i />
              </div>
              {drafting && (
                <Text size="sm" c="dimmed">
                  This takes a few seconds.
                </Text>
              )}
            </>
          ) : failure ? (
            <>
              <Text fw={700}>The clip could not be cut.</Text>
              <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                {failure.error}
              </Text>
              <Group gap="xs">
                {take && (
                  <Button variant="default" loading={jobs.start.isPending} onClick={() => start({ kind: 'draft', raw: take })}>
                    Try again
                  </Button>
                )}
                {upload}
              </Group>
            </>
          ) : (
            <>
              <Text fw={700}>Start with a clip, or ask your agent</Text>
              <Text size="sm" c="dimmed" maw={560}>
                Add a clip of you talking and see it here in seconds, with the mistakes and silences cut out. For a video made from a script, ask your agent to write the storyboard: it will appear here.
              </Text>
              {upload}
            </>
          )}
        </Stack>
      </Card>
    );
  }

  const playerView = (
    <>
          {cut.video ? (
            <CutPlayer
              key={cut.id}
              ref={player}
              src={cut.video}
              poster={cut.pictures[0] ?? undefined}
              segments={cut.segments}
              onPlaying={setPlaying}
              onTime={(seconds) => {
                const index = Math.max(0, cut.scenes.findLastIndex((scene) => seconds >= scene.at - 0.02));
                setCurrent(index);
                // How far through its scene the cut is, drawn as a line under that picture. Set on the grid, not in the page's state: it changes every frame.
                const from = cut.scenes[index]?.at ?? 0;
                const to = cut.scenes[index + 1]?.at ?? cut.duration.after;
                grid.current?.style.setProperty('--cs-scene-progress', String(Math.min(1, Math.max(0, (seconds - from) / Math.max(0.01, to - from)))));
              }}
            />
          ) : (
            <Text size="sm" c="dimmed">
              The recording is no longer in this project, so the cut cannot be played.
            </Text>
          )}
    </>
  );
  const framesView = (
    <SceneStrip
      ref={grid}
      strip={planned}
      current={current}
      playing={planned && playing}
      onPick={(index) => {
        setCurrent(index);
        player.current?.play(cut.scenes[index]?.at ?? 0);
      }}
      scenes={cut.scenes.map((scene, index) => {
        const planFor = planned ? sceneAt(scene.at) : undefined;
        return {
          key: String(scene.at),
          at: scene.at,
          text: scene.text,
          picture: cut.pictures[index] ?? null,
          noted: noted.has(planFor?.id ?? ''),
          planned: planFor ? graphicsIn(project.storyboard, planFor.start, planFor.end).length > 0 : false,
        };
      })}
    />
  );
  const headView = (
    <>
          <Group justify="space-between" align="flex-start">
            <div>
              <Text fw={700}>{planned ? `Your storyboard · ${cut.scenes.length} scenes` : 'Your clip, cut'}</Text>
              <Text size="sm" c="dimmed">
                {clock(cut.duration.before)} down to {clock(cut.duration.after)}. {planned ? 'Click any scene to play it, adjust its effect, or leave a note. The graphics are drawn when the video is made.' : 'Click a picture to play from there.'}
              </Text>
            </div>
            {upload}
          </Group>
    </>
  );
  const removedView = (
    <>
          {cut.removed.length > 0 && (
            <Text size="sm" c="dimmed">
              Taken out besides the silences: {cut.removed.map((entry) => `“${entry.text}”`).join(', ')}. To keep one, tell your agent.
            </Text>
          )}
    </>
  );
  const active = planned && cut.scenes[current] ? sceneAt(cut.scenes[current]!.at) : undefined;

  return (
    <>
      {planned ? (
        // The storyboard: a stage on top (the cut, and beside it the scene that is clicked, all of it in view), the
        // scenes as a strip under it.
        <Stack gap="md" className="cs-stage-page">
          <div className="cs-stage">
            <div className="cs-stage-player">{playerView}</div>
            {active && cut.scenes[current] ? (
              <ScenePanel project={project} scene={active} number={current + 1} line={cut.scenes[current]!.text} at={clock(cut.scenes[current]!.at)} />
            ) : (
              <div className="cs-scene-panel">
                <Text size="sm" c="dimmed">
                  Click a scene below to see what is planned on it.
                </Text>
              </div>
            )}
          </div>
          <Stack gap="xs">
            {headView}
            {framesView}
            {removedView}
          </Stack>
        </Stack>
      ) : (
        <Group align="flex-start" gap={32} style={{ flexWrap: 'wrap' }}>
          <Stack gap="xs" w={{ base: '100%', sm: 280 }} className="cs-sticky-sm" style={{ flex: 'none' }}>
            {playerView}
          </Stack>
          <Stack gap="sm" style={{ flex: 1 }} miw="min(320px, 100%)">
            {headView}
            {framesView}
            {removedView}
          </Stack>
        </Group>
      )}

      {planned ? (
        <MakeBar project={project} jobs={jobs} failure={stoppedLine} end={cut.duration.after} />
      ) : (
        <div className="cs-bar">
          <Group justify="space-between" wrap="wrap">
            <div style={{ minWidth: 0, flex: '1 1 260px' }}>
              {jobs.active ? (
                <Stack gap={6} maw={420}>
                  <Text fw={600} truncate>
                    {jobWords(jobs.active)}
                  </Text>
                  <div className="cs-progress">
                    <i />
                  </div>
                </Stack>
              ) : failure ? (
                <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                  That did not work: {(failure.error ?? '').split('\n').pop()?.slice(0, 220)}
                </Text>
              ) : (
                <Text fw={600}>
                  Is the cut right?{' '}
                  <Anchor component="button" type="button" size="sm" c="dimmed" underline="always" onClick={() => void handToAgent(graphicsRequest(name), 'Add graphics', undefined, { project: name })}>
                    {sendingTo() ? 'Ask my agent to choose the graphics' : 'Copy a request for my agent to choose the graphics'}
                  </Anchor>
                </Text>
              )}
            </div>
            <Button size="md" w={{ base: '100%', sm: 'auto' }} disabled={jobs.busy || !cut.video} loading={jobs.start.isPending && jobs.start.variables?.kind === 'graphics'} onClick={() => start({ kind: 'graphics' })}>
              Looks good, add graphics
            </Button>
          </Group>
        </div>
      )}
    </>
  );
}

