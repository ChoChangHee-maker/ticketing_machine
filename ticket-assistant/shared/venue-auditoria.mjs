import { band, floorPlan, numbers, pitBand } from './venue-plan.mjs';

// Every count comes from the corresponding venue's published numbered chart.
const repeated = (count, value) => Array(count).fill(value);

function threeBlocks(id, level, { left, center, right = left, width = 900, height, firstY, pitch, dx, tilt, aisle, mid = 450, referenceAreas = [], outline, stagger = 0, zoneNames = true, pit = [] }) {
  const label = level + '층';
  const yAt = index => firstY + index * pitch + (aisle && index >= aisle[0] ? aisle[1] : 0);
  const length = Math.max(left.length, center.length, right.length);
  const bands = Array.from({length}, (_, index) => {
    const row = index + 1;
    const y = yAt(index);
    const groups = [];
    if (left[index]?.length) groups.push(band(row, left[index], 289 - (left[index].length - 1) * dx, y - (left[index].length - 1) * tilt, dx, tilt, 0, zoneNames ? label + ' A구역' : label));
    if (center[index]?.length) groups.push(band(row, center[index], mid - (center[index].length - 1) * dx / 2 + (index % 2 ? stagger : 0), y, dx, 0, 0, zoneNames ? label + ' B구역' : label));
    if (right[index]?.length) groups.push(band(row, right[index], width - 289, y, dx, -tilt, 0, zoneNames ? label + ' C구역' : label));
    return groups;
  }).flat();
  const rowLabels = Array.from({length}, (_, i) => [309, width - 309].map(x => ({key:x+'-'+i,row:i+1,x,y:yAt(i)+4}))).flat();
  return floorPlan(id + '-' + level + 'f', label, {
    width, height, bands: [...pit, ...bands], outline, referenceAreas, rowLabels,
    sectionLabels: zoneNames ? ['A','B','C'].map((text,i)=>({text:text+'구역',x:[196,mid,width-196][i],y:firstY-35})) : [],
  });
}

const ranges = counts => counts.map(count => count ? numbers(1, count) : []);
const curvedRoom = 'M213 66 Q183 105 100 112 L85 470 L241 512 H659 L815 470 L800 112 Q717 105 687 66';
const upperRoom = 'M99 56 Q450 132 801 56 L822 317 Q450 424 78 317 Z';
const wheelchair = (x,y,width=92) => ({label:'휠체어석',x,y,width,height:18});

export const hongikFloors = [
  threeBlocks('hongik', 1, {
    left:ranges([5,6,6,6,5,5,...repeated(6,6),5,5,5,6,6]),
    center:ranges([7,14,15,14,15,14,15,14,15,14,15,14,15,14,15,7]),
    right:ranges([5,6,6,6,5,5,...repeated(6,6),5,5,5,6,6]),
    firstY:154,pitch:20,dx:15,tilt:2.7,height:528,outline:curvedRoom,stagger:3,
    pit: [
      pitBand(1, numbers(1, 14), 359, 79, 14),
      pitBand(2, numbers(1, 2), 309, 93, 14, 3),
      pitBand(2, numbers(3, 16), 359, 101, 14),
      pitBand(2, numbers(17, 18), 577, 96, 14, -3),
    ],
    referenceAreas:[wheelchair(318,143,47),wheelchair(537,143,47),wheelchair(507,444)],
  }),
  threeBlocks('hongik', 2, {
    left:ranges(repeated(8,6)),center:ranges([15,14,15,14,15,14,15,14,15,14,12]),
    firstY:115,pitch:22,dx:15,tilt:2.2,height:386,outline:upperRoom,stagger:3,
  }),
];

export const coexFloors = [
  threeBlocks('coex',1,{
    left:ranges(Array.from({length:21},(_,i)=>[6,7,15,16].includes(i)?7:8)),
    center:ranges([16,15,16,15,16,15,16,15,16,15,...repeated(11,16),17,17]),
    firstY:161,pitch:21,dx:14,tilt:2.2,height:680,stagger:7,
    outline:'M178 70 H722 L814 113 V660 H86 V113 Z',
    pit: [pitBand(1, numbers(1, 28), 288, 83, 12), pitBand(2, numbers(1, 29), 282, 104, 12)],
    referenceAreas:[wheelchair(192,611),wheelchair(616,611)],
  }),
  threeBlocks('coex',2,{
    left:ranges([...repeated(6,8),5,4]),center:ranges([16,16,17,17,17,17,14,16]),
    firstY:134,pitch:30,dx:15,tilt:3.1,height:410,outline:upperRoom,
    referenceAreas:[wheelchair(240,334,48),wheelchair(612,334,48)],
  }),
];

