import { isPitZone, PIT_ZONE } from './pit-seat.mjs';

const degrees = radians => radians * 180 / Math.PI;

export function numbers(from, to) {
  const direction = from <= to ? 1 : -1;
  return Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + i * direction);
}

// A band describes one contiguous portion of a row, from left to right
// as seen with the stage above the audience.
export function band(row, ids, x, y, dx, dy = 0, bend = 0, zone = '') {
  return { row, ids, x, y, dx, dy, bend, zone };
}

export function pitBand(row, ids, x, y, dx, dy = 0, bend = 0) {
  return band(row, ids, x, y, dx, dy, bend, PIT_ZONE);
}

export function floorPlan(id, label, {
  width = 900, height, bands = [], outline, referenceAreas = [],
  sectionLabels = [], stage, rowLabels, seatWidth: requestedWidth, seatHeight: requestedHeight,
}) {
  const seats = [];
  const labels = new Map();
  const pitLabels = new Map();
  for (const { row, ids, x, y, dx, dy, bend, zone } of bands) {
    const seatZone = zone || label;
    const pit = isPitZone(seatZone);
    const count = ids.length - 1;
    const seatWidth = requestedWidth ?? Math.min(15, Math.max(6, dx * 0.88));
    const seatHeight = requestedHeight ?? Math.min(14, seatWidth * 0.96);
    for (const [i, number] of ids.entries()) {
      if (number === null) continue;
      const cx = x + i * dx;
      const cy = y + i * dy + (count ? bend * Math.sin(i / count * Math.PI) : 0);
      const tangent = dy + (count ? (bend * Math.PI / count) * Math.cos(i / count * Math.PI) : 0);
      const key = JSON.stringify([seatZone, String(row), number]);
      seats.push({ zone: seatZone, row: String(row), number, available: true, panel: id, x: cx - seatWidth / 2, y: cy - seatHeight / 2, width: seatWidth, height: seatHeight, angle: degrees(Math.atan2(tangent, dx)), key, ...(pit ? { pitBand: ids[0] } : {}) });
      const rowKey = JSON.stringify([seatZone, String(row)]);
      if (pit) {
        if (!pitLabels.has(rowKey)) pitLabels.set(rowKey, { key: rowKey, row: row === '0' ? 'OP' : 'OP' + row, x: cx - seatWidth / 2 - 16, y: cy + 3 });
      } else if (!labels.has(rowKey)) labels.set(rowKey, { key: rowKey, row, x: cx - seatWidth / 2 - 10, y: cy + 3 });
    }
  }
  return {
    id, label, mode: 'plan', width, height, seats, outline, referenceAreas,
    sectionLabels, stage, rowLabels: [...pitLabels.values(), ...(rowLabels || labels.values())],
  };
}
