// 엑셀 양식으로 와인 등록: 양식 만들기(내려받기) · 작성한 양식 읽기
// 양식 시트 '와인 등록'의 칸 순서: 와인명* · 빈티지 · 수량* · 보관위치 · 원산지 · 영문명 · 박스 번호 · 비고
import { loadExcelJS } from './exportExcel';

export const TEMPLATE_SHEET = '와인 등록';
export const TEMPLATE_HEADERS = ['와인명', '빈티지', '수량', '보관위치', '원산지', '영문명', '박스 번호', '비고'];
export const COUNTRY_CHOICES = ['프랑스', '미국', '이탈리아', '스페인', '호주', '칠레', '포르투갈', '독일', '아르헨티나', '뉴질랜드', '남아공', '기타'];
const EXAMPLE_MARK = '(예시)';
const MAX_ROWS = 500;
const FONT = '맑은 고딕';

const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; };

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// 양식 내려받기. ExcelJS(CDN)로 드롭다운·안내까지 넣고, 못 불러오면 기본 엑셀로 만들어요.
export async function downloadTemplate({ placeLabel, racks, defaultRack, XLSX }) {
  const filename = `와인등록양식_${placeLabel.replace(/\s+/g, '')}_${today()}.xlsx`;
  const rackList = racks.filter((r) => r && r !== '직접입력');
  try {
    const ExcelJS = await loadExcelJS();
    const wb = new ExcelJS.Workbook();
    wb.creator = '서울석유 와인 대시보드';

    const ws = wb.addWorksheet(TEMPLATE_SHEET, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = [
      { header: '와인명 *', width: 34 }, { header: '빈티지', width: 9 }, { header: '수량 *', width: 8 },
      { header: '보관위치', width: 20 }, { header: '원산지', width: 11 }, { header: '영문명', width: 34 },
      { header: '박스 번호', width: 11 }, { header: '비고', width: 28 },
    ];
    const head = ws.getRow(1);
    head.height = 22;
    head.eachCell((c, col) => {
      c.font = { name: FONT, bold: true, color: { argb: 'FFFFFFFF' }, size: 10.5 };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col <= 3 ? 'FF8B1E3F' : 'FF475569' } };
      c.alignment = { vertical: 'middle', horizontal: 'center' };
      c.border = { bottom: { style: 'thin', color: { argb: 'FF1E293B' } } };
    });
    // 예시 줄 (회색 · 올릴 때는 건너뛰어요)
    const ex = ws.addRow([`${EXAMPLE_MARK} 샤또 마고`, 2015, 6, defaultRack, '프랑스', 'Château Margaux', '12', '선물용']);
    ex.eachCell((c) => { c.font = { name: FONT, italic: true, color: { argb: 'FF94A3B8' }, size: 10 }; });
    for (let r = 3; r <= MAX_ROWS + 2; r += 1) {
      ws.getRow(r).font = { name: FONT, size: 10 };
    }

    // 드롭다운 목록은 숨긴 시트에 (목록이 길어도 되게)
    const ls = wb.addWorksheet('목록', { state: 'veryHidden' });
    rackList.forEach((r, i) => { ls.getCell(i + 1, 1).value = r; });
    COUNTRY_CHOICES.forEach((c, i) => { ls.getCell(i + 1, 2).value = c; });
    for (let r = 2; r <= MAX_ROWS + 2; r += 1) {
      ws.getCell(`C${r}`).dataValidation = {
        type: 'whole', operator: 'greaterThanOrEqual', formulae: [1], allowBlank: true,
        showErrorMessage: true, errorTitle: '수량', error: '1 이상의 숫자로 적어 주세요.',
      };
      ws.getCell(`D${r}`).dataValidation = {
        type: 'list', formulae: [`목록!$A$1:$A$${Math.max(1, rackList.length)}`], allowBlank: true,
        showErrorMessage: false, showInputMessage: true, promptTitle: '보관위치', prompt: `비워 두면 '${defaultRack}'로 들어가요. 목록에 없는 위치도 적을 수 있어요.`,
      };
      ws.getCell(`E${r}`).dataValidation = {
        type: 'list', formulae: [`목록!$B$1:$B$${COUNTRY_CHOICES.length}`], allowBlank: true, showErrorMessage: false,
      };
    }

    const guide = wb.addWorksheet('작성 방법');
    guide.getColumn(1).width = 100;
    [
      [`서울석유 와인 등록 양식 · ${placeLabel}`, true],
      ['', false],
      ["1. '와인 등록' 시트에 한 줄에 와인 하나씩 적어요. 회색 (예시) 줄은 그대로 두거나 지워도 돼요 (올릴 때 건너뛰어요).", false],
      ['2. 꼭 적을 칸: 와인명, 수량. 빈티지를 비우면 NV로 들어가요.', false],
      [`3. 보관위치는 목록에서 고르거나 직접 적어요. 비우면 '${defaultRack}'로 들어가요. 이 양식은 '${placeLabel}' 탭에서만 올릴 수 있어요.`, false],
      ['4. 원산지 · 영문명은 비워도 돼요. 같은 이름의 와인이 이미 있으면 그 영문명을 써요.', false],
      ['5. 박스 번호를 적으면 박스별 병 수로 기록돼요 (예: 12 → 박스 12에 수량만큼). 같은 와인을 박스마다 한 줄씩 적어도 돼요.', false],
      ["6. 대시보드에서 '엑셀 양식으로 등록' → '작성한 양식 올리기'로 올리면, 등록 전에 미리 보기로 확인할 수 있어요.", false],
      ['7. 같은 위치에 같은 와인(이름·빈티지)이 이미 있으면 새로 만들지 않고 수량을 더해요 (입고로 기록). 미리 보기에서 건너뛰기로 바꿀 수 있어요.', false],
    ].forEach(([t, bold], i) => {
      const c = guide.getCell(i + 1, 1);
      c.value = t;
      c.font = { name: FONT, size: bold ? 13 : 10.5, bold };
      c.alignment = { wrapText: true, vertical: 'top' };
    });

    const buf = await wb.xlsx.writeBuffer();
    saveBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename);
    return { styled: true };
  } catch (err) {
    console.warn('양식 서식 적용 실패, 기본 양식으로 만들어요:', err);
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      TEMPLATE_HEADERS,
      [`${EXAMPLE_MARK} 샤또 마고`, 2015, 6, defaultRack, '프랑스', 'Château Margaux', '12', '선물용'],
    ]);
    ws['!cols'] = [34, 9, 8, 20, 11, 34, 11, 28].map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, TEMPLATE_SHEET);
    XLSX.writeFile(wb, filename);
    return { styled: false };
  }
}

