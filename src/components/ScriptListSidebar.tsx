import {
  CheckCircle2,
  Circle,
  Plus,
  Search,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CorpusItem, ItemStatus } from '../types/corpus';

type FilterTab = 'all' | 'pending' | 'approved';

interface ScriptListSidebarProps {
  items: CorpusItem[];
  currentIndex: number;
  onSelectIndex: (index: number) => void;
  onAddSingleItem: (text: string, reading?: string) => void;
  onDeleteItem: (index: number) => void;
  onJumpNextUnrecorded: () => void;
  theme: 'dark' | 'light';
}

export function ScriptListSidebar({
  items,
  currentIndex,
  onSelectIndex,
  onAddSingleItem,
  onDeleteItem,
  onJumpNextUnrecorded,
  theme,
}: ScriptListSidebarProps) {
  const isDark = theme === 'dark';
  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [newText, setNewText] = useState('');

  const counts = useMemo(() => {
    const approved = items.filter((i) => i.status === 'approved').length;
    return {
      all: items.length,
      pending: items.length - approved,
      approved,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (filter === 'pending' && item.status === 'approved') return false;
        if (filter === 'approved' && item.status !== 'approved') return false;
        if (q) {
          return (
            item.id.toLowerCase().includes(q) ||
            item.text.toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [items, filter, query]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    onAddSingleItem(newText.trim());
    setNewText('');
    setAdding(false);
  };

  return (
    <aside
      className={`flex h-full flex-col border-r ${
        isDark
          ? 'border-slate-800 bg-slate-900/40'
          : 'border-slate-200 bg-slate-50/80'
      }`}
    >
      {/* Search & Simple 3-way Filter */}
      <div className="space-y-2 border-b border-slate-800/40 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="検索..."
            className={`w-full rounded-xl border py-1.5 pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
              isDark
                ? 'border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500'
                : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400'
            }`}
          />
        </div>

        <div className="grid grid-cols-3 gap-1 text-[11px] font-semibold">
          {(
            [
              ['all', '全て', counts.all],
              ['pending', '未録音', counts.pending],
              ['approved', '完了', counts.approved],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg py-1 transition ${
                filter === key
                  ? 'bg-indigo-600 text-white'
                  : isDark
                    ? 'bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                    : 'bg-slate-200/70 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {label} {count}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onJumpNextUnrecorded}
          className={`flex w-full items-center justify-center gap-1.5 rounded-xl border py-1.5 text-xs font-semibold transition ${
            isDark
              ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          <SkipForward className="h-3.5 w-3.5" />
          次の未録音へ (U)
        </button>
      </div>

      {/* Script Items List */}
      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            該当する原稿がありません
          </div>
        ) : (
          filtered.map(({ item, idx }) => {
            const isSelected = idx === currentIndex;
            return (
              <div
                key={`${item.id}-${idx}`}
                onClick={() => onSelectIndex(idx)}
                className={`group flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${
                  isSelected
                    ? isDark
                      ? 'border-indigo-500 bg-indigo-500/15'
                      : 'border-indigo-500 bg-indigo-50'
                    : isDark
                      ? 'border-transparent hover:bg-slate-800/60'
                      : 'border-transparent hover:bg-white'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  <StatusIcon status={item.status} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        isSelected
                          ? 'text-indigo-400'
                          : isDark
                            ? 'text-slate-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {item.id}
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteItem(idx);
                        }}
                        className="rounded p-0.5 text-slate-500 opacity-0 transition hover:bg-rose-500/20 hover:text-rose-400 group-hover:opacity-100"
                        title="削除"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <p
                    className={`mt-0.5 line-clamp-2 text-xs leading-snug ${
                      isDark ? 'text-slate-200' : 'text-slate-800'
                    }`}
                  >
                    {item.text}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Single Item */}
      <div className="border-t border-slate-800/40 p-2.5">
        {adding ? (
          <form onSubmit={handleAddSubmit} className="space-y-2">
            <input
              type="text"
              autoFocus
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="読み上げる1文を入力..."
              className={`w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isDark
                  ? 'border-slate-700 bg-slate-950 text-white'
                  : 'border-slate-300 bg-white text-slate-900'
              }`}
            />
            <div className="flex gap-1.5">
              <button
                type="submit"
                className="flex-1 rounded-lg bg-indigo-600 py-1.5 text-xs font-bold text-white hover:bg-indigo-500"
              >
                追加
              </button>
              <button
                type="button"
                onClick={() => setAdding(false)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  isDark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                }`}
              >
                閉じる
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className={`flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed py-2 text-xs font-semibold transition ${
              isDark
                ? 'border-slate-700 text-slate-400 hover:border-indigo-500 hover:text-indigo-300'
                : 'border-slate-300 text-slate-600 hover:border-indigo-500 hover:text-indigo-600'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            原稿を1文追加
          </button>
        )}
      </div>
    </aside>
  );
}

function StatusIcon({ status }: { status: ItemStatus }) {
  if (status === 'approved') {
    return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
  }
  return <Circle className="h-4 w-4 text-slate-500" />;
}
