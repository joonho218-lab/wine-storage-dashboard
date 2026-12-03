import { useMemo } from 'react';
import { WALL_RACKS, CENTER_RACKS, heatColor, rackLabel } from '../lib/wine';
import Map3D from './Map3D';

// 2층 와인창고 3D 맵: 랙마다 기둥 하나, 병이 많을수록 높고 진하게 (랙 맵과 같은 색).
// ※ 배치는 실제 도면이 아니라 추정이에요 (왼쪽 벽 1–9, 안쪽 벽 10–18, 오른쪽 벽 19–27,
//   가운데 중앙 통로 1–6번줄, 입구 쪽 바닥에 박스류). 실제 구조를 알면 아래 배치 부분만 바꾸면 돼요.

const RW = 56;        // 벽 랙 폭 (벽을 따라)
const RD = 28;        // 벽 랙 깊이
const RG = 8;         // 랙 사이 간격
const MAX_H = 120;    // 가장 많은 랙의 기둥 높이
const CEIL_Z = 150;   // 천장 랙 높이
const PAD = 50;

const CEILING = { '1번랙(천장)': [1], '4,7번랙(천장)': [4, 7] }; // 천장 랙 → 아래 벽 랙 번호(시작·끝)
const CENTER_LOOSE = '중앙랙';                                   // 줄이 안 적힌 중앙랙

function build(stock, specialRacks) {
  const byRack = new Map();
  stock.forEach((r) => {
    if (!byRack.has(r.rack)) byRack.set(r.rack, []);
    byRack.get(r.rack).push(r);
  });
  const qtyOf = (rack) => (byRack.get(rack) || []).reduce((s, r) => s + (r.currentQty || 0), 0);
  const all = [...WALL_RACKS, ...CENTER_RACKS, ...specialRacks];
  const counts = all.map(qtyOf).filter((c) => c > 0);
  const min = counts.length ? Math.min(...counts) : 0;
  const max = counts.length ? Math.max(...counts) : 0;
  const hOf = (q) => (q > 0 ? 12 + (q / (max || 1)) * (MAX_H - 12) : 4);

  const spotFor = (rack, w, d, z = 0, extra = {}) => {
    const q = qtyOf(rack);
    return {
      key: rack, label: rackLabel(rack), place: rackLabel(rack),
      x: 0, y: 0, z, w, d, h: hOf(q),
      entries: (byRack.get(rack) || []).map((row) => ({ row, qty: row.currentQty })),
      color: heatColor(q, min, max) || '#334155', top: q > 0 ? `${q}병` : '', rack, ...extra,
    };
  };

  const wallLen = 9 * (RW + RG) - RG;
  const W = PAD * 2 + RD * 2 + wallLen + 120;
  const D = PAD * 2 + RD + wallLen + 120;
  const units = [];
  const add = (u) => units.push({
    levels: [], kind: 'floor', tint: '#94a3b8', h: 0, ...u,
    spots: u.spots.map((sp) => ({ ...sp, unit: u.id, ax: u.ux + sp.x + sp.w / 2, ay: u.uy + sp.y + sp.d / 2 })),
  });
  const wallPos = {}; // 번호 → 자리 (천장 랙 놓을 때 써요)

  // 왼쪽 벽 1–9 (입구 쪽 → 안쪽)
  for (let i = 0; i < 9; i += 1) {
    const n = i + 1; const ux = PAD; const uy = PAD + RD + 60 + (8 - i) * (RW + RG);
    wallPos[n] = { ux, uy, w: RD, d: RW };
    add({ id: `R${n}`, ux, uy, w: RD, d: RW, label: '', spots: [spotFor(`${n}번랙`, RD, RW, 0, { front: String(n) })] });
  }
  // 안쪽 벽 10–18 (왼쪽 → 오른쪽)
  for (let i = 0; i < 9; i += 1) {
    const n = i + 10; const ux = PAD + RD + 60 + i * (RW + RG); const uy = PAD;
    wallPos[n] = { ux, uy, w: RW, d: RD };
    add({ id: `R${n}`, ux, uy, w: RW, d: RD, label: '', spots: [spotFor(`${n}번랙`, RW, RD, 0, { front: String(n) })] });
  }
  // 오른쪽 벽 19–27 (안쪽 → 입구 쪽)
  for (let i = 0; i < 9; i += 1) {
    const n = i + 19; const ux = W - PAD - RD; const uy = PAD + RD + 60 + i * (RW + RG);
    wallPos[n] = { ux, uy, w: RD, d: RW };
    add({ id: `R${n}`, ux, uy, w: RD, d: RW, label: '', spots: [spotFor(`${n}번랙`, RD, RW, 0, { front: String(n) })] });
  }

  // 천장 랙: 아래 벽 랙 위에 떠 있는 상자
  Object.entries(CEILING).forEach(([rack, [a, b = a]]) => {
    if (!byRack.has(rack)) return;
    const ps = [wallPos[a], wallPos[b]];
    const ux = Math.min(...ps.map((p) => p.ux)); const uy = Math.min(...ps.map((p) => p.uy));
    const w = Math.max(...ps.map((p) => p.ux + p.w)) - ux; const d = Math.max(...ps.map((p) => p.uy + p.d)) - uy;
    const sp = spotFor(rack, w, d, CEIL_Z, { front: '천장' });
    add({ id: `CEIL-${rack}`, ux, uy, w, d, label: '', noBase: true, spots: [{ ...sp, h: Math.min(sp.h, 26) }] });
  });

  // 중앙 통로 1–6번줄: 가운데 긴 랙
  const cx0 = PAD + RD + 110; const cw = W - 2 * (PAD + RD + 110); const cy0 = PAD + RD + 120;
  CENTER_RACKS.forEach((rack, i) => {
    add({ id: `C${i + 1}`, ux: cx0, uy: cy0 + i * 62, w: cw, d: 22, label: `${i + 1}줄`, labelSize: 11, tint: '#fbbf24',
      // 긴 랙이라 너무 높으면 뒤가 가려져서 절반 높이로
      spots: [(() => { const sp = spotFor(rack, cw, 22, 0, { front: `${i + 1}줄` }); return { ...sp, h: Math.max(6, sp.h * 0.45) }; })()] });
  });
  const specials = specialRacks.filter((r) => !CEILING[r]);
  if (specials.includes(CENTER_LOOSE)) {
    add({ id: 'CX', ux: cx0 + cw / 2 - 40, uy: cy0 + 6 * 62, w: 80, d: 22, label: '중앙랙 (줄 미지정)', labelSize: 10, tint: '#fbbf24',
      spots: [(() => { const sp = spotFor(CENTER_LOOSE, 80, 22, 0, { front: '중앙' }); return { ...sp, h: Math.max(6, sp.h * 0.45) }; })()] });
  }
  // 박스·기타: 입구 쪽 바닥
  const others = specials.filter((r) => r !== CENTER_LOOSE);
  const bw = 46; const gap = 34;
  const total = others.length * bw + Math.max(0, others.length - 1) * gap;
  others.forEach((rack, i) => {
    add({ id: `S-${rack}`, ux: (W - total) / 2 + i * (bw + gap), uy: D - PAD - 60, w: bw, d: 34, label: rack, labelSize: 10, tint: '#cbd5e1',
      spots: [spotFor(rack, bw, 34, 0, { front: '' })] });
  });
  // 입구 표시
  add({ id: 'DOOR', ux: W / 2 - 40, uy: D - 28, w: 80, d: 10, label: '입구 (추정)', labelSize: 11, tint: '#64748b', noBase: true, spots: [] });

  return { units, W, D, otherIds: others.map((r) => `S-${r}`) };
}

