import {makeLeg,registerActor} from './npcMotion.js?v=112';
import {roadServiceModel,spin} from './fleetModels.js?v=107';
import {clearDamage,recordDamage} from './vehicleDamage.js?v=107';

export function createVehicleRescue(world,{drive,nearest,reserveUnit,engine,canTow,towRoad,parkResponder,hitchClear,returnToStation,leaveStation}){
  const {scene,fleet}=world;
  const tender=reserveUnit(engine);tender.serviceOnly=true;tender.district=true;tender.home=engine.home.clone();
  tender.mesh.visible=false;fleet.push(tender);
  const mesh=new THREE.Group(),lights=[];
  const towUnits=[],tenders=[tender];
  const fireJobs=new Map(),fireCrews=new Map();
  scene.add(mesh);mesh.visible=false;
  const box=new THREE.BoxGeometry();
  const steel=new THREE.MeshStandardMaterial({color:0x343d46,metalness:.6,roughness:.45});
  const yellow=new THREE.MeshStandardMaterial({color:0xd69b25,metalness:.35,roughness:.5});
  function part(root,material,x,y,z,w,h,d){
    const m=new THREE.Mesh(box,material);m.position.set(x,y,z);m.scale.set(w,h,d);root.add(m);return m;
  }
  const tow={mesh,lights,emergency:'tow',model:'Gotham Recovery',halfW:3.2,halfD:1.2,height:2.7,
    serviceOnly:true,playerService:true,district:true,home:new THREE.Vector3(),siren:false,ready:false,claimed:false};
  for(const side of [-1,1])lights.push(part(mesh,new THREE.MeshBasicMaterial({color:0x3d2a11}),.4,2.8,side*.67,.4,.18,.4));
  const lift=new THREE.Group();mesh.add(lift);
  part(lift,yellow,-2.1,1.1,0,1.8,.22,.26).rotation.z=.35;
  part(lift,steel,-3.25,.32,0,1.3,.19,1.5);
  for(const side of [-1,1])part(lift,steel,-3.85,.35,side*.65,.5,.16,.23);
  roadServiceModel().then(model=>{
    // Measure the normalized asset before attaching it to the rotated,
    // translated dispatch vehicle. Mount lamps directly on the cab roof.
    const bounds=new THREE.Box3().setFromObject(model);
    // Use the cab roof rather than the highest point of the rear lift.
    const cabX=bounds.max.x-(bounds.max.x-bounds.min.x)*.36;
    const roof=[-1,1].map(side=>{
      const ray=new THREE.Raycaster(new THREE.Vector3(cabX,bounds.max.y+1,side*.48),new THREE.Vector3(0,-1,0));
      return ray.intersectObject(model,true)[0]?.point.y??bounds.max.y;
    });
    mesh.add(model);tow.modelRoot=model;tow.ready=true;mesh.visible=true;
    tow.halfW=Math.max(3.1,(bounds.max.x-bounds.min.x)/2);tow.height=Math.max(bounds.max.y,2.3);
    lights.forEach((l,i)=>l.position.set(cabX,roof[i]+.075,(i===0?-1:1)*.48));
    for(let i=0;i<2;i++){
      const copy=mesh.clone(true);
      copy.visible=false;
      const lamps=lights.map(lamp=>{
        const light=copy.children[mesh.children.indexOf(lamp)];
        light.material=lamp.material.clone();return light;
      });
      const unit={...tow,mesh:copy,lights:lamps,modelRoot:copy.children[mesh.children.indexOf(model)],
        home:tow.home.clone(),claimed:false,standby:true};
      scene.add(copy);fleet.push(unit);towUnits.push(unit);
    }
  }).catch(console.warn);
  fleet.push(tow);towUnits.push(tow);
  tow.home.copy(world.gear.depots[0]);tow.home.y=0;tow.home.z+=4;tow.home.x+=9;
  mesh.position.copy(tow.home);mesh.rotation.y=Math.PI;
  // Each dispatched truck has its own reusable hose team.
  function createFireCrew(){
    const firefighter=new THREE.Group();scene.add(firefighter);firefighter.visible=false;
    const suit=new THREE.MeshStandardMaterial({color:0x383a32}),reflective=new THREE.MeshBasicMaterial({color:0xdde68c});
    const helmet=new THREE.MeshStandardMaterial({color:0xe4ac3f}),skin=new THREE.MeshStandardMaterial({color:0xad7959});
    part(firefighter,suit,0,1.15,0,.48,.68,.39);
    part(firefighter,reflective,0,1.05,0,.5,.09,.41);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.2,10,8),skin);head.position.y=1.68;firefighter.add(head);
    part(firefighter,helmet,0,1.89,0,.42,.13,.42);
    const operator={root:firefighter,arms:[],legs:[]};
    for(const side of [-1,1]){
      const leg=makeLeg(part,firefighter,side,suit,steel,.16);
      part(leg.getObjectByName('knee'),reflective,0,-.23,0,.19,.09,.21);
      operator.legs.push(leg);
      const arm=new THREE.Group();arm.position.set(side*.28,1.4,0);firefighter.add(arm);
      part(arm,suit,0,-.26,0,.16,.56,.18);
      part(arm,reflective,0,-.36,0,.17,.07,.19);
      operator.arms.push(arm);
    }
    const nozzle=part(operator.arms[1],steel,0,-.55,.01,.12,.35,.12);
    registerActor(scene,operator,'fire');
    const sprayGeometry=new THREE.BufferGeometry(),sprayPositions=new Float32Array(48*6);
    sprayGeometry.setAttribute('position',new THREE.BufferAttribute(sprayPositions,3).setUsage(THREE.DynamicDrawUsage));
    const spray=new THREE.LineSegments(sprayGeometry,new THREE.LineBasicMaterial({color:0x9fdcff,transparent:true,opacity:.74}));
    spray.frustumCulled=false;spray.visible=false;scene.add(spray);
    const mistGeometry=new THREE.BufferGeometry(),mistPositions=new Float32Array(36*3);
    mistGeometry.setAttribute('position',new THREE.BufferAttribute(mistPositions,3).setUsage(THREE.DynamicDrawUsage));
    const mist=new THREE.Points(mistGeometry,new THREE.PointsMaterial({color:0xd0ecff,size:.22,transparent:true,opacity:.56,depthWrite:false}));
    mist.frustumCulled=false;mist.visible=false;scene.add(mist);
    return {firefighter,operator,nozzle,spray,sprayPositions,sprayGeometry,mist,mistPositions,mistGeometry};
  }
  function hideFireCrew(unit){
    const crew=fireCrews.get(unit);
    if(crew)crew.firefighter.visible=crew.spray.visible=crew.mist.visible=false;
  }
  function reserveTender(){
    const unit=reserveUnit(engine);unit.serviceOnly=true;unit.district=true;
    unit.damage=0;unit.disabled=0;unit.recoveryPending=false;unit.onFire=false;unit.towedBy=null;unit.home=engine.home.clone();
    unit.mesh.visible=false;fleet.push(unit);tenders.push(unit);return unit;
  }
  for(let i=0;i<2;i++)reserveTender();
  const queue=[],priority=new Set(),playerRecoveries=new Map(),jobs=new Map(),repairBays=new Map();
  let clock=0,nextBreakdown=0;
  const target=new THREE.Vector3(),hoseStart=new THREE.Vector3(),carried=new THREE.Vector3();
  function report(car,playerCrash=false,urgent=false){
    if(!car||(car.damage||0)<1)return false;
    if(playerCrash){
      car.playerRecovery=true;
      if(!car.recoveryPending||!playerRecoveries.has(car)){
        playerRecoveries.set(car,{car,point:nearestShop(car.mesh.position),ready:false});
      }
    }
    if(urgent)priority.add(car);
    if(!car.recoveryPending){
      car.recoveryPending=true;car.accidentHold=Math.max(car.accidentHold||0,180);
      queue.push(car);
    }
    return true;
  }
  function prioritize(car){return report(car,false,true);}
  function activate(unit,p,manual=false,blockedOrigin=null){
    if(!manual&&!unit.mesh.visible){
      const sites=unit.emergency==='fire'?[[116,-116],[1450,145],[-1450,-145],[145,1450],[-145,-1450]]:
        world.gear.depots.map(d=>[d.x,d.z+10]);
      sites.sort((a,b)=>(a[0]-p.x)**2+(a[1]-p.z)**2-(b[0]-p.x)**2-(b[1]-p.z)**2);
      const occupied=n=>fleet.some(v=>v!==unit&&v.mesh.visible&&Math.hypot(v.mesh.position.x-n.x,v.mesh.position.z-n.z)<9)||
        world.cars.some(v=>v!==unit&&Math.hypot(v.mesh.position.x-n.x,v.mesh.position.z-n.z)<8);
      const candidates=sites.flatMap(site=>{const origin=nearest({x:site[0],z:site[1]});return [origin,...origin.links];});
      if(blockedOrigin){
        const dx=blockedOrigin.x-p.x,dz=blockedOrigin.z-p.z;
        const penalty=node=>(node.x-p.x)*dx+(node.z-p.z)*dz>0?250000:0;
        const score=node=>(node.x-p.x)**2+(node.z-p.z)**2+penalty(node);
        candidates.sort((a,b)=>score(a)-score(b));
      }
      const node=candidates.find(n=>!occupied(n));
      if(!node)return false;
      unit.home.set(node.x,0,node.z);unit.mesh.position.copy(unit.home);unit.goal=node;
    }
    leaveStation(unit);unit.headlights=true;
    unit.goal=unit.roadLeg=unit.routeDestination=unit.curb=unit.avoid=unit.recoveryPass=unit.blockingRecovery=null;
    unit.recoveryBackoff=unit.recoveryYieldUntil=0;
    unit.trafficWait=unit.signalWait=0;
    unit.mesh.visible=true;unit.siren=true;unit.incidentResponse=true;unit.parkedForResponse=false;
    return true;
  }
  function deactivate(unit,reset=false){
    hideCrane(unit);unit.siren=false;unit.serviceBusy=false;unit.incidentResponse=false;unit.parkedForResponse=false;
    unit.goal=unit.roadLeg=unit.curb=unit.recoveryPass=null;unit.returnTarget=null;
    if(reset){leaveStation(unit);unit.resumeDriving=false;unit.mesh.visible=Boolean(unit.claimed||unit.emergency==='tow'&&!unit.standby);return;}
    if(unit.mesh.visible)returnToStation(unit);
  }
  function requeue(job,unit){
    const car=job.car;
    if(car.towedBy===unit)car.towedBy=null;
    unit.towing=null;
    if(!queue.includes(car))queue.push(car);
    jobs.delete(unit);deactivate(unit);
  }
  function finish(job,unit,repaired=false){
    const car=job.car;
    car.recoveryPending=false;car.playerRecovery=false;car.towWaiting=false;car.towedBy=null;car.accidentHold=0;car.recoveryBlockedOrigin=null;car.failedRecoveryApproaches=null;
    priority.delete(car);
    if(car.isAircraftWreck)car.clearWreck?.();
    else if(repaired){
      clearDamage(car);car.disabled=0;car.crashSite=false;car.roadPitch=0;car.mesh.rotation.x=car.mesh.rotation.z=0;
      const pickup=playerRecoveries.get(car);
      if(pickup){pickup.point=car.mesh.position;pickup.ready=true;world.onVehicleRepaired?.(car);}
      else if(!car.owner&&!car.claimed){
        // NPC customers drive away from the service bay once repaired.
        // Player recoveries stay parked with their pickup marker.
        car.resumeDriving=true;car.goal=car.roadLeg=car.routeDestination=car.returnTarget=null;
      }
    }else playerRecoveries.delete(car);
    nextBreakdown=clock+10;
    unit.towing=null;jobs.delete(unit);deactivate(unit);
  }
  function newJob(car,phase){
    return {car,phase,age:0,work:0,origin:car.mesh.position.clone(),retryAt:0};
  }
  // Reserve the winching area through departure, including the trailer.
  // Distant incidents still get independent crews.
  function pickupBusy(car){
    const p=car.mesh.position;
    for(const [unit,job] of jobs){
      if(job.phase==='deliver' ? unit.mesh.position.distanceToSquared(p)<32**2 :
        job.car.mesh.position.distanceToSquared(p)<24**2)return true;
    }
    return false;
  }
  function start(driven){
    for(let i=queue.length-1;i>=0;i--)if(!queue[i].damage){
      const car=queue[i];car.recoveryPending=false;car.playerRecovery=false;car.accidentHold=0;
      priority.delete(car);playerRecoveries.delete(car);queue.splice(i,1);
    }
    if(!queue.length&&!jobs.size&&driven?.emergency==='tow'&&!driven.recoveryPending&&clock>=nextBreakdown){
      let best=null,bestDistance=Infinity;
      for(const car of world.cars){
        if(car===driven||car.emergency||car.owner||car.towedBy||car.recoveryPending||car.onFire)continue;
        const d=car.mesh.position.distanceToSquared(driven.mesh.position);
        if(d<55**2||d>360**2||d>=bestDistance)continue;
        best=car;bestDistance=d;
      }
      if(best){world.preserveCar(best);if(!best.damage){best.damage=32;recordDamage(best,1,32,1);}report(best);}
      nextBreakdown=clock+8;
    }
    queue.sort((a,b)=>Number(priority.has(b))-Number(priority.has(a))||Number(Boolean(b.playerRecovery))-Number(Boolean(a.playerRecovery)));
    if(queue.some(car=>car.onFire||car.needsFireResponse)&&tenders.every(unit=>unit.recoveryPending||unit.claimed))reserveTender();
    for(const unit of tenders){
      if(fireJobs.has(unit)||unit.recoveryPending||unit.claimed||(unit.retryAfter||0)>clock)continue;
      const index=queue.findIndex(car=>car!==unit&&(car.onFire||car.needsFireResponse));
      if(index<0)break;
      if(!activate(unit,queue[index].mesh.position))continue;
      fireJobs.set(unit,newJob(queue.splice(index,1)[0],'fire'));
      if(!fireCrews.has(unit))fireCrews.set(unit,createFireCrew());
    }
    // Assign each queued wreck the closest available crew, preferring a
    // different approach after an unsuccessful route.
    for(let index=0;index<queue.length;index++){
      const car=queue[index];
      if(car.onFire||car.needsFireResponse||pickupBusy(car)||(car.recoveryRetryAt||0)>clock)continue;
      if(car===driven&&!car.playerRecovery)continue;
      const p=car.mesh.position,blocked=car.recoveryBlockedOrigin;
      const cost=unit=>{
        if(unit===driven)return -1;
        if(!unit.mesh.visible)return 180**2;
        const q=unit.mesh.position;
        const sameSide=blocked&&(q.x-p.x)*(blocked.x-p.x)+(q.z-p.z)*(blocked.z-p.z)>0;
        return q.distanceToSquared(p)+(sameSide?250000:0);
      };
      const available=towUnits.filter(unit=>unit!==car&&unit.ready&&!unit.recoveryPending&&!jobs.has(unit)&&
        (!unit.claimed||unit===driven)&&(unit===driven||((unit.retryAfter||0)<=clock&&canTow(car))));
      available.sort((a,b)=>cost(a)-cost(b));
      const unit=available.find(candidate=>activate(candidate,p,candidate===driven,blocked));
      if(!unit)continue;
      queue.splice(index--,1);
      if(car!==driven&&!car.isAircraftWreck)world.preserveCar(car);
      jobs.set(unit,newJob(car,'tow'));
    }
  }
  function extinguish(dt,p,tender,fireJob){
    const {firefighter,operator,nozzle,spray,sprayPositions,sprayGeometry,mist,mistPositions,mistGeometry}=fireCrews.get(tender);
    const q=tender.mesh.position;
    firefighter.visible=spray.visible=mist.visible=true;
    const progress=THREE.MathUtils.smoothstep(fireJob.work,0,1.15);
    // Walk parallel to the truck on the fire-facing side, clear of the cab.
    const yaw=tender.mesh.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw);
    const side=Math.sign((p.x-q.x)*s+(p.z-q.z)*c)||1;
    const offset=side*(tender.halfD+.53);
    const reach=THREE.MathUtils.lerp(tender.halfW*.65,
      THREE.MathUtils.clamp((p.x-q.x)*c-(p.z-q.z)*s,-tender.halfW*.8,tender.halfW*.8),progress);
    firefighter.position.set(q.x+c*reach+s*offset,q.y,q.z-s*reach+c*offset);
    firefighter.rotation.y=Math.atan2(p.x-firefighter.position.x,p.z-firefighter.position.z);
    operator.brace=progress*(.11+.014*Math.sin(clock*6));
    for(const arm of operator.arms)arm.rotation.x=-.35-progress*(1.10+.055*Math.sin(clock*4));
    spray.visible=mist.visible=progress>.78;
    if(!spray.visible)return;
    nozzle.localToWorld(hoseStart.set(0,-.5,0));
    for(let i=0;i<48;i++){
      const t=(i/48+clock*1.4)%1,k=i*6;
      for(let j=0;j<2;j++){
        const u=Math.min(1,t+j*.055),o=k+j*3;
        sprayPositions[o]=hoseStart.x+(p.x-hoseStart.x)*u+Math.sin(i*4+clock*8)*u*.3;
        sprayPositions[o+1]=hoseStart.y+(p.y-hoseStart.y)*u+Math.sin(Math.PI*u)*2.7;
        sprayPositions[o+2]=hoseStart.z+(p.z-hoseStart.z)*u+Math.cos(i*3+clock*6)*u*.3;
      }
    }
    for(let i=0;i<36;i++){
      const a=i*2.39+clock*2,r=(i%7)*.23,k=i*3;
      mistPositions[k]=p.x+Math.cos(a)*r;mistPositions[k+1]=p.y+(i%5)*.19;mistPositions[k+2]=p.z+Math.sin(a)*r;
    }
    sprayGeometry.attributes.position.needsUpdate=true;mistGeometry.attributes.position.needsUpdate=true;
  }
  function nearestShop(p,avoid=null){
    const list=world.gear.depots.filter(shop=>shop!==avoid);
    const radius=Math.max(Math.abs(p.x),Math.abs(p.z)),outer=radius>world.islandHalf;
    return list.reduce((best,d)=>{
      const score=v=>{
        const assigned=[...jobs.values()].filter(job=>job.shop===v).length;
        const parked=world.cars.filter(car=>!car.recoveryPending&&car.mesh.position.distanceToSquared(v)<22**2).length;
        return v.distanceToSquared(p)+assigned*180000+parked*22000+
          ((Math.max(Math.abs(v.x),Math.abs(v.z))>world.islandHalf)!==outer?4000000:0);
      };
      return score(d)<score(best)?d:best;
    },list[0]);
  }
  function towPosition(unit,car){
    const p=unit.mesh.position,yaw=unit.mesh.rotation.y,d=unit.halfW+car.halfW+.15;
    return carried.set(p.x-Math.cos(yaw)*d,p.y+.12,p.z+Math.sin(yaw)*d);
  }
  const cranes=new Map(),craneAxis=new THREE.Vector3(0,1,0);
  const craneBase=new THREE.Vector3(),craneTip=new THREE.Vector3(),cableEnd=new THREE.Vector3();
  function poseCrane(unit,car){
    let crane=cranes.get(unit);
    if(!crane){
      const arm=new THREE.Mesh(box,yellow),cable=new THREE.Mesh(box,steel);
      scene.add(arm,cable);crane={arm,cable};cranes.set(unit,crane);
    }
    const p=unit.mesh.position,q=car.mesh.position,yaw=unit.mesh.rotation.y;
    craneBase.set(p.x-Math.cos(yaw)*1.15,p.y+1.6,p.z+Math.sin(yaw)*1.15);
    cableEnd.set(q.x,q.y+car.height*.78,q.z);
    craneTip.copy(cableEnd);craneTip.y=Math.max(p.y+6.3,cableEnd.y+.6);
    function segment(mesh,from,to,width){
      mesh.visible=true;mesh.position.copy(from).add(to).multiplyScalar(.5);
      mesh.scale.set(width,from.distanceTo(to),width);
      mesh.quaternion.setFromUnitVectors(craneAxis,target.copy(to).sub(from).normalize());
    }
    segment(crane.arm,craneBase,craneTip,.22);
    segment(crane.cable,craneTip,cableEnd,.045);
  }
  function hideCrane(unit){
    const crane=cranes.get(unit);
    if(crane)crane.arm.visible=crane.cable.visible=false;
  }
  function beginHook(unit,job,extended=false){
    const car=job.car,p=car.mesh.position,yaw=towRoad.hitchYaw(unit,car,extended?30:4.5,hitchClear);
    if(yaw===null||!hitchClear(unit,car,yaw))return false;
    job.lifted=extended;
    unit.mesh.rotation.y=yaw;unit.siren=false;unit.roadLeg=unit.goal=unit.recoveryPass=null;unit.serviceBusy=true;unit.parkedForResponse=true;
    job.phase='hook';job.work=0;job.origin.copy(p);car.towedBy=unit;unit.towing=car;return true;
  }
  function dropOccupied(drop,car,unit){
    const tooClose=other=>other!==car&&other!==unit&&other.mesh.visible!==false&&
      other.mesh.position.distanceToSquared(drop)<(car.halfW+other.halfW+.4)**2;
    if(world.cars.some(tooClose))return true;
    for(const [other,point] of repairBays){
      if(other.mesh.position.distanceToSquared(point)>9){repairBays.delete(other);continue;}
      if(tooClose(other))return true;
    }
    for(const [worker,otherJob] of jobs){
      if(worker!==unit&&otherJob.phase==='unload'&&otherJob.drop.distanceToSquared(drop)<(car.halfW+otherJob.car.halfW+.4)**2)return true;
    }
    return false;
  }
  function freeDrop(unit,job){
    const car=job.car,drop=new THREE.Vector3();
    for(const offset of [0,-6,6,-12,12,-18,18]){
      if(Math.abs(offset)+car.halfW>20)continue;
      drop.copy(job.shop);drop.x+=offset;drop.z+=4;drop.y=0;
      if(unit.mesh.position.distanceTo(drop)>26)continue;
      if(!dropOccupied(drop,car,unit))return drop;
    }
    return null;
  }
  function deliver(unit,job){
    const car=job.car,drop=freeDrop(unit,job);
    if(!drop&&!car.isAircraftWreck)return false;
    if(!car.isAircraftWreck){
      // Unload with the recovery crane when the service entrance is busy.
      // The truck stays on the road and the car is lowered into a free bay.
      job.phase='unload';job.age=job.work=0;job.origin.copy(car.mesh.position);
      job.drop=drop;unit.serviceBusy=true;unit.parkedForResponse=true;unit.siren=false;
      unit.goal=unit.roadLeg=unit.recoveryPass=null;
      return true;
    }
    finish(job,unit,true);return true;
  }
  function serviceTask(driven){
    if(driven?.emergency!=='tow')return null;
    const job=jobs.get(driven);
    if(!job)return {text:'Awaiting recovery dispatch'};
    const phase=job.phase,point=phase==='deliver'||phase==='unload'?job.destination:job.car.mesh.position;
    const label=phase==='deliver'?'GOTHAM AUTO':phase==='hook'?'ATTACHING VEHICLE':'DAMAGED VEHICLE';
    const near=driven.mesh.position.distanceTo(point)<(phase==='tow'?13:14);
    const text=phase==='unload'?'UNLOADING AT REPAIR SHOP':phase==='hook'?'ATTACHING VEHICLE · '+Math.ceil(Math.max(0,3-job.work))+'s':
      phase==='tow'&&near?(!canTow(job.car)?'WAIT FOR SCENE CLEARANCE':towRoad.hitchYaw(driven,job.car)===null?'ALIGN ON ROAD':'STOP · X ATTACH CAR'):
      phase==='deliver'&&near?'STOP · X DELIVER CAR':label;
    return {point,label,text};
  }
  function serviceInteract(driven,speed){
    const job=jobs.get(driven);
    if(!job||Math.abs(speed)>1)return false;
    if(job.phase==='tow'&&driven.mesh.position.distanceTo(job.car.mesh.position)<13&&canTow(job.car)&&!job.car.onFire)return beginHook(driven,job);
    if(job.phase==='deliver'&&driven.mesh.position.distanceTo(job.destination)<14)return deliver(driven,job);
    return false;
  }
  function updateFire(dt){
    for(const [tender,fireJob] of fireJobs){
      const car=fireJob.car,p=car.mesh.position;
      if(tender.recoveryPending||tender.claimed){
        queue.unshift(car);fireJobs.delete(tender);hideFireCrew(tender);deactivate(tender);continue;
      }
      fireJob.age+=dt;
      if(car.onFire||car.needsFireResponse){
        const distance=tender.mesh.position.distanceTo(p);
        if(distance>(tender.parkedForResponse?32:28)){
          tender.parkedForResponse=false;drive(tender,p,dt,23);
          if(tender.trafficWait>12||tender.signalWait>30||fireJob.age>90){
            tender.retryAfter=clock+10;queue.unshift(car);fireJobs.delete(tender);hideFireCrew(tender);deactivate(tender);
          }
          continue;
        }
        parkResponder(tender,dt);fireJob.work+=dt;
        if(car.onFire)extinguish(dt,target.copy(p).add(new THREE.Vector3(0,car.height*.5,0)),tender,fireJob);
        car.fireIntensity=Math.max(.08,1-fireJob.work/8);
        if(fireJob.work<8)continue;
        car.onFire=false;car.fireIntensity=0;car.needsFireResponse=false;
      }
      deactivate(tender);hideFireCrew(tender);queue.push(car);fireJobs.delete(tender);
    }
  }
  function updateTow(dt,unit,job,driven){
    const manual=driven===unit,car=job.car,p=car.mesh.position,mesh=unit.mesh;
    if(unit.recoveryPending){requeue(job,unit);return;}
    const blocker=unit.blockingRecovery;
    if(!manual&&job.phase==='tow'&&blocker&&blocker!==job.car&&blocker.recoveryPending&&
      canTow(blocker)&&queue.includes(blocker)&&!blocker.onFire){
      unit.blockingRecovery=null;requeue(job,unit);return;
    }
    job.age+=dt;
    if(!car.damage){finish(job,unit);return;}
    if(job.phase==='tow'){
      if((car===driven&&!car.playerRecovery)||car.onFire){requeue(job,unit);return;}
      car.towWaiting=false;
      const before=mesh.position.clone(),distanceToWreck=mesh.position.distanceTo(p);
      const normalYaw=towRoad.hitchYaw(unit,car,4.5,hitchClear);
      // A crane can reach across a blocked lane or lift a wreck behind the
      // truck. Keep the truck in a valid road pose and check the hitch bay.
      const extended=!manual&&normalYaw===null&&distanceToWreck<22;
      const yaw=extended?towRoad.hitchYaw(unit,car,30,hitchClear):normalYaw;
      const inRange=distanceToWreck<(extended?22:13);
      const canHook=inRange&&(car.isAircraftWreck&&!car.wreckAccessible||yaw!==null);
      if(!canHook){
        if(!manual){
          unit.parkedForResponse=false;unit.siren=true;
          if(!job.approach||job.origin.distanceToSquared(p)>4){
            job.origin.copy(p);job.failedApproaches=(car.failedRecoveryApproaches||[]).slice(-2);job.approach=towRoad.pickupPoint(unit,car,job.failedApproaches)||towRoad.pickupPoint(unit,car);
          }
          const distance=job.approach?mesh.position.distanceTo(job.approach):Infinity;
          if(job.bestDistance===undefined||distance<job.bestDistance-2){
            job.bestDistance=distance;job.lastProgress=job.age;
          }
          if((unit.trafficWait>6||unit.signalWait>18||!job.approach||job.age-(job.lastProgress||0)>30)){
            job.failedApproaches??=[];
            if(job.approach)job.failedApproaches.push(job.approach);
            car.failedRecoveryApproaches=job.failedApproaches.slice(-6);
            const alternative=towRoad.pickupPoint(unit,car,job.failedApproaches);
            if(alternative&&job.failedApproaches.length<4){
              job.approach=alternative;job.bestDistance=undefined;job.lastProgress=job.age;unit.goal=unit.roadLeg=unit.routeDestination=unit.recoveryPass=null;
            }else{
              // Send the next available crew from another approach instead
              // of making this truck repeat the same blocked recovery path.
              unit.retryAfter=clock+12;car.recoveryRetryAt=clock+1;car.recoveryBlockedOrigin=unit.mesh.position.clone();
              requeue(job,unit);return;
            }
            unit.trafficWait=unit.signalWait=0;
          }
          if(job.approach){
            drive(unit,job.approach,dt,19);
            // A route may report arrival without a usable hitch pose.
            // Count that as a blocked approach, not a successful stop.
            if(mesh.position.distanceToSquared(before)<.0001)job.stalled=(job.stalled||0)+dt;
            else job.stalled=0;
            if(job.stalled>6){unit.trafficWait=7;job.stalled=0;}
          }
        }
      }else if(car===driven||!canTow(car)){
        car.towWaiting=car===driven;unit.siren=false;
        if(!manual)parkResponder(unit,dt);
      }
      else if(car.isAircraftWreck&&!car.wreckAccessible){job.work+=dt;if(job.work>=7)finish(job,unit,true);}
      else if(!manual)beginHook(unit,job,extended);
      if(unit.modelRoot)spin(unit.modelRoot,before.distanceTo(mesh.position));
    }else if(job.phase==='hook'){
      const duration=job.lifted?6:3;
      if(!job.lifted||job.work<duration*.75||hitchClear(unit,car,mesh.rotation.y))job.work+=dt;
      const alpha=Math.min(1,job.work/duration);
      if(job.lifted){
        // A recovery crane can lift an inaccessible wreck over the
        // obstruction, holding it clear before lowering onto the tow lift.
        const travel=THREE.MathUtils.smoothstep(alpha,.25,.75);
        p.copy(job.origin).lerp(towPosition(unit,car),travel);
        p.y+=4.5*Math.min(1,alpha*4,(1-alpha)*4);
      }else p.copy(job.origin).lerp(towPosition(unit,car),alpha);
      car.mesh.rotation.y=mesh.rotation.y;car.mesh.rotation.z=.08*alpha;
      if(job.lifted)poseCrane(unit,car);
      if(alpha===1){
        hideCrane(unit);
        job.shop=nearestShop(job.origin);job.destination=job.shop.clone();job.destination.z+=10;
        const pickup=playerRecoveries.get(car);if(pickup)pickup.point=job.shop;
        job.phase='deliver';job.age=0;unit.serviceBusy=false;unit.parkedForResponse=false;unit.siren=true;
        // Start the return route on this street, never across town at the depot.
        unit.goal=unit.roadLeg=unit.routeDestination=unit.curb=unit.avoid=unit.recoveryPass=null;unit.trafficWait=0;
      }
    }else if(job.phase==='unload'){
      job.work+=dt;
      const alpha=Math.min(1,job.work/4);
      if(alpha>.7){
        const occupied=dropOccupied(job.drop,car,unit);
        if(occupied){
          const alternative=freeDrop(unit,job);
          if(alternative)job.drop=alternative;
          job.work=2.8;return;
        }
      }
      p.copy(job.origin).lerp(job.drop,THREE.MathUtils.smoothstep(alpha,.2,.8));
      p.y+=4.5*Math.min(1,alpha*5,(1-alpha)*5);
      car.mesh.rotation.y=THREE.MathUtils.lerp(mesh.rotation.y,Math.PI,alpha);
      poseCrane(unit,car);
      if(alpha===1){
        hideCrane(unit);p.copy(job.drop);car.mesh.rotation.set(0,Math.PI,0);
        repairBays.set(car,job.drop.clone());
        if(unit.claimed)world.onServiceComplete?.('Vehicle delivered and repaired · '+car.model);
        finish(job,unit,true);
      }
    }else{
      const before=mesh.position.clone();
      if(!manual){
        unit.siren=true;
        const depotDistance=mesh.position.distanceTo(job.destination);
        if((depotDistance<14||depotDistance<27&&unit.trafficWait>3)&&deliver(unit,job))return;
        drive(unit,job.destination,dt,17);
        const distance=mesh.position.distanceTo(job.destination);
        if(job.bestDelivery===undefined||distance<job.bestDelivery-3){
          job.bestDelivery=distance;job.deliveryProgress=job.age;
        }
        if(depotDistance<35&&unit.trafficWait>8){
          const alternate=nearestShop(mesh.position,job.shop);
          if(alternate){
            job.shop=alternate;job.destination=alternate.clone();job.destination.z+=10;
            job.bestDelivery=undefined;job.deliveryProgress=job.age;
            const pickup=playerRecoveries.get(car);if(pickup)pickup.point=alternate;
            unit.goal=unit.roadLeg=unit.routeDestination=unit.recoveryPass=null;
            unit.trafficWait=0;
          }
        }
        if(unit.trafficWait>12||unit.signalWait>30||job.age-(job.deliveryProgress||0)>45){
          // The existing trailer is safely on the road. Hand the recovery
          // over to another available truck approaching from a different side.
          car.recoveryBlockedOrigin=mesh.position.clone();
          car.recoveryRetryAt=clock+1;unit.retryAfter=clock+12;
          requeue(job,unit);return;
        }
      }
      const pose=towRoad.trailerPose(unit,mesh.position.x,mesh.position.z,mesh.rotation.y,car);
      const height=towRoad.surface(pose.x,pose.z),next=carried.set(pose.x,(height??mesh.position.y)+.12,pose.z);
      car.travel=(car.travel||0)+p.distanceTo(next);p.copy(next);car.mesh.rotation.y=pose.yaw;car.mesh.rotation.z=.08;
      if(unit.modelRoot)spin(unit.modelRoot,before.distanceTo(mesh.position));
    }
    if(jobs.has(unit)&&!manual&&((job.phase==='tow'&&job.age>90)||(job.phase==='deliver'&&job.age>240))){
      car.recoveryBlockedOrigin=mesh.position.clone();unit.retryAfter=clock+12;car.recoveryRetryAt=clock+1;requeue(job,unit);
    }
  }
  function update(dt,driven){
    clock+=dt;
    if(playerRecoveries.get(driven)?.ready)playerRecoveries.delete(driven);
    updateFire(dt);
    for(const [unit,job] of jobs)updateTow(dt,unit,job,driven);
    start(driven);
  }
  function reset(){
    const all=new Set([...queue,...[...jobs.values()].map(job=>job.car),...[...fireJobs.values()].map(job=>job.car)]);
    for(const car of all){
      car.recoveryPending=false;car.playerRecovery=false;car.towWaiting=false;car.towedBy=null;
      car.onFire=false;car.fireIntensity=0;car.accidentHold=0;car.recoveryRetryAt=0;car.recoveryBlockedOrigin=null;
      if(car.isAircraftWreck)car.clearWreck?.();
    }
    for(const unit of towUnits){unit.towing=null;unit.retryAfter=0;deactivate(unit,true);}
    for(const unit of tenders)deactivate(unit,true);
    queue.length=0;jobs.clear();priority.clear();playerRecoveries.clear();repairBays.clear();fireJobs.clear();nextBreakdown=0;
    for(const unit of tenders)hideFireCrew(unit);
  }
  return {report,prioritize,update,serviceTask,serviceInteract,reset,playerRecoveries,
    get job(){return jobs.get(tow)||jobs.values().next().value||fireJobs.values().next().value;},
    get jobs(){return jobs;},get units(){return [tender,...towUnits,...tenders.filter(unit=>unit!==tender)];}};
}
