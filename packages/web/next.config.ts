import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isLoopbackHost, parsePublicOrigin } from '@contentskills/shared';
import type { NextConfig } from 'next';

// Next loads .env files itself in normal CLI runs. Tests must not inherit the repository's real root .env.
if (process.env.NODE_ENV !== 'test') {
  const rootEnv = resolve(import.meta.dirname, '../../.env');
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
}

const LOCAL_MODE = process.env.NEXT_PUBLIC_LOCAL_MODE === 'true';
const REMOTE_ACCESS = process.env.NEXT_PUBLIC_REMOTE_ACCESS === 'true';
if (LOCAL_MODE && REMOTE_ACCESS) throw new Error('NEXT_PUBLIC_LOCAL_MODE and NEXT_PUBLIC_REMOTE_ACCESS cannot both be true.');
// The token belongs to the one-computer way of running, where the rules below keep the scripts that carry it to this
// computer. Set on its own it used to switch that way on; now it would be built into a site that guards nothing.
if (!LOCAL_MODE && process.env.NEXT_PUBLIC_LOCAL_TOKEN?.trim()) throw new Error('NEXT_PUBLIC_LOCAL_TOKEN is only allowed with NEXT_PUBLIC_LOCAL_MODE=true; remove it from this build.');

// The name this server is reached by from other computers (WEB_PUBLIC_URL, an origin, no path), or undefined.
const WEB_PUBLIC_URL = process.env.WEB_PUBLIC_URL?.trim();
const ALLOW_INSECURE_HTTP = process.env.CONTENTSKILLS_ALLOW_INSECURE_HTTP === 'true';
const WEB_PUBLIC_HOST = WEB_PUBLIC_URL ? new URL(parsePublicOrigin('WEB_PUBLIC_URL', WEB_PUBLIC_URL, WEB_PUBLIC_URL, { allowInsecureHttp: ALLOW_INSECURE_HTTP })).hostname : undefined;

// In the one-computer way the scripts carry this install's token, and whoever can ask this server by a name it
// answers to is sent them. So it answers to this computer's own names and no other: a name other computers can reach
// takes the remote way (NEXT_PUBLIC_REMOTE_ACCESS), where the token is typed in at /access and is in no file sent.
if (LOCAL_MODE && WEB_PUBLIC_HOST && !isLoopbackHost(WEB_PUBLIC_HOST)) {
  throw new Error(`WEB_PUBLIC_URL names ${WEB_PUBLIC_HOST}, which is not this computer, and NEXT_PUBLIC_LOCAL_MODE builds this install's token into the scripts: everyone who can load the page there would receive it. Leave WEB_PUBLIC_URL unset, or start with npm start, which asks for the token at /access when the address is a public one.`);
}

/** The `Host` of a request made to this computer by its own name. Next compares the name without its port. */
const NAMES_THIS_COMPUTER = [
  { type: 'host' as const, value: 'localhost' },
  { type: 'host' as const, value: '127\\.0\\.0\\.1' },
];

const config: NextConfig = {
  reactStrictMode: true,
  // Next's development badge sits on top of the sidebar's last control.
  devIndicators: false,
  // The development server refuses its own resources (the live-reload socket, /__nextjs_font) to a page loaded by a
  // name it was not told about: the public name the operator chose is told to it.
  ...(WEB_PUBLIC_HOST && !isLoopbackHost(WEB_PUBLIC_HOST) ? { allowedDevOrigins: [WEB_PUBLIC_HOST] } : {}),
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
