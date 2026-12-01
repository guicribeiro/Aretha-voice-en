const { parentPort } = require('node:worker_threads');
const { transcribeWaveFile } = require('./speech');
const { configureSherpaLibraryPath } = require('./sherpa-runtime');

parentPort.on('message', async ({ run, wavPath, modelDirectory }) => {
  try {
    configureSherpaLibraryPath();
    const sherpa = require('sherpa-onnx-node');
    const text = await transcribeWaveFile(wavPath, modelDirectory, sherpa);
    parentPort.postMessage({ run, text });
  } catch (error) {
    parentPort.postMessage({ run, error: error.message || 'Speech recognition failed.' });
  }
});
