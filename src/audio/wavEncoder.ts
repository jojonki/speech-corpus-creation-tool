/**
 * Linear interpolation resampler (mono Float32Array).
 * Fast, deterministic, and works identically in Node/Vitest and browsers.
 */
export function resampleMono(
  samples: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (fromRate === toRate || samples.length === 0) {
    return new Float32Array(samples);
  }
  const ratio = fromRate / toRate;
  const outputLength = Math.max(1, Math.round(samples.length / ratio));
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const idx0 = Math.floor(srcIndex);
    const idx1 = Math.min(idx0 + 1, samples.length - 1);
    const frac = srcIndex - idx0;
    output[i] = samples[idx0] * (1 - frac) + samples[idx1] * frac;
  }
  return output;
}

/**
 * Encodes mono Float32 PCM samples (-1.0 .. 1.0) into a 16-bit PCM WAV Blob.
 */
export function encodeWav16(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    const int16 = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Decodes a 16-bit PCM WAV ArrayBuffer into mono Float32Array + sampleRate.
 */
export function decodeWav16(buffer: ArrayBuffer): {
  samples: Float32Array;
  sampleRate: number;
} {
  const view = new DataView(buffer);
  if (buffer.byteLength < 44) {
    throw new Error('Invalid WAV file: too short');
  }
  const riff = readAscii(view, 0, 4);
  const wave = readAscii(view, 8, 4);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error('Invalid WAV file: missing RIFF/WAVE header');
  }

  let sampleRate = 44100;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const chunkId = readAscii(view, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'fmt ') {
      numChannels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataSize = Math.min(chunkSize, buffer.byteLength - dataOffset);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || bitsPerSample !== 16) {
    throw new Error(`Unsupported WAV format (bitsPerSample=${bitsPerSample})`);
  }

  const frameCount = Math.floor(dataSize / (numChannels * 2));
  const samples = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const bytePos = dataOffset + (i * numChannels + ch) * 2;
      sum += view.getInt16(bytePos, true) / 0x8000;
    }
    samples[i] = sum / numChannels;
  }

  return { samples, sampleRate };
}

/**
 * Computes high-resolution signed min/max waveform envelope (-1..1)
 * for accurate DAW-style continuous waveform rendering.
 */
export function computeWaveformEnvelope(
  samples: Float32Array,
  pointCount = 600,
): { min: number[]; max: number[] } {
  if (samples.length === 0) {
    return {
      min: Array(pointCount).fill(0),
      max: Array(pointCount).fill(0),
    };
  }
  const minArr: number[] = new Array(pointCount);
  const maxArr: number[] = new Array(pointCount);
  const step = samples.length / pointCount;

  for (let p = 0; p < pointCount; p++) {
    const start = Math.floor(p * step);
    const end = Math.max(start + 1, Math.floor((p + 1) * step));
    let minVal = 1;
    let maxVal = -1;
    for (let i = start; i < end && i < samples.length; i++) {
      const v = samples[i];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    if (minVal > maxVal) {
      minVal = 0;
      maxVal = 0;
    }
    minArr[p] = Number(minVal.toFixed(4));
    maxArr[p] = Number(maxVal.toFixed(4));
  }
  return { min: minArr, max: maxArr };
}

/**
 * Computes downsampled peak amplitudes (0..1) for legacy compatibility.
 */
export function computeWaveformPeaks(
  samples: Float32Array,
  bucketCount = 180,
): number[] {
  if (samples.length === 0) return Array(bucketCount).fill(0);
  const peaks: number[] = new Array(bucketCount);
  const step = samples.length / bucketCount;

  for (let b = 0; b < bucketCount; b++) {
    const start = Math.floor(b * step);
    const end = Math.max(start + 1, Math.floor((b + 1) * step));
    let maxAbs = 0;
    for (let i = start; i < end && i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > maxAbs) maxAbs = a;
    }
    peaks[b] = Number(maxAbs.toFixed(4));
  }
  return peaks;
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function readAscii(view: DataView, offset: number, len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}
