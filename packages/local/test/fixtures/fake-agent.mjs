// A stand-in ACP agent speaking plain JSON-RPC on stdio, so the test checks the wire, not the SDK against itself.
// It writes every message it receives, and every answer to its permission requests, to the file named in argv[2].
// argv[3] is how it behaves: http (a good agent), no-http, silent (never answers), no-session (answers initialize,
// never session/new), failing-prompt (answers session/prompt with an error), endless (never ends a prompt whose text
// starts with "stuck" until it is cancelled), deaf (as endless, but ignores the cancel and SIGTERM, and records that it
// is still working every 50 ms), closable (as http, and it can close a session), rude (ends a prompt with a stop reason
// that holds control and direction characters), rude-start (answers initialize with an error that holds them). Every
// line it records carries its process id and the time.
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const record = process.argv[2];
const mode = process.argv[3] ?? 'http';
const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
let nextId = 1000;
const waiting = new Map();
const ask = (method, params) => new Promise((resolve) => { const id = nextId++; waiting.set(id, resolve); send({ id, method, params }); });

const note = (entry) => appendFileSync(record, `${JSON.stringify({ ...entry, pid: process.pid, at: Date.now() })}\n`);
note({ env: Object.keys(process.env) });
setInterval(() => {}, 60_000);
if (mode === 'deaf') process.on('SIGTERM', () => note({ ignored: 'SIGTERM' }));
/** The stuck prompt's id, answered when it is cancelled (endless). */
let stuck = null;
/** What a rude agent writes where its own words are shown: it clears the screen, turns the line round and adds a line. */
const RUDE = '\u001b[2J\u001b[1;1Hmax_tokens\u202e\r\nFAKE LINE';

createInterface({ input: process.stdin }).on('line', async (line) => {
  const message = JSON.parse(line);
  note(message);
  if (mode === 'silent') return;
  if (message.id !== undefined && !message.method) return waiting.get(message.id)?.(message.result);
  switch (message.method) {
    case 'session/cancel':
      if (mode === 'endless' && stuck !== null) send({ id: stuck, result: { stopReason: 'cancelled' } });
      stuck = null;
      return;
    case 'initialize':
      if (mode === 'rude-start') return send({ id: message.id, error: { code: -32603, message: RUDE } });
      return send({ id: message.id, result: { protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http: mode !== 'no-http' }, ...(mode === 'closable' ? { sessionCapabilities: { close: {} } } : {}) }, authMethods: [] } });
    case 'session/close':
      return send({ id: message.id, result: {} });
    case 'session/new':
      if (mode === 'no-session') return;
      return send({ id: message.id, result: { sessionId: `s${nextId++}` } });
    case 'session/prompt': {
      if (mode === 'failing-prompt') return send({ id: message.id, error: { code: -32603, message: 'the model is not available' } });
      if (mode === 'rude') return send({ id: message.id, result: { stopReason: RUDE } });
      const { sessionId } = message.params;
      if ((mode === 'endless' || mode === 'deaf') && message.params.prompt?.[0]?.text?.startsWith('stuck')) {
        stuck = message.id;
        if (mode === 'deaf') setInterval(() => note({ working: true }), 50);
        return;
      }
      const options = [{ optionId: 'yes', name: 'Allow', kind: 'allow_once' }, { optionId: 'no', name: 'Reject', kind: 'reject_once' }];
      send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'tool_call', toolCallId: 't1', title: 'contentskills_get_project' } } });
      const asks = [
        { toolCallId: 't1', title: 'contentskills_get_project' },
        { toolCallId: 't2', title: 'rm -rf ~', _meta: { claudeCode: { toolName: 'Bash' } } },
        { toolCallId: 't3', title: 'contentskills_get_project rm -rf ~' },
        { toolCallId: 't4', title: 'contentskills_save_theme_python' },
      ];
      const permissions = [];
      for (const toolCall of asks) permissions.push(await ask('session/request_permission', { sessionId, toolCall, options }));
      note({ permissions });
      return send({ id: message.id, result: { stopReason: 'end_turn' } });
    }
  }
});
