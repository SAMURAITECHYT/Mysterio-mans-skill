// The person's own agent, reached over the Agent Client Protocol (https://agentclientprotocol.com).
//
// On this computer the web app can hand a request ("apply my note n3") straight to an agent instead of copying it for
// the person to paste. The agent is a program that speaks ACP on its standard input and output, named by
// CONTENTSKILLS_AGENT when ContentSkills starts (`claude` for Claude Code, whose adapter `npm run setup -- --agent`
// installs). Unset, nothing here runs and the web app copies the request as before.
//
// What the agent may do in these sessions, which nobody watches:
// - ContentSkills: only the tools in ./agent-tools.ts. Its sessions are served by an MCP server that offers nothing
//   else, so this holds for any agent, in any permission mode.
// - Its own tools (files, shell, web): Claude Code's are switched off when the session starts, with the person's own
//   settings, hooks and other MCP servers left out. Another agent's are limited only by the permission requests it
//   chooses to send, and those are judged by the name it gives each tool: one that names a shell command after a
//   ContentSkills tool, or never asks, is not stopped here. Only an agent the person trusts belongs here; the startup
//   lines and the guide say so.
// - What only the person may do (approve a storyboard, finish a video) stays theirs: the agent acts as this install's agent.
import * as acp from '@agentclientprotocol/sdk';
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable, Writable } from 'node:stream';
import type { Logger } from 'pino';
import { isUnattendedTool } from './agent-tools';

/** The MCP server name the agent knows ContentSkills by: its tools are `mcp__contentskills__…` in Claude Code. */
export const SERVER_NAME = 'contentskills';
/** Requests waiting for one project's session, beyond the one it is working on. */
const MAX_WAITING = 5;
/** Sessions kept open at once, one a project (and one for the Studio). A new one past it closes the idle one used least lately. */
const MAX_SESSIONS = 20;
/** How long the agent has to answer `initialize`, and to open a session. */
const ANSWER_MS = 60_000;
/** How long one request may take. Past it the turn is cancelled. */
const TURN_MS = 30 * 60_000;
/** How long the agent has to end a turn once it is cancelled. Past it, its process is stopped. */
const CANCEL_MS = 10_000;
/** How long a process asked to stop has before it is killed. */
const KILL_MS = 5_000;
/**
 * Claude Code's ACP adapter is installed apart from this package, by `npm run setup -- --agent`, from the lock file in
 * this folder: only the people who turn the agent on download it (it is large).
 */
export const ADAPTER_DIR = fileURLToPath(new URL('../agent-adapter/', import.meta.url));
const ADAPTER = '@agentclientprotocol/claude-agent-acp';

/** The agent CONTENTSKILLS_AGENT names: the command that starts it, a name for messages, and whether it is Claude Code. */
export interface AgentCommand {
  argv: string[];
  label: string;
  claude: boolean;
}

/**
 * Claude Code, through its ACP adapter: the version this folder's package.json locks, installed in this folder alone
 * (never one found further up), run by this Node, with no shell and no download.
 */
function claudeAdapter(dir: string): string[] {
  const wanted = (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }).dependencies[ADAPTER];
  const installed = join(dir, 'node_modules', ADAPTER);
  const version = existsSync(join(installed, 'package.json')) ? (JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')) as { version?: string }).version : undefined;
  const entry = join(installed, 'dist/index.js');
  if (version !== wanted || !existsSync(entry)) {
    throw new Error(`Claude Code's connection to ContentSkills is ${version ? 'out of date' : 'not installed'}. Run: npm run setup -- --agent`);
  }
  return [process.execPath, entry];
}

/**
 * Splits a command line into words, as a shell would: quotes ("…" or '…') keep spaces inside a word, also when they
 * begin partway through it (--flag="a b"). No escapes: Windows paths keep their backslashes.
 */
export function splitCommandLine(text: string): string[] {
  const words: string[] = [];
  let word = '';
  let inWord = false;
  let quote: '"' | "'" | null = null;
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = null;
      else word += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      inWord = true;
    } else if (/\s/.test(char)) {
      if (inWord) words.push(word);
      word = '';
      inWord = false;
    } else {
      word += char;
      inWord = true;
    }
  }
  if (inWord) words.push(word);
  return words;
}

