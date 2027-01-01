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
      anchor:vec(),target:vec(),locked:false,yaw:0,poseYaw:0,roll:0,contactWeight:0};
  });
  const skin=model.isSkinnedMesh?model:model.children.find(child=>child.isSkinnedMesh);
  const vertices=skin?.geometry.attributes.position,indices=skin?.geometry.attributes.skinIndex;
  for(const l of legs){
    let heel=Infinity,toe=-Infinity;
    if(vertices&&indices){
      const footIndex=skin.skeleton.bones.indexOf(l.foot);
      const ankleZ=hips.position.z+l.thigh.position.z+l.shin.position.z+l.foot.position.z;
      // Select the rigid sole vertices assigned to this foot bone.
      const bottom=-model.position.y/scale-hipHeight/scale;
      for(let i=0;i<vertices.count;i++){
        if(indices.getX(i)!==footIndex||vertices.getY(i)>bottom+.075)continue;
        const z=vertices.getZ(i)-ankleZ;
        heel=Math.min(heel,z);toe=Math.max(toe,z);
      }
    }
    const length=toe-heel;
    l.heel=Number.isFinite(length)&&length>.05?heel+length*.12:-.12;
    l.toe=Number.isFinite(length)&&length>.05?toe-length*.13:.18;
  }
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
  // The imported upper arm and gauntlet both point diagonally outwards
  // in bind space. Aim each segment in chest space to keep the drive narrow.
  const forearm=vec(),upperPose=quat();
  function sprintArm(l,cycle,blend){
    const side=l.side;
    // The same-side foot is moving behind the hips at positive sine.
    const swing=side*Math.sin(cycle-.015);
    const lift=side*Math.sin(cycle-.25);
    const shoulder=-.15+.86*swing;
    const elbow=shoulder+1.53+.22*lift;
    axis.set(side*(.09-.075*swing),-Math.cos(shoulder),Math.sin(shoulder)).normalize();
    upperPose.setFromUnitVectors(tmp.copy(l.elbow.position).normalize(),axis);
    // Open on the backswing. Bring the fist up towards the sternum on
    // recovery, keeping it on its own side of the body.
    goal.set(-side*(.36+.32*lift),-Math.cos(elbow),Math.sin(elbow)).normalize();
    goal.applyQuaternion(inv.copy(upperPose).invert());
    if(joker)forearm.copy(side>0?b.rightHand.position:b.leftHand.position);
    else forearm.set(side*.27,-.23,.07);
    forearm.normalize();
    l.arm.quaternion.slerp(upperPose,blend);
    l.elbow.quaternion.slerp(q.setFromUnitVectors(forearm,goal),blend);
  }

  // The hem trails acceleration and swings to the outside of turns. Dampen
  // the airflow separately so a sudden stop lets the fabric settle.
  let airflow=0,sway=0;
  // Shared airflow in local space. Keep the wave moving across state
  // changes, even when the stride clock is paused in midair.
  const air=b.capeAir?.value ?? new THREE.Vector4(0,0,0,0);
  let windTime=0,response=1;
  function airMotion(dt,state,horizontal,vertical,height,yaw,rain){
    windTime+=dt;
    const cable=state==='cable', flying=state==='flight';
    const airborne=cable || flying || state==='air';
    const speed=Math.hypot(horizontal,vertical);
    let pressure=airborne?Math.min(1,speed/(cable?48:27)+(flying?.35:.12)):0;
    // Rising fabric trails down. A dive catches air under the hem.
    let lift=airborne?clamp(-vertical/(cable?75:18),-.65,1):0;
    let drift=-turn*.11*pressure;
    if(state==='ground' && horizontal<4.5){
      // Follow the rain field's world-space drift (+2.7 X, +0.85 Z).
      // Wind is more exposed above street level and fades into the gait.
      const exposure=smoothstep(height,5,110);
      const strength=(.13+.30*exposure+rain*(.38+.17*exposure))*(1-smoothstep(horizontal,.25,4.5));
      const gust=.72+.21*Math.sin(windTime*1.71)+.12*Math.sin(windTime*3.83+.6)
        +.09*rain*Math.sin(windTime*6.4);
      const angle=Math.atan2(2.7,.85)-yaw+.27*Math.sin(windTime*.83);
      const breeze=strength*gust;
      // A headwind lifts the cloth away from the back. A tailwind
      // presses it closer without pushing it through the legs.
      pressure=breeze*(.69-.29*Math.cos(angle));
      lift=pressure*(.46+.19*Math.sin(windTime*2.31));
      drift=.52*breeze*Math.sin(angle);
    }
    // Saturated cloth lags changes of direction and catches less air.
    response=1-.44*b.soak.value;
    air.x=damp(air.x,pressure*response,cable?12:7,dt*response);
    air.y=damp(air.y,lift*response,8,dt*response);
    air.z=damp(air.z,drift*response,6,dt*response);
    air.w=(air.w+dt*(6+air.x*10))%tau;
  }

  function coatMotion(dt,drive,cycle,turnRate){
    airflow=damp(airflow,drive*response,drive*response>airflow?10:6,dt*response);
    sway=damp(sway,clamp(turnRate*.085,-.27,.27)*airflow,9,dt);
    for(const l of legs){
      const panel=l.side>0?b.rightHem:b.leftHem;
      const ripple=.09*l.side*Math.sin(cycle-.9)+.035*Math.sin(2*cycle-1.2);
      const flutter=air.x*Math.sin(air.w+l.side*1.1);
      const trail=air.x*.52+air.y*.24+flutter*.09;
      const flare=air.x*.18+Math.max(0,air.y)*.11+flutter*.055;
      panel.rotation.set(airflow*(.43+ripple)+trail,flutter*.055,
        sway+air.z*.52+l.side*(airflow*(.13+ripple*.47)+flare));
    }
  }

  const prev=vec(),velocity=vec(),dir=vec(),basePos=vec(),axis=vec(),tmp=vec(),goal=vec(),pole=vec();
  const q=quat(),inv=quat(),heading=quat(),parent=quat();
  const footHeading=quat(),footRotation=quat(),solePoint=vec(),soleShift=vec(),supportPoint=vec();
  let mode='',saved=false,phase=0,weight=0,bank=0,pitch=0,lastYaw=0,lastWounds=0;
  let landingStep=0,recovery=0,impact=0,plant=0,turn=0,reachDrop=0;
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
    if(joker){
      airflow=sway=0;
      b.rightHem.rotation.set(0,0,0);
      b.leftHem.rotation.set(0,0,0);
    }
    air.setScalar(0);
    if(b.capeRun)b.capeRun.value.setScalar(0);
    mode='';phase=weight=bank=pitch=landingStep=recovery=impact=plant=turn=reachDrop=0;
    velocity.setScalar(0);
    for(const l of legs){l.locked=false;l.contactWeight=0;l.roll=0;}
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
    q.setFromAxisAngle(up,l.poseYaw).multiply(inv.setFromAxisAngle(across,lift));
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

  function supportHeight(point,pos,colliders,range){
    let floor=-Infinity;
    for(const box of colliders){
      const {x,z}=point;
      const y=box.bridgeDeck?box.surfaceY(x,z):
        x>=box.min.x&&x<=box.max.x&&z>=box.min.z&&z<=box.max.z?box.max.y:null;
      if(y!==null&&Math.abs(y-pos.y)<range)floor=Math.max(floor,y);
    }
    return Number.isFinite(floor)?floor:pos.y;
  }

  function groundContact(l,dt,pos,yaw,speed,sprint,stride,colliders){
    // A deliberate walk has overlapping support; a sprint releases earlier
    // so the legs can cycle without holding the character back.
    const stance=THREE.MathUtils.lerp(.53,.29,sprint);
    const t=(phase+(l.side<0?.5:0)+stance*.5)%1;
    const progress=clamp(t/stance,0,1);
    const swing=clamp((t-stance)/(1-stance),0,1);
    const reach=stride*stance*.5*weight;
    const offset=t<stance?(1-2*progress)*reach:reach*(2*smoothstep(swing,0,1)-1);
    const lift=Math.sin(Math.PI*swing)*weight;
    l.target.copy(l.rest).applyQuaternion(heading).add(pos).addScaledVector(dir,offset);
    const floor=supportHeight(l.target,pos,colliders,.54);
    l.target.y=floor+l.rest.y+lift*(.17+.32*sprint);
    const planted=t<stance||speed<.13;
    const standing=speed<.13;
    const turnError=Math.abs(Math.atan2(Math.sin(yaw-l.yaw),Math.cos(yaw-l.yaw)));
    if(!planted||l.anchor.distanceToSquared(l.target)>.42||turnError>.68)l.locked=false;
    if(planted&&!l.locked){
      l.anchor.copy(l.target);l.anchor.y=floor+l.rest.y;
      l.yaw=yaw;l.locked=true;
    }
    // Transfer weight gradually at heel strike and toe-off. Retain a little
    // compliance during sharper turns, instead of pinning both boots rigidly.
    l.contactWeight=0;
    if(l.locked){
      if(standing){
        l.anchor.lerp(l.target,1-Math.exp(-11*dt));
        l.yaw+=Math.atan2(Math.sin(yaw-l.yaw),Math.cos(yaw-l.yaw))*(1-Math.exp(-10*dt));
      }
      const load=standing?1:.80+.20*smoothstep(progress,0,.18)-.29*smoothstep(progress,.78,1);
      l.contactWeight=load*(1-.35*smoothstep(turnError,.16,.68));
      l.target.lerp(l.anchor,l.contactWeight);
    }
    const yawDelta=Math.atan2(Math.sin(l.yaw-yaw),Math.cos(l.yaw-yaw));
    l.poseYaw=yaw+yawDelta*l.contactWeight;
    // Heel strike, flat support, then a toe pivot. The swing returns from
    // toe-off to dorsiflexion smoothly without curling the boot.
    const heel=-.15*(1-smoothstep(progress,0,.24));
    const toe=(.25+.12*sprint)*smoothstep(progress,.60,1);
    const pitch=planted?(standing?0:heel+toe):THREE.MathUtils.lerp(.25+.12*sprint,-.15,smoothstep(swing,0,1));
    l.roll=pitch*weight;
    // Sample both ends of the planted boot as it transfers weight. A
    // sloped bridge can tilt the sole slightly; a curb is a step, not a
    // slope, so the higher surface supports the foot until it lifts.
    if(l.locked){
      const fx=Math.sin(l.poseYaw),fz=Math.cos(l.poseYaw);
      supportPoint.set(l.anchor.x+fx*l.heel*scale,0,l.anchor.z+fz*l.heel*scale);
      const heelFloor=supportHeight(supportPoint,pos,colliders,.56);
      supportPoint.set(l.anchor.x+fx*l.toe*scale,0,l.anchor.z+fz*l.toe*scale);
      const toeFloor=supportHeight(supportPoint,pos,colliders,.56);
      const rise=toeFloor-heelFloor,length=(l.toe-l.heel)*scale;
      const continuous=Math.abs(rise)<.18;
      const soleFloor=continuous?THREE.MathUtils.lerp(heelFloor,toeFloor,l.roll<-.04 ? .2 : l.roll>.04 ? .8 : .5):Math.max(heelFloor,toeFloor);
      if(continuous)l.roll+=clamp(-Math.atan2(rise,length),-.20,.20)*l.contactWeight;
      l.floor=soleFloor;
      l.slope=continuous?-Math.atan2(rise,length):0;
      const oldY=l.anchor.y;
      const supportY=soleFloor+l.rest.y;
      l.anchor.y=supportY>oldY+.12?supportY:damp(oldY,supportY,24,dt);
      l.target.y+=(l.anchor.y-oldY)*l.contactWeight;
    }
    // Rotate around the actual sole contact, not the ankle. Correct the
    // ankle position so the heel or toe stays on the sidewalk as it rolls.
    footHeading.setFromAxisAngle(up,l.poseYaw);
    footRotation.copy(footHeading).multiply(q.setFromAxisAngle(across,l.roll));
    solePoint.set(0,-l.rest.y,l.roll<0?l.heel*scale:l.toe*scale);
    soleShift.copy(solePoint).applyQuaternion(footHeading).sub(solePoint.applyQuaternion(footRotation));
    l.target.add(soleShift);
  }

  function update(dt,{pos,yaw,ground,verticalSpeed=0,rain=0,anticipation,land,wounds,down,state,colliders,onStep}){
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
    const landed=ground && ['air','flight','cable'].includes(mode);
    // Sprint cycles have a short unsupported phase. Hold the landing
    // impulse until a boot actually plants, including two-foot landings.
    if(!ground)landingStep=0;
    if(landed){landingStep=impact=Math.max(.28,land);recovery=.38;}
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
    const stride=joker?2.48+sprint*2.68:2.62+sprint*2.8;
    if(ground)phase=(phase+distance/stride)%1;
    const cycle=tau*phase,twist=-Math.sin(cycle-.15)*weight*(joker?.122:.09);
    const armDrive=ground?smoothstep(speed,4.5,13)*weight*(1-bend):0;
    airMotion(dt,state,distance/dt,verticalSpeed,pos.y,yaw,rain);
    if(joker)coatMotion(dt,armDrive,cycle,turn);
    if(b.capeRun){
      const cape=b.capeRun.value;
      // The longer cape builds pressure quickly but trails the torso on turns.
      cape.x=damp(cape.x,armDrive,armDrive>cape.x?10:5,dt);
      cape.y=damp(cape.y,clamp(-turn*.15,-.55,.55)*cape.x*response,6,dt*response);
      cape.z=cycle;
    }
    if(ground){
      hips.rotation.set(0,-twist,Math.cos(cycle)*weight*.026);
      const hipDrop=.024+(.055+.025*sprint)*weight-.035*weight*Math.cos(cycle*2);
      hips.position.y=basePos.y-(hipDrop+.29*bend)/scale;
      b.chest.rotation.y=twist*1.95-turn*.038;
      b.chest.rotation.x+=pitch+.34*anticipation+.14*bend+sprint*.12;
      b.chest.rotation.z+=bank;
      b.head.rotation.y=-twist*.8+turn*.064;
      b.head.rotation.x-=pitch*.55+.2*bend;
      b.head.rotation.z-=bank*.65;
      b.chest.rotation.x+=.07*armDrive;
      b.head.rotation.x-=.09*armDrive;
      for(const l of legs){
        l.arm.rotation.x=-l.side*Math.sin(cycle-.29)*weight*(.42+.35*sprint)+anticipation*.57;
        l.elbow.rotation.x=-.17-weight*(.24+sprint*.53+.17*-l.side*Math.sin(cycle-.78));
        if(armDrive>0)sprintArm(l,cycle,armDrive);
      }
    }
    for(const j of joints){
      transition(j,dt,changed);
      drive(j,dt,hit,down,pos.y);
    }
    for(const l of legs){
      if(!ground){l.locked=false;l.contactWeight=0;continue;}
      const supported=l.locked;
      groundContact(l,dt,pos,yaw,speed,sprint,stride,colliders);
      if(onStep && l.locked && !supported && (landingStep || speed>.13)){
        const center=(l.heel+l.toe)*.5*scale;
        onStep(l.side,l.anchor.x+Math.sin(l.poseYaw)*center,l.floor,
          l.anchor.z+Math.cos(l.poseYaw)*center,l.poseYaw,l.slope,speed,landingStep);
      }
    }
    if(legs[0].locked || legs[1].locked)landingStep=0;
    if(ground){
      let drop=0;
      for(const l of legs){
        if(!l.locked)continue;
        const hip=l.thigh.getWorldPosition(tmp);
        const horizontal=(hip.x-l.target.x)**2+(hip.z-l.target.z)**2;
        const reach=(l.a+l.c)*scale*.988;
        const vertical=Math.sqrt(Math.max(.05,reach*reach-horizontal));
        drop=Math.max(drop,(hip.y-l.target.y-vertical)*l.contactWeight);
      }
      reachDrop=damp(reachDrop,clamp(drop,0,.13),20,dt);
      hips.position.y-=reachDrop/scale;
      for(const l of legs)solve(l,l.roll,plant);
    }else reachDrop=0;
    for(const j of joints){
      if(mode)rotationVector(q.copy(j.last).invert().multiply(j.bone.quaternion),j.velocity).divideScalar(dt);
      j.last.copy(j.bone.quaternion);
    }
    mode=state;
  }
  return {restore,reset,update};
}
