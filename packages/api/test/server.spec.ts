import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sign, startHarness, USER_A, type Harness } from './harness';

const USER_ID = USER_A;
let h: Harness;
let app: Harness['app'];
let api: Harness['api'];

beforeAll(async () => {
  h = await startHarness();
  ({ app, api } = h);
});

afterAll(() => h.close());

describe('API', () => {
  it('answers the public health check without a token', async () => {
    h.as(null);
    const result = await api.system.health();
    expect(result).toMatchObject({ ok: true, data: { status: 'ok' } });
  });

  it('never tells a browser it may send its cookies', async () => {
    // The token travels in a header the page sets itself. With credentials allowed, a page could have a browser send
    // this address whatever cookies it holds for it.
    const preflight = await app.inject({ method: 'OPTIONS', url: '/v1/me', headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(preflight.headers['access-control-allow-credentials']).toBeUndefined();
    const read = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'http://localhost:3000' } });
    expect(read.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(read.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('rejects a user route with no token', async () => {
    h.as(null);
    const result = await api.me.get();
    expect(result).toMatchObject({ ok: false, status: 401, error: { code: 'unauthorized' } });
  });

  it('rejects a token signed with another key, and an expired one', async () => {
    h.as(await sign(USER_ID, { secret: 'a-different-secret-of-sufficient-length!' }));
    expect((await api.me.get()).status).toBe(401);
    h.as(await sign(USER_ID, { expires: '-1m' }));
    expect((await api.me.get()).status).toBe(401);
  });

  it('creates the profile on first sight and returns it', async () => {
    h.as(await sign(USER_ID, { email: 'a@example.com' }));
    const result = await api.me.get();
    expect(result).toMatchObject({
      ok: true,
      data: { id: USER_ID, email: 'a@example.com', displayName: null },
    });
  });

  it('updates the display name and validates the body', async () => {
    h.as(await sign(USER_ID, { email: 'a@example.com' }));
    const updated = await api.me.update({ body: { displayName: 'Ada' } });
    expect(updated).toMatchObject({ ok: true, data: { displayName: 'Ada' } });

    const invalid = await api.me.update({ body: { displayName: '' } });
    expect(invalid).toMatchObject({ ok: false, status: 400, error: { code: 'invalid_request' } });
  });

  it('answers unknown routes in the shared error shape', async () => {
    const response = await app.inject({ method: 'GET', url: '/nope' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ code: 'route_not_found' });
  });

  it('publishes every spec route in the OpenAPI document', async () => {
    const document = (await app.inject({ method: 'GET', url: '/openapi.json' })).json();
    expect(Object.keys(document.paths)).toEqual(expect.arrayContaining(['/health', '/v1/me', '/v1/library/themes/{slug}']));
  });

  it('answers whatever name a hosted service is reached by', async () => {
    const response = await app.inject({ method: 'GET', url: '/health', headers: { host: 'api.example.com' } });
    expect(response.statusCode).toBe(200);
  });
});

describe('API remote access', () => {
  let remote: Harness;

  beforeAll(async () => {
    remote = await startHarness({ remoteAccess: true });
  });

  afterAll(() => remote.close());

  it('requires an explicit bearer on configured hosts and rewritten loopback hosts', async () => {
    const noKey = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'api.example.com' } });
    expect(noKey.statusCode).toBe(401);
    const wrongKey = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'api.example.com', authorization: 'Bearer wrong-key' } });
    expect(wrongKey.statusCode).toBe(401);
    const rewritten = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'localhost' } });
    expect(rewritten.statusCode).toBe(401);
    const valid = await sign(USER_ID);
    const authorized = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'api.example.com', authorization: `Bearer ${valid}` } });
    expect(authorized.statusCode).toBe(200);
    const unknown = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'evil.example', authorization: `Bearer ${valid}` } });
    expect(unknown.statusCode).toBe(403);
  });

  it('checks the token before any route, the ones that need no sign-in elsewhere included', async () => {
    const valid = await sign(USER_ID);
    // On the hosted service these two answer anyone. Here a stranger with any made-up token got them too.
    for (const url of ['/health', '/openapi.json', '/v1/no-such-route']) {
      const madeUp = await remote.app.inject({ method: 'GET', url, headers: { host: 'api.example.com', authorization: 'Bearer wrong-key' } });
      expect(madeUp.statusCode, url).toBe(401);
      expect(madeUp.json(), url).toMatchObject({ code: 'unauthorized' });
      expect((await remote.app.inject({ method: 'GET', url, headers: { host: 'api.example.com' } })).statusCode, url).toBe(401);
    }
    expect((await remote.app.inject({ method: 'GET', url: '/health', headers: { host: 'api.example.com', authorization: `Bearer ${valid}` } })).statusCode).toBe(200);
    expect((await remote.app.inject({ method: 'GET', url: '/openapi.json', headers: { host: 'api.example.com', authorization: `Bearer ${valid}` } })).statusCode).toBe(200);
    expect((await remote.app.inject({ method: 'GET', url: '/v1/no-such-route', headers: { host: 'api.example.com', authorization: `Bearer ${valid}` } })).statusCode).toBe(404);
  });

  it('says no in a way the web app can read, so a wrong token is not taken for a server that is down', async () => {
    // A page is shown nothing of an answer that lacks these headers: its request simply fails.
    const fromTheWebApp = { host: 'api.example.com', origin: 'https://web.example' };
    const wrong = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { ...fromTheWebApp, authorization: 'Bearer wrong-key' } });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.headers['access-control-allow-origin']).toBe('https://web.example');
    const none = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: fromTheWebApp });
    expect(none.statusCode).toBe(401);
    expect(none.headers['access-control-allow-origin']).toBe('https://web.example');
  });

  it('takes a token from the Authorization header alone: a cookie is never a credential', async () => {
    const valid = await sign(USER_ID);
    for (const cookie of [`Bearer ${valid}`, `token=${valid}`, `authorization=Bearer ${valid}`, `contentskills_access_token=${valid}`]) {
      const response = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'api.example.com', cookie } });
      expect(response.statusCode, cookie).toBe(401);
    }
  });

  it('reports how /v1/me was authenticated so /access can refuse the agent token', async () => {
    const person = await sign(USER_ID);
    const asPerson = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'api.example.com', authorization: `Bearer ${person}` } });
    expect(asPerson.json()).toMatchObject({ via: 'session' });
    const agent = await sign(USER_ID, { clientId: 'local-agent' });
    const asAgent = await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'api.example.com', authorization: `Bearer ${agent}` } });
    expect(asAgent.json()).toMatchObject({ via: 'oauth' });
  });

  it('accepts valid HMAC-signed storage GET and PUT without a bearer, but rejects forged and expired links', async () => {
    const storage = remote.signedStorage!;
    const getLink = new URL(await storage.createDownloadUrl('asset.txt', 60));
    const get = await remote.app.inject({ method: 'GET', url: `${getLink.pathname}${getLink.search}`, headers: { host: 'api.example.com' } });
    expect(get.statusCode).toBe(200);
    expect(get.body).toBe('signed body');

    const putLink = new URL((await storage.createUploadTarget('asset.txt', 'text/plain')).url);
    const put = await remote.app.inject({ method: 'PUT', url: `${putLink.pathname}${putLink.search}`, headers: { host: 'api.example.com', 'content-type': 'text/plain' }, payload: 'new body' });
    expect(put.statusCode).toBe(204);

    const forged = new URL(getLink);
    forged.searchParams.set('signature', `${forged.searchParams.get('signature')}x`);
    expect((await remote.app.inject({ method: 'GET', url: `${forged.pathname}${forged.search}`, headers: { host: 'api.example.com' } })).statusCode).toBe(403);

    const expired = new URL(await storage.createDownloadUrl('asset.txt', -1));
    expect((await remote.app.inject({ method: 'GET', url: `${expired.pathname}${expired.search}`, headers: { host: 'api.example.com' } })).statusCode).toBe(403);
  });

  it('keeps host and origin gates in force for signed storage links', async () => {
    const link = new URL(await remote.signedStorage!.createDownloadUrl('asset.txt', 60));
    const url = `${link.pathname}${link.search}`;
    expect((await remote.app.inject({ method: 'GET', url, headers: { host: 'evil.example' } })).statusCode).toBe(403);
    expect((await remote.app.inject({ method: 'GET', url, headers: { host: 'api.example.com', origin: 'https://evil.example' } })).statusCode).toBe(403);
  });

  it('rejects foreign origins, while an allowed CORS preflight does not bypass route auth', async () => {
    const hostile = await remote.app.inject({ method: 'OPTIONS', url: '/v1/me', headers: { host: 'api.example.com', origin: 'https://evil.example', 'access-control-request-method': 'GET' } });
    expect(hostile.statusCode).toBe(403);
    const preflight = await remote.app.inject({ method: 'OPTIONS', url: '/v1/me', headers: { host: 'api.example.com', origin: 'https://web.example', 'access-control-request-method': 'GET' } });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('https://web.example');
    expect(preflight.headers['access-control-allow-credentials']).toBeUndefined();
  });
});

