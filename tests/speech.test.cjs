const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { recognizerConfig, transcribeWaveFile } = require('../src/speech');

function fakeSherpa(resultText = 'Speak naturally, and review your words.') {
  const calls = [];
  const stream = { acceptWaveform: value => calls.push(['acceptWaveform', value]) };
  const recognizer = {
    createStream: () => stream,
    decodeAsync: async value => { calls.push(['decodeAsync', value]); return { text: resultText }; },
    getResult: () => ({ text: resultText })
  };
  return {
    calls,
    OfflineRecognizer: { createAsync: async config => { calls.push(['createAsync', config]); return recognizer; } },
    readWave: file => { calls.push(['readWave', file]); return { sampleRate: 16000, samples: new Float32Array([0.1, 0.2]) }; }
  };
}

test('builds the Moonshine v2 sherpa config with CPU inference and separated model paths', () => {
  const config = recognizerConfig('/model');
  assert.deepEqual(config.featConfig, { sampleRate: 16000, featureDim: 80 });
  assert.deepEqual(config.modelConfig.moonshine, {
    encoder: path.join('/model', 'encoder_model.ort'),
    mergedDecoder: path.join('/model', 'decoder_model_merged.ort')
  });
  assert.equal(config.modelConfig.tokens, path.join('/model', 'tokens.txt'));
  assert.equal(config.modelConfig.provider, 'cpu');
});

test('loads a WAV, decodes asynchronously, and returns editable English text', async () => {
  const sherpa = fakeSherpa();
  const text = await transcribeWaveFile('/recording.wav', '/model', sherpa);
  assert.equal(text, 'Speak naturally, and review your words.');
  assert.equal(sherpa.calls[0][0], 'createAsync');
  assert.equal(sherpa.calls[1][0], 'readWave');
  assert.equal(sherpa.calls[2][0], 'acceptWaveform');
  assert.equal(sherpa.calls[3][0], 'decodeAsync');
});

test('rejects missing runtime, unsupported wave rate, and empty model output', async () => {
  await assert.rejects(transcribeWaveFile('x.wav', '/model', {}), /runtime is unavailable/);
  const badRate = fakeSherpa();
  badRate.readWave = () => ({ sampleRate: 44100, samples: new Float32Array([0.1]) });
  await assert.rejects(transcribeWaveFile('x.wav', '/model', badRate), /16 kHz audio/);
  await assert.rejects(transcribeWaveFile('x.wav', '/model', fakeSherpa('   ')), /No speech was recognized/);
});

test('uses getResult when the async decode method returns no result object', async () => {
  const sherpa = fakeSherpa('Fallback transcript.');
  sherpa.OfflineRecognizer.createAsync = async () => ({
    createStream: () => ({ acceptWaveform() {} }),
    decodeAsync: async () => undefined,
    getResult: () => ({ text: 'Fallback transcript.' })
  });
  assert.equal(await transcribeWaveFile('x.wav', '/model', sherpa), 'Fallback transcript.');
});

