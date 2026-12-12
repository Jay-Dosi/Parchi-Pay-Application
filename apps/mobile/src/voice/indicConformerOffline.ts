import { refineMandiTranscript } from '@parchi/core';
import type { PcmLiveStreamHandle } from 'react-native-sherpa-onnx/audio';
import type { SttEngine } from 'react-native-sherpa-onnx/stt';

export const INDIC_CONFORMER_SPEC = {
  id: 'ai4bharat-indicconformer-hi',
  modelFilename: 'model.int8.onnx',
  tokensFilename: 'tokens.txt',
  modelUrl:
    'https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/main/hi/model.int8.onnx',
  tokensUrl:
    'https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/main/tokens.txt',
  approxMb: 189,
  minModelBytes: 150_000_000,
  minTokensBytes: 10_000,
  labelHi: 'AI4Bharat IndicConformer (189 MB - ऑफ़लाइन हिंदी)',
  labelEn: 'AI4Bharat IndicConformer (189 MB - Offline Hindi)',
} as const;

export interface IndicModelStatus {
  spec: typeof INDIC_CONFORMER_SPEC;
  installed: boolean;
  sizeBytes: number;
}

const SAMPLE_RATE = 16_000;
const MAX_CAPTURE_SAMPLES = SAMPLE_RATE * 60; // Cap buffer at 60s to bound memory

let cachedEngine: SttEngine | null = null;
let engineInitPromise: Promise<SttEngine> | null = null;
let activeDownloadTask: { cancel: () => void; release: () => void } | null = null;
let downloadCancelled = false;
let activeDownloadPromise: Promise<void> | null = null;

let activeStream: PcmLiveStreamHandle | null = null;
let pcmChunks: Float32Array[] = [];
let pcmTotalSamples = 0;
let unsubData: (() => void) | null = null;
let unsubError: (() => void) | null = null;

function getFs() {
  // Dynamic require keeps Jest / Node test imports safe without native Expo bindings
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-file-system') as typeof import('expo-file-system');
}

