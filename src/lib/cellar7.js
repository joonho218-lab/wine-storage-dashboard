// 7층 와인셀러 두 대: 보관위치(rack) 값으로 셀러와 선반을 나눠요.
//  · 탕비실 셀러: 조리대 아래 작은 셀러 — 보관위치 '7층 와인셀러(탕비실)' (예전 '7층' · '7층 와인셀러'도 여기)
//  · 회의실 셀러: 회의실 안 큰 셀러 — 보관위치 '7층 와인셀러(회의실,3층)'처럼 층까지 적어요
// 회의실 셀러의 'N층'은 건물 층처럼 맨 아래가 1층이에요 (MEETING_BOTTOM_UP).
// 보관위치의 층이 기준이고, 없을 때만 박스 칸의 층 칸(예: '3단')을 봐요. 선반을 모르는 병은 '층 미정' 줄에 모여요.
import { boxesWithQty } from './boxes.js';
import { wineType } from './wineType.js';

export const FLOOR7_PANTRY_RACK = '7층 와인셀러(탕비실)';
export const MEETING_SHELVES = 8;
export const meetingRack = (n) => `7층 와인셀러(회의실,${n}층)`;
export const FLOOR7_RACKS = [FLOOR7_PANTRY_RACK, ...Array.from({ length: MEETING_SHELVES }, (_, i) => meetingRack(i + 1))];
// true: 1층이 맨 아래 (건물 층처럼). 맨 위가 1층이면 false로 바꾸면 돼요.
export const MEETING_BOTTOM_UP = true;

export const CELLARS = [
  { id: 'main', rack: FLOOR7_PANTRY_RACK, name: '탕비실 셀러', sub: '조리대 아래 작은 셀러', kind: 'under', shelves: 4, perShelf: 7, unit: '단', bottomUp: false },
  { id: 'meeting', rack: meetingRack(1), name: '회의실 셀러', sub: '회의실 안 큰 셀러 · 층별', kind: 'tall', shelves: MEETING_SHELVES, perShelf: 8, unit: '층', bottomUp: MEETING_BOTTOM_UP },
];

// '…회의실…' → meeting, 그 밖의 '7층…'(탕비실, 예전 '7층' 포함) → main
export function cellarIdOf(rack) {
  return String(rack || '').includes('회의실') ? 'meeting' : 'main';
}

// '7층 와인셀러(회의실,3층)' → 3, 없으면 null
export function shelfFromRack(rack) {
  const m = String(rack || '').match(/회의실\s*[,·]\s*(\d+)\s*(층|단|칸)/);
  return m ? Number(m[1]) : null;
}

// 그림 그릴 순서 (위 → 아래)
export function drawShelves(c) {
  return c.bottomUp ? [...c.shelves].reverse() : c.shelves;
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
    shelves: Array.from({ length: c.shelves }, (_, i) => ({ n: i + 1, label: `${i + 1}${c.unit}`, items: [], total: 0 })),
    loose: { items: [], total: 0 },
  }));
  const byId = Object.fromEntries(out.map((c) => [c.id, c]));
  (rows || []).forEach((row) => {
    const cur = row.currentQty ?? 0;
    if (cur <= 0) return;
    const cellar = byId[cellarIdOf(row.rack)];
    cellar.total += cur;
    cellar.kinds += 1;
    let placed = 0;
    const addTo = (n, qty) => {
      const shelf = cellar.shelves[n - 1];
      shelf.items.push({ row, qty });
      shelf.total += qty;
      placed += qty;
    };
    // 보관위치에 층이 적혀 있으면 그게 기준이에요 (회의실 셀러: '7층 와인셀러(회의실,3층)')
    const rackShelf = shelfFromRack(row.rack);
    if (rackShelf && rackShelf <= cellar.shelves.length) {
      addTo(rackShelf, cur);
    } else {
      // 보관위치에 층이 없으면 박스 칸의 층 칸(예: '3단')으로
      boxesWithQty(row).forEach((e) => {
        const n = shelfOf(e.place);
        const qty = e.qty ?? 0;
        if (!n || n > cellar.shelves.length || qty <= 0 || placed + qty > cur) return;
        addTo(n, qty);
      });
    }
    if (cur > placed) {
      cellar.loose.items.push({ row, qty: cur - placed });
      cellar.loose.total += cur - placed;
    }
  });
  // 선반 정보가 하나도 없는 셀러는 병을 선반에 차례로 채워 '그림만' 보여 줘요 (목록은 '선반 미정')
  out.forEach((c) => { c.flow = c.loose.total > 0 && c.shelves.every((s) => s.total === 0); });
  return out;
}

// 선반에 그릴 병: 와인마다 병 수만큼, 칸이 모자라면 앞에서부터 자르고 남은 수를 알려 줘요
export function bottleSlots(items, max) {
  const slots = [];
  items.forEach(({ row, qty }) => { for (let i = 0; i < qty; i += 1) slots.push(row); });
  return { slots: slots.slice(0, max), more: Math.max(0, slots.length - max) };
}
