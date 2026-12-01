# Changelog

## 0.1.0-alpha.1 - local development preview

- Created a separate English-language desktop app identity and per-user data root.
- Added microphone discovery and FFmpeg capture argument builders for Windows DirectShow, macOS AVFoundation, and Linux PulseAudio.
- Added local sherpa-onnx Moonshine Base English recognition in a worker that can be terminated when a session is cancelled.
- Added editable transcript review and explicit clipboard copy.
- Added configurable global start/stop and cancel shortcuts, with visible button fallbacks.
- Added per-user sign-in startup and a runtime download script with SHA-256 checks for the archive and each model file.
- Added event-only JSONL diagnostics that omit audio, transcript, and microphone names.
- Public release, installer, native microphone, packaged native addon, and comparative model checks are not yet complete.

