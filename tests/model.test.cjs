const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { MODEL_SHA256, sha256, prepareModel } = require('../src/model');

test('uses the pinned upstream release checksum and verifies a local file hash', async t => {
  assert.equal(MODEL_SHA256, '43232c1d13013d37317163baec3135bd771a186a4356f28c889bab453bb0e891');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aretha-en-hash-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'sample.txt');
  await fs.writeFile(file, 'hello');
  assert.equal(await sha256(file), '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
});

test('aborted model setup removes the partial work folder and preserves the old model directory', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aretha-en-model-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const models = path.join(root, 'runtime', 'models');
  const existing = path.join(models, 'moonshine-base-en');
  await fs.mkdir(existing, { recursive: true });
  await fs.writeFile(path.join(existing, 'keep.marker'), 'old installation');
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(prepareModel({ dataRoot: root, signal: controller.signal }), /cancelled/i);
  assert.equal(await fs.readFile(path.join(existing, 'keep.marker'), 'utf8'), 'old installation');
  assert.deepEqual((await fs.readdir(path.join(root, 'runtime'))).sort(), ['models']);
});

