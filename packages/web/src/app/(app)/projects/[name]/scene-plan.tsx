'use client';

import type { Project } from '@contentskills/api-schema';
import { ActionIcon, Button, Group, Popover, Stack, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap } from '@/lib/api';
import { projectKeys } from '@/lib/queries/projects';
import { marksQuery } from './notes';
import { motionsIn, Picker, useChoices } from './scene-effects';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Loose = Record<string, any>;

/** What each graphic of the talking-head template is called for a person, and the words it puts on screen. */
const GRAPHICS: Record<string, { name: string; text: (props: Loose) => unknown }> = {
  'label-tabs': { name: 'Label', text: (props) => (Array.isArray(props.lines) ? props.lines.flat().join(' ') : props.lines) },
  'big-word': { name: 'Big word', text: (props) => props.word },
  prompt: { name: 'Typed prompt', text: (props) => props.text },
  worklog: { name: 'Steps', text: (props) => props.title },
  'bar-chart': { name: 'Chart', text: (props) => props.title },
  'notif-stack': { name: 'Messages', text: (props) => (Array.isArray(props.items) ? props.items[0]?.title : '') },
  'picture-pop': { name: 'Picture', text: () => '' },
};

export interface Graphic {
  name: string;
  text: string;
}

/** The graphics that start in a scene, with the words each shows. */
export function graphicsIn(storyboard: Loose, start: number, end: number): Graphic[] {
  return (Array.isArray(storyboard.overlays) ? storyboard.overlays : [])
    .filter((overlay: Loose | null) => overlay && typeof overlay.piece === 'string' && overlay.start >= start - 0.01 && overlay.start < end)
    .map((overlay: Loose) => {
      const id = String(overlay.piece).split('/').pop() ?? '';
      const known = GRAPHICS[id];
      const words = known ? known.text(overlay.props ?? {}) : '';
      return { name: known?.name ?? id.replace(/[-_]/g, ' '), text: typeof words === 'string' ? words : '' };
    });
}

const themeOf = (storyboard: Loose) => (typeof storyboard.theme === 'string' ? storyboard.theme : 'modern');

type Scene = { id: string; start: number; end: number };
const startsIn = (at: unknown, scene: Scene) => typeof at === 'number' && at >= scene.start - 0.01 && at < scene.end;

/** The graphics a person can put on a scene straight from the page: the words are all they need. */
const QUICK = [
  { id: 'label', name: 'Label', hint: 'A short phrase on a coloured tab' },
  { id: 'word', name: 'Big word', hint: 'One word, huge, behind your head' },
] as const;
/** Graphics that need more than words (a picture, numbers, steps): written as a note, which the agent builds. */
const ASK = ['Typed prompt', 'Steps', 'Chart', 'Messages', 'Picture'];

/** The storyboard with the scene's graphic set to a label or a big word, keeping the timing and colours already there. */
function withGraphic(storyboard: Loose, scene: Scene, kind: (typeof QUICK)[number]['id'], text: string): Loose {
  const next = structuredClone(storyboard);
  const overlays: Loose[] = Array.isArray(next.overlays) ? next.overlays : (next.overlays = []);
  const at = overlays.findIndex((overlay) => overlay && startsIn(overlay.start, scene));
  const old = at >= 0 ? overlays[at] : null;
  const label = overlays.find((overlay) => overlay?.piece === 'overlays/label-tabs');
  const accent = next.style?.colors?.accent ?? label?.props?.fill ?? '#38BDF8';
  const timing = { start: old?.start ?? Math.round(scene.start * 1000) / 1000, end: old?.end ?? Math.round(scene.end * 1000) / 1000 };
  const entry =
    kind === 'label'
      ? { piece: 'overlays/label-tabs', ...timing, props: { y: 300, size: 92, color: '#FFFFFF', ...(label?.props ?? {}), ...(old?.piece === 'overlays/label-tabs' ? old.props : {}), fill: label?.props?.fill ?? accent, lines: [text.toUpperCase()] } }
      : { piece: 'overlays/big-word', ...timing, behind: 'person', ...(themeOf(next) === 'modern' ? {} : { theme: 'modern' }), props: { y: 470, size: 250, step: 0.03, word: text.toUpperCase() } };
  if (at >= 0) overlays[at] = entry;
  else overlays.push(entry);
  return next;
}

/** The storyboard with nothing on the scene but the person: no graphic, effect or transition starting in it. */
function bare(storyboard: Loose, scene: Scene): Loose {
  const next = structuredClone(storyboard);
  next.overlays = (Array.isArray(next.overlays) ? next.overlays : []).filter((overlay: Loose | null) => !(overlay && startsIn(overlay.start, scene)));
  for (const kind of ['effects', 'transitions']) next[kind] = (Array.isArray(next[kind]) ? next[kind] : []).filter((entry: Loose | null) => !(entry && startsIn(entry.at, scene)));
  return next;
}

