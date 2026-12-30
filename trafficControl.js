// Traffic control outlives the medical call. Each scene shares its active
// closures with civilian traffic, leaving access for emergency crews.
const closures=new WeakMap();
export function roadClosures(scene){
  if(!closures.has(scene))closures.set(scene,new Set());
  return closures.get(scene);
}

export function directedLane(zones,car,order,emergencyApproaching=false,clock=0){
  order.stopGap=Infinity;order.emergencyCorridor=false;
  if(!zones.size)return null;
  const {axis,offset}=car.bridgeRoute,cross=axis==='x'?'z':'x';
  const heading=axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y);
  if(Math.abs(heading)<.95)return null;
  const sign=Math.sign(heading),side=axis==='x'?sign:-sign,p=car.mesh.position;
  let nearest=Infinity,target=null;
  for(const zone of zones){
    const {min,max}=zone;
    if(zone.crimeScene){
      if(axis!==zone.axis||Math.abs(offset-zone.offset)>.1)continue;
      const ahead=(sign>0?min[axis]-p[axis]:p[axis]-max[axis])-car.halfW;
      const past=sign>0?p[axis]-max[axis]:min[axis]-p[axis];
      if(ahead>33||past>car.halfW+3||ahead>=nearest)continue;
      nearest=ahead;order.emergencyCorridor=true;
      // Keep a clear centre corridor and do not stop a car already inside.
      if(zone.stop&&ahead>=0)order.stopGap=Math.min(order.stopGap,Math.max(0,ahead-3));
      target=side*Math.min(5.65,7.45-car.halfD);
      continue;
    }
    if(min[cross]>offset+7||max[cross]<offset-7)continue;
    const ahead=(sign>0?min[axis]-p[axis]:p[axis]-max[axis])-car.halfW;
    const past=sign>0?p[axis]-max[axis]:min[axis]-p[axis];
    if(ahead>30||past>car.halfW+3||ahead>=nearest)continue;
    // Hold new arrivals short of the taper. Drivers already inside clear it.
    if(zone.stop&&ahead>=0)order.stopGap=Math.min(order.stopGap,Math.max(0,ahead-4));
    nearest=ahead;
    // Keep right if possible. When one half of the road is closed,
    // shift both lanes toward the open shoulder to make a passing corridor.
    const lower=min[cross]-offset,upper=max[cross]-offset;
    const margin=car.halfD+.85,edge=7.6-car.halfD;
    const left=lower-margin,right=upper+margin;
    const own=side>0?right:-left,opposite=side>0?-left:right;
    const onlyOne=(left<-edge)!==(right>edge);
    if(onlyOne){
      // A narrowing uses a single alternating lane. Cars already inside
      // finish their crossing before opposite-direction traffic is admitted.
      const openSide=left>=-edge?-1:1;
      const flows=zone.flows??={};
      const flow=flows[axis]??={side:null,until:0,inside:new Map()};
      for(const [vehicle,record] of flow.inside){
        const direction=record.direction,q=vehicle.mesh.position;
        const passed=direction>0?q[axis]-max[axis]:min[axis]-q[axis];
        const before=direction>0?min[axis]-q[axis]:q[axis]-max[axis];
        if(clock-record.seenAt>1.5||passed>vehicle.halfW+4||before>vehicle.halfW+9||vehicle.recoveryPending||vehicle.impounded||
          clock>=flow.until&&before>vehicle.halfW+1&&vehicle.actualSpeed<.5)flow.inside.delete(vehicle);
      }
      const inside=flow.inside.has(car)||ahead<0&&past<=car.halfW+3;
      const opposing=[...flow.inside.values()].some(record=>record.direction!==sign);
      if(!inside&&!opposing&&(flow.side===null||flow.side!==sign&&clock>=flow.until)){
        flow.side=sign;flow.until=clock+6;
      }
      if(!inside&&(opposing||flow.side!==sign||emergencyApproaching)){
        order.stopGap=Math.min(order.stopGap,Math.max(0,ahead-5));
        target=side*Math.min(5.7,edge);
        order.emergencyCorridor=true;
        continue;
      }
      if(ahead<7&&past<=car.halfW+3)flow.inside.set(car,{direction:sign,seenAt:clock});
      target=openSide<0?Math.min(-3.2,left):Math.max(3.2,right);
    }else if(own<=edge)target=side*(opposite>edge?edge:Math.max(3.2,own));
    else if(opposite<=edge)target=-side*opposite;
    else target=side*3.2; // Hold at the physical barricade if neither side fits.
  }
  return target;
}

