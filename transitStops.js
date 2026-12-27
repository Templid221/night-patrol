// A deterministic network of stops on both sides of city avenues.
// Buses remain on their existing street routes and stop only at these bays.
export function createTransitStops(routes,spacing,land){
  const stops=new Map(),byBlock=new Map();
  const key=(axis,offset,block,side)=>axis+':'+offset+':'+block+':'+side;
  for(const route of routes){
    for(let i=Math.ceil((route.minAlong+18)/spacing);i*spacing<route.maxAlong-18;i++){
      if(((i+Math.round((route.offset-spacing/2)/spacing))%3+3)%3!==0)continue;
      const block=i*spacing;
      if(Math.abs(route.roadHeight(block))>.08)continue;
      for(const side of [-1,1]){
        const across=route.offset+side*spacing/2;
        const bx=route.axis==='x'?block:across,bz=route.axis==='z'?block:across;
        if(!land(bx,bz))continue;
        const id=key(route.axis,route.offset,block,side);
        if(stops.has(id))continue;
        const sign=route.axis==='x'?side:-side;
        const along=block+sign*5,sidewalk=route.offset+side*10.15;
        const stop={id,route,axis:route.axis,block,side,sign,x:route.axis==='x'?along:sidewalk,z:route.axis==='z'?along:sidewalk,heading:route.axis==='x'?0:Math.PI/2};
        stops.set(id,stop);
        const blockKey=Math.round(bx/spacing)+':'+Math.round(bz/spacing);
        if(!byBlock.has(blockKey))byBlock.set(blockKey,[]);
        byBlock.get(blockKey).push(stop);
      }
    }
  }
  function at(route,block,side){return stops.get(key(route.axis,route.offset,block,side));}
  function reserved(x,z,yaw){
    const axis=Math.abs(Math.cos(yaw))>.8?'x':'z';
    const along=axis==='x'?x:z,cross=axis==='x'?z:x;
    const offset=Math.round((cross-spacing/2)/spacing)*spacing+spacing/2;
    const block=Math.round(along/spacing)*spacing;
    return Math.abs(along-block)<18&&stops.has(key(axis,offset,block,Math.sign(cross-offset)));
  }
  function nearby(x,z,radius=150){
    const result=[];
    const n=Math.ceil(radius/spacing),cx=Math.round(x/spacing),cz=Math.round(z/spacing);
    for(let i=cx-n;i<=cx+n;i++)for(let j=cz-n;j<=cz+n;j++){
      const list=byBlock.get(i+':'+j);
      if(list)for(const stop of list)if(Math.hypot(stop.x-x,stop.z-z)<radius)result.push(stop);
    }
    return result;
  }
  return {stops,at,reserved,nearby};
}
