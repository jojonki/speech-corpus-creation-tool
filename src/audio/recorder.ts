export interface LiveAudioMetrics {
  rms: number;
  peak: number;
  db: number;
  clipping: boolean;
  waveform: Float32Array;
  /** Optional VAD speech-band RMS level in dBFS (hands-free auto mode) */
  vadDb?: number;
  /** Optional current effective VAD trigger threshold in dBFS (hands-free auto mode) */
  thresholdDb?: number;
}

export interface RecordedPcmResult {
  samples: Float32Array;
  sampleRate: number;
}

const WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(new Float32Array(input[0]));
    }
    return true;
  }
}
registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

export interface RecorderStartOptions {
  deviceId?: string;
  inputGainDb?: number;
  autoGainControl?: boolean;
}

/**
 * High-quality uncompressed PCM microphone recorder using Web Audio API.
 * Captures raw mono Float32 samples without lossy codec artifacts.
 */
export class PcmRecorder {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];
  private isRecording = false;
  private rafId: number | null = null;
  private onMetrics?: (metrics: LiveAudioMetrics) => void;
  private workletUrl: string | null = null;

  setInputGainDb(gainDb: number): void {
    if (this.gainNode && this.audioCtx) {
      const linear = Math.pow(10, gainDb / 20);
      this.gainNode.gain.setTargetAtTime(linear, this.audioCtx.currentTime, 0.015);
    }
  }

  async start(
    options: RecorderStartOptions = {},
    onMetrics?: (metrics: LiveAudioMetrics) => void,
  ): Promise<void> {
    if (this.isRecording) return;
    this.onMetrics = onMetrics;
    this.chunks = [];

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

    // Prefer AudioWorklet, fall back to ScriptProcessorNode if needed
    if (this.audioCtx.audioWorklet) {
      const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
      this.workletUrl = URL.createObjectURL(blob);
      await this.audioCtx.audioWorklet.addModule(this.workletUrl);
      this.workletNode = new AudioWorkletNode(
        this.audioCtx,
        'pcm-capture-processor',
      );
      this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (this.isRecording) {
          this.chunks.push(event.data);
        }
      };
      this.gainNode.connect(this.workletNode);
      // Connect to silent gain to keep graph active without feedback
      const silentGain = this.audioCtx.createGain();
      silentGain.gain.value = 0;
      this.workletNode.connect(silentGain);
      silentGain.connect(this.audioCtx.destination);
    } else {
      this.scriptNode = this.audioCtx.createScriptProcessor(4096, 1, 1);
      this.scriptNode.onaudioprocess = (e) => {
        if (!this.isRecording) return;
        const input = e.inputBuffer.getChannelData(0);
        this.chunks.push(new Float32Array(input));
      };
      this.gainNode.connect(this.scriptNode);
      const silentGain = this.audioCtx.createGain();
      silentGain.gain.value = 0;
      this.scriptNode.connect(silentGain);
      silentGain.connect(this.audioCtx.destination);
    }

    this.isRecording = true;
    this.startMeterLoop();
  }

  private startMeterLoop() {
    if (!this.analyser || !this.onMetrics) return;
    const buffer = new Float32Array(this.analyser.fftSize);

    const tick = () => {
      if (!this.isRecording || !this.analyser) return;
      this.analyser.getFloatTimeDomainData(buffer);

      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < buffer.length; i++) {
        const v = Math.abs(buffer[i]);
        if (v > peak) peak = v;
        sumSq += buffer[i] * buffer[i];
      }
      const rms = Math.sqrt(sumSq / buffer.length);
      // Use peak dBFS for responsive, intuitive input level metering
      const db = peak <= 1e-6 ? -100 : 20 * Math.log10(peak);

      this.onMetrics?.({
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

  async stop(): Promise<RecordedPcmResult> {
    this.isRecording = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const sampleRate = this.audioCtx?.sampleRate ?? 48000;

    // Concatenate chunks
    const totalLength = this.chunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(totalLength);
    let offset = 0;
    for (const chunk of this.chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    this.cleanup();
    return { samples: merged, sampleRate };
  }

  cancel(): void {
    this.isRecording = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.chunks = [];
    this.cleanup();
  }

  private cleanup() {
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
  }
}

export async function listAudioInputDevices(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'audioinput');
}
