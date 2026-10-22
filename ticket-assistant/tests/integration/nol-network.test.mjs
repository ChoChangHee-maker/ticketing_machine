import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { observeNolNetwork, sanitizeNolNetwork, classifyNolRequest, isNolNetworkHost } from '../../server/nol-network.mjs';
import { clickNolRepeatedEntry } from '../../server/nol-repeat.mjs';
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });
const address = 'https://tickets.interpark.com/gates/ticket/999999';
test('클릭 뒤 정상 요청·응답·대기열 문구를 관찰하고 인증 정보는 기록하지 않는다', async () => {
  const context = await browser.newContext();
  try {
    let posts = 0;
    await context.route('**/*', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/normal-booking') {
        posts++;
        await new Promise(resolve => setTimeout(resolve, 40));
        return route.fulfill({ contentType: 'application/json', body: '{"private-response":"secret"}' });
      }
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<meta charset="utf-8"><button onclick="fetch(\'/normal-booking?token=private-token\',{method:\'POST\',body:\'private-body\'}).then(()=>document.body.innerHTML=\'<h1>대기 순번 12000</h1>\')">예매하기</button>' });
    });
    const page = await context.newPage();
    await page.goto(address);
    const observer = observeNolNetwork(page, { observationMs: 700 });
    const timing = await clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), onReady: observer.begin });
    const result = await observer.finish(timing);
    assert.equal(posts, 1);
    assert.equal(result.requests.length, 1);
    assert.equal(result.requests[0].method, 'POST');
    assert.equal(result.requests[0].status, 200);
    assert.ok(result.requests[0].clickToRequestObservedMs >= 0);
    assert.ok(result.requests[0].clickToResponseObservedMs >= 0);
    // Route-fulfilled fixtures have no real wire timing: don't invent TTFB.
    assert.equal(result.requests[0].ttfbMs, undefined);
    assert.ok(result.clickToQueueObservedMs >= 0);
    assert.equal(result.windowComplete, true);
    assert.ok(result.observationMs >= 700);
    assert.equal(result.requests[0].pageScope, 'gate');
    assert.equal(result.requests[0].phase, 'after-click');
    assert.equal(JSON.stringify(result).includes('private-'), false);
  } finally { await context.close(); }
});
test('팝업의 첫 문서 요청과 응답도 관찰한다', async () => {
  const context = await browser.newContext();
  try {
    await context.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<meta charset="utf-8">' + (new URL(route.request().url()).pathname === '/popup' ? '<h1>접속 대기 중</h1>' : '<button onclick="window.open(\'/popup?token=private-popup\')">예매하기</button>') }));
    const page = await context.newPage();
    await page.goto(address);
    const observer = observeNolNetwork(page, { observationMs: 700 });
    const timing = await clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), onReady: observer.begin });
    const result = await observer.finish(timing);
    assert.ok(result.requests.some(row => row.resourceType === 'document' && row.status === 200));
    assert.ok(result.requests.some(row => row.pageScope === 'popup'));
    assert.ok(result.clickToQueueObservedMs >= 0);
    assert.equal(JSON.stringify(result).includes('private-'), false);
  } finally { await context.close(); }
});
test('다른 탭의 같은 도메인 요청은 실행 기록에 섞지 않는다', async () => {
  const context = await browser.newContext();
  try {
    await context.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<button>test</button>' }));
    const page = await context.newPage(), other = await context.newPage();
    await page.goto(address);
    await other.goto('https://tickets.interpark.com/unrelated');
    const observer = observeNolNetwork(page, { observationMs: 20 });
    observer.begin();
    await other.evaluate(() => fetch('/unrelated-data?token=private-token'));
    const result = await observer.finish({ clickedAt: Date.now() });
    assert.equal(result.requests.length, 0);
  } finally { await context.close(); }
});
test('저장 필터는 허용 도메인·숫자 타이밍 외의 필드를 버린다', () => {
  const result = sanitizeNolNetwork({ requests: [{ host: 'tickets.interpark.com', resourceType: 'fetch', method: 'POST', url: 'private-url', headers: 'private-headers', status: 200, requestStartedAt: 1000 }, { host: 'evil.example', resourceType: 'xhr', method: 'GET' }] });
  assert.equal(result.requests.length, 1);
  assert.equal(JSON.stringify(result).includes('private-'), false);
});

