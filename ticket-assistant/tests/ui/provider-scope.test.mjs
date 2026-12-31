import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import express from 'express';
import { chromium } from 'playwright';
import { createApp } from '../../server/app.mjs';
import { defaultPreferences, validatePreferences } from '../../shared/model.mjs';
import { fakeNolClock } from '../helpers/nol-clock.mjs';

async function fixture(saved, fn) {
  const browser = await chromium.launch({ headless: true });
  const opened = [];
  const browsers = {
    sessions: new Map([['melon', { context: {} }]]),
    snapshot: () => ({ melon: { status: 'verified' } }),
    check: async () => ({ status: 'verified' }),
    open: async id => { opened.push(id); return { status: 'verified' }; }, close: async () => {},
    schedule: async (id, { url, date }) => ({ provider: id, url, date, sessions: [{ time: '19:00', casting: '테스트 출연진' }] }),
  };
  let current = saved;
  const runtime = createApp({ browsers, nolClock: fakeNolClock(), load: async () => current, save: async value => (current = validatePreferences(value)), inspect: async ({ id, url }) => ({ provider: id, url, title: '새 멜론 공연', venueId: 'blue-square-woori' }) });
  runtime.app.use(express.static(fileURLToPath(new URL('../../dist', import.meta.url))));
  const proxy = express();
  proxy.use('/api', (req, _res, next) => { req.headers.origin = 'http://127.0.0.1:5174'; next(); });
  proxy.use(runtime.app);
  const server = proxy.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.getByRole('button', { name: '저장 설정 불러오기', exact: true }).waitFor();
    await fn({ page, runtime, opened, saved: () => current });
    assert.deepEqual(errors, []);
  } finally {
    await runtime.close();
    await new Promise(resolve => server.close(resolve));
    await browser.close();
  }
}

test('시작·새로고침은 공연명 공란·미선택이며 저장값은 명시적으로만 불러온다', { timeout: 30000 }, async () => {
  await fixture({ ...defaultPreferences(), title: '2026 플레이오프 1차전 삼성 vs KIA', selected: ['nol'], urls: { nol: 'https://tickets.interpark.com/gates/ticket/26014431' } }, async ({ page, saved, opened }) => {
    const title = page.getByRole('textbox', { name: /공연 이름/ });
    assert.equal(await title.inputValue(), '');
    assert.equal(await page.locator('.provider-card.chosen').count(), 0);
    assert.equal(await page.getByLabel('예매 실행 시간 (한국 시간)', { exact: true }).inputValue(), '');
    assert.deepEqual(opened, []);
    await page.getByRole('button', { name: '저장 설정 불러오기', exact: true }).click();
    await page.getByRole('button', { name: 'NOL 게이트 예약 대기', exact: true }).waitFor();
    assert.equal(await title.inputValue(), '2026 플레이오프 1차전 삼성 vs KIA');
    await page.reload();
    await page.getByRole('button', { name: '저장 설정 불러오기', exact: true }).waitFor();
    assert.equal(await title.inputValue(), '');
    assert.equal(await page.locator('.provider-card.chosen').count(), 0);
    await page.getByRole('button', { name: '설정 초기화', exact: true }).click();
    await page.getByText(/공연·티켓처·좌석·예약 설정을 초기화했습니다/).waitFor();
    assert.deepEqual(saved(), defaultPreferences());
    assert.deepEqual(opened, []);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  });
});

