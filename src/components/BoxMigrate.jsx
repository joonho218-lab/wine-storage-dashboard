import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { legacyBoxes, stripPlaceFromNote, boxesText } from '../lib/boxes';
import { rackLabel } from '../lib/wine';

// 메모(비고)에 글자로 적힌 박스 정보를 '박스 칸'으로 옮겨요 (관리자, 한 번만).
// 옮긴 뒤 메모에서는 위치 글만 빠지고 나머지(날짜 · 사진 번호 등)는 그대로 남아요.
export default function BoxMigrate({ rows, supabase, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const items = useMemo(() => rows.map((r) => ({ row: r, boxes: legacyBoxes(r), note: stripPlaceFromNote(r) })), [rows]);

  const apply = async () => {
    setBusy(true);
    setError('');
    let updated = 0;
    const skipped = [];
    // 한 번에 100줄씩
    for (let i = 0; i < items.length; i += 100) {
      const chunk = items.slice(i, i + 100).map((x) => ({
        id: x.row.id, expected_boxes: null, boxes: x.boxes, expected_note: x.row.note || '', note: x.note,
      }));
      const { data, error: e } = await supabase.rpc('set_wine_boxes', { p_items: chunk, p_reason: '박스 정보 옮기기 (메모 → 박스 칸)' });
      if (e) { setError(`${updated}줄까지 옮겼어요. 멈춘 이유: ${e.message}`); setBusy(false); return; }
      updated += data.updated;
      skipped.push(...(data.skipped || []));
    }
    setBusy(false);
    onDone(updated, skipped.length);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="boxmig-title">
      <div className="bg-slate-900 border border-slate-700 w-full sm:max-w-3xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl flex flex-col shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-slate-800">
          <div>
            <h3 id="boxmig-title" className="text-base font-bold text-white">박스 정보 옮기기 · {items.length}줄</h3>
            <p className="text-xs text-slate-400 mt-0.5">메모에 글자로 적힌 층 · 박스 · 렉 정보를 '박스 칸'으로 옮겨요. 메모에서는 위치 글만 빠져요.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" aria-label="닫기"><X className="w-5 h-5" /></button>
        </div>
        <ul className="px-5 py-3 overflow-y-auto divide-y divide-slate-800 text-[length:calc(12.5px*var(--fs,1))]">
          {items.map(({ row, boxes, note }) => (
            <li key={row.id} className="py-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-slate-100 truncate">{row.name}</span>
                <span className="text-gold tabular shrink-0">{row.vintage}</span>
                <span className="text-slate-500 shrink-0">{rackLabel(row.rack)}</span>
                <span className="ml-auto text-slate-300 tabular shrink-0">{row.currentQty}병</span>
              </div>
              <div className="text-emerald-200/90">박스 칸: {boxesText(boxes)}</div>
              <div className="text-slate-500 truncate">메모: {row.note} → <span className="text-slate-300">{note || '(비움)'}</span></div>
            </li>
          ))}
        </ul>
        <div className="px-5 py-3.5 border-t border-slate-800 flex items-center gap-2">
          {error ? <span className="text-[12px] text-red-300">{error}</span> : <span className="text-[12px] text-slate-400">이력에 '박스수정'으로 남아요 · 백업에서 되돌릴 수 있어요</span>}
          <button type="button" onClick={onClose} className="ml-auto px-4 py-2.5 rounded-xl text-sm text-slate-300 hover:bg-slate-800">취소</button>
          <button type="button" onClick={apply} disabled={busy || !items.length} className="px-5 py-2.5 rounded-xl text-sm font-bold bg-wine hover:bg-rose-600 text-white disabled:opacity-40">
            {busy ? '옮기는 중…' : `${items.length}줄 옮기기`}
          </button>
        </div>
      </div>
    </div>
  );
}
