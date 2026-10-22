import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateNolClock, NolClock } from '../server/nol-clock.mjs';
import { Runner } from '../server/automation.mjs';
import { defaultPreferences } from '../shared/model.mjs';
import { fakeNolClock } from './helpers/nol-clock.mjs';

const epoch = Date.parse('2026-10-22T05:00:00Z');
const sample = overrides => ({ sentAt: epoch - 500, receivedAt: epoch - 400, elapsedMs: 100, date: new Date(epoch).toUTCString(), age: null, cache: 'Miss from cloudfront', status: 200, ...overrides });
test('HTTP Date의 초 단위 오차와 왕복 지연을 보정 오차에 포함한다', () => {
  const result = estimateNolClock([sample()]);
  assert.equal(result.offsetMs, 950);
  assert.equal(result.uncertaintyMs, 550);
});
for (const [label, change] of [
  ['오래된 캐시', { age: '4205' }], ['HIT 캐시', { age: '0', cache: 'Hit from cloudfront' }], ['잘못된 Age', { age: 'bad' }],
  ['Date 누락', { date: null }], ['접속 제한', { status: 403 }], ['긴 응답', { elapsedMs: 3000 }], ['PC 시계 변경', { receivedAt: epoch + 20000 }],
]) test(label + ' 시각은 사용하지 않는다', () => assert.throws(() => estimateNolClock([sample(change)])));
test('서로 맞지 않는 서버 표본은 실행 기준으로 사용하지 않는다', () => {
  assert.throws(() => estimateNolClock([sample(), sample({ date: new Date(epoch + 10000).toUTCString() })]), /일치하지/);
});
test('시각 보정은 단일 요청 묶음을 공유하고 이후 PC 시계가 바뀌어도 단조 시계로 진행한다', async () => {
  let wall = epoch - 500, mono = 0, calls = 0;
  const clock = new NolClock({ wall: () => wall, mono: () => mono, fetcher: async (url, options) => {
    calls++;
    assert.equal(new URL(url).origin, 'https://tickets.interpark.com');
    assert.ok(new URL(url).searchParams.has('_ticketClock'));
    assert.equal(options.method, 'HEAD');
    assert.equal(options.redirect, 'manual');
    wall += 20; mono += 20;
    return { status: 302, headers: new Headers({ date: new Date(epoch).toUTCString() }) };
  } });
  await Promise.all([clock.sync(), clock.sync()]);
  assert.equal(calls, 3);
  const frozen = clock.freeze(), before = frozen.now();
  wall += 300000; mono += 50;
  assert.equal(frozen.now() - before, 50);
  assert.equal(clock.now() - before, 50);
  await clock.sync({ force: true });
  assert.equal(calls, 3);
  mono += 130000;
  assert.equal(clock.snapshot().status, 'stale');
  assert.throws(() => clock.now(), /만료/);
});
test('NOL 시각 보정 실패 시 로그인이나 예매 입력을 시작하지 않고 PC 시각으로 대체하지 않는다', async () => {
  let checks = 0;
  const clock = fakeNolClock();
  clock.sync = async () => { throw new Error('NOL 시각 보정 실패'); };
  const runner = new Runner({ check: async () => { checks++; } }, () => {}, { nolClock: clock });
  await assert.rejects(runner.start({ ...defaultPreferences(), selected: ['nol'], urls: { nol: 'https://tickets.interpark.com/gates/ticket/999999' }, scheduledAt: '2099-10-22T14:00:00' }), /보정 실패/);
  assert.equal(checks, 0);
  assert.equal(runner.state.status, 'attention');
});
test('NOL 기준으로 이미 지난 시각은 PC에서 미래여도 거부한다', async () => {
  const runner = new Runner({}, () => {}, { nolClock: fakeNolClock(60000) });
  const scheduledAt = new Date(Date.now() + 30000 + 9 * 3600000).toISOString().slice(0, 19);
  await assert.rejects(runner.start({ ...defaultPreferences(), selected: ['nol'], urls: { nol: 'https://tickets.interpark.com/gates/ticket/999999' }, scheduledAt }), /NOL 응답 기준/);
});
