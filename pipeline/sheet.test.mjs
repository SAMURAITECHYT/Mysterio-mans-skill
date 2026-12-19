// Tests for sheet.mjs — run with: node --test pipeline/sheet.test.mjs
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {sheetArgs} from './sheet.mjs';

const ffmpeg = args => { const run = spawnSync('ffmpeg', args, {encoding: 'utf8'}); assert.equal(run.status, 0, run.stderr); };
const size = file => spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], {encoding: 'utf8'}).stdout.trim();

// An odd offset writes past the end of the picture's colour planes: some ffmpeg builds crash on it, others say nothing,
// so the offsets are checked here and not only whether ffmpeg came through.
test('every picture starts on an even row and column, whatever the width', () => {
  for (let width = 100; width <= 541; width++) {
    const graph = sheetArgs(Array(12).fill('f.jpg'), Array(12).fill('0.00'), 'sheet.jpg', {width}).join(' ');
    for (const offset of graph.match(/layout=([^:]+)/)[1].split(/[|_]/)) assert.equal(offset % 2, 0, `${width} px wide puts a picture at ${offset}`);
  }
});

test('the rows meet: a sheet is as high as its pictures', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-sheet-'));
  try {
    const frame = join(dir, 'frame.jpg'), sheet = join(dir, 'sheet.jpg');
    ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=540x960', '-frames:v', '1', frame]);
    for (const [count, options, expected] of [[12, {}, '1800,1068'], [7, {}, '1800,1068'], [5, {}, '1500,534'], [1, {}, '300,534'], [4, {cols: 2, width: 271}, '544,968']]) {
      ffmpeg(sheetArgs(Array(count).fill(frame), Array(count).fill('1.50'), sheet, options));
      assert.equal(size(sheet), expected, `${count} pictures, ${JSON.stringify(options)}`);
    }
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
