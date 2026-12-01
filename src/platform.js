const path = require('node:path');

const APP_ID = 'com.aretha.voiceen';
const SAMPLE_RATE = 16000;
const CHANNELS = 1;

function getDataRoot(platform, env, home, appData = home) {
  if (platform === 'win32') {
    return path.join(env.LOCALAPPDATA || appData, 'ArethaVoiceEN');
  }
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'ArethaVoiceEN');
  }
  const dataHome = path.isAbsolute(env.XDG_DATA_HOME || '') ? env.XDG_DATA_HOME : path.join(home, '.local', 'share');
  return path.join(dataHome, 'aretha-voice-en');
}

function parseDeviceList(platform, stdout = '', stderr = '') {
  if (platform === 'linux') {
    return stdout.split(/\r?\n/)
      .filter(Boolean)
      .map(line => line.split('\t')[1])
      .filter(name => name && !name.endsWith('.monitor'));
  }
  if (platform === 'darwin') {
    const audioSection = stderr.split('AVFoundation audio devices:')[1] || '';
    return [...audioSection.matchAll(/\[(\d+)\]\s+(.+?)\s*$/gm)]
      .map(match => ({ id: match[1], name: match[2] }));
  }
  if (platform === 'win32') {
    return [...stderr.matchAll(/"(.+?)"\s+\(audio\)/gi)]
      .map(match => ({ id: match[1], name: match[1] }));
  }
  return [];
}

function captureArguments(platform, device, destination) {
  if (typeof device !== 'string' || !device.trim()) {
    throw new Error('Choose a microphone in the app before starting dictation.');
  }
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-stdin'];
  if (platform === 'darwin') {
    args.push('-f', 'avfoundation', '-i', `:${device}`);
  } else if (platform === 'linux') {
    args.push('-f', 'pulse', '-i', device);
  } else if (platform === 'win32') {
    args.push('-f', 'dshow', '-i', `audio=${device}`);
  } else {
    throw new Error('Aretha Voice EN supports Windows, macOS, and Linux.');
  }
  args.push('-t', '180', '-ac', String(CHANNELS), '-ar', String(SAMPLE_RATE), '-c:a', 'pcm_s16le', destination);
  return args;
}

module.exports = { APP_ID, SAMPLE_RATE, CHANNELS, getDataRoot, parseDeviceList, captureArguments };
