import { useMemo } from 'react';
import { buildSamdoScene } from '../lib/samdoMap';
import Map3D from './Map3D';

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

const FOCUS = [
  ['전체', null], ['USA1', ['USA1']], ['USA2', ['USA2']], ['중앙셀러', ['C렉', 'B렉', 'U렉', 'I렉', '앞 바닥', '옆 바닥']],
  ['ITALY', ['ITALY']], ['FRANCE·SPAIN', ['FRANCE·SPAIN']], ['CHAMPAGNE', ['CHAMPAGNE']],
];

export default function Samdo3D({ stock, matchIds, onOpenRow }) {
  const scene = useMemo(() => buildSamdoScene(stock), [stock]);
  const { units, W, D } = useMemo(() => layout(scene), [scene]);
  return <Map3D units={units} W={W} D={D} focus={FOCUS} matchIds={matchIds} onOpenRow={onOpenRow} />;
}
