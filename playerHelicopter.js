// Reuse one of the active faction's support aircraft for pickup and flight.
export function createPlayerHelicopter(scene,{nearby,pads,fleet,cars,aircraft,waterLevel,islandHalf,mainlandEdge,mainlandOuter,step}){
  const marker=new THREE.Group();scene.add(marker);marker.visible=false;
  const ring=new THREE.Mesh(new THREE.TorusGeometry(5.7,.10,6,48),new THREE.MeshBasicMaterial({color:0x8cffbc}));ring.rotation.x=-Math.PI/2;marker.add(ring);
  for(let i=0;i<4;i++){const lamp=new THREE.Mesh(new THREE.BoxGeometry(.26,.14,.26),ring.material);lamp.position.set(Math.sin(i*Math.PI/2)*5.5,.15,Math.cos(i*Math.PI/2)*5.5);marker.add(lamp);}
  const target=new THREE.Vector3(),trial=new THREE.Vector3(),velocity=new THREE.Vector3(),delta=new THREE.Vector3();
  let unit=null,phase='idle',landing=null,yaw=0,age=0,proxy=null,groundWait=0;
  const radius=4.8,ceiling=485;
  const land=(x,z)=>{const r=Math.max(Math.abs(x),Math.abs(z));return r<islandHalf-5||r>mainlandEdge+5&&r<mainlandOuter-5;};
  function blocked(p,r=radius){
    return nearby(p,r+3).some(b=>{
      if(b.bridgeDeck){const y=b.surfaceY(p.x,p.z);return y!==null&&p.y<y-.12&&p.y+3>y-1;}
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
  function release(){removeProxy();if(unit){unit.playerControl=false;unit.engaged=false;unit.mesh.rotation.x=unit.mesh.rotation.z=0;}unit=null;phase='idle';landing=null;marker.visible=false;velocity.set(0,0,0);age=0;}
  function call(player){
    if(phase==='piloting')return false;
    if(unit){if(phase==='landed'){removeProxy();phase='departing';target.copy(unit.mesh.position);target.y+=16;marker.visible=false;return true;}release();return true;}
    const available=aircraft().filter(a=>a.friendly&&a.state==='patrol'&&!a.playerControl);available.sort((a,b)=>a.mesh.position.distanceToSquared(player)-b.mesh.position.distanceToSquared(player));
    const site=pickupSite(player);if(!available.length||!site)return false;
    unit=available[0];unit.playerControl=true;unit.engaged=false;unit.light.visible=unit.beam.visible=false;landing=site;phase='approach';age=groundWait=0;
    marker.position.copy(site);marker.position.y+=.12;marker.visible=true;
    const p=unit.mesh.position;
    if(p.distanceToSquared(site)>300**2){p.set(site.x+135,Math.max(site.y+65,175),site.z+95);while(blocked(p)&&p.y<ceiling-10)p.y+=10;}
    return true;
  }
  function board(player){
    if(phase!=='landed'||!unit||player.distanceToSquared(unit.mesh.position)>8**2)return false;
    phase='piloting';marker.visible=false;velocity.set(0,0,0);yaw=unit.mesh.rotation.y;player.copy(unit.mesh.position);return true;
  }
  function exit(player){
    if(phase!=='piloting'||velocity.length()>2.2)return false;
    const p=unit.mesh.position,y=surface(p,p.y+.25);if(y===null||Math.abs(p.y-y)>.6)return false;
    // Exit alongside the skid onto the same roof/road, never through a wall.
    for(const sign of [-1,1]){trial.set(p.x+Math.cos(yaw)*sign*5.35,y,p.z-Math.sin(yaw)*sign*5.35);const floor=surface(trial,p.y+.25,.55);
      if(floor===null||Math.abs(floor-y)>1.1||blocked(trial,.6))continue;trial.y=floor;player.copy(trial);phase='landed';landing=p.clone();marker.position.copy(p);marker.position.y+=.12;marker.visible=true;addProxy();return true;}
    return false;
  }
  function fly(dt,keys,player){
    const p=unit.mesh.position,turn=Number(keys.has('KeyA'))-Number(keys.has('KeyD'));
    // +Z is the helicopter model's nose. Yaw, climb and velocity are independently damped.
    yaw+=turn*dt*1.4;
    const throttle=Number(keys.has('KeyW'))-Number(keys.has('KeyS'));
    const climb=Number(keys.has('KeyZ'))-Number(keys.has('KeyX'));
    const speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?74:46,hover=keys.has('Space');
    target.set(Math.sin(yaw)*throttle*speed,climb*18,Math.cos(yaw)*throttle*speed);
    const floor=surface(p,p.y+.3),onGround=floor!==null&&p.y<=floor+.35;
    if(onGround&&climb<=0){target.set(0,0,0);velocity.set(0,0,0);}
    if(hover)target.set(0,0,0);
    velocity.lerp(target,1-Math.exp(-(hover?7:2.7)*dt));
    const steps=Math.max(1,Math.ceil(velocity.length()*dt/1.0));
    for(let i=0;i<steps;i++){
      trial.copy(p).addScaledVector(velocity,dt/steps);trial.y=Math.min(ceiling,trial.y);
      if(Math.max(Math.abs(trial.x),Math.abs(trial.z))>mainlandOuter+180){velocity.set(0,0,0);break;}
      const ground=surface(trial,p.y+.25);
      if(ground!==null&&trial.y<ground){trial.y=ground;velocity.y=0;if(!groundClear(trial)){trial.y=ground+3.4;velocity.set(0,0,0);}}
      if(ground===null&&trial.y<waterLevel+3)trial.y=waterLevel+3;
      if(blocked(trial)){velocity.set(0,0,0);break;}p.copy(trial);
    }
    const settled=surface(p,p.y+.3),landed=settled!==null&&Math.abs(p.y-settled)<.35;
    if(landed)addProxy();else removeProxy();
    unit.mesh.rotation.set(landed?0:THREE.MathUtils.damp(unit.mesh.rotation.x,-throttle*.14,5,dt),yaw,landed?0:THREE.MathUtils.damp(unit.mesh.rotation.z,-turn*.17,5,dt),'YXZ');player.copy(p);
  }
  function update(dt,keys,player){
    if(!unit)return;if(!unit.playerControl){release();return;}
    age+=dt;const p=unit.mesh.position;unit.hub.rotation.y=(unit.hub.rotation.y+dt*34)%(2*Math.PI);
    if(phase==='piloting'){fly(dt,keys,player);return;}
    if(phase==='landed')return;
    if(phase==='departing'){p.y=Math.min(target.y,p.y+dt*15);if(p.y>=target.y-.1)release();return;}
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
      if(Math.abs(p.y-landing.y)<.3){p.copy(landing);phase='landed';addProxy();}
    }
    if(age>100&&phase!=='landed')release();
  }
  return {call,board,exit,update,reset:release,get phase(){return phase;},get unit(){return unit;},get riding(){return phase==='piloting';},get landing(){return landing;},get speed(){return velocity.length();},get yaw(){return yaw;},get marker(){return marker;},get status(){return phase==='idle'?'':phase==='landed'?'G · BOARD HELICOPTER':phase==='piloting'?'HELICOPTER · '+Math.round(velocity.length()*3.6)+' KM/H · ALT '+Math.round(unit.mesh.position.y)+' M':phase==='descending'?'HELICOPTER DESCENDING':phase==='departing'?'HELICOPTER DEPARTING':'HELICOPTER EN ROUTE';}};
}
