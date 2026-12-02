import { useEffect, useMemo, useRef, useState } from 'react';
import { buildSamdoScene, photoStatus } from '../lib/samdoMap';

// 삼도빌딩 3D 맵 (CSS 3D, 추가 라이브러리 없음)
// - 선반(USA1·USA2·ITALY·FRANCE·SPAIN·CHAMPAGNE): 층마다 박스를 작은 상자로 그려요. 1층이 맨 위.
// - 중앙셀러: C·B·U·I 렉을 세로 장으로, 열마다 칸 하나. 앞 바닥 · 옆 바닥은 바닥에 상자로.
// - 끌어서 돌리고, 상자를 누르면 그 안의 와인이 아래에 나와요.
// ※ 구역 배치는 실제 도면이 아니라 추정이에요. 실제 배치를 알면 ROWS만 바꾸면 돼요.

const ROWS = [
  ['USA1', 'USA2', 'CHAMPAGNE'],              // 안쪽 벽
  ['C렉', 'B렉', 'U렉', 'I렉', '앞 바닥', '옆 바닥'], // 가운데 (중앙셀러)
  ['ITALY', 'FRANCE·SPAIN'],                  // 앞쪽
];

const C = 22;          // 상자 한 변
const G = 5;           // 상자 사이 간격
const LV = 42;         // 선반 한 층 높이
const COL_H = 20;      // 중앙셀러 한 열 높이
const RACK_W = 70;
const UNIT_GAP = 46;
const ROW_GAP = 140;
const PAD = 40;

const SECTION_TINT = {
  USA1: '#38bdf8', USA2: '#818cf8', ITALY: '#34d399', 'FRANCE·SPAIN': '#f472b6', CHAMPAGNE: '#facc15', 중앙셀러: '#fb923c',
};

const sumQty = (entries) => {
  const seen = new Set();
  let t = 0; let unknown = false;
  entries.forEach(({ row, qty }) => {
    if (qty != null) t += qty;
    else if (!seen.has(row.id)) { seen.add(row.id); unknown = true; }
  });
  return { total: t, unknown };
};

// 장면 → 배치된 유닛 목록 (각 유닛 안 칸의 x·y·z는 유닛 기준)
function layout(scene) {
  const units = new Map();
  scene.shelves.forEach(({ section, levels }) => {
    const maxLevel = Math.max(4, ...levels.map((l) => l.level));
    const perLevel = Math.max(4, ...levels.map((l) => l.spots.length));
    const w = perLevel * (C + G) + G;
    const d = C + G * 2;
    const spots = [];
    levels.forEach(({ level, spots: list }) => {
      const z = (maxLevel - level) * LV + 3;
      list.forEach((s, i) => spots.push({ ...s, x: G + i * (C + G), y: G, z, w: C, d: C, h: C * 0.8, place: `${section} ${level}층 ${s.label}` }));
    });
    units.set(section, {
      id: section, kind: 'shelf', label: section, tint: SECTION_TINT[section], w, d, h: maxLevel * LV,
      levels: Array.from({ length: maxLevel }, (_, i) => ({ level: i + 1, z: (maxLevel - i - 1) * LV })), spots,
    });
  });
  scene.racks.forEach(({ rack, cols }) => {
    const maxCol = Math.max(4, ...cols.map((c) => c.col));
    const spots = cols.map(({ col, spot }) => ({
      ...spot, x: 6, y: 5, z: (maxCol - col) * COL_H + 3, w: RACK_W - 12, d: 20, h: COL_H - 7, place: `중앙셀러 ${rack}렉 ${col}열`, label: `${col}열`,
    }));
    units.set(`${rack}렉`, {
      id: `${rack}렉`, kind: 'cabinet', label: `${rack}렉`, tint: SECTION_TINT.중앙셀러, w: RACK_W, d: 30, h: maxCol * COL_H,
      levels: Array.from({ length: maxCol }, (_, i) => ({ level: i + 1, z: (maxCol - i - 1) * COL_H })), spots,
    });
  });
  [['앞 바닥', scene.front], ['옆 바닥', scene.side]].forEach(([name, list]) => {
    const cols = Math.max(2, Math.ceil(Math.sqrt(list.length)));
    const rowsN = Math.max(1, Math.ceil(list.length / cols));
    const spots = list.map((s, i) => ({
      ...s, x: G + (i % cols) * (C + G), y: G + Math.floor(i / cols) * (C + G), z: 0, w: C, d: C, h: C * 0.8,
      place: `중앙셀러 ${name} ${s.label}`,
    }));
    units.set(name, {
      id: name, kind: 'floor', label: name, tint: SECTION_TINT.중앙셀러, w: cols * (C + G) + G, d: rowsN * (C + G) + G, h: 0, levels: [], spots,
    });
  });

  // 줄마다 가운데 정렬로 놓아요
  const rowsPlaced = ROWS.map((ids) => ids.map((id) => units.get(id)).filter(Boolean));
  const rowW = rowsPlaced.map((r) => r.reduce((s, u) => s + u.w, 0) + Math.max(0, r.length - 1) * UNIT_GAP);
  const W = Math.max(...rowW) + PAD * 2;
  let y = PAD;
  const placed = [];
  rowsPlaced.forEach((r, i) => {
    let x = (W - rowW[i]) / 2;
    const rowD = Math.max(...r.map((u) => u.d), 0);
    r.forEach((u) => {
      const ux = x; const uy = y + (rowD - u.d);
      // 칸마다 전체 바닥 기준 위치(ax·ay)도 적어 둬요 (그 칸으로 확대할 때 써요)
      placed.push({ ...u, ux, uy, spots: u.spots.map((sp) => ({ ...sp, unit: u.id, ax: ux + sp.x + sp.w / 2, ay: uy + sp.y + sp.d / 2 })) });
      x += u.w + UNIT_GAP;
    });
    y += rowD + ROW_GAP;
  });
  return { units: placed, W, D: y - ROW_GAP + PAD + 30 };
}

