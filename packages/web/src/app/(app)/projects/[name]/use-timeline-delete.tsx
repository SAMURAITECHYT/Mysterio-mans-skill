'use client';

import type { JobKind, Project } from '@contentskills/api-schema';
import { Button, Group, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api, ApiError, unwrap } from '@/lib/api';
import { isActive } from '@/lib/queries/jobs';
import { projectKeys, revisionsQuery } from '@/lib/queries/projects';
import { asText, sameItem, takeBack, type TimelineItem } from './timeline-items';
import type { useJobs } from './use-jobs';

const TOAST = 'timeline-delete';
/** A video that is being filled in changes every few seconds: a change that just misses one is made again on the newest. */
const MOST_TRIES = 4;
const isStale = (error: unknown) => error instanceof ApiError && error.code === 'project_changed';
/** Jobs that only draw or check the video. Any other saves a storyboard of its own when it ends, so nothing else may change it meanwhile. */
const ONLY_DRAWS: ReadonlySet<JobKind> = new Set<JobKind>(['make', 'patch', 'preview', 'stills', 'sketch', 'frames', 'qa', 'pace', 'thumbnails']);
const LIST_NAMES: Record<string, string> = { graphics: 'graphic', layouts: 'layout', zooms: 'zoom', effects: 'effect', transitions: 'transition', sounds: 'sound' };

/**
 * Deleting things on the video's timeline, and bringing them back. A deletion is saved at once and is in the video after the
 * next make, so several can be made in one go; `waiting` says that some are not in the video yet.
 */
