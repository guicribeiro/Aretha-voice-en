const {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  Notification,
  systemPreferences
} = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const { checkRecording } = require('./audio');
const { prepareModel } = require('./model');
const { configureSherpaLibraryPath } = require('./sherpa-runtime');
const { APP_ID, getDataRoot, parseDeviceList, captureArguments } = require('./platform');

const DEFAULT_SHORTCUTS = Object.freeze({ toggle: 'Alt+Shift+A', cancel: 'Alt+Shift+X' });
const dataRoot = getDataRoot(process.platform, process.env, os.homedir(), app.getPath('appData'));
app.setName('Aretha Voice EN');
app.setPath('userData', dataRoot);

const hasSingleInstance = app.requestSingleInstanceLock();
if (!hasSingleInstance) app.quit();

let mainWindow;
let previewWindow;
let recorder;
let recognitionWorker;
let captureClosed;
let state = 'idle';
let activeRun = 0;
let activeDirectory;
let pendingPreviewText = '';
let selectedDevice = '';
let config = {};
let pendingSave = Promise.resolve();
let lastMessage = 'Ready.';
let ffmpeg;
let modelDirectory;
let quitting = false;
let shutdownInProgress = false;
let cleanupComplete = false;
let shortcutsReady = false;
let shortcuts = { ...DEFAULT_SHORTCUTS };
let cancellation;
let modelPreparation;
let modelPreparationController;
let openedAtLogin = false;

function runtimeRoot() { return path.join(app.getPath('userData'), 'runtime'); }

function modelAvailable() {
  return ['encoder_model.ort', 'decoder_model_merged.ort', 'tokens.txt']
    .every(name => fs.existsSync(path.join(modelDirectory, name)));
}

function findFfmpeg() {
  const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const candidates = [
    ...((process.env.PATH || '').split(path.delimiter).filter(Boolean).map(directory => path.join(directory, name))),
    '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'
  ];
  return candidates.find(candidate => fs.existsSync(candidate)) || name;
}

function recordEvent(event, details = {}) {
  const safe = { time: new Date().toISOString(), event, platform: process.platform, ...details };
  const logPath = path.join(app.getPath('userData'), 'logs', 'events.jsonl');
  void fs.promises.mkdir(path.dirname(logPath), { recursive: true })
    .then(async () => {
      try {
        if ((await fs.promises.stat(logPath)).size > 1_000_000) await fs.promises.writeFile(logPath, '', { mode: 0o600 });
      } catch { /* The log may not exist yet. */ }
      await fs.promises.appendFile(logPath, JSON.stringify(safe) + '\n', { mode: 0o600 });
    })
    .catch(() => {});
}

function updateStatus(message) {
  lastMessage = message;
  const value = { state, message };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('voice:status', value);
}

function loadConfig() {
  const configPath = path.join(app.getPath('userData'), 'config.json');
  try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch { config = {}; }
  if (!config || typeof config !== 'object' || Array.isArray(config)) config = {};
  if (typeof config.device === 'string') selectedDevice = config.device;
  if (config.shortcuts && typeof config.shortcuts === 'object') {
    for (const key of ['toggle', 'cancel']) {
      if (typeof config.shortcuts[key] === 'string' && config.shortcuts[key].length <= 80) {
        shortcuts[key] = config.shortcuts[key];
      }
    }
  }
  config.shortcuts = { ...shortcuts };
  if (typeof config.startAtLogin !== 'boolean') config.startAtLogin = false;
}

async function saveConfig() {
  const configPath = path.join(app.getPath('userData'), 'config.json');
  const contents = JSON.stringify(config, null, 2) + '\n';
  pendingSave = pendingSave.catch(() => {}).then(async () => {
    await fs.promises.mkdir(path.dirname(configPath), { recursive: true });
    await fs.promises.writeFile(configPath + '.tmp', contents, { mode: 0o600 });
    await fs.promises.rename(configPath + '.tmp', configPath);
  });
  return pendingSave;
}

function runCommand(file, args, { allowNonZero = false } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(file, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (error) { reject(error); return; }
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk.toString(); });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-16384); });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0 || allowNonZero) resolve({ stdout, stderr, code });
      else reject(new Error(stderr.trim() || `${path.basename(file)} exited with code ${code}.`));
    });
  });
}

