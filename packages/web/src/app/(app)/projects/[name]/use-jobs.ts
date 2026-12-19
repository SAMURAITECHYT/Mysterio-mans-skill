'use client';

import type { Job, JobKind } from '@contentskills/api-schema';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { isActive, jobKeys, jobsQuery } from '@/lib/queries/jobs';
import { projectKeys } from '@/lib/queries/projects';

type StartInput = { kind: JobKind; raw?: string; cuts?: { start: number; end: number }[]; mode?: 'scenes' | 'strip'; change?: string; scale?: 0.5 | 1; qaWarn?: boolean; effects?: boolean };

/** A project's jobs, the one running now, and a way to start one. Shared by the storyboard and review screens. */
export function useJobs(name: string) {
  const queryClient = useQueryClient();
  const jobs = useQuery(jobsQuery(name));
  const start = useMutation({
    mutationFn: (input: StartInput) => unwrap(api.jobs.start({ params: { name }, body: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: jobKeys.list(name) }),
    onError: (error) => notifications.show({ color: 'red', message: error.message }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: projectKeys.one(name) }),
  });
  const list = jobs.data ?? [];
  const active = list.find(isActive) ?? null;
  const latest = (kind: JobKind): Job | null => list.find((job) => job.kind === kind && !isActive(job)) ?? null;
  return { list, active, latest, start, busy: Boolean(active) || start.isPending, loaded: jobs.isSuccess };
}

const WORDS: Record<JobKind, string> = {
  stills: 'Drawing the scenes',
  sketch: 'Drawing the storyboard sheet',
  make: 'Making the video',
  cut: 'Cutting the take',
  footage: 'Preparing the footage',
  patch: 'Re-making one scene',
  undo: 'Undoing the last change',
  trim: 'Trimming the video',
  voice: 'Cutting the voiceover to the script',
  template: 'Building from the template',
  clip: 'Capturing the page',
  style: 'Measuring the reel',
  preview: 'Previewing one scene',
  frames: 'Drawing the scenes',
  pace: 'Measuring the pacing',
  lean: 'Making a quick draft',
  carousel: 'Drawing a carousel',
  transcribe: 'Transcribing',
  qa: 'Checking the quality',
  combine: 'Combining the video',
  trial: 'Writing a trial storyboard',
  example: 'Copying the example',
  draft: 'Cutting mistakes and silences',
  graphics: 'Adding the graphics',
  thumbnails: 'Picking thumbnail frames',
};

/** A preview that names no scene draws every one that changed since. */
export const redrawsEffects = (job: Job) => job.kind === 'preview' && job.section === null;

/** What a running job is doing, in a sentence. */
export function jobWords(job: Job): string {
  const words = redrawsEffects(job) ? 'Drawing the effects again' : WORDS[job.kind];
  if (job.status === 'queued') return `${words}: waiting its turn`;
  return job.step && !redrawsEffects(job) ? `${words}: ${job.step.toLowerCase()}` : words;
}
