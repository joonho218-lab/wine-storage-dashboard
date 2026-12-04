// 7층 셀러 나누기 시험 (가짜 데이터) — node tests/cellar7.test.mjs
import assert from 'node:assert/strict';
import { buildCellars, cellarIdOf, shelfOf, bottleSlots } from '../src/lib/cellar7.js';

assert.equal(cellarIdOf('7층 회의실 셀러'), 'meeting');
assert.equal(cellarIdOf('7층 와인셀러'), 'main');
assert.equal(cellarIdOf('7층'), 'main');
assert.equal(shelfOf('3단'), 3);
assert.equal(shelfOf('2 층'), 2);
assert.equal(shelfOf('위칸'), null);

const [main, meeting] = buildCellars([
  { id: 1, name: '가', vintage: '2015', rack: '7층 와인셀러', currentQty: 5, boxes: [{ place: '1단', box: null, qty: 3 }] }, // 2병은 단 미정
  { id: 2, name: '나', vintage: '2019', rack: '7층 회의실 셀러', currentQty: 4, boxes: [{ place: '9단', box: null, qty: 4 }] }, // 없는 단 → 단 미정
  { id: 3, name: '다', vintage: 'NV', rack: '7층', currentQty: 0, boxes: null }, // 재고 0은 빼요
  { id: 4, name: '라', vintage: '2010', rack: '7층 회의실 셀러', currentQty: 2, boxes: null },
]);
assert.deepEqual([main.total, main.kinds, main.shelves[0].total, main.loose.total], [5, 1, 3, 2]);
assert.deepEqual([meeting.total, meeting.kinds, meeting.loose.total], [6, 2, 6]);
assert.deepEqual(bottleSlots([{ row: { id: 1 }, qty: 3 }, { row: { id: 2 }, qty: 2 }], 4).more, 1);
console.log('cellar7 ok');
