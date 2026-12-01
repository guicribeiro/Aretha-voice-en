# QA report - Aretha Voice EN

**Build:** 0.1.0-alpha.1  
**Status:** public source preview; not approved as a public beta.

## Scope delivered for the alpha preview

- Created a separate Aretha Voice EN project and product identity.
- Added explicit user-data roots for Windows, macOS, and Linux.
- Added platform-specific FFmpeg device discovery and capture argument builders for DirectShow, AVFoundation, and PulseAudio.
- Added the English Moonshine/sherpa-onnx recognition adapter in a worker that can be stopped independently.
- Added English review, edit, copy, configurable shortcut, and sign-in startup flows.
- Added a runtime setup script with pinned archive and per-file SHA-256 validation.
- Added in-app model download progress, cancellation, retry, and native shared-library path setup for sherpa-onnx.
- Added diagnostics that record event identifiers, time, and platform only.

## Verification status

| Check | Result | Limits |
| --- | --- | --- |
| Source syntax and automated tests | JavaScript syntax checks passed; 28 tests passed locally with Node.js 24.18.0. GitHub Actions run #2 passed on Windows, macOS, and Ubuntu. | Includes mocked Windows end-to-end capture/review/cancel flow, SHA logic, platform adapters, and static interface/package checks. Does not open the Electron UI or load the native addon. |
| npm dependency install and lockfile | Blocked in this session | `npm install --package-lock-only --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=15000` failed with EACCES while contacting registry.npmjs.org; no lockfile or native dependency install was produced. |
| Model download and inference | Not run | npm registry access was denied in this session. The app-side download path only received an abort/retry-path unit test; the approximately 135 MiB model was not downloaded and inference was not run. |
| FFmpeg microphone capture | Not run on physical hardware | Current host is Windows; macOS and Linux devices are unavailable here. |
| Electron packaged app | Not built | Requires the lockfile, installed dependencies, and native runners. Native library search paths are configured in code but remain unverified in an actual Electron package. |
| Windows/macOS/Linux installers | Not built | A native build and install acceptance pass are still required for each platform. |
| Model comparison | Not run | No approved test corpus or native inference runtime was available. See docs/model-evaluation.md. |
| Public source repository | Published | https://github.com/guicribeiro/Aretha-voice-en contains the 31-file EN project, README, license, QA/model notes, and CI workflow. No GitHub release or installer has been published. |

## Acceptance evidence still required

Before calling an OS supported, build and install on a representative machine, load the sherpa native addon in the packaged app, download and verify the model, record and review a real English phrase, copy the edited text, cancel during recording and inference, and repeat with the network disabled. Record the machine, CPU, operating system, architecture, FFmpeg version, app build, model hash, and outcome.

Test Windows 11 x64, macOS Apple Silicon and Intel, Linux x64 X11, and Linux Wayland. For Wayland, test each desktop portal state (accepted, denied, unavailable) and confirm that the visible buttons can stop and cancel recording. Test real microphone permission denial/recovery on macOS. Check that simultaneous PT and EN runs use separate shortcuts and data roots and that removing EN leaves PT data and startup entries untouched.

This public source alpha has no microphone measurements, no model accuracy claims, no lockfile, no signed packages, and no release artifacts. It is ready for code review and the next round of native integration checks, not for a public beta claim.


