import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Plus, Minus, RotateCcw } from 'lucide-react';
import { buildCellars, bottleSlots, capColor, drawShelves } from '../lib/cellar7';

// 7층 셀러 3D (CSS 3D, 추가 라이브러리 없음)
//  · 방 전체: 셀러 두 대를 옆으로 끌어서 돌려 볼 수 있어요
//  · 셀러를 누르면 앞으로 다가가 유리문이 열리고, 선반마다 와인 병이 보여요. 병을 누르면 그 와인 창이 열려요.

// 크기(px): 사진 비율을 대략 따라요
const SPEC = {
  under: { w: 150, h: 160, d: 110, x: -150 },   // 조리대 아래 작은 셀러
  tall: { w: 160, h: 400, d: 130, x: 140 },     // 회의실 큰 셀러
};
const TOP_PANEL = { under: 30, tall: 22 };

// 상자 하나. y: 바닥에서 띄운 높이(0이면 바닥에 놓임). faces: 면마다 style (없으면 그리지 않음)
function Box({ x = 0, y = 0, z = 0, w, h, d, faces, children }) {
  const face = (key, fw, fh, transform) => faces[key] && (
    <div key={key} style={{ position: 'absolute', left: -fw / 2, top: -fh / 2, width: fw, height: fh, transform, ...faces[key] }} />
  );
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, transformStyle: 'preserve-3d', transform: `translate3d(${x}px, ${-(y + h / 2)}px, ${z}px)` }}>
      {face('back', w, h, `rotateY(180deg) translateZ(${d / 2}px)`)}
      {face('left', d, h, `rotateY(-90deg) translateZ(${w / 2}px)`)}
      {face('right', d, h, `rotateY(90deg) translateZ(${w / 2}px)`)}
      {face('top', w, d, `rotateX(90deg) translateZ(${h / 2}px)`)}
      {face('bottom', w, d, `rotateX(-90deg) translateZ(${h / 2}px)`)}
      {face('front', w, h, `translateZ(${d / 2}px)`)}
      {children}
    </div>
  );
}

