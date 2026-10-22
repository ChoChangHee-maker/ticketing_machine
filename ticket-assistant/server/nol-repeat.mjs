import { randomUUID } from 'node:crypto';
import { waitForNolCadence, summarizeNolIntervals } from './nol-cadence.mjs';
import { NOL_REPEAT_INTERVAL_MS } from '../shared/nol-gate.mjs';

export { NOL_REPEAT_INTERVAL_MS };
export const NOL_REPEAT_LEAD_MS = 5000;
export const NOL_REPEAT_WINDOW_MS = 10000;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const bindings = new WeakMap();

// Guard coordinate input in the page itself. Never enable a button, synthesize
// a DOM click, skip a queue, or send a booking request directly.
export function watchNolRepeat({ key, binding, path, startAt, endAt, clockOffsetMs = 0, forceFullScans = false }) {
  let target, active = false, code, enabledPerf, observer, dirty = true, lastScan = -Infinity;
  const serverAnchor = Date.now() + clockOffsetMs, perfAnchor = performance.now();
  const now = () => serverAnchor + performance.now() - perfAnchor;
  const timing = { observerArmedAt: Date.now() };
  const stats = { fullScans: 0 };
  const events = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'];
  const visible = el => Boolean(el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none');
  const name = el => (el.getAttribute('aria-label') || el.textContent || el.value || '').replace(/\s+/g, ' ').trim();
  const enabled = el => Boolean(el && /예매하기/.test(name(el)) && !el.matches(':disabled') && !el.closest('[aria-disabled="true"],[data-disabled="true"],[inert]') && !/(?:^|\s)(disabled|is-disabled)(?:\s|$)/i.test(el.className || '') && getComputedStyle(el).pointerEvents !== 'none');
  const fail = value => { code ||= value; };
  const check = (force = false, detection = 'pulse') => {
    if (code || timing.clickedAt) return;
    if (location.origin !== 'https://tickets.interpark.com' || location.pathname !== path) return fail('MOVED');
    if (observer?.takeRecords().length) dirty = true;
    if (!force && !forceFullScans && !dirty && performance.now() - lastScan < 100) return;
    dirty = false;
    lastScan = performance.now();
    stats.fullScans++;
    const text = document.body?.innerText || '';
    if (/비정상적인\s*접근|접속이\s*제한|restricted\s+access\s+to\s+service|정상적인\s*접근이\s*아닙니다/i.test(text)) return fail('RESTRICTED');
    if ([...document.querySelectorAll('input[type="password"],input[id*="captcha" i],input[name*="captcha" i],iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="challenges.cloudflare.com"],input[placeholder*="보안문자"],input[aria-label*="보안문자"]')].some(visible)) return fail('SECURITY');
    if ([...document.querySelectorAll('[id*="netfunnel" i],[id*="waiting" i],[class*="queue" i],[role="dialog"]')].some(el => visible(el) && /접속\s*대기|대기\s*(순서|순번|인원)|예상\s*대기\s*시간/.test(el.innerText || ''))) return fail('QUEUE');
    const candidates = [...document.querySelectorAll('button,a,[role="button"],input[type="button"],input[type="submit"]')].filter(el => visible(el) && /예매하기|남은\s*시간\s*\d/.test(name(el)));
    if (candidates.length > 1) return fail('MULTIPLE');
    const button = candidates[0];
    if (button && /결제|구매\s*확정|동의|약관|checkout/i.test(name(button))) return fail('UNSAFE');
    if (!button && active && target) return fail('TARGET_CHANGED');
    if (button !== target || !enabled(button)) { delete timing.enabledAt; delete timing.enabledDetection; enabledPerf = undefined; }
    target = button;
    if (enabled(target) && timing.enabledAt === undefined) { timing.enabledAt = Date.now(); enabledPerf = performance.now(); timing.enabledDetection = detection; }
  };
  const block = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  const input = event => {
    if (!event.isTrusted) return;
    // Always rescan before accepting the valid click, including CSS-only
    // security changes. Disabled pulses do not repeatedly scan the whole page.
    check(event.type === 'click' && enabled(target), 'input');
    if (!active) {
      // A manual entry while armed also latches the run, avoiding a later click.
      if (event.type !== 'click' || code || timing.clickedAt || !target || !event.composedPath().includes(target) || !enabled(target)) return;
    } else {
      if (code || timing.clickedAt) return block(event);
      if (!target || !event.composedPath().includes(target)) { block(event); return fail('TARGET_CHANGED'); }
      if (now() < startAt || now() >= endAt || !enabled(target)) return block(event);
      if (event.type !== 'click') return;
    }
    timing.clickedAt = Date.now();
    timing.clickedServerAt = now();
    timing.activationToClickMs = performance.now() - enabledPerf;
    timing.trusted = true;
    observer.disconnect();
    void window[binding]({ key, ...timing, fullScans: stats.fullScans }).catch(() => {});
  };
  window[key] = {
    pulse: () => {
      check();
      if (code || timing.clickedAt) return { code, timing, stats };
      if (now() < startAt) return { timing, stats };
      if (now() >= endAt) return { code: 'TIMEOUT', timing, stats };
      active = true;
      if (!document.hasFocus() || document.visibilityState !== 'visible') return { code: 'FOCUS', timing };
      if (!target) return { timing };
      const rect = target.getBoundingClientRect();
      const point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      const hit = document.elementFromPoint(point.x, point.y);
      if (!hit || !target.contains(hit)) return { code: 'OBSCURED', timing };
      return { point, enabled: enabled(target), timing };
    },
    dispose: () => { observer.disconnect(); for (const type of events) window.removeEventListener(type, input, true); delete window[key]; },
  };
  for (const type of events) window.addEventListener(type, input, true);
  observer = new MutationObserver(() => { dirty = true; check(false, 'mutation'); });
  observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  check(false, 'initial-scan');
  return { timing, code };
}

const messages = {
  MOVED: '게이트가 이동하여 반복 클릭을 멈췄습니다.',
  RESTRICTED: '접근 제한 화면에서 반복 클릭을 멈췄습니다.',
  SECURITY: '로그인 또는 보안 확인이 필요하여 반복 클릭을 멈췄습니다.',
  QUEUE: '공식 대기열에 진입하여 추가 클릭 없이 멈췄습니다.',
  MULTIPLE: '예매 버튼이 여러 개여서 반복 클릭을 멈췄습니다.',
  UNSAFE: '동의 또는 결제 단계에서 반복 클릭을 멈췄습니다.',
  FOCUS: 'NOL 게이트가 앞에 있지 않아 반복 클릭을 멈췄습니다.',
  OBSCURED: '예매 버튼이 가려져 반복 클릭을 멈췄습니다.',
  TARGET_CHANGED: '예매 버튼 위치의 화면이 바뀌어 반복 클릭을 멈췄습니다.',
  TIMEOUT: '예약 시각 5초 전부터 10초간의 클릭 구간이 끝났습니다. 추가 클릭하지 않습니다.',
  UNCONFIRMED: '클릭 결과를 확인하지 못해 추가 클릭하지 않았습니다. 현재 화면을 확인해주세요.',
};

export async function clickNolRepeatedEntry({ page, address, scheduledAt, deadline = scheduledAt + 5000, clock, forceFullScans = false, cadenceMode = 'cooperative', intervalMs = NOL_REPEAT_INTERVAL_MS, guard = () => {}, onArmed = () => {}, onReady = () => {} }) {
  const key = '__ticketNolRepeat_' + randomUUID().replaceAll('-', '');
  const startAt = scheduledAt - NOL_REPEAT_LEAD_MS;
  const endAt = Math.min(deadline, startAt + NOL_REPEAT_WINDOW_MS);
  const now = clock ? () => clock.now() : () => Date.now();
  const clockSnapshot = clock?.snapshot();
  let observation = {}, failure, clickAttemptAt, inputAttempts = 0, fullScans = 0, firstAttemptPerf, lastAttemptPerf, started = false, channel;
  const intervals = [];
  const timing = () => ({ ...observation, ...summarizeNolIntervals(intervals), cadenceMode, timeBasis: clock ? 'nol-http-date' : 'pc', clockOffsetMs: clockSnapshot?.offsetMs, clockUncertaintyMs: clockSnapshot?.uncertaintyMs, clockSyncedAt: clockSnapshot?.syncedAt, strategy: 'repeat', repeatStartsAt: startAt, repeatEndsAt: endAt, requestedIntervalMs: intervalMs, inputAttempts, fullScans, effectiveIntervalMs: inputAttempts > 1 ? Math.round((lastAttemptPerf - firstAttemptPerf) / (inputAttempts - 1) * 100) / 100 : undefined, clickAttemptAt, activationToClickMs: observation.activationToClickMs === undefined ? undefined : Math.round(observation.activationToClickMs * 100) / 100, scheduledToClickMs: observation.clickedAt === undefined ? undefined : Math.round(((clock ? observation.clickedServerAt : observation.clickedAt) - scheduledAt) * 100) / 100, trusted: observation.trusted === true });
  const moved = () => { failure ||= 'MOVED'; };
  const navigated = frame => { if (frame === page.mainFrame()) moved(); };
  const read = async () => {
    const value = await page.evaluate(key => window[key]?.pulse(), key);
    if (!value) throw new Error('MOVED');
    observation = { ...observation, ...value.timing };
    fullScans = value.stats?.fullScans || fullScans;
    if (value.code) throw new Error(value.code);
    return value;
  };
  try {
    if (!['cooperative', 'timer'].includes(cadenceMode) || !Number.isFinite(intervalMs) || intervalMs < 4 || intervalMs > 10) throw new Error('NOL 입력 목표 간격은 4~10ms 범위여야 합니다.');
    guard();
    if (!Number.isFinite(scheduledAt) || now() >= endAt) throw new Error('TIMEOUT');
    if (new URL(address).origin !== 'https://tickets.interpark.com' || !/^\/gates\/ticket\/\d+$/.test(new URL(address).pathname)) throw new Error('MOVED');
    channel = bindings.get(page);
    if (!channel) {
      channel = { name: key + '_timing', receivers: new Map() };
      await page.exposeBinding(channel.name, (source, value) => {
        if (source.page === page && source.frame === page.mainFrame() && value && typeof value === 'object') channel.receivers.get(value.key)?.(value);
      });
      bindings.set(page, channel);
    }
    channel.receivers.set(key, value => {
      if (value.trusted === true && Number.isFinite(value.clickedAt) && Number.isFinite(value.enabledAt) && value.clickedAt >= value.enabledAt && Number.isFinite(value.activationToClickMs) && value.activationToClickMs >= 0) {
        const { key: ignored, ...observed } = value;
        observation = { ...observation, ...observed };
        if (Number.isFinite(value.fullScans)) fullScans = value.fullScans;
      }
    });
    await page.bringToFront();
    page.on('framenavigated', navigated);
    page.on('popup', moved);
    page.on('close', moved);
    page.on('dialog', moved);
    const armed = await page.evaluate(watchNolRepeat, { key, binding: channel.name, path: new URL(address).pathname, startAt, endAt, clockOffsetMs: clock ? now() - Date.now() : 0, forceFullScans });
    observation = { ...observation, ...armed.timing };
    if (armed.code) throw new Error(armed.code);
    onArmed(observation.observerArmedAt);
    while (!observation.clickedAt) {
      guard();
      if (failure) throw new Error(failure);
      if (now() >= endAt) throw new Error('TIMEOUT');
      if (now() < startAt) { await wait(Math.min(25, startAt - now())); continue; }
      if (!started) { started = true; onReady(); }
      const cycle = performance.now();
      const current = await read();
      if (observation.clickedAt) break;
      guard();
      if (failure) throw new Error(failure);
      if (now() >= endAt) throw new Error('TIMEOUT');
      if (current.point) {
        clickAttemptAt = Date.now();
        const attemptPerf = performance.now();
        if (lastAttemptPerf !== undefined) intervals.push(attemptPerf - lastAttemptPerf);
        lastAttemptPerf = attemptPerf;
        firstAttemptPerf ??= lastAttemptPerf;
        inputAttempts++;
        // One input in flight; never queue a backlog or use DOM .click().
        await page.mouse.click(current.point.x, current.point.y);
        if (observation.clickedAt) break;
        if (current.enabled || forceFullScans) {
          await read();
          if (observation.clickedAt) break;
          if (current.enabled) throw new Error('UNCONFIRMED');
        }
      }
      if (cadenceMode === 'timer') await wait(Math.max(0, intervalMs - (performance.now() - cycle)));
      else await waitForNolCadence(cycle + intervalMs, { guard: () => {
        guard();
        if (failure) throw new Error(failure);
        if (observation.clickedAt) return false;
        if (now() >= endAt) throw new Error('TIMEOUT');
      } });
    }
    return timing();
  } catch (error) {
    if (observation.clickedAt) return { ...timing(), responseUncertain: true };
    const code = Object.keys(messages).find(code => error.message === code);
    throw Object.assign(new Error(code ? messages[code] : error.message), { code: 'NOL_ENTRY_' + (code || 'UNCONFIRMED'), timing: timing(), blockedBy: code === 'SECURITY' ? 'security' : code === 'RESTRICTED' ? 'restricted' : code === 'QUEUE' ? 'waiting-room' : null });
  } finally {
    page.off('framenavigated', navigated);
    page.off('popup', moved);
    page.off('close', moved);
    page.off('dialog', moved);
    await page.evaluate(key => window[key]?.dispose(), key).catch(() => {});
    channel?.receivers.delete(key);
  }
}
