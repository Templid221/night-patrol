import {roadServiceModel,spin} from './fleetModels.js?v=41';
import {clearDamage,recordDamage} from './vehicleDamage.js';

export function createVehicleRescue(world,{drive,nearest,reserveUnit,engine,canTow,towRoad}){
  const {scene,fleet}=world;
  const tender=reserveUnit(engine);tender.serviceOnly=true;tender.district=true;tender.home=engine.home.clone();
  tender.mesh.visible=false;fleet.push(tender);
  const mesh=new THREE.Group(),lights=[];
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
    mesh.add(model);tow.modelRoot=model;tow.ready=true;mesh.visible=true;
    const bounds=new THREE.Box3().setFromObject(model);
    tow.halfW=Math.max(3.1,(bounds.max.x-bounds.min.x)/2);tow.height=Math.max(bounds.max.y,2.3);
    lights.forEach(l=>l.position.y=tow.height+.12);
  }).catch(console.warn);
  fleet.push(tow);
  tow.home.copy(world.gear.depots[0]);tow.home.y=0;tow.home.z+=4;tow.home.x+=9;
  mesh.position.copy(tow.home);mesh.rotation.y=Math.PI;
  // A hose operator and dynamic water jet, reused for every vehicle fire.
  const firefighter=new THREE.Group();scene.add(firefighter);firefighter.visible=false;
  const suit=new THREE.MeshStandardMaterial({color:0x383a32}),reflective=new THREE.MeshBasicMaterial({color:0xdde68c});
  const helmet=new THREE.MeshStandardMaterial({color:0xe4ac3f}),skin=new THREE.MeshStandardMaterial({color:0xad7959});
  part(firefighter,suit,0,1.15,0,.48,.68,.39);
  part(firefighter,reflective,0,1.05,0,.5,.09,.41);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.2,10,8),skin);head.position.y=1.68;firefighter.add(head);
  part(firefighter,helmet,0,1.89,0,.42,.13,.42);
  for(const side of [-1,1]){
    part(firefighter,suit,side*.13,.42,0,.2,.82,.23);
    part(firefighter,reflective,side*.13,.25,0,.21,.1,.24);
    part(firefighter,suit,side*.29,1.26,.2,.15,.18,.55);
  }
  part(firefighter,steel,.2,1.28,.48,.12,.12,.35);
  const sprayGeometry=new THREE.BufferGeometry(),sprayPositions=new Float32Array(48*6);
  sprayGeometry.setAttribute('position',new THREE.BufferAttribute(sprayPositions,3).setUsage(THREE.DynamicDrawUsage));
  const spray=new THREE.LineSegments(sprayGeometry,new THREE.LineBasicMaterial({color:0x9fdcff,transparent:true,opacity:.74}));
  spray.frustumCulled=false;spray.visible=false;scene.add(spray);
  const mistGeometry=new THREE.BufferGeometry(),mistPositions=new Float32Array(36*3);
  mistGeometry.setAttribute('position',new THREE.BufferAttribute(mistPositions,3).setUsage(THREE.DynamicDrawUsage));
  const mist=new THREE.Points(mistGeometry,new THREE.PointsMaterial({color:0xd0ecff,size:.22,transparent:true,opacity:.56,depthWrite:false}));
  mist.frustumCulled=false;mist.visible=false;scene.add(mist);
  const queue=[],playerRecoveries=new Map();let job=null,clock=0,nextBreakdown=0;
  const target=new THREE.Vector3(),hoseStart=new THREE.Vector3(),carried=new THREE.Vector3();
  function report(car,playerCrash=false){
    if(!car||car===tow||(car.damage||0)<(playerCrash?1:25))return false;
    if(playerCrash){
      car.playerRecovery=true;
      if(!car.recoveryPending||!playerRecoveries.has(car)){
        playerRecoveries.set(car,{car,point:nearestShop(car.mesh.position),ready:false});
      }
    }
    if(car.recoveryPending)return true;
    if(queue.length>=8&&!car.isAircraftWreck&&!playerCrash)return false;
    car.recoveryPending=true;
    if(playerCrash)queue.unshift(car);
    else queue.push(car);
    return true;
  }
  function activate(unit,p,manual=false){
    const sites=unit===tender?[[116,-116],[1450,145],[-1450,-145],[145,1450],[-145,-1450]]:
      world.gear.depots.map(d=>[d.x,d.z+10]);
    sites.sort((a,b)=>(a[0]-p.x)**2+(a[1]-p.z)**2-(b[0]-p.x)**2-(b[1]-p.z)**2);
    const node=nearest({x:sites[0][0],z:sites[0][1]});
    if(!manual){unit.home.set(node.x,0,node.z);unit.mesh.position.copy(unit.home);unit.goal=node;}
    unit.curb=unit.avoid=unit.recoveryPass=null;
    unit.mesh.visible=true;unit.siren=true;unit.incidentResponse=true;unit.parkedForResponse=false;
  }
  function deactivate(unit){
    unit.siren=false;unit.mesh.visible=unit===tow&&tow.ready;unit.serviceBusy=false;unit.incidentResponse=false;unit.parkedForResponse=false;unit.goal=unit.curb=unit.recoveryPass=null;
  }
  function finish(repaired=false){
    if(job){
      const car=job.car;
      car.recoveryPending=false;car.playerRecovery=false;car.towWaiting=false;car.towedBy=null;car.accidentHold=0;
      if(car.isAircraftWreck){car.clearWreck?.();}
      else if(repaired){
        clearDamage(car);car.roadPitch=0;car.mesh.rotation.x=car.mesh.rotation.z=0;
        const pickup=playerRecoveries.get(car);
        if(pickup){
          pickup.point=car.mesh.position;
          pickup.ready=true;
          world.onVehicleRepaired?.(car);
        }
      }else playerRecoveries.delete(car);
    }
    if(job)nextBreakdown=clock+10;
    tow.towing=null;job=null;deactivate(tender);deactivate(tow);
    firefighter.visible=spray.visible=mist.visible=false;
  }
  function start(driven){
    if(job)return;
    if(!queue.length&&driven===tow&&clock>=nextBreakdown){
      let best=null,bestDistance=Infinity;
      for(const car of world.cars){
        if(car===tow||car.emergency||car.owner||car.towedBy||car.recoveryPending||car.onFire)continue;
        const d=car.mesh.position.distanceToSquared(mesh.position);
        if(d<55**2||d>360**2||d>=bestDistance)continue;
        best=car;bestDistance=d;
      }
      if(best){
        world.preserveCar(best);
        if(!best.damage){best.damage=32;recordDamage(best,1,32,1);}
        report(best);
      }
      nextBreakdown=clock+8;
    }
    if(!queue.length)return;
    for(let i=queue.length-1;i>=0;i--)if(!queue[i].damage){queue[i].recoveryPending=false;queue[i].playerRecovery=false;playerRecoveries.delete(queue[i]);queue.splice(i,1);}
    if(!queue.length)return;
    const index=queue.findIndex(car=>car.onFire || car.needsFireResponse || ((car!==driven||car.playerRecovery) && canTow(car) && tow.ready));
    if(index<0)return;
    const car=queue.splice(index,1)[0];
    if(!car.damage){car.recoveryPending=false;return;}
    if(car!==driven&&!car.isAircraftWreck)world.preserveCar(car);
    job={car,phase:car.onFire||car.needsFireResponse?'fire':'tow',age:0,work:0,origin:car.mesh.position.clone()};
    activate(job.phase==='fire'?tender:tow,car.mesh.position,driven===tow&&job.phase==='tow');
  }
  function extinguish(dt,p){
    const q=tender.mesh.position;
    firefighter.visible=spray.visible=mist.visible=true;
    const angle=Math.atan2(p.x-q.x,p.z-q.z);
    firefighter.position.set(q.x+Math.sin(angle)*2.6,q.y,q.z+Math.cos(angle)*2.6);
    firefighter.rotation.y=angle;
    hoseStart.copy(firefighter.position);hoseStart.y+=1.25;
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
  function nearestShop(p){
    const list=world.gear.depots;
    const radius=Math.max(Math.abs(p.x),Math.abs(p.z)),outer=radius>world.islandHalf;
    return list.reduce((best,d)=>{
      const score=v=>v.distanceToSquared(p)+((Math.max(Math.abs(v.x),Math.abs(v.z))>world.islandHalf)!==outer?4000000:0);
      return score(d)<score(best)?d:best;
    },list[0]);
  }
  function towPosition(car){
    const p=mesh.position,yaw=mesh.rotation.y,d=tow.halfW+car.halfW+.15;
    return carried.set(p.x-Math.cos(yaw)*d,p.y+.12,p.z+Math.sin(yaw)*d);
  }
  function beginHook(){
    const car=job.car,p=car.mesh.position;
    const yaw=towRoad.hitchYaw(tow,car);
    if(yaw===null)return false;
    mesh.rotation.y=yaw;
    tow.siren=false;tow.recoveryPass=null;tow.serviceBusy=true;
    job.phase='hook';job.work=0;job.origin.copy(p);car.towedBy=tow;tow.towing=car;return true;
  }
  function deliver(){
    const car=job.car,p=car.mesh.position,drop=new THREE.Vector3();
    for(const offset of [0,-6,6,-12,12,-18,18]){
      drop.copy(job.shop);drop.x+=offset;drop.z+=4;drop.y=0;
      if(!world.cars.some(other=>other!==car&&other!==tow&&
        other.mesh.position.distanceToSquared(drop)<(car.halfW+other.halfW+.4)**2))break;
    }
    if(!car.isAircraftWreck){p.copy(drop);car.mesh.rotation.set(0,Math.PI,0);}
    if(tow.claimed)world.onServiceComplete?.('Vehicle delivered and repaired · '+car.model);
    finish(true);
  }
  function serviceTask(driven){
    if(driven!==tow)return null;
    if(!job)return {text:'Awaiting recovery dispatch'};
    const phase=job.phase;
    const point=phase==='deliver'?job.destination:job.car.mesh.position;
    const label=phase==='deliver'?'GOTHAM AUTO':phase==='hook'?'ATTACHING VEHICLE':phase==='fire'?'WAIT FOR FIRE CREW':'DAMAGED VEHICLE';
    const near=mesh.position.distanceTo(point)<(phase==='tow'?13:14);
    const text=phase==='hook'?'ATTACHING VEHICLE · '+Math.ceil(Math.max(0,3-job.work))+'s':
      phase==='tow'&&near?(towRoad.hitchYaw(tow,job.car)===null?'ALIGN ON ROAD':'STOP · X ATTACH CAR'):phase==='deliver'&&near?'STOP · X DELIVER CAR':label;
    return {point,label,text};
  }
  function serviceInteract(driven,speed){
    if(driven!==tow||!job||Math.abs(speed)>1)return false;
    if(job.phase==='tow'&&mesh.position.distanceTo(job.car.mesh.position)<13&&canTow(job.car)&&!job.car.onFire)return beginHook();
    if(job.phase==='deliver'&&mesh.position.distanceTo(job.destination)<14){deliver();return true;}
    return false;
  }
  function update(dt,driven){
    clock+=dt;
    if(playerRecoveries.get(driven)?.ready)playerRecoveries.delete(driven);
    start(driven);if(!job)return;
    const manual=driven===tow;
    job.age+=dt;const car=job.car,p=car.mesh.position;
    if(!car.damage){finish();return;}
    if(job.phase==='fire'){
      if(!car.onFire&&!car.needsFireResponse){deactivate(tender);firefighter.visible=spray.visible=mist.visible=false;queue.push(car);job=null;return;}
      if(tender.mesh.position.distanceTo(p)>15){tender.parkedForResponse=false;drive(tender,p,dt,23);}
      else{
        tender.parkedForResponse=true;job.work+=dt;if(car.onFire)extinguish(dt,target.copy(p).add(new THREE.Vector3(0,car.height*.5,0)));
        const nearbyFires=[car,...queue.filter(c=>c.onFire && c.mesh.position.distanceToSquared(p)<18**2)];
        for(const burning of nearbyFires)burning.fireIntensity=Math.max(.08,1-job.work/8);
        if(job.work>=8){
          for(const burning of nearbyFires){burning.onFire=false;burning.fireIntensity=0;burning.needsFireResponse=false;}
          deactivate(tender);firefighter.visible=spray.visible=mist.visible=false;
          queue.push(car);job=null;
        }
      }
    }else if(job.phase==='wait'){
      if((car!==driven||car.playerRecovery) && canTow(car) && tow.ready){
        if(!car.isAircraftWreck)world.preserveCar(car);activate(tow,p,manual);job.phase='tow';job.age=0;
      }else if(job.age>5){queue.push(car);job=null;}
    }else if(job.phase==='tow'){
      if((car===driven&&!car.playerRecovery) || !canTow(car)){deactivate(tow);job.phase='wait';job.age=0;return;}
      car.towWaiting=false;
      const before=mesh.position.clone();
      const inRange=mesh.position.distanceTo(p)<13;
      const canHook=inRange&&towRoad.hitchYaw(tow,car)!==null;
      if(!canHook){
        if(!manual){
          tow.siren=true;
          if(!job.approach||job.origin.distanceToSquared(p)>4){
            job.origin.copy(p);job.approach=towRoad.pickupPoint(tow,car);
          }
          if(job.approach)drive(tow,job.approach,dt,19);
        }
      }
      else if(car===driven){car.towWaiting=true;tow.siren=false;}
      else if(car.isAircraftWreck && !car.wreckAccessible){
        job.work+=dt;
        if(job.work>=7)finish(true);
      }else if(!manual)beginHook();
      if(tow.modelRoot)spin(tow.modelRoot,before.distanceTo(mesh.position));
    }else if(job.phase==='hook'){
      job.work+=dt;const alpha=Math.min(1,job.work/3);
      p.copy(job.origin).lerp(towPosition(car),alpha);
      car.mesh.rotation.y=mesh.rotation.y;car.mesh.rotation.z=.08*alpha;
      if(alpha===1){
        job.shop=nearestShop(job.origin);job.destination=job.shop.clone();job.destination.z+=10;
        const pickup=playerRecoveries.get(car);
        if(pickup)pickup.point=job.shop;
        job.phase='deliver';job.age=0;tow.serviceBusy=false;tow.siren=true;tow.goal=tow.curb=null;
      }
    }else if(job.phase==='deliver'){
      const before=mesh.position.clone();
      if(!manual){
        tow.siren=true;
        if(mesh.position.distanceTo(job.destination)>14)drive(tow,job.destination,dt,17);
        else{deliver();return;}
      }
      const next=towPosition(car);
      const height=towRoad.surface(next.x,next.z);
      if(height!==null)next.y=height+.12;
      car.travel=(car.travel||0)+p.distanceTo(next);
      p.copy(next);car.mesh.rotation.y=mesh.rotation.y;
      car.mesh.rotation.z=.08;
      if(tow.modelRoot)spin(tow.modelRoot,before.distanceTo(mesh.position));
    }
    if(job&&job.age>240&&!manual){finish();}
  }
  return {report,update,serviceTask,serviceInteract,reset(){nextBreakdown=0;for(const car of queue){car.recoveryPending=false;car.playerRecovery=false;car.towWaiting=false;car.onFire=false;car.fireIntensity=0;if(car.isAircraftWreck)car.clearWreck?.();}if(job){job.car.onFire=false;job.car.fireIntensity=0;}queue.length=0;playerRecoveries.clear();finish();},
    playerRecoveries,get job(){return job;},units:[tender,tow]};
}
