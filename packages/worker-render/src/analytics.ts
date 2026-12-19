import { PostHog } from 'posthog-node';
import type { FirstVideoReport, JobDeps } from './run-job';

/**
 * Counts first videos in the PostHog project of whoever runs this service. Only the hosted worker makes one, and only
 * when POSTHOG_KEY is set: `npm start` never does. It sends ids and how it went, nothing the user wrote or made.
 * Best effort: it never rejects, so a PostHog that is down costs a count and never a video.
 */
export function makeFirstVideoReporter(options: { key: string; host: string; log: JobDeps['log'] }): (report: FirstVideoReport) => Promise<void> {
  const posthog = new PostHog(options.key, { host: options.host, requestTimeout: 3000, fetchRetryCount: 1, fetchRetryDelay: 1000 });
  posthog.on('error', (error) => options.log.error({ err: error }, 'could not count a video in PostHog'));
  return ({ outcome, ownerId, projectId, isDraft }) =>
    posthog.captureImmediate({ distinctId: ownerId, event: `video/${outcome}`, properties: { projectId, isDraft } });
}
