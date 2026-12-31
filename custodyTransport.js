import {registerActor} from './npcMotion.js?v=107';
// A bounded fleet of reusable prisoner-transport cruisers; prisoners are
// detached from the mission actor pool so a new crime cannot erase them.
export function createCustodyTransport(world,{reserveUnit,patrol,nearest,drive,roadY,jail,returnToStation}){
  const {scene,fleet}=world,queue=[],units=[];
  const offset=new THREE.Vector3(),door=new THREE.Vector3();
  const jailRoad=new THREE.Vector3(jail.x+29,0,jail.z+29),entrance=new THREE.Vector3(jail.x,.42,jail.z+14);
  for(let i=0;i<2;i++){
    const unit=reserveUnit(patrol);unit.serviceOnly=true;unit.district=true;unit.model='GCPD Prisoner Transport';unit.mesh.visible=false;fleet.push(unit);units.push(unit);
  }
  function cloneActor(actor){
    const root=actor.root.clone(true);root.visible=true;scene.add(root);
    return registerActor(scene,{root,arms:actor.arms.map(a=>root.children[actor.root.children.indexOf(a)]),legs:actor.legs.map(a=>root.children[actor.root.children.indexOf(a)])},actor.police?'police':'criminal');
  }
  function atDoor(unit){const p=unit.mesh.position,y=unit.mesh.rotation.y;return door.set(p.x+Math.sin(y)*(unit.halfD+.65)-Math.cos(y)*.75,p.y,p.z+Math.cos(y)*(unit.halfD+.65)+Math.sin(y)*.75);}
  function pose(actor,p,yaw,age,walking){
    actor.root.visible=true;actor.root.position.copy(p);actor.root.rotation.set(0,yaw,0);actor.root.scale.setScalar(1);
    actor.swing=walking&&!actor.restrained;
    actor.arms.forEach((arm,i)=>arm.rotation.x=actor.restrained ? .72 : walking?Math.sin(age*8+i*Math.PI)*-.4:-.52);
  }
  function report(actor,officer){
    const prisoner=cloneActor(actor);prisoner.restrained=true;
    const escort=cloneActor(officer);escort.root.visible=false;escort.root.scale.setScalar(1);
    const position=actor.root.position.clone(),node=nearest(position);
    const stage=new THREE.Vector3(node.x,0,node.z);
    if(Math.abs(position.x-node.x)<13)stage.z=position.z;
    else if(Math.abs(position.z-node.z)<13)stage.x=position.x;
    stage.y=roadY(stage.x,stage.z);
    queue.push({prisoner,escort,position,stage,phase:'respond',age:0});return true;
  }
  function cleanup(call){scene.remove(call.prisoner.root,call.escort.root);}
  function finish(unit,reset=false){if(unit.custody)cleanup(unit.custody);unit.custody=null;unit.siren=false;unit.incidentResponse=false;unit.goal=unit.roadLeg=unit.curb=null;unit.parkedForResponse=false;if(reset){unit.mesh.visible=false;unit.returningToStation=unit.stationParked=false;unit.stationBay=null;}else returnToStation(unit);}
  function assign(unit){
    if(unit.custody||!queue.length)return;
    const call=queue[0];
    // District patrols provide the closest dispatch origin, including the four outer banks.
    const home=[patrol,...fleet.filter(v=>v!==unit&&v.emergency==='police'&&v.district&&!v.serviceOnly)].sort((a,b)=>a.home.distanceToSquared(call.stage)-b.home.distanceToSquared(call.stage))[0].home;
    const origin=nearest(home);
    const node=[origin,...origin.links].find(n=>!fleet.some(v=>v!==unit&&v.mesh.visible&&Math.hypot(v.mesh.position.x-n.x,v.mesh.position.z-n.z)<10));
    if(!unit.mesh.visible&&!node)return;queue.shift();unit.custody=call;unit.disabled=0;unit.onFire=false;
    if(!unit.mesh.visible){unit.home.set(node.x,0,node.z);unit.mesh.position.copy(unit.home);}
    unit.returningToStation=unit.stationParked=false;unit.stationBay=null;unit.headlights=true;unit.goal=unit.roadLeg=unit.curb=null;unit.parkedForResponse=false;
    unit.mesh.visible=true;unit.siren=true;unit.incidentResponse=true;
  }
  function update(dt){
    for(const unit of units){
      assign(unit);const c=unit.custody;if(!c)continue;c.age+=dt;
      const p=unit.mesh.position;
      if(c.phase==='respond'){
        if(p.distanceTo(c.stage)>12)drive(unit,c.stage,dt,24);
        else{unit.siren=false;unit.parkedForResponse=true;unit.goal=unit.roadLeg=null;c.phase='approach';c.age=0;c.door=atDoor(unit).clone();c.walkTime=Math.max(1.5,c.door.distanceTo(c.position)/4);}
      }else if(c.phase==='approach'){
        const t=Math.min(1,c.age/c.walkTime),yaw=Math.atan2(c.position.x-c.door.x,c.position.z-c.door.z);
        offset.copy(c.door).lerp(c.position,t);pose(c.escort,offset,yaw,c.age,true);
        if(t>=1){c.phase='escort';c.age=0;}
      }else if(c.phase==='escort'){
        const t=Math.min(1,c.age/c.walkTime),yaw=Math.atan2(c.door.x-c.position.x,c.door.z-c.position.z);
        offset.copy(c.position).lerp(c.door,t);pose(c.prisoner,offset,yaw,c.age,true);
        offset.x+=Math.cos(yaw)*.62;offset.z-=Math.sin(yaw)*.62;pose(c.escort,offset,yaw,c.age,true);
        if(t>=1){c.prisoner.root.visible=c.escort.root.visible=false;c.phase='transport';c.age=0;unit.goal=unit.roadLeg=unit.curb=null;unit.parkedForResponse=false;unit.siren=true;}
      }else if(c.phase==='transport'){
        if(p.distanceTo(jailRoad)>14)drive(unit,jailRoad,dt,28);
        else{c.phase='unload';c.age=0;c.door=atDoor(unit).clone();c.walkTime=Math.max(2,c.door.distanceTo(entrance)/4);unit.siren=false;}
      }else{
        const t=Math.min(1,c.age/c.walkTime),yaw=Math.atan2(entrance.x-c.door.x,entrance.z-c.door.z);
        offset.copy(c.door).lerp(entrance,t);pose(c.prisoner,offset,yaw,c.age,true);
        offset.x+=Math.cos(yaw)*.62;offset.z-=Math.sin(yaw)*.62;pose(c.escort,offset,yaw,c.age,true);
        if(t>=1){finish(unit);continue;}
      }
      // A disabled or blocked transport returns its prisoner to the queue.
      if(c.age>240){c.phase='respond';c.age=0;c.prisoner.root.visible=true;c.prisoner.root.position.copy(c.position);c.escort.root.visible=false;queue.push(c);unit.custody=null;returnToStation(unit);}
    }
  }
  function reset(){for(const c of queue)cleanup(c);queue.length=0;for(const unit of units)finish(unit,true);}
  return {units,queue,report,update,reset,jailRoad,entrance,get positions(){return [...queue,...units.map(u=>u.custody).filter(Boolean)].flatMap(c=>[c.prisoner.root,c.escort.root]).filter(r=>r.visible).map(r=>r.position);}};
}
