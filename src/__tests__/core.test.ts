import { describe, expect, it } from 'vitest';
import { VadEnergyTracker } from '../audio/continuousListener';
import { processRecordedAudio } from '../audio/silenceTrimmer';
import { decodeWav16, encodeWav16, resampleMono } from '../audio/wavEncoder';
import { evaluateReadingAccuracy, normalizeForComparison } from '../speech/textMatcher';
import { parseScriptImport } from '../storage/exporter';

describe('WAV encoder / decoder / resampler', () => {
  it('encodes and decodes 16-bit PCM WAV accurately', async () => {
    const sampleRate = 16000;
    const samples = new Float32Array(1600);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
    }

    const blob = encodeWav16(samples, sampleRate);
    const buf = await blob.arrayBuffer();
    const decoded = decodeWav16(buf);

    expect(decoded.sampleRate).toBe(sampleRate);
    expect(decoded.samples.length).toBe(samples.length);
    expect(Math.abs(decoded.samples[100] - samples[100])).toBeLessThan(0.001);
  });

  it('resamples mono audio to target sample rate', () => {
    const input = new Float32Array(48000);
    const out = resampleMono(input, 48000, 24000);
    expect(out.length).toBe(24000);
  });
});

describe('Silence Trimmer & Quality Check', () => {
  it('trims excessive leading/trailing silence to configured padding', () => {
    const sampleRate = 16000;
    // 1.0s silence + 0.5s 440Hz tone + 1.0s silence = 2.5s total
    const total = sampleRate * 2.5;
    const raw = new Float32Array(total);
    for (let i = sampleRate; i < sampleRate * 1.5; i++) {
      raw[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.35;
    }

    const result = processRecordedAudio(raw, sampleRate, {
      autoTrim: true,
      leadingSilenceMs: 150,
      trailingSilenceMs: 200,
      silenceThresholdDb: -38,
    });

    expect(result.trimBounds.speechDetected).toBe(true);
    expect(result.trimBounds.leadingSilenceMs).toBe(150);
    expect(result.trimBounds.trailingSilenceMs).toBe(200);
    // Expected ~1040ms: 150ms + (40ms onset guard + 500ms tone + 150ms release guard) + 200ms
    expect(result.trimBounds.trimmedDurationMs).toBeGreaterThanOrEqual(990);
    expect(result.trimBounds.trimmedDurationMs).toBeLessThanOrEqual(1100);
    expect(result.quality.passed).toBe(true);
  });

  it('detects clipping when samples saturate', () => {
    const sampleRate = 16000;
    const raw = new Float32Array(8000);
    for (let i = 1000; i < 6000; i++) {
      raw[i] = i % 2 === 0 ? 1.0 : -1.0;
    }
    const result = processRecordedAudio(raw, sampleRate, {
      autoTrim: false,
      leadingSilenceMs: 150,
      trailingSilenceMs: 200,
      silenceThresholdDb: -38,
    });
    expect(result.quality.passed).toBe(false);
    expect(result.quality.issues.some((i) => i.code === 'clipping')).toBe(true);
  });

  it('accepts quiet whisper audio in manual raw mode (autoTrim=false)', () => {
    const sampleRate = 24000;
    const raw = new Float32Array(sampleRate); // 1s
    // Very soft whisper-level signal (~-50 dBFS peak)
    for (let i = 4000; i < 20000; i++) {
      raw[i] = Math.sin((2 * Math.PI * 1800 * i) / sampleRate) * 0.003;
    }
    const result = processRecordedAudio(raw, sampleRate, {
      autoTrim: false,
      leadingSilenceMs: 150,
      trailingSilenceMs: 200,
      silenceThresholdDb: -60,
    });
    expect(result.trimBounds.speechDetected).toBe(true);
    expect(result.quality.passed).toBe(true);
    expect(result.quality.issues.some((i) => i.code === 'no_speech')).toBe(false);
  });

  it('auto-trims quiet whisper speech cleanly even with low-frequency room hum', () => {
    const sampleRate = 24000;
    // 1.0s room hum + 0.6s whisper (2kHz @ -48 dBFS) + 1.0s room hum = 2.6s
    const total = Math.round(sampleRate * 2.6);
    const raw = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const hum = Math.sin((2 * Math.PI * 60 * i) / sampleRate) * 0.008;
      const inWhisper = i >= sampleRate && i < Math.round(sampleRate * 1.6);
      const whisper = inWhisper
        ? Math.sin((2 * Math.PI * 2000 * i) / sampleRate) * 0.004
        : 0;
      raw[i] = hum + whisper;
    }

    const result = processRecordedAudio(raw, sampleRate, {
      autoTrim: true,
      leadingSilenceMs: 150,
      trailingSilenceMs: 200,
      silenceThresholdDb: -60,
    });

    expect(result.trimBounds.speechDetected).toBe(true);
    expect(result.quality.passed).toBe(true);
    // Should trim out ~2s of hum and keep ~1.14s (150 + 40 + 600 + 150 + 200)
    expect(result.trimBounds.trimmedDurationMs).toBeGreaterThanOrEqual(1050);
    expect(result.trimBounds.trimmedDurationMs).toBeLessThanOrEqual(1250);
  });
});

