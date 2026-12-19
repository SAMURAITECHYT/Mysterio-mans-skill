'use client';

import type { LibraryItem, Project } from '@contentskills/api-schema';
import { Button, Group, Popover, ScrollArea, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, unwrap } from '@/lib/api';
import { itemsQuery } from '@/lib/queries/library';
import { projectKeys } from '@/lib/queries/projects';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Loose = Record<string, any>;

/** An effect or a transition of the storyboard that starts in a scene, and where it sits in its list. */
export interface Motion {
  kind: 'effects' | 'transitions';
  index: number;
  name: string;
}

/** The effects and transitions that start between `start` and `end`, in the order they play. */
export function motionsIn(storyboard: Loose, start: number, end: number): Motion[] {
  const inside = (at: unknown) => typeof at === 'number' && at >= start - 0.01 && at < end;
  const of = (kind: Motion['kind']) =>
    (Array.isArray(storyboard[kind]) ? storyboard[kind] : []).flatMap((entry: Loose | null, index: number) => (entry && typeof entry.name === 'string' && inside(entry.at) ? [{ kind, index, name: entry.name, at: entry.at as number }] : []));
  return [...of('transitions'), ...of('effects')].sort((a, b) => a.at - b.at).map(({ kind, index, name }) => ({ kind, index, name }));
}

const words = (id: string) => id.replace(/[-_]/g, ' ');

/** A preview clip that plays only while it is on screen, so a long storyboard does not play forty videos at once. */
export function Clip({ src, label }: { src: string; label: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void element.play().catch(() => undefined);
      else element.pause();
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, [src]);
  return <video ref={video} src={src} aria-label={label} muted loop playsInline preload="metadata" />;
}

/** The library's effects and transitions of a theme, to show and to choose from. Their clips were made once, with the library. */
export function useChoices(theme: string) {
  const effects = useQuery({ ...itemsQuery(theme, 'effects', ''), staleTime: 30 * 60 * 1000 });
  const transitions = useQuery({ ...itemsQuery(theme, 'transitions', ''), staleTime: 30 * 60 * 1000 });
  return { effects: effects.data?.items ?? [], transitions: transitions.data?.items ?? [], loading: effects.isLoading || transitions.isLoading };
}

/** The items a search finds: those named for it first, then its kind, then any whose description mentions it. */
export function rank(items: LibraryItem[], search: string): LibraryItem[] {
  const wanted = search.trim().toLowerCase();
  if (!wanted) return items;
  const score = (item: LibraryItem) => (`${item.name} ${item.id}`.toLowerCase().includes(wanted) ? 0 : (item.group ?? '').toLowerCase().includes(wanted) ? 1 : (item.description ?? '').toLowerCase().includes(wanted) ? 2 : 3);
  return items.map((item) => ({ item, at: score(item) })).filter(({ at }) => at < 3).sort((a, b) => a.at - b.at).map(({ item }) => item);
}

/** The new storyboard with one effect or transition changed, added or taken out. */
export function changed(storyboard: Loose, motion: Motion | null, kind: Motion['kind'], choice: LibraryItem | null, scene: { start: number; end: number }): Loose {
  const next = structuredClone(storyboard);
  const list: Loose[] = Array.isArray(next[kind]) ? next[kind] : (next[kind] = []);
  if (motion && !choice) {
    list.splice(motion.index, 1);
    return next;
  }
  if (!choice) return next;
  // A layout effect takes the whole frame for a beat; anything else keeps the timing it had, or hits on the cut.
  const layout = choice.group === 'Layout';
  const timing = kind === 'transitions' ? { seconds: 0.5 } : layout ? { seconds: Math.min(1.4, Math.max(0.4, scene.end - scene.start - 0.2)), amount: 1, where: 'all' } : { seconds: 0.4, amount: 0.9, where: 'in' };
  if (motion) list[motion.index] = { ...list[motion.index], name: choice.id, ...(layout ? timing : {}) };
  else list.push({ name: choice.id, at: Math.round(scene.start * 1000) / 1000, ...timing });
  return next;
}

/**
 * Beside a scene's picture, the effect or transition it was planned with, playing as the library's preview clip: the picture
 * shows the frame, the clip shows what will happen to it. Nothing is drawn for this, so it costs no time. A click opens a
 * search over the theme's effects and transitions to choose another, add one, or take it out.
 */
