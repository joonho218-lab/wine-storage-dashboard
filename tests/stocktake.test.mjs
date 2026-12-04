// 재고 실사 계산 시험 (가짜 데이터) — node tests/stocktake.test.mjs
import assert from 'node:assert/strict';
import { buildSpots, diffList, groupByRow, countKey, expectedNow, spotTitle } from '../src/lib/stocktake.js';

const rows = [
  { id: 1, name: '가', vintage: '2004', rack: '삼도빌딩 USA1', currentQty: 11, boxes: [{ place: '3층', box: '181', qty: 6 }, { place: '3층', box: '180', qty: 5 }] },
  { id: 2, name: '나', vintage: '2010', rack: '삼도빌딩 USA1', currentQty: 3, boxes: [{ place: '3층', box: '180', qty: 2 }] }, // 1병은 위치 미정
  { id: 3, name: '다', vintage: '2012', rack: '삼도빌딩 USA1', currentQty: 4, boxes: [{ place: '2층', box: '202', qty: null }, { place: '3층', box: '202', qty: null }] },
  { id: 4, name: '라', vintage: '2015', rack: '12번랙', currentQty: 2, boxes: null, note: '' },
  { id: 5, name: '마', vintage: '2016', rack: '3번랙', currentQty: 0, boxes: null, note: '' },
];
// 삼도빌딩은 랙 맵 순서(USA1 → 중앙셀러)
{
  const order = buildSpots([
    { id: 9, name: '사', vintage: '2001', rack: '삼도빌딩 중앙셀러', currentQty: 1, boxes: [{ place: 'C렉 1열', box: null, qty: 1 }] },
    { id: 8, name: '아', vintage: '2001', rack: '삼도빌딩 USA1', currentQty: 1, boxes: [{ place: '1층', box: '5', qty: 1 }] },
  ]).map(spotTitle);
  assert.deepEqual(order, ['삼도빌딩 USA1 · 1층 · 박스 5', '삼도빌딩 중앙셀러 · C렉 1열']);
}
const spots = buildSpots(rows);
// 순서: 3번랙(재고 0이라 없음) → 12번랙 → 삼도빌딩 USA1 2층 202 → 3층 180 → 3층 181 → 3층 202 → 위치 미정
assert.deepEqual(spots.map(spotTitle), [
  '12번랙',
  '삼도빌딩 USA1 · 2층 · 박스 202',
  '삼도빌딩 USA1 · 3층 · 박스 180',
  '삼도빌딩 USA1 · 3층 · 박스 181',
  '삼도빌딩 USA1 · 3층 · 박스 202',
  '삼도빌딩 USA1 · 박스 밖 (위치 미정)',
]);
const b180 = spots[2];
assert.deepEqual(b180.items.map((i) => [i.rowId, i.expected]), [[1, 5], [2, 2]]);
assert.deepEqual(spots[5].items.map((i) => [i.rowId, i.expected, i.loose]), [[2, 1, true]]);
assert.equal(spots[1].items[0].unknown, true);

// 센 값: 180에서 '가' 4병(-1), 181에서 '가' 7병(+1), '라' 2병(같음), 병 수 모르는 칸은 무시
const counts = {
  [countKey(b180.key, 1)]: 4,
  [countKey(spots[3].key, 1)]: 7,
  [countKey(spots[0].key, 4)]: 2,
  [countKey(spots[1].key, 3)]: 9,
};
const diffs = diffList(spots, counts);
assert.equal(diffs.length, 2);
assert.deepEqual(groupByRow(diffs).map((x) => [x.rowId, x.delta, x.list.length]), [[1, 0, 2]]);

assert.equal(expectedNow(rows[0], { place: '3층', box: '180' }, false), 5);
assert.equal(expectedNow(rows[1], { place: null, box: null }, true), 1);
assert.equal(expectedNow(rows[3], { place: null, box: null }, true), 2);
assert.equal(expectedNow(rows[0], { place: '3층', box: '999' }, false), 0);
console.log('stocktake ok');
