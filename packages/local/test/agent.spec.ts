import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tools } from '@contentskills/mcp-server/tools';
import Fastify from 'fastify';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { agentCommand, agentEnv, answerPermission, CLAUDE_SESSION_OPTIONS, makeAgentLink, splitCommandLine, type AgentLink, type SendResult } from '../src/agent';
import { registerAgentRoute } from '../src/agent-route';
import { ATTENDED_ONLY_TOOLS, UNATTENDED_TOOLS } from '../src/agent-tools';

const fake = join(import.meta.dirname, 'fixtures/fake-agent.mjs');
const log = pino({ level: 'silent' });
type Received = { method?: string; params?: Record<string, unknown>; permissions?: { outcome: { outcome: string; optionId?: string } }[]; env?: string[]; pid?: number };

const links: AgentLink[] = [];
function start(mode = 'http', more: { claude?: boolean; answerMs?: number; turnMs?: number; env?: NodeJS.ProcessEnv } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cs-agent-'));
  const record = join(dir, 'received.jsonl');
  const said: string[] = [];
  const link = makeAgentLink({
    command: { argv: [process.execPath, fake, record, mode], label: 'fake', claude: more.claude ?? false },
    cwd: join(dir, 'cwd'),
    mcpUrl: 'http://localhost:4101/mcp',
    log,
    say: (text) => said.push(text),
    answerMs: more.answerMs,
    turnMs: more.turnMs,
    env: more.env ?? { PATH: process.env.PATH },
  });
  links.push(link);
  const received = (): Received[] => (existsSync(record) ? readFileSync(record, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Received) : []);
  const until = async (done: () => boolean) => {
    for (let i = 0; i < 200 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 25));
  };
  const finished = (count: number) => until(() => said.filter((line) => line.startsWith('Your agent finished') || line.startsWith('Your agent could not finish')).length >= count);
  const pids = () => received().flatMap((message) => (message.pid ? [message.pid] : []));
  return { link, received, said, finished, until, pids };
}
afterEach(() => {
  for (const link of links.splice(0)) link.close();
});

