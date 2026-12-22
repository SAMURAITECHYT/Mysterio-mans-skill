import { describe, expect, it } from 'vitest';
import { LivePlace } from '../src/app/(app)/projects/[name]/live-place';

describe('where the live picture is, and whether it plays', () => {
  it('keeps a press on play through what the picture says while it loads', () => {
    const place = new LivePlace();
    place.play();
    expect(place.now.playing).toBe(true);
    // The picture opens a little into the video, standing still.
    place.heard({ t: 1.2, playing: false }, false);
    expect(place.now).toEqual({ at: 1.2, playing: true });
    // It starts there: sending it to a moment as well is what used to stop it.
    expect(place.start).toEqual({ play: true });
    // Loaded, it may say once more that it stands still, before it has heard the press.
    place.heard({ t: 1.2, playing: false }, true);
    expect(place.now.playing).toBe(true);
    place.heard({ t: 1.3, playing: true }, true);
    place.heard({ t: 4, playing: false }, true);
    expect(place.now).toEqual({ at: 4, playing: false });
  });

  it('opens where the viewer went while it loaded, the very start included', () => {
    for (const chosen of [0, 6.6]) {
      const place = new LivePlace();
      place.move(chosen);
      place.heard({ t: 1.2, playing: false }, false);
      expect(place.now).toEqual({ at: chosen, playing: false });
      expect(place.start).toEqual({ seek: chosen });
    }
  });

  it('stands still when play was taken back before the picture was there', () => {
    const place = new LivePlace();
    place.play();
    place.pause();
    place.heard({ t: 1.2, playing: false }, false);
    expect(place.now.playing).toBe(false);
    expect(place.start).toEqual({});
  });

  it('comes back to the same moment, still playing, when the picture has to be loaded again', () => {
    const place = new LivePlace();
    place.heard({ t: 1.2, playing: false }, false);
    place.play();
    place.heard({ t: 9, playing: true }, true);
    place.heard({ t: 1.2, playing: false }, false);
    expect(place.start).toEqual({ seek: 9, play: true });
  });
});
