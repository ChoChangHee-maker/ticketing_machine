import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import express from 'express';
import { chromium } from 'playwright';
import { createApp } from '../../server/app.mjs';
import { inspectNolGate } from '../../server/nol-gate.mjs';
import { defaultPreferences } from '../../shared/model.mjs';
import { fakeNolClock } from '../helpers/nol-clock.mjs';

test('실제 탭의 열림·비활성·활성·오류·닫힘을 읽고 프로그램에 표시한다', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const gateUrl = 'https://tickets.interpark.com/gates/ticket/26014431?bc=61776&pc=26000116';
  let runtime, server;
  try {
    const context = await browser.newContext();
    let loads = 0;
    await context.route('**/*', route => {
      loads++;
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>예매는 오픈 시간부터 가능해요</h1><button disabled>남은시간 30:16</button><script>window.clicks=0;document.querySelector("button").onclick=()=>window.clicks++</script>' });
    });
    assert.equal((await inspectNolGate(context, gateUrl)).status, 'not_open');
    assert.equal((await inspectNolGate(null, gateUrl)).status, 'closed');
    const gate = await context.newPage();
    await gate.goto(gateUrl);
    const waiting = await inspectNolGate(context, gateUrl);
    assert.equal(waiting.status, 'waiting');
    assert.equal(waiting.tabOpen, true);
    assert.equal(waiting.buttonEnabled, false);
    const settings = { ...defaultPreferences(), selected: ['nol'], urls: { nol: gateUrl }, scheduledAt: '2099-10-21T14:00:00' };
    const browsers = { sessions: new Map([['nol', { context }]]), snapshot: () => ({ nol: { status: 'verified' } }), close: async () => {} };
    const entries = [
      { event: 'clicked', recordedAt: '2026-10-21T05:00:00.043Z', enabledAt: 1792558800000, clickedAt: 1792558800043, clickedServerAt: 1792558800243, clockUncertaintyMs: 500, activationToClickMs: 43, scheduledToClickMs: 43, network: { requests: [{ clickToRequestObservedMs: 7, clickToResponseObservedMs: 19 }], clickToQueueObservedMs: 170 } },
      { event: 'clicked', recordedAt: '2026-10-22T05:59:59.446Z', enabledAt: 1792648799307, enabledDetection: 'mutation', clickedAt: 1792648799313, clickedServerAt: 1792648800648, timeBasis: 'nol-http-date', clockUncertaintyMs: 484, activationToClickMs: 6.6, scheduledToClickMs: 648.83, network: { schemaVersion: 2, windowComplete: true, observationLimitMs: 2500, queueDetection: 'mutation', clickToQueueObservedMs: 132, requests: [
        { id: 1, role: 'document', pageScope: 'gate', phase: 'after-click', host: 'tickets.interpark.com', resourceType: 'document', method: 'GET', clickToRequestMs: 62.07, clickToFirstByteMs: 69.04, clickToRequestObservedMs: 61, clickToResponseObservedMs: 70, ttfbMs: 6.97, status: 200, completed: true },
        { id: 2, role: 'queue-candidate', pageScope: 'popup', phase: 'after-click', host: 'waiting-api.interpark.com', resourceType: 'fetch', method: 'POST', clickToRequestMs: 86, clickToFirstByteMs: 112.13, status: 200 },
      ] } },
    ];
    runtime = createApp({ browsers, nolClock: fakeNolClock(200), load: async () => settings, loadNolTimings: async () => entries });
    runtime.app.use(express.static(fileURLToPath(new URL('../../dist', import.meta.url))));
    const proxy = express();
    proxy.use('/api', (req, _res, next) => { req.headers.origin = 'http://127.0.0.1:5174'; next(); });
    proxy.use(runtime.app);
    server = proxy.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await fetch(origin + '/api/providers/nol/gate?url=' + encodeURIComponent(gateUrl))).status, 403);
    const ui = await browser.newPage({ viewport: { width: 1365, height: 1000 } });
    const errors = [];
    const gatePolls = [];
    ui.on('request', request => { if (new URL(request.url()).pathname === '/api/providers/nol/gate') gatePolls.push(performance.now()); });
    ui.on('pageerror', error => errors.push(error.message));
    await ui.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await ui.goto(origin);
    await ui.getByRole('button', { name: '저장 설정 불러오기', exact: true }).click();
    const panel = ui.getByRole('region', { name: 'NOL 예매 게이트 상태' });
    await panel.getByText('비활성 · 오픈 대기', { exact: true }).waitFor();
    await panel.getByText(/0\.5초마다 확인/).waitFor();
    await panel.getByText(/8ms 목표 간격 반복 입력/).waitFor();
    await panel.getByText(/CPU 사용량이 증가합니다/).waitFor();
    const pollDeadline = Date.now() + 3000;
    while (gatePolls.length < 4 && Date.now() < pollDeadline) await new Promise(resolve => setTimeout(resolve, 25));
    assert.ok(gatePolls.length >= 4, '0.5초 주기로 상태를 자동 조회해야 한다');
    const intervals = gatePolls.slice(1, 4).map((value, index) => value - gatePolls[index]);
    assert.ok(intervals.every(value => value >= 350 && value < 1000), '자동 조회 간격: ' + intervals.join(', '));
    await panel.locator('summary', { hasText: '최근 클릭 시간 기록' }).click();
    await panel.getByText('43 ms', { exact: true }).first().waitFor();
    await panel.getByText('NOL 시각 보정: 보정됨 (추정)', { exact: true }).waitFor();
    await panel.getByText(/2026.*043/).waitFor();
    await panel.getByText('7 ms', { exact: true }).waitFor();
    await panel.getByText('19 ms', { exact: true }).waitFor();
    await panel.getByText('클라이언트에서 확인할 수 없음', { exact: true }).first().waitFor();
    const diagnostics = panel.getByRole('region', { name: 'NOL 진입 구간 진단' }).last();
    await diagnostics.getByText(/164\.83 ~ 1132\.83 ms/).waitFor();
    await diagnostics.getByText('클릭 후 2500 ms 전체 관찰', { exact: true }).waitFor();
    await diagnostics.getByRole('table', { name: '클릭 기준 관측 타임라인' }).getByText('62.07 ms', { exact: true }).waitFor();
    await panel.getByText(/이전 버전 또는 미완료 관찰/).waitFor();
    await diagnostics.getByText(/대기열 경로 후보 1건/).waitFor();
    await diagnostics.locator('summary', { hasText: '요청별 구간 보기' }).click();
    await diagnostics.getByText('6.97 ms', { exact: false }).waitFor();
    await panel.getByRole('button', { name: '게이트 창 보기' }).click();
    await panel.getByText('비활성 · 오픈 대기', { exact: true }).waitFor();
    await mkdir('.local/audit', { recursive: true });
    await ui.screenshot({ path: '.local/audit/nol-gate-status.png' });
    await gate.locator('button').evaluate(button => { button.disabled = false; button.textContent = '예매하기'; });
    await panel.getByText('활성화됨', { exact: true }).waitFor();
    assert.equal(loads, 1);
    assert.equal(await gate.evaluate(() => window.clicks), 0);
    await gate.locator('body').evaluate(body => body.innerHTML = '<p>정상적인 접근이 아닙니다. 처음부터 다시 시작해주세요</p>');
    assert.equal((await inspectNolGate(context, gateUrl)).status, 'invalid');
    await gate.close();
    await panel.getByRole('button', { name: '지금 확인' }).click();
    await panel.getByText('게이트 안 열림', { exact: true }).waitFor();
    await ui.setViewportSize({ width: 390, height: 844 });
    assert.equal(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await ui.screenshot({ path: '.local/audit/nol-diagnostics-mobile.png', fullPage: true });
    // An old running backend must advertise pending activation rather than
    // silently claim the new collector is active; do not restart its queue.
    await ui.route('**/api/nol/timings', route => route.fulfill({ json: { entries, diagnosticsRevision: 0 } }));
    await ui.reload();
    await ui.getByRole('button', { name: '저장 설정 불러오기', exact: true }).click();
    await ui.getByText(/상세 수집기 업데이트 적용 대기/).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await runtime?.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await browser.close();
  }
});
