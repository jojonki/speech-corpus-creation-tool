import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { describeSpeechError } from '../speech/speechRecognizer';
import type { RecordingMetadata } from '../types/corpus';

interface VerificationPanelProps {
  recording?: RecordingMetadata;
  speechErrorCode: string | null;
  takeCount: number;
  speechEnabled: boolean;
  theme: 'dark' | 'light';
}

export function VerificationPanel({
  recording,
  speechErrorCode,
  takeCount,
  speechEnabled,
  theme,
}: VerificationPanelProps) {
  const isDark = theme === 'dark';
  const speechErrorMsg = describeSpeechError(speechErrorCode);

  if (speechErrorMsg && !recording) {
    return (
      <div
        className={`rounded-lg border px-4 py-3 text-xs font-medium ${
          isDark
            ? 'border-rose-500/50 bg-rose-950/40 text-rose-200'
            : 'border-rose-300 bg-rose-50 text-rose-800'
        }`}
      >
        <div className="flex items-start gap-2">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{speechErrorMsg}</span>
        </div>
      </div>
    );
  }

  if (!recording) return null;

  const { quality, recognition } = recording;

  let overall: 'pass' | 'warn' | 'fail' = 'pass';
  if (!quality.passed || recognition?.verdict === 'fail') {
    overall = 'fail';
  } else if (quality.issues.length > 0 || recognition?.verdict === 'warn') {
    overall = 'warn';
  }

  const bannerStyles = {
    pass: isDark
      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
      : 'border-emerald-300 bg-emerald-50 text-emerald-800',
    warn: isDark
      ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
      : 'border-amber-300 bg-amber-50 text-amber-800',
    fail: isDark
      ? 'border-rose-500/50 bg-rose-950/35 text-rose-200'
      : 'border-rose-300 bg-rose-50 text-rose-800',
  }[overall];

  const timeLabel = new Date(recording.recordedAt).toTimeString().slice(0, 8);

  return (
    <div className={`rounded-lg border px-4 py-3 ${bannerStyles}`}>
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {overall === 'pass' && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />}
          {overall === 'warn' && <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />}
          {overall === 'fail' && <XCircle className="h-5 w-5 shrink-0 text-rose-400" />}
          <span className="text-sm font-medium">
            {overall === 'pass' && 'OK — 登録できます（Enter で次へ）'}
            {overall === 'warn' && '認識ズレあり — 聞いて誤認識なら Enter で OK / Space で取り直し'}
            {overall === 'fail' && (quality.passed ? '不一致 — 聞いて誤認識なら Enter で OK / Space で取り直し' : 'NG — 音質に問題があります。もう一度読み上げてください')}
          </span>
          <span className="font-mono text-[11px] opacity-70">
            {takeCount > 0 ? `#${takeCount} ` : ''}
            {timeLabel}
          </span>
        </div>

        {recognition && recognition.verdict !== 'unavailable' && (
          <span className="font-mono text-sm tabular-nums">
            一致率 {recognition.similarity}%
          </span>
        )}
      </div>

      {/* Body */}
      <div className="mt-2.5 space-y-2 text-xs">
        {speechErrorMsg && (
          <div className="rounded-lg bg-rose-500/15 px-3 py-2 font-medium text-rose-300">
            {speechErrorMsg}
          </div>
        )}

        {/* Clear 2-Row Side-by-Side Comparison: Expected vs Recognized */}
        {speechEnabled && recognition && recognition.verdict !== 'unavailable' && (
          <div
            className={`space-y-2 rounded-xl p-3 ${
              isDark ? 'bg-slate-950/65 text-slate-100' : 'bg-white/90 text-slate-900'
            }`}
          >
            {/* Row 1: Expected (with missed/mismatched chars highlighted in rose) */}
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-[11px] font-bold ${
                  isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
                }`}
              >
                正解
              </span>
              <div className="flex-1 text-sm leading-relaxed tracking-wide">
                {recognition.diff.map((seg, idx) => {
                  if (seg.type === 'insert') return null;
                  if (seg.type === 'equal') {
                    return (
                      <span
                        key={idx}
                        className={isDark ? 'text-slate-200' : 'text-slate-800'}
                      >
                        {seg.text}
                      </span>
                    );
                  }
                  return (
                    <span
                      key={idx}
                      className="mx-0.5 rounded bg-rose-500/25 px-1 font-bold text-rose-400 underline decoration-rose-400 decoration-2 underline-offset-4"
                      title="抜けた・または違って聞こえた箇所"
                    >
                      {seg.text}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Row 2: Recognized (with wrong/extra chars highlighted in amber) */}
            <div className="flex items-start gap-3 border-t border-slate-800/40 pt-2">
              <span
                className={`mt-0.5 w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-[11px] font-bold ${
                  overall === 'pass'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-amber-500/20 text-amber-400'
                }`}
              >
                認識結果
              </span>
              <div className="flex-1 text-sm leading-relaxed tracking-wide">
                {!recognition.recognizedText ? (
                  <span className="text-rose-400">（文字として認識されませんでした）</span>
                ) : (
                  recognition.diff.map((seg, idx) => {
                    if (seg.type === 'delete') return null;
                    if (seg.type === 'equal') {
                      return (
                        <span
                          key={idx}
                          className={isDark ? 'text-emerald-300' : 'text-emerald-700'}
                        >
                          {seg.text}
                        </span>
                      );
                    }
                    return (
                      <span
                        key={idx}
                        className="mx-0.5 rounded bg-amber-500/25 px-1 font-bold text-amber-400 underline decoration-amber-400 decoration-2 underline-offset-4"
                        title="原稿と異なって認識された箇所"
                      >
                        {seg.text}
                      </span>
                    );
                  })
                )}
              </div>
            </div>

            {recognition.similarity < 100 && (
              <div className="flex flex-wrap gap-4 pt-1 text-[11px] opacity-70">
                <span>
                  <span className="font-bold text-rose-400">赤下線</span>＝読み落とし / ズレた正解箇所
                </span>
                <span>
                  <span className="font-bold text-amber-400">黄下線</span>＝違って認識された文字
                </span>
              </div>
            )}
          </div>
        )}

        {quality.issues.length > 0 && (
          <div className="space-y-0.5 font-medium">
            {quality.issues.map((issue, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {issue.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
