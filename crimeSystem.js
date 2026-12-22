import {createDispatch} from './dispatch.js';

export function createCrimeSystem(world) {
  const {scene,nearby,camera,driving,ranRed,stations,blockSpacing:step}=world;
  const dispatch=createDispatch(world);
  const panel=document.getElementById('dispatch');
  const title=document.getElementById('assignment');
  const stats=document.getElementById('crimeStats');
  const alert=document.getElementById('pursuit');
  const marker=document.getElementById('waypoint');
  const store='night-patrol.stats.1';
  const scores={stopped:0,arrests:0,committed:0,chaos:0};
  try {
    const saved=JSON.parse(localStorage.getItem(store));
    for(const k in scores) if(Number.isSafeInteger(saved?.[k])) scores[k]=saved[k];
  } catch {}
  function save() { try {localStorage.setItem(store,JSON.stringify(scores));} catch {} }
  const cube=new THREE.BoxGeometry(), ball=new THREE.SphereGeometry(1,8,6);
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
    const legs=[];
    const root=group(), coat=police?0x142848:0x862732;
    part(root,coat,0,1.17,0,0.62,0.82,0.4);
    part(root,0xbd8666,0,1.78,0,0.22,0.27,0.22,ball);
    part(root,0x161724,0,1.98,0,0.48,0.15,0.49);
    part(root,police?0xffcf52:0x161724,0,police?1.36:1.72,0.21,police?0.13:0.42,0.15,0.05);
    for(const s of [-1,1]) {
      part(root,coat,s*0.39,1.24,0.14,0.17,0.64,0.18).rotation.x=-0.52;
      legs.push(part(root,0x171824,s*0.17,0.42,0,0.24,0.84,0.3));
    }
    return {root,down:0,police,legs,stride:0,corner:new THREE.Vector3(),nextHit:0};
  }
  const gang=Array.from({length:4},()=>actor(false));
  const officers=dispatch.cops.map(()=>actor(true));
  const actors=[...gang,...officers];
  const beacon=group(), blaze=group(), target=group(), burst=group(), gas=group();
  const ring=part(beacon,0xffbd48,0,0.1,0,1,1,1,new THREE.TorusGeometry(3,0.09,5,36),true);
  ring.rotation.x=Math.PI/2;
  for(const s of [-1,1]) part(beacon,0xffbd48,s*0.4,4,0,1.15,0.16,0.16,cube,true).rotation.z=s*0.65;
  part(target,0x313741,0,0.87,0,1.6,1.74,1);
  part(target,0xa8fb7e,0,1.13,0.52,1.1,0.5,0.05,cube,true);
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
    for(const box of nearby(a,distance)) {
      if(box.max.y<=0.5 || box.bridgeDeck) continue;
      if(ray.intersectBox(box,hit) && hit.distanceTo(a)<distance-0.05) return false;
    }
    return true;
  }
  let role, joker, time=0, sequence=0, mission=null, next=0;
  let wanted=0, pending=0, pendingChaos=0, escape=0, caught=0, blind=0;
  let message='', notice=0, violation=0, cooldown=0, swing=0, shot=null, flash=0, fumes=0;
  let fireTime=0, spray=0, previousCar=null;
  const lastSeen=new THREE.Vector3();
  const previous=new THREE.Vector3(), player=new THREE.Vector3();
  function say(text) { message=text;notice=2.8; }
  function raise(reason) {
    if(!wanted) lastSeen.copy(player);
    wanted=Math.min(5,wanted+1);
    escape=0;
    say(reason);
  }
  function ignite(pos) {
    blaze.visible=true;
    blaze.position.copy(pos);
    fireTime=0;
    spray=0;
  }
  function start() {
    const types=joker?['Vault heist','Grid sabotage']:['Robbery','Gang holdout','Building fire'];
    const type=types[sequence%types.length];
    const anchor=stations[sequence%stations.length];
    const pos=new THREE.Vector3(anchor.x+10,0.45,anchor.z+17);
    if(sequence>0 || player.distanceTo(pos)>600) {
      // Pick a nearby sidewalk, including on the mainland.
      for(let i=0;i<12;i++) {
        const angle=sequence*2.4+i;
        const x=Math.round(player.x/step+4*Math.sin(angle))*step;
        const z=Math.round(player.z/step+4*Math.cos(angle))*step;
        const r=Math.max(Math.abs(x),Math.abs(z))/step;
        if(r>world.coast || (r>world.outerGridRadius && r<world.inland) || (x>=174&&x<=232&&z>=174&&z<=232)) continue;
        pos.set(x+9,0.45,z+19);
        break;
      }
    }
    sequence++;
    mission={type,pos};
    beacon.visible=true;
    beacon.position.copy(pos);
    if(joker) {
      target.position.copy(pos);
      target.visible=true;
    } else if(type==='Building fire') ignite(pos);
    else gang.forEach((a,i)=>{
      a.root.visible=i<(type==='Robbery'?2:4);
      a.root.rotation.set(0,0,0);
      a.down=0;
      a.root.position.copy(pos);
      a.root.position.x+=(i-1)*2.2;
    });
  }
  function complete() {
    if(joker) {
      pending++;
      raise('Crime committed · evade police');
    } else {
      scores.stopped++;
      save();
      say('Incident resolved');
    }
    mission=null;
    beacon.visible=target.visible=false;
    next=9;
  }
  function impact(pos,radius,explosive=false) {
    burst.position.copy(pos);
    burst.position.y+=0.6;
    flash=0.33;
    if(explosive) {
      gas.position.copy(pos);
      fumes=2.4;
      blind=3;
    }
    if(joker && mission && pos.distanceTo(mission.pos)<=radius && clear(pos,mission.pos)) {
      if(explosive || mission.type==='Grid sabotage') ignite(mission.pos);
      complete();
    } else if(joker && explosive && pos.y<3 && !blaze.visible) {
      ignite(pos);
      pending++;
      raise('Arson reported');
    }
    for(const a of actors) {
      if(!a.root.visible || a.down || a.police!==joker || a.root.position.distanceTo(pos)>radius || !clear(pos,a.root.position)) continue;
      a.down=1;
      if(joker) {
        pendingChaos++;
        raise('Officer down');
        dispatch.cops[officers.indexOf(a)].disabled=6;
      } else {
        scores.arrests++;
        save();
      }
    }
    if(!joker && mission && !blaze.visible && !gang.some(a=>a.root.visible&&!a.down)) complete();
  }
  function attack(ranged) {
    if(cooldown>0 || driving.car || !role) return;
    cooldown=ranged?0.68:0.38;
    swing=0.34;
    bar.visible=joker && !ranged;
    if(!ranged) { impact(player,4.6);return; }
    if(shot) shot.mesh.visible=false;
    const mesh=joker?canister:boomerang;
    const start=world.hand().clone();
    const aim=camera.getWorldDirection(new THREE.Vector3());
    let best=0.88;
    const choices=actors.filter(a=>a.root.visible && !a.down && a.police===joker).map(a=>a.root.position);
    if(joker && mission) choices.push(mission.pos);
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
    const contact=actors.some(a=>a.root.visible&&!a.down && a.police===joker && p.distanceTo(a.root.position)<2.15);
    if(blocked || contact || p.y<0.55 || shot.life<=0 || (joker && mission && mission.pos.distanceTo(p)<2)) {
      mesh.visible=false;
      shot=null;
      impact(p,joker?8:2.8,joker);
    }
  }
  function reset(newRole) {
    role=newRole;
    joker=role==='joker';
    wanted=pending=pendingChaos=escape=caught=sequence=next=blind=cooldown=swing=fumes=flash=notice=0;
    mission=shot=null;
    for(const obj of [beacon,target,blaze,boomerang,canister,gas,burst]) obj.visible=false;
    for(const actor of actors) {actor.root.visible=false;actor.down=0;}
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
    for(const [i,leg] of a.legs.entries()) leg.rotation.x=(i?1:-1)*Math.sin(a.stride)*0.41;
  }
  function updateActors(dt) {
    const backup=!joker && mission && !blaze.visible && !wanted;
    const destination=wanted?lastSeen:backup?mission.pos:null;
    for(const [i,a] of officers.entries()) {
      const cop=dispatch.cops[i],p=cop.mesh.position;
      if(!destination || !cop.mesh.visible || cop.claimed || !cop.siren) {
        a.root.visible=false;
        a.down=0;
        continue;
      }
      if(!a.root.visible && p.distanceTo(destination)<31 && !cop.disabled) {
        a.root.visible=true;
        a.root.position.copy(p);
        a.root.position.x+=Math.sin(cop.mesh.rotation.y)*2;
        a.root.position.z+=Math.cos(cop.mesh.rotation.y)*2;
        a.root.rotation.set(0,0,0);
        a.blocker=null;
      }
      if(a.root.position.distanceTo(destination)>65) a.root.visible=false;
    }
    for(const a of actors) {
      if(!a.root.visible) continue;
      const p=a.root.position;
      if(a.down) {
        a.down=Math.max(0,a.down-dt);
        a.root.rotation.x=-Math.min(1.5,(1-a.down)*5);
        if(a.down>0.72) {
          const dest=p.clone().addScaledVector(dir.subVectors(p,player).normalize(),dt*4);
          if(clear(p,dest)) p.copy(dest);
        }
        if(!a.down) a.root.visible=false;
        continue;
      }
      if(blind>0 && (a.police || !joker)) continue;
      let goal=player;
      if(a.police && backup) {
        const suspect=gang.find(g=>g.root.visible&&!g.down);
        if(!suspect) continue;
        goal=suspect.root.position;
        if(p.distanceTo(goal)<2 && player.distanceTo(mission.pos)<28 && time>a.nextHit) {
          a.nextHit=time+3;
          impact(goal.clone(),1.8);
          continue;
        }
      } else if(!a.police) {
        if(!mission || p.distanceTo(player)>24 || player.distanceTo(mission.pos)>32) continue;
      } else goal=lastSeen;
      a.root.rotation.y=Math.atan2(goal.x-p.x,goal.z-p.z);
      walk(a,goal,dt,a.police?5.6:3.2);
    }
  }
  function pursuit(dt) {
    const car=driving.car;
    violation-=dt;
    if(car && car===previousCar) {
      const red=ranRed(previous,player);
      const speeding=Math.abs(driving.speed)*3.6>world.speedLimit(player);
      if(red || (speeding && violation<=0)) {
        raise(red?'Red light violation':'Speeding');
        violation=8;
      }
    }
    previousCar=car;
    previous.copy(player);
    if(!wanted) return;
    const distance=Math.min(...dispatch.cops.filter(c=>c.mesh.visible&&!c.claimed&&!c.disabled)
      .map(c=>c.mesh.position.distanceTo(player)));
    const close=officers.some(a=>a.root.visible&&!a.down&&a.root.position.distanceTo(player)<3);
    const radius=90+wanted*18;
    const seen=blind<=0 && (distance<radius || close);
    if(seen && player.y<12) lastSeen.copy(player);
    const outside=Math.hypot(player.x-lastSeen.x,player.z-lastSeen.z)>radius;
    const hidden=!seen && outside;
    escape=hidden && !speedingNow()?escape+dt:0;
    caught=seen && (car?distance<9&&Math.abs(driving.speed)<1:close)?caught+dt:0;
    if(escape>=8 || caught>=4) {
      const escaped=escape>=8;
      if(escaped && joker) {
        scores.committed+=pending;
        scores.chaos+=pendingChaos;
        save();
      }
      say(escaped?'Search cleared':joker?'Caught · unbanked haul lost':'Citation issued');
      wanted=pending=pendingChaos=escape=caught=0;
      violation=4;
    }
  }
  function speedingNow() {
    return driving.car && Math.abs(driving.speed)*3.6>world.speedLimit(player);
  }
  function label(element,text) {
    if(element.textContent!==text) element.textContent=text;
  }
  function display() {
    const location=wanted?null:mission?.pos || (!joker && blaze.visible?blaze.position:null);
    const distance=location?Math.round(location.distanceTo(player)):0;
    const task=wanted?'Evade pursuit':mission?.type || (blaze.visible?'Fire response':'Monitoring dispatch');
    const text=task+(location?' · '+distance+' m':'');
    label(title,text);
    label(stats,joker?'Crimes committed '+scores.committed+' · Chaos / takedowns '+scores.chaos:
      'Crimes stopped '+scores.stopped+' · Criminals apprehended '+scores.arrests);
    let advice=joker?'Strike or throw gas at the target':blaze.visible?'Approach fire to extinguish':'Strike, throw or use shock';
    if(!mission) advice='';
    if(spray>0 && !joker) advice='Extinguishing · '+Math.min(100,Math.round(40*spray))+'%';
    if(wanted) advice=caught>0?'Detention in '+Math.ceil(4-caught)+'s':escape>0?'Losing police · '+Math.ceil(8-escape)+'s':'Police in pursuit';
    if(wanted && caught===0 && escape===0 && joker) advice='Escape the red search area';
    if(notice>0) advice=message;
    if(joker && pending+pendingChaos>0) advice+=' · Pending '+pending+' / '+pendingChaos;
    label(alert,(joker?'Wanted '+ '★'.repeat(wanted)+'☆'.repeat(5-wanted)+'  ':'')+advice);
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
    panel.hidden=!deployed;
    if(!deployed) {marker.hidden=true;dispatch.mute();return;}
    if(role!==selected) reset(selected);
    player.copy(pos);
    if(!wanted && pos.y<12) lastSeen.copy(pos);
    time+=dt;
    for(const car of dispatch.cops) if(car.disabled>0) car.disabled=Math.max(0,car.disabled-dt);
    cooldown-=dt; swing-=dt; notice-=dt; blind-=dt; flash-=dt; fumes-=dt;
    if(!mission && !wanted && (joker || !blaze.visible) && (next-=dt)<=0) start();
    if(bar.visible) {
      if(swing<=0 || !joker) bar.visible=false;
      else {
        bar.position.copy(world.hand());
        bar.rotation.set(2.3-8*swing,world.heading(),-0.25,'YXZ');
      }
    }
    const steps=Math.ceil(dt*54);
    for(let i=0;shot && i<steps;i++) projectile(dt/steps);
    pursuit(dt);
    dispatch.update(dt,lastSeen,driving.car,wanted>0,!joker&&mission&&!blaze.visible?mission.pos:null,
      blaze.visible?blaze.position:null,wanted,blind>0);
    updateActors(dt);
    ring.scale.setScalar(1+0.16*Math.sin(time*5));
    beacon.rotation.y=time*2;
    burst.visible=flash>0;
    burst.scale.setScalar(2.5-7*Math.max(0,flash));
    gas.visible=fumes>0;
    gas.scale.setScalar(2-0.5*Math.max(0,fumes));
    if(blaze.visible) {
      fireTime+=dt;
      const responding=dispatch.engine.mesh.visible && !dispatch.engine.claimed && dispatch.engine.mesh.position.distanceTo(blaze.position)<35;
      const helping=!joker && player.distanceTo(blaze.position)<(driving.car?.emergency==='fire'?22:6);
      spray=responding||helping?spray+dt:0;
      blaze.children.forEach((p,i)=>p.scale.y=1.8+Math.sin(time*9+i)*0.65);
      if(spray>2.5 || (joker&&fireTime>45)) {
        blaze.visible=false;
        if(!joker && mission) {
          if(helping) complete();
          else {
            say('Fire contained by Engine 14');
            mission=null;
            beacon.visible=false;
            next=9;
          }
        }
      }
    }
    display();
  }
  return {update,attack, toggle:()=>dispatch.toggle(driving.car),
    shock(){impact(player,11);}, smoke(){blind=5;},
    get responders(){return dispatch.cops;},
    get searchCenter(){return lastSeen;},
    get searchRadius(){return joker && wanted ? 90+wanted*18 : 0;},
    get action(){return Math.max(0,swing/0.34);},
    get objective(){return mission?.pos || (blaze.visible?blaze.position:null);}};
}
