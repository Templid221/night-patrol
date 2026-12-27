// Curbside passenger trips. Reservations are held through boarding,
// passenger visits, and the eventual merge back into the travel lane.
export function createCurbParking({traffic,roadPedestrians,spacing,laneRadius,land}){
  const probe=new THREE.Vector3();
  const trips=new Set();
  const eligible=car=>car.variant>=0&&car.variant<=3&&!car.damage&&!car.towedBy&&!car.recoveryPending;
  const smooth=t=>t*t*(3-2*t);
  function pose(path,d){
    const t=THREE.MathUtils.clamp(d/path.length,0,1);
    probe[path.axis]=path.start+path.sign*d;
    probe[path.cross]=path.from+(path.to-path.from)*smooth(t);
    probe.y=path.route.roadHeight(probe[path.axis]);
    const rate=(path.to-path.from)*6*t*(1-t)/path.length;
    return Math.atan2(-(path.axis==='z'?path.sign:rate),path.axis==='x'?path.sign:rate);
  }
  function clear(car,path,d){
    const yaw=pose(path,d);
    const crossAngle=path.axis==='x'?Math.abs(Math.sin(yaw)):Math.abs(Math.cos(yaw));
    const extent=car.halfW*crossAngle+car.halfD*Math.sqrt(Math.max(0,1-crossAngle**2));
    if(Math.abs(probe[path.cross]-path.route.offset)+extent>7.85)return false;
    return !traffic.blockedAt(car,probe,yaw,.25)&&!roadPedestrians.blocked(car,probe,yaw,probe,.15);
  }
  function pathClear(car,path){
    for(let d=0;d<path.length;d+=.6)if(!clear(car,path,d))return false;
    return clear(car,path,path.length);
  }
  function plan(car,observer){
    if(!eligible(car)||trips.size>=5||car.parking||car.trafficPass||car.pulledOver||car.playerStop||
      car.turnPlan?.progress!=null||Math.abs(car.bypassOffset||0)>.4||car.mesh.position.distanceToSquared(observer)>115**2)return null;
    const route=car.bridgeRoute,axis=route.axis,cross=axis==='x'?'z':'x',p=car.mesh.position;
    const heading=axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y);
    if(Math.abs(heading)<.98||Math.abs(p.y)>.08)return null;
    const sign=Math.sign(heading),side=axis==='x'?sign:-sign,block=Math.round(p[axis]/spacing)*spacing;
    const blockCross=route.offset+side*spacing/2;
    if(!land(axis==='x'?block:blockCross,axis==='x'?blockCross:block)||Math.abs(p[axis]-block)>16)return null;
    const lane=route.offset+side*laneRadius,curb=route.offset+side*(7.30-car.halfD);
    for(const slot of [-8,-1,5]){
      const along=block+slot*sign,length=(along-p[axis])*sign;
      if(length<8||length>19||along+sign*10<route.minAlong||along+sign*10>route.maxAlong||
        Math.abs(route.roadHeight(along))>.08)continue;
      // Also reserve an unobstructed departure corridor; otherwise a
      // passenger drop-off could strand the vehicle against the next car.
      const path={route,axis,cross,sign,start:p[axis],from:p[cross],to:curb,length};
      const departure={...path,start:along,from:curb,to:lane,length:10};
      if([...trips].some(other=>other.parking?.path.route===route&&
        Math.abs(other.parking.targetAlong-along)<car.halfW+other.halfW+2&&other.parking.side===side))continue;
      if(!pathClear(car,path)||!pathClear(car,departure))continue;
      const trip={phase:'arrive',age:0,path,departure,progress:0,velocity:Math.min(9,car.actualSpeed||3),
        startTime:car.routeTime,targetAlong:along,lane,curb,side,door:0,pose:null,
        dwell:9+Math.abs(car.id||0)%8,passengerId:Math.abs(car.id||0)%60,walkDistance:6+Math.abs(car.id||0)%4};
      car.parking=trip;trips.add(car);
      return trip;
    }
    return null;
  }
  function release(car,restoreLights=true){
    trips.delete(car);
    if(car.parking){car.parking.door=0;car.parking.pose=null;car.parking=null;}
    if(restoreLights)car.headlights=true;
  }
  function drive(car,trip,dt,arriving){
    const path=arriving?trip.path:trip.departure;
    const remaining=path.length-trip.progress;
    const target=arriving?Math.min(4.2,Math.sqrt(2*4.5*remaining)):4.2;
    trip.velocity=THREE.MathUtils.damp(trip.velocity,target,arriving?4:3,dt);
    const next=Math.min(path.length,trip.progress+Math.max(.12,trip.velocity)*dt);
    const ahead=Math.min(path.length,next+Math.min(1,trip.velocity*.23));
    if(!clear(car,path,next)||!clear(car,path,ahead)){trip.velocity=0;return false;}
    const yaw=pose(path,next);
    car.mesh.position.copy(probe);car.mesh.rotation.set(0,yaw,0,'YXZ');
    trip.progress=next;car.routeTime=trip.startTime+next/car.speed;
    car.bypassOffset=probe[path.cross]-trip.lane;
    if(next<path.length-.008)return false;
    car.mesh.rotation.y=path.axis==='x'?(path.sign>0?0:Math.PI):(path.sign>0?-Math.PI/2:Math.PI/2);
    return true;
  }
  function personPose(car,trip,along,across,y,yaw,walk=0,seat=0,reach=0){
    const p=car.mesh.position,yawCar=car.mesh.rotation.y;
    const fx=Math.cos(yawCar),fz=-Math.sin(yawCar),rx=Math.sin(yawCar),rz=Math.cos(yawCar);
    trip.pose={x:p.x+fx*along+rx*across,y:p.y+y,z:p.z+fz*along+rz*across,
      yaw:yawCar+yaw,walk,seat,reach,id:trip.passengerId};
  }
  function update(car,dt,time){
    const trip=car.parking;
    if(!trip)return;
    const next=phase=>{trip.phase=phase;trip.age=0;};
    trip.age+=dt;
    const a=trip.age,sidewalk=car.halfD+1.35,doorX=car.halfW*.14,doorSide=car.halfD+.32;
    // Relative yaw of a pedestrian facing along the vehicle's +X axis.
    const forward=Math.PI/2,curb=0,back=Math.PI;
    if(trip.phase==='arrive'){
      if(drive(car,trip,dt,true)){
        car.headlights=false;trip.velocity=0;next('exit');
      }else if(a>12&&trip.velocity<.05){release(car);car.motionFactor=0;}
      return;
    }
    if(trip.phase==='exit'){
      trip.door=smooth(Math.min(1,a/.5))*(1-smooth(THREE.MathUtils.clamp((a-2.45)/.5,0,1)));
      const u=smooth(THREE.MathUtils.clamp((a-.45)/1.65,0,1));
      const step=smooth(THREE.MathUtils.clamp((a-2.1)/.85,0,1));
      personPose(car,trip,doorX,THREE.MathUtils.lerp(car.halfD*.49,doorSide,u)+(sidewalk-doorSide)*step,
        THREE.MathUtils.lerp(.05,0,u)+.42*step,THREE.MathUtils.lerp(forward,curb,u),step,1-u,.8*(1-u));
      if(a>=2.95)next('away');
    }else if(trip.phase==='away'){
      trip.door=0;
      const v=Math.min(1,a/(trip.walkDistance/1.5));
      personPose(car,trip,doorX+trip.walkDistance*v,sidewalk,.42,forward,1);
      if(v>=1)next('visit');
    }else if(trip.phase==='visit'){
      personPose(car,trip,doorX+trip.walkDistance,sidewalk,.42,forward,0,0,.25+.15*Math.sin(a*2));
      if(a>=trip.dwell)next('return');
    }else if(trip.phase==='return'){
      const duration=trip.walkDistance/1.5;
      const u=Math.min(1,a/duration);
      personPose(car,trip,doorX+trip.walkDistance*(1-u),sidewalk,.42,-forward,1);
      if(u>=1)next('board');
    }else if(trip.phase==='board'){
      trip.door=smooth(Math.min(1,a/.5))*(1-smooth(THREE.MathUtils.clamp((a-2.65)/.6,0,1)));
      const step=smooth(THREE.MathUtils.clamp((a-.45)/.65,0,1));
      const u=smooth(THREE.MathUtils.clamp((a-1.1)/1.5,0,1));
      const approach=THREE.MathUtils.lerp(sidewalk,doorSide,step);
      personPose(car,trip,doorX,THREE.MathUtils.lerp(approach,car.halfD*.49,u),.42*(1-step)+.05*u,
        THREE.MathUtils.lerp(back,forward,u),step*(1-u),u,.8*(1-u));
      if(a>=3.25){trip.pose=null;trip.door=0;car.headlights=true;next('mergeWait');}
    }else if(trip.phase==='mergeWait'){
      trip.pose=null;
      if(a<.65)return;
      // Wait for the right lane to be clear in both the merge zone and
      // the approaching traffic behind the car.
      const path=trip.departure;
      if(!pathClear(car,path))return;
      for(let d=-34;d<path.length+7;d+=4){
        if(traffic.laneBlocked(path.axis,path.start+path.sign*d,path.to,car))return;
      }
      trip.progress=0;trip.velocity=0;trip.startTime=car.routeTime;next('depart');
    }else if(trip.phase==='depart'){
      if(drive(car,trip,dt,false)){
        car.bypassOffset=0;car.motionFactor=4.2/car.speed;car.nextParking=time+40+(Math.abs(car.id||0)%30);
        release(car);
      }
    }
  }
  function signal(car){
    if(!car.parking)return 0;
    return car.parking.phase==='arrive'?1:['mergeWait','depart'].includes(car.parking.phase)?-1:0;
  }
  function passengerLost(car){
    const trip=car.parking;
    if(!trip)return;
    trip.pose=null;trip.door=0;car.headlights=true;trip.phase='mergeWait';trip.age=0;
  }
  return {plan,update,release,signal,passengerLost,trips};
}