export const chungmuFloors = [
  threeBlocks('chungmu',1,{
    left:ranges([7,7,7,8,...repeated(16,9)]),center:ranges(Array.from({length:20},(_,i)=>i%2?16:17)),
    right:ranges([7,7,7,8,...repeated(16,9),7]),
    firstY:128,pitch:23,dx:15,tilt:2.6,height:648,stagger:4,
    outline:'M204 64 H696 L848 169 V590 L663 634 H237 L52 590 V169 Z',
    referenceAreas:[wheelchair(179,562),{label:'조정실',x:316,y:586,width:269,height:22}],
  }),
  threeBlocks('chungmu',2,{
    left:ranges([...repeated(6,9),7]),center:ranges([16,15,16,15,16,15,16,11,11,11,8]),right:ranges(repeated(6,9)),
    firstY:163,pitch:25,dx:15,tilt:3,height:490,stagger:4,
    outline:'M60 61 L120 124 Q450 162 780 124 L840 61 V433 L653 472 H247 L60 433 Z',
    referenceAreas:[{label:'측면석',x:68,y:66,width:42,height:150,angle:-14},{label:'측면석',x:790,y:66,width:42,height:150,angle:14},wheelchair(254,325,38),wheelchair(618,325,113)],
  }),
  threeBlocks('chungmu',3,{
    left:ranges(repeated(8,9)),center:ranges([16,15,16,15,16,15,16,15]),
    firstY:163,pitch:25,dx:15,tilt:3,height:425,stagger:4,
    outline:'M60 61 L120 124 Q450 162 780 124 L840 61 V363 L653 406 H247 L60 363 Z',
    referenceAreas:[{label:'측면석',x:68,y:66,width:42,height:150,angle:-14},{label:'측면석',x:790,y:66,width:42,height:150,angle:14}],
  }),
];

function bbchFloor(level) {
  const label=level+'층';
  const ground=level===1;
  const rows=(ground?'ABCDEFGHIJKLMNOPQR':'STUVWXYZ').split('');
  const dy=ground?24:27;
  const firstY=ground?155:124;
  const bands=rows.flatMap((row,i)=>{
    const y=firstY+i*dy;
    const start=ground?([6,5,4,3,3,2][i]||1):1;
    const outerEnd=ground?([35,36,37,38,38,39][i]||40):41;
    const midEnd=ground?('IJ'.includes(row)?28:30):('TU'.includes(row)?29:31);
    if(row==='R') return [band(row,numbers(11,16),302,y,14.5),band(row,numbers(25,30),505,y,14.5)];
    return [
      band(row,numbers(start,10),258-(10-start)*14.5,y-(10-start)*3,14.5,3),
      band(row,numbers(11,midEnd),302,y,14.5),
      band(row,numbers(ground?31:32,outerEnd),640,y,14.5,-3),
    ];
  });
  return floorPlan('bbch-'+level+'f',label,{
    height:ground?636:385,
    bands: ground ? [pitBand(1, numbers(1, 22), 298, 79, 14.5, 0, 10), pitBand(2, numbers(23, 46), 283, 106, 14.5, 0, 10), ...bands] : bands,
    outline:ground?'M208 55 H692 L754 102 L829 185 V608 H71 V185 L146 102 Z':'M70 58 Q450 148 830 58 V350 H70 Z',
    referenceAreas:ground?[wheelchair(154,557),wheelchair(654,557),
      {label:'후방 보조석',x:293,y:584,width:96,height:15},{label:'후방 보조석',x:495,y:584,width:96,height:15}]:[],
    rowLabels:rows.flatMap((row,i)=>[279,608].map(x=>({key:row+'-'+x,row,x,y:firstY+i*dy+4}))),
  });
}
export const bbchFloors = [bbchFloor(1),bbchFloor(2)];
