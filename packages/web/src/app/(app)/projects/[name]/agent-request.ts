import type { Mark, Project } from '@contentskills/api-schema';

/**
 * The scene a note is on, by its number, for as long as the video is filled in scene by scene and not made yet. There is
 * nothing to re-make then: a scene is changed by sending it again. Null once it is made, and for every other kind of video.
 */
export const sceneToFill = (project: Pick<Project, 'scenePlan' | 'madeAt'>, section: string | null): number | null =>
  project.madeAt === null ? (project.scenePlan?.scenes.find((scene) => scene.section === section)?.scene ?? null) : null;

const FILL_AGAIN =
  'with contentskills_add_graphics (where you do not have that tool: contentskills_start_job with kind "graphics" and its number in "only" of the spec). ' +
  'What you send replaces what the scene had, so include what should stay; the "talking-head" entry of contentskills_list_templates says what an entry holds. Do not start a make: that is my click.';

/** What a request has to know of the video it is about. */
export interface VideoFacts {
  /** An edit of the user's own clip (a talking-head video), not a video from a script. */
  footage: boolean;
  /** The video has been made at least once: only then is there one to re-make. */
  made: boolean;
}

/**
 * Before the video is made there is nothing to re-make: a "patch" is refused ("Make the video first") and a "make" is the
 * user's own click. What can be redrawn is the storyboard's pictures, and the editor plays the saved storyboard as it is.
 */
const redraw = (footage: boolean) =>
  `redraw the pictures (contentskills_start_job with kind ${footage ? '"frames"' : '"stills", or "frames" for a talking-head video'}). ` +
  'Do not start a "patch" or a "make": there is no made video to change yet, and it is made when I click "Make the video".';

/**
 * What the open-source editor hands an agent for "Fix Now", "Apply now" and
 * "Make a new version" (once segmentPrompt and applyPrompt in dashboard/serve.mjs),
 * in the hosted service's terms. The agent is whichever one the user has
 * connected, so the request is copied for them to paste into its chat: nothing
 * here starts an agent.
 * `scene` is the note's scene while the video is filled in scene by scene and not made yet (`sceneToFill`).
 */
export function noteRequest(project: string, mark: Pick<Mark, 'id' | 'section' | 'start' | 'end' | 'note' | 'shots'>, { footage, made, scene = null }: VideoFacts & { scene?: number | null }): string {
  const where = mark.section ? `section "${mark.section}" (${mark.start.toFixed(2)}–${mark.end.toFixed(2)} s)` : `${mark.start.toFixed(2)}–${mark.end.toFixed(2)} s`;
  return [
    `Apply my video note ${mark.id} on the ContentSkills project "${project}", and only that note.`,
    `It is on ${where}: "${mark.note}".`,
    mark.shots.length ? `Open my screenshots first (contentskills_list_files with prefix "review-shots/"): ${mark.shots.join(', ')}.` : '',
    `Read the project and the note (contentskills_get_project, contentskills_list_notes) to see what is on screen there.`,
    scene !== null
      ? `The video is not made yet. Send only scene ${scene} again ${FILL_AGAIN}`
      : !made
      ? `The video is not made yet. Change only ${mark.section ? "this section's storyboard entries" : 'what the note asks'}, save the storyboard (contentskills_save_storyboard), then ${redraw(footage)}`
      : footage && mark.section
      ? `Change only this section's storyboard entries, save the storyboard, then re-make only this section: contentskills_start_job with kind "patch", section "${mark.section}", marks ["${mark.id}"] and a label of a few words on what changed. Do not start a full make.`
      : `Change only what the note asks, save the storyboard, then re-make the video (contentskills_start_job with kind "make").`,
    `Look at the result and fix it if it is wrong.`,
    `Finish with contentskills_update_note: status "done" and a reply saying what you changed.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * "Send notes to my agent" in the editor: every note that is waiting, named, in one request.
 * `filling`: the video is filled in scene by scene and not made yet, so a scene is changed by sending it again.
 */
export const allNotesRequest = (project: string, ids: string[], { footage, made, filling = false }: VideoFacts & { filling?: boolean }) =>
  [
    `Apply my video notes on the ContentSkills project "${project}": ${ids.join(', ')}, and only those.`,
    `Read them with contentskills_list_notes (each says its section and time, and may have screenshots under "review-shots/"), and the project with contentskills_get_project.`,
    filling ? `Change only what the notes ask.` : `Change only what the notes ask and save the storyboard once.`,
    filling
      ? `The video is not made yet. Send each scene that has a note again, one at a time, ${FILL_AGAIN}`
      : !made
      ? `The video is not made yet, so after saving, ${redraw(footage)}`
      : footage
      ? `Then re-make only the sections that changed, one after another: contentskills_start_job with kind "patch", the section, the ids of its notes in marks and a label of a few words on what changed. Start a full make (kind "make") only when a note is about the whole video or most sections changed.`
      : `Then start a make (contentskills_start_job with kind "make"; the current video is kept as an earlier version).`,
    // The quality check is of a finished video (or of a scene as it will be): before the video is made there are only the pictures.
    filling || made ? `Look at the result, follow the quality-check skill and fix what is wrong.` : `Look at the pictures and fix what is wrong.`,
    `Finish by marking each note done with contentskills_update_note and a reply saying what you changed.`,
  ].join(' ');

/** "Send my notes to my agent" on the storyboard page (storyboard.js): the open notes on scenes, before the video is made. */
export const storyboardNotesRequest = (project: string) =>
  [
    `Apply my storyboard notes on the ContentSkills project "${project}".`,
    `List them with contentskills_list_notes (status "open"); each is on one scene.`,
    `Change only what each note asks, save the storyboard with contentskills_save_storyboard, and redraw the scenes (contentskills_start_job with kind "stills", or "frames" for a talking-head video).`,
    `Mark each note done with contentskills_update_note and a reply saying what you changed, then stop and wait for my approval.`,
  ].join(' ');

/** The draft page's "Ask my agent for graphics": the user is happy with the cut. */
export const graphicsRequest = (project: string) =>
  [
    `The cut of the ContentSkills project "${project}" is right. Add graphics to it.`,
    `Read what is said in each scene (out/draft/draft.json, with contentskills_list_files prefix "out/draft/") and what the "talking-head" template takes (contentskills_list_templates).`,
    `Write its spec: a graphic for most scenes, on the word it belongs to, with real figures only. Start contentskills_start_job with kind "graphics" and that spec.`,
    `Then stop and wait for my approval on the project page.`,
  ].join(' ');

export { canLinkAgent, fixNowLabel, handToAgent, sendingTo } from '@/lib/hand-to-agent';
