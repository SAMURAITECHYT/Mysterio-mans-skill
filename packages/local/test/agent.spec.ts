import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localTools, ToolError, tools, type ToolContext } from '@contentskills/mcp-server/tools';
import Fastify from 'fastify';
import pino from 'pino';
import { Value } from 'typebox/value';
import { afterEach, describe, expect, it } from 'vitest';
import { agentCommand, agentEnv, answerPermission, CLAUDE_SESSION_OPTIONS, makeAgentLink, shownTitle, splitCommandLine, type AgentLink, type SendResult } from '../src/agent';
import { agentNotOffered, registerAgentRoute } from '../src/agent-route';
import { loadLocalConfig } from '../src/config';
import { ATTENDED_ONLY_TOOLS, UNATTENDED_JOB_KINDS, UNATTENDED_TOOLS, unattendedTools } from '../src/agent-tools';

const fake = join(import.meta.dirname, 'fixtures/fake-agent.mjs');
const log = pino({ level: 'silent' });
type Received = { method?: string; params?: Record<string, unknown>; permissions?: { outcome: { outcome: string; optionId?: string } }[]; env?: string[]; pid?: number; at?: number; working?: boolean; ignored?: string };

/** How long an agent that will never answer is waited for: long enough for its process to have started on a busy machine. */
const SILENT_MS = 3_000;