async function listDevices() {
  if (process.platform === 'linux') {
    const { stdout } = await runCommand('pactl', ['list', 'short', 'sources']);
    return { platform: process.platform, devices: parseDeviceList(process.platform, stdout) };
  }
  if (process.platform === 'darwin') {
    const { stderr } = await runCommand(ffmpeg, ['-hide_banner', '-f', 'avfoundation', '-list_devices', 'true', '-i', ''], { allowNonZero: true });
    return { platform: process.platform, devices: parseDeviceList(process.platform, '', stderr) };
  }
  if (process.platform === 'win32') {
    const { stderr } = await runCommand(ffmpeg, ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'], { allowNonZero: true });
    return { platform: process.platform, devices: parseDeviceList(process.platform, '', stderr) };
  }
  return { platform: process.platform, devices: [] };
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  mainWindow.show();
  mainWindow.focus();
}

function linuxAutostartPath() {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(configHome, 'autostart', `${APP_ID}.desktop`);
}

function quoteDesktopArgument(value) {
  if (/[\r\n\0]/.test(value)) throw new Error('The application path contains invalid characters.');
  const quoted = value.replace(/["\x60$\\]/g, char => '\\' + char).replace(/%/g, '%%');
  return '"' + quoted.replace(/\\/g, '\\\\') + '"';
}

async function setStartAtLogin(enabled) {
  if (!app.isPackaged) throw new Error('Automatic start is available in an installed app.');
  if (['darwin', 'win32'].includes(process.platform)) {
    app.setLoginItemSettings({ openAtLogin: enabled });
    if (app.getLoginItemSettings().openAtLogin !== enabled) {
      throw new Error('The operating system did not apply the sign-in setting. Check its startup-app permissions.');
    }
  } else if (process.platform === 'linux') {
    const entryPath = linuxAutostartPath();
    if (enabled) {
      await fs.promises.mkdir(path.dirname(entryPath), { recursive: true });
      const launcher = process.env.APPIMAGE || process.execPath;
      const contents = [
        '[Desktop Entry]', 'Type=Application', 'Name=Aretha Voice EN',
        'Comment=Local English voice dictation',
        `Exec=${quoteDesktopArgument(launcher)} --hidden`, 'Terminal=false',
        'X-GNOME-Autostart-enabled=true', ''
      ].join('\n');
      await fs.promises.writeFile(entryPath, contents, { encoding: 'utf8', mode: 0o644 });
    } else {
      await fs.promises.rm(entryPath, { force: true });
    }
  }
  config.startAtLogin = enabled;
  await saveConfig();
  return config.startAtLogin;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 560, height: 500, minWidth: 480, minHeight: 430,
    title: 'Aretha Voice EN',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true,
      nodeIntegration: false, sandbox: true
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.on('close', event => {
    if (!quitting && state !== 'idle') {
      event.preventDefault();
      if (shortcutsReady && !isWayland()) mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

async function startRecording(fromShortcut = false) {
  if (state !== 'idle' || quitting) return;
  state = 'starting';
  updateStatus('Preparing the microphone...');
  const run = ++activeRun;
  try {
    if (!fs.existsSync(ffmpeg)) throw new Error('FFmpeg was not found. Install FFmpeg and restart Aretha Voice EN.');
    if (!modelAvailable()) throw new Error('Download the English speech model from the Aretha Voice EN window before dictating.');
    if (process.platform === 'darwin') {
      const allowed = await systemPreferences.askForMediaAccess('microphone');
      if (!allowed) throw new Error('Microphone access was denied. Allow Aretha Voice EN in Privacy & Security settings.');
    }
    if (run !== activeRun) return;
    if (!selectedDevice) {
      const available = await listDevices();
      if (run !== activeRun) return;
      if (available.devices.length) {
        selectedDevice = typeof available.devices[0] === 'string' ? available.devices[0] : available.devices[0].id;
        config.device = selectedDevice;
        await saveConfig();
      } else {
        throw new Error('No microphone was found. Connect a microphone, then refresh the device list.');
      }
    }
    const directory = await fs.promises.mkdtemp(path.join(recordingsRoot(), 'session-'));
    if (run !== activeRun) { await fs.promises.rm(directory, { recursive: true, force: true }); return; }
    activeDirectory = directory;
    const wavPath = path.join(activeDirectory, 'recording.wav');
    const child = spawn(ffmpeg, captureArguments(process.platform, selectedDevice, wavPath), {
      windowsHide: true, stdio: ['pipe', 'ignore', 'pipe']
    });
    recorder = child;
    let stderr = '';
    child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-16384); });
    captureClosed = new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal, stderr })));
    await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    if (run !== activeRun) return;
    state = 'recording';
    recordEvent('recording-started', { source: fromShortcut ? 'shortcut' : 'button' });
    updateStatus(`Recording. Press ${shortcuts.toggle} to transcribe or ${shortcuts.cancel} to cancel.`);
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (isWayland()) mainWindow.showInactive();
      else if (shortcutsReady) mainWindow.hide();
    }
    const closeResult = await captureClosed;
    if (run === activeRun && state === 'recording') {
      if (closeResult.code === 0) { await finishRecording(); return; }
      state = 'idle';
      recordEvent('capture-failed');
      updateStatus(closeResult.stderr.trim().slice(-700) || 'Audio capture stopped unexpectedly. Check the microphone and try again.');
      await cleanActiveDirectory();
      showMainWindow();
    }
  } catch (error) {
    if (run === activeRun) {
      state = 'idle';
      recordEvent('recording-start-failed');
      updateStatus(error.message);
      await cleanActiveDirectory();
      showMainWindow();
    }
  }
}

