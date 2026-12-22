// The graph follows avenue centres. Only the five suspension bridges link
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
  function nextHop(start,target,avoid) {
    if(start===target) return start;
    const queue=[start], first=new Map([[start,start]]);
    for(let i=0;i<queue.length;i++) {
      const node=queue[i];
      for(const link of node.links) {
        if(first.has(link) || (node===start && link===avoid && start.links.length>1)) continue;
        const hop=node===start?link:first.get(node);
        if(link===target) return hop;
        first.set(link,hop);
        queue.push(link);
      }
    }
    return start;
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
  function deploy(unit) {
    if(unit.mesh.visible || fleet.some(v=>v.mesh.position.distanceTo(unit.home)<9)) return;
    unit.mesh.visible=true;
    fleet.push(unit);
  }
  const circuit=[[-3,1],[-3,-3],[3,-3],[3,1]].map(([x,z])=>nearest({x:x*step,z:z*step}));
  let index=0;
  const point=new THREE.Vector3();
  function drive(unit,target,dt,speed) {
    const p=unit.mesh.position;
    if(unit.disabled>0) return;
    if(!unit.goal) unit.goal={x:unit.home.x,z:unit.home.z+16};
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
    const dx=unit.goal.x-p.x,dz=unit.goal.z-p.z;
    const distance=Math.hypot(dx,dz);
    if(distance<0.001) return;
    const fraction=Math.min(1,speed*dt/distance);
    point.set(p.x+dx*fraction,0,p.z+dz*fraction);
    point.y=point.z<unit.home.z+8 && Math.abs(point.x-unit.home.x)<0.1 && point.z>=unit.home.z
      ?0.42:roadY(point.x,point.z);
    for (const b of nearby(point,4)) {
      if(b.bridgeDeck || b.max.y<=point.y+0.5 || b.min.y>=point.y+unit.height) continue;
      if(point.x>b.min.x-1 && point.x<b.max.x+1 && point.z>b.min.z-1 && point.z<b.max.z+1) return;
    }
    for (const other of cars) {
      if(other===unit) continue;
      const q=other.mesh.position;
      if(Math.abs(q.x-point.x)>8 || Math.abs(q.z-point.z)>8) continue;
      const clearance=unit.halfW+other.halfW+0.15;
      const alongX=Math.abs(dx)>Math.abs(dz);
      const lateral=Math.abs(alongX?q.z-point.z:q.x-point.x);
      const across=Math.abs(Math.sin(other.mesh.rotation.y+(alongX?0:Math.PI/2)));
      if(lateral<unit.halfD+other.halfD+across*(other.halfW-other.halfD) &&
        q.distanceToSquared(point)<clearance**2 && q.distanceToSquared(point)<q.distanceToSquared(p)) {
        // Two responders share the centre lane. Divert one via the next
        // parallel avenue when their assignments put them head-on.
        if(other.emergency && other.goal && !other.claimed && unit.goal.links &&
           (other.goal.x-q.x)*dx+(other.goal.z-q.z)*dz<0) {
          const back=nodes.get(key(unit.goal.x-Math.sign(dx)*(alongX?step:0),
            unit.goal.z-Math.sign(dz)*(alongX?0:step)));
          if(back) {
            unit.avoid=unit.goal;
            unit.goal=back;
          }
        }
        return;
      }
    }
    unit.mesh.rotation.set(0,Math.atan2(-dz,dx),Math.atan2(point.y-p.y,Math.min(distance,speed*dt)),'YXZ');
    p.copy(point);
  }

  let audio, tone, gain, time=0;
  function toggle(car) {
    if(!car?.emergency) return;
    if(!audio) {
      audio=new AudioContext();
      tone=audio.createOscillator();
      gain=audio.createGain();
      gain.gain.value=0;
      tone.connect(gain).connect(audio.destination);
      tone.start();
    }
    audio.resume();
    car.siren=!car.siren;
  }
  function update(dt,player,driven,pursuit,backup,fire,level,blind) {
    time+=dt;
    if(gain) {
      gain.gain.setTargetAtTime(driven?.siren?0.047:0,audio.currentTime,0.025);
      tone.frequency.setTargetAtTime(780+310*Math.sin(time*(driven?.emergency==='fire'?3:6)),audio.currentTime,0.02);
    }
    const desired=pursuit?1+level:backup?2:1;
    const count=Math.min(cops.length,desired+cops.filter(c=>c.claimed).length);
    for(let i=0;i<count;i++) deploy(cops[i]);
    if(fire && engine.claimed) engine=reserveUnit(engine);
    if(fire) deploy(engine);
    for(const [i,unit] of cops.entries()) {
      if(!unit.mesh.visible || unit===driven || unit.claimed) continue;
      const responding=i<count && (pursuit || backup);
      unit.siren=Boolean(responding);
      if(pursuit && blind) continue;
      const target=responding?(pursuit?player:backup):circuit[(index+i)%circuit.length];
      if(!responding && Math.hypot(target.x-unit.mesh.position.x,target.z-unit.mesh.position.z)<3) index=(index+1)%circuit.length;
      if(responding && Math.hypot(unit.mesh.position.x-target.x,unit.mesh.position.z-target.z)<15) continue;
      drive(unit,target,dt,responding?29+level*2:12);
    }
    if(engine.mesh.visible && engine!==driven && !engine.claimed) {
      engine.siren=Boolean(fire);
      if(fire) {
        if(engine.mesh.position.distanceTo(fire)>16) drive(engine,fire,dt,25);
      } else if(engine.goal) drive(engine,engine.home,dt,12);
    }
    for(const car of fleet) {
      for(const [i,lamp] of car.lights.entries()) {
        const on=car.siren && Math.floor(time*8)%2===i;
        lamp.material.color.setHex(on?(i===0 && car.emergency==='police'?0x185cff:0xff1308):0x351924);
        if(on) lamp.material.color.multiplyScalar(5);
      }
    }
  }
  return {update,toggle,cops,get engine(){return engine;},mute(){
    if(gain) {
      gain.gain.cancelScheduledValues(audio.currentTime);
      gain.gain.value=0;
    }
  }};
}
