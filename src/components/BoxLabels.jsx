import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, Search } from 'lucide-react';
import { buildSpots } from '../lib/stocktake';
import { normBox } from '../lib/boxes';
import { rackLabel, floorOf } from '../lib/wine';

// 박스 QR 라벨: 휴대폰 카메라로 찍으면 사이트가 열리고 그 박스 와인만 보여요 (로그인 필요).
// A4 21칸 라벨지(63.5 × 38.1mm)에 맞춰 인쇄해요. 일반 A4에 인쇄해서 잘라 붙여도 돼요.
export function boxLink(box, floorId) {
  return `${window.location.origin}/?box=${encodeURIComponent(box)}&f=${encodeURIComponent(floorId)}`;
}

function LabelCard({ spot, svg, withNames }) {
  const names = spot.items.map((i) => `${i.name} ${i.vintage || ''}`.trim());
  const uniq = Array.from(new Set(names));
  return (
    <div className="qr-label">
      <div className="qr-label-code" dangerouslySetInnerHTML={{ __html: svg || '' }} />
      <div className="qr-label-text">
        <div className="qr-label-kicker">박스</div>
        <div className="qr-label-num">{spot.box}</div>
        <div className="qr-label-place">{[rackLabel(spot.rack), spot.place].filter(Boolean).join(' · ')}</div>
        {withNames && (
          <div className="qr-label-names">
            {uniq.slice(0, 3).map((n) => <div key={n}>{n}</div>)}
            {uniq.length > 3 && <div>외 {uniq.length - 3}종</div>}
          </div>
        )}
      </div>
    </div>
  );
}

