// 삼도빌딩 랙 맵용: 보관위치(rack)와 비고(note)에서 구역·층·박스·렉·열을 읽어요.
// 비고 형식 예: "26.11.27 현장 정리 · USA1 1층 박스 28·30, 2층 박스 316 · 사진 9584"
//               "26.11.27 현장 정리 · 중앙셀러 C렉 2열, C렉 3열 · 사진 9459"

export const SAMDO_UNSORTED = '미정리';

// '삼도빌딩 USA1' → 'USA1', '삼도빌딩' → '미정리'
export function samdoSection(rack) {
  const r = String(rack || '').trim();
  if (r === '삼도빌딩') return SAMDO_UNSORTED;
  const m = r.match(/^삼도빌딩\s+(.+)$/);
  return m ? m[1].trim() : SAMDO_UNSORTED;
}

// 비고에서 "구역 이름 뒤 ~ 다음 ' · ' 앞"까지를 위치 문구로 봐요
function placeText(note, section) {
  const n = String(note || '');
  const i = n.indexOf(`${section} `);
  if (i === -1) return '';
  const rest = n.slice(i + section.length + 1);
  const end = rest.indexOf(' · ');
  return (end === -1 ? rest : rest.slice(0, end)).trim();
}

// 층(1층=맨 위)과 박스. 괄호 숫자는 그 칸의 병 수예요.
// "1층 박스 28(12)·30(12)" → { level: 1, boxes: [{no:'28',qty:12},{no:'30',qty:12}], qty: 24, text: '박스 28(12)·30(12)' }
// "4층 박스(14)·낱개(3)"   → { level: 4, boxes: [], box: true, loose: true, qty: 17 }
export function parseShelfPlaces(note, section) {
  const text = placeText(note, section);
  if (!text) return [];
  const out = [];
  text.split(/,\s*/).forEach((seg) => {
    const m = seg.match(/^(\d+)층\s*(.*)$/);
    if (!m) return;
    const rest = m[2].trim();
    const bm = rest.match(/박스\s+([\d()·]+)/);
    const boxes = bm
      ? bm[1].split('·').map((t) => t.match(/^(\d+)(?:\((\d+)\))?$/)).filter(Boolean)
        .map((x) => ({ no: x[1], qty: x[2] ? Number(x[2]) : null }))
      : [];
    const counts = (rest.match(/\((\d+)\)/g) || []).map((x) => Number(x.slice(1, -1)));
    out.push({
      level: Number(m[1]),
      boxes,
      loose: rest.includes('낱개'),
      box: !bm && rest.includes('박스'),
      qty: counts.length ? counts.reduce((a, c) => a + c, 0) : null,
      text: rest,
    });
  });
  return out;
}

// 중앙셀러 렉·열: "C렉 2열 2병" → { rack: 'C', col: 2, qty: 2 }
// 바닥: "앞 바닥" → { floor: true, side: false } / "옆 바닥 박스 122" · "옆 바닥 6병" → { floor: true, side: true, qty, text }
export function parseCellarPlaces(note, section = '중앙셀러') {
  const text = placeText(note, section);
  if (!text) return [];
  const out = [];
  text.split(/,\s*/).forEach((seg) => {
    const m = seg.match(/^([A-Z])렉\s*(\d+)열(?:\s*(\d+)병)?/);
    if (m) { out.push({ rack: m[1], col: Number(m[2]), qty: m[3] ? Number(m[3]) : null }); return; }
    if (!seg.includes('바닥')) return;
    const bottles = seg.match(/(\d+)병/);
    const counts = (seg.match(/\((\d+)\)/g) || []).map((x) => Number(x.slice(1, -1)));
    const qty = bottles ? Number(bottles[1]) : counts.length ? counts.reduce((a, c) => a + c, 0) : null;
    const rest = seg.replace(/^.*?바닥\s*/, '').replace(/\s*\d+병\s*$/, '').trim();
    out.push({ floor: true, side: seg.includes('옆'), qty, text: rest });
  });
  return out;
}

// 칸마다 병 수를 더해요. 칸별 수를 모르는 와인은 그 묶음에서 한 번만 세요.
export function sumPlaced(entries) {
  const seen = new Set();
  let total = 0;
  entries.forEach(({ row, qty }) => {
    if (qty != null) total += qty;
    else if (!seen.has(row.id)) { seen.add(row.id); total += row.currentQty || 0; }
  });
  return total;
}

// 사진: registered = 대시보드에 사진 등록, taken = 현장 사진 번호만 비고에 있음, none = 없음
export function photoNumbers(note) {
  const n = String(note || '');
  const i = n.indexOf('사진');
  if (i === -1) return [];
  return Array.from(new Set((n.slice(i).match(/\b9\d{3}\b/g) || [])));
}

export function photoStatus(row) {
  if (row.customImage) return 'registered';
  return photoNumbers(row.note).length ? 'taken' : 'none';
}

export function needsLocationCheck(row) {
  return /위치 확인 필요/.test(String(row.note || ''));
}

// ── 3D 맵용 장면 데이터 ──
// 칸(spot) = 박스 하나 · 낱개 묶음 · 중앙셀러 렉의 한 열. 칸마다 그 안의 와인(entries)을 모아요.
export const SHELF_SECTIONS_3D = ['USA1', 'USA2', 'ITALY', 'FRANCE·SPAIN', 'CHAMPAGNE'];
const CELLAR_RACKS_3D = ['C', 'B', 'U', 'I'];

function addSpot(map, key, label, entry) {
  if (!map.has(key)) map.set(key, { key, label, entries: [] });
  map.get(key).entries.push(entry);
}

