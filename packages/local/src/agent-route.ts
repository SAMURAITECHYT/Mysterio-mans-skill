// The web app's way to the person's agent on this computer: POST /local/agent/requests. Registered only by npm start,
// beside the other /local routes; the hosted API has no such route.
import type { FastifyInstance } from 'fastify';
import type { AgentLink } from './agent';
import { sameToken } from './identity';

export function registerAgentRoute(
  app: FastifyInstance,
  { agent, notReady, userToken }: { agent: AgentLink | null; /** Why the agent CONTENTSKILLS_AGENT names cannot run, and what to do. */ notReady?: string; userToken: string },
): void {
  app.post(
    '/local/agent/requests',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['text'],
          properties: { text: { type: 'string', minLength: 1, maxLength: 20_000 }, project: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,59}$' } },
        },
      },
    },
    async (request, reply) => {
      // Only the person: their agent's token cannot drive another agent.
      const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
      // Compared in a time that says nothing about how much of a guess was right, as every token of this install is.
      if (!token || !sameToken(token, userToken)) return reply.status(401).send({ code: 'not_you', message: 'Only you can send your agent a request from here.' });
      if (!agent) return reply.status(409).send({ code: 'no_agent', message: notReady || 'No agent is set. Start ContentSkills with CONTENTSKILLS_AGENT=claude to send requests straight to Claude Code.' });
      const result = await agent.send(request.body as { text: string; project?: string });
      switch (result.t) {
        case 'sent':
          return reply.status(202).send({ sent: true, agent: agent.label });
        case 'busy':
          return reply.status(429).send({ code: 'agent_busy', message: result.message });
        case 'failed':
          return reply.status(502).send({ code: 'agent_failed', message: result.message });
      }
    },
  );
}
