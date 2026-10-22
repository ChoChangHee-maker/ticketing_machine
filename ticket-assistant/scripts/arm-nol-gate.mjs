import { isNolGateUrl } from '../shared/providers.mjs';
import { API_REVISION } from '../shared/app-version.mjs';
const [url, scheduledAt, waitFlag] = process.argv.slice(2);
if (!isNolGateUrl(url) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(scheduledAt || '')) throw new Error('KST 예약 시각과 공식 NOL 게이트 URL이 필요합니다.');
const base = 'http://127.0.0.1:4318/api';
const boot = await (await fetch(base + '/bootstrap')).json();
if (boot.revision !== API_REVISION) throw new Error('새 버전 프로그램으로 다시 시작해주세요.');
async function api(path, body) {
  const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'x-ticket-token': boot.token, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value;
}
console.log('Program:', JSON.stringify(await api('/health')));
const status = await api('/status');
if (['validating', 'running', 'scheduled', 'waiting', 'stopping'].includes(status.run.status)) throw new Error('이미 실행 중인 작업을 덮어쓰지 않습니다.');
const clock = await api('/nol/clock/sync', {});
const clockPerf = performance.now();
const nolNow = () => clock.serverNow + performance.now() - clockPerf;
if (Date.parse(scheduledAt + '+09:00') <= nolNow()) throw new Error('예약 시각은 NOL 응답 기준 현재 시각보다 나중이어야 합니다.');
const settings = { ...boot.settings, selected: ['nol'], urls: { ...boot.settings?.urls, nol: url }, scheduledAt };
await api('/settings', settings);
console.log('Settings:', JSON.stringify({ provider: 'nol', productId: new URL(url).pathname.split('/').at(-1), scheduledAt }));
let login = await api('/providers/nol/open', {});
console.log('Login:', JSON.stringify({ status: login.status, detail: login.detail }));
let gate = await api('/providers/nol/gate/open', { url });
console.log('Gate:', JSON.stringify({ status: gate.status, tabOpen: gate.tabOpen, buttonEnabled: gate.buttonEnabled, buttonText: gate.buttonText, message: gate.message }));
if (waitFlag === '--wait' && login.status !== 'verified') await api('/providers/nol/focus', { view: 'login' });
while (waitFlag === '--wait' && nolNow() < Date.parse(scheduledAt + '+09:00') && (login.status !== 'verified' || !['waiting', 'ready'].includes(gate.status))) {
  await new Promise(resolve => setTimeout(resolve, 1000));
  login = (await api('/status')).logins.nol || {};
  gate = await api('/providers/nol/gate?url=' + encodeURIComponent(url));
}
if (login.status !== 'verified' || !['waiting', 'ready'].includes(gate.status)) { console.log('NOT ARMED: 로그인 또는 정상 게이트가 확인되지 않았습니다.'); process.exitCode = 2; }
else console.log('Run:', JSON.stringify(await api('/run', settings)));
