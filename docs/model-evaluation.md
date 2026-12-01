# English model evaluation record

## Current implementation candidate

The app is wired to sherpa-onnx 2.0.3 with the quantized Moonshine Base English v2 package named sherpa-onnx-moonshine-base-en-quantized-2026-02-27. The recognizer runs on CPU and loads a WAV only after recording has stopped. This is a provisional integration choice; quality has not been measured in Aretha Voice EN.

The setup script pins the sherpa-onnx release archive SHA-256 and verifies these model files after extraction. The archive and file digests were cross-referenced against a public mirror that identifies them as unchanged copies of the upstream release; confirm the archive digest against the upstream artifact before publishing installers:

| File | SHA-256 |
| --- | --- |
| encoder_model.ort | 7c66495948d0d08ec1af454cd4b5514862ae6511e94712a60e6d83eaec8dc8cf |
| decoder_model_merged.ort | d9d7b333af34bc552580576ddcf248a1c6c839e0d3b43b09afb9376ed009899d |
| tokens.txt | 2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049 |

## Candidates to compare

| Candidate | Runtime | Purpose | Status |
| --- | --- | --- | --- |
| Moonshine Base English quantized | sherpa-onnx | App's provisional default; around 135 MiB model files | Integration written; inference not run here |
| Parakeet TDT v2 INT8 | sherpa-onnx | Higher-size English quality comparison; verify model provenance, license, and size before use | Not installed or measured |
| Whisper Base English | whisper.cpp | Control/reference for relative transcription quality | Not installed or measured |

Do not treat published model benchmarks as an Aretha measurement. The chosen default can change after the same audio has been run through each candidate.

## Repeatable evaluation protocol

1. Record the sherpa-onnx package version, model package name, all model hashes, CPU, RAM, OS, architecture, FFmpeg version, and app commit.
2. Use a fixed set of public audio files with compatible use terms and consented recordings. Keep the audio, transcript references, and personal data out of this source repository.
3. Include read and spontaneous English, multiple English varieties, Brazilian-accented English, technical vocabulary, names, acronyms, numbers, dates, currency, addresses, pauses, self-corrections, quiet speech, background noise, and digital silence.
4. Split speakers and recordings into tuning and final evaluation groups. Never tune a prompt or normalizer on the final group.
5. For each sample and candidate, record raw output, elapsed time, peak memory, and whether silence/noise produced text. Keep raw audio and transcripts in the private benchmark workspace.
6. Report normalized word error rate overall and by speech group. Report punctuation/capitalization, critical term and number accuracy, silence false-positive rate, median and p95 stop-to-preview latency, cold and warm runs, and peak memory separately.
7. Reject any candidate whose license/provenance cannot be established, whose packaged native runtime cannot load, that loses output after cancellation, or that repeatedly hallucinates text from silence.
8. Choose one model only after quality and latency are acceptable for the reference CPU and the improvement justifies the model size. Document trade-offs and keep the measurements with the eventual release review.

## Results

No benchmark measurements are available yet. The current execution could not install sherpa-onnx-node from npm or download the model archive, and no consented or selected benchmark corpus was supplied. Accuracy, latency, memory, punctuation behavior, and suitability for Brazilian-accented English remain unknown. Do not make model-quality claims until the protocol above has been run.

## Source links

- sherpa-onnx [Moonshine v2 model instructions](https://k2-fsa.github.io/sherpa/onnx/moonshine/models-v2.html)
- sherpa-onnx [Node.js addon installation and native library paths](https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/README.md)
- [Official English Moonshine Base model card](https://huggingface.co/moonshine-ai/moonshine-base) and [Moonshine license](https://github.com/moonshine-ai/moonshine/blob/main/LICENSE)
- [Sherpa model archive release](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models)
- [Archive and exported-file checksum provenance](https://huggingface.co/rahulsharmavishwakarma/vesper-moonshine-base-en-sherpa-onnx)

