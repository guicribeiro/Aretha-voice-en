const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function read(file) { return fs.readFileSync(path.join(root, file), 'utf8'); }

test('package metadata carries a distinct English desktop identity', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'aretha-voice-en');
  assert.equal(pkg.build.appId, 'com.aretha.voiceen');
  assert.equal(pkg.build.productName, 'Aretha Voice EN');
  assert.equal(pkg.desktopName, 'com.aretha.voiceen');
  assert.equal(pkg.dependencies['sherpa-onnx-node'], '2.0.3');
  assert.equal(pkg.build.files.includes('src/**/*'), true);
  assert.equal(pkg.build.win.target[0], 'nsis');
});

test('UI documents and scripts use English language and required controls exist', () => {
  for (const [htmlName, scriptName] of [['src/index.html', 'src/renderer.js'], ['src/preview.html', 'src/preview.js']]) {
    const html = read(htmlName);
    const code = read(scriptName);
    assert.match(html, /<html lang="en">/);
    assert.match(html, /Content-Security-Policy/);
    for (const [, id] of code.matchAll(/getElementById\('([^']+)'\)/g)) {
      assert.ok(html.includes('id="' + id + '"'), id + ' is missing from ' + htmlName);
    }
    for (const [, asset] of html.matchAll(/(?:src|href)="([^" ]+)"/g)) {
      assert.ok(fs.existsSync(path.join(root, 'src', asset)));
    }
  }
});

test('preload IPC methods have main-process handlers and no automatic paste API', () => {
  const main = read('src/main.js');
  const bridge = read('src/preload.js');
  for (const [, channel] of bridge.matchAll(/ipcRenderer\.invoke\('([^']+)'/g)) {
    assert.ok(main.includes("ipcMain.handle('" + channel + "'"), 'missing IPC handler for ' + channel);
  }
  assert.doesNotMatch(bridge, /autoPaste|paste/i);
  assert.doesNotMatch(main, /voice:auto-paste|tryAutoPaste/);
});

test('EN application source does not reuse PT app ID or storage directory', () => {
  const platform = read('src/platform.js');
  const main = read('src/main.js');
  assert.match(platform, /com\.aretha\.voiceen/);
  assert.match(platform, /ArethaVoiceEN/);
  assert.match(platform, /aretha-voice-en/);
  assert.doesNotMatch(platform + main, /voicept|voice-pt/i);
});

test('model setup pins the upstream archive and validates archive and model hashes', () => {
  const setup = read('src/model.js');
  assert.match(setup, /github\.com\/k2-fsa\/sherpa-onnx\/releases\/download\/asr-models/);
  assert.match(setup, /43232c1d13013d37317163baec3135bd771a186a4356f28c889bab453bb0e891/);
  for (const hash of [
    '7c66495948d0d08ec1af454cd4b5514862ae6511e94712a60e6d83eaec8dc8cf',
    'd9d7b333af34bc552580576ddcf248a1c6c839e0d3b43b09afb9376ed009899d',
    '2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049'
  ]) assert.ok(setup.includes(hash));
});

test('diagnostic event names exclude microphone names, transcript, and audio payloads', () => {
  const main = read('src/main.js');
  assert.match(main, /function recordEvent\(event, details = \{\}\)/);
  assert.match(main, /recordEvent\('transcription-finished'\)/);
  assert.doesNotMatch(main, /recordEvent\([^\n]*(?:text|wavPath|selectedDevice)/i);
});

