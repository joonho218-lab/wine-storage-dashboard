import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Minus, Plus, Check, Search, ChevronLeft, AlertTriangle, RotateCcw } from 'lucide-react';
import { buildSpots, diffList, countKey, spotTitle, spotParts } from '../lib/stocktake';
import { normBox } from '../lib/boxes';

// 재고 실사: 칸(보관위치 · 층 · 박스) 순서대로 세고 → 차이 목록 → 재고에 반영
// 센 값은 이 기기에 저장돼서, 창을 닫았다 열어도 이어서 셀 수 있어요.
const storeKey = (floorId) => `wine.stocktake.${floorId}`;
function loadSaved(floorId) {
  try {
    const v = JSON.parse(localStorage.getItem(storeKey(floorId)) || 'null');
    if (v && typeof v === 'object' && v.counts && v.done) return v;
  } catch { /* 저장된 게 없거나 못 읽으면 새로 시작 */ }
  return { startedAt: new Date().toISOString(), counts: {}, done: {} };
}
function saveState(floorId, state) {
  try { localStorage.setItem(storeKey(floorId), JSON.stringify(state)); } catch { /* 저장 못 해도 지금 화면에서는 계속 셀 수 있어요 */ }
}
function clearSaved(floorId) {
  try { localStorage.removeItem(storeKey(floorId)); } catch { /* 무시 */ }
}

const fs = (px) => `text-[length:calc(${px}px*var(--fs,1))]`;

