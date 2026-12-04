import { useEffect, useState } from 'react';
import { X, DatabaseBackup, Download, ArchiveRestore, AlertTriangle } from 'lucide-react';
import { floorLabel, floorOf } from '../lib/wine';

// 백업 · 복원 (관리자)
// · 매주 월요일 새벽 3시 자동 백업, '새 엑셀 올리기' 직전 자동 백업, 복원 직전 자동 백업
// · 엑셀로 내려받기: 그 시점의 전체 재고를 한 시트로 (보기용)
// · 복원: 그 시점으로 전체 재고(모든 장소 · 사진 포함)를 되돌려요. 이력에 '백업 복원'으로 남아요.
const KIND = { auto: '주간 자동', before_sync: '엑셀 올리기 전', before_restore: '복원 전', manual: '직접' };
const fmt = (s) => {
  const d = new Date(s);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export default function BackupPanel({ supabase, XLSX, onClose }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [confirmText, setConfirmText] = useState('');

  const load = async () => {
    setError('');
    const { data, error: e } = await supabase.from('wine_backups')
      .select('id, created_at, kind, reason, created_by, row_count, bottle_count')
      .order('created_at', { ascending: false });
    if (e) setError(/relation|does not exist|schema cache/i.test(e.message) ? '백업 기능이 아직 서버에 설치되지 않았어요 (database/wine-backups.sql).' : e.message);
    else setList(data || []);
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const backupNow = async () => {
    setBusy('new');
    const { error: e } = await supabase.rpc('create_wine_backup', { p_reason: '직접 백업', p_kind: 'manual' });
    setBusy('');
    if (e) setError(e.message); else load();
  };

  const download = async (b) => {
    setBusy(`dl${b.id}`);
    const { data, error: e } = await supabase.from('wine_backups').select('data').eq('id', b.id).single();
    setBusy('');
    if (e) { setError(e.message); return; }
    const rows = (data.data || []).map((w) => ({
      장소: floorLabel(floorOf(w.rack)), 원산지: w.country, 와인명: w.name, 빈티지: w.vintage, 보관위치: w.rack,
      현재고: w.current_qty, 총입고량: w.in_qty, 총출고량: w.out_qty, 상태: w.status, 비고: w.note || '', 영문명: w.english_name || '',
      사진: w.image_md5 ? '있음' : '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [14, 10, 34, 8, 18, 7, 8, 8, 8, 40, 34, 6].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '백업 재고');
    XLSX.writeFile(wb, `와인재고_백업_${fmt(b.created_at).replace(/[.: ]/g, '')}_#${b.id}.xlsx`);
  };

  const restore = async () => {
    if (!restoreTarget || confirmText.trim() !== '복원') return;
    setBusy('restore');
    const { data, error: e } = await supabase.rpc('restore_wine_backup', { p_backup_id: restoreTarget.id });
    setBusy('');
    if (e) { setError(e.message); return; }
    alert(`복원했어요. 바뀐 줄 ${data.changed}개, 지운 줄 ${data.deleted}개.\n복원 직전 상태는 백업 #${data.before_backup_id}에 남겨 뒀어요.`);
    location.reload();
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="backup-title">
      <div className="bg-slate-900 border border-slate-700 w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl flex flex-col shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-slate-800">
          <div>
            <h3 id="backup-title" className="text-base font-bold text-white flex items-center gap-2"><DatabaseBackup className="w-5 h-5 text-gold" /> 백업 · 복원</h3>
            <p className="text-xs text-slate-400 mt-0.5">매주 월요일 새벽 3시와 '새 엑셀 올리기' 직전에 자동으로 백업돼요. 모든 장소 · 사진까지 들어 있어요.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" aria-label="닫기"><X className="w-5 h-5" /></button>
        </div>

        <div className="px-5 py-4 overflow-y-auto space-y-3">
          <button type="button" onClick={backupNow} disabled={busy === 'new'} className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-wine hover:bg-rose-600 text-white text-sm font-bold disabled:opacity-50">
            {busy === 'new' ? '백업하는 중…' : '지금 백업하기'}
          </button>
          {error && <p className="text-[12.5px] text-red-300">{error}</p>}
          {list === null && !error && <p className="text-sm text-slate-400">불러오는 중…</p>}
          {list && list.length === 0 && <p className="text-sm text-slate-400">아직 백업이 없어요.</p>}
          {list && list.length > 0 && (
            <ul className="divide-y divide-slate-800 rounded-xl border border-slate-750">
              {list.map((b) => (
                <li key={b.id} className="px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] text-slate-100 tabular">{fmt(b.created_at)} <span className="text-slate-500">#{b.id}</span></div>
                    <div className="text-[11.5px] text-slate-400 truncate">
                      <span className="px-1.5 py-0.5 mr-1 rounded bg-slate-800 text-slate-300">{KIND[b.kind] || b.kind}</span>
                      {b.reason} · {b.created_by} · {b.row_count}줄 · {b.bottle_count.toLocaleString()}병
                    </div>
                  </div>
                  <button type="button" onClick={() => download(b)} disabled={!!busy} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 text-[12px] text-slate-200 hover:border-slate-500 disabled:opacity-50">
                    <Download className="w-3.5 h-3.5" /> {busy === `dl${b.id}` ? '…' : '엑셀'}
                  </button>
                  <button type="button" onClick={() => { setRestoreTarget(b); setConfirmText(''); }} disabled={!!busy} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-400/40 text-[12px] text-red-200 hover:bg-red-400/10 disabled:opacity-50">
                    <ArchiveRestore className="w-3.5 h-3.5" /> 복원
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11.5px] text-slate-500 leading-relaxed">보관: 주간 자동 백업 12개(약 3달), 그 밖의 백업 30개. 엑셀은 보기용이에요. 되돌릴 때는 '복원'을 써 주세요.</p>
        </div>
      </div>

      {restoreTarget && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4" role="alertdialog" aria-modal="true">
          <div className="bg-slate-900 border border-red-400/40 rounded-2xl max-w-sm w-full p-5 space-y-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-white">{fmt(restoreTarget.created_at)} 상태로 복원할까요?</h4>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  <b className="text-red-300">모든 장소</b>의 재고 · 위치 · 메모 · 사진이 그때로 돌아가요 ({restoreTarget.row_count}줄 · {restoreTarget.bottle_count.toLocaleString()}병).
                  그 뒤에 등록 · 입출고한 내용은 사라져요. 복원 직전 상태는 자동으로 백업해 두니 다시 되돌릴 수 있어요.
                </p>
              </div>
            </div>
            <label className="block text-xs text-slate-400">계속하려면 <b className="text-slate-200">복원</b>이라고 입력하세요
              <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoFocus className="mt-1 w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-red-400" />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setRestoreTarget(null)} className="flex-1 py-2.5 bg-slate-800 text-slate-200 rounded-xl text-sm">취소</button>
              <button type="button" onClick={restore} disabled={confirmText.trim() !== '복원' || busy === 'restore'} className="flex-1 py-2.5 bg-red-500 hover:bg-red-400 text-white rounded-xl text-sm font-bold disabled:opacity-40">
                {busy === 'restore' ? '복원하는 중…' : '복원하기'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
