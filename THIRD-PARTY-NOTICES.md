# Third-party notices

Aretha Voice EN source code is provided under the MIT License. Third-party runtime packages, model weights, and FFmpeg builds have separate terms.

| Component | Version or source | License / notes |
| --- | --- | --- |
| Electron | 45.5.0 in package.json | MIT; desktop runtime. |
| electron-builder | 26.18.1 in package.json | MIT; development and packaging tool. |
| sherpa-onnx-node | 2.0.3 in package.json | Apache-2.0; native offline speech runtime. Recheck notices for bundled native libraries in the exact downloaded package before distributing installers. |
| Moonshine Base English v2, quantized sherpa-onnx export | Official sherpa-onnx asr-models release, archive and file hashes pinned by src/model.js | English model is MIT under the upstream Moonshine license. The checksum source and model links are recorded in docs/model-evaluation.md. Keep upstream license terms with model data and verify notices before public distribution. |
| FFmpeg | Separately installed from the user's operating system or chosen build | Not bundled. License depends on the exact build and enabled codecs. |
| Node.js | User-provided development runtime | MIT. |

This development preview does not redistribute FFmpeg or model binaries in its installer. Before publishing installers, audit the exact npm package contents and each operating system's FFmpeg distribution, include required notices, and review whether any bundled dependency changes the license obligations.

