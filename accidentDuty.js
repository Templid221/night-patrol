// One player assignment at a time. Dispatch still owns the wreck, medical
// response and recovery, so handing back the scene never cancels those jobs.
export function createAccidentDuty(world,calls,report,control,roadY){
  let call=null,cruiser=null,started=false,timeout=0;
  let action=null;
  const marker=new THREE.Mesh(new THREE.RingGeometry(.48,.57,32),
    new THREE.MeshBasicMaterial({color:0xffba39,side:THREE.DoubleSide,transparent:true,opacity:.9}));
  marker.rotation.x=-Math.PI/2;marker.visible=false;world.scene.add(marker);
  let wand;
  function hideProps(){
    marker.visible=false;
    if(wand)wand.visible=false;
    const z=call?.control;
    if(z)for(const cone of z.kit.cones){
      cone.mesh.visible=cone.placed;
      if(cone.placed)cone.mesh.position.copy(cone.point);
    }
  }
  const notify=text=>world.onServiceComplete?.(text);
  function release(message){
    hideProps();action=null;
    if(call?.control){
      call.control.bend=0;
      call.control.stop=false;
    }
    call=cruiser=null;started=false;
    if(message)notify(message);
  }
  function request(car){
    if(call){release('Traffic control handed back to GCPD');return;}
    if(car?.emergency!=='police'||car.recoveryPending||car.serviceBusy)return;
    const p=car.mesh.position;
    let best=360**2;
    for(const incident of calls){
      if(incident.kind!=='road'||incident.roadClear||incident.vehicles.includes(car))continue;
      const d=p.distanceToSquared(incident.pos);
      if(d<best){call=incident;best=d;}
    }
    // Like ambulance and tow duty, offer a local job when the radio is quiet.
    if(!call){
      let vehicle=null;
      for(const v of world.cars){
        if(!v.bridgeRoute||v.owner||v.emergency||v.parking||v.turnPlan||v.trafficPass||
          v.recoveryPending||v.playerStop||v.pulledOver||v.damage||!v.moving)continue;
        const d=p.distanceToSquared(v.mesh.position);
        if(d<65**2||d>=best)continue;
        const along=v.mesh.position[v.bridgeRoute.axis],step=world.blockSpacing;
        if(Math.abs(along-Math.round(along/step)*step)>step/2-15)continue;
        vehicle=v;best=d;
      }
      if(!vehicle){notify('No local accident calls · try again near traffic');return;}
      vehicle.damage=38;
      call=report(vehicle.mesh.position,vehicle,null);
    }
    cruiser=car;timeout=60;
    if(call.control)takeOver(call.control);
    notify('Accident assigned · park near the marker and keep the lane clear');
  }
  function takeOver(z){
    z.kit.officer.root.visible=false;
    z.bend=0;
    hideProps();
    if(!wand){
      wand=z.kit.baton.clone();wand.visible=false;world.scene.add(wand);
    }
    z.look=z.post.clone().add(new THREE.Vector3(Math.sin(z.facing)*8,0,Math.cos(z.facing)*8));
  }
  function parked(){return cruiser.mesh.position.distanceToSquared(call.pos)<23**2;}
  function target(z){return z.phase==='direct'?z.post:z.kit.cones[z.index].point;}
  function inReach(z){
    const radius=z.phase==='direct'?3:2.1;
    return world.canInteract()&&world.playerPosition().distanceToSquared(target(z))<radius*radius;
  }
  function task(){
    if(!call)return null;
    const z=call.control;
    if(world.driving.car||!z){
      const text=!parked()?'PARK WITHIN 23 M':world.driving.car?'G EXIT · SET UP TRAFFIC CONTROL':'APPROACH THE SCENE';
      return {point:call.pos,label:'ACCIDENT',text};
    }
    const point=target(z),near=inReach(z);
    if(z.phase==='direct')return {point,label:'TRAFFIC POST',text:!near?'MOVE TO TRAFFIC POST':
      z.stop?'TRAFFIC HELD · X WAVE THROUGH':'DETOUR OPEN · X HOLD TRAFFIC'};
    const collect=z.phase==='collect',label='CONE '+(z.index+1)+'/8';
    const text=action?(collect?'COLLECTING ':'PLACING '):near?(collect?'X COLLECT ':'X PLACE '):'APPROACH ';
    return {point,label,text:text+label};
  }
  function interact(){
    const z=call?.control;
    if(!z||!inReach(z)||world.driving.car)return;
    timeout=60;
    if(z.phase==='direct'){
      z.stop=!z.stop;
      action={kind:z.stop?'halt':'wave',age:0,point:z.look,side:z.side};
    }else if(!action){
      action={kind:z.phase==='place'?'placeCone':'liftCone',point:target(z),progress:0,age:0};
    }
  }
  function update(dt,driven){
    if(!call)return;
    if(!calls.includes(call)){release('Accident cleared · back on patrol');return;}
    timeout-=dt;
    const p=world.playerPosition();
    if((driven&&driven!==cruiser)||cruiser.recoveryPending||timeout<=0||
       (!driven&&!parked())||(started&&p.distanceToSquared(call.pos)>35**2)){
      release('Traffic control handed back to GCPD');return;
    }
    if(driven){
      hideProps();action=null;
      if(call.control)call.control.stop=false;
      if(started)release('Traffic control handed back to GCPD');
      return;
    }
    if(!started){
      started=true;timeout=60;
      if(!call.control)control.begin(call,world.blockSpacing,roadY,cruiser);
      takeOver(call.control);
    }
    const z=call.control;
    if(call.roadClear&&z.phase!=='collect'){
      hideProps();action=null;z.stop=false;
      if(!z.index){control.clear(call);release('Road clear · back on patrol');return;}
      z.phase='collect';z.index--;timeout=60;
      notify('Road clear · collect your cones or press J for GCPD cleanup');
    }
    marker.visible=true;marker.position.copy(target(z));marker.position.y+=.06;
    marker.material.color.setHex(inReach(z)?0x61ffcb:0xffba39);
    if(!inReach(z)){
      action=null;z.stop=false;hideProps();marker.visible=true;return;
    }
    if(z.phase==='direct'){
      if(!action)action={kind:'wave',age:0,point:z.look,side:z.side};
      action.age+=dt;
      wand.visible=true;wand.position.copy(world.hand());
      wand.rotation.set(0,z.facing,z.stop?0:z.side*(.85+.55*Math.sin(action.age*5)),'YXZ');
      wand.position.addScaledVector(wand.up.clone().applyQuaternion(wand.quaternion),.24);
      return;
    }
    if(!action)return;
    action.age+=dt;action.progress=Math.min(1,action.age/.85);
    const cone=z.kit.cones[z.index],placing=z.phase==='place';
    const t=THREE.MathUtils.smoothstep(action.progress,.23,.62);
    cone.mesh.visible=true;
    cone.mesh.position.copy(world.hand());cone.mesh.position.y-=.52;
    cone.mesh.position.lerp(cone.point,placing?t:1-t);
    if(action.progress<1)return;
    action=null;
    cone.placed=cone.mesh.visible=placing;
    z.index+=placing?1:-1;
    if(z.index===z.kit.cones.length)z.phase='direct';
    if(z.index<0){control.clear(call);release('Cones collected · back on patrol');}
  }
  return {request,task,interact,update,reset:()=>release(),get current(){return call;},
    get cruiser(){return cruiser;},get action(){return action;}};
}
