import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { listAudioInputDevices } from '../audio/recorder';
import type { CorpusSettings } from '../types/corpus';

interface SettingsModalProps {
  settings: CorpusSettings;
  onChange: (next: CorpusSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const isDark = settings.theme === 'dark';

  useEffect(() => {
    listAudioInputDevices().then(setDevices).catch(() => {});
  }, []);

  const update = <K extends keyof CorpusSettings>(
    key: K,
    value: CorpusSettings[K],
  ) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        className={`max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border p-6 shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold">収録・空白トリミング・判定設定</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 text-sm">
          {/* Audio Input & Format */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400">
              マイク・WAV形式
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold opacity-80">
                  入力マイク
                </span>
                <select
                  value={settings.deviceId}
                  onChange={(e) => update('deviceId', e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs ${
                    isDark
                      ? 'border-slate-700 bg-slate-950 text-white'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                >
                  <option value="">システムのデフォルトマイク</option>
                  {devices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `マイク ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold opacity-80">
                  出力WAVサンプルレート
                </span>
                <select
                  value={settings.sampleRate}
                  onChange={(e) =>
                    update(
                      'sampleRate',
                      Number(e.target.value) as CorpusSettings['sampleRate'],
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs ${
                    isDark
                      ? 'border-slate-700 bg-slate-950 text-white'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                >
                  <option value={16000}>16,000 Hz（ASR・音声認識向け）</option>
                  <option value={22050}>22,050 Hz（LJSpeech標準）</option>
                  <option value={24000}>24,000 Hz（TTS標準・おすすめ）</option>
                  <option value={44100}>44,100 Hz（CD品質）</option>
                  <option value={48000}>48,000 Hz（スタジオ品質）</option>
                </select>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span>マイク入力ゲイン（増幅）</span>
                  <span className="font-mono text-emerald-400">
                    {settings.inputGainDb >= 0
                      ? `+${settings.inputGainDb}`
                      : settings.inputGainDb}{' '}
                    dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={36}
                  step={1}
                  value={settings.inputGainDb}
                  onChange={(e) => update('inputGainDb', Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <div className="flex flex-col justify-center gap-2 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={settings.autoNormalize}
                    onChange={(e) => update('autoNormalize', e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  録音後に音量を自動均一化（-3 dB）
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={settings.autoGainControl}
                    onChange={(e) => update('autoGainControl', e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  ブラウザの自動ゲイン調整 (AGC) を使う
                </label>
              </div>
            </div>
          </section>

          {/* Leading & Trailing Silence Padding */}
          <section className="space-y-3 border-t border-slate-800/50 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400">
                発話前後の空白（自動トリミング）
              </h3>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={settings.autoTrim}
                  onChange={(e) => update('autoTrim', e.target.checked)}
                  className="h-4 w-4 accent-indigo-500"
                />
                自動調整を有効にする
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span>発話前の空白</span>
                  <span className="font-mono text-sky-400">
                    {settings.leadingSilenceMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={600}
                  step={10}
                  value={settings.leadingSilenceMs}
                  onChange={(e) =>
                    update('leadingSilenceMs', Number(e.target.value))
                  }
                  className="w-full accent-sky-500"
                />
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span>発話後の空白</span>
                  <span className="font-mono text-sky-400">
                    {settings.trailingSilenceMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={800}
                  step={10}
                  value={settings.trailingSilenceMs}
                  onChange={(e) =>
                    update('trailingSilenceMs', Number(e.target.value))
                  }
                  className="w-full accent-sky-500"
                />
              </label>
            </div>

            <label className="block">
              <div className="mb-1 flex justify-between text-xs font-semibold">
                <span>発話検出の無音しきい値（環境雑音に合わせて調整）</span>
                <span className="font-mono text-sky-400">
                  {settings.silenceThresholdDb} dB
                </span>
              </div>
              <input
                type="range"
                min={-70}
                max={-20}
                step={1}
                value={settings.silenceThresholdDb}
                onChange={(e) =>
                  update('silenceThresholdDb', Number(e.target.value))
                }
                className="w-full accent-sky-500"
              />
              <div className="mt-0.5 flex justify-between text-[11px] opacity-60">
                <span>-70 dB（ウィスパー・極小声も拾う）</span>
                <span>-20 dB（雑音が大きい環境）</span>
              </div>
            </label>
          </section>

          {/* Speech Recognition Check */}
          <section className="space-y-3 border-t border-slate-800/50 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                読み上げ一致判定（Web Speech API）
              </h3>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={settings.enableSpeechCheck}
                  onChange={(e) => update('enableSpeechCheck', e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                自動チェックを有効にする
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold opacity-80">
                  認識言語
                </span>
                <select
                  value={settings.recognitionLang}
                  onChange={(e) =>
                    update(
                      'recognitionLang',
                      e.target.value as CorpusSettings['recognitionLang'],
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs ${
                    isDark
                      ? 'border-slate-700 bg-slate-950 text-white'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                >
                  <option value="ja-JP">日本語 (ja-JP)</option>
                  <option value="en-US">英語 (en-US)</option>
                </select>
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span>OK判定の一致率しきい値</span>
                  <span className="font-mono text-emerald-400">
                    {settings.passThresholdPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={settings.passThresholdPercent}
                  onChange={(e) =>
                    update('passThresholdPercent', Number(e.target.value))
                  }
                  className="w-full accent-emerald-500"
                />
              </label>
            </div>
          </section>

          {/* Workflow Options */}
          <section className="space-y-2.5 border-t border-slate-800/50 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
              収録ワークフロー
            </h3>

            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-700/60 p-2.5 text-xs">
                <input
                  type="radio"
                  name="triggerMode"
                  checked={settings.triggerMode === 'auto'}
                  onChange={() => update('triggerMode', 'auto')}
                  className="accent-indigo-500"
                />
                <div>
                  <div className="font-bold">自動トリガー（発話検出）</div>
                  <div className="opacity-70">話し始めで録音開始・無音で自動停止</div>
                </div>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-700/60 p-2.5 text-xs">
                <input
                  type="radio"
                  name="triggerMode"
                  checked={settings.triggerMode === 'manual'}
                  onChange={() => update('triggerMode', 'manual')}
                  className="accent-indigo-500"
                />
                <div>
                  <div className="font-bold">手動録音（ウィスパー声向け）</div>
                  <div className="opacity-70">発話検出を待たずキーで開始・停止</div>
                </div>
              </label>
            </div>

            {settings.triggerMode === 'manual' && (
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-700/60 p-2.5 text-xs">
                  <input
                    type="radio"
                    name="recordMode"
                    checked={settings.recordMode === 'toggle'}
                    onChange={() => update('recordMode', 'toggle')}
                    className="accent-indigo-500"
                  />
                  <div>
                    <div className="font-bold">トグル方式（おすすめ）</div>
                    <div className="opacity-70">J / Space で開始 → もう一度押して停止</div>
                  </div>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-700/60 p-2.5 text-xs">
                  <input
                    type="radio"
                    name="recordMode"
                    checked={settings.recordMode === 'hold'}
                    onChange={() => update('recordMode', 'hold')}
                    className="accent-indigo-500"
                  />
                  <div>
                    <div className="font-bold">押しっぱなし方式</div>
                    <div className="opacity-70">J / Space 長押し中だけ録音</div>
                  </div>
                </label>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium">
              <input
                type="checkbox"
                checked={settings.autoPlayAfterRecord}
                onChange={(e) => update('autoPlayAfterRecord', e.target.checked)}
                className="h-4 w-4 accent-indigo-500"
              />
              録音停止後、すぐに再生して耳で確認する
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium">
              <input
                type="checkbox"
                checked={settings.autoAdvanceOnPass}
                onChange={(e) => update('autoAdvanceOnPass', e.target.checked)}
                className="h-4 w-4 accent-indigo-500"
              />
              判定が OK のとき、自動で採用して次の原稿へ進む（超高速収録モード）
            </label>
          </section>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white hover:bg-indigo-500"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
