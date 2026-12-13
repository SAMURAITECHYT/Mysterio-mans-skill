// A stand-in ACP agent speaking plain JSON-RPC on stdio, so the test checks the wire, not the SDK against itself.
// It writes every message it receives, and every answer to its permission requests, to the file named in argv[2].
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const record = process.argv[2];
const http = process.argv[3] !== 'no-http';
const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
let nextId = 1000;
const waiting = new Map();
const ask = (method, params) => new Promise((resolve) => { const id = nextId++; waiting.set(id, resolve); send({ id, method, params }); });

createInterface({ input: process.stdin }).on('line', async (line) => {
  const message = JSON.parse(line);
  appendFileSync(record, `${JSON.stringify(message)}\n`);
  if (message.id !== undefined && !message.method) return waiting.get(message.id)?.(message.result);
  switch (message.method) {
    case 'initialize':
      return send({ id: message.id, result: { protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http } }, authMethods: [] } });
    case 'session/new':
      return send({ id: message.id, result: { sessionId: `s${nextId++}` } });
    case 'session/prompt': {
      const { sessionId } = message.params;
      const options = [{ optionId: 'yes', name: 'Allow', kind: 'allow_once' }, { optionId: 'no', name: 'Reject', kind: 'reject_once' }];
      send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'tool_call', toolCallId: 't1', title: 'contentskills_get_project' } } });
      const mcp = await ask('session/request_permission', { sessionId, toolCall: { toolCallId: 't1', title: 'contentskills_get_project' }, options });
      const shell = await ask('session/request_permission', { sessionId, toolCall: { toolCallId: 't2', title: 'rm -rf ~', _meta: { claudeCode: { toolName: 'Bash' } } }, options });
      appendFileSync(record, `${JSON.stringify({ permissions: [mcp, shell] })}\n`);
      return send({ id: message.id, result: { stopReason: 'end_turn' } });
    }
  }
});
