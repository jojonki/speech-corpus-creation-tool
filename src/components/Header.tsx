import {
  Download,
  FolderCheck,
  FolderOpen,
  Keyboard,
  Mic,
  Moon,
  Settings,
  Sun,
  Upload,
} from 'lucide-react';
import type { CorpusProject } from '../types/corpus';

interface HeaderProps {
  project: CorpusProject;
  folderName: string | null;
  folderSupported: boolean;
  lastSavedLabel: string | null;
  onConnectFolder: () => void;
  onOpenImport: () => void;
  onExportZip: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onToggleTheme: () => void;
  onRenameProject: (name: string) => void;
}

export function Header({
  project,
  folderName,
  folderSupported,
  lastSavedLabel,
  onConnectFolder,
  onOpenImport,
  onExportZip,
  onOpenSettings,
  onOpenShortcuts,
  onToggleTheme,
  onRenameProject,
}: HeaderProps) {
  const isDark = project.settings.theme === 'dark';
  const total = project.items.length;
  const approved = project.items.filter((i) => i.status === 'approved').length;
  const recorded = project.items.filter((i) => i.recording !== undefined).length;
  const pct = total > 0 ? Math.round((approved / total) * 100) : 0;

  return (
    <header
      className={`sticky top-0 z-20 border-b px-4 py-2.5 backdrop-blur-md ${
        isDark
          ? 'border-slate-800 bg-slate-950/90 text-slate-100'
          : 'border-slate-200 bg-white/90 text-slate-900'
      }`}
    >
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
        {/* Left: Brand & Project Name */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Mic className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={project.name}
                onChange={(e) => onRenameProject(e.target.value)}
                aria-label="プロジェクト名"
                className={`w-48 rounded px-1.5 py-0.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 sm:w-60 ${
                  isDark
                    ? 'bg-transparent text-white hover:bg-slate-800'
                    : 'bg-transparent text-slate-900 hover:bg-slate-100'
                }`}
              />
            </div>
            <div className="flex items-center gap-2 px-1.5 text-xs text-slate-400">
              <span>
                完了 <strong className={isDark ? 'text-emerald-400' : 'text-emerald-600'}>{approved}</strong> / {total}
              </span>
              <span>(録音済 {recorded})</span>
              <div
                className={`h-1.5 w-24 overflow-hidden rounded-full ${
                  isDark ? 'bg-slate-800' : 'bg-slate-200'
                }`}
              >
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="tabular-nums">{pct}%</span>
            </div>
          </div>
        </div>

        {/* Center/Right: Local Folder Sync + Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {folderSupported ? (
            <button
              type="button"
              onClick={onConnectFolder}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                folderName
                  ? isDark
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : isDark
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                    : 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
              title="ローカルフォルダを選択すると、録音のたびにWAVとmetadata.csvを即時保存し、次回同じフォルダから途中再開できます"
            >
              {folderName ? (
                <>
                  <FolderCheck className="h-4 w-4 shrink-0" />
                  <span>即時保存中: {folderName}</span>
                  {lastSavedLabel && (
                    <span className="hidden opacity-75 md:inline">({lastSavedLabel})</span>
                  )}
                </>
              ) : (
                <>
                  <FolderOpen className="h-4 w-4 shrink-0" />
                  <span>ローカル保存フォルダを選択</span>
                </>
              )}
            </button>
          ) : (
            <span
              className={`rounded-xl border px-3 py-1.5 text-xs ${
                isDark
                  ? 'border-slate-700 bg-slate-900 text-slate-400'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
              }`}
              title="Chrome / Edge を使うとローカルフォルダへの即時書き出しが利用できます"
            >
              ブラウザ自動保存中（ZIP出力可）
            </span>
          )}

          <button
            type="button"
            onClick={onOpenImport}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              isDark
                ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            原稿読込
          </button>

          <button
            type="button"
            onClick={onExportZip}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              isDark
                ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            ZIP出力
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              isDark
                ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            設定
          </button>

          <button
            type="button"
            onClick={onOpenShortcuts}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
              isDark
                ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            title="キーボードショートカット (?)"
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">?</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className={`rounded-xl border p-1.5 transition ${
              isDark
                ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
            title="テーマ切替"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
