import { describe, expect, it } from 'vitest';
import { loadLocalConfig } from '../src/config';
import { webEnvironment, webStart } from '../src/web';

const onThisComputer = () => loadLocalConfig({});
const reachedFromElsewhere = () =>
  loadLocalConfig({ WEB_PUBLIC_URL: 'https://studio.example', API_PUBLIC_URL: 'https://api.studio.example', PREVIEW_PUBLIC_URL: 'https://preview.studio.example', MCP_PUBLIC_URL: 'https://mcp.studio.example' });

describe('how the web app is started', () => {
  it('is the development server on a person’s own computer, as it always was', () => {
    expect(webStart(onThisComputer(), undefined)).toEqual({ build: false, serve: 'dev' });
    expect(webStart(onThisComputer(), 'development')).toEqual({ build: false, serve: 'dev' });
    expect(webStart(onThisComputer(), 'production')).toEqual({ build: false, serve: 'start' });
  });

  it('is never the development server on an address other computers can reach, whatever the shell says', () => {
    // A development server answers anyone who asks it by that name with its own tools, token or no token.
    for (const nodeEnv of [undefined, 'development', 'production', 'test']) {
      expect(webStart(reachedFromElsewhere(), nodeEnv), String(nodeEnv)).toEqual({ build: true, serve: 'start' });
    }
    // A name let in by the allow-list alone is reached from elsewhere too.
    expect(webStart(loadLocalConfig({ CONTENTSKILLS_ALLOWED_HOSTS: 'studio.example' }), undefined)).toEqual({ build: true, serve: 'start' });
  });
});

describe('what the web app is started with', () => {
  const TOKEN = 'the-persons-token';
  /** A shell that was set up for something else, or by someone who means harm to the next start. */
  const shell = { PATH: '/usr/bin', NODE_ENV: 'development', NEXT_PUBLIC_LOCAL_TOKEN: 'left-over', NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_AGENT: 'left-over', NEXT_PUBLIC_REMOTE_ACCESS: 'true', CONTENTSKILLS_REMOTE_TOKEN: 'left-over', NEXT_PUBLIC_API_URL: 'https://elsewhere.example' };

  it('carries the person’s token only where nobody but this computer loads the app', () => {
    const env = webEnvironment(onThisComputer(), { userToken: TOKEN, agent: 'Claude Code' }, shell);
    expect(env).toMatchObject({ NEXT_PUBLIC_LOCAL_MODE: 'true', NEXT_PUBLIC_LOCAL_TOKEN: TOKEN, NEXT_PUBLIC_LOCAL_AGENT: 'Claude Code', NEXT_PUBLIC_API_URL: 'http://localhost:4000', NEXT_PUBLIC_PREVIEW_URL: 'http://localhost:4200', WEB_URL: 'http://localhost:3000', MCP_URL: 'http://localhost:4100', PATH: '/usr/bin' });
    expect(env.NEXT_PUBLIC_REMOTE_ACCESS).toBeUndefined();
    expect(env.CONTENTSKILLS_REMOTE_TOKEN).toBeUndefined();
    // With no agent set the page copies its requests, whatever the shell held.
    expect(webEnvironment(onThisComputer(), { userToken: TOKEN }, shell).NEXT_PUBLIC_LOCAL_AGENT).toBe('');
  });

  it('never carries a token to an address other computers can reach', () => {
    const env = webEnvironment(reachedFromElsewhere(), { userToken: TOKEN, agent: 'Claude Code' }, shell);
    expect(env).toMatchObject({ NEXT_PUBLIC_REMOTE_ACCESS: 'true', NODE_ENV: 'production', NEXT_PUBLIC_API_URL: 'https://api.studio.example', NEXT_PUBLIC_PREVIEW_URL: 'https://preview.studio.example', WEB_URL: 'https://studio.example', MCP_URL: 'https://mcp.studio.example' });
    expect(env.NEXT_PUBLIC_LOCAL_MODE).toBeUndefined();
    expect(env.NEXT_PUBLIC_LOCAL_TOKEN).toBeUndefined();
    expect(env.CONTENTSKILLS_REMOTE_TOKEN).toBeUndefined();
    // The page there has no token of this computer's to send an agent a request with: it copies them, as the hosted service does.
    expect(env.NEXT_PUBLIC_LOCAL_AGENT).toBeUndefined();
    // Not under any name: the token is in nothing the web app is given.
    expect(JSON.stringify(env)).not.toContain(TOKEN);
    expect(JSON.stringify(env)).not.toContain('left-over');
  });

  it('leaves the shell it was given as it was', () => {
    const before = JSON.stringify(shell);
    webEnvironment(reachedFromElsewhere(), { userToken: TOKEN }, shell);
    expect(JSON.stringify(shell)).toBe(before);
  });
});
