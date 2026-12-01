const status = document.getElementById('status');
const dot = document.getElementById('status-dot');
const toggleButton = document.getElementById('toggle');
const cancelButton = document.getElementById('cancel');
const deviceSelect = document.getElementById('device');
const modelButton = document.getElementById('model-setup');
const refreshButton = document.getElementById('refresh-devices');
const startAtLoginCheckbox = document.getElementById('start-at-login');
const shortcutToggle = document.getElementById('shortcut-toggle');
const shortcutCancel = document.getElementById('shortcut-cancel');
let deviceScanMessage = '';
let modelInstalled = false;

function updateModelControl(state = 'idle') {
  modelButton.hidden = modelInstalled;
  modelButton.disabled = state === 'preparing-model';
  modelButton.textContent = state === 'preparing-model'
    ? 'Downloading English model...'
    : 'Download English model (about 135 MiB)';
}

async function refreshAppState() {
  const value = await window.arethaVoice.state();
  modelInstalled = value.modelAvailable;
  updateModelControl(value.state);
  return value;
}

async function refreshDevices() {
  refreshButton.disabled = true;
  deviceSelect.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Choose a microphone';
  deviceSelect.append(placeholder);
  try {
    const result = await window.arethaVoice.devices();
    for (const item of result.devices) {
      const option = document.createElement('option');
      option.value = typeof item === 'string' ? item : item.id;
      option.textContent = typeof item === 'string' ? item : item.name;
      deviceSelect.append(option);
    }
    const saved = await window.arethaVoice.state();
    modelInstalled = saved.modelAvailable;
    updateModelControl(saved.state);
    const options = [...deviceSelect.options].filter(option => option.value);
    const hasSavedDevice = options.some(option => option.value === saved.selectedDevice);
    deviceSelect.value = hasSavedDevice ? saved.selectedDevice : (options[0]?.value || '');
    if (deviceSelect.value && !hasSavedDevice) await window.arethaVoice.selectDevice(deviceSelect.value);
    if (result.devices.length === 0) {
      deviceScanMessage = result.platform === 'linux'
        ? 'No microphone found. Check that PulseAudio or PipeWire compatibility is available.'
        : 'No microphone found. Connect a microphone and refresh the list.';
      status.textContent = deviceScanMessage;
    } else {
      deviceScanMessage = '';
    }
  } catch (error) {
    deviceScanMessage = `Could not list microphones: ${error.message}`;
    status.textContent = deviceScanMessage;
  } finally {
    refreshButton.disabled = false;
  }
}

deviceSelect.addEventListener('change', () => {
  if (deviceSelect.value) window.arethaVoice.selectDevice(deviceSelect.value).catch(error => { status.textContent = error.message; });
});
refreshButton.addEventListener('click', refreshDevices);
modelButton.addEventListener('click', async () => {
  modelButton.disabled = true;
  modelButton.textContent = 'Preparing download...';
  try { await window.arethaVoice.prepareModel(); }
  catch (error) { status.textContent = error.message; }
  finally {
    try { const value = await refreshAppState(); if (!deviceScanMessage) status.textContent = value.message; }
    catch { modelButton.disabled = false; }
  }
});
startAtLoginCheckbox.addEventListener('change', async () => {
  try { await window.arethaVoice.setStartAtLogin(startAtLoginCheckbox.checked); }
  catch (error) { startAtLoginCheckbox.checked = !startAtLoginCheckbox.checked; status.textContent = error.message; }
});
document.getElementById('save-shortcuts').addEventListener('click', async () => {
  try {
    const saved = await window.arethaVoice.setShortcuts({ toggle: shortcutToggle.value, cancel: shortcutCancel.value });
    shortcutToggle.value = saved.toggle;
    shortcutCancel.value = saved.cancel;
  } catch (error) { status.textContent = error.message; }
});
toggleButton.addEventListener('click', async () => {
  try { await window.arethaVoice.toggle(); }
  catch (error) { status.textContent = error.message; }
});
cancelButton.addEventListener('click', () => window.arethaVoice.cancel());

window.arethaVoice.onStatus(value => {
  status.textContent = value.message;
  updateModelControl(value.state);
  dot.classList.toggle('active', value.state === 'recording');
  toggleButton.querySelector('span').textContent = value.state === 'recording' ? 'Stop and transcribe' : 'Start dictation';
  toggleButton.disabled = ['starting', 'cancelling', 'stopping', 'transcribing', 'preparing-model', 'preview'].includes(value.state);
  cancelButton.disabled = value.state === 'idle';
});

window.arethaVoice.state().then(value => {
  modelInstalled = value.modelAvailable;
  updateModelControl(value.state);
  startAtLoginCheckbox.checked = value.startAtLogin;
  startAtLoginCheckbox.disabled = !value.startAtLoginAvailable;
  shortcutToggle.value = value.shortcuts.toggle;
  shortcutCancel.value = value.shortcuts.cancel;
  document.getElementById('toggle-key').textContent = value.shortcuts.toggle;
  document.getElementById('cancel-key').textContent = value.shortcuts.cancel;
  if (!value.shortcutsReady) status.textContent = `${value.message} Global shortcut unavailable; use the buttons or choose new shortcuts.`;
  else if (!deviceScanMessage) status.textContent = value.message;
});
refreshDevices();