function Cube({ spot, tint, state, onPick }) {
  const { x, y, z, w, d, h } = spot;
  const base = state === 'selected' ? '#fbbf24' : state === 'match' ? '#f43f5e' : tint;
  const dim = state === 'dim';
  const face = (extra) => ({ position: 'absolute', background: base, ...extra });
  return (
    <div
      onClick={(e) => { e.stopPropagation(); onPick(spot); }}
      title={`${spot.place}\n${spot.entries.map((e) => `${e.row.name} ${e.row.vintage} ${e.qty != null ? `${e.qty}병` : ''}`).join('\n')}`}
      style={{ position: 'absolute', left: x, top: y, width: w, height: d, transform: `translateZ(${z}px)`, transformStyle: 'preserve-3d', cursor: 'pointer', opacity: dim ? 0.18 : 1 }}
    >
      {/* 윗면 */}
      <div style={face({ inset: 0, transform: `translateZ(${h}px)`, filter: 'brightness(1.15)', border: '1px solid rgba(0,0,0,.35)' })} />
      {/* 앞면 (박스 번호) */}
      <div style={face({ left: 0, top: d - h, width: w, height: h, transformOrigin: 'bottom', transform: 'rotateX(-90deg)', filter: 'brightness(.8)', border: '1px solid rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8, lineHeight: 1, color: '#0f172a', fontWeight: 700, overflow: 'hidden', whiteSpace: 'nowrap' })}>
        {spot.label.replace(/^박스\s*/, '').replace('(번호 없음)', '').slice(0, 6)}
      </div>
      {/* 옆면 */}
      <div style={face({ left: w - h, top: 0, width: h, height: d, transformOrigin: 'right', transform: 'rotateY(90deg)', filter: 'brightness(.6)' })} />
      <div style={face({ left: 0, top: 0, width: h, height: d, transformOrigin: 'left', transform: 'rotateY(-90deg)', filter: 'brightness(.6)' })} />
    </div>
  );
}

function Unit({ u, stateOf, onPick }) {
  const isFloor = u.kind === 'floor';
  return (
    <div style={{ position: 'absolute', left: u.ux, top: u.uy, width: u.w, height: u.d, transformStyle: 'preserve-3d' }}>
      {/* 바닥 자리 */}
      <div style={{ position: 'absolute', inset: 0, background: isFloor ? 'rgba(148,163,184,.10)' : 'rgba(15,23,42,.9)', border: `1px ${isFloor ? 'dashed' : 'solid'} rgba(148,163,184,.45)`, borderRadius: 2 }} />
      {/* 선반 판 · 기둥 */}
      {u.levels.map((l) => (
        <div key={l.level} style={{ position: 'absolute', inset: 0, transform: `translateZ(${l.z + 2}px)`, background: 'rgba(100,116,139,.22)', border: '1px solid rgba(148,163,184,.55)' }}>
          <span style={{ position: 'absolute', left: -26, top: 0, fontSize: 9, color: '#94a3b8', whiteSpace: 'nowrap' }}>{u.kind === 'shelf' ? `${l.level}층` : `${l.level}열`}</span>
        </div>
      ))}
      {!isFloor && [0, u.w - 3].map((px) => (
        <div key={px} style={{ position: 'absolute', left: px, top: u.d - u.h, width: 3, height: u.h, transformOrigin: 'bottom', transform: 'rotateX(-90deg)', background: 'rgba(148,163,184,.6)' }} />
      ))}
      {u.spots.map((s) => <Cube key={s.key + s.place} spot={s} tint={u.tint} state={stateOf(s)} onPick={onPick} />)}
      {/* 이름 (바닥에 써 둔 글씨) */}
      <div style={{ position: 'absolute', left: 0, top: u.d + 4, width: Math.max(u.w, 60), fontSize: 13, fontWeight: 700, color: u.tint, whiteSpace: 'nowrap' }}>{u.label}</div>
    </div>
  );
}

export default function Samdo3D({ stock, matchIds, onOpenRow }) {
  const scene = useMemo(() => buildSamdoScene(stock), [stock]);
  const { units, W, D } = useMemo(() => layout(scene), [scene]);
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

  const onDown = (e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false, type: e.pointerType }; };
  const onMove = (e) => {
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
  const onUp = () => { setTimeout(() => { drag.current = null; }, 0); };
  const pick = (spot) => { if (drag.current?.moved) return; setPicked(spot); };
  const nudge = (k, d) => { const v = view.current; v[k] += d; v.tilt = Math.max(30, Math.min(78, v.tilt)); v.rot = Math.max(-80, Math.min(80, v.rot)); v.zoom = Math.max(0.6, Math.min(2.5, v.zoom)); apply(); };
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
    v.zoom = Math.max(1, Math.min(6, (cw * 0.98) / (maxX - minX + 30) / v.fit));
    v.rot = -12; v.tilt = 55;
    apply();
  };
  const FOCUS = [
    ['전체', null], ['USA1', ['USA1']], ['USA2', ['USA2']], ['중앙셀러', ['C렉', 'B렉', 'U렉', 'I렉', '앞 바닥', '옆 바닥']],
    ['ITALY', ['ITALY']], ['FRANCE·SPAIN', ['FRANCE·SPAIN']], ['CHAMPAGNE', ['CHAMPAGNE']],
  ];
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
  const btn = 'w-8 h-8 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 text-[13px] hover:border-slate-500';

  return (
    <div className="min-w-0">
      <div className="flex gap-1 mb-2 overflow-x-auto pb-0.5" role="group" aria-label="구역으로 확대">
        {FOCUS.map(([name, ids]) => (
          <button key={name} type="button" onClick={() => chooseFocus(name, ids)} aria-pressed={focusId === name}
            className={`shrink-0 px-2.5 py-1 rounded-lg border text-[11.5px] ${focusId === name ? 'border-wine bg-wine/20 text-white' : 'border-slate-750 text-slate-300 hover:border-slate-500'}`}>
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
          <button type="button" className={`${btn} text-[10.5px]`} onClick={reset}>처음</button>
        </div>
        <p className="absolute left-2.5 bottom-2 text-[10.5px] text-slate-500 pointer-events-none">끌어서 돌리기 · 상자를 누르면 와인 보기 · 배치는 추정이에요</p>
      </div>

      {/* 검색으로 찾은 위치 */}
      {matchIds && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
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
            <span className="text-[13px] font-semibold text-amber-200">{picked.place}</span>
            <span className="text-[11px] text-slate-400 tabular">{picked.entries.length}종 · {pickedSum.total}병{pickedSum.unknown ? ' + 나눠 담긴 와인' : ''}</span>
            <button type="button" onClick={() => setPicked(null)} className="ml-auto text-[11px] text-slate-400 hover:text-white">닫기</button>
          </div>
          <div className="flex flex-wrap gap-1">
            {picked.entries.map(({ row, qty }) => (
              <button key={row.id} type="button" onClick={() => onOpenRow(row)} className="text-left rounded-lg border border-slate-750 bg-slate-950/70 hover:border-rose-400/60 px-2 py-1">
                <span className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${photoStatus(row) === 'registered' ? 'bg-emerald-400' : photoStatus(row) === 'taken' ? 'bg-amber-300' : 'bg-slate-600'}`} />
                  <span className="text-[11.5px] text-slate-100">{row.name}</span>
                  <span className="text-[10.5px] text-gold tabular">{row.vintage}</span>
                  <span className="text-[10.5px] text-slate-300 tabular">{qty != null ? `${qty}병` : `총 ${row.currentQty}병 중 일부`}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
