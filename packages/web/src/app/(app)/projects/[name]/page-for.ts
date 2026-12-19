import type { JobKind, Project } from '@contentskills/api-schema';

/** The tabs of a project. The storyboard tab is hidden while the page is the editor from the start. */
export type View = 'storyboard' | 'review' | 'details';

/** What the project page draws: the instant draft of a clip, the storyboard, the video editor or the details. */
export type Page = 'draft' | 'storyboard' | 'editor' | 'details';

/** The jobs that write the storyboard of a project that has none. Any other job leaves it empty. */
const WRITES_STORYBOARD: ReadonlySet<JobKind> = new Set<JobKind>(['graphics', 'template', 'trial', 'example']);

/**
 * The page a project shows under a tab. `running` is the kind of the job that is waiting or running, if there is one.
 *
 * A project with no storyboard has nothing for the editor to play. Its page is the instant draft: where a clip is
 * added, then the clip being cut, then the cut as one plain picture per sentence with the button that asks for
 * graphics. Only while a job is writing the storyboard (the graphics, an example) is it the editor, which says what is
 * on its way and plays it the moment it is there. A job that writes none, such as a transcript, leaves the cut in view.
 */
export function pageFor(view: View, project: Pick<Project, 'storyboard' | 'kind'>, running: JobKind | null): Page {
  if (view === 'details') return 'details';
  const blank = Object.keys(project.storyboard).length === 0;
  if (view === 'review') return blank && !(running && WRITES_STORYBOARD.has(running)) ? 'draft' : 'editor';
  // A talking-head video cut from a clip keeps the draft page as its storyboard: the same scenes, player and notes.
  const template = (project.storyboard as { template?: { id?: unknown } }).template?.id;
  return blank || (project.kind === 'footage' && template === 'talking-head') ? 'draft' : 'storyboard';
}
