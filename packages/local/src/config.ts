import {
  configureAllowedHosts,
  hostnameOfOrigin,
  isLoopbackHost,
  parseAllowedHosts,
  parsePublicOrigin,
} from '@contentskills/shared';

export const LOCAL_HOST = '127.0.0.1';

export interface LocalPorts {
  web: number;
  api: number;
  mcp: number;
  preview: number;
}

export interface LocalConfig {
  ports: LocalPorts;
  publicUrls: Record<keyof LocalPorts, string>;
  internalUrls: Record<keyof LocalPorts, string>;
  allowedHosts: string[];
  remoteAccess: boolean;
}

const port = (name: string, fallback: number, source: Record<string, string | undefined>): number => {
  // Left empty is left unset, as with the addresses: a line like `API_PORT=` in a file of settings means the default.
  const value = Number(source[name]?.trim() || fallback);
  if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error(`${name} must be an integer port from 1 to 65535.`);
  return value;
};

/** Loads local-stack addressing before any database, worker, or listener is started. */
export function loadLocalConfig(source: Record<string, string | undefined> = process.env): LocalConfig {
  const ports = {
    web: port('WEB_PORT', 3000, source),
    api: port('API_PORT', 4000, source),
    mcp: port('MCP_PORT', 4100, source),
    preview: port('PREVIEW_PORT', 4200, source),
  } satisfies LocalPorts;
  const allowInsecureHttp = source.CONTENTSKILLS_ALLOW_INSECURE_HTTP === 'true';
  const publicUrls = {
    web: parsePublicOrigin('WEB_PUBLIC_URL', source.WEB_PUBLIC_URL, `http://localhost:${ports.web}`, { allowInsecureHttp }),
    api: parsePublicOrigin('API_PUBLIC_URL', source.API_PUBLIC_URL, `http://localhost:${ports.api}`, { allowInsecureHttp }),
    mcp: parsePublicOrigin('MCP_PUBLIC_URL', source.MCP_PUBLIC_URL, `http://localhost:${ports.mcp}`, { allowInsecureHttp }),
    preview: parsePublicOrigin('PREVIEW_PUBLIC_URL', source.PREVIEW_PUBLIC_URL, `http://localhost:${ports.preview}`, { allowInsecureHttp }),
  } satisfies Record<keyof LocalPorts, string>;
  // The preview runs the video's own JavaScript (pieces, shaders, the draft player) and the web app
  // keeps the installation bearer in this browser's session storage. On one origin the first could
  // read the second, so the separate-origin boundary the deployment documentation promises is
  // enforced here instead of merely recommended.
  if (publicUrls.preview === publicUrls.web) {
    throw new Error('PREVIEW_PUBLIC_URL must be a different origin from WEB_PUBLIC_URL: the preview runs the video\'s own JavaScript and would otherwise be able to read the access token the web app keeps in this browser session. Give the preview its own hostname.');
  }
  const configuredHosts = parseAllowedHosts(source.CONTENTSKILLS_ALLOWED_HOSTS);
  const explicitlyPublic = (name: keyof LocalPorts) => Boolean(source[`${name.toUpperCase()}_PUBLIC_URL`]?.trim());
  const publicHosts = (Object.keys(publicUrls) as (keyof LocalPorts)[])
    .filter(explicitlyPublic)
    .map((name) => hostnameOfOrigin(publicUrls[name]))
    .filter((host) => !isLoopbackHost(host));
  const publicWeb = !isLoopbackHost(hostnameOfOrigin(publicUrls.web));
  if (publicWeb && (!explicitlyPublic('api') || isLoopbackHost(hostnameOfOrigin(publicUrls.api)) || !explicitlyPublic('preview') || isLoopbackHost(hostnameOfOrigin(publicUrls.preview)))) {
    throw new Error('WEB_PUBLIC_URL is public, so API_PUBLIC_URL and PREVIEW_PUBLIC_URL must both be explicit non-loopback HTTP(S) origins; set them to the public API and preview addresses. MCP_PUBLIC_URL may remain unset when agents stay on this computer.');
  }
  // The launcher owns the complete allow-list: explicit env hosts plus every non-loopback public URL hostname.
  const allowedHosts = [...new Set([...configuredHosts, ...publicHosts])];
  configureAllowedHosts(allowedHosts);
  const internalUrls = Object.fromEntries(
    (Object.keys(ports) as (keyof LocalPorts)[]).map((name) => [name, `http://${LOCAL_HOST}:${ports[name]}`]),
  ) as Record<keyof LocalPorts, string>;
  return {
    ports,
    publicUrls,
    internalUrls,
    allowedHosts,
    remoteAccess: allowedHosts.some((host) => !isLoopbackHost(host)),
  };
}

/** Runtime MCP config for an agent running beside this local stack. */
export function localMcpConfig(config: LocalConfig, bearer: string | undefined): Record<string, unknown> {
  const server: Record<string, unknown> = {
    type: 'http',
    url: `${config.internalUrls.mcp}/mcp`,
  };
  if (config.remoteAccess && bearer) server.headers = { Authorization: `Bearer ${bearer}` };
  return { mcpServers: { contentskills: server } };
}