/** Saves a changed storyboard and shows the page the new one. */
function useSave(project: Project) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ storyboard }: { storyboard: Loose; done: string }) => unwrap(api.projects.saveStoryboard({ params: { name: project.name }, body: { storyboard: storyboard as never, expectedRevision: project.revision, source: 'web' } })),
    onSuccess: (next, { done }) => {
      queryClient.setQueryData(projectKeys.one(project.name), next);
      notifications.show({ message: done });
    },
    onError: (error) => notifications.show({ color: 'red', message: error.message }),
  });
}

/** The scene's graphic as a tile; a click opens the choice: a label or a big word with your words, a graphic your agent builds, or none. */
function GraphicPicker({ project, scene, graphic }: { project: Project; scene: Scene; graphic: Graphic | undefined }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof QUICK)[number]['id']>(graphic?.name === 'Big word' ? 'word' : 'label');
  const [text, setText] = useState(graphic?.text ?? '');
  const save = useSave(project);
  const ask = useNote(project.name, scene);
  const storyboard = project.storyboard as Loose;
  const tooLong = kind === 'word' ? /\s/.test(text.trim()) || text.trim().length > 12 : text.trim().length > 28;
  return (
    <Popover opened={open} onChange={setOpen} position="bottom-start" width={320} shadow="md" trapFocus>
      <Popover.Target>
        <UnstyledButton className="cs-fx-tile cs-graphic-tile" data-empty={graphic ? undefined : true} title="Click to choose the graphic" onClick={() => setOpen((was) => !was)}>
          <span>{graphic ? <b>{graphic.text || graphic.name}</b> : '+'}</span>
          <i>{graphic ? graphic.name : 'Add'}</i>
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <Group gap={6}>
            {QUICK.map((choice) => (
              <Button key={choice.id} size="compact-sm" variant={kind === choice.id ? 'filled' : 'default'} title={choice.hint} onClick={() => setKind(choice.id)}>
                {choice.name}
              </Button>
            ))}
          </Group>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!text.trim() || tooLong) return;
              save.mutate({ storyboard: withGraphic(storyboard, scene, kind, text.trim()), done: 'Graphic saved. It is drawn when the video is made.' }, { onSuccess: () => setOpen(false) });
            }}
          >
            <Group gap={6} wrap="nowrap">
              <TextInput style={{ flex: 1 }} aria-label="Words on screen" placeholder={kind === 'word' ? 'One word' : 'A short phrase'} value={text} error={tooLong ? (kind === 'word' ? 'One word, up to 12 letters' : 'Up to 28 letters') : undefined} onChange={(event) => setText(event.currentTarget.value)} data-autofocus />
              <Button type="submit" size="sm" disabled={!text.trim() || tooLong} loading={save.isPending}>
                Use
              </Button>
            </Group>
          </form>
          <Text size="xs" c="dimmed">
            Or ask your agent for one of these:
          </Text>
          <Group gap={6}>
            {ASK.map((name) => (
              <Button key={name} size="compact-xs" variant="default" loading={ask.isPending && ask.variables === name} onClick={() => ask.mutate(`Put a ${name.toLowerCase()} on this scene.`, { onSuccess: () => setOpen(false) })}>
                {name}
              </Button>
            ))}
          </Group>
          {graphic && (
            <Group justify="flex-end">
              <Button
                size="compact-sm"
                variant="default"
                loading={save.isPending}
                onClick={() => {
                  const next = structuredClone(storyboard);
                  next.overlays = (next.overlays ?? []).filter((overlay: Loose | null) => !(overlay && startsIn(overlay.start, scene)));
                  save.mutate({ storyboard: next, done: 'Graphic taken out of this scene.' }, { onSuccess: () => setOpen(false) });
                }}
              >
                Take it out
              </Button>
            </Group>
          )}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

/** A note on one scene, for the agent. */
function useNote(project: string, scene: Scene) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (note: string) => unwrap(api.marks.add({ params: { name: project }, body: { note, stage: 'storyboard', section: scene.id, start: scene.start, end: Math.max(scene.end, scene.start + 0.1) } })),
    onSuccess: async () => {
      notifications.show({ message: 'Noted. Your agent will build it.' });
      await queryClient.invalidateQueries({ queryKey: marksQuery(project).queryKey });
    },
    onError: (error) => notifications.show({ color: 'red', message: error.message }),
  });
}

