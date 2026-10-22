import { setImmediate as nextTurn } from 'node:timers/promises';

// Only short waits inside the bounded NOL input window. Cooperatively yield
// every turn so I/O, receipts and stop requests remain responsive. This trades
// increased CPU usage for avoiding coarse timer waits; never busy-block JS.
export async function waitForNolCadence(deadline, { guard = () => {}, now = () => performance.now(), yieldTurn = nextTurn } = {}) {
  if (!Number.isFinite(deadline) || deadline - now() > 20) throw new Error('NOL 정밀 대기는 20ms 이하 구간에서만 가능합니다.');
  do {
    if (guard() === false) return;
    await yieldTurn();
  } while (now() < deadline);
  guard();
}

export function summarizeNolIntervals(values) {
  if (!values.length) return {};
  const sorted = [...values].sort((a, b) => a - b);
  const round = value => Math.round(value * 100) / 100;
  return { measuredIntervals: sorted.length, minInputIntervalMs: round(sorted[0]), maxInputIntervalMs: round(sorted.at(-1)), p95InputIntervalMs: round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]), under10msPercent: round(sorted.filter(value => value < 10).length / sorted.length * 100) };
}
