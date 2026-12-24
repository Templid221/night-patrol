// Tow vehicles share one road footprint test for manual driving, dispatch,
// passing and hitching. The roadway excludes bridge and waterfront sidewalks.
export function createTowRoad({bridgeRoutes,blockSpacing:step,islandHalf,mainlandEdge,mainlandOuter}){
  const half=step/2,park=step*3.5;
  function surface(x,z){
    for(const bridge of bridgeRoutes){
      const along=bridge.sign*(bridge.axis==='x'?x:z)-islandHalf;
      const across=Math.abs((bridge.axis==='x'?z:x)-bridge.offset);
      if(along<bridge.start||along>bridge.end||across>bridge.width/2)continue;
      return across<=bridge.roadWidth/2-.1?bridge.roadHeight(along):null;
    }
    const radius=Math.max(Math.abs(x),Math.abs(z));
    if(radius>mainlandOuter-11||(radius>islandHalf-5&&radius<mainlandEdge+10))return null;
    if(Math.abs(x-park)<50.8&&Math.abs(z-park)<50.8)return null;
    const dx=Math.abs(x-Math.round(x/step)*step);
    const dz=Math.abs(z-Math.round(z/step)*step);
    return Math.max(dx,dz)>=20.5?0:null;
  }
  function fitsBody(unit,x,z,yaw){
    if(surface(x,z)===null)return false;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for(const a of [-unit.halfW,unit.halfW])for(const b of [-unit.halfD,unit.halfD]){
      if(surface(x+a*c+b*s,z-a*s+b*c)===null)return false;
    }
    return true;
  }
  function fits(unit,x,z,yaw,trailer=unit.towing){
    if(!fitsBody(unit,x,z,yaw))return false;
    if(!trailer)return true;
    const back=unit.halfW+trailer.halfW+.15;
    return fitsBody(trailer,x-Math.cos(yaw)*back,z+Math.sin(yaw)*back,yaw);
  }
  function hitchYaw(unit,car){
    const p=unit.mesh.position,q=car.mesh.position;
    let best=null,distance=Infinity;
    for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
      if(!fits(unit,p.x,p.z,yaw,car))continue;
      const back=unit.halfW+car.halfW+.15;
      const d=(p.x-Math.cos(yaw)*back-q.x)**2+(p.z+Math.sin(yaw)*back-q.z)**2;
      if(d<distance){distance=d;best=yaw;}
    }
    return best;
  }
  function pickupPoint(unit,car){
    const q=car.mesh.position;
    const axes=['x','z'];
    let best=null,bestScore=Infinity;
    for(const axis of axes){
      const cross=axis==='x'?'z':'x';
      const center=Math.round((q[cross]-half)/step)*step+half;
      for(const offset of [0,-2,2])for(const along of [-12,-8,-4,0,4,8,12]){
        const x=axis==='x'?q.x+along:center+offset;
        const z=axis==='z'?q.z+along:center+offset;
        for(const yaw of axis==='x'?[0,Math.PI]:[Math.PI/2,-Math.PI/2]){
          if(!fits(unit,x,z,yaw,car))continue;
          const distance=(x-q.x)**2+(z-q.z)**2;
          if(distance>13**2)continue;
          const back=unit.halfW+car.halfW+.15;
          const alignment=(x-Math.cos(yaw)*back-q.x)**2+(z+Math.sin(yaw)*back-q.z)**2;
          const score=distance*.35+alignment;
          if(score<bestScore){bestScore=score;best=new THREE.Vector3(x,surface(x,z),z);}
        }
      }
    }
    return best;
  }
  return {surface,fits,hitchYaw,pickupPoint};
}
