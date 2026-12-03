import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Edit3,
  Mic,
  Play,
  Radio,
  RotateCcw,
  Sliders,
  Square,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { LiveAudioMetrics } from '../audio/recorder';
import type { CorpusItem, CorpusSettings } from '../types/corpus';
import { VerificationPanel } from './VerificationPanel';
import { WaveformView } from './WaveformView';

interface RecordingStageProps {
  item: CorpusItem;
  itemIndex: number;
  totalItems: number;
  settings: CorpusSettings;
  isRecording: boolean;
  handsFreeActive: boolean;
  handsFreeVadState: 'listening' | 'speaking';
  handsFreeFeedback: { type: 'ok' | 'retry'; text: string } | null;
  speechErrorCode: string | null;
  takeCount: number;
  isPlaying: boolean;
  liveMetrics: LiveAudioMetrics | null;
  recordingElapsedMs: number;
  liveTranscript: string;
  playbackProgress: number;
  onToggleRecord: () => void;
  onToggleHandsFree: () => void;
  onTogglePlay: () => void;
  onRetryImmediate: () => void;
  onDiscardRecording: () => void;
  onApproveAndNext: () => void;
  onPrev: () => void;
  onNext: () => void;
  onUpdateItemText: (text: string) => void;
  onUpdateSilenceSettings: (patch: Partial<CorpusSettings>) => void;
}

