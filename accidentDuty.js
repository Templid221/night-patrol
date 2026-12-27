// One player assignment at a time. Dispatch still owns the wreck, medical
// response and recovery, so handing back the scene never cancels those jobs.
export function createAccidentDuty(world,calls,report,control,roadY){
  let call=null,cruiser=null,started=false,timeout=0;
  const notify=text=>world.onServiceComplete?.(text);
  function release(message){
    if(call?.control){
      call.control.manual=false;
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
    if(call.control)call.control.manual=true;
    notify('Accident assigned · park near the marker and keep the lane clear');
  }
  function nearby(){
    return cruiser.mesh.position.distanceToSquared(call.pos)<23**2;
  }
  function task(){
    if(!call)return null;
    const z=call.control;
    let text='RESPOND TO ACCIDENT';
    if(call.roadClear)text='ROAD CLEAR · COLLECTING CONES';
    else if(nearby()){
      if(Math.abs(world.driving.speed)>1)text='STOP TO CONTROL TRAFFIC';
      else if(!started)text=z?'X TAKE CONTROL':'X PLACE FIRST CONE';
      else if(z.phase==='place')text=z.authorized?'PLACING CONE '+(z.index+1)+'/8':'X PLACE CONE '+(z.index+1)+'/8';
      else text=z.stop?'TRAFFIC HELD · X WAVE THROUGH':'DETOUR OPEN · X HOLD TRAFFIC';
    }
    if(started&&z?.phase==='place'&&!call.roadClear&&nearby()){
      return {point:z.kit.cones[z.index].point,label:'CONE '+(z.index+1)+'/8',text};
    }
    return {point:call.pos,label:'ACCIDENT',text};
  }
  function interact(){
    if(!call||call.roadClear||!nearby()||Math.abs(world.driving.speed)>1)return;
    if(!call.control)control.begin(call,world.blockSpacing,roadY,cruiser);
    const z=call.control;
    z.manual=true;
    if(z.phase==='place')z.authorized=true;
    else if(z.phase==='direct'&&started)z.stop=!z.stop;
    timeout=60;started=true;
  }
  function update(dt,driven){
    if(!call)return;
    if(!calls.includes(call)){release('Accident cleared · back on patrol');return;}
    if(!call.roadClear)timeout-=dt;
    if(driven!==cruiser||cruiser.recoveryPending||timeout<=0||
        started&&cruiser.mesh.position.distanceToSquared(call.pos)>32**2){
      release('Traffic control handed back to GCPD');return;
    }
    if(call.control)control.update(call,dt,call.roadClear,cruiser);
  }
  return {request,task,interact,update,reset:()=>release(),get current(){return call;}};
}