// 머리글 이름으로 칸 찾기 (순서가 바뀌어도 읽어요)
const HEADER_KEYS = {
  name: /^(와인명|품명|와인|이름)/,
  vintage: /^빈티지/,
  qty: /^(수량|재고|현재고|병수|병 수)/,
  rack: /^(보관위치|위치|보관 위치)/,
  country: /^(원산지|국가)/,
  english: /^(영문명|영어 이름|영문)/,
  box: /^(박스|box)/i,
  note: /^(비고|메모)/,
};

const cellText = (v) => (v == null ? '' : String(v).trim());

// 작성한 양식 읽기 → { rows, errors, sheetName }
// rows: [{ lines: [줄 번호], name, vintage, qty, rack, country, english, boxes: [{ no, qty }], note }]
export function parseTemplate(arrayBuffer, XLSX, { defaultRack }) {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  const sheetName = wb.SheetNames.includes(TEMPLATE_SHEET) ? TEMPLATE_SHEET : wb.SheetNames[0];
  const data = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' });
  const headIdx = data.findIndex((r) => r.some((c) => HEADER_KEYS.name.test(cellText(c))));
  if (headIdx === -1) return { rows: [], errors: ["'와인명' 칸이 있는 머리글 줄을 찾지 못했어요. 대시보드에서 내려받은 양식을 써 주세요."], sheetName };
  const col = {};
  data[headIdx].forEach((c, i) => {
    const t = cellText(c).replace(/\s*\*$/, '');
    Object.entries(HEADER_KEYS).forEach(([k, re]) => { if (col[k] == null && re.test(t)) col[k] = i; });
  });
  if (col.qty == null) return { rows: [], errors: ["'수량' 칸을 찾지 못했어요."], sheetName };

  const errors = [];
  const merged = new Map();
  const rows = [];
  data.slice(headIdx + 1).forEach((r, i) => {
    const line = headIdx + i + 2;
    const get = (k) => (col[k] == null ? '' : cellText(r[col[k]]));
    const name = get('name').replace(/\s+/g, ' ');
    if (!name && !get('qty')) return;
    if (name.startsWith(EXAMPLE_MARK)) return;
    if (!name) { errors.push(`${line}번째 줄: 와인명이 비어 있어요`); return; }
    const qty = Number(String(get('qty')).replace(/[^0-9.]/g, ''));
    if (!Number.isInteger(qty) || qty < 1) { errors.push(`${line}번째 줄 (${name}): 수량을 1 이상의 숫자로 적어 주세요`); return; }
    const vRaw = get('vintage');
    const vintage = !vRaw || /^nv$/i.test(vRaw) ? 'NV' : vRaw.replace(/\.0$/, '');
    const rack = get('rack') || defaultRack;
    const box = get('box').replace(/^박스\s*/, '').replace(/번$/, '').replace(/\.0$/, '');
    const key = `${name}__${vintage}__${rack}`;
    if (merged.has(key)) {
      const m = merged.get(key);
      m.qty += qty;
      m.lines.push(line);
      if (box) m.boxes.push({ no: box, qty });
      const note = get('note');
      if (note && !m.note.includes(note)) m.note = m.note ? `${m.note} · ${note}` : note;
      if (!m.english && get('english')) m.english = get('english');
      if (!m.country && get('country')) m.country = get('country');
      return;
    }
    const row = {
      lines: [line], name, vintage, qty, rack,
      country: get('country'), english: get('english'),
      boxes: box ? [{ no: box, qty }] : [], note: get('note'),
    };
    merged.set(key, row);
    rows.push(row);
  });
  return { rows, errors, sheetName };
}

// 박스 목록 → 비고에 넣을 글 "박스 12(6)·13(6)"
export function boxText(boxes) {
  if (!boxes.length) return '';
  const agg = new Map();
  boxes.forEach((b) => agg.set(b.no, (agg.get(b.no) || 0) + b.qty));
  return `박스 ${[...agg.entries()].map(([no, q]) => `${no}(${q})`).join('·')}`;
}
