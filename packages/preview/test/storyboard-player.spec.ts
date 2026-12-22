import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

/**
 * The storyboard page's live picture, its own script run as it is in the page, over the pipeline's real timeline.
 * Only the browser is stood in for: a clock the test turns, files made of plain tones, and audio nodes that keep the
 * level they were set to. What is asked is what a person would hear: which sounds play, when, and how loud next to
 * the voice. The levels expected are the ones pipeline/sounds.py gives the made video.
 */
const ROOT = join(import.meta.dirname, '../../..');
const PAGE = readFileSync(join(import.meta.dirname, '../static/storyboard-player.html'), 'utf8');
const AUDIO = (JSON.parse(readFileSync(join(ROOT, 'settings/defaults.json'), 'utf8')) as { audio: object }).audio;
const timeline = (await import(/* @vite-ignore */ pathToFileURL(join(ROOT, 'pipeline/timeline.js')).href)) as object;
const scenes = (await import(/* @vite-ignore */ pathToFileURL(join(ROOT, 'pipeline/scenes.js')).href)) as { sceneKey: (storyboard: object, section: object) => string };

/** A file's sound: a 1 kHz tone (which the loudness meter hears as loud as it is) at a level that may change over time. */
interface Tone {
  seconds: number;
  level: (t: number) => number;
  /** In stereo, with the sound on the right side only. */
  right?: boolean;
}
const tone = (seconds: number, level: number | ((t: number) => number)): Tone => ({ seconds, level: typeof level === 'number' ? () => level : level });
const sampled = ({ seconds, level, right }: Tone, sampleRate = 8000) => {
  const data = new Float32Array(Math.round(seconds * sampleRate));
  for (let i = 0; i < data.length; i++) data[i] = level(i / sampleRate) * Math.SQRT2 * Math.sin((2 * Math.PI * 1000 * i) / sampleRate + 0.5);
  return { sampleRate, duration: seconds, numberOfChannels: right ? 2 : 1, getChannelData: (side: number) => (right && side === 0 ? new Float32Array(data.length) : data) };
};

class Gain {
  to: unknown = null;
  gain = { value: 1, setTargetAtTime: (value: number) => void (this.gain.value = value) };
  connect(node: unknown) {
    this.to = node;
    return node;
  }
}

