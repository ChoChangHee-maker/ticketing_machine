import { band, floorPlan, numbers } from './venue-plan.mjs';

const lastNumbers = {
  1: {
    A: [5,11,18,26,35,45,56,68,81,94,107,120,133,146,159,172,185,198],
    B: [...Array.from({length:17},(_,i)=>(i+1)*12),214],
    C: Array.from({length:16},(_,i)=>(i+1)*12),
    D: [...Array.from({length:18},(_,i)=>(i+1)*12)],
    E: [5,11,18,26,35,45,56,68,81,94,107,120,133,146,159,172,185,198],
  },
  2:{
    A:[4,9,13,17,22,27,33,40,48,56,65,74,83],
    B:Array.from({length:18},(_,i)=>(i+1)*8),
    C:[13,26,...Array.from({length:16},(_,i)=>34+i*8)],
    D:[10,20,30,40,50,66,86,104,122,140,158,178,182,186,188,190,192],
    E:[13,26,...Array.from({length:16},(_,i)=>34+i*8)],
    F:Array.from({length:18},(_,i)=>(i+1)*8),
    G:[4,9,13,17,22,27,33,40,48,56,65,74,83],
  },
  3:{
    A:[7,14,22,30,39,48,58,61,64,67,77,87,97,107,111,115,119],
    B:Array.from({length:17},(_,i)=>(i+1)*8),
    C:[8,16,24,32,40,48,56,58,60,62,69,76,83,90,92,94,96],
    D:[...Array.from({length:7},(_,i)=>(i+1)*9),...Array.from({length:10},(_,i)=>73+i*10)],
    E:[...Array.from({length:7},(_,i)=>(i+1)*9),...Array.from({length:10},(_,i)=>73+i*10)],
    F:[8,16,24,32,40,48,56,58,60,62,69,76,83,90,92,94,96],
    G:Array.from({length:17},(_,i)=>(i+1)*8),
    H:[7,14,22,30,39,48,58,61,64,67,77,87,97,107,111,115,119],
  },
};

function sejongFloor(level) {
  const label=level+'층';
  const blocks=Object.entries(lastNumbers[level]);
  const widths=level===1?[13,12,12,12,13]:level===2?[9,8,13,20,13,8,9]:[10,8,8,10,10,8,8,10];
  const dx=level===1?12:level===2?9.2:10.15;
  const gap=level===1?17:level===2?12:15;
  const yStep=level===1?21:19;
  const firstY=133;
  const blockOffsets=level===1?[0,0,0,0,0]:level===2?[0,13,27,42,27,13,0]:[0,12,24,36,36,24,12,0];
  const total=widths.reduce((a,b)=>a+b,0)*dx+(widths.length-1)*gap;
  const areaX=(900-total)/2;
  const references=[];
  const bands=[];
  const sectionLabels=[];
  const rowLabels=[];
  let x=areaX;
  for(const [index,[section,ends]] of blocks.entries()){
    const width=widths[index];
    const zone=label+' '+section+'구역';
    sectionLabels.push({text:section+'구역',x:x+(width-1)*dx/2,y:112+blockOffsets[index]});
    for (const [i,last] of ends.entries()) {
      const row=i+1;
      const first=(ends[i-1]||0)+1;
      let values=numbers(first,last);
      let rowsGap=0;
      if(level===2){
        rowsGap=(row>=3?28:0)+(row>=8?(/^[AG]$/.test(section)?80:25):0);
        if(section==='D'&&row===6) values=[...values.slice(0,3),null,null,...values.slice(3,-3),null,null,...values.slice(-3)];
        if(section==='D'&&row>=8&&row<=11) values=[...values.slice(0,9),null,null,...values.slice(9)];
        if(section==='D'&&row>=13) values=[...values.slice(0,values.length/2),...Array(width-values.length).fill(null),...values.slice(values.length/2)];
      } else if(level===3) {
        rowsGap=(row>=8?33:0)+(row>=15?33:0);
      }
      if(level===1&&section==='B'&&row===18) values=values.map(n=>n<207?null:n);
      const y=firstY+blockOffsets[index]+i*yStep+rowsGap;
      const unused=width-values.length;
      const shrinkLeft=section==='A'||(level===2&&section==='C')||(level===3&&section==='F');
      const shrinkRight=section===blocks.at(-1)[0]||(level===2&&section==='E')||(level===3&&section==='C');
      const start=x+(shrinkLeft?unused:shrinkRight?0:unused/2)*dx;
      bands.push(band(row,values,start,y,dx,0,0,zone));
      if(index===0) rowLabels.push({key:String(row),row,x:x-15,y:y+3});
    }
    if((level===1&&/[BD]/.test(section))||(level===2&&/[AG]/.test(section))){
      references.push({label:'휠체어석',x:x-3,y:level===1?532:494,width:width*dx,height:16});
    }
    x+=width*dx+gap;
  }
  const height=level===1?584:level===2?629:610;
  return floorPlan('sejong-'+level+'f',label,{height,bands,sectionLabels,rowLabels,referenceAreas:references,
    outline:'M78 61 Q450 141 822 61 L891 220 V'+(height-44)+' Q450 '+(height+24)+' 9 '+(height-44)+' V220 Z'});
}
export const sejongFloors=[1,2,3].map(sejongFloor);