// 셀러 앞면(안쪽): 선반과 병
function Interior({ c, spec, matchIds, onBottle, interactive }) {
  const { w, h } = spec;
  const top = TOP_PANEL[c.kind];
  const rows = c.shelves.length + (c.flow ? 0 : 1); // 맨 아래 줄: 선반 미정 (흘려 채우기면 없음)
  const rowH = (h - top - 8) / rows;
  const innerW = w - 18 - (c.flow ? 0 : 16); // 오른쪽에 'N층' 글씨 자리
  let dia = Math.min(rowH - 6, innerW / c.perShelf - 2);
  if (c.flow) {
    // 선반을 모르는 셀러: 병이 다 들어가게 크기 · 줄 수를 정해요 (최대 3줄)
    const need = Math.ceil(c.loose.total / c.shelves.length) + 1;
    dia = Math.max(...[1, 2, 3].map((st) => Math.min((rowH - 4) / st - 2, innerW / Math.ceil(need / st) - 2)));
    dia = Math.max(6, Math.min(dia, rowH - 6));
  }
  // 선반 하나에 병을 몇 줄로 쌓을 수 있는지 (큰 셀러는 두 줄)
  const perRow = Math.max(1, Math.floor(innerW / (dia + 2)));
  const stack = Math.max(1, Math.floor((rowH - 4) / (dia + 2)));
  const per = perRow * stack - 1;
  const wood = c.kind === 'tall';
  // 흘려 채우기: 선반마다 고르게 나눠요
  const perLine = c.flow ? Math.min(per, Math.ceil(c.loose.total / c.shelves.length)) : per;
  let lines;
  if (c.flow) {
    // 선반을 모르면 병을 위에서부터 차례로 채워요 (그림만)
    const pool = []; c.loose.items.forEach((it) => { for (let k = 0; k < it.qty; k += 1) pool.push(it.row); });
    lines = drawShelves(c).map((sh, i) => {
      const part = pool.slice(i * perLine, (i + 1) * perLine);
      const items = []; part.forEach((row) => { const last = items[items.length - 1]; if (last && last.row === row) last.qty += 1; else items.push({ row, qty: 1 }); });
      return { key: `s${sh.n}`, label: '선반 미정', items };
    });
    const extra = pool.length - lines.length * perLine;
    if (extra > 0) lines[lines.length - 1].extra = extra;
  } else {
    lines = [...drawShelves(c).map((sh) => ({ key: `s${sh.n}`, label: sh.label, items: sh.items })), { key: 'loose', label: `${c.unit} 미정`, items: c.loose.items }];
  }
  return (
    <div style={{ position: 'absolute', inset: 0, padding: '0 9px' }}>
      {/* 위쪽 조절판 */}
      <div style={{ height: top, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: c.kind === 'under' ? 'linear-gradient(#3a3d42,#2a2c30)' : '#0b0c0e', borderBottom: '1px solid #000' }}>
        {c.kind === 'under' && <span style={{ width: 14, height: 14, borderRadius: 99, border: '2px solid #9ca3af', opacity: 0.7 }} />}
        <span style={{ fontFamily: 'monospace', fontSize: 10, color: '#f43f5e', textShadow: '0 0 4px #f43f5e' }}>{c.kind === 'under' ? '15' : '12°'}</span>
      </div>
      {lines.map((line, i) => {
        const { slots, more } = bottleSlots(line.items, per);
        return (
          <div key={line.key} style={{ position: 'relative', height: rowH, borderBottom: i < lines.length - 1 ? `${wood ? 4 : 2}px solid ${wood ? '#c58b52' : '#3f444b'}` : 'none', display: 'flex', flexWrap: 'wrap', alignContent: 'center', alignItems: 'center', gap: 2, paddingLeft: 2, paddingRight: c.flow ? 2 : 18 }}>
            {slots.map((row, k) => {
              const hit = matchIds && matchIds.has(row.id);
              return (
                <button
                  key={`${row.id}-${k}`}
                  type="button"
                  tabIndex={interactive ? 0 : -1}
                  title={`${row.name} ${row.vintage || ''}`}
                  aria-label={`${line.label} · ${row.name} ${row.vintage || ''}`}
                  onClick={(e) => { e.stopPropagation(); if (interactive) onBottle(row); }}
                  style={{
                    width: dia, height: dia, borderRadius: 99, flex: 'none', padding: 0, cursor: interactive ? 'pointer' : 'default',
                    background: `radial-gradient(circle at 50% 50%, ${capColor(row)} 0 42%, #1b1d20 46% 62%, #2f3337 66% 100%)`,
                    boxShadow: hit ? '0 0 0 2px #f43f5e, 0 0 10px #f43f5e' : 'inset 0 -2px 3px rgba(0,0,0,.6)',
                    border: 'none',
                  }}
                />
              );
            })}
            {(more + (line.extra || 0)) > 0 && <span style={{ fontSize: 9, color: '#e2e8f0', marginLeft: 2 }}>+{more + (line.extra || 0)}</span>}
            {!c.flow && line.key !== 'loose' && <span style={{ position: 'absolute', right: 1, top: 1, fontSize: 9, fontWeight: 700, color: '#fbbf24', textShadow: '0 1px 2px #000', whiteSpace: 'nowrap', pointerEvents: 'none' }}>{line.label}</span>}
          </div>
        );
      })}
      {c.total === 0 && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: '42%', textAlign: 'center', fontSize: 10, color: '#94a3b8' }}>아직 와인이 없어요</div>
      )}
    </div>
  );
}

