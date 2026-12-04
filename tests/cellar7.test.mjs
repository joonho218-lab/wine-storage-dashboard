// 7층 셀러 나누기 시험 (가짜 데이터) — node tests/cellar7.test.mjs
import assert from 'node:assert/strict';
import { buildCellars, cellarIdOf, shelfOf, shelfFromRack, drawShelves, bottleSlots, FLOOR7_RACKS } from '../src/lib/cellar7.js';

assert.equal(cellarIdOf('7층 와인셀러(회의실,3층)'), 'meeting');
assert.equal(cellarIdOf('7층 와인셀러(탕비실)'), 'main');
assert.equal(cellarIdOf('7층'), 'main');
assert.equal(shelfOf('3층'), 3);
assert.equal(shelfOf('위칸'), null);
assert.equal(shelfFromRack('7층 와인셀러(회의실,8층)'), 8);
assert.equal(shelfFromRack('7층 와인셀러(회의실, 2층)'), 2);
assert.equal(shelfFromRack('7층 와인셀러(탕비실)'), null);
assert.equal(FLOOR7_RACKS.length, 9);

const [main, meeting] = buildCellars([
  { id: 1, name: '가', vintage: '2015', rack: '7층 와인셀러(탕비실)', currentQty: 5, boxes: null },
  { id: 2, name: '나', vintage: '2012', rack: '7층 와인셀러(회의실,1층)', currentQty: 10, boxes: null },
  { id: 3, name: '다', vintage: '2013', rack: '7층 와인셀러(회의실,3층)', currentQty: 3, boxes: [{ place: '3층', box: null, qty: 3 }] }, // 박스 칸과 보관위치가 같아도 한 번만
  { id: 6, name: '바', vintage: '2018', rack: '7층 와인셀러(회의실,6층)', currentQty: 2, boxes: [{ place: '2층', box: null, qty: 2 }] }, // 박스 칸과 달라도 보관위치(6층)가 기준
  { id: 4, name: '라', vintage: '2010', rack: '7층 와인셀러(회의실)', currentQty: 2, boxes: null }, // 층 없음 → 층 미정
  { id: 5, name: '마', vintage: 'NV', rack: '7층', currentQty: 0, boxes: null }, // 재고 0은 빼요
]);
assert.deepEqual([main.total, main.flow, main.loose.total], [5, true, 5]); // 탕비실: 선반 정보 없음 → 흘려 채우기
assert.deepEqual([meeting.total, meeting.flow], [17, false]);
assert.deepEqual([meeting.shelves[5].total, meeting.shelves[1].total], [2, 0]);
assert.deepEqual([meeting.shelves[0].total, meeting.shelves[2].total, meeting.loose.total], [10, 3, 2]);
assert.equal(meeting.shelves[0].label, '1층');
assert.deepEqual(drawShelves(meeting).map((s) => s.n), [8, 7, 6, 5, 4, 3, 2, 1]); // 맨 아래가 1층
assert.deepEqual(drawShelves(main).map((s) => s.n), [1, 2, 3, 4]);
assert.equal(bottleSlots([{ row: { id: 1 }, qty: 3 }, { row: { id: 2 }, qty: 2 }], 4).more, 1);
console.log('cellar7 ok');
