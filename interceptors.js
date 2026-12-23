import {normalized} from './fleetModels.js?v=34';

// Interceptors descend over open avenues. If a building blocks a turn,
// climb above it before continuing instead of cutting through the facade.
export function interceptors(scene,nearby){
  const units=[],target=new THREE.Vector3(),next=new THREE.Vector3();
  const loader=new THREE.GLTFLoader();
  loader.loadAsync('police_helicopter_1_unity3d.glb').then(({scene:source})=>{
    const prototype=normalized(source,0,10);
    for(let i=0;i<2;i++){
      const mesh=prototype.clone(),rotor=mesh.getObjectByName('rotor');
      const hub=new THREE.Group();mesh.add(hub);
      new THREE.Box3().setFromObject(rotor).getCenter(hub.position);
      hub.attach(rotor);
      mesh.visible=false;scene.add(mesh);
      units.push({mesh,hub});
    }
  }).catch(console.error);
  let elapsed=0,fireAt=0;
  function blocked(p){
    return nearby(p,8).some(b=>b.max.y>p.y-1 && b.min.y<p.y+5 &&
      p.x>b.min.x-6 && p.x<b.max.x+6 && p.z>b.min.z-6 && p.z<b.max.z+6);
  }
  function update(dt,player,wanted,blind,clear,shoot){
    if(!wanted){
      for(const u of units)u.mesh.visible=false;
      elapsed=fireAt=0;return;
    }
    elapsed+=dt;
    for(const [i,{mesh,hub}] of units.entries()){
      if(i && wanted<3){mesh.visible=false;continue;}
      const p=mesh.position;
      const x=Math.round((player.x-29)/58)*58+29;
      const z=Math.round((player.z-29)/58)*58+29;
      target.set(i?player.x:x,Math.min(445,player.y+54+i*17),i?z:player.z);
      if(!mesh.visible){
        p.copy(target);p.y+=72;
        while(p.y<450 && blocked(p))p.y+=10;
        mesh.visible=true;fireAt=elapsed+3;
      }
      hub.rotation.y+=dt*33;
      mesh.rotation.y=Math.atan2(player.x-p.x,player.z-p.z);
      if(blind)continue;
      // Break contact when the suspect puts enough distance between us.
      if(p.distanceToSquared(player)>210**2 && elapsed>4)continue;
      next.copy(target).sub(p).clampLength(0,dt*39).add(p);
      if(!blocked(next))p.copy(next);
      else if(p.y<450){next.copy(p);next.y+=dt*25;if(!blocked(next))p.copy(next);}
      if(elapsed<fireAt || p.distanceToSquared(player)>10000)continue;
      target.copy(player);target.y+=1.15;
      if(clear(p,target)){
        fireAt=elapsed+2.8;
        shoot(p,target);
      }
    }
  }
  return {units,update};
}
