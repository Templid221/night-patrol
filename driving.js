import {recordDamage,clearDamage} from './vehicleDamage.js?v=107';
import {vehicleProfile,drivePerformance} from './vehicleProfiles.js?v=64';
import {updateBrakeLights,resetVehicleLights} from './vehicleLights.js';
import {createTowRoad} from './towRoad.js';
import {spin} from './fleetModels.js?v=107';
// Cars face local +X, like the existing traffic models. The same road profile
// used by AI traffic supports the player across the suspension bridge ramps.
export function createDriving({ cars, takeCar, leaveCar, nearby, bridgeRoutes, blockSpacing, islandHalf, mainlandEdge, mainlandOuter,civilians=[],dogs=[],onCrash,onSkid }) {
  let current = null, hitCar=null, pedestrianStop=false, entrySource=null;
  let speed=0,role,repair=0,impact=0,crashRecovery=0,crashAge=1,crashStrength=0,crashDirection=1,crashRoll=1,pitch=0,roll=0,skidClock=0;
  let steering=0,signalYaw=0,signalTurned=false;
  const victims=new Map();
  const towRoad=createTowRoad({bridgeRoutes,blockSpacing,islandHalf,mainlandEdge,mainlandOuter});

  function crash(){
    const velocity=Math.abs(speed),direction=Math.sign(speed)||1;
    if(velocity>4.5||(hitCar&&velocity>=1.5)){
      impact=Math.min(1,velocity/24);
      crashStrength=impact;crashAge=0;crashDirection=direction;
      crashRoll=Math.random()<.5?-1:1;
      crashRecovery=.18+impact*.55;
      const damage=Math.max(1,Math.round(3+Math.max(0,velocity-4)**2*.12));
      current.damage=Math.min(100,(current.damage||0)+damage);
      recordDamage(current,direction,damage,crashRoll);
      if(current.damage>=80 && velocity>=20){current.onFire=true;current.fireIntensity=1;}
      const p=current.mesh.position.clone();
      p.x+=Math.cos(current.mesh.rotation.y)*current.halfW*direction;
      p.z-=Math.sin(current.mesh.rotation.y)*current.halfW*direction;
      p.y+=.45;
      if(hitCar){
        const other=hitCar,q=other.mesh.position,yaw=other.mesh.rotation.y;
        const alignment=Math.cos(current.mesh.rotation.y-yaw)*direction;
        const relative=Math.abs(velocity-(other.actualSpeed||0)*alignment);
        const secondary=Math.max(1,Math.round((relative*relative)*.09+damage*.25));
        const dx=current.mesh.position.x-q.x,dz=current.mesh.position.z-q.z;
        const end=dx*Math.cos(yaw)-dz*Math.sin(yaw)>=0?1:-1;
        other.damage=Math.min(100,(other.damage||0)+secondary);
        recordDamage(other,end,secondary,dx*Math.sin(yaw)+dz*Math.cos(yaw)>=0?1:-1);
        other.accidentHold=Math.max(other.accidentHold||0,180);
        other.crashSite=true;
        if(other.damage>=80 && relative>=20){other.onFire=true;other.fireIntensity=1;}
      }
      current.crashSite=true;
      onCrash?.(current,p,impact,velocity,hitCar);
    }
    speed=0;
  }
  function settle(){
    crashRecovery=0;crashAge=1;crashStrength=pitch=roll=0;
    if(current){
      current.mesh.rotation.x=0;
      current.mesh.rotation.z=current.roadPitch||0;
    }
  }
  let length, width;
  const candidate = new THREE.Vector3();
  const exit = new THREE.Vector3();
  const parkCenter = blockSpacing * 3.5;

  function bridgeAt(x,z,roadOnly) {
    for (const bridge of bridgeRoutes) {
      const along = bridge.sign * ((bridge.axis === 'x' ? x : z)) - islandHalf;
      const across = (bridge.axis === 'x' ? z : x) - bridge.offset;
      if (along >= bridge.start && along <= bridge.end && Math.abs(across) <= bridge.width/2) {
        if(roadOnly && Math.abs(across)>bridge.roadWidth/2-0.1)return null;
        return bridge.roadHeight(along)+(Math.abs(across)>=bridge.roadWidth/2?bridge.sidewalkHeight:0);
      }
    }
    return undefined;
  }

  function surface(x, z, roadOnly = true) {
    if(roadOnly&&current?.emergency==='tow')return towRoad.surface(x,z);
    const bridge = bridgeAt(x,z,roadOnly);
    if(bridge!==undefined)return bridge;
    const radius = Math.max(Math.abs(x), Math.abs(z));
    if (radius > mainlandOuter || (radius > islandHalf && radius < mainlandEdge)) return null;
    if (!roadOnly) return 0;
    if (current?.emergency && Math.abs(x-current.home.x)<5 && z>=current.home.z-4.5 && z<current.home.z+9)
      return Math.max(0, Math.min(0.42,(current.home.z+9-z)*0.21));
    if (Math.abs(x - parkCenter) < 50.8 && Math.abs(z - parkCenter) < 50.8) return null;
    const nearX = Math.abs(x - Math.round(x / blockSpacing) * blockSpacing);
    const nearZ = Math.abs(z - Math.round(z / blockSpacing) * blockSpacing);
    return nearX >= 20.5 || nearZ >= 20.5 ? 0 : null;
  }

  function closest(pos) {
    let best = null, bestDistance = 4.8 ** 2;
    for (const car of cars) {
      const p = car.mesh.position;
      if (Math.abs(p.y - pos.y) > 1.8) continue;
      const distance = p.distanceToSquared(pos);
      if (distance < bestDistance) { best = car; bestDistance = distance; }
    }
    return best;
  }

  function enter(pos, selected) {
    impact=0;
    const source = closest(pos);
    if (!source || (source.serviceOnly&&!source.playerService) || source.towedBy || (source.emergency && selected!=='batman') || (source.owner && source.owner!==selected)) return false;
    role=selected;victims.clear();
    length=source.halfW;
    width=source.halfD;
    current = takeCar(source);entrySource=source===current?null:source;
    current.roadPitch=current.mesh.rotation.z;settle();
    speed=steering=0;resetVehicleLights(current);signalTurned=false;
    pos.copy(current.mesh.position);
    return true;
  }

  // Separating axis test between the car's oriented footprint and an
  // obstacle. This allows a tight turn around a building or another car.
  function overlaps(x, z, yaw, cx, cz, hx, hz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const dx = cx - x, dz = cz - z;
    return Math.abs(dx) < Math.abs(c) * length + Math.abs(s) * width + hx &&
      Math.abs(dz) < Math.abs(s) * length + Math.abs(c) * width + hz &&
      Math.abs(dx * c - dz * s) < length + hx * Math.abs(c) + hz * Math.abs(s) &&
      Math.abs(dx * s + dz * c) < width + hx * Math.abs(s) + hz * Math.abs(c);
  }

  function canDrive(x, z, yaw, y, boxes, localCars, localPeople,contacts=[]) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const other of localCars) {
      if (other === current || other===current.towing) continue;
      const p = other.mesh.position;
      const reach=Math.hypot(length,width)+Math.hypot(other.halfW,other.halfD);
      if (p.y>=y+current.height || y>=p.y+other.height || Math.abs(p.x-x)>reach || Math.abs(p.z-z)>reach)continue;
      const oc = Math.abs(Math.cos(other.mesh.rotation.y)), os = Math.abs(Math.sin(other.mesh.rotation.y));
      const hx = other.halfW*oc + other.halfD*os, hz = other.halfW*os + other.halfD*oc;
      if (overlaps(x,z,yaw,p.x,p.z,hx,hz)) {
        // If traffic bumps into a stationary car, allow the player to move away.
        if (Math.hypot(p.x-x,p.z-z) <= Math.hypot(p.x-current.mesh.position.x,p.z-current.mesh.position.z)+0.0001){hitCar=other.aircraftProxy?null:other;return false;}
      }
    }
    // Keep all four tyres on a road or the bridge deck.
    for (const a of [-length, length]) for (const b of [-width, width]) {
      if (surface(x + a*c + b*s, z - a*s + b*c) === null) return false;
    }
    for (const box of boxes) {
      if (box.bridgeDeck || box.max.y <= y + 0.48 || box.min.y >= y + current.height) continue;
      if (overlaps(x,z,yaw,(box.min.x+box.max.x)/2,(box.min.z+box.max.z)/2,
        (box.max.x-box.min.x)/2,(box.max.z-box.min.z)/2)) return false;
    }
    for(const person of localPeople){
      if(person.visible===false)continue;
      const q=person.position;
      if(Math.abs(q.y-y)>1.5 || Math.abs(q.x-x)>5 || Math.abs(q.z-z)>5)continue;
      if(!person.key?.startsWith('dog:')&&role==='joker' && current.owner!=='batman' && Math.abs(speed)>4){
        if(overlaps(x,z,yaw,q.x,q.z,.3,.3)&&
          !overlaps(current.mesh.position.x,current.mesh.position.z,current.mesh.rotation.y,q.x,q.z,.3,.3)&&!victims.has(person.key))
          contacts.push(person);
        continue;
      }
      if(overlaps(x,z,yaw,q.x,q.z,0.3,0.3) &&
        Math.hypot(q.x-x,q.z-z)<=Math.hypot(q.x-current.mesh.position.x,q.z-current.mesh.position.z)+0.001){pedestrianStop=true;return false;}
    }
    return true;
  }

  function update(dt, keys, pos,ability=1) {
    const mesh = current.mesh;
    length=current.halfW;width=current.halfD;
    impact=0;hitCar=null;pedestrianStop=false;
    if(repair>0 && (repair-=dt)<=0)clearDamage(current);
    crashRecovery=Math.max(0,crashRecovery-dt);
    crashAge+=dt;
    const locked=repair>0 || crashRecovery>0 || current.onFire || current.serviceBusy;
    const forward = keys.has('KeyW'), reverse = keys.has('KeyS');
    const throttle = Number(forward) - Number(reverse);
    const handbrake = locked || keys.has('Space') || (forward&&reverse);
    const boost=keys.has('ShiftLeft') || keys.has('ShiftRight');
    const profile=vehicleProfile(current.model);
    const condition=ability*(1-0.006*(current.damage||0))*(current.towing ? .65 : 1);
    const oldSpeed=speed;
    speed=drivePerformance(profile,speed,throttle,handbrake,boost,dt,condition);
    // A badly damaged vehicle can limp to the repair shop.
    if(current.damage>=95)speed=Math.sign(speed)*Math.min(6,Math.abs(speed));
    skidClock-=dt;
    if(handbrake && Math.abs(oldSpeed)>12 && skidClock<=0){
      skidClock=.12;
      onSkid?.(current,Math.min(1,Math.abs(oldSpeed)/30));
    }
    const steer = locked ? 0 : Number(keys.has('KeyA')) - Number(keys.has('KeyD'));
    steering=THREE.MathUtils.damp(steering,steer,steer?32:38,dt);
    const pace=Math.abs(speed);
    const steeringRate=Math.min(1,pace/2.5)*(handbrake?3.6:3.25)/(1+pace*.065);
    const turn=steering*Math.sign(speed)*steeringRate;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(speed)*dt/0.45,Math.abs(turn)*dt/.045)));
    const step = dt / steps;
    const reach=Math.abs(speed)*dt+(current.towing?19:10);
    const obstacles=nearby(mesh.position,reach);
    const near=p=>Math.abs(p.x-mesh.position.x)<reach && Math.abs(p.z-mesh.position.z)<reach;
    const localCars=cars.filter(car=>car!==current && car!==entrySource && car.mesh.visible!==false && near(car.mesh.position));
    entrySource=null;
    const localPeople=civilians.concat(dogs).filter(person=>near(person.position));
    for (let i = 0; i < steps && Math.abs(speed)>.001; i++) {
      const contacts=[];pedestrianStop=false;hitCar=null;
      const angle = mesh.rotation.y + turn * step;
      candidate.copy(mesh.position);
      candidate.x += Math.cos(angle) * speed * step;
      candidate.z -= Math.sin(angle) * speed * step;
      const ground=surface(candidate.x,candidate.z);
      const height=ground;
      let trailerClear=true;
      if(current.towing&&height!==null){
        const trailer=current.towing,back=length+trailer.halfW+.15;
        const tx=candidate.x-Math.cos(angle)*back,tz=candidate.z+Math.sin(angle)*back;
        const oldLength=length,oldWidth=width;
        length=trailer.halfW;width=trailer.halfD;
        trailerClear=surface(tx,tz)!==null&&canDrive(tx,tz,angle,height,obstacles,localCars,localPeople,contacts);
        length=oldLength;width=oldWidth;
      }
      if (height === null || !trailerClear || !canDrive(candidate.x,candidate.z,angle,height,obstacles,localCars,localPeople,contacts)) {
        // A pedestrian yielding, an invalid curb manoeuvre or a blocked
        // parking exit is a stop, never a fabricated collision with a victim.
        if(pedestrianStop||height===null)speed=0;
        else crash();
        break;
      }
      for(const person of contacts)victims.set(person.key,{...person,position:person.position.clone()});
      current.travel=(current.travel||0)+speed*step;
      if(current.owner)spin(mesh,speed*step);
      else if(current.playerService&&current.modelRoot)spin(current.modelRoot,speed*step);
      candidate.y = height;
      mesh.position.copy(candidate);
      const front = surface(candidate.x+Math.cos(angle)*length*0.67,candidate.z-Math.sin(angle)*length*0.67);
      const rear = surface(candidate.x-Math.cos(angle)*length*0.67,candidate.z+Math.sin(angle)*length*0.67);
      current.roadPitch=front!==null && rear!==null?Math.atan2(front-rear,length*1.34):0;
      mesh.rotation.set(0,angle,current.roadPitch,'YXZ');
    }
    // Chassis weight transfer under acceleration and braking, followed by
    // a strongly damped suspension rebound after an impact.
    const deceleration=(oldSpeed-speed)/Math.max(dt,.001);
    const brakingPitch=THREE.MathUtils.clamp(-deceleration*.0045,-.13,.10);
    const bounce=crashAge<1.1?Math.cos(crashAge*15)*Math.exp(-crashAge*4)*crashStrength:0;
    const targetPitch=brakingPitch-crashDirection*bounce*.27;
    const targetRoll=steering*Math.min(.14,Math.abs(speed)*.003)+bounce*crashRoll*.17;
    pitch=THREE.MathUtils.damp(pitch,targetPitch,crashAge<.2?25:11,dt);
    roll=THREE.MathUtils.damp(roll,targetRoll,15,dt);
    mesh.rotation.x=roll;mesh.rotation.z=(current.roadPitch||0)+pitch;
    const opposing=throttle*oldSpeed<0;
    updateBrakeLights(current,dt,speed,oldSpeed,handbrake||opposing,Math.abs(speed)<.1&&(handbrake||opposing));
    if(current.turnSignal&&speed>.5){
      const angle=mesh.rotation.y-signalYaw;
      if(Math.atan2(Math.sin(angle),Math.cos(angle))*-current.turnSignal>.65)signalTurned=true;
      if(signalTurned&&Math.abs(steering)<.12){current.turnSignal=0;signalTurned=false;}
    }
    pos.copy(mesh.position);
  }

  function leave(pos) {
    if (!current || current.serviceBusy || repair>0 || Math.abs(speed) > 3) return false;
    const mesh = current.mesh, yaw = mesh.rotation.y;
    length=current.halfW;width=current.halfD;
    for (const side of [1,-1,2,-2]) {
      const lateral = Math.abs(side) === 1;
      const distance = lateral ? width+1.1 : length+1.25;
      const dx = lateral ? Math.sin(yaw) : Math.cos(yaw);
      const dz = lateral ? Math.cos(yaw) : -Math.sin(yaw);
      exit.copy(mesh.position);
      exit.x += Math.sign(side)*dx*distance;
      exit.z += Math.sign(side)*dz*distance;
      const ground = surface(exit.x,exit.z,false);
      if (ground === null) continue;
      exit.y = Math.max(ground, mesh.position.y);
      let blocked = false;
      for (const box of nearby(exit,4)) {
        if(box.bridgeDeck)continue;
        if (exit.x+0.68 > box.min.x && exit.x-0.68 < box.max.x &&
            exit.z+0.68 > box.min.z && exit.z-0.68 < box.max.z &&
            exit.y < box.max.y && exit.y+2.85 > box.min.y) {
          if (box.max.y <= exit.y+0.5) exit.y = box.max.y;
          else { blocked = true; break; }
        }
      }
      if (blocked || cars.some(car => car !== current && car.mesh.position.distanceToSquared(exit) < 3.4**2)) continue;
      pos.copy(exit);
      settle();resetVehicleLights(current);leaveCar();
      current = null;victims.clear();
      speed = 0;
      return true;
    }
    return false;
  }

  function reset(){
    if(current){settle();resetVehicleLights(current);leaveCar();}
    current=null;speed=repair=impact=steering=0;victims.clear();
  }

  function toggleHeadlights(){if(current)current.headlights=current.headlights===false;}

  function toggleSignal(side){
    if(!current)return;
    current.turnSignal=current.turnSignal===side?0:side;
    signalYaw=current.mesh.rotation.y;signalTurned=false;
  }

  return { closest, enter, update, leave, reset,toggleSignal,toggleHeadlights,victims,
get impact(){return impact;},get repair(){return repair;},
    service(){if(current){clearDamage(current);repair=0;}},
    call(){if(current?.damage && !repair && Math.abs(speed)<1)repair=5;}, get car() { return current; }, get speed() { return speed; } };
}
