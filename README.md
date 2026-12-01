# Aretha Voice EN

**Local English voice dictation for Windows, macOS, and Linux.** The English edition is an independent application and data store. It does not replace the Portuguese edition.

> **Development preview - v0.1.0-alpha.1.** This public repository contains source code and automated checks. Native microphone, packaged app, and model comparison checks have not yet passed on the target computers. No installer or GitHub release artifact is available yet.

## What it does

- Records English speech after you start it with a button or global shortcut.
- Runs offline speech recognition with sherpa-onnx and the quantized Moonshine Base English model.
- Opens an editable transcript for review and explicit copy to the clipboard.
- Offers configurable start/stop and cancel shortcuts; buttons remain available if a shortcut cannot be registered.
- Keeps recording files in the app's private data folder and removes them after review, cancellation, or the next launch after an interrupted shutdown.
- Writes small diagnostic events without transcript text or audio.

Default shortcuts are **Alt+Shift+A** to start/stop and **Alt+Shift+X** to cancel. A recording is limited to three minutes. Aretha does not insert text into another app automatically.

## Requirements

- Node.js 22 or newer and npm.
- FFmpeg available on PATH for microphone capture.
- A microphone and a desktop session that permits global shortcuts.
- About 135 MiB free for the English model, in addition to the app and dependencies.

On macOS, install FFmpeg with Homebrew (brew install ffmpeg). On Debian or Ubuntu, install ffmpeg and pulseaudio-utils; a PulseAudio-compatible service is needed for PipeWire. On Windows, install a Windows FFmpeg build and ensure ffmpeg.exe is on PATH. The model setup script uses the platform tar utility (included with current Windows 10/11 installations).

## Install and run from source

Run these commands from this directory:

~~~sh
npm install
npm test
npm run prepare:runtime
npm start
~~~

The first model setup downloads the pinned Moonshine Base English archive from the sherpa-onnx release. It verifies the archive and all three model files with SHA-256, then installs them only after validation. Once prepared, transcription works without an internet connection. FFmpeg is installed separately and stays outside the app package.

The application model is stored separately for each edition and user:

| System | Aretha Voice EN data and model folder |
| --- | --- |
| Windows | %LOCALAPPDATA%\ArethaVoiceEN |
| macOS | ~/Library/Application Support/ArethaVoiceEN |
| Linux | ${XDG_DATA_HOME:-~/.local/share}/aretha-voice-en |

Configuration, the downloaded model, diagnostic events, and temporary recordings stay inside this EN data root (Linux sign-in startup uses a separately named com.aretha.voiceen.desktop entry under the user's autostart folder). The PT app, PT model, Voice PT.lnk, and the old TUI plugin are not managed by this project.

## First use

1. If the model is not installed, review its source and download size in the app, then choose **Download English model**. Setup can be cancelled and retried.
2. Start Aretha Voice EN and choose a microphone. Use **Refresh** if you connect it later.
3. Keep the shown shortcut combinations or enter new Electron shortcut combinations and select **Save shortcuts**.
4. Press **Alt+Shift+A** or **Start dictation**. Press the same shortcut or **Stop and transcribe** when done.
5. Edit the English transcript, then choose **Copy transcript**. **Discard** closes the preview without copying.
6. Press **Alt+Shift+X** or **Cancel** to stop a recording, cancel model setup, or discard an in-progress recognition.

If a shortcut is already taken, Aretha shows the registration error and keeps its on-screen controls available. On Wayland, desktop portals may deny global shortcuts; keep the app visible while recording so the stop and cancel buttons remain accessible.

## Platform behavior and current limits

| Platform | Capture backend | Notes |
| --- | --- | --- |
| Windows | FFmpeg DirectShow | The selected device is passed to FFmpeg as a DirectShow audio source. |
| macOS | FFmpeg AVFoundation | The app asks macOS for microphone access when recording starts. |
| Linux | FFmpeg PulseAudio input | PipeWire requires PulseAudio compatibility. Global shortcut behavior depends on the desktop portal and compositor. |

The model and package support information do not replace native app QA. Real microphone access, shortcut portals, native addon loading inside packaged Electron, installation, and removal are still pending on Windows, macOS Intel/Apple Silicon, Linux X11, and Linux Wayland. See QA.md and docs/model-evaluation.md for what is and is not verified.

## Package locally

Build on a native runner for the target platform:

~~~sh
npm run dist:win
npm run dist:mac
npm run dist:linux
~~~

Outputs go to release/. A generated package is not considered supported until the native addon loads, the model runs offline, and a real microphone and shortcuts pass on that system. macOS public distribution also needs signing and notarization. These commands do not publish anything.

## Privacy and diagnostics

Audio capture only runs after an explicit start action. The WAV is stored temporarily in the EN recordings folder and deleted after cancellation or when the review window closes; stale session folders are cleaned on next launch. Diagnostic JSONL events contain event names, timestamps, and platform only. They never include audio, transcript text, microphone labels, file contents, or model output.

All recognition is local. The app does not require an account or API key. The setup command makes an explicit model download; after that, recognition is offline. **Copy transcript** is the only text delivery action in this preview.

## Development

~~~sh
npm test
~~~

The current tests cover platform data-root isolation, audio-device parsing, capture argument construction, WAV validation, the sherpa recognizer contract, English UI assets, and package identity. They are not a substitute for testing a physical microphone or native Electron packages on each operating system.

See CHANGELOG.md for the local alpha scope. Review component licenses in THIRD-PARTY-NOTICES.md.

## Related edition

The existing Portuguese edition is maintained separately at https://github.com/guicribeiro/Aretha-voice-pt. This directory is a new English implementation and does not update or install either edition.


