// Player-operated dispatch calls share the city collision and custody systems.
export function createResponderMissions(world,{actor,walk,flameTemplate,onArrest,onComplete,onFireContained,activeFire,findSuspect,claimSuspect}){
  const {scene,driving,blockSpacing:step,nearby}=world;
  const suspect=actor(false),officer=actor(true);
  const flames=flameTemplate.clone(true);scene.add(flames);flames.visible=false;
  const sprayGeometry=new THREE.BufferGeometry();
  const particles=new Float32Array(64*6);
  sprayGeometry.setAttribute('position',new THREE.BufferAttribute(particles,3).setUsage(THREE.DynamicDrawUsage));
  const spray=new THREE.LineSegments(sprayGeometry,new THREE.LineBasicMaterial({color:0xbcecff,transparent:true,opacity:.85}));
  spray.frustumCulled=false;spray.visible=false;scene.add(spray);
  const jail=world.stations.find(s=>s.name==='GOTHAM CITY JAIL');
  const jailRoad=new THREE.Vector3(jail.x+29,0,jail.z+29),jailDoor=new THREE.Vector3(jail.x,.42,jail.z+14);
  const origin=new THREE.Vector3(),end=new THREE.Vector3(),door=new THREE.Vector3(),scratch=new THREE.Vector3();
  let fire=null,police=null,clock=0,nextFire=0,nextPolice=0;
  function location(car){
    const p=car.mesh.position,cx=Math.round(p.x/step)*step,cz=Math.round(p.z/step)*step;
    const candidates=[];
    for(const [dx,dz] of [[3,0],[-3,0],[0,3],[0,-3],[2,2],[-2,-2],[2,-2],[-2,2]]){
      const x=cx+dx*step+9,z=cz+dz*step+20.2;
      const radius=Math.max(Math.abs(x),Math.abs(z));
      if(radius>world.mainlandOuter-30||radius>world.islandHalf-15&&radius<world.mainlandEdge+18)continue;
      if(Math.abs(x-step*3.5)<54&&Math.abs(z-step*3.5)<54)continue;
      const position=new THREE.Vector3(x,.42,z);
      if(nearby(position,3).some(b=>b.max.y>1&&b.min.y<2&&b.containsPoint(scratch.copy(position).setY(1))))continue;
      candidates.push(position);
    }
    return candidates.length?candidates[Math.floor(Math.random()*candidates.length)]:null;
  }
  function beginFire(car){
    const incident=activeFire(car);
    const point=incident?.point||location(car);
    if(!point)return;
    fire={point,incident,progress:0,active:false};
    if(!incident){flames.position.copy(point);flames.visible=true;}
  }
  function finishFire(){
    if(fire.incident)onFireContained(fire.incident);
    else onComplete('Fire extinguished · scene made safe','fire');
    flames.visible=spray.visible=false;
    fire=null;nextFire=clock+9;
  }
  function beginPolice(car){
    const point=location(car);
    if(!point)return;
    suspect.root.position.copy(point);suspect.root.visible=true;suspect.root.scale.setScalar(1);
    suspect.root.rotation.set(0,0,0);suspect.down=0;suspect.cuffed=false;suspect.cuffs.visible=false;suspect.arms.forEach(a=>a.rotation.x=0);
    police={point,actor:suspect,phase:'respond',age:0,car:null,surrendered:false,missionActor:false};
  }
  function vehicleDoor(car){
    const p=car.mesh.position,yaw=car.mesh.rotation.y;
    return door.set(p.x+Math.sin(yaw)*(car.halfD+.8)-Math.cos(yaw)*.7,p.y,p.z+Math.cos(yaw)*(car.halfD+.8)+Math.sin(yaw)*.7);
  }
  function pose(a,p,heading,age,moving,cuffed=false){
    a.root.visible=true;a.root.position.copy(p);a.root.rotation.set(0,heading,0);a.root.scale.setScalar(1);
    a.legs.forEach((leg,i)=>leg.rotation.x=moving?Math.sin(age*8+i*Math.PI)*.43:0);
    a.arms.forEach((arm,i)=>arm.rotation.x=cuffed?.72:moving?Math.sin(age*8+i*Math.PI)*-.4:-.45);
  }
  function beginArrest(car,a){
    const missionActor=a!==suspect;
    if(missionActor){
      const position=a.root.position.clone();
      claimSuspect(a);
      suspect.root.position.copy(position);suspect.root.visible=true;suspect.cuffed=false;suspect.cuffs.visible=false;
      police={point:position,actor:suspect,phase:'respond',age:0,surrendered:true,missionActor:true};
      a=suspect;
    }
    police.car=car;police.phase='approach';police.age=0;car.serviceBusy=true;
    police.pickup=vehicleDoor(car).clone();
    police.arrestPoint=a.root.position.clone();
    police.walkTime=Math.max(1.5,police.pickup.distanceTo(police.arrestPoint)/4);
    a.root.rotation.x=0;a.root.scale.setScalar(1);
  }
  function finishPolice(){
    const call=police;
    call.car.serviceBusy=false;officer.root.visible=call.actor.root.visible=false;
    onComplete('Suspect delivered to Gotham City Jail',call.missionActor?'custody':'police');
    police=null;nextPolice=clock+10;
  }
  function updatePolice(dt,car){
    if(!police){
      if(car?.emergency==='police'&&clock>=nextPolice)beginPolice(car);
      return;
    }
    const call=police,a=call.actor;
    if(call.phase==='respond'){
      if(car?.emergency!=='police')return;
      if(car.siren&&car.mesh.position.distanceTo(a.root.position)<32)call.surrendered=true;
      if(call.surrendered){a.arms.forEach(arm=>arm.rotation.x=-2.45);return;}
      scratch.copy(call.point);scratch.x+=Math.sin(clock*.6)*4;
      walk(a,scratch,dt,2.4);
      return;
    }
    call.age+=dt;
    if(call.phase==='transport')return;
    if(call.phase==='approach'||call.phase==='escort'){
      const progress=Math.min(1,call.age/call.walkTime);
      const approaching=call.phase==='approach';
      const from=approaching?call.pickup:call.arrestPoint,to=approaching?call.arrestPoint:call.pickup;
      const yaw=Math.atan2(to.x-from.x,to.z-from.z);
      scratch.copy(from).lerp(to,progress);
      if(!approaching){
        pose(a,scratch,yaw,call.age,true,true);
        scratch.x+=Math.cos(yaw)*.65;scratch.z-=Math.sin(yaw)*.65;
      }
      pose(officer,scratch,yaw,call.age,true);
      if(progress===1){
        if(approaching){
          call.phase='escort';call.age=0;a.cuffed=true;a.cuffs.visible=true;
          onArrest(a,call.missionActor);
        }else{
          call.phase='transport';call.age=0;a.root.visible=officer.root.visible=false;
          call.car.serviceBusy=false;call.car.siren=true;
        }
      }
      return;
    }
    const progress=Math.min(1,call.age/call.walkTime);
    const yaw=Math.atan2(jailDoor.x-call.pickup.x,jailDoor.z-call.pickup.z);
    scratch.copy(call.pickup).lerp(jailDoor,progress);
    pose(a,scratch,yaw,call.age,true,true);
    scratch.x+=Math.cos(yaw)*.65;scratch.z-=Math.sin(yaw)*.65;
    pose(officer,scratch,yaw,call.age,true);
    if(progress===1)finishPolice();
  }
  function updateFire(dt,car,held){
    spray.visible=false;
    if(car?.emergency!=='fire'){if(fire)fire.active=false;return;}
    if(!fire){
      if(clock>=nextFire)beginFire(car);
      return;
    }
    if(fire.incident&&!fire.incident.active()){fire=null;nextFire=clock+3;return;}
    const distance=car.mesh.position.distanceTo(fire.point);
    if(fire.active&&held&&Math.abs(driving.speed)<1&&distance<23){
      const intensity=Math.max(0,1-fire.progress/6);
      fire.progress+=dt;
      if(fire.incident?.vehicle)fire.incident.vehicle.fireIntensity=Math.max(.08,intensity);
      origin.copy(car.mesh.position);origin.y+=Math.max(1.5,car.height*.8);
      end.copy(fire.point);end.y+=.8;
      spray.visible=true;
      for(let i=0;i<64;i++){
        const t=(i/64+clock*1.8)%1;
        for(let j=0;j<2;j++){
          const u=Math.min(1,t+j*.055),k=i*6+j*3;
          particles[k]=origin.x+(end.x-origin.x)*u+Math.sin(i*3.7+clock*8)*u*.45;
          particles[k+1]=origin.y+(end.y-origin.y)*u+Math.sin(u*Math.PI)*2.2;
          particles[k+2]=origin.z+(end.z-origin.z)*u+Math.cos(i*3.7+clock*8)*u*.45;
        }
      }
      sprayGeometry.attributes.position.needsUpdate=true;
      if(fire.progress>=6){finishFire();return;}
    }else fire.active=false;
    if(flames.visible){
      const strength=Math.max(.12,1-fire.progress/6);
      flames.children.forEach((f,i)=>f.scale.y=strength*(1.5+Math.sin(clock*9+i)*.45));
    }
  }
  function update(dt,car,held){
    clock+=dt;
    updateFire(dt,car,held);updatePolice(dt,car);
  }
  function interact(car,speed){
    if(!car||Math.abs(speed)>1)return false;
    if(car.emergency==='fire'&&fire&&car.mesh.position.distanceTo(fire.point)<23){
      fire.active=true;return true;
    }
    if(car.emergency!=='police')return false;
    if(police?.phase==='transport'&&police.car===car&&car.mesh.position.distanceTo(jailRoad)<17){
      car.serviceBusy=true;car.siren=false;police.phase='unload';police.age=0;
      police.pickup=vehicleDoor(car).clone();police.walkTime=Math.max(2,police.pickup.distanceTo(jailDoor)/4);return true;
    }
    if(!police||police.phase==='respond'){
      const a=findSuspect(car);
      if(a){beginArrest(car,a);return true;}
      if(police?.surrendered&&car.mesh.position.distanceTo(police.actor.root.position)<12){
        beginArrest(car,police.actor);return true;
      }
    }
    return false;
  }
  function task(car){
    if(car?.emergency==='fire'){
      if(!fire)return {text:'Awaiting fire dispatch'};
      return {point:fire.point,label:'ACTIVE FIRE',text:fire.active?'HOLD X · EXTINGUISHING '+Math.round(fire.progress/6*100)+'%':
        car.mesh.position.distanceTo(fire.point)<23?'STOP · HOLD X TO SPRAY':'RESPOND TO FIRE'};
    }
    if(car?.emergency==='police'){
      if(!police)return {text:'Awaiting police dispatch'};
      if(police.phase==='transport'&&police.car!==car)return {point:police.car.mesh.position,label:'PRISONER TRANSPORT',text:'RETURN TO YOUR PRISONER TRANSPORT'};
      if(police.phase==='transport')return {point:jailRoad,label:'GOTHAM CITY JAIL',text:car.mesh.position.distanceTo(jailRoad)<17?'STOP · X DELIVER SUSPECT':'TRANSPORT PRISONER'};
      if(police.phase==='unload')return {point:jailRoad,label:'GOTHAM CITY JAIL',text:'PRISONER TRANSFER IN PROGRESS'};
      if(police.phase!=='respond')return {point:police.arrestPoint,label:'ARREST',text:'ARREST IN PROGRESS'};
      const existing=findSuspect(car);
      const point=existing?.root.position||police.actor.root.position;
      return {point,label:'WANTED SUSPECT',text:existing||police.surrendered&&car.mesh.position.distanceTo(point)<12?'STOP · X ARREST':'USE SIREN · APPROACH SUSPECT'};
    }
    return null;
  }
  function reset(){
    if(police?.car)police.car.serviceBusy=false;
    if(police?.actor)police.actor.root.visible=false;
    suspect.root.visible=officer.root.visible=flames.visible=spray.visible=false;
    police=fire=null;clock=nextFire=nextPolice=0;
  }
  return {update,interact,task,reset,get busy(){return police&&police.phase!=='respond';},get positions(){return [suspect.root,officer.root].filter(r=>r.visible).map(r=>r.position);},get missionFireProgress(){return fire?.incident?.kind==='mission'?Math.min(1,fire.progress/6):0;}};
}
