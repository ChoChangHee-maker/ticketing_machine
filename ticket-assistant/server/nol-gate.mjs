import { isNolGateUrl } from '../shared/providers.mjs';
import { normalizeNolGateStatus } from '../shared/nol-gate.mjs';

// Read only the gate's heading and booking control; never navigate or click.
export function readNolGate() {
  const text = (document.body?.innerText || '').slice(0, 2000);
  const visible = el => Boolean(el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none');
  const controls = [...document.querySelectorAll('button,a,[role="button"],input[type="button"],input[type="submit"]')]
    .filter(el => visible(el) && /예매하기/.test(el.getAttribute('aria-label') || el.textContent || el.value || ''));
  const button = controls.length === 1 ? controls[0] : null;
  return {
    invalid: /정상적인 접근이 아닙니다|처음부터 다시 시작해주세요|비정상적인\s*접근|접속이\s*제한/.test(text),
    heading: (document.querySelector('h1,h2,[role="heading"]')?.textContent || '').trim().slice(0, 120),
    pageMessage: text.trim().slice(0, 300),
    buttonCount: controls.length,
    buttonText: button ? (button.getAttribute('aria-label') || button.textContent || button.value || '').trim().slice(0, 120) : '',
    buttonEnabled: Boolean(button && !button.closest(':disabled,[aria-disabled="true"],[data-disabled="true"]') && !/(?:^|\s)(disabled|is-disabled)(?:\s|$)/.test(button.className || '') && getComputedStyle(button).pointerEvents !== 'none'),
  };
}

export async function captureNolGate(context, address) {
  if (!isNolGateUrl(address)) throw new Error('NOL 공식 예매 게이트 URL을 입력해주세요.');
  const pages = context?.pages().filter(page => {
    if (page.isClosed()) return false;
    try { const value = new URL(page.url()); return value.hostname === 'tickets.interpark.com' && value.pathname.startsWith('/gates/'); }
    catch { return false; }
  }) || [];
  if (pages.length !== 1) throw new Error('확인할 NOL 게이트 탭을 하나만 열어주세요.');
  return pages[0].screenshot({ timeout: 3000 });
}

export async function inspectNolGate(context, address) {
  if (!isNolGateUrl(address)) throw new Error('NOL 공식 예매 게이트 URL을 입력해주세요.');
  const result = { status: 'closed', tabOpen: false, buttonEnabled: false, buttonText: '', checkedAt: new Date().toISOString(), message: 'NOL 연결 브라우저가 열려 있지 않습니다.' };
  if (!context) return result;
  const pages = context.pages().filter(page => !page.isClosed());
  result.gatePaths = pages.flatMap(page => {
    try { const value = new URL(page.url()); return value.hostname === 'tickets.interpark.com' && value.pathname.startsWith('/gates/') ? [{ path: value.pathname, hasFragment: Boolean(value.hash) }] : []; }
    catch { return []; }
  });
  const gatePages = pages.filter(page => isNolGateUrl(page.url()));
  const matches = gatePages.filter(page => new URL(page.url()).pathname === new URL(address).pathname);
  if (!matches.length) return normalizeNolGateStatus({ ...result, status: gatePages.length ? 'wrong_gate' : 'not_open', message: gatePages.length ? '다른 공연의 게이트가 열려 있습니다.' : '설정한 공연의 예매 게이트 탭이 없습니다. NOL 창에서 게이트를 열어주세요.' });
  if (matches.length > 1) return { ...result, status: 'multiple', tabOpen: true, message: '같은 공연의 게이트가 여러 개입니다. 사용할 탭 하나만 남겨주세요.' };
  const page = matches[0];
  const pageUrl = page.url();
  let timer;
  try {
    const observed = await Promise.race([
      page.evaluate(readNolGate),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('화면 응답을 기다리고 있습니다.')), 1500); }),
    ]);
    if (page.isClosed() || page.url() !== pageUrl) return { ...result, status: 'checking', message: '게이트 화면이 이동 중입니다. 다시 확인합니다.' };
    const status = observed.invalid ? 'invalid' : observed.buttonCount > 1 ? 'multiple_buttons' : !observed.buttonCount ? 'loading' : observed.buttonEnabled ? 'ready' : 'waiting';
    const messages = { invalid: '게이트 주소는 열렸지만 사이트가 진입을 거부했습니다. 공연 상세에서 다시 진입해주세요.', multiple_buttons: '예매하기 버튼이 여러 개여서 직접 화면 확인이 필요합니다.', loading: '게이트 탭은 열렸지만 예매하기 버튼을 아직 확인하지 못했습니다.', ready: '게이트 열림 · 예매하기 버튼 활성화됨', waiting: '게이트 열림 · 예매하기 버튼 비활성 (오픈 대기)' };
    return normalizeNolGateStatus({ ...result, ...observed, status, tabOpen: true, message: messages[status], checkedAt: new Date().toISOString() });
  } catch (error) {
    return { ...result, status: 'checking', tabOpen: !page.isClosed(), message: error.message };
  } finally { clearTimeout(timer); }
}

export async function openNolGate(context, address) {
  if (!isNolGateUrl(address)) throw new Error('NOL 공식 예매 게이트 URL을 입력해주세요.');
  if (!context) throw new Error('NOL 로그인 브라우저를 먼저 연결해주세요.');
  const matches = context.pages().filter(page => !page.isClosed() && isNolGateUrl(page.url()) && new URL(page.url()).pathname === new URL(address).pathname);
  if (matches.length > 1) throw new Error('같은 공연의 게이트 탭 하나만 남겨주세요.');
  const page = matches[0] || await context.newPage();
  if (!matches.length) await page.goto(address, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.bringToFront();
  const deadline = Date.now() + 5000;
  let result;
  do {
    result = await inspectNolGate(context, address);
    if (!['loading', 'checking'].includes(result.status)) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  } while (Date.now() < deadline);
  return result;
}
