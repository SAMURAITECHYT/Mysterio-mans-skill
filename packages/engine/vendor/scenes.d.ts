import type { Storyboard } from './timeline.js';

export interface Window {
  start: number;
  end: number;
}

export function captionStep(layout: { at: number; to?: string }, duration: number): { start: number; end: number; hide: true };
/** The stretches these section ids cover, in order, or null when the storyboard has no such section. */
export function windowsOf(storyboard: Storyboard, ids: string[]): ({ id: string } & Window)[] | null;
/** `current` with the named scenes (section ids) as `built` has them, or null when a scene is not in both at the same time. */
export function fillScenes(current: Storyboard, built: Storyboard, ids: string[], options?: { look?: boolean }): Storyboard | null;
export function shownFor(storyboard: Storyboard, window: Window): { from: number; to: number };
/** Whether the live picture of a stretch leaves out something the made video shows (effects, transitions, graphics behind the person). */
export function liveMisses(storyboard: Storyboard, window: Window): boolean;
export function canonical(value: unknown): string;
export function sceneKey(storyboard: Storyboard, window: Window): string;
/** The scenes whose drawn clip is not there or is of an earlier version, those in `first` first. */
export function toDraw(storyboard: Storyboard, first: string[], keyOf: (id: string) => string | undefined): string[];
