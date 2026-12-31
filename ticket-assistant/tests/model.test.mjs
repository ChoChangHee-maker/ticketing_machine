import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedUrl, allowedBookingUrl, getProvider } from '../shared/providers.mjs';
import { classifyLogin, chooseSeats, parseSeat, defaultPreferences, validatePreferences } from '../shared/model.mjs';

test('공식 URL만 허용하고 위장 호스트와 사용자 정보는 거부한다', () => {
  const melon = getProvider('melon');
  assert.equal(allowedUrl('https://ticket.melon.com/performance/index.htm?prodId=123', melon), true);
  for (const url of ['https://ticket.melon.com.evil.com/', 'https://ticket.melon.com@evil.com/', 'http://ticket.melon.com/', 'https://ticket.melon.com:444/', 'https://user:pass@ticket.melon.com/', 'javascript:alert(1)', 'http://localhost/']) assert.equal(allowedUrl(url, melon), false, url);
  assert.equal(allowedUrl('https://nol.yanolja.com/ticket', getProvider('nol')), true);
  const charlotte = getProvider('charlotte');
  assert.equal(allowedUrl('https://facility.ticketlink.co.kr/product/list', charlotte), false);
  assert.equal(allowedBookingUrl('https://facility.ticketlink.co.kr/product/list', charlotte), true);
  assert.equal(allowedBookingUrl('https://facility.ticketlink.co.kr.evil.com/product/list', charlotte), false);
});
test('로그인 화면 접속이나 마이페이지 링크만으로 로그인 성공을 표시하지 않는다', () => {
  assert.equal(classifyLogin({ trusted: true }).status, 'unknown');
  assert.equal(classifyLogin({ trusted: true, loginVisible: true }).status, 'required');
  assert.equal(classifyLogin({ trusted: true, logoutVisible: true }).status, 'verified');
  assert.equal(classifyLogin({ trusted: false, logoutVisible: true }).status, 'unknown');
  assert.equal(classifyLogin({ trusted: true, sessionAuthenticated: true }).status, 'verified');
  assert.equal(classifyLogin({ trusted: false, sessionAuthenticated: true }).status, 'unknown');
  assert.equal(classifyLogin({ trusted: true, sessionAuthenticated: false }).status, 'required');
});
test('보안 확인과 비밀번호 입력 화면은 이전 로그아웃 표시보다 우선한다', () => {
  assert.equal(classifyLogin({ trusted: true, logoutVisible: true, passwordVisible: true }).status, 'required');
  assert.equal(classifyLogin({ trusted: true, logoutVisible: true, blocked: true }).status, 'challenge');
  assert.equal(classifyLogin({ trusted: true, sessionAuthenticated: true, loginVisible: true }).status, 'required');
});
test('티켓처의 접근 제한 화면은 로그인 필요와 구분한다', () => {
  assert.equal(classifyLogin({ accessRestricted: true, loginVisible: true }).status, 'restricted');
});
test('URL 없이 설정을 저장할 수 있지만 실제 실행은 거부한다', () => {
  const draft = { ...defaultPreferences(), selected: ['melon', 'yes24'], zones: '1층 A구역' };
  assert.deepEqual(validatePreferences(draft).selected, ['melon', 'yes24']);
  assert.throws(() => validatePreferences(draft, true), /URL/);
  assert.throws(() => validatePreferences({ ...draft, urls: { melon: 'https://evil.com/' } }), /공식/);
});
test('잘못된 날짜, 시간, 좌석 수를 거부한다', () => {
  for (const patch of [{ date: '2026-02-30' }, { time: '24:70' }, { quantity: 0 }, { quantity: 5 }, { quantity: 1.5 }, { selected: ['unknown'] }]) assert.throws(() => validatePreferences({ ...defaultPreferences(), ...patch }));
});
test('선택을 해제한 티켓처의 URL도 저장하고 날짜가 넘어가는 예약 시간은 거부한다', () => {
  const urls = { melon: 'https://ticket.melon.com/performance', yes24: 'https://ticket.yes24.com/performance' };
  assert.deepEqual(validatePreferences({ ...defaultPreferences(), selected: ['melon'], urls }).urls, urls);
  for (const scheduledAt of ['2099-02-30T19:00', '2099-10-17T24:00', '2099-10-17T19:60']) {
    assert.throws(() => validatePreferences({ ...defaultPreferences(), scheduledAt }), /예약/);
  }
  assert.equal(validatePreferences({ ...defaultPreferences(), scheduledAt: '2099-10-17T19:00' }).scheduledAt, '2099-10-17T19:00');
});
const seat = (zone, row, number, extra = {}) => ({ zone, row, number, available: true, selected: false, ...extra });
test('멜론 실행에는 미선택 NOL 게이트와 다른 티켓처의 설정을 섞지 않는다', () => {
  const input = { ...defaultPreferences(), selected: ['melon'], date: '2099-12-25', time: '19:00', quantity: 2, zones: 'B구역', urls: { melon: 'https://ticket.melon.com/performance/index.htm?prodId=213984', nol: 'https://tickets.interpark.com/gates/ticket/26014431?pass_code=old' }, venues: { nol: 'old-invalid-venue' }, profiles: { nol: { seat: 'x'.repeat(501) } }, seatPreferences: { nol: { old: 'invalid' } } };
  const result = validatePreferences(input, true);
  assert.deepEqual(result.selected, ['melon']);
  assert.deepEqual(result.urls, { melon: input.urls.melon });
  assert.deepEqual(result.venues, {});
  assert.deepEqual(result.profiles, {});
  assert.deepEqual(result.seatPreferences, {});
  assert.equal(input.urls.nol.includes('gates/ticket'), true);
});
test('티켓처별 실행 검증은 미선택 URL·좌석·화면 설정을 실행 대상으로 넘기지 않는다', () => {
  for (const id of ['melon', 'yes24', 'charlotte', 'sejong']) {
    const input = { ...defaultPreferences(), selected: [id], date: '2099-12-25', time: '19:00', zones: 'A구역', urls: { [id]: getProvider(id).home, nol: 'https://tickets.interpark.com/gates/ticket/26014431', unknown: 'https://evil.example' }, profiles: { unknown: null }, seatPreferences: { unknown: null } };
    assert.deepEqual(Object.keys(validatePreferences(input, true).urls), [id]);
  }
});
test('실제 선택한 티켓처의 잘못된 URL·좌석·화면 설정은 계속 거부한다', () => {
  const input = { ...defaultPreferences(), selected: ['yes24'], date: '2099-12-25', time: '19:00', zones: 'A구역', urls: { yes24: getProvider('yes24').home } };
  assert.throws(() => validatePreferences({ ...input, urls: { yes24: 'https://evil.example' } }, true), /공식/);
  assert.throws(() => validatePreferences({ ...input, profiles: { yes24: { seat: 'x'.repeat(501) } } }, true), /선택자/);
  assert.throws(() => validatePreferences({ ...input, seatPreferences: { yes24: {} } }, true), /좌석 설정/);
  assert.throws(() => validatePreferences({ ...input, selected: ['yes24', 'nol'], urls: { ...input.urls, nol: 'https://tickets.interpark.com/gates/ticket/26014431' } }, true), /단일 선택/);
});
test('멜론 예매창은 기존 좌석 설정 없이 열 수 있고 실행에는 선호 좌석을 전달하지 않는다', () => {
  const input = { ...defaultPreferences(), selected: ['melon'], date: '2099-10-17', time: '19:30', urls: { melon: getProvider('melon').home } };
  assert.doesNotThrow(() => validatePreferences(input, true));
  const result = validatePreferences({
    ...input, seatPreferences: { melon: {} },
    profiles: { melon: { seat: 'x'.repeat(501), zone: 'x'.repeat(501), entry: '#entry' } },
  }, true);
  assert.deepEqual(result.seatPreferences, {});
  assert.equal(result.profiles.melon.entry, '#entry');
  assert.equal(result.profiles.melon.seat, '');
  assert.equal(result.profiles.melon.zone, '');
});

