// Both imported meshes face +Z. Keep contact points in world units and solve
// joint rotations in parent space so the two bind poses can share a gait.
const {clamp,smoothstep,damp}=THREE.MathUtils;
const tau=2*Math.PI;
const vec=()=>new THREE.Vector3(), quat=()=>new THREE.Quaternion();
const up=vec().set(0,1,0), across=vec().set(1,0,0);

function rotationVector(q,out){
  const n=Math.hypot(q.x,q.y,q.z);
  return out.set(q.x,q.y,q.z).multiplyScalar(n<1e-7?0:
    (q.w<0?-2:2)*Math.atan2(n,Math.abs(q.w))/n);
}

export function createLocomotion(b,model,hipHeight){
  const joker=!!b.pelvis, hips=b.pelvis||b.hips;
  const scale=model.scale.x;
  const legs=[1,-1].map(side=>{
    const prefix=side>0?'right':'left',suffix=side>0?'P':'N';
    const thigh=b[prefix+'Thigh']||b['th'+suffix];
    const shin=b[prefix+'Shin']||b['sh'+suffix];
    const foot=b[prefix+'Foot']||b['ft'+suffix];
    const rest=hips.position.clone().add(thigh.position).add(shin.position).add(foot.position)
      .multiplyScalar(scale).add(model.position);
    rest.y+=hipHeight;
    return {side,thigh,shin,foot,rest,arm:b[prefix+'Arm']||b['ua'+suffix],
      elbow:b[prefix+'Elbow']||b['fa'+suffix],a:shin.position.length(),c:foot.position.length(),
      anchor:vec(),target:vec(),locked:false,yaw:0};
  });
  const joints=[];
  function joint(bone,mass,kick,tip){
    joints.push({bone,mass,kick,tip,base:quat(),last:quat(),velocity:vec(),offset:vec(),
      decay:vec(),angle:vec(),spin:vec()});
  }
  joint(hips,1,.24,b.chest.position);
  joint(b.chest,.85,.85,b.head.position);
  joint(b.head,.45,-.75,vec().set(0,.18,0));
  for(const l of legs){
    joint(l.arm,.7,-l.side*.9,l.elbow.position);
    joint(l.elbow,.4,-.7,l.elbow.position);
    joint(l.thigh,1,-.38,l.shin.position);
    joint(l.shin,.72,.55,l.foot.position);
    joint(l.foot,.35,.15,vec().set(0,0,.12));
  }
  const prev=vec(),velocity=vec(),dir=vec(),basePos=vec(),axis=vec(),tmp=vec(),goal=vec(),pole=vec();
  const q=quat(),inv=quat(),heading=quat(),parent=quat();
  let mode='',saved=false,phase=0,weight=0,bank=0,pitch=0,lastYaw=0,lastWounds=0;
  let recovery=0,impact=0,plant=0,turn=0;
  // Remove our additive layer before the existing gadget/flight animation runs.
  function restore(){
    if(!saved)return;
    for(const j of joints){
      // Batman aims after the locomotion pass. Preserve that arm as the
      // starting point for the next frame of the cast.
      if(!joker && mode==='cable' && (j.bone===b.uaP || j.bone===b.faP))continue;
      j.bone.quaternion.copy(j.base);
    }
    hips.position.copy(basePos);
    saved=false;
  }
  function reset(){
    restore();
    mode='';phase=weight=bank=pitch=recovery=impact=plant=turn=0;
    velocity.setScalar(0);
    for(const l of legs)l.locked=false;
    for(const j of joints){
      j.velocity.setScalar(0);j.offset.setScalar(0);j.decay.setScalar(0);
      j.angle.setScalar(0);j.spin.setScalar(0);
    }
  }

  // Analytic two-link IK. Project the forward knee pole onto the plane
  // perpendicular to the hip-to-ankle line, then use the law of cosines.
  function solve(l,lift,blend){
    const {thigh,shin,foot,a,c}=l;
    hips.getWorldQuaternion(parent);
    inv.copy(parent).invert();
    goal.copy(l.target).sub(thigh.getWorldPosition(tmp)).applyQuaternion(inv).divideScalar(scale);
    const d=clamp(goal.length(),Math.abs(a-c)+.01,a+c-.0001);
    goal.normalize();
    pole.set(l.side*.095,0,1).applyQuaternion(heading).applyQuaternion(inv);
    pole.addScaledVector(goal,-pole.dot(goal)).normalize();
    const along=(a*a+d*d-c*c)/(2*d);
    pole.multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(goal,along);
    q.setFromUnitVectors(tmp.copy(shin.position).normalize(),axis.copy(pole).normalize());
    thigh.quaternion.slerp(q,blend);
    goal.multiplyScalar(d).sub(pole).normalize().applyQuaternion(inv.copy(thigh.quaternion).invert());
    shin.quaternion.slerp(q.setFromUnitVectors(tmp.copy(foot.position).normalize(),goal),blend);
    parent.multiply(thigh.quaternion).multiply(shin.quaternion).invert();
    q.setFromAxisAngle(up,l.locked?l.yaw:lastYaw).multiply(inv.setFromAxisAngle(across,lift));
    foot.quaternion.slerp(parent.multiply(q),blend);
  }

  // Carry outgoing angular velocity through state changes. The residual
  // rotation and velocity decay together as a critically damped spring.
  function transition(j,dt,changed){
    const bone=j.bone;
    if(changed){
      rotationVector(q.copy(bone.quaternion).invert().multiply(j.last),j.offset);
      j.decay.copy(j.velocity).clampLength(0,7);
    }
    const rate=32,fade=Math.exp(-rate*dt);
    tmp.copy(j.decay).addScaledVector(j.offset,rate);
    j.offset.addScaledVector(tmp,dt).multiplyScalar(fade);
    j.decay.addScaledVector(tmp,-rate*dt).multiplyScalar(fade);
    const r=j.offset.length();
    if(r>1e-5)bone.quaternion.multiply(q.setFromAxisAngle(axis.copy(j.offset).normalize(),r));
  }

  // Articulated angular dynamics around the animated pose. Motors soften on
  // defeat. Gravity and contact impulses act at each link's distal end.
  function drive(j,dt,hit,down,floor){
    const {bone,angle,spin,mass,tip}=j;
    if(hit)spin.add(tmp.set(-j.kick*6,j.kick*2,3*j.kick));
    if(!down && angle.lengthSq()+spin.lengthSq()<1e-7)return;
    const rate=(down?6:15)/Math.sqrt(mass);
    bone.getWorldQuaternion(parent);
    axis.copy(tip).applyAxisAngle(goal.copy(angle).normalize(),angle.length())
      .applyQuaternion(parent).multiplyScalar(scale);
    tmp.setScalar(0);
    if(down){
      const depth=floor+.105-bone.getWorldPosition(goal).y-axis.y;
      const lift=clamp(depth*340,0,60);
      tmp.set(0,lift-9.81,0).applyQuaternion(parent.invert());
      tmp.crossVectors(tip,tmp).multiplyScalar(3/mass);
    }
    const steps=Math.ceil(dt*120),h=dt/steps;
    for(let i=0;i<steps;i++){
      spin.addScaledVector(tmp,h).addScaledVector(angle,-rate*rate*h).multiplyScalar(Math.exp(-1.45*rate*h));
      angle.addScaledVector(spin,h).clampLength(0,down?.65:.31);
    }
    bone.quaternion.multiply(q.setFromAxisAngle(axis.copy(angle).normalize(),angle.length()));
  }

  function update(dt,{pos,yaw,ground,anticipation,land,wounds,down,state,colliders}){
    if(dt<=0)return;
    if(mode && prev.distanceToSquared(pos)>25)reset();
    saved=true;
    basePos.copy(hips.position);
    for(const j of joints)j.base.copy(j.bone.quaternion);
    const changed=!!mode && mode!==state;
    const hit=!!mode && (wounds>lastWounds || (down && changed));
    lastWounds=wounds;
    const delta=mode?Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw)):0;
    lastYaw=yaw;
    heading.setFromAxisAngle(up,yaw);
    dir.copy(pos).sub(mode?prev:pos);dir.y=0;
    const distance=dir.length(),speed=Math.min(distance/dt,17);
    dir.normalize();
    prev.copy(pos);
    if(ground && ['air','flight','cable'].includes(mode)){impact=Math.max(.28,land);recovery=.38;}
    recovery=Math.max(0,recovery-dt);
    const bend=Math.max(anticipation,impact*Math.sin(Math.PI*Math.pow(1-recovery/.38,.56)));
    const sprint=smoothstep(speed,4,14);
    weight=damp(weight,ground?smoothstep(speed,.08,2.4):0,16,dt);
    plant=ground?Math.min(1,plant+dt*28):0;
    const accel=tmp.copy(dir).multiplyScalar(speed).sub(velocity).divideScalar(dt);
    velocity.copy(dir).multiplyScalar(speed);
    accel.applyQuaternion(inv.copy(heading).invert());
    bank=damp(bank,ground?clamp(-accel.x*.003-delta/dt*.025,-.24,.24):0,10,dt);
    pitch=damp(pitch,ground?clamp(accel.z*.0025,-.12,.15):0,12,dt);
    turn=damp(turn,clamp(delta/dt,-4,4),10,dt);
    // Distance drives cadence. Fast strides spend less of each cycle planted.
    const stride=(joker?2.92:3.25)+sprint*2.55;
    if(ground)phase=(phase+distance/stride)%1;
    const cycle=tau*phase,twist=-Math.sin(cycle-.15)*weight*(joker?.122:.09);
    if(ground){
      hips.rotation.set(0,-twist,Math.cos(cycle)*weight*.026);
      hips.position.y=basePos.y-(.04+.112*weight+.29*bend-.038*weight*Math.cos(cycle*2))/scale;
      b.chest.rotation.y=twist*1.95-turn*.038;
      b.chest.rotation.x+=pitch+.34*anticipation+.14*bend+sprint*.12;
      b.chest.rotation.z+=bank;
      b.head.rotation.y=-twist*.8+turn*.064;
      b.head.rotation.x-=pitch*.55+.2*bend;
      b.head.rotation.z-=bank*.65;
      for(const l of legs){
        l.arm.rotation.x=-l.side*Math.sin(cycle-.29)*weight*(.42+.35*sprint)+anticipation*.57;
        l.elbow.rotation.x=-.17-weight*(.24+sprint*.53+.17*-l.side*Math.sin(cycle-.78));
      }
    }
    for(const j of joints){
      transition(j,dt,changed);
      drive(j,dt,hit,down,pos.y);
    }
    for(const l of legs){
      if(!ground){l.locked=false;continue;}
      const stance=1.04/stride,half=stance*.5;
      const t=(phase+(l.side<0?.5:0)+half)%1;
      const swing=clamp((t-stance)/(1-stance),0,1);
      const lift=Math.sin(Math.PI*swing)*weight;
      const reach=Math.min(.55,stride*half)*weight;
      // Warp the stance arc to the distance the collision solver allowed.
      const offset=t<stance?clamp((half-t)*stride,-reach,reach):reach*(2*smoothstep(swing,0,1)-1);
      l.target.copy(l.rest).applyQuaternion(heading).add(pos).addScaledVector(dir,offset);
      // Sample only surfaces near the current support plane, including ramps.
      let floor=-Infinity;
      for(const box of colliders){
        const {x,z}=l.target;
        const y=box.bridgeDeck?box.surfaceY(x,z):
          x>=box.min.x&&x<=box.max.x&&z>=box.min.z&&z<=box.max.z?box.max.y:null;
        if(y!==null && Math.abs(y-pos.y)<.32)floor=Math.max(floor,y);
      }
      l.target.y=(Number.isFinite(floor)?floor:pos.y)+l.rest.y+lift*(.21+.33*sprint);
      const contact=t<stance || speed<.12;
      if(!contact || Math.abs(l.anchor.y-l.target.y)>.32 ||
         l.anchor.distanceToSquared(l.target)>.24 || Math.cos(yaw-l.yaw)<.85)l.locked=false;
      if(contact && !l.locked){
        l.anchor.copy(l.target);l.locked=true;l.yaw=yaw;
      }
      if(l.locked){
        // Release a trailing foot at a stop instead of freezing in a split.
        if(speed<.12 && l.anchor.distanceToSquared(l.target)>.012)
          l.anchor.lerp(l.target,1-Math.exp(-14*dt));
        l.target.copy(l.anchor);
      }
      solve(l,lift*(.35+.42*sprint)*(1-swing),plant);
    }
    for(const j of joints){
      if(mode)rotationVector(q.copy(j.last).invert().multiply(j.bone.quaternion),j.velocity).divideScalar(dt);
      j.last.copy(j.bone.quaternion);
    }
    mode=state;
  }
  return {restore,reset,update};
}