function Cellar({ c, open, doorOpen, dim, matchIds, onOpen, onBottle, dragged }) {
  const spec = SPEC[c.kind];
  const { w, h, d, x } = spec;
  const hits = matchIds ? [...c.shelves.flatMap((s) => s.items), ...c.loose.items].filter((it) => matchIds.has(it.row.id)).length : 0;
  const body = '#15171a';
  return (
    <div
      role="button"
      tabIndex={open ? -1 : 0}
      aria-label={`${c.name} 열어 보기 · ${c.kinds}종 ${c.total}병`}
      onClick={() => { if (!open && !dragged.current) onOpen(c.id); }}
      onKeyDown={(e) => { if (!open && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen(c.id); } }}
      style={{ position: 'absolute', left: 0, top: 0, transformStyle: 'preserve-3d', transform: `translateX(${x}px)`, cursor: open ? 'default' : 'pointer', opacity: dim ? 0.12 : 1, transition: 'opacity .5s' }}
    >
      {/* 작은 셀러: 옆 흰 수납장 + 위 조리대 */}
      {c.kind === 'under' && (
        <>
          <Box x={-w / 2 - 45} w={90} h={h} d={d + 6} faces={{ front: { background: 'linear-gradient(#f4f1ea,#e5e0d6)', border: '1px solid #cfc8b9' }, left: { background: '#d9d3c7' }, right: { background: '#d9d3c7' }, top: { background: '#efe9de' } }} />
          <Box y={h} x={-35} w={w + 110} h={12} d={d + 26} faces={{ front: { background: '#f7f5f0' }, top: { background: 'linear-gradient(135deg,#fbfaf7,#e9e5dd)' }, left: { background: '#ece8e0' }, right: { background: '#ece8e0' }, bottom: { background: '#d6d1c7' } }} />
        </>
      )}
      {/* 셀러 몸통 (앞은 비워 두고 안쪽을 따로 그려요) */}
      <Box w={w} h={h} d={d} faces={{ back: { background: body }, left: { background: '#101114', borderLeft: '1px solid #2a2d31' }, right: { background: '#101114' }, top: { background: '#1d1f23' }, bottom: { background: '#0b0c0d' } }}>
        {/* 안쪽 뒷벽 + 선반 + 병 */}
        <div style={{ position: 'absolute', left: -w / 2, top: -h / 2, width: w, height: h, transform: `translateZ(${d / 2 - 14}px)`, background: 'linear-gradient(#1f2226,#16181b)', boxShadow: 'inset 0 0 18px rgba(0,0,0,.8)' }}>
          <Interior c={c} spec={spec} matchIds={matchIds} onBottle={onBottle} interactive={open && doorOpen} />
        </div>
        {/* 유리문: 왼쪽 경첩으로 열려요 */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute', left: -w / 2, top: -h / 2, width: w, height: h,
            transformOrigin: 'left center',
            transform: `translateZ(${d / 2 + 1}px) rotateY(${doorOpen ? -112 : 0}deg)`,
            transition: 'transform .9s cubic-bezier(.3,.7,.2,1)',
            border: '7px solid #0a0a0b', borderRadius: 3, boxSizing: 'border-box',
            background: 'linear-gradient(112deg, rgba(255,255,255,.16) 0%, rgba(255,255,255,.03) 22%, rgba(18,20,24,.5) 40%, rgba(18,20,24,.42) 75%, rgba(255,255,255,.07) 100%)',
            pointerEvents: 'none',
          }}
        >
          {c.kind === 'tall' && <div style={{ position: 'absolute', right: 5, top: 10, width: 14, height: 22, background: '#8a6a43', borderRadius: 2, opacity: 0.8 }} />}
          {/* 손잡이 */}
          <div style={{ position: 'absolute', right: 4, top: c.kind === 'under' ? '12%' : '38%', width: 3, height: c.kind === 'under' ? 34 : 46, background: 'linear-gradient(#cbd5e1,#64748b)', borderRadius: 2 }} />
        </div>
      </Box>
      {/* 바닥 이름표 */}
      <div style={{ position: 'absolute', left: -w / 2 - 10, top: 0, width: w + 20, transform: `translateZ(${d / 2 + 26}px) rotateX(90deg)`, transformOrigin: 'top', textAlign: 'center', pointerEvents: 'none' }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#fbbf24', whiteSpace: 'nowrap' }}>{c.name}</div>
        <div style={{ fontSize: 11, color: '#cbd5e1', whiteSpace: 'nowrap' }}>{c.kinds}종 · {c.total}병{hits ? ` · 찾은 와인 ${hits}` : ''}</div>
      </div>
    </div>
  );
}