test('오픈 전 회차는 멜론 단일 선택과 미래 예약 실행이 필요하며 저장 후 유지된다', () => {
  const input = { ...defaultPreferences(), selected: ['melon'], urls: { melon: 'https://ticket.melon.com/performance' }, date: '2099-10-17', time: '19:00', zones: 'A구역', sessionMode: 'opening', scheduledAt: '2099-09-22T11:00' };
  assert.equal(validatePreferences(input, true).sessionMode, 'opening');
  assert.equal(validatePreferences(JSON.parse(JSON.stringify(input))).sessionMode, 'opening');
  assert.throws(() => validatePreferences({ ...input, scheduledAt: '' }, true), /오픈 시각/);
  assert.throws(() => validatePreferences({ ...input, selected: ['melon', 'nol'], urls: { ...input.urls, nol: 'https://nol.yanolja.com/ticket' } }, true), /단일 선택/);
  assert.throws(() => validatePreferences({ ...input, profiles: { melon: { order: 'entry-first' } } }, true), /날짜/);
});
test('구역 우선순위를 지키고 판매된 좌석과 다른 열을 제외한 연석을 선택한다', () => {
  const seats = [seat('B구역', '1', 1), seat('B구역', '1', 2), seat('A구역', '3', 1), seat('A구역', '3', 2, { available: false }), seat('A구역', '3', 3), seat('A구역', '3', 4), seat('A구역', '4', 5)];
  assert.deepEqual(chooseSeats(seats, { quantity: 2, adjacent: true, zones: 'A구역, B구역', rows: '' }).map(s => s.number), [3, 4]);
  assert.equal(chooseSeats(seats, { quantity: 3, adjacent: true, zones: 'A구역', rows: '' }).length, 0);
  assert.equal(chooseSeats(seats, { quantity: 1, adjacent: true, zones: 'A구역', rows: '4' })[0].number, 5);
});
test('비연석 허용 시에도 이미 선택된 좌석은 제외한다', () => {
  const seats = [seat('A구역', '1', 1, { selected: true }), seat('A구역', '1', 3), seat('A구역', '2', 7)];
  assert.deepEqual(chooseSeats(seats, { quantity: 2, adjacent: false, zones: 'A구역', rows: '' }).map(s => s.number), [3, 7]);
});
test('정확한 구역명을 사용하여 A구역이 AA구역과 잘못 매칭되지 않는다', () => {
  assert.equal(chooseSeats([seat('AA구역', '1', 1)], { quantity: 1, adjacent: false, zones: 'A구역', rows: '' }).length, 0);
});
test('좌석 텍스트에서 구역, 열, 번호를 읽고 알 수 없는 캔버스는 거부한다', () => {
  assert.deepEqual(parseSeat('VIP 1층 A구역 3열 12번'), { zone: '1층 A구역', row: '3', number: 12, valid: true });
  assert.equal(parseSeat('좌석').valid, false);
  assert.equal(parseSeat('', { zone: 'A구역', row: '2', number: '7' }).valid, true);
});