describe('API remote access, when wrong tokens keep coming', () => {
  let remote: Harness;
  let clock = 1_000_000;
  const from = (authorization: string) => remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'api.example.com', authorization } });

  beforeAll(async () => {
    remote = await startHarness({ remoteAccess: true, wrongTokenLimit: { max: 3, now: () => clock } });
  });

  afterAll(() => remote.close());

  it('tells an address to wait after too many, lets the install’s own token through, and forgets after a minute', async () => {
    const person = await sign(USER_ID);
    remote.as(person);
    const created = await remote.api.apiKeys.create({ body: { name: 'an agent' } });
    if (!created.ok) throw new Error('could not make an API key');
    const apiKey = `Bearer ${created.data.key}`;
    expect((await from(apiKey)).statusCode).toBe(200);

    // Right tokens are never counted, however many requests they make.
    for (let i = 0; i < 10; i += 1) expect((await from(`Bearer ${person}`)).statusCode).toBe(200);

    expect((await from('Bearer wrong-1')).statusCode).toBe(401);
    expect((await from('Bearer csk_wrong-2')).statusCode).toBe(401);
    expect((await from('Bearer wrong-3')).statusCode).toBe(401);
    const told = await from('Bearer wrong-4');
    expect(told.statusCode).toBe(429);
    expect(told.json()).toMatchObject({ code: 'too_many_wrong_tokens', message: expect.stringContaining('Wait a minute') });
    // No more guesses at API keys are looked up for this address, a right one included.
    expect((await from('Bearer csk_wrong-5')).statusCode).toBe(429);
    expect((await from(apiKey)).statusCode).toBe(429);
    // The owner is not locked out by somebody else's guessing: behind a proxy they share its address.
    expect((await from(`Bearer ${person}`)).statusCode).toBe(200);
    // Asking with no token at all is not a guess.
    expect((await remote.app.inject({ method: 'GET', url: '/v1/me', headers: { host: 'api.example.com' } })).statusCode).toBe(401);

    clock += 60_000;
    expect((await from(apiKey)).statusCode).toBe(200);
    expect((await from('Bearer wrong-6')).statusCode).toBe(401);
  });
});