/** `late`: the picture is still loading when the page opens, and is there once the test says so (`arrive`). */
async function open(storyboard: object, files: Record<string, Tone | object>, { late = false } = {}) {
  const clock = { ms: 0 };
  const settle = async () => {
    for (let i = 0; i < 30; i++) await new Promise((next) => setImmediate(next));
  };
  const toneOf = new WeakMap<ArrayBuffer, Tone>();
  const effects: { at: number; level: number }[] = [];
  let frames: ((now: number) => void)[] = [];
  let time = 0;
  let hear: (event: { source: unknown; data: object }) => void = () => undefined;

  class Sound {
    src = '';
    volume = 1;
    paused = true;
    seeking = false;
    error = null;
    out: Gain | null = null;
    duration = Number.NaN;
    private from = 0;
    private since = 0;
    get currentTime() {
      return this.paused ? this.from : this.from + (clock.ms - this.since) / 1000;
    }
    set currentTime(value: number) {
      this.from = value;
      this.since = clock.ms;
    }
    async play() {
      this.since = clock.ms;
      this.duration = (files[this.src] as Tone | undefined)?.seconds ?? Number.NaN;
      this.paused = false;
    }
    pause() {
      this.from = this.currentTime;
      this.paused = true;
    }
  }
  const sounds: Sound[] = [];
  class Context {
    destination = {};
    currentTime = 0;
    resume() {}
    createDynamicsCompressor() {
      const setting = () => ({ value: 0 });
      return { threshold: setting(), knee: setting(), ratio: setting(), attack: setting(), release: setting(), connect() {} };
    }
    createGain() {
      return new Gain();
    }
    createMediaElementSource(element: Sound) {
      return { connect: (node: Gain) => (element.out = node) };
    }
    async decodeAudioData(bytes: ArrayBuffer) {
      const found = toneOf.get(bytes);
      if (!found) throw new Error('Unable to decode audio data');
      return Object.assign(sampled(found), { tone: found });
    }
    createBufferSource() {
      const source = { buffer: null as { tone: Tone } | null, out: null as Gain | null, connect: (node: Gain) => (source.out = node), start: () => void effects.push({ at: time, level: source.out!.gain.value * source.buffer!.tone.level(0) }) };
      return source;
    }
  }
  /** Draws a bed through the page's two filters, as the browser would, so the page's own loudness sums are what is tested. */
  class Offline {
    destination = {};
    private filters: [number[], number[]][] = [];
    private source = { buffer: null as { tone: Tone } | null, from: 0 };
    constructor(
      _channels: number,
      private length: number,
      private rate: number,
    ) {}
    createBufferSource() {
      return Object.assign(this.source, { connect: (node: unknown) => node, start: (_when: number, from: number) => void (this.source.from = from) });
    }
    createIIRFilter(b: number[], a: number[]) {
      this.filters.push([b, a]);
      return { connect: (node: unknown) => node };
    }
    async startRendering() {
      const { seconds, level } = this.source.buffer!.tone;
      const { from } = this.source;
      const data = sampled(tone(this.length / this.rate, (t) => (from + t < seconds ? level(from + t) : 0)), this.rate).getChannelData(0);
      for (const [b, a] of this.filters) {
        let [x1, x2, y1, y2] = [0, 0, 0, 0];
        for (let i = 0; i < data.length; i++) {
          const x = data[i]!;
          const y = b[0]! * x + b[1]! * x1 + b[2]! * x2 - a[1]! * y1 - a[2]! * y2;
          [x2, x1, y2, y1] = [x1, x, y1, y];
          data[i] = y;
        }
      }
      return { sampleRate: this.rate, getChannelData: () => data };
    }
  }

  /** A drawn scene's clip: it loads at once, and lands on the moment it is sent to. */
  class Clip extends Sound {
    muted = false;
    playbackRate = 1;
    readyState = 2;
    style = { visibility: 'hidden' };
    gone = false;
    addEventListener() {}
    removeAttribute() {}
    load() {}
    remove() {
      this.gone = true;
    }
  }
  const clips: Clip[] = [];
  const draft = { rate: (value: number) => void (draft.speed = value), mute: (on: boolean) => void (draft.muted = on), speed: 1, muted: false, playing: false, seek: (t: number) => void (time = t), play: () => void (draft.playing = true), pause: () => void (draft.playing = false) };
  const picture: { __ready?: boolean; draft?: typeof draft } = {};
  const elements: Record<string, object> = {
    player: { style: {}, contentWindow: late ? picture : { __ready: true, draft }, addEventListener: (_: string, loaded: () => void) => setImmediate(loaded) },
    screen: { getBoundingClientRect: () => ({ width: 540 }) },
    safe: {},
    note: {},
    drawn: { append: (clip: Clip) => void clips.push(clip) },
  };
  const said: { ready?: boolean; failed?: string; duration?: number; t?: number; playing?: boolean; scenes?: { missing: string[]; begins: Record<string, number> } }[] = [];
  const parent = { postMessage: (message: object) => void said.push(message) };
  const answers: Record<string, unknown> = { '/projects/video/storyboard.json': storyboard, ...files };
  const browser: Record<string, unknown> = {
    window: { AudioContext: Context },
    AudioContext: Context,
    OfflineAudioContext: Offline,
    Audio: function () {
      const sound = new Sound();
      sounds.push(sound);
      return sound;
    },
    document: { getElementById: (id: string) => elements[id], createElement: () => new Clip() },
    location: { search: '?project=video' },
    parent,
    performance: { now: () => clock.ms },
    ResizeObserver: class {
      observe() {}
    },
    addEventListener: (_: string, listener: typeof hear) => (hear = listener),
    requestAnimationFrame: (frame: (now: number) => void) => frames.push(frame),
    fetch: async (url: string) => {
      const found = answers[url] ?? (/^\/library\/_shared\/sfx\//.test(url) ? tone(0.5, 0.4) : undefined);
      const bytes = new ArrayBuffer(8);
      if (found && 'seconds' in (found as object)) toneOf.set(bytes, found as Tone);
      return { ok: Boolean(found), status: found ? 200 : 404, headers: new Headers(), json: async () => found, arrayBuffer: async () => bytes };
    },
    bring: (path: string) => (path === '/pipeline/timeline.js' ? timeline : path === '/pipeline/scenes.js' ? scenes : { settings: { audio: AUDIO } }),
  };
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(PAGE)![1]!.replace(/^import (\{[^}]+\}) from ('[^']+');$/gm, 'const $1 = bring($2);');
  const AsyncFunction = (async () => undefined).constructor as new (...args: string[]) => (...args: unknown[]) => Promise<void>;
  await new AsyncFunction(...Object.keys(browser), script)(...Object.values(browser));
  await settle();
  expect(said.find((message) => message.failed)).toBeUndefined();

  const find = (name: string) => sounds.find((sound) => sound.src.includes(name));
  const bed = () => find('/music/');
  return {
    ready: said.find((message) => message.ready),
    /** The picture has loaded. */
    arrive: async () => {
      Object.assign(picture, { __ready: true, draft });
      await vi.waitFor(() => expect(said.some((message) => message.ready)).toBe(true), { timeout: 5000 });
      await settle();
    },
    /** What it has said of where it is, in order: the moment, and whether it plays. */
    told: () => said.filter((message) => typeof message.t === 'number').map(({ t, playing }) => ({ t: t!, playing: Boolean(playing) })),
    /** The address of the live picture itself: the draft player, in a frame. */
    picture: () => new URL((elements.player as { src: string }).src, 'http://preview').searchParams,
    /** What it last said of the scenes: whose effects are not seen yet, and where the clips in use begin. */
    scenes: () => said.findLast((message) => message.scenes)?.scenes,
    effects,
    bed,
    voice: () => find('/voice/'),
    /** The drawn clip on screen, over the live picture, or null. */
    clip: () => clips.find((clip) => !clip.gone && clip.style.visibility === 'visible') ?? null,
    draft,
    time: () => time,
    tell: async (message: object) => {
      hear({ source: parent, data: message });
      await settle();
    },
    /** Lets the video run to a moment, thirty pictures a second, as the browser's own clock would. */
    runTo: async (t: number) => {
      while (time < t - 1e-6 && frames.length > 0) {
        clock.ms += 1000 / 30;
        const due = frames;
        frames = [];
        for (const frame of due) frame(clock.ms);
        await new Promise((next) => setImmediate(next));      // an effect starts once its file is at hand, not in the frame itself
      }
      await settle();
    },
    /** Turns the browser's clock by so many pictures, thirty a second. */
    tick: async (pictures: number) => {
      for (let i = 0; i < pictures; i++) {
        clock.ms += 1000 / 30;
        const due = frames;
        frames = [];
        for (const frame of due) frame(clock.ms);
      }
      await settle();
    },
    /** How loud the bed is now: 0 while it is not playing. */
    music: () => (bed() && !bed()!.paused ? bed()!.out!.gain.value * (files[bed()!.src] as Tone).level(0) : 0),
  };
}

const dB = (a: number, b: number) => 20 * Math.log10(a / b);
const BED = '/library/_shared/music/techno.mp3';
const CLIP = '/projects/video/footage.mp4';
/** A quiet recording: someone speaks for four seconds, is silent for four, and speaks again. */
const SPOKEN = 0.02;
const take = tone(12, (t) => (t < 4 || t >= 8 ? SPOKEN : 0));
const footage = (extra: object = {}) => ({
  footage: { file: 'footage.mp4', duration: 12 },
  overlays: [
    { piece: 'text/sticker', start: 0, end: 2, sound: 'impact' },
    { piece: 'text/sticker', start: 6, end: 7, sound: 'ding' },
  ],
  music: { name: 'techno' },
  ...extra,
});

describe('the sound of a talking video on the storyboard page', () => {
  it('plays its music and its overlays’ sounds with the clip, and keeps them in step through play, pause and scrub', async () => {
    const page = await open(footage({ music: { name: 'techno', start: 2 } }), { [CLIP]: take, [BED]: tone(60, 0.2) });
    expect(page.ready?.duration).toBe(12);
    await page.tell({ seek: 0 });
    expect(page.bed()?.paused).toBe(true);

    await page.tell({ play: true });
    await page.runTo(7);
    expect(page.draft.playing).toBe(true);
    // The first overlay's sound is on the very first frame of the video.
    expect(page.effects.map((effect) => Math.round(effect.at))).toEqual([0, 6]);
    expect(page.bed()!.currentTime - page.time()).toBeCloseTo(2, 1);
    expect(page.music()).toBeGreaterThan(0);

    await page.tell({ pause: true });
    expect(page.bed()!.paused).toBe(true);
    expect(page.draft.playing).toBe(false);

    await page.tell({ seek: 5 });
    expect(page.bed()!.paused).toBe(true);
    await page.tell({ play: true });
    await page.runTo(6.5);
    expect(page.bed()!.currentTime - page.time()).toBeCloseTo(2, 1);
    expect(page.effects).toHaveLength(3);

    await page.runTo(12);
    expect(page.bed()!.paused).toBe(true);
  });

  it('sets them against how loud the clip speaks, and dips them under the words', async () => {
    const page = await open(footage(), { [CLIP]: take, [BED]: tone(60, 0.2) });
    await page.tell({ seek: 0 });
    await page.tell({ play: true });
    await page.runTo(3);
    // -15 LU against the voice, whose loudness is 4 dB over its speaking level; 6 dB less under the words.
    expect(dB(page.music(), SPOKEN)).toBeCloseTo(-17, 0);
    await page.runTo(6.5);
    expect(dB(page.music(), SPOKEN)).toBeCloseTo(-11, 0);
    // An effect is 8 dB under the speaking level, and 4 dB less under the words.
    expect(dB(page.effects[0]!.level, SPOKEN)).toBeCloseTo(-12, 0);
    expect(dB(page.effects[1]!.level, SPOKEN)).toBeCloseTo(-8, 0);
  });

  it('hears a voice that is on one side of the recording only', async () => {
    const page = await open(footage(), { [CLIP]: { ...take, right: true }, [BED]: tone(60, 0.2) });
    await page.tell({ seek: 0 });
    await page.tell({ play: true });
    await page.runTo(3);
    const under = page.music();
    expect(dB(under, SPOKEN)).toBeLessThan(-17);
    await page.runTo(6.5);
    expect(dB(page.music(), under)).toBeCloseTo(6, 1);
  });

  it('follows the edit: the music comes in late, jumps at a cue, stops for a drop and rises for a lift', async () => {
    const music = { name: 'techno', parts: [{ at: 1, from: 10 }, { at: 5, from: 30 }], drops: [[6, 7]], lifts: [{ start: 9, end: 11, db: 5, duck: 0 }] };
    const page = await open(footage({ music }), { [CLIP]: take, [BED]: tone(60, 0.2) });
    await page.tell({ seek: 0 });
    await page.tell({ play: true });
    await page.runTo(0.5);
    expect(page.bed()!.paused).toBe(true);
    await page.runTo(3);
    expect(page.bed()!.currentTime).toBeCloseTo(page.time() - 1 + 10, 1);
    await page.runTo(5.5);
    expect(page.bed()!.currentTime).toBeCloseTo(page.time() - 5 + 30, 1);
    await page.runTo(6.5);
    expect(page.music()).toBe(0);
    await page.runTo(7.5);
    expect(dB(page.music(), SPOKEN)).toBeCloseTo(-11, 0);
    await page.runTo(10);
    expect(dB(page.music(), SPOKEN)).toBeCloseTo(-11 + 5, 0);
  });

  it('still plays them where the browser cannot read the clip’s sound, dipped under its known words', async () => {
    const words = { words: [{ text: 'Hello', start: 1, end: 3 }] };
    const page = await open(footage(), { '/projects/video/words.json': words, [BED]: tone(60, 0.2) });
    await page.tell({ seek: 0 });
    await page.tell({ play: true });
    await page.runTo(2);
    const under = page.music();
    expect(under).toBeGreaterThan(0);
    await page.runTo(5);
    expect(dB(page.music(), under)).toBeCloseTo(6, 1);
  });

  it('lets the music be the soundtrack when nobody speaks in the clip', async () => {
    const page = await open(footage({ music: { name: 'techno', gain: 0 } }), { [CLIP]: tone(12, 0), [BED]: tone(60, 0.2) });
    await page.tell({ seek: 0 });
    await page.tell({ play: true });
    await page.runTo(3);
    // The house level, -14 LUFS, not the -10 LU under a voice that is the most a bed may have when there is one.
    expect(dB(page.music(), 1)).toBeCloseTo(-14, 0);
  });
});

describe('play, pressed while the picture still loads', () => {
  it('waits for the picture, then plays the clip from where it opened, without a stop', async () => {
    const page = await open(footage(), { [CLIP]: take, [BED]: tone(60, 0.2) }, { late: true });
    await page.tell({ play: true });
    // The page is told at once that the press counts; the video does not run on without its clip.
    expect(page.told().at(-1)).toMatchObject({ playing: true });
    const opened = page.told().at(-1)!.t;
    await page.tick(60);
    expect(page.told().at(-1)!.t).toBe(opened);
    expect(page.bed()!.paused).toBe(true);

    await page.arrive();
    expect(page.draft.playing).toBe(true);
    const before = page.told().length;
    await page.runTo(4);
    expect(page.time()).toBeGreaterThanOrEqual(4);
    expect(page.bed()!.paused).toBe(false);
    const since = page.told().slice(before);
    expect(since.length).toBeGreaterThan(5);
    expect(since.every((one, i) => one.playing && one.t >= (since[i - 1]?.t ?? opened))).toBe(true);
  });

  it('starts from a moment chosen in the meantime', async () => {
    const page = await open(footage(), { [CLIP]: take, [BED]: tone(60, 0.2) }, { late: true });
    await page.tell({ seek: 5, play: true });
    await page.arrive();
    await page.runTo(6);
    expect(page.draft.playing).toBe(true);
    expect(page.told().filter((one) => one.playing).every((one) => one.t >= 5)).toBe(true);
  });

  it.each([{ pause: true }, { seek: 3 }])('is taken back by %o', async (message) => {
    const page = await open(footage(), { [CLIP]: take, [BED]: tone(60, 0.2) }, { late: true });
    await page.tell({ play: true });
    await page.tell(message);
    expect(page.told().at(-1)!.playing).toBe(false);
    await page.arrive();
    await page.tick(30);
    expect(page.draft.playing).toBe(false);
    expect(page.told().at(-1)!.playing).toBe(false);
  });
});

describe('the sound of a video made of scenes on the storyboard page', () => {
  it('plays the voice, the sounds and the music, the music dipped under the words', async () => {
    const storyboard = {
      shots: [{ id: 'one', narration: 'Hello there', duration: 6, sounds: [{ name: 'ding', at: 5 }], candidates: [{ status: 'usable', visual: { piece: 'text/title' } }] }],
      music: { name: 'techno' },
    };
    const voice = { provider: 'recorded', shots: { one: { text: 'Hello there', file: 'one.wav', duration: 3, words: [{ text: 'Hello', start: 0, end: 1 }, { text: 'there', start: 1, end: 3 }] } } };
    const page = await open(storyboard, { '/projects/video/voice/voice.json': voice, '/projects/video/voice/one.wav': tone(3, 0.05), [BED]: tone(60, 0.2) });
    await page.tell({ seek: 0 });
    await page.tell({ play: true });
    await page.runTo(2);
    expect(page.voice()!.paused).toBe(false);
    // The voice is brought to the house speaking level.
    const speaking = page.voice()!.out!.gain.value * 0.05;
    expect(dB(speaking, 1)).toBeCloseTo(-18, 0);
    expect(dB(page.music(), speaking)).toBeCloseTo(-21, 0);
    await page.runTo(5.5);
    expect(page.voice()!.paused).toBe(true);
    expect(dB(page.music(), speaking)).toBeCloseTo(-15, 0);
    expect(page.effects.at(-1)!.at).toBeCloseTo(5, 1);
    await page.tell({ pause: true });
    expect(page.bed()!.paused).toBe(true);
  });
});

describe('a video made of scenes nobody has marked yet', () => {
  it('plays every scene, as "Make the video" makes them', async () => {
    const scene = (id: string, duration: number, ...candidates: object[]) => ({ id, narration: 'Hello there', duration, candidates });
    const page = await open(
      { shots: [scene('new', 3, { visual: { piece: 'text/title' } }), scene('second', 4, { status: 'rejected', visual: { piece: 'text/title' } }, { visual: { piece: 'text/quote' } }), scene('marked', 2, { status: 'usable', visual: { piece: 'text/title' } })] },
      {},
    );
    expect(page.ready!.duration).toBeCloseTo(9, 5);
    expect(page.picture().get('cut')).toBe('all');
    await page.tell({ seek: 0 });
    await page.tell({ play: true });
    await page.runTo(5);
    expect(page.time()).toBeGreaterThanOrEqual(5);
  });
});

describe('scenes with effects on the live picture', () => {
  const sections = [
    { id: 'scene-1', start: 0, end: 4 },
    { id: 'scene-2', start: 4, end: 8 },
  ];
  const storyboard = footage({
    music: undefined,
    sections,
    effects: [{ effect: 'cop_lights', at: 5, seconds: 1 }],
    transitions: [{ transition: 'whip', at: 4, seconds: 0.4 }],
  });
  const note = (of: object) => ({ key: scenes.sceneKey(of, { id: 'scene-2', start: 4, end: 8 }), begins: 3.5, from: 3.8, to: 8 });
  const NOTE = '/projects/video/out/sections/scene-2.json';

  it('lays a scene’s drawn clip over the live picture while that scene is on, in step with it and silent', async () => {
    const page = await open(storyboard, { [CLIP]: take, [NOTE]: note(storyboard) });
    await page.tell({ clips: [{ id: 'scene-2', version: 'a' }] });
    await page.tell({ seek: 3 });
    expect(page.clip()).toBeNull();
    await page.tell({ seek: 5 });
    await page.tell({ seek: 5 });
    expect(page.clip()).toMatchObject({ muted: true, currentTime: 1.5 });
    expect(page.clip()!.src).toContain('/projects/video/out/sections/scene-2.mp4?v=a');

    // From the start of the transition into it, which the clip holds too.
    await page.tell({ seek: 3 });
    await page.tell({ play: true });
    await page.runTo(3.9);
    expect(page.clip()).not.toBeNull();
    await page.runTo(6);
    expect(Math.abs(page.clip()!.currentTime - (page.time() - 3.5))).toBeLessThan(0.15);
    await page.runTo(8.1);
    expect(page.clip()).toBeNull();
  });

  it('leaves out a clip that was drawn from an earlier version of the scene, until it is drawn again', async () => {
    const files: Record<string, object> = { [CLIP]: take, [NOTE]: note({ ...storyboard, effects: [] }) };
    const page = await open(storyboard, files);
    await page.tell({ clips: [{ id: 'scene-2', version: 'a' }] });
    await page.tell({ seek: 5 });
    await page.tell({ seek: 5 });
    expect(page.clip()).toBeNull();
  });

  it('says which scenes have effects that are not seen yet, until a clip of the scene as it is now is there', async () => {
    const files: Record<string, object> = { [CLIP]: take };
    const page = await open(storyboard, files);
    await page.tell({ clips: [] });
    const without = page.scenes()!;
    expect(without.missing).toContain('scene-2');
    expect(without.begins).toEqual({});

    // Drawn from an earlier version of the scene: not what the viewer will get, so still missing.
    const old = await open(storyboard, { ...files, [NOTE]: note({ ...storyboard, effects: [] }) });
    await old.tell({ clips: [{ id: 'scene-2', version: 'a' }] });
    expect(old.scenes()!.missing).toContain('scene-2');

    const drawn = await open(storyboard, { ...files, [NOTE]: note(storyboard) });
    await drawn.tell({ clips: [{ id: 'scene-2', version: 'a' }] });
    expect(drawn.scenes()!.missing).not.toContain('scene-2');
    expect(drawn.scenes()!.begins).toEqual({ 'scene-2': 3.5 });
  });

  it('never calls a scene missing that the live picture shows whole', async () => {
    const plain = footage({ music: undefined, sections });
    const page = await open(plain, { [CLIP]: take });
    await page.tell({ clips: [] });
    expect(page.scenes()).toEqual({ missing: [], begins: {} });
  });

  it('plays faster and silently when asked, the clip and its sound alike', async () => {
    const page = await open(storyboard, { [CLIP]: take });
    await page.tell({ rate: 2, muted: true });
    expect(page.draft).toMatchObject({ speed: 2, muted: true });
    await page.tell({ seek: 0 });
    const began = page.time();
    await page.tell({ play: true });
    await page.tick(30);
    expect(page.time() - began).toBeCloseTo(2, 1);
  });
});
