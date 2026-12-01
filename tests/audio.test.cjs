const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { checkRecording } = require('../src/audio');

function makeWave({ silent = false, sampleCount = 16000 } = {}) {
  const dataBytes = sampleCount * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(dataBytes, 40);
  if (!silent) wav.writeInt16LE(1, 44);
  return wav;
}

async function withWave(t, data) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'aretha-en-audio-'));
  const file = path.join(directory, 'sample.wav');
  await fs.writeFile(file, data);
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return file;
}

test('accepts PCM 16 kHz mono audio with speech energy', async t => {
  await checkRecording(await withWave(t, makeWave()));
});

test('rejects digital silence before inference', async t => {
  await assert.rejects(checkRecording(await withWave(t, makeWave({ silent: true }))), /digital silence/);
});

test('rejects short audio and truncated WAV chunks', async t => {
  await assert.rejects(checkRecording(await withWave(t, makeWave({ sampleCount: 1000 }))), /too short/);
  const broken = makeWave().subarray(0, 100);
  await assert.rejects(checkRecording(await withWave(t, broken)), /incomplete/);
});

test('rejects unsupported or oversized recordings', async t => {
  await assert.rejects(checkRecording(await withWave(t, Buffer.from('not a wav'))), /valid WAV/);
  const tooBig = makeWave({ sampleCount: 3_000_000 });
  const file = await withWave(t, tooBig);
  await assert.rejects(checkRecording(file), /three-minute limit/);
});

