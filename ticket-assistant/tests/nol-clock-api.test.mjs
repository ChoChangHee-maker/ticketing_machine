import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.mjs';
import { defaultPreferences } from '../shared/model.mjs';
import { fakeNolClock } from './helpers/nol-clock.mjs';
test('시각 API는 인증이 필요하고 조회마다 외부 요청하지 않으며 예약 중 수동 재보정을 거부한다', async () => {
  const clock = fakeNolClock();
  let samples = 0;
  clock.sync = async () => { samples++; return clock.snapshot(); };
  const runtime = createApp({ nolClock: clock, browsers: { snapshot: () => ({}), close: async () => {} }, load: async () => defaultPreferences() });
  const server = runtime.app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  try {
    assert.equal((await fetch(base + '/nol/clock')).status, 403);
    const { token } = await (await fetch(base + '/bootstrap')).json();
    const headers = { 'x-ticket-token': token };
    assert.equal((await fetch(base + '/nol/clock/sync', { method: 'POST', headers })).status, 200);
    await fetch(base + '/nol/clock', { headers });
    await fetch(base + '/nol/clock', { headers });
    assert.equal(samples, 1);
    runtime.runner.state.status = 'scheduled';
    assert.equal((await fetch(base + '/nol/clock/sync', { method: 'POST', headers })).status, 409);
    assert.equal(samples, 1);
    runtime.runner.state.status = 'idle';
  } finally { await runtime.close(); await new Promise(resolve => server.close(resolve)); }
});
