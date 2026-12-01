const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');

function makeWave() {
  const wav = Buffer.alloc(44 + 32000);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(32000, 40);
  wav.writeInt16LE(1, 44);
  return wav;
}

async function until(check) {
  for (let i = 0; i < 500; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('Timed out waiting for the app state.');
}

async function launch(t, { pauseRecognition = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aretha-en-main-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const local = path.join(root, 'local');
  fs.mkdirSync(local, { recursive: true });
  fs.writeFileSync(path.join(root, 'ffmpeg.exe'), '');
  const model = path.join(local, 'ArethaVoiceEN', 'runtime', 'models', 'moonshine-base-en');
  fs.mkdirSync(model, { recursive: true });
  for (const name of ['encoder_model.ort', 'decoder_model_merged.ort', 'tokens.txt']) fs.writeFileSync(path.join(model, name), 'fixture');
  const shortcuts = new Map();
  const ipc = new Map();
  const calls = [];
  const copied = [];
  const workers = [];
  let userData = '';
  let recognitionResponse;
  let recordingReady = false;

  const app = Object.assign(new EventEmitter(), {
    isPackaged: false,
    requestSingleInstanceLock: () => true,
    setName() {},
    setPath(name, value) { if (name === 'userData') userData = value; },
    getPath(name) { return name === 'appData' ? root : userData; },
    setDesktopName() {},
    whenReady: async () => {},
    quit() {},
    getLoginItemSettings: () => ({}),
    setLoginItemSettings() {}
  });

  class Window extends EventEmitter {
    static getFocusedWindow() { return null; }
    constructor(options) {
      super();
      this.options = options;
      this.webContents = { send() {} };
    }
    show() {}
    focus() {}
    hide() {}
    showInactive() {}
    isDestroyed() { return false; }
    loadFile() {}
    close() { this.emit('closed'); }
  }

  class FakeWorker extends EventEmitter {
    constructor() { super(); workers.push(this); this.run = undefined; }
    postMessage(message) {
      this.run = message.run;
      if (!pauseRecognition) setImmediate(() => {
        recognitionResponse = { run: message.run, text: 'A test transcript.' };
        this.emit('message', recognitionResponse);
        this.emit('exit', 0);
      });
    }
    terminate() {
      this.emit('exit', 1);
      return Promise.resolve(1);
    }
  }

  function spawn(file, args) {
    calls.push({ file, args });
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      stdin: new PassThrough(),
      exitCode: null,
      signalCode: null
    });
    let closed = false;
    const end = code => {
      if (closed) return;
      closed = true;
      child.exitCode = code;
      child.emit('close', code, null);
    };
    child.kill = () => { setImmediate(() => end(255)); return true; };
    child.stdin.on('data', value => {
      if (value.toString().includes('q')) setImmediate(() => end(0));
    });
    setImmediate(() => {
      child.emit('spawn');
      if (args.includes('-list_devices')) {
        child.stderr.write('[dshow] "USB Microphone" (audio)\n');
        end(1);
      } else if (args.includes('-ar')) {
        fs.writeFileSync(args.at(-1), makeWave());
        recordingReady = true;
      }
    });
    return child;
  }

  const electron = {
    app,
    BrowserWindow: Window,
    clipboard: { writeText: value => copied.push(value) },
    globalShortcut: {
      register: (key, callback) => { shortcuts.set(key, callback); return true; },
      unregisterAll: () => shortcuts.clear(),
      unregister: key => shortcuts.delete(key)
    },
    ipcMain: { handle: (name, callback) => ipc.set(name, callback) },
    Menu: { buildFromTemplate: value => value, setApplicationMenu() {} },
    Notification: { isSupported: () => false },
    systemPreferences: { askForMediaAccess: async () => true }
  };
  const mocks = {
    electron,
    'node:child_process': { spawn },
    'node:os': { homedir: () => root },
    'node:worker_threads': { Worker: FakeWorker },
    './audio': require('../src/audio'),
    './model': { prepareModel: async () => true },
    './sherpa-runtime': { configureSherpaLibraryPath() {} },
    './platform': require('../src/platform')
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');
  vm.runInNewContext(source, {
    require: name => Object.prototype.hasOwnProperty.call(mocks, name) ? mocks[name] : require(name),
    console,
    process: { platform: 'win32', env: { PATH: root, LOCALAPPDATA: local }, argv: [] },
    __dirname: path.resolve(__dirname, '../src'),
    setTimeout, clearTimeout, Promise
  });
  await until(() => shortcuts.size === 2 && ipc.has('voice:state'));
  const invoke = (name, ...args) => ipc.get('voice:' + name)({}, ...args);
  const state = () => invoke('state');
  async function start() {
    void invoke('toggle');
    await until(() => recordingReady && state().state === 'recording');
  }
  return { root, shortcuts, ipc, calls, copied, workers, state, invoke, start,
    get userData() { return userData; }, get recognitionResponse() { return recognitionResponse; } };
}

test('Windows recording flows through DirectShow, a cancellable worker, review, and explicit copy', async t => {
  const app = await launch(t);
  await app.start();
  const completion = app.invoke('toggle');
  await completion;
  await until(() => app.state().state === 'preview');
  assert.ok(app.calls.some(call => call.args.includes('dshow') && call.args.includes('audio=USB Microphone')));
  assert.equal(app.state().shortcuts.toggle, 'Alt+Shift+A');
  assert.equal(app.state().shortcuts.cancel, 'Alt+Shift+X');
  assert.deepEqual(app.copied, []);
  app.invoke('copy', 'Edited words.');
  assert.deepEqual(app.copied, ['Edited words.']);
  app.invoke('preview-close');
  await until(() => app.state().state === 'idle' &&
    fs.readdirSync(path.join(app.userData, 'recordings')).length === 0);
  assert.equal(fs.readdirSync(path.join(app.userData, 'recordings')).length, 0);
});

test('cancelling model inference suppresses a late transcript and clears the session', async t => {
  const app = await launch(t, { pauseRecognition: true });
  await app.start();
  const completion = app.invoke('toggle');
  await until(() => app.state().state === 'transcribing');
  await until(() => app.workers.length === 1);
  const cancelled = app.invoke('cancel');
  await cancelled;
  await completion;
  assert.equal(app.state().state, 'idle');
  assert.deepEqual(app.copied, []);
  assert.equal(fs.readdirSync(path.join(app.userData, 'recordings')).length, 0);
  const worker = app.workers[0];
  worker.emit('message', { run: worker.run, text: 'Must not be delivered.' });
  assert.deepEqual(app.copied, []);
});

