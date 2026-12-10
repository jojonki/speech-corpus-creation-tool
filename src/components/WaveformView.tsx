import { useEffect, useRef, useState } from 'react';
import type { LiveAudioMetrics } from '../audio/recorder';
import type { TrimBounds } from '../types/corpus';

interface WaveformViewProps {
  isRecording: boolean;
  handsFreeActive?: boolean;
  handsFreeVadState?: 'listening' | 'speaking';
  triggerMode?: 'auto' | 'manual';
  recordMode?: 'toggle' | 'hold';
  silenceThresholdDb?: number;
  liveMetrics: LiveAudioMetrics | null;
  recordingElapsedMs: number;
  liveTranscript: string;
  peaks?: number[];
  waveformMin?: number[];
  waveformMax?: number[];
  trimBounds?: TrimBounds;
  trimApplied?: boolean;
  playbackProgress: number; // 0..1
  isPlaying: boolean;
  theme: 'dark' | 'light';
}

export function WaveformView({
  isRecording,
  handsFreeActive = false,
  handsFreeVadState = 'listening',
  triggerMode = 'auto',
  recordMode = 'toggle',
  silenceThresholdDb = -38,
  liveMetrics,
  recordingElapsedMs,
  liveTranscript,
  peaks,
  waveformMin,
  waveformMax,
  trimBounds,
  trimApplied,
  playbackProgress,
  isPlaying,
  theme,
}: WaveformViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDark = theme === 'dark';
  const showLive = isRecording || handsFreeActive;
  // Listening for a (re)take: show the live input, not the previous take.
  const drawLive = showLive;

  // Calm peak-hold readout (updates every 250ms instead of noisy 60fps jitter)
  const [calmPeakDb, setCalmPeakDb] = useState<number | null>(null);
  const peakHoldRef = useRef<{ maxDb: number; lastUpdate: number }>({
    maxDb: -100,
    lastUpdate: 0,
  });

  useEffect(() => {
    if (!showLive || !liveMetrics) {
      setCalmPeakDb(null);
      peakHoldRef.current = { maxDb: -100, lastUpdate: 0 };
      return;
    }
    const now = performance.now();
    if (liveMetrics.db > peakHoldRef.current.maxDb) {
      peakHoldRef.current.maxDb = liveMetrics.db;
    }
    if (now - peakHoldRef.current.lastUpdate >= 250) {
      setCalmPeakDb(peakHoldRef.current.maxDb);
      peakHoldRef.current = { maxDb: liveMetrics.db, lastUpdate: now };
    }
  }, [showLive, liveMetrics]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const rulerH = 20; // Bottom time ruler height
    const topBandH = 22; // Top zone label band
    const waveTop = topBandH;
    const waveH = h - topBandH - rulerH;
    const midY = waveTop + waveH / 2;
    const halfAmp = waveH * 0.46;

    // Background
    ctx.fillStyle = isDark ? '#090d16' : '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    // Subtle horizontal dB grid lines (-6 dB = 0.5 amplitude)
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.1)' : 'rgba(100,116,139,0.12)';
    ctx.lineWidth = 1;
    for (const frac of [-0.5, 0.5]) {
      const gy = midY + frac * halfAmp;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Center 0-line
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.25)' : 'rgba(100,116,139,0.28)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    // Live oscilloscope while recording / hands-free listening
    if (drawLive && liveMetrics) {
      const wf = liveMetrics.waveform;
      const strokeColor = liveMetrics.clipping
        ? '#f43f5e'
        : handsFreeActive && handsFreeVadState === 'listening'
          ? '#22d3ee'
          : '#f87171';

      // Soft fill under curve
      ctx.fillStyle = liveMetrics.clipping
        ? 'rgba(244,63,94,0.18)'
        : handsFreeActive && handsFreeVadState === 'listening'
          ? 'rgba(34,211,238,0.12)'
          : 'rgba(248,113,113,0.18)';
      ctx.beginPath();
      const step = w / Math.max(1, wf.length - 1);
      ctx.moveTo(0, midY);
      for (let i = 0; i < wf.length; i++) {
        ctx.lineTo(i * step, midY - wf[i] * halfAmp);
      }
      ctx.lineTo(w, midY);
      ctx.closePath();
      ctx.fill();

      // Crisp waveform line
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < wf.length; i++) {
        const x = i * step;
        const y = midY - wf[i] * halfAmp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      return;
    }

    // Recorded waveform (accurate continuous min/max envelope)
    const hasEnvelope =
      waveformMin && waveformMax && waveformMin.length > 1 && waveformMax.length === waveformMin.length;
    const hasLegacy = peaks && peaks.length > 1;

    if ((hasEnvelope || hasLegacy) && trimBounds) {
      const totalMs = Math.max(1, trimBounds.trimmedDurationMs);
      const leadRatio = Math.min(0.45, trimBounds.leadingSilenceMs / totalMs);
      const trailRatio = Math.min(0.45, trimBounds.trailingSilenceMs / totalMs);
      const leadX = leadRatio * w;
      const trailStartX = (1 - trailRatio) * w;

      // 1. Shade leading & trailing silence zones clearly in muted slate + diagonal hatch
      const silenceBg = isDark ? 'rgba(100,116,139,0.18)' : 'rgba(148,163,184,0.22)';
      ctx.fillStyle = silenceBg;
      ctx.fillRect(0, waveTop, leadX, waveH);
      ctx.fillRect(trailStartX, waveTop, w - trailStartX, waveH);

      // Subtle diagonal stripes in silence zones
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(100,116,139,0.14)';
      ctx.lineWidth = 1;
      const drawHatch = (x0: number, x1: number) => {
        if (x1 - x0 <= 2) return;
        ctx.beginPath();
        ctx.rect(x0, waveTop, x1 - x0, waveH);
        ctx.clip();
        for (let sx = x0 - waveH; sx < x1 + waveH; sx += 10) {
          ctx.beginPath();
          ctx.moveTo(sx, waveTop + waveH);
          ctx.lineTo(sx + waveH, waveTop);
          ctx.stroke();
        }
      };
      drawHatch(0, leadX);
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(100,116,139,0.14)';
      ctx.lineWidth = 1;
      drawHatch(trailStartX, w);
      ctx.restore();

      // 2. Highlight active speech region subtly in emerald
      ctx.fillStyle = isDark ? 'rgba(16,185,129,0.06)' : 'rgba(16,185,129,0.07)';
      ctx.fillRect(leadX, waveTop, Math.max(0, trailStartX - leadX), waveH);

      // 3. Draw accurate continuous waveform polygon (signed min/max)
      const minArr = hasEnvelope ? waveformMin! : peaks!.map((p) => -p);
      const maxArr = hasEnvelope ? waveformMax! : peaks!;
      const count = maxArr.length;
      const dx = w / Math.max(1, count - 1);

      // Filled continuous envelope
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = i * dx;
        const y = midY - Math.max(-1, Math.min(1, maxArr[i])) * halfAmp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = count - 1; i >= 0; i--) {
        const x = i * dx;
        const y = midY - Math.max(-1, Math.min(1, minArr[i])) * halfAmp;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = isDark ? 'rgba(52,211,153,0.48)' : 'rgba(5,150,105,0.38)';
      ctx.fill();

      // Sharp upper & lower waveform contour lines
      ctx.strokeStyle = isDark ? '#34d399' : '#059669';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = i * dx;
        const y = midY - Math.max(-1, Math.min(1, maxArr[i])) * halfAmp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = i * dx;
        const y = midY - Math.max(-1, Math.min(1, minArr[i])) * halfAmp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Clipping markers (red vertical ticks where amplitude >= 0.98)
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < count; i++) {
        if (Math.abs(maxArr[i]) >= 0.98 || Math.abs(minArr[i]) >= 0.98) {
          const x = i * dx;
          ctx.beginPath();
          ctx.moveTo(x, waveTop + 2);
          ctx.lineTo(x, waveTop + waveH - 2);
          ctx.stroke();
        }
      }

      // 4. Clear vertical speech boundary lines
      ctx.strokeStyle = isDark ? '#34d399' : '#059669';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(leadX, waveTop);
      ctx.lineTo(leadX, waveTop + waveH);
      ctx.moveTo(trailStartX, waveTop);
      ctx.lineTo(trailStartX, waveTop + waveH);
      ctx.stroke();
      ctx.setLineDash([]);

      // 5. Top Zone Label Band (makes each section unmistakable!)
      ctx.fillStyle = isDark ? '#0f172a' : '#e2e8f0';
      ctx.fillRect(0, 0, w, topBandH);

      ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';

      // Leading silence label
      ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
      ctx.textAlign = 'left';
      if (leadX > 48) {
        ctx.fillText(`前空白 ${trimBounds.leadingSilenceMs}ms`, 6, topBandH / 2);
      }

      // Speech zone label (centered in speech zone)
      const speechW = trailStartX - leadX;
      if (speechW > 60) {
        const speechSec = (
          Math.max(0, trimBounds.speechEndMs - trimBounds.speechStartMs) / 1000
        ).toFixed(2);
        ctx.fillStyle = isDark ? '#34d399' : '#047857';
        ctx.textAlign = 'center';
        ctx.fillText(
          `◀ 発話区間 (${speechSec}s) ▶`,
          leadX + speechW / 2,
          topBandH / 2,
        );
      }

      // Trailing silence label
      ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
      ctx.textAlign = 'right';
      if (w - trailStartX > 48) {
        ctx.fillText(`後空白 ${trimBounds.trailingSilenceMs}ms`, w - 6, topBandH / 2);
      }

      // 6. Bottom Time Ruler
      const rulerY = waveTop + waveH;
      ctx.fillStyle = isDark ? '#0f172a' : '#e2e8f0';
      ctx.fillRect(0, rulerY, w, rulerH);
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.25)' : 'rgba(100,116,139,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, rulerY);
      ctx.lineTo(w, rulerY);
      ctx.stroke();

      const totalSec = totalMs / 1000;
      const tickStepSec = totalSec <= 1.5 ? 0.2 : totalSec <= 4 ? 0.5 : 1.0;
      ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      for (let t = 0; t <= totalSec + 0.001; t += tickStepSec) {
        const tx = (t / totalSec) * w;
        ctx.beginPath();
        ctx.moveTo(tx, rulerY);
        ctx.lineTo(tx, rulerY + 5);
        ctx.stroke();
        if (tx < w - 26) {
          ctx.fillText(`${t.toFixed(1)}s`, tx + 3, rulerY + rulerH / 2 + 1);
        }
      }

      // 7. Playhead
      if (isPlaying || playbackProgress > 0) {
        const px = playbackProgress * w;
        ctx.strokeStyle = isDark ? '#fbbf24' : '#d97706';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, waveTop);
        ctx.lineTo(px, rulerY);
        ctx.stroke();
      }
    }
  }, [
    drawLive,
    handsFreeActive,
    handsFreeVadState,
    liveMetrics,
    peaks,
    waveformMin,
    waveformMax,
    trimBounds,
    playbackProgress,
    isPlaying,
    isDark,
  ]);

  const dbToPercent = (db: number) =>
    Math.max(0, Math.min(100, ((db + 75) / 75) * 100));

  const meterPercent = liveMetrics ? dbToPercent(liveMetrics.db) : 0;
  const vadMeterPercent =
    handsFreeActive && liveMetrics?.vadDb !== undefined
      ? dbToPercent(liveMetrics.vadDb)
      : null;
  const thresholdPercent = handsFreeActive
    ? dbToPercent(liveMetrics?.thresholdDb ?? silenceThresholdDb)
    : null;

  return (
    <div
      className={`rounded-lg border p-3 transition-colors ${
        isRecording || (handsFreeActive && handsFreeVadState === 'speaking')
          ? isDark
            ? 'border-rose-500/70 bg-rose-950/20'
            : 'border-rose-400 bg-rose-50/70'
          : handsFreeActive
            ? isDark
              ? 'border-cyan-500/60 bg-cyan-950/20'
              : 'border-cyan-400 bg-cyan-50/70'
            : isDark
              ? 'border-slate-800 bg-slate-900/70'
              : 'border-slate-200 bg-white'
      }`}
    >
      {/* Top Info Row */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
        {showLive ? (
          <div className="flex items-center gap-2.5">
            {handsFreeActive ? (
              handsFreeVadState === 'speaking' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 font-bold text-white">
                  <span className="h-2 w-2 rounded-full bg-white" />
                  録音中
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-500/50 px-2.5 py-0.5 font-medium">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  マイクON — 読み始めると録音します
                </span>
              )
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 font-bold text-white">
                <span className="h-2 w-2 rounded-full bg-white" />
                REC {(recordingElapsedMs / 1000).toFixed(1)}s
              </span>
            )}
            <span className={`font-mono tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {calmPeakDb !== null && calmPeakDb > -90 ? `${Math.round(calmPeakDb)} dB` : '静音'}
            </span>
            {liveMetrics?.clipping && (
              <span className="rounded bg-rose-500/20 px-2 py-0.5 font-bold text-rose-400">
                音割れ注意!
              </span>
            )}
          </div>
        ) : trimBounds ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-bold text-emerald-400">
              保存WAV全体: {(trimBounds.trimmedDurationMs / 1000).toFixed(2)}s
              {trimApplied ? '（前後空白を自動調整済）' : '（原音そのまま）'}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] opacity-80">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-400/70" />
              緑＝発話区間
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] opacity-80">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-500/50" />
              灰斜線＝前後の空白
            </span>
          </div>
        ) : (
          <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
            {triggerMode === 'manual'
              ? recordMode === 'hold'
                ? '手動（長押し）— J / Space を押している間だけ録音します（ウィスパー声向け）'
                : '手動録音 — J / Space で開始、もう一度押して停止（小声・ウィスパー声でも確実に録音）'
              : 'Space / J で録音待機 — 話し始めると自動で録音し、読み終わると自動で止まります'}
          </span>
        )}

        {/* Live VU Meter bar while recording or hands-free listening */}
        {showLive && (
          <div className="flex items-center gap-2">
            {handsFreeActive && liveMetrics?.thresholdDb !== undefined && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
                title="現在有効な発話検出しきい値（帯域RMS）"
              >
                しきい値 {Math.round(liveMetrics.thresholdDb)}dB
              </span>
            )}
            <div
              className={`relative h-2.5 w-36 overflow-hidden rounded-full ${
                isDark ? 'bg-slate-800' : 'bg-slate-200'
              }`}
            >
              <div
                className={`h-full transition-all duration-75 ${
                  handsFreeActive
                    ? 'bg-slate-500/45'
                    : meterPercent > 88
                      ? 'bg-rose-500'
                      : meterPercent > 65
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                }`}
                style={{ width: `${meterPercent}%` }}
              />
              {vadMeterPercent !== null && (
                <div
                  className={`absolute inset-y-0 left-0 transition-all duration-75 ${
                    handsFreeVadState === 'speaking'
                      ? 'bg-rose-500'
                      : 'bg-cyan-400'
                  }`}
                  style={{ width: `${vadMeterPercent}%` }}
                />
              )}
              {thresholdPercent !== null && (
                <div
                  className="absolute inset-y-0 w-0.5 bg-amber-300 shadow"
                  style={{ left: `${thresholdPercent}%` }}
                  title="発話検出しきい値"
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Waveform Canvas */}
      <div className="relative h-36 w-full overflow-hidden rounded-xl border border-slate-800/70">
        <canvas ref={canvasRef} className="block h-full w-full" />
        {!drawLive && (!peaks || peaks.length === 0) && (!waveformMax || waveformMax.length === 0) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-500">
            未録音 — ここに正確な音声波形と発話区間・前後空白が表示されます
          </div>
        )}
      </div>

      {/* Live Speech Recognition Caption during recording / hands-free */}
      {showLive && (
        <div
          className={`mt-2.5 flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm ${
            isDark ? 'bg-slate-950/70 text-slate-200' : 'bg-white text-slate-700'
          }`}
        >
          <span
            className={`shrink-0 text-xs font-semibold uppercase tracking-wider ${
              handsFreeActive && handsFreeVadState === 'listening'
                ? 'text-cyan-400'
                : 'text-rose-400'
            }`}
          >
            認識中
          </span>
          <span className="truncate">
            {liveTranscript ||
              (handsFreeActive
                ? '表示中の原稿をそのまま読み上げてください...'
                : '音声を聞き取っています...')}
          </span>
        </div>
      )}
    </div>
  );
}
