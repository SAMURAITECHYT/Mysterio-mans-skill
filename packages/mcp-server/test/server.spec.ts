import { configureAllowedHosts, createTokenVerifier } from '@contentskills/shared';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { FastifyInstance } from 'fastify';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildMcpHttpServer } from '../src/server';
import { tools } from '../src/tools';
import { defineTool, type Tool } from '../src/tools/tool';
import { Type } from 'typebox';

/** A tool that shows its work, as the one-step edit of a recording does: it says whether anything was opened. */
const showsItsWork = defineTool({
  name: 'test_shows_its_work',
  title: 'Shows its work',
  description: 'Opens a page for the person at this computer.',
  input: Type.Object({}, { additionalProperties: false }),
  readOnly: true,
  run: async (_input, context) => {
    context.show?.(`${context.webUrl}/projects/a-take`);
    return { opened: context.show !== undefined };
  },
}) as unknown as Tool;

const AUTH_URL = 'http://auth.test';
const SECRET = 'test-secret-that-is-at-least-32-bytes-long';
const USER_ID = '7b0b6a7e-5d1c-4a0e-9a53-0d6c3a1f2b10';

const sign = () =>
  new SignJWT({ email: 'a@example.com' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(`${AUTH_URL}/auth/v1`)
    .setAudience('authenticated')
    .setSubject(USER_ID)
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(SECRET));

let app: FastifyInstance;
let url: string;
/** What the fake API saw, to prove the user's token is forwarded. */
const apiCalls: { url: string; authorization: string | null }[] = [];

beforeAll(async () => {
  const fakeApi: typeof fetch = async (input, init) => {
    apiCalls.push({
      url: String(input),
      authorization: new Headers(init?.headers).get('authorization'),
    });
    return Response.json({ id: USER_ID, email: 'a@example.com', displayName: null, createdAt: '2026-01-01T00:00:00.000Z' });
  };
  app = buildMcpHttpServer({
    verifier: createTokenVerifier({ authUrl: AUTH_URL, jwtSecret: SECRET }),
    tools,
    apiUrl: 'http://api.test',
    publicUrl: 'http://mcp.test',
    webUrl: 'http://web.test',
    authorizationServer: `${AUTH_URL}/auth/v1`,
    fetch: fakeApi,
    logLevel: 'silent',
  });
  url = `${await app.listen({ port: 0, host: '127.0.0.1' })}/mcp`;
});

afterAll(() => app.close());

describe('MCP server', () => {
  it('sends unauthenticated clients to the auth project', async () => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain(
      'resource_metadata="http://mcp.test/.well-known/oauth-protected-resource/mcp"',
    );

    const metadata = await (await fetch(url.replace('/mcp', '/.well-known/oauth-protected-resource'))).json();
    expect(metadata).toMatchObject({
      resource: 'http://mcp.test/mcp',
      authorization_servers: ['http://auth.test/auth/v1'],
    });
  });

  it('lets a real MCP client list and call tools as the signed-in user', async () => {
    const token = await sign();
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name)).toContain('contentskills_whoami');

    const result = await client.callTool({ name: 'contentskills_whoami', arguments: {} });
    expect(result.isError).toBeFalsy();
    const [first] = result.content as { type: string; text: string }[];
    expect(JSON.parse(first!.text)).toMatchObject({ id: USER_ID, email: 'a@example.com' });
    expect(apiCalls.at(-1)).toEqual({ url: 'http://api.test/v1/me', authorization: `Bearer ${token}` });

    const invalid = await client.callTool({ name: 'contentskills_whoami', arguments: { extra: 1 } });
    expect(invalid.isError).toBe(true);
    await client.close();
  });

  it('answers whatever name a hosted service is reached by', async () => {
    const response = await app.inject({ method: 'GET', url: '/health', headers: { host: 'mcp.example.com' } });
    expect(response.statusCode).toBe(200);
  });
});

