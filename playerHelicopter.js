import {playFlightSound} from './gameAudio.js';
// Reuse one of the active faction's support aircraft for pickup and flight.
export function createPlayerHelicopter(scene,{nearby,pads,fleet,cars,aircraft,waterLevel,islandHalf,mainlandEdge,mainlandOuter,step,onImpact,onCollision}){
  const marker=new THREE.Group();scene.add(marker);marker.visible=false;
  const ring=new THREE.Mesh(new THREE.TorusGeometry(5.7,.10,6,48),new THREE.MeshBasicMaterial({color:0x8cffbc}));ring.rotation.x=-Math.PI/2;marker.add(ring);
  for(let i=0;i<4;i++){const lamp=new THREE.Mesh(new THREE.BoxGeometry(.26,.14,.26),ring.material);lamp.position.set(Math.sin(i*Math.PI/2)*5.5,.15,Math.cos(i*Math.PI/2)*5.5);marker.add(lamp);}
  const padMarker=marker.clone();scene.add(padMarker);padMarker.visible=false;
  const target=new THREE.Vector3(),trial=new THREE.Vector3(),velocity=new THREE.Vector3(),delta=new THREE.Vector3();
  let unit=null,phase='idle',landing=null,yaw=0,age=0,proxy=null,groundWait=0;
  let rotor=0,takeoff=0,airborne=false,fireCooldown=0,flash=0,bailed=false,collisionCooldown=0;
  let nearestPad=null,assistPad=null,padRefresh=0,assistAvailable=false;
  const muzzle=new THREE.Mesh(new THREE.SphereGeometry(.32,8,6),new THREE.MeshBasicMaterial({color:0xffcf68}));muzzle.visible=false;scene.add(muzzle);
  const dustGeo=new THREE.BufferGeometry(),dustPositions=new Float32Array(72*3);dustGeo.setAttribute('position',new THREE.BufferAttribute(dustPositions,3).setUsage(THREE.DynamicDrawUsage));
  const dustMat=new THREE.PointsMaterial({color:0xd3c5ad,size:.34,transparent:true,opacity:0,depthWrite:false});
  const dust=new THREE.Points(dustGeo,dustMat);dust.frustumCulled=false;dust.visible=false;scene.add(dust);
  const muzzlePos=new THREE.Vector3(),shotDir=new THREE.Vector3();
  const radius=4.8,ceiling=485;
  const land=(x,z)=>{const r=Math.max(Math.abs(x),Math.abs(z));return r<islandHalf-5||r>mainlandEdge+5&&r<mainlandOuter-5;};
  function blocked(p,r=radius){
    return nearby(p,r+3).some(b=>{
      if(b.bridgeDeck){const y=b.surfaceY(p.x,p.z);return y!==null&&p.y<y-.12&&p.y+3.6>b.undersideY(p.x,p.z);}
      return b.max.y>p.y+.20&&b.min.y<p.y+3.6&&p.x+r>b.min.x&&p.x-r<b.max.x&&p.z+r>b.min.z&&p.z-r<b.max.z;
    });
  }
  function columnClear(p){
    // A pickup needs a clear vertical rotor corridor, not merely an empty
    // patch of street beneath an elevated zipline deck or building overhang.
    return !nearby(p,radius+3).some(b=>{
      if(b.bridgeDeck){const y=b.surfaceY(p.x,p.z);return y!==null&&y>p.y+.25;}
      return b.max.y>p.y+.20&&b.min.y<ceiling&&p.x+radius>b.min.x&&p.x-radius<b.max.x&&p.z+radius>b.min.z&&p.z-radius<b.max.z;
    });
  }
  function surface(p,maxY,r=radius){
    let y=land(p.x,p.z)?0:-Infinity;
    for(const b of nearby(p,8)){
      if(b.bridgeDeck){const s=b.surfaceY(p.x,p.z);if(s!==null&&s<=maxY+.25)y=Math.max(y,s);continue;}
      if(p.x-r<b.min.x||p.x+r>b.max.x||p.z-r<b.min.z||p.z+r>b.max.z)continue;
      if(b.max.y<=maxY+.25)y=Math.max(y,b.max.y);
    }
    for(const pad of pads)if(Math.hypot(pad.x-p.x,pad.z-p.z)<pad.radius-r+.5&&pad.y<=maxY+.25)y=Math.max(y,pad.y);
    return Number.isFinite(y)?y:null;
  }
  function groundClear(p){return !cars.some(c=>c!==proxy&&c.mesh!==unit?.mesh&&c.mesh.visible&&Math.abs(c.mesh.position.y-p.y)<3&&Math.hypot(c.mesh.position.x-p.x,c.mesh.position.z-p.z)<radius+(c.halfD||1));}
  function pickupSite(player){
    const candidates=pads.filter(p=>Math.abs(p.y-player.y)<25&&p.distanceToSquared(player)<350**2).map(p=>p.clone());
    // Use a broad rooftop or bridge if all skids fit and the rotor is clear.
    if(player.y>3){for(const dx of [0,-8,8,-15,15])for(const dz of [0,-8,8,-15,15]){trial.set(player.x+dx,player.y,player.z+dz);const y=surface(trial,player.y+1);if(y!==null&&Math.abs(y-player.y)<2){trial.y=y;if(columnClear(trial))candidates.push(trial.clone());}}}
    else{
      const gx=Math.round((player.x-step/2)/step)*step+step/2,gz=Math.round((player.z-step/2)/step)*step+step/2;
      for(let ix=-2;ix<=2;ix++)for(let iz=-2;iz<=2;iz++)for(const [dx,dz] of [[0,0],[0,12],[0,-12],[12,0],[-12,0]]){
        trial.set(gx+ix*step+dx,0,gz+iz*step+dz);if(land(trial.x,trial.z)&&columnClear(trial)&&groundClear(trial))candidates.push(trial.clone());
      }
    }
    if(!candidates.length)candidates.push(...pads.filter(columnClear).map(p=>p.clone()));
    for(let i=candidates.length-1;i>=0;i--)if(!columnClear(candidates[i]))candidates.splice(i,1);
    candidates.sort((a,b)=>a.distanceToSquared(player)-b.distanceToSquared(player));return candidates[0]||null;
  }
  function removeProxy(){if(proxy){const i=fleet.indexOf(proxy);if(i>=0)fleet.splice(i,1);proxy=null;}}
  function addProxy(){if(proxy||!unit||unit.mesh.position.y>3)return;proxy={mesh:unit.mesh,model:'Support helicopter',halfW:4.7,halfD:4.7,height:3.5,lights:[],serviceOnly:true,emergency:'aircraft',aircraftProxy:true,incidentResponse:true,accidentHold:300};fleet.push(proxy);}
  function release(){removeProxy();if(unit){unit.playerControl=false;unit.engaged=false;if(unit.state==='patrol')unit.mesh.rotation.x=unit.mesh.rotation.z=0;}dust.visible=muzzle.visible=false;takeoff=fireCooldown=flash=collisionCooldown=0;unit=null;phase='idle';landing=null;marker.visible=padMarker.visible=false;nearestPad=assistPad=null;assistAvailable=false;padRefresh=0;velocity.set(0,0,0);age=0;}
  function call(player){
    if(phase==='piloting')return false;
    if(unit){if(phase==='landed'){removeProxy();playFlightSound('takeoff');phase='departing';target.copy(unit.mesh.position);target.y+=16;marker.visible=false;return true;}release();return true;}
    const available=aircraft().filter(a=>a.friendly&&a.state==='patrol'&&!a.playerControl);available.sort((a,b)=>a.mesh.position.distanceToSquared(player)-b.mesh.position.distanceToSquared(player));
    const site=pickupSite(player);if(!available.length||!site)return false;
    unit=available[0];unit.health=unit.maxHealth=6;unit.playerControl=true;rotor=34;airborne=true;takeoff=0;unit.engaged=false;unit.light.visible=unit.beam.visible=false;landing=site;phase='approach';age=groundWait=0;
    marker.position.copy(site);marker.position.y+=.12;marker.visible=true;
    const p=unit.mesh.position;
    if(p.distanceToSquared(site)>300**2){p.set(site.x+135,Math.max(site.y+65,175),site.z+95);while(blocked(p)&&p.y<ceiling-10)p.y+=10;}
    return true;
  }
  function board(player){
    if(phase!=='landed'||!unit||player.distanceToSquared(unit.mesh.position)>8**2)return false;
    phase='piloting';marker.visible=false;velocity.set(0,0,0);yaw=unit.mesh.rotation.y;takeoff=0;airborne=false;bailed=false;player.copy(unit.mesh.position);return true;
  }
  function exit(player){
    if(unit&&(phase==='crashing'||unit.state==='falling')){const p=unit.mesh.position;player.copy(p).add(new THREE.Vector3(Math.cos(yaw)*6.5,1,-Math.sin(yaw)*6.5));bailed=true;release();return true;}
    bailed=false;
    if(phase!=='piloting'||velocity.length()>2.2)return false;
    const p=unit.mesh.position,y=surface(p,p.y+.25);if(y===null||Math.abs(p.y-y)>.6)return false;
    // Exit alongside the skid onto the same roof/road, never through a wall.
    for(const sign of [-1,1]){trial.set(p.x+Math.cos(yaw)*sign*5.35,y,p.z-Math.sin(yaw)*sign*5.35);const floor=surface(trial,p.y+.25,.55);
      if(floor===null||Math.abs(floor-y)>1.1||blocked(trial,.6))continue;trial.y=floor;player.copy(trial);phase='landed';airborne=false;takeoff=0;assistPad=nearestPad=null;padMarker.visible=false;padRefresh=0;landing=p.clone();marker.position.copy(p);marker.position.y+=.12;marker.visible=true;addProxy();return true;}
    return false;
  }
  function wash(p,strength){
    dust.visible=strength>.03;dustMat.opacity=strength*.30;if(!dust.visible)return;
    for(let i=0;i<72;i++){const t=(age*1.5+i/72)%1,a=i*2.399+age*.8,r=1+t*7,k=i*3;dustPositions[k]=p.x+Math.cos(a)*r;dustPositions[k+1]=p.y+.13+Math.sin(t*Math.PI)*.7;dustPositions[k+2]=p.z+Math.sin(a)*r;}
    dustGeo.attributes.position.needsUpdate=true;
  }
  function fire(attack){
    if(phase!=='piloting'||!unit||unit.state!=='patrol'||fireCooldown>0)return false;
    fireCooldown=.36;flash=.08;shotDir.set(Math.sin(yaw),0,Math.cos(yaw));
    muzzlePos.copy(unit.mesh.position).addScaledVector(shotDir,4.2);muzzlePos.y+=1.1;
    muzzle.position.copy(muzzlePos);muzzle.visible=true;playFlightSound('gun');attack(muzzlePos.clone(),shotDir.clone());return true;
  }
  function updatePad(dt,p,airspeed,keys){
    padRefresh-=dt;
    if(padRefresh<=0){
      nearestPad=pads.reduce((best,pad)=>{
        if(best&&pad.distanceToSquared(p)>=best.distanceToSquared(p))return best;
        return columnClear(pad)?pad:best;
      },null);
      padRefresh=.35;
    }
    const pad=assistPad||nearestPad;
    padMarker.visible=Boolean(pad);
    if(!pad){assistAvailable=false;return;}
    padMarker.position.copy(pad);padMarker.position.y+=.17;
    const height=p.y-pad.y;
    const range=Math.hypot(p.x-pad.x,p.z-pad.z);
    const override=keys.has('KeyW')||keys.has('KeyS')||keys.has('KeyA')||keys.has('KeyD')||keys.has('KeyZ')||keys.has('Space');
    assistAvailable=height>.35&&height<=28&&range<=18&&airspeed<=13;
    if(assistPad&&(override||range>24||!groundClear(pad)||blocked(pad)))assistPad=null;
    if(!assistPad&&assistAvailable&&keys.has('KeyX')&&!override&&columnClear(pad)&&groundClear(pad))assistPad=pad;
  }
  function fly(dt,keys,player){
    const p=unit.mesh.position,turn=Number(keys.has('KeyA'))-Number(keys.has('KeyD'));
    // Tighter turns near a hover, gentler corrections at cruise speed.
    const airspeed=Math.hypot(velocity.x,velocity.z);
    updatePad(dt,p,airspeed,keys);
    yaw+=turn*dt*THREE.MathUtils.lerp(1.55,.95,THREE.MathUtils.smoothstep(airspeed,8,60));
    const throttle=Number(keys.has('KeyW'))-Number(keys.has('KeyS'));
    const climb=Number(keys.has('KeyZ'))-Number(keys.has('KeyX'));
    const boost=keys.has('ShiftLeft')||keys.has('ShiftRight');
    const speed=throttle<0 ? 22 : boost ? 74 : 46;
    const hover=keys.has('Space');
    target.set(Math.sin(yaw)*throttle*speed,climb*18,Math.cos(yaw)*throttle*speed);
    const floor=surface(p,p.y+.3),onGround=floor!==null&&p.y<=floor+.35;
    if(onGround&&climb<=0){target.set(0,0,0);velocity.set(0,0,0);takeoff=0;}
    if(onGround&&climb>0){if(takeoff===0)playFlightSound('takeoff');takeoff=Math.min(1,takeoff+dt/.85);target.x=target.z=0;target.y*=THREE.MathUtils.smoothstep(takeoff,.55,1);}
    rotor=THREE.MathUtils.damp(rotor,onGround?takeoff*34:34,onGround&&climb<=0?2.5:5,dt);
    if(floor!==null&&climb<0)target.y=Math.max(target.y,-2-Math.max(0,p.y-floor)*2.8);
    if(hover)target.set(0,0,0);
    if(assistPad){
      target.set(assistPad.x-p.x,0,assistPad.z-p.z);
      const offset=target.length();
      target.multiplyScalar(1.45).clampLength(0,8);
      const height=p.y-assistPad.y;
      if(offset<1.2)target.y=-Math.min(5,Math.max(.65,height*1.4));
      else if(height<3)target.y=Math.min(2,3-height);
    }
    const braking=throttle===0||velocity.x*target.x+velocity.z*target.z<0;
    const horizontalResponse=assistPad?7:hover?8.5:braking?4.4:3.4;
    const verticalResponse=assistPad?7:hover?8.5:climb?3.8:6;
    velocity.x=THREE.MathUtils.damp(velocity.x,target.x,horizontalResponse,dt);
    velocity.z=THREE.MathUtils.damp(velocity.z,target.z,horizontalResponse,dt);
    velocity.y=THREE.MathUtils.damp(velocity.y,target.y,verticalResponse,dt);
    if(!target.x&&!target.z&&Math.hypot(velocity.x,velocity.z)<.18)velocity.x=velocity.z=0;
    if(!target.y&&Math.abs(velocity.y)<.12)velocity.y=0;
    collisionCooldown=Math.max(0,collisionCooldown-dt);
    const steps=Math.max(1,Math.ceil(velocity.length()*dt));
    for(let i=0;i<steps;i++){
      trial.copy(p).addScaledVector(velocity,dt/steps);trial.y=Math.min(ceiling,trial.y);
      if(Math.max(Math.abs(trial.x),Math.abs(trial.z))>mainlandOuter+180){velocity.set(0,0,0);break;}
      const ground=surface(trial,p.y+.25);
      const hardLanding=ground!==null&&trial.y<ground&&(velocity.y<-14||!groundClear(trial));
      if(!hardLanding&&ground!==null&&trial.y<ground){trial.y=ground;velocity.y=0;}
      if(ground===null&&trial.y<waterLevel+3)trial.y=waterLevel+3;
      const other=aircraft().find(candidate=>{
        const q=candidate.mesh.position;
        if(candidate===unit||!candidate.mesh.visible||candidate.state!=='patrol'||Math.abs(trial.y-q.y)>=4)return false;
        const distance=(trial.x-q.x)**2+(trial.z-q.z)**2;
        return distance<8**2&&trial.distanceToSquared(q)<p.distanceToSquared(q);
      });
      if(other||hardLanding||blocked(trial)){
        assistPad=null;
        const speed=other?delta.copy(velocity).sub(other.velocity).length():velocity.length();
        if(speed>5&&collisionCooldown===0){
          collisionCooldown=.55;
          unit.velocity.copy(velocity);
          onCollision?.(unit,other,speed);
          if(unit.state==='falling')return;
        }
        velocity.multiplyScalar(-.18);break;
      }
      p.copy(trial);
    }
    if(assistPad&&p.y<=assistPad.y+.10&&Math.hypot(p.x-assistPad.x,p.z-assistPad.z)<1.2){
      p.copy(assistPad);velocity.set(0,0,0);assistPad=null;assistAvailable=false;
    }
    const settled=surface(p,p.y+.3),landed=settled!==null&&Math.abs(p.y-settled)<.35;
    if(landed){addProxy();if(airborne){playFlightSound('touchdown');airborne=false;takeoff=0;}wash(p,takeoff);}else{removeProxy();airborne=true;takeoff=1;wash(p,Math.max(0,1-(p.y-(settled??p.y-15))/5)*.7);}
    unit.velocity.copy(velocity);unit.rotorSpeed=rotor;
    unit.mesh.rotation.set(landed?0:THREE.MathUtils.damp(unit.mesh.rotation.x,-throttle*.14,5,dt),yaw,landed?0:THREE.MathUtils.damp(unit.mesh.rotation.z,-turn*.17,5,dt),'YXZ');player.copy(p);
  }
  function update(dt,keys,player){
    if(!unit)return;
    if(unit.state==='falling'){if(phase!=='crashing'){phase='crashing';unit.playerControl=false;removeProxy();dust.visible=muzzle.visible=false;marker.visible=padMarker.visible=false;assistPad=null;}player.copy(unit.mesh.position);return;}
    if(unit.state==='wreck'){if(phase==='crashing'||phase==='piloting'){player.copy(unit.mesh.position);onImpact?.();}release();return;}
    if(!unit.playerControl){release();return;}
    age+=dt;const p=unit.mesh.position;fireCooldown=Math.max(0,fireCooldown-dt);flash=Math.max(0,flash-dt);muzzle.visible=flash>0;if(muzzle.visible){muzzle.position.copy(p).addScaledVector(shotDir,4.2);muzzle.position.y+=1.1;}
    if(phase!=='piloting')rotor=THREE.MathUtils.damp(rotor,phase==='landed'?0:34,phase==='landed'?2.5:5,dt);
    if(rotor<.4)rotor=0;
    unit.rotorSpeed=rotor;unit.hub.rotation.y=(unit.hub.rotation.y+dt*rotor)%(2*Math.PI);
    if(phase==='piloting'){fly(dt,keys,player);return;}
    if(phase==='landed'){wash(p,.08);return;}
    if(phase==='departing'){wash(p,Math.max(0,1-(p.y-landing.y)/6));p.y=Math.min(target.y,p.y+dt*15);if(p.y>=target.y-.1)release();return;}
    const horizontal=Math.hypot(p.x-landing.x,p.z-landing.z);
    if(phase==='approach'){
      target.set(landing.x,Math.max(p.y,landing.y+42),landing.z);
      if(horizontal<1.3){phase='descending';groundWait=0;p.x=landing.x;p.z=landing.z;}
      else{delta.copy(target).sub(p);delta.clampLength(0,dt*60);trial.copy(p).add(delta);
        if(blocked(trial)){trial.copy(p);trial.y=Math.min(ceiling,p.y+dt*25);if(!blocked(trial))p.copy(trial);}else p.copy(trial);
        unit.mesh.rotation.y=Math.atan2(landing.x-p.x,landing.z-p.z);}
    }
    if(phase==='descending'){
      trial.copy(landing);trial.y=Math.max(landing.y,p.y-dt*20);
      if(trial.y<landing.y+3&&!groundClear(landing)){trial.y=landing.y+3;groundWait+=dt;if(groundWait>8){const site=pickupSite(player);if(site&&site.distanceToSquared(landing)>9){landing=site;marker.position.copy(site);marker.position.y+=.12;phase='approach';groundWait=0;return;}}}else groundWait=0;
      if(!blocked(trial))p.copy(trial);
      if(Math.abs(p.y-landing.y)<.3){p.copy(landing);phase='landed';airborne=false;playFlightSound('pickup');addProxy();}
    }
    if(age>100&&phase!=='landed')release();
  }
  return {call,board,exit,update,fire,reset:release,get bailed(){return bailed;},get phase(){return phase;},get unit(){return unit;},get riding(){return phase==='piloting'||phase==='crashing';},get landing(){return landing;},get markedPad(){return phase==='piloting'?(assistPad||nearestPad):null;},get landingAssist(){return Boolean(assistPad);},get assistAvailable(){return assistAvailable;},get speed(){return velocity.length();},get yaw(){return yaw;},get marker(){return marker;},get status(){return phase==='idle'?'':phase==='landed'?'G · BOARD HELICOPTER':phase==='crashing'?'HELICOPTER DOWN · G BAIL OUT':phase==='piloting'?'HELICOPTER · '+Math.round(velocity.length()*3.6)+' KM/H · ALT '+Math.round(unit.mesh.position.y)+' M · HULL '+unit.health+'/'+unit.maxHealth:phase==='descending'?'HELICOPTER DESCENDING':phase==='departing'?'HELICOPTER DEPARTING':'HELICOPTER EN ROUTE';}};
}
