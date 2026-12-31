// Emergency bays occupy the outer curb lane next to their actual station.
export const depotGrid=[[1,0],[-5,-4],[6,7],[24,1],[-24,-1],[1,24],[-1,-24]];

export function stationBays(stations,step){
  const bays=[];
  function block(kind,x,z){
    for(const axis of ['x','z'])for(const side of [-1,1]){
      const center=(axis==='x'?z:x)+side*step/2;
      for(const curbSide of [-1,1])for(const slot of [-10,10]){
        const sign=axis==='x'?curbSide:-curbSide;
        const along=(axis==='x'?x:z)+slot;
        const across=center+curbSide*6.25;
        bays.push({kind,axis,sign,x:axis==='x'?along:across,z:axis==='x'?across:along,
          center,along,y:0,yaw:axis==='x'?(sign>0?0:Math.PI):(sign>0?-Math.PI/2:Math.PI/2),stationX:x,stationZ:z});
      }
    }
  }
  for(const [kind,name] of [['police','POLICE HQ'],['fire','FIRE STATION'],['medical','MERCY HOSPITAL']]){
    const site=stations.find(s=>s.name===name);if(!site)continue;
    block(kind,site.x,site.z);
    if(kind==='police')block(kind,site.x-step,site.z);
  }
  for(const [x,z] of depotGrid)block('tow',x*step,z*step);
  return [...new Map(bays.map(b=>[b.kind+':'+b.x+':'+b.z,b])).values()];
}

export function reservesBay(bays,x,z){
  return bays.some(b=>Math.abs((b.axis==='x'?x:z)-b.along)<6.5&&
    Math.abs((b.axis==='x'?z:x)-(b.axis==='x'?b.z:b.x))<2);
}
