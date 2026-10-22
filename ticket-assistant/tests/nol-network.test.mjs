import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { observeNolNetwork } from '../server/nol-network.mjs';

function fixture() {
  const context = new EventEmitter();
  const page = { context: () => context, mainFrame: () => frame, isClosed: () => false, evaluate: async () => null };
  const frame = { page: () => page };
  context.pages = () => [page];
  const clickedAt = Date.now() - 1000;
  const request = (timing, previous) => ({ url: () => 'https://tickets.interpark.com/waiting/private-token?token=private-token', frame: () => frame, resourceType: () => 'fetch', method: () => 'POST', redirectedFrom: () => previous || null, timing: () => timing });
  return { context, page, clickedAt, request };
}
test('브라우저 타이밍과 이벤트 수신을 별도 보관하고 리디렉션·완료를 연결한다', async () => {
  const { context, page, clickedAt, request } = fixture();
  const observer = observeNolNetwork(page, { observationMs: 1 });
  observer.begin();
  const first = request({ startTime: clickedAt + 10, requestStart: 2, responseStart: 9, responseEnd: 12, domainLookupStart: 0, domainLookupEnd: 1, connectStart: 1, connectEnd: 2 });
  const next = request({ startTime: clickedAt + 30, requestStart: 1, responseStart: 4, responseEnd: 5 }, first);
  context.emit('request', first);
  context.emit('response', { request: () => first, status: () => 302 });
  context.emit('requestfinished', first);
  context.emit('request', next);
  context.emit('requestfailed', next);
  const result = await observer.finish({ clickedAt });
  assert.equal(result.requests[0].clickToRequestMs, 12);
  assert.equal(result.requests[0].clickToFirstByteMs, 19);
  assert.equal(result.requests[0].dnsMs, 1);
  assert.equal(result.requests[0].connectMs, 1);
  assert.equal(result.requests[0].ttfbMs, 7);
  assert.ok(result.requests[0].clickToRequestObservedMs >= 1000);
  assert.equal(result.requests[0].completed, true);
  assert.equal(result.requests[1].redirectedFromId, result.requests[0].id);
  assert.equal(result.requests[1].failed, true);
  assert.equal(JSON.stringify(result).includes('private-'), false);
  assert.equal(context.listenerCount('request'), 0);
  assert.equal(context.listenerCount('requestfinished'), 0);
});
test('클릭 전 요청은 구분하고 미제공 네트워크 구간은 계산하지 않는다', async () => {
  const { context, page, clickedAt, request } = fixture();
  const observer = observeNolNetwork(page, { observationMs: 1 });
  observer.begin();
  context.emit('request', request({ startTime: clickedAt - 100, requestStart: -1, responseStart: -1, responseEnd: -1 }));
  const result = await observer.finish({ clickedAt });
  assert.equal(result.requests[0].phase, 'before-click');
  assert.equal(result.requests[0].requestStartedAt, undefined);
  assert.equal(result.requests[0].ttfbMs, undefined);
});
test('정지 시 관찰 이벤트를 해제하고 재요청이나 재클릭을 하지 않는다', async () => {
  const { context, page } = fixture();
  const observer = observeNolNetwork(page);
  observer.begin();
  await assert.rejects(observer.finish({ clickedAt: Date.now() }, () => { throw new Error('STOP'); }), /STOP/);
  for (const event of ['request', 'response', 'requestfailed', 'requestfinished']) assert.equal(context.listenerCount(event), 0);
});
test('기록 한도에 도달하면 누락 가능성을 표시하고 크기를 제한한다', async () => {
  const { context, page, clickedAt, request } = fixture();
  const observer = observeNolNetwork(page, { observationMs: 1 });
  observer.begin();
  for (let i = 0; i < 41; i++) context.emit('request', request({ startTime: clickedAt + i, requestStart: 1 }));
  const result = await observer.finish({ clickedAt });
  assert.equal(result.requests.length, 40);
  assert.equal(result.requestLimitReached, true);
});
