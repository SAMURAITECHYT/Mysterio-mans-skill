import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { makeFirstVideoReporter } from '../src/analytics';

const OWNER = '7b0b6a7e-5d1c-4a0e-9a53-0d6c3a1f2b10';
const PROJECT = '0c7d2c58-5f5e-4a55-8a4e-3f0f0f5f9a11';

let server: Server;
/** A stand-in for PostHog: keeps what it is sent and answers with `status`. */
async function startPostHog(status: number) {
  const received: { api_key: string; batch: { event: string; distinct_id: string; properties: Record<string, unknown> }[] }[] = [];
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks);
      received.push(JSON.parse((request.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body).toString()));
      response.writeHead(status, { 'content-type': 'application/json' }).end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { host: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, received };
}
afterEach(() => new Promise((resolve) => server.close(resolve)));

describe('makeFirstVideoReporter', () => {
  it.each(['created', 'failed'] as const)('has sent video/%s, with ids and nothing else about the video, by the time it resolves', async (outcome) => {
    const { host, received } = await startPostHog(200);
    const report = makeFirstVideoReporter({ key: 'phc_test', host, log: { info: () => {}, error: () => {} } });

    await report({ outcome, ownerId: OWNER, projectId: PROJECT, isDraft: true });

    expect(received.map(({ api_key, batch }) => ({ api_key, batch: batch.map(({ event, distinct_id, properties }) => ({ event, distinct_id, properties })) }))).toEqual([
      {
        api_key: 'phc_test',
        batch: [
          {
            event: `video/${outcome}`,
            distinct_id: OWNER,
            // The rest is PostHog's own: the library, and not taking the server's address for the user's.
            properties: { projectId: PROJECT, isDraft: true, $geoip_disable: true, $lib: 'posthog-node', $lib_version: expect.any(String) },
          },
        ],
      },
    ]);
  });

  it('logs a PostHog that refuses the event, and does not reject', async () => {
    const { host } = await startPostHog(400);
    const errors: string[] = [];
    const report = makeFirstVideoReporter({ key: 'phc_test', host, log: { info: () => {}, error: (_details, message) => errors.push(message) } });

    await expect(report({ outcome: 'created', ownerId: OWNER, projectId: PROJECT, isDraft: false })).resolves.toBeUndefined();
    expect(errors).toEqual(['could not count a video in PostHog']);
  });
});
