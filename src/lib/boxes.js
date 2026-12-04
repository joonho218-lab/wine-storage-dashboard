// 박스 칸 (wines.boxes): [{ place: '3층' | 'C렉 2열' | '옆 바닥' | null, box: '180' | null, qty: 6 | null }]
//   place = 층 · 렉·열 · 바닥, box = 박스 번호(없으면 낱개), qty = 병 수(모르면 null)
// 박스 칸이 아직 없는 와인(boxes = null)은 예전처럼 비고(메모) 글자에서 읽어요 → legacyBoxes
import { samdoSection, parseShelfPlaces, parseCellarPlaces } from './samdoMap.js';

const SHELF = ['USA1', 'USA2', 'ITALY', 'FRANCE·SPAIN', 'CHAMPAGNE'];
const CELLAR = '중앙셀러';
const txt = (v) => (v == null ? '' : String(v).trim());
export const normBox = (v) => {
  const s = txt(v).replace(/^박스\s*/, '').replace(/번$/, '');
  return /^\d+$/.test(s) ? String(Number(s)) : s;
};

export const hasBoxes = (row) => Array.isArray(row?.boxes);
export const spotKey = (e) => `${txt(e?.place)}|${normBox(e?.box)}`;
export const sameSpot = (a, b) => spotKey(a) === spotKey(b);

// "3층 · 박스 182" / "C렉 2열" / "옆 바닥 · 박스 241" / "박스 189" / "위치 미정"
export function boxLabel(e) {
  const parts = [txt(e?.place), e?.box ? `박스 ${txt(e.box)}` : ''].filter(Boolean);
  return parts.length ? parts.join(' · ') : '위치 미정';
}
// 한 줄 글: "3층 박스 182(6)·183(6), C렉 2열 2병"
export function boxesText(entries) {
  return (entries || []).map((e) => {
    const where = [txt(e.place), e.box ? `박스 ${txt(e.box)}` : ''].filter(Boolean).join(' ');
    if (e.qty == null) return where || '위치 미정';
    return e.box ? `${where}(${e.qty})` : `${where} ${e.qty}병`.trim();
  }).join(', ');
}

// ── 예전 형식(비고 글자)에서 박스 읽기 ──
const listRe = /(?:(\d+)층|([A-Z][A-Z·]+))?\s*박스\s*((?:\d[\d.]*(?:\(\d+\))?)(?:\s*·\s*\d[\d.]*(?:\(\d+\))?)*)/g;
function genericBoxes(note, cur) {
  const n = String(note || '');
  const out = [];
  let m;
  listRe.lastIndex = 0;
  while ((m = listRe.exec(n))) {
    if (/정리표\s*$/.test(n.slice(0, m.index))) continue; // "FRANCE 정리표 박스 237에서 옮김"은 박스 위치가 아니에요
    const place = m[1] ? `${m[1]}층` : (m[2] || null);
    m[3].split('·').forEach((t) => {
      const x = t.trim().match(/^([\d.]+)(?:\((\d+)\))?$/);
      if (x) out.push({ place, box: x[1], qty: x[2] != null ? Number(x[2]) : null });
    });
  }
  if (out.length === 1 && out[0].qty == null) out[0].qty = cur;
  return out;
}

