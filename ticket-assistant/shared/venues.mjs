import { bbchFloors, chungmuFloors, coexFloors, hongikFloors } from './venue-auditoria.mjs';
import { blueFloors } from './venue-blue.mjs';
import { charlotteFloors } from './venue-charlotte.mjs';
import { dcubeFloors } from './venue-dcube.mjs';
import { lgFloors } from './venue-lg.mjs';
import { bugsFloors, paycoFloors } from './venue-link.mjs';
import { operaFloors } from './venue-sac-opera.mjs';
import { sejongFloors } from './venue-sejong.mjs';
import { towolFloors } from './venue-towol.mjs';

export const VENUES = [
  { id: 'blue-square-woori', name: '블루스퀘어 우리은행홀', aliases: ['블루스퀘어 우리은행홀', '블루스퀘어 신한카드홀', '블루스퀘어 삼성전자홀'], source: 'https://www.bluesquare.kr/pages/intro/fac.php', accuracy: 'standard', layoutRevision: 1, note: '공식 우리은행홀 1~3층의 좌석 번호, 측면 객석 각도와 통로를 반영했습니다. 피트 76석의 개별 번호는 공개 도면에서 확인되지 않습니다. 판매하는 회차에서는 구역·열 직접 입력으로 OP석을 찾을 수 있습니다.', floors: blueFloors },
  { id: 'dcube-theater', name: '디큐브 링크아트센터 디큐브씨어터', aliases: ['디큐브 링크아트센터 디큐브씨어터', '디큐브 링크아트센터', '디큐브링크아트센터', '디큐브씨어터', '디큐브 시어터', 'D-CUBE THEATER', 'D-CUBE LINK ARTS CENTER', '대성 디큐브아트센터'], source: 'https://www.d3art.co.kr/oart/OAFRDcube.droafr?goTo=acting1', accuracy: 'standard', layoutRevision: 1, note: '공개된 디큐브씨어터 1·2층 도면의 구역별 좌석과 2층 가로 통로를 반영했습니다. 피트 A·B열을 선택할 수 있으며 휠체어석은 위치로 표시합니다.', floors: dcubeFloors },
  { id: 'klarts-bbch', name: '광림아트센터 BBCH홀', aliases: ['광림아트센터 BBCH홀', '광림아트센터 비비씨에이치홀', 'BBCH홀'], source: 'http://www.klarts.kr/seat', accuracy: 'standard', layoutRevision: 1, note: '공식 도면의 A~Z열, 세 객석 블록과 후방 공간을 반영했습니다. 1층 OP석 1~46번을 두 줄로 표시합니다. 휠체어석과 후방 보조 좌석은 위치로 표시합니다.', floors: bbchFloors },
  { id: 'charlotte-theater', name: '샤롯데씨어터', aliases: ['샤롯데씨어터', '샤롯데시어터', 'Charlotte Theater'], source: 'https://www.charlottetheater.co.kr/stage/seat_guide.asp', accuracy: 'standard', layoutRevision: 1, note: '극장 공식 좌석 목록과 배치도를 대조해 반영했습니다. 1층 OP석 12~33번을 선택할 수 있으며 휠체어석은 위치로 표시합니다.', floors: charlotteFloors },
  { id: 'sac-cj-towol', name: '예술의전당 CJ 토월극장', aliases: ['예술의전당 CJ 토월극장', 'CJ 토월극장', 'CJ토월극장'], source: 'https://www.sac.or.kr/site/main/content/cjTowolTheater?seatChart=y', accuracy: 'standard', layoutRevision: 1, note: '예술의전당 대관용 좌석 자료와 층별 도면을 반영했습니다. OP 1~3열을 선택할 수 있으며 휠체어석은 위치로 표시합니다.', floors: towolFloors },
  { id: 'sac-opera', name: '예술의전당 오페라극장', aliases: ['예술의전당 오페라극장', '오페라극장'], source: 'https://www.sac.or.kr/site/main/content/operaTheater', accuracy: 'standard', layoutRevision: 1, note: '예술의전당 공식 1~4층 도면의 A·B·C블록과 열별 좌석 번호를 반영했습니다. OP 1·2열을 선택할 수 있으며 박스·발코니·휠체어석은 위치로 표시합니다.', floors: operaFloors },
  { id: 'chungmu-grand', name: '충무아트센터 대극장', aliases: ['충무아트센터 대극장', '충무아트홀 대극장'], source: 'https://www.caci.or.kr/home/display/region/content/JSVFRmpiM1IrckZCdE81blFpeWF6bFBKV1MvOFBsKzRoczRlNy9nOVhtRVA1bz0=', accuracy: 'standard', layoutRevision: 1, note: '공식 1~3층 도면에 표시된 A·B·C구역 번호와 층별 형태를 반영했습니다. 측면석·휠체어석은 위치로 표시합니다.', floors: chungmuFloors },
  { id: 'coex-artium', name: '코엑스아티움 우리은행홀', aliases: ['코엑스아티움 우리은행홀', '코엑스아티움', 'coexartium'], source: 'https://coexartium.co.kr/coex/seatPlan', accuracy: 'standard', layoutRevision: 1, note: '공식 1·2층 도면의 A·B·C구역과 층별 열·번호를 반영했습니다. 1층 OP 1·2열을 선택할 수 있으며 휠체어석은 위치로 표시합니다.', floors: coexFloors },
  { id: 'hongik-daehakro-grand', name: '홍익대 대학로 아트센터 대극장', aliases: ['홍익대 대학로 아트센터 대극장', '홍익대학교 대학로 아트센터 대극장', '홍익대 아트센터 대극장'], source: 'https://artscenter.hongik.ac.kr/artcenter/010303.do', accuracy: 'standard', layoutRevision: 1, note: '공식 1·2층의 측면 블록과 중앙 객석을 반영했습니다. 1층 OP 1·2열을 선택할 수 있으며 휠체어석은 위치로 표시합니다.', floors: hongikFloors },
  { id: 'lg-signature', name: 'LG아트센터 서울 LG SIGNATURE 홀', aliases: ['LG아트센터 서울 LG SIGNATURE 홀', 'LG SIGNATURE 홀', 'LG 시그니처 홀', 'LG아트센터 서울'], source: 'https://www.lgart.com/home/display/region/content/JSVFVEttNlczRTZZaGZIYUs5ckNNM0hHTDBQRVcrak5adTFTcFE2YkVYRTBGVT0=', accuracy: 'standard', layoutRevision: 1, note: '공식 1~3층 도면의 곡선 객석과 가로 통로를 반영했습니다. 1층 OP 1~5열을 선택할 수 있으며 측면 발코니는 위치로 표시합니다.', floors: lgFloors },
  { id: 'sejong-grand', name: '세종문화회관 세종대극장', aliases: ['세종대극장', '세종문화회관 대극장', '세종문화회관 세종대극장'], source: 'https://www.sejongpac.or.kr/portal/main/contents.do?menuNo=200368', accuracy: 'standard', layoutRevision: 1, note: '공식 층별 도면의 블록과 구역 안에서 이어지는 좌석 번호를 반영했습니다. 휠체어 구간은 위치로 표시합니다.', floors: sejongFloors },
  { id: 'link-payco', name: '링크아트센터 PAYCO홀', aliases: ['링크아트센터 페이코홀', '링크아트센터 PAYCO홀', 'PAYCO홀', '페이코홀'], source: 'https://www.linkartcenter.co.kr/rent', accuracy: 'standard', layoutRevision: 1, note: '대관용 좌석 자료의 A~S열 번호, 통로와 조정실 위치를 반영했습니다.', floors: paycoFloors },
  { id: 'link-bugs', name: '링크아트센터 BUGS홀', aliases: ['링크아트센터 벅스홀', '링크아트센터 BUGS홀', 'BUGS홀', '벅스홀'], source: 'https://www.linkartcenter.co.kr/rent', accuracy: 'standard', layoutRevision: 1, note: '대관용 좌석 자료의 A~O열과 후방 가로 통로를 반영했습니다. 무대를 위에 두면 오른쪽부터 1번입니다.', floors: bugsFloors },
];

export function getVenue(id) {
  const venue = VENUES.find(item => item.id === id);
  if (!venue) throw new Error('등록되지 않은 공연장입니다.');
  return venue;
}

export function findVenue(name) {
  const normalized = String(name || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  if (!normalized) return null;
  return VENUES.find(venue => venue.aliases.some(alias => normalized.includes(alias.normalize('NFKC').replace(/\s+/g, '').toLowerCase()))) || null;
}
