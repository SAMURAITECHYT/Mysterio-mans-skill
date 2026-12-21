'use client';

import type { Project } from '@contentskills/api-schema';
import { Button, Skeleton, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { api, ApiError, unwrap } from '@/lib/api';
import { env } from '@/lib/env';
import { LivePlace } from './live-place';

/** Whether the picture can be played. While it loads it takes play, pause and moves already, and follows them once it is there. */
export type LiveState = 'loading' | 'ready' | 'failed';
export interface LiveHandle {
  play(): void;
  pause(): void;
  /** Moves to a moment; playing goes on from there. */
  seek(seconds: number): void;
}
/** A scene whose effects were drawn, and which drawing it is. */
export interface DrawnClip {
  id: string;
  version: string;
}
/** What the picture on screen shows of each scene, and of which version of the storyboard that is. */
export interface SeenScenes {
  revision: number;
  /** Scenes with effects that are not seen yet: their clip is still to be drawn. */
  missing: string[];
  /** For the scenes whose clip is shown: the moment of the video it begins at. */
  begins: Record<string, number>;
}
interface Said {
  storyboard?: boolean;
  ready?: boolean;
  duration?: number;
  t?: number;
  playing?: boolean;
  failed?: string;
  scenes?: { missing: string[]; begins: Record<string, number> };
}
interface Loaded {
  key: string;
  revision: number;
  url: string;
}

/** A paused picture that takes another's place has this long to reach its moment before it is shown. */
const SETTLE_MS = 300;

/**
 * The video before it is made: the storyboard played live, with its sound (the preview service's storyboard-player.html).
 * That page reads the storyboard once. When it changes, a second one loads behind the first and takes its place once it is
 * ready: at once while paused, and at the end of the scene that is playing otherwise, so nobody is interrupted or sent back.
 */
export function LivePlayer({
  project,
  clips,
  speed,
  muted,
  fallback,
  onState,
  onTime,
  onScenes,
  onPress,
  ref,
}: {
  project: Project;
  clips: DrawnClip[];
  speed: number;
  muted: boolean;
  /** What to show where the live picture cannot be opened. */
  fallback: ReactNode;
  onState: (state: LiveState) => void;
  onTime: (seconds: number, playing: boolean) => void;
  /** Which scenes are seen as they will be, each time that changes on screen. */
  onScenes: (seen: SeenScenes) => void;
  onPress: () => void;
  ref?: Ref<LiveHandle>;
}) {
  const origin = env.previewUrl ? new URL(env.previewUrl).origin : '';
  const link = useQuery({
    queryKey: ['projects', 'one', project.name, 'live', project.revision],
    queryFn: async (): Promise<Loaded> => {
      const { url } = await unwrap(api.projects.preview({ params: { name: project.name } }));
      return { key: `${project.revision} ${url}`, revision: project.revision, url };
    },
    enabled: origin !== '',
    // The link opens the project's files for an hour: a page left open gets a new one before that.
    staleTime: 40 * 60 * 1000,
    refetchInterval: 45 * 60 * 1000,
    retry: 1,
  });
  // The one on screen, and the one that is coming.
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const elements = useRef(new Map<string, HTMLIFrameElement>());
  const opened = useRef(new Set<string>());
  const seen = useRef(new Map<string, SeenScenes>());
  const [place] = useState(() => new LivePlace());
  /** Where the coming one takes over while the video plays. */
  const takeover = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const state = useRef({ project, clips, speed, muted, loaded, onState, onTime, onScenes });
  state.current = { project, clips, speed, muted, loaded, onState, onTime, onScenes };

  useEffect(() => {
    const next = link.data;
    if (!next) return;
    clearTimeout(timer.current);
    takeover.current = null;
    setLoaded((current) => (!current[0] ? [next] : current[0].key === next.key ? [current[0]] : [current[0], next]));
  }, [link.data]);

  const tell = useCallback((to: Loaded | undefined, message: Record<string, unknown>) => void (to && elements.current.get(to.key)?.contentWindow?.postMessage(message, origin)), [origin]);

  const swap = useCallback(() => {
    const [old, next] = state.current.loaded;
    clearTimeout(timer.current);
    const { at, playing } = place.now;
    const aimed = takeover.current !== null && Math.abs(at - takeover.current) < 0.25;
    takeover.current = null;
    if (!next) return;
    if (playing) {
      place.play();
      tell(next, aimed ? { play: true } : { seek: at, play: true });
    }
    tell(old, { pause: true });
    setLoaded([next]);
    const shows = seen.current.get(next.key);
    if (shows) state.current.onScenes(shows);
  }, [tell, place]);

  /** The coming one is ready: send it to where it will take over. */
  const line = useCallback(() => {
    const [, next] = state.current.loaded;
    if (!next || !opened.current.has(next.key)) return;
    clearTimeout(timer.current);
    const { at, playing } = place.now;
    if (!playing) {
      takeover.current = null;
      tell(next, { seek: at });
      timer.current = setTimeout(swap, SETTLE_MS);
      return;
    }
    takeover.current = state.current.project.sections.find((section) => at >= section.start - 0.001 && at < section.end)?.end ?? at;
    tell(next, { seek: takeover.current });
  }, [swap, tell, place]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const { loaded: both, clips: drawn, speed: rate, muted: quiet, onState: turned, onTime: moved } = state.current;
      const from = both.find((one) => elements.current.get(one.key)?.contentWindow === event.source);
      const data = event.data as Said | null;
      if (!from || event.origin !== origin || !data?.storyboard) return;
      const onScreen = from === both[0];
      if (data.failed) {
        // The change could not be drawn: what was on screen stays, and the next change tries again.
        if (!onScreen) return setLoaded(both.slice(0, 1));
        return setFailed(data.failed);
      }
      if (data.ready) {
        opened.current.add(from.key);
        tell(from, { clips: drawn, rate, muted: quiet });
        if (onScreen) {
          tell(from, { ...place.start });
          turned('ready');
        } else line();
        return;
      }
      if (data.scenes) {
        const shows = { revision: from.revision, ...data.scenes };
        seen.current.set(from.key, shows);
        // The coming one says it when it takes over: until then it is not what is on screen.
        if (onScreen) state.current.onScenes(shows);
        return;
      }
      if (typeof data.t !== 'number' || !onScreen) return;
      const moving = place.now.playing;
      place.heard({ t: data.t, playing: Boolean(data.playing) }, opened.current.has(from.key));
      const { at, playing } = place.now;
      moved(at, playing);
      if (takeover.current === null) return;
      if (moving && !playing) line();
      else if (data.t >= takeover.current - 0.02) swap();
    };
    globalThis.addEventListener('message', onMessage);
    return () => globalThis.removeEventListener('message', onMessage);
  }, [origin, tell, line, swap, place]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const list = JSON.stringify(clips);
  useEffect(() => {
    for (const one of state.current.loaded) tell(one, { clips: state.current.clips });
  }, [list, tell]);
  useEffect(() => {
    for (const one of state.current.loaded) tell(one, { rate: speed, muted });
  }, [speed, muted, tell]);

  useImperativeHandle(ref, () => {
    /** Tells the picture on screen, or, while that one loads, only the page: it is told when it is ready (`place.start`). */
    const ask = (message: Record<string, unknown>) => {
      const [one] = state.current.loaded;
      if (one && opened.current.has(one.key)) return tell(one, message);
      state.current.onTime(place.now.at, place.now.playing);
    };
    return {
      play: () => {
        place.play();
        ask({ play: true });
      },
      pause: () => {
        place.pause();
        ask({ pause: true });
      },
      seek: (seconds) => {
        const { playing } = place.now;
        place.move(seconds);
        if (playing) place.play();
        ask(playing ? { seek: seconds, play: true } : { seek: seconds });
        line();
      },
    };
  }, [tell, line, place]);

  const closed = !origin || failed !== null || (link.isError && loaded.length === 0);
  useEffect(() => {
    if (!closed) return;
    place.pause();
    state.current.onTime(place.now.at, false);
    state.current.onState('failed');
  }, [closed, place]);
  if (closed) {
    const unavailable = !failed && (!origin || (link.error instanceof ApiError && link.error.code === 'preview_unavailable'));
    return (
      <>
        {fallback}
        {!unavailable && (
          <Stack align="center" justify="flex-end" gap="xs" p="md" style={{ position: 'absolute', inset: 0 }}>
            <Text c="var(--cs-on-stage)" size="sm" ta="center">
              {failed ?? 'The live picture could not be opened.'}
            </Text>
            <Button
              size="compact-sm"
              variant="default"
              onClick={() => {
                setFailed(null);
                setLoaded([]);
                onState('loading');
                void link.refetch();
              }}
            >
              Try again
            </Button>
          </Stack>
        )}
      </>
    );
  }
  return (
    <>
      {loaded.length === 0 && <Skeleton h="100%" />}
      {/* The coming one is drawn under the one on screen: a hidden frame would not be drawn at all. */}
      {[...loaded].reverse().map((one) => (
        <iframe
          key={one.key}
          ref={(element) => {
            if (element) elements.current.set(one.key, element);
            else elements.current.delete(one.key);
          }}
          src={`${one.url}&view=storyboard`}
          title={one === loaded[0] ? 'The video as it is now' : 'The video with the latest change'}
          aria-hidden={one !== loaded[0] || undefined}
          tabIndex={-1}
          allow="autoplay"
          style={{ zIndex: one === loaded[0] ? 1 : 0 }}
        />
      ))}
      {/* A click on the picture plays and pauses it, and leaves the keyboard with the editor. */}
      <div className="cs-live-press" aria-hidden onClick={onPress} />
    </>
  );
}
