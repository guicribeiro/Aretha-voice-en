const path = require('node:path');

function recognizerConfig(modelDirectory, numThreads = 2) {
  return {
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      moonshine: {
        encoder: path.join(modelDirectory, 'encoder_model.ort'),
        mergedDecoder: path.join(modelDirectory, 'decoder_model_merged.ort')
      },
      tokens: path.join(modelDirectory, 'tokens.txt'),
      numThreads,
      provider: 'cpu',
      debug: 0
    }
  };
}

async function transcribeWaveFile(wavPath, modelDirectory, sherpa) {
  if (!sherpa?.OfflineRecognizer || typeof sherpa.readWave !== 'function') {
    throw new Error('The sherpa-onnx speech runtime is unavailable. Reinstall the app dependencies.');
  }
  const recognizer = await sherpa.OfflineRecognizer.createAsync(recognizerConfig(modelDirectory));
  const wave = sherpa.readWave(wavPath);
  if (!wave || wave.sampleRate !== 16000 || !wave.samples?.length) {
    throw new Error('The recording could not be read as 16 kHz audio.');
  }
  const stream = recognizer.createStream();
  stream.acceptWaveform({ samples: wave.samples, sampleRate: wave.sampleRate });
  const decoded = await recognizer.decodeAsync(stream);
  const text = (decoded?.text ?? recognizer.getResult(stream)?.text ?? '').trim();
  if (!text) throw new Error('No speech was recognized. Check the microphone and try again.');
  return text;
}

module.exports = { recognizerConfig, transcribeWaveFile };