function stopCapture() {
  const child = recorder;
  if (!child) return Promise.resolve();
  return new Promise(resolve => {
    const timeout = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }, 3000);
    child.once('close', () => { clearTimeout(timeout); resolve(); });
    if (child.exitCode === null && child.signalCode === null) {
      if (child.stdin?.writable) child.stdin.write('q\n');
      else child.kill('SIGINT');
    } else {
      clearTimeout(timeout);
      resolve();
    }
  });
}

async function finishRecording() {
  if (state !== 'recording') return;
  const run = activeRun;
  state = 'stopping';
  updateStatus('Finishing the recording...');
  await stopCapture();
  recorder = null;
  if (run !== activeRun || quitting) return;
  try {
    const result = await captureClosed;
    if (result.code !== 0 && !result.signal && result.code !== 255) {
      throw new Error(result.stderr.trim().slice(-700) || `FFmpeg exited with code ${result.code}.`);
    }
    await transcribe(run);
  } catch (error) {
    if (run === activeRun) {
      state = 'idle';
      recordEvent('capture-failed');
      updateStatus(error.message);
      await cleanActiveDirectory();
      showMainWindow();
    }
  }
}

function runRecognition(wavPath, run) {
  return new Promise((resolve, reject) => {
    try { configureSherpaLibraryPath(); }
    catch (error) { reject(error); return; }
    const worker = new Worker(path.join(__dirname, 'recognize-worker.js'));
    recognitionWorker = worker;
    let settled = false;
    const settle = (error, text) => {
      if (settled) return;
      settled = true;
      if (recognitionWorker === worker) recognitionWorker = null;
      error ? reject(error) : resolve(text);
    };
    worker.once('message', message => {
      if (message.run !== run) return;
      if (message.error) settle(new Error(message.error));
      else settle(null, message.text);
    });
    worker.once('error', error => settle(error));
    worker.once('exit', code => {
      if (!settled) settle(new Error(`Speech recognition worker stopped unexpectedly (${code}).`));
    });
    worker.postMessage({ run, wavPath, modelDirectory });
  });
}

async function transcribe(run) {
  if (run !== activeRun) return;
  state = 'transcribing';
  updateStatus('Transcribing locally...');
  const wavPath = path.join(activeDirectory, 'recording.wav');
  try {
    await checkRecording(wavPath);
    if (run !== activeRun || quitting) return;
    const text = await runRecognition(wavPath, run);
    if (run !== activeRun || quitting) return;
    recordEvent('transcription-finished');
    showPreview(text);
  } catch (error) {
    if (run !== activeRun || quitting) return;
    state = 'idle';
    recordEvent('transcription-failed');
    updateStatus(error.message);
    await cleanActiveDirectory();
    showMainWindow();
  }
}

function isWayland() {
  return process.platform === 'linux' && (Boolean(process.env.WAYLAND_DISPLAY) || process.env.XDG_SESSION_TYPE === 'wayland');
}

async function cleanActiveDirectory() {
  if (!activeDirectory) return;
  const directory = activeDirectory;
  activeDirectory = null;
  await fs.promises.rm(directory, { recursive: true, force: true });
}

function recordingsRoot() { return path.join(app.getPath('userData'), 'recordings'); }

async function cleanStaleRecordings() {
  const root = recordingsRoot();
  await fs.promises.mkdir(root, { recursive: true, mode: 0o700 });
  const entries = await fs.promises.readdir(root, { withFileTypes: true });
  const stale = entries.filter(entry => entry.isDirectory() && /^session-[a-zA-Z0-9]{6}$/.test(entry.name))
    .map(entry => fs.promises.rm(path.join(root, entry.name), { recursive: true, force: true }));
  await Promise.all(stale);
}

function cancelRecording() {
  if (!cancellation) cancellation = performCancel().finally(() => { cancellation = null; });
  return cancellation;
}

