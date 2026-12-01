const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { platformPackageName, replaceAsarWithUnpacked, configureSherpaLibraryPath } = require('../src/sherpa-runtime');

test('maps platform architectures to the sherpa native packages', () => {
  assert.equal(platformPackageName('win32', 'x64'), 'sherpa-onnx-win-x64');
  assert.equal(platformPackageName('darwin', 'arm64'), 'sherpa-onnx-darwin-arm64');
  assert.equal(platformPackageName('linux', 'x64'), 'sherpa-onnx-linux-x64');
});

test('adds the native Windows package folder to PATH', () => {
  const modules = path.join('C:', 'app', 'node_modules');
  const entry = path.join(modules, 'sherpa-onnx-node', 'index.js');
  const expected = path.join(modules, 'sherpa-onnx-win-x64');
  const env = { PATH: 'C:\\Windows\\System32' };
  const actual = configureSherpaLibraryPath({
    platform: 'win32', arch: 'x64', packageEntry: entry, env,
    exists: value => value === expected
  });
  assert.equal(actual, expected);
  assert.ok(env.PATH.startsWith(expected + path.delimiter));
});

test('uses the unpacked native library folder for packaged Linux apps', () => {
  const modules = path.posix.join('/opt/aretha/resources/app.asar', 'node_modules');
  const entry = path.posix.join(modules, 'sherpa-onnx-node', 'index.js');
  const packaged = path.posix.join(modules, 'sherpa-onnx-linux-x64');
  const unpacked = replaceAsarWithUnpacked(packaged);
  const env = { LD_LIBRARY_PATH: '/usr/lib' };
  const actual = configureSherpaLibraryPath({
    platform: 'linux', arch: 'x64', pathApi: path.posix, packageEntry: entry, env,
    exists: value => value === unpacked
  });
  assert.equal(actual, unpacked);
  assert.ok(env.LD_LIBRARY_PATH.startsWith(unpacked + path.posix.delimiter));
  assert.ok(unpacked.includes('app.asar.unpacked'));
});

test('reports a useful setup error when a platform native package is missing', () => {
  assert.throws(() => configureSherpaLibraryPath({
    platform: 'linux', arch: 'x64', packageEntry: '/app/node_modules/sherpa-onnx-node/index.js',
    env: {}, exists: () => false
  }), /native runtime for linux\/x64 is missing/);
});

