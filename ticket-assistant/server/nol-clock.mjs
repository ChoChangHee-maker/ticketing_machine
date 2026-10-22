import { randomUUID } from 'node:crypto';

export const NOL_CLOCK_SOURCE = 'https://tickets.interpark.com/';
const MAX_AGE_MS = 120000;
const round = value => Math.round(value * 100) / 100;

// HTTP Date is second-resolution response time, not the booking engine's clock.
// Reject cached/error responses and retain the quantization/RTT uncertainty.
export function estimateNolClock(samples) {
  if (!samples.length) throw new Error('NOL 시각 응답을 확인하지 못했습니다.');
  let lower = -Infinity, upper = Infinity;
  for (const sample of samples) {
    const { sentAt, receivedAt, elapsedMs, date, age, cache, status } = sample;
    const epoch = Date.parse(date || '');
    if (!Number.isFinite(epoch) || !Number.isFinite(sentAt) || !Number.isFinite(receivedAt) || !Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > 2000 || Math.abs(receivedAt - sentAt - elapsedMs) > 100) throw new Error('NOL 시각 응답 지연 또는 PC 시계 변경으로 보정할 수 없습니다.');
    if ((age !== null && age !== undefined && (!/^\d+$/.test(String(age)) || Number(age) > 0)) || /hit|stale/i.test(cache || '')) throw new Error('캐시된 NOL 시각 응답은 사용하지 않습니다.');
    if (status < 200 || status >= 400) throw new Error('NOL 시각 응답이 거부되었습니다.');
    lower = Math.max(lower, epoch - receivedAt);
    upper = Math.min(upper, epoch + 1000 - sentAt);
  }
  if (lower > upper || Math.abs((lower + upper) / 2) > 86400000) throw new Error('NOL 시각 표본이 일치하지 않습니다. PC 시계도 확인해주세요.');
  const best = samples.reduce((a, b) => a.elapsedMs <= b.elapsedMs ? a : b);
  return { offsetMs: (lower + upper) / 2, uncertaintyMs: (upper - lower) / 2, rttMs: best.elapsedMs, samples: samples.length };
}

export class NolClock {
  constructor({ fetcher = fetch, wall = () => Date.now(), mono = () => performance.now(), sampleCount = 3 } = {}) {
    Object.assign(this, { fetcher, wall, mono, sampleCount });
    this.model = null;
    this.pending = null;
    this.error = '';
  }
  ageMs() { return this.model ? this.mono() - this.model.anchorMono : Infinity; }
  now() {
    if (!this.model || this.error || this.ageMs() > MAX_AGE_MS) throw new Error('NOL 서버 시각 보정이 없거나 만료되었습니다. PC 시각으로 대신 실행하지 않습니다.');
    return this.model.serverAtAnchor + this.ageMs();
  }
  snapshot() {
    const age = this.ageMs();
    return { status: this.error ? 'error' : !this.model ? 'unavailable' : age > MAX_AGE_MS ? 'stale' : 'synced', sourceHost: 'tickets.interpark.com', timeBasis: 'nol-http-date', resolutionMs: 1000, serverNow: this.model ? this.model.serverAtAnchor + age : null, offsetMs: this.model ? round(this.model.serverAtAnchor + age - this.wall()) : null, uncertaintyMs: this.model ? round(this.model.uncertaintyMs) : null, rttMs: this.model ? round(this.model.rttMs) : null, samples: this.model?.samples || 0, syncedAt: this.model?.syncedAt || null, ageMs: Number.isFinite(age) ? Math.round(age) : null, message: this.error || '공식 티켓 도메인 HTTP Date 기준 추정값입니다. CDN 응답 시각으로, 예매 엔진의 정확한 시각을 보장하지 않습니다.' };
  }
  freeze() {
    this.now();
    const model = { ...this.model };
    return { now: () => model.serverAtAnchor + this.mono() - model.anchorMono, snapshot: () => ({ ...this.snapshot(), serverNow: model.serverAtAnchor + this.mono() - model.anchorMono, offsetMs: model.serverAtAnchor + this.mono() - model.anchorMono - this.wall(), uncertaintyMs: round(model.uncertaintyMs), syncedAt: model.syncedAt }) };
  }
  async sync({ force = false } = {}) {
    if (this.pending) return this.pending;
    if (this.model && !this.error && this.ageMs() < (force ? 15000 : 60000)) return this.snapshot();
    if (this.error && this.lastAttemptMono !== undefined && this.mono() - this.lastAttemptMono < 15000) throw new Error(this.error);
    this.lastAttemptMono = this.mono();
    this.pending = this.sample().finally(() => { this.pending = null; });
    return this.pending;
  }
  async sample() {
    try {
      const samples = [];
      for (let index = 0; index < this.sampleCount; index++) {
        const url = new URL(NOL_CLOCK_SOURCE);
        url.searchParams.set('_ticketClock', randomUUID());
        const sentAt = this.wall(), started = this.mono();
        const response = await this.fetcher(url.href, { method: 'HEAD', redirect: 'manual', headers: { 'cache-control': 'no-cache, no-store', pragma: 'no-cache' }, signal: AbortSignal.timeout(4000) });
        const receivedAt = this.wall(), elapsedMs = this.mono() - started;
        const sample = { sentAt, receivedAt, elapsedMs, status: response.status, date: response.headers.get('date'), age: response.headers.get('age'), cache: response.headers.get('x-cache') };
        estimateNolClock([sample]);
        samples.push(sample);
      }
      const estimate = estimateNolClock(samples);
      this.model = { ...estimate, anchorMono: this.mono(), serverAtAnchor: this.wall() + estimate.offsetMs, syncedAt: this.wall() };
      this.error = '';
      return this.snapshot();
    } catch (error) {
      this.error = 'NOL 시각 보정 실패: ' + (error.name === 'TimeoutError' ? '응답 시간 초과' : error.message);
      throw new Error(this.error);
    }
  }
}
