import { band, floorPlan, numbers, pitBand } from './venue-plan.mjs';

// LG SIGNATURE 홀 공식 1F·2F·3F 객석도.
function groundFloor() {
  const pit = [25, 24, 25, 26, 27].flatMap((end, index) => {
    const row = index + 1;
    const y = 63 + index * 18 + (row >= 4 ? 3 : 0);
    const center = pitBand(row, numbers(10, end), 448 - (end - 10) * 7, y, 14, 0, 7);
    if (row === 1) return [center];
    const left = row === 2 ? 7 : 6;
    return [
      pitBand(row, numbers(left, 9), 302 - (9 - left) * 14, y - 5 - (9 - left) * 3, 14, 3),
      center,
      pitBand(row, numbers(29, row === 2 ? 31 : 32), 606, y - 5, 14, -3),
    ];
  });
  const bands = numbers(1, 23).flatMap(row => {
    const front = row < 17;
    const y = (front ? 160 + (row - 1) * 24 : 568 + (row - 17) * 23);
    const left = [6,6,5,5,5,4,4,4,4,4,4,5,6,8,0,0][row-1] || 0;
    const right = [32,32,33,33,33,34,34,34,34,34,34,33,32,30,0,0][row-1] || 0;
    const centerMax = [28,27,28,27,26,26,26,28,28,27,28,27,28,27,27,22,28,27,28,27][row-1];
    const centerMin = row===15?11:row===16?15:10;
    const wingLeft = front ? left : 1;
    const wingRight = front ? right : 37;
    const items=[];
    if (wingLeft) items.push(band(row,numbers(wingLeft,9),268-(9-wingLeft)*15,y-(front?6:29)-(9-wingLeft)*(front?4:8),15,front?4:8));
    if (wingRight) items.push(band(row,numbers(29,wingRight),633,y-(front?6:29),15,front?-4:-8));
    if (centerMax) items.push(band(row,numbers(centerMin,centerMax),450-(centerMax-centerMin)*8,y,16,0,13));
    if (row===21 || row===22) {
      items.push(band(row,numbers(10,row===21?13:12),305,y,16,2),band(row,numbers(row===21?25:26,28),595-(row===21?48:32),y+6,16,-2));
    }
    return items;
  });
  const yAt = row => row < 17 ? 160 + (row-1)*24 : 568 + (row-17)*23;
  return floorPlan('lg-1f','1층',{
    height:753,bands:[...pit, ...bands],
    outline:'M217 60 Q191 126 146 170 L79 387 L72 627 Q78 687 250 725 H650 Q815 691 827 625 L821 387 L751 168 Q711 125 683 60',
    rowLabels:numbers(1,23).map(row=>({key:'main-'+row,row,x:282,y:yAt(row)+7})),
    referenceAreas:[{label:'1층 발코니석',x:80,y:257,width:56,height:134,angle:16},{label:'1층 발코니석',x:764,y:257,width:56,height:134,angle:-16}],
  });
}

function upperFloor(level) {
  const second=level===2;
  const leftStarts=second?[1,2,3,4,4,5,6,5]:[1,2,2,3,3,4,6];
  const middleEnds=second?[28,29,30,31,32,31,32,32]:[27,28,29,30,31,30,31,28];
  const rightEnds=second?[45,44,43,42,42,42,41,41]:[43,42,42,41,41,40,38];
  const middleStart=second?14:13;
  const leftEnd=second?13:12;
  const rightStart=second?33:32;
  const bands=numbers(1,8).flatMap(row=>{
    const y=235+(row-1)*22;
    const first=leftStarts[row-1];
    const end=rightEnds[row-1];
    const mid=middleEnds[row-1];
    return [
      ...(first?[band(row,numbers(first,leftEnd),283-(leftEnd-first)*14.2,y-(leftEnd-first)*7,14.2,7,5)]:[]),
      band(row,numbers(middleStart,mid),450-(mid-middleStart)*8.2,y+5,16.4,0,12),
      ...(end?[band(row,numbers(rightStart,end),617,y,14.2,-7,5)]:[]),
    ];
  });
  return floorPlan('lg-'+level+'f',level+'층',{
    height:448,bands,
    outline:'M66 83 Q52 245 73 336 Q450 507 827 336 Q848 245 834 83',
    rowLabels:numbers(1,8).map(row=>({key:'main-'+row,row,x:302,y:239+(row-1)*22})),
    referenceAreas:second?[{label:'발코니석',x:106,y:60,width:41,height:88,angle:15},{label:'발코니석',x:753,y:60,width:41,height:88,angle:-15}]:[],
  });
}
export const lgFloors=[groundFloor(),upperFloor(2),upperFloor(3)];
