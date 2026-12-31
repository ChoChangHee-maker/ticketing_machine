// Official theater diagram copies, also linked from the venue directory.
import { band, floorPlan, numbers, pitBand } from './venue-plan.mjs';

// 디큐브씨어터 공식 좌석도(1·2층)와 그 도면의 사본을 대조.
function dcubeFloor(level) {
  const label = level + '층';
  const first = level === 1;
  const sideCounts = first
    ? [4, 6, 6, 7, 7, 8, 9, 9, 10, 11, 11, 12, 13, 12, 12, 12, 12, 12, 12]
    : [13, 14, 14, 14, 14, 14, 14, 14, 12, 14, 14, 14];
  const centerY = row => (first ? 143 : 130) + (row - 1) * (first ? 17.35 : 18.2) + (!first && row >= 9 ? 19 : 0);
  const bands = numbers(1, first ? 20 : 12).flatMap(row => {
    const y = centerY(row);
    const middleCount = first && row % 2 === 0 ? 16 : 15;
    const side = sideCounts[row - 1];
    const center = band(row, numbers(1, middleCount), 371 - (middleCount - 1) * 7.32 + (!first && row >= 9 ? 4 : 0), y, 14.64, 0, 0, label + ' B구역');
    return side ? [
      band(row, numbers(1, side), 214 - (side - 1) * 14.45, y - 2.22 * (side - 1), 14.45, 2.22, 0, label + ' A구역'),
      center,
      band(row, numbers(1, side), 530, y, 14.45, -2.22, 0, label + ' C구역'),
    ] : [center];
  });
  return floorPlan('dcube-' + level + 'f', label, {
    width: 744, height: first ? 520 : 405,
    bands: first ? [pitBand('A', numbers(1, 15), 269, 75, 14.6), pitBand('B', numbers(1, 15), 269, 93, 14.6), ...bands] : bands,
    outline: first ? 'M154 94 L28 443 L211 497 H533 L716 443 L590 94' : 'M24 85 L12 337 L215 378 H530 L731 337 L720 85',
    sectionLabels: [{text:'A구역', x:130, y:first ? 502 : 389}, {text:'B구역', x:372, y:first ? 502 : 389}, {text:'C구역', x:616, y:first ? 502 : 389}],
    referenceAreas: first ? [
      {label:'휠체어석', x:33, y:445, width:183, height:19, angle:9},
      {label:'휠체어석', x:528, y:445, width:183, height:19, angle:-9},
    ] : [],
    rowLabels: numbers(1, first ? 20 : 12).flatMap(row => [239, 505].map(x => ({key:row+'-'+x, row, x, y:centerY(row)+3}))),
  });
}

export const dcubeFloors = [dcubeFloor(1), dcubeFloor(2)];
