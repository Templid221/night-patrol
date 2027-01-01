// Keep the turn sampler and traffic approach at the same target speed.
export const turnaroundSpeed=5.5;
export const intersectionSpeed=car=>Math.min(car.variant===6?8.5:11,car.speed);

// Intersection routing for cars on the existing right-hand avenue network.
export function createTrafficTurns(routes,spacing,signals,laneWidth=3.2,staticBlocked){
  const half=spacing/2,entryDistance=11.5;
  const byStreet=new Map(),reservations=new Map(),responders=new Map();
  const key=(axis,offset)=>axis+':'+offset;
  const junctionKey=(x,z)=>x+':'+z;
  for(const route of routes){
    const id=key(route.axis,route.offset);
    if(!byStreet.has(id))byStreet.set(id,[]);
    byStreet.get(id).push(route);
  }
  function direction(car){
    return car.bridgeRoute.axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y);
  }
  function clear(car,retry=false){
    const plan=car.turnPlan;
    if(plan&&reservations.get(plan.key)===car)reservations.delete(plan.key);
    car.turnPlan=null;car.turnWait=car.turnBlockedFor=0;
    if(retry)car.turnDecision=null;
  }
  function prune(active,time=0){
    for(const [id,entry] of responders){
      const {unit,node}=entry,p=unit.mesh.position;
      if(Math.hypot(p.x-entry.x,p.z-entry.z)>.5){entry.x=p.x;entry.z=p.z;entry.movedAt=time;}
      if(unit.claimed||!unit.mesh.visible||unit.parkedForResponse||unit.recoveryPending||unit.disabled>0||
        (unit.roadLeg?.to!==node&&Math.hypot(p.x-node.x,p.z-node.z)>17)||
        (Math.hypot(p.x-node.x,p.z-node.z)>11&&time-entry.movedAt>5))responders.delete(id);
    }
    for(const [id,car] of reservations){
      if(car.turnPlan?.progress===null&&time-(car.turnReservedAt||0)>6){
        reservations.delete(id);
        if(car.turnPlan.mandatory)car.turnDecision=null;
        car.turnPlan=null;car.turnWait=0;continue;
      }
      const clearance=car.turnClearance;
      const passed=clearance&&(car.mesh.position[clearance.axis]-clearance.along)*clearance.sign>entryDistance+car.halfW+1;
      if(active.get(car.id)!==car||car.accidentHold>0||car.impounded||passed||(!car.turnPlan&&!clearance)){
        reservations.delete(id);car.turnClearance=null;
      }
    }
  }
  function fitsCurve(car,turn){
    const {start,control,end,x,z}=turn;
    for(let i=0;i<=8;i++){
      const t=i/8,u=1-t;
      const px=u*u*start.x+2*u*t*control.x+t*t*end.x;
      const pz=u*u*start.z+2*u*t*control.z+t*t*end.z;
      const dx=u*(control.x-start.x)+t*(end.x-control.x);
      const dz=u*(control.z-start.z)+t*(end.z-control.z);
      const length=Math.hypot(dx,dz),c=dx/length,s=dz/length;
      if(staticBlocked?.(car,{x:px,z:pz,y:turn.startY*u+turn.endY*t},Math.atan2(-dz,dx)))return false;
      for(const a of [-car.halfW,car.halfW])for(const b of [-car.halfD,car.halfD]){
        if(Math.abs(px+c*a-s*b-x)>8.5&&Math.abs(pz+s*a+c*b-z)>8.5)return false;
      }
    }
    return true;
  }
  function plan(car){
    if(car.turnPlan){
      const turn=car.turnPlan;
      if(turn.progress===null&&(turn.along-car.mesh.position[turn.axis])*turn.sign<entryDistance-.5&&reservations.get(turn.key)!==car)clear(car);
      else return turn;
    }
    const route=car.bridgeRoute,axis=route.axis,across=axis==='x'?'z':'x';
    const heading=direction(car);
    if(Math.abs(heading)<.96)return null;
    const sign=Math.sign(heading),position=car.mesh.position[axis];
    const index=(position-half)/spacing;
    const along=(sign>0?Math.floor(index+1e-5)+1:Math.ceil(index-1e-5)-1)*spacing+half;
    const distance=(along-position)*sign;
    const entry=along-sign*entryDistance;
    if(distance<entryDistance+1||distance>38||along<route.minAlong-4.5||along>route.maxAlong+4.5||
      entry<route.minAlong||entry>route.maxAlong)return null;
    const x=axis==='x'?along:route.offset,z=axis==='x'?route.offset:along;
    if(!signals.valid(x,z))return null;
    const id=junctionKey(x,z);
    if(car.turnDecision===id)return null;
    car.turnDecision=id;
    const remaining=sign>0?route.maxAlong-along:along-route.minAlong;
    const mandatory=remaining<spacing+entryDistance;
    if(!mandatory&&Math.random()>.29)return null;
    const outgoingAxis=across,outgoingOffset=along,outgoingAlong=route.offset;
    const ux=axis==='x'?sign:0,uz=axis==='z'?sign:0;
    const options=[];
    for(const side of [1,-1]){
      const vx=-uz*side,vz=ux*side;
      const outgoingSign=outgoingAxis==='x'?vx:vz;
      const candidate=(byStreet.get(key(outgoingAxis,outgoingOffset))||[]).find(r=>
        outgoingAlong>=r.minAlong-4.5&&outgoingAlong<=r.maxAlong+4.5&&
        outgoingAlong+outgoingSign*entryDistance>=r.minAlong&&outgoingAlong+outgoingSign*entryDistance<=r.maxAlong&&
        (outgoingSign>0?r.maxAlong-outgoingAlong:outgoingAlong-r.minAlong)>entryDistance+6);
      if(!candidate)continue;
      const rx=-uz,rz=ux,sx=-vz,sz=vx;
      const start={x:x-ux*entryDistance+rx*laneWidth,z:z-uz*entryDistance+rz*laneWidth};
      const control={x:x+(rx+sx)*laneWidth,z:z+(rz+sz)*laneWidth};
      const end={x:x+vx*entryDistance+sx*laneWidth,z:z+vz*entryDistance+sz*laneWidth};
      const length=(Math.hypot(control.x-start.x,control.z-start.z)+Math.hypot(end.x-control.x,end.z-control.z))*.82;
      const turn={key:id,x,z,axis,sign,side,along,start,control,end,exitRoute:candidate,exitSign:outgoingSign,
        length,mandatory,progress:null,startY:route.roadHeight(start[axis]),endY:candidate.roadHeight(end[outgoingAxis])};
      if(fitsCurve(car,turn))options.push(turn);
    }
    if(!options.length)return null;
    const turn=options[Math.floor(Math.random()*options.length)];
    car.turnPlan=turn;car.turnWait=0;
    return turn;
  }
  function entryBlocked(car,approach,traffic,red,dt,time=0){
    if(!approach||approach.distance<14||approach.distance>18)return false;
    const x=approach.axis==='x'?approach.crossing:approach.offset;
    const z=approach.axis==='x'?approach.offset:approach.crossing;
    const id=junctionKey(x,z),owner=reservations.get(id),turn=car.turnPlan;
    if(responders.has(id)||owner&&owner!==car)return true;
    if(red&&owner===car){if(approach.distance>=14.5)reservations.delete(id);return false;}
    if(!turn||turn.key!==id||red)return false;
    if(owner===car)return false;
    const axis=turn.exitRoute.axis,cross=axis==='x'?'z':'x';
    const exit=turn.end[axis]+turn.exitSign*7;
    const blocked=traffic.occupied(x,z,car.mesh.position.y,13.4,car)||
      traffic.laneBlocked(axis,exit,turn.end[cross],car);
    if(blocked){
      car.turnWait+=dt;
      if(car.turnWait>5&&!turn.mandatory){clear(car);return false;}
      return true;
    }
    reservations.set(id,car);car.turnWait=0;car.turnReservedAt=time;
    return false;
  }
  function reserveResponder(unit,traffic,time=0){
    const leg=unit.roadLeg;
    if(!leg)return true;
    const node=leg.to,p=unit.mesh.position,id=junctionKey(node.x,node.z);
    const distance=(node[leg.axis]-p[leg.axis])*leg.sign;
    if(distance>14||distance<0)return true;
    const existing=responders.get(id);
    if(existing?.unit===unit)return true;
    if(existing)return false;
    const civilian=reservations.get(id);
    // With preemption active, civilian vehicles already in the crossing
    // continue to clear it. Exact swept collision checks protect the
    // responder's path; a car on the opposite side is not a road closure.
    if(civilian&&!unit.siren&&!unit.returningToStation)return false;
    if(civilian?.turnPlan?.progress===null&&unit.siren)clear(civilian,true);
    if(!unit.siren&&!unit.returningToStation&&traffic.occupied(node.x,node.z,p.y,10.5,unit))return false;
    responders.set(id,{unit,node,x:p.x,z:p.z,movedAt:time});return true;
  }
  function routeTime(route,along,sign,speed){
    const straight=(route.maxAlong-route.minAlong)/speed;
    return sign>0?(along-route.minAlong)/speed:straight+Math.PI*laneWidth/turnaroundSpeed+(route.maxAlong-along)/speed;
  }
  function enter(car){
    const turn=car.turnPlan;
    if(!turn||turn.progress!==null||reservations.get(turn.key)!==car)return false;
    const distance=(turn.along-car.mesh.position[turn.axis])*turn.sign;
    if(distance>entryDistance)return false;
    if(Math.abs(car.bypassOffset||0)>.35){clear(car);return false;}
    const along=turn.along-turn.sign*entryDistance;
    car.routeTime=routeTime(car.bridgeRoute,along,turn.sign,car.speed);
    car.mesh.position.set(turn.start.x,car.bridgeRoute.roadHeight(along),turn.start.z);
    car.mesh.rotation.y=turn.axis==='x'?(turn.sign>0?0:Math.PI):(turn.sign>0?-Math.PI/2:Math.PI/2);
    car.bypassOffset=0;turn.progress=0;
    return true;
  }
  function advance(car,dt){
    const turn=car.turnPlan;
    const last=turn.progress;
    const t=Math.min(1,last+dt*intersectionSpeed(car)/turn.length),u=1-t;
    const {start,control,end}=turn;
    const x=u*u*start.x+2*u*t*control.x+t*t*end.x;
    const z=u*u*start.z+2*u*t*control.z+t*t*end.z;
    const dx=2*u*(control.x-start.x)+2*t*(end.x-control.x);
    const dz=2*u*(control.z-start.z)+2*t*(end.z-control.z);
    car.mesh.position.set(x,turn.startY+(turn.endY-turn.startY)*t,z);
    car.mesh.rotation.set(0,Math.atan2(-dz,dx),0,'YXZ');
    turn.progress=t;
    return t===1;
  }
  function finish(car,along=car.turnPlan.end[car.turnPlan.exitRoute.axis]){
    const turn=car.turnPlan,route=turn.exitRoute,across=route.axis==='x'?'z':'x';
    car.bridgeRoute=route;
    car.routeTime=routeTime(route,along,turn.exitSign,car.speed);
    car.turnDecision=turn.key;car.bypassOffset=car.mesh.position[across]-turn.end[across];
    car.turnClearance={axis:route.axis,along:route.axis==='x'?turn.x:turn.z,sign:turn.exitSign};
    car.turnPlan=null;car.turnWait=car.turnBlockedFor=0;
  }
  const recoveryPoint=new THREE.Vector3();
  function recover(car,dt,pathBlocked){
    const turn=car.turnPlan;
    if(!turn||turn.progress<.65)return false;
    const route=turn.exitRoute,axis=route.axis,cross=axis==='x'?'z':'x';
    const p=car.mesh.position,remaining=(turn.end[axis]-p[axis])*turn.exitSign;
    if(remaining<0||Math.abs(p[cross]-turn.end[cross])>2.5)return false;
    const yaw=axis==='x'?(turn.exitSign>0?0:Math.PI):(turn.exitSign>0?-Math.PI/2:Math.PI/2);
    recoveryPoint.copy(p);
    recoveryPoint[axis]+=turn.exitSign*Math.min(2.5*dt,remaining);
    recoveryPoint[cross]+=THREE.MathUtils.clamp(turn.end[cross]-p[cross],-dt*1.5,dt*1.5);
    recoveryPoint.y=route.roadHeight(recoveryPoint[axis]);
    if(pathBlocked(car,recoveryPoint,yaw,.35))return false;
    p.copy(recoveryPoint);car.mesh.rotation.set(0,yaw,0,'YXZ');
    // Join at the actual position; no jump back onto the spline endpoint.
    finish(car,p[axis]);return true;
  }
  return {plan,entryBlocked,enter,advance,finish,recover,clear,prune,reserveResponder};
}
