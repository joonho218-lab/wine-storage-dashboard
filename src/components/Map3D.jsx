import { useEffect, useMemo, useRef, useState } from 'react';
import { photoStatus } from '../lib/samdoMap';

// 3D 맵 공통 화면 (CSS 3D, 추가 라이브러리 없음): 삼도빌딩 · 2층 창고가 같이 써요.
// 끌어서 돌리기, 구역 확대, 상자를 누르면 그 안의 와인 목록, 검색에 걸린 상자 빨갛게.

export const sumQty = (entries) => {
  const seen = new Set();
  let t = 0; let unknown = false;
  entries.forEach(({ row, qty }) => {
    if (qty != null) t += qty;
    else if (!seen.has(row.id)) { seen.add(row.id); unknown = true; }
  });
  return { total: t, unknown };
};


export function Cube({ spot, tint, state, onPick }) {
  const { x, y, z, w, d, h } = spot;
  const base = state === 'selected' ? '#fbbf24' : state === 'match' ? '#f43f5e' : (spot.color || tint);
  const dim = state === 'dim';
  const face = (extra) => ({ position: 'absolute', background: base, ...extra });
  return (
    <div
      onClick={(e) => { e.stopPropagation(); onPick(spot); }}
      title={`${spot.place}\n${spot.entries.map((e) => `${e.row.name} ${e.row.vintage} ${e.qty != null ? `${e.qty}병` : ''}`).join('\n')}`}
      style={{ position: 'absolute', left: x, top: y, width: w, height: d, transform: `translateZ(${z}px)`, transformStyle: 'preserve-3d', cursor: 'pointer', opacity: dim ? 0.18 : 1 }}
    >
      {/* 윗면 */}
      <div style={face({ inset: 0, transform: `translateZ(${h}px)`, filter: 'brightness(1.15)', border: '1px solid rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, color: '#0f172a', overflow: 'hidden', whiteSpace: 'nowrap' })}>
        {spot.top || null}
      </div>
      {/* 앞면 (박스 번호) */}
      <div style={face({ left: 0, top: d - h, width: w, height: h, transformOrigin: 'bottom', transform: 'rotateX(-90deg)', filter: 'brightness(.8)', border: '1px solid rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8, lineHeight: 1, color: '#0f172a', fontWeight: 700, overflow: 'hidden', whiteSpace: 'nowrap' })}>
        {spot.front != null ? spot.front : spot.label.replace(/^박스\s*/, '').replace('(번호 없음)', '').slice(0, 6)}
      </div>
      {/* 옆면 */}
      <div style={face({ left: w - h, top: 0, width: h, height: d, transformOrigin: 'right', transform: 'rotateY(90deg)', filter: 'brightness(.6)' })} />
      <div style={face({ left: 0, top: 0, width: h, height: d, transformOrigin: 'left', transform: 'rotateY(-90deg)', filter: 'brightness(.6)' })} />
    </div>
  );
}

export function Unit({ u, stateOf, onPick }) {
  const isFloor = u.kind === 'floor';
  return (
    <div style={{ position: 'absolute', left: u.ux, top: u.uy, width: u.w, height: u.d, transformStyle: 'preserve-3d', transform: u.rot ? `rotateZ(${u.rot}deg)` : undefined }}>
      {/* 바닥 자리 */}
      {!u.noBase && <div style={{ position: 'absolute', inset: 0, background: isFloor ? 'rgba(148,163,184,.10)' : 'rgba(15,23,42,.9)', border: `1px ${isFloor ? 'dashed' : 'solid'} rgba(148,163,184,.45)`, borderRadius: 2 }} />}
      {/* 선반 판 · 기둥 */}
      {u.levels.map((l) => (
        <div key={l.level} style={{ position: 'absolute', inset: 0, transform: `translateZ(${l.z + 2}px)`, background: 'rgba(100,116,139,.22)', border: '1px solid rgba(148,163,184,.55)' }}>
          <span style={{ position: 'absolute', left: -26, top: 0, fontSize: 9, color: '#94a3b8', whiteSpace: 'nowrap' }}>{u.kind === 'shelf' ? `${l.level}층` : `${l.level}열`}</span>
        </div>
      ))}
      {!isFloor && u.h > 0 && [0, u.w - 3].map((px) => (
        <div key={px} style={{ position: 'absolute', left: px, top: u.d - u.h, width: 3, height: u.h, transformOrigin: 'bottom', transform: 'rotateX(-90deg)', background: 'rgba(148,163,184,.6)' }} />
      ))}
      {u.spots.map((s) => <Cube key={s.key + s.place} spot={s} tint={u.tint} state={stateOf(s)} onPick={onPick} />)}
      {/* 이름 (바닥에 써 둔 글씨) */}
      {u.label && <div style={{ position: 'absolute', left: 0, top: u.d + 4, width: Math.max(u.w, 60), fontSize: u.labelSize || 13, fontWeight: 700, color: u.tint, whiteSpace: 'nowrap' }}>{u.label}</div>}
    </div>
  );
}

// units: 배치된 유닛(ux·uy·w·d·h·spots…), W·D: 바닥 크기, focus: [[이름, 유닛 id 목록 | null]]
// pickedExtra(spot): 고른 칸 아래에 덧붙일 버튼 등
export default function Map3D({ units, W, D, focus, matchIds, onOpenRow, hint = '끌어서 돌리기 · 휠(두 손가락)로 확대 · 상자를 누르면 와인 보기 · 배치는 추정이에요', pickedExtra }) {
  const [picked, setPicked] = useState(null);
  const wrapRef = useRef(null);
  const worldRef = useRef(null);
  const view = useRef({ rot: -18, tilt: 60, zoom: 1, fit: 1, fx: null, fy: null });
  const [focusId, setFocusId] = useState('전체');
  const drag = useRef(null);

  const apply = () => {
    const v = view.current;
    if (worldRef.current) {
      // 확대할 곳(fx·fy)을 화면 가운데로 옮겨요
      const tx = v.fx == null ? 0 : W / 2 - v.fx;
      const ty = v.fy == null ? 0 : D / 2 - v.fy;
      worldRef.current.style.transform = `translate(-50%, -50%) scale(${v.fit * v.zoom}) rotateX(${v.tilt}deg) rotateZ(${v.rot}deg) translate3d(${tx}px, ${ty}px, 0)`;
    }
  };

  // 화면 폭에 맞춰 크기 조절
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const fit = () => { view.current.fit = Math.min(1.2, (el.clientWidth * 0.74) / W); apply(); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [W]);

  // 확대 범위
  const ZOOM_MIN = 0.5;
  const ZOOM_MAX = 8;
  const clampZoom = (z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

  // 마우스 휠로 확대·축소 (지도 위에서만, 페이지는 안 움직이게)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const v = view.current;
      v.zoom = clampZoom(v.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
      apply();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [W, D]); // eslint-disable-line react-hooks/exhaustive-deps

  // 손가락 두 개로 벌리면 확대 (휴대폰)
  const touches = useRef(new Map());
  const pinch = useRef(null);
  const pinchDist = () => {
    const [a, b] = [...touches.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  };

  const onDown = (e) => {
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 2) {
      pinch.current = { dist: pinchDist(), zoom: view.current.zoom };
      if (drag.current) drag.current.moved = true; // 확대하는 동안 상자가 눌리지 않게
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, moved: false, type: e.pointerType };
  };
  const onMove = (e) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && touches.current.size >= 2) {
      view.current.zoom = clampZoom(pinch.current.zoom * (pinchDist() / pinch.current.dist));
      apply();
      return;
    }
    const g = drag.current;
    if (!g) return;
    const dx = e.clientX - g.x; const dy = e.clientY - g.y;
    if (!g.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
    g.moved = true;
    const v = view.current;
    v.rot = Math.max(-80, Math.min(80, v.rot + dx * 0.35));
    if (g.type === 'mouse') v.tilt = Math.max(30, Math.min(78, v.tilt - dy * 0.3));
    g.x = e.clientX; g.y = e.clientY;
    apply();
  };
  const onUp = (e) => {
    if (e && e.pointerId != null) touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    setTimeout(() => { if (touches.current.size === 0) drag.current = null; }, 0);
  };
  const pick = (spot) => { if (drag.current?.moved) return; setPicked(spot); };
  const nudge = (k, d) => { const v = view.current; v[k] += d; v.tilt = Math.max(30, Math.min(78, v.tilt)); v.rot = Math.max(-80, Math.min(80, v.rot)); v.zoom = clampZoom(v.zoom); apply(); };
  const reset = () => { Object.assign(view.current, { rot: -18, tilt: 60, zoom: 1, fx: null, fy: null }); setFocusId('전체'); apply(); };
  // 구역(또는 칸이 있는 구역)으로 확대
  const focusUnit = (ids, point) => {
    const list = units.filter((u) => ids.includes(u.id));
    if (!list.length) return;
    const minX = Math.min(...list.map((u) => u.ux)); const maxX = Math.max(...list.map((u) => u.ux + u.w));
    const minY = Math.min(...list.map((u) => u.uy)); const maxY = Math.max(...list.map((u) => u.uy + u.d));
    const v = view.current;
    const cw = wrapRef.current ? wrapRef.current.clientWidth : 800;
    v.fx = point ? point.x : (minX + maxX) / 2;
    v.fy = point ? point.y : (minY + maxY) / 2;
    // 너무 좁은 곳(랙 하나)은 지나치게 확대되지 않게 최소 폭을 둬요
    v.zoom = Math.max(1, Math.min(6, (cw * 0.98) / (Math.max(maxX - minX, (maxY - minY) * 0.8, 280) + 30) / v.fit));
    v.rot = -12; v.tilt = 55;
    apply();
  };
  const FOCUS = focus;
  const chooseFocus = (name, ids) => { setFocusId(name); if (!ids) reset(); else focusUnit(ids); };
  const showSpot = (sp) => { setPicked(sp); setFocusId(''); focusUnit([sp.unit], { x: sp.ax, y: sp.ay }); };

  // 검색으로 찾은 칸
  const found = useMemo(() => {
    if (!matchIds) return [];
    const out = [];
    units.forEach((u) => u.spots.forEach((s) => { if (s.entries.some((e) => matchIds.has(e.row.id))) out.push(s); }));
    return out;
  }, [units, matchIds]);
  // 검색에 걸린 칸이 하나면 바로 그 칸으로 가요
  useEffect(() => { if (found.length === 1) showSpot(found[0]); }, [found]); // eslint-disable-line react-hooks/exhaustive-deps

  const stateOf = (s) => {
    if (picked && picked.place === s.place) return 'selected';
    if (matchIds) return s.entries.some((e) => matchIds.has(e.row.id)) ? 'match' : 'dim';
    return 'normal';
  };

  const pickedSum = picked ? sumQty(picked.entries) : null;
  const btn = 'w-8 h-8 touch:w-11 touch:h-11 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 text-[length:calc(13px*var(--fs,1))] hover:border-slate-500';

  return (
    <div className="min-w-0">
      <div className="flex gap-1 mb-2 overflow-x-auto pb-0.5" role="group" aria-label="구역으로 확대">
        {FOCUS.map(([name, ids]) => (
          <button key={name} type="button" onClick={() => chooseFocus(name, ids)} aria-pressed={focusId === name}
            className={`shrink-0 px-2.5 py-1 touch:py-2 rounded-lg border text-[length:calc(11.5px*var(--fs,1))] ${focusId === name ? 'border-wine bg-wine/20 text-white' : 'border-slate-750 text-slate-300 hover:border-slate-500'}`}>
            {name}
          </button>
        ))}
      </div>
      <div
        ref={wrapRef}
        className="relative h-[380px] lg:h-[540px] rounded-xl border border-slate-750 bg-[radial-gradient(ellipse_at_center,_#1e293b_0%,_#020617_75%)] overflow-hidden select-none"
        style={{ perspective: '1800px', touchAction: 'pan-y' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={onUp}
        onClick={() => { if (!drag.current?.moved) setPicked(null); }}
      >
        <div
          ref={worldRef}
          style={{ position: 'absolute', left: '50%', top: '54%', width: W, height: D, transformStyle: 'preserve-3d', transform: 'translate(-50%, -50%) scale(.5) rotateX(60deg) rotateZ(-18deg)' }}
        >
          <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(0deg, rgba(148,163,184,.06) 0 1px, transparent 1px 40px), repeating-linear-gradient(90deg, rgba(148,163,184,.06) 0 1px, transparent 1px 40px), #0b1220', border: '1px solid rgba(148,163,184,.25)' }} />
          {units.map((u) => <Unit key={u.id} u={u} stateOf={stateOf} onPick={pick} />)}
        </div>

        <div className="absolute right-2 top-2 flex flex-col gap-1" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          <button type="button" className={btn} onClick={() => nudge('zoom', 0.2)} aria-label="확대">＋</button>
          <button type="button" className={btn} onClick={() => nudge('zoom', -0.2)} aria-label="축소">－</button>
          <button type="button" className={btn} onClick={() => nudge('rot', -20)} aria-label="왼쪽으로 돌리기">⟲</button>
          <button type="button" className={btn} onClick={() => nudge('rot', 20)} aria-label="오른쪽으로 돌리기">⟳</button>
          <button type="button" className={btn} onClick={() => nudge('tilt', 8)} aria-label="눕히기">⤓</button>
          <button type="button" className={btn} onClick={() => nudge('tilt', -8)} aria-label="세우기">⤒</button>
          <button type="button" className={`${btn} text-[length:calc(10.5px*var(--fs,1))]`} onClick={reset}>처음</button>
        </div>
        <p className="absolute left-2.5 bottom-2 text-[length:calc(10.5px*var(--fs,1))] text-slate-500 pointer-events-none">{hint}</p>
      </div>

      {/* 검색으로 찾은 위치 */}
      {matchIds && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[length:calc(11.5px*var(--fs,1))]">
          <span className="text-slate-400">찾은 위치 {found.length}곳</span>
          {found.slice(0, 12).map((s) => (
            <button key={s.place} type="button" onClick={() => showSpot(s)} className={`px-2 py-0.5 rounded-md border ${picked?.place === s.place ? 'border-amber-300 text-amber-200' : 'border-rose-400/50 text-rose-200'}`}>{s.place}</button>
          ))}
          {found.length > 12 && <span className="text-slate-500">외 {found.length - 12}곳</span>}
        </div>
      )}

      {/* 고른 칸의 와인 */}
      {picked && (
        <div className="mt-2 rounded-xl border border-amber-300/40 bg-amber-300/5 p-2.5">
          <div className="flex items-baseline gap-2 mb-1.5">
            <span className="text-[length:calc(13px*var(--fs,1))] font-semibold text-amber-200">{picked.place}</span>
            <span className="text-[length:calc(11px*var(--fs,1))] text-slate-400 tabular">{picked.entries.length}종 · {pickedSum.total}병{pickedSum.unknown ? ' + 나눠 담긴 와인' : ''}</span>
            <button type="button" onClick={() => setPicked(null)} className="ml-auto text-[length:calc(11px*var(--fs,1))] text-slate-400 hover:text-white">닫기</button>
          </div>
          <div className="flex flex-wrap gap-1">
            {picked.entries.map(({ row, qty }) => (
              <button key={row.id} type="button" onClick={() => onOpenRow(row)} className="text-left rounded-lg border border-slate-750 bg-slate-950/70 hover:border-rose-400/60 px-2 py-1">
                <span className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${photoStatus(row) === 'registered' ? 'bg-emerald-400' : photoStatus(row) === 'taken' ? 'bg-amber-300' : 'bg-slate-600'}`} />
                  <span className="text-[length:calc(11.5px*var(--fs,1))] text-slate-100">{row.name}</span>
                  <span className="text-[length:calc(10.5px*var(--fs,1))] text-gold tabular">{row.vintage}</span>
                  <span className="text-[length:calc(10.5px*var(--fs,1))] text-slate-300 tabular">{qty != null ? `${qty}병` : `총 ${row.currentQty}병 중 일부`}</span>
                </span>
              </button>
            ))}
          </div>
          {pickedExtra && pickedExtra(picked)}
        </div>
      )}
    </div>
  );
}
