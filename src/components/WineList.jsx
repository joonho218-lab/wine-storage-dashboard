import FitText from './FitText';
import { rackLabel, COUNTRY_FLAG } from '../lib/wine';
import { SortIcon } from './icons';
import { photoNumbers } from '../lib/samdoMap';

// 사진 자리: 있으면 사진, 없으면 점선 칸 (현장 사진 번호만 있으면 노랑)
function PhotoThumb({ group, small }) {
  const size = small ? 'w-7 h-9' : 'w-9 h-12';
  if (group.image) {
    return <img src={group.image} alt="" className={`${size} object-contain rounded-md bg-slate-950 border border-slate-750 shrink-0`} loading="lazy" />;
  }
  const taken = group.rows.some((r) => photoNumbers(r.note).length > 0);
  return (
    <span
      title={taken ? '현장 사진은 있는데 아직 안 붙였어요' : '사진 없음'}
      className={`${size} shrink-0 rounded-md border border-dashed grid place-items-center text-center leading-[1.1] ${small ? 'text-[length:calc(8px*var(--fs,1))]' : 'text-[length:calc(9px*var(--fs,1))]'} ${
        taken ? 'border-amber-300/60 text-amber-200/90' : 'border-slate-700 text-slate-600'
      }`}
    >
      {taken ? <>현장<br />사진</> : <>사진<br />없음</>}
    </span>
  );
}

function Flag({ country }) {
  const code = COUNTRY_FLAG[country];
  if (!code) return null;
  return (
    <img
      src={`https://flagcdn.com/w40/${code}.png`}
      alt=""
      className="w-4 h-3 object-cover rounded-[2px] inline-block shrink-0"
      loading="lazy"
    />
  );
}

