import { useEffect, useState } from 'react';
import { Monitor, RefreshCw } from 'lucide-react';
import { NOL_GATE_STATUS_POLL_MS, NOL_REPEAT_INTERVAL_MS, normalizeNolGateStatus } from '../shared/nol-gate.mjs';
import { diagnoseNolTiming, NOL_REQUEST_ROLES, NOL_DIAGNOSTICS_REVISION } from '../shared/nol-diagnostics.mjs';

const labels = { closed: '브라우저 연결 필요', not_open: '게이트 안 열림', redirected: '게이트 진입 확인 필요', wrong_gate: '다른 공연 게이트', multiple: '게이트 탭 중복', invalid: '게이트 진입 거부', multiple_buttons: '버튼 확인 필요', loading: '버튼 확인 중', checking: '확인 중', ready: '게이트 열림', waiting: '게이트 열림', error: '연결 확인 필요' };
const timeOf = value => value ? new Date(value).toLocaleTimeString('ko-KR', { hour12: false, timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 }) : '—';
const preciseTime = value => value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 }) : '확인 안 됨';
const ms = value => Number.isFinite(value) ? Math.round(value * 100) / 100 : '—';

export default function NolGateStatus({ url, api, connected, runStatus, scheduledAt }) {
  const [gate, setGate] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [opening, setOpening] = useState(false);
  const [history, setHistory] = useState([]);
  const [diagnosticsRevision, setDiagnosticsRevision] = useState(null);
  const [clock, setClock] = useState(null);
  const [clockBusy, setClockBusy] = useState(false);
  const running = ['validating', 'running', 'scheduled', 'waiting', 'stopping'].includes(runStatus);
  useEffect(() => {
    let disposed = false;
    let timer, remaining = runStatus === 'clicked' ? 5 : 1;
    async function loadHistory() {
      try { const result = await api('/nol/timings'); if (!disposed) { setHistory(result.entries || []); setDiagnosticsRevision(result.diagnosticsRevision || 0); } } catch { /* Preserve history during reconnect. */ }
      if (!disposed && --remaining > 0) timer = setTimeout(loadHistory, 1000);
    }
    if (connected) loadHistory();
    return () => { disposed = true; clearTimeout(timer); };
  }, [connected, runStatus]);
  async function syncClock() {
    setClockBusy(true);
    try { setClock(await api('/nol/clock/sync', {})); }
    catch (error) { setClock(previous => ({ ...previous, status: 'error', message: error.message })); }
    finally { setClockBusy(false); }
  }
  useEffect(() => {
    if (connected && !running) syncClock();
  }, [connected]);
  async function showGate() {
    setOpening(true);
    try { setGate(normalizeNolGateStatus(await api('/providers/nol/gate/open', { url }))); }
    catch (error) { setGate({ status: 'error', message: error.message }); }
    finally { setOpening(false); }
  }
  useEffect(() => {
    let disposed = false;
    let timer;
    setGate(null);
    async function poll() {
      const started = performance.now();
      try {
        const [result, clockResult] = await Promise.all([api('/providers/nol/gate?url=' + encodeURIComponent(url)), api('/nol/clock').catch(() => null)]);
        if (!disposed) { setGate(normalizeNolGateStatus(result)); if (clockResult) setClock(clockResult); }
      } catch (error) {
        if (!disposed) setGate({ status: 'error', message: error.message });
      }
      // Schedule from the preceding request's start, without overlapping reads.
      if (!disposed) timer = setTimeout(poll, Math.max(0, NOL_GATE_STATUS_POLL_MS - (performance.now() - started)));
    }
    if (connected) poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, [url, connected, refresh]);
  const good = ['ready', 'waiting'].includes(gate?.status);
  return <section className={'panel nol-gate-status ' + (good ? 'gate-ok' : 'gate-attention')} aria-label="NOL 예매 게이트 상태">
    <div className="panel-heading"><div className="section-label"><Monitor size={18} /><h2>NOL 예매 게이트 상태</h2></div><button className="button ghost" disabled={!connected} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={13} /> 지금 확인</button></div>
    <strong className="gate-state" role="status">{!connected ? '프로그램 연결 확인 중' : labels[gate?.status] || '확인 중'}</strong>
    <p>{gate?.message || 'NOL 연결 브라우저의 현재 탭을 확인합니다.'}</p>
    <p>NOL 응답 기준 예약 시각 5초 전부터 10초간 · {NOL_REPEAT_INTERVAL_MS}ms 목표 간격 반복 입력 · 첫 유효 클릭에서 중지</p>
    <p>{NOL_REPEAT_INTERVAL_MS}ms 목표 대기는 반복 입력 구간에만 적용되며 CPU 사용량이 증가합니다. PC·브라우저 부하에 따라 10ms를 넘을 수 있습니다.</p>
    <div className="nol-clock-status" aria-label="NOL 시각 보정">
      <strong>NOL 시각 보정: {clock?.status === 'synced' ? '보정됨 (추정)' : clock?.status === 'stale' ? '만료 · 재동기화 필요' : clock?.status === 'error' ? '실패 · 자동 실행 불가' : '확인 필요'}</strong>
      <p>{clock?.status === 'synced' ? `${timeOf(clock.serverNow)} KST · PC 대비 ${clock.offsetMs >= 0 ? '+' : ''}${ms(clock.offsetMs)} ms · 추정 오차 ±${ms(clock.uncertaintyMs)} ms` : clock?.message || 'NOL 공식 응답 시각을 확인합니다.'}</p>
      <small>tickets.interpark.com HTTP Date 기준 · 초 단위 응답의 추정값이며 예매 엔진 시각과 같다고 보장하지 않습니다. 보정 실패 시 PC 시각으로 대신 실행하지 않습니다.</small>
      <button className="button ghost" disabled={!connected || running || clockBusy} onClick={syncClock}>{clockBusy ? '시각 확인 중...' : 'NOL 시각 다시 맞추기'}</button>
    </div>
    <button className="button secondary" disabled={!connected || opening || ['validating', 'running', 'stopping', 'clicked'].includes(runStatus)} onClick={showGate}>{opening ? '게이트 확인 중...' : gate?.tabOpen ? '게이트 창 보기' : '게이트 창 열기'}</button>
    <dl><div><dt>게이트 탭</dt><dd>{gate ? gate.tabOpen ? '열림' : '없음' : '확인 중'}</dd></div><div><dt>예매하기 버튼</dt><dd>{good ? gate.buttonEnabled ? '활성화됨' : '비활성 · 오픈 대기' : '확인 필요'}</dd></div><div><dt>버튼 문구</dt><dd>{gate?.buttonText || '—'}</dd></div><div><dt>마지막 확인</dt><dd>{timeOf(gate?.checkedAt)} KST · {NOL_GATE_STATUS_POLL_MS / 1000}초마다 확인</dd></div><div><dt>예약 실행</dt><dd>{runStatus === 'scheduled' ? '대기 중' : runStatus === 'running' ? '실행 중' : runStatus === 'clicked' ? '예매하기 클릭 완료' : '예약 대기 아님'}{scheduledAt ? ' · ' + scheduledAt.replace('T', ' ') + ' KST' : ''}</dd></div></dl>
    {diagnosticsRevision !== null && diagnosticsRevision !== NOL_DIAGNOSTICS_REVISION && <p role="status">상세 수집기 업데이트 적용 대기 · 현재 예매/대기창을 닫지 마세요. 다음 예매 전에 프로그램을 다시 시작해주세요.</p>}
    <details className="nol-timing-history"><summary>최근 클릭 시간 기록</summary>{!history.length ? <p>다음 실행부터 활성화 감지와 실제 클릭 시각을 저장합니다.</p> : history.map((entry, index) => <NolTimingEntry key={entry.recordedAt + ':' + index} entry={entry} />)}</details>
  </section>;
}

function NolTimingEntry({ entry }) {
  const requests = entry.network?.requests || [];
  const diagnosis = diagnoseNolTiming(entry);
  return <article className="nol-timing-entry"><dl>
    <div><dt>실제 클릭 (PC 시각)</dt><dd>{entry.event === 'clicked' ? preciseTime(entry.clickedAt) : '클릭 확인 실패'}</dd></div>
    <div><dt>NOL 기준 추정 클릭</dt><dd>{preciseTime(entry.clickedServerAt)}{entry.clockUncertaintyMs === undefined ? '' : ` · ±${entry.clockUncertaintyMs} ms`}</dd></div>
    <div><dt>활성화 감지</dt><dd>{preciseTime(entry.enabledAt)}{entry.enabledDetection ? ` · ${{ 'initial-scan': '감시 시작 시 이미 활성', mutation: 'DOM 변경 감시', pulse: '입력 주기 검사', input: '입력 이벤트 검사' }[entry.enabledDetection]}` : ''}</dd></div>
    <div><dt>감지 → 클릭</dt><dd>{entry.activationToClickMs === undefined ? '측정값 없음' : entry.activationToClickMs + ' ms'}</dd></div>
    <div><dt>예정 → 클릭</dt><dd>{entry.scheduledToClickMs === undefined ? '측정값 없음' : entry.scheduledToClickMs + ' ms'}{entry.timeBasis === 'nol-http-date' ? ' (NOL 응답 기준)' : ' (PC 기준)'}</dd></div>
    <div><dt>입력 명령 평균 간격</dt><dd>{entry.effectiveIntervalMs === undefined ? '측정값 없음' : `${entry.effectiveIntervalMs} ms · ${entry.inputAttempts}회 입력`}</dd></div>
    <div><dt>입력 명령 간격 p95 / 최대</dt><dd>{entry.p95InputIntervalMs === undefined ? '측정값 없음' : `${entry.p95InputIntervalMs} / ${entry.maxInputIntervalMs} ms`}</dd></div>
    <div><dt>10ms 미만 명령 간격 비율</dt><dd>{entry.under10msPercent === undefined ? '측정값 없음' : `${entry.under10msPercent}% · ${entry.measuredIntervals}개 간격`}</dd></div>
    {entry.network && <>
      <div><dt>후속 요청 관찰</dt><dd>{requests.length}건 · 관련 도메인 관찰이며 예매 접수 확정이 아닙니다.</dd></div>
      <div><dt>클릭 → 대기열 문구</dt><dd>{entry.network.clickToQueueObservedMs === undefined ? '관찰 구간 내 확인 안 됨' : entry.network.clickToQueueObservedMs + ' ms'}</dd></div>
      <div><dt>서버 접수·순번 확정 시각</dt><dd>클라이언트에서 확인할 수 없음</dd></div>
    </>}
  </dl>
    <section className="nol-diagnostics" aria-label="NOL 진입 구간 진단">
      <h3>진입 구간 진단</h3>
      <p>활성화 감지는 실제 오픈 순간과 다릅니다. 클릭 시각은 사이트 처리 전 캡처 단계의 유효 이벤트이며 서버 접수 시각이 아닙니다.</p>
      {diagnosis.clock && <p>예정 → 클릭 추정 {diagnosis.clock.scheduledToClickMs} ms · HTTP 응답 시각 모형 범위 {diagnosis.clock.modelRangeMs[0]} ~ {diagnosis.clock.modelRangeMs[1]} ms. 예매 엔진 시각의 오차 범위를 보장하지 않습니다.</p>}
      <p>{diagnosis.observation === 'full-window' ? `클릭 후 ${entry.network.observationLimitMs} ms 전체 관찰` : '이전 버전 또는 미완료 관찰 · 후속 요청 누락 가능'}{entry.network?.requestLimitReached ? ' · 요청 저장 한도 도달' : ''}</p>
      {diagnosis.timeline.length > 0 && <div className="nol-diagnostic-table"><table><caption>클릭 기준 관측 타임라인</caption><thead><tr><th scope="col">단계</th><th scope="col">클릭 대비</th><th scope="col">측정 출처</th></tr></thead><tbody>{diagnosis.timeline.map(point => <tr key={point.id}><td>{point.label}{point.requestId === undefined ? '' : ` #${point.requestId}`}</td><td>{point.afterClickMs} ms</td><td>{{ 'browser-dom': '브라우저 DOM 감지', 'browser-network': '브라우저 네트워크', 'node-event': '프로그램 이벤트 수신', 'legacy-poll': '이전 버전 주기 조회' }[point.measurement]}</td></tr>)}</tbody></table></div>}
      <p>대기열 경로 후보 {diagnosis.queueCandidateCount}건 · 경로 키워드에 따른 추정이며, 실제 대기열 등록 요청으로 확인된 것은 아닙니다. 최초 요청·응답은 서로 다른 요청일 수 있습니다.</p>
      {requests.length > 0 && <details><summary>요청별 구간 보기 ({requests.length}건)</summary><div className="nol-diagnostic-table"><table><caption>허용 도메인 요청별 측정 · URL·인증값은 저장하지 않음</caption><thead><tr><th scope="col">요청 / 분류</th><th scope="col">위치 / 시점</th><th scope="col">클릭 → 전송</th><th scope="col">클릭 → 첫 바이트</th><th scope="col">DNS / 연결 / TTFB</th><th scope="col">상태</th></tr></thead><tbody>{requests.map((row, index) => <tr key={row.id ?? index}><td>#{row.id ?? index + 1} {row.host} {row.method} {row.resourceType}<br />{NOL_REQUEST_ROLES[row.role] || '이전 기록 · 분류 없음'}{row.redirectedFromId ? ` · #${row.redirectedFromId}에서 리디렉션` : ''}</td><td>{{ gate: '게이트', popup: '팝업', frame: '프레임' }[row.pageScope] || '위치 미기록'}<br />{row.phase === 'before-click' ? '클릭 이전' : row.phase === 'after-click' ? '클릭 이후' : '시점 미기록'}</td><td>{row.clickToRequestMs === undefined ? '미제공' : row.clickToRequestMs + ' ms'}</td><td>{row.clickToFirstByteMs === undefined ? '미제공' : row.clickToFirstByteMs + ' ms'}</td><td>{[row.dnsMs, row.connectMs, row.ttfbMs].map(value => value === undefined ? '미제공' : value + ' ms').join(' / ')}</td><td>{row.failed ? '실패' : row.status || '응답 미관측'}<br />{row.completed ? '응답 완료' : '완료 미확인'}</td></tr>)}</tbody></table></div></details>}
      <p>관찰 요청만으로 순번 원인을 판정하지 않습니다. 측정값이 없는 구간은 추정해 채우거나 재클릭하지 않습니다.</p>
    </section>
  </article>;
}
