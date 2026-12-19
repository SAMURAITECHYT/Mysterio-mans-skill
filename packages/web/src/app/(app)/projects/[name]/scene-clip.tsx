'use client';

import { useState } from 'react';

/**
 * A moment of a scene's drawn clip as its picture on the timeline, over the plain one, which stays until this one is there.
 * Give it the clip's version as `key`: the link to the same clip is a new one each time the files are listed, and following
 * it would load the clip again every few seconds.
 */
export function SceneClip({ url, at }: { url: string; at: number }) {
  const [src] = useState(url);
  const [there, setThere] = useState(false);
  return (
    <video
      src={src}
      muted
      playsInline
      preload="metadata"
      tabIndex={-1}
      aria-hidden
      style={{ visibility: there ? 'visible' : 'hidden' }}
      onLoadedMetadata={(event) => {
        event.currentTarget.currentTime = Math.max(0.01, Math.min(at, event.currentTarget.duration - 0.1));
      }}
      onSeeked={() => setThere(true)}
      onError={() => setThere(false)}
    />
  );
}