test('대기 화면을 먼저 발견해도 뒤따르는 대기열 후보 요청을 끝까지 관찰한다', async () => {
  const context = await browser.newContext();
  try {
    let posts = 0;
    await context.route('**/*', route => {
      if (new URL(route.request().url()).pathname === '/waiting/api/line-up') {
        posts++;
        return route.fulfill({ contentType: 'application/json', body: '{"private-response":"secret"}' });
      }
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<meta charset="utf-8"><button onclick="document.body.innerHTML=\'<p>접속 인원이 많아 대기 중입니다.</p>\';setTimeout(()=>fetch(\'https://waiting-api.interpark.com/waiting/api/line-up?token=private-token\',{method:\'POST\',body:\'private-body\'}),200)">예매하기</button>' });
    });
    const page = await context.newPage();
    await page.goto(address);
    const observer = observeNolNetwork(page, { observationMs: 500 });
    const timing = await clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), onReady: observer.begin });
    const result = await observer.finish(timing);
    assert.equal(posts, 1);
    assert.ok(result.clickToQueueObservedMs < 200);
    assert.equal(result.requests[0].role, 'queue-candidate');
    assert.equal(result.schemaVersion, 2);
    assert.equal(result.windowComplete, true);
    assert.equal(JSON.stringify(result).includes('private-'), false);
    assert.deepEqual(await page.evaluate(() => Object.keys(window).filter(key => key.startsWith('__ticketNolQueue_'))), []);
  } finally { await context.close(); }
});

test('DOM 변경으로 생긴 대기 문구는 조회 주기와 별개로 브라우저에서 감지한다', async () => {
  const context = await browser.newContext();
  try {
    await context.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<meta charset="utf-8"><button>예매하기</button>' }));
    const page = await context.newPage();
    await page.goto(address);
    const observer = observeNolNetwork(page, { observationMs: 350 });
    const timing = await clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), onReady: observer.begin });
    const finishing = observer.finish(timing);
    await page.waitForFunction(() => Object.keys(window).some(key => key.startsWith('__ticketNolQueue_')));
    const appearedAt = await page.evaluate(() => { document.body.innerHTML = '<p>나의 대기순서 35041</p>'; return Date.now(); });
    const result = await finishing;
    assert.equal(result.queueDetection, 'mutation');
    assert.ok(result.queueObservedAt >= appearedAt);
    assert.equal(result.requests.length, 0);
  } finally { await context.close(); }
});

test('진단 경로는 고정 분류만 남기고 위장 도메인과 임의 문자열은 거부한다', () => {
  assert.equal(classifyNolRequest('/waiting/api/line-up', 'fetch'), 'queue-candidate');
  assert.equal(classifyNolRequest('/gates/ticket/999999', 'document'), 'gate-document');
  assert.equal(classifyNolRequest('/book/entry/private-token', 'document'), 'booking-candidate');
  assert.equal(isNolNetworkHost('interpark.com.evil.example'), false);
  assert.equal(isNolNetworkHost('evilinterpark.com'), false);
  const result = sanitizeNolNetwork({ schemaVersion: 2, queueDetection: 'private-token', requests: [{ id: 1, host: 'tickets.interpark.com', resourceType: 'script', role: 'queue-candidate', phase: 'after-click', pageScope: 'gate', url: 'private-token', path: '/private-token' }, { host: 'interpark.com.evil.example', resourceType: 'fetch' }, { host: 'tickets.interpark.com', resourceType: 'fetch', role: 'private-role', pageScope: 'private-scope' }] });
  assert.equal(result.requests.length, 2);
  assert.equal(result.requests[0].role, 'queue-candidate');
  assert.equal(JSON.stringify(result).includes('private-'), false);
});
