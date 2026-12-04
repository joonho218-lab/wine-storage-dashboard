// 재고 실사: 지금 탭의 와인을 '칸'(보관위치 · 층 · 박스) 순서로 나눠 세고, 차이만 골라 반영해요.
// 순수 함수만 — 화면(StockTake.jsx)과 반영(App.jsx)이 같이 써요.
import { boxesWithQty, spotKey, normBox, boxLabel } from './boxes.js';
import { rackOrder, rackLabel } from './wine.js';
import { samdoSection } from './samdoMap.js';

// 삼도빌딩은 랙 맵과 같은 순서로
const SD_ORDER = ['USA1', 'USA2', '중앙셀러', 'ITALY', 'FRANCE·SPAIN', 'CHAMPAGNE'];
const secOrder = (rack) => { const i = SD_ORDER.indexOf(samdoSection(rack)); return i === -1 ? 99 : i; };

const txt = (v) => (v == null ? '' : String(v).trim());
const qtyOf = (row) => row.currentQty ?? row.current_qty ?? 0;
// 박스 번호 순서: 숫자면 숫자 크기대로, 아니면 글자 순
const numOrNull = (s) => (/^\d+$/.test(s) ? Number(s) : null);
function cmpText(a, b) {
  const na = numOrNull(a); const nb = numOrNull(b);
  if (na !== null && nb !== null) return na - nb;
  if (na !== null) return -1;
  if (nb !== null) return 1;
  return a.localeCompare(b, 'ko');
}
// 층 순서: "3층" → 3, 숫자가 없으면 뒤로
const placeNum = (p) => { const m = txt(p).match(/(\d+)\s*층/); return m ? Number(m[1]) : 999; };

// 칸 이름: "삼도빌딩 USA1 · 3층 · 박스 180" / "12번랙"
//  · 박스 칸이 있는 와인의 남는 병만 모인 칸: "삼도빌딩 USA1 · 박스 밖 (위치 미정)"
// 두 줄로 보여 줄 때: { top: 보관위치, main: 층·박스 }
export function spotParts(spot) {
  const where = boxLabel(spot);
  if (where !== '위치 미정') return { top: rackLabel(spot.rack), main: where };
  const leftover = spot.items?.length && spot.items.every((i) => i.leftover);
  return { top: rackLabel(spot.rack), main: leftover ? '박스 밖 (위치 미정)' : '이 보관위치 전체' };
}
export function spotTitle(spot) {
  const where = boxLabel(spot);
  if (where !== '위치 미정') return `${rackLabel(spot.rack)} · ${where}`;
  return spot.items?.length && spot.items.every((i) => i.leftover) ? `${rackLabel(spot.rack)} · 박스 밖 (위치 미정)` : rackLabel(spot.rack);
}

// 와인 줄 → 칸 목록. 각 칸: { key, rack, place, box, items: [{ rowId, name, vintage, englishName, expected, unknown, loose }] }
//  · 박스 칸이 있으면 박스마다, 없으면 보관위치 하나로
//  · 박스 합계보다 재고가 많으면 남는 병은 '위치 미정' 칸으로 (loose: 박스는 안 바꾸고 재고만)
export function buildSpots(rows) {
  const map = new Map();
  const add = (rack, place, box, item) => {
    const key = `${txt(rack)}#${spotKey({ place, box })}`;
    if (!map.has(key)) map.set(key, { key, rack: txt(rack), place: txt(place) || null, box: normBox(box) || null, items: [] });
    map.get(key).items.push(item);
  };
  (rows || []).forEach((row) => {
    const cur = qtyOf(row);
    const entries = boxesWithQty(row);
    const base = { rowId: row.id, name: row.name, vintage: row.vintage, englishName: row.englishName || '' };
    if (!entries.length) {
      if (cur > 0) add(row.rack, null, null, { ...base, expected: cur, unknown: false, loose: true });
      return;
    }
    let known = 0;
    entries.forEach((e) => {
      if (e.qty == null) { add(row.rack, e.place, e.box, { ...base, expected: null, unknown: true, loose: false }); return; }
      known += e.qty;
      add(row.rack, e.place, e.box, { ...base, expected: e.qty, unknown: false, loose: false });
    });
    const hasUnknown = entries.some((e) => e.qty == null);
    if (!hasUnknown && cur > known) add(row.rack, null, null, { ...base, expected: cur - known, unknown: false, loose: true, leftover: true });
  });
  const list = Array.from(map.values());
  list.forEach((s) => s.items.sort((a, b) => txt(a.name).localeCompare(txt(b.name), 'ko') || cmpText(txt(a.vintage), txt(b.vintage))));
  list.sort((a, b) =>
    rackOrder(a.rack) - rackOrder(b.rack) || secOrder(a.rack) - secOrder(b.rack) || a.rack.localeCompare(b.rack, 'ko') ||
    placeNum(a.place) - placeNum(b.place) || txt(a.place).localeCompare(txt(b.place), 'ko') ||
    (a.box ? 0 : 1) - (b.box ? 0 : 1) || cmpText(txt(a.box), txt(b.box)));
  return list;
}

export const countKey = (spotKeyStr, rowId) => `${spotKeyStr}@${rowId}`;

// 센 값(counts: { countKey → 병 수 })과 다른 것만 → [{ spot, item, counted, delta }]
export function diffList(spots, counts) {
  const out = [];
  spots.forEach((spot) => spot.items.forEach((item) => {
    if (item.unknown) return;
    const c = counts[countKey(spot.key, item.rowId)];
    if (c == null || c === item.expected) return;
    out.push({ spot, item, counted: c, delta: c - item.expected });
  }));
  return out;
}

// 와인 줄마다 묶기: 한 와인이 여러 칸에서 차이가 나도 이력 한 줄로 반영해요
export function groupByRow(diffs) {
  const m = new Map();
  diffs.forEach((d) => {
    if (!m.has(d.item.rowId)) m.set(d.item.rowId, []);
    m.get(d.item.rowId).push(d);
  });
  return Array.from(m.entries()).map(([rowId, list]) => ({ rowId, list, delta: list.reduce((s, d) => s + d.delta, 0) }));
}

// 지금 이 칸에 몇 병으로 돼 있는지 (반영 직전에 그사이 바뀌었는지 확인용)
export function expectedNow(row, spot, loose) {
  const entries = boxesWithQty(row);
  if (loose) {
    if (!entries.length) return qtyOf(row);
    if (entries.some((e) => e.qty == null)) return null;
    return qtyOf(row) - entries.reduce((s, e) => s + e.qty, 0);
  }
  const e = entries.find((x) => spotKey(x) === spotKey(spot));
  return e ? e.qty : 0;
}