/** Describe a graphic of your own; it goes to the agent as a note on the scene. */
function CustomGraphic({ project, scene }: { project: string; scene: Scene }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const note = useNote(project, scene);
  return (
    <Popover opened={open} onChange={setOpen} position="bottom-start" width={320} shadow="md" trapFocus>
      <Popover.Target>
        <Button size="compact-sm" variant="default" onClick={() => setOpen((was) => !was)}>
          Custom graphic…
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) note.mutate(`Custom graphic: ${text.trim()}`, { onSuccess: () => (setText(''), setOpen(false)) });
          }}
        >
          <Stack gap="xs">
            <Textarea aria-label="Describe the graphic" placeholder="A phone showing my inbox filling up" autosize minRows={2} maxRows={4} maxLength={1000} value={text} onChange={(event) => setText(event.currentTarget.value)} data-autofocus />
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                Your agent builds it.
              </Text>
              <Button type="submit" size="compact-sm" disabled={!text.trim()} loading={note.isPending}>
                Send
              </Button>
            </Group>
          </Stack>
        </form>
      </Popover.Dropdown>
    </Popover>
  );
}

/**
 * The scene that is clicked, under the player: where each planned piece hits, the effect's preview with a way to change
 * it, and a note box. Always in view, so feedback is left without scrolling.
 */
export function ScenePanel({ project, scene, number, line, at, planned }: { project: Project; scene: { id: string; start: number; end: number }; number: number; line: string; at: string; planned?: string[] }) {
  // A video made from shots plans its scenes as pictures, not as graphics over a recording: what is on one is shown, and changed with a note.
  if (planned) {
    return (
      <div className="cs-scene-panel" aria-label={`Scene ${number}`}>
        <div className="cs-scene-col">
          <Text size="xs" fw={700}>
            On this scene
          </Text>
          <Group gap={6}>
            {planned.length > 0 ? (
              planned.map((name) => (
                <span key={name} className="cs-pill" data-tone="plain">
                  {name}
                </span>
              ))
            ) : (
              <Text size="sm" c="dimmed">
                Nothing drawn over it.
              </Text>
            )}
          </Group>
          <Group gap={8}>
            <CustomGraphic project={project.name} scene={scene} />
          </Group>
        </div>
        <SceneWords project={project.name} scene={scene} number={number} line={line} at={at} />
      </div>
    );
  }
  return <TalkingScene project={project} scene={scene} number={number} line={line} at={at} />;
}

/** The right half of the scene panel: where it is, what is said, the notes left on it and a box for another. */
function SceneWords({ project, scene, number, line, at }: { project: string; scene: Scene; number: number; line: string; at: string }) {
  return (
    <div className="cs-scene-col">
      <Text size="xs" c="dimmed">
        Scene {number}
        {at && ` · ${at}`}
      </Text>
      <Text fw={600} size="sm">
        {line ? `“${line}”` : 'No words in this scene'}
      </Text>
      <SceneNotes project={project} scene={scene.id} />
      <FeedbackBox key={scene.id} project={project} label={`Your note on scene ${number}`} placeholder="What should change here?" section={scene.id} start={scene.start} end={scene.end} />
    </div>
  );
}

/** The notes already on a scene, each with the agent's answer once it has one, and a way to take one back. */
function SceneNotes({ project, scene }: { project: string; scene: string }) {
  const queryClient = useQueryClient();
  const marks = useQuery(marksQuery(project));
  const [confirming, setConfirming] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.marks.remove({ params: { name: project, id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: marksQuery(project).queryKey }),
    onError: (error) => notifications.show({ color: 'red', message: error.message }),
  });
  const notes = (marks.data ?? []).filter((mark) => mark.stage === 'storyboard' && mark.section === scene && mark.kind !== 'keep');
  if (notes.length === 0) return null;
  return (
    <Stack gap={6}>
      {notes.map((mark) => (
        <div key={mark.id} className="cs-reply">
          <Group gap={6} wrap="nowrap" align="flex-start">
            <Text size="sm" style={{ overflowWrap: 'anywhere', flex: 1 }} td={mark.status === 'done' ? 'line-through' : undefined} c={mark.status === 'done' ? 'dimmed' : undefined}>
              {mark.note}
            </Text>
            {confirming === mark.id ? (
              <Group gap={4} wrap="nowrap">
                <Button size="compact-xs" color="red" data-danger loading={remove.isPending && remove.variables === mark.id} onClick={() => remove.mutate(mark.id)}>
                  Remove
                </Button>
                <Button size="compact-xs" variant="default" onClick={() => setConfirming(null)}>
                  Keep
                </Button>
              </Group>
            ) : (
              <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Remove this note" onClick={() => setConfirming(mark.id)}>
                ×
              </ActionIcon>
            )}
          </Group>
          {(mark.reply || mark.status === 'done') && (
            <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              ↳ {mark.reply || 'done'}
            </Text>
          )}
        </div>
      ))}
    </Stack>
  );
}

