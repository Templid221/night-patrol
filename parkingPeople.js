import {stepGait,gaitState} from './npcMotion.js?v=112';
// Small reusable articulated passenger rigs. Ambient street crowds continue
// to render as instances; only passengers close to a parking event use joints.
export function createParkingPeople(scene){
  const sphere=new THREE.SphereGeometry(1,10,8),box=new THREE.BoxGeometry(),capsule=new THREE.CylinderGeometry(.1,.09,1,8);
  const coats=[0x5b463a,0x324767,0x834141,0x356057,0xb2a28d,0x544456];
  const skins=[0xc68663,0xe4b796,0x915940,0x764634,0xefc2aa];
  const materials=new Map(),actors=[];
  function mat(color){
    if(!materials.has(color))materials.set(color,new THREE.MeshStandardMaterial({color,roughness:.84}));
    return materials.get(color);
  }
  function part(root,color,x,y,z,sx,sy,sz,geometry=sphere){
    const mesh=new THREE.Mesh(geometry,mat(color));mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);root.add(mesh);return mesh;
  }
  function actor(){
    const root=new THREE.Group(),hips=new THREE.Group(),torso=new THREE.Group(),arms=[],legs=[];
    root.add(hips);hips.add(torso);scene.add(root);root.visible=false;
    const jacket=part(torso,coats[0],0,.27,0,.25,.36,.17);
    const head=part(torso,skins[0],0,.79,.01,.15,.19,.15);
    const hair=part(torso,0x27201e,0,.89,-.025,.153,.12,.153);
    part(hips,0x222633,0,0,0,.22,.14,.16);
    const sleeves=[],hands=[];
    for(const side of [-1,1]){
      const arm=new THREE.Group(),elbow=new THREE.Group();
      arm.position.set(side*.29,.48,0);torso.add(arm);
      sleeves.push(part(arm,coats[0],0,-.15,0,.9,.31,.9,capsule));elbow.position.y=-.30;arm.add(elbow);
      sleeves.push(part(elbow,coats[0],0,-.14,.015,.75,.28,.75,capsule));
      hands.push(part(elbow,skins[0],0,-.31,.025,.066,.09,.055));arms.push({arm,elbow});
      const leg=new THREE.Group(),knee=new THREE.Group(),foot=new THREE.Group();
      leg.position.set(side*.115,-.05,0);hips.add(leg);
      part(leg,0x232735,0,-.20,0,1.05,.42,1.05,capsule);
      knee.position.y=-.41;leg.add(knee);
      part(knee,0x232735,0,-.17,0,.90,.35,.9,capsule);
      foot.position.y=-.36;knee.add(foot);
      part(foot,0x15191f,0,0,.055,.16,.12,.27,box);
      legs.push({leg,knee,foot});
    }
    return {root,hips,torso,jacket,head,hair,sleeves,hands,arms,legs};
  }
  let used=0;
  function begin(){used=0;}
  const contact=new THREE.Vector3();
  function draw(p,time,detail,raining,dt,key){
    const a=actors[used]||(actors[used]=actor());used++;
    const skin=mat(skins[p.id%skins.length]),coat=mat(coats[p.id%coats.length]);
    a.jacket.material=coat;a.head.material=skin;a.sleeves.forEach(m=>m.material=coat);a.hands.forEach(m=>m.material=skin);
    a.root.visible=true;a.root.position.set(p.x,p.y,p.z);a.root.rotation.set(0,p.yaw,0);
    const seat=p.seat||0,reach=p.reach||0;
    if(a.key!==key){a.key=key;a.gait=gaitState(p.id);}
    const gait=stepGait(a.gait,dt,p.x,p.y,p.z,p.yaw,'adult',1,1,0,seat,.115);
    a.hips.position.y=.87-.50*seat+gait.bob*(1-seat);
    a.torso.rotation.set(.40*seat+.17*reach+gait.lean*(1-seat),gait.twist,-.12*seat+gait.bank*(1-seat));
    for(let i=0;i<2;i++){
      const f=gait.feet[i],stride=-f.arm;
      const {leg,knee,foot}=a.legs[i],{arm,elbow}=a.arms[i];
      leg.rotation.set(f.thigh*(1-seat)-1.10*seat,0,f.roll*(1-seat));
      knee.rotation.x=f.knee*(1-seat)+1.32*seat;
      foot.rotation.set((f.pitch-leg.rotation.x-knee.rotation.x)*(1-seat),
        (f.poseYaw-p.yaw)*(1-seat),-f.roll*(1-seat));
      arm.rotation.x=.36*stride*(1-seat)-1.05*reach*(i===0?1:.22)-.20*seat;
      arm.rotation.z=(i===0?1:-1)*.13;
      elbow.rotation.x=-.15-.78*reach*(i===0?1:.22)-.45*seat;
    }
    if(seat<.02&&reach<.45){
      a.head.getWorldPosition(contact);
      detail.face(contact.x,contact.y,contact.z,p.yaw,p.id,skins[p.id%skins.length]);
      if(raining){
        a.arms[1].arm.rotation.set(-.32,0,0);
        a.arms[1].elbow.rotation.x=-1.78;
        a.hands[1].getWorldPosition(contact);
        detail.umbrella(contact.x,contact.y,contact.z,p.yaw,p.id,time);
      }
    }
  }
  function end(){for(let i=used;i<actors.length;i++)actors[i].root.visible=false;}
  return {begin,draw,end};
}