export default function StockTake({ rows, floorId, floorName, initialFilter = '', onApply, onClose }) {
  const spots = useMemo(() => buildSpots(rows), [rows]);
  const [state, setState] = useState(() => loadSaved(floorId));
  const [filter, setFilter] = useState(initialFilter);
  const [openKey, setOpenKey] = useState(null);
  const [step, setStep] = useState('count'); // count · review · result
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const listRef = useRef(null);

  useEffect(() => { saveState(floorId, state); }, [floorId, state]);

  const { counts, done } = state;
  const diffs = useMemo(() => diffList(spots, counts), [spots, counts]);
  const doneCount = spots.filter((s) => done[s.key]).length;
  const startedLabel = useMemo(() => {
    const d = new Date(state.startedAt);
    return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, [state.startedAt]);

  const shown = useMemo(() => {
    const t = filter.trim();
    if (!t) return spots;
    const box = normBox(t.replace(/^(박스|box|#)\s*/i, ''));
    if (/^\d[\d.]*$/.test(box)) return spots.filter((s) => s.box === box);
    const low = t.toLowerCase();
    return spots.filter((s) => spotTitle(s).toLowerCase().includes(low) ||
      s.items.some((i) => `${i.name} ${i.englishName}`.toLowerCase().includes(low)));
  }, [spots, filter]);

  // 처음 열 때: 아직 안 센 첫 칸을 펼쳐요
  const firstOpen = useRef(false);
  useEffect(() => {
    if (firstOpen.current || !shown.length) return;
    firstOpen.current = true;
    setOpenKey((shown.find((s) => !done[s.key]) || shown[0]).key);
  }, [shown, done]);

  const setCount = (spot, item, value) => {
    const v = Math.max(0, Math.min(9999, Number.isFinite(value) ? Math.round(value) : 0));
    setState((p) => ({ ...p, counts: { ...p.counts, [countKey(spot.key, item.rowId)]: v } }));
  };

  // 칸 확인: 손대지 않은 와인은 기록대로 맞다고 보고, 다음 안 센 칸을 펼쳐요
  const confirmSpot = (spot) => {
    setState((p) => {
      const nextCounts = { ...p.counts };
      spot.items.forEach((i) => {
        const k = countKey(spot.key, i.rowId);
        if (!i.unknown && nextCounts[k] == null) nextCounts[k] = i.expected;
      });
      return { ...p, counts: nextCounts, done: { ...p.done, [spot.key]: true } };
    });
    const idx = shown.findIndex((s) => s.key === spot.key);
    const next = shown.slice(idx + 1).find((s) => !done[s.key]);
    setOpenKey(next ? next.key : null);
    if (next) {
      window.setTimeout(() => {
        listRef.current?.querySelector(`[data-spot="${CSS.escape(next.key)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const reopenSpot = (spot) => setOpenKey(openKey === spot.key ? null : spot.key);

  const restart = () => {
    if (!window.confirm('센 값을 모두 지우고 처음부터 셀까요?')) return;
    const fresh = { startedAt: new Date().toISOString(), counts: {}, done: {} };
    setState(fresh);
    setOpenKey(spots[0]?.key || null);
    setStep('count');
  };

  const apply = async () => {
    setBusy(true);
    const r = await onApply(diffs);
    setBusy(false);
    setResult(r);
    setStep('result');
    // 다 반영됐으면 이 기기에 저장한 센 값을 지워요 (못 한 것이 있으면 남겨 두고 다시 볼 수 있게)
    if (r && !r.skipped.length && !r.failed.length) clearSaved(floorId);
  };

  const spotStatus = (spot) => {
    if (!done[spot.key]) return null;
    const n = spot.items.filter((i) => !i.unknown && counts[countKey(spot.key, i.rowId)] != null && counts[countKey(spot.key, i.rowId)] !== i.expected).length;
    return n;
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-stretch sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="stocktake-title">
      <div className="bg-slate-900 border border-slate-700 w-full sm:max-w-2xl sm:max-h-[94vh] sm:rounded-2xl flex flex-col shadow-2xl">
        {/* 머리 */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 pt-safe-4 sm:pt-4 pb-3 border-b border-slate-800">
          <div className="min-w-0">
            <h3 id="stocktake-title" className={`${fs(17)} font-bold text-white truncate`}>
              {step === 'count' ? '재고 실사' : step === 'review' ? '차이 확인' : '반영 결과'} · {floorName}
            </h3>
            <p className={`${fs(12)} text-slate-400 mt-0.5`}>
              {step === 'count'
                ? `칸 ${doneCount} / ${spots.length} 확인 · 차이 ${diffs.length}건${startedLabel ? ` · ${startedLabel} 시작` : ''}`
                : step === 'review'
                  ? '센 값과 기록이 다른 것만 모았어요. 반영하면 입출고 이력에 \'재고 실사\'로 남아요.'
                  : '반영한 내용은 입출고 이력에서 하나씩 되돌릴 수 있어요.'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" aria-label="닫기 (센 값은 저장돼요)"><X className="w-5 h-5" /></button>
        </div>

        {step === 'count' && (
          <>
            <div className="px-4 sm:px-5 py-2.5 border-b border-slate-800 flex items-center gap-2">
              <label className="flex-1 h-11 rounded-xl bg-slate-950 border border-slate-750 flex items-center gap-2 px-3 focus-within:border-wine">
                <Search className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="박스 번호 · 와인 이름으로 찾기"
                  className={`flex-1 min-w-0 bg-transparent ${fs(14)} text-slate-100 placeholder-slate-500 focus:outline-none`}
                />
              </label>
              <button type="button" onClick={restart} aria-label="처음부터 다시 세기" title="처음부터 다시 세기" className={`h-11 px-3 rounded-xl border border-slate-700 ${fs(12.5)} text-slate-300 hover:bg-slate-800 flex items-center gap-1.5 shrink-0`}>
                <RotateCcw className="w-4 h-4" /> <span className="hidden sm:inline">처음부터</span>
              </button>
            </div>
            <div className="h-1.5 bg-slate-800 shrink-0" aria-hidden="true">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${spots.length ? (doneCount / spots.length) * 100 : 0}%` }} />
            </div>

            <ul ref={listRef} className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-2">
              {!shown.length && <li className={`${fs(13)} text-slate-500 text-center py-10`}>{spots.length ? '찾는 칸이 없어요.' : '이 장소에는 셀 와인이 없어요.'}</li>}
              {shown.map((spot) => {
                const open = openKey === spot.key;
                const st = spotStatus(spot);
                const bottles = spot.items.reduce((s, i) => s + (i.expected || 0), 0);
                const anyUnknown = spot.items.some((i) => i.unknown);
                const edited = spot.items.some((i) => counts[countKey(spot.key, i.rowId)] != null);
                return (
                  <li key={spot.key} data-spot={spot.key} className={`rounded-2xl border ${open ? 'border-wine/70 bg-slate-950' : st === null ? 'border-slate-750 bg-slate-900' : st ? 'border-amber-500/50 bg-amber-500/5' : 'border-emerald-700/50 bg-emerald-500/5'}`}>
                    <button type="button" onClick={() => reopenSpot(spot)} className="w-full flex items-center gap-2 px-3.5 py-3 text-left">
                      <span className={`w-6 h-6 rounded-full grid place-items-center shrink-0 ${st === null ? 'border border-slate-600' : st ? 'bg-amber-500 text-black' : 'bg-emerald-500 text-black'}`}>
                        {st === null ? null : st ? <span className={`${fs(11)} font-bold`}>{st}</span> : <Check className="w-4 h-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block ${fs(11.5)} text-slate-400 truncate`}>{spotParts(spot).top}</span>
                        <span className={`block ${fs(15)} font-semibold text-slate-100 truncate`}>{spotParts(spot).main}</span>
                      </span>
                      <span className={`${fs(12)} text-slate-400 tabular shrink-0 text-right`}>{spot.items.length}종 · {anyUnknown ? '병 수 모름' : `${bottles}병`}</span>
                    </button>
                    {open && (
                      <div className="px-3.5 pb-3.5">
                        <ul className="divide-y divide-slate-800 border-y border-slate-800">
                          {spot.items.map((item) => {
                            const k = countKey(spot.key, item.rowId);
                            const val = counts[k];
                            const shownVal = val ?? item.expected;
                            const diff = val != null && !item.unknown ? val - item.expected : 0;
                            return (
                              <li key={item.rowId} className="py-2.5 flex items-center gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className={`${fs(14)} text-slate-100 truncate`}>{item.name} <span className="text-gold tabular">{item.vintage}</span></div>
                                  <div className={`${fs(11.5)} text-slate-500 truncate`}>
                                    {item.unknown ? '병 수 모름 · 입출고 창의 \'박스 고치기\'로 먼저 맞춰 주세요' : `기록 ${item.expected}병`}
                                    {diff ? <span className={diff > 0 ? 'text-sky-300' : 'text-amber-300'}> · {diff > 0 ? `+${diff}` : diff}병</span> : null}
                                  </div>
                                </div>
                                {!item.unknown && (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button type="button" aria-label={`${item.name} 한 병 빼기`} onClick={() => setCount(spot, item, shownVal - 1)} className="w-11 h-11 rounded-xl border border-slate-700 grid place-items-center text-slate-200 active:bg-slate-800"><Minus className="w-4 h-4" /></button>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={0}
                                      value={shownVal}
                                      onFocus={(e) => e.target.select()}
                                      onChange={(e) => setCount(spot, item, e.target.value === '' ? 0 : Number(e.target.value))}
                                      aria-label={`${item.name} 센 병 수`}
                                      className={`w-14 h-11 rounded-xl bg-slate-900 border text-center tabular ${fs(16)} font-bold focus:outline-none focus:border-wine ${val == null ? 'border-slate-750 text-slate-500' : diff ? 'border-amber-500/70 text-amber-200' : 'border-emerald-600/70 text-emerald-200'}`}
                                    />
                                    <button type="button" aria-label={`${item.name} 한 병 더하기`} onClick={() => setCount(spot, item, shownVal + 1)} className="w-11 h-11 rounded-xl border border-slate-700 grid place-items-center text-slate-200 active:bg-slate-800"><Plus className="w-4 h-4" /></button>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                        <button type="button" onClick={() => confirmSpot(spot)} className={`mt-3 w-full h-12 rounded-xl font-bold ${fs(15)} flex items-center justify-center gap-2 ${edited ? 'bg-wine hover:bg-rose-600 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'}`}>
                          <Check className="w-5 h-5" /> {edited ? '이 칸 확인' : '기록대로 다 맞아요'}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="px-4 sm:px-5 pt-3 pb-safe-3 border-t border-slate-800 flex items-center gap-2">
              <span className={`${fs(12)} text-slate-400`}>센 값은 이 기기에 저장돼요</span>
              <button type="button" onClick={() => setStep('review')} disabled={!doneCount} className={`ml-auto h-12 px-5 rounded-xl ${fs(15)} font-bold bg-wine hover:bg-rose-600 text-white disabled:opacity-40`}>
                차이 보기 ({diffs.length}건)
              </button>
            </div>
          </>
        )}

        {step === 'review' && (
          <>
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3">
              {spots.length - doneCount > 0 && (
                <p className={`mb-3 rounded-xl bg-slate-800/70 px-3 py-2.5 ${fs(12.5)} text-slate-300 flex gap-2`}>
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  아직 확인 안 한 칸 {spots.length - doneCount}개는 그대로 둬요. 나중에 이어서 세고 다시 반영할 수 있어요.
                </p>
              )}
              {!diffs.length ? (
                <p className={`${fs(14)} text-emerald-200 text-center py-10`}>센 칸은 모두 기록과 같아요. 반영할 게 없어요.</p>
              ) : (
                <ul className="divide-y divide-slate-800">
                  {diffs.map((d) => (
                    <li key={countKey(d.spot.key, d.item.rowId)} className="py-2.5 flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <div className={`${fs(14)} text-slate-100 truncate`}>{d.item.name} <span className="text-gold tabular">{d.item.vintage}</span></div>
                        <div className={`${fs(11.5)} text-slate-500 truncate`}>{spotTitle(d.spot)}</div>
                      </div>
                      <span className={`${fs(13)} text-slate-400 tabular shrink-0`}>{d.item.expected} → <b className="text-slate-100">{d.counted}</b></span>
                      <span className={`w-14 text-right ${fs(14)} font-bold tabular shrink-0 ${d.delta > 0 ? 'text-sky-300' : 'text-amber-300'}`}>{d.delta > 0 ? `+${d.delta}` : d.delta}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="px-4 sm:px-5 pt-3 pb-safe-3 border-t border-slate-800 flex items-center gap-2">
              <button type="button" onClick={() => setStep('count')} className={`h-12 px-3 rounded-xl ${fs(14)} text-slate-300 hover:bg-slate-800 flex items-center gap-1`}><ChevronLeft className="w-4 h-4" /> 더 세기</button>
              <button type="button" onClick={apply} disabled={busy || !diffs.length} className={`ml-auto h-12 px-5 rounded-xl ${fs(15)} font-bold bg-wine hover:bg-rose-600 text-white disabled:opacity-40`}>
                {busy ? '반영하는 중…' : `${diffs.length}건 재고에 반영`}
              </button>
            </div>
          </>
        )}

        {step === 'result' && result && (
          <>
            <div className={`flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3 ${fs(13.5)}`}>
              <p className="text-emerald-200 font-semibold">와인 {result.applied}종을 반영했어요.{result.backupId ? ` (반영 전 백업 #${result.backupId})` : ''}</p>
              {!!result.skipped.length && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 px-3 py-2.5">
                  <p className="text-amber-200 font-semibold mb-1">그사이 다른 사람이 바꿔서 건너뛴 와인 {result.skipped.length}종</p>
                  <p className="text-slate-400 mb-1.5">이 칸들은 다시 세고 반영해 주세요.</p>
                  <ul className="text-slate-200 space-y-0.5">{result.skipped.map((s) => <li key={s}>· {s}</li>)}</ul>
                </div>
              )}
              {!!result.failed.length && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/40 px-3 py-2.5">
                  <p className="text-red-200 font-semibold mb-1">저장하지 못한 와인 {result.failed.length}종</p>
                  <ul className="text-slate-200 space-y-0.5">{result.failed.map((s) => <li key={s}>· {s}</li>)}</ul>
                </div>
              )}
            </div>
            <div className="px-4 sm:px-5 pt-3 pb-safe-3 border-t border-slate-800 flex items-center gap-2">
              {(result.skipped.length || result.failed.length)
                ? <button type="button" onClick={() => { setStep('count'); setResult(null); }} className={`h-12 px-4 rounded-xl ${fs(14)} text-slate-300 hover:bg-slate-800`}>이어서 세기</button>
                : null}
              <button type="button" onClick={onClose} className={`ml-auto h-12 px-6 rounded-xl ${fs(15)} font-bold bg-wine hover:bg-rose-600 text-white`}>닫기</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
