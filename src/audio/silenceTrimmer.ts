import type { QualityCheckResult, TrimBounds } from '../types/corpus';

export interface TrimOptions {
  autoTrim: boolean;
  leadingSilenceMs: number;
  trailingSilenceMs: number;
  silenceThresholdDb: number;
  /** Optional: peak-normalize output to -3 dBFS (max boost +18 dB) */
  autoNormalize?: boolean;
}

export interface ProcessAudioResult {
  samples: Float32Array;
  trimBounds: TrimBounds;
  quality: QualityCheckResult;
}

const FRAME_MS = 10;
const ONSET_GUARD_MS = 40;
const RELEASE_GUARD_MS = 150;
const FADE_MS = 12;

export function amplitudeToDb(amp: number): number {
  if (amp <= 1e-6) return -120;
  return 20 * Math.log10(amp);
}

export function dbToAmplitude(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * Detects speech boundaries using frame-wise RMS energy and trims/pads
 * leading & trailing silence to exact target durations.
 */
export function processRecordedAudio(
  rawSamples: Float32Array,
  sampleRate: number,
  options: TrimOptions,
): ProcessAudioResult {
  const originalDurationMs = (rawSamples.length / sampleRate) * 1000;
  const frameSize = Math.max(1, Math.floor((sampleRate * FRAME_MS) / 1000));
  const frameCount = Math.ceil(rawSamples.length / frameSize);
  const thresholdAmp = dbToAmplitude(options.silenceThresholdDb);

  // Compute RMS per 10ms frame
  const frameRms = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const start = f * frameSize;
    const end = Math.min(rawSamples.length, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      sumSq += rawSamples[i] * rawSamples[i];
    }
    frameRms[f] = Math.sqrt(sumSq / Math.max(1, end - start));
  }

  // Require at least 2 consecutive frames (20ms) above threshold to avoid single-click triggers
  let firstSpeechFrame = -1;
  let lastSpeechFrame = -1;
  for (let f = 0; f < frameCount; f++) {
    const active =
      frameRms[f] >= thresholdAmp &&
      (f + 1 < frameCount ? frameRms[f + 1] >= thresholdAmp * 0.7 : true);
    if (active) {
      if (firstSpeechFrame === -1) firstSpeechFrame = f;
      lastSpeechFrame = f;
    }
  }

  const speechDetected = firstSpeechFrame !== -1 && lastSpeechFrame !== -1;
  // Energy-based detection misses soft onsets and quiet endings (devoiced
  // vowels, breathy/whispered tails), so widen the detected region a little.
  const onsetGuard = Math.round((ONSET_GUARD_MS / 1000) * sampleRate);
  const releaseGuard = Math.round((RELEASE_GUARD_MS / 1000) * sampleRate);
  const speechStartSample = speechDetected
    ? Math.max(0, firstSpeechFrame * frameSize - onsetGuard)
    : 0;
  const speechEndSample = speechDetected
    ? Math.min(rawSamples.length, (lastSpeechFrame + 1) * frameSize + releaseGuard)
    : rawSamples.length;

  const speechStartMs = (speechStartSample / sampleRate) * 1000;
  const speechEndMs = (speechEndSample / sampleRate) * 1000;

  let outputSamples: Float32Array;
  let leadingSilenceMs = speechStartMs;
  let trailingSilenceMs = Math.max(0, originalDurationMs - speechEndMs);

  if (options.autoTrim && speechDetected) {
    const leadSamples = Math.max(
      0,
      Math.round((options.leadingSilenceMs / 1000) * sampleRate),
    );
    const trailSamples = Math.max(
      0,
      Math.round((options.trailingSilenceMs / 1000) * sampleRate),
    );

    const speechLen = speechEndSample - speechStartSample;
    const totalLen = leadSamples + speechLen + trailSamples;
    outputSamples = new Float32Array(totalLen);

    // Keep the real recorded audio for the padding (room tone and any quiet
    // tail of the voice); only pad with digital silence if the take is too short.
    const naturalPre = Math.min(leadSamples, speechStartSample);
    const naturalPost = Math.min(trailSamples, rawSamples.length - speechEndSample);

    const copyStart = speechStartSample - naturalPre;
    const copyEnd = speechEndSample + naturalPost;
    const dstOffset = leadSamples - naturalPre;

    for (let i = copyStart; i < copyEnd; i++) {
      outputSamples[dstOffset + (i - copyStart)] = rawSamples[i];
    }

    // Apply short cosine fade-in / fade-out at boundaries of copied segment
    const fadeLen = Math.min(
      Math.round((FADE_MS / 1000) * sampleRate),
      Math.floor((copyEnd - copyStart) / 4),
    );
    if (fadeLen > 1) {
      const segStart = dstOffset;
      const segEnd = dstOffset + (copyEnd - copyStart);
      for (let i = 0; i < fadeLen; i++) {
        const gain = 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeLen);
        outputSamples[segStart + i] *= gain;
        outputSamples[segEnd - 1 - i] *= gain;
      }
    }

    leadingSilenceMs = options.leadingSilenceMs;
    trailingSilenceMs = options.trailingSilenceMs;
  } else {
    outputSamples = new Float32Array(rawSamples);
  }

  // Optional peak normalization to -3 dBFS (capped at +18 dB so background noise isn't blown up)
  if (options.autoNormalize && speechDetected) {
    let maxPeak = 0;
    for (let i = 0; i < outputSamples.length; i++) {
      const a = Math.abs(outputSamples[i]);
      if (a > maxPeak) maxPeak = a;
    }
    if (maxPeak > 0.005 && maxPeak < 0.985) {
      const targetPeak = dbToAmplitude(-3); // ~0.708
      const gain = Math.min(dbToAmplitude(18), targetPeak / maxPeak);
      for (let i = 0; i < outputSamples.length; i++) {
        outputSamples[i] = Math.max(-1, Math.min(1, outputSamples[i] * gain));
      }
    }
  }

  const trimmedDurationMs = (outputSamples.length / sampleRate) * 1000;
  const speechDurationMs = speechDetected
    ? Math.max(0, speechEndMs - speechStartMs)
    : 0;

  const trimBounds: TrimBounds = {
    originalDurationMs: Math.round(originalDurationMs),
    speechStartMs: Math.round(speechStartMs),
    speechEndMs: Math.round(speechEndMs),
    trimmedDurationMs: Math.round(trimmedDurationMs),
    leadingSilenceMs: Math.round(leadingSilenceMs),
    trailingSilenceMs: Math.round(trailingSilenceMs),
    speechDetected,
  };

  const quality = analyzeAudioQuality(
    outputSamples,
    sampleRate,
    speechDetected,
    speechDurationMs,
  );

  return {
    samples: outputSamples,
    trimBounds,
    quality,
  };
}

