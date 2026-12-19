import type { Project } from '@contentskills/api-schema';

export type TimelineItem = Project['lanes'][number]['items'][number];
type Storyboard = Project['storyboard'];

/**
 * The item as it is in this revision of the project. An item is named by its place in a list, which another scene coming in
 * moves; what it is and when it is on screen stay the same.
 */
export function sameItem(project: Project, laneId: string, item: TimelineItem, revision: number): TimelineItem | undefined {
  const items = project.lanes.find((lane) => lane.id === laneId)?.items ?? [];
  const alike = (other: TimelineItem) => other.start === item.start && other.end === item.end && other.label === item.label;
  return items.find((other) => other.ref === item.ref && (revision === project.revision || alike(other))) ?? (revision === project.revision ? undefined : items.find(alike));
}

export const asText = (value: unknown) => JSON.stringify(value);

/**
 * `current` with one change taken back: what the change took out of a list is in again, after what came before it, and what it
 * put in is out. Null when the video was cut in between, because then the times no longer mean the same.
 */
export function takeBack(current: Storyboard, before: Storyboard, after: Storyboard): Storyboard | null {
  if (asText(current.sections) !== asText(after.sections)) return null;
  const next: Storyboard = { ...current };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const [was, is] = [before[key], after[key]];
    if (asText(was) === asText(is)) continue;
    if (!Array.isArray(was ?? []) || !Array.isArray(is ?? [])) {
      if (was === undefined) delete next[key];
      else next[key] = was;
      continue;
    }
    const [old, left] = [(was ?? []) as unknown[], new Set(((is ?? []) as unknown[]).map(asText))];
    const known = new Set(old.map(asText));
    const list = ((current[key] ?? []) as unknown[]).filter((entry) => known.has(asText(entry)) || !left.has(asText(entry)));
    old.forEach((entry, index) => {
      if (left.has(asText(entry)) || list.some((other) => asText(other) === asText(entry))) return;
      const previous = index > 0 ? list.findIndex((other) => asText(other) === asText(old[index - 1])) : -1;
      list.splice(previous + 1, 0, entry);
    });
    next[key] = list;
  }
  return next;
}
