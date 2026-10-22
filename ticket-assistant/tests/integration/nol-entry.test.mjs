import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { clickNolEntry } from '../../server/nol-entry.mjs';

let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });
const address = 'https://tickets.interpark.com/gates/ticket/999999';
async function fixture(html, fn) {
  const context = await browser.newContext();
  let loads = 0;
  try {
    await context.route('**/*', route => { loads++; return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<meta charset="utf-8">' + html + '<script>window.clicks=[];document.addEventListener("click",e=>window.clicks.push({at:Date.now(),trusted:e.isTrusted}))</script>' }); });
    const page = await context.newPage();
    await page.goto(address);
    await fn(page, () => loads);
  } finally { await context.close(); }
}

test('DOM이 교체되고 카운트다운이 활성 예매하기로 바뀌면 trusted 클릭을 한 번만 보낸다', async () => {
  await fixture('<div id="gate"><button disabled>남은시간 00:01</button></div>', async (page, loads) => {
    const result = await clickNolEntry({ page, address, notBefore: Date.now(), deadline: Date.now() + 2500, onArmed: () => { void page.evaluate(() => { document.querySelector('#gate').innerHTML = '<button>예매하기</button>'; }); } });
    assert.equal(result.trusted, true);
    assert.ok(result.clickedAt >= result.enabledAt);
    assert.ok(result.activationToClickMs >= 0);
    assert.equal((await page.evaluate(() => window.clicks)).length, 1);
    assert.equal(loads(), 1);
  });
});

test('버튼이 일찍 활성화되어도 지정 시각 전에는 클릭하지 않는다', async () => {
  await fixture('<button>예매하기</button>', async page => {
    const at = Date.now() + 250;
    const result = await clickNolEntry({ page, address, notBefore: at, deadline: at + 2000 });
    assert.ok(result.clickedAt >= at);
    assert.equal((await page.evaluate(() => window.clicks)).length, 1);
  });
});

test('활성화 대기 중 중지한 뒤에는 버튼이 열려도 클릭하지 않는다', async () => {
  await fixture('<button disabled>남은시간 00:01</button>', async page => {
    let stopped = false;
    const result = clickNolEntry({ page, address, notBefore: Date.now(), deadline: Date.now() + 2000, onArmed: () => { stopped = true; }, guard: () => { if (stopped) throw new Error('중지 요청'); } });
    await assert.rejects(result, /중지 요청/);
    await page.locator('button').evaluate(button => { button.disabled = false; button.textContent = '예매하기'; });
    assert.deepEqual(await page.evaluate(() => window.clicks), []);
  });
});

for (const [name, html, code] of [
  ['보안문자', '<input name="captcha"><button>예매하기</button>', 'NOL_ENTRY_SECURITY'],
  ['접근 제한', '<p>비정상적인 접근으로 접속이 제한되었습니다.</p><button>예매하기</button>', 'NOL_ENTRY_RESTRICTED'],
  ['공식 대기열', '<div role="dialog">대기 순번 10000</div><button>예매하기</button>', 'NOL_ENTRY_QUEUE'],
  ['중복 버튼', '<button>예매하기</button><button>예매하기</button>', 'NOL_ENTRY_MULTIPLE'],
]) test(name + ' 화면에서는 입력을 보내지 않는다', async () => {
  await fixture(html, async page => {
    await assert.rejects(clickNolEntry({ page, address, notBefore: Date.now(), deadline: Date.now() + 1500 }), error => error.code === code);
    assert.deepEqual(await page.evaluate(() => window.clicks), []);
  });
});

test('끝까지 비활성이면 제한 시간 후 클릭 없이 멈춘다', async () => {
  await fixture('<button disabled>예매하기</button>', async page => {
    await assert.rejects(clickNolEntry({ page, address, notBefore: Date.now(), deadline: Date.now() + 150 }), error => error.code === 'NOL_ENTRY_TIMEOUT');
    assert.deepEqual(await page.evaluate(() => window.clicks), []);
  });
});