/** `onChange`: called after a deletion or its undo is saved, with the item it was about. */
export function useTimelineDelete(project: Project, jobs: ReturnType<typeof useJobs>, watchingEarlier: boolean, onChange?: (item: TimelineItem) => void) {
  const queryClient = useQueryClient();
  const revisions = useQuery({ ...revisionsQuery(project.name), enabled: project.kind === 'footage' });
  // The storyboard before and after each deletion, newest last. `at`: the revision the last one left. `clean`: the oldest of them is what the video was made from.
  const [past, setPast] = useState<{ at: number; steps: { item: TimelineItem; before: Project['storyboard']; after: Project['storyboard'] }[]; clean: boolean }>({ at: -1, steps: [], clean: false });
  // A newer revision that holds just what the video holds, because every deletion was undone.
  const [same, setSame] = useState<number | null>(null);

  const refusal =
    project.finishedAt !== null
      ? 'This video is finished. Reopen it to change it.'
      : watchingEarlier
        ? 'You are watching an earlier version. Choose “Watching: latest” at the top to change the video.'
        : // Scenes are filled in one at a time, around whatever the user changes meanwhile.
          jobs.list.some((job) => isActive(job) && !ONLY_DRAWS.has(job.kind) && !(job.kind === 'graphics' && project.scenePlan !== null))
          ? 'The video is being changed right now. Try again when that is done.'
          : null;

  // The last whole make; on a video with a long run of small changes since, the oldest job still listed.
  const made = (jobs.list.find((job) => job.kind === 'make' && job.status === 'succeeded') ?? jobs.list.at(-1))?.revision ?? null;
  const newest = revisions.data?.find((entry) => entry.source === 'web')?.revision ?? null;
  const waiting = made !== null && newest !== null && newest > made && project.revision !== same;
  // Whether the agent's own edits are newer than the video: what it says about the notes. The user's deletions say nothing about those.
  const shown = jobs.list.find((job) => ['make', 'patch', 'trim', 'undo'].includes(job.kind) && job.finishedAt)?.revision ?? project.revision;
  const videoBehind = shown < project.revision && (revisions.data?.some((entry) => entry.revision > shown && entry.source !== 'web') ?? true);
  const making = jobs.list.some((job) => isActive(job) && job.kind === 'make' && job.revision === project.revision);
  const failedToMake = jobs.list.some((job) => job.kind === 'make' && job.status === 'failed' && job.revision === project.revision);

  const saved = (next: Project) => {
    queryClient.setQueryData(projectKeys.one(project.name), next);
    void queryClient.invalidateQueries({ queryKey: projectKeys.revisions(project.name) });
  };
  const failed = (error: Error) => {
    notifications.show({ color: 'red', message: error.message });
    void queryClient.invalidateQueries({ queryKey: projectKeys.one(project.name) });
  };
  const say = (message: string, undoable: boolean) => {
    notifications.hide(TOAST);
    notifications.show({
      id: TOAST,
      autoClose: 8000,
      message: (
        <Group justify="space-between" wrap="nowrap">
          <Text size="sm">{message}</Text>
          {undoable && (
            <Button size="compact-sm" variant="default" onClick={() => latest.current()}>
              Undo
            </Button>
          )}
        </Group>
      ),
    });
  };

  const remove = useMutation({
    mutationFn: async ({ item, lane }: { item: TimelineItem; lane: string }) => {
      let from = project;
      for (let tries = 1; ; tries++) {
        const ref = sameItem(from, lane, item, project.revision)?.ref;
        if (!ref) throw new Error('That is no longer in the video.');
        try {
          return { from, next: await unwrap(api.projects.removeItem({ params: { name: project.name }, body: { item: ref, expectedRevision: from.revision, source: 'web' } })) };
        } catch (error) {
          // A scene came in at that very moment: the same item, in the video as it is now.
          if (tries === MOST_TRIES || !isStale(error)) throw error;
          from = await unwrap(api.projects.get({ params: { name: project.name } }));
        }
      }
    },
    onSuccess: ({ from, next }, { item, lane }) => {
      const going = past.at === from.revision && past.steps.length > 0;
      const step = { item, before: from.storyboard, after: next.storyboard };
      setPast({ at: next.revision, steps: [...past.steps, step].slice(-50), clean: going ? past.clean && past.steps.length < 50 : past.steps.length === 0 && revisions.isSuccess && !waiting });
      saved(next);
      onChange?.(item);
      say(lane !== 'captions' ? `Deleted the ${LIST_NAMES[lane] ?? 'item'} “${item.label}”.` : item.ref?.startsWith('captionTrack') && item.label === 'hidden' ? 'The captions are back for that part.' : 'The captions are hidden for that part.', true);
    },
    onError: failed,
  });
  const restore = useMutation({
    mutationFn: async ({ step }: { step: (typeof past.steps)[number] }) => {
      let from = project;
      for (let tries = 1; ; tries++) {
        // Nothing else changed since: the very storyboard from before. Otherwise a scene that came in stays, and only the deletion goes.
        const exact = asText(from.storyboard) === asText(step.after);
        const storyboard = exact ? step.before : takeBack(from.storyboard, step.before, step.after);
        if (!storyboard) throw new Error('The video was cut since, so this cannot be undone here. Ask your agent to put it back.');
        try {
          return { exact, next: await unwrap(api.projects.saveStoryboard({ params: { name: project.name }, body: { storyboard, expectedRevision: from.revision, source: 'web' } })) };
        } catch (error) {
          if (tries === MOST_TRIES || !isStale(error)) throw error;
          from = await unwrap(api.projects.get({ params: { name: project.name } }));
        }
      }
    },
    onSuccess: ({ exact, next }, { step }) => {
      const steps = past.steps.slice(0, -1);
      setPast({ at: next.revision, steps, clean: exact && past.clean });
      if (steps.length === 0 && exact && past.clean) setSame(next.revision);
      saved(next);
      onChange?.(step.item);
      say('Put back.', false);
    },
    onError: failed,
  });

  const pending = remove.isPending || restore.isPending;
  const canUndo = past.steps.length > 0 && refusal === null;
  const undo = () => {
    const step = past.steps.at(-1);
    if (step && canUndo && !pending) restore.mutate({ step });
  };
  // The notice outlives the render that showed it: its button undoes with what is known when it is pressed.
  const latest = useRef(undo);
  latest.current = () => {
    if (canUndo || pending) undo();
    else notifications.show({ color: 'yellow', message: refusal ?? 'There is nothing left to undo here.' });
  };

  return {
    refusal,
    pending,
    waiting,
    making,
    failed: failedToMake,
    videoBehind,
    canUndo,
    undo,
    remove: (item: TimelineItem, lane: string) => {
      if (pending) return;
      if (refusal) notifications.show({ color: 'yellow', message: refusal });
      else if (item.ref) remove.mutate({ item, lane });
    },
  };
}