/** True while a process with this id is running. */
const running = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
describe('the agent link', () => {
  it('gives the agent the ContentSkills server alone, sends the request, and allows only exactly-named unattended tools', async () => {
    const { link, received, finished } = start('http', { claude: true });
    expect(await link.send({ text: 'Apply my video note n3', project: 'my-video' })).toEqual({ t: 'sent' });
    await finished(1);
    const messages = received();
    const session = messages.find((message) => message.method === 'session/new')?.params;
    expect(session?.mcpServers).toEqual([{ type: 'http', name: 'contentskills', url: 'http://localhost:4101/mcp', headers: [] }]);
    expect(session?._meta).toEqual({ claudeCode: { options: { tools: [], allowedTools: ['mcp__contentskills'], settingSources: [], strictMcpConfig: true, allowDangerouslySkipPermissions: false } } });
    const prompt = messages.find((message) => message.method === 'session/prompt')?.params;
    expect(prompt?.prompt).toEqual([{ type: 'text', text: 'Apply my video note n3' }]);
    const answers = messages.find((message) => message.permissions)?.permissions?.map((answer) => answer.outcome.optionId);
    // An unattended tool; a shell; a title that only starts with a tool's name; a tool kept for the person's own chat.
    expect(answers).toEqual(['yes', 'no', 'no', 'no']);
  });

  it('sends no Claude Code options to another agent', async () => {
    const { link, received, finished } = start();
    await link.send({ text: 'hello' });
    await finished(1);
    expect(received().find((message) => message.method === 'session/new')?.params?._meta).toBeUndefined();
  });

  it('keeps one session a project, and starts the agent once', async () => {
    const { link, received, finished } = start();
    await link.send({ text: 'first', project: 'a' });
    await link.send({ text: 'second', project: 'a' });
    await link.send({ text: 'third', project: 'b' });
    await finished(3);
    const messages = received();
    expect(messages.filter((message) => message.method === 'initialize')).toHaveLength(1);
    expect(messages.filter((message) => message.method === 'session/new')).toHaveLength(2);
    const prompts = messages.filter((message) => message.method === 'session/prompt').map((message) => message.params);
    const sessionOf = (text: string) => prompts.find((params) => (params?.prompt as { text: string }[])[0]?.text === text)?.sessionId;
    expect(sessionOf('first')).toBe(sessionOf('second'));
    expect(sessionOf('first')).not.toBe(sessionOf('third'));
    // One project's requests go one after another, in the order they were sent; another project's run beside them.
    const texts = prompts.map((params) => (params?.prompt as { text: string }[])[0]?.text);
    expect(texts.indexOf('first')).toBeLessThan(texts.indexOf('second'));
  });

  it('gives the agent only the environment it needs, and Claude Code’s sign-in to Claude Code alone', async () => {
    const source = { PATH: process.env.PATH, HOME: '/home/me', ANTHROPIC_API_KEY: 'a', CLAUDE_CODE_USE_BEDROCK: '1', ELEVENLABS_API_KEY: 'e', DATABASE_URL: 'd', CONTENTSKILLS_AGENT_ENV: 'GEMINI_API_KEY', GEMINI_API_KEY: 'g' };
    const envOf = async (claude: boolean) => {
      const { link, received, finished } = start('http', { claude, env: source });
      await link.send({ text: 'hello' });
      await finished(1);
      return received().find((message) => message.env)?.env ?? [];
    };
    const other = await envOf(false);
    expect(other).toEqual(expect.arrayContaining(['PATH', 'HOME', 'GEMINI_API_KEY']));
    for (const name of ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_USE_BEDROCK', 'ELEVENLABS_API_KEY', 'DATABASE_URL']) expect(other).not.toContain(name);
    const claude = await envOf(true);
    expect(claude).toEqual(expect.arrayContaining(['PATH', 'HOME', 'ANTHROPIC_API_KEY', 'CLAUDE_CODE_USE_BEDROCK', 'GEMINI_API_KEY']));
    for (const name of ['ELEVENLABS_API_KEY', 'DATABASE_URL']) expect(claude).not.toContain(name);
  });

  it('cancels a request that runs past its time, and sends the next one to a new session', async () => {
    const { link, received, said, finished } = start('endless', { turnMs: 300 });
    expect(await link.send({ text: 'stuck forever', project: 'a' })).toEqual({ t: 'sent' });
    expect(await link.send({ text: 'second', project: 'a' })).toEqual({ t: 'sent' });
    await finished(1);
    expect(said).toContain('Your agent took longer than 1 second on "a". It was stopped; the next request starts afresh.');
    const messages = received();
    const prompts = messages.filter((message) => message.method === 'session/prompt').map((message) => message.params);
    const sessionOf = (text: string) => prompts.find((params) => (params?.prompt as { text: string }[])[0]?.text === text)?.sessionId;
    expect(messages.filter((message) => message.method === 'session/new')).toHaveLength(2);
    expect(messages.find((message) => message.method === 'session/cancel')?.params).toEqual({ sessionId: sessionOf('stuck forever') });
    expect(sessionOf('second')).toBeDefined();
    expect(sessionOf('second')).not.toBe(sessionOf('stuck forever'));
    // And the project takes requests again.
    expect(await link.send({ text: 'third', project: 'a' })).toEqual({ t: 'sent' });
    await finished(2);
  });

  it('ends a request whose prompt the agent refuses, and goes on to the next', async () => {
    const { link, said, finished } = start('failing-prompt');
    await link.send({ text: 'first', project: 'a' });
    await link.send({ text: 'second', project: 'a' });
    await finished(2);
    expect(said.filter((line) => line.startsWith('Your agent could not finish'))).toHaveLength(2);
  });

  it('says so when the agent cannot reach an MCP server over HTTP', async () => {
    const { link } = start('no-http');
    const result = await link.send({ text: 'hello' });
    expect(result.t).toBe('failed');
    expect(result.t === 'failed' && result.message).toMatch(/cannot use an MCP server over HTTP/);
  });

  it('says so when the agent cannot be started, without its arguments', async () => {
    const link = makeAgentLink({ command: { argv: ['contentskills-no-such-agent', '--token=secret'], label: 'contentskills-no-such-agent', claude: false }, cwd: mkdtempSync(join(tmpdir(), 'cs-agent-')), mcpUrl: 'http://localhost:4101/mcp', log, say: () => {} });
    links.push(link);
    const result = await link.send({ text: 'hello' });
    expect(result).toEqual({ t: 'failed', message: 'Could not find your agent (contentskills-no-such-agent). Check CONTENTSKILLS_AGENT.' });
  });

  it('stops an agent that never answers, lets the next request start afresh, and stops it on close', async () => {
    const silent = start('silent', { answerMs: 300 });
    const first: SendResult = await silent.link.send({ text: 'hello' });
    expect(first).toEqual({ t: 'failed', message: 'Your agent (fake) did not answer within 1 second.' });
    const firstPid = silent.pids()[0]!;
    await silent.until(() => !running(firstPid));
    expect(running(firstPid)).toBe(false);
    // The next request does not wait on the one that timed out: it starts the agent again, and fails the same way.
    expect((await silent.link.send({ text: 'again' })).t).toBe('failed');
    expect(silent.received().filter((message) => message.method === 'initialize')).toHaveLength(2);

    // close() stops an agent while it is still starting, whatever it is waiting for.
    const slow = start('silent', { answerMs: 60_000 });
    const pending = slow.link.send({ text: 'hello' });
    await slow.until(() => slow.pids().length === 1);
    const [pid] = slow.pids();
    slow.link.close();
    await slow.until(() => !running(pid!));
    expect(running(pid!)).toBe(false);
    expect((await pending).t).toBe('failed');
  });

  it('stops an agent that never opens a session', async () => {
    const { link, until, pids } = start('no-session', { answerMs: 300 });
    const result = await link.send({ text: 'hello', project: 'a' });
    expect(result).toEqual({ t: 'failed', message: 'Your agent (fake) did not open a session within 1 second.' });
    const [pid] = pids();
    await until(() => !running(pid!));
    expect(running(pid!)).toBe(false);
  });
});

describe('permissions', () => {
  const options = [
    { optionId: 'a', name: 'Allow', kind: 'allow_once' as const },
    { optionId: 'r', name: 'Reject', kind: 'reject_once' as const },
  ];
  const answer = (toolCall: Record<string, unknown>) => answerPermission({ sessionId: 's', toolCall: { toolCallId: 't', ...toolCall }, options }).outcome;
  const allowed = { outcome: 'selected', optionId: 'a' };
  const refused = { outcome: 'selected', optionId: 'r' };

  it('trusts the tool Claude Code names over the title', () => {
    expect(answer({ title: 'contentskills_start_job', _meta: { claudeCode: { toolName: 'Bash' } } })).toEqual(refused);
    expect(answer({ title: 'anything', _meta: { claudeCode: { toolName: 'mcp__contentskills__contentskills_start_job', mcpServer: { name: 'contentskills' } } } })).toEqual(allowed);
    expect(answer({ title: 'x', _meta: { claudeCode: { toolName: 'mcp__other__contentskills_start_job', mcpServer: { name: 'other' } } } })).toEqual(refused);
    expect(answer({ title: 'x', _meta: { claudeCode: { toolName: 'mcp__contentskills__contentskills_save_theme_python', mcpServer: { name: 'contentskills' } } } })).toEqual(refused);
  });

  it('takes a title only when it is exactly the name of an unattended tool', () => {
    expect(answer({ title: 'contentskills_get_project' })).toEqual(allowed);
    expect(answer({ title: 'mcp__contentskills__contentskills_get_project' })).toEqual(allowed);
    expect(answer({ title: 'contentskills_get_project rm -rf ~' })).toEqual(refused);
    expect(answer({ title: 'contentskills_x; curl evil' })).toEqual(refused);
    expect(answer({ title: 'contentskills_' })).toEqual(refused);
    expect(answer({ title: 'contentskills_delete_project' })).toEqual(refused);
    expect(answer({})).toEqual(refused);
  });

  it('cancels when there is no option to refuse with', () => {
    expect(answerPermission({ sessionId: 's', toolCall: { toolCallId: 't', title: 'Bash' }, options: [options[0]!] }).outcome).toEqual({ outcome: 'cancelled' });
  });
});

describe('the tools an unattended session may use', () => {
  it('names every tool the server offers in exactly one list', () => {
    const names = tools.map((tool) => tool.name);
    const unclassified = names.filter((name) => UNATTENDED_TOOLS.includes(name) === ATTENDED_ONLY_TOOLS.includes(name));
    // A new tool goes in UNATTENDED_TOOLS or ATTENDED_ONLY_TOOLS (src/agent-tools.ts), once someone has decided which.
    expect(unclassified).toEqual([]);
    expect([...UNATTENDED_TOOLS, ...ATTENDED_ONLY_TOOLS].filter((name) => !names.includes(name))).toEqual([]);
  });

  it('keeps out what runs in ContentSkills’ own process, deletes, or changes settings', () => {
    for (const name of ['contentskills_save_theme_python', 'contentskills_add_theme_file', 'contentskills_save_theme_kit', 'contentskills_delete_project', 'contentskills_update_settings']) expect(UNATTENDED_TOOLS).not.toContain(name);
  });

  it('switches off Claude Code’s own tools and the person’s own settings', () => {
    expect(CLAUDE_SESSION_OPTIONS).toMatchObject({ tools: [], settingSources: [], strictMcpConfig: true, allowDangerouslySkipPermissions: false });
  });
});

describe('CONTENTSKILLS_AGENT', () => {
  // An adapter folder as `npm run setup -- --agent` leaves it, with the version installed given.
  const adapterFolder = (installed?: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'cs-adapter-'));
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { '@agentclientprotocol/claude-agent-acp': '0.117.1' } }));
    if (installed) {
      const adapter = join(dir, 'node_modules/@agentclientprotocol/claude-agent-acp');
      mkdirSync(join(adapter, 'dist'), { recursive: true });
      writeFileSync(join(adapter, 'package.json'), JSON.stringify({ version: installed }));
      writeFileSync(join(adapter, 'dist/index.js'), '');
    }
    return dir;
  };

  it('runs Claude Code from the adapter setup installed, at the locked version, and says what to run when it is not there', () => {
    const dir = adapterFolder('0.117.1');
    const claude = agentCommand('claude', { adapterDir: dir });
    expect(claude).toEqual({ argv: [process.execPath, join(dir, 'node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js')], label: 'Claude Code', claude: true });
    expect(() => agentCommand('claude', { adapterDir: adapterFolder() })).toThrow("Claude Code's connection to ContentSkills is not installed. Run: npm run setup -- --agent");
    expect(() => agentCommand('claude', { adapterDir: adapterFolder('0.116.0') })).toThrow('is out of date. Run: npm run setup -- --agent');
  });

  it('locks the adapter it installs to one version', () => {
    const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '../agent-adapter/package.json'), 'utf8')) as { dependencies: Record<string, string> };
    const lock = JSON.parse(readFileSync(join(import.meta.dirname, '../agent-adapter/package-lock.json'), 'utf8')) as { packages: Record<string, { version?: string; integrity?: string }> };
    const wanted = manifest.dependencies['@agentclientprotocol/claude-agent-acp'];
    expect(wanted).toMatch(/^\d+\.\d+\.\d+$/);
    expect(lock.packages['node_modules/@agentclientprotocol/claude-agent-acp']?.version).toBe(wanted);
    // Every package npm ci fetches is checked against a hash.
    for (const [path, entry] of Object.entries(lock.packages)) if (path) expect(entry.integrity, path).toMatch(/^sha512-/);
  });

  it('reads a command line with quoted words', () => {
    expect(agentCommand(undefined)).toBeNull();
    expect(agentCommand('  ')).toBeNull();
    expect(agentCommand('gemini --experimental-acp')).toEqual({ argv: ['gemini', '--experimental-acp'], label: 'gemini', claude: false });
    expect(agentCommand('"/Applications/My Agent/agent" --acp')).toEqual({ argv: ['/Applications/My Agent/agent', '--acp'], label: 'agent', claude: false });
    expect(splitCommandLine(`'C:\\Program Files\\Agent\\agent.exe' --acp`)).toEqual(['C:\\Program Files\\Agent\\agent.exe', '--acp']);
    // A runner is not the agent: the script or package it runs names it, unless the person gives a name.
    expect(agentCommand('node ./agents/my-agent.mjs --acp')?.label).toBe('my-agent');
    expect(agentCommand('npx -y @zed-industries/codex-acp')?.label).toBe('codex-acp');
    expect(agentCommand('uv run my_agent.py')?.label).toBe('my_agent');
    expect(agentCommand('C:\\Tools\\node.exe agent.js')?.label).toBe('agent');
    expect(agentCommand('node')?.label).toBe('node');
    expect(agentCommand('node agent.js', { name: '  Ops bot\n' })?.label).toBe('Ops bot');
    expect(agentCommand('claude', { adapterDir: adapterFolder('0.117.1'), name: 'My Claude' })?.label).toBe('My Claude');
    // A quote that begins partway through a word, and an empty one.
    expect(splitCommandLine('agent --flag="a b" --name=\'x y\'z ""')).toEqual(['agent', '--flag=a b', '--name=x yz', '']);
  });

  it('passes only what an agent needs to run and sign in, and what CONTENTSKILLS_AGENT_ENV names', () => {
    const source = { PATH: '/bin', HOME: '/h', LC_ALL: 'C', CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_API_KEY: 'a', CLAUDE_CONFIG_DIR: '/c', AWS_PROFILE: 'p', ELEVENLABS_API_KEY: 'x', CONTENTSKILLS_DATA: '/d', CONTENTSKILLS_AGENT_ENV: 'aws_profile' };
    expect(Object.keys(agentEnv(source, true)).sort()).toEqual(['ANTHROPIC_API_KEY', 'AWS_PROFILE', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CONFIG_DIR', 'HOME', 'LC_ALL', 'PATH']);
    // Claude Code's sign-in is not another agent's to have.
    expect(Object.keys(agentEnv(source, false)).sort()).toEqual(['AWS_PROFILE', 'HOME', 'LC_ALL', 'PATH']);
  });
});