async function performCancel() {
  if (state === 'idle' && !activeDirectory) return;
  ++activeRun;
  state = 'cancelling';
  if (modelPreparationController) {
    modelPreparationController.abort();
    await modelPreparation?.catch(() => {});
  }
  await stopCapture();
  recorder = null;
  if (recognitionWorker) {
    const worker = recognitionWorker;
    recognitionWorker = null;
    await worker.terminate();
  }
  if (previewWindow && !previewWindow.isDestroyed()) previewWindow.close();
  await cleanActiveDirectory();
  state = 'idle';
  recordEvent('recording-cancelled');
  if (!quitting) {
    updateStatus('Dictation cancelled. The temporary audio was removed.');
    showMainWindow();
  }
}

function prepareEnglishModel() {
  if (modelAvailable()) return Promise.resolve(true);
  if (modelPreparation) return modelPreparation;
  modelPreparationController = new AbortController();
  const signal = modelPreparationController.signal;
  state = 'preparing-model';
  recordEvent('model-download-started');
  updateStatus('Downloading the English speech model...');
  modelPreparation = prepareModel({
    signal,
    onProgress: message => { if (!quitting) updateStatus(message); }
  }).then(() => {
    if (!quitting && state !== 'cancelling') {
      state = 'idle';
      recordEvent('model-download-finished');
      updateStatus('The English model is ready. Dictation can now run offline.');
    }
    return true;
  }).catch(error => {
    if (!quitting && state !== 'cancelling') {
      state = 'idle';
      recordEvent('model-setup-failed');
      updateStatus(error.message);
    }
    throw error;
  }).finally(() => {
    modelPreparation = null;
    modelPreparationController = null;
  });
  return modelPreparation;
}

function showPreview(text) {
  state = 'preview';
  pendingPreviewText = text;
  previewWindow = new BrowserWindow({
    width: 640, height: 460, minWidth: 440, minHeight: 360,
    title: 'Review dictation - Aretha Voice EN', show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true,
      nodeIntegration: false, sandbox: true
    }
  });
  previewWindow.loadFile(path.join(__dirname, 'preview.html'));
  previewWindow.once('ready-to-show', () => {
    if (!previewWindow || previewWindow.isDestroyed()) return;
    previewWindow.show();
    previewWindow.focus();
  });
  previewWindow.once('closed', async () => {
    previewWindow = null;
    pendingPreviewText = '';
    if (state === 'cancelling') return;
    state = 'idle';
    await cleanActiveDirectory();
    if (!quitting) { updateStatus('Ready.'); showMainWindow(); }
  });
  updateStatus('Review and edit the transcript before copying.');
}

function createApplicationMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{
    label: 'Aretha Voice EN',
    submenu: [
      { label: 'Show Aretha Voice EN', click: showMainWindow },
      { type: 'separator' }, { role: 'quit', label: 'Quit' }
    ]
  }]));
}

function shortcutHandlers() {
  return {
    toggle: () => {
      if (state === 'idle') startRecording(true);
      else if (state === 'recording') finishRecording();
    },
    cancel: cancelRecording
  };
}

function registerPair(next) {
  if (next.toggle === next.cancel) throw new Error('The start/stop and cancel shortcuts must be different.');
  globalShortcut.unregisterAll();
  const handlers = shortcutHandlers();
  let toggleOk = false;
  let cancelOk = false;
  let registrationError;
  try {
    toggleOk = globalShortcut.register(next.toggle, handlers.toggle);
    cancelOk = toggleOk && globalShortcut.register(next.cancel, handlers.cancel);
  } catch (error) { registrationError = error; }
  if (!toggleOk || !cancelOk) {
    globalShortcut.unregisterAll();
    const oldHandlers = shortcutHandlers();
    try {
      shortcutsReady = globalShortcut.register(shortcuts.toggle, oldHandlers.toggle) &&
        globalShortcut.register(shortcuts.cancel, oldHandlers.cancel);
    } catch { shortcutsReady = false; }
    if (!shortcutsReady) globalShortcut.unregisterAll();
    const reason = registrationError?.message ? ` (${registrationError.message})` : '';
    throw new Error(`Could not register ${!toggleOk ? next.toggle : next.cancel}${reason}. Another app may be using it. Buttons remain available.`);
  }
  shortcutsReady = true;
}

function registerShortcuts() { registerPair(shortcuts); }

