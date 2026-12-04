import { useState } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';

// 박스 고치기: 한 와인의 칸(층 · 렉 · 바닥 / 박스 번호 / 병 수) 목록을 직접 고쳐요.
export default function BoxEditor({ row, entries, onClose, onSave }) {
  const [list, setList] = useState(() => (entries.length ? entries : [{ place: '', box: '', qty: row.currentQty || '' }])
    .map((e) => ({ place: e.place || '', box: e.box || '', qty: e.qty ?? '' })));
  const [busy, setBusy] = useState(false);
  const set = (i, k, v) => setList((l) => l.map((e, j) => (j === i ? { ...e, [k]: v } : e)));
  const clean = list
    .map((e) => ({ place: e.place.trim() || null, box: String(e.box).trim() || null, qty: e.qty === '' ? null : Math.max(0, Math.floor(Number(e.qty) || 0)) }))
    .filter((e) => e.place || e.box || e.qty);
  const sum = clean.every((e) => e.qty != null) ? clean.reduce((s, e) => s + e.qty, 0) : null;
  const input = 'h-10 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-gold min-w-0';

  const save = async () => {
    setBusy(true);
    await onSave(clean);
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/75 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="boxedit-title">
      <div className="bg-slate-900 border border-slate-700 w-full sm:max-w-lg max-h-[90vh] rounded-t-3xl sm:rounded-2xl flex flex-col">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-slate-800">
          <div className="min-w-0">
            <h3 id="boxedit-title" className="text-base font-bold text-white">박스 고치기</h3>
            <p className="text-xs text-slate-400 mt-0.5 truncate">{row.name} {row.vintage} · {row.rack} · 재고 {row.currentQty}병</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" aria-label="닫기"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 py-3 overflow-y-auto space-y-2">
          <div className="grid grid-cols-[1.3fr_1fr_0.7fr_auto] gap-2 text-[length:calc(11px*var(--fs,1))] text-slate-500">
            <span>층 · 렉 · 바닥</span><span>박스 번호</span><span>병 수</span><span />
          </div>
          {list.map((e, i) => (
            <div key={i} className="grid grid-cols-[1.3fr_1fr_0.7fr_auto] gap-2 items-center">
              <input list="boxedit-places" value={e.place} onChange={(ev) => set(i, 'place', ev.target.value)} placeholder="예: 3층" className={input} aria-label="층 · 렉 · 바닥" />
              <input value={e.box} onChange={(ev) => set(i, 'box', ev.target.value)} placeholder="없으면 낱개" className={input} aria-label="박스 번호" />
              <input value={e.qty} onChange={(ev) => set(i, 'qty', ev.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="?" className={`${input} text-center tabular`} aria-label="병 수" />
              <button type="button" onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="w-10 h-10 grid place-items-center rounded-lg text-slate-500 hover:text-red-300 hover:bg-red-400/10" aria-label="이 칸 지우기"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <datalist id="boxedit-places">{['1층', '2층', '3층', '4층', 'C렉 1열', 'B렉 1열', 'U렉 1열', 'I렉 1열', '앞 바닥', '옆 바닥'].map((h) => <option key={h} value={h} />)}</datalist>
          <button type="button" onClick={() => setList((l) => [...l, { place: '', box: '', qty: '' }])} className="inline-flex items-center gap-1 text-[length:calc(12.5px*var(--fs,1))] text-gold">
            <Plus className="w-4 h-4" /> 칸 추가
          </button>
          <p className={`text-[length:calc(12px*var(--fs,1))] ${sum != null && sum !== row.currentQty ? 'text-amber-200' : 'text-slate-400'}`}>
            {sum == null ? '병 수를 모르는 칸이 있어요.' : sum === row.currentQty ? `박스 합계 ${sum}병 · 재고와 같아요.` : `박스 합계 ${sum}병 · 재고 ${row.currentQty}병과 달라요 (재고 수는 바뀌지 않아요).`}
          </p>
        </div>
        <div className="px-5 py-3.5 border-t border-slate-800 flex gap-2">
          <button type="button" onClick={onClose} className="ml-auto px-4 py-2.5 rounded-xl text-sm text-slate-300 hover:bg-slate-800">취소</button>
          <button type="button" onClick={save} disabled={busy} className="px-5 py-2.5 rounded-xl text-sm font-bold bg-wine hover:bg-rose-600 text-white disabled:opacity-40">{busy ? '저장하는 중…' : '저장'}</button>
        </div>
      </div>
    </div>
  );
}
