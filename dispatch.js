import {createCrimeScenes} from './crimeScene.js';
import {createAccidentDuty} from './accidentDuty.js?v=85';
import {createCustodyTransport} from './custodyTransport.js?v=102';
import {createTowRoad} from './towRoad.js';
import {createVehicleRescue} from './vehicleRescue.js?v=103';
import {createAccidentScene} from './accidentScene.js?v=102';
import {ambulanceModel,spin} from './fleetModels.js?v=103';
import {overlapsAt} from './junctions.js?v=103';
import {unlockAudio} from './gameAudio.js';
// The graph follows avenue centres. The suspension bridges link
// the two road grids. Routes are recomputed when a unit reaches a junction.
export function createDispatch(world) {
  const {fleet,bridgeRoutes,blockSpacing:step,outerGridRadius,inland,coast,nearby,cars}=world;
  const nodes=new Map();
  const key=(x,z)=>x*10000+z;
  const half=step/2;
  const park=3.5*step;
  for(let i=-coast-1;i<=coast;i++) for(let j=-coast-1;j<=coast;j++) {
    const x=i*step+half,z=j*step+half;
    const r=Math.max(Math.abs(x),Math.abs(z))/step;
    if ((r>outerGridRadius+0.5 && r<inland-0.5) || (x===park && z===park)) continue;
    nodes.set(key(x,z),{x,z,links:[]});
  }
  function connect(a,b) {
    if (!a || !b) return;
    a.links.push(b);
    b.links.push(a);
  }
  for(const node of nodes.values()) {
    connect(node,nodes.get(key(node.x+step,node.z)));
    connect(node,nodes.get(key(node.x,node.z+step)));
  }
  for(const bridge of bridgeRoutes) {
    const end=r=>nodes.get(bridge.axis==='x'?key(bridge.sign*r,bridge.offset):key(bridge.offset,bridge.sign*r));
    connect(end((outerGridRadius+0.5)*step),end((inland-0.5)*step));
  }
  function nearest(p) {
    const node=nodes.get(key(Math.floor(p.x/step)*step+half,Math.floor(p.z/step)*step+half));
    if(node) return node;
    let best,dist=Infinity;
    for(const n of nodes.values()) {
      const d=(n.x-p.x)**2+(n.z-p.z)**2;
      if(d<dist) {dist=d;best=n;}
    }
    return best;
  }
  // Responders share a reverse shortest-path tree for the same dispatch
  // destination. Cache a handful of recent junctions instead of searching
  // the entire city separately for every patrol arriving at a turn.
  const paths=new Map();
  function nextHop(start,target,avoid) {
    if(start===target)return start;
    // Keep a blocked street out of the *whole* detour. Skipping it for
    // one hop sent trucks straight back at the next intersection.
    const routeKey=avoid?key(target.x,target.z)+'/'+key(avoid.from.x,avoid.from.z)+'/'+key(avoid.to.x,avoid.to.z):target;
    let distances=paths.get(routeKey);
    if(!distances){
      distances=new Map([[target,0]]);
      const queue=[target];
      for(let i=0;i<queue.length;i++){
        const node=queue[i],distance=distances.get(node)+1;
        for(const link of node.links){
          if(distances.has(link)||avoid&&node===avoid.to&&link===avoid.from)continue;
          distances.set(link,distance);queue.push(link);
        }
      }
      paths.set(routeKey,distances);
      if(paths.size>8)paths.delete(paths.keys().next().value);
    }
    let best=start,bestDistance=Infinity;
    for(const link of start.links){
      if(start===avoid?.from&&link===avoid.to)continue;
      const distance=distances.get(link)??Infinity;
      if(distance<bestDistance){best=link;bestDistance=distance;}
    }
    return best;
  }
  function roadY(x,z) {
    for(const b of bridgeRoutes) {
      if(Math.abs((b.axis==='x'?z:x)-b.offset)<9)
        return b.roadHeight((b.axis==='x'?x:z)*b.sign-b.islandHalf);
    }
    return 0;
  }
  const patrol=fleet.find(v=>v.emergency==='police'&&!v.volunteer);
  let engine=fleet.find(v=>v.emergency==='fire'&&!v.volunteer);
  const cops=[patrol];
  // Keep the second bay available to the player. Reinforcements roll out
  // through the first bay once it clears.
  function reserveUnit(source) {
    const mesh=source.mesh.clone();
    const lights=source.lights.map(lamp=>{
      const copy=mesh.children[0].children[source.mesh.children[0].children.indexOf(lamp)];
      copy.material=lamp.material.clone();
      return copy;
    });
    mesh.position.copy(source.home);
    mesh.rotation.set(0,-Math.PI/2,0,'YXZ');
    mesh.visible=false;
    world.scene.add(mesh);
    return {...source,mesh,lights,claimed:false,siren:false,goal:null,curb:null,avoid:null};
  }
  for(let i=0;i<3;i++) cops.push(reserveUnit(patrol));
  // Permanently stationed patrols in each mainland district shorten response
  // times when an assault happens far from headquarters.
  for(const [x,z] of [[-1566,-145],[1566,145],[-145,-1566],[145,1566],[-319,-319],[319,319]]){
    const unit=reserveUnit(patrol);
    const node=nearest({x,z});
    unit.home=new THREE.Vector3(node.x,0,node.z);
    unit.mesh.position.copy(unit.home);
    unit.district=true;
    unit.route=[node,nearest({x:node.x+step*3,z:node.z}),nearest({x:node.x+step*3,z:node.z+step*3}),nearest({x:node.x,z:node.z+step*3})];
    unit.routeIndex=1;
    unit.mesh.visible=true;unit.goal=node;
    fleet.push(unit);cops.push(unit);
  }
  // Reuse one ambulance and a bounded queue. District staging points
  // keep emergency travel practical even on the far banks.
  const ambulanceMesh=new THREE.Group(),ambulanceLights=[];
  world.scene.add(ambulanceMesh);ambulanceMesh.visible=false;
  const lightGeo=new THREE.BoxGeometry(.45,.18,.45);
  for(const side of [-1,1]){
    const lamp=new THREE.Mesh(lightGeo,new THREE.MeshBasicMaterial({color:0x351924}));
    lamp.position.set(.85,2.8,side*.65);ambulanceMesh.add(lamp);ambulanceLights.push(lamp);
  }
  let ambulance={mesh:ambulanceMesh,lights:ambulanceLights,emergency:'medical',model:'Mercy Ambulance',
    halfW:3.35,halfD:1.28,height:2.8,home:new THREE.Vector3(),district:true,claimed:false,siren:false,playerService:true};
  ambulance.ready=false;
  ambulanceModel().then(model=>{ambulanceMesh.add(model);ambulance.modelRoot=model;
    const bounds=new THREE.Box3().setFromObject(model);
    ambulance.height=bounds.max.y;ambulance.halfW=(bounds.max.x-bounds.min.x)/2;
    for(const lamp of ambulanceLights)lamp.position.y=ambulance.height+.1;
    ambulance.ready=true;ambulanceMesh.visible=true;}).catch(console.warn);
  fleet.push(ambulance);
  const ambulances=[ambulance];
  const calls=[],incidentCalls=[];let accident=null;
  const team=createAccidentScene(world.scene);
  const crimeScenes=createCrimeScenes(world.scene,world,team);
  const hospitalSite=world.stations.find(s=>s.name==='MERCY HOSPITAL');
  const hospital=new THREE.Vector3(hospitalSite.x,.42,hospitalSite.z+14);
  const hospitalRoad=new THREE.Vector3(hospitalSite.x,0,hospitalSite.z+29);
  ambulance.home.copy(hospitalRoad).add(new THREE.Vector3(9,0,3.2));
  ambulance.mesh.position.copy(ambulance.home);
  let nextMedicalCall=0;
  const custody=createCustodyTransport(world,{reserveUnit,patrol,nearest,drive,roadY,jail:world.stations.find(s=>s.name==='GOTHAM CITY JAIL')});
  const towRoad=createTowRoad(world);
  const rescue=createVehicleRescue(world,{drive,nearest,reserveUnit,engine,towRoad,parkResponder,
    canTow:car=>!car.towedBy&&!([accident,...calls].filter(Boolean).some(call=>
      call.vehicles?.includes(car)&&!call.sceneSafe&&call.phase!=='transport'&&call.phase!=='unload'))});
  const duty=createAccidentDuty(world,incidentCalls,reportAccident,team.control,roadY);
  function incidentFor(car){
    return [accident,...calls,...incidentCalls].find(call=>call?.vehicles?.includes(car));
  }
  function reportWitness(report){
    const existing=[accident,...calls,...incidentCalls].find(call=>call?.witnessId===report.id);
    if(existing){
      existing.fatal=existing.fatal||report.fatal;existing.footage=report.footage||existing.footage;
      if(report.victim&&!existing.victimKey){
        existing.victimKey=report.victim.key;
        existing.rescuePoint.copy(report.position);
        if(existing!==accident&&!calls.includes(existing))calls.push(existing);
      }
      return existing;
    }
    const incident=report.position;
    const node=nearest(incident),pos=new THREE.Vector3(node.x,0,node.z);
    // Respond on the avenue nearest the reported incident, then walk to
    // the actual sidewalk or park casualty. Do not drive over the victim.
    const dx=Math.abs(incident.x-node.x),dz=Math.abs(incident.z-node.z);
    if(dx<13)pos.z=incident.z;
    else if(dz<13)pos.x=incident.x;
    pos.y=roadY(pos.x,pos.z);
    const call={kind:'witness',witnessId:report.id,caller:report.caller,reason:report.reason,footage:report.footage,sceneStage:'respond',searchAge:0,pos,rescuePoint:incident.clone(),victimKey:report.victim?.key,
      fatal:report.fatal,age:0,onScene:0,phase:'respond',unloadTime:0,policeAge:0,policeOnScene:0,
      sceneSafe:false,blocking:false,vehicles:[],extraPatients:[]};
    incidentCalls.push(call);
    if(report.victim)calls.push(call);
    return call;
  }
  function reportAccident(pos,other,source,blocking=false,injury=false){
    const damaged=[...new Set([other,source].filter(car=>car&&car.damage>0))];
    if(!damaged.length)return null;
    let call=damaged.map(incidentFor).find(Boolean);
    if(!call){
      const primary=other||source;
      const p=primary.mesh.position,yaw=primary.mesh.rotation.y;
      const rescuePoint=primary.isAircraftWreck?null:new THREE.Vector3(
        p.x+Math.sin(yaw)*(primary.halfD+1.1),p.y,p.z+Math.cos(yaw)*(primary.halfD+1.1));
      call={kind:primary.isAircraftWreck?'aircraft':'road',pos:pos.clone(),other:primary,
        vehicles:[],rescuePoint,age:0,onScene:0,phase:'respond',unloadTime:0,policeAge:0,policeOnScene:0,
        sceneSafe:false,blocking:false,extraPatients:[]};
      // Minor vehicle damage is a police/tow incident. Only a severe
      // impact or aircraft crash creates a medical casualty.
      if(primary.isAircraftWreck||injury){
        if(primary.isAircraftWreck||blocking)calls.unshift(call);else calls.push(call);
      }else call.blocking=true;
      incidentCalls.push(call);
    }
    if(injury && call!==accident && !calls.includes(call) && !call.sceneSafe)calls.push(call);
    if(blocking){
      call.blocking=true;
      if(!call.sceneSafe&&!incidentCalls.includes(call)){call.policeAge=0;call.policeOnScene=0;incidentCalls.push(call);}
      const index=calls.indexOf(call);
      if(index>0){calls.splice(index,1);calls.unshift(call);}
    }
    for(const car of damaged){
      if(!call.vehicles.includes(car)){
        call.vehicles.push(car);
        if(car!==call.other&&car.damage>=4&&!car.isAircraftWreck){
          const p=car.mesh.position,yaw=car.mesh.rotation.y;
          call.extraPatients.push({pos:p.clone(),rescuePoint:new THREE.Vector3(
            p.x+Math.sin(yaw)*(car.halfD+1.1),p.y,p.z+Math.cos(yaw)*(car.halfD+1.1))});
        }
      }
      car.crashSite=true;
      if(car.emergency&&car!==source){
        car.siren=false;car.parkedForResponse=true;car.goal=null;car.recoveryPass=null;
      }
      if(car!==source&&!car.isAircraftWreck)world.preserveCar(car);
      rescue.report(car,car===source,blocking);
    }
    return call;
  }
  function reportBlockage(unit,other){
    if(!unit.siren||!other||other===unit)return;
    if((unit.blockageScanAt||0)>time)return;
    unit.blockageScanAt=time+.4;
    const p=unit.mesh.position;
    const isWreck=car=>car!==unit&&!car.towedBy&&car.damage>0&&(car.crashSite||car.accidentHold>0||car.recoveryPending);
    let car=isWreck(other)?other:null;
    if(!car){
      const yaw=unit.mesh.rotation.y,dx=Math.cos(yaw),dz=-Math.sin(yaw);
      let closest=132;
      for(const candidate of cars){
        if(!isWreck(candidate))continue;
        const q=candidate.mesh.position,x=q.x-p.x,z=q.z-p.z;
        const forward=x*dx+z*dz,lateral=Math.abs(x*dz-z*dx);
        if(forward>=0&&forward<closest&&lateral<9&&Math.abs(q.y-p.y)<3){car=candidate;closest=forward;}
      }
    }
    if(!car)return;
    const call=reportAccident(car.mesh.position,car,null,true);
    if(!call)return;
    rescue.prioritize(car);
    unit.blockingRecovery=car;
    // Nearby emergency crews stabilize the casualty when a blocked ambulance
    // cannot yet approach. EMS still receives the patient's original location.
    if(p.distanceTo(car.mesh.position)<13){
      call.blockedAt=(call.blockedAt??time);
      if(time-call.blockedAt>=3)call.sceneSafe=true;
    }
    if(unit===ambulance&&accident&&accident!==call&&accident.phase==='respond'&&calls.includes(call)&&
      (!accident.blocking||p.distanceTo(call.pos)+22<p.distanceTo(accident.pos))){
      calls.splice(calls.indexOf(call),1);calls.unshift(accident);
      accident=call;team.begin(accident);
      ambulance.goal=nearest(p);ambulance.curb=null;
    }
  }
  function reportAircraftCrash(position,wet,aircraft,surface){
    // Ground wrecks are physically loaded onto the recovery vehicle. A
    // rooftop, wall or water impact instead has a street-side rescue point.
    const node=nearest(position);
    const nearRoad=Math.min(Math.abs(position.x-node.x),Math.abs(position.z-node.z))<13;
    const accessible=!wet&&Number.isFinite(surface)&&surface<13&&nearRoad&&aircraft.mesh.visible;
    const access=accessible?position.clone():new THREE.Vector3(node.x,0,node.z);
    const wreckMesh=accessible?aircraft.mesh:new THREE.Object3D();
    if(!accessible){wreckMesh.position.copy(access);wreckMesh.visible=false;}
    const wreck={mesh:wreckMesh,model:'Helicopter wreck',halfW:4.2,halfD:3.4,height:2.8,
      damage:100,damageZones:null,onFire:!wet,fireIntensity:wet?0:1,
      needsFireResponse:true,isAircraftWreck:true,wreckAccessible:accessible,
      emergency:'wreck',lights:[],serviceOnly:true,accidentHold:300,
      clearWreck(){
        aircraft.clearWreck?.();
        const index=fleet.indexOf(wreck);
        if(index>=0)fleet.splice(index,1);
      }};
    if(!rescue.report(wreck))return false;
    if(accessible)fleet.push(wreck);
    reportAccident(access,wreck,null);
    // This report already reserved recovery. The rescue team and dispatch
    // now share a single persistent crash record.
    return true;
  }
  function reportRescue(position,actor){
    const root=actor.root.clone(true);root.visible=true;world.scene.add(root);
    const patient={root,arms:actor.arms.map(a=>root.children[actor.root.children.indexOf(a)]),legs:actor.legs.map(a=>root.children[actor.root.children.indexOf(a)])};
    const node=nearest(position),pos=new THREE.Vector3(node.x,0,node.z);
    if(Math.abs(position.x-node.x)<13)pos.z=position.z;else if(Math.abs(position.z-node.z)<13)pos.x=position.x;
    pos.y=roadY(pos.x,pos.z);
    calls.unshift({kind:'hostage',pos,rescuePoint:position.clone(),patient,other:null,age:0,onScene:0,phase:'respond',unloadTime:0});return true;
  }
  function ensureAmbulance(driven){
    if(!ambulance.ready)return;
    if(!accident&&driven?.emergency==='medical'&&!driven.recoveryPending&&driven!==ambulance){
      ambulance=driven;return;
    }
    if(!ambulance.recoveryPending)return;
    const damaged=ambulance;
    if(accident){
      if(accident.phase==='transport'||accident.phase==='unload'){
        accident.pos=damaged.mesh.position.clone();
        accident.rescuePoint=accident.pos.clone().add(new THREE.Vector3(2,0,2));
      }
      accident.phase='respond';accident.age=accident.onScene=accident.unloadTime=0;
      accident.blocking=true;
      calls.unshift(accident);accident=null;team.hide();
    }
    damaged.siren=false;damaged.incidentResponse=false;damaged.serviceBusy=false;
    let spare=ambulances.find(unit=>unit!==damaged&&!unit.recoveryPending&&!unit.claimed);
    if(!spare){
      const mesh=damaged.mesh.clone(true),lights=damaged.lights.map(lamp=>{
        const light=mesh.children[damaged.mesh.children.indexOf(lamp)];
        light.material=lamp.material.clone();return light;
      });
      spare={...damaged,mesh,lights,modelRoot:mesh.children[damaged.mesh.children.indexOf(damaged.modelRoot)],
        home:hospitalRoad.clone(),damage:0,damageZones:null,disabled:0,onFire:false,fireIntensity:0,
        recoveryPending:false,playerRecovery:false,crashSite:false,accidentHold:0,towedBy:null,towing:null,
        claimed:false,siren:false,serviceBusy:false,incidentResponse:false,parkedForResponse:false,goal:null,curb:null};
      mesh.position.copy(spare.home);mesh.visible=true;world.scene.add(mesh);
      fleet.push(spare);ambulances.push(spare);
    }
    ambulance=spare;
  }
  function startAccident(driven){
    if(accident||!ambulance.ready)return;
    if(!calls.length&&driven===ambulance&&time>=nextMedicalCall){
      const p=ambulance.mesh.position;
      const base=nearest(p);
      const destinations=[[3,0],[-3,0],[0,3],[0,-3]].map(([dx,dz])=>nodes.get(key(base.x+dx*step,base.z+dz*step))).filter(Boolean);
      if(destinations.length){
        const node=destinations[Math.floor(Math.random()*destinations.length)];
        const pos=new THREE.Vector3(node.x,0,node.z);
        const rescuePoint=pos.clone().add(new THREE.Vector3(7,.2,8));
        calls.push({kind:'medical',pos,rescuePoint,other:null,age:0,onScene:0,phase:'respond',unloadTime:0});
      }
    }
    if(!calls.length)return;
    const index=calls.findIndex(call=>call.blocking);
    accident=calls.splice(index<0?0:index,1)[0];team.begin(accident);
    const p=accident.pos;
    const staging=[{x:-203,z:-203},{x:1450,z:145},{x:-1450,z:-145},{x:145,z:1450},{x:-145,z:-1450}];
    staging.sort((a,b)=>(a.x-p.x)**2+(a.z-p.z)**2-(b.x-p.x)**2-(b.z-p.z)**2);
    if(driven!==ambulance){
      const nodes=staging.flatMap(site=>{const origin=nearest(site);return [origin,...origin.links];});
      const free=nodes.find(n=>!fleet.some(v=>v!==ambulance&&v.mesh.visible&&Math.hypot(v.mesh.position.x-n.x,v.mesh.position.z-n.z)<9)&&
        !cars.some(v=>v!==ambulance&&Math.hypot(v.mesh.position.x-n.x,v.mesh.position.z-n.z)<8));
      if(free){ambulance.home.set(free.x,0,free.z);ambulance.mesh.position.copy(ambulance.home);ambulance.goal=free;}
      else ambulance.goal=nearest(ambulance.mesh.position);
    }
    ambulance.recoveryPass=ambulance.avoid=ambulance.curb=null;ambulance.trafficWait=0;
    ambulance.parkedForResponse=false;ambulance.mesh.visible=true;ambulance.siren=true;ambulance.incidentResponse=true;
  }
  function finishAccident(delivered=false){
    for(const car of accident?.vehicles||[])if(!car.recoveryPending)car.accidentHold=0;
    if(accident?.patient)world.scene.remove(accident.patient.root);
    if(accident){
      accident.sceneSafe=true;nextMedicalCall=time+12;
      if(delivered)for(const patient of accident.extraPatients||[]){
        calls.push({...patient,kind:'medical',phase:'respond',age:0,onScene:0,unloadTime:0,sceneSafe:true});
      }
    }
    accident=null;team.hide();ambulance.siren=false;ambulance.incidentResponse=false;ambulance.mesh.visible=ambulance.ready;
    ambulance.serviceBusy=false;ambulance.parkedForResponse=false;
    ambulance.goal=ambulance.curb=null;
  }
  function deploy(unit,alternate=false) {
    if(unit.mesh.visible)return true;
    const occupied=p=>fleet.some(v=>v.mesh.visible&&v!==unit&&Math.hypot(v.mesh.position.x-p.x,v.mesh.position.z-p.z)<9);
    if(occupied(unit.home)){
      if(!alternate)return false;
      const origin=nearest(unit.home),node=[origin,...origin.links].find(n=>!occupied(n));
      if(!node)return false;
      unit.home.set(node.x,0,node.z);unit.mesh.position.copy(unit.home);unit.goal=node;
    }
    unit.mesh.visible=true;
    if(!fleet.includes(unit))fleet.push(unit);
    return true;
  }
  const circuit=[[-3,1],[-3,-3],[3,-3],[3,1]].map(([x,z])=>nearest({x:x*step,z:z*step}));
  let index=0;
  const point=new THREE.Vector3(),bypassPoint=new THREE.Vector3();
  const streetBlocked={};
  const responderPriority={medical:4,fire:3,police:2,tow:1};
  function setRoadPosition(unit,out,x,z){
    out.set(x,0,z);
    out.y=z<unit.home.z+8&&Math.abs(x-unit.home.x)<.1&&z>=unit.home.z ? .42 : roadY(x,z);
  }
  const sweep=new THREE.Vector3();
  function movementBlocker(unit,position,yaw){
    const from=unit.mesh.position,oldYaw=unit.mesh.rotation.y;
    const change=Math.atan2(Math.sin(yaw-oldYaw),Math.cos(yaw-oldYaw));
    const steps=Math.max(1,Math.ceil((from.distanceTo(position)+Math.abs(change)*unit.halfW)/.35));
    for(let i=1;i<=steps;i++){
      sweep.lerpVectors(from,position,i/steps);
      const blocker=blockerAt(unit,sweep,oldYaw+change*i/steps);
      if(blocker)return blocker;
    }
    return null;
  }
  function blockerAt(unit,position,yaw){
    const p=unit.mesh.position;
    if(world.pedestrianBlocked?.(unit,position,yaw))return streetBlocked;
    for(const b of nearby(position,4)){
      if(b.bridgeDeck||b.max.y<=position.y+.5||b.min.y>=position.y+unit.height)continue;
      if(position.x>b.min.x-1&&position.x<b.max.x+1&&position.z>b.min.z-1&&position.z<b.max.z+1)return streetBlocked;
    }
    for(const other of cars){
      if(other===unit||other.towedBy===unit||other.emergency&&!other.mesh.visible)continue;
      const q=other.mesh.position;
      if(Math.abs(q.x-position.x)>12||Math.abs(q.z-position.z)>12||Math.abs(q.y-position.y)>1.7)continue;
      const angle=other.mesh.rotation.y;
      if(!overlapsAt(unit,position,yaw,other,q,angle,.15))continue;
      if(q.distanceToSquared(position)>q.distanceToSquared(p)&&overlapsAt(unit,p,unit.mesh.rotation.y,other,q,angle,.15))continue;
      return other;
    }
    return null;
  }
  function parkResponder(unit,dt){
    unit.parkedForResponse=true;unit.recoveryPass=null;
    const p=unit.mesh.position,yaw=unit.mesh.rotation.y;
    const dx=Math.cos(yaw),dz=-Math.sin(yaw);
    const axis=Math.abs(dx)>Math.abs(dz)?'x':'z',cross=axis==='x'?'z':'x';
    const center=Math.round((p[cross]-half)/step)*step+half;
    if(Math.abs(p[cross]-center)>6)return;
    const side=axis==='x'?Math.sign(dx):-Math.sign(dz);
    const target=center+side*4.8;
    const offset=THREE.MathUtils.clamp(target-p[cross],-dt*3,dt*3);
    if(Math.abs(offset)<.02)return;
    bypassPoint.copy(p);bypassPoint[cross]+=offset;
    setRoadPosition(unit,bypassPoint,bypassPoint.x,bypassPoint.z);
    if(unit.emergency==='tow'&&!towRoad.fits(unit,bypassPoint.x,bypassPoint.z,yaw))return;
    if(!movementBlocker(unit,bypassPoint,yaw))p.copy(bypassPoint);
  }
  const desiredYawForPass=(axis,direction)=>axis==='x'?(direction>0?0:Math.PI):direction>0?-Math.PI/2:Math.PI/2;
  function passResponder(unit,dt,speed){
    const pass=unit.recoveryPass,p=unit.mesh.position,q=pass.blocker.mesh.position;
    const {axis,cross,direction,lane,offset}=pass;
    const clearDistance=unit.halfW+pass.blocker.halfW+1;
    if((unit.goal[axis]-p[axis])*direction<=.1||!pass.blocker.mesh.visible||(p[axis]-q[axis])*direction>clearDistance||Math.abs(q[cross]-lane)>5){
      unit.recoveryPass=null;return false;
    }
    const approach=(q[axis]-p[axis])*direction;
    const sideStep=THREE.MathUtils.clamp(lane+offset-p[cross],-dt*8,dt*8);
    const forward=approach>0&&approach<clearDistance&&Math.abs(sideStep)>.001?0:Math.min(speed,10)*dt*direction;
    bypassPoint.copy(p);bypassPoint[axis]+=forward;bypassPoint[cross]+=sideStep;
    setRoadPosition(unit,bypassPoint,bypassPoint.x,bypassPoint.z);
    if(unit.emergency==='tow'&&!towRoad.fits(unit,bypassPoint.x,bypassPoint.z,desiredYawForPass(axis,direction)))return false;
    const desiredYaw=desiredYawForPass(axis,direction);
    const angle=Math.atan2(p.z-bypassPoint.z,bypassPoint.x-p.x)-desiredYaw;
    const turn=THREE.MathUtils.clamp(Math.atan2(Math.sin(angle),Math.cos(angle)),-.52,.52);
    const yaw=desiredYaw+turn;
    const heading=unit.emergency==='tow'&&!towRoad.fits(unit,bypassPoint.x,bypassPoint.z,yaw)?desiredYaw:yaw;
    if(movementBlocker(unit,bypassPoint,heading))return false;
    unit.mesh.rotation.y=heading;
    p.copy(bypassPoint);unit.trafficWait=0;return true;
  }
  function drive(unit,target,dt,speed) {
    const p=unit.mesh.position;
    if(unit.disabled>0||unit.onFire||unit.towedBy||unit.recoveryPending)return;
    if(!unit.goal)unit.goal=unit.district?nearest(unit.home):{x:unit.home.x,z:unit.home.z+16};
    const destination=nearest(target);
    if(Math.hypot(p.x-unit.goal.x,p.z-unit.goal.z)<0.1) {
      p.x=unit.goal.x;
      p.z=unit.goal.z;
      if(!unit.goal.links) {
        // Hold at the curb until the target moves to a different street.
        if(unit.curb===destination && Math.hypot(target.x-p.x,target.z-p.z)<25) return;
        unit.curb=null;
        const left=nearest({x:p.x-half,z:p.z});
        const right=nearest({x:p.x+half,z:p.z});
        unit.goal=Math.abs(left.x-target.x)<Math.abs(right.x-target.x)?left:right;
      } else if(unit.goal===destination) {
        const dx=target.x-p.x,dz=target.z-p.z;
        if(Math.min(Math.abs(dx),Math.abs(dz))>13 || Math.hypot(dx,dz)<6) return;
        const alongX=Math.abs(dx)>Math.abs(dz);
        unit.curb=destination;
        unit.goal={x:alongX?target.x:p.x,z:alongX?p.z:target.z};
      } else {
        const start=unit.goal;
        if(unit.avoid&&(unit.avoid.target!==destination||unit.avoid.until<time||start===unit.avoid.to))unit.avoid=null;
        unit.goal=nextHop(start,destination,unit.avoid);
      }
    }
    if(world.responderMayProceed&&!world.responderMayProceed(unit,unit.goal))return;
    speed=Math.min(speed,world.pedestrianSpeedLimit?.(unit,unit.goal,dt)??Infinity);
    if(speed<.01)return;
    if(unit.recoveryPass){
      if(passResponder(unit,dt,speed))return;
      unit.recoveryPass=null;
    }
    const dx=unit.goal.x-p.x,dz=unit.goal.z-p.z;
    const distance=Math.hypot(dx,dz);
    if(distance<0.001) return;
    const fraction=Math.min(1,speed*dt/distance);
    const alongX=Math.abs(dx)>Math.abs(dz),axis=alongX?'x':'z',cross=alongX?'z':'x';
    const direction=Math.sign(unit.goal[axis]-p[axis]),longitudinal=Math.abs(unit.goal[axis]-p[axis]);
    const offset=unit.siren?1.9:3.2;
    const right=alongX?direction:-direction;
    if(unit.goal.links&&Math.abs(unit.goal[cross]-p[cross])<6&&longitudinal>4){
      point.copy(p);
      point[axis]+=Math.min(longitudinal,speed*dt)*direction;
      const lane=unit.goal[cross]+right*offset*THREE.MathUtils.smoothstep(longitudinal,4,13);
      point[cross]+=THREE.MathUtils.clamp(lane-p[cross],-speed*dt*.45,speed*dt*.45);
      setRoadPosition(unit,point,point.x,point.z);
    }else setRoadPosition(unit,point,p.x+dx*fraction,p.z+dz*fraction);
    let yaw=Math.atan2(p.z-point.z,point.x-p.x);
    if(unit.emergency==='tow'){
      const aligned=desiredYawForPass(axis,direction);
      if(!towRoad.fits(unit,point.x,point.z,yaw)){
        // Near a curb or bridge rail, ease back toward the avenue centre.
        yaw=aligned;
        if(!towRoad.fits(unit,point.x,point.z,yaw)){
          point.copy(p);
          point[axis]+=Math.min(longitudinal,speed*dt)*direction;
          point[cross]+=THREE.MathUtils.clamp(unit.goal[cross]-p[cross],-speed*dt*.5,speed*dt*.5);
          setRoadPosition(unit,point,point.x,point.z);
          if(!towRoad.fits(unit,point.x,point.z,yaw))return;
        }
      }
    }
    const other=movementBlocker(unit,point,yaw);
    if(other){
      if(other===streetBlocked)return;
      reportBlockage(unit,other);
      const q=other.mesh.position;
      const incidentBlocker=other.emergency||other.accidentHold>0||other.recoveryPending;
      // A civilian held on the final approach can be blocking the very
      // tow truck that will reopen the lane. Curb goals have no next hop.
      const stoppedAtScene=!unit.goal.links&&(other.actualSpeed||0)<1.25;
      if(unit.siren&&(incidentBlocker||stoppedAtScene)){
        // Prefer the right side of a stationary responder or wreck. A
        // second lane is considered only after checking its entire footprint.

        const lane=Math.round((p[cross]-half)/step)*step+half;
        const side=alongX?direction:-direction;
        const oncoming=other.goal&&!other.parkedForResponse&&(other.goal[axis]-q[axis])*direction<0;
        for(const offset of oncoming?[4.6*side]:[4.6*side,-4.6*side]){
          let clear=true;
          for(const distance of [-5,0,5]){
            bypassPoint.copy(q);bypassPoint[axis]+=distance;bypassPoint[cross]=lane+offset;
            setRoadPosition(unit,bypassPoint,bypassPoint.x,bypassPoint.z);
            if((unit.emergency==='tow'&&!towRoad.fits(unit,bypassPoint.x,bypassPoint.z,desiredYawForPass(axis,direction)))||blockerAt(unit,bypassPoint,desiredYawForPass(axis,direction))){clear=false;break;}
          }
          if(!clear)continue;
          unit.recoveryPass={blocker:other,axis,cross,direction,lane,offset};
          if(passResponder(unit,dt,speed))return;
        }
        unit.recoveryPass=null;
      }
      // Two responders sharing the centre lane can retreat to the previous junction.
      const myPriority=responderPriority[unit.emergency]||0,otherPriority=responderPriority[other.emergency]||0;
      const yields=myPriority<otherPriority||(myPriority===otherPriority&&fleet.indexOf(unit)>fleet.indexOf(other));
      const headOn=other.emergency&&other.goal&&!other.claimed&&yields&&
        (other.goal.x-q.x)*dx+(other.goal.z-q.z)*dz<0;
      if(unit.goal.links&&(headOn||unit.siren&&(!other.emergency||yields||other.parkedForResponse))){
        unit.trafficWait=(unit.trafficWait||0)+dt;
        if(headOn||unit.trafficWait>=1.8){
          const ahead=unit.goal;
          const previous=ahead.links.find(link=>link[cross]===ahead[cross]&&(link[axis]-p[axis])*direction<=0);
          if(previous&&previous!==destination&&unit.avoid?.from!==ahead){
            unit.avoid={from:previous,to:ahead,target:destination,until:time+45};
            unit.goal=previous;
          }
          unit.trafficWait=0;
        }
      }
      return;
    }
    unit.trafficWait=0;
    unit.mesh.rotation.set(0,yaw,Math.atan2(point.y-p.y,Math.min(distance,speed*dt)),'YXZ');
    p.copy(point);
  }

  // Idle patrols select a nearby moving speeder outside junctions.
  // Crime response preempts a traffic stop.
  let scan=0;
  function release(unit,arrested=false){
    if(!unit.stop)return;
    const car=unit.stop;
    car.pulledOver=false;car.arrest=0;
    if(arrested)car.impounded=true;
    unit.stop=null;unit.stopTime=0;
  }
  function trafficStop(unit,dt){
    if(!unit.stop && scan<=0){
      const p=unit.mesh.position;
      const speeder=cars.find(c=>c.bridgeRoute && !c.pulledOver && !c.playerStop && !c.citationCooldown && c.moving &&
        c.speed*3.6>world.speedLimit(c.mesh.position) && c.mesh.position.distanceToSquared(p)<48**2 &&
        Math.abs(c.mesh.position[c.bridgeRoute.axis]-Math.round(c.mesh.position[c.bridgeRoute.axis]/step)*step)<12);
      if(speeder){
        scan=6;unit.stop=speeder;unit.stopTime=0;speeder.pulledOver=true;
      }
    }
    if(!unit.stop)return false;
    if(!cars.includes(unit.stop) || (unit.stopTime+=dt)>13){release(unit);return false;}
    unit.siren=true;
    const target=unit.stop.mesh.position;
    if(unit.mesh.position.distanceTo(target)>10)drive(unit,target,dt,20);
    else {
      unit.stop.arrest=(unit.stop.arrest||0)+dt;
      if(unit.stop.arrest>4)release(unit,true);
    }
    return true;
  }
  let time=0;
  function beginTreatment(){
    accident.phase='treat';accident.onScene=0;
    if(accident.kind==='witness')world.takeMedicalVictim?.(accident.victimKey);
    ambulance.siren=false;ambulance.parkedForResponse=true;ambulance.serviceBusy=true;
  }
  function beginUnload(){
    accident.phase='unload';accident.unloadTime=0;
    ambulance.siren=false;ambulance.serviceBusy=true;
  }
  function serviceTask(driven){
    if(driven===ambulance){
      if(!accident)return {text:'Awaiting medical dispatch'};
      const phase=accident.phase;
      const point=phase==='transport'||phase==='unload'?hospitalRoad:accident.pos;
      const near=ambulance.mesh.position.distanceTo(point)<17;
      const label=phase==='respond'?'PATIENT PICKUP':phase==='transport'?'MERCY HOSPITAL':phase==='treat'?'LOADING PATIENT':'UNLOADING PATIENT';
      const text=phase==='respond'||phase==='transport'?(near?'STOP · X '+(phase==='respond'?'LOAD PATIENT':'UNLOAD AT HOSPITAL'):label):label+' · '+Math.ceil(Math.max(0,phase==='treat'?15-accident.onScene:7.2-accident.unloadTime))+'s';
      return {point,label,text};
    }
    return rescue.serviceTask(driven);
  }
  function serviceInteract(driven,speed){
    if(Math.abs(speed)>1)return false;
    if(driven===ambulance&&accident){
      if(accident.phase==='respond'&&ambulance.mesh.position.distanceTo(accident.pos)<(accident.kind==='witness'?22:17)){beginTreatment();return true;}
      if(accident.phase==='transport'&&ambulance.mesh.position.distanceTo(hospitalRoad)<17){beginUnload();return true;}
    }
    return rescue.serviceInteract(driven,speed);
  }
  function toggle(car) {
    if(!car?.emergency)return;
    unlockAudio();car.siren=!car.siren;
  }
  function update(dt,player,driven,pursuit,backup,fire,level,blind,enforceTraffic=true) {
    time+=dt;scan-=dt;ensureAmbulance(driven);startAccident(driven);
    for(const unit of cops)if(unit.claimed && unit.stop)release(unit);
    const desired=pursuit?Math.min(cops.length,5,1+level):backup?2:1;
    const objective=pursuit?player:backup;
    const available=cops.filter(unit=>unit!==duty.cruiser&&!unit.claimed&&unit!==driven&&!unit.recoveryPending);
    // Crash scenes reserve police before pursuit or EMS assignment.
    const crashUnits=new Map();
    for(let i=incidentCalls.length-1;i>=0;i--){
      const call=incidentCalls[i];
      // A medical handoff does not reopen the road. Wait until the last
      // trailer leaves the work area, then let the officer collect the cones.
      call.roadClear=call.kind==='witness'?call.sceneStage==='done':!call.vehicles.some(car=>car.recoveryPending&&
        car.mesh.position.distanceToSquared(call.pos)<22**2);
      if(call.roadClear&&!call.control){
        call.policeDone=true;
        if(call.kind==='witness')crimeScenes.clear(call);
        incidentCalls.splice(i,1);
        continue;
      }
      if(!available.includes(call.cop)||call.cop.disabled||crashUnits.has(call.cop)){
        if(call.kind==='witness'&&call.cop&&call.sceneStage!=='respond'&&call.sceneStage!=='search'){crimeScenes.clear(call);call.sceneStage='respond';}
        const candidates=available.filter(unit=>!unit.disabled&&!crashUnits.has(unit));
        const distance=unit=>(unit.mesh.visible?unit.mesh.position:unit.home).distanceToSquared(call.pos);
        call.cop=candidates.reduce((best,unit)=>!best||distance(unit)<distance(best)?unit:best,null);
      }
      if(call.cop&&!deploy(call.cop,true))call.cop=null;
      if(!call.cop){
        const fallback=available.filter(unit=>!unit.disabled&&!crashUnits.has(unit)&&unit.mesh.visible)
          .sort((a,b)=>a.mesh.position.distanceToSquared(call.pos)-b.mesh.position.distanceToSquared(call.pos))[0];
        if(fallback)call.cop=fallback;
      }
      if(call.cop)crashUnits.set(call.cop,call);
      else if(call.roadClear&&call!==duty.current)team.control.clear(call);
    }
    duty.update(dt,driven);
    const response=objective?new Set(available.filter(unit=>!crashUnits.has(unit)).sort((a,b)=>
      (a.mesh.visible?a.mesh.position:a.home).distanceToSquared(objective)-
      (b.mesh.visible?b.mesh.position:b.home).distanceToSquared(objective)).slice(0,desired)):new Set();
    for(const unit of response)deploy(unit);
    const roadIncident=accident&&!accident.policeDone&&accident.kind!=='hostage'&&accident.kind!=='medical'&&!incidentCalls.includes(accident)&&
      (accident.phase==='respond'||accident.phase==='treat');
    const freeForAccident=unit=>!response.has(unit)&&!crashUnits.has(unit)&&!unit.disabled;
    let accidentCop=null;
    if(roadIncident){
      accidentCop=available.includes(accident.cop)&&freeForAccident(accident.cop)?accident.cop:
        available.filter(freeForAccident).sort((a,b)=>
          (a.mesh.visible?a.mesh.position:a.home).distanceToSquared(accident.pos)-
          (b.mesh.visible?b.mesh.position:b.home).distanceToSquared(accident.pos))[0];
    }
    if(accidentCop){accident.cop=accidentCop;deploy(accidentCop);}
    if(fire&&(engine.claimed||engine.recoveryPending)){
      engine=reserveUnit(engine);engine.damage=0;engine.disabled=0;engine.onFire=false;engine.recoveryPending=false;engine.towedBy=null;engine.home=engine.home.clone();
    }
    if(fire)deploy(engine,true);
    for(const [i,unit] of cops.entries()){
      if(!unit.mesh.visible||unit===duty.cruiser||unit===driven||unit.claimed||unit.recoveryPending)continue;
      const crashCall=crashUnits.get(unit);
      const incident=crashCall||(unit===accidentCop?accident:null);
      const wasParked=unit.parkedForResponse;
      unit.accident=Boolean(incident);unit.parkedForResponse=false;
      if(incident){
        unit.siren=true;release(unit);
        if(incident.kind==='witness'){
          const p=unit.mesh.position;
          if(incident.sceneStage==='respond'){
            const distance=Math.hypot(p.x-incident.pos.x,p.z-incident.pos.z);
            const progress=incident.approachPosition;
            if(!progress||p.distanceToSquared(progress)>2){
              incident.approachPosition=p.clone();incident.approachWait=0;
            }else incident.approachWait=(incident.approachWait||0)+dt;
            // Officers can finish an obstructed final approach on foot.
            if(distance>17&&!(distance<30&&incident.approachWait>4))drive(unit,incident.pos,dt,24);
            else{parkResponder(unit,dt);incident.policeOnScene+=dt;crimeScenes.update(incident,dt,ambulance);}
          }else if(incident.sceneStage==='search'){
            incident.searchAge+=dt;
            if(!incident.searchRoute){
              const lead=incident.footageLead;
              const origin=nearest(pursuit?player:lead?.position||incident.evidenceOrigin||incident.pos);
              // When Joker escaped, prioritise the recorded direction of
              // travel. With no usable clip, search the reported location.
              const neighbors=[...origin.links];
              if(!pursuit&&lead?.heading.lengthSq()>.01){
                neighbors.sort((a,b)=>{
                  const score=n=>(n.x-origin.x)*lead.heading.x+(n.z-origin.z)*lead.heading.z;
                  return score(b)-score(a);
                });
              }
              incident.searchRoute=[origin,...neighbors.slice(0,3)];
              incident.searchEvidence=Boolean(!pursuit&&lead);
              incident.searchIndex=0;unit.goal=nearest(p);unit.curb=null;unit.recoveryPass=null;
            }
            const target=incident.searchRoute[incident.searchIndex];
            if(target&&Math.hypot(p.x-target.x,p.z-target.z)<8)incident.searchIndex++;
            if(incident.searchIndex>=incident.searchRoute.length||incident.searchAge>=40){incident.sceneStage='done';unit.siren=false;}
            else drive(unit,incident.searchRoute[incident.searchIndex],dt,17);
          }else{
            unit.parkedForResponse=true;incident.policeOnScene+=dt;
            if(crimeScenes.update(incident,dt,ambulance)){unit.parkedForResponse=false;unit.goal=nearest(p);unit.curb=null;}
          }
          continue;
        }
        const p=unit.mesh.position;
        if(Math.hypot(p.x-incident.pos.x,p.z-incident.pos.z)>(wasParked?20:17))drive(unit,incident.pos,dt,crashCall?25:20);
        else{
          parkResponder(unit,dt);
          if(crashCall){
            if(incident.kind!=='witness'&&incident!==duty.current&&!incident.control&&!incident.roadClear)team.control.begin(incident,step,roadY);
            if(incident!==duty.current&&incident.control)team.control.update(incident,dt,incident.roadClear);
            incident.policeOnScene+=dt;
            if(incident.blocking&&incident.policeOnScene>=3)incident.sceneSafe=true;
          }
        }
        continue;
      }
      const responding=response.has(unit);
      unit.siren=responding;
      if(responding)release(unit);
      else if(enforceTraffic&&trafficStop(unit,dt))continue;
      if(pursuit&&blind&&responding)continue;
      let target=responding?objective:unit.district?unit.route[unit.routeIndex]:circuit[(index+i)%circuit.length];
      if(!responding && Math.hypot(target.x-unit.mesh.position.x,target.z-unit.mesh.position.z)<3){
        if(unit.district){unit.routeIndex=(unit.routeIndex+1)%unit.route.length;target=unit.route[unit.routeIndex];}
        else index=(index+1)%circuit.length;
      }
      if(responding && Math.hypot(unit.mesh.position.x-target.x,unit.mesh.position.z-target.z)<(wasParked?16:13)){parkResponder(unit,dt);continue;}
      drive(unit,target,dt,responding?29+level*2:12);
    }
    if(engine.mesh.visible&&engine!==driven&&!engine.claimed&&!engine.recoveryPending) {
      engine.siren=Boolean(fire);engine.parkedForResponse=Boolean(fire&&engine.mesh.position.distanceTo(fire)<=(engine.parkedForResponse?19:16));
      if(fire) {
        if(!engine.parkedForResponse)drive(engine,fire,dt,25);
        else parkResponder(engine,dt);
      } else if(engine.goal) drive(engine,engine.home,dt,12);
    }
    if(accident){
      accident.age+=dt;
      const manual=driven===ambulance;
      const before=ambulance.mesh.position.clone();
      if(accident.phase==='respond'){
        if(!manual){
          ambulance.siren=true;
          if(ambulance.mesh.position.distanceTo(accident.pos)>(accident.kind==='witness'?22:17))drive(ambulance,accident.pos,dt,23);
          else beginTreatment();
        }
      }else if(accident.phase==='treat'){
        accident.onScene+=dt;
        if(!manual)parkResponder(ambulance,dt);
        if(accident.onScene>=15){
          accident.phase='transport';accident.age=0;ambulance.siren=true;ambulance.parkedForResponse=false;ambulance.serviceBusy=false;
          ambulance.goal=nearest(ambulance.mesh.position);ambulance.recoveryPass=ambulance.avoid=ambulance.curb=null;
          accident.sceneSafe=true;
          for(const vehicle of accident.vehicles||[])if(!vehicle.recoveryPending)vehicle.accidentHold=0;
        }
      }else if(accident.phase==='transport'){
        if(!manual){
          ambulance.siren=true;
          if(ambulance.mesh.position.distanceTo(hospitalRoad)>15)drive(ambulance,hospitalRoad,dt,25);
          else beginUnload();
        }
      }else{
        accident.unloadTime+=dt;ambulance.siren=false;
      }
      if(ambulance.mesh.children[2])spin(ambulance.mesh.children[2],before.distanceTo(ambulance.mesh.position));
      team.update(accident,ambulance,hospital,dt);
      if(accident.unloadTime>7.2){
        if(manual)world.onServiceComplete?.('Patient safely delivered to Mercy Hospital');
        finishAccident(true);
      }else if(!manual&&accident.age>(accident.phase==='transport'?300:180)){
        if(accident.phase==='transport'){accident.pos=ambulance.mesh.position.clone();accident.rescuePoint=accident.pos.clone().add(new THREE.Vector3(2,0,2));}
        accident.phase='respond';accident.age=accident.onScene=accident.unloadTime=0;
        calls.push(accident);accident=null;team.hide();ambulance.siren=false;ambulance.goal=null;
      }
    }
    custody.update(dt);rescue.update(dt,driven);
    for(const car of fleet) {
      for(const [i,lamp] of car.lights.entries()) {
        const on=car.siren && Math.floor(time*8)%2===i;
        lamp.material.color.setHex(on?(car.emergency==='tow'?0xffb32a:i===0 && car.emergency==='police'?0x185cff:0xff1308):0x351924);
        if(on) lamp.material.color.multiplyScalar(5);
      }
    }
  }
  function reset(){
    duty.reset();crimeScenes.reset();
    for(const call of incidentCalls)team.control.clear(call);
    index=0;nextMedicalCall=0;for(const call of calls)if(call.patient)world.scene.remove(call.patient.root);calls.length=incidentCalls.length=0;finishAccident();custody.reset();rescue.reset();
    for(const unit of [...cops,engine]){
      release(unit);unit.siren=false;unit.accident=false;unit.parkedForResponse=false;unit.recoveryPass=null;unit.disabled=0;unit.goal=unit.curb=unit.avoid=null;
      if(unit.claimed)continue;
      unit.mesh.position.copy(unit.home);
      unit.mesh.rotation.set(0,-Math.PI/2,0,'YXZ');
      unit.mesh.visible=(unit===patrol || unit===engine || unit.district) && fleet.includes(unit);
      if(unit.district){unit.routeIndex=1;unit.goal=nearest(unit.home);}
    }
  }
  return {update,toggle,reset,cops,duty,rescue,custody,crimeScenes,get ambulance(){return ambulance;},get ambulances(){return ambulances;},get incidents(){return [...new Set([accident,...calls,...incidentCalls].filter(Boolean))];},serviceTask,serviceInteract,reportWitness,reportRescue,reportAccident,reportAircraftCrash,get accident(){return accident;},get engine(){return engine;}};
}