async function setShortcuts(value) {
  const next = {
    toggle: String(value?.toggle || '').trim(),
    cancel: String(value?.cancel || '').trim()
  };
  if (!next.toggle || !next.cancel || next.toggle.length > 80 || next.cancel.length > 80) {
    throw new Error('Enter both shortcut combinations (for example, Alt+Shift+A).');
  }
  const previous = { ...shortcuts };
  registerPair(next);
  shortcuts = next;
  config.shortcuts = { ...next };
  try { await saveConfig(); }
  catch (error) {
    shortcuts = previous;
    registerPair(previous);
    config.shortcuts = previous;
    throw error;
  }
  updateStatus(`Shortcuts saved: ${next.toggle} to start/stop and ${next.cancel} to cancel.`);
  return { ...shortcuts };
}

function registerIpc() {
  ipcMain.handle('voice:devices', listDevices);
  ipcMain.handle('voice:state', () => ({
    state,
    message: state === 'preparing-model' ? lastMessage
      : state !== 'idle' ? 'Dictation is already in progress.'
        : !fs.existsSync(ffmpeg) ? 'Install FFmpeg and restart Aretha Voice EN.'
          : !modelAvailable() ? 'Download the local English model to finish setup.' : lastMessage,
    selectedDevice,
    modelAvailable: modelAvailable(),
    shortcuts: { ...shortcuts },
    shortcutsReady,
    startAtLogin: config.startAtLogin === true,
    startAtLoginAvailable: app.isPackaged && ['darwin', 'linux', 'win32'].includes(process.platform)
  }));
  ipcMain.handle('voice:select-device', async (_event, name) => {
    const device = String(name || '').trim();
    if (!device || device.length > 1024) throw new Error('Choose a valid microphone.');
    selectedDevice = device;
    config.device = selectedDevice;
    await saveConfig();
    return selectedDevice;
  });
  ipcMain.handle('voice:prepare-model', prepareEnglishModel);
  ipcMain.handle('voice:shortcuts', (_event, value) => setShortcuts(value));
  ipcMain.handle('voice:start-at-login', (_event, enabled) => setStartAtLogin(Boolean(enabled)));
  ipcMain.handle('voice:toggle', () => state === 'recording' ? finishRecording() : startRecording());
  ipcMain.handle('voice:cancel', cancelRecording);
  ipcMain.handle('voice:copy', (_event, text) => {
    const value = String(text ?? '');
    if (value.length > 50000) throw new Error('This transcript is too long to copy at once.');
    clipboard.writeText(value);
    return true;
  });
  ipcMain.handle('voice:preview-ready', () => {
    if (pendingPreviewText && previewWindow && !previewWindow.isDestroyed()) {
      previewWindow.webContents.send('preview:text', pendingPreviewText);
    }
    return true;
  });
  ipcMain.handle('voice:preview-close', () => {
    if (previewWindow && !previewWindow.isDestroyed()) previewWindow.close();
  });
  ipcMain.handle('voice:show-window', showMainWindow);
}

async function startApp() {
  if (!hasSingleInstance) return;
  if (!['win32', 'darwin', 'linux'].includes(process.platform)) {
    console.error('Aretha Voice EN supports Windows, macOS, and Linux.');
    app.quit();
    return;
  }
  if (process.platform === 'linux') app.setDesktopName(`${APP_ID}.desktop`);
  await app.whenReady();
  if (['darwin', 'win32'].includes(process.platform)) openedAtLogin = app.getLoginItemSettings().wasOpenedAtLogin === true;
  await cleanStaleRecordings().catch(() => recordEvent('stale-recording-cleanup-failed'));
  loadConfig();
  ffmpeg = findFfmpeg();
  modelDirectory = path.join(runtimeRoot(), 'models', 'moonshine-base-en');
  registerIpc();
  createApplicationMenu();
  createMainWindow();
  try { registerShortcuts(); }
  catch (error) { updateStatus(error.message); recordEvent('shortcut-registration-failed'); }
  if (process.argv.includes('--hidden') || openedAtLogin) {
    if (shortcutsReady && !isWayland()) mainWindow.hide();
  }
  app.on('activate', showMainWindow);
  app.on('second-instance', showMainWindow);
  recordEvent('app-started');
}

app.on('before-quit', event => {
  if (cleanupComplete) return;
  event.preventDefault();
  if (shutdownInProgress) return;
  shutdownInProgress = true;
  quitting = true;
  globalShortcut.unregisterAll();
  Promise.resolve(cancelRecording()).finally(() => {
    cleanupComplete = true;
    app.quit();
  }).catch(() => { recordEvent('shutdown-cleanup-failed'); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
startApp().catch(error => { console.error(error); recordEvent('startup-failed'); app.quit(); });