test('멜론 단독 예약은 기존 좌석과 숨은 NOL 주소 없이도 접수된다', { timeout: 30000 }, async () => {
  const url = 'https://ticket.melon.com/performance/index.htm?prodId=213984';
  await fixture({ ...defaultPreferences(), selected: ['melon'], title: '레베카', date: '2099-12-25', time: '19:00', quantity: 2, adjacent: false, scheduledAt: '2099-10-28T12:00:01', urls: { melon: url, nol: 'https://tickets.interpark.com/gates/ticket/26014431' }, venues: { melon: 'blue-square-woori' }, seatPreferences: { melon: { url, venueId: 'blue-square-woori', layoutRevision: 1, date: '', time: '', seats: Array.from({ length: 16 }, (_, index) => ({ zone: '1층', row: '1', number: index + 16 })) } } }, async ({ page, runtime }) => {
    await page.getByRole('button', { name: '저장 설정 불러오기', exact: true }).click();
    await page.getByText('19:00 회차 정보', { exact: false }).waitFor();
    const start = page.getByRole('button', { name: '예약 실행 대기', exact: true });
    await page.waitForFunction(() => !document.querySelector('.run-button').disabled);
    assert.equal(await start.isEnabled(), true);
    assert.equal(await page.locator('.run-blocker').count(), 0);
    assert.equal(await page.locator('.provider-seat-map').count(), 0);
    assert.doesNotMatch(await page.locator('.summary-panel').innerText(), /선호 좌석/);
    await mkdir('.local/audit', { recursive: true });
    await page.screenshot({ path: '.local/audit/melon-provider-scope-ready.png', fullPage: true });
    await start.click();
    await page.getByText('예약 시간까지 대기', { exact: true }).waitFor();
    assert.equal(runtime.runner.state.status, 'scheduled');
    assert.deepEqual(runtime.runner.config.selected, ['melon']);
    assert.equal(runtime.runner.config.urls.nol, undefined);
    assert.deepEqual(runtime.runner.config.seatPreferences, {});
    assert.equal(runtime.runner.state.jobs.nol, undefined);
  });
});

test('공연 URL 변경 시 이전 공연명을 지우고 초기화 뒤 늦은 확인 결과를 무시한다', { timeout: 30000 }, async () => {
  await fixture({ ...defaultPreferences(), selected: ['melon'], title: '이전 공연', urls: { melon: 'https://ticket.melon.com/performance/index.htm?prodId=1' } }, async ({ page }) => {
    await page.getByRole('button', { name: '저장 설정 불러오기', exact: true }).click();
    const url = page.getByLabel('멜론티켓 공연 URL');
    const title = page.getByRole('textbox', { name: /공연 이름/ });
    await url.fill('https://ticket.melon.com/performance/index.htm?prodId=2');
    assert.equal(await title.inputValue(), '');
    await url.press('Tab');
    await page.waitForFunction(() => document.querySelector('input[maxlength="100"]').value === '새 멜론 공연');
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await page.route('**/api/providers/melon/performance/inspect', async route => {
      await pending;
      await route.fulfill({ json: { title: '늦게 도착한 이전 공연', venueId: 'blue-square-woori', url: 'https://ticket.melon.com/performance/index.htm?prodId=3' } });
    });
    const request = page.waitForRequest('**/api/providers/melon/performance/inspect');
    await url.fill('https://ticket.melon.com/performance/index.htm?prodId=3');
    await url.press('Tab');
    await request;
    await page.getByRole('button', { name: '설정 초기화', exact: true }).click();
    await page.getByText(/공연·티켓처·좌석·예약 설정을 초기화했습니다/).waitFor();
    const response = page.waitForResponse('**/api/providers/melon/performance/inspect');
    release();
    await response;
    assert.equal(await title.inputValue(), '');
    assert.equal(await page.locator('.provider-card.chosen').count(), 0);
  });
});

test('회차 조회 도중 날짜를 바꿔도 이전 조회 종료 뒤 새 날짜를 읽고 실행이 가능해진다', { timeout: 30000 }, async () => {
  await fixture({ ...defaultPreferences(), selected: ['melon'], date: '2099-12-25', time: '19:00', zones: 'A구역', urls: { melon: 'https://ticket.melon.com/performance/index.htm?prodId=1' } }, async ({ page }) => {
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const dates = [];
    await page.route('**/api/providers/melon/performance/schedule', async route => {
      const { url, date } = route.request().postDataJSON();
      dates.push(date);
      if (dates.length === 1) await pending;
      await route.fulfill({ json: { provider: 'melon', url, date, sessions: [{ time: '19:00' }] } });
    });
    const requested = page.waitForRequest('**/api/providers/melon/performance/schedule');
    await page.getByRole('button', { name: '저장 설정 불러오기', exact: true }).click();
    await requested;
    await page.getByLabel('관람 날짜', { exact: true }).fill('2099-12-26');
    release();
    await page.waitForFunction(() => Boolean(document.querySelector('select option[value="19:00"]')));
    await page.getByLabel('관람 회차', { exact: true }).selectOption('19:00');
    assert.deepEqual(dates, ['2099-12-25', '2099-12-26']);
    assert.equal(await page.getByRole('button', { name: '예매창 열기', exact: true }).isEnabled(), true);
  });
});
