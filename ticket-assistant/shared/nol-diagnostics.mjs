const finite = value => Number.isFinite(value);
const round = value => Math.round(value * 100) / 100;
export const NOL_DIAGNOSTICS_REVISION = 1;
export const NOL_REQUEST_ROLES = { 'gate-document': '게이트 문서', 'queue-candidate': '대기열 경로 후보', 'booking-candidate': '예매 경로 후보', document: '일반 문서', other: '기타 요청' };

// Only derive facts from recorded measurements. A route keyword, HTTP 200 or
// queue text does not establish server receipt, registration or queue order.
export function diagnoseNolTiming(entry) {
  const network = entry.network || {};
  const requests = (network.requests || []).filter(row => row.phase !== 'before-click');
  const earliest = field => requests.filter(row => finite(row[field]) && row[field] >= 0).sort((a, b) => a[field] - b[field])[0];
  const timeline = [];
  const add = (id, label, afterClickMs, measurement, requestId) => {
    if (finite(afterClickMs)) timeline.push({ id, label, afterClickMs: round(afterClickMs), measurement, ...(requestId === undefined ? {} : { requestId }) });
  };
  if (finite(entry.activationToClickMs)) add('enabled', '버튼 활성화 감지', -entry.activationToClickMs, 'browser-dom');
  if (finite(entry.clickedAt)) add('clicked', '유효 클릭 이벤트', 0, 'browser-dom');
  const sent = earliest('clickToRequestMs'), response = earliest('clickToFirstByteMs');
  if (sent) add('request', '첫 후속 요청 전송 시작', sent.clickToRequestMs, 'browser-network', sent.id);
  if (response) add('response', '첫 후속 응답 수신 시작', response.clickToFirstByteMs, 'browser-network', response.id);
  const observed = earliest('clickToRequestObservedMs'), observedResponse = earliest('clickToResponseObservedMs');
  if (observed) add('request-observed', '요청 이벤트 수신', observed.clickToRequestObservedMs, 'node-event', observed.id);
  if (observedResponse) add('response-observed', '응답 이벤트 수신', observedResponse.clickToResponseObservedMs, 'node-event', observedResponse.id);
  add('queue', '대기 화면 문구 감지', network.clickToQueueObservedMs, network.schemaVersion === 2 ? 'browser-dom' : 'legacy-poll');
  timeline.sort((a, b) => a.afterClickMs - b.afterClickMs);
  const result = { timeline, requestCount: requests.length, queueCandidateCount: requests.filter(row => row.role === 'queue-candidate').length, serverReceiptConfirmed: false, observation: network.schemaVersion === 2 && network.windowComplete ? 'full-window' : 'legacy-or-incomplete' };
  if (entry.timeBasis === 'nol-http-date' && finite(entry.scheduledToClickMs) && finite(entry.clockUncertaintyMs) && entry.clockUncertaintyMs >= 0) {
    result.clock = { scheduledToClickMs: round(entry.scheduledToClickMs), uncertaintyMs: entry.clockUncertaintyMs, modelRangeMs: [round(entry.scheduledToClickMs - entry.clockUncertaintyMs), round(entry.scheduledToClickMs + entry.clockUncertaintyMs)] };
  }
  return result;
}