describe('API on a person’s own computer', () => {
  let local: Harness;

  beforeAll(async () => {
    local = await startHarness({ localOnly: true });
  });

  afterAll(() => local.close());

  it('answers a request that names this computer', async () => {
    // The real client, over HTTP, to 127.0.0.1.
    local.as(null);
    expect(await local.api.system.health()).toMatchObject({ ok: true, data: { status: 'ok' } });
    expect((await local.app.inject({ method: 'GET', url: '/health', headers: { host: 'localhost:4000' } })).statusCode).toBe(200);
  });

  it('refuses one sent through any other name, before anything else looks at it', async () => {
    const token = await sign(USER_ID, { email: 'a@example.com' });
    for (const host of ['evil.example', 'evil.example:4000', 'localhost.evil.example', '127.0.0.1.evil.example:4000']) {
      const health = await local.app.inject({ method: 'GET', url: '/health', headers: { host } });
      expect(health.statusCode, host).toBe(403);
      expect(health.json()).toMatchObject({ code: 'not_local' });
      // A good token does not help: the page that sent it is not this computer's.
      const me = await local.app.inject({ method: 'GET', url: '/v1/me', headers: { host, authorization: `Bearer ${token}` } });
      expect(me.statusCode, host).toBe(403);
    }
    expect(await local.db.selectFrom('users').select('id').execute()).toEqual([]);
  });
});

