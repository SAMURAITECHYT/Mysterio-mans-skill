import { ApiSpec } from '@contentskills/api-schema';
import type { FastifyInstance } from 'fastify';
import { ClientError, notFound } from '../lib/errors';
import { route } from '../lib/route';
import type { JobService } from '../services/job.service';

export function jobRoutes(app: FastifyInstance, options: { jobs: JobService }) {
  const { jobs } = options;

  route(app, ApiSpec.jobs.start, async ({ user, params, body }) => {
    const result = await jobs.start(user.userId, params.name, body);
    switch (result.t) {
      case 'ok':
        return result.job;
      case 'project_not_found':
        throw notFound('That project');
      case 'not_valid':
        throw new ClientError(422, 'storyboard_not_valid', `Fix the storyboard's ${result.problems.length} problem(s) first: ${result.problems.slice(0, 3).join(' ')}`);
      case 'approval_required':
        throw new ClientError(409, 'approval_required', 'Only the user can have the video made: they click "Make the video" on the project page, which plays what is there now. Send them the link and wait. Scenes, stills and previews need no approval.');
      case 'busy':
        throw new ClientError(409, 'job_in_progress', 'This project already has a job queued or running. Wait for it to finish.');
      case 'missing_input':
        throw new ClientError(422, 'job_input_missing', result.message);
      case 'queue_unavailable':
        throw new ClientError(503, 'queue_unavailable', 'Rendering is unavailable right now. Try again shortly.');
    }
  });

  route(app, ApiSpec.jobs.list, async ({ user, params }) => {
    const list = await jobs.list(user.userId, params.name);
    if (!list) throw notFound('That project');
    return { jobs: list };
  });

  route(app, ApiSpec.jobs.get, async ({ user, params, query }) => {
    const job = await jobs.get(user.userId, params.id, query.wait);
    if (!job) throw notFound('That job');
    return job;
  });
}
