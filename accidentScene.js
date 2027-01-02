import {makeLeg,registerActor} from './npcMotion.js?v=112';
import {createTrafficControl} from './trafficControl.js?v=109';
// One reusable response team and stretcher, shared by all accident calls.
export function createAccidentScene(scene){
  const box=new THREE.BoxGeometry(),sphere=new THREE.SphereGeometry(1,9,7);
  const mats=new Map();
  function part(root,color,x,y,z,w,h,d,geo=box){
    if(!mats.has(color))mats.set(color,new THREE.MeshStandardMaterial({color,roughness:.8}));
    const m=new THREE.Mesh(geo,mats.get(color));m.position.set(x,y,z);m.scale.set(w,h,d);root.add(m);return m;
  }
  function person(color,medical=false){
    const root=new THREE.Group(),arms=[],legs=[];
    part(root,color,0,1.16,0,.46,.65,.32);
    part(root,0x191e25,0,.8,0,.45,.12,.34);
    part(root,0xbc8868,0,1.68,0,.16,.2,.15,sphere);
    part(root,medical?0x203d42:0x142441,0,1.86,0,.32,.12,.34);
    part(root,medical?0xeff9dd:0xebba55,.1,1.34,.17,.12,.12,.035);
    for(const side of [-1,1]){
      const arm=new THREE.Group();arm.position.set(side*.29,1.43,0);root.add(arm);
      part(arm,color,0,-.26,0,.14,.53,.15);part(arm,0xbc8868,0,-.55,0,.12,.12,.13);
      if(medical)part(arm,0xd8e8b6,0,-.3,0,.15,.065,.16);
      arms.push(arm);
      legs.push(makeLeg(part,root,side,0x202832,0x13191f,.125));
    }
    if(medical){
      part(root,0xffffff,0,1.19,-.17,.22,.22,.04);
      part(root,0xc9343c,0,1.19,-.195,.065,.17,.02);
      part(root,0xc9343c,0,1.19,-.195,.17,.065,.02);
    }
    scene.add(root);root.visible=false;
    const actor={root,arms,legs};
    return color===0x6d4340?actor:registerActor(scene,actor,medical?'medic':'police');
  }
  const officer=person(0x193752),medics=[person(0x1e6062,true),person(0x1e6062,true)];
  const defaultPatient=person(0x6d4340);
  const stretcher=new THREE.Group();scene.add(stretcher);
  part(stretcher,0xb4bac0,0,.46,0,.75,.10,2.05);
  part(stretcher,0xd7ca9e,0,.54,0,.65,.12,1.84);
  for(const s of [-1,1]){
    part(stretcher,0x929ca3,s*.35,.3,0,.075,.35,1.9);
    for(const z of [-.7,.7])part(stretcher,0x1e2529,s*.35,.1,z,.16,.16,.16,sphere);
  }
  // The actual patient model rides on the stretcher from scene to hospital.
  const center=new THREE.Vector3(),casualty=new THREE.Vector3(),rear=new THREE.Vector3(),door=new THREE.Vector3();
  function pose(actor,p,yaw,phase,walking=0,kneel=false,carry=false){
    const {root,arms}=actor;root.visible=true;root.position.copy(p);
    root.rotation.set(0,yaw,0);
    actor.kneel=kneel;actor.reach=kneel?.22:0;actor.swing=walking&&!carry&&!kneel;
    for(let i=0;i<2;i++){
      arms[i].rotation.set(carry?-.32:kneel?-1.03:0,0,0);
    }
  }
  function atVehicle(unit,side=1,behind=0){
    const p=unit.mesh.position,yaw=unit.mesh.rotation.y;
    return new THREE.Vector3(p.x+Math.sin(yaw)*side*(unit.halfD+.8)-Math.cos(yaw)*behind,
      p.y,p.z+Math.cos(yaw)*side*(unit.halfD+.8)+Math.sin(yaw)*behind);
  }
  function patientAt(p,yaw,loaded,call){
    const patient=call.patient||defaultPatient;
    patient.root.visible=true;patient.root.position.copy(p);
    patient.root.position.y+=loaded ? .62 : .24;
    patient.root.position.x-=Math.sin(yaw)*.9;patient.root.position.z-=Math.cos(yaw)*.9;
    patient.root.rotation.set(Math.PI/2,yaw,0,'YXZ');
    if(call.kind==='hostage'&&!loaded){patient.root.position.copy(p);patient.root.rotation.set(0,yaw,0);patient.root.scale.set(1,.8,1);}else patient.root.scale.setScalar(1);
    patient.arms.forEach(a=>a.rotation.x=0);patient.legs.forEach(a=>a.rotation.x=0);
  }
  function hide(){officer.root.visible=defaultPatient.root.visible=stretcher.visible=false;medics.forEach(m=>m.root.visible=false);}
  function begin(call){
    const vehicle=call.other;
    casualty.copy(call.rescuePoint|| (vehicle?atVehicle(vehicle,1,.3):call.pos));if(!call.rescuePoint)casualty.y=vehicle?.mesh.position.y??Math.max(0,call.pos.y-.45);
    call.casualty=casualty.clone();
  }
  function update(call,ambulance,hospital,dt){
    hide();if(!call)return;if(call.patient)call.patient.root.visible=false;
    const t=call.onScene||0,loc=call.casualty;
    if(call.kind!=='witness' && call.cop && call.cop.mesh.visible && call.cop.mesh.position.distanceTo(call.pos)<20 && call.phase!=='unload' && call.phase!=='transport'){
      call.investigate=(call.investigate||0)+dt;
      const start=atVehicle(call.cop,-1);
      // Check the casualty until the stretcher team arrives, then clear their path.
      const handoff=call.phase==='treat'?THREE.MathUtils.smoothstep(t,1,3.5):0;
      const progress=THREE.MathUtils.smoothstep(call.investigate,0,3)*(1-handoff);
      const target=loc.clone().add(new THREE.Vector3(-.88,0,.25));
      const p=start.clone().lerp(target,progress);
      const assisting=progress>.97;
      pose(officer,p,Math.atan2(loc.x-p.x,loc.z-p.z),call.investigate,assisting?0:1,assisting);
      if(assisting){
        officer.reach=.35+.05*Math.sin(call.investigate*3);
        officer.arms[0].rotation.x=-1.35+.13*Math.sin(call.investigate*3);
        officer.arms[1].rotation.x=-1.18;
      }
      if(handoff===1)officer.root.visible=false;
    }
    if(call.phase==='transport')return;
    rear.copy(atVehicle(ambulance,0,ambulance.halfW+.9));
    if(call.phase==='unload'){
      const progress=Math.min(1,call.unloadTime/(call.unloadDuration||7));
      center.copy(rear).lerp(hospital,progress);
      stretcher.visible=true;stretcher.position.copy(center);
      stretcher.rotation.y=Math.atan2(hospital.x-rear.x,hospital.z-rear.z);
      patientAt(center,stretcher.rotation.y,true,call);
      medics.forEach((m,i)=>{
        const side=i?.78:-.78,yaw=stretcher.rotation.y;
        door.copy(center);door.x+=Math.cos(yaw)*side;door.z-=Math.sin(yaw)*side;
        pose(m,door,yaw,call.unloadTime,1,false,true);
        m.arms[1-i].rotation.z=-Math.sign(side)*.27;
      });
      return;
    }
    if(call.kind!=='witness'||call.phase!=='respond')patientAt(loc,0,false,call);
    if(call.phase!=='treat')return;
    const progress=t<4?Math.min(1,t/4):t<10?1:Math.max(0,1-(t-10)/5);
    center.copy(rear).lerp(loc,progress);
    const carrying=t>=10;
    const heading=Math.atan2(loc.x-rear.x,loc.z-rear.z)+(carrying?Math.PI:0);
    medics.forEach((m,i)=>{
      const side=i?.78:-.78;
      const approach=heading-(carrying?Math.PI:0);
      door.copy(center);door.x+=Math.cos(approach)*side;door.z-=Math.sin(approach)*side;
      const turn=THREE.MathUtils.smoothstep(t,3.65,4.35)+THREE.MathUtils.smoothstep(t,9.55,10.25);
      pose(m,door,approach-Math.sign(side)*turn*Math.PI/2,t,t<4||carrying?1:0,t>=4&&t<10,carrying);
      if(carrying)m.arms[i].rotation.z=Math.sign(side)*.27;
    });
    stretcher.visible=true;stretcher.position.copy(center);stretcher.rotation.y=heading;
    if(carrying)patientAt(center,heading,true,call);
  }
  return {begin,update,hide,createOfficer:()=>person(0x193752),poseOfficer:pose,vehicleSide:atVehicle,control:createTrafficControl(scene,person,pose,atVehicle)};
}
