// Seat numbers follow Seoul Arts Center's seatplan_opera.xls. Curves and
// aisle positions are drawn from its public Opera Theater seating diagrams.
const floorPlans = [
  {
    wings: [5, 6, 7, 7, 7, 8, 8, 9, 9, 10, ...Array(14).fill(10)],
    center: Array(24).fill(16),
  },
  { wings: [19, 19, 19, 20, 20, 20, 21, 19], center: [8, 20, 21, 22, 23, 24, 25, 18] },
  { wings: [19, 19, 20, 20, 20, 20, 21], center: [21, 22, 23, 24, 25, 26, 15] },
  { wings: [19, 19, 20, 20, 20, 21], center: [21, 23, 24, 25, 25, 26] },
];

const sequence = count => Array.from({ length: count }, (_, index) => index + 1);

function createFloor(plan, level) {
  const id = 'sac-opera-' + level + 'f';
  const label = level + '층';
  const ground = level === 1;
  const width = 710;
  const middle = width / 2;
  const seats = [];
  const rowLabels = [];
  const pitch = ground ? 18.5 : 14.6;
  const firstY = ground ? 214 : 162;
  const wingHeight = ground ? 3.2 : 4.0;
  const referenceAreas = [];
  const addSeat = (section, row, number, x, y, angle) => {
    const zone = label + ' ' + section + '구역';
    const seatWidth = ground ? 9 : 7.5;
    seats.push({
      zone, row: String(row), number, available: true, panel: id, section,
      x: x - seatWidth / 2, y: y - 5.5, width: seatWidth, height: 11, angle,
      key: JSON.stringify([zone, String(row), number]),
    });
  };

  plan.wings.forEach((count, index) => {
    const row = index + 1;
    const innerX = ground ? 253 : 249 - index * 4.4;
    const innerY = firstY + index * pitch;
    for (const number of sequence(count)) {
      const leftOffset = count - number;
      const rightOffset = number - 1;
      const wingX = offset => innerX - offset * (ground ? 10.3 : 6.5);
      const wingY = offset => innerY - offset * wingHeight - (ground ? 0 : offset ** 2 * 0.05);
      addSeat('A', row, number, wingX(leftOffset), wingY(leftOffset), ground ? 17 : 35);
      addSeat('C', row, number, width - wingX(rightOffset), wingY(rightOffset), ground ? -17 : -35);
    }
    rowLabels.push(
      { key: 'left-' + row, row, x: innerX + 11, y: innerY + 3 },
      { key: 'right-' + row, row, x: width - innerX - 11, y: innerY + 3 },
    );
  });

  plan.center.forEach((count, index) => {
    const row = index + 1;
    const ordinaryWidth = level === 3 && row === 7 ? 20 : count;
    const hasAisle = level === 2 && (row === 1 || row === 8);
    const units = ground ? 10 : 8.2;
    const centerY = (ground ? 222 : level === 2 ? 183 : 174) + index * pitch;
    const centerX = number => middle + (number - (ordinaryWidth + 1) / 2) * units
      + (hasAisle ? (number <= count / 2 ? -1 : 1) * (row === 1 ? 7 : 31) : 0);
    for (const number of sequence(count)) {
      const x = centerX(number);
      addSeat('B', row, number, x, centerY - ((x - middle) / (ground ? 32 : 27)) ** 2, 0);
    }
    if (level === 3 && row === 7) {
      referenceAreas.push({
        label: '하우스석', x: centerX(16) - 4, y: centerY - 7, width: 41, height: 13,
      });
    }
    if (level === 2 && row === 1) {
      rowLabels.push({ key: 'center-front', row, x: centerX(1) - 10, y: centerY + 3 });
    }
  });

  if (ground) {
    const pit = floorPlan(id, label, {
      height: 721,
      bands: [1, 2].flatMap(row => {
        const y = 129 + row * 17;
        return [
          pitBand(row, numbers(1, 6), 222, y - 8, 10, 1.6),
          pitBand(row, numbers(7, 18), 300, y, 10, 0, 3),
          pitBand(row, numbers(19, 24), 438, y, 10, -1.6),
        ];
      }),
    });
    seats.unshift(...pit.seats);
    rowLabels.unshift(...pit.rowLabels);
    referenceAreas.push(
      { label: 'BOX 1', x: 82, y: 320, width: 47, height: 339 },
      { label: 'BOX 2', x: 581, y: 320, width: 47, height: 339 },
      { label: '휠체어석', x: 208, y: 663, width: 294, height: 22 },
    );
  } else {
    for (const row of sequence(3)) {
      const prefix = level === 2 ? '발코니' : 'BOX';
      const y = 55 + (row - 1) * 20;
      const x = 22 + (row - 1) * 9;
      referenceAreas.push(
        { label: prefix + ' ' + row, x, y, width: 58, height: 17 },
        { label: prefix + ' ' + (7 - row), x: width - x - 58, y, width: 58, height: 17 },
      );
    }
    if (level === 3) referenceAreas.push({ label: '휠체어석', x: 248, y: 280, width: 214, height: 19 });
  }

  const height = ground ? 721 : 328;
  return {
    id, label, mode: 'plan', width, height, seats, rowLabels, referenceAreas,
    outline: ground
      ? 'M180 67 Q182 186 75 200 L70 650 L144 699 L180 670 Q355 751 530 670 L566 699 L640 650 L635 200 Q528 186 530 67'
      : 'M115 50 L30 162 Q111 289 249 304 Q355 328 461 304 Q599 289 680 162 L595 50',
    sectionLabels: ground
      ? [{ text: 'A블록', x: 218, y: 178 }, { text: 'B블록', x: middle, y: 192 }, { text: 'C블록', x: 492, y: 178 }]
      : [{ text: 'A블록', x: 182, y: 100 }, { text: 'B블록', x: middle, y: 150 }, { text: 'C블록', x: 528, y: 100 }],
  };
}

export const operaFloors = floorPlans.map((plan, index) => createFloor(plan, index + 1));
import { floorPlan, numbers, pitBand } from './venue-plan.mjs';

