export const NOL_GATE_STATUS_POLL_MS = 500;
export const NOL_REPEAT_INTERVAL_MS = 8;

export function normalizeNolGateStatus(gate) {
  if (!gate) return gate;
  const countdown = gate.pageMessage?.match(/(?:선예매\s*)?남은\s*시간\s*\d{1,2}:\d{2}(?::\d{2})?/u)?.[0];
  const prepared = /예매는\s*오픈\s*시간부터\s*가능|예매\s*준비가\s*완료/.test(gate.pageMessage || '');
  if (gate.status === 'loading' && !gate.invalid && countdown && prepared) return { ...gate, status: 'waiting', buttonText: countdown, buttonEnabled: false, message: '게이트 열림 · 카운트다운 진행 중 (오픈 대기)' };
  if (gate.status === 'not_open' && gate.gatePaths?.some(page => page.path === '/gates/partner')) return { ...gate, status: 'redirected', message: '게이트 주소에서 다른 화면으로 이동했습니다. NOL 연결 브라우저에서 공연 상세의 예매하기를 눌러 게이트에 진입해주세요.' };
  return gate;
}