export function RecordingStage({
  item,
  itemIndex,
  totalItems,
  settings,
  isRecording,
  handsFreeActive,
  handsFreeVadState,
  handsFreeFeedback,
  speechErrorCode,
  takeCount,
  isPlaying,
  liveMetrics,
  recordingElapsedMs,
  liveTranscript,
  playbackProgress,
  onToggleRecord,
  onToggleHandsFree,
  onTogglePlay,
  onRetryImmediate,
  onDiscardRecording,
  onApproveAndNext,
  onPrev,
  onNext,
  onUpdateItemText,
  onUpdateSilenceSettings,
}: RecordingStageProps) {
  const isDark = settings.theme === 'dark';
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState(item.text);
  const [showAudioControls, setShowAudioControls] = useState(false);

  useEffect(() => {
    setEditing(false);
    setDraftText(item.text);
  }, [item.id, item.text]);

  const hasRecording = item.recording !== undefined;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 sm:p-6">
      {/* 1. Clean, distraction-free Prompt Card */}
      <section
        className={`rounded-3xl border-2 px-6 py-7 transition-all sm:px-10 sm:py-9 ${
          isRecording || (handsFreeActive && handsFreeVadState === 'speaking')
            ? 'border-rose-500'
            : handsFreeActive
              ? 'border-cyan-500/70'
              : item.status === 'approved'
                ? isDark
                  ? 'border-emerald-500/40 bg-slate-900'
                  : 'border-emerald-300 bg-white'
                : isDark
                  ? 'border-slate-800 bg-slate-900'
                  : 'border-slate-200 bg-white'
        }`}
      >
        <div className="mb-4 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2.5">
            <span className="font-mono font-bold text-indigo-400">{item.id}</span>
            <span className="tabular-nums">
              {itemIndex + 1} / {totalItems}
            </span>
            {item.status === 'approved' && (
              <span className="font-bold text-emerald-400">✓ 完了</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition ${
              isDark ? 'hover:bg-slate-800 hover:text-slate-200' : 'hover:bg-slate-100 hover:text-slate-800'
            }`}
          >
            <Edit3 className="h-3.5 w-3.5" />
            編集
          </button>
        </div>

        {editing ? (
          <div className="space-y-3">
            <textarea
              rows={2}
              autoFocus
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className={`w-full rounded-xl border p-3 text-xl font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isDark
                  ? 'border-slate-700 bg-slate-950 text-white'
                  : 'border-slate-300 bg-white text-slate-900'
              }`}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className={`rounded-xl px-4 py-1.5 text-xs font-bold ${
                  isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
                }`}
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  if (draftText.trim()) onUpdateItemText(draftText.trim());
                  setEditing(false);
                }}
                className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-500"
              >
                保存
              </button>
            </div>
          </div>
        ) : (
          <p
            className={`py-2 text-center text-2xl font-extrabold leading-relaxed tracking-wide sm:text-4xl ${
              isDark ? 'text-white' : 'text-slate-950'
            }`}
          >
            {item.text}
          </p>
        )}
      </section>

      {/* 2. Primary Controls */}
      <section className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onPrev}
          disabled={itemIndex <= 0 || isRecording}
          className={`inline-flex items-center gap-1 rounded-2xl border px-3.5 py-3 text-sm font-bold transition disabled:opacity-35 ${
            isDark
              ? 'border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
          title="前へ (←)"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onToggleRecord}
            disabled={handsFreeActive}
            className={`inline-flex items-center gap-2 rounded-2xl px-6 py-3 text-sm font-extrabold text-white shadow-md transition disabled:opacity-35 ${
              isRecording
                ? 'animate-pulse bg-rose-600 hover:bg-rose-500'
                : 'bg-indigo-600 hover:bg-indigo-500'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="h-4 w-4 fill-current" />
                停止
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                {hasRecording ? '再録音' : '録音'}
              </>
            )}
            <kbd className="rounded bg-black/25 px-1.5 py-0.5 font-mono text-[11px]">
              Space
            </kbd>
          </button>

          <button
            type="button"
            onClick={onToggleHandsFree}
            disabled={isRecording}
            className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-3 text-sm font-bold transition disabled:opacity-35 ${
              handsFreeActive
                ? 'border-cyan-400 bg-cyan-600 text-white hover:bg-cyan-500'
                : isDark
                  ? 'border-slate-700 bg-slate-900 text-cyan-300 hover:bg-slate-800'
                  : 'border-slate-200 bg-white text-cyan-700 hover:bg-slate-50'
            }`}
          >
            <Radio className={`h-4 w-4 ${handsFreeActive ? 'animate-pulse' : ''}`} />
            {handsFreeActive ? '自動収録中' : '自動収録'}
            <kbd className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">H</kbd>
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!hasRecording || isRecording}
            className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-3 text-sm font-bold transition disabled:opacity-35 ${
              isPlaying
                ? 'border-amber-500 bg-amber-500/20 text-amber-400'
                : isDark
                  ? 'border-slate-800 bg-slate-900 text-slate-100 hover:bg-slate-800'
                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {isPlaying ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
            再生
            <kbd className="rounded bg-slate-500/20 px-1.5 py-0.5 font-mono text-[11px]">P</kbd>
          </button>

          <button
            type="button"
            onClick={onRetryImmediate}
            disabled={isRecording || handsFreeActive}
            className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-3 text-sm font-bold transition disabled:opacity-35 ${
              isDark
                ? 'border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800'
                : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
            }`}
            title="やり直し (R)"
          >
            <RotateCcw className="h-4 w-4" />
            <kbd className="rounded bg-slate-500/20 px-1.5 py-0.5 font-mono text-[11px]">R</kbd>
          </button>

          <button
            type="button"
            onClick={onApproveAndNext}
            disabled={!hasRecording || isRecording}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-emerald-500 disabled:opacity-35"
          >
            <Check className="h-4 w-4" />
            OK・次へ
            <kbd className="rounded bg-black/25 px-1.5 py-0.5 font-mono text-[11px]">Enter</kbd>
          </button>

          {hasRecording && !isRecording && (
            <button
              type="button"
              onClick={onDiscardRecording}
              className="rounded-2xl border border-rose-500/30 p-3 text-rose-400 transition hover:bg-rose-500/15"
              title="録音を削除 (Backspace)"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onNext}
          disabled={itemIndex >= totalItems - 1 || isRecording}
          className={`inline-flex items-center gap-1 rounded-2xl border px-3.5 py-3 text-sm font-bold transition disabled:opacity-35 ${
            isDark
              ? 'border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
          title="次へ (→)"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </section>

      {/* 3. Immediate Status / Verification Result (Right below controls, never hidden at bottom!) */}
      {handsFreeActive && handsFreeFeedback && (
        <div
          className={`rounded-2xl border px-4 py-2.5 text-xs font-bold ${
            handsFreeFeedback.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
          }`}
        >
          {handsFreeFeedback.text}
        </div>
      )}

      <VerificationPanel
        recording={item.recording}
        speechErrorCode={speechErrorCode}
        takeCount={takeCount}
        speechEnabled={settings.enableSpeechCheck}
        theme={settings.theme}
      />

      {/* 4. Accurate Continuous Waveform */}
      <WaveformView
        isRecording={isRecording}
        handsFreeActive={handsFreeActive}
        handsFreeVadState={handsFreeVadState}
        liveMetrics={liveMetrics}
        recordingElapsedMs={recordingElapsedMs}
        liveTranscript={liveTranscript}
        peaks={item.recording?.waveformPeaks}
        waveformMin={item.recording?.waveformMin}
        waveformMax={item.recording?.waveformMax}
        trimBounds={item.recording?.trimBounds}
        trimApplied={item.recording?.trimApplied}
        playbackProgress={playbackProgress}
        isPlaying={isPlaying}
        theme={settings.theme}
      />

      {/* 5. Collapsible Audio & Silence Fine-Tuning (Keeps main UI super clean!) */}
      <div>
        <button
          type="button"
          onClick={() => setShowAudioControls((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
            isDark
              ? 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-800'
          }`}
        >
          <Sliders className="h-3.5 w-3.5" />
          音声・前後空白を調整（ゲイン {settings.inputGainDb >= 0 ? `+${settings.inputGainDb}` : settings.inputGainDb}dB / 前 {settings.leadingSilenceMs}ms・後 {settings.trailingSilenceMs}ms）
          {showAudioControls ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        {showAudioControls && (
          <div
            className={`mt-2 flex flex-col gap-3 rounded-2xl border p-4 text-xs ${
              isDark
                ? 'border-slate-800 bg-slate-900/60 text-slate-200'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <label className="flex items-center gap-2">
                <span className="font-semibold">マイク入力ゲイン</span>
                <input
                  type="range"
                  min={-6}
                  max={24}
                  step={1}
                  value={settings.inputGainDb}
                  onChange={(e) =>
                    onUpdateSilenceSettings({ inputGainDb: Number(e.target.value) })
                  }
                  className="w-28 accent-emerald-500"
                />
                <span className="w-12 text-right font-mono font-bold text-emerald-400">
                  {settings.inputGainDb >= 0 ? `+${settings.inputGainDb}` : settings.inputGainDb} dB
                </span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={settings.autoNormalize}
                  onChange={(e) =>
                    onUpdateSilenceSettings({ autoNormalize: e.target.checked })
                  }
                  className="h-4 w-4 accent-emerald-500"
                />
                録音後に音量均一化（-3 dB）
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/40 pt-3">
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={settings.autoTrim}
                  onChange={(e) => onUpdateSilenceSettings({ autoTrim: e.target.checked })}
                  className="h-4 w-4 accent-sky-500"
                />
                前後空白の自動調整 (T)
              </label>

              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2">
                  <span>前空白</span>
                  <input
                    type="range"
                    min={0}
                    max={600}
                    step={10}
                    disabled={!settings.autoTrim}
                    value={settings.leadingSilenceMs}
                    onChange={(e) =>
                      onUpdateSilenceSettings({ leadingSilenceMs: Number(e.target.value) })
                    }
                    className="w-24 accent-sky-500 disabled:opacity-40"
                  />
                  <span className="w-11 text-right font-mono text-sky-400">
                    {settings.leadingSilenceMs}ms
                  </span>
                </label>

                <label className="flex items-center gap-2">
                  <span>後空白</span>
                  <input
                    type="range"
                    min={0}
                    max={800}
                    step={10}
                    disabled={!settings.autoTrim}
                    value={settings.trailingSilenceMs}
                    onChange={(e) =>
                      onUpdateSilenceSettings({ trailingSilenceMs: Number(e.target.value) })
                    }
                    className="w-24 accent-sky-500 disabled:opacity-40"
                  />
                  <span className="w-11 text-right font-mono text-sky-400">
                    {settings.trailingSilenceMs}ms
                  </span>
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
