import { useState } from 'react';
import { CheckCircle2, ExternalLink, LoaderCircle, MapPin, Search } from 'lucide-react';
import { isVenueSeatPreferenceOutdated, matchingPreference, seatKey } from '../shared/seat-map.mjs';
import { VENUES } from '../shared/venues.mjs';
import { isPitZone, pitRowLabel } from '../shared/pit-seat.mjs';
import './seat-map.css';

const seatLabel = ({ zone, row, number }) => isPitZone(zone)
  ? `${zone.replace(/ OP$/, '')} ${pitRowLabel(row)} ${number}번`
  : `${zone} ${row}열 ${number}번`;

export default function SeatMapPreferences({ providers, config, busy, connected, supported, locked, performanceInfo, onInspect, onVenueChange, onChange }) {
  return <div className="seat-map-preferences">
    <p className="seat-map-intro">공연 주소에서 공연장을 찾은 뒤, 그 공연장의 기준 좌석도에서 원하는 좌석을 눌러주세요. 예매창을 미리 여는 기능이 아니며 선택한 자리는 실행할 때 잔여 여부를 확인합니다.</p>
    {!providers.length && <div className="seat-map-empty">티켓처와 공연 주소를 먼저 선택해주세요.</div>}
    {providers.map(provider => <ProviderVenueMap key={provider.id} {...{ provider, config, busy, connected, supported, locked, performanceInfo, onInspect, onVenueChange, onChange }} />)}
  </div>;
}

