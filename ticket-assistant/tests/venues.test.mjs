import test from 'node:test';
import assert from 'node:assert/strict';
import { VENUES, findVenue, getVenue } from '../shared/venues.mjs';
import { PIT_ZONE } from '../shared/pit-seat.mjs';

test('요청한 대극장과 기존 공연장을 이름 변형으로 찾는다', () => {
  const names = {
    '광림아트센터 BBCH홀': 'klarts-bbch',
    '디큐브씨어터': 'dcube-theater',
    '디큐브 링크아트센터': 'dcube-theater',
    '샤롯데씨어터': 'charlotte-theater',
    '예술의전당 CJ토월극장': 'sac-cj-towol',
    '예술의전당 오페라극장': 'sac-opera',
    '충무아트센터 대극장': 'chungmu-grand',
    '코엑스아티움 우리은행홀': 'coex-artium',
    '홍익대학교 대학로 아트센터 대극장': 'hongik-daehakro-grand',
    'LG아트센터 서울 LG SIGNATURE 홀': 'lg-signature',
    '블루스퀘어 우리은행홀': 'blue-square-woori',
    '세종문화회관 대극장': 'sejong-grand',
    '링크아트센터 PAYCO홀': 'link-payco',
  };
  for (const [name, id] of Object.entries(names)) assert.equal(findVenue(`공연장: ${name}`)?.id, id, name);
  assert.equal(new Set(VENUES.map(venue => venue.id)).size, VENUES.length);
});

test('공연장 도면은 중복되지 않는 실제 선택 키와 공식 자료 주소를 가진다', () => {
  for (const venue of VENUES) {
    assert.match(venue.source, /^https?:\/\//);
    assert.ok(venue.floors.length > 0, venue.name);
    for (const floor of venue.floors) {
      assert.equal(floor.mode, 'plan');
      assert.ok(floor.seats.every(seat => seat.x >= 0 && seat.y >= 0 && seat.x + seat.width <= floor.width && seat.y + seat.height <= floor.height), floor.id);
      assert.ok(floor.seats.length > 0, `${venue.name} ${floor.label}`);
      assert.equal(new Set(floor.seats.map(seat => seat.key)).size, floor.seats.length, `${venue.name} ${floor.label}`);
      assert.ok(floor.seats.every(seat => seat.zone && seat.row && Number.isInteger(seat.number)));
    }
  }
  assert.equal(getVenue('sejong-grand').floors[0].seats.length, 1016);
  assert.equal(getVenue('sejong-grand').floors[1].seats.length, 954);
  assert.equal(getVenue('sejong-grand').floors[2].seats.length, 1028);
  assert.equal(getVenue('dcube-theater').floors[0].seats.filter(seat => seat.zone !== PIT_ZONE).length, 680);
  assert.equal(getVenue('dcube-theater').floors[1].seats.length, 510);
  assert.ok(getVenue('klarts-bbch').floors[0].seats.some(seat => seat.row === 'A' && seat.number === 6));
});

test('오페라극장 좌석도는 층별 좌석 번호와 중앙 통로를 반영한다', () => {
  const [first, second, third, fourth] = getVenue('sac-opera').floors;
  const seats = (floor, section, row) => floor.seats.filter(seat => seat.section === section && seat.row === String(row));
  assert.deepEqual(seats(first, 'A', 1).map(seat => seat.number), [1, 2, 3, 4, 5]);
  assert.ok(seats(first, 'A', 23).length > seats(first, 'A', 1).length);
  assert.equal(seats(first, 'B', 25).length, 0);
  const front = seats(second, 'B', 1);
  const back = seats(second, 'B', 8);
  assert.equal(front.length, 8);
  assert.equal(back.length, 18);
  assert.ok(front[4].x - front[3].x > front[1].x - front[0].x);
  assert.ok(back[9].x - back[8].x > back[1].x - back[0].x);
  assert.equal(seats(third, 'B', 7).at(-1).number, 15);
  assert.equal(seats(fourth, 'B', 6).at(-1).number, 26);
});

test('공식 도면의 극장별 통로, 층별 열 수와 번호 방향을 유지한다', () => {
  const [blueFirst, blueSecond, blueThird] = getVenue('blue-square-woori').floors;
  const blueRow = (floor, row) => floor.seats.filter(seat => Number(seat.row) === row).sort((a, b) => a.x - b.x);
  assert.deepEqual([blueFirst, blueSecond, blueThird].map(floor => floor.seats.length), [958, 430, 270]);
  assert.equal(blueRow(blueSecond, 10).at(-1).number, 46);
  assert.equal(blueRow(blueThird, 7).length, 0);
  const firstRow = blueRow(blueFirst, 1);
  assert.ok(firstRow.find(seat => seat.number === 16).x - firstRow.find(seat => seat.number === 15).x > 35);
  const yOfCenter = row => blueRow(blueFirst, row).find(seat => seat.number === 16).y;
  assert.ok(yOfCenter(8) - yOfCenter(7) > 4 * (yOfCenter(9) - yOfCenter(8)));

  const sejongFirst = getVenue('sejong-grand').floors[0];
  assert.deepEqual(sejongFirst.seats.filter(s => s.zone === '1층 A구역' && s.row === '2').map(s => s.number), [6, 7, 8, 9, 10, 11]);
  const bugSeats = getVenue('link-bugs').floors[0].seats.filter(seat => seat.row === 'A');
  assert.equal(bugSeats[0].number, 22);
  assert.equal(bugSeats.at(-1).number, 1);
  assert.deepEqual(getVenue('coex-artium').floors.map(floor => floor.seats.filter(seat => seat.zone !== PIT_ZONE).length), [693, 244]);
  assert.deepEqual(getVenue('hongik-daehakro-grand').floors.map(floor => floor.seats.filter(seat => seat.zone !== PIT_ZONE).length), [409, 253]);
});

test('확인된 OP석은 1층의 실제 열과 통로에 표시한다', () => {
  const expected = {
    'sac-opera': {1: 24, 2: 24}, 'sac-cj-towol': {1: 19, 2: 22, 3: 22},
    'dcube-theater': {A: 15, B: 15}, 'klarts-bbch': {1: 22, 2: 24},
    'charlotte-theater': {0: 22}, 'coex-artium': {1: 28, 2: 29},
    'hongik-daehakro-grand': {1: 14, 2: 18}, 'lg-signature': {1: 16, 2: 21, 3: 24, 4: 25, 5: 26},
  };
  for (const venue of VENUES) {
    const [first, ...upper] = venue.floors;
    const counts = {};
    for (const seat of first.seats.filter(seat => seat.zone === PIT_ZONE)) counts[seat.row] = (counts[seat.row] || 0) + 1;
    assert.deepEqual(counts, expected[venue.id] || {}, venue.name);
    assert.ok(upper.every(floor => floor.seats.every(seat => seat.zone !== PIT_ZONE)), venue.name);
  }
  const first = getVenue('charlotte-theater').floors[0];
  const pit = first.seats.filter(seat => seat.zone === PIT_ZONE);
  assert.equal(pit[0].number, 12);
  assert.equal(pit.at(-1).number, 33);
  assert.notEqual(pit.find(seat => seat.number === 14).pitBand, pit.find(seat => seat.number === 15).pitBand);
});
