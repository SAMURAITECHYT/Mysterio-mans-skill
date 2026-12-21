import { describe, expect, it } from 'vitest';
import { allNotesRequest, noteRequest } from '../src/app/(app)/projects/[name]/agent-request';

/** A note on one shot of the video, and one on a stretch that is no shot's own. */
const onShot = { id: 'm3', section: 's4', start: 12, end: 15.5, note: 'Make the text bigger', shots: [] };
const onVideo = { ...onShot, section: '' };

/** The job kinds a request asks the agent to start, in the order it names them: each is written as `kind "…"`. */
const kinds = (request: string) => [...request.matchAll(/kind "([a-z]+)"/g)].map((found) => found[1]);
/** Whether it asks for that kind of job, rather than naming it as one not to start. */
const asksFor = (request: string, kind: string) => kinds(request).includes(kind);

describe('the request for one note, before the video is made', () => {
  // The service refuses a "patch" until the video is made ("Make the video first"), and a "make" is the user's own click.
  it('asks for the pictures of a talking-head video, not for a patch that is refused', () => {
    const request = noteRequest('take', onShot, { footage: true, made: false });
    expect(asksFor(request, 'frames')).toBe(true);
    expect(asksFor(request, 'patch')).toBe(false);
    expect(asksFor(request, 'make')).toBe(false);
    expect(request).toContain('contentskills_save_storyboard');
    expect(request).toContain('it is made when I click "Make the video"');
  });

  it('asks for no make either when the note is on no shot', () => {
    const request = noteRequest('take', onVideo, { footage: true, made: false });
    expect(asksFor(request, 'frames')).toBe(true);
    expect(asksFor(request, 'make')).toBe(false);
  });

  it('asks for the stills of a video from a script, which has no frames', () => {
    const request = noteRequest('three-habits', onShot, { footage: false, made: false });
    expect(asksFor(request, 'stills')).toBe(true);
    expect(asksFor(request, 'make')).toBe(false);
  });

  it('still sends the scene again while the video is filled in scene by scene', () => {
    const request = noteRequest('take', onShot, { footage: true, made: false, scene: 4 });
    expect(request).toContain('Send only scene 4 again with contentskills_add_graphics');
    expect(kinds(request)).toEqual(['graphics']);
  });
});

describe('the request for one note, once the video is made', () => {
  it('re-makes only the shot of a talking-head video', () => {
    const request = noteRequest('take', onShot, { footage: true, made: true });
    expect(request).toContain('kind "patch", section "s4", marks ["m3"]');
    expect(asksFor(request, 'frames')).toBe(false);
  });

  it('re-makes the video when the note is on no shot', () => {
    expect(kinds(noteRequest('take', onVideo, { footage: true, made: true }))).toEqual(['make']);
  });
});

describe('the request for every waiting note', () => {
  it('asks for the pictures and no patch before the video is made', () => {
    const request = allNotesRequest('take', ['m1', 'm3'], { footage: true, made: false });
    expect(asksFor(request, 'frames')).toBe(true);
    expect(asksFor(request, 'patch')).toBe(false);
    expect(asksFor(request, 'make')).toBe(false);
    expect(request).toContain('it is made when I click "Make the video"');
    // The quality check is of a finished video: there is none to check.
    expect(request).not.toContain('quality-check');
  });

  it('sends each scene again while the video is filled in scene by scene', () => {
    const request = allNotesRequest('take', ['m1'], { footage: true, made: false, filling: true });
    expect(request).toContain('Send each scene that has a note again');
    expect(kinds(request)).toEqual(['graphics']);
  });

  it('re-makes the shots that changed once the video is made', () => {
    const request = allNotesRequest('take', ['m1'], { footage: true, made: true });
    expect(asksFor(request, 'patch')).toBe(true);
    expect(asksFor(request, 'frames')).toBe(false);
  });

  it('starts a make for a made video from a script', () => {
    expect(kinds(allNotesRequest('three-habits', ['m1'], { footage: false, made: true }))).toEqual(['make']);
  });
});
