import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isPrivateHost, parsePublicOrigin } from '@contentskills/shared';
import type { NextConfig } from 'next';

// Next loads .env files itself in normal CLI runs. Tests must not inherit the repository's real root .env.
if (process.env.NODE_ENV !== 'test') {
  const rootEnv = resolve(import.meta.dirname, '../../.env');
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
}

const LOCAL_MODE = process.env.NEXT_PUBLIC_LOCAL_MODE === 'true';
const REMOTE_ACCESS = process.env.NEXT_PUBLIC_REMOTE_ACCESS === 'true';
if (LOCAL_MODE && REMOTE_ACCESS) throw new Error('NEXT_PUBLIC_LOCAL_MODE and NEXT_PUBLIC_REMOTE_ACCESS cannot both be true.');
if (!LOCAL_MODE && process.env.NEXT_PUBLIC_LOCAL_TOKEN?.trim()) throw new Error('NEXT_PUBLIC_LOCAL_TOKEN is only allowed with NEXT_PUBLIC_LOCAL_MODE=true; remove it from this build.');

// The host is used inside Next's `missing` matcher, so every regex metacharacter must be escaped.
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The host this dev server is reached at when it is exposed beyond this computer (WEB_PUBLIC_URL,
// an origin, no path), or undefined when it is local-only.
const WEB_PUBLIC_URL = process.env.WEB_PUBLIC_URL?.trim();
const ALLOW_INSECURE_HTTP = process.env.CONTENTSKILLS_ALLOW_INSECURE_HTTP === 'true';
const WEB_PUBLIC_HOST = WEB_PUBLIC_URL ? new URL(parsePublicOrigin('WEB_PUBLIC_URL', WEB_PUBLIC_URL, WEB_PUBLIC_URL, { allowInsecureHttp: ALLOW_INSECURE_HTTP })).hostname : undefined;

// A local-mode build can carry the installation bearer inside its scripts (NEXT_PUBLIC_LOCAL_TOKEN),
// and every file this server serves to that name is served to whoever asks for it. That is what makes
// a headless install usable on a tailnet; on a name the internet resolves, it publishes the bearer.
// The launcher refuses this pairing, and a standalone build must not be able to produce it either.
if (LOCAL_MODE && process.env.NEXT_PUBLIC_LOCAL_TOKEN?.trim() && WEB_PUBLIC_HOST && !isPrivateHost(WEB_PUBLIC_HOST)) {
  throw new Error(`WEB_PUBLIC_URL names ${WEB_PUBLIC_HOST}, which the internet can reach, and this build embeds NEXT_PUBLIC_LOCAL_TOKEN: everyone who loads the page would receive the installation bearer. Use a private-network name (a tailnet, LAN or loopback address), or build without the token and sign in through the access page.`);
}

/** The `Host` of a request made to this computer by its own name. Next compares the name without its port. */
const NAMES_THIS_COMPUTER = [
  { type: 'host' as const, value: escapeRegex('localhost') },
  { type: 'host' as const, value: escapeRegex('127.0.0.1') },
  ...(WEB_PUBLIC_HOST ? [{ type: 'host' as const, value: escapeRegex(WEB_PUBLIC_HOST) }] : []),
];

const config: NextConfig = {
  reactStrictMode: true,
  // Next's development badge sits on top of the sidebar's last control.
  devIndicators: false,
  // Dev-only endpoints (the HMR websocket, /__nextjs_font) refuse cross-origin requests unless
  // the origin host is allowlisted; an exposure the operator chose is fine to serve.
  ...(WEB_PUBLIC_HOST ? { allowedDevOrigins: [WEB_PUBLIC_HOST] } : {}),
  // Workspace packages ship as TypeScript source.
  transpilePackages: ['@contentskills/api-schema'],
  experimental: { optimizePackageImports: ['@mantine/core', '@mantine/hooks'] },
  // On a person's own computer (npm start) the scripts carry the token the browser calls the API with, and there
  // is no sign-in in front of them. A page on any website can point a name of its own at 127.0.0.1 and would then
  // be served these files as its own. So a request that names anything but this computer gets none of them: a page
  // is sent to the real address, which that website cannot read, and a file under /_next (where the scripts are,
  // and which Next keeps out of redirects) is answered as if it did not exist.
  async redirects() {
    if (!LOCAL_MODE) return [];
    const home = (process.env.WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    return [{ source: '/:path*', missing: NAMES_THIS_COMPUTER, destination: `${home}/:path*`, permanent: false }];
  },
  async rewrites() {
    if (!LOCAL_MODE) return { beforeFiles: [] };
    return { beforeFiles: [{ source: '/_next/:path*', missing: NAMES_THIS_COMPUTER, destination: '/not-this-computer' }] };
  },
};

export default config;
