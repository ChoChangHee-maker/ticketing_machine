export const PIT_ZONE = '1층 OP';
export const UNKNOWN_PIT_ROW = '?';

const pitMarker = /(?:^|[^a-z])OP(?=$|[\s\d·.:_\-()[\]]|[A-Z](?:\s*열|$)|석|열|구역|블록)|오케스트라\s*피트|피트\s*석/i;

export const isPitLabel = text => pitMarker.test(String(text ?? '').normalize('NFKC'));

export function pitZone(text) {
  return (String(text).match(/\d+층/)?.[0] || '1층') + ' OP';
}

export const isPitZone = zone => /^\d+층 OP$/.test(zone);

export function normalizePitRow(row) {
  const value = String(row).normalize('NFKC').trim().replace(/^OP(?:\s*석)?[\s._-]*/i, '').replace(/\s*열$/, '').toUpperCase();
  if (/^\d+$/.test(value)) return String(Number(value));
  return /^[A-Z]$/.test(value) ? value : UNKNOWN_PIT_ROW;
}

export function pitRowLabel(row) {
  return row === '0' || row === UNKNOWN_PIT_ROW ? 'OP석' : `OP석 ${row}열`;
}
