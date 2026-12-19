import type { Job } from '@contentskills/api-schema';
import { queryOptions } from '@tanstack/react-query';
import { api, unwrap } from '../api';

export const jobKeys = { list: (name: string) => ['projects', 'one', name, 'jobs'] as const };

export const isActive = (job: Job) => job.status === 'queued' || job.status === 'running';

export const jobsQuery = (name: string) =>
  queryOptions({
    queryKey: jobKeys.list(name),
    queryFn: async () => (await unwrap(api.jobs.list({ params: { name } }))).jobs,
    // Quick while something is running, slow otherwise (an agent may start a job at any time).
    // A draft is done in seconds, so it is asked about more often.
    refetchInterval: (query) => (query.state.data?.some((job) => isActive(job) && job.kind === 'draft') ? 400 : query.state.data?.some(isActive) ? 2000 : 10_000),
  });
