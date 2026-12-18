'use client';

import { Button, Group, Text } from '@mantine/core';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';

export interface CutPlayerHandle {
  /** Plays the cut from this second of it. */
  play(seconds: number): void;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/**
 * Plays a cut straight from the recording: only the stretches that stay, one after another, with nothing rendered.
 * Two players hold the same file. While one plays a stretch the other waits, paused, on the first frame of the next, and
 * they change places at the cut; jumping in a single player would stall for a moment at every one.
 */
export function CutPlayer({ src, poster, segments, onTime, onPlaying, ref }: { src: string; poster?: string; segments: { in: number; out: number }[]; onTime?: (seconds: number) => void; onPlaying?: (playing: boolean) => void; ref?: Ref<CutPlayerHandle> }) {
  const first = useRef<HTMLVideoElement>(null);
  const second = useRef<HTMLVideoElement>(null);
  const [front, setFront] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [broken, setBroken] = useState(false);
  /** The player on screen, and the stretch it is in. Read every frame, so kept out of the page's state. */
  const now = useRef({ front: 0, segment: 0 });
  const report = useRef(onTime);
  useEffect(() => {
    report.current = onTime;
  });
  const told = useRef(onPlaying);
  useEffect(() => {
    told.current = onPlaying;
  });
  useEffect(() => told.current?.(playing), [playing]);

  /** Where each stretch starts in the cut. */
  const { starts, total } = useMemo(() => {
    let at = 0;
    const list = segments.map((segment) => {
      const start = at;
      at += segment.out - segment.in;
      return start;
    });
    return { starts: list, total: at };
  }, [segments]);
  const videos = useCallback((index: number) => (index === 0 ? first.current : second.current), []);

  /** The player out of sight waits on the first frame of the stretch after this one. */
  const prepare = useCallback(
    (segment: number) => {
      const spare = videos(1 - now.current.front);
      const next = segments[segment + 1];
      if (!spare) return;
      spare.pause();
      if (next) spare.currentTime = next.in;
    },
    [segments, videos],
  );
  const run = useCallback((video: HTMLVideoElement) => {
    void video.play().then(
      () => setPlaying(true),
      () => setPlaying(false),
    );
  }, []);
  const playFrom = useCallback(
    (seconds: number) => {
      const at = Math.max(0, Math.min(seconds, total - 0.05));
      const segment = Math.max(0, starts.findLastIndex((start) => at >= start - 0.001));
      const video = videos(now.current.front);
      const part = segments[segment];
      if (!video || !part) return;
      now.current.segment = segment;
      video.currentTime = part.in + Math.max(0, at - starts[segment]!);
      setTime(at);
      prepare(segment);
      run(video);
    },
    [prepare, run, segments, starts, total, videos],
  );
  const pause = useCallback(() => {
    videos(0)?.pause();
    videos(1)?.pause();
    setPlaying(false);
  }, [videos]);
  useImperativeHandle(ref, () => ({ play: playFrom }), [playFrom]);

  useEffect(() => {
    if (!playing) return;
    // A timer, not the screen's own frames: those slow to a crawl when the page is covered, and a late look plays a mistake.
    const tick = () => {
      const video = videos(now.current.front);
      const part = segments[now.current.segment];
      if (!video || !part || video.seeking) return;
      if (video.currentTime >= part.out - 0.025 || video.ended) {
        const next = now.current.segment + 1;
        if (next >= segments.length) return pause();
        const spare = videos(1 - now.current.front)!;
        video.pause();
        now.current = { front: 1 - now.current.front, segment: next };
        setFront(now.current.front);
        run(spare);
        prepare(next);
        return;
      }
      const at = starts[now.current.segment]! + Math.max(0, video.currentTime - part.in);
      setTime(at);
      report.current?.(at);
    };
    const timer = setInterval(tick, 15);
    // A page out of sight has its timers slowed too: it waits.
    const hidden = () => document.hidden && pause();
    document.addEventListener('visibilitychange', hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [pause, playing, prepare, run, segments, starts, videos]);

  return (
    <>
      <div className="cs-phone">
        {[first, second].map((video, index) => (
          <video
            key={index}
            ref={video}
            src={src}
            poster={index === 0 ? poster : undefined}
            preload="auto"
            playsInline
            style={{ opacity: front === index ? 1 : 0 }}
            onError={() => setBroken(true)}
            onClick={() => (playing ? pause() : playFrom(time))}
          />
        ))}
      </div>
      {broken ? (
        <Text size="sm" c="dimmed">
          This browser cannot play this kind of recording. Try Safari or Chrome; the pictures are right either way.
        </Text>
      ) : (
        <Group gap="xs">
          <Button size="compact-sm" variant="default" onClick={() => (playing ? pause() : playFrom(time >= total - 0.1 ? 0 : time))}>
            {playing ? 'Pause' : 'Play'}
          </Button>
          <Text size="sm" c="dimmed" className="cs-count">
            {clock(time)} / {clock(total)}
          </Text>
        </Group>
      )}
    </>
  );
}
