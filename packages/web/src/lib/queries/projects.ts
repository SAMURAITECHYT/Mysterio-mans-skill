import { queryOptions } from '@tanstack/react-query';
import { api, unwrap } from '../api';

export const projectKeys = {
  all: ['projects'] as const,
  list: ['projects', 'list'] as const,
  one: (name: string) => ['projects', 'one', name] as const,
  revisions: (name: string) => ['projects', 'one', name, 'revisions'] as const,
};

export const projectsQuery = queryOptions({
  queryKey: projectKeys.list,
  queryFn: async () => (await unwrap(api.projects.list())).projects,
  // While the agent is changing a video, keep its status current; otherwise look now and then.
  refetchInterval: (query) => (query.state.data?.some((project) => project.activity.working) ? 4000 : 30_000),
});

export const projectQuery = (name: string) =>
  queryOptions({
    queryKey: projectKeys.one(name),
    queryFn: () => unwrap(api.projects.get({ params: { name } })),
    // An agent edits the storyboard from elsewhere; keep the page current while it is open. While the agent is changing
    // this video (graphics show their storyboard before the job ends), look every half second.
    // Between two scenes of a video that is being filled in, once a second.
    refetchInterval: (query) => {
      const { activity, scenePlan } = query.state.data ?? {};
      const filling = scenePlan?.active && (!scenePlan.planned || scenePlan.scenes.some((scene) => scene.state !== 'ready'));
      return activity?.working ? 500 : filling ? 1000 : 4000;
    },
  });

export const revisionsQuery = (name: string) =>
  queryOptions({
    queryKey: projectKeys.revisions(name),
    queryFn: async () => (await unwrap(api.projects.listRevisions({ params: { name } }))).revisions,
  });
