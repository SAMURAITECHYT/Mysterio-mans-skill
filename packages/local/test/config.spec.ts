import { describe, expect, it } from 'vitest';
import { chmodSync, lstatSync, mkdtempSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadLocalConfig, localMcpConfig } from '../src/config';
import { writePrivateJson } from '../src/private-config';

describe('local launcher addressing', () => {
  it('keeps stock localhost public defaults and does not enable remote mode', () => {
    const config = loadLocalConfig({});
    expect(config.remoteAccess).toBe(false);
    expect(config.publicUrls).toEqual({
      web: 'http://localhost:3000',
      api: 'http://localhost:4000',
      mcp: 'http://localhost:4100',
      preview: 'http://localhost:4200',
    });
    expect(config.internalUrls).toEqual({
      web: 'http://127.0.0.1:3000',
      api: 'http://127.0.0.1:4000',
      mcp: 'http://127.0.0.1:4100',
      preview: 'http://127.0.0.1:4200',
    });
    expect(localMcpConfig(config, 'install-agent-token')).toEqual({
      mcpServers: { contentskills: { type: 'http', url: 'http://127.0.0.1:4100/mcp' } },
    });
  });

  it('derives public hosts, unions explicit hosts, and keeps internal calls on loopback', () => {
    const config = loadLocalConfig({
      WEB_PUBLIC_URL: 'https://studio.example',
      API_PUBLIC_URL: 'https://api.example',
      PREVIEW_PUBLIC_URL: 'https://preview.example',
      MCP_PUBLIC_URL: 'https://agent.example',
      CONTENTSKILLS_ALLOWED_HOSTS: 'api.example, studio.example',
      API_PORT: '4999',
    });
    expect(config.remoteAccess).toBe(true);
    expect(config.allowedHosts).toEqual(['api.example', 'studio.example', 'agent.example', 'preview.example']);
    expect(config.publicUrls.web).toBe('https://studio.example');
    expect(config.publicUrls.mcp).toBe('https://agent.example');
    expect(config.internalUrls.api).toBe('http://127.0.0.1:4999');
    expect(config.internalUrls.mcp).toBe('http://127.0.0.1:4100');
    expect(localMcpConfig(config, 'install-agent-token')).toEqual({
      mcpServers: {
        contentskills: {
          type: 'http',
          url: 'http://127.0.0.1:4100/mcp',
          headers: { Authorization: 'Bearer install-agent-token' },
        },
      },
    });
  });

  it('fails before listeners can be started when addressing configuration is invalid', () => {
    expect(() => loadLocalConfig({ API_PUBLIC_URL: 'https://studio.example/path' })).toThrow(/API_PUBLIC_URL/);
    expect(() => loadLocalConfig({ CONTENTSKILLS_ALLOWED_HOSTS: 'https://studio.example' })).toThrow(/CONTENTSKILLS_ALLOWED_HOSTS/);
    expect(() => loadLocalConfig({ MCP_PORT: '0' })).toThrow(/MCP_PORT/);
  });

  it('rejects a public web URL when browser-facing API or preview URLs are omitted', () => {
    expect(() => loadLocalConfig({ WEB_PUBLIC_URL: 'https://studio.example' })).toThrow(/API_PUBLIC_URL and PREVIEW_PUBLIC_URL/);
  });

  it('rejects loopback API or preview URLs when the web origin is public', () => {
    expect(() => loadLocalConfig({
      WEB_PUBLIC_URL: 'https://studio.example',
      API_PUBLIC_URL: 'http://localhost:4000',
      PREVIEW_PUBLIC_URL: 'https://preview.example',
    })).toThrow(/non-loopback HTTP\(S\) origins/);
    expect(() => loadLocalConfig({
      WEB_PUBLIC_URL: 'https://studio.example',
      API_PUBLIC_URL: 'https://api.example',
      PREVIEW_PUBLIC_URL: 'http://127.0.0.1:4200',
    })).toThrow(/non-loopback HTTP\(S\) origins/);
  });

  it('takes a port left empty as left unset, and says what is wrong with one that is not a port', () => {
    expect(loadLocalConfig({ WEB_PORT: '', API_PORT: '  ', MCP_PORT: '4101' }).ports).toEqual({ web: 3000, api: 4000, mcp: 4101, preview: 4200 });
    for (const bad of ['0', '70000', 'abc', '40.5', '-1']) {
      expect(() => loadLocalConfig({ API_PORT: bad }), bad).toThrow(/API_PORT must be an integer port from 1 to 65535/);
    }
  });

  it('requires https for every address but this computer, a home network or a tailnet included', () => {
    for (const host of ['studio.example', '192.168.1.20', 'nas', 'box.local', 'a.internal', 'studio.example.ts.net']) {
      expect(() => loadLocalConfig({
        WEB_PUBLIC_URL: `http://${host}:3000`,
        API_PUBLIC_URL: `http://${host}:4000`,
        PREVIEW_PUBLIC_URL: `http://${host}:4200`,
      }), host).toThrow(/WEB_PUBLIC_URL must be https:\/\/.*CONTENTSKILLS_ALLOW_INSECURE_HTTP=true/);
    }
  });

  it('keeps plain http behind the explicit opt-in, and never drops the token for it', () => {
    const tailnet = loadLocalConfig({
      CONTENTSKILLS_ALLOW_INSECURE_HTTP: 'true',
      WEB_PUBLIC_URL: 'http://studio.example.ts.net:8443',
      API_PUBLIC_URL: 'http://studio.example.ts.net:4000',
      PREVIEW_PUBLIC_URL: 'http://studio.example.ts.net:4200',
    });
    expect(tailnet.publicUrls.web).toBe('http://studio.example.ts.net:8443');
    expect(tailnet.remoteAccess).toBe(true);
    // Only the exact value "true" opts in.
    expect(() => loadLocalConfig({
      CONTENTSKILLS_ALLOW_INSECURE_HTTP: '1',
      WEB_PUBLIC_URL: 'http://studio.example',
      API_PUBLIC_URL: 'http://api.example',
      PREVIEW_PUBLIC_URL: 'http://preview.example',
    })).toThrow(/must be https:\/\//);
  });

  it('needs no opt-in for a name under .localhost, and still asks for the token there', () => {
    const config = loadLocalConfig({
      WEB_PUBLIC_URL: 'http://studio.localhost:3000',
      API_PUBLIC_URL: 'http://api.localhost:4000',
      PREVIEW_PUBLIC_URL: 'http://preview.localhost:4200',
    });
    expect(config.remoteAccess).toBe(true);
    expect(config.allowedHosts).toEqual(['studio.localhost', 'api.localhost', 'preview.localhost']);
  });

  it('refuses to put the preview on the web origin', () => {
    expect(() => loadLocalConfig({
      WEB_PUBLIC_URL: 'https://studio.example',
      API_PUBLIC_URL: 'https://api.example',
      PREVIEW_PUBLIC_URL: 'https://studio.example',
    })).toThrow(/PREVIEW_PUBLIC_URL must be a different origin from WEB_PUBLIC_URL/);
  });

  it('writes the generated MCP config atomically with owner-only mode and rejects symlinks', () => {
    const dir = mkdtempSync(join(tmpdir(), 'contentskills-config-test-'));
    const file = join(dir, 'mcp.json');
    writePrivateJson(file, { token: 'throwaway' });
    chmodSync(file, 0o644);
    writePrivateJson(file, { token: 'replaced' });
    expect(lstatSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ token: 'replaced' });
    const link = join(dir, 'link.json');
    symlinkSync(file, link);
    expect(() => writePrivateJson(link, { token: 'nope' })).toThrow(/symbolic link/);
  });

});