export default function Warehouse3D({ stock, specialRacks, matchIds, onOpenRow, onSelectRack }) {
  const { units, W, D, otherIds } = useMemo(() => build(stock, specialRacks), [stock, specialRacks]);
  const focus = useMemo(() => [
    ['전체', null],
    ['왼쪽 벽 1–9', Array.from({ length: 9 }, (_, i) => `R${i + 1}`)],
    ['안쪽 벽 10–18', Array.from({ length: 9 }, (_, i) => `R${i + 10}`)],
    ['오른쪽 벽 19–27', Array.from({ length: 9 }, (_, i) => `R${i + 19}`)],
    ['중앙 통로', ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'CX']],
    ...(otherIds.length ? [['박스·기타', otherIds]] : []),
  ], [otherIds]);
  return (
    <Map3D
      units={units} W={W} D={D} focus={focus} matchIds={matchIds} onOpenRow={onOpenRow}
      hint="끌어서 돌리기 · 휠(두 손가락)로 확대 · 기둥이 높을수록 병이 많아요 · 배치는 추정이에요"
      pickedExtra={(spot) => spot.rack && (
        <button type="button" onClick={() => onSelectRack(spot.rack)} className="mt-2 text-[length:calc(11.5px*var(--fs,1))] text-gold underline underline-offset-2">
          목록에서 {rackLabel(spot.rack)}만 보기
        </button>
      )}
    />
  );
}