test('선호 열을 입력한 순서대로 선택하고 열 접미사와 전각 숫자를 해석한다', () => {
  const seats = [seat('A구역', '3', 1), seat('A구역', '3', 2), seat('A구역', '5', 7), seat('A구역', '5', 8)];
  assert.deepEqual(chooseSeats(seats, { quantity: 2, adjacent: true, zones: 'A구역', rows: '５열, 3열' }).map(s => s.number), [7, 8]);
  assert.equal(chooseSeats(seats, { quantity: 1, adjacent: false, zones: 'A구역', rows: '5, 3' })[0].row, '5');
});

test('영문과 숫자가 섞인 구역을 다른 구역으로 잘라서 읽지 않는다', () => {
  assert.deepEqual(parseSeat('VIP 1층 A1구역 3열 12번'), { zone: '1층 A1구역', row: '3', number: 12, valid: true });
  assert.deepEqual(parseSeat('B-2구역 가열 4번'), { zone: 'B-2구역', row: '가', number: 4, valid: true });
  assert.equal(parseSeat('', { zone: 'A구역', row: ' ３열 ', number: 4 }).row, '3');
});

test('OP석은 예매처 표기가 달라도 일반석과 다른 좌석으로 읽는다', () => {
  assert.deepEqual(parseSeat('VIP석 1층 OP01열 3번'), { zone: '1층 OP', row: '1', number: 3, valid: true });
  assert.equal(parseSeat('오케스트라피트석 2열 5번').zone, '1층 OP');
  assert.equal(parseSeat('VIP 1층 2열 5번', { parentZone: 'OP구역' }).zone, '1층 OP');
  assert.equal(parseSeat('VIP 1층 2열 5번', { parentZone: 'OP구역', zone: '1층 A구역' }).zone, '1층 A구역');
  assert.equal(parseSeat('VIP 1층 B열 12번', { zone: 'OP' }).row, 'B');
  assert.equal(parseSeat('VIP SHOP 1층 3열 12번').zone, '1층');
  const pit = { ...parseSeat('1층 OP1열 3번'), available: true };
  const regular = seat('1층', '1', 3);
  const both = [pit, regular];
  const one = { quantity: 1, adjacent: true, rows: '' };
  assert.deepEqual(chooseSeats(both, { ...one, preferredSeats: [regular] }), [regular]);
  assert.deepEqual(chooseSeats(both, { ...one, preferredSeats: [pit] }), [pit]);
  assert.deepEqual(chooseSeats(both, { ...one, zones: '오케스트라 피트', rows: 'OP1열' }), [pit]);
  assert.deepEqual(chooseSeats([{ ...pit, available: false }, regular], { ...one, zones: 'OP석' }), []);
});

test('OP 연석은 실제 같은 열과 통로 사이에 있을 때 고른다', () => {
  const two = { quantity: 2, adjacent: true, zones: 'OP석', rows: '' };
  const available = (label, venue) => ({ ...parseSeat(label, {}, venue), available: true });
  const bbch = [21, 22, 23].map(number => available(`OP ${number}번`, 'klarts-bbch'));
  assert.deepEqual(bbch.map(seat => seat.row), ['1', '1', '2']);
  assert.deepEqual(chooseSeats(bbch, two).map(seat => seat.number), [21, 22]);
  assert.deepEqual(chooseSeats(bbch.slice(1), two), []);
  const charlotte = [13, 14, 15].map(number => available(`OP ${number}번`, 'charlotte-theater'));
  assert.deepEqual(chooseSeats(charlotte, two).map(seat => seat.number), [13, 14]);
  assert.deepEqual(chooseSeats(charlotte.slice(1), two), []);
  const unknown = [3, 4].map(number => available(`OP ${number}번`, 'sac-opera'));
  assert.deepEqual(chooseSeats(unknown, two), []);
  assert.deepEqual(chooseSeats(unknown, { ...two, quantity: 1, preferredSeats: [available('OP1열 3번', 'sac-opera')] }), []);
});

test('쉼표만 입력된 선호 구역으로 실행하지 않는다', () => {
  assert.throws(() => validatePreferences({ ...defaultPreferences(), selected: ['yes24'], date: '2099-10-17', time: '19:00', zones: ',, ,', urls: { yes24: getProvider('yes24').home } }, true), /선호 구역/);
});
