import type { Storyboard, Timeline } from './timeline.js';

export interface Section {
  id: string;
  title: string;
  job: string;
  shots?: string[];
  start: number;
  end: number;
  derived: boolean;
}

export function secs(t: number): string;
export function checkSections(storyboard: Storyboard): string[];
export function sectionsOf(storyboard: Storyboard, options?: { words?: unknown[]; timeline?: Timeline | null }): Section[];
export interface Lane {
  id: string;
  label: string;
  items: { start: number; end: number; label: string; detail?: string; at?: number; point?: boolean; hidden?: boolean; ref?: string }[];
}
export function lanesOf(storyboard: Storyboard, timeline: Timeline): Lane[];
/** The storyboard with one item of its timeline taken out (a lane item's `ref`), or null when there is no such item. */
export function withoutItem(storyboard: Storyboard, timeline: Timeline, ref: string): Storyboard | null;
export function sectionAt(sections: Section[], t: number): Section | undefined;
export function touching(sections: Section[], start: number, end: number): Section[];
/**
 * The section a review mark is on now, or undefined when there is none to name. A derived footage id is a position
 * ("s07"), so a mark on the video goes by its time; an id that is a name is kept while that section is there.
 */
export function sectionOfMark(sections: Section[], mark: { section: string; start: number; end: number; stage?: string }): Section | undefined;
