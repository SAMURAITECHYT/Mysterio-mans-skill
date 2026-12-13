// The person's own agent, reached over the Agent Client Protocol (https://agentclientprotocol.com).
//
// On this computer the web app can hand a request ("apply my note n3") straight to an agent instead of copying it for
// the person to paste. The agent is a program that speaks ACP on its standard input and output, named by
// CONTENTSKILLS_AGENT when ContentSkills starts (`claude` for Claude Code). Unset, nothing here runs and the web app
// copies the request as before.
//
// The agent gets this install's agent server and nothing else of this computer: its sessions are told to use only the
// ContentSkills tools, and any other tool it asks to use is refused. It acts as this install's agent, so what only the
// person may do (approve a storyboard, finish a video) stays theirs.
import * as acp from '@agentclientprotocol/sdk';
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { Readable, Writable } from 'node:stream';
import type { Logger } from 'pino';

/** The MCP server name the agent knows ContentSkills by: its tools are `mcp__contentskills__…` in Claude Code. */
export const SERVER_NAME = 'contentskills';
/** What `CONTENTSKILLS_AGENT=claude` starts: Claude Code, through its ACP adapter. */
export const CLAUDE_ACP = ['npx', '-y', '@agentclientprotocol/claude-agent-acp@0.117.1'];
/** Requests waiting for one project's session, beyond the one it is working on. */
const MAX_WAITING = 5;
/** Sessions kept open at once, one a project (and one for the Studio). */
const MAX_SESSIONS = 20;

/** The command line CONTENTSKILLS_AGENT names, as an argument list. Null when it is unset. */
export function agentCommand(value: string | undefined): string[] | null {
  const text = value?.trim() ?? '';
  if (!text) return null;
  if (text === 'claude') return CLAUDE_ACP;
  return text.split(/\s+/);
}

export type SendResult = { t: 'sent' } | { t: 'busy'; message: string } | { t: 'failed'; message: string };

export interface AgentLink {
  /** The command that starts the agent, for messages. */
  readonly command: string;
  /** Hands a request to the agent, in the session kept for this project. Resolves once the agent has it, not when it is done. */
  send(request: { text: string; project?: string }): Promise<SendResult>;
  close(): void;
}

interface Session {
  active: acp.ActiveSession;
  /** The end of this session's line of prompts: each waits for the one before. */
  tail: Promise<void>;
  waiting: number;
}

interface Connection {
  child: ChildProcess;
  agent: acp.ClientContext;
  sessions: Map<string, Promise<Session>>;
}

/** True when a permission request is for one of the ContentSkills tools, as an agent reports its MCP tools. */
export function isContentSkillsTool(toolCall: acp.ToolCallUpdate): boolean {
  // Claude Code's adapter names the server and the tool in _meta; other agents put the tool's name in the title.
  const meta = (toolCall._meta as { claudeCode?: { toolName?: unknown; mcpServer?: { name?: unknown } } } | null | undefined)?.claudeCode;
  if (meta?.mcpServer?.name === SERVER_NAME) return true;
  if (typeof meta?.toolName === 'string') return meta.toolName.startsWith(`mcp__${SERVER_NAME}__`);
  return /^(mcp__contentskills__|contentskills_)\w+/.test(toolCall.title ?? '');
}

/** The answer to a permission request: allow a ContentSkills tool once, refuse anything else. */
export function answerPermission(request: acp.RequestPermissionRequest): acp.RequestPermissionResponse {
  const wanted = isContentSkillsTool(request.toolCall) ? 'allow_once' : 'reject_once';
  const option = request.options.find((candidate) => candidate.kind === wanted);
  return { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } };
}