function VintageChip({ row, onClick, active }) {
  const out = row.currentQty <= 0;
  const err = row.currentQty < 0;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-6 px-1.5 rounded-md border text-[length:calc(11px*var(--fs,1))] tabular inline-flex items-center gap-1 whitespace-nowrap transition ${
        active ? 'border-gold bg-gold/10' : 'border-slate-750 bg-slate-850 hover:border-slate-600'
      } ${out && !err ? 'opacity-50' : ''}`}
      title={`${row.vintage} · ${rackLabel(row.rack)} · ${row.currentQty}병`}
    >
      <b className="text-gold font-semibold">{row.vintage}</b>
      <span className={err ? 'text-red-400 font-semibold' : out ? 'text-red-300' : 'text-slate-100'}>{row.currentQty}</span>
    </button>
  );
}

function RackText({ group }) {
  const extra = group.racks.length - 1;
  return (
    <span className="text-wine-light">
      ● {rackLabel(group.primaryRack)}
      {extra > 0 && <span className="text-slate-500"> 외 {extra}곳</span>}
    </span>
  );
}

// 모바일: 와인 하나당 카드 한 장, 빈티지는 칩으로
export function GroupCards({ groups, onOpen, selectedKey, selectedRowId }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {groups.map((g) => (
        <div
          key={g.key}
          role="button"
          tabIndex={0}
          onClick={() => onOpen(g, g.rows[0].id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onOpen(g, g.rows[0].id);
          }}
          className={`min-w-0 text-left bg-slate-900 border rounded-2xl px-3 py-2.5 cursor-pointer transition ${
            selectedKey === g.key ? 'border-wine/70' : g.hasError ? 'border-red-400/40' : 'border-slate-750 hover:border-slate-600'
          }`}
        >
          <div className="flex items-start gap-2">
            <PhotoThumb group={g} />
            <div className="min-w-0 flex-1">
              <FitText grow={false} min={0.78} className="text-[length:calc(14.5px*var(--fs,1))] font-semibold text-slate-100 leading-snug tracking-tight">{g.name}</FitText>
              {g.englishName && <FitText grow={false} min={0.82} className="text-[length:calc(12.5px*var(--fs,1))] italic font-serif text-slate-400">{g.englishName}</FitText>}
            </div>
            <div className="text-right leading-none shrink-0 pl-1">
              <div className={`text-lg font-bold tabular ${g.hasError ? 'text-red-400' : g.totalQty <= 0 ? 'text-red-300' : 'text-slate-100'}`}>{g.totalQty}</div>
              <div className="text-[length:calc(10px*var(--fs,1))] text-slate-400 mt-0.5">병</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-1.5 text-[length:calc(11px*var(--fs,1))] text-slate-400 min-w-0">
            <Flag country={g.country} />
            <span className="shrink-0">{g.country}</span>
            <span className="text-slate-600">·</span>
            <span className="truncate"><RackText group={g} /></span>
          </div>
          <div className="flex flex-wrap gap-1 mt-2">
            {g.rows.map((r) => (
              <VintageChip
                key={r.id}
                row={r}
                active={selectedKey === g.key && selectedRowId === r.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(g, r.id);
                }}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function SortHeader({ label, value, sortBy, onSort, className = '' }) {
  const active = sortBy === value;
  return (
    <th className={`px-3 py-2.5 font-medium whitespace-nowrap ${className}`}>
      <button
        type="button"
        onClick={() => onSort(value)}
        className={`inline-flex items-center gap-1 hover:text-slate-100 ${active ? 'text-slate-100' : ''}`}
      >
        {label}
        <SortIcon className={`w-3 h-3 ${active ? 'text-gold' : 'opacity-40'}`} />
      </button>
    </th>
  );
}

// PC: 와인 하나당 한 행, 열 머리를 눌러 정렬
export function GroupTable({ groups, onOpen, selectedKey, selectedRowId, sortBy, onSort }) {
  return (
    <div className="bg-slate-900 border border-slate-750 rounded-2xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[length:calc(13px*var(--fs,1))] border-collapse">
          <thead className="text-[length:calc(11.5px*var(--fs,1))] text-slate-400 border-b border-slate-750">
            <tr>
              <SortHeader label="와인" value="name" sortBy={sortBy} onSort={onSort} />
              <th className="px-3 py-2.5 font-medium">국가</th>
              <SortHeader label="위치" value="rack" sortBy={sortBy} onSort={onSort} />
              <SortHeader label="빈티지별 재고" value="vintage" sortBy={sortBy} onSort={onSort} />
              <SortHeader label="합계" value="qty" sortBy={sortBy} onSort={onSort} className="text-right" />
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const selected = selectedKey === g.key;
              return (
                <tr
                  key={g.key}
                  onClick={() => onOpen(g, g.rows[0].id)}
                  className={`border-b border-slate-850 cursor-pointer transition ${
                    selected ? 'bg-wine/10 shadow-[inset_3px_0_0_#c0364f]' : 'hover:bg-slate-850/70'
                  }`}
                >
                  <td className="px-3 py-2 touch:py-3.5 align-middle max-w-[calc(360px*var(--fs,1))]">
                    <div className="flex items-center gap-2.5">
                      <PhotoThumb group={g} small />
                      <div className="min-w-0 flex-1">
                        <FitText grow={false} min={0.8} className="font-semibold text-slate-100">{g.name}</FitText>
                        <FitText grow={false} min={0.82} className="text-[length:calc(12px*var(--fs,1))] italic font-serif text-slate-400">{g.englishName || '—'}</FitText>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 touch:py-3.5 text-slate-300 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <Flag country={g.country} />
                      {g.country}
                    </span>
                  </td>
                  <td className="px-3 py-2 touch:py-3.5 whitespace-nowrap text-[length:calc(12.5px*var(--fs,1))]">
                    <RackText group={g} />
                  </td>
                  <td className="px-3 py-2 touch:py-3.5">
                    <div className="flex flex-wrap gap-1 max-w-[340px]">
                      {g.rows.map((r) => (
                        <VintageChip
                          key={r.id}
                          row={r}
                          active={selected && selectedRowId === r.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpen(g, r.id);
                          }}
                        />
                      ))}
                    </div>
                  </td>
                  <td className={`px-3 py-2 text-right text-base font-bold tabular ${g.hasError ? 'text-red-400' : g.totalQty <= 0 ? 'text-red-300' : 'text-slate-100'}`}>
                    {g.totalQty}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