const links: AgentLink[] = [];
function start(mode = 'http', more: { claude?: boolean; answerMs?: number; turnMs?: number; cancelMs?: number; killMs?: number; maxSessions?: number; env?: NodeJS.ProcessEnv } = {}) {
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
    cancelMs: more.cancelMs,
    killMs: more.killMs,
    maxSessions: more.maxSessions,
    env: more.env ?? { PATH: process.env.PATH },
  });
  links.push(link);
  const received = (): Received[] => (existsSync(record) ? readFileSync(record, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Received) : []);
  const until = async (done: () => boolean) => {
    for (let i = 0; i < 1200 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 25));
  };
  const finished = (count: number) => until(() => said.filter((line) => line.startsWith('Your agent finished') || line.startsWith('Your agent could not finish')).length >= count);
  /** One a start: the processes the agent was started as. */
  const pids = () => received().flatMap((message) => (message.env && message.pid ? [message.pid] : []));
  return { link, received, said, finished, until, pids };
}
afterEach(() => {
  for (const link of links.splice(0)) void link.close();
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

  it('cancels a request that runs past its time, and the project goes on once the turn has ended', async () => {
    const { link, received, said, finished, pids } = start('endless', { turnMs: 300 });
    expect(await link.send({ text: 'stuck forever', project: 'a' })).toEqual({ t: 'sent' });
    expect(await link.send({ text: 'second', project: 'a' })).toEqual({ t: 'sent' });
    await finished(1);
    expect(said).toContain('Your agent took longer than 1 second on "a". It was cancelled.');
    const messages = received();
    const stuckPrompt = messages.find((message) => message.method === 'session/prompt' && (message.params?.prompt as { text: string }[])[0]?.text === 'stuck forever');
    const cancel = messages.find((message) => message.method === 'session/cancel');
    const second = messages.find((message) => message.method === 'session/prompt' && (message.params?.prompt as { text: string }[])[0]?.text === 'second');
    expect(cancel?.params).toEqual({ sessionId: stuckPrompt?.params?.sessionId });
    // The next request was sent only after the turn was cancelled, to the same agent.
    expect(second!.at!).toBeGreaterThanOrEqual(cancel!.at!);
    expect(pids()).toHaveLength(1);
  });

  it('stops an agent that goes on past a cancel, before the next request starts', async () => {
    const { link, received, said, finished, pids, until } = start('deaf', { turnMs: 300, cancelMs: 300, killMs: 300 });
    expect(await link.send({ text: 'stuck forever', project: 'a' })).toEqual({ t: 'sent' });
    expect(await link.send({ text: 'second', project: 'a' })).toEqual({ t: 'sent' });
    await finished(1);
    expect(said).toContain('Your agent took longer than 1 second on "a". It did not stop when asked, so your agent was stopped, with any other requests it was working on. The next request starts it again.');
    // The first process ignored the cancel and SIGTERM, was killed, and was gone before the second request reached a new one.
    const [first, again] = pids();
    expect(again).toBeDefined();
    expect(again).not.toBe(first);
    expect(running(first!)).toBe(false);
    const messages = received();
    expect(messages.some((message) => message.pid === first && message.ignored === 'SIGTERM')).toBe(true);
    const lastWork = Math.max(...messages.filter((message) => message.pid === first && message.working).map((message) => message.at!));
    const second = messages.find((message) => message.method === 'session/prompt' && (message.params?.prompt as { text: string }[])[0]?.text === 'second');
    expect(second?.pid).toBe(again);
    expect(second!.at!).toBeGreaterThan(lastWork);
    // And the project takes requests again.
    expect(await link.send({ text: 'third', project: 'a' })).toEqual({ t: 'sent' });
    await until(() => said.filter((line) => line.startsWith('Your agent finished')).length >= 2);
    expect(said.filter((line) => line.startsWith('Your agent finished'))).toHaveLength(2);
  });

  it('makes room for a new project by closing the idle session used least lately', async () => {
    const { link, received, said, finished } = start('closable', { maxSessions: 2 });
    const promptOf = (text: string) => received().find((message) => message.method === 'session/prompt' && (message.params?.prompt as { text: string }[])[0]?.text === text);
    await link.send({ text: 'one', project: 'a' });
    await finished(1);
    await link.send({ text: 'two', project: 'b' });
    await finished(2);
    // "a" again: now "b" is the one used least lately.
    await link.send({ text: 'three', project: 'a' });
    await finished(3);
    expect(await link.send({ text: 'four', project: 'c' })).toEqual({ t: 'sent' });
    await finished(4);
    const closes = received().filter((message) => message.method === 'session/close');
    expect(closes.map((message) => message.params)).toEqual([{ sessionId: promptOf('two')?.params?.sessionId }]);
    // "a" kept its session.
    expect(promptOf('three')?.params?.sessionId).toBe(promptOf('one')?.params?.sessionId);
    expect(said.filter((line) => line.startsWith('Your agent finished'))).toHaveLength(4);
  });

  it('sends no session/close to an agent that does not offer it, and still makes room', async () => {
    const { link, received, finished } = start('http', { maxSessions: 1 });
    await link.send({ text: 'one', project: 'a' });
    await finished(1);
    expect(await link.send({ text: 'two', project: 'b' })).toEqual({ t: 'sent' });
    await finished(2);
    expect(received().filter((message) => message.method === 'session/close')).toEqual([]);
    expect(received().filter((message) => message.method === 'session/new')).toHaveLength(2);
  });

  it('refuses a new project only while every session is at work', async () => {
    const { link, received } = start('endless', { maxSessions: 1, turnMs: 60_000 });
    expect(await link.send({ text: 'stuck', project: 'a' })).toEqual({ t: 'sent' });
    expect(await link.send({ text: 'next', project: 'b' })).toEqual({ t: 'busy', message: 'Your agent is working on 1 project at once. Send this one when it has finished one.' });
    expect(received().filter((message) => message.method === 'session/close')).toEqual([]);
  });

  it('ends a request whose prompt the agent refuses, and goes on to the next', async () => {
    const { link, said, finished } = start('failing-prompt');
    await link.send({ text: 'first', project: 'a' });
    await link.send({ text: 'second', project: 'a' });
    await finished(2);
    expect(said.filter((line) => line.startsWith('Your agent could not finish'))).toHaveLength(2);
  });

  it('shows the agent’s own stop reason and its own error without control or direction characters', async () => {
    const rude = start('rude');
    await rude.link.send({ text: 'hello', project: 'a' });
    await rude.until(() => rude.said.some((line) => line.startsWith('Your agent stopped on')));
    expect(rude.said).toContain('Your agent stopped on "a" ([2J [1;1Hmax_tokens FAKE LINE).');
    // What the route answers the browser with, and the window prints for a request that is sent again.
    expect(await start('rude-start').link.send({ text: 'hello' })).toEqual({ t: 'failed', message: '[2J [1;1Hmax_tokens FAKE LINE' });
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
    const silent = start('silent', { answerMs: SILENT_MS });
    const first: SendResult = await silent.link.send({ text: 'hello' });
    expect(first).toEqual({ t: 'failed', message: 'Your agent (fake) did not answer within 3 seconds.' });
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
    void slow.link.close();
    await slow.until(() => !running(pid!));
    expect(running(pid!)).toBe(false);
    expect((await pending).t).toBe('failed');
  });

  it('has stopped the agent by the time close() returns, even one that ignores the request to stop', async () => {
    const { link, received, until, pids } = start('deaf', { killMs: 200 });
    await link.send({ text: 'stuck', project: 'a' });
    await until(() => received().some((message) => message.working));
    const [pid] = pids();
    expect(running(pid!)).toBe(true);
    // npm start waits for this before it exits, so the agent cannot be left running behind it.
    await link.close();
    expect(running(pid!)).toBe(false);
    expect(received().some((message) => message.ignored === 'SIGTERM')).toBe(true);
  });

  it('stops an agent that never opens a session', async () => {
    const { link, until, pids } = start('no-session', { answerMs: SILENT_MS });
    const result = await link.send({ text: 'hello', project: 'a' });
    expect(result).toEqual({ t: 'failed', message: 'Your agent (fake) did not open a session within 3 seconds.' });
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

  it('refuses a call the agent marks as running a command, whatever its title', () => {
    expect(answer({ title: 'contentskills_get_project' })).toEqual(allowed);
    expect(answer({ title: 'contentskills_get_project', kind: 'execute' })).toEqual(refused);
    expect(answer({ title: 'contentskills_get_project', kind: 'read' })).toEqual(allowed);
  });

  it('keeps a theme’s code out of unattended sessions: a theme is shared by every project that uses it', () => {
    for (const name of ['contentskills_save_piece', 'contentskills_save_shader', 'contentskills_save_lottie']) {
      expect(answer({ title: name })).toEqual(refused);
      expect(ATTENDED_ONLY_TOOLS).toContain(name);
    }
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
    const names = [...localTools, ...tools].map((tool) => tool.name);
    const unclassified = names.filter((name) => UNATTENDED_TOOLS.includes(name) === ATTENDED_ONLY_TOOLS.includes(name));
    // A new tool goes in UNATTENDED_TOOLS or ATTENDED_ONLY_TOOLS (src/agent-tools.ts), once someone has decided which.
    expect(unclassified).toEqual([]);
    expect([...UNATTENDED_TOOLS, ...ATTENDED_ONLY_TOOLS].filter((name) => !names.includes(name))).toEqual([]);
  });

  it('keeps out what runs in ContentSkills’ own process, deletes, or changes settings', () => {
    for (const name of ['contentskills_save_theme_python', 'contentskills_add_theme_file', 'contentskills_save_theme_kit', 'contentskills_delete_project', 'contentskills_update_project', 'contentskills_update_settings']) expect(UNATTENDED_TOOLS).not.toContain(name);
  });

  it('switches off Claude Code’s own tools and the person’s own settings', () => {
    expect(CLAUDE_SESSION_OPTIONS).toMatchObject({ tools: [], settingSources: [], strictMcpConfig: true, allowDangerouslySkipPermissions: false });
  });
});

describe('a tool title the agent wrote', () => {
  it('is printed without control or direction characters, and cut short', () => {
    expect(shownTitle('\u001b[2J\u001b[1;1Hcontentskills_get_project\u202eevil\r\nFAKE')).toBe('[2J [1;1Hcontentskills_get_project evil FAKE');
    expect(shownTitle('x'.repeat(200))).toHaveLength(80);
    expect(shownTitle('\u0007')).toBe('a tool');
    expect(shownTitle(undefined)).toBe('a tool');
  });
});

describe('the job tool an unattended session gets', () => {
  const startJob = unattendedTools([...localTools, ...tools]).find((tool) => tool.name === 'contentskills_start_job')!;
  /** The API the tool calls, recording what it was asked: it answers every call with a refusal, which is enough here. */
  const api = () => {
    const asked: unknown[] = [];
    const context = { webUrl: 'http://localhost:3000', api: { jobs: { start: async (request: unknown) => (asked.push(request), { ok: false, error: { code: 'stub', message: 'stub' } }) } } } as unknown as ToolContext;
    return { asked, context };
  };

  it('is offered with every allowed tool and nothing else', () => {
    expect(unattendedTools([...localTools, ...tools]).map((tool) => tool.name).sort()).toEqual([...UNATTENDED_TOOLS].sort());
  });

  it('takes only the kinds a note needs, and no web address', () => {
    for (const kind of UNATTENDED_JOB_KINDS) expect(Value.Check(startJob.input, { name: 'p', kind }), kind).toBe(true);
    for (const kind of ['clip', 'style', 'template', 'draft', 'cut', 'voice', 'example', 'thumbnails']) expect(Value.Check(startJob.input, { name: 'p', kind }), kind).toBe(false);
    expect(Value.Check(startJob.input, { name: 'p', kind: 'make', url: 'https://example.com' })).toBe(false);
  });

  it('refuses a clip or a web address even past the schema, before the API is asked', async () => {
    const { asked, context } = api();
    await expect(startJob.run({ name: 'p', kind: 'clip', url: 'https://example.com' }, context)).rejects.toThrow(ToolError);
    await expect(startJob.run({ name: 'p', kind: 'style', reel: 'assets/reel.mp4' }, context)).rejects.toThrow('a job may only be one of');
    await expect(startJob.run({ name: 'p', kind: 'make', url: 'https://example.com' }, context)).rejects.toThrow('may not open a web address');
    expect(asked).toEqual([]);
    await expect(startJob.run({ name: 'p', kind: 'make' }, context)).rejects.toThrow('stub');
    expect(asked).toEqual([{ params: { name: 'p' }, body: { kind: 'make' } }]);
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
    expect(agentCommand('uv run my_agent.py')?.label).toBe('my_agent');
    expect(agentCommand('npx @zed-industries/codex-acp')?.label).toBe('codex-acp');
    // A word after a flag may be the flag's value, a token or a file: never shown.
    expect(agentCommand('npx --token s3cret my-agent')?.label).toBe('npx');
    expect(agentCommand('node --env-file .env agent.mjs')?.label).toBe('node');
    expect(agentCommand('npx -y @zed-industries/codex-acp')?.label).toBe('npx');
    expect(agentCommand('uv run --with s3cret agent.py')?.label).toBe('uv');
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
  const stub = (result: SendResult): AgentLink => ({ label: 'Claude Code', ownToolsOff: true, send: async () => result, close: async () => {} });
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
    // Nothing shorter, longer or nearly right is the person's token.
    for (const near of ['user-toke', 'user-token ', 'user-tokem', 'USER-TOKEN', 'user-tokenuser-token']) expect((await post(stub({ t: 'sent' }), near)).status, near).toBe(401);
  });

  it('says what to run when the agent named cannot run yet (409)', async () => {
    const app = Fastify();
    registerAgentRoute(app, { agent: null, notReady: "Claude Code's connection to ContentSkills is not installed. Run: npm run setup -- --agent", userToken });
    const response = await app.inject({ method: 'POST', url: '/local/agent/requests', headers: { authorization: `Bearer ${userToken}` }, payload: { text: 'hi' } });
    await app.close();
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ code: 'no_agent', message: "Claude Code's connection to ContentSkills is not installed. Run: npm run setup -- --agent" });
  });

  it('is offered on a person’s own computer and nowhere else, and says so to the person who asks', async () => {
    expect(agentNotOffered(loadLocalConfig({}))).toBe('');
    expect(agentNotOffered(loadLocalConfig({ WEB_PORT: '3100', CONTENTSKILLS_ALLOWED_HOSTS: 'localhost' }))).toBe('');
    const reachedFromElsewhere = [
      { WEB_PUBLIC_URL: 'https://studio.example', API_PUBLIC_URL: 'https://api.studio.example', PREVIEW_PUBLIC_URL: 'https://preview.studio.example' },
      { MCP_PUBLIC_URL: 'https://mcp.studio.example' },
      { CONTENTSKILLS_ALLOWED_HOSTS: 'studio.example' },
    ];
    for (const settings of reachedFromElsewhere) {
      const why = agentNotOffered(loadLocalConfig(settings));
      expect(why, JSON.stringify(settings)).toMatch(/^CONTENTSKILLS_AGENT works on your own computer only/);
      // The route is still there, behind the same checks, and answers the person with the reason. Nothing is started.
      const app = Fastify();
      registerAgentRoute(app, { agent: null, notReady: why, userToken });
      const response = await app.inject({ method: 'POST', url: '/local/agent/requests', headers: { authorization: `Bearer ${userToken}` }, payload: { text: 'hi' } });
      await app.close();
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ code: 'no_agent', message: why });
    }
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