export function buildSamdoScene(stock) {
  const shelves = new Map(SHELF_SECTIONS_3D.map((s) => [s, new Map()])); // 구역 → 층 → Map(칸)
  const racks = new Map(CELLAR_RACKS_3D.map((k) => [k, new Map()]));      // 렉 → 열 → [entries]
  const front = new Map();
  const side = new Map();
  const unplaced = [];

  stock.forEach((row) => {
    const sec = samdoSection(row.rack);
    if (shelves.has(sec)) {
      const places = shelfPlacesOf(row, sec);
      if (!places.length) { unplaced.push(row); return; }
      const levels = shelves.get(sec);
      places.forEach((p) => {
        if (!levels.has(p.level)) levels.set(p.level, new Map());
        const spots = levels.get(p.level);
        const only = places.length === 1;
        if (p.boxes.length) {
          p.boxes.forEach((b) => addSpot(spots, `b${b.no}`, `박스 ${b.no}`, {
            row, qty: b.qty != null ? b.qty : (only && p.boxes.length === 1 ? row.currentQty : null),
          }));
        } else {
          addSpot(spots, 'loose', p.box ? '박스(번호 없음)' : '낱개', { row, qty: p.qty != null ? p.qty : (only ? row.currentQty : null) });
        }
      });
      return;
    }
    if (sec === '중앙셀러') {
      const places = cellarPlacesOf(row, sec);
      if (!places.length) { unplaced.push(row); return; }
      places.forEach((p) => {
        const only = places.length === 1;
        if (p.floor) {
          const target = p.side ? side : front;
          const boxes = (p.text.match(/박스\s*([\d.()·]+)/) || [])[1];
          const list = boxes ? boxes.split('·').map((t) => t.match(/^([\d.]+)(?:\((\d+)\))?$/)).filter(Boolean) : [];
          if (list.length) {
            list.forEach((b) => addSpot(target, `b${b[1]}`, `박스 ${b[1]}`, {
              row, qty: b[2] ? Number(b[2]) : (list.length === 1 ? (p.qty != null ? p.qty : (only ? row.currentQty : null)) : null),
            }));
          } else {
            addSpot(target, `w${row.id}`, '낱개', { row, qty: p.qty != null ? p.qty : (only ? row.currentQty : null) });
          }
          return;
        }
        if (!racks.has(p.rack)) racks.set(p.rack, new Map());
        const cols = racks.get(p.rack);
        if (!cols.has(p.col)) cols.set(p.col, { key: `${p.rack}${p.col}`, label: `${p.col}열`, entries: [] });
        cols.get(p.col).entries.push({ row, qty: p.qty != null ? p.qty : (only ? row.currentQty : null) });
      });
      return;
    }
    unplaced.push(row);
  });

  // 숫자 박스는 번호 순으로, 낱개는 맨 뒤로
  const order = (a, b) => {
    const na = Number(a.key.slice(1)); const nb = Number(b.key.slice(1));
    if (a.key[0] !== 'b') return 1;
    if (b.key[0] !== 'b') return -1;
    return (Number.isNaN(na) || Number.isNaN(nb)) ? a.key.localeCompare(b.key) : na - nb;
  };
  return {
    shelves: [...shelves.entries()].map(([section, levels]) => ({
      section,
      levels: [...levels.entries()].sort((a, b) => a[0] - b[0]).map(([level, spots]) => ({ level, spots: [...spots.values()].sort(order) })),
    })),
    racks: [...racks.entries()].map(([rack, cols]) => ({
      rack,
      cols: [...cols.entries()].sort((a, b) => a[0] - b[0]).map(([col, spot]) => ({ col, spot })),
    })),
    front: [...front.values()].sort(order),
    side: [...side.values()].sort(order),
    unplaced,
  };
}

// ── 박스 칸(wines.boxes)이 있으면 그걸로, 없으면 비고 글자로 위치를 읽어요 ──
// 결과 모양은 parseShelfPlaces / parseCellarPlaces와 같아요 (랙 맵 · 3D가 그대로 써요)
export function shelfPlacesOf(row, section) {
  if (!Array.isArray(row.boxes)) return parseShelfPlaces(row.note, section);
  const byLevel = new Map();
  row.boxes.forEach((e) => {
    const m = String(e.place || '').match(/^(\d+)층$/);
    if (!m) return;
    const lv = Number(m[1]);
    if (!byLevel.has(lv)) byLevel.set(lv, []);
    byLevel.get(lv).push(e);
  });
  return [...byLevel.entries()].sort((a, b) => a[0] - b[0]).map(([level, es]) => {
    const known = es.filter((e) => e.qty != null);
    return {
      level,
      boxes: es.filter((e) => e.box).map((e) => ({ no: String(e.box), qty: e.qty ?? null })),
      loose: es.some((e) => !e.box),
      box: false,
      qty: known.length ? known.reduce((s, e) => s + e.qty, 0) : null,
      text: es.map((e) => (e.box ? `박스 ${e.box}${e.qty != null ? `(${e.qty})` : ''}` : `낱개${e.qty != null ? `(${e.qty})` : ''}`)).join('·'),
    };
  });
}

export function cellarPlacesOf(row, section = '중앙셀러') {
  if (!Array.isArray(row.boxes)) return parseCellarPlaces(row.note, section);
  const out = [];
  row.boxes.forEach((e) => {
    const place = String(e.place || '');
    const m = place.match(/^([A-Z])렉\s*(\d+)열$/);
    if (m) { out.push({ rack: m[1], col: Number(m[2]), qty: e.qty ?? null }); return; }
    if (place.includes('바닥')) {
      out.push({ floor: true, side: place.includes('옆'), qty: e.qty ?? null, text: e.box ? `박스 ${e.box}${e.qty != null ? `(${e.qty})` : ''}` : '' });
    }
  });
  return out;
}