export default function Cellar7Map({ stock, matchIds, onOpenRow }) {
  const cellars = useMemo(() => buildCellars(stock), [stock]);
  const wrapRef = useRef(null);
  const [size, setSize] = useState({ w: 360, h: 420 });
  const [rot, setRot] = useState(-24);
  const [zoom, setZoom] = useState(1);
  const [openId, setOpenId] = useState(null);
  const [doorOpen, setDoorOpen] = useState(false);
  const drag = useRef(null);
  const dragged = useRef(false);
  const timers = useRef([]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)); };
  const openCellar = (id) => {
    setOpenId(id);
    later(() => setDoorOpen(true), 650);
  };
  const closeCellar = () => {
    setDoorOpen(false);
    later(() => setOpenId(null), 600);
  };

  // 끌어서 돌리기 (위아래 스크롤은 그대로)
  const onPointerDown = (e) => {
    if (openId) return;
    drag.current = { x: e.clientX, rot };
    dragged.current = false;
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    if (Math.abs(dx) > 5) dragged.current = true;
    setRot(Math.max(-75, Math.min(75, drag.current.rot + dx * 0.35)));
  };
  const onPointerUp = () => { drag.current = null; setTimeout(() => { dragged.current = false; }, 0); };

  // 휠 확대 · 축소
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (openId) return;
      e.preventDefault();
      setZoom((z) => Math.max(0.6, Math.min(1.8, z * (e.deltaY > 0 ? 0.92 : 1.08))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [openId]);

  const open = cellars.find((c) => c.id === openId);
  // 화면에 맞추기: 방 전체는 두 셀러가 다 들어오게, 열면 그 셀러가 화면 가운데 크게
  const sceneW = 560;
  const fit = Math.min(size.w / sceneW, (size.h * 0.74) / 430);
  let transform;
  if (open) {
    const sp = SPEC[open.kind];
    const s = Math.min((size.h - 40) / sp.h, (size.w - 40) / (sp.w + (open.kind === 'under' ? 40 : 0)), 2.4);
    const ty = (sp.h * s) / 2 - size.h * 0.30;
    transform = `translateY(${ty}px) scale(${s}) rotateX(-3deg) rotateY(0deg) translateX(${-sp.x}px) translateZ(${-SPEC[open.kind].d / 2}px)`;
  } else {
    transform = `translateY(${size.h * 0.02}px) scale(${fit * zoom}) rotateX(-16deg) rotateY(${rot}deg)`;
  }

  const listCellar = open || null;

  return (
    <section className="mb-4 rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden" aria-label="7층 셀러 3D">
      <div className="flex items-center gap-2 px-4 pt-3">
        <h2 className="text-[length:calc(15px*var(--fs,1))] font-bold text-white whitespace-nowrap shrink-0">7층 셀러 3D</h2>
        <span className="text-[length:calc(12px*var(--fs,1))] text-slate-400 truncate">{open ? `${open.name} · ${open.sub}` : '셀러를 누르면 문이 열려요 · 옆으로 끌어서 돌려 보기'}</span>
        <div className="ml-auto flex items-center gap-1 shrink-0">
          {open ? (
            <button type="button" onClick={closeCellar} className="h-9 px-3 rounded-lg border border-slate-600 text-[length:calc(13px*var(--fs,1))] text-slate-100 hover:bg-slate-800 flex items-center gap-1"><X className="w-4 h-4" /> 문 닫기</button>
          ) : (
            <>
              <button type="button" aria-label="축소" onClick={() => setZoom((z) => Math.max(0.6, z * 0.85))} className="w-9 h-9 rounded-lg border border-slate-700 grid place-items-center text-slate-300 hover:bg-slate-800"><Minus className="w-4 h-4" /></button>
              <button type="button" aria-label="확대" onClick={() => setZoom((z) => Math.min(1.8, z * 1.15))} className="w-9 h-9 rounded-lg border border-slate-700 grid place-items-center text-slate-300 hover:bg-slate-800"><Plus className="w-4 h-4" /></button>
              <button type="button" aria-label="처음 보기로" onClick={() => { setRot(-24); setZoom(1); }} className="w-9 h-9 rounded-lg border border-slate-700 grid place-items-center text-slate-300 hover:bg-slate-800"><RotateCcw className="w-4 h-4" /></button>
            </>
          )}
        </div>
      </div>

      <div
        ref={wrapRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerUp}
        className="relative h-[380px] sm:h-[460px] select-none overflow-hidden"
        style={{ perspective: 1100, touchAction: 'pan-y', background: 'radial-gradient(ellipse at 50% 30%, #1e293b 0%, #0b1120 70%)' }}
      >
        <div style={{ position: 'absolute', left: '50%', top: '80%', transformStyle: 'preserve-3d', transform, transition: 'transform .85s cubic-bezier(.3,.7,.2,1)' }}>
          {/* 바닥 */}
          <div style={{ position: 'absolute', left: -300, top: -150, width: 600, height: 300, transform: 'rotateX(90deg)', background: 'repeating-linear-gradient(90deg,#7c4a2a 0 38px,#6e4124 38px 40px)', opacity: open ? 0.25 : 0.55, transition: 'opacity .6s', boxShadow: '0 0 60px rgba(0,0,0,.6) inset' }} />
          {cellars.map((c) => (
            <Cellar
              key={c.id}
              c={c}
              open={openId === c.id}
              doorOpen={openId === c.id && doorOpen}
              dim={openId && openId !== c.id}
              matchIds={matchIds}
              onOpen={openCellar}
              onBottle={(row) => onOpenRow(row)}
              dragged={dragged}
            />
          ))}
        </div>
      </div>

      {/* 글로 보기: 셀러를 열면 선반별 와인 목록 */}
      <div className="px-4 py-3 border-t border-slate-800">
        {!listCellar ? (
          <div className="grid grid-cols-2 gap-2">
            {cellars.map((c) => (
              <button key={c.id} type="button" onClick={() => openCellar(c.id)} className="rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2.5 text-left hover:border-amber-400/60">
                <div className="text-[length:calc(14px*var(--fs,1))] font-semibold text-white truncate">{c.name}</div>
                <div className="text-[length:calc(12px*var(--fs,1))] text-slate-400 truncate">{c.kinds}종 · {c.total}병 · 열어 보기 ›</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-1.5 text-[length:calc(13px*var(--fs,1))]">
            {[...listCellar.shelves.map((s) => ({ key: s.n, ...s })), { key: 'loose', ...listCellar.loose, label: listCellar.flow ? '선반 미정' : `${listCellar.unit} 미정` }]
              .filter((l) => l.total > 0)
              .map((l) => (
                <div key={l.key} className="flex gap-2 min-w-0">
                  <span className="w-16 shrink-0 text-slate-400 tabular whitespace-nowrap">{l.label}</span>
                  <span className="flex-1 min-w-0 flex flex-wrap gap-x-3 gap-y-1">
                    {l.items.map((it, i) => (
                      <button key={`${it.row.id}-${i}`} type="button" onClick={() => onOpenRow(it.row)} className="text-slate-100 hover:underline text-left">
                        {it.row.name} <span className="text-gold tabular">{it.row.vintage}</span> <span className="text-slate-400 tabular">{it.qty}병</span>
                      </button>
                    ))}
                  </span>
                </div>
              ))}
            {listCellar.total === 0 && <p className="text-slate-400">아직 이 셀러에 등록된 와인이 없어요. 와인을 등록할 때 보관위치를 <b className="text-slate-200">{listCellar.rack}</b>로 골라 주세요.</p>}
            {listCellar.loose.total > 0 && (
              <p className="text-[length:calc(11.5px*var(--fs,1))] text-slate-500 pt-1">{listCellar.id === 'meeting'
                ? "층을 정하려면 보관위치를 '7층 와인셀러(회의실,3층)'처럼 골라 주세요 (맨 아래가 1층)."
                : '이 셀러는 선반을 따로 적지 않아서 그림에는 병을 차례로 채워 보여 줘요.'}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
