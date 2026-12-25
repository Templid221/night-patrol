import {createCustodyTransport} from './custodyTransport.js?v=49';
import {createTowRoad} from './towRoad.js';
import {createVehicleRescue} from './vehicleRescue.js?v=65';
import {createAccidentScene} from './accidentScene.js?v=49';
import {ambulanceModel,spin} from './fleetModels.js?v=41';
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
    let distances=paths.get(target);
    if(!distances){
      distances=new Map([[target,0]]);
      const queue=[target];
      for(let i=0;i<queue.length;i++){
        const node=queue[i],distance=distances.get(node)+1;
        for(const link of node.links){
          if(distances.has(link))continue;
          distances.set(link,distance);queue.push(link);
        }
      }
      paths.set(target,distances);
      if(paths.size>8)paths.delete(paths.keys().next().value);
    }
    let best=start,bestDistance=Infinity;
    for(const link of start.links){
      if(link===avoid && start.links.length>1)continue;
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
  const ambulance={mesh:ambulanceMesh,lights:ambulanceLights,emergency:'medical',model:'Mercy Ambulance',
    halfW:3.35,halfD:1.28,height:2.8,home:new THREE.Vector3(),district:true,claimed:false,siren:false,playerService:true};
  ambulance.ready=false;
  ambulanceModel().then(model=>{ambulanceMesh.add(model);ambulance.modelRoot=model;
    const bounds=new THREE.Box3().setFromObject(model);
    ambulance.height=bounds.max.y;ambulance.halfW=(bounds.max.x-bounds.min.x)/2;
    for(const lamp of ambulanceLights)lamp.position.y=ambulance.height+.1;
    ambulance.ready=true;ambulanceMesh.visible=true;}).catch(console.warn);
  fleet.push(ambulance);
  const calls=[],aircraftCalls=[];let accident=null;
  const team=createAccidentScene(world.scene);
  const hospitalSite=world.stations.find(s=>s.name==='MERCY HOSPITAL');
  const hospital=new THREE.Vector3(hospitalSite.x,.42,hospitalSite.z+14);
  const hospitalRoad=new THREE.Vector3(hospitalSite.x,0,hospitalSite.z+29);
  ambulance.home.copy(hospitalRoad).add(new THREE.Vector3(9,0,3.2));
  ambulance.mesh.position.copy(ambulance.home);
  let nextMedicalCall=0;
  const custody=createCustodyTransport(world,{reserveUnit,patrol,nearest,drive,roadY,jail:world.stations.find(s=>s.name==='GOTHAM CITY JAIL')});
  const towRoad=createTowRoad(world);
  const rescue=createVehicleRescue(world,{drive,nearest,reserveUnit,engine,towRoad,
    canTow:car=>!calls.some(call=>call.other===car)&&(!accident||accident.other!==car||accident.phase==='transport'||accident.phase==='unload')});
  function reportAccident(pos,other,source){
    for(const car of [other,source]){
      if(!car||car.damage<(car===source?1:25))continue;
      if(car===other&&!car.isAircraftWreck)world.preserveCar(car);
      rescue.report(car,car===source);
    }
    if(!other)return;
    if(other.isAircraftWreck){
      const call={kind:'aircraft',pos:pos.clone(),other,age:0,onScene:0,phase:'respond',unloadTime:0,policeAge:0,policeOnScene:0};
      calls.unshift(call);
      aircraftCalls.push(call);
      return;
    }
    if(accident && accident.pos.distanceToSquared(pos)<20**2)return;
    if(calls.some(c=>c.pos.distanceToSquared(pos)<20**2))return;
    if(calls.length<6)calls.push({pos:pos.clone(),other,age:0,onScene:0,phase:"respond",unloadTime:0});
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
    accident=calls.shift();team.begin(accident);
    const p=accident.pos;
    const staging=[{x:-203,z:-203},{x:1450,z:145},{x:-1450,z:-145},{x:145,z:1450},{x:-145,z:-1450}];
    staging.sort((a,b)=>(a.x-p.x)**2+(a.z-p.z)**2-(b.x-p.x)**2-(b.z-p.z)**2);
    const node=nearest(staging[0]);
    if(driven!==ambulance){
      ambulance.home.set(node.x,0,node.z);ambulance.mesh.position.copy(ambulance.home);
      ambulance.goal=node;
    }
    ambulance.curb=null;ambulance.parkedForResponse=false;ambulance.mesh.visible=true;ambulance.siren=true;ambulance.incidentResponse=true;
  }
  function finishAccident(){
    if(accident?.other && !accident.other.recoveryPending)accident.other.accidentHold=0;
    if(accident?.patient)world.scene.remove(accident.patient.root);
    if(accident)nextMedicalCall=time+12;
    accident=null;team.hide();ambulance.siren=false;ambulance.incidentResponse=false;ambulance.mesh.visible=ambulance.ready;
    ambulance.serviceBusy=false;ambulance.parkedForResponse=false;
    ambulance.goal=ambulance.curb=null;
  }
  function deploy(unit) {
    if(unit.mesh.visible || fleet.some(v=>v.mesh.visible && v!==unit && v.mesh.position.distanceTo(unit.home)<9)) return;
    unit.mesh.visible=true;
    if(!fleet.includes(unit))fleet.push(unit);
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
  function blockerAt(unit,position,alongX){
    const p=unit.mesh.position;
    for(const b of nearby(position,4)){
      if(b.bridgeDeck||b.max.y<=position.y+.5||b.min.y>=position.y+unit.height)continue;
      if(position.x>b.min.x-1&&position.x<b.max.x+1&&position.z>b.min.z-1&&position.z<b.max.z+1)return streetBlocked;
    }
    for(const other of cars){
      if(other===unit||other.towedBy===unit)continue;
      const q=other.mesh.position;
      if(Math.abs(q.x-position.x)>8||Math.abs(q.z-position.z)>8||Math.abs(q.y-position.y)>1.7)continue;
      const clearance=unit.halfW+other.halfW+.15;
      const lateral=Math.abs(alongX?q.z-position.z:q.x-position.x);
      const across=Math.abs(Math.sin(other.mesh.rotation.y+(alongX?0:Math.PI/2)));
      if(lateral<unit.halfD+other.halfD+across*(other.halfW-other.halfD)&&
        q.distanceToSquared(position)<clearance**2&&q.distanceToSquared(position)<q.distanceToSquared(p))return other;
    }
    return null;
  }
  function parkResponder(unit,dt){
    unit.parkedForResponse=true;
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
    if(!blockerAt(unit,bypassPoint,axis==='x'))p.copy(bypassPoint);
  }
  const desiredYawForPass=(axis,direction)=>axis==='x'?(direction>0?0:Math.PI):direction>0?-Math.PI/2:Math.PI/2;
  function passResponder(unit,dt,speed){
    const pass=unit.recoveryPass,p=unit.mesh.position,q=pass.blocker.mesh.position;
    const {axis,cross,direction,lane,offset}=pass;
    const clearDistance=unit.halfW+pass.blocker.halfW+1;
    if(!pass.blocker.mesh.visible||(p[axis]-q[axis])*direction>clearDistance||Math.abs(q[cross]-lane)>5){
      unit.recoveryPass=null;return false;
    }
    const approach=(q[axis]-p[axis])*direction;
    const sideStep=THREE.MathUtils.clamp(lane+offset-p[cross],-dt*8,dt*8);
    const forward=approach>0&&approach<clearDistance&&Math.abs(sideStep)>.001?0:Math.min(speed,10)*dt*direction;
    bypassPoint.copy(p);bypassPoint[axis]+=forward;bypassPoint[cross]+=sideStep;
    setRoadPosition(unit,bypassPoint,bypassPoint.x,bypassPoint.z);
    if(unit.emergency==='tow'&&!towRoad.fits(unit,bypassPoint.x,bypassPoint.z,desiredYawForPass(axis,direction)))return false;
    if(blockerAt(unit,bypassPoint,axis==='x'))return false;
    const desiredYaw=desiredYawForPass(axis,direction);
    const angle=Math.atan2(p.z-bypassPoint.z,bypassPoint.x-p.x)-desiredYaw;
    const turn=THREE.MathUtils.clamp(Math.atan2(Math.sin(angle),Math.cos(angle)),-.52,.52);
    const yaw=desiredYaw+turn;
    unit.mesh.rotation.y=unit.emergency==='tow'&&!towRoad.fits(unit,bypassPoint.x,bypassPoint.z,yaw)?desiredYaw:yaw;
    p.copy(bypassPoint);unit.trafficWait=0;return true;
  }
  function drive(unit,target,dt,speed) {
    const p=unit.mesh.position;
    if(unit.disabled>0 || unit.onFire || unit.towedBy) return;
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
        unit.goal=nextHop(start,destination,unit.avoid);
        unit.avoid=null;
      }
    }
    if(world.responderMayProceed&&!world.responderMayProceed(unit,unit.goal))return;
    if(unit.recoveryPass&&passResponder(unit,dt,speed))return;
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
    const other=blockerAt(unit,point,alongX);
    if(other){
      if(other===streetBlocked)return;
      const q=other.mesh.position;
      const incidentBlocker=other.emergency||other.accidentHold>0||other.recoveryPending;
      if(unit.siren&&incidentBlocker&&!unit.towing){
        // Prefer the right side of a stationary responder or wreck. A
        // second lane is considered only after checking its entire footprint.

        const lane=unit.goal[cross];
        const side=alongX?direction:-direction;
        for(const offset of [4.6*side,-4.6*side]){
          let clear=true;
          for(const distance of [-5,0,5]){
            bypassPoint.copy(q);bypassPoint[axis]+=distance;bypassPoint[cross]=lane+offset;
            setRoadPosition(unit,bypassPoint,bypassPoint.x,bypassPoint.z);
            if((unit.emergency==='tow'&&!towRoad.fits(unit,bypassPoint.x,bypassPoint.z,desiredYawForPass(axis,direction)))||blockerAt(unit,bypassPoint,alongX)){clear=false;break;}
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
      if(other.emergency&&other.goal&&!other.claimed&&unit.goal.links&&yields&&
        (other.goal.x-q.x)*dx+(other.goal.z-q.z)*dz<0){
        const back=nodes.get(key(unit.goal.x-Math.sign(dx)*(alongX?step:0),
          unit.goal.z-Math.sign(dz)*(alongX?0:step)));
        if(back){unit.avoid=unit.goal;unit.goal=back;}
      }
      if(unit.siren&&unit.goal.links&&(!other.emergency||yields||other.parkedForResponse)){
        unit.trafficWait=(unit.trafficWait||0)+dt;
        if(unit.trafficWait>=1.8){
          const ahead=unit.goal,axis=alongX?'x':'z',cross=alongX?'z':'x';
          const previous=ahead.links.find(link=>link[cross]===ahead[cross]&&(link[axis]-p[axis])*(ahead[axis]-p[axis])<=0);
          if(previous){unit.goal=previous;unit.avoid=ahead;}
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
      if(accident.phase==='respond'&&ambulance.mesh.position.distanceTo(accident.pos)<17){beginTreatment();return true;}
      if(accident.phase==='transport'&&ambulance.mesh.position.distanceTo(hospitalRoad)<17){beginUnload();return true;}
    }
    return rescue.serviceInteract(driven,speed);
  }
  function toggle(car) {
    if(!car?.emergency)return;
    unlockAudio();car.siren=!car.siren;
  }
  function update(dt,player,driven,pursuit,backup,fire,level,blind,enforceTraffic=true) {
    time+=dt;scan-=dt;startAccident(driven);
    for(const unit of cops)if(unit.claimed && unit.stop)release(unit);
    const desired=pursuit?Math.min(cops.length,5,1+level):backup?2:1;
    const objective=pursuit?player:backup;
    const available=cops.filter(unit=>!unit.claimed && unit!==driven);
    // Aircraft incidents reserve an available unit before pursuit or EMS assignment.
    const crashUnits=new Map();
    for(let i=aircraftCalls.length-1;i>=0;i--){
      const call=aircraftCalls[i];
      call.policeAge+=dt;
      if(call.policeAge>180||call.policeOnScene>=18||call.phase==='transport'||call.phase==='unload'){
        aircraftCalls.splice(i,1);
        continue;
      }
      if(!available.includes(call.cop)||call.cop.disabled||crashUnits.has(call.cop)){
        const candidates=available.filter(unit=>!unit.disabled&&!crashUnits.has(unit));
        const distance=unit=>(unit.mesh.visible?unit.mesh.position:unit.home).distanceToSquared(call.pos);
        call.cop=candidates.reduce((best,unit)=>!best||distance(unit)<distance(best)?unit:best,null);
      }
      if(call.cop){
        deploy(call.cop);
        crashUnits.set(call.cop,call);
      }
    }
    const response=objective?new Set(available.filter(unit=>!crashUnits.has(unit)).sort((a,b)=>
      (a.mesh.visible?a.mesh.position:a.home).distanceToSquared(objective)-
      (b.mesh.visible?b.mesh.position:b.home).distanceToSquared(objective)).slice(0,desired)):new Set();
    for(const unit of response)deploy(unit);
    const roadIncident=accident&&accident.kind!=='hostage'&&accident.kind!=='medical'&&accident.kind!=='aircraft'&&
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
    if(fire && engine.claimed)engine=reserveUnit(engine);
    if(fire)deploy(engine);
    for(const [i,unit] of cops.entries()){
      if(!unit.mesh.visible || unit===driven || unit.claimed)continue;
      const aircraftCall=crashUnits.get(unit);
      const incident=aircraftCall||(unit===accidentCop?accident:null);
      const wasParked=unit.parkedForResponse;
      unit.accident=Boolean(incident);unit.parkedForResponse=false;
      if(incident){
        unit.siren=true;release(unit);
        const p=unit.mesh.position;
        if(Math.hypot(p.x-incident.pos.x,p.z-incident.pos.z)>(wasParked?20:17))drive(unit,incident.pos,dt,aircraftCall?25:20);
        else{parkResponder(unit,dt);if(aircraftCall)aircraftCall.policeOnScene+=dt;}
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
    if(engine.mesh.visible && engine!==driven && !engine.claimed) {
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
          if(ambulance.mesh.position.distanceTo(accident.pos)>17)drive(ambulance,accident.pos,dt,23);
          else beginTreatment();
        }
      }else if(accident.phase==='treat'){
        accident.onScene+=dt;
        if(!manual)parkResponder(ambulance,dt);
        if(accident.onScene>=15){
          accident.phase='transport';accident.age=0;ambulance.siren=true;ambulance.parkedForResponse=false;ambulance.serviceBusy=false;
          ambulance.goal=nearest(ambulance.mesh.position);ambulance.curb=null;
          if(accident.other&&!accident.other.recoveryPending)accident.other.accidentHold=0;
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
        finishAccident();
      }else if(!manual&&accident.age>(accident.phase==='transport'?300:180))finishAccident();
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
    index=0;nextMedicalCall=0;for(const call of calls)if(call.patient)world.scene.remove(call.patient.root);calls.length=aircraftCalls.length=0;finishAccident();custody.reset();rescue.reset();
    for(const unit of [...cops,engine]){
      release(unit);unit.siren=false;unit.accident=false;unit.parkedForResponse=false;unit.recoveryPass=null;unit.disabled=0;unit.goal=unit.curb=unit.avoid=null;
      if(unit.claimed)continue;
      unit.mesh.position.copy(unit.home);
      unit.mesh.rotation.set(0,-Math.PI/2,0,'YXZ');
      unit.mesh.visible=(unit===patrol || unit===engine || unit.district) && fleet.includes(unit);
      if(unit.district){unit.routeIndex=1;unit.goal=nearest(unit.home);}
    }
  }
  return {update,toggle,reset,cops,ambulance,rescue,custody,serviceTask,serviceInteract,reportRescue,reportAccident,reportAircraftCrash,get accident(){return accident;},get engine(){return engine;}};
}
