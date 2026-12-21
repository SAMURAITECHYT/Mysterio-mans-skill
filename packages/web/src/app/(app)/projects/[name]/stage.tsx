'use client';

import type { Project } from '@contentskills/api-schema';
import { Button, Group, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, type CSSProperties, type RefObject } from 'react';
import { api, unwrap } from '@/lib/api';
import { projectKeys } from '@/lib/queries/projects';
import { handToAgent, sendingTo, storyboardNotesRequest } from './agent-request';
import { marksQuery } from './notes';
import { FeedbackBox } from './scene-plan';
import { jobWords, type useJobs } from './use-jobs';

/** 0:07 for a moment in the video. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** One card of the strip: a scene's picture, where it starts and what is said in it. */
export interface StripScene {
  key: string;
  /** Where it starts, in seconds; shown as 0:07. Left out where the times are only estimates (a video from a script). */
  at?: number;
  text: string;
  picture: string | null;
  /** How to hold a picture that shows several options side by side, so the chosen one is what shows. */
  style?: CSSProperties;
  noted?: boolean;
  /** A graphic is planned on it. */
  planned?: boolean;
}

/**
 * The scenes as one strip under the stage, every kind of video alike: a click plays that scene and opens it in the
 * panel. The playing or clicked scene is kept in the middle of the strip, which scrolls on its own so the page does not.
 */
export function SceneStrip({ scenes, current, playing, onPick, strip, ref }: { scenes: StripScene[]; current: number; playing: boolean; onPick: (index: number) => void; strip: boolean; ref: RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    const row = ref.current;
    const card = row?.children[current] as HTMLElement | undefined;
    if (!row || !card || !strip) return;
    row.scrollTo({ left: card.offsetLeft - row.offsetLeft - (row.clientWidth - card.offsetWidth) / 2, behavior: 'smooth' });
  }, [current, strip, ref]);
  return (
    <div ref={ref} className="cs-frames" data-wide={strip || undefined} data-strip={strip || undefined} data-playing={(strip && playing) || undefined} aria-label="The scenes, in order">
      {scenes.map((scene, index) => (
        <button key={scene.key} type="button" data-current={index === current || undefined} title={strip ? 'Click to play it, change it or leave a note' : 'Click to play from here'} onClick={() => onPick(index)}>
          <span className="cs-frames-pic">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {scene.picture && <img src={scene.picture} alt={scene.text} loading="lazy" style={scene.style} />}
            {strip && <b>{index + 1}</b>}
            {strip && scene.at !== undefined && <i>{clock(scene.at)}</i>}
            {strip && scene.noted && <s className="cs-note-dot" title="You left a note here" aria-label="Has a note" />}
            {strip && scene.planned && <em className="cs-plan-mark" title="A graphic is planned on this scene: click to see it" aria-label="Has a graphic" />}
            {strip && playing && index === current && <u className="cs-frames-progress" aria-hidden />}
          </span>
          <span className="cs-frames-edit">{scene.text}</span>
        </button>
      ))}
    </div>
  );
}

/** The storyboard notes the user has left, open or answered, and how many still wait for the agent. */
export function useStoryboardNotes(name: string, enabled = true) {
  const marks = useQuery({ ...marksQuery(name), enabled });
  const notes = (marks.data ?? []).filter((mark) => mark.stage === 'storyboard' && mark.kind !== 'keep');
  return { marks, notes, noted: new Set(notes.filter((mark) => mark.section).map((mark) => mark.section as string)), waiting: notes.filter((mark) => mark.status !== 'done').length };
}

/**
 * The one bar at the bottom of a storyboard: what is happening or wrong, else a note for the whole video; the notes to
 * send the agent, when there are some; and the button that approves and makes the video.
 */
export function MakeBar({ project, jobs, failure, end, quick, blocked }: { project: Project; jobs: ReturnType<typeof useJobs>; failure: string | null; end: number; quick?: boolean; blocked?: boolean }) {
  const { name } = project;
  const agent = sendingTo();
  const queryClient = useQueryClient();
  const { problems } = project.check;
  const { waiting } = useStoryboardNotes(name);
  const approveAndMake = useMutation({
    mutationFn: async (draft: boolean) => {
      if (!project.approval.approved) {
        const approved = await unwrap(api.projects.approve({ params: { name }, body: { revision: project.revision } }));
        queryClient.setQueryData(projectKeys.one(name), approved);
      }
      await jobs.start.mutateAsync(draft ? { kind: 'make', scale: 0.5, qaWarn: true } : { kind: 'make', qaWarn: true });
    },
    onError: (error) => {
      notifications.show({ color: 'red', message: error.message });
      void queryClient.invalidateQueries({ queryKey: projectKeys.one(name) });
    },
  });
  const disabled = problems.length > 0 || jobs.start.isPending || Boolean(blocked ?? jobs.busy);
  const again = project.madeAt !== null;
  return (
    <div className={!jobs.active && !failure && problems.length === 0 ? 'cs-bar cs-bar-slim' : 'cs-bar'}>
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
              That did not work: {failure}
            </Text>
          ) : problems.length > 0 ? (
            <Text fw={600}>
              {problems.length} thing{problems.length === 1 ? '' : 's'} to fix before this can be made: {problems[0]}
            </Text>
          ) : (
            <FeedbackBox compact project={name} label="Note for the whole video" placeholder="Note for the whole video… (fewer zoom blurs, keep it calmer)" start={0} end={end} />
          )}
        </div>
        <Group gap="xs" wrap="nowrap" w={{ base: '100%', sm: 'auto' }} style={{ flex: 'none' }}>
          {waiting > 0 && (
            <Button size="sm" variant="default" title={agent ? `Sends the request to ${agent}: it starts at once` : 'Copies a request: paste it into your agent’s chat'} rightSection={<span aria-hidden>⧉</span>} onClick={() => void handToAgent(storyboardNotesRequest(name), 'Send my notes', undefined, { project: name })}>
              {agent ? 'Send' : 'Copy'} {waiting} note{waiting === 1 ? '' : 's'} {agent ? 'to' : 'for'} my agent
            </Button>
          )}
          {quick && (
            <Button size="sm" variant="default" visibleFrom="sm" disabled={disabled} loading={approveAndMake.isPending && approveAndMake.variables === true} title="A half-size video, quicker to make: for a first look." onClick={() => approveAndMake.mutate(true)}>
              {project.approval.approved ? 'Quick draft' : 'Approve and make a quick draft'}
            </Button>
          )}
          <Button size="sm" className="cs-go" disabled={disabled} loading={approveAndMake.isPending && approveAndMake.variables === false} onClick={() => approveAndMake.mutate(false)}>
            {project.approval.approved ? (again ? 'Make it again' : 'Make the video') : again ? 'Approve and make it again' : 'Approve and make the video'}
          </Button>
        </Group>
      </Group>
    </div>
  );
}
