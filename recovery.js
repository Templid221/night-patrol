// Medical supplies are placed on accessible sidewalk corners. The same
// recovery points serve both characters and do not affect wanted status.
export function createRecovery({scene,nearby,stations,blockSpacing:step,outerGridRadius,inland,coast}) {
  const hospital=stations.find(site=>site.name==='MERCY HOSPITAL');
  const entrance=new THREE.Vector3(hospital.x,0.42,hospital.z+14);
  const kits=[];
  const tried=new Set();
  function addKit(gx,gz){
    const key=gx+':'+gz;
    if(tried.has(key))return;
    tried.add(key);
    const r=Math.max(Math.abs(gx),Math.abs(gz));
    if(r>coast || (r>outerGridRadius&&r<inland) || (gx>=3&&gx<=4&&gz>=3&&gz<=4))return;
    for(const [dx,dz] of [[18.6,18.6],[-18.6,18.6],[18.6,-18.6],[-18.6,-18.6]]){
      const p=new THREE.Vector3(gx*step+dx,0.42,gz*step+dz);
      const blocked=nearby(p,2).some(b=>b.max.y>0.49 && b.min.y<p.y+1.5 &&
        p.x+0.5>b.min.x && p.x-0.5<b.max.x && p.z+0.5>b.min.z && p.z-0.5<b.max.z);
      if(blocked || p.distanceTo(entrance)<25)continue;
      kits.push({position:p,available:true,respawnAt:0});
      return;
    }
  }
  // Roughly one supply point per neighborhood, with extra central ones
  // within reach of the starting rooftop and civic buildings.
  for(let x=-coast;x<=coast;x++)for(let z=-coast;z<=coast;z++)
    if(x%7===0 && z%7===0)addKit(x,z);
  for(const [x,z] of [[0,0],[-2,0],[2,0],[0,-2],[0,2],[-4,-4],[4,4]])addKit(x,z);

  const white=new THREE.MeshStandardMaterial({color:0xcadad9,roughness:0.55,metalness:0.25});
  const dark=new THREE.MeshStandardMaterial({color:0x165244,roughness:0.68});
  const light=new THREE.MeshBasicMaterial({color:0x83ffbb});
  const cube=new THREE.BoxGeometry();
  const parts=[
    {geo:cube,mat:white,x:0,y:0.31,z:0,w:0.76,h:0.46,d:0.46},
    {geo:cube,mat:dark,x:0,y:0.57,z:0,w:0.31,h:0.09,d:0.11},
    {geo:cube,mat:light,x:0,y:0.31,z:0.24,w:0.3,h:0.09,d:0.025},
    {geo:cube,mat:light,x:0,y:0.31,z:0.24,w:0.09,h:0.3,d:0.025},
    // A three-dimensional medical cross is visible from either avenue.
    {geo:cube,mat:light,x:0,y:1.25,z:0,w:0.52,h:0.13,d:0.13},
    {geo:cube,mat:light,x:0,y:1.25,z:0,w:0.13,h:0.52,d:0.13},
    {geo:cube,mat:light,x:0,y:1.25,z:0,w:0.13,h:0.13,d:0.52},
    {geo:new THREE.TorusGeometry(0.75,0.035,6,28),mat:light,x:0,y:0.025,z:0,w:1,h:1,d:1,rx:-Math.PI/2}
  ];
  const batches=parts.map(part=>{
    const mesh=new THREE.InstancedMesh(part.geo,part.mat,kits.length);
    mesh.frustumCulled=false;mesh.count=0;scene.add(mesh);
    return {mesh,part};
  });
  const transform=new THREE.Object3D();
  function refreshMeshes(observer){
    const visible=kits.filter(kit=>kit.available && Math.hypot(kit.position.x-observer.x,kit.position.z-observer.z)<450);
    for(const {mesh,part} of batches){
      mesh.count=visible.length;
      visible.forEach((kit,i)=>{
        transform.position.copy(kit.position);
        transform.position.x+=part.x;transform.position.y+=part.y;transform.position.z+=part.z;
        transform.rotation.set(part.rx||0,0,0);transform.scale.set(part.w,part.h,part.d);
        transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);
      });
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  const clinic=new THREE.Group();
  clinic.position.copy(entrance);
  scene.add(clinic);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(2.4,0.045,8,48),light);
  ring.rotation.x=-Math.PI/2;ring.position.y=0.04;clinic.add(ring);
  for(const [w,h] of [[1.05,0.28],[0.28,1.05]]){
    const cross=new THREE.Mesh(cube,light);
    cross.scale.set(w,h,0.18);cross.position.set(0,2.7,-1.8);clinic.add(cross);
  }
  // Clearly identify the real hospital entrance without a new building.
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#0b2427';ctx.fillRect(0,0,512,128);
  ctx.strokeStyle='#83ffbb';ctx.lineWidth=6;ctx.strokeRect(8,8,496,112);
  ctx.fillStyle='#c8ffe0';ctx.textAlign='center';ctx.font='bold 37px Arial';
  ctx.fillText('MERCY HOSPITAL',256,54);ctx.font='bold 30px Arial';ctx.fillText('TREATMENT ZONE',256,96);
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(4.8,1.2),new THREE.MeshBasicMaterial({
    map:new THREE.CanvasTexture(canvas),side:THREE.DoubleSide
  }));
  sign.position.set(0,4,-1.8);clinic.add(sign);

  let time=0,treatment=0,clinicCooldown=0,previousWounds=0,lastRefresh=-Infinity;
  let hint='';
  function reset(){
    time=treatment=clinicCooldown=previousWounds=0;
    lastRefresh=-Infinity;
    for(const kit of kits){kit.available=true;kit.respawnAt=0;}
    hint='';
  }
  function update(dt,player,wounds,inCar){
    time+=dt;
    clinicCooldown=Math.max(0,clinicCooldown-dt);
    if(wounds>previousWounds)treatment=0;
    previousWounds=wounds;
    let dirty=false;
    for(const kit of kits){
      if(!kit.available&&time>=kit.respawnAt){kit.available=true;dirty=true;}
    }
    let result=null;
    const atClinic=!inCar && Math.abs(player.y-entrance.y)<1.3 &&
      Math.hypot(player.x-entrance.x,player.z-entrance.z)<2.5;
    if(wounds>0&&atClinic&&clinicCooldown<=0){
      treatment+=dt;
      if(treatment>=3){
        result={amount:wounds,source:'Mercy Hospital'};
        clinicCooldown=12;treatment=0;
      }
    }else treatment=0;
    if(!inCar&&wounds>0&&!result){
      for(const kit of kits){
        if(!kit.available || Math.abs(player.y-kit.position.y)>1.3 ||
          Math.hypot(player.x-kit.position.x,player.z-kit.position.z)>1.45)continue;
        kit.available=false;kit.respawnAt=time+90;dirty=true;
        result={amount:Math.min(2,wounds),source:'Health kit'};
        break;
      }
    }
    if(dirty || time-lastRefresh>0.25){refreshMeshes(player);lastRefresh=time;}
    if(result)previousWounds=Math.max(0,wounds-result.amount);
    const remaining=previousWounds;
    if(remaining<=0)hint=atClinic?'Mercy Hospital · Health full':'';
    else if(atClinic)hint=clinicCooldown>0?'Treatment available in '+Math.ceil(clinicCooldown)+'s':
      'Mercy Hospital · Treating '+Math.min(100,Math.floor(treatment/3*100))+'%';
    else{
      let closest=Infinity;
      for(const kit of kits)if(kit.available)closest=Math.min(closest,Math.hypot(kit.position.x-player.x,kit.position.z-player.z));
      const clinicDistance=Math.round(Math.hypot(entrance.x-player.x,entrance.z-player.z));
      hint=(Number.isFinite(closest)?'Nearest health kit '+Math.round(closest)+' m · ':'')+'Hospital '+clinicDistance+' m';
    }
    return result;
  }
  return {kits,entrance,update,reset,get hint(){return hint;}};
}
