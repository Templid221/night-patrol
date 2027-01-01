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
  const trailerTransform={x:0,z:0,yaw:0};
  function trailerPose(unit,x,z,yaw,trailer=unit.towing){
    const hitchX=x-Math.cos(yaw)*unit.halfW,hitchZ=z+Math.sin(yaw)*unit.halfW;
    let angle=yaw;
    if(unit.towing===trailer&&trailer.towedBy===unit){
      const p=trailer.mesh.position,dx=hitchX-p.x,dz=hitchZ-p.z;
      if(Math.hypot(dx,dz)>.5){
        const measured=Math.atan2(-dz,dx),difference=Math.atan2(Math.sin(measured-yaw),Math.cos(measured-yaw));
        angle=yaw+Math.max(-1.12,Math.min(1.12,difference));
      }
    }
    trailerTransform.x=hitchX-Math.cos(angle)*(trailer.halfW+.15);
    trailerTransform.z=hitchZ+Math.sin(angle)*(trailer.halfW+.15);
    trailerTransform.yaw=angle;
    return trailerTransform;
  }
  function fits(unit,x,z,yaw,trailer=unit.towing){
    if(!fitsBody(unit,x,z,yaw))return false;
    if(!trailer)return true;
    const pose=trailerPose(unit,x,z,yaw,trailer);
    return fitsBody(trailer,pose.x,pose.z,pose.yaw);
  }
  function rightLane(x,z,yaw){
    const axis=Math.abs(Math.cos(yaw))>.5?'x':'z',cross=axis==='x'?'z':'x';
    const p={x,z},center=k=>Math.round((p[k]-half)/step)*step+half;
    // At a junction the truck may align with either road. Else its nose
    // must point in the direction belonging to the occupied half.
    if(Math.abs(p[cross]-center(cross))>7.5)return false;
    if(Math.abs(p[axis]-center(axis))<9)return true;
    const sign=axis==='x'?Math.sign(Math.cos(yaw)):Math.sign(-Math.sin(yaw));
    return (p[cross]-center(cross))*(axis==='x'?sign:-sign)>=.1;
  }
  function hitchYaw(unit,car,maxReach=4.5,clear=null){
    const p=unit.mesh.position,q=car.mesh.position;
    let best=null,distance=Infinity;
    for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
      if(!rightLane(p.x,p.z,yaw)||!fits(unit,p.x,p.z,yaw,car)||clear&&!clear(unit,car,yaw))continue;
      const back=unit.halfW+car.halfW+.15;
      const d=(p.x-Math.cos(yaw)*back-q.x)**2+(p.z+Math.sin(yaw)*back-q.z)**2;
      if(d<distance){distance=d;best=yaw;}
    }
    return distance<=maxReach**2||car.isAircraftWreck&&!car.wreckAccessible?best:null;
  }
  function pickupPoint(unit,car,avoid=[]){
    const q=car.mesh.position;
    const axes=['x','z'];
    let best=null,bestScore=Infinity;
    for(const axis of axes){
      const cross=axis==='x'?'z':'x';
      const center=Math.round((q[cross]-half)/step)*step+half;
      for(const offset of [-1.8,1.8,-3.2,3.2])for(const along of [-12,-8,-4,0,4,8,12]){
        const x=axis==='x'?q.x+along:center+offset;
        const z=axis==='z'?q.z+along:center+offset;
        for(const yaw of axis==='x'?[0,Math.PI]:[Math.PI/2,-Math.PI/2]){
          if(avoid.some(point=>Math.hypot(point.x-x,point.z-z)<4)||!rightLane(x,z,yaw)||!fits(unit,x,z,yaw,car))continue;
          const distance=(x-q.x)**2+(z-q.z)**2;
          if(distance>13**2)continue;
          const back=unit.halfW+car.halfW+.15;
          const alignment=(x-Math.cos(yaw)*back-q.x)**2+(z+Math.sin(yaw)*back-q.z)**2;
          const penalty=avoid.some(point=>Math.cos(yaw-(point.heading??yaw))>.9)?100:0;
          const heading=Math.atan2(Math.sin(yaw-car.mesh.rotation.y),Math.cos(yaw-car.mesh.rotation.y));
          const opposite=Math.abs(heading)>2.5;
          const score=distance*.12+alignment+penalty+(opposite?4:0);
          if(score<bestScore){
            bestScore=score;best=new THREE.Vector3(x,surface(x,z),z);best.heading=yaw;
            const sign=axis==='x'?Math.sign(Math.cos(yaw)):Math.sign(-Math.sin(yaw));
            const a=best[axis];
            const entryAlong=(sign>0?Math.floor((a-half)/step):Math.ceil((a-half)/step))*step+half;
            best.arrival={axis,sign,entry:{x:axis==='x'?entryAlong:center,z:axis==='z'?entryAlong:center},
              offset:Math.abs(offset)};
          }
        }
      }
    }
    return best;
  }
  return {surface,fits,hitchYaw,pickupPoint,trailerPose};
}
