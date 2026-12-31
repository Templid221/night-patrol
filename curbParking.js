// Curbside passenger trips. Reservations are held through boarding,
// passenger visits, and the eventual merge back into the travel lane.
export function createCurbParking({traffic,roadPedestrians,spacing,laneRadius,land,busStops,pathBlocked,reserved=()=>false}){
  const probe=new THREE.Vector3();
  const trips=new Set();
  const eligible=car=>(car.variant>=0&&car.variant<=3||car.variant===6)&&!car.damage&&!car.towedBy&&!car.recoveryPending;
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
    if(!eligible(car)||trips.size>=10||car.parking||car.trafficPass||car.pulledOver||car.playerStop||
      car.turnPlan?.progress!=null||Math.abs(car.bypassOffset||0)>.4||car.mesh.position.distanceToSquared(observer)>((car.variant===6||car.taxi)?235:115)**2)return null;
    const route=car.bridgeRoute,axis=route.axis,cross=axis==='x'?'z':'x',p=car.mesh.position;
    const heading=axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y);
    if(Math.abs(heading)<.98||Math.abs(p.y)>.08)return null;
    const sign=Math.sign(heading),side=axis==='x'?sign:-sign,block=Math.round(p[axis]/spacing)*spacing;
    const blockCross=route.offset+side*spacing/2;
    const kind=car.variant===6?'bus':car.taxi?'taxi':'private';
    if(!land(axis==='x'?block:blockCross,axis==='x'?blockCross:block)||Math.abs(p[axis]-block)>(kind==='bus'?17.5:16))return null;
    const stop=busStops?.at(route,block,side);
    if(kind==='bus'&&!stop||kind!=='bus'&&stop)return null;
    const typeCount=[...trips].filter(other=>other.parking?.kind===kind).length;
    if(typeCount>=(kind==='private'?4:3))return null;
    const stopKey=route.axis+':'+route.offset+':'+block+':'+side;
    if(kind==='taxi'&&car.lastTaxiStop===stopKey)return null;
    const lane=route.offset+side*laneRadius,curb=route.offset+side*((kind==='bus'?7.0:7.30)-car.halfD);
    const departureLength=kind==='bus'?12:10;
    for(const slot of kind==='bus'?[1]:[-8,-1,5]){
      const along=block+slot*sign,length=(along-p[axis])*sign;
      if(reserved(axis==='x'?along:curb,axis==='z'?along:curb))continue;
      if(length<(kind==='bus'?12:8)||length>20||along+sign*departureLength<route.minAlong||along+sign*departureLength>route.maxAlong||
        Math.abs(route.roadHeight(along))>.08)continue;
      // Also reserve an unobstructed departure corridor; otherwise a
      // passenger drop-off could strand the vehicle against the next car.
      const path={route,axis,cross,sign,start:p[axis],from:p[cross],to:curb,length};
      const departure={...path,start:along,from:curb,to:lane,length:departureLength};
      if([...trips].some(other=>other.parking?.path.route===route&&
        Math.abs(other.parking.targetAlong-along)<car.halfW+other.halfW+2&&other.parking.side===side))continue;
      if(!pathClear(car,path)||kind==='private'&&!pathClear(car,departure))continue;
      const trip={kind,stop,stopKey,phase:'arrive',age:0,path,departure,progress:0,velocity:Math.min(9,car.actualSpeed||3),
        startTime:car.routeTime,targetAlong:along,lane,curb,side,door:0,pose:null,poses:null,
        dwell:9+Math.abs(car.id||0)%8,passengerId:Math.abs(car.id||0)%60,walkDistance:6+Math.abs(car.id||0)%4};
      car.parking=trip;trips.add(car);
      return trip;
    }
    return null;
  }
  function release(car,restoreLights=true){
    trips.delete(car);
    if(car.parking){car.parking.door=0;car.parking.pose=null;car.parking.poses=null;car.parking=null;}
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
    if(pathBlocked?.(car,probe,yaw,.25)){trip.velocity=0;return false;}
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
    return {x:p.x+fx*along+rx*across,y:p.y+y,z:p.z+fz*along+rz*across,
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
        if(trip.kind==='private')car.headlights=false;trip.velocity=0;
        if(trip.kind==='bus')next('busStop');
        else if(trip.kind==='taxi'&&!car.taxiPassenger)next('return');
        else next('exit');
      }else if(a>12&&trip.velocity<.05){release(car);car.motionFactor=0;}
      return;
    }
    if(trip.phase==='busStop'){
      trip.door=smooth(Math.min(1,a/.55))*(1-smooth(THREE.MathUtils.clamp((a-12.2)/.7,0,1)));
      trip.poses=[];
      const front=car.halfW*.78,curbSide=car.halfD+1.55;
      // Two passengers alight, one after the other, then three waiting
      // passengers file through the same door without crossing the lane.
      for(let i=0;i<2;i++){
        const t=a-.55-i*1.6;
        if(t<0||t>5)continue;
        const u=smooth(THREE.MathUtils.clamp(t/1.45,0,1));
        const v=THREE.MathUtils.clamp((t-1.45)/3.55,0,1);
        const pose=personPose(car,trip,front+v*(5.3+i),THREE.MathUtils.lerp(car.halfD*.40,curbSide,u),
          .30*(1-u)+.42*u,v>0?forward:curb,v>0?1:0,.8*(1-u),.3*(1-u));
        pose.id=(trip.passengerId+i)%60;pose.key='alight:'+i;trip.poses.push(pose);
      }
      for(let i=0;i<3;i++){
        const t=a-(4.5+i*2.5);
        if(t>2.4)continue;
        const queue=front-3.4-i*1.3;
        const u=THREE.MathUtils.clamp(t/1.1,0,1),v=smooth(THREE.MathUtils.clamp((t-1.1)/1.3,0,1));
        const pose=personPose(car,trip,THREE.MathUtils.lerp(queue,front,u),THREE.MathUtils.lerp(curbSide,car.halfD*.4,v),
          .42+.12*v,t<1.1?forward:back,t>=0&&t<1.1?1:0,.75*v,.3*v);
        pose.id=(trip.passengerId+4+i)%60;pose.key='board:'+i;trip.poses.push(pose);
      }
      if(a>=12.9){trip.poses=null;trip.door=0;car.headlights=true;next('mergeWait');}
    }else if(trip.phase==='exit'){
      trip.door=smooth(Math.min(1,a/.5))*(1-smooth(THREE.MathUtils.clamp((a-2.45)/.5,0,1)));
      const u=smooth(THREE.MathUtils.clamp((a-.45)/1.65,0,1));
      const step=smooth(THREE.MathUtils.clamp((a-2.1)/.85,0,1));
      trip.pose=personPose(car,trip,doorX,THREE.MathUtils.lerp(car.halfD*.49,doorSide,u)+(sidewalk-doorSide)*step,
        THREE.MathUtils.lerp(.05,0,u)+.42*step,THREE.MathUtils.lerp(forward,curb,u),step,1-u,.8*(1-u));
      if(a>=2.95)next('away');
    }else if(trip.phase==='away'){
      trip.door=0;
      const v=Math.min(1,a/(trip.walkDistance/1.5));
      trip.pose=personPose(car,trip,doorX+trip.walkDistance*v,sidewalk,.42,forward,1);
      if(v>=1){
        if(trip.kind==='taxi'){car.taxiPassenger=false;trip.pose=null;car.headlights=true;next('mergeWait');}
        else next('visit');
      }
    }else if(trip.phase==='visit'){
      trip.pose=personPose(car,trip,doorX+trip.walkDistance,sidewalk,.42,forward,0,0,.25+.15*Math.sin(a*2));
      if(a>=trip.dwell)next('return');
    }else if(trip.phase==='return'){
      const duration=trip.walkDistance/1.5;
      const u=Math.min(1,a/duration);
      trip.pose=personPose(car,trip,doorX+trip.walkDistance*(1-u),sidewalk,.42,-forward,1);
      if(u>=1)next('board');
    }else if(trip.phase==='board'){
      trip.door=smooth(Math.min(1,a/.5))*(1-smooth(THREE.MathUtils.clamp((a-2.65)/.6,0,1)));
      const step=smooth(THREE.MathUtils.clamp((a-.45)/.65,0,1));
      const u=smooth(THREE.MathUtils.clamp((a-1.1)/1.5,0,1));
      const approach=THREE.MathUtils.lerp(sidewalk,doorSide,step);
      trip.pose=personPose(car,trip,doorX,THREE.MathUtils.lerp(approach,car.halfD*.49,u),.42*(1-step)+.05*u,
        THREE.MathUtils.lerp(back,forward,u),step*(1-u),u,.8*(1-u));
      if(a>=3.25){if(trip.kind==='taxi')car.taxiPassenger=true;trip.pose=null;trip.door=0;car.headlights=true;next('mergeWait');}
    }else if(trip.phase==='mergeWait'){
      trip.pose=null;
      if(a<.65)return;
      // Wait for the right lane to be clear in both the merge zone and
      // the approaching traffic behind the car.
      const path=trip.departure;
      if(!pathClear(car,path))return;
      for(let d=trip.kind==='bus'?-12:-16;d<path.length+7;d+=4){
        if(traffic.laneBlocked(path.axis,path.start+path.sign*d,path.to,car))return;
      }
      trip.progress=0;trip.velocity=0;trip.startTime=car.routeTime;next('depart');
    }else if(trip.phase==='depart'){
      if(drive(car,trip,dt,false)){
        car.bypassOffset=0;car.motionFactor=4.2/car.speed;car.nextParking=time+(trip.kind==='bus'?10:trip.kind==='taxi'?13:40)+(Math.abs(car.id||0)%(trip.kind==='private'?30:9));
        if(trip.kind==='taxi')car.lastTaxiStop=trip.stopKey;
        release(car);
      }
    }
  }
  function mergeSpeed(car,dt,safeSpeed){
    if(car.parking||!car.bridgeRoute)return Infinity;
    const p=car.mesh.position,yaw=car.mesh.rotation.y;
    let limit=Infinity;
    for(const bus of trips){
      const trip=bus.parking;
      if(trip?.kind!=='bus'||!['mergeWait','depart'].includes(trip.phase)||trip.path.route!==car.bridgeRoute)continue;
      const path=trip.departure,heading=path.axis==='x'?Math.cos(yaw):-Math.sin(yaw);
      if(heading*path.sign<.85||Math.abs(p[path.cross]-path.to)>2.5)continue;
      const gap=(path.start-p[path.axis])*path.sign-car.halfW-bus.halfW;
      // Let approaching drivers create a safe space for the departing bus.
      if(gap>0&&gap<35)limit=Math.min(limit,safeSpeed(Math.max(0,gap-12),dt));
    }
    return limit;
  }
  function signal(car){
    if(!car.parking)return 0;
    return car.parking.phase==='arrive'?1:['mergeWait','depart'].includes(car.parking.phase)?-1:0;
  }
  function passengerLost(car){
    const trip=car.parking;
    if(!trip)return;
    if(trip.kind==='taxi')car.taxiPassenger=false;
    trip.pose=null;trip.poses=null;trip.door=0;car.headlights=true;trip.phase='mergeWait';trip.age=0;
  }
  return {plan,update,release,signal,mergeSpeed,passengerLost,trips};
}
