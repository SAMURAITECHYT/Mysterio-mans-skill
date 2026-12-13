import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { agentCommand, answerPermission, CLAUDE_ACP, makeAgentLink, type AgentLink } from '../src/agent';

const fake = join(import.meta.dirname, 'fixtures/fake-agent.mjs');
const log = pino({ level: 'silent' });
type Received = { method?: string; params?: Record<string, unknown>; permissions?: { outcome: { outcome: string; optionId?: string } }[] };

const links: AgentLink[] = [];
function start(mode = 'http') {
  const dir = mkdtempSync(join(tmpdir(), 'cs-agent-'));
  const record = join(dir, 'received.jsonl');
  const said: string[] = [];
  const link = makeAgentLink({ command: [process.execPath, fake, record, mode], cwd: join(dir, 'cwd'), mcpUrl: 'http://localhost:4100/mcp', log, say: (text) => said.push(text) });
  links.push(link);
  const received = (): Received[] => (existsSync(record) ? readFileSync(record, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Received) : []);
  const finished = async (count: number) => {
    for (let i = 0; i < 200 && said.filter((line) => line.startsWith('Your agent finished')).length < count; i++) await new Promise((resolve) => setTimeout(resolve, 25));
  };
  return { link, received, said, finished };
}
afterEach(() => {
  for (const link of links.splice(0)) link.close();
});

describe('the agent link', () => {
  it('gives the agent the ContentSkills server alone, sends the request, and allows only ContentSkills tools', async () => {
    const { link, received, finished } = start();
    expect(await link.send({ text: 'Apply my video note n3', project: 'my-video' })).toEqual({ t: 'sent' });
    await finished(1);
    const messages = received();
    const session = messages.find((message) => message.method === 'session/new')?.params;
    expect(session?.mcpServers).toEqual([{ type: 'http', name: 'contentskills', url: 'http://localhost:4100/mcp', headers: [] }]);
    expect(session?._meta).toEqual({ claudeCode: { options: { tools: [], allowedTools: ['mcp__contentskills'] } } });
    const prompt = messages.find((message) => message.method === 'session/prompt')?.params;
    expect(prompt?.prompt).toEqual([{ type: 'text', text: 'Apply my video note n3' }]);
    const [mcp, shell] = messages.find((message) => message.permissions)?.permissions ?? [];
    expect(mcp?.outcome).toEqual({ outcome: 'selected', optionId: 'yes' });
    expect(shell?.outcome).toEqual({ outcome: 'selected', optionId: 'no' });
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

  it('says so when the agent cannot reach an MCP server over HTTP', async () => {
    const { link } = start('no-http');
    const result = await link.send({ text: 'hello' });
    expect(result.t).toBe('failed');
    expect(result.t === 'failed' && result.message).toMatch(/cannot use an MCP server over HTTP/);
  });

  it('says so when the agent cannot be started', async () => {
    const link = makeAgentLink({ command: ['contentskills-no-such-agent'], cwd: mkdtempSync(join(tmpdir(), 'cs-agent-')), mcpUrl: 'http://localhost:4100/mcp', log, say: () => {} });
    links.push(link);
    const result = await link.send({ text: 'hello' });
    expect(result.t).toBe('failed');
  });
});

describe('permissions', () => {
  const options = [
    { optionId: 'a', name: 'Allow', kind: 'allow_once' as const },
    { optionId: 'r', name: 'Reject', kind: 'reject_once' as const },
  ];
  const answer = (toolCall: Record<string, unknown>) => answerPermission({ sessionId: 's', toolCall: { toolCallId: 't', ...toolCall }, options }).outcome;

  it('trusts the server Claude Code names over the title', () => {
    expect(answer({ title: 'contentskills_start_job', _meta: { claudeCode: { toolName: 'Bash' } } })).toEqual({ outcome: 'selected', optionId: 'r' });
    expect(answer({ title: 'anything', _meta: { claudeCode: { toolName: 'mcp__contentskills__contentskills_start_job', mcpServer: { name: 'contentskills' } } } })).toEqual({ outcome: 'selected', optionId: 'a' });
    expect(answer({ title: 'x', _meta: { claudeCode: { toolName: 'mcp__other__x', mcpServer: { name: 'other' } } } })).toEqual({ outcome: 'selected', optionId: 'r' });
  });

  it('cancels when there is no option to refuse with', () => {
    expect(answerPermission({ sessionId: 's', toolCall: { toolCallId: 't', title: 'Bash' }, options: [options[0]!] }).outcome).toEqual({ outcome: 'cancelled' });
  });
});

describe('CONTENTSKILLS_AGENT', () => {
  it('reads a name or a command line', () => {
    expect(agentCommand(undefined)).toBeNull();
    expect(agentCommand('  ')).toBeNull();
    expect(agentCommand('claude')).toEqual(CLAUDE_ACP);
    expect(agentCommand('gemini --experimental-acp')).toEqual(['gemini', '--experimental-acp']);
  });
});
