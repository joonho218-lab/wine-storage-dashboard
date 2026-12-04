// 7층 와인셀러 두 대: 보관위치(rack) 값으로 셀러를, 박스 칸의 '층' 칸(예: '3단')으로 선반을 나눠요.
//  · 7층 와인셀러: 주방 조리대 아래 작은 셀러 (유리문, 위쪽 온도 조절판)
//  · 7층 회의실 셀러: 회의실 안 큰 셀러 (나무 손잡이 선반 여러 단)
// 선반 번호는 위에서부터 1단이에요. 선반을 안 적은 병은 '단 미정'으로 모아 보여 줘요.
import { boxesWithQty } from './boxes.js';
import { wineType } from './wineType.js';
import { FLOOR7_RACK, FLOOR7_MEETING_RACK } from './wine.js';

export const FLOOR7_MAIN_RACK = FLOOR7_RACK;

export const CELLARS = [
  { id: 'main', rack: FLOOR7_MAIN_RACK, name: '7층 셀러', sub: '조리대 아래 작은 셀러', kind: 'under', shelves: 4, perShelf: 7 },
  { id: 'meeting', rack: FLOOR7_MEETING_RACK, name: '회의실 셀러', sub: '회의실 안 큰 셀러', kind: 'tall', shelves: 8, perShelf: 8 },
];

// '7층 회의실 셀러' → meeting, 그 밖의 '7층…'(예전 '7층' 포함) → main
export function cellarIdOf(rack) {
  return String(rack || '').includes('회의실') ? 'meeting' : 'main';
}

// '3단' · '3 단' · '3층' → 3 (선반 번호), 없으면 null
export function shelfOf(place) {
  const m = String(place || '').match(/(\d+)\s*(단|층|칸)/);
  return m ? Number(m[1]) : null;
}

// 병 색: 와인 종류에 맞춰 병 끝(캡슐) 색을 정해요
const CAP = { 레드: '#9f1239', 화이트: '#d4b25c', 스파클링: '#e8d9a8', 로제: '#f9a8b4', '디저트·주정강화': '#b45309' };
export function capColor(row) {
  return CAP[wineType(row)] || '#64748b';
}

// 와인 줄 → 셀러별 선반 묶음
// 결과: [{ ...셀러, total, kinds, shelves: [{ n, items: [{ row, qty }], total }], loose: { items, total } }]
export function buildCellars(rows) {
  const out = CELLARS.map((c) => ({
    ...c,
    total: 0,
    kinds: 0,
    shelves: Array.from({ length: c.shelves }, (_, i) => ({ n: i + 1, items: [], total: 0 })),
    loose: { items: [], total: 0 },
  }));
  const byId = Object.fromEntries(out.map((c) => [c.id, c]));
  (rows || []).forEach((row) => {
    const cur = row.currentQty ?? 0;
    if (cur <= 0) return;
    const cellar = byId[cellarIdOf(row.rack)];
    cellar.total += cur;
    cellar.kinds += 1;
    const entries = boxesWithQty(row);
    let placed = 0;
    entries.forEach((e) => {
      const n = shelfOf(e.place);
      const qty = e.qty ?? 0;
      if (!n || n > cellar.shelves.length || qty <= 0) return;
      const shelf = cellar.shelves[n - 1];
      shelf.items.push({ row, qty });
      shelf.total += qty;
      placed += qty;
    });
    if (cur > placed) {
      cellar.loose.items.push({ row, qty: cur - placed });
      cellar.loose.total += cur - placed;
    }
  });
  return out;
}

// 선반에 그릴 병: 와인마다 병 수만큼, 칸이 모자라면 앞에서부터 자르고 남은 수를 알려 줘요
export function bottleSlots(items, max) {
  const slots = [];
  items.forEach(({ row, qty }) => { for (let i = 0; i < qty; i += 1) slots.push(row); });
  return { slots: slots.slice(0, max), more: Math.max(0, slots.length - max) };
}