export default function BoxLabels({ rows, floorName, onClose }) {
  const spots = useMemo(() => buildSpots(rows).filter((s) => s.box), [rows]);
  const [picked, setPicked] = useState(() => new Set(spots.map((s) => s.key)));
  const [filter, setFilter] = useState('');
  const [withNames, setWithNames] = useState(true);
  const [svgs, setSvgs] = useState(() => new Map());
  const [qrError, setQrError] = useState('');

  // QR 그림 만들기 (라이브러리는 이 창을 열 때만 불러와요)
  useEffect(() => {
    let alive = true;
    import('qrcode').then(async (mod) => {
      const QR = mod.default || mod;
      const next = new Map();
      for (const s of spots) {
        next.set(s.key, await QR.toString(boxLink(s.box, floorOf(s.rack)), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }));
      }
      if (alive) setSvgs(next);
    }).catch(() => { if (alive) setQrError('QR 그림을 만들지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.'); });
    return () => { alive = false; };
  }, [spots]);

  const shown = useMemo(() => {
    const t = filter.trim();
    if (!t) return spots;
    const box = normBox(t.replace(/^(박스|box|#)\s*/i, ''));
    const low = t.toLowerCase();
    return spots.filter((s) => s.box === box || String(s.box).startsWith(box) ||
      `${rackLabel(s.rack)} ${s.place || ''}`.toLowerCase().includes(low) ||
      s.items.some((i) => String(i.name).toLowerCase().includes(low)));
  }, [spots, filter]);

  const chosen = spots.filter((s) => picked.has(s.key));
  const allShownPicked = shown.length > 0 && shown.every((s) => picked.has(s.key));
  const toggle = (key) => setPicked((p) => { const n = new Set(p); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const toggleShown = () => setPicked((p) => {
    const n = new Set(p);
    shown.forEach((s) => (allShownPicked ? n.delete(s.key) : n.add(s.key)));
    return n;
  });

  const print = () => {
    const done = () => { document.body.classList.remove('print-labels'); window.removeEventListener('afterprint', done); };
    document.body.classList.add('print-labels');
    window.addEventListener('afterprint', done);
    window.setTimeout(() => window.print(), 50);
  };

  const ready = svgs.size >= spots.length;

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="boxlabels-title">
      <div className="bg-slate-900 border border-slate-700 w-full sm:max-w-4xl max-h-[94vh] rounded-t-3xl sm:rounded-2xl flex flex-col shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-slate-800">
          <div className="min-w-0">
            <h3 id="boxlabels-title" className="text-[length:calc(17px*var(--fs,1))] font-bold text-white">박스 QR 라벨 · {floorName}</h3>
            <p className="text-[length:calc(12px*var(--fs,1))] text-slate-400 mt-0.5">휴대폰 카메라로 찍으면 그 박스의 와인이 바로 보여요. A4 21칸 라벨지(63.5×38.1mm)에 맞췄어요.</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" aria-label="닫기"><X className="w-5 h-5" /></button>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-800 flex flex-wrap items-center gap-2">
          <label className="flex-1 min-w-[180px] h-11 rounded-xl bg-slate-950 border border-slate-750 flex items-center gap-2 px-3 focus-within:border-wine">
            <Search className="w-4 h-4 text-slate-500 shrink-0" />
            <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="박스 번호 · 위치 · 와인 이름" className="flex-1 min-w-0 bg-transparent text-[length:calc(14px*var(--fs,1))] text-slate-100 placeholder-slate-500 focus:outline-none" />
          </label>
          <button type="button" onClick={toggleShown} className="h-11 px-3 rounded-xl border border-slate-700 text-[length:calc(13px*var(--fs,1))] text-slate-200 hover:bg-slate-800">
            {allShownPicked ? '보이는 것 모두 빼기' : '보이는 것 모두 고르기'}
          </button>
          <label className="h-11 px-3 rounded-xl border border-slate-700 flex items-center gap-2 text-[length:calc(13px*var(--fs,1))] text-slate-200 cursor-pointer">
            <input type="checkbox" checked={withNames} onChange={(e) => setWithNames(e.target.checked)} className="w-4 h-4 accent-rose-500" /> 와인 이름 넣기
          </label>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          {qrError && <p className="mb-2 text-[13px] text-red-300">{qrError}</p>}
          {!spots.length && <p className="text-center text-slate-500 py-10 text-[length:calc(13px*var(--fs,1))]">이 장소에는 박스 번호가 있는 와인이 없어요.</p>}
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {shown.map((s) => (
              <li key={s.key}>
                <label className={`block rounded-xl p-2 cursor-pointer border ${picked.has(s.key) ? 'border-wine bg-wine/10' : 'border-slate-750 opacity-60'}`}>
                  <span className="flex items-center gap-2 mb-1.5 text-[length:calc(12.5px*var(--fs,1))] text-slate-300">
                    <input type="checkbox" checked={picked.has(s.key)} onChange={() => toggle(s.key)} className="w-4 h-4 accent-rose-500" />
                    인쇄
                  </span>
                  <div className="qr-label-screen"><LabelCard spot={s} svg={svgs.get(s.key)} withNames={withNames} /></div>
                </label>
              </li>
            ))}
          </ul>
        </div>

        <div className="px-5 pt-3 pb-safe-3 border-t border-slate-800 flex flex-wrap items-center gap-2">
          <span className="text-[length:calc(12px*var(--fs,1))] text-slate-400">인쇄 창에서 배율 100% · 머리글/바닥글 끄기로 맞춰 주세요</span>
          <button type="button" onClick={print} disabled={!chosen.length || !ready} className="ml-auto h-12 px-5 rounded-xl text-[length:calc(15px*var(--fs,1))] font-bold bg-wine hover:bg-rose-600 text-white disabled:opacity-40 flex items-center gap-2">
            <Printer className="w-5 h-5" /> {ready ? `${chosen.length}장 인쇄하기` : 'QR 만드는 중…'}
          </button>
        </div>
      </div>

      {/* 인쇄할 때만 보이는 라벨 종이 */}
      {createPortal(
        <div className="label-print-root" aria-hidden="true">
          <div className="qr-sheet">
            {chosen.map((s) => <LabelCard key={s.key} spot={s} svg={svgs.get(s.key)} withNames={withNames} />)}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
