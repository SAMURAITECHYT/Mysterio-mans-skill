import { ApiSpec, createApiClient } from '@contentskills/api-schema';
import { isAllowedHost, isLocalHost, isLocalOrigin, isLoopbackHost, requestToken, type TokenVerifier } from '@contentskills/shared';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import Fastify, { type FastifyInstance } from 'fastify';
import { createMcpServer } from './mcp';
import type { Tool } from './tools/tool';

export interface McpHttpOptions {
  verifier: TokenVerifier;
  tools: Tool[];
  apiUrl: string;
  /** Public address of this server, for example `https://mcp.example.com`. */
  publicUrl: string;
  /** Address of the web app, for links tools hand to the user. */
  webUrl: string;
  /** Local mode only: the token used for a request that brings none. Never set on a hosted service. */
  localToken?: string;
  /** Public mode: loopback remains tokenless, allowed public hosts require a credential. */
  remoteAccess?: boolean;
  /** The OAuth authorization server clients are sent to: the Supabase auth project. */
  authorizationServer: string;
  fetch?: typeof fetch;
  logLevel?: string;
  isDev?: boolean;
}

const API_KEY_PREFIX = 'csk_';
const METADATA_PATH = '/.well-known/oauth-protected-resource';

/** Browser calls may come from this service's web origin or a local MCP inspector; other origins are hostile. */
const originAllowed = (origin: string | undefined, webUrl: string): boolean => {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.origin === new URL(webUrl).origin || isLoopbackHost(parsed.host);
  } catch {
    return false;
  }
};

/**
 * A stateless Streamable HTTP MCP server: every POST carries the user's access
 * token and gets its own short-lived MCP server, so any instance can answer.
 */
export function buildMcpHttpServer(options: McpHttpOptions): FastifyInstance {
  const app = Fastify({
    logger: {
      level: options.logLevel ?? 'info',
      redact: ['req.headers.authorization'],
      ...(options.isDev ? { transport: { target: 'pino-pretty' } } : {}),
    },
    trustProxy: true,
  });

  if (options.remoteAccess) {
    app.addHook('onRequest', async (request, reply) => {
      if ((!isLoopbackHost(request.headers.host) && !isAllowedHost(request.headers.host)) || !originAllowed(request.headers.origin, options.webUrl)) {
        request.log.warn({ host: request.headers.host, origin: request.headers.origin }, 'refused a request from an untrusted host or origin');
        return reply.status(403).send({
          jsonrpc: '2.0',
          error: { code: -32003, message: 'This ContentSkills address is not allowed.' },
          id: null,
        });
      }
      // Remote mode never falls back to localToken, including when a proxy rewrites Host to loopback.
      if (request.url.split('?')[0] === '/mcp' && !requestToken(request.headers.authorization, request.headers.cookie)) {
        return reply.status(401).header('www-authenticate', `Bearer resource_metadata="${options.publicUrl}${METADATA_PATH}/mcp"`).send({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Sign in to ContentSkills to use this server.' },
          id: null,
        });
      }
    });
  } else if (options.localToken) {
    app.addHook('onRequest', async (request, reply) => {
      if (isLocalHost(request.headers.host) && isLocalOrigin(request.headers.origin)) return;
      request.log.warn({ host: request.headers.host, origin: request.headers.origin }, 'refused a request that is not from this computer');
      return reply.status(403).send({
        jsonrpc: '2.0',
        error: { code: -32003, message: `This ContentSkills runs on one computer and only answers at ${options.publicUrl}/mcp, from that computer.` },
        id: null,
      });
    });
  }

  // Tells MCP clients where to send the user to sign in (RFC 9728).
  const metadata = {
    resource: `${options.publicUrl}/mcp`,
    authorization_servers: [options.authorizationServer],
    bearer_methods_supported: ['header'],
    resource_name: 'ContentSkills',
  };
  app.get(METADATA_PATH, async () => metadata);
  app.get(`${METADATA_PATH}/mcp`, async () => metadata);

  app.get('/health', async () => ({ status: 'ok' }));

  app.post('/mcp', async (request, reply) => {
    // Running on the user's own machine there are no accounts: an agent that sends no token is their agent.
    const token = requestToken(request.headers.authorization, request.headers.cookie) ?? (!options.remoteAccess && isLoopbackHost(request.headers.host) ? options.localToken ?? null : null);
    const api = createApiClient(ApiSpec, { baseUrl: options.apiUrl, getToken: () => token, fetch: options.fetch });

    // Two ways in: an OAuth access token from the auth project, verified here; or
    // one of the user's API keys, which only the API can vouch for.
    let userId: string | null = null;
    if (token?.startsWith(API_KEY_PREFIX)) {
      const me = await api.me.get();
      if (me.ok) userId = me.data.id;
      else if (me.status !== 401) {
        request.log.error({ status: me.status, code: me.error.code }, 'could not check API key');
        return reply.status(503).send({ jsonrpc: '2.0', error: { code: -32002, message: 'ContentSkills is unavailable. Try again shortly.' }, id: null });
      }
    } else if (token) {
      const verified = await options.verifier.verify(token);
      if (verified.t === 'ok') userId = verified.identity.userId;
    }

    if (!token || !userId) {
      const error = token ? ', error="invalid_token"' : '';
      return reply
        .status(401)
        .header(
          'www-authenticate',
          `Bearer resource_metadata="${options.publicUrl}${METADATA_PATH}/mcp"${error}`,
        )
        .send({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Sign in to ContentSkills to use this server.' },
          id: null,
        });
    }

    const log = request.log.child({ userId });
    const server = createMcpServer(options.tools, { api, webUrl: options.webUrl.replace(/\/+$/, '') }, (error, tool) =>
      log.error({ err: error, tool }, 'tool failed'),
    );
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    reply.hijack();
    reply.raw.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(request.raw, reply.raw, request.body);
    return reply;
  });

  // Stateless: there is no stream to open and no session to end.
  const notAllowed = { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null };
  app.get('/mcp', async (_request, reply) => reply.status(405).header('allow', 'POST').send(notAllowed));
  app.delete('/mcp', async (_request, reply) => reply.status(405).header('allow', 'POST').send(notAllowed));

  return app;
}