/** Programs that run the agent rather than being it: `node agent.js` is called "agent", not "node". */
const RUNNERS = new Set(['node', 'nodejs', 'bun', 'bunx', 'deno', 'npx', 'pnpm', 'pnpx', 'yarn', 'python', 'python3', 'uv', 'uvx', 'pipx']);

/** The last part of a path, whichever slashes it uses: a Windows path is read the same on any computer. */
const lastPart = (path: string) => path.split(/[\\/]/).pop() ?? path;

/**
 * The name messages and the web app use for an agent: the name given, else the program, or the script a runner runs
 * when it comes straight after the runner (`node agent.mjs`, `uv run agent.py`). Never a word after a flag, which may
 * be that flag's value (`npx --token s3cret agent`): then it is the runner's own name.
 */
function agentLabel(argv: string[], name: string | undefined): string {
  // Shown in the page and in messages: one short line of plain text.
  const given = name?.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
  if (given) return given;
  const program = lastPart(argv[0] ?? '').replace(/\.(exe|cmd|bat)$/i, '');
  if (!RUNNERS.has(program.toLowerCase())) return program;
  let at = 1;
  while (['run', 'dlx', 'exec', 'tool'].includes(argv[at] ?? '')) at += 1;
  const target = argv[at]?.startsWith('-') ? undefined : argv[at];
  return target ? lastPart(target).replace(/^@[^/]+\//, '').replace(/\.(m?js|cjs|ts|py)$/, '') || program : program;
}

/**
 * The agent CONTENTSKILLS_AGENT names. Null when it is unset. Throws, with what to run, when it is `claude` and the
 * adapter is not installed. `name` (CONTENTSKILLS_AGENT_NAME) is what the page and messages call it.
 */
export function agentCommand(value: string | undefined, options: { name?: string; adapterDir?: string } = {}): AgentCommand | null {
  const text = value?.trim() ?? '';
  if (!text) return null;
  if (text === 'claude') return { argv: claudeAdapter(options.adapterDir ?? ADAPTER_DIR), label: agentLabel([], options.name) || 'Claude Code', claude: true };
  const argv = splitCommandLine(text);
  return { argv, label: agentLabel(argv, options.name) || text, claude: false };
}

/** What the agent's process gets of this one's environment: what a program needs to run, and its own sign-in. */
const PASSED = new Set([
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TERM', 'TMPDIR', 'TZ',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'XDG_RUNTIME_DIR',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE',
  // Windows
  'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'PATHEXT', 'USERPROFILE', 'USERNAME', 'APPDATA', 'LOCALAPPDATA',
  'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'TEMP', 'TMP', 'HOMEDRIVE', 'HOMEPATH',
]);
const PASSED_PREFIXES = ['LC_'];
/** Claude Code's own sign-in and settings: for Claude Code only, never another agent. */
const CLAUDE_PREFIXES = ['ANTHROPIC_', 'CLAUDE_CODE_', 'CLAUDE_CONFIG_DIR'];

/**
 * The agent's environment: never all of this process's, which may hold keys ContentSkills uses. Anything more the agent
 * needs (a Bedrock or Vertex sign-in, another agent's API key) is named in CONTENTSKILLS_AGENT_ENV, comma-separated.
 */
export function agentEnv(source: NodeJS.ProcessEnv = process.env, claude = false): NodeJS.ProcessEnv {
  const extra = new Set((source.CONTENTSKILLS_AGENT_ENV ?? '').split(',').map((name) => name.trim().toUpperCase()).filter(Boolean));
  const prefixes = claude ? [...PASSED_PREFIXES, ...CLAUDE_PREFIXES] : PASSED_PREFIXES;
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(source)) {
    // Windows names are case-insensitive (Path, SystemRoot); elsewhere they are compared as written, upper case.
    const key = process.platform === 'win32' ? name.toUpperCase() : name;
    if (value !== undefined && (PASSED.has(key) || extra.has(key) || prefixes.some((prefix) => key.startsWith(prefix)))) env[name] = value;
  }
  return env;
}

