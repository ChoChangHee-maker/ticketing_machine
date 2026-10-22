import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { clickNolRepeatedEntry, NOL_REPEAT_LEAD_MS, NOL_REPEAT_WINDOW_MS } from '../../server/nol-repeat.mjs';
import { fakeNolClock } from '../helpers/nol-clock.mjs';

let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });
const address = 'https://tickets.interpark.com/gates/ticket/999999';
async function fixture(html, fn) {
  const context = await browser.newContext();
  try {
    await context.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<meta charset="utf-8">' + html + '<script>window.clicks=[];document.addEventListener("click",e=>window.clicks.push({at:Date.now(),trusted:e.isTrusted}));</script>' }));
    const page = await context.newPage();
    await page.goto(address);
    await fn(page);
  } finally { await context.close(); }
}
test('예약 5초 전 시작·10초 구간과 8ms 목표 간격을 유지하고 첫 trusted 클릭에서 멈춘다', async () => {
  await fixture('<button disabled>남은시간 00:01</button>', async page => {
    const scheduledAt = Date.now() + NOL_REPEAT_LEAD_MS + 150;
    const result = await clickNolRepeatedEntry({ page, address, scheduledAt, onArmed: () => { void page.evaluate(() => setTimeout(() => { const button = document.querySelector('button'); button.disabled = false; button.textContent = '예매하기'; }, 350)); } });
    assert.equal(result.repeatStartsAt, scheduledAt - 5000);
    assert.equal(result.repeatEndsAt - result.repeatStartsAt, NOL_REPEAT_WINDOW_MS);
    assert.equal(result.requestedIntervalMs, 8);
    assert.equal(result.cadenceMode, 'cooperative');
    assert.equal(result.enabledDetection, 'mutation');
    assert.equal(result.measuredIntervals, result.inputAttempts - 1);
    assert.ok(result.inputAttempts > 1);
    assert.ok(result.clickedAt >= result.repeatStartsAt);
    assert.equal(result.trusted, true);
    assert.equal((await page.evaluate(() => window.clicks)).length, 1);
  });
});
test('활성 버튼도 클릭 구간 시작 전에는 입력하지 않는다', async () => {
  await fixture('<button>예매하기</button>', async page => {
    const scheduledAt = Date.now() + 5200;
    const result = await clickNolRepeatedEntry({ page, address, scheduledAt });
    assert.ok(result.clickedAt >= scheduledAt - 5000);
    assert.equal(result.inputAttempts, 1);
    assert.equal(result.enabledDetection, 'initial-scan');
  });
});
test('비활성 링크는 핸들러를 실행하지 않고 10초 구간이 지나면 멈춘다', async () => {
  await fixture('<a href="#bad" aria-disabled="true">예매하기</a>', async page => {
    await assert.rejects(clickNolRepeatedEntry({ page, address, scheduledAt: Date.now() - 4850 }), error => error.code === 'NOL_ENTRY_TIMEOUT' && error.timing.inputAttempts > 0);
    assert.deepEqual(await page.evaluate(() => window.clicks), []);
    assert.equal(page.url(), address);
  });
});
test('중지 요청 후에는 더 입력하지 않는다', async () => {
  await fixture('<button disabled>남은시간 00:01</button>', async page => {
    let stop = false;
    await assert.rejects(clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), onReady: () => { stop = true; }, guard: () => { if (stop) throw new Error('중지 요청'); } }), /중지 요청/);
    assert.deepEqual(await page.evaluate(() => window.clicks), []);
  });
});
for (const [label, html, code] of [
  ['보안문자', '<input name="captcha"><button>예매하기</button>', 'SECURITY'],
  ['접근 제한', '<p>비정상적인 접근</p><button>예매하기</button>', 'RESTRICTED'],
  ['대기열', '<div role="dialog">대기 순번 10000</div><button>예매하기</button>', 'QUEUE'],
  ['버튼 중복', '<button>예매하기</button><button>예매하기</button>', 'MULTIPLE'],
  ['결제', '<button>예매하기 결제</button>', 'UNSAFE'],
]) test(label + '에서는 반복 클릭하지 않는다', async () => {
  await fixture(html, async page => {
    await assert.rejects(clickNolRepeatedEntry({ page, address, scheduledAt: Date.now() }), error => error.code === 'NOL_ENTRY_' + code);
    assert.deepEqual(await page.evaluate(() => window.clicks), []);
  });
});
test('클릭 핸들러가 즉시 다음 화면으로 바뀌어도 추가 입력하지 않는다', async () => {
  await fixture('<button onclick="document.body.innerHTML=\'<button>결제</button>\'">예매하기</button>', async page => {
    const result = await clickNolRepeatedEntry({ page, address, scheduledAt: Date.now() });
    assert.equal(result.inputAttempts, 1);
    assert.equal(result.trusted, true);
    assert.equal((await page.evaluate(() => window.clicks)).length, 1);
  });
});