export function analyzeAudioQuality(
  samples: Float32Array,
  sampleRate: number,
  speechDetected: boolean,
  speechDurationMs: number,
): QualityCheckResult {
  let peak = 0;
  let sumSq = 0;
  let clippedSamples = 0;

  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
    if (abs >= 0.985) clippedSamples++;
    sumSq += samples[i] * samples[i];
  }

  const rms = Math.sqrt(sumSq / Math.max(1, samples.length));
  const peakDb = Number(amplitudeToDb(peak).toFixed(1));
  const rmsDb = Number(amplitudeToDb(rms).toFixed(1));
  const durationMs = Math.round((samples.length / sampleRate) * 1000);

  const issues: QualityCheckResult['issues'] = [];

  if (!speechDetected) {
    issues.push({
      code: 'no_speech',
      severity: 'error',
      message: '発話が検出されませんでした（マイク音量または無音しきい値を確認してください）',
    });
  } else if (speechDurationMs < 250) {
    issues.push({
      code: 'too_short',
      severity: 'warning',
      message: `発話が短すぎます（${Math.round(speechDurationMs)}ms）`,
    });
  }

  if (clippedSamples >= 8) {
    issues.push({
      code: 'clipping',
      severity: 'error',
      message: `音割れ（クリッピング）を検出しました（${clippedSamples}サンプル）`,
    });
  }

  if (speechDetected && peakDb < -24) {
    issues.push({
      code: 'too_quiet',
      severity: 'warning',
      message: `音量が小さめです（ピーク ${peakDb} dB）`,
    });
  }

  const hasError = issues.some((i) => i.severity === 'error');
  return {
    passed: !hasError,
    peakDb,
    rmsDb,
    clippedSamples,
    durationMs,
    speechDurationMs: Math.round(speechDurationMs),
    issues,
  };
}