export function createTrafficControl(scene,person,pose,atVehicle){
  const zones=roadClosures(scene),pool=[];
  const rubber=new THREE.MeshStandardMaterial({color:0x202129});
  const orange=new THREE.MeshStandardMaterial({color:0xff5708,emissive:0xad2700});
  const stripe=new THREE.MeshBasicMaterial({color:0xfff5da});
  const base=new THREE.BoxGeometry(.54,.08,.54),body=new THREE.CylinderGeometry(.055,.23,.73,12);
  const band=new THREE.CylinderGeometry(.103,.136,.14,12);
  const vest=new THREE.BoxGeometry(.49,.13,.35),wand=new THREE.CylinderGeometry(.045,.045,.48,8);
  const glow=new THREE.MeshBasicMaterial({color:0xff4712});
  function makeKit(){
    const officer=person(0x193752);
    for(const y of [1.04,1.33]){
      const strip=new THREE.Mesh(vest,stripe);strip.position.y=y;officer.root.add(strip);
    }
    const baton=new THREE.Mesh(wand,glow);
    baton.position.y=-.83;officer.arms[1].add(baton);
    const cones=Array.from({length:8},()=>{
      const mesh=new THREE.Group();
      for(const [geometry,material,y] of [[base,rubber,.04],[body,orange,.44],[band,stripe,.53]]){
        const part=new THREE.Mesh(geometry,material);part.position.y=y;mesh.add(part);
      }
      mesh.visible=false;scene.add(mesh);
      return {mesh,halfW:.28,halfD:.28,point:new THREE.Vector3(),placed:false};
    });
    return {officer,baton,cones,guard:{mesh:officer.root,halfW:.4,halfD:.4}};
  }
  function begin(call,step,roadY,vehicle=call.cop){
    const kit=pool.pop()||makeKit(),p=call.pos;
    const min=new THREE.Vector3(Infinity,0,Infinity),max=new THREE.Vector3(-Infinity,0,-Infinity);
    for(const car of call.vehicles){
      const q=car.mesh.position,yaw=car.mesh.rotation.y;
      if(!car.recoveryPending||q.distanceToSquared(p)>=22**2)continue;
      const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
      const x=c*car.halfW+s*car.halfD+1,z=s*car.halfW+c*car.halfD+1;
      min.x=Math.min(min.x,q.x-x);min.z=Math.min(min.z,q.z-z);
      max.x=Math.max(max.x,q.x+x);max.z=Math.max(max.z,q.z+z);
    }
    const center=k=>(Math.floor(p[k]/step)+.5)*step;
    const across=Math.abs(p.x-center('x'))<Math.abs(p.z-center('z'))?'x':'z';
    const along=across==='x'?'z':'x';
    min[across]=THREE.MathUtils.clamp(min[across],center(across)-7,center(across)+5);
    max[across]=THREE.MathUtils.clamp(max[across],min[across]+2,center(across)+7);
    const side=(min[across]+max[across])/2>=center(across)?1:-1;
    const sign=along==='x'?side:-side;
    const points=[[0,0],[.5,0],[1,0],[1,.5],[1,1],[.5,1],[0,1],[0,.5]];
    kit.cones.forEach(({point},i)=>{
      const [u,v]=points[i];
      point[along]=THREE.MathUtils.lerp(min[along],max[along],sign>0?u:1-u);
      point[across]=THREE.MathUtils.lerp(min[across],max[across],side>0?v:1-v);
      point.y=roadY(point.x,point.z)+.04;
    });
    const position=atVehicle(vehicle);
    const post=kit.cones[7].point.clone();post[along]-=sign*1.1;
    const zone={min,max,kit,position,post,phase:'place',index:0,age:0,bend:0,
      facing:along==='x'?-sign*Math.PI/2:sign>0?Math.PI:0,side};
    zones.add(zone);call.control=zone;
  }
  function clear(call){
    const zone=call.control;
    if(!zone)return;
    const {kit}=zone;
    kit.officer.root.visible=false;
    for(const cone of kit.cones)cone.placed=cone.mesh.visible=false;
    zones.delete(zone);pool.push(kit);call.control=null;
  }
  function update(call,dt,cleared,vehicle=call.cop){
    const z=call.control,{position:p,kit}=z,{officer,cones,baton}=kit;
    z.age+=dt;
    if(cleared)z.stop=false;
    if(cleared&&(z.phase==='place'||z.phase==='direct')){
      z.phase=z.index?'collect':'return';z.index--;z.bend=0;
    }
    const cone=cones[z.index],working=z.phase==='place'||z.phase==='collect';
    const target=working?cone.point:z.phase==='return'?atVehicle(vehicle):z.post;
    const waiting=z.manual&&z.phase==='place'&&!z.authorized;
    const distance=p.distanceTo(target),walking=!waiting&&distance>.45;
    if(walking)p.lerp(target,Math.min(1,dt*3.9/distance));
    const yaw=walking||working?Math.atan2(target.x-p.x,target.z-p.z):z.facing;
    pose(officer,p,yaw,z.age,walking?1:0,!waiting&&!walking&&working);
    baton.visible=z.phase==='direct'&&!walking;
    if(baton.visible&&z.stop){
      officer.arms[0].rotation.x=-1.55;
      officer.arms[1].rotation.x=-2.95;
      officer.arms[1].rotation.z=0;
    }else if(baton.visible){
      officer.arms[0].rotation.x=-1.6;
      officer.arms[1].rotation.x=-1.65+.38*Math.cos(z.age*5);
      officer.arms[1].rotation.z=z.side*(.9+.65*Math.sin(z.age*5));
    }else officer.arms[1].rotation.z=0;
    // Carry nested cones at the hip. Lower one to the road or lift it
    // back onto the stack while the officer bends down.
    let stack=0;
    for(const item of cones){
      const handling=item===cone&&working&&!walking&&!waiting;
      if(item.placed&&!handling)continue;
      item.mesh.visible=true;
      item.mesh.position.set(p.x-.52*Math.cos(yaw)+.28*Math.sin(yaw),
        p.y+.48+.078*stack++,p.z+.52*Math.sin(yaw)+.28*Math.cos(yaw));
      if(handling){
        const t=THREE.MathUtils.smoothstep(z.bend+dt,0,.4);
        item.mesh.position.lerp(item.point,item.placed?1-t:t);
      }
    }
    if(stack)officer.arms[0].rotation.x=-.65;
    if(walking||waiting)return false;
    if(z.phase==='return'){clear(call);return true;}
    if(working){
      z.bend+=dt;
      if(z.bend>=.4){
        z.bend=0;
        z.authorized=false;
        cone.placed=z.phase==='place';
        if(cone.placed)cone.mesh.position.copy(cone.point);
        z.index+=cone.placed?1:-1;
        if(z.index===cones.length)z.phase='direct';
        if(z.index<0)z.phase='return';
      }
    }
    return false;
  }
  return {begin,update,clear};
}