/** The scene panel of a video over a recording: its graphic, camera effect and transition, each changed in place. */
function TalkingScene({ project, scene, number, line, at }: { project: Project; scene: Scene; number: number; line: string; at: string }) {
  const storyboard = project.storyboard as Loose;
  const choices = useChoices(themeOf(storyboard));
  const graphics = graphicsIn(storyboard, scene.start, scene.end);
  const motions = motionsIn(storyboard, scene.start, scene.end);
  const effects = motions.filter((motion) => motion.kind === 'effects');
  const transitions = motions.filter((motion) => motion.kind === 'transitions');
  const clear = useSave(project);
  const find = (kind: 'effects' | 'transitions', id: string) => (kind === 'effects' ? choices.effects : choices.transitions).find((item) => item.id === id);
  return (
    <div className="cs-scene-panel" aria-label={`Scene ${number}`}>
      <div className="cs-scene-col">
        <Text size="xs" fw={700}>
          On this scene
        </Text>
        <Group gap="md" align="flex-start">
          <div className="cs-panel-row">
            <Text size="xs" c="dimmed">
              Graphic
            </Text>
            <GraphicPicker key={`${scene.id}-${graphics[0]?.text ?? ''}`} project={project} scene={scene} graphic={graphics[0]} />
          </div>
          <div className="cs-panel-row">
            <Text size="xs" c="dimmed">
              Camera effect
            </Text>
            <Group gap={8} align="flex-start">
              {effects.map((motion) => (
                <Picker key={`e${motion.index}`} project={project} scene={scene} motion={motion} item={find('effects', motion.name)} choices={choices} />
              ))}
              {effects.length === 0 && <Picker project={project} scene={scene} motion={null} item={undefined} choices={choices} />}
            </Group>
          </div>
          {transitions.length > 0 && (
            <div className="cs-panel-row">
              <Text size="xs" c="dimmed">
                Transition in
              </Text>
              <Group gap={8}>
                {transitions.map((motion) => (
                  <Picker key={`t${motion.index}`} project={project} scene={scene} motion={motion} item={find('transitions', motion.name)} choices={choices} />
                ))}
              </Group>
            </div>
          )}
        </Group>
        <Group gap={8}>
          <Button size="compact-sm" variant="default" disabled={!graphics.length && !motions.length} loading={clear.isPending} onClick={() => clear.mutate({ storyboard: bare(storyboard, scene), done: 'Just you on this scene now.' })}>
            Just me talking
          </Button>
          <CustomGraphic project={project.name} scene={scene} />
        </Group>
      </div>
      <SceneWords project={project.name} scene={scene} number={number} line={line} at={at} />
    </div>
  );
}

/**
 * A box for feedback that is easy to see: a label, a tinted frame, a two-line field and a button that is always there.
 * With a section it is a note on that scene; without one, on the whole video.
 */
export function FeedbackBox({ project, label, placeholder, section, start, end, compact }: { project: string; label: string; placeholder: string; section?: string; start: number; end: number; compact?: boolean }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const add = useMutation({
    mutationFn: () => unwrap(api.marks.add({ params: { name: project }, body: { note: note.trim(), stage: 'storyboard', ...(section ? { section } : {}), start, end: Math.max(end, start + 0.1) } })),
    onSuccess: async () => {
      setNote('');
      notifications.show({ message: section ? 'Noted. Your agent will see it.' : 'Noted for the whole video. Your agent will see it.' });
      await queryClient.invalidateQueries({ queryKey: marksQuery(project).queryKey });
    },
    onError: (error) => notifications.show({ color: 'red', message: error.message }),
  });
  if (compact)
    return (
      <form
        className="cs-feedback-line"
        onSubmit={(event) => {
          event.preventDefault();
          if (note.trim()) add.mutate();
        }}
      >
        <TextInput
          aria-label={label}
          placeholder={placeholder}
          maxLength={2000}
          value={note}
          classNames={{ input: 'cs-feedback-input cs-feedback-bar' }}
          onChange={(event) => setNote(event.currentTarget.value)}
          style={{ flex: 1 }}
        />
        <Button type="submit" variant="default" className="cs-feedback-add" disabled={!note.trim()} loading={add.isPending}>
          Add note
        </Button>
      </form>
    );
  return (
    <form
      className="cs-feedback"
      onSubmit={(event) => {
        event.preventDefault();
        if (note.trim()) add.mutate();
      }}
    >
      <Text size="sm" fw={700}>
        {label}
      </Text>
      <Textarea
        aria-label={label}
        placeholder={placeholder}
        maxLength={2000}
        autosize
        minRows={2}
        maxRows={5}
        value={note}
        classNames={{ input: 'cs-feedback-input' }}
        onChange={(event) => setNote(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (note.trim()) add.mutate();
          }
        }}
      />
      <Group justify="flex-end">
        <Button type="submit" size="compact-sm" disabled={!note.trim()} loading={add.isPending}>
          Add note
        </Button>
      </Group>
    </form>
  );
}