export function makeAgentLink(options: { command: string[]; cwd: string; mcpUrl: string; log: Logger; say: (text: string) => void }): AgentLink {
  const [program, ...args] = options.command;
  if (!program) throw new Error('CONTENTSKILLS_AGENT names no program.');
  const command = options.command.join(' ');
  let connection: Promise<Connection> | null = null;
  let closed = false;

  const connect = async (): Promise<Connection> => {
    mkdirSync(options.cwd, { recursive: true });
    // An argument list from this computer's own settings, never a shell string; npx needs a shell on Windows only.
    const child = spawn(program, args, { cwd: options.cwd, stdio: ['pipe', 'pipe', 'pipe'], shell: process.platform === 'win32', env: process.env });
    const stderr: string[] = [];
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim();
      if (!text) return;
      stderr.push(text);
      if (stderr.length > 20) stderr.shift();
      options.log.debug({ agent: text }, 'agent');
    });
    const started = new Promise<never>((_, reject) => {
      child.once('error', (error) => reject(new Error(`Could not start your agent (${command}): ${error.message}`)));
      child.once('exit', (code) => reject(new Error(`Your agent (${command}) stopped as it started${code === null ? '' : ` (exit ${code})`}. ${stderr.slice(-3).join(' ')}`.trim())));
    });
    started.catch(() => {});
    child.once('exit', () => {
      connection = null;
      if (!closed) options.say('Your agent stopped. It starts again with the next request.');
    });
    if (!child.stdin || !child.stdout) throw new Error('Could not talk to your agent.');
    const stream = acp.ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>);
    const link = acp
      .client({ name: 'contentskills' })
      .onRequest(acp.methods.client.session.requestPermission, ({ params }) => {
        if (!isContentSkillsTool(params.toolCall)) options.say(`Refused your agent "${params.toolCall.title ?? 'a tool'}": here it may use only the ContentSkills tools.`);
        return answerPermission(params);
      })
      .connect(stream);
    const agent = link.agent;
    const init = await Promise.race([
      agent.request(acp.methods.agent.initialize, {
        protocolVersion: acp.PROTOCOL_VERSION,
        // It gets no files and no terminal of this computer from us: the ContentSkills tools are all it needs.
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'contentskills', version: '0.1.0' },
      }),
      started,
    ]);
    if (!init.agentCapabilities?.mcpCapabilities?.http) {
      child.kill();
      throw new Error(`Your agent (${command}) cannot use an MCP server over HTTP, which is how it reaches ContentSkills. Use an agent that can, such as CONTENTSKILLS_AGENT=claude.`);
    }
    return { child, agent, sessions: new Map() };
  };

  const sessionFor = (current: Connection, key: string): Promise<Session> => {
    const known = current.sessions.get(key);
    if (known) return known;
    const made = current.agent
      .buildSession({
        cwd: options.cwd,
        mcpServers: [{ type: 'http', name: SERVER_NAME, url: options.mcpUrl, headers: [] }],
        // Claude Code: none of its own tools (no shell, no files), and the ContentSkills ones without asking each time.
        _meta: { claudeCode: { options: { tools: [], allowedTools: [`mcp__${SERVER_NAME}`] } } },
      })
      .start()
      .then((active): Session => ({ active, tail: Promise.resolve(), waiting: 0 }));
    made.catch(() => current.sessions.delete(key));
    current.sessions.set(key, made);
    return made;
  };

  const run = async (session: Session, text: string, key: string) => {
    const what = text.length > 70 ? `${text.slice(0, 70)}…` : text;
    options.say(`Your agent is working on ${key === 'studio' ? 'a Studio request' : `"${key}"`}: ${what}`);
    void session.active.prompt(text);
    for (;;) {
      const message = await session.active.nextUpdate();
      if (message.kind === 'stop') {
        options.say(message.stopReason === 'end_turn' ? `Your agent finished ${key === 'studio' ? 'the Studio request' : `on "${key}"`}.` : `Your agent stopped on "${key}" (${message.stopReason}).`);
        return;
      }
      const { update } = message;
      if (update.sessionUpdate === 'tool_call') options.log.info({ project: key, tool: update.title }, 'agent tool call');
    }
  };

  return {
    command,
    async send({ text, project }) {
      if (closed) return { t: 'failed', message: 'ContentSkills is stopping.' };
      const key = project ?? 'studio';
      try {
        connection ??= connect();
        const current = await connection.catch((error: unknown) => {
          connection = null;
          throw error;
        });
        if (!current.sessions.has(key) && current.sessions.size >= MAX_SESSIONS) return { t: 'busy', message: `Your agent has ${MAX_SESSIONS} projects open. Start ContentSkills again to begin afresh.` };
        const session = await sessionFor(current, key);
        if (session.waiting >= MAX_WAITING) return { t: 'busy', message: `Your agent already has ${MAX_WAITING} requests waiting on this project. Send this one when it has done some.` };
        session.waiting += 1;
        session.tail = session.tail.then(async () => {
          session.waiting -= 1;
          try {
            await run(session, text, key);
          } catch (error) {
            options.say(`Your agent could not finish a request on "${key}": ${(error as Error).message}`);
            options.log.warn({ err: error, project: key }, 'agent request failed');
          }
        });
        return { t: 'sent' };
      } catch (error) {
        options.log.warn({ err: error }, 'agent could not be reached');
        return { t: 'failed', message: (error as Error).message };
      }
    },
    close() {
      closed = true;
      void connection?.then((current) => current.child.kill()).catch(() => {});
    },
  };
}
