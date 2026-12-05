import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  theme: 'dark' | 'light';
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: ['J', 'Space'], desc: '録音 / 取り直し（話し始めで録音開始、読み終わると自動停止。前後の無音は自動トリム。聞き取り中に押すと中止）' },
  { keys: ['L', 'Enter'], desc: 'OK として登録し、次の原稿へ進んでそのまま聞き取り開始' },
  { keys: ['Backspace'], desc: '現在の録音だけを破棄して待機状態に戻す' },
  { keys: ['K', 'P'], desc: '録音した音声を再生 / 停止' },
  { keys: ['←', '↑'], desc: '前の原稿へ移動' },
  { keys: ['→', '↓'], desc: '次の原稿へ移動' },
  { keys: ['U'], desc: '次の「未録音」原稿へジャンプ' },
  { keys: ['T'], desc: '発話前後の空白自動トリミング ON / OFF 切替' },
  { keys: ['?'], desc: 'このショートカット一覧を表示 / 閉じる' },
  { keys: ['Esc'], desc: '録音キャンセル / モーダルを閉じる' },
];

export function ShortcutsModal({ theme, onClose }: ShortcutsModalProps) {
  const isDark = theme === 'dark';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-indigo-400" />
            <h2 className="text-lg font-bold">キーボードショートカット</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-xs opacity-75">
          マウスを使わず、キーボードだけで高速に収録・確認・やり直しができます（テキスト入力中は自動無効化されます）。
        </p>

        <div className="divide-y divide-slate-800/40">
          {SHORTCUTS.map((s, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 py-2.5 text-sm">
              <span className="text-xs sm:text-sm">{s.desc}</span>
              <div className="flex shrink-0 items-center gap-1">
                {s.keys.map((k) => (
                  <kbd
                    key={k}
                    className={`rounded-lg border px-2 py-0.5 font-mono text-xs font-bold ${
                      isDark
                        ? 'border-slate-600 bg-slate-800 text-slate-100'
                        : 'border-slate-300 bg-slate-100 text-slate-800'
                    }`}
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white hover:bg-indigo-500"
          >
            閉じる (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
