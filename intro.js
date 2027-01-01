import {makeLeg,registerActor,animateActors} from './npcMotion.js?v=112';
// A short, in-engine opening sequence. It borrows the selected hero model
// and returns it to the regular loadout when the director finishes.
import {spin} from './fleetModels.js?v=107';
export function createIntro(scene,camera,role,ride,poseHero,dissolve,sound,onFinish){
  let arrived=false;
  ride.ready.then(()=>arrived=true);
  const start=ride.mesh.position.clone();
  const overlay=document.getElementById('opening');
  const subtitle=document.getElementById('openingCaption');
  const title=document.getElementById('openingTitle');
  const skip=document.getElementById('skipOpening');
  const stage=new THREE.Group();
  scene.add(stage);
  const origin=new THREE.Vector3(-58,0.42,20.2);
  stage.position.copy(origin);
  const box=new THREE.BoxGeometry(), sphere=new THREE.SphereGeometry(1,12,8);
  const clothing=new THREE.CylinderGeometry(0.46,0.5,1,10);
  const materials=new Map();
  function piece(parent,color,x,y,z,w,h,d,geometry=box,emissive=false){
    const key=color+':'+emissive;
    if(!materials.has(key))materials.set(key,emissive?new THREE.MeshBasicMaterial({color}):new THREE.MeshStandardMaterial({color,roughness:0.75}));
    const mesh=new THREE.Mesh(geometry,materials.get(key));
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);
    return mesh;
  }
  function person(coat,police=false){
    const root=new THREE.Group();stage.add(root);
    piece(root,coat,0,1.19,0,0.66,0.76,0.41,clothing);
    piece(root,0x25242c,0,0.91,0,0.64,0.12,0.41,clothing);
    piece(root,0xb98666,0,1.82,0,0.23,0.26,0.23,sphere);
    piece(root,0x181b25,0,2.03,0,0.51,0.13,0.52,clothing);
    for(const side of [-1,1])piece(root,0x25242c,side*0.085,1.86,0.21,0.027,0.018,0.019,sphere);
    if(police)piece(root,0x121b26,0,1.99,0.19,0.46,0.045,0.32);
    else {
      piece(root,0x22212a,0,1.99,0,.5,.12,.5,clothing);
      piece(root,0x17141b,0,1.72,.035,.25,.12,.225,sphere);
      piece(root,0x201e27,0,1.25,.19,.095,.87,.05).rotation.z=-.62;
    }
    if(police){
      piece(root,0xdbc877,-0.15,1.39,0.21,0.11,0.14,0.045);
      piece(root,0x101a27,0,0.86,0,0.63,0.13,0.43);
    }
    const arms=[],legs=[];
    for(const s of [-1,1]){
      const arm=new THREE.Group();arm.position.set(s*0.4,1.49,0);root.add(arm);
      piece(arm,coat,0,-0.3,0,0.21,0.59,0.21,clothing);
      piece(arm,0xb98666,0,-0.6,0,0.14,0.13,0.16,sphere);arms.push(arm);
      legs.push(makeLeg(piece,root,s,0x20232b,0x14161c,.16));
    }
    return registerActor(stage,{root,arms,legs,busyArm:police?null:0},police?'police':'criminal');
  }
  function actorPose(actor,x,z,yaw,speed,t){
    actor.root.position.set(x,0,z);
    actor.root.rotation.set(0,yaw,0);
    actor.swing=speed>0;
  }
  const thief=person(0x784035),guard=person(0x193656,true),partner=person(0x193656,true);
  const cuffs=new THREE.Group();
  const cuffGeo=new THREE.TorusGeometry(0.105,0.025,6,16);
  piece(cuffs,0xb8c3cd,-0.18,0,0,1,1,1,cuffGeo);
  piece(cuffs,0xb8c3cd,0.18,0,0,1,1,1,cuffGeo);
  piece(cuffs,0xb8c3cd,0,0,0,0.23,0.045,0.045);
  cuffs.visible=false;stage.add(cuffs);
  const bag=piece(stage,0xa97736,0,0.83,0,0.48,0.55,0.32);
  piece(bag,0x241d18,0,0.57,0,0.46,0.08,0.55);
  for(const side of [-1,1])piece(bag,0x372118,side*.32,0,0,.09,1.02,1.03);
  piece(bag,0xffcc65,0,.15,.52,.19,.14,.08,box,true);
  // A sidewalk display at the shop entrance, with a bright readable sign.
  piece(stage,0x2d2325,-15,0.55,-0.92,2.7,1.1,0.78);
  piece(stage,0xe3ac58,-15,1.12,-0.92,2.8,0.07,0.86);
  const sign=document.createElement('canvas');sign.width=512;sign.height=128;
  const ctx=sign.getContext('2d');ctx.fillStyle='#22171c';ctx.fillRect(0,0,512,128);
  ctx.strokeStyle='#edaf60';ctx.lineWidth=6;ctx.strokeRect(7,7,498,114);
  ctx.fillStyle='#ffd5a0';ctx.textAlign='center';ctx.font='bold 54px Georgia';
  ctx.fillText('PAWN & GOLD',256,84);
  const signMap=new THREE.CanvasTexture(sign);
  const signMesh=new THREE.Mesh(new THREE.PlaneGeometry(4.2,1),new THREE.MeshBasicMaterial({map:signMap}));
  signMesh.position.set(-15,3.4,-0.72);stage.add(signMesh);
  const car=new THREE.Group();stage.add(car);
  piece(car,0x111d36,0,0.63,0,4.7,0.84,1.95);
  piece(car,0x293a51,-0.4,1.28,0,2.25,0.6,1.72);
  for(const x of [-1.45,1.45])for(const z of [-1,1])
    piece(car,0x10141a,x,0.36,z,0.72,0.72,0.28,sphere);
  const red=piece(car,0xff2418,0,1.7,-0.45,0.37,0.14,0.7,box,true);
  const blue=piece(car,0x255cff,0,1.7,0.45,0.37,0.14,0.7,box,true);
  const lamp=new THREE.PointLight(0x336dff,2.5,12);car.add(lamp);lamp.position.y=2;
  const isJoker=role==='joker';
  const release=new THREE.Vector3();
  const burst=new THREE.Group();
  stage.add(burst);burst.visible=false;burst.position.set(16.6,.1,-.2);
  const tint=isJoker?0xff469c:0x8cecff;
  const ring=new THREE.Mesh(new THREE.RingGeometry(.96,1,64),
    new THREE.MeshBasicMaterial({color:tint,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
  ring.rotation.x=-Math.PI/2;burst.add(ring);
  const shards=Array.from({length:36},(_,i)=>{
    const spark=piece(burst,i%3?tint:0xfff4cf,0,0,0,.035,.24,.035,box,true);
    spark.rotation.set(0,-i*2.4,-1.1,'YXZ');
    return spark;
  });
  const heroPos=new THREE.Vector3(),target=new THREE.Vector3();
  const ease=(t,a,b)=>THREE.MathUtils.smoothstep(t,a,b);
  let active=true,elapsed=0,waiting=0;
  title.textContent='NIGHT PATROL';
  subtitle.textContent='Gotham City · After midnight';
  let ending=false;
  function finish(){
    if(ending)return;
    ending=true;
    dissolve(cleanup);
  }
  function cleanup(){
    if(!active)return;
    active=false;ride.mesh.position.copy(start);
    scene.remove(stage);
    const geometry=new Set(),mats=new Set();
    stage.traverse(o=>{if(o.isMesh){geometry.add(o.geometry);mats.add(o.material);}});
    geometry.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());signMap.dispose();
    overlay.hidden=true;skip.removeEventListener('click',finish);onFinish();
  }
  skip.addEventListener('click',finish);
  function update(dt,ready){
    if(!active)return false;
    if(ending)return true;
    if((!ready || !arrived) && waiting<8){waiting+=dt;return true;}
    elapsed+=dt;
    const t=elapsed-3.4;
    const stop=-24;
    title.classList.toggle('intro-faded',t>-.75);
    if(t<0){
      overlay.classList.add('playing');
      const roll=ease(elapsed,-0.4,2.4),exit=ease(elapsed,2.18,3.4);
      const p=ride.mesh.position,x=origin.x+stop-28*(1-roll);
      if(elapsed>dt)spin(ride.mesh,x-p.x);
      p.set(x,0,origin.z+3.7);
      heroPos.set(x,0.42-3.5*(1-ease(exit,0,0.55)),p.z-3.25*exit);
      poseHero(heroPos,Math.PI/2,exit*3,null,elapsed,dt);
      target.copy(p);target.y+=1.2;
      camera.position.copy(target).add(new THREE.Vector3(7-roll*3,1.1+exit,6.5));
      camera.lookAt(target);camera.fov=59;camera.updateProjectionMatrix();
      subtitle.textContent=ride.model.toUpperCase()+' · OLD GOTHAM';
      return true;
    }
    if(t>=11.4){finish();return true;}
    const theft=ease(t,.6,2);
    const flight=THREE.MathUtils.clamp((t-5.55)/1.42,0,1);
    const age=t-6.97;
    const impact=ease(age,0,.38);
    const recover=ease(age,.62,1.45);
    const escape=isJoker?ease(age,1.35,3.3):0;
    const chase=ease(t,2.1,7.15);
    const x=-15+32.8*chase;
    const hx=-24+40.35*ease(t,2.45,7.42)+escape*6;
    const hz=.45-.65*chase+escape*4.3;
    const curb=-.42*ease(hz,.6,1.1);
    const anticipation=ease(t,5.26,5.55)*(1-ease(flight,0,.18));
    const bend=anticipation*.72+ease(flight,.87,1)*(1-ease(age,.12,.74));
    const strike=ease(flight,.76,.99)*(1-ease(age,.3,isJoker?1.6:.78));
    const laugh=isJoker?ease(age,3,3.45):0;
    if(t-dt<5.55&&t>=5.55)sound('flip');
    if(age>=0&&age<dt)sound('collision');
    heroPos.set(hx,curb+4*3.15*flight*(1-flight),hz).add(origin);
    // Differentiate the eased paths so cadence follows actual travel speed.
    const runPhase=THREE.MathUtils.clamp((t-2.45)/4.97,0,1);
    const exitPhase=isJoker?THREE.MathUtils.clamp((age-1.35)/1.95,0,1):0;
    const run=40.35/4.97*6*runPhase*(1-runPhase)*(1-ease(t,5.4,5.9));
    const dash=Math.hypot(6,4.3)/1.95*6*exitPhase*(1-exitPhase);
    const hand=poseHero(heroPos,Math.PI/2-.72*escape,run+dash,
      {flight,bend,strike,laugh},t,dt);

    // The wave knocks the thief forward, then he drops to his knees.
    actorPose(thief,x+1.15*impact,-.24,Math.PI-Math.PI/2*ease(t,1.6,2.12),t>2.1&&age<0?7:0,t);
    thief.root.position.y=.42*Math.sin(Math.PI*impact);
    thief.reach=.7*impact*(1-recover);
    thief.kneel=age>.37;
    thief.arms[0].rotation.x=-1.35+.52*theft+1.72*impact;
    if(age>0)thief.arms[1].rotation.x=.88*impact;
    const arrival=ease(age,isJoker?1.6:.12,isJoker?3.65:2.1);
    guard.root.visible=partner.root.visible=age>0;
    actorPose(guard,21-2.84*arrival,5.5-5.58*arrival,3.58-1.8*ease(arrival,.75,1),arrival<1?5:0,t);
    actorPose(partner,11+3*arrival,6-4.2*arrival,2.26,arrival<1?4:0,t);
    guard.root.position.y=-.42*ease(guard.root.position.z,.6,1.1);
    partner.root.position.y=-.42;
    if(arrival===1){
      guard.arms[0].rotation.x=-.62;
      guard.arms[1].rotation.x=-.62;
      cuffs.visible=true;
      cuffs.position.set(18.58,.73,-.24);
      cuffs.rotation.y=Math.PI/2;
    }
    animateActors(stage,dt);
    if(age<0){
      stage.worldToLocal(thief.arms[0].localToWorld(bag.position.set(0,-.63,0))).y-=.15;
      bag.position.lerp(target.set(-15,1.4,-.8),1-theft);
      release.copy(bag.position);
    }else{
      const u=THREE.MathUtils.clamp(age/.86,0,1);
      if(isJoker&&hand)stage.worldToLocal(target.copy(hand)).y-=.31;
      else target.set(17.35,.28,.34);
      bag.position.lerpVectors(release,target,u);
      bag.position.y+=6*u*(1-u);
      bag.rotation.z=Math.PI*2*ease(u,0,1);
    }
    burst.visible=age>=0&&age<1;
    if(burst.visible){
      const r=1-(1-age)**3;
      ring.scale.setScalar(.12+4*r);
      ring.material.opacity=.86*(1-age)**2;
      for(const [i,spark] of shards.entries()){
        const a=i*2.4,d=r*(1.5+i%6*.5);
        spark.position.set(Math.cos(a)*d,age*(3+i%5)*(1-age),Math.sin(a)*d);
        spark.scale.y=.24*(1-age);
      }
    }
    car.position.set(-26+41*ease(t,4.1,7.7),-.4,8.4);
    red.visible=Math.floor(t*8)%2===0;blue.visible=!red.visible;
    lamp.color.setHex(red.visible?0xff2820:0x285cff);
    lamp.intensity=2.5+22*Math.exp(-Math.abs(age)*7);
    subtitle.textContent=t<2.1?'Old Gotham  /  Pawn & Gold':age<0?'Dispatch  /  Robbery in progress':
      isJoker?'Joker  /  “Finders keepers.”':'GCPD  /  Suspect in custody';
    // Track both runners, drop below the leap, then arc around the recovery.
    if(t<2.1){
      target.set(-15,1.7,0).add(origin);
      camera.position.set(-3+2*theft,.35,5.6).add(target);
    }else if(t<5.25){
      target.set((hx+x)/2,1.5,0).add(origin);
      camera.position.set(2,1.2,Math.max(8,x-hx+1)).add(target);
    }else{
      const arc=ease(age,.48,4.4);
      const shake=age>0?.16*Math.sin(age*62)*Math.exp(-age*5):0;
      target.set(hx+(x-hx)*(.45-.45*escape),curb+1.55+1.23*Math.sin(Math.PI*flight)+shake,hz).add(origin);
      camera.position.set(1+3.2*arc,-.76+1.2*arc,8-3.6*arc).add(target);
    }
    camera.fov=55+5*Math.sin(Math.PI*flight);
    camera.updateProjectionMatrix();camera.lookAt(target);
    return true;
  }
  return {update,finish,get active(){return active;},get waiting(){return elapsed===0;}};
}