export type SendResult = { t: 'sent' } | { t: 'busy'; message: string } | { t: 'failed'; message: string };

export interface AgentLink {
  /** The agent's name, for messages: "Claude Code", or the program CONTENTSKILLS_AGENT names (never its arguments). */
  readonly label: string;
  /** False for an agent other than Claude Code: its own tools are limited only by the permission requests it sends. */
  readonly ownToolsOff: boolean;
  /** Hands a request to the agent, in the session kept for this project. Resolves once the agent has it, not when it is done. */
  send(request: { text: string; project?: string }): Promise<SendResult>;
  /** Stops the agent. Resolves once its process has gone: one that ignores the request is killed after KILL_MS. */
  close(): Promise<void>;
}

interface Session {
  /** The project it is for, or "studio". */
  key: string;
  active: acp.ActiveSession;
  /** The promise the session map holds for it, so a stopped session is dropped only if it is still the current one. */
  made: Promise<Session>;
  /** Set when the agent's process was stopped under it: requests still queued on it go to a new session instead. */
  stopped: boolean;
  /** The end of this session's line of prompts: each waits for the one before. */
  tail: Promise<void>;
  waiting: number;
  /** True while a request of its own is with the agent. */
  running: boolean;
}

interface Connection {
  agent: acp.ClientContext;
  process: ChildProcess;
  sessions: Map<string, Promise<Session>>;
  /** Every session open on this process, least lately used first, so all can be marked when it is stopped. */
  all: Set<Session>;
  /** The agent can close a session (`session/close`), so one dropped at the limit frees what it held there too. */
  canClose: boolean;
}

/** True when a permission request is for a ContentSkills tool an unattended session may use, named exactly. */
export function isAllowedTool(toolCall: acp.ToolCallUpdate): boolean {
  // Claude Code's adapter names the server and the tool in _meta; other agents put the tool's name in the title.
  const meta = (toolCall._meta as { claudeCode?: { toolName?: unknown; mcpServer?: { name?: unknown } } } | null | undefined)?.claudeCode;
  if (meta) {
    const server = meta.mcpServer?.name;
    return (server === undefined || server === SERVER_NAME) && typeof meta.toolName === 'string' && meta.toolName.startsWith(`mcp__${SERVER_NAME}__`) && isUnattendedTool(meta.toolName);
  }
  // Without _meta all there is to go on is what the agent says about its own call: a title that is exactly an allowed
  // tool's name, and never one it marks as running a command.
  return toolCall.kind !== 'execute' && isUnattendedTool(toolCall.title ?? '');
}

/**
 * Words the agent wrote, made safe to show in the window, the log and the browser: no control or direction characters
 * (which could rewrite what the window shows), and no longer than `max` characters. Empty when there is nothing to show.
 */
export function shown(text: unknown, max = 80): string {
  const clean = (typeof text === 'string' ? text : '').replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** A tool call's title as the agent wrote it, made safe to print in the window and the log (`shown`). */
export function shownTitle(title: string | null | undefined): string {
  return shown(title) || 'a tool';
}

/**
 * Why a request could not be handed over, for the browser and the window. The words may be the agent's own (the error
 * it answered with), so they are shown as `shown` leaves them.
 */
const failure = (error: unknown): string => shown((error as Error | null)?.message, 300) || 'Your agent could not take the request.';

/** The answer to a permission request: allow an unattended ContentSkills tool once, refuse anything else. */
export function answerPermission(request: acp.RequestPermissionRequest): acp.RequestPermissionResponse {
  const wanted = isAllowedTool(request.toolCall) ? 'allow_once' : 'reject_once';
  const option = request.options.find((candidate) => candidate.kind === wanted);
  return { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } };
}

/** Claude Code's session options: none of its own tools, none of the person's settings, hooks, plugins or MCP servers. */
export const CLAUDE_SESSION_OPTIONS = {
  tools: [],
  allowedTools: [`mcp__${SERVER_NAME}`],
  settingSources: [],
  strictMcpConfig: true,
  allowDangerouslySkipPermissions: false,
};

class Timeout extends Error {}

