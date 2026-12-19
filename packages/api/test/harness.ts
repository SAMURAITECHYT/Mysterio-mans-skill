import type { Db } from '@contentskills/db';
import { startTestDatabase } from '@contentskills/db/testing';
import { ApiSpec, createApiClient, type ApiClient } from '@contentskills/api-schema';
import { createMemoryQueue } from '@contentskills/queue';
import { createTokenVerifier, configureAllowedHosts, type WrongTokenLimitOptions } from '@contentskills/shared';
import { createFileStorage, createMemoryStorage, type FileStorage, type MemoryStorage } from '@contentskills/storage';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { SignJWT } from 'jose';
import { makeDeps } from '../src/deps';
import { buildServer } from '../src/server';

export const AUTH_URL = 'http://auth.test';
export const SECRET = 'test-secret-that-is-at-least-32-bytes-long';
export const PREVIEW_SECRET = 'preview-secret-for-tests-only-0123456789';
export const SECRETS_KEY = Buffer.alloc(32, 7).toString('base64');
export const USER_A = '7b0b6a7e-5d1c-4a0e-9a53-0d6c3a1f2b10';
export const USER_B = '1c9d2f4a-8e3b-4c6d-a1f0-5b7e9d2c4a68';

export function sign(
  userId: string,
  options: { secret?: string; expires?: string; email?: string; clientId?: string } = {},
): Promise<string> {
  return new SignJWT({
    email: options.email ?? `${userId.slice(0, 4)}@example.com`,
    // Supabase puts the OAuth client's id in tokens it issues to that client.
    ...(options.clientId ? { client_id: options.clientId } : {}),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(`${AUTH_URL}/auth/v1`)
    .setAudience('authenticated')
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(options.expires ?? '5m')
    .sign(new TextEncoder().encode(options.secret ?? SECRET));
}

export interface Harness {
  app: FastifyInstance;
  db: Db;
  pg: Awaited<ReturnType<typeof startTestDatabase>>['pg'];
  baseUrl: string;
  storage: MemoryStorage;
  queue: ReturnType<typeof createMemoryQueue>;
  /** The real typed client over real HTTP, so spec, server and client are tested together. */
  api: ApiClient<typeof ApiSpec>;
  signedStorage?: FileStorage;
  /** Sets who the next calls are made as: a token, an API key, or null for nobody. */
  as(token: string | null): void;
  close(): Promise<void>;
}

export async function startHarness(
  options: {
    allowCustomCode?: boolean;
    allowThemePython?: boolean;
    localOnly?: boolean;
    remoteAccess?: boolean;
    rateLimitMax?: number | false;
    wrongTokenLimit?: WrongTokenLimitOptions;
    /** Routes added beside the API's own once it is built, as `npm start` adds its /local ones. */
    beside?: (app: FastifyInstance) => void;
  } = {},
): Promise<Harness> {
  let token: string | null = null;
  if (options.remoteAccess) configureAllowedHosts(['api.example.com']);
  const { db, pg } = await startTestDatabase();
  const storage = createMemoryStorage();
  const queue = createMemoryQueue();
  const app = await buildServer(
    makeDeps({
      db,
      storage,
      queue,
      verifier: createTokenVerifier({ authUrl: AUTH_URL, jwtSecret: SECRET }),
      libraryAssetsUrl: 'https://assets.test/library/',
      allowCustomCode: options.allowCustomCode,
      allowThemePython: options.allowThemePython,
      secretsKey: SECRETS_KEY,
      // No network in tests: only this made-up public site counts as public.
      isPublicUrl: async (url) => url.startsWith('https://news.example/'),
    }),
    { webOrigins: options.remoteAccess ? ['https://web.example'] : ['http://localhost:3000'], logLevel: 'silent', preview: { url: 'http://preview.test', secret: PREVIEW_SECRET }, localOnly: options.localOnly, remoteAccess: options.remoteAccess, rateLimitMax: options.rateLimitMax, wrongTokenLimit: options.wrongTokenLimit },
  );
  let signedStorage: FileStorage | undefined;
  let signedStorageDir: string | undefined;
  if (options.remoteAccess) {
    signedStorageDir = await mkdtemp(join(tmpdir(), 'contentskills-signed-storage-'));
    signedStorage = createFileStorage({ dir: signedStorageDir, baseUrl: 'https://api.example.com/local-storage', secret: 'signed-storage-test-secret' });
    await signedStorage.putText('asset.txt', 'signed body', 'text/plain');
    app.get('/local-storage/*', { config: { signedStorage: true } }, async (request, reply) => {
      const key = (request.params as { '*': string })['*'];
      const query = request.query as { expires?: string; signature?: string };
      if (!signedStorage!.allows('GET', key, query.expires, query.signature)) return reply.status(403).send({ message: 'invalid signature' });
      return signedStorage!.readText(key);
    });
    app.put('/local-storage/*', { config: { signedStorage: true } }, async (request, reply) => {
      const key = (request.params as { '*': string })['*'];
      const query = request.query as { expires?: string; signature?: string };
      if (!signedStorage!.allows('PUT', key, query.expires, query.signature)) return reply.status(403).send({ message: 'invalid signature' });
      return reply.status(204).send();
    });
  }
  options.beside?.(app);
  const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
  return {
    app,
    db,
    pg,
    baseUrl,
    storage,
    queue,
    api: createApiClient(ApiSpec, { baseUrl, getToken: () => token }),
    signedStorage,
    as: (next) => {
      token = next;
    },
    close: async () => {
      await app.close();
      await db.destroy();
      if (signedStorageDir) await rm(signedStorageDir, { recursive: true, force: true });
    },
  };
}
