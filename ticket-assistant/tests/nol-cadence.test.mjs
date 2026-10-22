import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForNolCadence, summarizeNolIntervals } from '../server/nol-cadence.mjs';

test('긴 예약 대기를 정밀 루프로 돌리지 않는다', async () => {
  await assert.rejects(waitForNolCadence(100, { now: () => 0 }), /20ms 이하/);
  await assert.rejects(waitForNolCadence(NaN), /20ms 이하/);
});
test('마감 시각까지 매번 실행권을 양보하고 guard를 확인한다', async () => {
  let now = 0, turns = 0, guards = 0;
  await waitForNolCadence(8, { now: () => now, guard: () => { guards++; }, yieldTurn: async () => { turns++; now += 2; } });
  assert.equal(turns, 4);
  assert.equal(guards, 5);
});
test('지연된 주기를 몰아서 따라잡지 않고 한 번 양보한다', async () => {
  let turns = 0;
  await waitForNolCadence(5, { now: () => 20, yieldTurn: async () => { turns++; } });
  assert.equal(turns, 1);
});
test('대기 중 클릭 완료 또는 중지 요청에 반응한다', async () => {
  let turns = 0;
  await waitForNolCadence(8, { now: () => 0, guard: () => turns === 0, yieldTurn: async () => { turns++; } });
  assert.equal(turns, 1);
  await assert.rejects(waitForNolCadence(8, { now: () => 0, guard: () => { throw new Error('중지'); } }), /중지/);
});
test('입력 간격 분포는 평균만으로 10ms 미만을 주장하지 않는다', () => {
  assert.deepEqual(summarizeNolIntervals([]), {});
  assert.deepEqual(summarizeNolIntervals([8, 8, 8, 20]), { measuredIntervals: 4, minInputIntervalMs: 8, maxInputIntervalMs: 20, p95InputIntervalMs: 20, under10msPercent: 75 });
});
