import { randomUUID } from 'node:crypto';

// Runs in the existing gate. It only observes normal enabled/visible controls;
// the eventual input still uses Playwright's regular, trusted click.
export function watchNolEntry({ key, binding, path, notBefore, deadline }) {
  return new Promise((resolve, reject) => {
    let observer, fallback, opening, expiry, target;
    const timing = { observerArmedAt: Date.now() };
    let settled = false;
    const visible = el => Boolean(el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none');
    const name = el => (el.getAttribute('aria-label') || el.textContent || el.value || '').replace(/\s+/g, ' ').trim();
    const disconnect = () => { observer?.disconnect(); clearInterval(fallback); clearTimeout(opening); clearTimeout(expiry); };
    const clicked = event => {
      if (!target || !event.composedPath().includes(target) || !event.isTrusted || timing.clickedAt) return;
      timing.clickedAt = Date.now();
      timing.activationToClickMs = performance.now() - timing.enabledPerf;
      timing.trusted = true;
      void window[binding]({ ...timing, type: 'clicked', buttonText: name(target).slice(0, 120) }).catch(() => {});
    };
    const fail = code => {
      disconnect();
      if (!settled) { settled = true; reject(new Error(code)); }
    };
    window[key] = {
      cancel: () => fail('NOL_ENTRY_CANCELLED'),
      dispose: () => { disconnect(); document.removeEventListener('click', clicked, true); delete window[key]; },
    };
    document.addEventListener('click', clicked, true);
    const check = () => {
      if (settled) return;
      if (location.origin !== 'https://tickets.interpark.com' || location.pathname !== path) return fail('NOL_ENTRY_MOVED');
      const text = document.body?.innerText || '';
      if (/비정상적인\s*접근|restricted\s+access\s+to\s+service|정상적인\s*접근이\s*아닙니다/i.test(text)) return fail('NOL_ENTRY_RESTRICTED');
      if ([...document.querySelectorAll('input[type="password"],input[id*="captcha" i],input[name*="captcha" i],iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="challenges.cloudflare.com"],input[placeholder*="보안문자"],input[aria-label*="보안문자"]')].some(visible)) return fail('NOL_ENTRY_SECURITY');
      if ([...document.querySelectorAll('[id*="netfunnel" i],[id*="waiting" i],[class*="queue" i],[role="dialog"]')].some(el => visible(el) && /접속\s*대기|대기\s*(순서|순번|인원)|예상\s*대기\s*시간/.test(el.innerText || ''))) return fail('NOL_ENTRY_QUEUE');
      const candidates = [...document.querySelectorAll('button,a,[role="button"],input[type="button"],input[type="submit"]')].filter(el => visible(el) && /예매하기/.test(name(el)));
      if (candidates.length > 1) return fail('NOL_ENTRY_MULTIPLE');
      const button = candidates[0];
      if (!button || button.matches(':disabled') || button.closest('[aria-disabled="true"],[data-disabled="true"],[inert]') || /(?:^|\s)(disabled|is-disabled)(?:\s|$)/i.test(button.className || '') || getComputedStyle(button).pointerEvents === 'none') {
        target = null;
        delete timing.enabledAt;
        delete timing.enabledPerf;
        return;
      }
      if (/결제|구매\s*확정|동의|약관|checkout/i.test(name(button))) return fail('NOL_ENTRY_UNSAFE');
      if (target !== button) {
        target = button;
        timing.enabledAt = Date.now();
        timing.enabledPerf = performance.now();
      }
      if (Date.now() < notBefore) return;
      if (Date.now() > deadline) return fail('NOL_ENTRY_TIMEOUT');
      settled = true;
      disconnect();
      resolve(button);
    };
    observer = new MutationObserver(check);
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    fallback = setInterval(check, 100); // CSS-only changes; mutations are handled immediately.
    opening = setTimeout(check, Math.max(0, notBefore - Date.now()));
    expiry = setTimeout(() => fail('NOL_ENTRY_TIMEOUT'), Math.max(1, deadline - Date.now()));
    void window[binding]({ type: 'armed', observerArmedAt: timing.observerArmedAt }).catch(() => {});
    check();
  });
}

const messages = {
  NOL_ENTRY_CANCELLED: 'NOL 게이트 감시를 중지했습니다.',
  NOL_ENTRY_MOVED: '게이트 화면이 이동하여 자동 클릭을 멈췄습니다.',
  NOL_ENTRY_RESTRICTED: '접근 제한 화면이 나타나 자동 클릭을 멈췄습니다.',
  NOL_ENTRY_SECURITY: '로그인 또는 보안 확인이 필요하여 자동 클릭을 멈췄습니다.',
  NOL_ENTRY_QUEUE: '공식 대기열에 진입하여 추가 클릭 없이 멈췄습니다.',
  NOL_ENTRY_MULTIPLE: '예매하기 버튼이 여러 개입니다. 현재 화면을 직접 확인해주세요.',
  NOL_ENTRY_UNSAFE: '동의 또는 결제 단계여서 자동 클릭을 멈췄습니다.',
  NOL_ENTRY_TIMEOUT: '제한 시간 안에 활성 예매하기 버튼을 확인하지 못했습니다.',
};

export async function clickNolEntry({ page, address, notBefore, deadline, guard = () => {}, onArmed = () => {}, onReady = () => {} }) {
  const key = '__ticketNol_' + randomUUID().replaceAll('-', '');
  const binding = key + '_timing';
  let handle, disposable, watchdog, cancellation, observation = {}, clickAttemptAt;
  let receiveClick;
  const receipt = new Promise(resolve => { receiveClick = resolve; });
  const timing = () => ({ observerArmedAt: observation.observerArmedAt, enabledAt: observation.enabledAt, clickAttemptAt, clickedAt: observation.clickedAt, activationToClickMs: observation.activationToClickMs === undefined ? undefined : Math.round(observation.activationToClickMs * 100) / 100, scheduledToClickMs: observation.clickedAt === undefined ? undefined : observation.clickedAt - notBefore, trusted: observation.trusted === true });
  try {
    disposable = await page.exposeBinding(binding, (source, value) => {
      if (source.page !== page || source.frame !== page.mainFrame() || !value || typeof value !== 'object') return;
      if (value.type === 'armed') { observation.observerArmedAt = value.observerArmedAt; onArmed(value.observerArmedAt); }
      if (value.type === 'clicked' && value.trusted === true && Number.isFinite(value.clickedAt) && Number.isFinite(value.enabledAt) && value.clickedAt >= value.enabledAt && Number.isFinite(value.activationToClickMs) && value.activationToClickMs >= 0) { observation = value; receiveClick(); }
    });
    const ready = page.evaluateHandle(watchNolEntry, { key, binding, path: new URL(address).pathname, notBefore, deadline });
    // A stop request does not have to wait for the page-side opening deadline.
    watchdog = setInterval(() => {
      if (cancellation) return;
      try { guard(); } catch (error) { cancellation = error; void page.evaluate(key => window[key]?.cancel(), key).catch(() => {}); }
    }, 25);
    handle = await ready;
    if (cancellation) throw cancellation;
    guard();
    const button = handle.asElement();
    if (!button) throw new Error('NOL_ENTRY_MOVED');
    onReady();
    clickAttemptAt = Date.now();
    await button.click({ timeout: Math.max(1, Math.min(1500, deadline - Date.now())), noWaitAfter: true });
    // This wait is AFTER the input, solely to receive the capture-phase timestamp.
    let receiptTimer;
    await Promise.race([receipt, new Promise(resolve => { receiptTimer = setTimeout(resolve, 250); })]);
    clearTimeout(receiptTimer);
    return timing();
  } catch (error) {
    if (observation.clickedAt) return { ...timing(), responseUncertain: true };
    if (cancellation) throw cancellation;
    const code = Object.keys(messages).find(code => error.message.includes(code));
    throw Object.assign(new Error(code ? messages[code] : '클릭 결과를 확인하지 못했습니다. 재클릭하지 않았으니 현재 화면을 직접 확인해주세요.'), { code: code || 'NOL_ENTRY_UNCONFIRMED', timing: timing(), blockedBy: code === 'NOL_ENTRY_SECURITY' ? 'security' : code === 'NOL_ENTRY_RESTRICTED' ? 'restricted' : code === 'NOL_ENTRY_QUEUE' ? 'waiting-room' : null });
  } finally {
    clearInterval(watchdog);
    await page.evaluate(key => window[key]?.dispose(), key).catch(() => {});
    await handle?.dispose().catch(() => {});
    await disposable?.dispose?.().catch(() => {});
  }
}
