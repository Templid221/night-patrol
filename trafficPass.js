// Smooth lane changes around stationary obstacles and slower moving traffic.
export function createTrafficPass({traffic,roadPedestrians,signals,spacing,laneRadius,pathBlocked}){
  const probe=new THREE.Vector3(),predicted=new THREE.Vector3();
  const speed=3.2,edge=7.8;
  const smooth=t=>t*t*(3-2*t);
  const slope=t=>6*t*(1-t);
  function pose(pass,d){
    const {axis,cross,sign,start,initial,target,lane,shift,leave,length,route}=pass;
    let lateral=target,rate=0;
    if(d<shift){
      const t=d/shift;
      lateral=initial+(target-initial)*smooth(t);
      rate=(target-initial)*slope(t)/shift;
    }else if(d>leave){
      const t=(d-leave)/(length-leave);
      lateral=target+(lane-target)*smooth(t);
      rate=(lane-target)*slope(t)/(length-leave);
    }
    const along=start+sign*d;
    probe[axis]=along;probe[cross]=lateral;probe.y=route.roadHeight(along);
    const dx=axis==='x'?sign:rate,dz=axis==='z'?sign:rate;
    return Math.atan2(-dz,dx);
  }
  function safe(car,pass,d,margin=.35,planning=false){
    const yaw=pose(pass,d);
    const lateral=pass.axis==='x'?Math.abs(Math.sin(yaw)):Math.abs(Math.cos(yaw));
    const longitudinal=Math.sqrt(Math.max(0,1-lateral*lateral));
    if(Math.abs(probe[pass.cross]-pass.route.offset)+car.halfW*lateral+car.halfD*longitudinal>edge)return false;
    const leader=planning?pass.leader:null;
    if(traffic.blockedAt(car,probe,yaw,margin,leader)||roadPedestrians.blocked(car,probe,yaw,probe,margin))return false;
    if(leader){
      // Account for the slower vehicle's forward motion when checking the
      // proposed path. Live positions are checked again throughout the pass.
      predicted.copy(leader.mesh.position);
      predicted[pass.axis]=pass.leaderStart+pass.sign*pass.leaderSpeed*(d/pass.speed);
      predicted.y=pass.route.roadHeight(predicted[pass.axis]);
      if(traffic.overlapsAt(car,probe,yaw,leader,predicted,leader.mesh.rotation.y,margin))return false;
    }
    return true;
  }
  function clearJunctions(pass,car){
    // Pass only between intersections, keeping the full vehicle clear of the crosswalk.
    const end=pass.start+pass.sign*pass.length;
    const buffer=11+car.halfW;
    const lo=Math.min(pass.start,end)-buffer,hi=Math.max(pass.start,end)+buffer;
    for(let n=Math.ceil((lo-spacing/2)/spacing);n*spacing+spacing/2<=hi;n++){
      const along=n*spacing+spacing/2;
      if(signals.valid(pass.axis==='x'?along:pass.route.offset,pass.axis==='z'?along:pass.route.offset))return false;
    }
    return true;
  }
  function opposingClear(car,pass,from=0){
    const side=Math.sign(pass.lane-pass.route.offset);
    const opposing=pass.route.offset-side*laneRadius;
    const horizon=pass.moving?pass.length+(pass.length-from)/pass.speed*20+30:
      pass.length+Math.min(105,(pass.length/pass.speed+1)*15);
    for(let d=from;d<=horizon;d+=4.5){
      const along=pass.start+pass.sign*d;
      if(along<pass.route.minAlong||along>pass.route.maxAlong)break;
      if(traffic.laneBlocked(pass.axis,along,opposing,car,pass.route.roadHeight(along)))return false;
    }
    return true;
  }
  function movingPlan(car,leader,leaderSpeed,limit){
    const route=car.bridgeRoute,axis=route.axis,cross=axis==='x'?'z':'x',p=car.mesh.position;
    const heading=axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y);
    const sign=Math.sign(heading),start=p[axis],lane=p[cross]-(car.bypassOffset||0);
    const side=Math.sign(lane-route.offset),target=route.offset-side*laneRadius;
    if(Math.abs(heading)<.98||!side||Math.abs(car.bypassOffset||0)>.4||car.turnPlan?.progress!=null)return null;
    const cruise=Math.min(limit,car.speed+1.5),initial=Math.min(cruise,car.actualSpeed||leaderSpeed);
    // A small speed difference cannot justify the time spent in the opposite lane.
    if(leaderSpeed<1.25||cruise-leaderSpeed<2.7||leader.gap<3.5||leader.gap>15)return null;
    const shift=Math.max(8,cruise*.8);
    const passLeader=leader.forward+car.halfW+leader.longitudinal+3;
    const rampLoss=Math.max(0,cruise-initial)**2/8;
    const leave=Math.max(shift+2,(passLeader+rampLoss)*cruise/(cruise-leaderSpeed));
    const length=leave+shift;
    const pass={route,axis,cross,sign,start,initial:p[cross],target,lane,shift,leave,length,progress:0,
      startTime:car.routeTime,speed:cruise,velocity:initial,leader:leader.car,leaderSpeed,leaderStart:leader.car.mesh.position[axis],
      mergeGap:car.halfW+leader.longitudinal+2.5,moving:true};
    if(start+sign*length<route.minAlong+1||start+sign*length>route.maxAlong-1||!clearJunctions(pass,car)||!opposingClear(car,pass))return null;
    for(let d=0;d<=length;d+=.8)if(!safe(car,pass,d,.35,true))return null;
    return safe(car,pass,length,.35,true)?pass:null;
  }
  function plan(car,leader=null){
    const player=roadPedestrians.player;
    const obstacle=leader?leader.car.mesh.position:player.position;
    const obstacleLength=leader?leader.longitudinal:player.radius;
    const obstacleWidth=leader?leader.lateral:player.radius;
    if(!obstacle||car.turnPlan?.progress!=null||Math.abs(car.bypassOffset||0)>1.95)return null;
    const route=car.bridgeRoute,axis=route.axis,cross=axis==='x'?'z':'x',p=car.mesh.position;
    const heading=axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y);
    if(Math.abs(heading)<.97||Math.abs(p.y-obstacle.y)>1.6)return null;
    const sign=Math.sign(heading),start=p[axis],ahead=(obstacle[axis]-start)*sign;
    const lane=p[cross]-(car.bypassOffset||0),side=Math.sign(lane-route.offset);
    if(!side||ahead<car.halfW+obstacleLength+1.5||ahead>car.halfW+obstacleLength+9)return null;
    const shift=Math.min(4.8,ahead-car.halfW-obstacleLength-.55);
    const leave=ahead+car.halfW+obstacleLength+1.2,length=leave+5.4;
    if(start+sign*length<route.minAlong+1||start+sign*length>route.maxAlong-1)return null;
    const clearance=car.halfD+obstacleWidth+(leader ? .65 : .9);
    for(const direction of [side,-side]){
      const target=obstacle[cross]+direction*clearance;
      if(Math.abs(target-route.offset)+car.halfD>edge||Math.abs(target-lane)<1.3)continue;
      const pass={route,axis,cross,sign,start,initial:p[cross],target,lane,shift,leave,length,progress:0,startTime:car.routeTime,speed,velocity:speed};
      if(!clearJunctions(pass,car))continue;
      let free=true;
      for(let d=0;d<=length;d+=.5){if(!safe(car,pass,d)){free=false;break;}}
      if(!free||!safe(car,pass,length))continue;
      // An inward pass may occupy the opposite lane. Look well beyond
      // the merge point for approaching vehicles before committing.
      if((target-route.offset)*side<car.halfD+.6&&!opposingClear(car,pass))free=false;
      if(free)return pass;
    }
    return null;
  }
  function advance(car,dt){
    const pass=car.trafficPass;
    // A faster or slower target can change the merge timing. Never move
    // back across its body. Extend the pass only while the road stays clear.
    if(pass.moving&&pass.progress<=pass.leave&&pass.progress+Math.min(pass.speed,pass.velocity+4*dt)*dt>=pass.leave){
      const leader=pass.leader.mesh.position,p=car.mesh.position;
      const relative=(leader[pass.axis]-p[pass.axis])*pass.sign;
      if(Math.abs(leader[pass.cross]-pass.lane)<3.5&&Math.abs(leader.y-p.y)<1.7&&Math.abs(relative)<pass.mergeGap){
        const originalLeave=pass.leave,originalLength=pass.length;
        pass.leave+=2;pass.length+=2;
        const end=pass.start+pass.sign*pass.length;
        if(end<pass.route.minAlong+1||end>pass.route.maxAlong-1||!clearJunctions(pass,car)||!opposingClear(car,pass,pass.progress)){
          pass.leave=originalLeave;pass.length=originalLength;pass.velocity=0;
          return false;
        }
      }
    }
    pass.velocity=Math.min(pass.speed,pass.velocity+4*dt);
    const next=Math.min(pass.length,pass.progress+pass.velocity*dt);
    const lookahead=Math.min(pass.length,next+(pass.moving?Math.max(.8,pass.velocity*.4):.8));
    // Recheck every frame because cars and pedestrians can enter the detour.
    if(!safe(car,pass,next,.22)||!safe(car,pass,lookahead,.22)){
      pass.velocity=0;return false;
    }
    const yaw=pose(pass,next),along=probe[pass.axis];
    if(pathBlocked?.(car,probe,yaw,.22)){pass.velocity=0;return false;}
    const grade=(pass.route.roadHeight(along+pass.sign*.5)-pass.route.roadHeight(along-pass.sign*.5));
    car.mesh.position.copy(probe);
    car.mesh.rotation.set(0,yaw,Math.atan(grade),'YXZ');
    pass.progress=next;
    car.routeTime=pass.startTime+next/car.speed;
    car.bypassOffset=probe[pass.cross]-pass.lane;
    if(next>=pass.length){
      car.trafficPass=null;car.bypassOffset=0;
      car.footHornCount=0;car.vehicleHornCount=0;car.vehicleWait=0;car.pedestrianWait=0;
      car.motionFactor=Math.min(1,pass.velocity/car.speed);
    }
    return true;
  }
  function signal(pass){
    const returnLead=pass.moving?pass.speed*.35:.8;
    if(pass.moving&&pass.progress>=pass.shift&&pass.progress<pass.leave-returnLead)return 0;
    const outward=pass.progress<pass.leave-returnLead?pass.target-pass.lane:pass.lane-pass.target;
    return Math.sign(outward*pass.sign*(pass.axis==='x'?1:-1));
  }
  return {plan,movingPlan,advance,signal};
}