export function legacyBoxes(row) {
  if (!row) return [];
  const cur = row.currentQty ?? row.current_qty ?? null;
  const sec = samdoSection(row.rack);
  const out = [];
  if (SHELF.includes(sec)) {
    const places = parseShelfPlaces(row.note, sec);
    const single = places.length === 1;
    places.forEach((p) => {
      if (p.boxes.length) {
        p.boxes.forEach((b) => out.push({ place: `${p.level}층`, box: b.no, qty: b.qty ?? (single && p.boxes.length === 1 ? cur : null) }));
      } else if (p.box && p.loose) {
        // "4층 박스(14)·낱개(3)" → 번호 없는 박스 14병 + 낱개 3병
        const bx = p.text.match(/박스\((\d+)\)/); const ls = p.text.match(/낱개\((\d+)\)/);
        out.push({ place: `${p.level}층`, box: '번호없음', qty: bx ? Number(bx[1]) : null });
        out.push({ place: `${p.level}층`, box: null, qty: ls ? Number(ls[1]) : null });
      } else if (p.box) {
        out.push({ place: `${p.level}층`, box: '번호없음', qty: p.qty ?? (single ? cur : null) });
      } else {
        out.push({ place: `${p.level}층`, box: null, qty: p.qty ?? (single ? cur : null) });
      }
    });
    return out;
  }
  if (sec === CELLAR) {
    const places = parseCellarPlaces(row.note, sec);
    const single = places.length === 1;
    places.forEach((p) => {
      if (!p.floor) { out.push({ place: `${p.rack}렉 ${p.col}열`, box: null, qty: p.qty ?? (single ? cur : null) }); return; }
      const label = p.side ? '옆 바닥' : '앞 바닥';
      const list = ((p.text.match(/박스\s*([\d.()·]+)/) || [])[1] || '').split('·')
        .map((t) => t.match(/^([\d.]+)(?:\((\d+)\))?$/)).filter(Boolean);
      if (list.length) {
        list.forEach((b) => out.push({ place: label, box: b[1], qty: b[2] ? Number(b[2]) : (list.length === 1 ? (p.qty ?? (single ? cur : null)) : null) }));
      } else {
        out.push({ place: label, box: null, qty: p.qty ?? (single ? cur : null) });
      }
    });
    return out;
  }
  return genericBoxes(row.note, cur);
}

// 박스 칸이 있으면 그것, 없으면 메모에서 읽은 것
export const boxesOf = (row) => (hasBoxes(row) ? row.boxes : legacyBoxes(row));

// 병 수를 아는 만큼 채워요: 칸이 하나이고 병 수가 없으면 재고 전체
export function boxesWithQty(row) {
  const list = boxesOf(row);
  if (list.length === 1 && list[0].qty == null) return [{ ...list[0], qty: row.currentQty || 0, implied: true }];
  return list;
}

export function boxTotal(row) {
  const list = boxesWithQty(row);
  if (!list.length || list.some((b) => b.qty == null)) return null;
  return list.reduce((s, b) => s + b.qty, 0);
}

// 한 칸의 병 수를 delta만큼 바꾼 새 목록 (0병이 되면 칸을 지워요). 못 바꾸면 null
//  · 병 수를 모르는 칸은 그대로 둬요 (칸이 하나뿐이면 재고와 같이 움직이니 괜찮아요)
export function addToSpot(entries, spot, delta) {
  const list = (entries || []).map((e) => ({ place: e.place ?? null, box: e.box ?? null, qty: e.qty ?? null }));
  const i = list.findIndex((e) => sameSpot(e, spot));
  if (i === -1) {
    if (delta < 0) return null;
    list.push({ place: txt(spot.place) || null, box: normBox(spot.box) || null, qty: delta });
    return list;
  }
  if (list[i].qty == null) return list;
  const next = list[i].qty + delta;
  if (next < 0) return null;
  if (next === 0) list.splice(i, 1); else list[i] = { ...list[i], qty: next };
  return list;
}

// 박스 칸으로 옮긴 뒤 비고에서 위치 글을 빼요 ("26.11.27 현장 정리 · USA1 3층 박스 182(6) · 사진 9584" → "26.11.27 현장 정리 · 사진 9584")
export function stripPlaceFromNote(row) {
  const sec = samdoSection(row.rack);
  const segs = String(row.note || '').split(' · ');
  const keep = segs.filter((seg) => {
    const s = seg.trim();
    if (SHELF.includes(sec) || sec === CELLAR) return !s.startsWith(`${sec} `);
    if (/정리표\s*박스/.test(s)) return true;
    listRe.lastIndex = 0;
    return !listRe.test(s);
  });
  return keep.join(' · ').trim();
}
