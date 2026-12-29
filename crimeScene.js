// Reusable police scene kits. A unit remains reserved while its officer is
// outside the cruiser, so the driving AI cannot leave personnel behind.
export function createCrimeScenes(scene,world,team){
  const active=new Map(),pool=[];
  function refreshBarriers(){
    const boxes=[];
    for(const state of active.values()){
      const posts=state.kit.posts.filter(p=>p.placed);
      for(const post of posts){
        const b=new THREE.Box3(post.point.clone().add(new THREE.Vector3(-.18,0,-.18)),post.point.clone().add(new THREE.Vector3(.18,1.1,.18)));
        b.noGrapple=true;boxes.push(b);
      }
      for(let i=0;i<posts.length;i++){
        if(i===posts.length-1&&posts.length<3)break;
        const a=posts[i].point,b=posts[(i+1)%posts.length].point;
        const count=Math.max(1,Math.ceil(a.distanceTo(b)/.4));
        for(let j=0;j<count;j++){
          const p=a.clone().lerp(b,j/count),q=a.clone().lerp(b,(j+1)/count);
          p.y+=.84;q.y+=.84;
          const bounds=new THREE.Box3().setFromPoints([p,q]).expandByScalar(.045);
          bounds.noGrapple=true;boxes.push(bounds);
        }
      }
    }
    scene.userData.crimeSceneBarriers=boxes;
  }
  const up=new THREE.Vector3(0,1,0),color=0xf3cb36;
  const poleGeometry=new THREE.CylinderGeometry(.035,.055,1,8);
  const baseGeometry=new THREE.CylinderGeometry(.19,.19,.065,10);
  const poleMat=new THREE.MeshStandardMaterial({color:0x30363c,metalness:.55,roughness:.42});
  const yellow=new THREE.MeshStandardMaterial({color,roughness:.72});
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=64;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#f2cb38';ctx.fillRect(0,0,512,64);
  ctx.fillStyle='#1c2022';ctx.font='bold 30px Arial';ctx.textBaseline='middle';ctx.textAlign='center';
  ctx.fillText('GCPD  •  CRIME SCENE  •  DO NOT CROSS',256,33,500);
  const texture=new THREE.CanvasTexture(canvas);texture.encoding=THREE.sRGBEncoding;texture.wrapS=THREE.RepeatWrapping;
  const tapeGeometry=new THREE.PlaneGeometry(1,.105);
  const tapeMat=new THREE.MeshStandardMaterial({map:texture,side:THREE.DoubleSide,roughness:.8,emissive:0x9c7315,emissiveIntensity:.12});
  const clipboardGeo=new THREE.BoxGeometry(.22,.31,.025),paperGeo=new THREE.BoxGeometry(.19,.26,.028);
  const clipboardMat=new THREE.MeshStandardMaterial({color:0x65482f}),paperMat=new THREE.MeshStandardMaterial({color:0xd9d7b8});
  const torchGeo=new THREE.CylinderGeometry(.032,.045,.20,8),torchMat=new THREE.MeshStandardMaterial({color:0x17202a,metalness:.6});
  const evidenceGeo=new THREE.ConeGeometry(.105,.16,3),evidenceMat=new THREE.MeshStandardMaterial({color,emissive:0x845800,emissiveIntensity:.24});
  function makeKit(){
    const officer=team.createOfficer();
    const clipboard=new THREE.Group(),board=new THREE.Mesh(clipboardGeo,clipboardMat),paper=new THREE.Mesh(paperGeo,paperMat);
    paper.position.z=.018;clipboard.add(board,paper);clipboard.position.set(.03,-.61,.08);clipboard.rotation.x=-.45;officer.arms[0].add(clipboard);
    const torch=new THREE.Mesh(torchGeo,torchMat);torch.position.set(0,-.65,.02);officer.arms[1].add(torch);
    const reel=new THREE.Mesh(new THREE.TorusGeometry(.075,.023,6,12),yellow);reel.position.set(0,-.62,0);officer.arms[1].add(reel);
    const posts=Array.from({length:4},()=>{
      const root=new THREE.Group(),pole=new THREE.Mesh(poleGeometry,poleMat),base=new THREE.Mesh(baseGeometry,poleMat),cap=new THREE.Mesh(new THREE.SphereGeometry(.055,8,6),yellow);
      pole.position.y=.51;base.position.y=.035;cap.position.y=1.04;root.add(pole,base,cap);scene.add(root);root.visible=false;
      return {root,point:new THREE.Vector3(),placed:false};
    });
    const tapes=Array.from({length:4},()=>{
      // Each span has its own UV repeat to keep text readable over distance.
      const m=new THREE.Mesh(tapeGeometry,tapeMat.clone());m.material.map=texture.clone();m.material.map.needsUpdate=true;scene.add(m);m.visible=false;return m;
    });
    const evidence=Array.from({length:3},()=>{const mesh=new THREE.Mesh(evidenceGeo,evidenceMat);scene.add(mesh);mesh.visible=false;return mesh;});
    return {officer,clipboard,torch,reel,posts,tapes,evidence};
  }
  function ground(p,reference=0){
    let height=0;
    for(const b of world.nearby(p,2)){
      if(b.bridgeDeck){const h=b.surfaceY(p.x,p.z);if(h!==null&&h<=reference+.65)height=Math.max(height,h);continue;}
      if(p.x>=b.min.x&&p.x<=b.max.x&&p.z>=b.min.z&&p.z<=b.max.z&&b.max.y<=reference+.55)height=Math.max(height,b.max.y);
    }
    return height;
  }
  function clear(p,r=.30){
    const y=p.y;
    for(const b of world.nearby(p,2)){
      if(b.bridgeDeck||b.max.y<=y+.24||b.min.y>=y+1.8)continue;
      if(p.x+r>b.min.x&&p.x-r<b.max.x&&p.z+r>b.min.z&&p.z-r<b.max.z)return false;
    }
    return true;
  }
  function safePoint(near,reference){
    for(const radius of [0,.55,1.1,1.8,2.4])for(let i=0;i<(radius?8:1);i++){
      const p=near.clone();p.x+=Math.sin(i*Math.PI/4)*radius;p.z+=Math.cos(i*Math.PI/4)*radius;
      p.y=ground(p,reference);
      if(Math.abs(p.y-reference)<1.1&&clear(p))return p;
    }
    return null;
  }
  function move(state,target,dt,speed=2.6){
    const p=state.position,dx=target.x-p.x,dz=target.z-p.z,dist=Math.hypot(dx,dz);
    if(dist<.22)return true;
    const angle=Math.atan2(dx,dz),step=Math.min(speed*dt,dist);
    for(const offset of [0,.55,-.55,1.05,-1.05,1.6,-1.6]){
      const a=angle+offset,next=p.clone().add(new THREE.Vector3(Math.sin(a)*step,0,Math.cos(a)*step));
      next.y=ground(next,p.y);
      if(Math.abs(next.y-p.y)>.55||!clear(next))continue;
      p.copy(next);state.yaw=a;state.stride+=step*5;return false;
    }
    return false;
  }
  function face(state,target){state.yaw=Math.atan2(target.x-state.position.x,target.z-state.position.z);}
  function setStage(state,stage){state.stage=stage;state.age=0;}
  function tapeBetween(mesh,a,b){
    const direction=b.clone().sub(a),length=Math.hypot(direction.x,direction.z);
    mesh.visible=length>.15;if(!mesh.visible)return;
    mesh.position.copy(a).lerp(b,.5);mesh.position.y+=.84;
    mesh.rotation.set(0,Math.atan2(-direction.z,direction.x),0);
    mesh.scale.set(length,1,1);mesh.material.map.repeat.x=Math.max(1,length/2.3);
  }
  function updateTape(state){
    const posts=state.kit.posts.filter(post=>post.placed);
    for(let i=0;i<state.kit.tapes.length;i++){
      const tape=state.kit.tapes[i];tape.visible=false;
      if(i<posts.length-1||i===posts.length-1&&posts.length>=3)
        tapeBetween(tape,posts[i].point,posts[(i+1)%posts.length].point);
    }
    refreshBarriers();
  }
  function begin(call){
    const kit=pool.pop()||makeKit();
    const origin=call.rescuePoint.clone(),door=team.vehicleSide(call.cop,-1);
    const start=safePoint(door,door.y)||safePoint(call.pos,call.pos.y)||door;
    const state={kit,position:call.cop.mesh.position.clone(),door:start.clone(),exitStart:call.cop.mesh.position.clone(),origin,stage:'exit',age:0,yaw:call.cop.mesh.rotation.y,stride:0,index:0,walkTime:0};
    // Keep tape at the scene, with each post on clear ground. If the
    // crime is in a live roadway, move the boundary to the nearest shoulder.
    const center=origin.clone();
    if(Math.hypot(origin.x-call.pos.x,origin.z-call.pos.z)<5){
      const dx=origin.x-call.pos.x,dz=origin.z-call.pos.z;
      if(Math.abs(dx)>Math.abs(dz))center.x=call.pos.x+(Math.sign(dx)||1)*9;
      else center.z=call.pos.z+(Math.sign(dz)||1)*9;
    }
    const streetX=Math.abs(origin.x-call.pos.x)>Math.abs(origin.z-call.pos.z);
    // Sidewalk perimeters are long along the avenue and narrow across it.
    const width=streetX?1.1:2.6,depth=streetX?2.6:1.1;
    for(const [i,[dx,dz]] of [[-width,-depth],[width,-depth],[width,depth],[-width,depth]].entries()){
      const desired=center.clone().add(new THREE.Vector3(dx,0,dz));
      const point=safePoint(desired,origin.y);
      const post=kit.posts[i];post.placed=false;post.root.visible=false;
      post.point.copy(point||center);post.valid=Boolean(point);
      post.root.position.copy(post.point);kit.tapes[i].visible=false;
    }
    for(const [i,e] of kit.evidence.entries()){
      const p=safePoint(origin.clone().add(new THREE.Vector3(Math.cos(i*2.1)*.8,0,Math.sin(i*2.1)*.8)),origin.y);
      e.visible=false;e.valid=Boolean(p);if(p)e.position.copy(p).y+=.08;
    }
    state.scenePoint=safePoint(origin.clone().add(new THREE.Vector3(.85,0,.55)),origin.y)||center;
    state.searchPoints=[state.scenePoint,...kit.posts.filter(p=>p.valid).map(p=>p.point)];
    active.set(call,state);call.sceneStage=state.stage;return state;
  }
  function clearScene(call){
    const state=active.get(call);if(!state)return;
    const {kit}=state;kit.officer.root.visible=false;kit.clipboard.visible=kit.torch.visible=kit.reel.visible=false;
    for(const item of [...kit.posts.map(p=>p.root),...kit.tapes,...kit.evidence])item.visible=false;
    world.releaseWitness?.(call.caller);active.delete(call);pool.push(kit);refreshBarriers();
  }
  function update(call,dt){
    const state=active.get(call)||begin(call),{kit}=state;
    state.age+=dt;let walking=0,kneel=false;
    kit.clipboard.visible=kit.torch.visible=kit.reel.visible=false;
    if(state.stage==='exit'){
      const progress=THREE.MathUtils.smoothstep(state.age,0,.95);
      state.position.copy(state.exitStart).lerp(state.door,progress);
      face(state,state.door);walking=progress>.2?1:0;
      if(state.age>.95)setStage(state,'interview');
    }else if(state.stage==='interview'){
      const witness=world.witnessPosition?.(call.caller);
      if(witness){
        const direction=state.position.clone().sub(witness);direction.y=0;if(direction.lengthSq()<.01)direction.x=1;
        const target=safePoint(witness.clone().addScaledVector(direction.normalize(),1.1),witness.y)||witness;
        if(state.position.distanceTo(witness)>1.6){
          walking=1;move(state,target,dt);
          if(state.age>18){world.releaseWitness?.(call.caller);setStage(state,'tape');state.index=0;}
        }else{
          face(state,witness);world.interviewWitness?.(call.caller,state.position);
          kit.clipboard.visible=true;state.interview=(state.interview||0)+dt;
          if(state.interview>=5||state.age>19){world.releaseWitness?.(call.caller);setStage(state,'tape');state.index=0;}
        }
      }else if(state.age>2){setStage(state,'tape');state.index=0;}
    }else if(state.stage==='tape'){
      const post=kit.posts[state.index];
      if(!post){setStage(state,'investigate');state.index=0;}
      else if(!post.valid){state.index++;state.age=0;}
      else if(state.position.distanceTo(post.point)>.48&&state.age<7.5){walking=1;kit.reel.visible=true;move(state,post.point,dt);}
      else{
        if(state.position.distanceTo(post.point)>1.0){
          // If a bollard or vehicle blocks the last step, use a reachable
          // anchor close to the officer instead of placing through it.
          let anchor=null,best=Infinity;
          for(let k=0;k<12;k++){
            const a=k*Math.PI/6,p=state.position.clone().add(new THREE.Vector3(Math.sin(a)*.82,0,Math.cos(a)*.82));
            p.y=ground(p,state.position.y);
            if(!clear(p,.18)||kit.posts.some(other=>other.placed&&other.point.distanceToSquared(p)<.85**2))continue;
            const score=p.distanceToSquared(post.point);
            if(score<best){best=score;anchor=p;}
          }
          if(!anchor){post.valid=false;state.index++;state.age=state.placeAge=0;return false;}
          post.point.copy(anchor);post.root.position.copy(anchor);
        }
        face(state,post.point);kit.reel.visible=true;
        state.placeAge=(state.placeAge||0)+dt;
        if(state.placeAge>.6){post.placed=true;post.root.visible=true;updateTape(state);state.index++;state.age=state.placeAge=0;}
      }
    }else if(state.stage==='investigate'){
      const target=kit.evidence[state.index];
      if(!target){setStage(state,'footSearch');state.index=0;}
      else if(!target.valid){state.index++;state.age=0;}
      else if(state.position.distanceTo(target.position)>.8&&state.age<6){walking=1;move(state,target.position,dt);}
      else{
        face(state,target.position);kneel=true;kit.torch.visible=true;target.visible=true;
        state.checkAge=(state.checkAge||0)+dt;
        if(state.checkAge>2.5){state.index++;state.age=state.checkAge=0;}
      }
    }else if(state.stage==='footSearch'){
      const target=state.searchPoints[state.index%state.searchPoints.length];
      walking=1;kit.torch.visible=true;
      if(move(state,target,dt)||state.age>3){state.index++;state.age=0;}
      if(state.index>=state.searchPoints.length){setStage(state,'collect');state.index=0;}
    }else if(state.stage==='collect'){
      const post=kit.posts[state.index];
      if(!post){setStage(state,'return');}
      else if(!post.placed){state.index++;state.age=0;}
      else if(state.position.distanceTo(post.point)>.5&&state.age<6){walking=1;move(state,post.point,dt);}
      else{post.placed=false;post.root.visible=false;updateTape(state);state.index++;state.age=0;}
    }else if(state.stage==='return'){
      const door=team.vehicleSide(call.cop,-1);
      const target=safePoint(door,door.y)||state.door;
      walking=1;
      if(move(state,target,dt)||state.age>12){clearScene(call);call.sceneStage='search';return true;}
    }
    team.poseOfficer(kit.officer,state.position,state.yaw,state.stride,walking,kneel,false);
    if(kit.clipboard.visible){
      kit.officer.arms[0].rotation.x=-1.0;kit.officer.arms[1].rotation.x=-1.12+.18*Math.sin(state.age*6);
    }
    if(kit.reel.visible){kit.officer.arms[1].rotation.x=-.8+.22*Math.sin(state.age*4);}
    if(kit.torch.visible){kit.officer.arms[1].rotation.x=kneel?-1.35:-.6+.20*Math.sin(state.age*3);}
    call.sceneStage=state.stage;return false;
  }
  function reset(){for(const call of [...active.keys()])clearScene(call);}
  return {update,clear:clearScene,reset,get positions(){return [...active.values()].map(s=>s.position);},
    get bounds(){return scene.userData.crimeSceneBarriers||[];}};
}
