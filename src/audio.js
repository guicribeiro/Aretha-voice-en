const fs = require('node:fs/promises');

async function checkRecording(file) {
  const stat = await fs.stat(file);
  if (stat.size > 6_000_000) throw Error('The recording exceeded the three-minute limit.');
  const wav = await fs.readFile(file);
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw Error('The recording is not a valid WAV file.');
  }
  let pcm = false;
  for (let position = 12; position + 8 <= wav.length;) {
    const kind = wav.toString('ascii', position, position + 4);
    const length = wav.readUInt32LE(position + 4);
    const start = position + 8;
    if (start + length > wav.length) throw Error('The recording is incomplete.');
    if (kind === 'fmt ' && length >= 16) {
      pcm = wav.readUInt16LE(start) === 1 && wav.readUInt16LE(start + 2) === 1 &&
        wav.readUInt32LE(start + 4) === 16000 && wav.readUInt16LE(start + 14) === 16;
    }
    if (kind === 'data' && pcm) {
      if (length < 22400) throw Error('The recording is too short. Speak for at least 0.7 seconds.');
      if (length % 2) throw Error('The recording is incomplete.');
      if (!wav.subarray(start, start + length).some(byte => byte !== 0)) {
        throw Error('The microphone captured digital silence.');
      }
      return;
    }
    position = start + length + (length % 2);
  }
  throw Error('The recording has an unsupported audio format.');
}

module.exports = { checkRecording };