function getModelDir() {
  const { Directory, Paths } = getFs();
  const dir = new Directory(Paths.document, 'parchi-indicconformer');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function getModelFiles() {
  const { File } = getFs();
  const dir = getModelDir();
  return {
    dir,
    modelFile: new File(dir, INDIC_CONFORMER_SPEC.modelFilename),
    tokensFile: new File(dir, INDIC_CONFORMER_SPEC.tokensFilename),
  };
}

export async function getIndicModelStatus(): Promise<IndicModelStatus> {
  try {
    const { modelFile, tokensFile } = getModelFiles();
    if (!modelFile.exists || !tokensFile.exists) {
      return { spec: INDIC_CONFORMER_SPEC, installed: false, sizeBytes: 0 };
    }
    const modelBytes = modelFile.size ?? 0;
    const tokensBytes = tokensFile.size ?? 0;
    const installed =
      modelBytes >= INDIC_CONFORMER_SPEC.minModelBytes &&
      tokensBytes >= INDIC_CONFORMER_SPEC.minTokensBytes;
    return {
      spec: INDIC_CONFORMER_SPEC,
      installed,
      sizeBytes: modelBytes + tokensBytes,
    };
  } catch {
    return { spec: INDIC_CONFORMER_SPEC, installed: false, sizeBytes: 0 };
  }
}

export async function isIndicModelInstalled(): Promise<boolean> {
  const status = await getIndicModelStatus();
  return status.installed;
}

export async function releaseIndicEngine(): Promise<void> {
  if (!cachedEngine) return;
  try {
    await cachedEngine.destroy();
  } catch {
    // ignore cleanup error
  } finally {
    cachedEngine = null;
  }
}

export function cancelIndicDownload(): void {
  downloadCancelled = true;
  try {
    activeDownloadTask?.cancel();
  } catch {
    // ignore
  }
}

async function downloadFileAtomic(
  url: string,
  filename: string,
  minBytes: number,
  onFraction?: (fraction: number) => void,
): Promise<void> {
  const { DownloadTask, File } = getFs();
  const dir = getModelDir();
  const destFile = new File(dir, filename);
  const tempFile = new File(dir, `${filename}.tmp`);

  if (tempFile.exists) {
    tempFile.delete();
  }

  const task = new DownloadTask(url, tempFile, {
    onProgress: (p) => {
      const denom = p.totalBytes > 0 ? p.totalBytes : minBytes;
      const frac = Math.max(0, Math.min(0.99, p.bytesWritten / denom));
      onFraction?.(frac);
    },
  });
  activeDownloadTask = task;

  let moved = false;
  try {
    const result = await task.downloadAsync();
    const downloaded = result ?? tempFile;
    if (downloadCancelled || !result || !downloaded.exists || (downloaded.size ?? 0) < minBytes) {
      if (downloaded.exists) downloaded.delete();
      throw new Error('AI4Bharat model download was incomplete or cancelled.');
    }
    if (destFile.exists) {
      destFile.delete();
    }
    await downloaded.move(destFile, { overwrite: true });
    moved = true;
    onFraction?.(1);
  } finally {
    activeDownloadTask = null;
    try {
      task.release();
    } catch {
      // ignore
    }
    if (!moved && tempFile.exists) {
      try {
        tempFile.delete();
      } catch {
        // ignore
      }
    }
  }
}

export async function downloadIndicModel(onProgress?: (percent: number) => void): Promise<void> {
  if (activeDownloadPromise) {
    return activeDownloadPromise;
  }

  activeDownloadPromise = (async () => {
    downloadCancelled = false;
    await releaseIndicEngine();

    onProgress?.(0);
    await downloadFileAtomic(
      INDIC_CONFORMER_SPEC.tokensUrl,
      INDIC_CONFORMER_SPEC.tokensFilename,
      INDIC_CONFORMER_SPEC.minTokensBytes,
      (frac) => onProgress?.(Math.round(frac * 2)),
    );

    if (downloadCancelled) {
      throw new Error('AI4Bharat model download was cancelled.');
    }

    await downloadFileAtomic(
      INDIC_CONFORMER_SPEC.modelUrl,
      INDIC_CONFORMER_SPEC.modelFilename,
      INDIC_CONFORMER_SPEC.minModelBytes,
      (frac) => onProgress?.(2 + Math.round(frac * 98)),
    );
    onProgress?.(100);
  })();

  try {
    await activeDownloadPromise;
  } finally {
    activeDownloadPromise = null;
  }
}

export async function deleteIndicModel(): Promise<void> {
  await releaseIndicEngine();
  try {
    const { modelFile, tokensFile } = getModelFiles();
    if (modelFile.exists) modelFile.delete();
    if (tokensFile.exists) tokensFile.delete();
  } catch {
    // ignore cleanup error
  }
}

async function ensureIndicEngine(): Promise<SttEngine> {
  if (cachedEngine) return cachedEngine;
  if (engineInitPromise) return engineInitPromise;
  engineInitPromise = (async () => {
    const status = await getIndicModelStatus();
    if (!status.installed) {
      throw new Error('AI4Bharat IndicConformer model is not downloaded.');
    }
    const { dir } = getModelFiles();
    const fsDirPath = dir.uri.replace(/^file:\/\//, '');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createSTT } = require('react-native-sherpa-onnx/stt') as typeof import('react-native-sherpa-onnx/stt');
    const t0 = Date.now();
    const engine = await createSTT({
      modelPath: { type: 'file', path: fsDirPath },
      modelType: 'nemo_ctc',
      preferInt8: true,
      numThreads: 2,
    });
    cachedEngine = engine;
    console.log(`[AI4Bharat] Engine ready in ${Date.now() - t0} ms`);
    return engine;
  })();
  try {
    return await engineInitPromise;
  } finally {
    engineInitPromise = null;
  }
}

function clearStreamListeners(): void {
  try {
    unsubData?.();
  } catch {
    // ignore
  }
  try {
    unsubError?.();
  } catch {
    // ignore
  }
  unsubData = null;
  unsubError = null;
}

export async function startIndicCapture(opts: {
  onLevelChange?: (normalized0to100: number) => void;
  onError?: (message: string) => void;
}): Promise<void> {
  await abortIndicCapture();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createPcmLiveStream } = require('react-native-sherpa-onnx/audio') as typeof import('react-native-sherpa-onnx/audio');
  const stream = createPcmLiveStream({ sampleRate: SAMPLE_RATE, channelCount: 1 });
  activeStream = stream;
  pcmChunks = [];
  pcmTotalSamples = 0;

  unsubData = stream.onData((samples) => {
    if (pcmTotalSamples < MAX_CAPTURE_SAMPLES) {
      pcmChunks.push(samples);
      pcmTotalSamples += samples.length;
    }
    if (opts.onLevelChange && samples.length > 0) {
      let sumSq = 0;
      const step = Math.max(1, Math.floor(samples.length / 64));
      let count = 0;
      for (let i = 0; i < samples.length; i += step) {
        const v = samples[i] ?? 0;
        sumSq += v * v;
        count += 1;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      const level = Math.max(15, Math.min(100, Math.round(rms * 420)));
      opts.onLevelChange(level);
    }
  });

  unsubError = stream.onError((msg) => {
    console.warn('[AI4Bharat] PCM stream error:', msg);
    opts.onError?.(msg);
  });

  // Warm up ONNX recognizer while user speaks so Stop -> transcript is fast
  void ensureIndicEngine().catch((err) => {
    console.warn('[AI4Bharat] Engine warmup warning:', err);
  });

  console.log('[VoiceRecognition] Starting AI4Bharat IndicConformer (offline ONNX PCM stream)', {
    modelId: INDIC_CONFORMER_SPEC.id,
    sampleRate: SAMPLE_RATE,
  });
  await stream.start();
}

export async function abortIndicCapture(): Promise<void> {
  clearStreamListeners();
  if (activeStream) {
    try {
      await activeStream.stop();
    } catch {
      // ignore
    }
    activeStream = null;
  }
  pcmChunks = [];
  pcmTotalSamples = 0;
}

export async function stopAndTranscribeIndic(): Promise<string> {
  clearStreamListeners();
  const stream = activeStream;
  activeStream = null;
  if (stream) {
    try {
      await stream.stop();
    } catch {
      // ignore stop errors and still decode captured frames
    }
  }

  const chunks = pcmChunks;
  const total = pcmTotalSamples;
  pcmChunks = [];
  pcmTotalSamples = 0;

  if (total < SAMPLE_RATE * 0.15) {
    console.warn(`[AI4Bharat] Audio too short (${total} samples at ${SAMPLE_RATE} Hz)`);
    return '';
  }

  const merged = new Array<number>(total);
  let offset = 0;
  let maxAbs = 0;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length && offset < total; i += 1) {
      const sample = chunk[i] ?? 0;
      const abs = sample < 0 ? -sample : sample;
      if (abs > maxAbs) maxAbs = abs;
      merged[offset] = sample;
      offset += 1;
    }
  }

  // Gently boost quiet handheld mic captures into the ONNX model's clear range without amplifying silence
  if (maxAbs > 0.015 && maxAbs < 0.25) {
    const gain = Math.min(4, 0.55 / maxAbs);
    for (let i = 0; i < total; i += 1) {
      merged[i] = Math.max(-1, Math.min(1, merged[i]! * gain));
    }
  }

  const engine = await ensureIndicEngine();
  const t0 = Date.now();
  const result = await engine.transcribeSamples(merged, SAMPLE_RATE);
  const refined = refineMandiTranscript(result.text ?? '');
  console.log(`[AI4Bharat] Transcribed (${total} samples) in ${Date.now() - t0} ms: "${refined}"`);
  return refined;
}
