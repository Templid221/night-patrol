// Player-operated traffic enforcement. One compliance decision per stop.
export function createTrafficEnforcement(world,{actor,onCitation,onArrest,onMessage}){
  const driver=actor(false),officer=actor(true);
  const start=new THREE.Vector3(),end=new THREE.Vector3(),position=new THREE.Vector3();
  let stop=null;
  function reason(car){
    if(car.redViolation>0)return 'RED LIGHT';
    if(car.speedViolation>0||car.moving&&(car.actualSpeed||0)*3.6>world.speedLimit(car.mesh.position)+1)return 'SPEEDING';
    return null;
  }
  function candidate(cruiser){
    if(cruiser?.emergency!=='police'||cruiser.serviceBusy)return null;
    const p=cruiser.mesh.position,yaw=cruiser.mesh.rotation.y;
    let best=null,score=Infinity;
    for(const car of world.cars){
      if(car===cruiser||!car.bridgeRoute||car.pulledOver||car.playerStop||car.citationCooldown||car.towedBy||car.accidentHold>0||car.onFire)continue;
      const q=car.mesh.position,dx=q.x-p.x,dz=q.z-p.z,d=Math.hypot(dx,dz);
      if(d>72||Math.abs(q.y-p.y)>3)continue;
      const forward=dx*Math.cos(yaw)-dz*Math.sin(yaw);
      if(forward<-4&&d>15)continue;
      const violation=reason(car);
      if(!violation)continue;
      const rank=d+(forward<0?18:0);
      if(rank<score){score=rank;best={car,violation};}
    }
    return best;
  }
  function clear(){
    if(stop){
      stop.car.playerStop=null;stop.car.pulledOver=false;stop.car.stopProgress=0;
      stop.cruiser.serviceBusy=false;
    }
    driver.root.visible=officer.root.visible=false;
    stop=null;
  }
  function request(cruiser,random=Math.random){
    if(cruiser?.emergency!=='police'||cruiser.serviceBusy)return false;
    if(stop){clear();onMessage('Traffic stop cancelled');return true;}
    const target=candidate(cruiser);
    if(!target){onMessage('No traffic violation nearby');return false;}
    const fleeing=random()<.05;
    stop={...target,cruiser,phase:fleeing?'pursuit':'pulling',fled:fleeing,close:0,age:0};
    target.car.playerStop=fleeing?'flee':'pull';
    target.car.pulledOver=!fleeing;
    target.car.stopProgress=0;
    cruiser.siren=true;
    onMessage(fleeing?'Driver refusing to stop · pursue with siren on':'Pull-over order issued · '+target.violation);
    return true;
  }
  function door(car,out){
    const p=car.mesh.position,yaw=car.mesh.rotation.y;
    return out.set(p.x+Math.sin(yaw)*(car.halfD+.7),p.y,p.z+Math.cos(yaw)*(car.halfD+.7));
  }
  function pose(a,p,heading,age,walking){
    a.root.visible=true;a.root.position.copy(p);a.root.rotation.set(0,heading,0);
    a.root.scale.setScalar(1);
    a.legs.forEach((leg,i)=>leg.rotation.x=walking?Math.sin(age*8+i*Math.PI)*.42:0);
    a.arms.forEach((arm,i)=>arm.rotation.x=walking?Math.sin(age*8+i*Math.PI)*-.35:-.45);
  }
  function update(dt,cruiser){
    if(!stop)return;
    if(cruiser!==stop.cruiser){clear();return;}
    const car=stop.car,distance=cruiser.mesh.position.distanceTo(car.mesh.position);
    if(!world.cars.includes(car)||distance>190||car.towedBy||car.onFire){
      clear();onMessage('Traffic stop lost');return;
    }
    if(stop.phase==='pursuit'){
      stop.close=cruiser.siren&&distance<24?Math.min(6,stop.close+dt):Math.max(0,stop.close-dt*.65);
      if(stop.close>=6){
        car.playerStop='pull';car.pulledOver=true;car.stopProgress=0;stop.phase='pulling';
        onMessage('Suspect surrendering · follow to the shoulder');
      }
    }else if(stop.phase==='pulling'){
      if(car.stopProgress>=1.5&&!car.moving)stop.phase='stopped';
    }else if(stop.phase==='processing'){
      stop.age+=dt;
      const progress=Math.min(1,stop.age/2.5);
      const walkProgress=progress<.35?progress/.35:progress>.7?(1-progress)/.3:1;
      position.copy(start).lerp(end,walkProgress);
      const heading=Math.atan2(end.x-start.x,end.z-start.z)+(progress>.7?Math.PI:0);
      pose(officer,position,heading,stop.age,walkProgress<.98);
      pose(driver,end,heading+Math.PI,stop.age,false);
      if(progress===1){
        if(stop.fled)onArrest(driver,car);
        else onCitation(stop.violation);
        car.redViolation=car.speedViolation=0;car.citationCooldown=15;
        clear();
      }
    }
  }
  function interact(cruiser,speed){
    if(!stop||stop.cruiser!==cruiser||stop.phase!=='stopped'||Math.abs(speed)>1||
      cruiser.mesh.position.distanceTo(stop.car.mesh.position)>12)return false;
    stop.phase='processing';stop.age=0;cruiser.serviceBusy=true;
    door(cruiser,start);door(stop.car,end);
    driver.cuffs.visible=false;driver.cuffed=false;
    return true;
  }
  function task(cruiser){
    if(cruiser?.emergency!=='police')return null;
    if(stop){
      if(stop.cruiser!==cruiser)return null;
      const point=stop.car.mesh.position;
      let text='FOLLOW TO SHOULDER';
      if(stop.phase==='pursuit')text='PURSUIT · KEEP SIREN ON · '+Math.round(stop.close/6*100)+'%';
      else if(stop.phase==='stopped')text=cruiser.mesh.position.distanceTo(point)<12?'STOP · X '+(stop.fled?'DETAIN DRIVER':'ISSUE CITATION'):'APPROACH STOPPED DRIVER';
      else if(stop.phase==='processing')text=stop.fled?'DETAINING DRIVER':'ISSUING CITATION';
      return {point,label:stop.phase==='pursuit'?'FLEEING VEHICLE':stop.violation,text};
    }
    const target=candidate(cruiser);
    return target?{point:target.car.mesh.position,label:target.violation,text:'P · PULL OVER '+target.car.model}:null;
  }
  return {request,update,interact,task,reset:clear,get active(){return Boolean(stop);},get positions(){return [driver.root,officer.root].filter(r=>r.visible).map(r=>r.position);}};
}
