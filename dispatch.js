import {stationBays} from './stationParking.js';
import {createCrimeScenes} from './crimeScene.js?v=109';
import {createAccidentDuty} from './accidentDuty.js?v=85';
import {createCustodyTransport} from './custodyTransport.js?v=112';
import {createTowRoad} from './towRoad.js?v=129';
import {createVehicleRescue} from './vehicleRescue.js?v=130';
import {createAccidentScene} from './accidentScene.js?v=130';
import {ambulanceModel,spin} from './fleetModels.js?v=107';
import {overlapsAt} from './junctions.js?v=109';
import {createResponderRoutes,chooseNextRoadLink} from './responderRoute.js?v=129';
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
  function nextHop(start,target,avoid,previous=null) {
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
    return chooseNextRoadLink(start,distances,avoid,previous);
  }
  const routing=createResponderRoutes({nearest,nextHop,step});
  function roadY(x,z) {
    for(const b of bridgeRoutes) {
      if(Math.abs((b.axis==='x'?z:x)-b.offset)<9)
        return b.roadHeight((b.axis==='x'?x:z)*b.sign-b.islandHalf);
    }
    return 0;
  }
  const patrol=fleet.find(v=>v.emergency==='police'&&!v.volunteer);
  let engine=fleet.find(v=>v.emergency==='fire'&&!v.volunteer);
  const cops=[patrol,...fleet.filter(unit=>unit.emergency==='police'&&unit.volunteer)];
  const bays=stationBays(world.stations,step);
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
    return {...source,mesh,lights,home:source.home.clone(),claimed:false,siren:false,goal:null,roadLeg:null,returnTarget:null,resumeDriving:false,returningToStation:false,stationParked:false,stationBay:null,curb:null,avoid:null};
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
  // Reuse ambulances and their independent medical teams. District staging points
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
    ambulance.ready=true;ambulanceMesh.visible=true;
    for(let i=0;i<2;i++)addAmbulance(ambulance);}).catch(console.warn);
  fleet.push(ambulance);
  const ambulances=[ambulance];
  const calls=[],incidentCalls=[],medicalJobs=new Map(),medicalTeams=new Map();let accident=null;
  const team=createAccidentScene(world.scene);
  medicalTeams.set(ambulance,team);
  const crimeScenes=createCrimeScenes(world.scene,world,team);
  const hospitalSite=world.stations.find(s=>s.name==='MERCY HOSPITAL');
  const hospital=new THREE.Vector3(hospitalSite.x,.42,hospitalSite.z+14);
  const hospitalRoad=new THREE.Vector3(hospitalSite.x,0,hospitalSite.z+29);
  ambulance.home.copy(hospitalRoad).add(new THREE.Vector3(9,0,3.2));
  ambulance.mesh.position.copy(ambulance.home);
  let nextMedicalCall=0;
  const custody=createCustodyTransport(world,{reserveUnit,patrol,nearest,drive,roadY,returnToStation,jail:world.stations.find(s=>s.name==='GOTHAM CITY JAIL')});
  const towRoad=createTowRoad(world);
  const rescue=createVehicleRescue(world,{drive,nearest,reserveUnit,engine,towRoad,parkResponder,hitchClear,returnToStation,leaveStation,
    canTow:car=>!car.towedBy&&!([...medicalJobs.values(),...calls].filter(Boolean).some(call=>
      call.vehicles?.includes(car)&&!call.sceneSafe&&call.phase!=='transport'&&call.phase!=='unload'))});
  const duty=createAccidentDuty(world,incidentCalls,reportAccident,team.control,roadY);
  function incidentFor(car){
    return [...medicalJobs.values(),...calls,...incidentCalls].find(call=>call?.vehicles?.includes(car));
  }
  function reportWitness(report){
    const existing=[...medicalJobs.values(),...calls,...incidentCalls].find(call=>call?.witnessId===report.id);
    if(existing){
      existing.fatal=existing.fatal||report.fatal;existing.footage=report.footage||existing.footage;
      if(report.victim&&!existing.victimKey){
        existing.victimKey=report.victim.key;
        existing.rescuePoint.copy(report.position);
        if(![...medicalJobs.values()].includes(existing)&&!calls.includes(existing))calls.push(existing);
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
    if(injury && ![...medicalJobs.values()].includes(call) && !calls.includes(call) && !call.sceneSafe)calls.push(call);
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
  function addAmbulance(source){
    const mesh=source.mesh.clone(true),lights=source.lights.map(lamp=>{
      const light=mesh.children[source.mesh.children.indexOf(lamp)];
      light.material=lamp.material.clone();return light;
    });
    const unit={...source,mesh,lights,modelRoot:mesh.children[source.mesh.children.indexOf(source.modelRoot)],
      home:hospitalRoad.clone(),damage:0,damageZones:null,disabled:0,onFire:false,fireIntensity:0,
      recoveryPending:false,playerRecovery:false,crashSite:false,accidentHold:0,towedBy:null,towing:null,
      claimed:false,siren:false,serviceBusy:false,incidentResponse:false,parkedForResponse:false,goal:null,curb:null};
    mesh.position.copy(unit.home);mesh.visible=false;world.scene.add(mesh);
    fleet.push(unit);ambulances.push(unit);medicalTeams.set(unit,createAccidentScene(world.scene));
    return unit;
  }
  function ensureAmbulance(driven){
    for(const [unit,call] of medicalJobs){
      if(!unit.recoveryPending)continue;
      if(call.phase==='transport'||call.phase==='unload'){
        call.medicalPos=unit.mesh.position.clone();call.rescuePoint=call.medicalPos.clone().add(new THREE.Vector3(2,0,2));
      }
      call.phase='respond';call.age=call.onScene=call.unloadTime=0;call.blocking=true;
      calls.unshift(call);medicalJobs.delete(unit);medicalTeams.get(unit).hide();
      unit.medicalTransport=false;unit.siren=false;unit.incidentResponse=false;unit.serviceBusy=false;
    }
    if(ambulances.every(unit=>unit.recoveryPending||unit.claimed&&unit!==driven)){
      const source=ambulances.find(unit=>unit.ready);
      if(source)addAmbulance(source);
    }
    ambulance=ambulances.includes(driven)?driven:medicalJobs.keys().next().value||ambulances.find(unit=>!unit.recoveryPending)||ambulance;
    accident=medicalJobs.get(ambulance)||null;
  }
  function startAccident(driven,ambulance){
    if(medicalJobs.has(ambulance)||!ambulance.ready||ambulance.recoveryPending||ambulance.claimed&&ambulance!==driven||ambulance!==driven&&(ambulance.medicalRetryAfter||0)>time)return;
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
    const accident=calls.splice(index<0?0:index,1)[0];
    medicalJobs.set(ambulance,accident);accident.progressPhase=null;medicalTeams.get(ambulance).begin(accident);
    const p=accident.medicalPos||accident.pos;
    accident.medicalApproach=null;
    if(accident.medicalBlockedOrigin){
      const node=nearest(p),blocked=accident.medicalBlockedOrigin;
      const options=[node,...node.links.map(link=>({x:node.x+(link.x-node.x)*.25,z:node.z+(link.z-node.z)*.25}))];
      const reachable=options.filter(point=>Math.hypot(point.x-p.x,point.z-p.z)<27);
      reachable.sort((a,b)=>{
        const score=point=>Math.hypot(point.x-p.x,point.z-p.z)-.8*Math.hypot(point.x-blocked.x,point.z-blocked.z);
        return score(a)-score(b);
      });
      if(reachable.length)accident.medicalApproach=new THREE.Vector3(reachable[0].x,0,reachable[0].z);
    }
    const staging=[{x:-203,z:-203},{x:1450,z:145},{x:-1450,z:-145},{x:145,z:1450},{x:-145,z:-1450}];
    staging.sort((a,b)=>(a.x-p.x)**2+(a.z-p.z)**2-(b.x-p.x)**2-(b.z-p.z)**2);
    if(driven!==ambulance&&!ambulance.mesh.visible){
      const nodes=staging.flatMap(site=>{const origin=nearest(site);return [origin,...origin.links];});
      const free=nodes.find(n=>!fleet.some(v=>v!==ambulance&&v.mesh.visible&&Math.hypot(v.mesh.position.x-n.x,v.mesh.position.z-n.z)<9)&&
        !cars.some(v=>v!==ambulance&&Math.hypot(v.mesh.position.x-n.x,v.mesh.position.z-n.z)<8));
      if(free){ambulance.home.set(free.x,0,free.z);ambulance.mesh.position.copy(ambulance.home);ambulance.goal=free;}
      else{medicalJobs.delete(ambulance);calls.unshift(accident);return;}
    }
    leaveStation(ambulance);ambulance.headlights=true;
    ambulance.goal=ambulance.roadLeg=ambulance.routeDestination=ambulance.recoveryPass=ambulance.avoid=ambulance.curb=null;ambulance.trafficWait=ambulance.signalWait=ambulance.recoveryBackoff=ambulance.recoveryYieldUntil=0;
    ambulance.parkedForResponse=false;ambulance.mesh.visible=true;ambulance.siren=true;ambulance.incidentResponse=true;
  }
  function finishAccident(ambulance,accident,delivered=false){
    for(const car of accident?.vehicles||[])if(!car.recoveryPending)car.accidentHold=0;
    if(accident?.patient)world.scene.remove(accident.patient.root);
    if(accident){
      accident.sceneSafe=true;nextMedicalCall=time+12;
      if(delivered)accident.medicalDone=true;
      if(delivered)for(const patient of accident.extraPatients||[]){
        calls.push({...patient,kind:'medical',phase:'respond',age:0,onScene:0,unloadTime:0,sceneSafe:true});
      }
    }
    medicalJobs.delete(ambulance);medicalTeams.get(ambulance)?.hide();ambulance.medicalTransport=false;ambulance.siren=false;ambulance.incidentResponse=false;ambulance.mesh.visible=ambulance.ready;
    ambulance.serviceBusy=false;ambulance.parkedForResponse=false;
    ambulance.goal=ambulance.roadLeg=ambulance.curb=null;
    if(delivered)returnToStation(ambulance);
  }
  function deploy(unit,alternate=false) {
    if(unit.mesh.visible)return true;
    const occupied=p=>fleet.some(v=>v.mesh.visible&&v!==unit&&Math.hypot(v.mesh.position.x-p.x,v.mesh.position.z-p.z)<9);
    if(occupied(unit.home)){
      if(!alternate)return false;
      const origin=nearest(unit.home),node=[origin,...origin.links].find(n=>!occupied(n));
      if(!node)return false;
      unit.home.set(node.x,0,node.z);unit.mesh.position.copy(unit.home);unit.goal=node;unit.roadLeg=null;
    }
    unit.mesh.visible=true;
    if(!fleet.includes(unit))fleet.push(unit);
    return true;
  }
  const circuit=[[-3,1],[-3,-3],[3,-3],[3,1]].map(([x,z])=>nearest({x:x*step,z:z*step}));
  let index=0;
  const point=new THREE.Vector3(),bypassPoint=new THREE.Vector3();
  const streetBlocked={};
  function setRoadPosition(unit,out,x,z){
    out.set(x,0,z);
    out.y=unit.home&&z<unit.home.z+8&&Math.abs(x-unit.home.x)<.1&&z>=unit.home.z ? .42 : roadY(x,z);
  }
  const sweep=new THREE.Vector3(),trailerPoint=new THREE.Vector3();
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
    const trailer=unit.towing;
    let trailerYaw=yaw;
    if(trailer){
      const pose=towRoad.trailerPose(unit,position.x,position.z,yaw,trailer);
      trailerPoint.set(pose.x,towRoad.surface(pose.x,pose.z)??position.y,pose.z);trailerYaw=pose.yaw;
      if(world.pedestrianBlocked?.(trailer,trailerPoint,trailerYaw))return streetBlocked;
    }
    // The same oriented static footprint as civilian traffic ignores
    // traversable curbs and station aprons. The fallback is for worlds
    // which do not supply the street collision index.
    if(!world.pedestrianBlocked)for(const b of nearby(position,4)){
      if(b.bridgeDeck||b.max.y<=position.y+.55||b.min.y>=position.y+unit.height)continue;
      if(position.x>b.min.x-1&&position.x<b.max.x+1&&position.z>b.min.z-1&&position.z<b.max.z+1)return streetBlocked;
    }
    for(const other of cars){
      if(other===unit||other.towedBy===unit||other.emergency&&!other.mesh.visible)continue;
      const q=other.mesh.position;
      if(Math.abs(q.x-position.x)>12||Math.abs(q.z-position.z)>12||Math.abs(q.y-position.y)>1.7)continue;
      const angle=other.mesh.rotation.y;
      if(trailer&&other!==trailer&&overlapsAt(trailer,trailerPoint,trailerYaw,other,q,angle,.15)&&
        (!overlapsAt(trailer,trailer.mesh.position,trailer.mesh.rotation.y,other,q,angle,.15)||q.distanceToSquared(trailerPoint)<q.distanceToSquared(trailer.mesh.position)))return other;
      if(!overlapsAt(unit,position,yaw,other,q,angle,.35))continue;
      if(q.distanceToSquared(position)>q.distanceToSquared(p)&&overlapsAt(unit,p,unit.mesh.rotation.y,other,q,angle,.35))continue;
      return other;
    }
    return null;
  }
  function hitchClear(unit,car,yaw){
    const p=unit.mesh.position,length=unit.halfW+car.halfW+.15;
    const spot=new THREE.Vector3(p.x-Math.cos(yaw)*length,p.y+.12,p.z+Math.sin(yaw)*length);
    if(world.pedestrianBlocked?.(car,spot,yaw)||movementBlocker(unit,p,yaw))return false;
    return !cars.some(other=>other!==car&&other!==unit&&other.mesh.visible!==false&&
      overlapsAt(car,spot,yaw,other,other.mesh.position,other.mesh.rotation.y,.35));
  }
  function leaveStation(unit){
    unit.returningToStation=false;unit.stationParked=false;unit.stationBay=null;unit.stationLastBay=null;unit.stationDestination=null;unit.stationParkingSignal=0;
  }
  function returnToStation(unit){
    unit.siren=false;unit.incidentResponse=false;unit.parkedForResponse=false;unit.resumeDriving=false;
    if(unit.stationParked||unit.returningToStation)return;
    unit.returningToStation=true;unit.headlights=true;unit.stationBay=null;unit.stationLastBay=null;unit.stationParkingSignal=0;
    const p=unit.mesh.position;
    const destinations=bays.filter(b=>b.kind===unit.emergency);
    unit.stationDestination=destinations.reduce((best,b)=>!best||Math.hypot(b.stationX-p.x,b.stationZ-p.z)<Math.hypot(best.stationX-p.x,best.stationZ-p.z)?b:best,null);
    unit.goal=unit.roadLeg=unit.routeDestination=unit.recoveryPass=unit.avoid=null;
  }
  function driveToStation(unit,dt){
    const p=unit.mesh.position;
    if(!unit.stationBay){
      const candidates=bays.filter(b=>b.kind===unit.emergency&&b!==unit.stationLastBay&&(!unit.stationDestination||Math.hypot(b.stationX-unit.stationDestination.stationX,b.stationZ-unit.stationDestination.stationZ)<(unit.emergency==='police'?step+.1:1))&&
        !fleet.some(other=>other!==unit&&other.stationBay&&Math.hypot(other.stationBay.bay.x-b.x,other.stationBay.bay.z-b.z)<7.5));
      const score=b=>{
        const cross=b.axis==='x'?'z':'x',axis=b.axis;
        const heading=axis==='x'?Math.cos(unit.mesh.rotation.y):-Math.sin(unit.mesh.rotation.y);
        const nearby=Math.abs(p[cross]-b.center)<8&&(b.along-p[axis])*b.sign>=-1&&heading*b.sign>.8;
        return (p.x-b.stationX)**2+(p.z-b.stationZ)**2+(p.x-b.x)**2*.01+(p.z-b.z)**2*.01-(nearby?1800:0);
      };
      candidates.sort((a,b)=>score(a)-score(b));
      const bay=candidates.find(b=>!blockerAt(unit,new THREE.Vector3(b.x,0,b.z),b.yaw));
      if(!bay){unit.stationLastBay=null;return;}
      const target={x:bay.x,z:bay.z,arrival:{axis:bay.axis,sign:bay.sign,
        entry:{x:bay.axis==='x'?bay.stationX-bay.sign*half:bay.center,
          z:bay.axis==='z'?bay.stationZ-bay.sign*half:bay.center}}};
      unit.stationBay={bay,target,parking:false,wait:0};
    }
    const state=unit.stationBay,{bay,target}=state,cross=bay.axis==='x'?'z':'x';
    const yaw=unit.mesh.rotation.y,heading=bay.axis==='x'?Math.cos(yaw):-Math.sin(yaw);
    const remaining=(bay.along-p[bay.axis])*bay.sign;
    if(!state.parking&&remaining>=-.3&&remaining<13&&heading*bay.sign>.91&&Math.abs(p[cross]-bay.center)<7){
      state.parking=true;unit.goal=unit.roadLeg=unit.routeDestination=unit.recoveryPass=null;
    }
    if(!state.parking){
      const before=p.clone();
      drive(unit,target,dt,11);
      if(before.distanceToSquared(p)<.0001)state.wait+=dt;else state.wait=0;
      if(state.wait>32){unit.stationLastBay=bay;unit.stationBay=null;unit.goal=unit.roadLeg=unit.routeDestination=null;}
      return;
    }
    unit.stationParkingSignal=1;
    const dx=bay.x-p.x,dz=bay.z-p.z,distance=Math.hypot(dx,dz);
    if(distance<.12&&!movementBlocker(unit,new THREE.Vector3(bay.x,0,bay.z),bay.yaw)){
      p.set(bay.x,0,bay.z);unit.mesh.rotation.set(0,bay.yaw,0,'YXZ');
      unit.returningToStation=false;unit.stationParked=true;unit.stationParkingSignal=0;
      unit.goal=unit.roadLeg=null;unit.headlights=false;unit.actualSpeed=unit.pedestrianSpeed=0;
      return;
    }
    point.copy(p);
    point[bay.axis]+=Math.sign(bay.along-p[bay.axis])*Math.min(Math.abs(bay.along-p[bay.axis]),dt*2.6);
    point[cross]+=THREE.MathUtils.clamp(bay[cross]-p[cross],-dt*1.1,dt*1.1);
    setRoadPosition(unit,point,point.x,point.z);
    const angle=Math.atan2(p.z-point.z,point.x-p.x);
    const delta=Math.atan2(Math.sin(angle-bay.yaw),Math.cos(angle-bay.yaw));
    const parkingYaw=bay.yaw+THREE.MathUtils.clamp(delta,-.35,.35);
    if(!movementBlocker(unit,point,parkingYaw)){p.copy(point);unit.mesh.rotation.y=parkingYaw;state.wait=0;}
    else if((state.wait+=dt)>8){unit.stationLastBay=bay;unit.stationBay=null;unit.goal=unit.roadLeg=unit.routeDestination=null;unit.stationParkingSignal=0;}
  }
  const sideForParking=(axis,dx,dz)=>axis==='x'?Math.sign(dx):-Math.sign(dz);
  function parkResponder(unit,dt){
    unit.parkedForResponse=true;unit.recoveryPass=unit.roadLeg=unit.goal=null;
    const p=unit.mesh.position,yaw=unit.mesh.rotation.y;
    const dx=Math.cos(yaw),dz=-Math.sin(yaw);
    const axis=Math.abs(dx)>Math.abs(dz)?'x':'z',cross=axis==='x'?'z':'x';
    const center=Math.round((p[cross]-half)/step)*step+half;
    if(Math.abs(p[cross]-center)>6)return;
    const intersection=Math.round((p[axis]-half)/step)*step+half;
    const sign=axis==='x'?Math.sign(dx):Math.sign(dz);
    const distance=(p[axis]-intersection)*sign;
    // If already inside the junction, clear it before stopping at the curb.
    if(unit.recoveryYieldUntil>time&&!unit.towing){
      const lateral=center+sideForParking(axis,dx,dz)*Math.min(6.1,7.5-unit.halfD);
      for(const direction of [1,-1,0]){
        bypassPoint.copy(p);
        bypassPoint[axis]+=sign*direction*dt*3;
        bypassPoint[cross]+=THREE.MathUtils.clamp(lateral-p[cross],-dt*3,dt*3);
        setRoadPosition(unit,bypassPoint,bypassPoint.x,bypassPoint.z);
        if((unit.emergency!=='tow'||towRoad.fits(unit,bypassPoint.x,bypassPoint.z,yaw))&&!movementBlocker(unit,bypassPoint,yaw)){
          if(p.distanceToSquared(bypassPoint)>.000001)p.copy(bypassPoint);
          return;
        }
      }
    }
    if(Math.abs(distance)<11){
      bypassPoint.copy(p);bypassPoint[axis]+=sign*Math.min(4*dt,11-distance);
      setRoadPosition(unit,bypassPoint,bypassPoint.x,bypassPoint.z);
      if((unit.emergency!=='tow'||towRoad.fits(unit,bypassPoint.x,bypassPoint.z,yaw))&&!movementBlocker(unit,bypassPoint,yaw))p.copy(bypassPoint);
      return;
    }
    const side=axis==='x'?Math.sign(dx):-Math.sign(dz);
    const target=center+side*Math.min(5.8,7.5-unit.halfD);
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
    const clearDistance=unit.halfW+pass.blocker.halfW+1+(unit.towing?unit.halfW+unit.towing.halfW*2+.15:0);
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
  function responsePriority(unit){
    if(!unit.incidentResponse&&!unit.accident&&!unit.siren)return 0;
    if(unit.medicalTransport)return 5;
    if(unit.emergency==='fire')return 4;
    if(unit.emergency==='medical')return 3;
    if(unit.emergency==='police')return 2;
    if(unit.emergency==='tow')return 1;
    return 0;
  }
  function drive(unit,target,dt,speed) {
    const p=unit.mesh.position;
    if(unit.disabled>0||unit.onFire||unit.towedBy||unit.recoveryPending)return;
    if(unit.claimed)return;
    if(unit.recoveryYieldUntil>time&&!unit.towing){
      unit.trafficYielding=true;parkResponder(unit,dt);return;
    }
    if(unit.trafficYielding){
      unit.trafficYielding=false;unit.parkedForResponse=false;
    }
    // A blocked recovery truck may be nose-to-nose with a driver in a
    // junction. Back out a few metres using swept collision checks before
    // taking a different route. Never reverse a loaded tow combination.
    if(unit.recoveryBackoff>0&&!unit.towing){
      const yaw=unit.mesh.rotation.y,travel=Math.min(unit.recoveryBackoff,3*dt);
      setRoadPosition(unit,point,p.x-Math.cos(yaw)*travel,p.z+Math.sin(yaw)*travel);
      if((unit.emergency!=='tow'||towRoad.fits(unit,point.x,point.z,yaw))&&!movementBlocker(unit,point,yaw)){
        p.copy(point);unit.recoveryBackoff-=travel;
        if(unit.recoveryBackoff>.01)return;
      }
      unit.recoveryBackoff=0;unit.goal=unit.roadLeg=unit.routeDestination=unit.recoveryPass=null;
    }
    if(unit.home?.y>.3&&Math.abs(p.x-unit.home.x)<1.5&&p.z>=unit.home.z-.2&&p.z<unit.home.z+18.8&&!unit.roadLeg){
      const exitZ=unit.home.z+16+(target.x>=p.x?3.2:-3.2);
      if(p.z<exitZ-.1){
        point.copy(p);point.z=Math.min(exitZ,p.z+Math.min(speed,5)*dt);
        setRoadPosition(unit,point,point.x,point.z);
        if(!movementBlocker(unit,point,-Math.PI/2)){
          unit.mesh.rotation.set(0,-Math.PI/2,0,'YXZ');p.copy(point);
        }
        return;
      }
    }
    if(unit.avoid&&unit.avoid.until<=time)unit.avoid=null;
    const plan=routing.next(unit,target);
    if(!plan){unit.trafficWait=(unit.trafficWait||0)+dt;return;}
    const {axis,sign:direction}=plan,cross=axis==='x'?'z':'x';
    const alongX=axis==='x',goal=plan.point;
    if(!plan.align&&world.responderMayProceed&&!world.responderMayProceed(unit,unit.goal)){
      unit.signalWait=(unit.signalWait||0)+dt;return;
    }
    unit.signalWait=0;
    speed=Math.min(speed,world.pedestrianSpeedLimit?.(unit,goal,dt)??Infinity,plan.align?2.5:plan.turn?7.5:Infinity);
    if(speed<.01){
      unit.stationPedestrianWait=(unit.stationPedestrianWait||0)+dt;
      if((!unit.returningToStation&&!unit.siren)||unit.stationPedestrianWait<2)return;
      // A stopped driver may inch forward into free space after giving way.
      // The swept pedestrian footprint still rejects any actual contact.
      speed=.55;
    }else unit.stationPedestrianWait=0;
    if(plan.turn)unit.recoveryPass=null;
    if(unit.recoveryPass){
      if(passResponder(unit,dt,speed))return;
      unit.recoveryPass=null;
    }
    const dx=goal.x-p.x,dz=goal.z-p.z,distance=Math.hypot(dx,dz);
    if(distance<.001){routing.accepted(unit,plan);return;}
    const fraction=Math.min(1,speed*dt/distance);
    if(!plan.turn&&Math.abs(goal[axis]-p[axis])>1){
      const stepLength=Math.min(Math.abs(goal[axis]-p[axis]),speed*dt);
      point.copy(p);point[axis]+=stepLength*direction;
      point[cross]+=THREE.MathUtils.clamp(goal[cross]-p[cross],-speed*dt*.48,speed*dt*.48);
      setRoadPosition(unit,point,point.x,point.z);
    }else setRoadPosition(unit,point,p.x+dx*fraction,p.z+dz*fraction);
    let yaw=plan.align?desiredYawForPass(axis,direction):Math.atan2(p.z-point.z,point.x-p.x);
    if(plan.turn){
      const old=unit.mesh.rotation.y,delta=Math.atan2(Math.sin(yaw-old),Math.cos(yaw-old));
      if(Math.abs(delta)>1.6&&plan.turn.t>0){
        plan.turn.start={x:p.x,z:p.z};plan.turn.t=0;return;
      }
    }
    if(unit.emergency==='tow'&&!towRoad.fits(unit,point.x,point.z,yaw)){
      // Preserve the right-hand lane if the trailer cannot rotate yet.
      yaw=desiredYawForPass(axis,direction);
      if(!towRoad.fits(unit,point.x,point.z,yaw)){
        unit.trafficWait=(unit.trafficWait||0)+dt;
        if(unit.trafficWait>3 && plan.turn && plan.turn.t<.55){
          unit.avoid={from:plan.leg.to,to:plan.turn.exit,until:time+32};
          plan.leg.turn=null;
        }
        return;
      }
    }
    const other=movementBlocker(unit,point,yaw);
    if(other){
      if(other===streetBlocked){
        unit.trafficWait=(unit.trafficWait||0)+dt;
        if(unit.trafficWait>5&&plan.turn&&plan.turn.t<.7){
          unit.avoid={from:plan.leg.to,to:plan.turn.exit,until:time+32};
          plan.leg.turn=null;unit.trafficWait=0;
        }
        return;
      }
      reportBlockage(unit,other);
      if(unit.siren&&other.emergency&&(!other.incidentResponse||other.parkedForResponse||responsePriority(unit)>responsePriority(other))&&
        !other.claimed&&!other.towing&&!other.recoveryPending&&!other.medicalTransport){
        // Idle response vehicles give an occupied recovery convoy space.
        other.recoveryYieldUntil=time+3;
      }
      if(unit.siren&&!other.emergency)other.yieldFor=unit;
      const q=other.mesh.position;
      if(!plan.turn&&((q.x-p.x)*Math.cos(desiredYawForPass(axis,direction))-(q.z-p.z)*Math.sin(desiredYawForPass(axis,direction)))<0){
        const angle=desiredYawForPass(axis,direction);
        bypassPoint.copy(p);bypassPoint.x+=Math.cos(angle)*Math.min(3,speed)*dt;
        bypassPoint.z-=Math.sin(angle)*Math.min(3,speed)*dt;
        setRoadPosition(unit,bypassPoint,bypassPoint.x,bypassPoint.z);
        if((unit.emergency!=='tow'||towRoad.fits(unit,bypassPoint.x,bypassPoint.z,angle))&&!movementBlocker(unit,bypassPoint,angle)){
          p.copy(bypassPoint);unit.trafficWait=0;return;
        }
      }
      const incidentBlocker=other.emergency||other.accidentHold>0||other.recoveryPending||other.parkedForResponse;
      const stationary=Math.abs(other.pedestrianSpeed||other.actualSpeed||0)<1.25;
      // Make room on the correct half of the street. Never reverse into
      // oncoming traffic or begin an opposing-lane pass at an intersection.
      if((unit.siren||unit.returningToStation&&unit.trafficWait>2.5)&&!plan.align&&!plan.turn&&(incidentBlocker||stationary)){
        const lane=plan.leg.to[cross],side=alongX?direction:-direction;
        const oncoming=Math.cos(unit.mesh.rotation.y-other.mesh.rotation.y)<-.65;
        for(const displacement of [.2,1.15,5.6,6.5,-2.2,-3.2,-4.5]){
          if(oncoming&&displacement<1.5)continue;
          if(displacement<0){
            const available=(unit.goal[axis]-p[axis])*direction;
            if(available<12||(!incidentBlocker&&Math.abs(p[axis]-Math.round((p[axis]-half)/step)*step-half)<16))continue;
            const occupied=cars.some(car=>{
              if(car===unit||car===other||car.towedBy===unit)return false;
              const pos=car.mesh.position;
              if(Math.abs(pos.y-p.y)>1.7||Math.abs(pos[cross]-lane-displacement*side)>car.halfD+unit.halfD+1)return false;
              const along=(pos[axis]-p[axis])*direction;
              return along>-12&&along<Math.max(30,Math.abs(q[axis]-p[axis])+20);
            });
            if(occupied)continue;
          }
          const shift=displacement*side;
          let clear=true;
          for(const d of [-5,0,5]){
            bypassPoint.copy(q);bypassPoint[axis]+=d;bypassPoint[cross]=lane+shift;
            setRoadPosition(unit,bypassPoint,bypassPoint.x,bypassPoint.z);
            if((unit.emergency==='tow'&&!towRoad.fits(unit,bypassPoint.x,bypassPoint.z,desiredYawForPass(axis,direction)))||blockerAt(unit,bypassPoint,desiredYawForPass(axis,direction))){clear=false;break;}
          }
          if(!clear)continue;
          unit.recoveryPass={blocker:other,axis,cross,direction,lane,offset:shift};
          if(passResponder(unit,dt,speed))return;
          unit.recoveryPass=null;
        }
      }
      unit.trafficWait=(unit.trafficWait||0)+dt;
      if(unit.emergency&&!unit.towing&&unit.trafficWait>3&&stationary){
        unit.recoveryBackoff=5;unit.trafficWait=0;
        if(plan.turn)unit.avoid={from:plan.leg.to,to:plan.turn.exit,until:time+32};
        return;
      }
      if(unit.trafficWait>4&&plan.turn&&plan.turn.t<.55&&stationary){
        // Choose another exit before committing to the outgoing lane.
        // Avoid the blocked edge across the entire detour.
        unit.avoid={from:plan.leg.to,to:plan.turn.exit,until:time+32};
        plan.leg.turn=null;unit.trafficWait=0;
      }
      return;
    }
    unit.trafficWait=0;
    unit.mesh.rotation.set(0,yaw,Math.atan2(point.y-p.y,Math.min(distance,speed*dt)),'YXZ');
    p.copy(point);routing.accepted(unit,plan);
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
  function beginTreatment(ambulance,accident){
    accident.phase='treat';accident.onScene=0;
    if(accident.kind==='witness')world.takeMedicalVictim?.(accident.victimKey);
    ambulance.siren=false;ambulance.parkedForResponse=true;ambulance.serviceBusy=true;
  }
  function beginUnload(ambulance,accident){
    accident.phase='unload';accident.unloadTime=0;
    accident.unloadDuration=Math.max(7,ambulance.mesh.position.distanceTo(hospital)/2.8);
    ambulance.siren=false;ambulance.serviceBusy=true;
  }
  function serviceTask(driven){
    if(ambulances.includes(driven)){
      const ambulance=driven,accident=medicalJobs.get(driven);
      if(!accident)return {text:'Awaiting medical dispatch'};
      const phase=accident.phase;
      const point=phase==='transport'||phase==='unload'?(accident.hospitalDrop||hospitalRoad):(accident.medicalPos||accident.pos);
      const near=ambulance.mesh.position.distanceTo(point)<17;
      const label=phase==='respond'?'PATIENT PICKUP':phase==='transport'?'MERCY HOSPITAL':phase==='treat'?'LOADING PATIENT':'UNLOADING PATIENT';
      const text=phase==='respond'||phase==='transport'?(near?'STOP · X '+(phase==='respond'?'LOAD PATIENT':'UNLOAD AT HOSPITAL'):label):label+' · '+Math.ceil(Math.max(0,phase==='treat'?15-accident.onScene:(accident.unloadDuration||7)+.2-accident.unloadTime))+'s';
      return {point,label,text};
    }
    return rescue.serviceTask(driven);
  }
  function serviceInteract(driven,speed){
    if(Math.abs(speed)>1)return false;
    const ambulance=driven,accident=medicalJobs.get(driven);
    if(accident){
      if(accident.phase==='respond'&&ambulance.mesh.position.distanceTo(accident.medicalPos||accident.pos)<(accident.kind==='witness'?22:17)){beginTreatment(ambulance,accident);return true;}
      if(accident.phase==='transport'&&ambulance.mesh.position.distanceTo(hospitalRoad)<17){beginUnload(ambulance,accident);return true;}
    }
    return rescue.serviceInteract(driven,speed);
  }
  function toggle(car) {
    if(!car?.emergency)return;
    unlockAudio();car.siren=!car.siren;
  }
  function update(dt,player,driven,pursuit,backup,fire,level,blind,enforceTraffic=true) {
    time+=dt;scan-=dt;ensureAmbulance(driven);
    for(const unit of ambulances)startAccident(driven,unit);
    ensureAmbulance(driven);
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
      const availableEngine=fleet.find(unit=>unit!==engine&&unit.emergency==='fire'&&!unit.serviceOnly&&!unit.claimed&&!unit.recoveryPending&&!unit.onFire);
      engine=availableEngine||reserveUnit(engine);engine.damage=0;engine.disabled=0;engine.onFire=false;engine.recoveryPending=false;engine.towedBy=null;engine.home=engine.home.clone();
    }
    if(fire)deploy(engine,true);
    for(const [i,unit] of cops.entries()){
      if(!unit.mesh.visible||unit===duty.cruiser||unit===driven||unit.claimed||unit.recoveryPending)continue;
      const crashCall=crashUnits.get(unit);
      const incident=crashCall||(unit===accidentCop?accident:null);
      const wasParked=unit.parkedForResponse;
      unit.accident=Boolean(incident);unit.parkedForResponse=false;
      if(incident){
        leaveStation(unit);unit.wasDispatched=true;unit.siren=true;unit.headlights=true;release(unit);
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
              incident.searchIndex=0;unit.goal=unit.roadLeg=unit.curb=unit.recoveryPass=null;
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
      if(responding){leaveStation(unit);unit.wasDispatched=true;unit.headlights=true;release(unit);}
      else {
        if((unit.wasDispatched||unit.resumeDriving)&&!unit.stop){unit.wasDispatched=false;returnToStation(unit);}
        if(unit.returningToStation){driveToStation(unit,dt);continue;}
        if(unit.stationParked)continue;
        if(enforceTraffic&&trafficStop(unit,dt)){unit.wasDispatched=true;continue;}
      }
      if(pursuit&&blind&&responding)continue;
      let target=responding?objective:unit.district?unit.route[unit.routeIndex]:circuit[(index+i)%circuit.length];
      if(unit.volunteer&&!responding&&!unit.resumeDriving)continue;
      if(!responding && Math.hypot(target.x-unit.mesh.position.x,target.z-unit.mesh.position.z)<10){
        if(unit.district){unit.routeIndex=(unit.routeIndex+1)%unit.route.length;target=unit.route[unit.routeIndex];}
        else index=(index+1)%circuit.length;
      }
      if(responding && Math.hypot(unit.mesh.position.x-target.x,unit.mesh.position.z-target.z)<(wasParked?16:13)){parkResponder(unit,dt);continue;}
      drive(unit,target,dt,responding?29+level*2:12);
    }
    if(engine.mesh.visible&&engine!==driven&&!engine.claimed&&!engine.recoveryPending) {
      const wasResponding=engine.siren;
      engine.siren=Boolean(fire);engine.parkedForResponse=Boolean(fire&&engine.mesh.position.distanceTo(fire)<=(engine.parkedForResponse?19:16));
      if((wasResponding||engine.resumeDriving)&&!fire){
        returnToStation(engine);
      }
      if(fire) {
        leaveStation(engine);engine.headlights=true;
        if(!engine.parkedForResponse)drive(engine,fire,dt,25);
        else parkResponder(engine,dt);
      } else if(engine.returningToStation)driveToStation(engine,dt);
    }
    for(const [ambulance,accident] of medicalJobs){
      accident.age+=dt;
      const manual=driven===ambulance;
      const before=ambulance.mesh.position.clone();
      if(accident.phase==='respond'){
        if(!manual){
          ambulance.siren=true;
          const patientSite=accident.medicalPos||accident.pos;
          const distance=ambulance.mesh.position.distanceTo(patientSite);
          const approach=accident.medicalApproach||patientSite;
          const reachable=distance<=(accident.kind==='witness'?22:20)||distance<30&&
            (ambulance.trafficWait>2||accident.medicalApproach&&ambulance.mesh.position.distanceTo(approach)<8);
          const burning=(accident.vehicles||[]).some(car=>car.onFire);
          if(!reachable)drive(ambulance,approach,dt,23);
          else if(burning){parkResponder(ambulance,dt);ambulance.siren=false;}
          else beginTreatment(ambulance,accident);
        }
      }else if(accident.phase==='treat'){
        accident.onScene+=dt;
        if(!manual)parkResponder(ambulance,dt);
        if(accident.onScene>=15){
          accident.phase='transport';accident.age=0;ambulance.medicalTransport=true;ambulance.siren=true;
          // Ambulances use separate curb spaces along the hospital frontage.
          const bays=[0,-12,12,-18,18].map(offset=>hospitalRoad.clone().add(new THREE.Vector3(offset,0,0)));
          const occupied=[...medicalJobs.values()].filter(call=>call!==accident&&call.hospitalDrop&&(call.phase==='transport'||call.phase==='unload'));
          accident.hospitalDrop=bays.find(bay=>!occupied.some(call=>call.hospitalDrop.distanceToSquared(bay)<64))||hospitalRoad;ambulance.parkedForResponse=false;ambulance.serviceBusy=false;
          ambulance.goal=null;ambulance.roadLeg=ambulance.routeDestination=ambulance.recoveryPass=ambulance.avoid=ambulance.curb=null;
          accident.sceneSafe=true;
          for(const vehicle of accident.vehicles||[])if(!vehicle.recoveryPending)vehicle.accidentHold=0;
        }
      }else if(accident.phase==='transport'){
        if(!manual){
          ambulance.siren=true;
          const target=accident.hospitalDrop||hospitalRoad;
          const distance=ambulance.mesh.position.distanceTo(target);
          const nearHospital=ambulance.mesh.position.distanceTo(hospitalRoad)<36;
          if(distance>13&&ambulance.mesh.position.distanceTo(hospitalRoad)>30&&!(nearHospital&&(ambulance.trafficWait>1.5||ambulance.signalWait>3)))drive(ambulance,target,dt,25);
          else beginUnload(ambulance,accident);
        }
      }else{
        accident.unloadTime+=dt;ambulance.siren=false;
      }
      if(ambulance.mesh.children[2])spin(ambulance.mesh.children[2],before.distanceTo(ambulance.mesh.position));
      medicalTeams.get(ambulance).update(accident,ambulance,hospital,dt);
      // A jam can trap an ambulance in a repeated approach. Reassign
      // the casualty to another crew if the current one cannot progress.
      const traveling=accident.phase==='respond'||accident.phase==='transport';
      const goal=accident.phase==='transport'?(accident.hospitalDrop||hospitalRoad):(accident.medicalApproach||accident.medicalPos||accident.pos);
      const distance=ambulance.mesh.position.distanceTo(goal);
      if(accident.progressPhase!==accident.phase||distance<(accident.bestDistance??Infinity)-3||
        !accident.progressPosition||ambulance.mesh.position.distanceToSquared(accident.progressPosition)>20**2){
        accident.progressPhase=accident.phase;accident.bestDistance=distance;accident.progressAge=accident.age;
        accident.progressPosition=ambulance.mesh.position.clone();
      }
      const waitingForFire=accident.phase==='respond'&&distance<30&&(accident.vehicles||[]).some(car=>car.onFire);
      const stalled=traveling&&!waitingForFire&&accident.age-(accident.progressAge||0)>45;
      if(accident.unloadTime>(accident.unloadDuration||7)+.2){
        if(manual)world.onServiceComplete?.('Patient safely delivered to Mercy Hospital');
        finishAccident(ambulance,accident,true);
      }else if(!manual&&(stalled||accident.age>(accident.phase==='transport'?300:180))){
        accident.medicalBlockedOrigin=ambulance.mesh.position.clone();
        if(accident.phase==='transport'){
          accident.medicalPos=ambulance.mesh.position.clone();accident.rescuePoint=accident.medicalPos.clone().add(new THREE.Vector3(2,0,2));
        }
        accident.phase='respond';accident.age=accident.onScene=accident.unloadTime=0;accident.hospitalDrop=null;ambulance.medicalTransport=false;
        calls.push(accident);medicalJobs.delete(ambulance);medicalTeams.get(ambulance).hide();
        ambulance.medicalRetryAfter=time+12;ambulance.siren=false;ambulance.incidentResponse=false;ambulance.serviceBusy=false;ambulance.goal=ambulance.roadLeg=ambulance.routeDestination=null;
        returnToStation(ambulance);
      }
    }
    ensureAmbulance(driven);
    custody.update(dt);rescue.update(dt,driven);
    for(const unit of fleet){
      if(unit.claimed||unit===driven||unit===duty.cruiser||unit.recoveryPending||unit.towedBy||unit.serviceBusy||unit.onFire||unit.incidentResponse||unit.towing||cops.includes(unit)||unit===engine)continue;
      if(unit.resumeDriving&&unit.emergency)returnToStation(unit);
      if(unit.recoveryYieldUntil>time){
        parkResponder(unit,dt);
        continue;
      }
      if(unit.returningToStation){
        if(unit.parkedForResponse)unit.parkedForResponse=false;
        const p=unit.mesh.position,x=p.x,z=p.z;
        driveToStation(unit,dt);
        const distance=Math.hypot(p.x-x,p.z-z);
        unit.travel=(unit.travel||0)+distance;unit.pedestrianSpeed=unit.actualSpeed=distance/Math.max(dt,.001);
      }
    }
    // Restore autonomous driving after the player exits a vehicle.
    for(const unit of cars){
      if(!unit.resumeDriving||unit.emergency||unit===driven||unit.claimed||unit===duty.cruiser||unit.recoveryPending||unit.towedBy||unit.serviceBusy||unit.onFire)continue;
      if(cops.includes(unit)||unit===engine&&fire||unit===ambulance&&accident||unit.incidentResponse||unit.towing)continue;
      const p=unit.mesh.position;
      if(!unit.returnTarget||Math.hypot(p.x-unit.returnTarget.x,p.z-unit.returnTarget.z)<11){
        const node=unit.roadLeg?.to||nearest(p),choices=node.links.filter(link=>link!==unit.roadLeg?.from);
        unit.returnTarget=choices[Math.abs(fleet.indexOf(unit)+Math.floor(time/3))%choices.length]||node.links[0]||node;
      }
      const x=p.x,z=p.z;
      drive(unit,unit.returnTarget,dt,unit.emergency?11:Math.min(12,unit.speed||11));
      const traveled=Math.hypot(p.x-x,p.z-z);
      unit.pedestrianSpeed=unit.actualSpeed=traveled/Math.max(dt,.001);unit.travel=(unit.travel||0)+traveled;
    }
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
    index=0;nextMedicalCall=0;for(const call of calls)if(call.patient)world.scene.remove(call.patient.root);calls.length=incidentCalls.length=0;for(const [unit,call] of medicalJobs)finishAccident(unit,call);accident=null;custody.reset();rescue.reset();
    for(const unit of [...cops,engine]){
      release(unit);leaveStation(unit);unit.wasDispatched=false;unit.siren=false;unit.accident=false;unit.parkedForResponse=false;unit.recoveryPass=null;unit.disabled=0;unit.goal=unit.roadLeg=unit.curb=unit.avoid=null;
      if(unit.claimed)continue;
      unit.mesh.position.copy(unit.home);
      unit.mesh.rotation.set(0,-Math.PI/2,0,'YXZ');
      unit.mesh.visible=(unit===patrol || unit===engine || unit.district || unit.volunteer) && fleet.includes(unit);
      if(unit.district){unit.routeIndex=1;unit.goal=nearest(unit.home);}
    }
  }
  return {update,toggle,reset,cops,duty,rescue,custody,crimeScenes,get ambulance(){return ambulance;},get ambulances(){return ambulances;},get incidents(){return [...new Set([...medicalJobs.values(),...calls,...incidentCalls].filter(Boolean))];},serviceTask,serviceInteract,reportWitness,reportRescue,reportAccident,reportAircraftCrash,get accident(){return accident;},get engine(){return engine;}};
}
