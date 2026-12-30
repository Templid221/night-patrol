import {frameGrid} from './frameGrid.js';
// Two protected vehicle phases followed by a pedestrian-only interval.
// Yellow and all-red time let vehicles already in the junction clear it.
const PERIOD=32;
const WALK_START=21;
const WALK_END=31;
const SIGNAL_PRIORITY=new Set(['police','fire','medical','tow']);
function phase(axis,time) {
  const t=time%PERIOD-(axis==='x'?0:10);
  return t>=0 && t<6.5 ? 2 : t>=6.5 && t<8.5 ? 1 : 0;
}
// The renderer and collision index share the same mounting coordinates.
// Keep the bridge-side corners clear for pedestrians at either end.
export function signalMounts(bridges,spacing){
  const approaches=new Map();
  const key=(x,z)=>x*10000+z;
  for(const b of bridges){
    for(const end of [b.start,b.end]){
      const along=b.sign*(b.islandHalf+end);
      const center=(Math.floor(along/spacing)+.5)*spacing;
      const id=b.axis==='x'?key(center,b.offset):key(b.offset,center);
      approaches.set(id,{axis:b.axis,direction:Math.sign(along-center),margin:b.width/2+1});
    }
  }
  return (x,z,k)=>{
    const yaw=k*Math.PI/2,c=Math.round(Math.cos(yaw)),s=Math.round(Math.sin(yaw));
    let dx=9*(c-s),dz=-9*(s+c);
    const bridge=approaches.get(key(x,z));
    if(bridge?.axis==='x' && Math.sign(dx)===bridge.direction)dz=Math.sign(dz)*bridge.margin;
    if(bridge?.axis==='z' && Math.sign(dz)===bridge.direction)dx=Math.sign(dx)*bridge.margin;
    const px=x+dx,pz=z+dz,reach=Math.abs(dx*c-dz*s)-3.2;
    const arm=reach+.4;
    return {yaw,c,s,px,pz,arm,ax:px-(arm/2-.1)*c,az:pz+(arm/2-.1)*s,hx:px-reach*c,hz:pz+reach*s};
  };
}
export function junctions(scene,spacing,land,mount=signalMounts([],spacing)) {
  const blocks=[],heads=[];
  const hardware=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({
    color:0x252730,metalness:0.48,roughness:0.52
  }),19000);
  const lens=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16,0.16,0.09,10),new THREE.MeshBasicMaterial(), 5400);
  const signTexture=document.createElement('canvas');
  signTexture.width=signTexture.height=128;
  const ctx=signTexture.getContext('2d');
  ctx.fillStyle='#101722';ctx.fillRect(0,0,128,128);
  ctx.strokeStyle='#fff';ctx.lineWidth=8;ctx.strokeRect(5,5,118,118);
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(65,24,11,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#fff';ctx.lineWidth=9;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(64,43);ctx.lineTo(58,76);ctx.lineTo(40,105);
  ctx.moveTo(58,76);ctx.lineTo(86,102);ctx.moveTo(63,52);ctx.lineTo(84,72);
  ctx.moveTo(63,52);ctx.lineTo(42,69);ctx.stroke();
  const signMat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(signTexture),side:THREE.DoubleSide});
  const signs=new THREE.InstancedMesh(new THREE.PlaneGeometry(),signMat,1450);
  const indicators=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),1450);
  for(const mesh of [lens,indicators]) {
    mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*3),3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  for(const mesh of [hardware,lens,signs,indicators]) {
    mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);
  }
  const part=new THREE.Object3D();
  const priority=new Map(),priorityCooldown=new Map();
  let lastX,lastZ,lastPhase,override=null;
  const junctionKey=(x,z)=>x*10000+z;
  const opposite=axis=>axis==='x'?'z':'x';
  function lightAt(axis,x,z,time){
    const request=priority.get(junctionKey(x,z));
    if(request){
      if(request.stage==='green')return Number(axis===request.axis)*2;
      if(request.stage==='yellow')return Number(axis===request.yellowAxis);
      return 0;
    }
    if(affected(x,z,time))return Math.floor(time*2)%2?0:-1;
    return phase(axis,time);
  }
  function advancePriority(time){
    for(const [id,until] of priorityCooldown)if(time>=until)priorityCooldown.delete(id);
    for(const [id,request] of priority){
      const p=request.unit.mesh.position;
      const atJunction=position=>Math.abs(position.x-request.x)<15&&Math.abs(position.z-request.z)<15;
      const towed=request.unit.towing?.mesh.position;
      const nearCenter=atJunction(p)||(towed&&atJunction(towed));
      const stillApproaching=request.unit.siren&&request.unit.mesh.visible&&!request.unit.parkedForResponse&&time-request.seenAt<.4;
      if(!stillApproaching&&(!nearCenter||request.unit.parkedForResponse)&&!request.releaseAt)request.releaseAt=time+1.1;
      if(request.releaseAt&&time>=request.releaseAt){
        priority.delete(id);lastPhase=-1;continue;
      }
      // A stopped or decommissioned unit at the intersection cannot own it forever.
      const progress=Math.abs(p[request.axis]-request.along);
      if(request.lastProgress===undefined||Math.abs(progress-request.lastProgress)>.8){
        request.lastProgress=progress;request.lastProgressAt=time;
      }
      const stalled=request.stage==='green'&&progress>11&&time-request.lastProgressAt>8;
      if(time-request.started>26||stalled||(!request.unit.siren&&time-request.seenAt>2.5)){
        priority.delete(id);
        if(stalled||time-request.started>26)priorityCooldown.set(id,time+8);
        lastPhase=-1;continue;
      }
      const stage=request.releaseAt?'red':time>=request.greenAt?'green':
        time<request.yellowUntil?'yellow':'red';
      if(stage!==request.stage){request.stage=stage;lastPhase=-1;}
    }
  }
  function responderMayProceed(unit,goal,time){
    const priorityResponding=unit.siren&&SIGNAL_PRIORITY.has(unit.emergency);
    const p=unit.mesh.position;
    const pass=unit.recoveryPass;
    const axis=pass?.axis||unit.roadLeg?.axis||(Math.abs(goal.x-p.x)>=Math.abs(goal.z-p.z)?'x':'z'),cross=opposite(axis);
    const direction=unit.roadLeg?.sign||Math.sign(goal[axis]-p[axis]);
    if(!direction)return true;
    const index=(p[axis]-spacing/2)/spacing;
    const along=(direction>0?Math.floor(index+1e-5)+1:Math.ceil(index-1e-5)-1)*spacing+spacing/2;
    const across=Math.round((p[cross]-spacing/2)/spacing)*spacing+spacing/2;
    const distance=(along-p[axis])*direction;
    const x=axis==='x'?along:across,z=axis==='x'?across:along;
    if(distance>42||distance<10||Math.abs(p[cross]-across)>8||!valid(x,z)||(goal[axis]-along)*direction<-.1)return true;
    if(!priorityResponding)return distance>14||lightAt(axis,x,z,time)===2;
    const id=junctionKey(x,z);
    let request=priority.get(id);
    if(!request){
      if(priorityCooldown.has(id))return distance>14||lightAt(axis,x,z,time)===2;
      // If the unit is already past the stop line, let it clear the junction.
      if(distance<12)return true;
      const alreadyGreen=lightAt(axis,x,z,time)===2;
      const yellowAxis=alreadyGreen?null:['x','z'].find(dir=>lightAt(dir,x,z,time)>0);
      const yellowUntil=time+(yellowAxis?1.15:0);
      const walkProgress=pedestrianProgress(time);
      const walkClear=walkProgress>=0?(1-walkProgress)*(WALK_END-WALK_START):0;
      request={x,z,axis,along,unit,started:time,seenAt:time,yellowAxis,yellowUntil,lastProgressAt:time,
        greenAt:alreadyGreen?time:Math.max(yellowUntil,time+walkClear)+1.3,stage:alreadyGreen?'green':yellowAxis?'yellow':'red'};
      priority.set(id,request);lastPhase=-1;
    }
    if(request.axis===axis&&!request.releaseAt){
      // Same-axis responders may share a green, keeping the last truck protected.
      const ownerDistance=Math.abs(request.unit.mesh.position[axis]-along);
      if(request.unit===unit||distance<19&&distance>=ownerDistance){
        request.unit=unit;request.seenAt=time;
      }
    }
    return distance>14 || (request.axis===axis&&request.stage==='green');
  }
  function sabotage(position,time){
    override={x:(Math.floor(position.x/spacing)+.5)*spacing,z:(Math.floor(position.z/spacing)+.5)*spacing,until:time+38};
    lastPhase=-1;
  }
  function affected(x,z,time){return override&&time<override.until&&Math.hypot(x-override.x,z-override.z)<spacing*1.6;}
  function add(mesh,x,y,z,w,h,d,angle,tilt=0){
    part.position.set(x,y,z);part.scale.set(w,h,d);
    part.rotation.set(tilt,angle,0,'YXZ');part.updateMatrix();
    mesh.setMatrixAt(mesh.count++,part.matrix);
  }
  const valid=(x,z)=>land(x,z);
  // Stage each junction once per block crossing. Its four heads always
  // travel together when compacting the visible draw buffers.
  const batches=[hardware,lens,signs,indicators];
  const junctionCache=new Map();
  function cachedJunction(x,z){
    const id=junctionKey(x,z);
    let block=junctionCache.get(id);
    if(block)return block;
    // Each signal has a fixed transform. Generate it once even when the
    // observer crosses many blocks, then compact cached parts into the
    // current camera's instance buffers.
    for(const mesh of batches)mesh.count=0;
    for(let k=0;k<4;k++){
      const {yaw,c,s,px,pz,arm,ax,az,hx,hz}=mount(x,z,k);
      add(hardware,px,3.15,pz,0.19,6.3,0.19,yaw);
      add(hardware,ax,6.2,az,arm,0.15,0.15,yaw);
      add(hardware,hx,5.39,hz,0.59,1.6,0.43,yaw);
      for(let row=0;row<3;row++){
        const y=5.88-row*0.49;
        add(hardware,hx+s*0.33,y+0.2,hz+c*0.33,0.46,0.05,0.36,yaw);
        add(lens,hx+s*0.23,y,hz+c*0.23,1,1,1,yaw,Math.PI/2);
      }
      add(hardware,px,2.75,pz,0.57,0.79,0.27,yaw);
      add(signs,px+s*0.15,2.78,pz+c*0.15,0.47,0.47,1,yaw);
      add(indicators,px+s*0.16,2.42,pz+c*0.16,0.42,0.12,0.05,yaw);
    }
    block={x,z,parts:batches.map(mesh=>mesh.instanceMatrix.array.slice(0,mesh.count*16)),active:false};
    junctionCache.set(id,block);
    return block;
  }
  function refresh(pos,time,visible){
    let changed=false;
    const gx=Math.floor(pos.x/spacing),gz=Math.floor(pos.z/spacing);
    if(gx!==lastX || gz!==lastZ){
      lastX=gx;lastZ=gz;changed=true;blocks.length=0;
      for(let i=gx-9;i<=gx+9;i++)for(let j=gz-9;j<=gz+9;j++){
        const x=(i+.5)*spacing,z=(j+.5)*spacing;
        if(!valid(x,z))continue;
        const block=cachedJunction(x,z);block.active=false;blocks.push(block);
      }
    }
    for(const block of blocks){
      // Include the extended arms at bridge approaches and retain a small
      // margin on exit to avoid uploads during tiny camera movements.
      const active=!visible||visible(block.x,2.5,block.z,block.active?32:26);
      if(active!==block.active)changed=true;
      block.active=active;
    }
    if(changed){
      lastPhase=-1;heads.length=0;
      for(const mesh of batches)mesh.count=0;
      for(const block of blocks)if(block.active){
        heads.push(block);
        for(let n=0;n<batches.length;n++){
          const mesh=batches[n],data=block.parts[n];
          mesh.instanceMatrix.array.set(data,mesh.count*16);
          mesh.count+=data.length/16;
        }
      }
      for(const mesh of batches){
        mesh.visible=mesh.count>0;
        if(!mesh.visible)continue;
        mesh.instanceMatrix.updateRange.count=mesh.count*16;
        mesh.instanceMatrix.needsUpdate=true;
      }
    }
    const walk=pedestrianProgress(time)>=0;
    const key=(phase('x',time)*6+phase('z',time)*2+Number(walk))*3+(override&&time<override.until?1+Math.floor(time*2)%2:0);
    if(key===lastPhase)return;
    lastPhase=key;
    const color=new THREE.Color();
    heads.forEach(({x,z},i)=>{
      const restricted=priority.has(junctionKey(x,z))||affected(x,z,time);
      const east=lightAt('x',x,z,time),north=lightAt('z',x,z,time);
      for(let k=0;k<4;k++){
        const light=k%2?east:north,head=i*4+k;
        for(let row=0;row<3;row++)lens.setColorAt(head*3+row,color.setHex(light===row?[0xff1809,0xffab00,0x06ff62][row]:0x100f13));
        indicators.setColorAt(head,color.setHex(walk&&!restricted?0x32ff82:0xff4120));
      }
    });
    for(const mesh of [lens,indicators])if(mesh.count){
      mesh.instanceColor.updateRange.count=mesh.count*3;
      mesh.instanceColor.needsUpdate=true;
    }
  }
  function pedestrianProgress(time) {
    const t=time%PERIOD;
    return t>=WALK_START && t<WALK_END?(t-WALK_START)/(WALK_END-WALK_START):-1;
  }
  function approach(car) {
    const {axis,offset}=car.bridgeRoute;
    const pos=car.mesh.position[axis];
    const direction=Math.sign(axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y));
    const crossing=(Math.floor(pos/spacing)+0.5)*spacing;
    const distance=(crossing-pos)*direction;
    if(!valid(axis==='x'?crossing:offset,axis==='x'?offset:crossing))return null;
    // Ignore crossings beyond the route, except connected terminal junctions.
    if(crossing<car.bridgeRoute.minAlong-4.5 || crossing>car.bridgeRoute.maxAlong+4.5)return null;
    return {axis,offset,crossing,direction,distance};
  }
  function mustStop(car,time,traffic,dt,ignoreRed=false){
    const a=approach(car);
    if(!a || a.distance<14.5 || a.distance>16+car.speed*dt)return false;
    if(!ignoreRed&&lightAt(a.axis,a.axis==='x'?a.crossing:a.offset,a.axis==='x'?a.offset:a.crossing,time)!==2)return true;
    const turn=car.turnPlan;
    if(turn&&turn.axis===a.axis&&turn.along===a.crossing){
      const axis=turn.exitRoute.axis,cross=axis==='x'?'z':'x';
      return traffic.laneBlocked(axis,turn.end[axis]+turn.exitSign*7,turn.end[cross],car);
    }
    // Never enter a crossing if the outgoing lane cannot fit the whole car.
    const exit=a.crossing+a.direction*18;
    const across=car.mesh.position[a.axis==='x'?'z':'x'];
    return traffic.laneBlocked(a.axis,exit,across,car);
  }
  function crossedRed(from,to,time){
    for(const axis of ['x','z']){
      const cross=axis==='x'?'z':'x';
      const center=(Math.floor(from[axis]/spacing)+0.5)*spacing;
      const street=(Math.floor(from[cross]/spacing)+0.5)*spacing;
      if(Math.abs(from[cross]-street)>8)continue;
      const x=axis==='x'?center:street,z=axis==='x'?street:center;
      if(lightAt(axis,x,z,time)!==0)continue;
      const sign=Math.sign(to[axis]-from[axis]);
      if((center-from[axis])*sign>14.5 && (center-to[axis])*sign<=14.5 &&
        (axis==='x'?valid(center,street):valid(street,center)))return true;
    }
    return false;
  }
  return {refresh,advancePriority,mustStop,crossedRed,
    greenFor(a,time){return !a||lightAt(a.axis,a.axis==='x'?a.crossing:a.offset,a.axis==='x'?a.offset:a.crossing,time)===2;},
    canDisobey(car,time){
      const a=approach(car);
      if(!a||a.distance<14.5||a.distance>20)return false;
      const x=a.axis==='x'?a.crossing:a.offset,z=a.axis==='x'?a.offset:a.crossing;
      return !priority.has(junctionKey(x,z))&&lightAt(a.axis,x,z,time)===0;
    },sabotage,pedestrianProgress,valid,approach,responderMayProceed,
    priorityActive:(x,z)=>priority.has(junctionKey(x,z)),period:PERIOD,walkStart:WALK_START,walkEnd:WALK_END};
}

