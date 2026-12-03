import { useMemo, useRef, useState } from 'react';
import { X, Download, Upload, AlertTriangle } from 'lucide-react';
import { downloadTemplate, parseTemplate, boxText } from '../lib/importTemplate';
import { floorOf, sameSite } from '../lib/wine';

// 엑셀 양식으로 등록: ① 양식 내려받기 ② 적어서 올리기 ③ 미리 보기 확인 후 등록
// 같은 위치에 같은 와인(이름·빈티지)이 있으면 새로 만들지 않고 수량을 더해요(입고로 기록).
export default function TemplateImport({ floor, placeLabel, racks, defaultRack, stock, XLSX, onClose, onSubmit }) {
  const fileRef = useRef(null);
  const [parsed, setParsed] = useState(null); // { rows, errors, fileName }
  const [existMode, setExistMode] = useState('add'); // add | skip
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const download = async () => {
    setMsg('');
    // 드롭다운에는 이 탭 위치만 (다른 장소 위치는 올릴 수 없어서)
    const r = await downloadTemplate({ placeLabel, racks: racks.filter((x) => sameSite(floorOf(x), floor)), defaultRack, XLSX });
    setMsg(r.styled ? '양식을 내려받았어요. 적은 뒤 아래 \'작성한 양식 올리기\'로 올려 주세요.' : '양식을 내려받았어요 (드롭다운 없는 기본 양식이에요).');
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const res = parseTemplate(await file.arrayBuffer(), XLSX, { defaultRack });
      setParsed({ ...res, fileName: file.name });
    } catch (err) {
      setError(`엑셀을 읽지 못했어요: ${err.message || err}`);
    }
  };

  // 줄마다 새로 등록 / 수량 더하기 / 오류로 나눠요
  const items = useMemo(() => {
    if (!parsed) return [];
    return parsed.rows.map((row) => {
      if (!sameSite(floorOf(row.rack), floor)) return { row, status: 'error', why: `'${row.rack}'은 이 탭(${placeLabel}) 위치가 아니에요. 그 장소 탭에서 올려 주세요.` };
      const same = stock.find((w) => w.name === row.name && String(w.vintage) === row.vintage && w.rack === row.rack);
      if (same) return { row, status: 'exists', target: same };
      const elsewhere = stock.find((w) => w.name === row.name && String(w.vintage) === row.vintage);
      return { row, status: 'new', hint: elsewhere ? `같은 와인이 ${elsewhere.rack}에도 ${elsewhere.currentQty}병 있어요` : '' };
    });
  }, [parsed, stock, floor, placeLabel]);

  const newItems = items.filter((x) => x.status === 'new');
  const existItems = items.filter((x) => x.status === 'exists');
  const badItems = items.filter((x) => x.status === 'error');
  const doAdd = existMode === 'add' ? existItems : [];
  const bottles = [...newItems, ...doAdd].reduce((s, x) => s + x.row.qty, 0);
  const canSubmit = (newItems.length + doAdd.length) > 0 && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit({
        newRows: newItems.map((x) => ({ ...x.row, note: [boxText(x.row.boxes), x.row.note].filter(Boolean).join(' · ') })),
        addRows: doAdd.map((x) => ({ row: x.row, target: x.target })),
      });
    } catch (err) {
      setError(err.message || '등록하지 못했어요. 다시 시도해 주세요.');
      setBusy(false);
    }
  };

  const chip = (s) => (s === 'new'
    ? <span className="shrink-0 px-1.5 py-0.5 rounded-md text-[length:calc(10.5px*var(--fs,1))] bg-emerald-400/15 text-emerald-200">새로 등록</span>
    : s === 'exists'
      ? <span className={`shrink-0 px-1.5 py-0.5 rounded-md text-[length:calc(10.5px*var(--fs,1))] ${existMode === 'add' ? 'bg-sky-400/15 text-sky-200' : 'bg-slate-700 text-slate-400'}`}>{existMode === 'add' ? '수량 더하기' : '건너뛰기'}</span>
      : <span className="shrink-0 px-1.5 py-0.5 rounded-md text-[length:calc(10.5px*var(--fs,1))] bg-red-400/15 text-red-200">못 올려요</span>);

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-slate-900 border border-slate-700 w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl flex flex-col shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-white">엑셀 양식으로 등록 · {placeLabel}</h3>
            <p className="text-xs text-slate-400 mt-0.5">양식을 내려받아 적고, 다시 올리면 미리 보기로 확인한 뒤 등록돼요.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" aria-label="닫기"><X className="w-5 h-5" /></button>
        </div>

        <div className="px-5 py-4 overflow-y-auto space-y-3">
          <div className="grid sm:grid-cols-2 gap-2">
            <button type="button" onClick={download} className="flex items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-850 hover:border-slate-500 px-3.5 py-3 text-left">
              <Download className="w-5 h-5 text-gold shrink-0" />
              <span><b className="block text-[length:calc(13.5px*var(--fs,1))] text-slate-100">① 양식 내려받기</b><span className="text-[length:calc(11.5px*var(--fs,1))] text-slate-400">와인명 · 빈티지 · 수량 · 위치 · 박스 번호…</span></span>
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-2.5 rounded-xl border border-wine/60 bg-wine/10 hover:bg-wine/20 px-3.5 py-3 text-left">
              <Upload className="w-5 h-5 text-rose-200 shrink-0" />
              <span><b className="block text-[length:calc(13.5px*var(--fs,1))] text-slate-100">② 작성한 양식 올리기</b><span className="text-[length:calc(11.5px*var(--fs,1))] text-slate-400">{parsed ? parsed.fileName : '.xlsx 파일'}</span></span>
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onFile} />
          </div>
          {msg && <p className="text-[length:calc(12px*var(--fs,1))] text-emerald-200">{msg}</p>}

          {parsed && (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[length:calc(12.5px*var(--fs,1))] text-slate-300">
                <span>새로 등록 <b className="text-emerald-200 tabular">{newItems.length}종</b></span>
                <span>이미 있는 와인 <b className="text-sky-200 tabular">{existItems.length}종</b></span>
                {(badItems.length + parsed.errors.length) > 0 && <span>못 올리는 줄 <b className="text-red-200 tabular">{badItems.length + parsed.errors.length}</b></span>}
              </div>

              {existItems.length > 0 && (
                <div className="rounded-xl border border-slate-750 p-2.5 text-[length:calc(12px*var(--fs,1))] text-slate-300">
                  <div className="mb-1.5">같은 위치에 이미 있는 와인은</div>
                  <div className="flex gap-1.5">
                    {[['add', '수량 더하기 (입고로 기록)'], ['skip', '건너뛰기']].map(([v, label]) => (
                      <button key={v} type="button" onClick={() => setExistMode(v)} aria-pressed={existMode === v}
                        className={`px-2.5 py-1.5 rounded-lg border text-[length:calc(12px*var(--fs,1))] ${existMode === v ? 'border-gold bg-gold/10 text-slate-100' : 'border-slate-700 text-slate-400'}`}>{label}</button>
                    ))}
                  </div>
                </div>
              )}

              {(parsed.errors.length > 0 || badItems.length > 0) && (
                <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[length:calc(12px*var(--fs,1))] text-amber-100 space-y-0.5">
                  <div className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="w-3.5 h-3.5" /> 아래 줄은 빼고 올려요</div>
                  {parsed.errors.map((t) => <div key={t}>· {t}</div>)}
                  {badItems.map((x) => <div key={x.row.lines.join()}>· {x.row.lines[0]}번째 줄 {x.row.name}: {x.why}</div>)}
                </div>
              )}

              <ul className="divide-y divide-slate-800 rounded-xl border border-slate-750 max-h-[40vh] overflow-y-auto">
                {items.map((x) => (
                  <li key={`${x.row.name}-${x.row.vintage}-${x.row.rack}`} className="px-3 py-2 text-[length:calc(12.5px*var(--fs,1))]">
                    <div className="flex items-center gap-2 min-w-0">
                      {chip(x.status)}
                      <span className="text-slate-100 truncate">{x.row.name}</span>
                      <span className="text-gold tabular shrink-0">{x.row.vintage}</span>
                      <span className="ml-auto shrink-0 tabular text-slate-200">
                        {x.status === 'exists' && existMode === 'add' ? `${x.target.currentQty} → ${x.target.currentQty + x.row.qty}병` : `${x.row.qty}병`}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[length:calc(11px*var(--fs,1))] text-slate-500 truncate">
                      {x.row.rack}{x.row.boxes.length ? ` · ${boxText(x.row.boxes)}` : ''}{x.row.english ? ` · ${x.row.english}` : ''}{x.row.lines.length > 1 ? ` · ${x.row.lines.length}줄 합침` : ''}
                      {x.hint && <span className="text-amber-200/80"> · {x.hint}</span>}
                    </div>
                  </li>
                ))}
                {items.length === 0 && <li className="px-3 py-4 text-center text-[length:calc(12.5px*var(--fs,1))] text-slate-500">읽은 와인이 없어요</li>}
              </ul>
            </>
          )}
          {error && <p className="text-[length:calc(12.5px*var(--fs,1))] text-red-300">{error}</p>}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 flex items-center gap-2">
          <span className="text-[length:calc(12px*var(--fs,1))] text-slate-400 tabular">{parsed ? `${newItems.length + doAdd.length}종 · ${bottles}병` : ''}</span>
          <button type="button" onClick={onClose} className="ml-auto px-4 py-2.5 rounded-xl text-sm text-slate-300 hover:bg-slate-800">취소</button>
          <button type="button" onClick={submit} disabled={!canSubmit}
            className="px-5 py-2.5 rounded-xl text-sm font-bold bg-wine hover:bg-rose-600 text-white disabled:opacity-40">
            {busy ? '등록하는 중…' : '등록하기'}
          </button>
        </div>
      </div>
    </div>
  );
}
