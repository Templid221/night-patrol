// A short, in-engine opening sequence. It borrows the selected hero model
// and returns it to the regular loadout when the director finishes.
import {spin} from './fleetModels.js?v=35';
export function createIntro(scene,camera,role,ride,poseHero,onFinish){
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
    else piece(root,0x22212a,0,1.99,0,0.43,0.12,0.43,clothing);
    if(police){
      piece(root,0xdbc877,-0.15,1.39,0.21,0.11,0.14,0.045);
      piece(root,0x101a27,0,0.86,0,0.63,0.13,0.43);
    }
    const arms=[],legs=[];
    for(const s of [-1,1]){
      const arm=new THREE.Group();arm.position.set(s*0.4,1.49,0);root.add(arm);
      piece(arm,coat,0,-0.3,0,0.21,0.59,0.21,clothing);
      piece(arm,0xb98666,0,-0.6,0,0.14,0.13,0.16,sphere);arms.push(arm);
      const leg=new THREE.Group();leg.position.set(s*0.16,0.88,0);root.add(leg);
      piece(leg,0x20232b,0,-0.39,0,0.26,0.77,0.29,clothing);
      piece(leg,0x14161c,0,-0.78,0.1,0.27,0.18,0.43);legs.push(leg);
    }
    return {root,arms,legs};
  }
  function actorPose(actor,x,z,yaw,speed,t){
    actor.root.position.set(x,0,z);
    actor.root.rotation.set(0,yaw,0);
    const swing=Math.sin(t*11)*Math.min(0.8,speed/8);
    actor.arms.forEach((arm,i)=>arm.rotation.x=(i?1:-1)*swing);
    actor.legs.forEach((leg,i)=>leg.rotation.x=(i?-1:1)*swing);
    actor.root.position.y+=Math.abs(swing)*0.06;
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
  const heroPos=new THREE.Vector3(),target=new THREE.Vector3();
  const ease=(t,a,b)=>THREE.MathUtils.smoothstep(t,a,b);
  let active=true,elapsed=0,waiting=0;
  title.textContent='NIGHT PATROL';
  subtitle.textContent='Gotham City · After midnight';
  function finish(){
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
    if((!ready || !arrived) && waiting<8){waiting+=dt;return true;}
    elapsed+=dt;
    const t=elapsed-3.4;
    const stop=role==='joker'?-15:-24;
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
    const isJoker=role==='joker';
    if(t>=13){finish();return false;}
    overlay.classList.add('playing');
    title.classList.toggle('intro-faded',t>1.1);
    const theft=ease(t,0.7,2.1);
    const escape=ease(t,2.2,7.3);
    const chaseX=-15+36*escape;
    const running=t>2.2&&t<7.3;
    const grabHeading=Math.PI-Math.PI/2*ease(t,1.65,2.2);
    const catchX=-24+43*ease(t,2.6,7.6);
    const copX=-24+32*ease(t,2.6,8.0);
    if(isJoker){
      thief.root.visible=false;
      actorPose(guard,copX,0.2,Math.PI/2,t>2.6&&t<8?6:0,t);
      actorPose(partner,copX-3,0.8,Math.PI/2,t>2.6&&t<8?6:0,t+0.2);
      const hx=chaseX;
      const hz=0.6-10*ease(t,7.3,9.5);
      heroPos.copy(origin).add(new THREE.Vector3(hx,0,hz));
      const hand=poseHero(heroPos,t>9.5?Math.PI/2:t>7.3?Math.PI:grabHeading,
        running||t>7.3&&t<9.5?8:0,t>9.5?'laugh':theft>0&&t<2.2?'grab':null,t,dt);
      if(hand) stage.worldToLocal(bag.position.copy(hand)).y-=0.12;
      else bag.position.set(hx+0.5,0.85,hz);
      subtitle.textContent=t<2.2?'“Something for the road…”':t<8?'GCPD · Suspect fleeing on foot':t<9.5?'Suspect lost.': '“Ha ha ha!”';
    }else{
      actorPose(thief,chaseX,0.4,grabHeading,running?7:0,t);
      thief.arms[0].rotation.x=t<2.2?-1.35:-0.9;
      actorPose(guard,17.2,2.5,-Math.PI/2,0,t);
      actorPose(partner,16,3.6,-Math.PI/2,0,t);
      guard.root.visible=partner.root.visible=t>7.7;
      const down=ease(t,7.6,8.35);
      thief.root.rotation.z=down*1.35;
      thief.root.position.y-=down*0.28;
      if(t>9.5){
        actorPose(thief,21,0.4,Math.PI/2,0,t);
        thief.root.position.y=-0.38;
        thief.legs.forEach(leg=>leg.rotation.x=-1.2);
        thief.arms.forEach(arm=>arm.rotation.x=1.1);
        guard.root.position.set(21.4,0,0.8);
        guard.arms[0].rotation.x=-1.2;
        cuffs.visible=true;
        cuffs.position.set(21.2,0.82,0.57);
        cuffs.rotation.y=Math.PI/2;
      }
      heroPos.copy(origin).add(new THREE.Vector3(catchX,0,0.3));
      poseHero(heroPos,Math.PI/2,t>2.6&&t<7.6?9:0,t>7.35&&t<8.4?'takedown':t>9.5?'arrest':null,t,dt);
      if(t<7.6){
        thief.arms[0].updateWorldMatrix(true,false);
        stage.worldToLocal(thief.arms[0].localToWorld(bag.position.set(0,-0.63,0))).y-=0.15;
      }else bag.position.set(chaseX+0.45,0.22,0.55);
      subtitle.textContent=t<2.2?'A robbery in Old Gotham.':t<7.4?'Batman is in pursuit.':t<9.5?'Suspect apprehended.': 'GCPD · Evidence recovered.';
    }
    if(t<2.15)bag.position.set(-15+theft*0.45,1.35-theft*0.5,-0.8+theft*1.5);
    car.position.set(-26+39*ease(t,4.1,7.7),-0.4,8.4);
    red.visible=Math.floor(t*8)%2===0;blue.visible=!red.visible;
    lamp.color.setHex(red.visible?0xff2820:0x285cff);
    // Three shots: the stolen item, profile tracking, and arrest/escape.
    if(t<2.2){
      target.copy(origin).add(new THREE.Vector3(-15,1.45,0));
      camera.position.copy(target).add(new THREE.Vector3(-4+2*ease(t,0,2.2),1.35,7.0));
    }else if(t<7.7){
      target.copy(origin).add(new THREE.Vector3(chaseX-5.0,1.4,0));
      camera.position.copy(target).add(new THREE.Vector3(2.6,1.55,12.0));
    }else{
      target.copy(heroPos).add(new THREE.Vector3(isJoker?0:1,1.45,0));
      camera.position.copy(target).add(new THREE.Vector3(isJoker?5:3.2,1.35,isJoker?3.8:6.6));
    }
    camera.filmOffset=0;camera.fov=62;camera.updateProjectionMatrix();camera.lookAt(target);
    return true;
  }
  return {update,finish,get active(){return active;},get waiting(){return elapsed===0;}};
}
