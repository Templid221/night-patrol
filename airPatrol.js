// High-altitude GCPD patrol craft use the armored pursuit-car chassis with
// police navigation lights, lift thrusters and a downward surveillance beam.
export function createAirPatrol(scene,batmobile,nearby) {
  const units=[];
  const bulb=new THREE.BoxGeometry(0.44,0.15,0.36);
  const engine=new THREE.CylinderGeometry(0.34,0.48,0.38,12);
  const glow=new THREE.MeshBasicMaterial({color:0x78c8ff});
  const metal=new THREE.MeshStandardMaterial({color:0x1a2637,metalness:0.65,roughness:0.38});
  const beamGeom=new THREE.ConeGeometry(18,175,24,1,true);
  const beamMat=new THREE.MeshBasicMaterial({color:0x8ed9ff,transparent:true,opacity:0.037,depthWrite:false,side:THREE.DoubleSide});
  const lettering=document.createElement('canvas');lettering.width=256;lettering.height=96;
  const ctx=lettering.getContext('2d');ctx.fillStyle='#162b49';ctx.fillRect(0,0,256,96);
  ctx.fillStyle='#b5dcff';ctx.font='bold 45px Arial';ctx.textAlign='center';ctx.fillText('GCPD',128,43);
  ctx.font='bold 25px Arial';ctx.fillText('AIR UNIT',128,78);
  const policeMark=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(lettering),side:THREE.DoubleSide});
  const redMat=new THREE.MeshBasicMaterial({color:0xff222d});
  const blueMat=new THREE.MeshBasicMaterial({color:0x46a1ff});
  // Merge the prototype by material once, then reuse the compact geometry
  // for each aircraft. The ground Batmobile retains its detailed model.
  function compactPrototype(source){
    const grouped=new Map();
    for(const part of source.children){
      if(!part.isMesh)continue;
      part.updateMatrix();
      const geo=part.geometry.index?part.geometry.toNonIndexed():part.geometry.clone();
      geo.applyMatrix4(part.matrix);
      if(!grouped.has(part.material))grouped.set(part.material,{position:[],normal:[]});
      const batch=grouped.get(part.material);
      for(const value of geo.attributes.position.array)batch.position.push(value);
      for(const value of geo.attributes.normal.array)batch.normal.push(value);
      geo.dispose();
    }
    const root=new THREE.Group();
    for(const [material,data] of grouped){
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.position,3));
      geometry.setAttribute('normal',new THREE.Float32BufferAttribute(data.normal,3));
      root.add(new THREE.Mesh(geometry,material));
    }
    return root;
  }
  const prototype=compactPrototype(batmobile.mesh);
  const centers=[[0,0],[0,-1610],[0,1610],[-1610,0],[1610,0],[-650,-650],[650,650],[650,-650],[-650,650]];
  for(const [i,[x,z]] of centers.entries()){
    const root=new THREE.Group();
    const model=prototype.clone(true);
    model.position.set(0,0,0);model.rotation.set(0,0,0);model.scale.setScalar(1.65);
    root.add(model);scene.add(root);
    for(const side of [-1,1]){
      const lamp=new THREE.Mesh(bulb,side<0?redMat:blueMat);
      lamp.position.set(-0.5,2.85,side*0.52);root.add(lamp);
    }
    const lightbar=new THREE.Mesh(new THREE.BoxGeometry(0.57,0.16,1.5),metal);
    lightbar.position.set(-0.5,2.69,0);root.add(lightbar);
    for(const side of [-1,1]){
      const mark=new THREE.Mesh(new THREE.PlaneGeometry(1.7,0.65),policeMark);
      mark.position.set(-0.1,1.45,side*2.48);mark.rotation.y=side===1?0:Math.PI;root.add(mark);
    }
    for(const x of [-1.8,1.5])for(const z of [-1.4,1.4]){
      const thruster=new THREE.Mesh(engine,metal);
      thruster.position.set(x,0.05,z);root.add(thruster);
      const plume=new THREE.Mesh(new THREE.ConeGeometry(0.28,1.25,9),glow);
      plume.rotation.z=Math.PI;plume.position.set(x,-0.92,z);root.add(plume);
    }
    const beam=new THREE.Mesh(beamGeom,beamMat);
    beam.position.y=-88;root.add(beam);
    units.push({mesh:root,x,z,phase:i*1.73,altitude:405+(i%3)*20,radius:i===0?220:305});
  }
  let time=0;
  function update(dt,player,wanted){
    time+=dt;
    for(const [i,u] of units.entries()){
      const angle=u.phase+time*(i===0?0.095:0.072);
      const x=u.x+Math.cos(angle)*u.radius,z=u.z+Math.sin(angle)*u.radius;
      u.mesh.position.set(x,u.altitude+3*Math.sin(time*0.8+i),z);
      u.mesh.rotation.y=Math.atan2(-Math.cos(angle),-Math.sin(angle));
      u.mesh.children[1].visible=Math.floor(time*7+i)%2===0;
      u.mesh.children[2].visible=!u.mesh.children[1].visible;
      // Aircraft fly above the highest skyline and never intersect rooftops.
      u.mesh.visible=Math.hypot(x-player.x,z-player.z)<2100;
    }
  }
  const ray=new THREE.Ray(),delta=new THREE.Vector3(),hit=new THREE.Vector3();
  function detects(player,wanted){
    const radius=72+wanted*12;
    for(const u of units){
      const p=u.mesh.position;
      if(Math.hypot(p.x-player.x,p.z-player.z)>radius || player.y>=p.y)continue;
      delta.subVectors(p,player);
      const distance=delta.length();
      ray.origin.copy(player);ray.origin.y+=1.8;ray.direction.copy(delta).normalize();
      const blocked=nearby(player,radius).some(b=>!b.bridgeDeck && b.max.y>player.y+1.9 &&
        ray.intersectBox(b,hit)&&hit.distanceTo(ray.origin)>0.12&&hit.distanceTo(ray.origin)<distance);
      if(!blocked)return true;
    }
    return false;
  }
  return {units,update,detects};
}
