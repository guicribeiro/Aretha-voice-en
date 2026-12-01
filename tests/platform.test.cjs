const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { getDataRoot, parseDeviceList, captureArguments } = require('../src/platform');

test('data roots are distinct for the English edition on all supported systems', () => {
  assert.equal(getDataRoot('win32', { LOCALAPPDATA: 'C:\\Users\\A\\AppData\\Local' }, 'C:\\Users\\A'),
    path.join('C:\\Users\\A\\AppData\\Local', 'ArethaVoiceEN'));
  assert.equal(getDataRoot('darwin', {}, '/Users/a'),
    path.join('/Users/a', 'Library', 'Application Support', 'ArethaVoiceEN'));
  assert.equal(getDataRoot('linux', { XDG_DATA_HOME: '/home/a/data' }, '/home/a'),
    path.join('/home/a/data', 'aretha-voice-en'));
  assert.equal(getDataRoot('linux', { XDG_DATA_HOME: 'relative' }, '/home/a'),
    path.join('/home/a', '.local', 'share', 'aretha-voice-en'));
});

test('Linux device parsing removes monitor sources', () => {
  assert.deepEqual(parseDeviceList('linux', '1\talsa_input.usb-mic\tmodule\n2\talsa_output.monitor\tmodule\n'),
    ['alsa_input.usb-mic']);
});

test('macOS parsing reads only AVFoundation audio devices', () => {
  assert.deepEqual(parseDeviceList('darwin', '', 'AVFoundation audio devices:\n[0] Built-in Microphone\n[1] USB Mic\n'),
    [{ id: '0', name: 'Built-in Microphone' }, { id: '1', name: 'USB Mic' }]);
});

test('Windows parsing returns DirectShow audio devices', () => {
  assert.deepEqual(parseDeviceList('win32', '', '[dshow @ 1] "Webcam" (video)\n[dshow @ 1] "USB Microphone (Audio)" (audio)\n'),
    [{ id: 'USB Microphone (Audio)', name: 'USB Microphone (Audio)' }]);
});

test('capture arguments select each native FFmpeg backend and standardize WAV output', () => {
  const expected = [
    ['win32', 'Microphone', 'dshow', 'audio=Microphone'],
    ['darwin', '2', 'avfoundation', ':2'],
    ['linux', 'pulse_mic', 'pulse', 'pulse_mic']
  ];
  for (const [platform, device, backend, input] of expected) {
    const args = captureArguments(platform, device, 'recording.wav');
    assert.equal(args[args.indexOf('-f') + 1], backend);
    assert.equal(args[args.indexOf('-i') + 1], input);
    assert.deepEqual(args.slice(-9), ['-t', '180', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', 'recording.wav']);
  }
});

test('capture requires a selected microphone and rejects unknown platforms', () => {
  assert.throws(() => captureArguments('linux', '', 'out.wav'), /Choose a microphone/);
  assert.throws(() => captureArguments('aix', 'mic', 'out.wav'), /supports Windows, macOS, and Linux/);
});

