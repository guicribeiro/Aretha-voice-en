const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { Readable, Transform } = require('node:stream');
const { getDataRoot } = require('./platform');

const MODEL_NAME = 'sherpa-onnx-moonshine-base-en-quantized-2026-02-27';
const MODEL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${MODEL_NAME}.tar.bz2`;
const MODEL_SHA256 = '43232c1d13013d37317163baec3135bd771a186a4356f28c889bab453bb0e891';
const MODEL_FILES = Object.freeze({
  'encoder_model.ort': '7c66495948d0d08ec1af454cd4b5514862ae6511e94712a60e6d83eaec8dc8cf',
  'decoder_model_merged.ort': 'd9d7b333af34bc552580576ddcf248a1c6c839e0d3b43b09afb9376ed009899d',
  'tokens.txt': '2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049'
});

async function sha256(file) {
  const digest = crypto.createHash('sha256');
  const handle = await fs.open(file, 'r');
  try { for await (const chunk of handle.createReadStream()) digest.update(chunk); }
  finally { await handle.close().catch(() => {}); }
  return digest.digest('hex');
}

function run(command, args, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, stdio: 'inherit' });
    const abort = () => child.kill();
    if (signal?.aborted) { child.kill(); reject(new Error('Model setup cancelled.')); return; }
    signal?.addEventListener('abort', abort, { once: true });
    child.once('error', error => { signal?.removeEventListener('abort', abort); reject(error); });
    child.once('close', code => {
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) reject(new Error('Model setup cancelled.'));
      else if (code === 0) resolve();
      else reject(new Error(`${command} exited with code ${code}.`));
    });
  });
}

async function verifyModel(directory) {
  for (const [name, expectedHash] of Object.entries(MODEL_FILES)) {
    const file = path.join(directory, name);
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size < 1024) throw new Error(`The downloaded model is incomplete: ${name}.`);
    if (await sha256(file) !== expectedHash) throw new Error(`Model checksum mismatch: ${name}.`);
  }
}

async function download(destination, onProgress, signal) {
  const response = await fetch(MODEL_URL, { redirect: 'follow', signal });
  if (!response.ok || !response.body) throw new Error(`Model download failed with HTTP ${response.status}.`);
  const total = Number(response.headers.get('content-length')) || 0;
  const maxArchiveSize = 512 * 1024 * 1024;
  if (total > maxArchiveSize) throw new Error('The model archive is larger than the 512 MiB safety limit.');
  let received = 0;
  let lastReported = -1;
  const source = Readable.fromWeb(response.body);
  const limitAndReport = new Transform({
    transform(chunk, _encoding, callback) {
      received += chunk.length;
      if (received > maxArchiveSize) { callback(new Error('The model archive is larger than the 512 MiB safety limit.')); return; }
      const wholeMiB = Math.floor(received / 1024 / 1024);
      if (wholeMiB >= lastReported + 16) {
        lastReported = wholeMiB;
        const progress = `${wholeMiB} MiB${total ? ` of ${(total / 1024 / 1024).toFixed(0)} MiB` : ''}`;
        onProgress(`Downloading the English model: ${progress} received.`);
      }
      callback(null, chunk);
    }
  });
  const handle = await fs.open(destination, 'w');
  try { await pipeline(source, limitAndReport, handle.createWriteStream()); }
  finally { await handle.close().catch(() => {}); }
}

async function prepareModel({ onProgress = () => {}, signal, dataRoot: rootOverride } = {}) {
  const dataRoot = rootOverride || getDataRoot(process.platform, process.env, require('node:os').homedir());
  const runtime = path.join(dataRoot, 'runtime');
  const models = path.join(runtime, 'models');
  const destination = path.join(models, 'moonshine-base-en');
  await fs.mkdir(models, { recursive: true, mode: 0o700 });
  try { await verifyModel(destination); return destination; }
  catch { /* Keep an invalid old copy until a verified replacement is ready. */ }

  const temp = await fs.mkdtemp(path.join(runtime, '.prepare-'));
  const archive = path.join(temp, 'model.tar.bz2');
  const extracted = path.join(temp, MODEL_NAME);
  const backup = path.join(temp, 'old-model');
  let movedOld = false;
  try {
    onProgress('Downloading Moonshine Base English (about 135 MiB)...');
    await download(archive, onProgress, signal);
    if (signal?.aborted) throw new Error('Model setup cancelled.');
    onProgress('Verifying the model archive...');
    if (await sha256(archive) !== MODEL_SHA256) throw new Error('Model archive SHA-256 does not match the pinned release.');
    onProgress('Extracting the model...');
    await run('tar', ['-xjf', archive, '-C', temp], signal);
    onProgress('Verifying the model files...');
    await verifyModel(extracted);
    if (signal?.aborted) throw new Error('Model setup cancelled.');
    if (await fs.stat(destination).then(() => true, () => false)) {
      await fs.rename(destination, backup);
      movedOld = true;
    }
    await fs.rename(extracted, destination);
    if (movedOld) await fs.rm(backup, { recursive: true, force: true });
    onProgress('The English speech model is ready for offline dictation.');
    return destination;
  } catch (error) {
    if (movedOld) await fs.rename(backup, destination).catch(() => {});
    if (signal?.aborted || error.name === 'AbortError') throw new Error('Model setup cancelled. Temporary download files were removed.');
    throw error;
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

module.exports = { MODEL_NAME, MODEL_URL, MODEL_SHA256, MODEL_FILES, sha256, verifyModel, prepareModel };
