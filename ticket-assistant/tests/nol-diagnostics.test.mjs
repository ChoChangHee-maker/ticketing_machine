import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseNolTiming } from '../shared/nol-diagnostics.mjs';

test('DOM 감지·브라우저 전송·프로그램 이벤트 수신 시각을 구분한다', () => {
  const result = diagnoseNolTiming({ clickedAt: 1000, activationToClickMs: 6.6, network: { schemaVersion: 2, windowComplete: true, clickToQueueObservedMs: 132, requests: [{ id: 1, clickToRequestMs: 62.07, clickToFirstByteMs: 69.04, clickToRequestObservedMs: 61, clickToResponseObservedMs: 70, role: 'queue-candidate' }] } });
  assert.equal(result.timeline.find(row => row.id === 'enabled').afterClickMs, -6.6);
  assert.equal(result.timeline.find(row => row.id === 'request').measurement, 'browser-network');
  assert.equal(result.timeline.find(row => row.id === 'request-observed').measurement, 'node-event');
  assert.equal(result.timeline.find(row => row.id === 'queue').measurement, 'browser-dom');
  assert.equal(result.observation, 'full-window');
  assert.equal(result.queueCandidateCount, 1);
  assert.equal(result.serverReceiptConfirmed, false);
});
test('브라우저 타이밍 미제공 시 프로그램 이벤트를 전송 시각으로 둔갑시키지 않는다', () => {
  const result = diagnoseNolTiming({ clickedAt: 1000, network: { requests: [{ clickToRequestObservedMs: 7, clickToResponseObservedMs: 19 }], clickToQueueObservedMs: 170 } });
  assert.equal(result.timeline.some(row => row.id === 'request'), false);
  assert.equal(result.timeline.some(row => row.id === 'response'), false);
  assert.equal(result.timeline.find(row => row.id === 'queue').measurement, 'legacy-poll');
  assert.equal(result.observation, 'legacy-or-incomplete');
});
test('HTTP 응답 시각 모형 범위를 예매 엔진의 확정 시각으로 판정하지 않는다', () => {
  const result = diagnoseNolTiming({ timeBasis: 'nol-http-date', scheduledToClickMs: 648.83, clockUncertaintyMs: 484 });
  assert.deepEqual(result.clock.modelRangeMs, [164.83, 1132.83]);
  assert.equal(result.serverReceiptConfirmed, false);
  assert.equal(diagnoseNolTiming({ scheduledToClickMs: 100, clockUncertaintyMs: 500 }).clock, undefined);
});
test('클릭 전 요청·없는 측정값·음수 후속 시차는 첫 후속 요청에 섞지 않는다', () => {
  const result = diagnoseNolTiming({ clickedAt: 1000, network: { requests: [{ phase: 'before-click', clickToRequestMs: 0, role: 'queue-candidate' }, { clickToRequestMs: -2 }, { id: 3, clickToRequestMs: 50 }] } });
  assert.equal(result.timeline.find(row => row.id === 'request').requestId, 3);
  assert.equal(result.queueCandidateCount, 0);
  assert.deepEqual(diagnoseNolTiming({}).timeline, []);
});
