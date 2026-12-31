import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { chromium } from 'playwright';
import { createApp } from '../../server/app.mjs';
import { defaultPreferences, validatePreferences } from '../../shared/model.mjs';
import { PROVIDERS } from '../../shared/providers.mjs';

test('공연 주소에서 공연장을 찾아 기준 좌석을 선택·저장하고 모바일에서도 조작한다', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  let runtime, server, ui;
  try {
    let saved = {
      ...defaultPreferences(), selected: PROVIDERS.map(provider => provider.id), date: '2099-10-17', time: '19:00',
      urls: Object.fromEntries(PROVIDERS.map(provider => [provider.id, provider.home])),
    };
    const suppliedBrowsers = {
      sessions: new Map(),
      snapshot: () => Object.fromEntries(PROVIDERS.map(provider => [provider.id, { status: 'verified' }])),
      check: async () => ({ status: 'verified' }), close: async () => {},
      schedule: async (id, { url, date }) => ({ provider: id, url, date, checkedAt: '2099-10-17T10:00:00.000Z', sessions: [{ time: '19:00', casting: `${id} 출연진`, availability: [] }] }),
    };
    runtime = createApp({
      browsers: suppliedBrowsers,
      load: async () => saved,
      save: async input => { saved = validatePreferences(input); return saved; },
      inspect: async ({ id, url }) => ({ title: `${id} 테스트 공연`, venue: '블루스퀘어 우리은행홀', venueId: 'blue-square-woori', url, finalUrl: url, provider: PROVIDERS.find(provider => provider.id === id).name, host: new URL(url).hostname, checkedAt: '2099-10-17T10:00:00.000Z', complete: true }),
    });
    runtime.app.use(express.static(fileURLToPath(new URL('../../dist', import.meta.url))));
    const proxy = express();
    proxy.use('/api', (req, _res, next) => { req.headers.origin = 'http://127.0.0.1:5174'; next(); });
    proxy.use(runtime.app);
    server = proxy.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    ui = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    const page = await ui.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    page.setDefaultTimeout(10000);
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.getByRole('button', { name: '저장 설정 불러오기', exact: true }).click();
    await page.getByRole('heading', { name: '공연장 좌석도에서 선택' }).waitFor();
    await page.waitForFunction(() => document.querySelector('select option[value="19:00"]'));
    assert.equal(await page.getByLabel('관람 회차', { exact: true }).evaluate(element => element.tagName), 'SELECT');
    assert.match(await page.locator('.casting-card').innerText(), /19:00[\s\S]*yes24 출연진/);
    assert.equal(await page.locator('.provider-seat-map').count(), 4);

    const yes24Url = page.getByLabel('YES24 공연 URL');
    await yes24Url.fill('https://ticket.yes24.com/performance/index.htm?prodId=214');
    await yes24Url.press('Tab');
    const yes24 = page.locator('.provider-seat-map').filter({ has: page.getByLabel('YES24 공연장 직접 선택') });
    const yes24Proof = yes24.locator('.performance-proof');
    await yes24Proof.getByText('공연 정보 확인 완료').waitFor();
    assert.match(await yes24Proof.innerText(), /yes24 테스트 공연[\s\S]*블루스퀘어 우리은행홀[\s\S]*ticket\.yes24\.com/);
    await page.getByLabel('관람 회차', { exact: true }).selectOption('19:00');

    for (const [index, provider] of PROVIDERS.filter(provider => !provider.entryOnly).entries()) {
      const card = page.locator('.provider-seat-map').nth(index);
      await card.getByRole('button', { name: /공연 정보 (?:다시 )?확인/ }).click();
      const seat = card.getByRole('button', { name: '1층 1열 8번', exact: true });
      await seat.waitFor();
      await seat.click();
      assert.equal(await seat.getAttribute('aria-pressed'), 'true', provider.name);
      assert.match(await card.locator('.seat-map-heading').innerText(), /블루스퀘어 우리은행홀/);
    }

    await yes24.getByRole('button', { name: '1열', exact: true }).click();
    assert.ok(await yes24.locator('.diagram-seat[aria-pressed="true"]').count() > 20);
    await yes24.getByRole('button', { name: '1열', exact: true }).click();
    assert.equal(await yes24.locator('.diagram-seat[aria-pressed="true"]').count(), 0);
    await yes24.getByRole('button', { name: '1층 1열 8번', exact: true }).click();

    await page.getByRole('button', { name: '설정 저장', exact: true }).click();
    await page.getByText('이 PC에 예매 설정을 저장했습니다.').waitFor();
    assert.equal(saved.seatPreferences.yes24.seats.length, 1);
    assert.equal(saved.seatPreferences.nol.seats.length, 1);
    assert.equal(saved.venues.yes24, 'blue-square-woori');
    assert.equal(await page.getByRole('button', { name: '좌석 선택 실행' }).isEnabled(), true);

    await mkdir('.local/audit', { recursive: true });
    await yes24.scrollIntoViewIfNeeded();
    await page.screenshot({ path: '.local/audit/venue-map-desktop.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await yes24.getByRole('button', { name: '1층 1열 8번', exact: true }).focus();
    await page.keyboard.press('Enter');
    assert.equal(await yes24.locator('.diagram-seat[aria-pressed="true"]').count(), 0);
    await page.screenshot({ path: '.local/audit/venue-map-mobile.png' });

    await page.reload();
    await page.getByRole('button', { name: '저장 설정 불러오기', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.provider-seat-map .chosen-seats'));
    assert.match(await yes24.locator('.chosen-seats').innerText(), /1석/);
    await page.getByLabel('관람 날짜', { exact: true }).fill('2099-10-18');
    await page.waitForFunction(() => document.querySelector('select option[value="19:00"]'));
    await page.getByLabel('관람 회차', { exact: true }).selectOption('19:00');
    assert.equal(await page.getByRole('button', { name: '좌석 선택 실행' }).isEnabled(), true);

    await page.getByLabel('YES24 공연 URL').fill('https://ticket.yes24.com/performance/index.htm?prodId=999');
    assert.equal(await yes24.locator('.seat-diagram').count(), 0);
    assert.equal(await page.getByRole('button', { name: '좌석 선택 실행' }).isEnabled(), false);
    await yes24.getByLabel('YES24 공연장 직접 선택').selectOption('klarts-bbch');
    const changedSeat = yes24.getByRole('button', { name: '1층 A열 6번', exact: true });
    await changedSeat.click();
    assert.match(await yes24.locator('.chosen-seats').innerText(), /1층 A열 6번/);
    await yes24.getByLabel('YES24 공연장 직접 선택').selectOption('dcube-theater');
    assert.equal(await yes24.getByLabel('YES24 공연장 직접 선택').inputValue(), 'dcube-theater');
    assert.equal(await yes24.locator('.diagram-seat').count(), 710);
    assert.equal(await yes24.locator('.diagram-seat-pit').count(), 30);
    const pit = yes24.getByRole('button', { name: '1층 OP석 A열 1번', exact: true });
    await pit.click();
    assert.equal(await pit.getAttribute('aria-pressed'), 'true');
    assert.match(await yes24.locator('.chosen-seats').innerText(), /1층 OP석 A열 1번/);
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/api/settings') && response.request().method() === 'POST'),
      page.getByRole('button', { name: '설정 저장', exact: true }).click(),
    ]);
    assert.deepEqual(saved.seatPreferences.yes24.seats, [{ zone: '1층 OP', row: 'A', number: 1 }]);
    assert.ok(await yes24.locator('.diagram-reference').count() > 0);
    await yes24.getByRole('tab', { name: '2층' }).click();
    assert.equal(await yes24.locator('.diagram-seat').count(), 510);
    await page.getByText('구역·열 직접 입력', { exact: true }).click();
    await page.getByRole('button', { name: 'OP석 추가', exact: true }).click();
    assert.match(await page.getByLabel('선호 구역').inputValue(), /OP석/);
    assert.deepEqual(errors, []);
  } finally {
    if (runtime) await runtime.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await ui?.close();
    await browser.close();
  }
});