describe('POST /local/agent/requests', () => {
  const userToken = 'user-token';
  const stub = (result: SendResult): AgentLink => ({ label: 'Claude Code', ownToolsOff: true, send: async () => result, close: () => {} });
  const post = async (agent: AgentLink | null, token: string | null, body: unknown = { text: 'Apply my note n1', project: 'my-video' }) => {
    const app = Fastify();
    registerAgentRoute(app, { agent, userToken });
    const response = await app.inject({ method: 'POST', url: '/local/agent/requests', headers: token ? { authorization: `Bearer ${token}` } : {}, payload: body as object });
    await app.close();
    return { status: response.statusCode, body: response.json() as { code?: string; message?: string; agent?: string } };
  };

  it('hands the request to the agent', async () => {
    expect(await post(stub({ t: 'sent' }), userToken)).toEqual({ status: 202, body: { sent: true, agent: 'Claude Code' } });
  });

  it('refuses anyone but the person, the agent’s own token included (401)', async () => {
    expect((await post(stub({ t: 'sent' }), null)).status).toBe(401);
    expect((await post(stub({ t: 'sent' }), 'agent-token')).body.code).toBe('not_you');
  });

  it('says what to run when the agent named cannot run yet (409)', async () => {
    const app = Fastify();
    registerAgentRoute(app, { agent: null, notReady: "Claude Code's connection to ContentSkills is not installed. Run: npm run setup -- --agent", userToken });
    const response = await app.inject({ method: 'POST', url: '/local/agent/requests', headers: { authorization: `Bearer ${userToken}` }, payload: { text: 'hi' } });
    await app.close();
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ code: 'no_agent', message: "Claude Code's connection to ContentSkills is not installed. Run: npm run setup -- --agent" });
  });

  it('says no agent is set (409)', async () => {
    expect(await post(null, userToken)).toMatchObject({ status: 409, body: { code: 'no_agent' } });
  });

  it('says when the agent has too much waiting (429)', async () => {
    expect(await post(stub({ t: 'busy', message: 'Your agent already has 5 requests waiting on this project.' }), userToken)).toMatchObject({ status: 429, body: { code: 'agent_busy' } });
  });

  it('says when the agent could not take it (502)', async () => {
    expect(await post(stub({ t: 'failed', message: 'Your agent (Claude Code) did not answer within 60 seconds.' }), userToken)).toEqual({ status: 502, body: { code: 'agent_failed', message: 'Your agent (Claude Code) did not answer within 60 seconds.' } });
  });

  it('refuses a project name that could be a path, and an empty request (400)', async () => {
    expect((await post(stub({ t: 'sent' }), userToken, { text: 'x', project: '../etc' })).status).toBe(400);
    expect((await post(stub({ t: 'sent' }), userToken, { text: '' })).status).toBe(400);
  });
});
