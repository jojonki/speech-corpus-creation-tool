export type ItemStatus = 'pending' | 'recorded' | 'approved' | 'needs_review';

export type QualityIssueCode =
  | 'clipping'
  | 'too_quiet'
  | 'too_short'
  | 'no_speech'
  | 'low_accuracy';

export interface QualityCheckResult {
  passed: boolean;
  peakDb: number;
  rmsDb: number;
  clippedSamples: number;
  durationMs: number;
  speechDurationMs: number;
  issues: {
    code: QualityIssueCode;
    severity: 'error' | 'warning';
    message: string;
  }[];
}

export interface TrimBounds {
  /** Original audio duration in milliseconds */
  originalDurationMs: number;
  /** Detected speech start in original audio (ms) */
  speechStartMs: number;
  /** Detected speech end in original audio (ms) */
  speechEndMs: number;
  /** Resulting trimmed audio duration (ms) */
  trimmedDurationMs: number;
  /** Applied leading silence in ms */
  leadingSilenceMs: number;
  /** Applied trailing silence in ms */
  trailingSilenceMs: number;
  /** Whether speech was detected above threshold */
  speechDetected: boolean;
}

export interface DiffSegment {
  type: 'equal' | 'insert' | 'delete';
  text: string;
}

export interface RecognitionEvaluation {
  recognizedText: string;
  normalizedExpected: string;
  normalizedRecognized: string;
  similarity: number; // 0 to 100
  verdict: 'pass' | 'warn' | 'fail' | 'unavailable';
  diff: DiffSegment[];
  matchedAgainst: 'text' | 'reading';
}

export interface RecordingMetadata {
  recordedAt: string;
  sampleRate: number;
  durationMs: number;
  trimApplied: boolean;
  trimBounds: TrimBounds;
  quality: QualityCheckResult;
  recognition?: RecognitionEvaluation;
  /** Legacy peaks (0..1) kept for backwards compatibility */
  waveformPeaks: number[];
  /** High-resolution signed waveform envelope (-1..1) for accurate DAW-style rendering */
  waveformMin?: number[];
  waveformMax?: number[];
  /** Synced to local folder timestamp */
  savedToFolderAt?: string;
}

export interface CorpusItem {
  id: string;
  text: string;
  reading?: string;
  category?: string;
  note?: string;
  status: ItemStatus;
  recording?: RecordingMetadata;
}

export interface CorpusSettings {
  /** Target output WAV sample rate */
  sampleRate: 16000 | 22050 | 24000 | 44100 | 48000;
  /** Enable automatic silence trimming + padding */
  autoTrim: boolean;
  /** Leading silence before speech start (ms) */
  leadingSilenceMs: number;
  /** Trailing silence after speech end (ms) */
  trailingSilenceMs: number;
  /** VAD threshold in dBFS (e.g. -38) */
  silenceThresholdDb: number;
  /** Enable Web Speech API recognition check */
  enableSpeechCheck: boolean;
  /** Recognition language (e.g. 'ja-JP', 'en-US') */
  recognitionLang: 'ja-JP' | 'en-US';
  /** Minimum similarity % to auto-pass */
  passThresholdPercent: number;
  /** Automatically play back after recording stops */
  autoPlayAfterRecord: boolean;
  /** Automatically approve & advance when quality + recognition pass */
  autoAdvanceOnPass: boolean;
  /** Recording trigger mode: auto (voice-triggered VAD) or manual (key/button start & stop) */
  triggerMode: 'auto' | 'manual';
  /** Manual recording input mode: toggle (press key) or hold (hold key) */
  recordMode: 'toggle' | 'hold';
  /** Selected audio input deviceId (empty = default) */
  deviceId: string;
  /** Real-time microphone input gain in dB (-6 .. +36) */
  inputGainDb: number;
  /** Enable browser Auto Gain Control (AGC) */
  autoGainControl: boolean;
  /** Peak-normalize trimmed recording to -3 dBFS */
  autoNormalize: boolean;
  /** UI theme */
  theme: 'dark' | 'light';
}

export interface CorpusProject {
  id: string;
  name: string;
  speaker: string;
  createdAt: string;
  updatedAt: string;
  items: CorpusItem[];
  settings: CorpusSettings;
  scriptVersion?: number;
  /** Preset pack ids the current script came from (used for the ZIP file name). */
  presetIds?: string[];
}

export const DEFAULT_SETTINGS: CorpusSettings = {
  sampleRate: 24000,
  autoTrim: true,
  leadingSilenceMs: 150,
  trailingSilenceMs: 200,
  silenceThresholdDb: -38,
  enableSpeechCheck: true,
  recognitionLang: 'ja-JP',
  passThresholdPercent: 85,
  autoPlayAfterRecord: false,
  autoAdvanceOnPass: false,
  triggerMode: 'auto',
  recordMode: 'toggle',
  deviceId: '',
  inputGainDb: 6,
  autoGainControl: false,
  autoNormalize: true,
  theme: 'dark',
};
