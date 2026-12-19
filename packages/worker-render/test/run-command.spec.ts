import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runPipelineCommand } from '../src/run-command';

const root = mkdtempSync(join(tmpdir(), 'run-command-'));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('stopping a command', () => {
  it('ends it together with what it started', async () => {
    mkdirSync(join(root, 'pipeline'), { recursive: true });
    // A script that starts a helper, says its number, and would both run for a minute.
    writeFileSync(
      join(root, 'pipeline/slow.mjs'),
      `import { spawn } from 'node:child_process';
       const helper = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
       console.log('helper ' + helper.pid);
       setTimeout(() => {}, 60000);`,
    );
    const stop = new AbortController();
    let said = '';
    const code = await runPipelineCommand(
      { label: 'Slow', script: 'slow.mjs', args: [] },
      {
        pipelineDir: root,
        signal: stop.signal,
        onOutput: (chunk) => {
          said += chunk;
          if (said.includes('\n')) stop.abort();
        },
      },
    );
    expect(code).not.toBe(0);
    const helper = Number(/helper (\d+)/.exec(said)?.[1]);
    await expect.poll(() => { try { process.kill(helper, 0); return 'running'; } catch { return 'gone'; } }, { timeout: 3000 }).toBe('gone');
  });
});
