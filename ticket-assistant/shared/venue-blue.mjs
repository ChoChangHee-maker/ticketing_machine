import { band, floorPlan, numbers } from './venue-plan.mjs';

// 블루스퀘어 공연시설 > 우리은행홀 > 좌석 배치도, 객석 1~3층.
const wingLabels = (rows, x, y) => rows.map(row => ({ key: 'row-' + row, row, x, y: y(row) + 3 }));

function firstFloor() {
  const frontEdges = [8, 7, 6, 6, 5, 4, 3];
  const centerY = row => row <= 7 ? 188 + (row - 1) * 14 : 338 + (row - 8) * 14;
  const bands = [...Array.from({ length: 22 }, (_, i) => i + 1).flatMap(row => {
    const first = frontEdges[row - 1] || 1;
    const y = centerY(row);
    const last = first === 1 ? 48 : 49 - first;
    const end = row <= 7 ? (row % 2 ? 31 : 32) : (row % 2 ? 32 : 31);
    return [
      band(row, numbers(first, 15), 282 - (15 - first) * 14.6, y - 2 - (15 - first) * 3.25, 14.6, 3.25),
      band(row, numbers(16, end), end === 31 ? 337 : 331, y, 14.2),
      band(row, numbers(34, last), 604, y - 2, 14.6, -3.25),
    ];
  })];
  return floorPlan('blue-1f', '1층', {
    height: 706,
    bands,
    outline: 'M44 60 H205 L64 245 H43 V625 L268 675 H630 L855 625 V245 H836 L695 60 H856',
    referenceAreas: [
      { label: '오케스트라 피트', x: 365, y: 98, width: 170, height: 39 },
      { label: '휠체어석', x: 86, y: 563, width: 169, height: 22, angle: 12 },
      { label: '휠체어석', x: 643, y: 563, width: 169, height: 22, angle: -12 },
      { label: '가족석', x: 128, y: 631, width: 137, height: 24, angle: 12 },
      { label: '가족석', x: 633, y: 631, width: 137, height: 24, angle: -12 },
    ],
    rowLabels: wingLabels(numbers(1, 23), 307, row => row === 23 ? 584 : centerY(row)),
  });
}

function upperFloor(level) {
  const second = level === 2;
  const rows = numbers(1, second ? 10 : 6);
  const centerY = row => 159 + (row - 1) * 14.7;
  const bands = rows.flatMap(row => {
    const leftFirst = second ? (row >= 6 && row <= 9 ? 3 : 1) : (row === 3 ? 5 : row === 6 ? 1 : 2);
    const leftLast = second ? 15 : 16;
    const rightFirst = second ? 32 : 33;
    const rightLast = second ? (leftFirst === 3 ? 44 : 46) : 49 - leftFirst;
    const midFirst = second ? 16 : 17;
    const midLast = second ? (row <= 5 ? 31 : row === 6 ? 29 : 28) : (row === 6 ? 30 : 32);
    const lastSplit = !second && row === 6;
    const center = lastSplit
      ? [...numbers(17, 23), null, null, ...numbers(24, 30)]
      : numbers(midFirst, midLast);
    const y = centerY(row);
    return [
      band(row, numbers(leftFirst, leftLast), 282 - (leftLast - leftFirst) * 14.8, y - (leftLast - leftFirst) * 3.3, 14.8, 3.3),
      band(row, center, 450 - (center.length - 1) * 7.1, y, 14.2),
      band(row, numbers(rightFirst, rightLast), 615, y, 14.8, -3.3),
    ];
  });
  const bottom = second ? 382 : 326;
  return floorPlan('blue-' + level + 'f', level + '층', {
    height: bottom, bands,
    outline: 'M45 61 L89 72 V105 L325 133 H565 L810 105 V72 L850 61 V' + (bottom - 85) + ' L608 ' + (bottom - 33) + ' H286 L45 ' + (bottom - 85) + ' Z',
    rowLabels: wingLabels(rows, 312, centerY),
  });
}

export const blueFloors = [firstFloor(), upperFloor(2), upperFloor(3)];
