// Tests for the sound mix (pipeline/sounds.py) on a video whose voice ends before its picture does.
// Run with: node --test pipeline/sounds.test.mjs   (needs ffmpeg and the effects tools that setup installs)
import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {effectsPython, root} from './tools.mjs';

let python = null, skip = false; try { python = effectsPython(); } catch (error) { skip = error.message; }
const PICTURE = 5, VOICE = 2;          // seconds: the last 3 have nobody speaking
const dir = mkdtempSync(join(tmpdir(), 'sounds-test-')), at = name => join(dir, name);
after(() => rmSync(dir, {recursive: true, force: true}));

function run(command, args) {
  const r = spawnSync(command, args, {encoding: 'utf8', maxBuffer: 1 << 26});
  assert.equal(r.status, 0, `${command}: ${r.error?.message ?? r.stderr.slice(-800)}`);
  return r;
}
const tone = (hz, seconds, volume) => ['-f', 'lavfi', '-i', `sine=frequency=${hz}:sample_rate=48000:duration=${seconds},volume=${volume}`];
/** Mixes the test video and returns the mixed file. */
function mix(name, plan) {
  writeFileSync(at(`${name}.json`), JSON.stringify({sfxDir: dir, sounds: [], voiceLufs: -14, ...plan}));
  run(python, [join(root, 'pipeline/sounds.py'), at('in.mp4'), at(`${name}.mp4`), at(`${name}.json`)]);
  return at(`${name}.mp4`);
}
const seconds = (file, stream) => Number(run('ffprobe', ['-v', 'error', '-select_streams', stream, '-show_entries', 'stream=duration', '-of', 'csv=p=0', file]).stdout.trim().replace(',', ''));
/** How loud one pitch is over a stretch of a file, in dB (RMS of a narrow band around it). */
function level(file, hz, from, to) {
  const log = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', `atrim=${from}:${to},bandpass=f=${hz}:t=h:w=60,volumedetect`, '-f', 'null', '-']).stderr;
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(log)?.[1] ?? -120);
}

before(() => {
  if (skip) return;
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=black:s=64x64:r=30:d=${PICTURE}`, ...tone(300, VOICE, 1), '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-c:a', 'aac', at('in.mp4')]);
  run('ffmpeg', ['-v', 'error', '-y', ...tone(1000, 10, 1), at('bed.mp3')]);
  run('ffmpeg', ['-v', 'error', '-y', ...tone(3000, .4, 1), '-c:a', 'pcm_s16le', at('ding.wav')]);
  writeFileSync(at('catalog.json'), JSON.stringify({items: [{id: 'ding', file: 'ding.wav'}]}));
});

test('the music plays on to the end of the picture, not to the last spoken word', {skip}, () => {
  const out = mix('music', {music: {dir, name: 'bed'}});
  assert.ok(Math.abs(seconds(out, 'a:0') - seconds(out, 'v:0')) < .05, `the sound lasts ${seconds(out, 'a:0')} s, the picture ${seconds(out, 'v:0')} s`);
  assert.ok(level(out, 1000, 2.8, 3.6) > -45, 'the music is heard after the voice has ended');
  assert.ok(level(out, 1000, 4.9, 5) < level(out, 1000, 2.8, 3.6) - 12, 'and it fades out with the picture');
});

test('an effect placed after the last spoken word is heard', {skip}, () => {
  const out = mix('effect', {sounds: [{name: 'ding', at: 3.5}]});
  assert.ok(level(out, 3000, 3.5, 3.9) > -35, 'the effect is in the mix');
  assert.ok(level(out, 3000, 2.5, 3.3) < -60, 'and only where it was placed');
});
