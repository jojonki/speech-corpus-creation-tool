interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {
        transcript: string;
        confidence: number;
      };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function describeSpeechError(code: string | null): string | null {
  if (!code) return null;
  switch (code) {
    case 'network':
      return '音声認識サーバーに接続できません（networkエラー）。Chrome/Edge以外のブラウザ（Brave/Arc等）やオフライン環境では Web Speech API が使えないため、設定で「読み上げ一致判定」をOFFにすると音質チェックのみで収録できます。';
    case 'not-allowed':
    case 'service-not-allowed':
      return 'ブラウザで音声認識の権限が拒否されました（not-allowed）。アドレスバーのマイク権限を確認してください。';
    case 'audio-capture':
      return 'マイクから音声を取得できませんでした（audio-capture）。別のアプリがマイクを占有していないか確認してください。';
    case 'language-not-supported':
      return '選択中の認識言語がブラウザでサポートされていません。';
    default:
      return `音声認識エラー (${code})`;
  }
}

/**
 * Wraps the browser Web Speech API to capture live interim + final transcripts
 * alongside PCM recording, with safe stop & timeout handling.
 */
export class LiveSpeechRecognizer {
  private recognition: SpeechRecognitionLike | null = null;
  private finalParts: string[] = [];
  private interimText = '';
  private running = false;
  private lastError: string | null = null;
  private endResolver: ((text: string) => void) | null = null;

  getLastError(): string | null {
    return this.lastError;
  }

  start(
    lang: string,
    onTranscriptUpdate?: (transcript: string) => void,
    onError?: (errorCode: string) => void,
  ): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return false;

    this.abort();
    this.finalParts = [];
    this.interimText = '';
    this.lastError = null;

    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      this.lastError = null;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          this.finalParts.push(text);
        } else {
          interim += text;
        }
      }
      this.interimText = interim;
      onTranscriptUpdate?.(this.getCurrentTranscript());
    };

    rec.onerror = (event) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        this.lastError = event.error;
        onError?.(event.error);
      }
    };

    rec.onend = () => {
      this.running = false;
      if (this.endResolver) {
        const resolve = this.endResolver;
        this.endResolver = null;
        resolve(this.getCurrentTranscript());
      }
    };

    this.recognition = rec;
    this.running = true;

    try {
      rec.start();
      return true;
    } catch {
      this.running = false;
      this.recognition = null;
      return false;
    }
  }

  getCurrentTranscript(): string {
    return `${this.finalParts.join('')}${this.interimText}`.trim();
  }

  /**
   * Stops recognition and waits briefly (up to 650ms) for any trailing final result.
   */
  stopAndFinalize(): Promise<string> {
    if (!this.recognition || !this.running) {
      return Promise.resolve(this.getCurrentTranscript());
    }

    return new Promise<string>((resolve) => {
      let settled = false;
      const finish = (text: string) => {
        if (settled) return;
        settled = true;
        this.endResolver = null;
        resolve(text);
      };

      this.endResolver = finish;

      try {
        this.recognition?.stop();
      } catch {
        finish(this.getCurrentTranscript());
      }

      window.setTimeout(() => {
        finish(this.getCurrentTranscript());
      }, 650);
    });
  }

  abort(): void {
    this.running = false;
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    this.endResolver = null;
  }
}

/**
 * Always-on Web Speech API listener for hands-free continuous corpus recording.
 * Auto-restarts if the browser stops recognition after silence, and tracks
 * per-utterance text via a consumption cursor so each spoken line is cleanly isolated.
 */
export class ContinuousSpeechListener {
  private recognition: SpeechRecognitionLike | null = null;
  private active = false;
  private lang = 'ja-JP';
  private allFinalParts: string[] = [];
  private consumedFinalCount = 0;
  private interimText = '';
  private onUpdate?: (currentUtteranceText: string) => void;
  private onError?: (errorCode: string) => void;
  private restartTimer: number | null = null;
  private lastError: string | null = null;

  getLastError(): string | null {
    return this.lastError;
  }

  start(
    lang: string,
    onUpdate?: (currentUtteranceText: string) => void,
    onError?: (errorCode: string) => void,
  ): boolean {
    if (!getSpeechRecognitionCtor()) return false;
    this.stop();
    this.lang = lang;
    this.onUpdate = onUpdate;
    this.onError = onError;
    this.active = true;
    this.lastError = null;
    this.allFinalParts = [];
    this.consumedFinalCount = 0;
    this.interimText = '';
    this.launchInstance();
    return true;
  }

  private launchInstance() {
    if (!this.active) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      this.lastError = null;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          this.allFinalParts.push(text);
        } else {
          interim += text;
        }
      }
      this.interimText = interim;
      this.onUpdate?.(this.getCurrentUtteranceText());
    };

    rec.onerror = (event) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        this.lastError = event.error;
        this.onError?.(event.error);
      }
    };

    rec.onend = () => {
      this.recognition = null;
      if (this.active) {
        this.restartTimer = window.setTimeout(() => {
          this.launchInstance();
        }, 120);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      this.recognition = null;
    }
  }

  getCurrentUtteranceText(): string {
    const unconsumed = this.allFinalParts.slice(this.consumedFinalCount).join('');
    return `${unconsumed}${this.interimText}`.trim();
  }

  /**
   * Waits for Web Speech API to finalize or stabilize the current utterance transcript,
   * then consumes it so the next line starts clean.
   */
  async consumeUtteranceText(maxWaitMs = 1200): Promise<string> {
    const start = performance.now();
    let lastSeen = this.getCurrentUtteranceText();
    let stableSince = performance.now();

    while (performance.now() - start < maxWaitMs) {
      const current = this.getCurrentUtteranceText();
      // If we got a finalized result, return immediately
      if (this.allFinalParts.length > this.consumedFinalCount && current.length > 0) {
        break;
      }
      if (current !== lastSeen) {
        lastSeen = current;
        stableSince = performance.now();
      } else if (current.length > 0 && performance.now() - stableSince >= 350) {
        // Interim text has stabilized for 350ms -> good enough to evaluate
        break;
      }
      await new Promise((r) => window.setTimeout(r, 70));
    }

    const result = this.getCurrentUtteranceText();
    this.consumedFinalCount = this.allFinalParts.length;
    this.interimText = '';
    this.onUpdate?.('');
    return result;
  }

  clearBuffer(): void {
    this.consumedFinalCount = this.allFinalParts.length;
    this.interimText = '';
    this.onUpdate?.('');
  }

  stop(): void {
    this.active = false;
    if (this.restartTimer !== null) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    this.allFinalParts = [];
    this.consumedFinalCount = 0;
    this.interimText = '';
  }
}
