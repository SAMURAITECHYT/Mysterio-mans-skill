import { ApiSpec, createApiClient } from '@contentskills/api-schema';
import { bearerToken, createWrongTokenLimit, isAllowedHost, isLocalHost, isLocalOrigin, isLoopbackHost, type TokenVerifier, type WrongTokenLimitOptions } from '@contentskills/shared';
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
  /** Opens a page in this computer's browser, for tools that show their work. Only for a person sitting at this computer. */
  show?: (link: string) => void;
  /** Set on the local stack when a public host is enabled: every request to /mcp then needs a token, one that names this computer too. */
  remoteAccess?: boolean;
  /** With `remoteAccess`: how many wrong tokens one address may send (300 a minute) before it is told to wait. */
  wrongTokenLimit?: WrongTokenLimitOptions;
  /**
   * The OAuth authorization server clients are sent to: the Supabase auth project. Absent on a person's own computer,
   * which has no sign-in service: a client is then told nothing of one, and is not sent looking for it.
   */
  authorizationServer?: string;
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

/** Sent with a 401. Without a sign-in service the client is only told that a token is needed, not where to get one. */
const challenge = (options: McpHttpOptions, invalid: boolean): string =>
  `${options.authorizationServer ? `Bearer resource_metadata="${options.publicUrl}${METADATA_PATH}/mcp"` : 'Bearer realm="ContentSkills"'}${invalid ? ', error="invalid_token"' : ''}`;

/** What a caller without a right token is told to do. */
function signInMessage(options: McpHttpOptions): string {
  if (options.authorizationServer) return 'Sign in to ContentSkills to use this server.';
  if (options.remoteAccess) return 'This ContentSkills needs a token. Make an API key on its settings page and send it as "Authorization: Bearer <key>".';
  return 'That token is not one of this ContentSkills. On this computer it needs none: connect without an Authorization header.';
}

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
      if (request.url.split('?')[0] === '/mcp' && !bearerToken(request.headers.authorization)) {
        return reply.status(401).header('www-authenticate', challenge(options, false)).send({
          jsonrpc: '2.0',
          error: { code: -32001, message: signInMessage(options) },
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

  // Tells MCP clients where to send the user to sign in (RFC 9728). Only where there is such a place: on a person's
  // own computer these pages do not exist, so a client does not take the API for a sign-in service.
  if (options.authorizationServer) {
    const metadata = {
      resource: `${options.publicUrl}/mcp`,
      authorization_servers: [options.authorizationServer],
      bearer_methods_supported: ['header'],
      resource_name: 'ContentSkills',
    };
    app.get(METADATA_PATH, async () => metadata);
    app.get(`${METADATA_PATH}/mcp`, async () => metadata);
  }

  app.get('/health', async () => ({ status: 'ok' }));

  // An address open to a network is not asked "is it this token?" without end. The hosted service is left as it was.
  const wrongTokens = options.remoteAccess ? createWrongTokenLimit(options.wrongTokenLimit) : null;

  app.post('/mcp', async (request, reply) => {
    // The address the connection came from, never a forwarded one, which a caller writes itself.
    const caller = request.socket.remoteAddress ?? 'unknown';
    const tooManyWrongTokens = () =>
      reply.status(429).send({ jsonrpc: '2.0', error: { code: -32004, message: 'Too many wrong tokens were sent from this address. Wait a minute, then try again.' }, id: null });
    // Running on the user's own machine there are no accounts: an agent that sends no token is their agent.
    const token = bearerToken(request.headers.authorization) ?? (!options.remoteAccess && isLoopbackHost(request.headers.host) ? options.localToken ?? null : null);
    const api = createApiClient(ApiSpec, { baseUrl: options.apiUrl, getToken: () => token, fetch: options.fetch });

    // Two ways in: an OAuth access token from the auth project, verified here; or
    // one of the user's API keys, which only the API can vouch for.
    let userId: string | null = null;
    const overLimit = wrongTokens !== null && token !== null && wrongTokens.reached(caller);
    if (token?.startsWith(API_KEY_PREFIX)) {
      // Over the limit no more keys are looked up for this address, a right one included, until its minute is over.
      if (overLimit) return tooManyWrongTokens();
      const me = await api.me.get();
      if (me.ok) userId = me.data.id;
      // The API has stopped looking keys up for the agent server, which every key comes to it through.
      else if (me.status === 429 && me.error.code === 'too_many_wrong_tokens') return tooManyWrongTokens();
      else if (me.status !== 401) {
        request.log.error({ status: me.status, code: me.error.code }, 'could not check API key');
        return reply.status(503).send({ jsonrpc: '2.0', error: { code: -32002, message: 'ContentSkills is unavailable. Try again shortly.' }, id: null });
      }
    } else if (token) {
      const verified = await options.verifier.verify(token);
      // This install's own tokens are let in even over the limit: behind a proxy every caller has the proxy's
      // address, and a stranger's wrong guesses must not lock the owner's agent out.
      if (verified.t === 'ok') userId = verified.identity.userId;
      else if (overLimit) return tooManyWrongTokens();
    }

    if (!token || !userId) {
      if (token) wrongTokens?.count(caller);
      return reply
        .status(401)
        .header('www-authenticate', challenge(options, Boolean(token)))
        .send({
          jsonrpc: '2.0',
          error: { code: -32001, message: signInMessage(options) },
          id: null,
        });
    }

    const log = request.log.child({ userId });
    const server = createMcpServer(options.tools, { api, webUrl: options.webUrl.replace(/\/+$/, ''), show: options.show }, (error, tool) =>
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