/**
 * `npm start` adds routes of its own beside the API's once it is built (/local/themes/:slug/export,
 * /local/agent/requests): they answer for this computer, so they must stand behind the same checks as the API's own,
 * with nothing in them to ask for it.
 */
describe('a route npm start adds beside the API’s own', () => {
  const reached: string[] = [];
  const beside = (app: Harness['app']) => {
    app.post('/local/agent/requests', async (request) => {
      reached.push(request.headers.authorization ?? 'no token');
      return { reached: true };
    });
  };
  const post = (app: Harness['app'], headers: Record<string, string>) => app.inject({ method: 'POST', url: '/local/agent/requests', headers, payload: {} });

  it('is reached from other computers only by an allowed name, from an allowed page, with a token of this install', async () => {
    const remote = await startHarness({ remoteAccess: true, beside });
    try {
      const valid = await sign(USER_ID);
      remote.as(valid);
      const created = await remote.api.apiKeys.create({ body: { name: 'an agent' } });
      if (!created.ok) throw new Error('could not make an API key');
      reached.length = 0;

      expect((await post(remote.app, { host: 'api.example.com' })).statusCode).toBe(401);
      expect((await post(remote.app, { host: 'localhost' })).statusCode).toBe(401);
      expect((await post(remote.app, { host: 'api.example.com', authorization: 'Bearer made-up' })).statusCode).toBe(401);
      expect((await post(remote.app, { host: 'api.example.com', authorization: `Bearer ${created.data.key}x` })).statusCode).toBe(401);
      expect((await post(remote.app, { host: 'api.example.com', cookie: `contentskills_access_token=${valid}` })).statusCode).toBe(401);
      expect((await post(remote.app, { host: 'evil.example', authorization: `Bearer ${valid}` })).statusCode).toBe(403);
      expect((await post(remote.app, { host: 'api.example.com', origin: 'https://evil.example', authorization: `Bearer ${valid}` })).statusCode).toBe(403);
      // None of them got as far as the route.
      expect(reached).toEqual([]);

      // A token of this install does, and then the route decides whose it takes (the agent route: the person's alone).
      expect((await post(remote.app, { host: 'api.example.com', origin: 'https://web.example', authorization: `Bearer ${valid}` })).json()).toEqual({ reached: true });
      expect((await post(remote.app, { host: 'api.example.com', authorization: `Bearer ${created.data.key}` })).json()).toEqual({ reached: true });
      expect(reached).toHaveLength(2);
    } finally {
      await remote.close();
    }
  });

  it('is reached on a person’s own computer only by that computer’s name', async () => {
    const local = await startHarness({ localOnly: true, beside });
    try {
      reached.length = 0;
      for (const host of ['evil.example', 'localhost.evil.example', 'api.example.com']) expect((await post(local.app, { host })).statusCode, host).toBe(403);
      expect(reached).toEqual([]);
      expect((await post(local.app, { host: 'localhost:4000' })).json()).toEqual({ reached: true });
    } finally {
      await local.close();
    }
  });
});
