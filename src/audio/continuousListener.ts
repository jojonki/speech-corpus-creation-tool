import type { LiveAudioMetrics, RecorderStartOptions } from './recorder';

export type VadState = 'listening' | 'speaking';

export interface ContinuousVadOptions extends RecorderStartOptions {
  /** VAD threshold in dBFS (e.g. -38) */
  silenceThresholdDb: number;
  /** Trailing silence duration in ms to finalize an utterance (default 700ms) */
  endSilenceMs?: number;
  /** Minimum speech duration in ms to accept as an utterance (default 250ms) */
  minSpeechMs?: number;
  /** Pre-roll buffer in ms kept before speech trigger so initial consonants never clip (default 400ms) */
  preRollMs?: number;
}

export interface ContinuousVadCallbacks {
  onMetrics?: (metrics: LiveAudioMetrics) => void;
  onStateChange?: (state: VadState) => void;
  onUtteranceCaptured: (samples: Float32Array, sampleRate: number) => void;
}

const WORKLET_CODE = `
class ContinuousPcmProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(new Float32Array(input[0]));
    }
    return true;
  }
}
registerProcessor('continuous-pcm-processor', ContinuousPcmProcessor);
`;

/**
 * Always-on PCM listener with pre-roll ring buffer and RMS-based VAD.
 * Automatically segments each spoken utterance and delivers raw Float32 PCM.
 */
export class ContinuousVadRecorder {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private workletUrl: string | null = null;
  private rafId: number | null = null;

  private running = false;
  private paused = false;
  private state: VadState = 'listening';
  private thresholdAmp = 0.012;
  private endSilenceMs = 950;
  private minSpeechMs = 250;
  private maxSpeechMs = 12000;
  private preRollMs = 400;
  private noiseFloorEma = 0.002;
  private calibratedChunks = 0;

  private preRollChunks: Float32Array[] = [];
  private preRollSamples = 0;
  private utteranceChunks: Float32Array[] = [];
  private speechSamples = 0;
  private silenceSamples = 0;
  private consecutiveActiveChunks = 0;

  private callbacks: ContinuousVadCallbacks | null = null;

  setInputGainDb(gainDb: number): void {
    if (this.gainNode && this.audioCtx) {
      const linear = Math.pow(10, gainDb / 20);
      this.gainNode.gain.setTargetAtTime(linear, this.audioCtx.currentTime, 0.015);
    }
  }

  /** Change how long trailing silence must last before the take is closed. */
  setEndSilenceMs(ms: number): void {
    this.endSilenceMs = ms;
  }

  setSilenceThresholdDb(db: number): void {
    this.thresholdAmp = Math.pow(10, db / 20);
  }

