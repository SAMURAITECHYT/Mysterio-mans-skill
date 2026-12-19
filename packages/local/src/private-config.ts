import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, renameSync, rmSync, writeFileSync } from 'node:fs';

/** Atomically writes a generated credential-bearing config with owner-only permissions. */
export function writePrivateJson(file: string, value: unknown): void {
  if (existsSync(file) && lstatSync(file).isSymbolicLink()) throw new Error(`${file} must not be a symbolic link.`);
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    chmodSync(temporary, 0o600);
    renameSync(temporary, file);
    chmodSync(file, 0o600);
  } finally {
    if (existsSync(temporary)) rmSync(temporary, { force: true });
  }
}