describe('Whisper-capable VAD Energy Tracker', () => {
  it('triggers on quiet high-frequency whisper even with low-frequency room rumble', () => {
    const sampleRate = 48000;
    const chunkSize = 128; // AudioWorklet render quantum
    const tracker = new VadEnergyTracker(-58);

    // 400ms of 60Hz room hum (~-40 dBFS)
    let sampleIdx = 0;
    for (let c = 0; c < 150; c++) {
      const chunk = new Float32Array(chunkSize);
      for (let i = 0; i < chunkSize; i++) {
        chunk[i] = Math.sin((2 * Math.PI * 60 * sampleIdx++) / sampleRate) * 0.01;
      }
      tracker.processChunk(chunk, sampleRate, 'listening');
    }

    // Now add a quiet 2kHz whisper (~-48 dBFS) on top of the 60Hz hum
    let triggered = false;
    for (let c = 0; c < 40; c++) {
      const chunk = new Float32Array(chunkSize);
      for (let i = 0; i < chunkSize; i++) {
        const hum = Math.sin((2 * Math.PI * 60 * sampleIdx) / sampleRate) * 0.01;
        const whisper = Math.sin((2 * Math.PI * 2000 * sampleIdx) / sampleRate) * 0.004;
        sampleIdx++;
        chunk[i] = hum + whisper;
      }
      if (tracker.processChunk(chunk, sampleRate, 'listening').isActive) {
        triggered = true;
      }
    }
    expect(triggered).toBe(true);
  });
});

describe('Reading Accuracy Matcher', () => {
  it('normalizes katakana/hiragana and punctuation fairly', () => {
    expect(normalizeForComparison('コーヒー、飲みました！')).toBe('こーひー飲みました');
  });

  it('matches against reading when kanji differs from speech recognition output', () => {
    const res = evaluateReadingAccuracy(
      '明日の会議は午後二時から始まります。',
      'あしたのかいぎはごごにじからはじまります',
      'あしたのかいぎはごごにじからはじまります',
      85,
    );
    expect(res.similarity).toBe(100);
    expect(res.verdict).toBe('pass');
    expect(res.matchedAgainst).toBe('reading');
  });

  it('flags misread sentence with diff segments', () => {
    const res = evaluateReadingAccuracy(
      'おはようございます',
      undefined,
      'おやすみなさい',
      85,
    );
    expect(res.similarity).toBeLessThan(70);
    expect(res.verdict).toBe('fail');
    expect(res.diff.some((d) => d.type === 'delete')).toBe(true);
  });
});

describe('Script Importer', () => {
  it('parses pipe-separated and plain text lines', () => {
    const pipeItems = parseScriptImport(
      'id|text|reading\nJP_01|こんにちは|こんにちは\nJP_02|ありがとう|ありがとう',
    );
    expect(pipeItems).toHaveLength(2);
    expect(pipeItems[0].id).toBe('JP_01');
    expect(pipeItems[0].reading).toBe('こんにちは');

    const plainItems = parseScriptImport('最初の文です。\n次の文です。', 'REC', 1);
    expect(plainItems).toHaveLength(2);
    expect(plainItems[0].id).toBe('REC_0001');
    expect(plainItems[1].text).toBe('次の文です。');
  });
});
