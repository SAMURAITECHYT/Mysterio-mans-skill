'use client';

import type { Project } from '@contentskills/api-schema';
import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { isActive } from '@/lib/queries/jobs';
import { projectKeys } from '@/lib/queries/projects';
import type { useJobs } from './use-jobs';

/** How many scenes are still to be filled in, and how many there are. */
export function scenesLeft(project: Project): { left: number; all: number } {
  const scenes = project.scenePlan?.scenes ?? [];
  return { left: scenes.filter((scene) => scene.state === 'waiting' || scene.state === 'working').length, all: scenes.length };
}

/**
 * The user's go-ahead: approves what is on the page and makes the video of it. Only here: an agent cannot do this for them.
 * With scenes or notes still open it asks first, because those would not be in the video.
 * It is the page's one button in the accent, and it lights up when every shot is ready: until then ("hold": graphics are
 * still arriving on the page) and while the video is being made it is quiet, though it still works.
 */
export function MakeVideo({ project, jobs, notes, hold = false }: { project: Project; jobs: ReturnType<typeof useJobs>; notes: number; hold?: boolean }) {
  const queryClient = useQueryClient();
  const [asking, modal] = useDisclosure(false);
  const { left, all } = scenesLeft(project);
  const making = jobs.list.some((job) => isActive(job) && job.kind === 'make');
  const make = useMutation({
    mutationFn: async () => {
      if (!project.approval.approved) queryClient.setQueryData(projectKeys.one(project.name), await unwrap(api.projects.approve({ params: { name: project.name }, body: { revision: project.revision } })));
      await jobs.start.mutateAsync({ kind: 'make', qaWarn: true });
    },
    onError: (error) => {
      // A job that could not start has said so itself (use-jobs).
      if (jobs.start.error !== error) notifications.show({ color: 'red', message: error.message });
      void queryClient.invalidateQueries({ queryKey: projectKeys.one(project.name) });
    },
    onSettled: modal.close,
  });
  const ready = project.check.problems.length === 0 && project.sections.length > 0;
  const lit = ready && !making && left === 0 && !hold;
  return (
    <>
      <Button
        size="compact-md"
        className="cs-b1 cs-go"
        data-lit={lit || undefined}
        data-quiet={!lit || undefined}
        leftSection={hold && ready && !making ? <i className="cs-spin" aria-hidden /> : undefined}
        loading={make.isPending}
        disabled={!ready || making}
        title={!ready ? 'There is nothing to make a video of yet' : making ? 'It is being made now' : !lit ? 'Some graphics are not ready on this page yet. You can still make the video now.' : 'Makes a video file of what you see here. You can still change it afterwards.'}
        onClick={() => (left > 0 || notes > 0 ? modal.open() : make.mutate())}
      >
        {making ? 'Making the video…' : 'Make the video'}
      </Button>
      <Modal opened={asking} onClose={modal.close} title="Make the video as it is now?">
        <Stack>
          <Text size="sm">
            {left > 0 && `${left} of ${all} scenes ${left === 1 ? 'is' : 'are'} not done yet and will show only you talking. `}
            {notes > 0 && `${notes} note${notes === 1 ? ' is' : 's are'} still waiting and will not be applied. `}
            You can change the video afterwards and make it again.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={modal.close}>
              Not yet
            </Button>
            <Button className="cs-go" loading={make.isPending} onClick={() => make.mutate()}>
              Make it now
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