describe('MCP server on a person’s own computer', () => {
  let local: FastifyInstance;
  let localUrl: string;
  let localToken: string;
  const seen: (string | null)[] = [];
  const openedHere: string[] = [];
  const whoami = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'contentskills_whoami', arguments: {} } });
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };

  beforeAll(async () => {
    localToken = await sign();
    local = buildMcpHttpServer({
      verifier: createTokenVerifier({ authUrl: AUTH_URL, jwtSecret: SECRET }),
      tools: [...tools, showsItsWork],
      apiUrl: 'http://api.test',
      publicUrl: 'http://localhost:4100',
      webUrl: 'http://localhost:3000',
      localToken,
      show: (link) => void openedHere.push(link),
      fetch: async (_input, init) => {
        seen.push(new Headers(init?.headers).get('authorization'));
        return Response.json({ id: USER_ID, email: 'a@example.com', displayName: null, createdAt: '2026-01-01T00:00:00.000Z' });
      },
      logLevel: 'silent',
    });
    localUrl = `${await local.listen({ port: 0, host: '127.0.0.1' })}/mcp`;
  });

  afterAll(() => local.close());

  it('needs no key from an agent on this computer, and acts as this install’s agent', async () => {
    const response = await fetch(localUrl, { method: 'POST', headers, body: whoami });
    expect(response.status).toBe(200);
    expect(JSON.stringify(await response.json())).toContain(USER_ID);
    expect(seen.at(-1)).toBe(`Bearer ${localToken}`);

    // A page served from this computer (an MCP inspector, say) may call it too.
    const fromHere = await fetch(localUrl, { method: 'POST', headers: { ...headers, origin: 'http://localhost:6274' }, body: whoami });
    expect(fromHere.status).toBe(200);
  });

  it('lets a tool open its page in this computer’s browser, for the person sitting at it', async () => {
    const response = await fetch(localUrl, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'test_shows_its_work', arguments: {} } }) });
    expect(JSON.stringify(await response.json())).toContain('\\"opened\\": true');
    expect(openedHere).toEqual(['http://localhost:3000/projects/a-take']);
  });

  it('sends nobody looking for a sign-in service, which this computer does not have', async () => {
    const wrong = await fetch(localUrl, { method: 'POST', headers: { ...headers, authorization: 'Bearer not-this-installs-token' }, body: whoami });
    expect(wrong.status).toBe(401);
    // A client that is given resource_metadata goes on to ask the address in it how to sign in.
    expect(wrong.headers.get('www-authenticate')).toBe('Bearer realm="ContentSkills", error="invalid_token"');
    expect(((await wrong.json()) as { error: { message: string } }).error.message).toContain('connect without an Authorization header');
    for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
      expect((await fetch(localUrl.replace('/mcp', path))).status, path).toBe(404);
    }
  });

  it('refuses a request sent through another name, or by a page from elsewhere, and does nothing for it', async () => {
    const before = seen.length;
    for (const host of ['evil.example', 'evil.example:4100', 'localhost.evil.example:4100']) {
      const response = await local.inject({ method: 'POST', url: '/mcp', headers: { ...headers, host }, payload: whoami });
      expect(response.statusCode, host).toBe(403);
      expect(response.json().error.message).toContain('http://localhost:4100/mcp');
    }
    for (const origin of ['https://evil.example', 'null']) {
      const response = await fetch(localUrl, { method: 'POST', headers: { ...headers, origin }, body: whoami });
      expect(response.status, origin).toBe(403);
    }
    // Not even the page that says where to sign in.
    expect((await local.inject({ method: 'GET', url: '/health', headers: { host: 'evil.example' } })).statusCode).toBe(403);
    expect(seen.length).toBe(before);
  });
});

describe('MCP server remote access', () => {
  let remote: FastifyInstance;
  const calls: string[] = [];
  const body = (method: string, params: unknown, id = 1) => JSON.stringify({ jsonrpc: '2.0', id, method, params });
  const requestHeaders = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };

  beforeAll(async () => {
    configureAllowedHosts(['mcp.example.com']);
    remote = buildMcpHttpServer({
      verifier: createTokenVerifier({ authUrl: AUTH_URL, jwtSecret: SECRET }),
      tools: [...tools, showsItsWork],
      apiUrl: 'http://127.0.0.1:4999',
      publicUrl: 'https://mcp.example.com',
      webUrl: 'https://web.example',
      localToken: 'local-fallback-must-not-be-used',
      fetch: async (_input, init) => {
        calls.push(new Headers(init?.headers).get('authorization') ?? '');
        return Response.json({ id: USER_ID, email: 'a@example.com', displayName: null, createdAt: '2026-01-01T00:00:00.000Z' });
      },
      remoteAccess: true,
      logLevel: 'silent',
    });
    await remote.ready();
  });

  afterAll(async () => {
    await remote.close();
    configureAllowedHosts([]);
  });

  it('denies missing and wrong keys before any tool or API call, including theme Python', async () => {
    const python = body('tools/call', { name: 'contentskills_save_theme_python', arguments: { slug: 'acme', kind: 'effects', code: 'raise SystemExit(1)' } });
    const missing = await remote.inject({ method: 'POST', url: '/mcp', headers: { ...requestHeaders, host: 'mcp.example.com' }, payload: python });
    expect(missing.statusCode).toBe(401);
    const wrong = await remote.inject({ method: 'POST', url: '/mcp', headers: { ...requestHeaders, host: 'mcp.example.com', authorization: 'Bearer wrong-key' }, payload: python });
    expect(wrong.statusCode).toBe(401);
    expect(calls).toEqual([]);
    // There is no sign-in service to send a client to, and the API must not be taken for one.
    expect(missing.headers['www-authenticate']).toBe('Bearer realm="ContentSkills"');
    expect(wrong.headers['www-authenticate']).toBe('Bearer realm="ContentSkills", error="invalid_token"');
    expect(missing.json().error.message).toContain('Make an API key on its settings page');
    for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
      expect((await remote.inject({ method: 'GET', url: path, headers: { host: 'mcp.example.com' } })).statusCode, path).toBe(404);
    }
  });

  it('does not trust a rewritten loopback Host, unknown hosts, or foreign origins', async () => {
    const token = await sign();
    const loopback = await remote.inject({ method: 'POST', url: '/mcp', headers: { ...requestHeaders, host: 'localhost' }, payload: body('tools/list', {}) });
    expect(loopback.statusCode).toBe(401);
    const unknown = await remote.inject({ method: 'POST', url: '/mcp', headers: { ...requestHeaders, host: 'evil.example', authorization: `Bearer ${token}` }, payload: body('tools/list', {}) });
    expect(unknown.statusCode).toBe(403);
    const foreign = await remote.inject({ method: 'OPTIONS', url: '/mcp', headers: { host: 'mcp.example.com', origin: 'https://evil.example' } });
    expect(foreign.statusCode).toBe(403);
    const preflight = await remote.inject({ method: 'OPTIONS', url: '/mcp', headers: { host: 'mcp.example.com', origin: 'https://web.example' } });
    expect(preflight.statusCode).toBe(401);
  });

  it('gives a caller from another computer no way to open a window on this one', async () => {
    const token = await sign();
    const response = await remote.inject({ method: 'POST', url: '/mcp', headers: { ...requestHeaders, host: 'mcp.example.com', authorization: `Bearer ${token}` }, payload: body('tools/call', { name: 'test_shows_its_work', arguments: {} }) });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('\\"opened\\": false');
  });

  it('accepts the configured public host with the existing bearer and forwards it to localhost API', async () => {
    const token = await sign();
    const response = await remote.inject({ method: 'POST', url: '/mcp', headers: { ...requestHeaders, host: 'mcp.example.com', origin: 'https://web.example', authorization: `Bearer ${token}` }, payload: body('tools/call', { name: 'contentskills_whoami', arguments: {} }) });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(USER_ID);
    expect(calls.at(-1)).toBe(`Bearer ${token}`);
  });
});

