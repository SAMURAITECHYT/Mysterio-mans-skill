// node --test pipeline/behind-person.test.mjs   (needs the installed tools: from the run folder, .pipeline/; skipped without them)
// Graphics marked "behind": "person" (pipeline/composite.py → lay_behind in library/_shared/lighting.py).
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import {effectsPython, root} from './tools.mjs';

let skip = false; try { effectsPython(); } catch (error) { skip = error.message; }

// A wall of 210 with a person standing in it, and a black graphic behind the person: see-through (alpha 120 of 255), solid, or none.
const program = `
import json, sys
import numpy as np
sys.path.insert(0, 'library/_shared')
from lighting import lay_behind, lift_person
H, W = 640, 360
img = np.full((H, W, 3), 210, np.uint8); img[300:, 120:300] = (60, 90, 160)
mask = np.zeros((H, W), np.float32); mask[300:, 120:300] = 1
black = np.zeros((H, W, 3), np.uint8)
lay = lambda a: lay_behind(img, mask, black, np.full((H, W), a, np.float32)).astype(int)
person, m = lift_person(img, mask)
before = (person * m[..., None]).astype(int)          # a solid graphic as it was drawn before: the lifted person over it
print(json.dumps({'wall': int(lay(120 / 255)[50, 50, 0]), 'person': lay(120 / 255)[500, 200].tolist(),
                  'solid': int(np.abs(lay(1.0) - before).max()), 'none': int(np.abs(lay(0.0) - img.astype(int)).max())}))`;

test('a see-through graphic behind the person darkens the wall once; a solid one is drawn as before', {skip}, () => {
  const run = spawnSync(effectsPython(), ['-c', program], {encoding: 'utf8', cwd: root, env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'}});
  assert.equal(run.status, 0, run.stderr);
  const seen = JSON.parse(run.stdout);
  assert.ok(Math.abs(seen.wall - 111) <= 2, `the wall under the see-through graphic: ${seen.wall}, not 111 (210 × (1 − 120/255))`);
  assert.deepEqual(seen.person, [60, 90, 160], 'the person stays in front, untouched');
  assert.ok(seen.solid <= 1, `a solid graphic is drawn as before (largest difference ${seen.solid})`);
  assert.equal(seen.none, 0, 'where there is no graphic the picture is untouched');
});
