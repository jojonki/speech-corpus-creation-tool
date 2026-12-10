import { FileText, Sparkles, Upload, X } from 'lucide-react';
import { useState } from 'react';
import { PRESET_PACKS } from '../data/presets';
import { parseScriptImport } from '../storage/exporter';
import type { CorpusItem } from '../types/corpus';

interface ImportModalProps {
  existingCount: number;
  theme: 'dark' | 'light';
  onImport: (
    items: CorpusItem[],
    mode: 'append' | 'replace',
    lang?: 'ja-JP' | 'en-US',
    presetId?: string,
  ) => void;
  onClose: () => void;
}

export function ImportModal({
  existingCount,
  theme,
  onImport,
  onClose,
}: ImportModalProps) {
  const isDark = theme === 'dark';
  const [tab, setTab] = useState<'text' | 'preset'>('text');
  const [rawText, setRawText] = useState('');
  const [idPrefix, setIdPrefix] = useState('UTT');
  const [mode, setMode] = useState<'append' | 'replace'>('append');

  const previewItems = parseScriptImport(
    rawText,
    idPrefix.trim() || 'UTT',
    mode === 'append' ? existingCount + 1 : 1,
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        className={`max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-6 shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">原稿データの読み込み・追加</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="mb-4 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('text')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              tab === 'text'
                ? 'bg-indigo-600 text-white'
                : isDark
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="h-4 w-4" />
            テキスト / CSV / TSV 読み込み
          </button>
          <button
            type="button"
            onClick={() => setTab('preset')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              tab === 'preset'
                ? 'bg-indigo-600 text-white'
                : isDark
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            プリセット原稿から選ぶ
          </button>
        </div>

        {tab === 'text' ? (
          <div className="space-y-4">
            <div
              className={`rounded-xl border p-3 text-xs leading-relaxed ${
                isDark
                  ? 'border-slate-800 bg-slate-950/60 text-slate-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              対応フォーマット：
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>
                  <strong>1行1文テキスト</strong>（IDを自動採番）
                </li>
                <li>
                  <strong>パイプ区切り / CSV / TSV</strong>：
                  <code className="ml-1 rounded bg-indigo-500/15 px-1 text-indigo-400">
                    ID|読み上げ文|読み仮名|カテゴリ|メモ
                  </code>
                </li>
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2 text-xs font-bold text-indigo-400 hover:bg-indigo-500/20">
                <Upload className="h-4 w-4" />
                ファイルから読み込む (.txt / .csv / .tsv)
                <input
                  type="file"
                  accept=".txt,.csv,.tsv,text/plain,text/csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              <div className="flex items-center gap-2 text-xs">
                <span className="opacity-75">自動ID接頭辞:</span>
                <input
                  type="text"
                  value={idPrefix}
                  onChange={(e) => setIdPrefix(e.target.value)}
                  className={`w-24 rounded-lg border px-2 py-1 font-mono text-xs ${
                    isDark
                      ? 'border-slate-700 bg-slate-950 text-white'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                />
              </div>
            </div>

            <textarea
              rows={8}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`例1（1行1文）:\nこんにちは、今日はいい天気ですね。\n次の電車は十分後に到着します。\n\n例2（ID|本文|読み）:\nREC_0001|おはようございます。|おはようございます\nREC_0002|音声コーパスを作成します。|おんせいこーぱすをさくせいします`}
              className={`w-full rounded-xl border p-3 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isDark
                  ? 'border-slate-700 bg-slate-950 text-slate-100'
                  : 'border-slate-300 bg-white text-slate-900'
              }`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 text-xs">
                <label className="flex cursor-pointer items-center gap-1.5 font-semibold">
                  <input
                    type="radio"
                    name="importMode"
                    checked={mode === 'append'}
                    onChange={() => setMode('append')}
                    className="accent-indigo-500"
                  />
                  現在の原稿に追加
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-amber-400">
                  <input
                    type="radio"
                    name="importMode"
                    checked={mode === 'replace'}
                    onChange={() => setMode('replace')}
                    className="accent-amber-500"
                  />
                  すべて置き換える
                </label>
              </div>

              <button
                type="button"
                disabled={previewItems.length === 0}
                onClick={() => {
                  onImport(previewItems, mode);
                  onClose();
                }}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {previewItems.length} 件をインポート
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {PRESET_PACKS.map((pack) => (
              <div
                key={pack.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                  isDark
                    ? 'border-slate-800 bg-slate-950/60'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div>
                  <div className="font-bold">{pack.name}</div>
                  <div className="mt-0.5 text-xs opacity-75">{pack.description}</div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onImport(
                        pack.items.map((it) => ({ ...it, status: 'pending' })),
                        'append',
                        pack.lang,
                        pack.id,
                      );
                      onClose();
                    }}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                      isDark
                        ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    追加
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onImport(
                        pack.items.map((it) => ({ ...it, status: 'pending' })),
                        'replace',
                        pack.lang,
                        pack.id,
                      );
                      onClose();
                    }}
                    className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500"
                  >
                    この原稿で開始
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
