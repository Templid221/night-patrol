import {makeLeg,registerActor} from './npcMotion.js?v=112';
import {enterPuzzle,puzzleHint} from './missionPuzzles.js?v=45';
import {createHackTerminal} from './hackTerminal.js?v=47';
import {batTypes,jokerTypes,createMissionPlan,currentTask,taskProgress,nextTask,inTimingWindow} from './missionObjectives.js?v=46';
import {playCrimeSound,playFlightSound} from './gameAudio.js';
import {recordDamage} from './vehicleDamage.js?v=107';
import {interceptors} from './interceptors.js?v=107';
import {createRecovery} from './recovery.js';
import {createTrafficEnforcement} from './trafficEnforcement.js?v=102';
import {createResponderMissions} from './responderMissions.js?v=102';
import {createDispatch} from './dispatch.js?v=129';

export function createCrimeSystem(world) {
  const {scene,nearby,camera,driving,ranRed,stations,blockSpacing:step,civilians,hitCivilian,airPatrol}=world;
  const dispatch=createDispatch(world);
  const helis=interceptors(scene,nearby,world.waterLevel,(position,water,aircraft,surface)=>{
    const distance=player.distanceTo(position);
    playCrimeSound('crash',Math.max(0,1-distance/300));
    if(distance<42)world.hit();
    const accepted=dispatch.reportAircraftCrash(position,water,aircraft,surface);
    if(accepted)say('Aircraft crash · police, fire and EMS dispatched');
    return accepted;
  },(x,z)=>{const r=Math.max(Math.abs(x),Math.abs(z));return r<world.islandHalf||r>world.mainlandEdge&&r<world.mainlandOuter?0:null;}),gear=world.gear;
  let speedingTime=0,arrestGrace=0,policeShotAt=0,searchDelay=0,hiddenNow=false,escapeDuration=0;
  let stolen=new WeakSet(),credits=2;
  const panel=document.getElementById('dispatch');
  const title=document.getElementById('assignment');
  const stats=document.getElementById('crimeStats');
  const alert=document.getElementById('pursuit');
  const threatLabel=document.getElementById('threatRating');
  const marker=document.getElementById('waypoint');
  const challenge=document.getElementById('crimeChallenge');
  const healthLabel=document.getElementById('playerHealth');
  const recoveryLabel=document.getElementById('recoveryHint');
  const taskPanel=document.getElementById('missionTask');
  const taskTitle=document.getElementById('missionStep');
  const taskHint=document.getElementById('missionInstruction');
  const taskMeter=document.getElementById('missionProgress');
  const taskMeterFill=taskMeter.firstElementChild;
  const hackTerminal=createHackTerminal();
  const recovery=createRecovery(world);
  const store='night-patrol.stats.1';
  const scores={stopped:0,arrests:0,committed:0,chaos:0,civilianDeaths:0,citations:0};
  try {
    const saved=JSON.parse(localStorage.getItem(store));
    for(const k in scores) if(Number.isSafeInteger(saved?.[k])) scores[k]=saved[k];
  } catch {}
  function save() { try {localStorage.setItem(store,JSON.stringify(scores));} catch {} }
  const cube=new THREE.BoxGeometry(), ball=new THREE.SphereGeometry(1,8,6),cuffRing=new THREE.TorusGeometry(.07,.018,5,10);
  const materials=new Map();
  function part(root,color,x,y,z,w,h,d,shape=cube,lit=false) {
    const key=color+':'+lit;
    if(!materials.has(key)) materials.set(key,lit?new THREE.MeshBasicMaterial({color}):new THREE.MeshStandardMaterial({color}));
    const obj=new THREE.Mesh(shape,materials.get(key));
    obj.position.set(x,y,z);
    obj.scale.set(w,h,d);
    root.add(obj);
    return obj;
  }
  function group() {
    const root=new THREE.Group();
    root.visible=false;
    scene.add(root);
    return root;
  }
  function actor(police) {
    const legs=[],arms=[];
    const root=group(), coat=police?0x142848:0x862732;
    part(root,coat,0,1.17,0,0.33,0.48,0.22,ball);
    part(root,0x161724,0,0.88,0,0.54,0.1,0.37);
    for(const side of [-1,1]){
      part(root,coat,side*0.3,1.42,0,0.16,0.17,0.18,ball);
    }
    part(root,0xbd8666,0,1.78,0,0.22,0.27,0.22,ball);
    part(root,0x161724,0,1.98,0,0.48,0.15,0.49);
    part(root,police?0xffcf52:0x161724,0,police?1.36:1.72,0.21,police?0.13:0.42,0.15,0.05);
    for(const s of [-1,1]) {
      const arm=new THREE.Group();arm.position.set(s*.39,1.52,0);root.add(arm);
      part(arm,coat,0,-.29,0,.17,.58,.18);
      part(arm,0xbd8666,0,-.6,0,.14,.15,.14,ball);
      arm.rotation.x=-0.52;arms.push(arm);
      legs.push(makeLeg(part,root,s,0x171824,0x161724,.17));
    }
    if(police){
      part(root,0x22282e,0.35,1.22,0.5,0.16,0.13,0.49);
      part(root,0x15191d,0.35,1.11,0.32,0.12,0.21,0.13);
    }
    const cuffs=new THREE.Group();root.add(cuffs);cuffs.position.set(0,1.05,-.26);cuffs.visible=false;
    for(const side of [-1,1])part(cuffs,0xc0cad3,side*.085,0,0,1,1,1,cuffRing);
    part(cuffs,0x9daab4,0,0,0,.075,.035,.035);
    return registerActor(scene,{root,cuffs,cuffed:false,cuffProgress:0,down:0,health:2,stagger:0,police,legs,arms,stride:0,corner:new THREE.Vector3(),nextHit:0,nextShot:0,attackAt:0},police?'police':'criminal');
  }
  const driver=actor(false);
  const gang=Array.from({length:4},()=>actor(false));
  const officers=dispatch.cops.map(()=>actor(true));
  const actors=[...gang,...officers];
  const beacon=group(), blaze=group(), target=group(), burst=group(), gas=group();
  const ring=part(beacon,0xffbd48,0,0.1,0,1,1,1,new THREE.TorusGeometry(3,0.09,5,36),true);
  ring.rotation.x=Math.PI/2;
  for(const s of [-1,1]) part(beacon,0xffbd48,s*0.4,4,0,1.15,0.16,0.16,cube,true).rotation.z=s*0.65;
  const objectives=new Map();
  function objectiveShape(name,build){
    const root=new THREE.Group();root.visible=false;target.add(root);build(root);objectives.set(name,root);
  }
  objectiveShape('vault',r=>{
    part(r,0x303a44,0,0.85,0,1.65,1.7,1.25);
    part(r,0x53616c,0,0.85,0.65,1.35,1.35,0.15);
    part(r,0xd6b878,0,0.85,0.75,0.54,0.54,0.07,new THREE.CylinderGeometry(0.5,0.5,1,12)).rotation.x=Math.PI/2;
    part(r,0x151b24,0.48,0.85,0.78,0.12,0.47,0.08);
  });
  objectiveShape('grid',r=>{
    part(r,0x4a5058,0,1,0,1.25,2,0.85);
    part(r,0x9ef681,0,1.35,0.45,0.89,0.37,0.06,cube,true);
    for(let i=0;i<4;i++)part(r,0xffb32f,-0.44+i*0.29,0.72,0.45,0.10,0.32,0.05,cube,true);
    part(r,0x24303d,0,2.23,0,0.1,0.45,0.1);
  });
  objectiveShape('cargo',r=>{
    for(const x of [-0.7,0.7]){
      part(r,0x665238,x,0.55,0,1.25,1.1,1.05);
      for(const y of [0.17,0.93])part(r,0x9b794e,x,y,0.54,1.22,0.11,0.06);
      part(r,0x323e49,x,0.6,0.56,0.23,0.20,0.09);
    }
    part(r,0x9cbbbd,0,1.25,0,0.85,0.35,0.58);
  });
  objectiveShape('barrier',r=>{
    part(r,0x59616d,0,0.7,0,2.6,1.05,0.72);
    for(let i=0;i<6;i++)part(r,i%2?0x171e25:0xffb74b,-1.05+i*0.42,0.82,0.38,0.37,0.26,0.06);
    for(const x of [-0.96,0.96])part(r,0xcc3026,x,1.34,0,0.2,0.19,0.22,cube,true);
  });
  objectiveShape('charge',r=>{
    part(r,0x222735,0,0.35,0,0.95,0.65,0.8);
    for(let i=0;i<3;i++)part(r,0xa43e26,-0.27+i*0.27,0.75,0,0.24,0.48,0.24,new THREE.CylinderGeometry(0.5,0.5,1,8));
    part(r,0xff462e,0,0.51,0.42,0.45,0.16,0.05,cube,true);
  });
  objectiveShape('evidence',r=>{
    part(r,0x293742,0,0.4,0,1.15,0.65,0.83);
    part(r,0xd8b76d,0,0.79,0,0.56,0.12,0.12);
    part(r,0x98c2ca,0,0.45,0.43,0.59,0.23,0.06);
  });
  const loot=group(),lootModels={};
  function lootShape(name,build){const root=new THREE.Group();root.visible=false;loot.add(root);build(root);lootModels[name]=root;}
  lootShape('cash',r=>{
    part(r,0x34253b,0,-.18,0,.54,.34,.34);part(r,0xa78e65,0,-.12,.18,.41,.08,.025);
    part(r,0x161b22,0,.045,0,.23,.08,.12);part(r,0x457357,0,-.07,-.15,.30,.10,.08);
  });
  lootShape('cargo',r=>{
    part(r,0x6b5436,0,-.19,0,.56,.40,.37);
    for(const x of [-.19,.19])part(r,0xad8656,x,-.19,.195,.07,.38,.03);
    part(r,0x222a31,0,.055,0,.22,.09,.11);
  });
  lootShape('evidence',r=>{
    part(r,0x303e50,0,-.17,0,.44,.32,.25);part(r,0xb4c3ca,0,-.10,.14,.35,.06,.025);
    part(r,0x161b22,0,.045,0,.22,.08,.10);
  });
  let lootKind='evidence',reaction=null,arresting=null,weaponFlash=0;
  function selectLoot(kind){lootKind=kind;for(const [name,model] of Object.entries(lootModels))model.visible=name===kind;}
  const hostage=actor(false);
  hostage.root.visible=false;
  const shotMaterial=new THREE.LineBasicMaterial({color:0xffcf73,transparent:true,opacity:.88});
  const darkShotMaterial=new THREE.LineBasicMaterial({color:0x080a0e});
  const streakMaterial=new THREE.MeshBasicMaterial({color:0x080a0e});
  const streakGeometry=new THREE.CylinderGeometry(.065,.04,1,6);
  const streakAxis=new THREE.Vector3(0,1,0),streakDirection=new THREE.Vector3();
  const tracers=[...officers,null,null].map((_,index)=>{
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3));
    const hostile=index<=officers.length;
    const line=new THREE.Line(geometry,hostile?darkShotMaterial:shotMaterial);
    line.visible=false;line.frustumCulled=false;scene.add(line);
    const streak=hostile?new THREE.Mesh(streakGeometry,streakMaterial):null;
    if(streak){streak.visible=false;scene.add(streak);}
    return {line,streak,life:0};
  });
  for(let i=0;i<10;i++) {
    part(blaze,i%2?0xff5b0c:0xffca22,Math.sin(i)*1.5,1.2,Math.cos(i)*1.5,0.7,1.6,0.7,ball,true);
    part(burst,0xffcf6d,Math.cos(i*2),0.35*Math.sin(i),Math.sin(i*2),0.08,0.08,0.08,ball,true);
    part(gas,0x80df44,Math.sin(i)*1.6,i%3,Math.cos(i)*1.6,1,1,1,ball,true);
  }
  Object.assign(gas.children[0].material,{transparent:true,opacity:0.32,depthWrite:false});
  const bar=group();
  part(bar,0x823847,0,0.32,0,0.048,1.12,0.048);
  part(bar,0x9da6af,0.085,0.88,0,0.22,0.06,0.06);
  part(bar,0x9da6af,0.18,0.82,0,0.05,0.14,0.05);
  const boomerang=group(),canister=group();
  for(const s of [-1,1]) part(boomerang,0xf4bc39,s*0.23,0,0,0.56,0.07,0.16,cube,true).rotation.y=-s*0.58;
  part(canister,0x99ec33,0,0,0,0.2,0.5,0.2,new THREE.CylinderGeometry(1,1,1,10),true);
  const ray=new THREE.Ray(), hit=new THREE.Vector3(),dir=new THREE.Vector3(),projected=new THREE.Vector3();
  function clear(a,b) {
    const distance=dir.subVectors(b,a).length();
    ray.set(a,dir.normalize());
    if(nearby.someAlongSegment)return !nearby.someAlongSegment(a,b,box=>
      box.max.y>0.5&&!box.bridgeDeck&&ray.intersectBox(box,hit)&&hit.distanceTo(a)<distance-0.05);
    for(const box of nearby(a,distance)){
      if(box.max.y<=0.5||box.bridgeDeck)continue;
      if(ray.intersectBox(box,hit)&&hit.distanceTo(a)<distance-0.05)return false;
    }
    return true;
  }
  let role, joker, time=0, sequence=0, mission=null, next=0;
  let wanted=0, pending=0, pendingQuota=0, pendingChaos=0, escape=0, caught=0, blind=0;
  let round=1,roundProgress=0,roundQuota=3,roundRemaining=450,failed=null;
  let wounds=0,hitGrace=0,violentHeat=0,airTracking=false;
  let freeRoam=false,airAttackAt=Infinity;
  const grantAirGrace=()=>{airAttackAt=time+20;};
  let batHeat=0,batEscape=0,batSearchDelay=0,batHidden=false;
  const batLastSeen=new THREE.Vector3();
  const detentionTime=5;
  let message='', notice=0, violation=0, cooldown=0, swing=0, shot=null, flash=0, fumes=0;
  let fireTime=0, spray=0, previousCar=null;
  const lastSeen=new THREE.Vector3();
  const previous=new THREE.Vector3(), player=new THREE.Vector3();
  const responders=createResponderMissions(world,{
    actor,walk,flameTemplate:blaze,
    activeFire(car){
      if(blaze.visible)return {kind:'mission',point:blaze.position,active:()=>blaze.visible};
      const vehicle=world.cars.find(v=>v.onFire&&v!==car&&v.mesh.position.distanceToSquared(car.mesh.position)<380**2);
      return vehicle?{kind:'vehicle',vehicle,point:vehicle.mesh.position,active:()=>vehicle.onFire}:null;
    },
    onFireContained(incident){
      if(incident.kind==='mission'){
        blaze.visible=false;spray=0;
        if(mission?.fire)mission.truckExtinguished=true;
        world.onServiceComplete?.('Fire extinguished · continue the rescue and safety checks');
      }else{
        incident.vehicle.onFire=false;incident.vehicle.fireIntensity=0;incident.vehicle.needsFireResponse=false;
        world.onServiceComplete?.('Vehicle fire extinguished · recovery crew can proceed');
      }
      playCrimeSound('valve',.55);
    },
    findSuspect(car){
      return gang.find(a=>a.root.visible&&a.down&&!a.cuffed&&a.root.position.distanceToSquared(car.mesh.position)<12**2);
    },
    claimSuspect(a){a.cuffed=true;a.cuffProgress=1;a.root.visible=false;},
    onArrest(){scores.arrests++;save();playCrimeSound('cuff',.65);},
    onComplete(text,kind){
      world.onServiceComplete?.(text);playCrimeSound('complete',.55);
      if(kind!=='custody'){
        scores.stopped++;save();
        if(!freeRoam)creditIncident();
      }
    }
  });
  const trafficEnforcement=createTrafficEnforcement(world,{
    actor,
    onMessage(text){say(text);world.onServiceComplete?.(text);},
    onCitation(reason){
      scores.citations++;save();playCrimeSound('complete',.4);
      world.onServiceComplete?.('Citation issued · '+reason+' · driver released');
    },
    onArrest(driver,car){
      driver.cuffed=true;driver.cuffs.visible=true;
      scores.arrests++;save();playCrimeSound('cuff',.65);
      world.preserveCar(car);
      dispatch.custody.report(driver,officers[0]);
      world.onServiceComplete?.('Fleeing driver arrested · prisoner transport dispatched');
    }
  });
  function say(text) { message=text;notice=2.8; }
  function witnessCrime(position,reason,victim=null,fatal=false){
    if(!joker||freeRoam||!position)return null;
    const target=position.clone().add(new THREE.Vector3(0,.8,0));
    const candidates=civilians.filter(person=>person.visible!==false&&person.key!==victim?.key&&person.role!=='child'&&
      /^(block:|river:|park:path:|bench:|cross:|bus-wait:)/.test(person.key)&&
      Math.abs(person.position.y-position.y)<3&&person.position.distanceToSquared(position)<36**2)
      .sort((a,b)=>a.position.distanceToSquared(position)-b.position.distanceToSquared(position));
    const visible=candidates.filter(person=>clear(person.position.clone().add(new THREE.Vector3(0,1.25,0)),target));
    const details={reason,victim:victim?{key:victim.key,position:victim.position.clone(),yaw:victim.yaw,id:victim.id}:null,fatal};
    const call=world.queueWitnessCall?.(position,details,visible);
    if(call){world.captureWitnessFootage?.(player,clear,true);if(details.victim&&fatal)world.holdMedicalVictim?.(details.victim);}
    return call;
  }
  function raise(reason,minimum=0) {
    if(freeRoam)return;
    if(!wanted){
      grantAirGrace();
      playCrimeSound('doom');
      lastSeen.copy(player);
      if(joker)arrestGrace=Math.max(arrestGrace,10);
    }
    wanted=Math.min(5,Math.max(minimum,wanted+1));
    revealPosition();
    say(reason);
  }
  function revealPosition(){
    lastSeen.copy(player);escape=0;hiddenNow=false;searchDelay=3;
  }
  function fail(reason,kind='quota') {
    if(failed)return;
    failed={reason,kind,role,round,progress:roundProgress,quota:roundQuota};
    hackTerminal.hide(true);
    panel.hidden=marker.hidden=taskPanel.hidden=true;
  }
  function creditIncident(count=1) {
    credits+=count;roundProgress+=count;
    if(roundProgress>=roundQuota){
      if(round===3){fail('All three rounds complete.','win');return;}
      round++;
      roundProgress=0;
      roundQuota=Math.min(5,3+Math.floor((round-1)/2));
      roundRemaining=Math.max(240,450-(round-1)*25);
      say('Quota met · next round begins');
    }
  }
  function ignite(pos) {
    blaze.visible=true;
    blaze.position.copy(pos);
    fireTime=0;
    spray=0;
  }
  const areaNames=['East End','South Docks','West Coventry','Bristol Heights'];
  const areaSites=[
    {x:1392,z:116},{x:116,z:1334},{x:-1392,z:-116},{x:-116,z:-1392}
  ];
  let missionDeck=[];
  function drawDefinition(){
    const table=joker?jokerTypes:batTypes;
    if(!missionDeck.length){
      missionDeck=table.slice();
      for(let i=missionDeck.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));[missionDeck[i],missionDeck[j]]=[missionDeck[j],missionDeck[i]];
      }
      if(sequence===0){
        const safe=missionDeck.findIndex(d=>!d.type.includes('Bridge'));
        [missionDeck[0],missionDeck[safe]]=[missionDeck[safe],missionDeck[0]];
      }
    }
    return missionDeck.shift();
  }
  function siteFor(index,bridgeMission) {
    if(bridgeMission && index>0){
      const b=world.bridgeRoutes[Math.floor(Math.random()*world.bridgeRoutes.length)];
      const along=b.start+(b.end-b.start)*(0.35+Math.random()*0.3);
      const longitudinal=b.sign*(b.islandHalf+along);
      const lateral=b.offset+(b.roadWidth/2+1.25);
      return {pos:new THREE.Vector3(b.axis==='x'?longitudinal:lateral,b.roadHeight(along)+b.sidewalkHeight,
        b.axis==='z'?longitudinal:lateral),region:b.name,bridge:b};
    }
    // The first incident is within a few blocks of downtown. Later missions
    // are drawn from all five districts. Prefer streets well away from HQ
    // and currently visible patrols, and check the target footprint.
    const district=index===0?4:Math.floor(Math.random()*5);
    const anchor=district===4?{x:0,z:0}:areaSites[district];
    const region=district===4?'Old Gotham':areaNames[district];
    const candidates=[];
    for(let dx=-5;dx<=5;dx++)for(let dz=-5;dz<=5;dz++){
      if(index===0 && Math.hypot(dx,dz)<3)continue;
      if(district===4 && dx>=3 && dx<=4 && dz>=3 && dz<=4)continue;
      const cx=anchor.x+dx*step,cz=anchor.z+dz*step;
      const gridRadius=Math.max(Math.abs(cx),Math.abs(cz))/step;
      if(gridRadius>world.coast || (gridRadius>world.outerGridRadius && gridRadius<world.inland))continue;
      for(const side of [-1,1]){
        const pos=new THREE.Vector3(cx+9,0.12,cz+side*21.2);
        if(stations.some(station=>Math.hypot(pos.x-station.x,pos.z-station.z)<(joker?200:105)))continue;
        const blocked=nearby(pos,5).some(b=>b.max.y>0.7 && b.min.y<2.4 &&
          pos.x+3.7>b.min.x && pos.x-3.7<b.max.x && pos.z+0.75>b.min.z && pos.z-0.75<b.max.z);
        if(blocked)continue;
        const policeDistance=Math.min(...dispatch.cops.map(c=>
          Math.hypot(pos.x-c.mesh.position.x,pos.z-c.mesh.position.z)));
        candidates.push({pos,region,policeDistance});
      }
    }
    const safe=candidates.filter(c=>c.policeDistance>145);
    const pool=joker && safe.length?safe:candidates;
    if(pool.length)return pool[Math.floor(Math.random()*pool.length)];
    return {pos:new THREE.Vector3(anchor.x+9,0.12,anchor.z+21.2),region};
  }
  function start() {
    const definition=drawDefinition();
    const bridgeMission=definition.type.includes('Bridge');
    const {pos,region,bridge}=siteFor(sequence,bridgeMission);
    sequence++;
    const {type,prop,count=0,hp=2,fire=false}=definition;
    mission={type,kind:definition.plan,pos,region,remaining:bridge||player.distanceTo(pos)>700?175:125,health:hp,maxHealth:hp,fire,bridge,prop};
    mission.plan=createMissionPlan(mission,definition,nearby,round);
    reaction=null;arresting=null;selectLoot(type.includes('Vault')||type.includes('cash')?'cash':prop==='cargo'?'cargo':'evidence');
    beacon.visible=true;beacon.position.copy(pos);
    target.position.copy(pos);
    for(const [name,obj] of objectives)obj.visible=name===prop;
    target.visible=Boolean(prop);target.scale.setScalar(1);
    if(bridge)target.rotation.y=bridge.axis==='x'?Math.PI/2:0;
    else target.rotation.y=0;
    if(!joker){
      if(fire){for(const a of gang)a.root.visible=false;ignite(pos);}
      else gang.forEach((a,i)=>{
        a.root.visible=i<count;
        a.root.rotation.set(0,0,0);
        a.down=0;a.cuffed=false;a.cuffProgress=0;a.cuffs.visible=false;a.root.scale.setScalar(1);a.health=hp;a.stagger=0;a.blocker=null;a.attackAt=0;a.nextHit=0;
        a.root.position.copy(pos);
        const offset=(i-(count-1)/2)*2.2;
        if(bridge){
          if(bridge.axis==='x')a.root.position.x+=offset;
          else a.root.position.z+=offset;
        }else a.root.position.x+=offset;
      });
      hostage.root.visible=Boolean(definition.hostage);
      if(definition.hostage){
        hostage.root.position.copy(pos);hostage.root.position[bridge?.axis||'x']+=2;
        hostage.root.rotation.x=-0.25;hostage.root.scale.set(1,.77,1);hostage.cuffs.visible=!fire;hostage.arms.forEach(a=>a.rotation.x=.70);hostage.down=0;hostage.blocker=null;
      }
    }
    showTask();
  }
  function showTask(){
    const task=currentTask(mission?.plan);
    if(!task)return;
    beacon.position.copy(task.point);
    target.position.copy(task.point);
    target.visible=Boolean(task.prop);target.scale.setScalar(1);
    for(const [name,obj] of objectives)obj.visible=name===task.prop;
  }
  function nearbyTask(task,reached=3.8){
    return task && world.canInteract() && player.distanceTo(task.point)<reached;
  }
  function guardDanger(){
    return blind<=0 && gang.some(a=>a.root.visible&&!a.down&&a.stagger<=0&&
      a.root.position.distanceToSquared(player)<10**2);
  }
  function policeDanger(){
    return blind<=0 && wanted>0 && (dispatch.cops.some(c=>c.mesh.visible&&c.siren&&
      c.mesh.position.distanceToSquared(player)<25**2)||officers.some(a=>a.root.visible&&!a.down&&a.root.position.distanceToSquared(player)<18**2));
  }
  function objectiveAlarm(reason){
    if(!joker)return;
    if(!mission.plan.activated){
      mission.plan.activated=true;
      arrestGrace=Math.max(arrestGrace,12);
      witnessCrime(player,reason);
      if(!wanted)raise(reason);
      else revealPosition();
    }
  }
  function holdKind(task){
    if(task.carry)return 'pickup';if(task.rescue)return 'rescue';if(task.extinguish)return 'valve';
    if(task.clue)return null;
    if(task.prop==='charge')return 'plant';if(task.prop==='grid'||task.prop==='barrier')return 'switch';
    return 'inspect';
  }
  function completeAction(kind,point,duration=.85){reaction={kind,point:point.clone(),age:0,duration,heavy:lootKind==='cargo'};}
  function nearestSubdued(){
    let best=null,distance=Infinity;
    if(!joker)for(const a of gang){if(!a.root.visible||!a.down||a.cuffed)continue;const d=a.root.position.distanceToSquared(player);if(d<distance){distance=d;best=a;}}
    return best;
  }
  function nearbySuspect(){const suspect=nearestSubdued();return suspect&&suspect.root.position.distanceToSquared(player)<3.8**2?suspect:null;}
  function cuff(a){
    if(a.cuffed)return;
    a.cuffed=true;a.cuffProgress=1;a.cuffs.visible=true;a.attackAt=0;
    scores.arrests++;save();playCrimeSound('cuff',Math.max(0,1-a.root.position.distanceTo(player)/60));
    if(dispatch.custody.report(a,officers[0]))a.root.visible=false;
    say('Suspect handcuffed · GCPD transport dispatched');
  }
  function updateArrests(dt){
    const candidate=world.canInteract()&&world.interacting()?nearbySuspect():null;
    arresting=candidate||null;
    for(const a of gang){
      if(a.cuffed||!a.down||!a.root.visible)continue;
      if(a===arresting){a.cuffProgress=Math.min(1,a.cuffProgress+dt/1.05);if(a.cuffProgress>=1){cuff(a);completeAction('arrest',a.root.position,.45);arresting=null;}}
      else a.cuffProgress=Math.max(0,a.cuffProgress-dt*.5);
    }
  }
  function missionActivity(){
    if(!role||failed||driving.car||weaponFlash>0)return null;
    if(arresting)return {kind:'arrest',point:arresting.root.position,progress:arresting.cuffProgress,age:time};
    const plan=mission?.plan,task=currentTask(plan);
    if(task?.kind==='hold'&&nearbyTask(task)&&world.interacting()){
      const kind=holdKind(task);if(kind)return {kind,point:task.rescue?hostage.root.position:task.point,progress:Math.min(1,plan.progress/task.seconds),age:time,heavy:lootKind==='cargo'};
    }
    if(reaction)return {...reaction,progress:Math.min(1,reaction.age/reaction.duration)};
    if(plan?.carrying)return {kind:'carry',age:time,heavy:lootKind==='cargo'};
    if(task?.kind==='escort'&&hostage.root.position.distanceToSquared(player)<8**2&&Math.sin(time*2)>0)return {kind:'escort',age:time,progress:.5};
    return null;
  }
  function advanceTask(){
    if(!mission)return;
    const plan=mission.plan,task=currentTask(plan);
    if(task.kind==='code'||task.kind==='puzzle')plan.puzzleSolved=true;
    if(['code','puzzle','timing'].includes(task.kind))hackTerminal.feedback('solved','ACCESS GRANTED · OBJECTIVE UPDATED',null,'success');
    if(task.carry){plan.carrying=true;reaction=null;playCrimeSound('pickup');if(joker)objectiveAlarm('Theft reported · get to the escape point');}
    if((task.kind==='deliver'||task.kind==='driveDrop')&&plan.carrying){plan.carrying=false;completeAction('drop',player.clone().add(new THREE.Vector3(Math.sin(world.heading()),0,Math.cos(world.heading()))),1.0);playCrimeSound('drop');}
    if(task.kind==='hold'&&!task.carry&&!task.rescue&&!task.clue&&!task.extinguish){completeAction(holdKind(task),task.point,.5);playCrimeSound('switch');}
    if(task.rescue){
      plan.rescued=true;hostage.root.visible=true;hostage.root.rotation.set(0,0,0);hostage.root.scale.setScalar(1);hostage.cuffs.visible=false;hostage.arms.forEach(a=>a.rotation.x=-.52);
      completeAction('escort',hostage.root.position,.6);playCrimeSound('rescue');
      hostage.blocker=null;
      say('Civilian freed · stay close during the escort');
    }
    if(task.extinguish){blaze.visible=false;spray=0;completeAction('valve',task.point,.6);playCrimeSound('valve');}
    if(joker && (task.kind==='code'||task.kind==='timing'||task.kind==='puzzle'))objectiveAlarm('Security alarm · finish the plan and escape');
    nextTask(plan);
    if(!currentTask(plan)){
      if(joker && mission.fire)ignite(mission.pos);
      if(joker && mission.kind==='traffic')world.sabotageSignals(mission.pos);
      complete();return;
    }
    showTask();
  }
  function updateMissionTask(dt){
    if(!mission)return;
    const plan=mission.plan,task=currentTask(plan);
    if(!task)return;
    plan.phase+=dt;plan.hint=Math.max(0,plan.hint-dt);
    if(task.kind==='fight'){
      if(!gang.some(a=>a.root.visible&&!a.cuffed))advanceTask();
      return;
    }
    if(task.kind==='hold'){
      if(task.extinguish&&mission.truckExtinguished){advanceTask();return;}
      const safe=(!task.guardSafe||!guardDanger())&&(!task.stealth||!policeDanger());
      if(nearbyTask(task) && world.interacting() && safe && !arresting)plan.progress+=dt;
      else plan.progress=Math.max(0,plan.progress-dt*.65);
      if(task.rescue){const progress=Math.min(1,plan.progress/task.seconds);hostage.root.scale.y=.77+.23*progress;hostage.root.rotation.x=-.25*(1-progress);hostage.arms.forEach(a=>a.rotation.x=.70-1.22*progress);}
      if(plan.progress>=task.seconds)advanceTask();
      return;
    }
    if(task.kind==='escort'){
      if(plan.rescued && hostage.root.visible){
        const p=hostage.root.position,d=Math.hypot(p.x-player.x,p.z-player.z);
        if(d<18 && Math.abs(player.y-p.y)<3 && d>2.3)walk(hostage,player,dt,4.5);
        if(p.distanceTo(task.point)<5.5 && player.distanceTo(task.point)<8){dispatch.reportRescue(p,hostage);hostage.root.visible=false;say('Hostage safe · ambulance dispatched');advanceTask();}
      }
      return;
    }
    if(task.kind==='deliver' && !driving.car && player.distanceTo(task.point)<4.5)advanceTask();
    else if(task.kind==='driveDrop' && driving.car && Math.abs(driving.speed)<2.2 && player.distanceTo(task.point)<13)advanceTask();
    else if(task.kind==='evacuate' && player.distanceTo(mission.pos)>32 && player.y<25)advanceTask();
  }
  function interact(){
    if(!mission)return;
    const plan=mission.plan,task=currentTask(plan);
    if(!nearbyTask(task))return;
    if(task.kind==='code'||task.kind==='puzzle'){say('Use the number keys to solve this terminal. Y gives a hint.');return;}
    if(task.kind==='timing'){
      if(joker)objectiveAlarm('Terminal intrusion detected');
      if(inTimingWindow(plan)){
        plan.successes++;plan.phase=0;
        if(plan.successes>=task.cycles)advanceTask();
        else{say('Override step accepted');hackTerminal.feedback('accepted','SIGNAL ACCEPTED · NEXT OVERRIDE',null,'key');}
      }else{
        plan.phase=0;mission.remaining=Math.max(1,mission.remaining-3);
        if(joker)objectiveAlarm('Mistimed override · security alert');
        say('Too early or late · wait for the green window');hackTerminal.feedback('error','MISSED WINDOW · −3s',null,'error');
      }
    }
  }
  function codeInput(number){
    if(!mission)return;
    const plan=mission.plan,task=currentTask(plan);
    if(!nearbyTask(task))return;
    if(task.kind==='puzzle'){
      if((task.guardSafe&&guardDanger())||(task.stealth&&policeDanger())){say('Use smoke or clear the guards first');hackTerminal.feedback('error','ACCESS BLOCKED · GUARDS NEARBY',null,'error');return;}
      const result=enterPuzzle(plan.puzzle,number);
      if(result==='ignored')return;
      if(joker)objectiveAlarm('Terminal intrusion detected');
      if(result==='solved')advanceTask();
      else if(result==='wrong'){
        mission.remaining=Math.max(1,mission.remaining-(3+round));
        say('Incorrect input · terminal reset');
        if(joker)objectiveAlarm('Security alert · incorrect terminal input');
        hackTerminal.feedback('error','INVALID INPUT · RESET · −'+(3+round)+'s',number,'error');
      }else hackTerminal.feedback('accepted','INPUT REGISTERED',number,'key');
      return;
    }
    if(task.kind!=='code')return;
    if(joker)objectiveAlarm('Terminal intrusion detected');
    if(plan.code[plan.input]===number){
      plan.input++;
      if(plan.input===plan.code.length)advanceTask();
      else hackTerminal.feedback('accepted','DIGIT ACCEPTED',number,'key');
    }else{
      plan.input=0;plan.hint=2.5;
      mission.remaining=Math.max(1,mission.remaining-(3+round));
      if(joker)objectiveAlarm('Wrong code · security alert');
      say('Incorrect sequence · try again');hackTerminal.feedback('error','INVALID CIPHER · RESET · −'+(3+round)+'s',number,'error');
    }
  }
  function assist(){
    const plan=mission?.plan,task=currentTask(plan);
    if(task && nearbyTask(task)){
      const penalty=2+round;
      if(task.kind==='puzzle'){
        plan.puzzle.hint=puzzleHint(plan.puzzle);plan.hint=4;
        mission.remaining=Math.max(1,mission.remaining-penalty);
        say('Terminal hint · time penalty '+penalty+'s');hackTerminal.feedback('accepted','HINT AVAILABLE · −'+penalty+'s',null,'hint');return;
      }
      if(task.kind==='code'){plan.hint=4;mission.remaining=Math.max(1,mission.remaining-penalty);say('Security clue reviewed · time penalty '+penalty+'s');hackTerminal.feedback('accepted','CLUE DECRYPTED · −'+penalty+'s',null,'hint');return;}
    }
    if(joker && atBay()){gear.refill();say('Sniper ammunition replenished');return;}
    if(task)say('Next objective · '+task.title+' · '+Math.round(task.point.distanceTo(player))+' m');
    else say(joker?'Evade police or refill sniper ammunition at an AUTO bay':'Follow the next dispatch waypoint');
  }
  function complete() {
    if(!mission?.plan.puzzleSolved || currentTask(mission.plan))return;
    playCrimeSound('complete');if(!reaction)completeAction('celebrate',player,.9);
    if(joker) {
      pending++;
      pendingQuota++;
      arrestGrace=Math.max(arrestGrace,8);
      witnessCrime(player,'Crime committed');
      raise('Crime committed · evade police');
      grantAirGrace();
    } else {
      scores.stopped++;
      save();
      if(!batHeat)playCrimeSound('doom');
      grantAirGrace();
      batHeat=Math.min(5,Math.max(2,batHeat+1));
      batEscape=0;batSearchDelay=10;batLastSeen.copy(player);
      say('Incident resolved · Joker air units alerted');
      for(const a of gang)a.root.visible=false;
      creditIncident();
    }
    mission=null;arresting=null;
    beacon.visible=target.visible=hostage.root.visible=false;
    next=1.5;
  }
  function abandonMission(){
    if(!mission)return;
    if(!joker && mission.fire)blaze.visible=false;
    mission=null;reaction=null;arresting=null;loot.visible=false;beacon.visible=target.visible=hostage.root.visible=false;
    if(!joker)for(const a of gang)a.root.visible=false;
    next=1.5;
    say('Objective expired');
  }
  function impact(pos,radius,explosive=false,onlyActor=null) {
    burst.position.copy(pos);
    burst.position.y+=0.6;
    flash=0.33;
    if(explosive) {
      gas.position.copy(pos);
      fumes=2.4;
      blind=2;
    }
    const aircraft=helis.nearbyTarget(pos,radius,clear);
    if(aircraft)hitAircraft(aircraft,explosive?2:1,pos);
    if(joker && mission && pos.distanceTo(currentTask(mission.plan)?.point||mission.pos)<=radius){
      objectiveAlarm('Security alarm triggered');
      say('Use the mission controls to complete this objective');
    } else if(!freeRoam && joker && explosive && pos.y<3 && !blaze.visible) {
      ignite(pos);
      pending++;
      witnessCrime(pos,'Arson reported');
      raise('Arson reported');
    }
    for(const a of actors) {
      if((onlyActor&&a!==onlyActor) || !a.root.visible || a.down || a.police!==joker || a.root.position.distanceTo(pos)>radius || !clear(pos,a.root.position)) continue;
      if(a.stagger>0)continue;
      a.health--;
      playCrimeSound('punch',.7);a.stagger=0.22;
      if(a.health>0){
        a.root.rotation.x=-0.14;
        say(a.police?'Officer staggered':'Suspect staggered');
        continue;
      }
      a.down=1;
      if(joker) {
        pendingChaos++;world.reportPanic?.(a.root.position);
        witnessCrime(a.root.position,'Officer down');
        raise('Officer down');
        dispatch.cops[officers.indexOf(a)].disabled=6;
      } else {
        a.cuffed=false;a.cuffProgress=0;a.cuffs.visible=false;
        say('Suspect subdued · approach and hold X to cuff');
      }
    }

  }
  function hurtCivilian(person,lethal=false){
    if(!joker||freeRoam||person?.visible===false)return false;
    let result=hitCivilian(person);
    if(result==='ignored')return false;
    if(lethal && result!=='fatal')result=hitCivilian(person);
    burst.position.copy(person.position);burst.position.y+=0.8;flash=0.33;
    violentHeat=25;
    witnessCrime(person.position,result==='fatal'?'Fatal assault':'Civilian assault',person,result==='fatal');
    if(result==='fatal'){
      scores.civilianDeaths++;save();pending++;pendingChaos++;
      raise('Civilian killed · all units respond',5);
    }else raise('Civilian assault · police dispatched',4);
  }
  function atBay(){return gear.depots.some(p=>p.distanceToSquared(player)<13**2);}
  function trace(t,a,b){
    const attr=t.line.geometry.attributes.position;
    a.toArray(attr.array);b.toArray(attr.array,3);
    attr.needsUpdate=true;t.line.visible=true;t.life=.18;
    if(t.streak){
      streakDirection.subVectors(b,a);
      const length=streakDirection.length();
      if(length>.001){
        t.streak.position.copy(a).lerp(b,.5);
        t.streak.quaternion.setFromUnitVectors(streakAxis,streakDirection.normalize());
        t.streak.scale.set(1,length,1);t.streak.visible=true;
      }
    }
  }
  function hitAircraft(unit,amount,position){
    const result=helis.damage(unit,amount,position);
    if(!result)return;
    playCrimeSound('metal');
    if(result.down){playCrimeSound('fall');
      if(joker){
        pendingChaos++;pending++;
        raise('GCPD helicopter disabled · escape the search',2);
      }else say('Joker helicopter disabled · watch for debris');
    }else say('Helicopter hull · '+result.health+'/4');
  }
  function attackAircraft(start,direction){
    if(!role||failed)return false;
    const sight=new THREE.Ray(start,direction),range=210;
    let selected=helis.targetAt(sight,start,range,clear);
    if(!selected){
      let score=.64;
      for(const aircraft of helis.units){
        if(!helis.isTarget(aircraft))continue;
        const p=aircraft.mesh.position.clone().add(new THREE.Vector3(0,1.45,0)),v=p.clone().sub(start);
        if(v.length()>range||!clear(start,p))continue;
        const aim=v.normalize().dot(direction);if(aim>score){score=aim;selected={unit:aircraft,point:p};}
      }
    }
    const end=selected?selected.point:sight.at(range,new THREE.Vector3());
    trace(tracers[officers.length+1],start,end);
    if(freeRoam)return false;
    if(joker&&!wanted)raise('Airborne weapons fired');
    else if(!joker&&!batHeat){grantAirGrace();batHeat=1;batSearchDelay=8;batLastSeen.copy(player);playCrimeSound('doom');}
    if(selected)hitAircraft(selected.unit,1,end);
    return Boolean(selected);
  }
  function crashPilot(){if(freeRoam)return;fail('Your helicopter was destroyed. Bail out before impact next time.','eliminated');}
  function fireWeapon(){
    const sniper=gear.mode===2;
    if(!gear.fire()){say(sniper?'Empty · Y at an AUTO depot':'Reloading');return;}
    cooldown=sniper?1.15:0.32;weaponFlash=.4;playCrimeSound(sniper?'sniper':'gun');
    const start=world.hand().clone(),aim=camera.getWorldDirection(new THREE.Vector3());
    const sight=new THREE.Ray(camera.position,aim);
    let distance=sniper?480:100,selected=null;
    const end=sight.at(distance,new THREE.Vector3());
    for(const b of nearby(start,distance)){
      if(sight.intersectBox(b,hit) && hit.distanceTo(camera.position)<distance){
        distance=hit.distanceTo(camera.position);end.copy(hit);
      }
    }
    function consider(pos,actor,sample){
      const point=pos.clone();point.y+=0.98;
      const range=point.distanceTo(camera.position);
      if(range>=distance || sight.distanceToPoint(point)>0.92+range*0.011 || !clear(start,point))return;
      selected={pos,actor,sample};distance=range;end.copy(point);
    }
    for(const a of actors)if(a.root.visible && !a.down && a.police===joker)consider(a.root.position,a);
    if(joker && mission)consider(mission.pos);
    if(joker)for(const sample of civilians)consider(sample.position,null,sample);
    // The enemy's physical vehicles also take firearm damage. Compare them
    // with the same hit distance as buildings and on-foot targets.
    for(const car of world.cars){
      if(!car.mesh.visible||car===driving.car||car.isAircraftWreck||!(joker?car.emergency==='police':car.owner==='joker'))continue;
      const point=car.mesh.position.clone();point.y+=Math.max(.5,car.height*.45);
      const range=point.distanceTo(camera.position);
      if(range>=distance||sight.distanceToPoint(point)>Math.max(1,car.halfD)||!clear(start,point))continue;
      selected={car};distance=range;end.copy(point);
    }
    const aircraft=helis.targetAt(sight,start,distance,clear);
    if(aircraft){selected={aircraft:aircraft.unit};end.copy(aircraft.point);}
    trace(tracers[officers.length+1],start,end);
    if(joker){
      witnessCrime(player,'Gunshot reported');
      if(!wanted)raise('Gunshot reported');
      else revealPosition();
    }
    if(!selected)return;
    if(selected.aircraft){hitAircraft(selected.aircraft,sniper?2:1,end);return;}
    if(selected.car){const car=selected.car,amount=sniper?18:8;car.damage=Math.min(100,(car.damage||0)+amount);recordDamage(car,1,amount,1);
      playCrimeSound('metal');burst.position.copy(end);flash=.25;
      if(car.damage>=80){car.onFire=true;car.fireIntensity=1;car.disabled=15;dispatch.reportAccident(car.mesh.position,car,null);}
      say(car.model+' · hull '+(100-car.damage)+'%');return;}

    if(selected.sample)hurtCivilian(selected.sample,sniper);
    else{
      if(sniper && selected.actor)selected.actor.health=1;
      impact(selected.pos,1,false,selected.actor);
    }
  }
  function attack(ranged) {
    if(cooldown>0 || driving.car || !role || failed) return;
    cooldown=ranged?0.9:0.48;
    swing=0.34;
    bar.visible=joker && !ranged;
    if(!ranged && gear.mode){
      swing=0;bar.visible=false;
      fireWeapon();return;
    }
    if(!ranged) {
      const facing=world.heading();
      const forward=new THREE.Vector3(Math.sin(facing),0,Math.cos(facing));
      let selected=null,best=3.3;
      function consider(position,actor,sample){
        const d=position.distanceTo(player);
        if(d>best || Math.abs(position.y-player.y)>2)return;
        const direction=position.clone().sub(player);direction.y=0;
        if(direction.lengthSq()>0.1 && direction.normalize().dot(forward)<0.18)return;
        if(!clear(player.clone().add(new THREE.Vector3(0,0.7,0)),position.clone().add(new THREE.Vector3(0,0.7,0))))return;
        selected={position,actor,sample};best=d;
      }
      for(const a of actors)if(a.root.visible&&!a.down&&a.police===joker)consider(a.root.position,a,null);
      if(joker&&mission)consider(mission.pos,null,null);
      if(joker)for(const sample of civilians)consider(sample.position,null,sample);
      if(!selected)return;
      if(selected.sample){
        hurtCivilian(selected.sample);
      }else impact(selected.position,1.2,false,selected.actor);
      return;
    }
    if(shot) shot.mesh.visible=false;
    const mesh=joker?canister:boomerang;
    const start=world.hand().clone();
    const aim=camera.getWorldDirection(new THREE.Vector3());
    let best=0.88;
    const choices=actors.filter(a=>a.root.visible && !a.down && a.police===joker).map(a=>a.root.position);
    if(joker && mission) choices.push(mission.pos);
    for(const unit of helis.units){
      if(helis.isTarget(unit))choices.push(unit.mesh.position.clone().add(new THREE.Vector3(0,1,0)));
    }
    for(const point of choices) {
      const vector=point.clone().sub(start);
      vector.y+=0.8;
      if(vector.length()>65) continue;
      const score=vector.normalize().dot(camera.getWorldDirection(dir));
      if(score>best) {best=score;aim.copy(vector);}
    }
    mesh.visible=true;
    mesh.position.copy(start);
    shot={mesh,aim,life:1.25};
  }
  function projectile(dt) {
    if(!shot) return;
    const {mesh,aim}=shot;
    const p=mesh.position;
    const end=p.clone().addScaledVector(aim,dt*54);
    if(joker) aim.y-=dt*0.13;
    mesh.rotation.y+=dt*24;
    shot.life-=dt;
    const blocked=!clear(p,end);
    if(!blocked) p.copy(end);
    const aircraft=helis.nearbyTarget(p,0.9,clear);
    const contact=actors.some(a=>a.root.visible&&!a.down && a.police===joker && p.distanceTo(a.root.position)<2.15);
    if(blocked || aircraft || contact || p.y<0.55 || shot.life<=0 || (joker && mission && mission.pos.distanceTo(p)<2)) {
      mesh.visible=false;
      shot=null;
      impact(p,joker?5.5:2.4,joker);
    }
  }
  function reset(newRole) {
    airAttackAt=Infinity;
    hackTerminal.hide(true);reaction=arresting=null;weaponFlash=0;
    credits=2;stolen=new WeakSet();gear.reset();speedingTime=arrestGrace=policeShotAt=searchDelay=escapeDuration=0;hiddenNow=false;
    role=newRole;missionDeck=[];loot.visible=false;
    joker=role==='joker';
    wanted=pending=pendingQuota=pendingChaos=escape=caught=sequence=next=blind=cooldown=swing=fumes=flash=notice=0;
    round=1;roundProgress=0;roundQuota=3;roundRemaining=450;failed=null;
    wounds=hitGrace=violentHeat=batHeat=batEscape=batSearchDelay=0;airTracking=batHidden=false;hostage.root.visible=false;
    for(const t of tracers){t.life=0;t.line.visible=false;if(t.streak)t.streak.visible=false;}
    time=violation=fireTime=spray=0;previousCar=null;message='';
    trafficEnforcement.reset();responders.reset();driver.root.visible=false;dispatch.reset();helis.reset();helis.setHostiles(!freeRoam);recovery.reset();
    mission=shot=null;
    for(const obj of [beacon,target,blaze,boomerang,canister,gas,burst,bar]) obj.visible=false;
    for(const actor of actors) {actor.root.visible=false;actor.root.scale.setScalar(1);actor.cuffed=false;actor.cuffProgress=0;actor.cuffs.visible=false;actor.down=0;actor.health=2;actor.stagger=0;actor.nextHit=actor.nextShot=actor.attackAt=actor.cuffAt=0;actor.blocker=null;}
  }
  // Follow the visible corner with the shortest remaining path around a
  // blocked sidewalk. Inflate the collision bounds by the actor's radius.
  const obstacle=new THREE.Box3(), stepPoint=new THREE.Vector3();
  const footRay=new THREE.Ray(), footHit=new THREE.Vector3();
  function walk(a,goal,dt,speed) {
    const p=a.root.position;
    const distance=Math.hypot(goal.x-p.x,goal.z-p.z);
    if(distance<1.55) return;
    const boxes=nearby(p,8);
    footRay.origin.copy(p);
    footRay.origin.y+=1;
    footRay.direction.set(goal.x-p.x,0,goal.z-p.z).normalize();
    let first=Math.min(distance,7);
    let blocker=null;
    for(const box of boxes) {
      if(box.max.y<=p.y+0.48 || box.min.y>p.y+2 || box.bridgeDeck) continue;
      obstacle.copy(box).expandByScalar(0.4);
      if(!footRay.intersectBox(obstacle,footHit)) continue;
      const d=footHit.distanceTo(footRay.origin);
      if(d<first) {first=d;blocker=box;}
    }
    if(blocker && a.blocker!==blocker) {
      let best=Infinity;
      for(const x of [blocker.min.x-0.75,blocker.max.x+0.75]) {
        for(const z of [blocker.min.z-0.75,blocker.max.z+0.75]) {
          const approach=Math.hypot(p.x-x,p.z-z);
          if(approach<0.6) continue;
          footRay.direction.set(x-p.x,0,z-p.z).normalize();
          obstacle.copy(blocker).expandByScalar(0.35);
          if(footRay.intersectBox(obstacle,footHit) && footHit.distanceTo(footRay.origin)<approach) continue;
          const cost=approach+Math.hypot(goal.x-x,goal.z-z);
          if(cost<best) {
            a.corner.set(x,p.y,z);
            best=cost;
          }
        }
      }
      if(best<Infinity) a.blocker=blocker;
    }
    if(!blocker || a.corner.distanceToSquared(p)<0.35) a.blocker=null;
    const aim=a.blocker?a.corner:goal;
    const angle=Math.atan2(aim.x-p.x,aim.z-p.z);
    stepPoint.set(p.x+Math.sin(angle)*speed*dt,p.y,p.z+Math.cos(angle)*speed*dt);
    let ground=-Infinity;
    for(const box of boxes) {
      if(stepPoint.x<box.min.x-0.32 || stepPoint.x>box.max.x+0.32 ||
         stepPoint.z<box.min.z-0.32 || stepPoint.z>box.max.z+0.32) continue;
      if(box.bridgeDeck){
        const surface=box.surfaceY(stepPoint.x,stepPoint.z);
        if(surface!==null && surface<=p.y+0.5)ground=Math.max(ground,surface);
        continue;
      }
      if(box.max.y<=p.y+0.5) ground=Math.max(ground,box.max.y);
      else if(box.min.y<p.y+1.9) return;
    }
    if(!Number.isFinite(ground) || ground<p.y-0.55) return;
    for(const other of actors) {
      if(other===a || !other.root.visible || other.down) continue;
      const q=other.root.position;
      if(q.distanceToSquared(stepPoint)<0.75 && q.distanceToSquared(p)>q.distanceToSquared(stepPoint)) return;
    }
    stepPoint.y=ground;
    p.copy(stepPoint);
    a.root.rotation.y=angle;
    a.stride+=dt*speed*2.7;
    a.swing=!a.cuffed&&!a.attackAt;
    a.busyArm=a.police?1:null;
  }
  function damagePlayer(source){
    if(failed || hitGrace>0)return false;
    wounds=Math.min(5,wounds+1);
    hitGrace=joker?2.8:1.6;
    if(wounds>=5){
      fail(joker?'Joker was eliminated after five police hits.':'Batman was overwhelmed by the criminals.','eliminated');
    }else say(source+' · '+(5-wounds)+'/5 health');
    return true;
  }
  // Criminals telegraph their punches. Remaining within reach when the
  // windup ends inflicts damage; stepping away, smoke or a stagger avoids it.
  function criminalAttack(a){
    const p=a.root.position;
    const range=p.distanceTo(player);
    const close=range<2.95 && Math.abs(p.y-player.y)<1.25 && !driving.car;
    if(a.attackAt>0){
      const progress=THREE.MathUtils.clamp(1-(a.attackAt-time)/0.31,0,1);
      a.arms[0].rotation.x=-0.52-Math.sin(Math.PI*progress)*0.85;
      a.arms[1].rotation.x=-0.52-progress*1.35;
      a.root.rotation.y=Math.atan2(player.x-p.x,player.z-p.z);
      if(time<a.attackAt)return true;
      a.attackAt=0;
      a.arms.forEach(arm=>arm.rotation.x=-0.52);
      if(close && clear(p.clone().add(new THREE.Vector3(0,1.1,0)),
        player.clone().add(new THREE.Vector3(0,1.1,0))))damagePlayer('Criminal strike');
      return true;
    }
    if(close && time>=a.nextHit){
      a.attackAt=time+0.31;
      a.nextHit=time+1.58;
      return true;
    }
    return false;
  }
  function shoot(a,index,dt){
    if(!joker || !wanted || blind>0 || arrestGrace>0 || world.protectedTraversal() || time<policeShotAt || a.down || a.stagger>0 || hitGrace>0 || time<a.nextShot)return;
    const start=a.root.position.clone().add(new THREE.Vector3(0,1.3,0));
    const end=player.clone().add(new THREE.Vector3(0,1.15,0));
    const distance=start.distanceTo(end);
    if(distance>26 || distance<2 || !clear(start,end))return;
    a.nextShot=time+4+index%3*0.5;policeShotAt=time+4.5;
    const tracer=tracers[index];
    trace(tracer,start,end);playCrimeSound('gun',.62);
    damagePlayer('Police hit');
  }
  function updateActors(dt) {
    const backup=!joker && mission && !wanted;
    const destination=wanted?lastSeen:backup?mission.pos:null;
    driver.root.visible=false;
    for(const a of actors)a.swing=false;
    for(const [i,a] of officers.entries()) {
      const cop=dispatch.cops[i],p=cop.mesh.position;
      if(cop.accident||cop.recoveryPending){a.root.visible=false;continue;}
      if(cop.stop){
        a.root.visible=Boolean(cop.stop.arrest);
        if(a.root.visible){
          a.swing=true;
          const car=cop.stop.mesh.position;
          a.root.position.copy(p).lerp(car,0.8*Math.min(1,cop.stop.arrest/1.5));
          a.root.rotation.set(0,Math.atan2(car.x-p.x,car.z-p.z),0);
          driver.root.visible=true;
          driver.root.position.copy(car);
          const yaw=cop.stop.mesh.rotation.y;
          driver.root.position.x-=Math.sin(yaw)*1.55;
          driver.root.position.z-=Math.cos(yaw)*1.55;
          driver.root.rotation.y=yaw;
          driver.arms.forEach(arm=>arm.rotation.x=-2.8);
        }
        continue;
      }
      if(!destination || !cop.mesh.visible || cop.claimed || !cop.siren) {
        a.root.visible=false;
        a.down=0;
        a.health=2;
        continue;
      }
      if(!a.root.visible && p.distanceTo(destination)<38 && !cop.disabled) {
        a.root.visible=true;
        a.health=2;a.stagger=0;
        a.root.position.copy(p);
        a.root.position.x+=Math.sin(cop.mesh.rotation.y)*2;
        a.root.position.z+=Math.cos(cop.mesh.rotation.y)*2;
        a.root.rotation.set(0,0,0);
        a.blocker=null;
      }
      if(a.root.position.distanceTo(destination)>65) a.root.visible=false;
    }
    for(const a of actors) {
      if(!a.root.visible || (a.police && dispatch.cops[officers.indexOf(a)].stop)) continue;
      const p=a.root.position;
      if(a.down) {
        a.attackAt=0;
        if(!joker&&!a.police){
          a.down=Math.max(.01,a.down-dt);
          if(a.down>.68){a.root.rotation.x=-Math.min(.52,(1-a.down)*1.7);}
          else{a.root.rotation.x=.09;a.root.scale.y=.78;a.arms.forEach(arm=>arm.rotation.x=.72);}
          continue;
        }
        a.down=Math.max(0,a.down-dt);
        a.root.rotation.x=-Math.min(1.5,(1-a.down)*5);
        if(a.down>0.72) {
          const dest=p.clone().addScaledVector(dir.subVectors(p,player).normalize(),dt*4);
          if(clear(p,dest)) p.copy(dest);
        }
        if(!a.down) a.root.visible=false;
        continue;
      }
      if(a.police&&a.cuffAt>time){a.arms.forEach(arm=>arm.rotation.x=-1.15);continue;}
      if(a.stagger>0){
        a.attackAt=0;
        a.arms.forEach(arm=>arm.rotation.x=-0.52);
        a.stagger=Math.max(0,a.stagger-dt);
        a.root.rotation.x=-0.14*a.stagger/0.22;
        continue;
      }
      if(blind>0 && (a.police || !joker)){a.attackAt=0;a.arms.forEach(arm=>arm.rotation.x=-0.52);continue;}
      let goal=player;
      if(a.police && backup) {
        const suspect=gang.find(g=>g.root.visible&&!g.down)||gang.find(g=>g.root.visible&&g.down&&!g.cuffed);
        if(!suspect){a.arms.forEach(arm=>arm.rotation.x=-.52);continue;}
        goal=suspect.root.position;
        if(p.distanceTo(goal)<2 && player.distanceTo(mission.pos)<28 && time>a.nextHit) {
          a.nextHit=time+3;
          if(suspect.down){a.cuffAt=time+.65;a.arms.forEach(arm=>arm.rotation.x=-1.15);cuff(suspect);}else impact(goal.clone(),1.8);
          continue;
        }
      } else if(!a.police) {
        if(!mission || p.distanceTo(player)>29 || player.distanceTo(mission.pos)>32){
          a.attackAt=0;a.arms.forEach(arm=>arm.rotation.x=-0.52);
          continue;
        }
        if(!joker && criminalAttack(a)){if(failed)return;continue;}
      } else{
        goal=lastSeen;
        shoot(a,officers.indexOf(a),dt);
        if(failed)return;
      }
      a.root.rotation.y=Math.atan2(goal.x-p.x,goal.z-p.z);
      walk(a,goal,dt,a.police?6.3:5.1);
    }
  }
  function pursuit(dt) {
    const car=driving.car;
    violation-=dt;
    arrestGrace=Math.max(0,arrestGrace-dt);
    if(joker && car && car!==previousCar && !car.owner && !stolen.has(car)){
      stolen.add(car);pending++;arrestGrace=8;playCrimeSound('switch',.6);
      witnessCrime(player,'Grand theft auto');
      raise('Grand theft auto · evade police',2);
    }
    if(joker&&car&&car.owner!=='batman')for(const person of driving.victims.values()){
      hurtCivilian(person,true);
    }
    driving.victims.clear();
    const sightPoint=player.clone().add(new THREE.Vector3(0,1,0));
    let patrolSight;
    function seesPatrol(){
      if(patrolSight!==undefined)return patrolSight;
      patrolSight=dispatch.cops.some(c=>{
        if(!c.mesh.visible || c.claimed || c.disabled)return false;
        const p=c.mesh.position,range=c.siren?58:28;
        if(Math.abs(p.y-player.y)>10 || p.distanceToSquared(player)>range**2)return false;
        return clear(p.clone().add(new THREE.Vector3(0,1.5,0)),sightPoint);
      });
      return patrolSight;
    }
    if(joker && car && car===previousCar) {
      const red=ranRed(previous,player);
      const speeding=Math.abs(driving.speed)*3.6>world.speedLimit(player)+5;
      speedingTime=speeding?speedingTime+dt:0;
      if(violation<=0 && (red || speedingTime>=2) && seesPatrol()) {
        raise(red?'Red light violation · evade patrols':'Speeding · pull over or evade');
        violation=15;
        speedingTime=0;
      }
    }else speedingTime=0;
    previousCar=car;
    previous.copy(player);
    airTracking=false;
    if(!wanted) return;
    searchDelay=Math.max(0,searchDelay-dt);
    const groundSight=seesPatrol() || officers.some((a,i)=>{
      const unit=dispatch.cops[i],p=a.root.position;
      if(!a.root.visible || a.down || a.stagger>0 || !unit.siren || unit.stop || unit.disabled)return false;
      if(Math.abs(p.y-player.y)>3 || p.distanceToSquared(player)>30**2)return false;
      return clear(p.clone().add(new THREE.Vector3(0,1,0)),sightPoint);
    });
    // A ticket only initiates a pursuit. Officers must physically reach
    // the suspect and maintain contact with a stationary vehicle to arrest.
    const adjacent=officers.some(a=>{
      if(!a.root.visible || a.down || a.stagger>0)return false;
      const unit=dispatch.cops[officers.indexOf(a)];
      if(!unit.siren || unit.stop || unit.disabled)return false;
      const p=a.root.position;
      const reach=car?4.5:2.8;
      if(Math.abs(p.y-player.y)>1.5 || p.distanceToSquared(player)>reach**2)return false;
      return clear(p.clone().add(new THREE.Vector3(0,1,0)),player.clone().add(new THREE.Vector3(0,1,0)));
    });
    const radius=90+wanted*18+(violentHeat>0?35:0);
    const aerial=blind<=0 && (!world.protectedTraversal()||world.playerAircraft?.()) && helis.units.some(u=>
      helis.isTarget(u) && u.engaged && u.mesh.position.distanceToSquared(player)<115**2 &&
        clear(u.mesh.position,sightPoint));
    airTracking=aerial;
    const seen=blind<=0 && (groundSight || adjacent || aerial);
    if(seen)lastSeen.copy(player);
    const outside=Math.hypot(player.x-lastSeen.x,player.z-lastSeen.z)>radius;
    // Keep the last known position fixed during a search. Concealment
    // inside the perimeter counts too; distance simply speeds up escape.
    hiddenNow=!seen && !searchDelay;
    escape=hiddenNow?escape+dt:seen?0:escape;
    escapeDuration=(outside?16:23)+wanted*2.6+(violentHeat>0?6:0);
    const detained=arrestGrace<=0 && blind<=0 && !world.protectedTraversal() && adjacent && (!car || Math.abs(driving.speed)<1);
    caught=detained?caught+dt:0;
    if(escape>=escapeDuration || caught>=detentionTime) {
      const escaped=escape>=escapeDuration;
      if(escaped && joker) {
        scores.committed+=pending;
        scores.chaos+=pendingChaos;
        save();
        creditIncident(pendingQuota);
      }
      if(!escaped && joker){
        fail('GCPD apprehended Joker. The unbanked haul was lost.');
        return;
      }
      say(escaped?'Wanted cleared · crimes banked':'Citation issued');
      hiddenNow=false;
      wanted=pending=pendingQuota=pendingChaos=escape=caught=0;

      violation=4;
    }
  }
  function batPursuit(dt){
    if(joker)return;
    const nearCrime=mission&&player.distanceTo(mission.pos)<95;
    if(nearCrime && batHeat===0){
      grantAirGrace();
      batHeat=1;batEscape=0;batSearchDelay=7;batLastSeen.copy(player);
      playCrimeSound('doom');say('Joker air patrols alerted');
    }
    if(!batHeat){batHidden=false;return;}
    batSearchDelay=Math.max(0,batSearchDelay-dt);
    const exposed=blind<=0 && (!world.protectedTraversal()||world.playerAircraft?.()) && helis.units.some(u=>
      helis.isTarget(u) && u.engaged && u.mesh.position.distanceToSquared(player)<115**2 &&
        clear(u.mesh.position,player.clone().add(new THREE.Vector3(0,1,0))));
    if(exposed){batLastSeen.copy(player);batEscape=0;}
    batHidden=!exposed && batSearchDelay===0 && !nearCrime;
    if(batHidden)batEscape+=dt;
    if(nearCrime)batEscape=0;
    if(batEscape>=batEscapeGoal()){
      batHeat=0;batHidden=false;batEscape=0;say('Joker air pursuit lost');
    }
  }
  function batEscapeGoal(){return 18+batHeat*3;}
  function label(element,text) {
    if(element.textContent!==text) element.textContent=text;
  }
  function objectivePosition(){
    const task=currentTask(mission?.plan);
    if(task?.kind==='fight'&&!gang.some(a=>a.root.visible&&!a.down))return nearestSubdued()?.root.position||task.point;
    return task?.point;
  }
  function display() {
    const location=objectivePosition() || (!wanted && !joker && blaze.visible?blaze.position:null);
    const distance=location?Math.round(location.distanceTo(player)):0;
    const titleText=mission?.type || (wanted?'Evade pursuit':blaze.visible?'Fire response':'Monitoring dispatch');
    const text=titleText+(location?' · '+distance+' m':'');
    if(mission)label(title,text+' · '+mission.region);
    const seconds=Math.max(0,Math.ceil(roundRemaining));
    const clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    label(challenge,'ROUND '+round+' · '+roundProgress+'/'+roundQuota+' '+(joker?'CRIMES BANKED':'CRIMES STOPPED')+' · '+clock);
    challenge.classList.toggle('urgent',seconds<=45);
    if(!mission)label(title,text);
    healthLabel.hidden=false;
    label(healthLabel,'HEALTH '+(5-wounds)+'/5 · '+gear.label+(wounds>=4?' · GRAPPLE / GLIDE / SHOCK LOCKED':wounds>=3?' · SHOCK LOCKED':wounds?' · MOVEMENT IMPAIRED':''));
    healthLabel.classList.toggle('urgent',wounds>=3);
    label(recoveryLabel,recovery.hint);
    recoveryLabel.hidden=!recovery.hint;
    label(stats,joker?'Crimes committed '+scores.committed+' · Chaos '+scores.chaos+' · Civilian deaths '+scores.civilianDeaths:
      'Crimes stopped '+scores.stopped+' · Criminals apprehended '+scores.arrests+' · Citations '+scores.citations);
    let advice='';
    const plan=mission?.plan,task=currentTask(plan);
    taskPanel.hidden=!task;
    const near=nearbyTask(task);
    const blocked=task?.kind==='puzzle'&&((task.guardSafe&&guardDanger())||(task.stealth&&policeDanger()));
    hackTerminal.update({task,plan,mission,near,joker,wounds,blocked,wanted,heat:batHeat});
    if(task){
      label(taskTitle,(plan.index+1)+' / '+plan.steps.length+' · '+task.title);
      let instruction='';
      if(task.kind==='fight'){const active=gang.filter(a=>a.root.visible&&!a.down).length,uncuffed=gang.filter(a=>a.root.visible&&a.down&&!a.cuffed).length;instruction=active?active+' active · '+uncuffed+' subdued · use combat / hold X to cuff':uncuffed+' subdued · hold X near each suspect to handcuff';if(arresting)instruction='Handcuffing · '+Math.round(arresting.cuffProgress*100)+'%';}
      if(task.kind==='hold'){
        instruction='Hold X near the objective · '+Math.ceil(Math.max(0,task.seconds-plan.progress))+'s';
        if(task.guardSafe&&guardDanger())instruction='Guards watching · use smoke or neutralize them';
        if(task.stealth&&policeDanger())instruction='Police watching · use smoke or break sight';
        if(task.clue)instruction+=' · Approach the terminal to scan the clue';
      }
      if(['code','puzzle','timing'].includes(task.kind))instruction=near?'Hacking terminal connected · stay alert':'Approach the terminal to establish a link';
      if(task.kind==='escort')instruction='Stay within 18 m of the civilian · walk to the safe marker';
      if(task.kind==='deliver')instruction='Carry the objective to the marked handoff on foot';
      if(task.kind==='driveDrop')instruction='Get a vehicle · drive to the marker · stop inside the zone';
      if(task.kind==='evacuate')instruction='Move at least 32 m away from the incident';
      label(taskHint,instruction+' · '+Math.ceil(mission.remaining)+'s');
      taskMeter.hidden=!['hold','code','timing','puzzle'].includes(task.kind);
      const progress=task.kind==='timing'?(plan.phase%2.2)/2.2:taskProgress(plan);
      taskMeterFill.style.width=(progress*100)+'%';
      taskMeter.classList.toggle('ready',task.kind==='timing'&&inTimingWindow(plan));
      advice='';
    }
    if(spray>0 && !joker) advice='Extinguishing · '+Math.min(100,Math.round(25*spray))+'%';
    if(wanted){
      if(caught>0)advice='Detention in '+Math.ceil(detentionTime-caught)+'s';
      else if(hiddenNow)advice='HIDDEN · clear in '+Math.ceil(Math.max(0,escapeDuration-escape))+'s';
      else advice='Police searching · break line of sight or use smoke';
    }
    if(airTracking&&wanted&&notice<=0)advice+=' · GCPD air tracking';
    if(!joker && batHeat){
      advice=batHidden?'HIDDEN · lose Joker patrols in '+Math.ceil(Math.max(0,batEscapeGoal()-batEscape))+'s':'Joker air units hunting you · take cover';
    }
    if(atBay() && !wanted)advice=driving.car?'AUTO · N Trade in · '+credits+' credits':joker?'AUTO · Y Refill sniper':'AUTO · Repairs & trade-ins';
    if(notice>0 && !hiddenNow) advice=message;
    if(joker && pending+pendingChaos>0) advice+=' · Pending '+pending+' / '+pendingChaos;
    const level=joker?wanted:batHeat;
    label(threatLabel,(joker?'WANTED LEVEL':'JOKER HEAT')+'  '+'★'.repeat(level)+'☆'.repeat(5-level)+(level?(time<airAttackAt?' · AIR RESPONSE IN '+Math.ceil(airAttackAt-time)+'s':' · '+helis.units.filter(u=>u.engaged&&!u.friendly).length+' HOSTILE AIR'):'')+(helis.units.some(u=>u.friendly&&u.engaged)?' · '+helis.units.filter(u=>u.friendly&&u.engaged).length+' SUPPORT':''));
    threatLabel.classList.toggle('joker-heat',!joker);
    label(alert,advice);
    marker.hidden=!location;
    if(!location) return;
    projected.copy(location);
    projected.y+=5;
    projected.project(camera);
    const behind=projected.z>1;
    const x=behind?(projected.x>0?-1:1):projected.x;
    marker.style.left=THREE.MathUtils.clamp(50+x*50,6,94)+'%';
    const vertical=behind?50:50-projected.y*50;
    marker.style.top=THREE.MathUtils.clamp(vertical,15,x>0.45?50:x< -0.4?73:90)+'%';
    label(marker,(behind?(x<0?'◀ ':'▶ '):'◆ ')+distance+' m');
  }
  function update(dt,pos,selected,deployed) {
    panel.hidden=!deployed||freeRoam;
    if(!deployed) {marker.hidden=true;taskPanel.hidden=true;loot.visible=false;hackTerminal.hide(true);return;}
    if(role!==selected) reset(selected);
    if(failed){panel.hidden=marker.hidden=taskPanel.hidden=true;hackTerminal.hide(true);return;}
    player.copy(pos);
    if(!wanted && pos.y<12) lastSeen.copy(pos);
    time+=dt;
    hitGrace=Math.max(0,hitGrace-dt);violentHeat=Math.max(0,violentHeat-dt);
    for(const t of tracers){t.life-=dt;t.line.visible=t.life>0;if(t.streak)t.streak.visible=t.life>0;}
    if(!freeRoam)roundRemaining-=dt;
    if(!freeRoam&&roundRemaining<=0) {
      fail(joker?'Time expired before enough crimes were banked.':'Time expired before enough crimes were stopped.');
      return;
    }
    if(mission){
      mission.remaining-=dt;
      if(mission.remaining<=0)abandonMission();
    }
    for(const car of dispatch.cops) if(car.disabled>0) car.disabled=Math.max(0,car.disabled-dt);
    weaponFlash=Math.max(0,weaponFlash-dt);cooldown-=dt; swing-=dt; notice-=dt; blind-=dt; flash-=dt; fumes-=dt;
    if(!freeRoam && !mission && (joker ? !wanted : !blaze.visible) && (next-=dt)<=0) start();
    if(bar.visible) {
      if(swing<=0 || !joker) bar.visible=false;
      else {
        bar.position.copy(world.hand());
        bar.rotation.set(2.3-8*swing,world.heading(),-0.25,'YXZ');
      }
    }
    const steps=Math.ceil(dt*54);
    for(let i=0;shot && i<steps;i++) projectile(dt/steps);
    if(!freeRoam)pursuit(dt);
    if(failed)return;
    if(joker&&!freeRoam)world.captureWitnessFootage?.(player,clear);
    for(const report of world.drainWitnessCalls?.()||[]){
      if(report.victim){
        const patient=civilians.find(person=>person.key===report.victim.key);
        if(patient&&!report.fatal){
          report.victim={key:patient.key,position:patient.position.clone(),yaw:patient.yaw,id:patient.id};
          report.position=patient.position.clone();
        }
        world.holdMedicalVictim?.(report.victim);
      }
      dispatch.reportWitness(report);
      say(report.victim?'Witness called 911 · GCPD and ambulance responding':'Witness called 911 · GCPD responding');
    }
    dispatch.update(dt,lastSeen,driving.car,wanted>0,!joker&&mission?mission.pos:null,
      blaze.visible&&driving.car?.emergency!=='fire'?blaze.position:null,wanted,blind>0,!freeRoam);
    if(!joker){trafficEnforcement.update(dt,driving.car);responders.update(dt,driving.car,world.interacting());}
    if(!freeRoam){updateActors(dt);if(failed)return;updateArrests(dt);}
    if(reaction){reaction.age+=dt;if(reaction.age>=reaction.duration)reaction=null;}
    updateMissionTask(dt);
    const pickup=mission?.plan&&currentTask(mission.plan)?.carry&&nearbyTask(currentTask(mission.plan))&&world.interacting();
    loot.visible=Boolean((pickup||mission?.plan.carrying||reaction?.kind==='drop')&&!driving.car&&!weaponFlash);
    if(loot.visible){
      loot.position.copy(world.hand());loot.rotation.y=world.heading();
      if(pickup){const task=currentTask(mission.plan),u=THREE.MathUtils.smoothstep(mission.plan.progress/task.seconds,0,1);loot.position.copy(task.point).add(new THREE.Vector3(0,.55,0)).lerp(world.hand(),u);}
      else if(reaction?.kind==='drop')loot.position.lerp(reaction.point.clone().add(new THREE.Vector3(0,.35,0)),THREE.MathUtils.smoothstep(reaction.age/reaction.duration,0,1));
    }
    if(failed)return;
    if(!freeRoam)batPursuit(dt);
    helis.update(dt,player,{active:true,joker,hostiles:!freeRoam,threat:time>=airAttackAt?(joker?wanted:batHeat):0,support:Boolean(mission&&player.distanceToSquared(mission.pos)<120**2),
      onSupport(start,end,air,down){
        if(air){trace(tracers[officers.length+1],start,end);playCrimeSound('gun',.35);if(down)playCrimeSound('fall',.7);say('Friendly air support · hostile helicopter suppressed');return true;}
        const target=actors.find(a=>a.root.visible&&!a.down&&a.police===joker&&a.root.position.distanceToSquared(player)<45**2&&clear(start,a.root.position));
        if(target){target.stagger=Math.max(target.stagger,2.8);target.attackAt=0;trace(tracers[officers.length+1],start,target.root.position);playCrimeSound('gun',.35);}
        if(joker&&wanted){const cop=dispatch.cops.find(c=>c.mesh.visible&&c.siren&&c.mesh.position.distanceToSquared(player)<50**2);if(cop){cop.disabled=Math.max(cop.disabled||0,7);arrestGrace=Math.max(arrestGrace,3.5);say('Joker air support · pursuit interrupted');return true;}}
        if(target){say('Friendly air support · enemies suppressed');return true;}return false;
      },
      protected:!world.playerAircraft?.()&&(blind>0 || arrestGrace>0 || world.protectedTraversal() || hitGrace>0),
      trackPosition:joker&&wanted?lastSeen:batHeat&&!joker?batLastSeen:player},clear,(start,end,source)=>{
      trace(tracers[officers.length],start,end);playCrimeSound('gun',.7);
      const pilot=world.playerAircraft?.();
      if(pilot){const hit=helis.damage(pilot,1,end,true);if(hit){playCrimeSound('metal');if(hit.health<=3)playFlightSound('warning');world.hit();if(hit.down){playCrimeSound('fall');say('HELICOPTER DOWN · G to bail out');}else say('Aircraft hull · '+hit.health+'/'+pilot.maxHealth); }return;}
      if(damagePlayer(source)){
        burst.position.copy(end);flash=0.3;
        world.hit();
      }
    },say);
    if(failed)return;
    if(driving.car?.damage && atBay() && Math.abs(driving.speed)<2){
      driving.service();say('Gotham Auto · repaired');
    }
    const healed=recovery.update(dt,player,wounds,Boolean(driving.car));
    if(healed){
      wounds=Math.max(0,wounds-healed.amount);
      say(healed.source+' · restored '+healed.amount+' health');playCrimeSound('complete',.5);
    }
    ring.scale.setScalar(1+0.16*Math.sin(time*5));
    beacon.rotation.y=time*2;
    burst.visible=flash>0;
    burst.scale.setScalar(2.5-7*Math.max(0,flash));
    gas.visible=fumes>0;
    gas.scale.setScalar(2-0.5*Math.max(0,fumes));
    if(blaze.visible) {
      fireTime+=dt;
      const responding=driving.car?.emergency!=='fire'&&dispatch.engine.mesh.visible&&!dispatch.engine.claimed&&dispatch.engine.mesh.position.distanceTo(blaze.position)<35;
      const helping=!joker&&!driving.car&&player.distanceTo(blaze.position)<6;
      spray=responding||helping?spray+dt:0;
      const fireStrength=1-.85*responders.missionFireProgress;
      blaze.children.forEach((p,i)=>p.scale.y=fireStrength*(1.8+Math.sin(time*9+i)*0.65));
      if(spray>4 || (joker&&fireTime>45)) {
        blaze.visible=false;
        if(!joker && mission?.fire)say('Fire contained · finish the rescue and safety checks');
      }
    }
    if(freeRoam){panel.hidden=marker.hidden=taskPanel.hidden=true;hackTerminal.hide(true);}
    else display();
  }
  return {update,attack,attackAircraft,crashPilot,reset,setFreeRoam(value){freeRoam=value;helis.setHostiles(!value);},
    collideAircraft(unit,other,damage){
      for(const craft of other?[unit,other]:[unit]){
        const result=helis.damage(craft,damage,craft.mesh.position,true);
        if(result?.down)playCrimeSound('fall',.7);
        if(craft===unit&&result)say(result.down?'HELICOPTER DOWN · G to bail out':'Aircraft hull · '+result.health+'/'+unit.maxHealth);
      }
    },interact,codeInput,assist,get hacking(){return hackTerminal;},get activity(){return dispatch.duty.action||missionActivity();},reportAccident(pos,other,source,blocking=false,injury=false){
      dispatch.reportAccident(pos,other,source,blocking,injury);
      if(other?.onFire || source?.onFire)say("Vehicle fire reported · fire and recovery units responding");
      else if(other)say("Accident reported · police, EMS and recovery responding");
      else if(source?.recoveryPending)say("Accident reported · police and road service dispatched · exit for towing");
    },
    get serviceTask(){
      if(joker)return null;
      if(dispatch.duty.current)return dispatch.duty.task();
      const call=responders.task(driving.car);
      if(!trafficEnforcement.active&&call&&['GOTHAM CITY JAIL','PRISONER TRANSPORT','ARREST'].includes(call.label))return call;
      return trafficEnforcement.task(driving.car)||call||dispatch.serviceTask(driving.car);
    },
    get onAccidentDuty(){return Boolean(dispatch.duty.current);},
    accidentDuty(){
      if(dispatch.duty.current){dispatch.duty.request(driving.car);return;}
      if(joker||driving.car?.emergency!=='police')return;
      if(trafficEnforcement.active||responders.busy){
        world.onServiceComplete?.('Finish the arrest or traffic stop first');return;
      }
      dispatch.duty.request(driving.car);
    },
    serviceInteract(){
      if(joker)return false;
      if(dispatch.duty.current)return dispatch.duty.interact();
      if(trafficEnforcement.active)return trafficEnforcement.interact(driving.car,driving.speed);
      return responders.interact(driving.car,driving.speed)||dispatch.serviceInteract(driving.car,driving.speed);
    },
    trafficStop:()=>!joker&&!dispatch.duty.current&&trafficEnforcement.request(driving.car),
    get serviceVehicles(){return [...dispatch.ambulances,...dispatch.rescue.units.filter(unit=>unit.emergency==='tow')];},
    get vehicleRecoveries(){return dispatch.rescue.playerRecoveries;},
    get accident(){const a=dispatch.accident;return a&&(a.phase==='respond'||a.phase==='treat')?a.pos:null;},
    get incidents(){return dispatch.incidents.filter(call=>call.phase==='respond'||call.phase==='treat');},
    buy(){
      if(!driving.car?.replace || !atBay() || Math.abs(driving.speed)>1 || wanted || driving.repair>0){
        say('Stop a civilian car at AUTO outside pursuit');return;
      }
      if(!credits){say('Complete an objective for a trade credit');return;}
      credits--;driving.car.replace();stolen.add(driving.car);
      say('Purchased '+driving.car.model+' · '+credits+' credits left');
    },
    get joker(){return joker;},get aircraft(){return helis.units;},
    reload(){
      if(!joker)return;
      if(atBay()){gear.refill();say('Sniper ammunition replenished');}
      else say('Refill at an AUTO marker · '+Math.round(Math.min(...gear.depots.map(p=>p.distanceTo(player))))+' m');
    }, get failed(){return failed;}, toggle:()=>dispatch.toggle(driving.car),
    shock(){if(role&&!failed&&wounds<3)impact(player,7);}, smoke(){if(role&&!failed){blind=3;playCrimeSound('smoke');}},
    get movementFactor(){return Math.max(0.44,1-0.14*wounds)*(mission?.plan.carrying&&!driving.car?0.86:1);},
    get wounds(){return wounds;},
    get healthKits(){return recovery.kits;},
    get hospitalEntrance(){return recovery.entrance;},
    get actorPositions(){return [...actors,hostage].filter(a=>a.root.visible&&(!a.down||(!joker&&!a.police))).map(a=>a.root.position).concat(dispatch.custody.positions,responders.positions,trafficEnforcement.positions,dispatch.crimeScenes.positions);},
    get crimeSceneBounds(){return dispatch.crimeScenes.bounds;},
    get objectiveSolid(){
      if(!mission?.prop || !target.visible)return null;
      const p=target.position,b=new THREE.Box3(new THREE.Vector3(p.x-0.65,p.y,p.z-0.55),new THREE.Vector3(p.x+0.65,p.y+1.2,p.z+0.55));
      b.noGrapple=true;return b;
    },
    get airUnits(){return airPatrol.units.concat(helis.units);},
    get responders(){return [...dispatch.cops,dispatch.ambulance,...dispatch.custody.units,...dispatch.rescue.units];},
    get searchCenter(){return joker?lastSeen:batLastSeen;},
    get hidden(){return joker?hiddenNow:batHidden;},
    get heat(){return joker?wanted:batHeat;},
    get searchRadius(){
      const radius=90+wanted*18+(violentHeat>0?35:0);
      return joker?(wanted?radius*(hiddenNow?1-0.45*Math.min(1,escape/Math.max(escapeDuration,1)):1):0):
        (batHeat?(90+batHeat*20)*(batHidden?1-.45*Math.min(1,batEscape/batEscapeGoal()):1):0);
    },
    get action(){return Math.max(0,swing/0.34);},
    get objective(){return objectivePosition() || (blaze.visible?blaze.position:null);}};
}