  /** Pause utterance capture briefly while processing/saving */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.resetUtteranceBuffer();
    }
  }

  async start(
    options: ContinuousVadOptions,
    callbacks: ContinuousVadCallbacks,
  ): Promise<void> {
    if (this.running) return;
    this.callbacks = callbacks;
    this.thresholdAmp = Math.pow(10, options.silenceThresholdDb / 20);
    this.endSilenceMs = options.endSilenceMs ?? 950;
    this.minSpeechMs = options.minSpeechMs ?? 250;
    this.preRollMs = options.preRollMs ?? 400;
    this.noiseFloorEma = 0.002;
    this.calibratedChunks = 0;
    this.paused = false;
    this.resetUtteranceBuffer();

    const audioConstraints: MediaTrackConstraints = {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: options.autoGainControl ?? false,
      ...(options.deviceId ? { deviceId: { exact: options.deviceId } } : {}),
    };

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    this.sourceNode = this.audioCtx.createMediaStreamSource(this.stream);
    this.gainNode = this.audioCtx.createGain();
    this.gainNode.gain.value = Math.pow(10, (options.inputGainDb ?? 0) / 20);

    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.sourceNode.connect(this.gainNode);
    this.gainNode.connect(this.analyser);

    if (this.audioCtx.audioWorklet) {
      const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
      this.workletUrl = URL.createObjectURL(blob);
      await this.audioCtx.audioWorklet.addModule(this.workletUrl);
      this.workletNode = new AudioWorkletNode(
        this.audioCtx,
        'continuous-pcm-processor',
      );
      this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
        this.handleChunk(event.data);
      };
      this.gainNode.connect(this.workletNode);
      const silentGain = this.audioCtx.createGain();
      silentGain.gain.value = 0;
      this.workletNode.connect(silentGain);
      silentGain.connect(this.audioCtx.destination);
    } else {
      this.scriptNode = this.audioCtx.createScriptProcessor(2048, 1, 1);
      this.scriptNode.onaudioprocess = (e) => {
        this.handleChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
      };
      this.gainNode.connect(this.scriptNode);
      const silentGain = this.audioCtx.createGain();
      silentGain.gain.value = 0;
      this.scriptNode.connect(silentGain);
      silentGain.connect(this.audioCtx.destination);
    }

    this.running = true;
    this.setState('listening');
    this.startMeterLoop();
  }

  private handleChunk(chunk: Float32Array) {
    if (!this.running || this.paused || !this.audioCtx) return;

    const sampleRate = this.audioCtx.sampleRate;
    let sumSq = 0;
    for (let i = 0; i < chunk.length; i++) {
      sumSq += chunk[i] * chunk[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, chunk.length));

    // Track ambient noise floor during listening so high mic gain never locks VAD in "speaking" forever
    if (this.state === 'listening') {
      if (this.calibratedChunks < 12) {
        this.noiseFloorEma =
          this.calibratedChunks === 0 ? rms : this.noiseFloorEma * 0.7 + rms * 0.3;
        this.calibratedChunks++;
      } else if (rms < this.noiseFloorEma * 1.8) {
        this.noiseFloorEma = this.noiseFloorEma * 0.96 + rms * 0.04;
      }
    }

    // Effective threshold is max(user threshold, ambient noise floor * 2.5)
    const effectiveThreshold = Math.max(this.thresholdAmp, this.noiseFloorEma * 2.5);
    const isActive = rms >= effectiveThreshold;

    if (this.state === 'listening') {
      // Maintain rolling pre-roll buffer
      this.preRollChunks.push(chunk);
      this.preRollSamples += chunk.length;
      const maxPreRollSamples = Math.round((this.preRollMs / 1000) * sampleRate);
      while (
        this.preRollChunks.length > 1 &&
        this.preRollSamples - this.preRollChunks[0].length >= maxPreRollSamples
      ) {
        const removed = this.preRollChunks.shift()!;
        this.preRollSamples -= removed.length;
      }

      if (isActive) {
        this.consecutiveActiveChunks++;
        // Require ~30ms of speech energy to ignore tiny clicks
        const requiredSamples = Math.round(0.03 * sampleRate);
        if (this.consecutiveActiveChunks * chunk.length >= requiredSamples) {
          this.utteranceChunks = [...this.preRollChunks];
          this.speechSamples = this.consecutiveActiveChunks * chunk.length;
          this.silenceSamples = 0;
          this.preRollChunks = [];
          this.preRollSamples = 0;
          this.setState('speaking');
        }
      } else {
        this.consecutiveActiveChunks = 0;
      }
    } else {
      // Currently speaking
      this.utteranceChunks.push(chunk);

      if (isActive) {
        this.speechSamples += chunk.length;
        this.silenceSamples = 0;
      } else {
        this.silenceSamples += chunk.length;
      }

      const silenceMs = (this.silenceSamples / sampleRate) * 1000;
      const totalUtteranceMs =
        (this.utteranceChunks.reduce((a, c) => a + c.length, 0) / sampleRate) * 1000;

      if (silenceMs >= this.endSilenceMs || totalUtteranceMs >= this.maxSpeechMs) {
        const speechMs = (this.speechSamples / sampleRate) * 1000;
        const captured = this.concatChunks(this.utteranceChunks);
        this.resetUtteranceBuffer();
        this.setState('listening');

        if (speechMs >= this.minSpeechMs) {
          this.callbacks?.onUtteranceCaptured(captured, sampleRate);
        }
      }
    }
  }

  private concatChunks(chunks: Float32Array[]): Float32Array {
    const total = chunks.reduce((acc, c) => acc + c.length, 0);
    const out = new Float32Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  private resetUtteranceBuffer() {
    this.utteranceChunks = [];
    this.preRollChunks = [];
    this.preRollSamples = 0;
    this.speechSamples = 0;
    this.silenceSamples = 0;
    this.consecutiveActiveChunks = 0;
  }

  private setState(next: VadState) {
    if (this.state !== next) {
      this.state = next;
      this.callbacks?.onStateChange?.(next);
    }
  }

  private startMeterLoop() {
    if (!this.analyser) return;
    const buffer = new Float32Array(this.analyser.fftSize);

    const tick = () => {
      if (!this.running || !this.analyser) return;
      this.analyser.getFloatTimeDomainData(buffer);

      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < buffer.length; i++) {
        const v = Math.abs(buffer[i]);
        if (v > peak) peak = v;
        sumSq += buffer[i] * buffer[i];
      }
      const rms = Math.sqrt(sumSq / buffer.length);
      const db = peak <= 1e-6 ? -100 : 20 * Math.log10(peak);

      this.callbacks?.onMetrics?.({
        rms,
        peak,
        db,
        clipping: peak >= 0.98,
        waveform: new Float32Array(buffer),
      });

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resetUtteranceBuffer();
    this.workletNode?.disconnect();
    this.scriptNode?.disconnect();
    this.gainNode?.disconnect();
    this.sourceNode?.disconnect();
    this.analyser?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      this.audioCtx.close().catch(() => {});
    }
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
    this.workletNode = null;
    this.scriptNode = null;
    this.gainNode = null;
    this.sourceNode = null;
    this.analyser = null;
    this.stream = null;
    this.audioCtx = null;
    this.callbacks = null;
  }
}