export function SceneEffects({ project, scene }: { project: Project; scene: { id: string; start: number; end: number } }) {
  const storyboard = project.storyboard as Loose;
  const theme = typeof storyboard.theme === 'string' ? storyboard.theme : 'modern';
  const motions = motionsIn(storyboard, scene.start, scene.end).slice(0, 2);
  const choices = useChoices(theme);
  const find = (motion: Motion) => (motion.kind === 'effects' ? choices.effects : choices.transitions).find((item) => item.id === motion.name);
  return (
    <div className="cs-scene-fx">
      {motions.map((motion) => (
        <Picker key={`${motion.kind}-${motion.index}`} project={project} scene={scene} motion={motion} item={find(motion)} choices={choices} />
      ))}
      {motions.length === 0 && <Picker project={project} scene={scene} motion={null} item={undefined} choices={choices} />}
    </div>
  );
}

export function Picker({ project, scene, motion, item, choices }: { project: Project; scene: { id: string; start: number; end: number }; motion: Motion | null; item: LibraryItem | undefined; choices: ReturnType<typeof useChoices> }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const save = useMutation({
    // A choice of the other kind (a transition from an effect's search) is added beside it, not swapped for it.
    mutationFn: ({ kind, choice }: { kind: Motion['kind']; choice: LibraryItem | null }) =>
      unwrap(api.projects.saveStoryboard({ params: { name: project.name }, body: { storyboard: changed(project.storyboard as Loose, motion?.kind === kind ? motion : null, kind, choice, scene) as never, expectedRevision: project.revision, source: 'web' } })),
    onSuccess: (next, { choice }) => {
      queryClient.setQueryData(projectKeys.one(project.name), next);
      setOpen(false);
      notifications.show({ message: choice ? `Scene now uses ${choice.name}. Press “Draw again” to see it in the picture.` : 'Taken out of this scene.' });
    },
    onError: (error) => notifications.show({ color: 'red', message: error.message }),
  });
  const wanted = search.trim().toLowerCase();
  const matches = (items: LibraryItem[]) => rank(items, wanted);
  // The search covers effects and transitions both: its own kind first (a choice there swaps it), then the other (a choice there is added).
  const lists = useMemo(
    () => {
      const all = [{ kind: 'effects' as const, items: matches(choices.effects) }, { kind: 'transitions' as const, items: matches(choices.transitions) }];
      return motion?.kind === 'transitions' ? all.reverse() : all;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [motion, wanted, choices.effects, choices.transitions],
  );
  const label = motion ? `${motion.kind === 'effects' ? 'Effect' : 'Transition'}: ${item?.name ?? words(motion.name)}` : 'Add an effect or transition';
  return (
    <Popover opened={open} onChange={setOpen} position="bottom-start" width={320} shadow="md" trapFocus>
      <Popover.Target>
        <UnstyledButton className="cs-fx-tile" data-empty={motion ? undefined : true} aria-label={`${label}. Choose another`} title={`${label}. Click to choose another`} onClick={() => setOpen((was) => !was)}>
          {item?.previewUrl ? <Clip src={item.previewUrl} label={label} /> : <span>{motion ? '✦' : '+'}</span>}
          <i>{motion ? (item?.name ?? words(motion.name)) : 'Add'}</i>
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <TextInput placeholder="Search: zoom, flash, background, wipe…" aria-label="Search effects and transitions" value={search} onChange={(event) => setSearch(event.currentTarget.value)} data-autofocus />
          <ScrollArea.Autosize mah={320}>
            <Stack gap={4}>
              {choices.loading && <Text size="sm" c="dimmed">Loading the library…</Text>}
              {!choices.loading && lists.every((list) => list.items.length === 0) && <Text size="sm" c="dimmed">Nothing matches “{search}”. Try another word.</Text>}
              {lists.map((list) =>
                list.items.map((choice) => (
                  <UnstyledButton key={`${list.kind}-${choice.id}`} className="cs-fx-choice" data-current={(list.kind === motion?.kind && choice.id === motion.name) || undefined} disabled={save.isPending} onClick={() => save.mutate({ kind: list.kind, choice })}>
                    <span className="cs-fx-thumb">{choice.previewUrl ? <Clip src={choice.previewUrl} label={choice.name} /> : null}</span>
                    <span style={{ minWidth: 0 }}>
                      <Text size="sm" fw={600} truncate>
                        {choice.name}
                      </Text>
                      <Text size="xs" c="dimmed" lineClamp={2}>
                        {list.kind === 'transitions' ? 'Transition' : (choice.group ?? 'Effect')}
                        {choice.description ? ` · ${choice.description}` : ''}
                      </Text>
                    </span>
                  </UnstyledButton>
                )),
              )}
            </Stack>
          </ScrollArea.Autosize>
          {motion && (
            <Group justify="flex-end">
              <Button size="compact-sm" variant="default" loading={save.isPending && save.variables?.choice === null} onClick={() => save.mutate({ kind: motion.kind, choice: null })}>
                Take it out
              </Button>
            </Group>
          )}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
