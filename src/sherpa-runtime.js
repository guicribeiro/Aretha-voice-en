const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function platformPackageName(platform = os.platform(), arch = os.arch()) {
  const platformName = platform === 'win32' ? 'win' : platform;
  return `sherpa-onnx-${platformName}-${arch}`;
}

function replaceAsarWithUnpacked(directory) {
  return directory.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
}

function configureSherpaLibraryPath(options = {}) {
  const platform = options.platform || os.platform();
  const arch = options.arch || os.arch();
  const env = options.env || process.env;
  const exists = options.exists || fs.existsSync;
  const pathApi = options.pathApi || path;
  const resolve = options.resolve || (() => require.resolve('sherpa-onnx-node'));
  const entry = options.packageEntry || resolve();
  const packageRoot = pathApi.dirname(pathApi.dirname(entry));
  const packageName = platformPackageName(platform, arch);
  let nativeDirectory = pathApi.join(packageRoot, packageName);
  if (nativeDirectory.toLowerCase().includes(`${pathApi.sep}app.asar${pathApi.sep}`)) {
    const unpacked = replaceAsarWithUnpacked(nativeDirectory);
    if (exists(unpacked)) nativeDirectory = unpacked;
  }
  if (!exists(nativeDirectory)) {
    throw new Error(`The sherpa-onnx native runtime for ${platform}/${arch} is missing. Reinstall the app dependencies for this computer.`);
  }

  const key = platform === 'darwin' ? 'DYLD_LIBRARY_PATH'
    : platform === 'linux' ? 'LD_LIBRARY_PATH'
      : platform === 'win32' ? 'PATH' : '';
  if (key) {
    const current = (env[key] || '').split(pathApi.delimiter).filter(Boolean);
    if (!current.some(entryPath => pathApi.resolve(entryPath).toLowerCase() === pathApi.resolve(nativeDirectory).toLowerCase())) {
      env[key] = [nativeDirectory, ...current].join(pathApi.delimiter);
    }
  }
  return nativeDirectory;
}

module.exports = { platformPackageName, replaceAsarWithUnpacked, configureSherpaLibraryPath };