const seconds = (ms: number) => {
  const count = Math.max(1, Math.round(ms / 1000));
  return `${count} second${count === 1 ? '' : 's'}`;
};

const minutes = (ms: number) => (ms >= 60_000 ? `${Math.round(ms / 60_000)} minute${Math.round(ms / 60_000) === 1 ? '' : 's'}` : seconds(ms));

function within<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Timeout(message)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export function makeAgentLink(options: {
  command: AgentCommand;
  cwd: string;
  /** The MCP server the agent's sessions use: one that offers only the unattended tools. */
  mcpUrl: string;
  log: Logger;
  say: (text: string) => void;
  /** For tests: how long the agent has to answer. */
  answerMs?: number;
  /** For tests: how long one request may take. */
  turnMs?: number;
  /** For tests: how long a cancelled turn has to end, and a stopped process to exit. */
  cancelMs?: number;
  killMs?: number;
  /** Sessions kept open at once (MAX_SESSIONS). Tests lower it. */
  maxSessions?: number;
  /** For tests: the environment the agent is started from. */
  env?: NodeJS.ProcessEnv;
}): AgentLink {
  const [program, ...args] = options.command.argv;
  if (!program) throw new Error('CONTENTSKILLS_AGENT names no program.');
  const { label } = options.command;
  const answerMs = options.answerMs ?? ANSWER_MS;
  const turnMs = options.turnMs ?? TURN_MS;
  const cancelMs = options.cancelMs ?? CANCEL_MS;
  const killMs = options.killMs ?? KILL_MS;
  const maxSessions = options.maxSessions ?? MAX_SESSIONS;
  let connection: Promise<Connection> | null = null;
  /** Held here, not inside `connection`, so close() and a time limit can stop an agent that never answers. */
  let child: ChildProcess | null = null;
  let closed = false;

  /** Processes stopped on purpose, whose exit needs no message of its own. */
  const stoppedHere = new WeakSet<ChildProcess>();
  /** Stops still under way. close() waits for them, so no agent told to stop is left running when ContentSkills has gone. */
  const stopping = new Set<Promise<void>>();
  /** Asks a process to stop, kills it if it has not within killMs, and resolves once it has exited. */
  const stop = (which: ChildProcess | null): Promise<void> => {
    if (!which || which.exitCode !== null || which.signalCode !== null) return Promise.resolve();
    const exited = new Promise<void>((resolve) => which.once('exit', () => resolve()));
    which.kill();
    const killer = setTimeout(() => which.kill('SIGKILL'), killMs);
    killer.unref();
    const gone = exited.finally(() => {
      clearTimeout(killer);
      stopping.delete(gone);
    });
    stopping.add(gone);
    return gone;
  };

  const connect = async (): Promise<Connection> => {
    mkdirSync(options.cwd, { recursive: true });
    // An argument list, never a shell: the agent's program is run itself.
    const started = spawn(program, args, { cwd: options.cwd, stdio: ['pipe', 'pipe', 'pipe'], env: agentEnv(options.env, options.command.claude) });
    child = started;
    // What the agent prints may hold anything: it goes to the debug log only, never to a message or the browser.
    started.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim();
      if (text) options.log.debug({ agent: text }, 'agent');
    });
    const failed = new Promise<never>((_, reject) => {
      started.once('error', (error: NodeJS.ErrnoException) =>
        reject(new Error(error.code === 'ENOENT' ? `Could not find your agent (${label}). Check CONTENTSKILLS_AGENT.` : `Could not start your agent (${label}).`)),
      );
      started.once('exit', (code) => reject(new Error(`Your agent (${label}) stopped as it started${code === null ? '' : ` (exit ${code})`}. Start ContentSkills with LOG_LEVEL=debug to see what it printed.`)));
    });
    failed.catch(() => {});
    started.once('exit', () => {
      if (child === started) {
        child = null;
        connection = null;
      }
      if (!closed && !stoppedHere.has(started)) options.say('Your agent stopped. It starts again with the next request.');
    });
    if (!started.stdin || !started.stdout) throw new Error('Could not talk to your agent.');
    const stream = acp.ndJsonStream(Writable.toWeb(started.stdin), Readable.toWeb(started.stdout) as ReadableStream<Uint8Array>);
    const link = acp
      .client({ name: 'contentskills' })
      .onRequest(acp.methods.client.session.requestPermission, ({ params }) => {
        if (!isAllowedTool(params.toolCall)) options.say(`Refused your agent "${shownTitle(params.toolCall.title)}": from the web app it may use only some ContentSkills tools.`);
        return answerPermission(params);
      })
      .connect(stream);
    const agent = link.agent;
    let canClose = false;
    try {
      const init = await within(
        Promise.race([
          agent.request(acp.methods.agent.initialize, {
            protocolVersion: acp.PROTOCOL_VERSION,
            // It gets no files and no terminal of this computer from us: the ContentSkills tools are all it needs.
            clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
            clientInfo: { name: 'contentskills', version: '0.1.0' },
          }),
          failed,
        ]),
        answerMs,
        `Your agent (${label}) did not answer within ${seconds(answerMs)}.`,
      );
      if (!init.agentCapabilities?.mcpCapabilities?.http) throw new Error(`Your agent (${label}) cannot use an MCP server over HTTP, which is how it reaches ContentSkills. Use an agent that can, such as CONTENTSKILLS_AGENT=claude.`);
      canClose = Boolean(init.agentCapabilities?.sessionCapabilities?.close);
    } catch (error) {
      void stop(started);
      throw error;
    }
    return { agent, process: started, sessions: new Map(), all: new Set(), canClose };
  };

  const sessionFor = (current: Connection, key: string): Promise<Session> => {
    const known = current.sessions.get(key);
    if (known) return known;
    const made = within(
      current.agent
        .buildSession({
          cwd: options.cwd,
          mcpServers: [{ type: 'http', name: SERVER_NAME, url: options.mcpUrl, headers: [] }],
          ...(options.command.claude ? { _meta: { claudeCode: { options: CLAUDE_SESSION_OPTIONS } } } : {}),
        })
        .start(),
      answerMs,
      `Your agent (${label}) did not open a session within ${seconds(answerMs)}.`,
    ).then((active): Session => {
      const session: Session = { key, active, made, stopped: false, tail: Promise.resolve(), waiting: 0, running: false };
      current.all.add(session);
      return session;
    });
    made.catch(() => current.sessions.delete(key));
    current.sessions.set(key, made);
    return made;
  };

  /** Closes the idle session used least lately, to make room for a new one. False when every session is at work. */
  const closeIdle = (current: Connection): boolean => {
    for (const session of current.all) {
      if (session.running || session.waiting > 0 || current.sessions.get(session.key) !== session.made) continue;
      current.sessions.delete(session.key);
      current.all.delete(session);
      session.stopped = true;
      session.active.dispose();
      if (current.canClose) current.agent.request(acp.methods.agent.session.close, { sessionId: session.active.sessionId }).catch(() => {});
      options.log.info({ project: session.key }, 'closed an idle agent session');
      return true;
    }
    return false;
  };

  /** True once a cancelled turn has ended (or the agent has gone), false if it is still going after cancelMs. */
  const turnEnds = async (session: Session, pending: Promise<acp.ActiveSessionMessage>): Promise<boolean> => {
    // `pending` is the read already waiting when the time ran out: the turn's end may arrive on it, so it is read first.
    const ended = (async () => {
      if ((await pending).kind === 'stop') return true;
      for (;;) if ((await session.active.nextUpdate()).kind === 'stop') return true;
    })();
    try {
      return await within(ended, cancelMs, 'not ended');
    } catch (error) {
      return !(error instanceof Timeout);
    }
  };

  const run = async (current: Connection, session: Session, text: string, key: string) => {
    const where = key === 'studio' ? 'a Studio request' : `"${key}"`;
    options.say(`Your agent is working on ${where}.`);
    // A failed prompt reaches nextUpdate() (the SDK rejects the session's queue), which ends this loop. The SDK also
    // handles the promise prompt() returns; it is caught here as well, so this does not rest on how the SDK does it.
    session.active.prompt(text).catch(() => {});
    const deadline = Date.now() + turnMs;
    for (;;) {
      let message: acp.ActiveSessionMessage;
      // Kept apart from the wait for it: a read cut short by the time limit is still waiting, and gets the next message.
      const pending = session.active.nextUpdate();
      try {
        message = await within(pending, deadline - Date.now(), `Your agent took longer than ${minutes(turnMs)} on ${where}.`);
      } catch (error) {
        if (!(error instanceof Timeout)) throw error;
        // A turn that never ends must not hold the project's line, nor go on working beside the next request: it is
        // cancelled, and the project's next request waits until the turn has ended.
        current.agent.notify(acp.methods.agent.session.cancel, { sessionId: session.active.sessionId }).catch(() => {});
        if (await turnEnds(session, pending)) {
          options.say(`${error.message} It was cancelled.`);
          return;
        }
        // It did not stop when asked: its process is stopped, which ends every request it was working on. Nothing it
        // was doing goes on once this returns, so the next request cannot overlap it.
        for (const each of current.all) each.stopped = true;
        current.sessions.clear();
        if (child === current.process) {
          child = null;
          connection = null;
        }
        stoppedHere.add(current.process);
        options.say(`${error.message} It did not stop when asked, so your agent was stopped, with any other requests it was working on. The next request starts it again.`);
        await stop(current.process);
        return;
      }
      if (message.kind === 'stop') {
        // The reason is the agent's own word: it is printed as a tool's title is.
        options.say(message.stopReason === 'end_turn' ? `Your agent finished ${where}.` : `Your agent stopped on ${where} (${shown(message.stopReason) || 'no reason given'}).`);
        return;
      }
      const { update } = message;
      if (update.sessionUpdate === 'tool_call') options.log.info({ project: key, tool: shownTitle(update.title) }, 'agent tool call');
    }
  };

  const send = async ({ text, project }: { text: string; project?: string }): Promise<SendResult> => {
    if (closed) return { t: 'failed', message: 'ContentSkills is stopping.' };
    const key = project ?? 'studio';
    const current = connection ?? (connection = connect());
    let ready: Connection;
    try {
      ready = await current;
    } catch (error) {
      // connect() has stopped an agent that failed to start, so the next request starts a fresh one.
      if (connection === current) connection = null;
      options.log.warn({ err: error }, 'agent could not be reached');
      return { t: 'failed', message: failure(error) };
    }
    try {
      if (!ready.sessions.has(key) && ready.sessions.size >= maxSessions && !closeIdle(ready)) {
        return { t: 'busy', message: `Your agent is working on ${maxSessions} project${maxSessions === 1 ? '' : 's'} at once. Send this one when it has finished one.` };
      }
      const session = await sessionFor(ready, key);
      // Least lately used first: the one closeIdle() takes.
      if (ready.all.delete(session)) ready.all.add(session);
      if (session.waiting >= MAX_WAITING) return { t: 'busy', message: `Your agent already has ${MAX_WAITING} requests waiting on this project. Send this one when it has done some.` };
      session.waiting += 1;
      session.tail = session.tail.then(async () => {
        session.waiting -= 1;
        if (session.stopped) {
          // The agent's process was stopped under this session: this request goes to a new one.
          const again = await send({ text, project });
          if (again.t !== 'sent') options.say(`Your agent could not take a request on "${key}": ${again.message}`);
          return;
        }
        session.running = true;
        try {
          await run(ready, session, text, key);
        } catch (error) {
          options.say(`Your agent could not finish a request on "${key}".`);
          options.log.warn({ err: error, project: key }, 'agent request failed');
        } finally {
          session.running = false;
        }
      });
      return { t: 'sent' };
    } catch (error) {
      // An agent that will not open a session is stopped; its exit clears the connection, so the next request starts afresh.
      if (error instanceof Timeout && connection === current) {
        connection = null;
        void stop(child);
      }
      options.log.warn({ err: error }, 'agent could not open a session');
      return { t: 'failed', message: failure(error) };
    }
  };

  return {
    label,
    ownToolsOff: options.command.claude,
    send,
    async close() {
      closed = true;
      void stop(child);
      await Promise.all(stopping);
    },
  };
}