describe('MCP server remote access, when wrong tokens keep coming', () => {
  let remote: FastifyInstance;
  let clock = 1_000_000;
  /** What the API is asked, and what it answers for an API key. */
  const asked: string[] = [];
  let apiAnswer: () => Response = () => Response.json({ id: USER_ID, email: 'a@example.com', displayName: null, createdAt: '2026-01-01T00:00:00.000Z' });
  const list = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
  const from = (authorization: string) =>
    remote.inject({ method: 'POST', url: '/mcp', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', host: 'mcp.example.com', authorization }, payload: list });

  beforeAll(async () => {
    configureAllowedHosts(['mcp.example.com']);
    remote = buildMcpHttpServer({
      verifier: createTokenVerifier({ authUrl: AUTH_URL, jwtSecret: SECRET }),
      tools,
      apiUrl: 'http://127.0.0.1:4999',
      publicUrl: 'https://mcp.example.com',
      webUrl: 'https://web.example',
      localToken: 'local-fallback-must-not-be-used',
      fetch: async (_input, init) => {
        asked.push(new Headers(init?.headers).get('authorization') ?? '');
        return apiAnswer();
      },
      remoteAccess: true,
      wrongTokenLimit: { max: 3, now: () => clock },
      logLevel: 'silent',
    });
    await remote.ready();
  });

  afterAll(async () => {
    await remote.close();
    configureAllowedHosts([]);
  });

  it('tells an address to wait after too many, lets the install’s own token through, and forgets after a minute', async () => {
    const own = `Bearer ${await sign()}`;
    // Right tokens are never counted, however many requests they make.
    for (let i = 0; i < 10; i += 1) expect((await from(own)).statusCode).toBe(200);

    apiAnswer = () => Response.json({ statusCode: 401, code: 'unauthorized', message: 'That API key is not valid. It may have been revoked.', reqId: 'r' }, { status: 401 });
    expect((await from('Bearer wrong-1')).statusCode).toBe(401);
    expect((await from('Bearer csk_wrong-2')).statusCode).toBe(401);
    expect((await from('Bearer wrong-3')).statusCode).toBe(401);
    const told = await from('Bearer wrong-4');
    expect(told.statusCode).toBe(429);
    expect(told.json().error.message).toContain('Wait a minute');

    // No more keys are looked up for this address: the API is not even asked.
    const before = asked.length;
    expect((await from('Bearer csk_wrong-5')).statusCode).toBe(429);
    expect(asked.length).toBe(before);
    // The owner's agent is not locked out by somebody else's guessing.
    expect((await from(own)).statusCode).toBe(200);

    clock += 60_000;
    expect((await from('Bearer wrong-6')).statusCode).toBe(401);
    apiAnswer = () => Response.json({ id: USER_ID, email: 'a@example.com', displayName: null, createdAt: '2026-01-01T00:00:00.000Z' });
    expect((await from('Bearer csk_a-right-key')).statusCode).toBe(200);
  });

  it('passes on the API’s own "wait" for a key, instead of calling the service unavailable', async () => {
    clock += 60_000;
    apiAnswer = () => Response.json({ statusCode: 429, code: 'too_many_wrong_tokens', message: 'Too many wrong tokens were sent from this address. Wait a minute, then try again.', reqId: 'r' }, { status: 429 });
    const told = await from('Bearer csk_a-key');
    expect(told.statusCode).toBe(429);
    expect(told.json().error.message).toContain('Too many wrong tokens');
  });
});
