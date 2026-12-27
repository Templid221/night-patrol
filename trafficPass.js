// A low-speed, three-part lane change around a stationary pedestrian or vehicle.
export function createTrafficPass({traffic,roadPedestrians,signals,spacing,laneRadius}){
  const probe=new THREE.Vector3();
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
  function safe(car,pass,d,margin=.35){
    const yaw=pose(pass,d);
    const lateral=pass.axis==='x'?Math.abs(Math.sin(yaw)):Math.abs(Math.cos(yaw));
    const longitudinal=Math.sqrt(Math.max(0,1-lateral*lateral));
    if(Math.abs(probe[pass.cross]-pass.route.offset)+car.halfW*lateral+car.halfD*longitudinal>edge)return false;
    return !traffic.blockedAt(car,probe,yaw,margin)&&!roadPedestrians.blocked(car,probe,yaw,probe,margin);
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
      const pass={route,axis,cross,sign,start,initial:p[cross],target,lane,shift,leave,length,progress:0,startTime:car.routeTime};
      if(!clearJunctions(pass,car))continue;
      let free=true;
      for(let d=0;d<=length;d+=.5){if(!safe(car,pass,d)){free=false;break;}}
      if(!free||!safe(car,pass,length))continue;
      // An inward pass may occupy the opposite lane. Look well beyond
      // the merge point for approaching vehicles before committing.
      if((target-route.offset)*side<car.halfD+.6){
        const opposing=route.offset-side*laneRadius;
        const horizon=length+Math.min(105,(length/speed+1)*15);
        for(let d=0;d<=horizon;d+=4.5){
          const along=start+sign*d;
          if(along<route.minAlong||along>route.maxAlong)break;
          if(traffic.laneBlocked(axis,along,opposing,car)){free=false;break;}
        }
      }
      if(free)return pass;
    }
    return null;
  }
  function advance(car,dt){
    const pass=car.trafficPass;
    const next=Math.min(pass.length,pass.progress+speed*dt);
    const lookahead=Math.min(pass.length,next+.8);
    // Recheck every frame because cars and pedestrians can enter the detour.
    if(!safe(car,pass,next,.22)||!safe(car,pass,lookahead,.22))return false;
    const yaw=pose(pass,next),along=probe[pass.axis];
    const grade=(pass.route.roadHeight(along+pass.sign*.5)-pass.route.roadHeight(along-pass.sign*.5));
    car.mesh.position.copy(probe);
    car.mesh.rotation.set(0,yaw,Math.atan(grade),'YXZ');
    pass.progress=next;
    car.routeTime=pass.startTime+next/car.speed;
    car.bypassOffset=probe[pass.cross]-pass.lane;
    if(next>=pass.length){
      car.trafficPass=null;car.bypassOffset=0;
      car.footHornCount=0;car.vehicleHornCount=0;car.vehicleWait=0;car.pedestrianWait=0;car.motionFactor=speed/car.speed;
    }
    return true;
  }
  function signal(pass){
    const outward=pass.progress<pass.leave?pass.target-pass.lane:pass.lane-pass.target;
    return Math.sign(outward*pass.sign*(pass.axis==='x'?1:-1));
  }
  return {plan,advance,signal};
}