function ProviderVenueMap({ provider, config, busy, connected, supported, locked, performanceInfo, onInspect, onVenueChange, onChange }) {
  const id = provider.id;
  const info = performanceInfo[id];
  const venueId = config.venues?.[id] || '';
  const venue = VENUES.find(item => item.id === venueId);
  const preference = matchingPreference(config, id);
  const saved = config.seatPreferences?.[id];
  const outdated = saved?.venueId === venueId && isVenueSeatPreferenceOutdated(saved);
  const chosen = preference?.seats || [];
  const selectedKeys = new Set(chosen.map(seatKey));
  const [floorId, setFloorId] = useState('');
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState('');
  const floor = venue?.floors.find(item => item.id === floorId) || venue?.floors[0];
  const hasPit = floor?.seats.some(seat => isPitZone(seat.zone));
  const reading = busy['inspect-' + id];
  const selectionLocked = locked || !supported;
  const rowGroups = floor ? [...new Map(floor.seats.map(seat => [`${seat.zone}\u0000${seat.row}`, { zone: seat.zone, row: seat.row }])).values()] : [];

  function checkedTime(value) {
    if (!value) return '';
    return new Intl.DateTimeFormat('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value));
  }

  function choose(items) {
    const allSelected = items.every(seat => selectedKeys.has(seatKey(seat)));
    const keys = new Set(items.map(seatKey));
    const next = allSelected
      ? chosen.filter(seat => !keys.has(seatKey(seat)))
      : [...chosen, ...items.filter(seat => !selectedKeys.has(seatKey(seat))).map(({ zone, row, number }) => ({ zone, row, number }))];
    if (next.length > 1000) {
      setError('선호 좌석은 티켓처별로 1,000석까지 지정할 수 있습니다. 층이나 열을 더 좁혀주세요.');
      return;
    }
    setError('');
    onChange(id, {
      url: config.urls[id].trim(), date: '', time: '', venueId: venue.id,
      ...(venue.layoutRevision ? { layoutRevision: venue.layoutRevision } : {}), seats: next,
    });
  }

  return <article className="provider-seat-map">
    <div className="seat-map-heading"><div><strong>{provider.name}{venue ? ` · ${venue.name}` : ''}</strong><span>{info?.title || config.title || '선택한 공연'}{info?.venue && info.venue !== venue?.name ? ` · 확인된 공연장: ${info.venue}` : ''}</span></div><b>{chosen.length}석 선호</b></div>
    <div className="seat-map-actions">
      <button type="button" className="button secondary" disabled={locked || !connected || !supported || reading || !config.urls[id]} onClick={() => onInspect(id)}>{reading ? <LoaderCircle size={14} className="spin" /> : <Search size={14} />} {info ? '공연 정보 다시 확인' : '공연 정보 확인'}</button>
      <label className="venue-picker"><span className="sr-only">{provider.name} 공연장 직접 선택</span><select disabled={locked || reading} value={venueId} onChange={event => onVenueChange(id, event.target.value)}><option value="">공연장을 직접 선택하세요</option>{VENUES.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
    </div>
    {info && <div className={`performance-proof ${info.complete ? 'complete' : 'partial'}`} role="status">
      <div className="performance-proof-title"><CheckCircle2 size={17} /><span><strong>{info.complete ? '공연 정보 확인 완료' : '공연 정보 일부 확인'}</strong><small>{info.provider || provider.name} 공식 페이지에서 읽었습니다.</small></span></div>
      <dl><div><dt>작품</dt><dd>{info.title || '작품명을 찾지 못했습니다.'}</dd></div><div><dt>공연장</dt><dd>{info.venue || '공연장을 찾지 못했습니다.'}</dd></div><div><dt>확인 주소</dt><dd><a href={info.finalUrl || info.url} target="_blank" rel="noreferrer">{info.host || info.finalUrl || info.url} <ExternalLink size={11} /></a></dd></div><div><dt>확인 시각</dt><dd>{checkedTime(info.checkedAt)}</dd></div></dl>
    </div>}
    {connected && !supported && <div className="seat-map-message" role="alert"><p>이 기능이 포함된 새 서버가 필요합니다. 기존 실행 창을 닫고 프로그램을 다시 시작해주세요.</p></div>}
    {info && !info.venueId && <div className="seat-map-message" role="status"><p>{info.venue ? `공연장은 “${info.venue}”로 확인했지만 등록된 좌석도가 없습니다.` : '공연 페이지에서 공연장 이름을 자동으로 찾지 못했습니다.'} 위 목록에서 공연장을 직접 선택할 수 있습니다.</p></div>}
    {!venue && <div className="seat-map-empty">공연 주소를 입력하고 ‘공연장에서 좌석도 찾기’를 누르거나 공연장을 직접 선택해주세요.</div>}
    {venue && <>
      <div className="venue-map-meta"><div><MapPin size={15} /><span><strong>{venue.name}</strong><small>{venue.accuracy === 'reference' ? '공식 자료 기반 단순 도면' : '공식 기본 좌석도 반영'}</small></span></div><a href={venue.source} target="_blank" rel="noreferrer">공식 좌석도 확인 <ExternalLink size={12} /></a></div>
      <p className="venue-map-note">{venue.note}</p>
      {outdated && <p className="seat-map-message" role="status">공연장 좌석도가 바뀌었습니다. 희망 좌석을 다시 선택해주세요.</p>}
      <div className="seat-map-toolbar"><div className="floor-tabs" role="tablist" aria-label={`${venue.name} 층 선택`}>{venue.floors.map(item => <button type="button" role="tab" aria-selected={item.id === floor.id} key={item.id} onClick={() => setFloorId(item.id)}>{item.label}</button>)}</div><label>확대<input type="range" min="0.75" max="3" step="0.25" value={zoom} onChange={event => setZoom(Number(event.target.value))} /></label></div>
      <div className="seat-map-legend"><span><i className="seat-legend selected" />희망 좌석</span><span><i className="seat-legend" />기준 좌석</span>{hasPit && <span><i className="seat-legend pit" />OP석</span>}{floor.referenceAreas?.length > 0 && <span><i className="seat-legend unavailable" />위치 참고</span>}<span>무대가 위쪽입니다</span></div>
      <SeatDiagram key={floor.id} floor={floor} selectedKeys={selectedKeys} zoom={zoom} locked={selectionLocked} onChoose={seat => choose([seat])} />
      <div className="seat-group-actions"><strong>{floor.label}의 열을 한 번에 선택</strong><div>{rowGroups.map(group => {
        const seats = floor.seats.filter(seat => seat.zone === group.zone && seat.row === group.row);
        const name = isPitZone(group.zone) ? pitRowLabel(group.row) : `${group.zone.replace(floor.label, '').trim()} ${group.row}열`.trim();
        return <button type="button" key={`${group.zone}-${group.row}`} disabled={selectionLocked} aria-pressed={seats.every(seat => selectedKeys.has(seat.key))} onClick={() => choose(seats)}>{name}</button>;
      })}</div></div>
      <p className="seat-map-caption">{hasPit ? 'OP석은 선택한 회차에서 판매 중일 때만 선택을 시도합니다.' : '실제 판매 좌석과 공연별 통제석은 공식 예매창에서 확인합니다.'}</p>
    </>}
    {chosen.length > 0 && <div className="chosen-seats"><div><strong>선택한 순서대로 우선 확인 · {chosen.length}석</strong><button type="button" disabled={locked} onClick={() => onChange(id, { ...preference, seats: [] })}>모두 해제</button></div><p>{chosen.slice(0, 10).map(seatLabel).join(' · ')}{chosen.length > 10 ? ` 외 ${chosen.length - 10}석` : ''}</p></div>}
    {error && <p role="alert" className="seat-map-error">{error}</p>}
  </article>;
}

function SeatDiagram({ floor, selectedKeys, zoom, locked, onChoose }) {
  const wide = floor.width >= 850;
  const width = `clamp(${(wide ? 730 : 600) * zoom}px, ${100 * zoom}%, ${(wide ? 850 : 660) * zoom}px)`;
  const stage = floor.stage || { x: floor.width * 0.3, y: 18, width: floor.width * 0.4, height: 38 };
  return <div className="seat-diagram-scroll plan-diagram-scroll"><svg className="seat-diagram venue-diagram plan-diagram" style={{ width }} viewBox={`0 0 ${floor.width} ${floor.height}`} aria-label={`${floor.label} 기준 좌석 배치도`}>
    {floor.outline && <path className="diagram-outline" d={floor.outline} />}
    <rect className="diagram-stage" {...stage} rx="6" />
    <text className="diagram-stage-label" x={stage.x + stage.width / 2} y={stage.y + stage.height / 2} dominantBaseline="central" textAnchor="middle">STAGE</text>
    {floor.sectionLabels?.map(item => <text className="diagram-section-label" key={item.text} x={item.x} y={item.y} textAnchor="middle">{item.text}</text>)}
    {floor.referenceAreas?.map(({ label, x, y, width, height, angle }) => {
      const cx = x + width / 2;
      const cy = y + height / 2;
      return <g key={`${x}-${y}`} className="diagram-reference" transform={angle ? `rotate(${angle} ${cx} ${cy})` : undefined}>
        <rect x={x} y={y} width={width} height={height} rx="5" />
        {label && <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central">{label}</text>}
      </g>;
    })}
    {floor.rowLabels.map(item => <text className="diagram-row-label" key={item.key} x={item.x} y={item.y} textAnchor="middle">{item.row}</text>)}
    {floor.seats.map(seat => {
      const selected = selectedKeys.has(seat.key);
      const label = seatLabel(seat);
      return <g key={seat.key} role="button" tabIndex={locked ? -1 : 0} aria-label={label} aria-pressed={selected} aria-disabled={locked} className={`diagram-seat ${isPitZone(seat.zone) ? 'diagram-seat-pit' : ''} ${selected ? 'chosen' : ''}`} transform={seat.angle ? `rotate(${seat.angle} ${seat.x + seat.width / 2} ${seat.y + seat.height / 2})` : undefined} onClick={() => { if (!locked) onChoose(seat); }} onKeyDown={event => { if (!locked && ['Enter', ' '].includes(event.key)) { event.preventDefault(); onChoose(seat); } }}><title>{label}{selected ? ' · 희망 좌석' : ''}</title><rect x={seat.x} y={seat.y} width={seat.width} height={seat.height} rx={Math.min(3, seat.width / 5)} /><text x={seat.x + seat.width / 2} y={seat.y + seat.height / 2} dominantBaseline="central" textAnchor="middle" fontSize={seat.number > 99 ? seat.width * 0.39 : seat.number > 9 ? seat.width * 0.54 : seat.width * 0.68}>{seat.number}</text></g>;
    })}
  </svg></div>;
}