test('PC가 아니라 보정된 NOL 시각의 5초 전부터 입력한다', async () => {
  await fixture('<button>예매하기</button>', async page => {
    const clock = fakeNolClock(30000);
    const scheduledAt = clock.now() + 5200;
    const result = await clickNolRepeatedEntry({ page, address, scheduledAt, clock });
    assert.ok(result.clickedServerAt >= scheduledAt - 5000);
    assert.ok(result.clickedAt < scheduledAt - 20000);
    assert.equal(result.timeBasis, 'nol-http-date');
    assert.equal(result.inputAttempts, 1);
  });
});
test('입력 도중 나타난 보안 화면에서도 반복을 중단한다', async () => {
  await fixture('<button disabled>남은시간 00:01</button>', async page => {
    await assert.rejects(clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), onReady: () => { void page.evaluate(() => setTimeout(() => { document.body.insertAdjacentHTML('beforeend', '<input name="captcha">'); document.querySelector('button').disabled = false; document.querySelector('button').textContent = '예매하기'; }, 60)); } }), error => error.code === 'NOL_ENTRY_SECURITY');
    assert.deepEqual(await page.evaluate(() => window.clicks), []);
  });
});
test('버튼 위치를 다른 컨트롤이 가리면 해당 컨트롤을 클릭하지 않는다', async () => {
  await fixture('<button>예매하기</button><div style="position:fixed;inset:0;background:white">다른 화면</div>', async page => {
    await assert.rejects(clickNolRepeatedEntry({ page, address, scheduledAt: Date.now() }), error => error.code === 'NOL_ENTRY_OBSCURED');
    assert.deepEqual(await page.evaluate(() => window.clicks), []);
  });
});

test('입력 처리가 25ms 이상 지연되어도 겹치거나 밀린 입력을 쌓지 않는다', async () => {
  await fixture('<button disabled>남은시간 00:01</button>', async page => {
    const click = page.mouse.click.bind(page.mouse);
    let inFlight = 0, peak = 0;
    page.mouse.click = async (...args) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      try { await new Promise(resolve => setTimeout(resolve, 25)); return await click(...args); }
      finally { inFlight--; }
    };
    const result = await clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), onReady: () => { void page.evaluate(() => setTimeout(() => { const button = document.querySelector('button'); button.disabled = false; button.textContent = '예매하기'; }, 250)); } });
    assert.equal(peak, 1);
    assert.ok(result.maxInputIntervalMs >= 25);
    assert.ok(result.under10msPercent < 100);
    assert.equal((await page.evaluate(() => window.clicks)).length, 1);
  });
});
test('첫 비활성 입력 이후 중지해도 다음 입력을 보내지 않는다', async () => {
  await fixture('<button disabled>남은시간 00:01</button>', async page => {
    const click = page.mouse.click.bind(page.mouse);
    let attempts = 0, stopped = false;
    page.mouse.click = async (...args) => { attempts++; await click(...args); stopped = true; };
    await assert.rejects(clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), guard: () => { if (stopped) throw new Error('중지 요청'); } }), /중지 요청/);
    assert.equal(attempts, 1);
    assert.deepEqual(await page.evaluate(() => window.clicks), []);
  });
});
