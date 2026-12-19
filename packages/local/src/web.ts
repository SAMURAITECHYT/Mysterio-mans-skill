import type { LocalConfig } from './config';

/** How the web app is started beside the other services. */
export interface WebStart {
  /** Build it first. */
  build: boolean;
  /** `dev`: Next's development server. `start`: the built app, as the hosted service serves it. */
  serve: 'dev' | 'start';
}

/**
 * On a person's own computer the development server is what `npm start` has always run: it needs no build, and only
 * this computer reaches it. On an address other computers can reach it must not run: a development server answers
 * anyone who asks it by that name with its own tools (it restarts on request, opens a file in an editor on the
 * computer it runs on, and hands out how the app is built), token or no token. There the app is built and served as
 * the hosted service serves it. It is built at every start, because the addresses it calls are fixed when it is
 * built, and an app built for other addresses, or for one computer with its token inside, must never be served.
 */
export function webStart(config: Pick<LocalConfig, 'remoteAccess'>, nodeEnv: string | undefined): WebStart {
  if (config.remoteAccess) return { build: true, serve: 'start' };
  return { build: false, serve: nodeEnv === 'production' ? 'start' : 'dev' };
}

/** Settings of the web app that say who may use it. Only the launcher sets them: whatever the shell holds is dropped. */
const DECIDED_HERE = ['NEXT_PUBLIC_LOCAL_TOKEN', 'NEXT_PUBLIC_LOCAL_MODE', 'NEXT_PUBLIC_LOCAL_AGENT', 'NEXT_PUBLIC_REMOTE_ACCESS', 'CONTENTSKILLS_REMOTE_TOKEN'] as const;

/**
 * The environment the web app is started with. The person's token is put into the app's scripts only when nobody but
 * this computer can load them; on an address other computers can reach the app is told to ask for it instead.
 * `agent` is the name of the agent the page's buttons send requests to ("Claude Code"), or empty when they copy them.
 */
export function webEnvironment(config: Pick<LocalConfig, 'publicUrls' | 'remoteAccess'>, own: { userToken: string; agent?: string }, inherited: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...inherited,
    NEXT_PUBLIC_API_URL: config.publicUrls.api,
    NEXT_PUBLIC_PREVIEW_URL: config.publicUrls.preview,
    MCP_URL: config.publicUrls.mcp,
    WEB_URL: config.publicUrls.web,
  };
  for (const name of DECIDED_HERE) delete env[name];
  if (config.remoteAccess) {
    env.NEXT_PUBLIC_REMOTE_ACCESS = 'true';
    // The built app, whatever this shell was set up for.
    env.NODE_ENV = 'production';
  } else {
    env.NEXT_PUBLIC_LOCAL_MODE = 'true';
    env.NEXT_PUBLIC_LOCAL_TOKEN = own.userToken;
    // The page words its buttons by it: "send to your agent" when one is set, "copy" when not.
    env.NEXT_PUBLIC_LOCAL_AGENT = own.agent ?? '';
  }
  return env;
}
