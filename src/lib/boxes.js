// 박스별 병 수: 비고(note)에 적힌 "박스 182(6)·183(6)·181(6)·180(6)"을 읽고 고쳐요.
// 괄호 숫자 = 그 박스의 병 수. 괄호가 없으면 병 수를 모르는 박스예요
// (박스가 하나뿐이면 와인 재고 전체가 그 박스에 있다고 봐요).

const LIST_RE = /박스\s*((?:\d[\d.]*(?:\(\d+\))?)(?:\s*·\s*\d[\d.]*(?:\(\d+\))?)*)/g;
const norm = (t) => (/^\d+$/.test(t) ? String(Number(t)) : t);

// [{ no: '180', qty: 6 | null, level: 3 | null }]
export function boxList(note) {
  const text = String(note || '');
  const out = [];
  let m;
  LIST_RE.lastIndex = 0;
  while ((m = LIST_RE.exec(text))) {
    // 이 박스 목록 바로 앞의 "N층"
    const before = text.slice(0, m.index);
    const seg = before.slice(Math.max(before.lastIndexOf(','), before.lastIndexOf(' · ')) + 1);
    const lv = seg.match(/(\d+)층\s*$/);
    m[1].split('·').forEach((t) => {
      const x = t.trim().match(/^([\d.]+)(?:\((\d+)\))?$/);
      if (x) out.push({ no: x[1], qty: x[2] != null ? Number(x[2]) : null, level: lv ? Number(lv[1]) : null });
    });
  }
  return out;
}

// 박스 병 수를 아는 만큼 채워요: 박스가 하나이고 병 수가 없으면 재고 전체
export function boxesWithQty(row) {
  const list = boxList(row.note);
  if (list.length === 1 && list[0].qty == null) return [{ ...list[0], qty: row.currentQty || 0, implied: true }];
  return list;
}

// 박스 병 수 합계 (모르는 박스가 있으면 null)
export function boxTotal(row) {
  const list = boxesWithQty(row);
  if (!list.length || list.some((b) => b.qty == null)) return null;
  return list.reduce((s, b) => s + b.qty, 0);
}

// note 안의 박스 하나의 병 수를 delta만큼 바꾼 새 note. 바꿀 수 없으면 null
// (박스가 하나이고 병 수가 안 적혀 있으면 재고와 같이 움직이니 note를 바꿀 필요가 없어요 → 그대로 돌려줘요)
export function adjustBoxInNote(note, boxNo, delta) {
  const text = String(note || '');
  const list = boxList(text);
  const target = list.filter((b) => norm(b.no) === norm(boxNo));
  if (target.length !== 1) return null;
  if (target[0].qty == null) return list.length === 1 ? text : null;
  const next = target[0].qty + delta;
  if (next < 0) return null;
  let done = false;
  LIST_RE.lastIndex = 0;
  const out = text.replace(LIST_RE, (whole, inner) => {
    if (done) return whole;
    const parts = inner.split('·').map((t) => t.trim());
    const idx = parts.findIndex((t) => norm((t.match(/^([\d.]+)/) || [])[1] || '') === norm(boxNo));
    if (idx === -1) return whole;
    done = true;
    parts[idx] = `${parts[idx].match(/^([\d.]+)/)[1]}(${next})`;
    return whole.replace(inner, parts.join('·'));
  });
  return done ? out : null;
}