// Spatial reservations retain the exact oriented footprint of every car.
export function trafficGrid(staticBlocked=()=>false){
  const grid=frameGrid(),buckets=grid.cells;
  // Avoid 25 Map probes for every lane check. Index nearby buckets
  // directly, retaining the original grid for removal and outlying roads.
  const size=8,side=512,half=side/2;
  const local=new Array(side*side),touched=[];
  function clear(){
    for(const index of touched)local[index]=undefined;
    touched.length=0;grid.clear();
  }
  const key=(x,z)=>Math.floor(x/size)*10000+Math.floor(z/size);
  function reserve(car){
    const {x,z}=car.mesh.position;
    const cell=key(x,z);
    grid.add(cell,car);car.cell=cell;
    const i=Math.floor(x/size)+half,j=Math.floor(z/size)+half;
    if(i>=0&&j>=0&&i<side&&j<side){
      const index=i*side+j;
      if(!local[index]){local[index]=buckets.get(cell);touched.push(index);}
    }
  }
  function remove(car){
    const list=buckets.get(car.cell);
    if(!list)return;
    const index=list.indexOf(car);
    if(index<0)return;
    for(let i=index+1;i<list.length;i++)list[i-1]=list[i];
    list.pop();
  }
  function some(x,z,predicate,range=2){
    const a=Math.floor(x/size)+half,b=Math.floor(z/size)+half;
    const inside=a>=range&&b>=range&&a<side-range&&b<side-range;
    const stride=inside?side:10000,center=inside?a*side+b:key(x,z);
    for(let i=-range;i<=range;i++)for(let j=-range;j<=range;j++){
      const index=center+i*stride+j,list=inside?local[index]:buckets.get(index);
      if(list)for(let k=0;k<list.length;k++)if(predicate(list[k]))return true;
    }
    return false;
  }
  function occupied(x,z,y,radius,ignore){
    return some(x,z,other=>other!==ignore && Math.abs(other.mesh.position.y-y)<1.7 &&
      Math.hypot(other.mesh.position.x-x,other.mesh.position.z-z)<radius);
  }
  function laneBlocked(axis,along,across,car,y=car.mesh.position.y){
    const x=axis==='x'?along:across,z=axis==='x'?across:along;
    return some(x,z,other=>{
      if(other===car || Math.abs(other.mesh.position.y-y)>1.7)return false;
      const q=other.mesh.position,angle=other.mesh.rotation.y;
      const aligned=Math.abs(axis==='x'?Math.cos(angle):Math.sin(angle));
      const perpendicular=Math.abs(axis==='x'?Math.sin(angle):Math.cos(angle));
      const otherLong=other.halfW*aligned+other.halfD*perpendicular;
      const otherWide=other.halfD*aligned+other.halfW*perpendicular;
      const cross=axis==='x'?'z':'x';
      return Math.abs(q[axis]-along)<car.halfW+otherLong+0.7 &&
        Math.abs(q[cross]-across)<car.halfD+otherWide+0.25;
    });
  }
  // Find the nearest vehicle whose oriented footprint overlaps this lane.
  function leadingVehicle(car){
    const p=car.mesh.position,yaw=car.mesh.rotation.y,fx=Math.cos(yaw),fz=-Math.sin(yaw);
    let leader=null;
    some(p.x+fx*8,p.z+fz*8,other=>{
      if(other===car||other.aircraftProxy||other.isAircraftWreck||
        Math.abs(other.mesh.position.y-p.y)>1.7)return false;
      const q=other.mesh.position,dx=q.x-p.x,dz=q.z-p.z;
      const forward=dx*fx+dz*fz,side=Math.abs(dx*fz-dz*fx);
      if(forward<=0||forward>25)return false;
      const angle=other.mesh.rotation.y-yaw,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
      const longitudinal=other.halfW*c+other.halfD*s,lateral=other.halfD*c+other.halfW*s;
      if(side>=car.halfD+lateral+.25)return false;
      const gap=forward-car.halfW-longitudinal;
      if(!leader||gap<leader.gap)leader={car:other,forward,longitudinal,lateral,gap};
      return false;
    });
    return leader;
  }
  // Test the entire marked crossing, including a bus whose centre is
  // outside the stripes but whose nose or tail still covers them.
  function crossingOccupied(x,z,axis){
    return some(x,z,car=>{
      const p=car.mesh.position;
      if(Math.abs(p.y)>1.7||car.aircraftProxy)return false;
      const c=Math.abs(Math.cos(car.mesh.rotation.y)),s=Math.abs(Math.sin(car.mesh.rotation.y));
      return Math.abs(x-p.x)<(axis==='x'?8.25:1.1)+c*car.halfW+s*car.halfD &&
        Math.abs(z-p.z)<(axis==='z'?8.25:1.1)+s*car.halfW+c*car.halfD;
    });
  }
  function containsPedestrian(x,y,z,margin=.4,ignore=null){
    return some(x,z,car=>{
      if(car===ignore||car.aircraftProxy)return false;
      const p=car.mesh.position,dx=x-p.x,dz=z-p.z;
      if(y>=p.y+car.height||y+1.55<=p.y)return false;
      const yaw=car.mesh.rotation.y,fx=Math.cos(yaw),fz=-Math.sin(yaw);
      return Math.abs(dx*fx+dz*fz)<car.halfW+margin&&Math.abs(dx*fz-dz*fx)<car.halfD+margin;
    },1);
  }
  function blocked(car){return blockedAt(car,car.mesh.position,car.mesh.rotation.y);}
  function blockedAt(car,p,a,margin=.35,ignore=null,from=null,oldYaw=a){
    if(staticBlocked(car,p,a))return true;
    return some(p.x,p.z,other=>{
      if(other===car||other===ignore)return false;
      const q=other.mesh.position,b=other.mesh.rotation.y;
      if(!overlapsAt(car,p,a,other,q,b,margin))return false;
      // Cars can release an existing safety-margin overlap by moving away.
      // Physical overlap at the proposed pose is still prohibited.
      if(from&&overlapsAt(car,from,oldYaw,other,q,b,margin)&&
         !overlapsAt(car,p,a,other,q,b,0)&&
         Math.hypot(p.x-q.x,p.z-q.z)>Math.hypot(from.x-q.x,from.z-q.z)+.0001)return false;
      return true;
    });
  }
  function accidentAhead(car,axis,offset){
    const p=car.mesh.position,across=axis==='x'?'z':'x';
    const direction=axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y);
    const normalLane=p[across]-(car.bypassOffset||0);
    return some(p.x,p.z,other=>{
      if(other===car || !(other.accidentHold>0||other.recoveryPending||other.parkedForResponse))return false;
      const q=other.mesh.position;
      return Math.abs(q.y-p.y)<2 && Math.abs(q[across]-offset)<8 && Math.abs(q[across]-normalLane)<car.halfD+other.halfD+1.1 &&
        (q[axis]-p[axis])*direction>-6 && Math.abs(q[axis]-p[axis])<25;
    });
  }
  return {reserve,remove,crossingOccupied,blocked,blockedAt,overlapsAt,occupied,laneBlocked,leadingVehicle,containsPedestrian,accidentAhead,clear};
}

export function overlapsAt(car,p,a,other,q,b,margin=.35){
  const dx=p.x-q.x,dz=p.z-q.z;
  if(Math.abs(p.y-q.y)>1.7 || dx*dx+dz*dz>144)return false;
  const c=Math.abs(Math.cos(a-b)),s=Math.abs(Math.sin(a-b));
  const separated=(angle,long,short)=>Math.abs(dx*Math.cos(angle)-dz*Math.sin(angle))>=long ||
    Math.abs(dx*Math.sin(angle)+dz*Math.cos(angle))>=short;
  return !separated(a,car.halfW+other.halfW*c+other.halfD*s+margin,car.halfD+other.halfW*s+other.halfD*c+margin) &&
    !separated(b,other.halfW+car.halfW*c+car.halfD*s+margin,other.halfD+car.halfW*s+car.halfD*c+margin);
}
